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

## Phase 2 — plan together: COMPLETE

Walked through in the browser at phone size (375×812) on the local stack, with two scripted friends
(`supabase/tests/demo_friends.py`). Result matched the plan's story: 3 people → "Plan for ₹400–500 each", FC Road won 4–3–2.

| Feature | State | Evidence |
| --- | --- | --- |
| F1 group rooms: create, WhatsApp link, QR code, join from link, live member list (Realtime) | done | browser walk-through; joins from other phones appeared without reload; `live_rls.py` |
| F1 login | email + password done; **Google button built but not set up** (needs a Google OAuth client ID in Supabase) | browser |
| F2 hidden budgets: private form, range only at 3+ budgets | done | browser + both RLS suites |
| F3 preferences: food, mood, walking limit (private) | done (planner uses them from Phase 3) | browser |
| F4 group voting: organiser shortlists 2–6 places, everyone ranks, Borda in DB, ballots private, ties → cheaper, organiser closes (or any member after deadline), no votes after close | done | browser + `rls_test.sql` + `live_rls.py` |
| F6 hostel profile: pick hostel, curfew pre-fills the outing, organiser can change it (late pass) | done (hostel itself is a placeholder) | browser |
| F13 discovery: mood filter, "open now" (incl. past-midnight hours), unverified badge, discount/best-time fields | done; **no photos yet** (none collected) and no verified hours in seed | `phase2.test.ts`, browser with temporary hours |
| F14 events board: upcoming only | done; events are added by SQL/dashboard until the admin panel (Phase 6) | browser with temporary events |

Found and fixed during the checks: checkboxes had no accessible names; room briefly showed "0 of 0 voted" while loading;
dates were US-format (now `14 Dec 2026, 6:30 pm`).

Not verified: live "someone voted / saved prefs" broadcast between two real phones (scripted friends don't send it;
joins and status changes were verified live).

## Phase 3 — plan the evening: COMPLETE

Walked through at phone size on the local stack: organiser + 2 scripted friends, curfew map → shortlist → vote →
Vaishali won → the planner built "Vaishali 17:34–18:34 → Tulsi Baug 18:46–19:46, leave by 20:39 at the latest,
home 20:21, about ₹148 each" and the organiser saved it for the group.

| Feature | State | Evidence |
| --- | --- | --- |
| F7 curfew map: half the spare time each way, shaded zone, each place checked with there + worst-case back times, tap a place to shortlist it | done. Zone is a **distance-based circle** until an ORS key is set (then real road isochrones, cached); travel times are **distance estimates** until `travel_times.csv` is filled (then used automatically) | `test_phase3.py`; browser: 18:30 start → 38 min each way, 14 fit / 11 too far |
| F8 itinerary: exact search around the voted winner, opening hours, budget after transport, food/walk/mood prefs | done | `test_phase3.py` (winner kept, far fort dropped, stops in order, home before curfew − buffer) |
| F9 transport per leg: cheapest ride mix that isn't much slower than the fastest, walk for short hops, metro once sheets are filled | done on **placeholder fares** (`data/fare_defaults.json`) until fare quotes are collected; buses left out until `pmpml_buses.csv` exists | `test_phase3.py`, `test_algos.py` |
| F10 vehicle split shown per leg (e.g. "1 auto", "2 autos + 1 bike") | done | `phase3.test.ts` |
| F11 weather: Open-Meteo forecast for the outing hours; rain → roads slower, no bike taxis, leave 10 min earlier, outdoor-only places ranked lower | done; the rain penalty is the fixed one from Phase 1 until rainy-day data exists | `test_phase3.py` (forecast parsing, offline fallback, indoor preferred) |
| F12 what-if: leave time, late-pass curfew and weather sliders re-plan (debounced) | done | browser: 19:00 start → clear "doesn't fit" message; 23:30 late pass → 4 stops |
| Saved plan: organiser only; members read it live; outsiders see nothing; group prefs only as a combined view (3+ people) | done | `rls_test.sql`, `live_rls.py` |

Found and fixed during the checks: map zone was bigger than the map view (now zooms to it); "leave by" vs "home by"
looked contradictory (now "latest" vs "planned"); the "doesn't fit" message was tagged as an estimate (now an alert);
one 682 KB bundle (room screen now loads on demand: 144 KB gzipped first load).

Every number the planner shows today is built on placeholders: fares, travel times, opening hours, prices and
place coordinates are not collected yet, and the screen says so under each plan.

## Phase 4 — curfew guardian and privacy: COMPLETE

Walked through at phone size on the local stack (organiser in the browser, 2 scripted friends, 4:30 am late pass so the
clock was real): start the outing → "Leave in 1 h 4 min", 0% late risk → buddy check flagged "Shrutika is 1108 m away"
live → a friend's SOS appeared live with map and 112 → running-late message to the warden pre-filled with 03:15 →
"I'm back" warned "7.3 km from the hostel" → when all 3 were back the outing ended and every position was deleted →
download my data → delete my account (the outing passed to a friend).

