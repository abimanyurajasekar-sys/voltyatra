import { Router } from 'express';
import { writeAuditLog } from '../db.js';
import { recalculateChargerReliability } from '../bayesian.js';
import { findDuplicateCandidates, mergeDuplicateChargers } from '../duplicates.js';
import { syncOpenChargeMapChargers } from '../ocm.js';
import { broadcastEvent } from '../events.js';
import { mergeChargersSchema, validateBody, verifyChargerSchema } from '../validation/schemas.js';

export function createAdminRouter(db, { requireAuth, requireRole }) {
  const router = Router();

  // Every route under /api/admin requires authenticated "admin" role (others get 403)
  router.use(requireAuth, requireRole('admin'));

  router.get('/audit-logs', (req, res) => {
    const limit = Math.max(10, Math.min(200, Number(req.query.limit || 80)));
    const rows = db
      .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?')
      .all(limit)
      .map((r) => ({
        id: r.id,
        userId: r.user_id,
        userEmail: r.user_email,
        userRole: r.user_role,
        action: r.action,
        targetType: r.target_type,
        targetId: r.target_id,
        details: JSON.parse(r.details_json || '{}'),
        ip: r.ip,
        createdAt: r.created_at,
      }));
    res.json({ logs: rows, total: rows.length });
  });

  router.get('/duplicates', (req, res) => {
    const thresholdKm = Math.max(0.05, Math.min(2, Number(req.query.thresholdKm || 0.35)));
    const pairs = findDuplicateCandidates(db, thresholdKm);
    res.json({ pairs, count: pairs.length });
  });

  router.post('/chargers/:id/verify', validateBody(verifyChargerSchema), (req, res) => {
    const chargerId = req.params.id;
    const charger = db.prepare('SELECT * FROM chargers WHERE id = ? AND merged_into_id IS NULL').get(chargerId);
    if (!charger) {
      return res.status(404).json({ error: 'Charger not found.' });
    }
    const verifiedVal = req.validated.verified ? 1 : 0;
    db.prepare("UPDATE chargers SET verified = ?, updated_at = datetime('now') WHERE id = ?").run(verifiedVal, chargerId);
    const bayesian = recalculateChargerReliability(db, chargerId);
    const updated = db.prepare('SELECT * FROM chargers WHERE id = ?').get(chargerId);

    writeAuditLog(db, {
      userId: req.user.id,
      userEmail: req.user.email,
      userRole: req.user.role,
      action: 'charger_verified',
      targetType: 'charger',
      targetId: chargerId,
      details: { verified: Boolean(verifiedVal), newScorePct: bayesian.scorePct },
      ip: req.ip,
    });

    broadcastEvent('charger_verified', { chargerId, verified: Boolean(verifiedVal), newScorePct: bayesian.scorePct });

    return res.json({ charger: updated, bayesian });
  });

  router.post('/chargers/merge', validateBody(mergeChargersSchema), (req, res, next) => {
    try {
      const result = mergeDuplicateChargers(db, {
        primaryId: req.validated.primaryId,
        duplicateId: req.validated.duplicateId,
        actor: req.user,
        ip: req.ip,
      });
      broadcastEvent('charger_merged', {
        primaryId: result.primary.id,
        mergedId: result.mergedId,
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/sync-ocm', async (req, res) => {
    const result = await syncOpenChargeMapChargers(db, { actor: req.user, ip: req.ip });
    return res.json(result);
  });

  return router;
}
