/**
 * Curated AP & Telangana city nodes and highway corridor geometry/elevation profiles.
 * Used as a high-speed offline-resilient fallback whenever public OSRM/ORS/Open-Elevation
 * are disabled or unreachable (guaranteeing < 5s route plans for 400+ km trips).
 */

export const CITIES = [
  { id: 'vijayawada', name: 'Vijayawada', state: 'AP', lat: 16.5062, lng: 80.648, elevationM: 18 },
  { id: 'eluru', name: 'Eluru', state: 'AP', lat: 16.7107, lng: 81.0952, elevationM: 22 },
  { id: 'tadepalligudem', name: 'Tadepalligudem', state: 'AP', lat: 16.8147, lng: 81.527, elevationM: 28 },
  { id: 'rajahmundry', name: 'Rajahmundry', state: 'AP', lat: 17.0005, lng: 81.804, elevationM: 24 },
  { id: 'annavaram', name: 'Annavaram', state: 'AP', lat: 17.2837, lng: 82.4046, elevationM: 48 },
  { id: 'tuni', name: 'Tuni', state: 'AP', lat: 17.3578, lng: 82.5483, elevationM: 52 },
  { id: 'anakapalle', name: 'Anakapalle', state: 'AP', lat: 17.6913, lng: 83.0039, elevationM: 28 },
  { id: 'visakhapatnam', name: 'Visakhapatnam', state: 'AP', lat: 17.6868, lng: 83.2185, elevationM: 14 },
  { id: 'guntur', name: 'Guntur', state: 'AP', lat: 16.3067, lng: 80.4365, elevationM: 32 },
  { id: 'ongole', name: 'Ongole', state: 'AP', lat: 15.5057, lng: 80.0499, elevationM: 20 },
  { id: 'nellore', name: 'Nellore', state: 'AP', lat: 14.4426, lng: 79.9865, elevationM: 19 },
  { id: 'tirupati', name: 'Tirupati', state: 'AP', lat: 13.6288, lng: 79.4192, elevationM: 162 },
  { id: 'suryapet', name: 'Suryapet', state: 'TS', lat: 17.1415, lng: 79.6239, elevationM: 178 },
  { id: 'khammam', name: 'Khammam', state: 'TS', lat: 17.2473, lng: 80.1514, elevationM: 112 },
  { id: 'kodad', name: 'Kodad', state: 'TS', lat: 16.9987, lng: 79.9617, elevationM: 116 },
  { id: 'narketpally', name: 'Narketpally', state: 'TS', lat: 17.1965, lng: 79.1972, elevationM: 245 },
  { id: 'hyderabad', name: 'Hyderabad', state: 'TS', lat: 17.385, lng: 78.4867, elevationM: 505 },
  { id: 'warangal', name: 'Warangal', state: 'TS', lat: 17.9689, lng: 79.5941, elevationM: 266 },
  { id: 'kurnool', name: 'Kurnool', state: 'AP', lat: 15.8281, lng: 78.0373, elevationM: 274 },
  { id: 'anantapur', name: 'Anantapur', state: 'AP', lat: 14.6819, lng: 77.6006, elevationM: 335 },
  { id: 'kadapa', name: 'Kadapa', state: 'AP', lat: 14.4673, lng: 78.8242, elevationM: 138 },
];

export const CITY_MAP = new Map(CITIES.map((c) => [c.id, c]));

/**
 * Undirected highway adjacency graph with realistic NH distances (km), road name,
 * nominal speed, and subtle traffic multiplier.
 */
const EDGES = [
  // NH-16 Coastal Corridor (Vijayawada -> Visakhapatnam, ~347 km)
  ['vijayawada', 'eluru', 60, 'NH-16', 78, 1.04],
  ['eluru', 'tadepalligudem', 48, 'NH-16', 82, 1.0],
  ['tadepalligudem', 'rajahmundry', 46, 'NH-16', 76, 1.05],
  ['rajahmundry', 'annavaram', 78, 'NH-16', 80, 1.02],
  ['annavaram', 'tuni', 21, 'NH-16', 76, 1.0],
  ['tuni', 'anakapalle', 62, 'NH-16', 80, 1.03],
  ['anakapalle', 'visakhapatnam', 34, 'NH-16', 64, 1.15],

  // NH-16 South Corridor (Vijayawada -> Tirupati, ~405 km)
  ['vijayawada', 'guntur', 36, 'NH-16', 66, 1.14],
  ['guntur', 'ongole', 114, 'NH-16', 82, 1.0],
  ['ongole', 'nellore', 124, 'NH-16', 84, 1.0],
  ['nellore', 'tirupati', 131, 'NH-71', 74, 1.06],

  // NH-65 Hyderabad <-> Vijayawada (~275 km)
  ['hyderabad', 'narketpally', 88, 'NH-65', 80, 1.08],
  ['narketpally', 'suryapet', 47, 'NH-65', 84, 1.0],
  ['suryapet', 'kodad', 42, 'NH-65', 82, 1.0],
  ['kodad', 'vijayawada', 98, 'NH-65', 78, 1.06],

  // Khammam / Warangal connections
  ['suryapet', 'khammam', 58, 'NH-365BB', 76, 1.02],
  ['khammam', 'vijayawada', 126, 'NH-30', 74, 1.04],
  ['hyderabad', 'warangal', 146, 'NH-163', 78, 1.05],
  ['warangal', 'khammam', 118, 'SH-17', 70, 1.03],
  ['warangal', 'rajahmundry', 280, 'NH-163/NH-30', 68, 1.06],

  // Rayalaseema / NH-44 corridor
  ['hyderabad', 'kurnool', 213, 'NH-44', 86, 1.02],
  ['kurnool', 'anantapur', 144, 'NH-44', 84, 1.0],
  ['anantapur', 'kadapa', 146, 'NH-40', 72, 1.03],
  ['kadapa', 'tirupati', 136, 'NH-40', 70, 1.04],
  ['kurnool', 'kadapa', 188, 'NH-40', 74, 1.02],
  ['ongole', 'kadapa', 180, 'NH-167B', 68, 1.03],
];

