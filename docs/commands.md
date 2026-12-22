# More commands

Run these from the repository folder unless a line says otherwise. On Windows use Git Bash.

## API with settings

Needed for alerts, suggestions and account deletion. Copy `api/.env.example` to `api/.env` and fill it in first.

```sh
cd api && set -a && . ./.env && set +a && python -m uvicorn main:app --reload   # API on :8000
```

## Tests

```sh
cd api && python -m pytest
cd web && npx vitest run && npm run lint && npm run build
sh supabase/tests/run.sh                      # access rules on a throwaway PostGIS container (used in CI)
python supabase/tests/live_rls.py             # access rules through the local Supabase login and REST API
python supabase/tests/live_alerts.py          # schedule -> API -> encrypted push -> fake phone (API on 0.0.0.0)
```

Every push runs the API, web and database tests on GitHub Actions (`.github/workflows/ci.yml`).

## Test friends on the local database

```sh
python supabase/tests/demo_friends.py join <room_id>   # 2 test friends join and enter budgets
python supabase/tests/demo_friends.py vote <room_id>   # they vote once voting is open
python supabase/tests/demo_friends.py share|sos|back|pay <room_id> <1|2> ...   # friends during an active outing
```

## Model refit and evaluation

```sh
cd api && python -m pocket.retrain            # refit from logged trips (also weekly in .github/workflows/retrain.yml)
cd api && python -m pocket.evaluate           # writes docs/RESULTS.md
node web/scripts/eval-ocr.ts                  # UPI and bill scan accuracy on data/ocr/ (then run evaluate again)
```

No model output goes in the report until it is trained on data the team collected.

## Leave-time alerts

One step per environment. The database then calls the API every minute; free hosts that sleep wake up on the call.

```sh
psql "$DB_URL" -v api_url=https://<api> -f supabase/deploy/alerts_cron.sql
```

## Other documents

- [PROGRESS.md](PROGRESS.md): what is built and how each part was checked
- [WHAT-WE-NEED.md](WHAT-WE-NEED.md): keys, accounts and data, and where each goes
- [data/README.md](../data/README.md): columns of every data file
