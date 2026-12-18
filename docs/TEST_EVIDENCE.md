# VoltYatra Phase-2 — Test, Coverage, Performance & Validation Evidence

Generated from real executions on **Node.js v26.15.1** (Windows).

## 1. Automated Tests & Code Coverage (`npm run test:coverage`)

- **Test Files:** `4 passed (4)`
  - `tests/physics.test.js` (3 tests)
  - `tests/bayesian.test.js` (3 tests)
  - `tests/routing.test.js` (3 tests)
  - `tests/api.integration.test.js` (6 end-to-end tests: log redaction, RBAC `401/403/200`, full photo report → Bayesian score drop → spam `429` → live re-plan, duplicate detection & merge, Zod `400` & rate limit `429`, validation/sensitivity endpoints)
- **Total Tests:** **`15 passed (15)`** in `2.24s`
- **V8 Coverage (target ≥ 60%):**
  - Statements: **`81.59%`**
  - Lines: **`81.59%`**
  - Functions: **`90.32%`**
  - Branches: **`70.73%`**
  - Key modules: `physics.js` (**100%**), `bayesian.js` (**100%**), `validation/schemas.js` (**100%**), `corridors.js` (**96%**), `app.js` (**95.31%**), `duplicates.js` (**92.85%**), `middleware/auth.js` (**91.04%**)

## 2. Performance Benchmark (`npm run perf`)

Target: **400 km route plan < 5,000 ms** (25 runs per corridor)

| Corridor | Distance | Feasible | Stops / Backups | p50 | p95 | Max | Result |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Vijayawada → Tirupati | 405 km | Yes | 2 / 2 | 0.88 ms | 1.57 ms | 6.20 ms | **PASS** |
| Vijayawada → Visakhapatnam | 349 km | Yes | 2 / 2 | 0.55 ms | 1.10 ms | 1.73 ms | **PASS** |
| Hyderabad → Tirupati | 537 km | Yes | 4 / 4 | 0.86 ms | 1.23 ms | 1.43 ms | **PASS** |

## 3. Physics Energy Model Validation (R2 — target ≤ 10% error)

7 published highway EV road tests (Autocar India real-world EV loops):
- **Mean absolute error:** **`3.48%`**
- **Max absolute error:** **`9.83%`** (threshold: ≤ 10%)

| Vehicle | Dist (km) | Measured (kWh) | Predicted (kWh) | Meas Wh/km | Pred Wh/km | Error % | Pass |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Tata Nexon EV 45 | 328 | 42.8 | 47.01 | 130.5 | 143.3 | +9.83% | PASS |
| Tata Nexon EV LR | 258 | 38.5 | 38.17 | 149.2 | 148.0 | -0.85% | PASS |
| MG ZS EV | 308 | 48.0 | 48.47 | 155.8 | 157.4 | +0.97% | PASS |
| Mahindra XUV400 Pro | 221 | 37.5 | 37.54 | 169.7 | 169.9 | +0.12% | PASS |
| Hyundai Kona Electric | 242 | 37.2 | 35.51 | 153.7 | 146.7 | -4.55% | PASS |
| Tata Tiago EV LR | 162 | 22.8 | 22.35 | 140.7 | 137.9 | -2.00% | PASS |
| BYD Atto 3 | 342 | 57.5 | 54.02 | 168.1 | 157.9 | -6.06% | PASS |

## 4. Production Build & Live Smoke Test
- `npm run build` (`vite v6.4.6`): built cleanly in **4.25s** (`client/dist/`).
- Live full-stack HTTP smoke test verified `/api/health` (`50 active chargers`), `/` (`VoltYatra` HTML served), and `POST /api/routes/plan` (`Vijayawada → Visakhapatnam`, `349 km`, `52.11 kWh`, `2 stops`, `2/2 reachable backups`, `20.4%` arrival battery).
