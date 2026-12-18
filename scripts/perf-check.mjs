import { createDatabase } from '../server/src/db.js';
import { seedDatabase } from '../server/src/seed.js';
import { planEvRoute } from '../server/src/routing.js';

const db = createDatabase(':memory:');
seedDatabase(db);

async function benchmark(label, params, runs = 25) {
  const times = [];
  let sample = null;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    sample = await planEvRoute(db, params);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const p50 = times[Math.floor(runs * 0.5)];
  const p95 = times[Math.floor(runs * 0.95)];
  const max = times[times.length - 1];
  const pass = max < 5000 && sample.feasible && sample.summary.backupsCoveredCount === sample.summary.stopsCount;
  console.log(
    `${pass ? 'PASS' : 'FAIL'} | ${label} | ${sample.summary.totalDistanceKm} km | feasible=${sample.feasible} | stops=${sample.summary.stopsCount} | backups=${sample.summary.backupsCoveredCount}/${sample.summary.stopsCount} | p50=${p50.toFixed(2)}ms | p95=${p95.toFixed(2)}ms | max=${max.toFixed(2)}ms`
  );
  return { label, distanceKm: sample.summary.totalDistanceKm, p50, p95, max, pass };
}

console.log('\nVoltYatra Phase-2 Performance Benchmark (Target: 400 km route < 5000 ms)\n');
const results = [
  await benchmark('Vijayawada -> Tirupati (405 km)', {
    originId: 'vijayawada', destinationId: 'tirupati', vehicleId: 'nexon-ev-lr', startSocPct: 75, passengers: 3, acMode: 'normal',
  }),
  await benchmark('Vijayawada -> Visakhapatnam (349 km)', {
    originId: 'vijayawada', destinationId: 'visakhapatnam', vehicleId: 'nexon-ev-lr', startSocPct: 68, passengers: 2, acMode: 'normal',
  }),
  await benchmark('Hyderabad -> Tirupati (550+ km)', {
    originId: 'hyderabad', destinationId: 'tirupati', vehicleId: 'mg-zs-ev', startSocPct: 80, passengers: 4, acMode: 'heavy',
  }),
];

db.close();
if (results.some((r) => !r.pass)) process.exit(1);
console.log('\nAll performance checks PASSED (< 5000 ms threshold).\n');
