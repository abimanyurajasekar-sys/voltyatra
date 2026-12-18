import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { Router } from 'express';
import { config } from '../config.js';
import { writeAuditLog } from '../db.js';
import { computeBayesianReliability, recalculateChargerReliability } from '../bayesian.js';
import { broadcastEvent } from '../events.js';
import { operatorStatusSchema, submitReportSchema, validateBody } from '../validation/schemas.js';

const ALLOWED_MIMES = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
]);

function buildUploadMiddleware() {
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, config.uploadDir),
    filename: (_req, file, cb) => {
      const ext = ALLOWED_MIMES.get(file.mimetype) || '.jpg';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  });

  return multer({
    storage,
    limits: { fileSize: config.maxUploadBytes },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_MIMES.has(file.mimetype)) {
        const err = new Error('Only JPEG, PNG, or WebP photos are allowed.');
        err.status = 400;
        return cb(err);
      }
      return cb(null, true);
    },
  });
}

function formatChargerRow(row) {
  return {
    id: row.id,
    externalId: row.external_id,
    name: row.name,
    operator: row.operator,
    city: row.city,
    state: row.state,
    corridor: row.corridor,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    elevationM: row.elevation_m,
    powerKw: row.power_kw,
    connectors: row.connectors,
    connectorType: row.connector_type,
    source: row.source,
    status: row.status,
    verified: Boolean(row.verified),
    priorAlpha: row.prior_alpha,
    priorBeta: row.prior_beta,
    reliabilityScore: row.reliability_score,
    reliabilityPct: Math.round(row.reliability_score * 100),
    ciLowPct: Math.round(row.ci_low * 100),
    ciHighPct: Math.round(row.ci_high * 100),
    reportCount: row.report_count,
    updatedAt: row.updated_at,
  };
}

