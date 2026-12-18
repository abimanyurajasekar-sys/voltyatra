import { haversineKm } from './corridors.js';
import { recalculateChargerReliability } from './bayesian.js';
import { withTransaction, writeAuditLog } from './db.js';

function normalizeName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(ev|charging|station|charger|fast|dc|hub|plaza|india|pvt|ltd|tata|power|ez|charge|zeon|statiq|jio|bp)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenSimilarity(a, b) {
  const tokA = new Set(normalizeName(a).split(' ').filter(Boolean));
  const tokB = new Set(normalizeName(b).split(' ').filter(Boolean));
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let overlap = 0;
  for (const t of tokA) if (tokB.has(t)) overlap++;
  return overlap / Math.max(tokA.size, tokB.size);
}

/**
 * Auto-detect potential duplicate chargers within thresholdKm (default 0.35 km = 350 m).
 */
export function findDuplicateCandidates(db, thresholdKm = 0.35) {
  const chargers = db
    .prepare('SELECT * FROM chargers WHERE merged_into_id IS NULL ORDER BY city, name')
    .all();

  const pairs = [];
  for (let i = 0; i < chargers.length; i++) {
    for (let j = i + 1; j < chargers.length; j++) {
      const a = chargers[i];
      const b = chargers[j];
      const distKm = haversineKm(a.lat, a.lng, b.lat, b.lng);
      if (distKm <= thresholdKm) {
        const nameSim = tokenSimilarity(a.name, b.name);
        const sameOperator = a.operator.toLowerCase() === b.operator.toLowerCase();
        const confidence = Math.min(
          0.99,
          Math.max(0.45, (1 - distKm / Math.max(0.05, thresholdKm)) * 0.6 + nameSim * 0.3 + (sameOperator ? 0.15 : 0))
        );
        pairs.push({
          distanceMeters: Math.round(distKm * 1000),
          nameSimilarity: Math.round(nameSim * 100),
          confidencePct: Math.round(confidence * 100),
          primary: a,
          duplicate: b,
        });
      }
    }
  }

  return pairs.sort((x, y) => x.distanceMeters - y.distanceMeters);
}

/**
 * Safely merge duplicateId into primaryId in a single transaction:
 * - Moves all crowd reports & status history to primary
 * - Combines connector counts (taking max) and keeps higher kW rating
 * - Marks duplicate as merged (soft archive for audit traceability)
 * - Recalculates primary Bayesian reliability score immediately
 * - Writes admin audit log entry
 */
export function mergeDuplicateChargers(db, { primaryId, duplicateId, actor, ip }) {
  if (primaryId === duplicateId) {
    const err = new Error('Cannot merge a charger into itself');
    err.status = 400;
    throw err;
  }

  return withTransaction(db, () => {
    const primary = db.prepare('SELECT * FROM chargers WHERE id = ? AND merged_into_id IS NULL').get(primaryId);
    const dup = db.prepare('SELECT * FROM chargers WHERE id = ? AND merged_into_id IS NULL').get(duplicateId);

    if (!primary || !dup) {
      const err = new Error('One or both chargers were not found or are already merged');
      err.status = 404;
      throw err;
    }

    const movedReports = db
      .prepare('UPDATE charger_reports SET charger_id = ? WHERE charger_id = ?')
      .run(primaryId, duplicateId).changes;

    const movedHistory = db
      .prepare('UPDATE charger_status_history SET charger_id = ? WHERE charger_id = ?')
      .run(primaryId, duplicateId).changes;

    db.prepare(`
      UPDATE chargers
      SET connectors = MAX(connectors, ?),
          power_kw = MAX(power_kw, ?),
          verified = CASE WHEN verified = 1 OR ? = 1 THEN 1 ELSE 0 END,
          prior_alpha = prior_alpha + (? * 0.25),
          updated_at = datetime('now')
      WHERE id = ?
    `).run(dup.connectors, dup.power_kw, dup.verified, dup.prior_alpha, primaryId);

    db.prepare(`
      UPDATE chargers
      SET merged_into_id = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(primaryId, duplicateId);

    const bayesian = recalculateChargerReliability(db, primaryId);
    const updatedPrimary = db.prepare('SELECT * FROM chargers WHERE id = ?').get(primaryId);

    writeAuditLog(db, {
      userId: actor.id,
      userEmail: actor.email,
      userRole: actor.role,
      action: 'chargers_merged',
      targetType: 'charger',
      targetId: primaryId,
      details: { duplicateId, duplicateName: dup.name, movedReports, movedHistory, newScorePct: bayesian?.scorePct },
      ip,
    });

    return {
      primary: updatedPrimary,
      mergedId: duplicateId,
      movedReports,
      movedHistory,
      bayesian,
    };
  });
}
