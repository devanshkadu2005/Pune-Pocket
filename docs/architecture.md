# Architecture and timeline

Replaces the two embedded diagrams that are missing from the build plan file.
GitHub renders these Mermaid blocks; for the report, paste them into https://mermaid.live and export PNG.

## Architecture

```mermaid
flowchart LR
  subgraph Phone["Phone: React PWA"]
    UI[Screens + Leaflet map]
    OCR[Tesseract.js OCR<br/>bill + UPI parsing]
    SW[Service worker<br/>offline outbox]
  end
  subgraph Supabase["Supabase (Postgres + PostGIS)"]
    DB[(22 tables<br/>row-level security)]
    RT[Realtime: live room]
    AUTH[Google login]
    CRON[pg_cron + Edge Function<br/>scheduled Web Push]
  end
  subgraph Py["Python FastAPI on Render"]
    PL[Planner · fares · risk<br/>settle-up · recommendations]
  end
  GH[GitHub Actions<br/>tests on push · weekly retrain]
  ORS[OpenRouteService<br/>routes + isochrones]
  OM[Open-Meteo<br/>weather]
  GEM[Gemini<br/>talk-to-plan, optional]

  UI <--> DB
  UI <--> RT
  UI --> AUTH
  UI --> PL
  CRON -. push .-> UI
  PL --> ORS
  PL --> OM
  PL --> GEM
  PL <--> DB
  GH --> PL
  GH --> DB
```

The phone talks to Supabase for anything stored or shared, and to the Python service for anything computed.
Only the Python service holds the outside API keys. Changes from the plan:
- Alerts are scheduled in the database (`pg_cron`), because Render's free service sleeps and can't run timers.
- Weekly retraining runs on GitHub Actions for the same reason.
- The hidden budget range is a database function, not a Python call.

## Timeline (8 weeks)

```mermaid
gantt
  dateFormat YYYY-MM-DD
  axisFormat %b %d
  section Approval
  Guide approves stack change      :crit, a1, 2026-12-13, 5d
  section Data
  Metro, buses, survey             :d1, 2026-12-13, 2026-12-27
  Fare quotes, travel times        :d2, 2026-12-13, 2027-01-03
  Places verified, OCR test set    :d3, 2026-12-20, 2027-01-10
  Real trips logged                :d4, 2027-01-03, 2027-01-31
  section Base (weeks 1-3)
  Algorithms + schema + RLS (done) :done, b1, 2026-12-11, 2d
  Phase 0 setup (done)             :done, b2, 2026-12-12, 1d
  Phase 2 core flow                :b3, 2026-12-14, 2027-01-02
  section Features (weeks 4-7)
  Phase 3 planner + map            :f1, 2027-01-03, 7d
  Phase 4 guardian                 :f2, 2027-01-10, 7d
  Phase 5 money                    :f3, 2027-01-10, 7d
  Phase 6 learning + platform      :f4, 2027-01-17, 7d
  Feature freeze                   :milestone, crit, 2027-01-24, 0d
  Fallbacks + fixes only           :f5, 2027-01-24, 7d
  Merge freeze                     :milestone, crit, 2027-01-31, 0d
  section Week 8
  Testing, evaluation, report      :t1, 2027-02-01, 7d
```

Sunday check-ins: Dec 14, 21, 28, Jan 4, 11, 18, 25, Feb 1.
