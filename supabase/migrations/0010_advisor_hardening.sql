-- From Supabase's security advisor on the live project.
-- Trigger functions are not meant to be called through the API (/rest/v1/rpc/...). Triggers still fire:
-- Postgres checks EXECUTE only when a trigger is created, not when it runs.
do $$ declare f text; begin
  foreach f in array array['check_expense_totals','crowd_rate_limit','end_when_all_back','hand_over_on_delete','hand_over_room',
    'handle_new_user','join_room_group','log_trip','on_check_in','on_room_done','room_group','room_group_fixed',
    'membership_fixed','stamp_trip_times','bill_items_cap']
  loop
    execute format('revoke execute on function public.%I() from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function public.%I() from anon, authenticated', f); end if;
  end loop;
end $$;

-- Pin the search path so a caller's own schema can't shadow the tables these read.
alter function public.room_group_fixed() set search_path = public;
alter function public.membership_fixed() set search_path = public;
alter function public.stamp_trip_times() set search_path = public;
alter function public.bill_items_cap() set search_path = public;
