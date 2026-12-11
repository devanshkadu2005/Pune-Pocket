-- Phase 7: keep what the app predicted when the group left, so return-time accuracy and the late-risk meter
-- can be evaluated on real trips (Testing and evaluation table). Still anonymous: trips has no user id.
alter table room_members add column left_prediction jsonb;   -- {"p90_min": 38, "risk": 0.12} shown when "We're leaving now" was tapped
alter table trips add column predicted_p90 numeric, add column risk_at_leave numeric check (risk_at_leave between 0 and 1),
  add column late bool;

create or replace function log_trip() returns trigger language plpgsql security definer set search_path = public as $$
declare pl record; last_leg jsonb; mins numeric; my_fare numeric; stop jsonb; r record; curfew_at timestamptz;
begin
  if new.checked_in_at is null or old.checked_in_at is not null or new.left_at is null then return new; end if;
  mins := extract(epoch from new.checked_in_at - new.left_at) / 60;
  if mins < 3 or mins > 240 then return new; end if;                -- clearly not a trip home (forgot to tap, or tapped twice)
  select * into pl from plans where room_id = new.room_id order by created_at desc limit 1;
  if pl is null then return new; end if;
  stop := pl.summary->'stops'->-1;
  last_leg := (select l from jsonb_array_elements(pl.summary->'legs') l where l->>'to' = 'home' limit 1);
  select sum(s.share) into my_fare from expense_shares s join expenses e on e.id = s.expense_id
    where e.room_id = new.room_id and e.category = 'travel' and s.user_id = new.user_id and e.created_at >= new.left_at - interval '2 hours';
  select outing_date, curfew into r from rooms where id = new.room_id;
  curfew_at := ((r.outing_date + r.curfew) + case when r.curfew < '12:00' then interval '1 day' else interval '0' end) at time zone 'Asia/Kolkata';
  insert into trips(route, vehicle, km, fare, minutes, predicted_fare, started_at, place_id, depart_hour,
                    predicted_p90, risk_at_leave, late)
  values ((stop->>'name') || ' → hostel',
          case when last_leg->>'mode' = 'ride' then coalesce((select string_agg(k, '+') from jsonb_object_keys(last_leg->'mix') k), 'ride')
               else last_leg->>'mode' end,
          (last_leg->>'km')::numeric, my_fare, round(mins, 1), (last_leg->>'per_person')::numeric, new.left_at,
          (stop->>'id')::int, extract(hour from new.left_at at time zone 'Asia/Kolkata'),
          (new.left_prediction->>'p90_min')::numeric, (new.left_prediction->>'risk')::numeric, new.checked_in_at > curfew_at);
  return new;
end $$;

-- F35: crowd reports now carry who sent them, so people can see and export their own (others' stay hidden).
create policy crowd_own_read on crowd_reports for select using (reporter = auth.uid());
create or replace function export_my_data() returns jsonb language sql stable set search_path = public as $$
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
    'expenses', (select coalesce(jsonb_agg(jsonb_build_object('date', e.created_at, 'description', e.description,
                   'category', e.category, 'bill', e.amount, 'you_paid', s.paid, 'your_share', s.share)), '[]')
                 from expense_shares s join expenses e on e.id = s.expense_id where s.user_id = auth.uid()),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('date', x.created_at, 'amount', x.amount, 'paid', x.paid,
                   'direction', case when x.from_user = auth.uid() then 'you paid' else 'you were paid' end)), '[]')
                 from settlements x where auth.uid() in (x.from_user, x.to_user)),
    'crowd_reports', (select coalesce(jsonb_agg(jsonb_build_object('place_id', x.place_id, 'busy', x.busy, 'at', x.at)), '[]')
                      from crowd_reports x where x.reporter = auth.uid()),
    'push_devices', (select count(*) from push_subscriptions x where x.user_id = auth.uid())) $$;

-- ---------- fixes from break-test round 1 ----------
-- Deleting an account failed for anyone who had shared a bill: the totals check ran as the auth service, which may not read expenses.
create or replace function check_expense_totals() returns trigger language plpgsql security definer set search_path = public as $$
declare eid uuid; amt numeric; s numeric; p numeric;
begin
  if tg_table_name = 'expenses' then eid := new.id; else eid := coalesce(new.expense_id, old.expense_id); end if;
  select amount into amt from expenses where id = eid;
  if amt is null then return null; end if;                       -- expense deleted: nothing to check
  select coalesce(sum(share), 0), coalesce(sum(paid), 0) into s, p from expense_shares where expense_id = eid;
  if s <> amt or p <> amt then
    raise exception 'Shares (₹%) and payments (₹%) must both add up to the bill (₹%)', s, p, amt using errcode = '23514';
  end if;
  return null;
end $$;