| Feature | State | Evidence |
| --- | --- | --- |
| F15 countdown + risk meter: from my live position, or the plan's last stop; risk = chance the trip home takes longer than the time left | done; risk uses the (typical, 1-in-10 worst) range with a normal curve **until real trips are logged**, then the plan's "share of past trips" | `test_phase4.py`, browser |
| F16 alerts at −30, −15, 0 and +5 min around leave time, plus SOS; each once, only to people not back | done: database decides (`due_alerts`), API sends encrypted Web Push, `pg_cron` + `pg_net` call it every minute | `rls_test.sql`; `live_alerts.py` runs the whole chain to a fake phone that decrypts the message; **not tested on a real phone** (the test browser blocks notifications) |
| F17 running late: WhatsApp to the first emergency contact with the new arrival time | done | browser (`wa.me/919822012345`, "reach the hostel by 03:15") |
| F18 buddy check: opt-in, members only, only while the outing is active, deleted at "I'm back" / outing end | done; sharing only runs **while the app is open** (browsers stop it on a locked phone; alerts cover that) | `rls_test.sql`, browser |
| F19 SOS: dials 112, shows the room a banner with the location, pushes to members, lets you send the location to your contacts; closed by "I'm safe" or check-in | done | `rls_test.sql`, `live_alerts.py`, browser |
| F20 check-in board, with a distance check against the hostel gate; outing ends when all are back | done | `rls_test.sql`, browser |
| F35 privacy: location off by default, download my data, delete my account (outings handed over, personal rows deleted) | done; **an account with shared expenses can't be deleted yet** (Phase 5 decides how expenses are kept) | `rls_test.sql`, `live_alerts.py`, browser |

Found and fixed during the checks: one unreachable phone stopped every other alert in the run; push devices and
reviews blocked account deletion; the planner's sliders broke for curfews after midnight; an SOS stayed on screen after
its sender was back; sign-out after account deletion hit the server with a dead session; the DB test runner could start
before PostGIS finished setting up.

## Phase 5 — money: COMPLETE

Walked through at phone size (organiser in the browser, 2 scripted friends): ₹450 dinner split equally → ₹300 cab
paid by two people (₹200 + ₹100), split 50/30/20% → a bill photo read **on the phone** by Tesseract.js (3 items, total
₹294 found), items tapped per person → balances +₹560 / −₹161 / −₹399, matching a hand calculation → a friend said
"I've paid ₹161", the organiser confirmed, the friend showed as settled → CSV export → deleting the account was refused
with "Settle up first".

| Feature | State | Evidence |
| --- | --- | --- |
| F21 UPI screenshot scan: amount and payee filled in, user confirms | done (on-device OCR) | `lib.test.ts` parser; OCR **not yet measured on real screenshots** (needs the OCR test set) |
| F22 bill item split: photo → items → tap who had what → tax/service in proportion | done; one phone assigns items at the table (claims are stored per person) | `phase5.test.ts`, browser |
| F23 equal / shares / % / exact / several payers | done; every split is exact to the paisa, and the database refuses any expense whose shares or payments don't add up | `phase5.test.ts`, `rls_test.sql` |
| F24 settle up + UPI pay link + mark paid | done; the payer says "paid", only the person paid can confirm, amounts can't be edited | `rls_test.sql`, browser |
| F25 friend-group tab across outings | done; every outing has a group, and a new outing can reuse one | `rls_test.sql`, `live_rls.py` |
| F26 spend insights: this month vs budget, by category, by month, CSV, print to PDF | done | browser |
| F35 account deletion with money | decided: refused while you owe or are owed anything; afterwards your history stays as "Deleted user" so everyone else's balances still add up | `rls_test.sql`, browser |

Found and fixed during the checks: anyone who knew a group's id could add themselves to it and read its expenses (now
membership only comes from joining an outing); a waiting payment could be confirmed twice; the category picker kept the
last expense's category; CSV dates and month totals used UTC instead of Indian time.

## Phase 6 — learning, offline app, languages, admin: COMPLETE

Walked through at phone size: "cheap chill evening for 4, veg, back by 9:30" filled ₹300 / veg / chill → switched the
app to Hindi and Marathi → started an outing, tapped "We're leaving now" and "I'm back" 29 minutes later → one
anonymous trip appeared in the admin's data-quality panel → reported FC Road busy (4/5); a second report within 30
minutes was refused → rated FC Road with a tip, the admin approved it, it showed on Discover with a first name only →
the admin saved hours and verified the place → with the network cut, an expense was saved on the phone and sent when it
came back; balances, settle-up and history still showed offline → after a friend rated places, "Picked for you" showed
places from students with similar ratings → the weekly retraining job ran against the real database.

