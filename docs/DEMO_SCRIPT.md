# VoltYatra Phase-2 — 3-Minute Demo Script

**Team:** StrawHats (`HWA26-VEEM`)

1. **0:00 – 0:30 | R5 Onboarding & Multilingual Switch**
   - Show the 5-step first-run onboarding modal (and point out the **Guide** button to replay it anytime).
   - Switch language from **EN → తెలుగు** (and optionally **हिन्दी**) to prove every main screen translates cleanly.

2. **0:30 – 1:15 | R1 Route Planner, Backups & Live Re-Planning**
   - Plan **Vijayawada → Visakhapatnam** (Tata Nexon EV LR, 68% SoC, 2 pax, AC Normal).
   - Point out **charging stops**, **reachable backup charger** (dashed amber line on map), and **arrival % per segment**.
   - Sign in as **Driver** (`driver@voltyatra.demo` / `Driver@123`).
   - Click **Report Not Working** on Stop 1 (attach a photo), submit → show:
     - Instant Bayesian score drop (well under 1 minute!),
     - Automatic route re-plan on screen with the **Route Re-planned** alert banner,
     - **Speak Summary** reading the alert aloud in Telugu (`te-IN`).

3. **1:15 – 1:45 | R2 Physics Validation & Sensitivity**
   - Open **Energy Lab**.
   - Show the **7 published Indian EV trip logs** passing **≤ 10% error** (mean error ~3.5%).
   - Scroll to **AC / Passenger / Speed / Elevation** sensitivity bars and Bayesian formula.

4. **1:45 – 2:30 | R3 & R4 RBAC, Spam Limit, Duplicate Merge & Audit Trail**
   - Open **Admin** while still logged in as **Driver** → click **Call Admin Audit API** → show live **HTTP 403 Forbidden**.
   - Click **Report Not Working** on the same charger again → show **HTTP 429 anti-spam cooldown**.
   - Sign in as **Admin** (`admin@voltyatra.demo` / `Admin@123`).
   - Show **Potential Duplicate Chargers** (e.g. Benz Circle / Morampudi / Hayathnagar) → click **Merge into primary**.
   - Refresh **Security Audit Trail** → show `access_denied`, `report_submitted`, `report_blocked_spam`, `chargers_merged`.

5. **2:30 – 3:00 | R5 Mobile 360px & NFR**
   - Toggle browser DevTools to **360 × 740 px** → verify zero horizontal scrolling.
   - Mention live terminal outputs: `npm run perf` (405 km route in ~1–5 ms vs 5000 ms budget) and `npm run test:coverage` (all tests green, ≥ 60% coverage).
