# Pune Pocket v2

Group outing planner for hostel students: plan together, get back before curfew, split the bill.
Build plan: `../Pune Pocket — Full Build Plan.md`. Status: `docs/PROGRESS.md`. Keys, accounts and data still needed (and where each goes): `docs/WHAT-WE-NEED.md`.

| Folder | What | Owner |
| --- | --- | --- |
| `web/` | React + Vite + TypeScript + Tailwind + shadcn/ui (PWA later) | Shubham, Shrutika |
| `api/` | Python FastAPI logic service: planner, fares, risk, settle-up | Shreyash, Shruti |
| `supabase/` | Database tables, row-level security, seed data, RLS tests | Shreyash |
| `data/` | Collected datasets + data dictionary | everyone |
| `docs/` | Architecture, timeline, guide note, free-tier checklist | |

## Run it

```sh
# logic service (put SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and VAPID_* in api/.env first: see api/.env.example)
cd api && pip install -r requirements.txt && python -m pytest
cd api && set -a && . ./.env && set +a && python -m uvicorn main:app --reload   # API on :8000

# web app
cd web && npm install && npm run dev          # copy .env.example to .env.local first

# local database (needs Docker Desktop running)
npx supabase start                            # applies migrations + seed.sql
python supabase/tests/live_rls.py             # RLS checks through real Supabase login + REST
sh supabase/tests/run.sh                      # same checks on a throwaway PostGIS (used in CI)
python supabase/tests/demo_friends.py join <room_id>   # 2 test friends join + enter budgets
python supabase/tests/demo_friends.py vote <room_id>   # they vote once voting is open
python supabase/tests/demo_friends.py share|sos|back|pay <room_id> <1|2> ...   # friends during an active outing
python supabase/tests/live_alerts.py          # schedule -> API -> encrypted push -> fake phone (API on 0.0.0.0)
cd api && python -m pocket.retrain           # F28 refit from logged trips (also weekly in .github/workflows/retrain.yml)
cd api && python -m pocket.evaluate          # Phase 7: every row of the Testing table -> docs/RESULTS.md
node web/scripts/eval-ocr.ts                 # UPI + bill scan accuracy on data/ocr/ (then re-run evaluate)
npx supabase stop                             # free the memory when done
```

Every push runs all three test suites on GitHub Actions (`.github/workflows/ci.yml`).

Leave-time alerts need one step per environment: `psql "$DB_URL" -v api_url=https://<api> -f supabase/deploy/alerts_cron.sql`
(the database then calls the API every minute; free hosts that sleep wake up on the call).

## Honesty rules
- Seed places and hostel are **unverified placeholders** until the data team checks them.
- No model output goes in the report until it is trained on data the team collected.
- AI wrote much of this code; every change is reviewed and tested by the team.
