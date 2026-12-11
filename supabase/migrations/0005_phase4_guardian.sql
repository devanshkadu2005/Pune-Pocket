-- Phase 4: curfew guardian (F15 countdown, F16 alerts, F18 buddy check, F19 SOS, F20 check-in) and F35 privacy.

-- Plain lat/lng for the app (the planner tables got the same in 0004).
alter table locations
  add column lat double precision generated always as (st_y(pos::geometry)) stored,
  add column lng double precision generated always as (st_x(pos::geometry)) stored;

-- F19 SOS: shown to the room at once (Realtime) and pushed to everyone else in it by the alert sender.
create table sos_alerts (
  id bigserial primary key, room_id uuid not null references rooms on delete cascade,
  user_id uuid not null references profiles on delete cascade default auth.uid(),
  pos geography(Point,4326), at timestamptz not null default now(), resolved_at timestamptz,
  lat double precision generated always as (st_y(pos::geometry)) stored,
  lng double precision generated always as (st_x(pos::geometry)) stored);
alter table sos_alerts enable row level security;
create policy sos_read on sos_alerts for select using (is_room_member(room_id));
create policy sos_raise on sos_alerts for insert with check (user_id = auth.uid() and is_room_member(room_id));
create policy sos_resolve on sos_alerts for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- F20 "I'm back": checking in also stops location sharing, deletes the last position (F18 privacy) and closes my SOS.
-- When everyone is back the outing ends, which hides and deletes every remaining position.
create function on_check_in() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.checked_in_at is not null and old.checked_in_at is null then
    new.shares_location := false;
    delete from locations where room_id = new.room_id and user_id = new.user_id;
    update sos_alerts set resolved_at = now() where room_id = new.room_id and user_id = new.user_id and resolved_at is null;
  end if;
  return new;
end $$;
create trigger check_in before update on room_members for each row execute function on_check_in();

create function end_when_all_back() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.checked_in_at is not null and not exists (
      select 1 from room_members where room_id = new.room_id and checked_in_at is null) then
    update rooms set status = 'done' where id = new.room_id and status = 'active';
  end if;
  return null;
end $$;
create trigger all_back after update of checked_in_at on room_members for each row execute function end_when_all_back();

create function on_room_done() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'done' then
    delete from locations where room_id = new.id;
    update room_members set shares_location = false where room_id = new.id;
    update sos_alerts set resolved_at = now() where room_id = new.id and resolved_at is null;
  end if;
  return null;
end $$;
create trigger room_done after update of status on rooms for each row execute function on_room_done();

-- F16 alerts. Which alerts are due, sent at most once each, to members who aren't back yet:
-- 30 and 15 min before the saved plan's leave-by time, at it, 5 min after it, plus any SOS in the room.
-- Only the server (service role) may call it: the result contains push endpoints.
create table alerts_sent (
  room_id uuid references rooms on delete cascade, kind text, user_id uuid references profiles on delete cascade,
  at timestamptz not null default now(), primary key (room_id, kind, user_id));
alter table alerts_sent enable row level security; -- no policies: server only

