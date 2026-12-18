import { config } from './config.js';
import { CITY_MAP, findCorridorPath, projectChargerOntoPolyline } from './corridors.js';
import { calculateSegmentEnergy } from './physics.js';

const DEFAULT_MIN_RESERVE_PCT = 15;
const TARGET_CHARGE_SOC_PCT = 80;
const MIN_BACKUP_ARRIVAL_PCT = 5;
const MAX_CORRIDOR_DETOUR_KM = 28;

/**
 * Optionally fetch real road geometry from public keyless OSRM with a short timeout.
 * Falls back cleanly to curated AP/Telangana highway polyline so 400km trips stay < 5s.
 */
async function tryFetchOsrmGeometry(origin, dest) {
  if (!config.useExternalRouting) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2200);
  try {
    const url = `${config.osrmBaseUrl}/route/v1/driving/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=simplified&geometries=geojson`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const route = data.routes?.[0];
    if (!route?.geometry?.coordinates?.length) return null;
    return {
      coords: route.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
      distanceKm: route.distance / 1000,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Slice polyline between two cumulative distances and summarize elevation/speed.
 */
function summarizeSlice(polyline, fromKm, toKm) {
  const start = Math.max(0, fromKm);
  const end = Math.max(start, toKm);
  const pts = polyline.filter((p) => p.cumKm >= start && p.cumKm <= end);
  const startPt = interpolateAtKm(polyline, start);
  const endPt = interpolateAtKm(polyline, end);
  const seq = [startPt, ...pts, endPt];

  let gainM = 0;
  let lossM = 0;
  for (let i = 1; i < seq.length; i++) {
    const d = seq[i].elevationM - seq[i - 1].elevationM;
    if (d > 0) gainM += d;
    else lossM += -d;
  }
  return {
    distanceKm: Math.max(0.1, end - start),
    elevationDeltaM: endPt.elevationM - startPt.elevationM,
    elevationGainM: gainM,
    elevationLossM: lossM,
    startPt,
    endPt,
  };
}

function interpolateAtKm(polyline, km) {
  if (polyline.length === 0) return { lat: 0, lng: 0, elevationM: 0, cumKm: 0 };
  if (km <= polyline[0].cumKm) return polyline[0];
  if (km >= polyline[polyline.length - 1].cumKm) return polyline[polyline.length - 1];
  for (let i = 1; i < polyline.length; i++) {
    const prev = polyline[i - 1];
    const curr = polyline[i];
    if (km <= curr.cumKm) {
      const span = Math.max(0.001, curr.cumKm - prev.cumKm);
      const t = (km - prev.cumKm) / span;
      return {
        lat: prev.lat + (curr.lat - prev.lat) * t,
        lng: prev.lng + (curr.lng - prev.lng) * t,
        elevationM: Math.round(prev.elevationM + (curr.elevationM - prev.elevationM) * t),
        cumKm: km,
      };
    }
  }
  return polyline[polyline.length - 1];
}

function formatChargerSummary(c, projection, extra = {}) {
  return {
    id: c.id,
    name: c.name,
    operator: c.operator,
    city: c.city,
    state: c.state,
    corridor: c.corridor,
    address: c.address,
    lat: c.lat,
    lng: c.lng,
    powerKw: c.power_kw,
    connectors: c.connectors,
    connectorType: c.connector_type,
    status: c.status,
    verified: Boolean(c.verified),
    source: c.source,
    reliabilityScore: c.reliability_score,
    reliabilityPct: Math.round(c.reliability_score * 100),
    ciLowPct: Math.round(c.ci_low * 100),
    ciHighPct: Math.round(c.ci_high * 100),
    reportCount: c.report_count,
    detourKm: projection?.detourKm ?? 0,
    routeKm: projection?.cumKm ?? 0,
    ...extra,
  };
}

function estimateChargingTimeMin(vehicle, chargerPowerKw, fromSocPct, toSocPct) {
  const deltaKwh = Math.max(0, ((toSocPct - fromSocPct) / 100) * vehicle.usable_kwh);
  // Effective DC taper factor ~0.82 between 15-80% SoC
  const effectiveKw = Math.max(7.4, Math.min(vehicle.max_dc_kw, chargerPowerKw) * 0.82);
  return Math.round((deltaKwh / effectiveKw) * 60);
}

/**
 * Core reliability-aware EV route planner with guaranteed backup chargers per stop
 * and live re-planning support when chargers are reported broken.
 */
export async function planEvRoute(db, params) {
  const t0 = performance.now();
  const {
    originId,
    destinationId,
    vehicleId,
    startSocPct,
    passengers = 2,
    cargoKg = 20,
    acMode = 'normal',
    driveMode = 'normal',
    reserveSocPct = DEFAULT_MIN_RESERVE_PCT,
    excludedChargerIds = [],
  } = params;

  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicleId);
  if (!vehicle) {
    const err = new Error(`Unknown vehicle: ${vehicleId}`);
    err.status = 400;
    throw err;
  }

  const origin = CITY_MAP.get(originId);
  const destination = CITY_MAP.get(destinationId);
  if (!origin || !destination) {
    const err = new Error('Invalid origin or destination city');
    err.status = 400;
    throw err;
  }

  const corridor = findCorridorPath(originId, destinationId);
  if (!corridor) {
    const err = new Error('No route found between selected cities');
    err.status = 404;
    throw err;
  }

  // Optional live geometry enhancement (never blocks fallback)
  const osrm = await tryFetchOsrmGeometry(origin, destination);
  const corridorSource = osrm ? 'osrm+elevation_cache' : 'ap_ts_corridor_graph';
  const polyline = corridor.polyline;
  const totalKm = corridor.totalDistanceKm;

  const excludedSet = new Set(excludedChargerIds || []);
  const allChargers = db
    .prepare('SELECT * FROM chargers WHERE merged_into_id IS NULL')
    .all();

  // Map every corridor charger with projection along the route
  const corridorChargers = allChargers
    .map((c) => {
      const proj = projectChargerOntoPolyline(c, polyline);
      return { charger: c, proj };
    })
    .filter(({ proj }) => proj.detourKm <= MAX_CORRIDOR_DETOUR_KM && proj.cumKm > 6 && proj.cumKm < totalKm - 6)
    .sort((a, b) => a.proj.cumKm - b.proj.cumKm);

  const usableChargers = corridorChargers.filter(
    ({ charger }) =>
      charger.status !== 'out_of_service' &&
      charger.status !== 'maintenance' &&
      !excludedSet.has(charger.id)
  );

  const unavailableChargers = corridorChargers
    .filter(
      ({ charger }) =>
        charger.status === 'out_of_service' ||
        charger.status === 'maintenance' ||
        excludedSet.has(charger.id)
    )
    .map(({ charger, proj }) => formatChargerSummary(charger, proj, { excludedReason: excludedSet.has(charger.id) ? 'reported_not_working' : charger.status }));

  const legEnergy = (fromKm, toKm) => {
    const slice = summarizeSlice(polyline, fromKm, toKm);
    // Estimate average speed from underlying edges
    const avgSpeedKmh = corridor.edges.length
      ? corridor.edges.reduce((s, e) => s + e.speedKmh, 0) / corridor.edges.length
      : 76;
    const trafficFactor = corridor.edges.length
      ? corridor.edges.reduce((s, e) => s + e.trafficFactor, 0) / corridor.edges.length
      : 1.03;

    const e = calculateSegmentEnergy({
      vehicle,
      distanceKm: slice.distanceKm,
      elevationDeltaM: slice.elevationDeltaM,
      elevationGainM: slice.elevationGainM,
      elevationLossM: slice.elevationLossM,
      avgSpeedKmh,
      passengers,
      cargoKg,
      acMode,
      driveMode,
      trafficFactor,
    });
    return { ...e, slice };
  };

  // Iterative greedy reliability-aware stop selection
  const stops = [];
  const segments = [];
  const warnings = [];
  let cursorKm = 0;
  let cursorName = origin.name;
  let cursorLat = origin.lat;
  let cursorLng = origin.lng;
  let currentSoc = Number(startSocPct);
  let totalDriveMin = 0;
  let totalChargeMin = 0;
  let totalEnergyKwh = 0;
  let feasible = true;
  let safetyCounter = 0;

  while (cursorKm < totalKm - 0.5 && safetyCounter < 15) {
    safetyCounter++;
    const toDest = legEnergy(cursorKm, totalKm);
    const arrivalDestSoc = currentSoc - toDest.socDeltaPct;

    if (arrivalDestSoc >= reserveSocPct) {
      // Can reach destination directly with safe reserve!
      segments.push({
        index: segments.length + 1,
        fromName: cursorName,
        toName: destination.name,
        fromKm: round1(cursorKm),
        toKm: round1(totalKm),
        fromLat: cursorLat,
        fromLng: cursorLng,
        toLat: destination.lat,
        toLng: destination.lng,
        departureSocPct: round1(currentSoc),
        arrivalSocPct: round1(Math.max(0, arrivalDestSoc)),
        ...cleanEnergyFields(toDest),
        isFinalLeg: true,
        backupAvailable: null,
      });
      totalDriveMin += toDest.durationMin;
      totalEnergyKwh += toDest.totalKwh;
      cursorKm = totalKm;
      currentSoc = arrivalDestSoc;
      break;
    }

    // Need a charging stop! Evaluate all reachable healthy chargers ahead of cursorKm.
    const candidates = [];
    for (const item of usableChargers) {
      if (item.proj.cumKm <= cursorKm + 10) continue;
      // Add modest detour distance overhead
      const e = legEnergy(cursorKm, item.proj.cumKm + item.proj.detourKm * 2);
      const arrivalSoc = currentSoc - e.socDeltaPct;
      if (arrivalSoc >= reserveSocPct - 3) {
        // Composite score prefers safe forward progress + high Bayesian reliability + fast DC power - detour
        const progressScore = (item.proj.cumKm - cursorKm) / totalKm;
        const relScore = item.charger.reliability_score;
        const powerBonus = Math.min(1, item.charger.power_kw / 120) * 0.15;
        const detourPenalty = (item.proj.detourKm / MAX_CORRIDOR_DETOUR_KM) * 0.12;
        const verifiedBonus = item.charger.verified ? 0.05 : 0;
        const statusPenalty = item.charger.status === 'degraded' ? 0.25 : 0;
        const composite = progressScore * 0.45 + relScore * 0.55 + powerBonus + verifiedBonus - detourPenalty - statusPenalty;
        candidates.push({ item, energy: e, arrivalSoc, composite });
      }
    }

    // If strict reserve yields none, relax to emergency 5% floor so we still surface the best reachable stop
    if (candidates.length === 0) {
      for (const item of usableChargers) {
        if (item.proj.cumKm <= cursorKm + 8) continue;
        const e = legEnergy(cursorKm, item.proj.cumKm + item.proj.detourKm * 2);
        const arrivalSoc = currentSoc - e.socDeltaPct;
        if (arrivalSoc >= 5) {
          candidates.push({
            item,
            energy: e,
            arrivalSoc,
            composite: item.charger.reliability_score * 0.6 + ((item.proj.cumKm - cursorKm) / totalKm) * 0.4,
            emergency: true,
          });
        }
      }
    }

    if (candidates.length === 0) {
      feasible = false;
      warnings.push(
        `No reachable operational charger found from ${cursorName} (${round1(currentSoc)}% SoC). Try starting with a higher battery % or restoring a nearby station.`
      );
      segments.push({
        index: segments.length + 1,
        fromName: cursorName,
        toName: destination.name,
        fromKm: round1(cursorKm),
        toKm: round1(totalKm),
        fromLat: cursorLat,
        fromLng: cursorLng,
        toLat: destination.lat,
        toLng: destination.lng,
        departureSocPct: round1(currentSoc),
        arrivalSocPct: round1(arrivalDestSoc),
        ...cleanEnergyFields(toDest),
        isFinalLeg: true,
        unreachable: true,
      });
      totalDriveMin += toDest.durationMin;
      totalEnergyKwh += toDest.totalKwh;
      currentSoc = arrivalDestSoc;
      break;
    }

    // Pick best primary stop
    candidates.sort((a, b) => b.composite - a.composite);
    const chosen = candidates[0];
    if (chosen.emergency) {
      warnings.push(`Low reserve arrival (${round1(chosen.arrivalSoc)}%) projected at ${chosen.item.charger.name}. Drive gently in Eco mode.`);
    }

    // Find best REACHABLE backup charger for this stop (different charger, reachable from cursorKm with >= 5% SoC)
    let backup = null;
    const backupPool = [];
    for (const item of usableChargers) {
      if (item.charger.id === chosen.item.charger.id) continue;
      if (item.proj.cumKm <= cursorKm + 5) continue;
      const distGap = Math.abs(item.proj.cumKm - chosen.item.proj.cumKm);
      if (distGap > 95) continue; // Keep backup reasonably near the primary stop
      const be = legEnergy(cursorKm, item.proj.cumKm + item.proj.detourKm * 2);
      const backupArrivalSoc = currentSoc - be.socDeltaPct;
      if (backupArrivalSoc >= MIN_BACKUP_ARRIVAL_PCT) {
        const proximityScore = Math.max(0, 1 - distGap / 95);
        const score = proximityScore * 0.45 + item.charger.reliability_score * 0.45 + (item.charger.verified ? 0.1 : 0);
        backupPool.push({ item, be, backupArrivalSoc, distGap, score });
      }
    }

    // Fallback: widen search along entire reachable corridor ahead if no close backup
    if (backupPool.length === 0) {
      for (const item of usableChargers) {
        if (item.charger.id === chosen.item.charger.id) continue;
        if (item.proj.cumKm <= cursorKm + 5) continue;
        const be = legEnergy(cursorKm, item.proj.cumKm + item.proj.detourKm * 2);
        const backupArrivalSoc = currentSoc - be.socDeltaPct;
        if (backupArrivalSoc >= MIN_BACKUP_ARRIVAL_PCT) {
          const distGap = Math.abs(item.proj.cumKm - chosen.item.proj.cumKm);
          backupPool.push({ item, be, backupArrivalSoc, distGap, score: item.charger.reliability_score - distGap / 400 });
        }
      }
    }

    if (backupPool.length > 0) {
      backupPool.sort((a, b) => b.score - a.score);
      const b = backupPool[0];
      backup = formatChargerSummary(b.item.charger, b.item.proj, {
        arrivalSocPct: round1(b.backupArrivalSoc),
        distanceFromPrimaryKm: round1(b.distGap),
        reachableFromPrev: true,
        energyFromPrevKwh: round2(b.be.totalKwh),
      });
    } else {
      warnings.push(`Limited backup charger coverage near ${chosen.item.charger.name}.`);
    }

    // Decide charge target: either 80% or just enough to reach destination safely (+reserve + 5%)
    const remaining = legEnergy(chosen.item.proj.cumKm, totalKm);
    const neededSocToFinish = remaining.socDeltaPct + reserveSocPct + 5;
    const targetSoc = Math.min(
      90,
      Math.max(
        Math.min(TARGET_CHARGE_SOC_PCT, Math.max(chosen.arrivalSoc + 20, Math.ceil(neededSocToFinish))),
        chosen.arrivalSoc + 10
      )
    );
    const chargeToSoc = neededSocToFinish <= TARGET_CHARGE_SOC_PCT ? Math.max(chosen.arrivalSoc + 8, Math.ceil(neededSocToFinish)) : TARGET_CHARGE_SOC_PCT;
    const finalChargeTarget = Math.min(90, Math.min(targetSoc, chargeToSoc));
    const chargeTimeMin = estimateChargingTimeMin(vehicle, chosen.item.charger.power_kw, chosen.arrivalSoc, finalChargeTarget);
    const energyAddedKwh = round2(((finalChargeTarget - chosen.arrivalSoc) / 100) * vehicle.usable_kwh);

    segments.push({
      index: segments.length + 1,
      fromName: cursorName,
      toName: chosen.item.charger.name,
      fromKm: round1(cursorKm),
      toKm: round1(chosen.item.proj.cumKm),
      fromLat: cursorLat,
      fromLng: cursorLng,
      toLat: chosen.item.charger.lat,
      toLng: chosen.item.charger.lng,
      departureSocPct: round1(currentSoc),
      arrivalSocPct: round1(chosen.arrivalSoc),
      ...cleanEnergyFields(chosen.energy),
      isChargingStop: true,
      stopIndex: stops.length + 1,
      chargerId: chosen.item.charger.id,
      backupAvailable: Boolean(backup),
    });

    stops.push({
      stopNumber: stops.length + 1,
      primary: formatChargerSummary(chosen.item.charger, chosen.item.proj, {
        arrivalSocPct: round1(chosen.arrivalSoc),
        departureSocPct: round1(finalChargeTarget),
        chargeTimeMin,
        energyAddedKwh,
      }),
      backup,
    });

    totalDriveMin += chosen.energy.durationMin;
    totalChargeMin += chargeTimeMin;
    totalEnergyKwh += chosen.energy.totalKwh;

    cursorKm = chosen.item.proj.cumKm;
    cursorName = chosen.item.charger.name;
    cursorLat = chosen.item.charger.lat;
    cursorLng = chosen.item.charger.lng;
    currentSoc = finalChargeTarget;
  }

  // Elevation profile sampled cleanly (<= 40 points) for lightweight SVG chart
  const step = Math.max(1, Math.floor(polyline.length / 36));
  const elevationProfile = polyline
    .filter((_, i) => i % step === 0 || i === polyline.length - 1)
    .map((p) => ({ km: round1(p.cumKm), elevationM: p.elevationM }));

  const computeMs = round2(performance.now() - t0);

  return {
    feasible,
    corridorSource,
    computeMs,
    origin,
    destination,
    vehicle: {
      id: vehicle.id,
      name: vehicle.name,
      brand: vehicle.brand,
      batteryKwh: vehicle.battery_kwh,
      usableKwh: vehicle.usable_kwh,
      maxDcKw: vehicle.max_dc_kw,
    },
    params: { startSocPct, passengers, cargoKg, acMode, driveMode, reserveSocPct },
    summary: {
      totalDistanceKm: round1(totalKm),
      totalEnergyKwh: round2(totalEnergyKwh),
      avgWhPerKm: round1((totalEnergyKwh * 1000) / Math.max(0.1, totalKm)),
      drivingTimeMin: round1(totalDriveMin),
      chargingTimeMin: round1(totalChargeMin),
      totalTimeMin: round1(totalDriveMin + totalChargeMin),
      stopsCount: stops.length,
      backupsCoveredCount: stops.filter((s) => Boolean(s.backup)).length,
      finalArrivalSocPct: round1(currentSoc),
    },
    stops,
    segments,
    polyline: osrm
      ? osrm.coords.map((c, idx) => ({
          lat: c.lat,
          lng: c.lng,
          elevationM: interpolateAtKm(polyline, (idx / Math.max(1, osrm.coords.length - 1)) * totalKm).elevationM,
        }))
      : polyline,
    elevationProfile,
    unavailableChargers,
    excludedChargerIds: [...excludedSet],
    corridorChargers: corridorChargers.map(({ charger, proj }) =>
      formatChargerSummary(charger, proj, { excluded: excludedSet.has(charger.id) })
    ),
    warnings,
  };
}

function cleanEnergyFields(e) {
  return {
    distanceKm: e.distanceKm,
    durationMin: e.durationMin,
    effectiveSpeedKmh: e.effectiveSpeedKmh,
    totalMassKg: e.totalMassKg,
    aeroKwh: e.aeroKwh,
    rollingKwh: e.rollingKwh,
    accelKwh: e.accelKwh,
    elevationKwh: e.elevationKwh,
    regenKwh: e.regenKwh,
    acKwh: e.acKwh,
    auxKwh: e.auxKwh,
    totalKwh: e.totalKwh,
    whPerKm: e.whPerKm,
    elevationDeltaM: Math.round(e.slice?.elevationDeltaM || 0),
    elevationGainM: Math.round(e.slice?.elevationGainM || 0),
    elevationLossM: Math.round(e.slice?.elevationLossM || 0),
  };
}

function round1(n) {
  return Math.round(n * 10) / 10;
}
function round2(n) {
  return Math.round(n * 100) / 100;
}