export function createChargersRouter(db, { requireAuth, requireRole }) {
  const router = Router();
  const upload = buildUploadMiddleware();

  router.get('/', (req, res) => {
    const clauses = ['merged_into_id IS NULL'];
    const params = [];

    if (req.query.state && ['AP', 'TS'].includes(String(req.query.state).toUpperCase())) {
      clauses.push('state = ?');
      params.push(String(req.query.state).toUpperCase());
    }
    if (req.query.status && ['operational', 'degraded', 'out_of_service', 'maintenance'].includes(String(req.query.status))) {
      clauses.push('status = ?');
      params.push(String(req.query.status));
    }
    if (req.query.q) {
      const q = `%${String(req.query.q).trim().toLowerCase()}%`;
      clauses.push('(LOWER(name) LIKE ? OR LOWER(city) LIKE ? OR LOWER(operator) LIKE ? OR LOWER(corridor) LIKE ?)');
      params.push(q, q, q, q);
    }

    const sql = `SELECT * FROM chargers WHERE ${clauses.join(' AND ')} ORDER BY city, name`;
    const rows = db.prepare(sql).all(...params);
    res.json({ chargers: rows.map(formatChargerRow), total: rows.length });
  });

  router.get('/uploads/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    if (!/^[a-f0-9-]+\.(jpg|png|webp)$/i.test(safeName)) {
      return res.status(400).json({ error: 'Invalid photo filename.' });
    }
    const fullPath = path.join(config.uploadDir, safeName);
    if (!fs.existsSync(fullPath)) {
      return res.status(404).json({ error: 'Photo not found.' });
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(fullPath);
  });

  router.get('/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM chargers WHERE id = ?').get(req.params.id);
    if (!row) {
      return res.status(404).json({ error: 'Charger not found.' });
    }
    const reports = db
      .prepare(`
        SELECT r.id, r.charger_id, r.user_role, r.status, r.comment, r.photo_filename, r.created_at,
               u.name AS reporter_name
        FROM charger_reports r
        JOIN users u ON u.id = r.user_id
        WHERE r.charger_id = ?
        ORDER BY r.created_at DESC
        LIMIT 30
      `)
      .all(req.params.id)
      .map((r) => ({
        id: r.id,
        status: r.status,
        comment: r.comment,
        reporterName: r.reporter_name,
        userRole: r.user_role,
        photoUrl: r.photo_filename ? `/api/chargers/uploads/${r.photo_filename}` : null,
        createdAt: r.created_at,
      }));

    const bayesian = computeBayesianReliability({
      priorAlpha: row.prior_alpha,
      priorBeta: row.prior_beta,
      verified: Boolean(row.verified),
      currentStatus: row.status,
      reports: reports.map((r) => ({ status: r.status, user_role: r.user_role, created_at: r.createdAt })),
    });

    res.json({
      charger: formatChargerRow(row),
      bayesian,
      reports,
    });
  });

  // Crowd report submission (works / degraded / not_working) with optional photo + per-user spam limits (R3.2 & R3.3)
  router.post(
    '/:id/report',
    requireAuth,
    upload.single('photo'),
    validateBody(submitReportSchema),
    (req, res) => {
      const chargerId = req.params.id;
      const charger = db.prepare('SELECT * FROM chargers WHERE id = ? AND merged_into_id IS NULL').get(chargerId);
      if (!charger) {
        if (req.file?.path) fs.rmSync(req.file.path, { force: true });
        return res.status(404).json({ error: 'Charger not found.' });
      }

      // Per-user cooldown spam check (same charger within REPORT_COOLDOWN_MINUTES)
      const cooldownRow = db
        .prepare(`
          SELECT id, created_at FROM charger_reports
          WHERE user_id = ? AND charger_id = ?
            AND datetime(created_at) >= datetime('now', ?)
          ORDER BY created_at DESC LIMIT 1
        `)
        .get(req.user.id, chargerId, `-${config.reportCooldownMinutes} minutes`);

      if (cooldownRow && req.user.role !== 'admin') {
        if (req.file?.path) fs.rmSync(req.file.path, { force: true });
        writeAuditLog(db, {
          userId: req.user.id,
          userEmail: req.user.email,
          userRole: req.user.role,
          action: 'report_blocked_spam',
          targetType: 'charger',
          targetId: chargerId,
          details: { reason: 'cooldown', cooldownMinutes: config.reportCooldownMinutes },
          ip: req.ip,
        });
        res.setHeader('Retry-After', String(config.reportCooldownMinutes * 60));
        return res.status(429).json({
          error: `Spam limit: you already reported this charger within the last ${config.reportCooldownMinutes} minutes.`,
          code: 'REPORT_COOLDOWN',
        });
      }

      // Per-user hourly cap
      const hourlyCount = db
        .prepare(`
          SELECT COUNT(*) AS cnt FROM charger_reports
          WHERE user_id = ? AND datetime(created_at) >= datetime('now', '-60 minutes')
        `)
        .get(req.user.id).cnt;

      if (hourlyCount >= config.reportHourlyMax && req.user.role !== 'admin') {
        if (req.file?.path) fs.rmSync(req.file.path, { force: true });
        return res.status(429).json({
          error: `Spam limit: maximum ${config.reportHourlyMax} reports per hour reached.`,
          code: 'REPORT_HOURLY_LIMIT',
        });
      }

      const previousScorePct = Math.round(charger.reliability_score * 100);
      const { status, comment } = req.validated;

      const info = db
        .prepare(`
          INSERT INTO charger_reports (charger_id, user_id, user_role, status, comment, photo_filename, photo_mime)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          chargerId,
          req.user.id,
          req.user.role,
          status,
          comment,
          req.file ? req.file.filename : null,
          req.file ? req.file.mimetype : null
        );

      // Update charger Bayesian score synchronously (< 50 ms — far faster than 1-minute requirement)
      const bayesian = recalculateChargerReliability(db, chargerId);
      const updated = db.prepare('SELECT * FROM chargers WHERE id = ?').get(chargerId);

      writeAuditLog(db, {
        userId: req.user.id,
        userEmail: req.user.email,
        userRole: req.user.role,
        action: 'report_submitted',
        targetType: 'charger',
        targetId: chargerId,
        details: {
          reportId: info.lastInsertRowid,
          status,
          hasPhoto: Boolean(req.file),
          previousScorePct,
          newScorePct: bayesian.scorePct,
        },
        ip: req.ip,
      });

      const payload = {
        reportId: info.lastInsertRowid,
        chargerId,
        chargerName: updated.name,
        status,
        previousScorePct,
        newScorePct: bayesian.scorePct,
        photoUrl: req.file ? `/api/chargers/uploads/${req.file.filename}` : null,
        reportedAt: new Date().toISOString(),
        shouldReplan: status === 'not_working',
      };

      broadcastEvent('charger_report', payload);

      return res.status(201).json({
        report: {
          id: info.lastInsertRowid,
          chargerId,
          status,
          comment,
          photoUrl: payload.photoUrl,
        },
        charger: formatChargerRow(updated),
        bayesian,
        previousScorePct,
        newScorePct: bayesian.scorePct,
        shouldReplan: status === 'not_working',
      });
    }
  );

  // Operator or Admin status update (driver gets 403!)
  router.patch(
    '/:id/status',
    requireAuth,
    requireRole('charger_operator', 'admin'),
    validateBody(operatorStatusSchema),
    (req, res) => {
      const chargerId = req.params.id;
      const charger = db.prepare('SELECT * FROM chargers WHERE id = ? AND merged_into_id IS NULL').get(chargerId);
      if (!charger) {
        return res.status(404).json({ error: 'Charger not found.' });
      }
      const { status, note } = req.validated;
      const prevStatus = charger.status;

      db.prepare(`
        UPDATE chargers
        SET status = ?, last_status_change_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(status, chargerId);

      db.prepare(`
        INSERT INTO charger_status_history (charger_id, changed_by_user_id, previous_status, new_status, note)
        VALUES (?, ?, ?, ?, ?)
      `).run(chargerId, req.user.id, prevStatus, status, note);

      const bayesian = recalculateChargerReliability(db, chargerId);
      const updated = db.prepare('SELECT * FROM chargers WHERE id = ?').get(chargerId);

      writeAuditLog(db, {
        userId: req.user.id,
        userEmail: req.user.email,
        userRole: req.user.role,
        action: 'charger_status_updated',
        targetType: 'charger',
        targetId: chargerId,
        details: { prevStatus, newStatus: status, note, newScorePct: bayesian.scorePct },
        ip: req.ip,
      });

      broadcastEvent('charger_status', {
        chargerId,
        chargerName: updated.name,
        status,
        newScorePct: bayesian.scorePct,
        shouldReplan: status === 'out_of_service' || status === 'maintenance',
      });

      return res.json({ charger: formatChargerRow(updated), bayesian });
    }
  );

  return router;
}
