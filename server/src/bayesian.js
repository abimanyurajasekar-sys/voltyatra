/**
 * VoltYatra Bayesian Charger Reliability Score (R2.4 & R3.3)
 *
 * Uses a Beta-Binomial conjugate posterior with exponential recency decay:
 *
 *   Prior:     Beta(alpha_0, beta_0)  (derived from station uptime/verification history)
 *   Evidence:  Recency-weighted crowd & operator reports
 *                - "working"     adds  w * 1.0  to alpha
 *                - "degraded"    adds  w * 0.45 to alpha, w * 0.55 to beta
 *                - "not_working" adds  w * 1.0  to beta
 *              where w = roleWeight * exp(-ageDays / halfLifeDays)
 *              (operator/admin reports carry higher trust weight than unverified reports)
 *
 *   Posterior: p_hat = alpha / (alpha + beta)
 *   90% credible interval approximated via normal approximation with clamping to [0, 1].
 */

const HALF_LIFE_DAYS = 14;
const ROLE_WEIGHT = {
  driver: 1.0,
  charger_operator: 2.2,
  admin: 2.8,
};

const STATUS_PRIOR_ADJUST = {
  operational: { alpha: 0, beta: 0 },
  degraded: { alpha: 0, beta: 2.5 },
  out_of_service: { alpha: 0, beta: 10.0 },
  maintenance: { alpha: 0, beta: 7.0 },
};

export function computeBayesianReliability({
  priorAlpha = 8.0,
  priorBeta = 2.0,
  verified = false,
  currentStatus = 'operational',
  reports = [],
  nowMs = Date.now(),
}) {
  // Verified stations get slightly stronger prior mass (higher confidence)
  let alpha0 = verified ? priorAlpha + 2.0 : priorAlpha;
  let beta0 = priorBeta;

  const statusAdj = STATUS_PRIOR_ADJUST[currentStatus] || STATUS_PRIOR_ADJUST.operational;
  alpha0 += statusAdj.alpha;
  beta0 += statusAdj.beta;

  let workingWeight = 0;
  let degradedWeight = 0;
  let notWorkingWeight = 0;
  let alpha = alpha0;
  let beta = beta0;

  for (const r of reports) {
    const rawTs = r.created_at || r.createdAt;
    // Handle SQLite UTC datetime strings ("YYYY-MM-DD HH:MM:SS") safely
    const iso = rawTs && !rawTs.includes('T') ? rawTs.replace(' ', 'T') + 'Z' : rawTs;
    const reportMs = iso ? Date.parse(iso) : nowMs;
    const ageDays = Math.max(0, (nowMs - (Number.isFinite(reportMs) ? reportMs : nowMs)) / 86_400_000);
    const decay = Math.exp((-Math.LN2 * ageDays) / HALF_LIFE_DAYS);
    const roleWeight = ROLE_WEIGHT[r.user_role || r.userRole] || 1.0;
    const w = roleWeight * decay;

    if (r.status === 'working') {
      alpha += w;
      workingWeight += w;
    } else if (r.status === 'degraded') {
      alpha += w * 0.45;
      beta += w * 0.55;
      degradedWeight += w;
    } else if (r.status === 'not_working') {
      beta += w * 1.4; // Asymmetric safety penalty: broken reports lower trust quickly to avoid stranding
      notWorkingWeight += w;
    }
  }

  const total = alpha + beta;
  const mean = alpha / total;
  const variance = (alpha * beta) / (total * total * (total + 1));
  const std = Math.sqrt(variance);
  const z90 = 1.645;
  const ciLow = Math.max(0, Math.min(1, mean - z90 * std));
  const ciHigh = Math.max(0, Math.min(1, mean + z90 * std));

  let confidence = 'Low';
  if (total >= 18) confidence = 'High';
  else if (total >= 11) confidence = 'Medium';

  return {
    score: round4(mean),
    scorePct: Math.round(mean * 100),
    ciLow: round4(ciLow),
    ciHigh: round4(ciHigh),
    ciLowPct: Math.round(ciLow * 100),
    ciHighPct: Math.round(ciHigh * 100),
    confidence,
    alpha0: round2(alpha0),
    beta0: round2(beta0),
    alpha: round2(alpha),
    beta: round2(beta),
    workingWeight: round2(workingWeight),
    degradedWeight: round2(degradedWeight),
    notWorkingWeight: round2(notWorkingWeight),
    reportCount: reports.length,
    formula: `E[p] = α / (α + β) = ${round2(alpha)} / (${round2(alpha)} + ${round2(beta)}) = ${(mean * 100).toFixed(1)}%`,
  };
}

export function recalculateChargerReliability(db, chargerId) {
  const charger = db.prepare('SELECT * FROM chargers WHERE id = ?').get(chargerId);
  if (!charger) return null;

  const reports = db
    .prepare('SELECT status, user_role, created_at FROM charger_reports WHERE charger_id = ? ORDER BY created_at DESC LIMIT 200')
    .all(chargerId);

  const result = computeBayesianReliability({
    priorAlpha: charger.prior_alpha,
    priorBeta: charger.prior_beta,
    verified: Boolean(charger.verified),
    currentStatus: charger.status,
    reports,
  });

  db.prepare(`
    UPDATE chargers
    SET reliability_score = ?, ci_low = ?, ci_high = ?, report_count = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(result.score, result.ciLow, result.ciHigh, result.reportCount, chargerId);

  return result;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
function round4(n) {
  return Math.round(n * 10000) / 10000;
}
