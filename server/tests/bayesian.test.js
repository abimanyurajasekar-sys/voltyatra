import { describe, it, expect } from 'vitest';
import { computeBayesianReliability } from '../src/bayesian.js';

describe('Bayesian Charger Reliability Model (R2.4 & R3.3)', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');

  it('computes posterior mean and 90% credible interval from prior and reports', () => {
    const base = computeBayesianReliability({
      priorAlpha: 8,
      priorBeta: 2,
      verified: true,
      currentStatus: 'operational',
      reports: [],
      nowMs: now,
    });
    expect(base.scorePct).toBeGreaterThan(75);
    expect(base.ciLow).toBeLessThan(base.score);
    expect(base.ciHigh).toBeGreaterThan(base.score);
  });

  it('drops reliability sharply after a fresh Not Working report', () => {
    const before = computeBayesianReliability({ priorAlpha: 10, priorBeta: 2, reports: [], nowMs: now });
    const after = computeBayesianReliability({
      priorAlpha: 10,
      priorBeta: 2,
      reports: [{ status: 'not_working', user_role: 'driver', created_at: '2026-12-18T11:55:00Z' }],
      nowMs: now,
    });
    expect(after.score).toBeLessThan(before.score);
  });

  it('weights recent reports and operator reports higher than old driver reports', () => {
    const oldDriver = computeBayesianReliability({
      priorAlpha: 8,
      priorBeta: 2,
      reports: [{ status: 'not_working', user_role: 'driver', created_at: '2026-10-01T12:00:00Z' }],
      nowMs: now,
    });
    const freshOperator = computeBayesianReliability({
      priorAlpha: 8,
      priorBeta: 2,
      reports: [{ status: 'not_working', user_role: 'charger_operator', created_at: '2026-12-18T11:55:00Z' }],
      nowMs: now,
    });
    expect(freshOperator.score).toBeLessThan(oldDriver.score);
  });
});
