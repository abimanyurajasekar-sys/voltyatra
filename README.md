# VoltYatra — Phase-2 MVP

**Team:** StrawHats (`HWA26-VEEM`) · **HackWithAditya 2026** (18–20 Dec 2026)

Reliability-aware EV route planning for **Andhra Pradesh & Telangana** with physics-based segment energy prediction, reachable backup chargers at every stop, live crowd reports with instant Bayesian re-planning, role-based access control, audit logging, **English / Telugu (`తెలుగు`) / Hindi (`हिन्दी`)** UI, and spoken **text-to-speech** alerts.

---

## Quick Start (One Command)

### Windows (PowerShell)
```powershell
.\start.ps1
```

### Linux / macOS
```bash
chmod +x start.sh && ./start.sh
```

### Docker Compose
```bash
docker compose up --build
```
*(Optional PostGIS database profile: `docker compose --profile postgres up --build`)*

App opens at **`http://localhost:4000`**.

---

## Demo Accounts (Pre-seeded, bcrypt-hashed)

| Role | Email | Password | Permissions |
| --- | --- | --- | --- |
| **Driver** | `driver@voltyatra.demo` | `Driver@123` | Plan routes, save/delete own trips, submit crowd reports with photo |
| **Charger Operator** | `operator@voltyatra.demo` | `Operator@123` | All driver actions + update station operational status |
| **Admin** | `admin@voltyatra.demo` | `Admin@123` | All actions + verify/merge duplicate chargers, sync OpenChargeMap, view audit logs |

---

## Environment Variables (`.env`)

Copy `.env.example` to `.env` (never commit `.env`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | HTTP port |
| `JWT_SECRET` | *(ephemeral in dev)* | HS256 signing key (set a strong secret in production) |
| `DB_PATH` | `./data/voltyatra.db` | SQLite database file (uses built-in `node:sqlite`) |
| `OPENCHARGEMAP_API_KEY` | *(optional)* | Free key from openchargemap.org for live AP/TS charger sync |
| `ORS_API_KEY` | *(optional)* | Optional OpenRouteService key |
| `USE_EXTERNAL_ROUTING` | `false` | Set `true` to query live OSRM geometry (falls back automatically offline) |
| `REPORT_COOLDOWN_MINUTES` | `10` | Per-user anti-spam cooldown per charger (`HTTP 429`) |
| `REPORT_HOURLY_MAX` | `10` | Per-user hourly crowd report limit (`HTTP 429`) |
| `RATE_LIMIT_API_MAX` | `120` | General API requests/minute limit (`HTTP 429`) |

---

## Commands

```bash
npm run install:all      # Install server + client packages
npm run build            # Build React + Vite frontend (client/dist)
npm start                # Start production server serving API + UI
npm test                 # Run Vitest unit + integration tests
npm run test:coverage    # Run tests with V8 coverage report (>= 60% threshold)
npm run perf             # Benchmark 400+ km route planning (< 5000 ms target)
npm run sync:ocm         # Load live AP/TS chargers from OpenChargeMap API
```

---

## Phase-2 Requirements Coverage

| # | Requirement | Status | Key Implementation |
| --- | --- | --- | --- |
| **R1** | Route planner, backup chargers & live re-plan | Done | `server/src/routing.js`, `RoutePlanner.jsx`, `RouteMap.jsx`, `SegmentTimeline.jsx` |
| **R2** | Physics energy model, validation (≤10%), sensitivity & Bayesian score | Done | `server/src/physics.js` (7/7 tests passed, mean error **3.48%**), `server/src/bayesian.js`, `EnergyLab.jsx` |
| **R3** | AP/TS charger data, photo reports, spam limit, <1m update, duplicate merge | Done | `server/src/ocm.js`, `server/src/duplicates.js`, `routes/chargers.js`, `ReportModal.jsx`, `AdminPanel.jsx` |
| **R4** | RBAC (`403`), Zod validation (`400`), rate limit (`429`), hashed passwords, audit logs | Done | `middleware/auth.js`, `middleware/rateLimit.js`, `validation/schemas.js`, `logger.js`, `AdminPanel.jsx` |
| **R5** | EN / Telugu / Hindi, Web Speech TTS (`en-IN`/`te-IN`/`hi-IN`), 360px mobile, 5-step onboarding | Done | `client/src/i18n/{en,te,hi}.json`, `utils/tts.js`, `index.css`, `OnboardingModal.jsx` |
| **NFR** | 400 km < 5s, ≥ 60% coverage, integration test, one-command setup | Done | `perf` max **6.2 ms**, coverage **81.59%**, `start.ps1`/`start.sh`/`docker-compose.yml` |

---

## Documentation
- [One-Page Architecture Diagram](docs/ARCHITECTURE.md)
- [3-Minute Demo Script](docs/DEMO_SCRIPT.md)
- [Measured Test & Validation Evidence](docs/TEST_EVIDENCE.md)
