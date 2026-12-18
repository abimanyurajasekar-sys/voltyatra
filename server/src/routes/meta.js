import { Router } from 'express';
import { CITIES } from '../corridors.js';
import { runSensitivityAnalysis, runValidationSuite } from '../physics.js';
import { getConnectedClientCount } from '../events.js';

export function createMetaRouter(db) {
  const router = Router();

  router.get('/health', (_req, res) => {
    const chargerCount = db.prepare('SELECT COUNT(*) AS cnt FROM chargers WHERE merged_into_id IS NULL').get().cnt;
    const reportCount = db.prepare('SELECT COUNT(*) AS cnt FROM charger_reports').get().cnt;
    res.json({
      status: 'ok',
      service: 'voltyatra-phase2-api',
      chargersActive: chargerCount,
      reportsTotal: reportCount,
      sseClients: getConnectedClientCount(),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/vehicles', (_req, res) => {
    const rows = db.prepare('SELECT * FROM vehicles ORDER BY brand, battery_kwh').all();
    res.json({ vehicles: rows });
  });

  router.get('/cities', (_req, res) => {
    res.json({ cities: CITIES });
  });

  router.get('/validation', (_req, res) => {
    const vehicles = db.prepare('SELECT * FROM vehicles').all();
    const result = runValidationSuite(vehicles);
    res.json(result);
  });

  router.get('/sensitivity', (req, res) => {
    const vehicleId = String(req.query.vehicleId || 'nexon-ev-lr');
    const distanceKm = Math.max(20, Math.min(400, Number(req.query.distanceKm || 100)));
    const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId) || db.prepare('SELECT * FROM vehicles LIMIT 1').get();
    res.json(runSensitivityAnalysis(vehicle, distanceKm));
  });

  return router;
}
