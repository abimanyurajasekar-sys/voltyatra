# VoltYatra — One-Page Architecture Document

**Team:** StrawHats (`HWA26-VEEM`) · **HackWithAditya 2026** · Phase-2 MVP

## System Architecture

```mermaid
flowchart LR
  subgraph Client["React + Vite Web App (360px Mobile-First, WCAG AA)"]
    UI["Route Planner / Chargers / Energy Lab / My Trips / Admin"]
    MAP["Leaflet Map + Backup Links"]
    I18N["i18next (EN / తెలుగు / हिन्दी)"]
    TTS["Web Speech API (en-IN / te-IN / hi-IN)"]
  end

  subgraph API["Node.js + Express Security Layer"]
    SEC["Helmet + CORS + Zod Validation + Rate Limit (429)"]
    AUTH["JWT Auth + bcrypt + RBAC (driver / operator / admin -> 403)"]
    SSE["Server-Sent Events Hub (/api/events)"]
  end

  subgraph Core["Domain Engines"]
    PHYS["Longitudinal EV Physics Model (R2)"]
    BAYES["Beta-Binomial Bayesian Scorer (R2/R3)"]
    ROUTE["Reliability-Aware Stop & Backup Optimizer (R1)"]
    DUP["Haversine + Token Duplicate Merger (R3)"]
  end

  subgraph Data["Persistence & Open APIs"]
    DB[("SQLite WAL (node:sqlite)\nUsers · Chargers · Reports · Trips · Audit Logs")]
    FILES["Validated Photo Uploads (/data/uploads)"]
    OCM["OpenChargeMap API (AP/TS)\n+ Bundled CPO Snapshot"]
    OSRM["OSRM Public Routing\n+ Bundled AP/TS Highway Graph"]
  end

  Client -->|"HTTPS / JSON + Bearer JWT"| SEC
  SSE -.->|"Live score & re-plan alerts"| UI
  SEC --> AUTH --> Core
  ROUTE --> PHYS
  ROUTE --> BAYES
  ROUTE --> OSRM
  DUP --> BAYES
  Core --> DB
  API --> FILES
  API --> OCM
```

## Core Equations

### 1. Physics Energy Model (`server/src/physics.js`)
Per road segment of length $d$, speed $v$, total mass $m = m_{\text{curb}} + 72 \cdot n_{\text{pax}} + m_{\text{cargo}}$:
- $F_{\text{aero}} = \frac{1}{2} \rho C_d A v^2$
- $F_{\text{roll}} = C_{rr} m g \cos\theta$
- $F_{\text{grade}} = m g \sin\theta$
- $F_{\text{accel}} = m g \cdot a_{\text{eff}}$ (traffic stop-go & mode factor)
- Net battery energy accounts for drivetrain efficiency ($\eta_{\text{drive}} \approx 0.88\text{--}0.90$), regenerative braking ($\eta_{\text{regen}} \approx 0.60\text{--}0.68$), cabin HVAC (`off`/`normal`/`heavy`), and base auxiliaries.

### 2. Bayesian Reliability Score (`server/src/bayesian.js`)
- Prior: $\text{Beta}(\alpha_0, \beta_0)$ from station history, verification badge, and operator status.
- Recency decay weight: $w_i = w_{\text{role}} \cdot e^{-\ln(2)\cdot \text{ageDays}/14}$ (`driver=1.0`, `charger_operator=2.2`, `admin=2.8`).
- Asymmetric safety penalty: `not_working` adds $1.4 w_i$ to $\beta$ so drivers are steered away quickly.
- Posterior mean: $\hat{p} = \frac{\alpha}{\alpha + \beta}$ with 90% credible interval bounds.

### 3. Live Re-Planning Flow (R1 + R3)
1. Driver taps **Report Not Working** (with optional JPEG/PNG/WebP photo).
2. Backend checks auth (`401`), Zod schema (`400`), and per-user anti-spam cooldown (`429`).
3. Report saves, Bayesian score recalculates synchronously (`< 50 ms`), audit log records action, SSE broadcasts `charger_report`.
4. Frontend excludes the failed charger, calls `/api/routes/plan`, swaps to a reachable backup, shows the re-plan banner, and speaks the alert in `en-IN` / `te-IN` / `hi-IN`.

## Mentor Connect Checklist
- **MC-1:** Understanding, architecture diagram, task split across 6 members.
- **MC-2:** R1 (route planner + backup chargers + live re-plan + arrival %) & R2 (physics model + 7 published validations ≤ 10% + sensitivity + Bayesian score).
- **MC-3:** R3 (AP/TS chargers + photo crowd reports + spam limit + duplicate merge + <1 min update) & R4 (RBAC 403 + Zod + rate limit 429 + bcrypt/JWT/.env/redaction + admin audit logs).
- **MC-4:** R5 (EN/TE/HI + TTS + 360px responsive + WCAG AA + 5-step replayable onboarding) & NFR (400 km < 5s, ≥ 60% coverage, integration test, one-command setup).