const ADJ = new Map();
for (const c of CITIES) ADJ.set(c.id, []);
for (const [a, b, distKm, road, speedKmh, trafficFactor] of EDGES) {
  ADJ.get(a).push({ to: b, distKm, road, speedKmh, trafficFactor });
  ADJ.get(b).push({ to: a, distKm, road, speedKmh, trafficFactor });
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const a = s1 * s1 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * s2 * s2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/**
 * Shortest-path Dijkstra on the AP/Telangana highway graph.
 * Returns ordered waypoint nodes with road metadata, polyline coordinates, and elevation samples.
 */
export function findCorridorPath(originId, destinationId) {
  if (!CITY_MAP.has(originId) || !CITY_MAP.has(destinationId)) return null;
  if (originId === destinationId) {
    const city = CITY_MAP.get(originId);
    return {
      nodes: [city],
      edges: [],
      totalDistanceKm: 0,
      polyline: [{ lat: city.lat, lng: city.lng, elevationM: city.elevationM, cumKm: 0 }],
    };
  }

  const dist = new Map();
  const prev = new Map();
  const visited = new Set();

  for (const c of CITIES) dist.set(c.id, Infinity);
  dist.set(originId, 0);

  while (visited.size < CITIES.length) {
    let cur = null;
    let best = Infinity;
    for (const [id, d] of dist.entries()) {
      if (!visited.has(id) && d < best) {
        best = d;
        cur = id;
      }
    }
    if (!cur || cur === destinationId) break;
    visited.add(cur);

    for (const edge of ADJ.get(cur) || []) {
      const nd = best + edge.distKm;
      if (nd < dist.get(edge.to)) {
        dist.set(edge.to, nd);
        prev.set(edge.to, { from: cur, edge });
      }
    }
  }

  if (!prev.has(destinationId)) return null;

  const nodes = [];
  const edges = [];
  let cursor = destinationId;
  while (cursor !== originId) {
    const step = prev.get(cursor);
    nodes.unshift(CITY_MAP.get(cursor));
    edges.unshift({ from: step.from, to: cursor, ...step.edge });
    cursor = step.from;
  }
  nodes.unshift(CITY_MAP.get(originId));

  // Build dense interpolated polyline with realistic AP/TG elevation undulation
  const polyline = [];
  let cumKm = 0;
  for (let i = 0; i < edges.length; i++) {
    const fromCity = CITY_MAP.get(edges[i].from);
    const toCity = CITY_MAP.get(edges[i].to);
    const segKm = edges[i].distKm;
    const steps = Math.max(4, Math.ceil(segKm / 8));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const lat = fromCity.lat + (toCity.lat - fromCity.lat) * t;
      const lng = fromCity.lng + (toCity.lng - fromCity.lng) * t;
      // Gentle realistic coastal/plateau hill wave
      const hillFactor = fromCity.state === 'TS' || toCity.id === 'tirupati' || toCity.id === 'annavaram' ? 32 : 14;
      const elevWave = Math.sin(t * Math.PI) * hillFactor * (i % 2 === 0 ? 1 : 0.65);
      const elevationM = Math.max(5, fromCity.elevationM + (toCity.elevationM - fromCity.elevationM) * t + elevWave);
      polyline.push({
        lat: round5(lat),
        lng: round5(lng),
        elevationM: Math.round(elevationM),
        cumKm: round2(cumKm + segKm * t),
      });
    }
    cumKm += segKm;
  }
  const last = nodes[nodes.length - 1];
  polyline.push({
    lat: round5(last.lat),
    lng: round5(last.lng),
    elevationM: last.elevationM,
    cumKm: round2(cumKm),
  });

  return {
    nodes,
    edges,
    totalDistanceKm: round2(cumKm),
    polyline,
  };
}

/**
 * Find closest point on polyline for a charger, returning perpendicular distance (km)
 * and cumulative distance along route (km).
 */
export function projectChargerOntoPolyline(charger, polyline) {
  let bestDistKm = Infinity;
  let bestCumKm = 0;
  let bestIdx = 0;

  for (let i = 0; i < polyline.length; i++) {
    const p = polyline[i];
    const d = haversineKm(charger.lat, charger.lng, p.lat, p.lng);
    if (d < bestDistKm) {
      bestDistKm = d;
      bestCumKm = p.cumKm;
      bestIdx = i;
    }
  }

  return {
    detourKm: round2(bestDistKm),
    cumKm: round2(bestCumKm),
    pointIndex: bestIdx,
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
function round5(n) {
  return Math.round(n * 100000) / 100000;
}