create function due_alerts() returns table (user_id uuid, endpoint text, keys jsonb, title text, body text, url text)
  language sql volatile security definer set search_path = public as $$
  with lp as (
    select distinct on (room_id) room_id, leave_by from plans where leave_by is not null order by room_id, created_at desc),
  slots(kind, off, title) as (values
    ('leave-30', -30, 'Leave in 30 minutes'), ('leave-15', -15, 'Leave in 15 minutes'),
    ('leave-0', 0, 'Time to leave now'), ('late', 5, 'You''re late leaving')),
  due as (
    select r.id as room_id, s.kind, m.user_id, s.title,
           'Leave by ' || to_char(lp.leave_by at time zone 'Asia/Kolkata', 'HH24:MI') || ' to make curfew.' as body
    from rooms r join lp on lp.room_id = r.id cross join slots s join room_members m on m.room_id = r.id
    where r.status = 'active' and m.checked_in_at is null
      and now() >= lp.leave_by + s.off * interval '1 minute'
      and now() < lp.leave_by + (s.off + 30) * interval '1 minute'   -- never send a stale alert after downtime
    union all
    select a.room_id, 'sos:' || a.id, m.user_id, 'SOS from ' || coalesce(nullif(p.name, ''), 'a friend'),
           'Open the outing to see where they are.'
    from sos_alerts a join profiles p on p.id = a.user_id
      join room_members m on m.room_id = a.room_id and m.user_id <> a.user_id
    where a.resolved_at is null and a.at > now() - interval '30 minutes'),
  fresh as (
    insert into alerts_sent (room_id, kind, user_id) select room_id, kind, user_id from due
    on conflict do nothing returning room_id, kind, user_id)
  select f.user_id, ps.endpoint, ps.keys, d.title, d.body, '/#/room/' || f.room_id
  from fresh f join due d using (room_id, kind, user_id) join push_subscriptions ps on ps.user_id = f.user_id $$;
revoke execute on function due_alerts() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then revoke execute on function due_alerts() from anon, authenticated; end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function due_alerts() to service_role; end if;
end $$;

-- F35 delete my data: the account is deleted through the API (Supabase admin endpoint); profiles cascade from it.
-- Outings and groups I organise pass to the longest-standing other member, or are deleted if nobody is left.
create function hand_over_on_delete() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update rooms r set organiser = m.user_id
    from (select distinct on (room_id) room_id, user_id from room_members where user_id <> old.id order by room_id, joined_at) m
    where r.organiser = old.id and m.room_id = r.id;
  delete from rooms where organiser = old.id;
  update groups g set created_by = m.user_id
    from (select distinct on (group_id) group_id, user_id from group_members where user_id <> old.id order by group_id, user_id) m
    where g.created_by = old.id and m.group_id = g.id;
  delete from groups where created_by = old.id;
  return old;
end $$;
create trigger before_profile_delete before delete on profiles for each row execute function hand_over_on_delete();
-- Push devices and reviews are personal data: they go with the account.
alter table push_subscriptions drop constraint push_subscriptions_user_id_fkey,
  add constraint push_subscriptions_user_id_fkey foreign key (user_id) references profiles on delete cascade;
alter table reviews drop constraint reviews_user_id_fkey,
  add constraint reviews_user_id_fkey foreign key (user_id) references profiles on delete cascade;

-- F35 download my data: runs as the caller, so row-level security limits it to their own rows.
create function export_my_data() returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'exported_at', now(),
    'profile', (select to_jsonb(p) from profiles p where p.id = auth.uid()),
    'outings', (select coalesce(jsonb_agg(jsonb_build_object('title', r.title, 'date', r.outing_date,
                  'joined_at', m.joined_at, 'checked_in_at', m.checked_in_at)), '[]')
                from room_members m join rooms r on r.id = m.room_id where m.user_id = auth.uid()),
    'preferences', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id'), '[]') from private_prefs x where x.user_id = auth.uid()),
    'votes', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id'), '[]') from votes x where x.user_id = auth.uid()),
    'shared_locations', (select coalesce(jsonb_agg(jsonb_build_object('room_id', x.room_id, 'lat', x.lat, 'lng', x.lng, 'at', x.at)), '[]')
                         from locations x where x.user_id = auth.uid()),
    'sos', (select coalesce(jsonb_agg(jsonb_build_object('room_id', x.room_id, 'lat', x.lat, 'lng', x.lng, 'at', x.at)), '[]')
            from sos_alerts x where x.user_id = auth.uid()),
    'reviews', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id'), '[]') from reviews x where x.user_id = auth.uid()),
    'push_devices', (select count(*) from push_subscriptions x where x.user_id = auth.uid())) $$;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table locations, sos_alerts;
  end if;
end $$;
