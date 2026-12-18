import { Router } from 'express';
import { writeAuditLog } from '../db.js';
import { planEvRoute } from '../routing.js';
import { planRouteSchema, saveTripSchema, validateBody } from '../validation/schemas.js';

export function createRoutesRouter(db, { requireAuth, planLimiter }) {
  const router = Router();

  router.post('/routes/plan', planLimiter, validateBody(planRouteSchema), async (req, res, next) => {
    try {
      const plan = await planEvRoute(db, req.validated);
      return res.json(plan);
    } catch (err) {
      return next(err);
    }
  });

  // Protected user trips (owner-scoped — users only see & delete their own trips)
  router.get('/trips', requireAuth, (req, res) => {
    const rows =
      req.user.role === 'admin' && req.query.scope === 'all'
        ? db.prepare(`
            SELECT id, user_id, title, origin_id, origin_name, destination_id, destination_name,
                   vehicle_id, start_soc_pct, passengers, cargo_kg, ac_mode, drive_mode,
                   total_distance_km, total_energy_kwh, total_time_min, stops_json, created_at
            FROM trips ORDER BY created_at DESC LIMIT 100
          `).all()
        : db.prepare(`
            SELECT id, user_id, title, origin_id, origin_name, destination_id, destination_name,
                   vehicle_id, start_soc_pct, passengers, cargo_kg, ac_mode, drive_mode,
                   total_distance_km, total_energy_kwh, total_time_min, stops_json, created_at
            FROM trips WHERE user_id = ? ORDER BY created_at DESC LIMIT 50
          `).all(req.user.id);

    const trips = rows.map((r) => ({
      ...r,
      stops: JSON.parse(r.stops_json || '[]'),
    }));
    res.json({ trips });
  });

  router.post('/trips', requireAuth, validateBody(saveTripSchema), async (req, res, next) => {
    try {
      const plan = await planEvRoute(db, req.validated);
      const title =
        req.validated.title || `${plan.origin.name} → ${plan.destination.name}`;

      const info = db
        .prepare(`
          INSERT INTO trips (
            user_id, title, origin_id, origin_name, destination_id, destination_name,
            vehicle_id, start_soc_pct, passengers, cargo_kg, ac_mode, drive_mode,
            total_distance_km, total_energy_kwh, total_time_min, stops_json, plan_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          req.user.id,
          title,
          plan.origin.id,
          plan.origin.name,
          plan.destination.id,
          plan.destination.name,
          plan.vehicle.id,
          req.validated.startSocPct,
          req.validated.passengers,
          req.validated.cargoKg,
          req.validated.acMode,
          req.validated.driveMode,
          plan.summary.totalDistanceKm,
          plan.summary.totalEnergyKwh,
          plan.summary.totalTimeMin,
          JSON.stringify(plan.stops.map((s) => ({ name: s.primary.name, backup: s.backup?.name || null, arrivalSocPct: s.primary.arrivalSocPct }))),
          JSON.stringify(plan)
        );

      writeAuditLog(db, {
        userId: req.user.id,
        userEmail: req.user.email,
        userRole: req.user.role,
        action: 'trip_created',
        targetType: 'trip',
        targetId: String(info.lastInsertRowid),
        details: { title, distanceKm: plan.summary.totalDistanceKm, stops: plan.summary.stopsCount },
        ip: req.ip,
      });

      return res.status(201).json({
        id: info.lastInsertRowid,
        title,
        plan,
      });
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/trips/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: 'Invalid trip id.' });
    }
    const existing = db.prepare('SELECT id, user_id, title FROM trips WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ error: 'Trip not found.' });
    }
    if (existing.user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: you can only delete your own saved trips.' });
    }
    db.prepare('DELETE FROM trips WHERE id = ?').run(id);
    writeAuditLog(db, {
      userId: req.user.id,
      userEmail: req.user.email,
      userRole: req.user.role,
      action: 'trip_deleted',
      targetType: 'trip',
      targetId: String(id),
      details: { title: existing.title },
      ip: req.ip,
    });
    return res.json({ deleted: true, id });
  });

  return router;
}
