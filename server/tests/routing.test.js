import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createDatabase } from '../src/db.js';
import { seedDatabase } from '../src/seed.js';
import { planEvRoute } from '../src/routing.js';

describe('Reliability-Aware EV Route Planner (R1 & NFR)', () => {
  let db;

  beforeEach(() => {
    db = createDatabase(':memory:');
    seedDatabase(db);
  });

  afterEach(() => {
    db.close();
  });

  it('plans Vijayawada -> Visakhapatnam with charging stops, reachable backups, and arrival % per segment', async () => {
    const plan = await planEvRoute(db, {
      originId: 'vijayawada',
      destinationId: 'visakhapatnam',
      vehicleId: 'nexon-ev-lr',
      startSocPct: 68,
      passengers: 2,
      cargoKg: 20,
      acMode: 'normal',
      driveMode: 'normal',
    });

    expect(plan.feasible).toBe(true);
    expect(plan.stops.length).toBeGreaterThanOrEqual(1);
    for (const stop of plan.stops) {
      expect(stop.backup).toBeTruthy();
      expect(stop.backup.id).not.toBe(stop.primary.id);
      expect(stop.backup.reachableFromPrev).toBe(true);
      expect(stop.backup.arrivalSocPct).toBeGreaterThanOrEqual(5);
    }
    for (const seg of plan.segments) {
      expect(seg.arrivalSocPct).toBeGreaterThanOrEqual(0);
      expect(seg.totalKwh).toBeGreaterThan(0);
    }
  });

  it('re-plans around a charger reported Not Working', async () => {
    const initial = await planEvRoute(db, {
      originId: 'vijayawada',
      destinationId: 'visakhapatnam',
      vehicleId: 'nexon-ev-lr',
      startSocPct: 68,
    });
    const brokenId = initial.stops[0].primary.id;

    const replanned = await planEvRoute(db, {
      originId: 'vijayawada',
      destinationId: 'visakhapatnam',
      vehicleId: 'nexon-ev-lr',
      startSocPct: 68,
      excludedChargerIds: [brokenId],
    });

    expect(replanned.feasible).toBe(true);
    expect(replanned.stops.some((s) => s.primary.id === brokenId)).toBe(false);
    expect(replanned.unavailableChargers.some((c) => c.id === brokenId)).toBe(true);
  });

  it('plans a 400+ km trip (Vijayawada -> Tirupati) well under 5 seconds', async () => {
    const t0 = performance.now();
    const plan = await planEvRoute(db, {
      originId: 'vijayawada',
      destinationId: 'tirupati',
      vehicleId: 'nexon-ev-lr',
      startSocPct: 75,
    });
    const elapsedMs = performance.now() - t0;

    expect(plan.summary.totalDistanceKm).toBeGreaterThanOrEqual(400);
    expect(plan.feasible).toBe(true);
    expect(elapsedMs).toBeLessThan(5000);
  });
});
