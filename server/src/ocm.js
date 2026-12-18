import { config } from './config.js';
import { recalculateChargerReliability } from './bayesian.js';
import { writeAuditLog } from './db.js';
import { logger } from './logger.js';

/**
 * Loads EV charging stations for Andhra Pradesh & Telangana from the free OpenChargeMap API.
 * Bounding box: lat 12.6..19.9, lng 76.7..84.8 (covers AP + Telangana).
 */
export async function syncOpenChargeMapChargers(db, { actor = null, ip = null, maxResults = 60 } = {}) {
  if (!config.openChargeMapApiKey) {
    return {
      ok: false,
      source: 'openchargemap',
      reason: 'OPENCHARGEMAP_API_KEY not configured in .env. Using bundled AP/Telangana CPO dataset.',
      inserted: 0,
      updated: 0,
    };
  }

  const url = new URL('https://api.openchargemap.io/v3/poi/');
  url.searchParams.set('output', 'json');
  url.searchParams.set('countrycode', 'IN');
  url.searchParams.set('boundingbox', '(12.6,76.7),(19.9,84.8)');
  url.searchParams.set('maxresults', String(maxResults));
  url.searchParams.set('compact', 'true');
  url.searchParams.set('verbose', 'false');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        'X-API-Key': config.openChargeMapApiKey,
        'User-Agent': 'VoltYatra-Phase2-MVP/2.0',
      },
    });
    if (!res.ok) {
      throw new Error(`OpenChargeMap returned HTTP ${res.status}`);
    }
    const items = await res.json();
    let inserted = 0;
    let updated = 0;

    const upsert = db.prepare(`
      INSERT INTO chargers (
        id, external_id, name, operator, city, state, corridor, address,
        lat, lng, elevation_m, power_kw, connectors, connector_type, source,
        status, verified, prior_alpha, prior_beta
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'openchargemap', ?, 0, 7.0, 2.5)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        address = excluded.address,
        power_kw = MAX(chargers.power_kw, excluded.power_kw),
        connectors = MAX(chargers.connectors, excluded.connectors),
        updated_at = datetime('now')
    `);

    for (const poi of items) {
      const addr = poi.AddressInfo;
      if (!addr || !Number.isFinite(addr.Latitude) || !Number.isFinite(addr.Longitude)) continue;

      const id = `ocm-${poi.ID}`;
      const stateText = String(addr.StateOrProvince || '').toLowerCase();
      const state = stateText.includes('telangana') || addr.Longitude < 79.4 ? 'TS' : 'AP';
      const maxPower = Math.max(
        7.4,
        ...(poi.Connections || []).map((c) => Number(c.PowerKW || 0))
      );
      const isOperational = poi.StatusTypeID === 50 || poi.StatusTypeID === 0 || !poi.StatusTypeID;
      const existing = db.prepare('SELECT id FROM chargers WHERE id = ?').get(id);

      upsert.run(
        id,
        String(poi.ID),
        String(addr.Title || `OCM Station ${poi.ID}`).slice(0, 120),
        String(poi.OperatorInfo?.Title || 'OpenChargeMap CPO').slice(0, 80),
        String(addr.Town || (state === 'TS' ? 'Hyderabad' : 'Vijayawada')).slice(0, 60),
        state,
        state === 'TS' ? 'NH-65/NH-44' : 'NH-16',
        String([addr.AddressLine1, addr.Town, addr.StateOrProvince].filter(Boolean).join(', ')).slice(0, 200),
        Number(addr.Latitude),
        Number(addr.Longitude),
        state === 'TS' ? 450 : 35,
        Math.round(maxPower),
        Math.max(1, (poi.Connections || []).length),
        poi.Connections?.some((c) => c.ConnectionTypeID === 33) ? 'CCS2' : 'Type2/CCS2',
        isOperational ? 'operational' : 'degraded'
      );

      recalculateChargerReliability(db, id);
      if (existing) updated++;
      else inserted++;
    }

    if (actor) {
      writeAuditLog(db, {
        userId: actor.id,
        userEmail: actor.email,
        userRole: actor.role,
        action: 'ocm_sync',
        targetType: 'system',
        targetId: 'openchargemap',
        details: { fetched: items.length, inserted, updated },
        ip,
      });
    }

    return { ok: true, source: 'openchargemap', fetched: items.length, inserted, updated };
  } catch (err) {
    logger.warn('OpenChargeMap sync failed', { error: err.message });
    return { ok: false, source: 'openchargemap', reason: err.message, inserted: 0, updated: 0 };
  } finally {
    clearTimeout(timeout);
  }
}
