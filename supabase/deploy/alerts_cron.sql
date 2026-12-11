-- F16: ask the API to send due alerts every minute. Run once per environment (not a migration: the URL differs).
--   psql "$DB_URL" -v api_url=https://<your-api>.onrender.com -f supabase/deploy/alerts_cron.sql
-- Locally the API runs on the host, so from the database container: -v api_url=http://host.docker.internal:8000
-- A sleeping free-tier API wakes on the first call; alerts are allowed 30 min to go out, so a cold start is fine.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.unschedule('pune-pocket-alerts') where exists (select 1 from cron.job where jobname = 'pune-pocket-alerts');
select cron.schedule('pune-pocket-alerts', '* * * * *',
  format($$select net.http_post(url := %L, body := '{}'::jsonb, timeout_milliseconds := 60000)$$, :'api_url' || '/alerts/run'));
