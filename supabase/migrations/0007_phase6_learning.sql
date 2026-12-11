-- Phase 6: F27 trip logging, F28 retraining output, F29 crowd reports, F30 reviews, F34 admin, F33 language.

-- ---------- F27 every outing records the actual trip home (anonymised: trips has no user id) ----------
alter table room_members add column left_at timestamptz;
alter table trips add column place_id int references places on delete set null, add column depart_hour smallint;

create function log_trip() returns trigger language plpgsql security definer set search_path = public as $$
declare pl record; last_leg jsonb; mins numeric; my_fare numeric; stop jsonb;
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
  insert into trips(route, vehicle, km, fare, minutes, predicted_fare, started_at, place_id, depart_hour)
  values ((stop->>'name') || ' → hostel',
          case when last_leg->>'mode' = 'ride' then coalesce((select string_agg(k, '+') from jsonb_object_keys(last_leg->'mix') k), 'ride')
               else last_leg->>'mode' end,
          (last_leg->>'km')::numeric, my_fare, round(mins, 1), (last_leg->>'per_person')::numeric, new.left_at,
          (stop->>'id')::int, extract(hour from new.left_at at time zone 'Asia/Kolkata'));
  return new;
end $$;
create trigger log_trip_on_check_in before update of checked_in_at on room_members for each row execute function log_trip();

-- ---------- F28 retrained model parameters (written weekly by the Python job with the service key) ----------
create table model_params (name text primary key, params jsonb not null, n int not null, trained_at timestamptz not null default now());
alter table model_params enable row level security;
create policy mp_read on model_params for select using (true);   -- aggregates only, nothing personal

-- ---------- F29 crowd reports: one tap, averaged per weekday and hour, older reports count less ----------
alter table crowd_reports add column reporter uuid default auth.uid() references profiles on delete set null;
create function crowd_rate_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from crowd_reports where reporter = new.reporter and place_id = new.place_id and at > now() - interval '30 minutes') then
    raise exception 'You already reported this place in the last 30 minutes' using errcode = 'P0001';
  end if;
  new.at := now();                                                   -- no back-dating
  return new;
end $$;
create trigger before_crowd_insert before insert on crowd_reports for each row execute function crowd_rate_limit();
drop policy crowd_insert on crowd_reports;
create policy crowd_insert on crowd_reports for insert with check (reporter = auth.uid());

-- busy level per hour for the given weekday (0 = Sunday), weight halving every 14 days (same as pocket.learn.crowd_level)
create function crowd_by_hour(pid int, dow int) returns table (hour int, level numeric, reports bigint)
language sql security definer stable set search_path = public as $$
  select extract(hour from at at time zone 'Asia/Kolkata')::int,
         round(sum(busy * power(0.5, extract(epoch from now() - at) / 86400 / 14)) / sum(power(0.5, extract(epoch from now() - at) / 86400 / 14)), 1),
         count(*)
  from crowd_reports where place_id = pid and extract(dow from at at time zone 'Asia/Kolkata') = dow
  group by 1 order by 1 $$;

-- ---------- F30 reviews and tips (shown after the team approves them) ----------
alter table reviews add constraint reviews_tip_len check (length(tip) <= 280), add column created_at timestamptz not null default now();
create policy rev_own_update on reviews for update using (user_id = auth.uid()) with check (user_id = auth.uid() and approved = false);
create policy rev_delete on reviews for delete using (user_id = auth.uid() or is_admin());
create function place_ratings() returns table (place_id int, rating numeric, reviews bigint)
language sql security definer stable set search_path = public as $$
  select place_id, round(avg(rating), 1), count(*) from reviews where approved group by place_id $$;
-- approved reviews show a first name only, never the account id
create function place_tips(pid int) returns table (rating smallint, tip text, name text, at timestamptz)
language sql security definer stable set search_path = public as $$
  select r.rating, r.tip, split_part(coalesce(p.name, 'Student'), ' ', 1), r.created_at
  from reviews r left join profiles p on p.id = r.user_id
  where r.place_id = pid and r.approved and coalesce(r.tip, '') <> '' order by r.created_at desc limit 20 $$;
drop policy rev_read on reviews;
create policy rev_read on reviews for select using (user_id = auth.uid() or is_admin());

-- ---------- F34 admin: data-quality warnings ----------
create function data_quality() returns jsonb language plpgsql security definer stable set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'unverified_places', (select count(*) from places where not verified),
    'places_without_hours', (select count(*) from places p where not exists (select 1 from place_hours h where h.place_id = p.id)),
    'places_without_location', (select count(*) from places where loc is null),
    'reviews_waiting', (select count(*) from reviews where not approved),
    'fare_quotes', (select count(*) from fare_quotes),
    'trips_logged', (select count(*) from trips),
    'trips_suspicious', (select count(*) from trips where (fare > 3 * predicted_fare) or (km / nullif(minutes, 0) * 60 > 60)),
    'models', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n, 'trained_at', trained_at)), '[]') from model_params));
end $$;

-- ---------- F33 language ----------
alter table profiles add constraint profiles_language_check check (language in ('en', 'hi', 'mr'));