-- A profile goes only with its account (POST /account/delete): deleting just the profile left a broken login behind.
drop policy own_profile on profiles;
create policy own_profile_read on profiles for select using (id = auth.uid());
create policy own_profile_update on profiles for update using (id = auth.uid())
  with check (id = auth.uid() and (is_admin = false or is_admin()));   -- no self-promotion to admin
revoke execute on function delete_my_data() from public, anon, authenticated;

-- Moving a membership to another room skipped joining that room's money group; members only update their own outing fields.
create function membership_fixed() returns trigger language plpgsql as $$
begin
  if new.room_id <> old.room_id or new.user_id <> old.user_id then
    raise exception 'Leave and join instead' using errcode = '42501'; end if;
  return new;
end $$;
create trigger membership_fixed before update on room_members for each row execute function membership_fixed();

-- Size limits on free text people type (a 5,000-character name broke every list it appeared in).
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name)
    values (new.id, left(trim(coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', '')), 60));
  return new;
end $$;
alter table profiles add constraint profile_name_len check (char_length(name) <= 60),
  add constraint contacts_size check (pg_column_size(emergency_contacts) < 4000);
alter table rooms add constraint room_title_len check (char_length(title) <= 80);

-- Same expense sent twice (lost reply, outbox retry, double tap) is stored once.
alter table expenses add column client_id uuid;
create unique index expenses_client_id on expenses(client_id) where client_id is not null;
drop function add_expense(uuid, uuid, numeric, text, text, jsonb, jsonb);
create function add_expense(p_group uuid, p_room uuid, p_amount numeric, p_description text, p_category text,
                            p_people jsonb, p_items jsonb default '[]', p_client_id uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare eid uuid; k text; v jsonb; it jsonb; iid uuid; u text; top uuid;
begin
  -- the phone sends the same id again when a reply was lost (outbox retry, double tap): same expense, stored once
  if p_client_id is not null then
    perform pg_advisory_xact_lock(hashtext(p_client_id::text));
    select id into eid from expenses where client_id = p_client_id and created_by = auth.uid();
    if eid is not null then return eid; end if;
  end if;
  if not is_group_member(p_group) then raise exception 'Not in this group' using errcode = '42501'; end if;
  if p_room is not null and not exists (select 1 from rooms where id = p_room and group_id = p_group) then
    raise exception 'That outing is not in this group' using errcode = '42501'; end if;
  if jsonb_typeof(p_people) <> 'object' or p_people = '{}' then raise exception 'Say who paid and who shares' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(p_people) loop
    if not exists (select 1 from group_members where group_id = p_group and user_id = k::uuid) then
      raise exception 'Everyone in the split must be in the group' using errcode = '42501'; end if;
  end loop;
  if (select sum(coalesce((value->>'share')::numeric, 0)) from jsonb_each(p_people)) <> p_amount
     or (select sum(coalesce((value->>'paid')::numeric, 0)) from jsonb_each(p_people)) <> p_amount then
    raise exception 'Shares and payments must both add up to the bill' using errcode = '23514'; end if;
  select (key)::uuid into top from jsonb_each(p_people) order by (value->>'paid')::numeric desc nulls last limit 1;
  insert into expenses(group_id, room_id, payer, amount, description, category, client_id)
    values (p_group, p_room, top, p_amount, nullif(trim(p_description), ''), coalesce(nullif(p_category, ''), 'other'), p_client_id)
    returning id into eid;
  for k, v in select * from jsonb_each(p_people) loop
    insert into expense_shares(expense_id, user_id, paid, share)
      values (eid, k::uuid, coalesce((v->>'paid')::numeric, 0), coalesce((v->>'share')::numeric, 0));
  end loop;
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]')) loop
    insert into bill_items(expense_id, name, price) values (eid, left(it->>'name', 80), (it->>'price')::numeric) returning id into iid;
    for u in select jsonb_array_elements_text(coalesce(it->'users', '[]')) loop
      if not (p_people ? u) then raise exception 'Item claimed by someone outside the split' using errcode = '22023'; end if;
      insert into bill_item_claims(item_id, user_id) values (iid, u::uuid) on conflict do nothing;
    end loop;
  end loop;
  return eid;
end $$;
revoke execute on function add_expense from public, anon;

-- Many crowd reports fired at the same instant all passed the 30-minute check: one person + place is checked one at a time.
create or replace function crowd_rate_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.at := now();
  perform pg_advisory_xact_lock(hashtext('crowd:' || coalesce(new.reporter::text, '') || ':' || new.place_id));
  if exists (select 1 from crowd_reports where reporter = new.reporter and place_id = new.place_id and at > now() - interval '30 minutes') then
    raise exception 'You already reported this place in the last 30 minutes';
  end if;
  return new;
end $$;
