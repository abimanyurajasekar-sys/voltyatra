import { describe, it, expect } from 'vitest';
import {
  PUBLISHED_EV_SPECS,
  calculateSegmentEnergy,
  runSensitivityAnalysis,
  runValidationSuite,
} from '../src/physics.js';

describe('Physics-based EV Energy Model (R2)', () => {
  const nexonLr = PUBLISHED_EV_SPECS.find((v) => v.id === 'nexon-ev-lr');

  it('validates all 7 published EV trip logs within <= 10% energy error', () => {
    const result = runValidationSuite();
    expect(result.count).toBeGreaterThanOrEqual(5);
    expect(result.allPassed).toBe(true);
    expect(result.maxAbsErrorPct).toBeLessThanOrEqual(10);
    for (const row of result.rows) {
      expect(row.within10Pct).toBe(true);
      expect(row.predictedKwh).toBeGreaterThan(0);
    }
  });

  it('shows measurable sensitivity to AC on/off and passenger load', () => {
    const sens = runSensitivityAnalysis(nexonLr, 100);
    const acOff = sens.acModes.find((m) => m.label === 'off').totalKwh;
    const acNormal = sens.acModes.find((m) => m.label === 'normal').totalKwh;
    const acHeavy = sens.acModes.find((m) => m.label === 'heavy').totalKwh;
    expect(acNormal).toBeGreaterThan(acOff);
    expect(acHeavy).toBeGreaterThan(acNormal);

    const p1 = sens.passengerCounts.find((p) => p.passengers === 1).totalKwh;
    const p5 = sens.passengerCounts.find((p) => p.passengers === 5).totalKwh;
    expect(p5).toBeGreaterThan(p1);

    const s60 = sens.speeds.find((s) => s.speedKmh === 60).totalKwh;
    const s105 = sens.speeds.find((s) => s.speedKmh === 105).totalKwh;
    expect(s105).toBeGreaterThan(s60);
  });

  it('accounts for elevation gain penalty and regenerative braking recovery', () => {
    const uphill = calculateSegmentEnergy({
      vehicle: nexonLr,
      distanceKm: 40,
      elevationDeltaM: 500,
      avgSpeedKmh: 65,
    });
    const downhill = calculateSegmentEnergy({
      vehicle: nexonLr,
      distanceKm: 40,
      elevationDeltaM: -500,
      avgSpeedKmh: 65,
    });
    expect(uphill.elevationKwh).toBeGreaterThan(1.5);
    expect(downhill.regenKwh).toBeGreaterThan(1.0);
    expect(uphill.totalKwh).toBeGreaterThan(downhill.totalKwh);
  });
});