| Feature | State | Evidence |
| --- | --- | --- |
| F27 trip logging: "We're leaving now" + "I'm back" + the ride expense → one anonymous trip | done; trips under 3 or over 240 minutes are ignored | `rls_test.sql`, browser |
| F28 weekly retraining: clean trips → per-place time ranges + fare correction per vehicle | done (`pocket/retrain.py`, GitHub Actions every Monday); nothing changes until a place or vehicle has 5 clean trips | `test_phase6.py`; ran on the local database |
| F29 crowd reports: one tap, chart by hour for today's weekday, older reports count less | done; one report per person per place per 30 min, no back-dating | `rls_test.sql`, browser |
| F30 reviews and tips, moderated | done; tips show a first name only | `rls_test.sql`, browser |
| F31 "students like you" picks | done; new users get picks from their usual moods; places with no rating link are never picked | `test_phase6.py`, browser |
| F32 installable + offline | done: manifest + icons, app shell cached by the service worker, last-seen data cached by the app, expenses queued offline | browser (network cut by test code); **not yet installed on a real phone** |
| F33 English, Hindi, Marathi | done for navigation and the outing-night actions; other text stays English. **The Hindi and Marathi are a first draft: a native speaker must check them** | `phase6.test.ts`, browser |
| F34 admin panel | done: data quality, review moderation, hours, verification, events; every write is also checked by the database | `rls_test.sql`, browser |
| F5 talk-to-plan | done on the phone with no AI service, so nothing personal leaves the device (Gemini not needed) | `phase6.test.ts`, browser |

Found and fixed during the checks: the service worker could not reach the database from the browser, so every read
failed (data caching moved into the app); read-only database functions were not cached offline (now read with GET);
"Picked for you" showed places with no similarity at all; the API's auto-reload kept serving old code.

To make someone an admin: run `update profiles set is_admin = true where id = '<their user id>';` in the Supabase SQL editor.

## Phase 7 — evaluation, demo, report: COMPLETE (numbers wait for collected data)

| Piece | State |
| --- | --- |
| `python -m pocket.evaluate` → docs/RESULTS.md, one line per row of the plan's Testing table | done; a row with no data says what to collect, never an estimate |
| Settle-up vs brute-force minimum | measured: optimal in every one of 300 random groups with any amounts; with round ₹50 amounts, optimal in 93%, at most 1 extra payment |
| Fare accuracy (80/20 split), return-time accuracy, late-risk meter | scripts done; trips now keep the worst case and risk shown at leave time, and whether they were late |
| Planner quality (10 paper scenarios), SUS + timing | scripts done; templates in data/planner_scenarios.json and data/sus_responses.csv |
| UPI and bill scan (`node web/scripts/eval-ocr.ts`) | done; runs the phone's own OCR and parsers |
| 3-minute demo script, report-change checklist, field-test log | docs/demo-script.md, docs/report-checklist.md, docs/field-test.md |

Found by the evaluation and fixed: Tesseract reads a large ₹ as "3" (₹1,250.50 → 31,250.50), so UPI amounts were
missed. Both parsers now accept an amount alone on its line and drop that misread digit above ₹20,000 (the amount is
always shown for the user to confirm). Tried on a made-up screenshot and bill only; the real 30 + 15 images are still to collect.

Not real yet: no fare/travel-time/metro/OCR data collected — no model output may go in the report.

## Hardening — break tests and redesign

`python supabase/tests/break_test.py 1|2` attacks the running stack (local Supabase + API) and prints every finding.
Round 1: permissions matrix, API fuzzing, money invariants, races, injection, forged tokens, replay.
Round 2: mass assignment, side channels (counts, embeds, error differences), oversized data, back-dated times,
out-of-order voting and outing steps, Unicode tricks, API pressure; then round 1 again at 5x load.

Found and fixed:
- **Round 1:**
  - NaN in a request crashed the error handler.
  - A 20,000-person settle-up hung the server.
  - A user could delete their own profile row, move a membership to another outing, or store a huge name.
  - A replayed expense was stored twice.
  - Two crowd reports at once got past the one-per-hour limit.
  - CSV export ran spreadsheet formulas.
  - A corrupt offline queue crashed the app.
  - Account deletion failed for anyone who had shared a bill.
- **Round 2:**
  - Members could back-date leave and arrival times, which would put fake trips in the retraining data. Times are now stamped by the server and set once.
  - An organiser who left still owned the outing. It now passes to whoever joined first.
  - Outing dates of year 1900 or 9999 were accepted.
  - Shortlists of 100,000 places and bills with 20,000 items were stored.
  - Names that were blank, invisible-only, or contained a right-to-left override were accepted.
  - Settle-up looped forever (eating memory) when balances didn't add up to zero. This affected both the API and the browser.
- **Local dev server:** under a 1,500-request burst, Windows' Proactor event loop closed the listening socket for good. That bug is Windows-only, and the deploy target is Linux. Run the API with `--reload` or `--workers 2` locally; both use the selector loop.

Redesign (Hallmark, theme "Dose"):
- Warm paper, one green, Schibsted Grotesk, Instrument Sans and DM Mono, with fonts bundled for offline.
- A phone tab bar.
- Outings as bands tinted by stage.
- On the night, the outing opens on a leave-by slip; settle-up shows pay slips.
- Design lint went from 36 failures to 0, with all 16 links and 103 handlers kept.

Run: `cd api && python -m pytest` · `cd web && npx vitest run && npx tsc -b` · `sh supabase/tests/run.sh` (Docker running).
