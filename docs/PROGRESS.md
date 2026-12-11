# Progress (gate = tests green + typecheck clean; DB features also need RLS test green)

## Phase 1 — algorithms: COMPLETE (logic only; no real data yet)

| Feature | State | Evidence |
| --- | --- | --- |
| F2 budget range | done (Python + SQL) | `test_budget_range`, `supabase/tests/rls_test.sql` |
| F3 preferences (veg/Jain, mood boost, walking limit) | done | `test_preferences` |
| F4 Borda vote | done (Python + SQL totals) | `test_borda_and_tie_goes_to_cheaper`, RLS test |
| F7 curfew zone: isochrone radius + per-place check with real times | done | `test_curfew_zone`, `test_reachable_before_curfew` |
| F8 itinerary with opening hours, budget, deadline | done: **exact search** (all subsets ≤4 stops, all orders, top 8 candidates) — better than the plan's greedy; OR-Tools not needed at this size | `test_planner_fits_budget_time_and_is_best`, `test_planner_respects_opening_hours` |
| F9 fare line + night/rain multiplier | done | `test_fare_line_and_multiplier` |
| F9 transport engine: ride mix vs walk vs bus vs metro + first/last-mile | done | `test_transport_compare_and_rain`, `test_transport_metro_combo` |
| F9 metro graph (Dijkstra, line-change penalty, fare slabs) | done; data templates empty | `test_metro_route_counts_line_changes`; fill `data/metro_edges.csv`, `data/metro_fare_slabs.csv` |
| F10 vehicle mix (any vehicle can be excluded) | done | `test_vehicle_mix` |
| F11 rain: no bike taxis, roads 25% slower, leave 10 min earlier | done (fixed penalty, per plan) | `test_transport_compare_and_rain`, `web/src/lib/lib.test.ts` |
| F15 late risk, travel-time ranges | done | `test_late_risk`, `test_travel_time_ranges` |
| F21/F22 bill + UPI text parsing (Python + TS) | done; **not yet run on real OCR output** | `test_bill_parse_and_split`, `lib.test.ts` |
| F24/F25 settle-up | done | 200 random cases vs brute-force minimum |
| F28 cleaning, F29 crowd decay, F31 cosine recommendations | done | `test_clean_trips`, `test_crowd_decay`, `test_recommend` |
| F15–F19 client helpers (countdown, alerts, WhatsApp, SOS, buddy distance) | done | `web/src/lib/lib.test.ts` |
| API endpoints for the above | done | `api/tests/test_api.py` |

**Plan doc out of date:** Algorithms #6 says greedy; the code now finds the true best route for up to 8 candidate places. Update the viva answer: "exact for our size, would need OR-Tools beyond ~8 places".

## Phase 0 — setup: COMPLETE

| Item | State | Evidence |
| --- | --- | --- |
| api/ FastAPI + pytest | done | 23 tests |
| web/ Vite + React + TS + Tailwind v4 + shadcn/ui (Radix) + vitest | done | `npm run build`, 9 tests, oxlint (1 warning in shadcn's generated button.tsx) |
| Local Supabase stack (`supabase/config.jsonc`, project `pune-pocket`) | done | `npx supabase start` applies both migrations + seed |
| 22 tables + RLS, PostGIS in `extensions` schema | done | `live_rls.py` (real Supabase login + REST) and `run.sh` (PostGIS) both pass; `supabase db lint` clean for our functions |
| Profile created on signup (trigger) | done | was missing; found by the live test |
| Seed: 1 placeholder hostel, 25 places (approx. coordinates, no hours/prices, `verified = false`) | done | stub test asserts 25 places |
| Data templates + data dictionary | done | `data/*.csv`, `data/README.md` |
| CI: api tests, web lint/test/build, DB RLS test | written, **not run yet** (no GitHub remote) | `.github/workflows/ci.yml` |
| Env examples, .gitignore, README | done | |
| Missing diagrams (architecture, timeline) | done | `docs/architecture.md` (Mermaid) |
| Free-tier limits | checklist only, **not verified** | `docs/free-tier-checklist.md` |

Bugs found and fixed while finishing Phase 0:
- Joining a room or a group failed with "new row violates row-level security" (the membership row couldn't be read back in the same statement). Fixed in `rm_read` / `gm_read`.
- No profile row was created at signup, so no one could join a room. Added trigger (migration 0002).

## Phases 2–7: not started (UI, map, PWA, push, i18n, admin, evaluation)

Not real yet: no fare/travel-time/metro/OCR data collected — no model output may go in the report.

Run: `cd api && python -m pytest` · `cd web && npx vitest run && npx tsc -b` · `sh supabase/tests/run.sh` (Docker running).
