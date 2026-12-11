-- Pune Pocket v2: 22 tables + row-level security.
-- Plan listed 18; added groups, group_members (F25), push_subscriptions (F16), bill_items, bill_item_claims (F22).
-- PostGIS in its own schema so its ~1,000 functions aren't exposed through the public REST API.
create schema if not exists extensions;
create extension if not exists postgis with schema extensions;

-- ---------- helper predicates (SECURITY DEFINER avoids recursive RLS) ----------
create table hostels (
  id serial primary key, name text not null, curfew time not null,
  gate geography(Point,4326) not null);
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default '', hostel_id int references hostels, language text not null default 'en',
  emergency_contacts jsonb not null default '[]', is_admin bool not null default false);
create table places (
  id serial primary key, name text not null, loc geography(Point,4326) not null, tags text[] not null default '{}',
  price_min int, price_max int, tips text, photos text[] not null default '{}',
  verified bool not null default false);  -- unverified until the team checks hours/prices (data plan)
create table place_hours (
  place_id int references places on delete cascade, weekday smallint check (weekday between 0 and 6),
  opens time not null, closes time not null, primary key (place_id, weekday));
create table events (
  id serial primary key, title text not null, starts_at timestamptz not null, venue text, link text);

create table groups (id uuid primary key default gen_random_uuid(), name text not null,
  created_by uuid not null references profiles default auth.uid());
create table group_members (group_id uuid references groups on delete cascade,
  user_id uuid references profiles on delete cascade, primary key (group_id, user_id));
create table rooms (
  id uuid primary key default gen_random_uuid(), organiser uuid not null references profiles default auth.uid(),
  group_id uuid references groups, outing_date date not null default current_date,
  curfew time not null default '21:30', status text not null default 'planning'
    check (status in ('planning','voting','active','done')),
  chosen_plan uuid, vote_deadline timestamptz);
create table room_members (
  room_id uuid references rooms on delete cascade, user_id uuid references profiles on delete cascade,
  joined_at timestamptz not null default now(), checked_in_at timestamptz,
  shares_location bool not null default false, primary key (room_id, user_id));

create function is_room_member(rid uuid) returns bool language sql security definer stable set search_path = public as
$$ select exists (select 1 from room_members where room_id = rid and user_id = auth.uid()) $$;
create function is_group_member(gid uuid) returns bool language sql security definer stable set search_path = public as
$$ select exists (select 1 from group_members where group_id = gid and user_id = auth.uid()) $$;
create function is_admin() returns bool language sql security definer stable set search_path = public as
$$ select coalesce((select is_admin from profiles where id = auth.uid()), false) $$;

create table private_prefs (
  room_id uuid references rooms on delete cascade, user_id uuid references profiles on delete cascade default auth.uid(),
  budget int not null check (budget > 0), food text not null check (food in ('veg','jain','any')),
  mood text not null check (mood in ('food','shopping','chill','sightseeing')), walk_limit_m int,
  primary key (room_id, user_id));
create table votes (
  room_id uuid references rooms on delete cascade, user_id uuid references profiles on delete cascade default auth.uid(),
  ranking int[] not null, primary key (room_id, user_id));
create table plans (
  id uuid primary key default gen_random_uuid(), room_id uuid not null references rooms on delete cascade,
  stops jsonb not null, vehicles jsonb, leave_by timestamptz);
create table locations (
  room_id uuid references rooms on delete cascade, user_id uuid references profiles on delete cascade default auth.uid(),
  pos geography(Point,4326) not null, at timestamptz not null default now(), primary key (room_id, user_id));
create table expenses (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references groups,
  room_id uuid references rooms, payer uuid not null references profiles default auth.uid(),
  amount numeric(10,2) not null check (amount > 0), description text, category text, receipt_path text,
  created_at timestamptz not null default now());
create table expense_shares (
  expense_id uuid references expenses on delete cascade, user_id uuid references profiles,
  share numeric(10,2) not null check (share >= 0), primary key (expense_id, user_id));
create table bill_items (
  id uuid primary key default gen_random_uuid(), expense_id uuid not null references expenses on delete cascade,
  name text not null, price numeric(10,2) not null);
create table bill_item_claims (
  item_id uuid references bill_items on delete cascade, user_id uuid references profiles default auth.uid(),
  primary key (item_id, user_id));
create table settlements (
  id uuid primary key default gen_random_uuid(), group_id uuid not null references groups,
  from_user uuid not null references profiles, to_user uuid not null references profiles,
  amount numeric(10,2) not null check (amount > 0), paid bool not null default false);
create table fare_quotes (
  id serial primary key, route text not null, vehicle text not null, quoted_at timestamptz not null,
  km numeric, price numeric not null, rainy bool not null default false, source text not null default 'team');
create table trips (
  id serial primary key, route text, vehicle text, km numeric, fare numeric, minutes numeric,
  predicted_fare numeric, started_at timestamptz);                     -- no user id: anonymised for the models
create table crowd_reports (
  id serial primary key, place_id int not null references places, busy smallint not null check (busy between 1 and 5),
  at timestamptz not null default now());                              -- no user id: averages only
create table reviews (
  id serial primary key, place_id int not null references places, user_id uuid not null references profiles default auth.uid(),
  rating smallint not null check (rating between 1 and 5), tip text, approved bool not null default false,
  unique (place_id, user_id));
create table push_subscriptions (
  id serial primary key, user_id uuid not null references profiles default auth.uid(),
  endpoint text not null unique, keys jsonb not null);

-- ---------- row-level security ----------
do $$ declare t text; begin
  foreach t in array array['hostels','profiles','places','place_hours','events','groups','group_members','rooms','room_members',
    'private_prefs','votes','plans','locations','expenses','expense_shares','bill_items','bill_item_claims','settlements',
    'fare_quotes','trips','crowd_reports','reviews','push_subscriptions']
  loop execute format('alter table %I enable row level security', t); end loop; end $$;

-- public reference data: read by everyone, written by admins
create policy r_hostels on hostels for select using (true);
create policy r_places on places for select using (true);
create policy r_hours on place_hours for select using (true);
create policy r_events on events for select using (true);
create policy w_hostels on hostels for all using (is_admin()) with check (is_admin());
create policy w_places on places for all using (is_admin()) with check (is_admin());
create policy w_hours on place_hours for all using (is_admin()) with check (is_admin());
create policy w_events on events for all using (is_admin()) with check (is_admin());

-- profiles: own row only (room-mates get names through room_member_names())
create policy own_profile on profiles for all using (id = auth.uid()) with check (id = auth.uid() and (is_admin = false or is_admin()));
create function room_member_names(rid uuid) returns table (user_id uuid, name text)
  language sql security definer stable set search_path = public as
$$ select p.id, p.name from profiles p join room_members m on m.user_id = p.id where m.room_id = rid and is_room_member(rid) $$;

-- rooms
create policy room_read on rooms for select using (is_room_member(id) or organiser = auth.uid());
create policy room_insert on rooms for insert with check (organiser = auth.uid());
create policy room_update on rooms for update using (organiser = auth.uid());
-- own row first: on join, is_room_member() can't see the row being inserted yet (insert ... returning would fail)
create policy rm_read on room_members for select using (user_id = auth.uid() or is_room_member(room_id));
create policy rm_join on room_members for insert with check (user_id = auth.uid());       -- join via link
create policy rm_self on room_members for update using (user_id = auth.uid());
create policy rm_leave on room_members for delete using (user_id = auth.uid());

-- hidden budgets: owner-only; the group sees only the range
create policy prefs_own on private_prefs for all using (user_id = auth.uid()) with check (user_id = auth.uid() and is_room_member(room_id));
create function room_budget_range(rid uuid) returns int[] language plpgsql security definer stable set search_path = public as $$
declare lo int; n int; begin
  if not is_room_member(rid) then return null; end if;
  select min(budget), count(*) into lo, n from private_prefs where room_id = rid;
  if n < 3 then return null; end if;                    -- 2 people would reveal each other's budget
  return array[lo / 100 * 100, lo / 100 * 100 + 100]; end $$;

-- votes: own ballot private; totals via function
create policy votes_own on votes for all using (user_id = auth.uid()) with check (user_id = auth.uid() and is_room_member(room_id));
create function room_vote_totals(rid uuid) returns table (place_id int, points int)
  language sql security definer stable set search_path = public as
$$ select r.pid, sum(n - 1 - (r.ord - 1))::int from (
     select v.ranking, cardinality(v.ranking) n, x.pid, x.ord
     from votes v, unnest(v.ranking) with ordinality x(pid, ord) where v.room_id = rid and is_room_member(rid)) r(ranking, n, pid, ord)
   group by r.pid order by 2 desc $$;

create policy plans_read on plans for select using (is_room_member(room_id));
create policy plans_write on plans for all using (exists (select 1 from rooms r where r.id = room_id and r.organiser = auth.uid()));

-- live locations: members only, and only while the outing is active, own row writable
create policy loc_read on locations for select using (
  is_room_member(room_id) and exists (select 1 from rooms r where r.id = room_id and r.status = 'active'));
create policy loc_write on locations for all using (user_id = auth.uid()) with check (
  user_id = auth.uid() and exists (select 1 from room_members m where m.room_id = locations.room_id and m.user_id = auth.uid() and m.shares_location)
  and exists (select 1 from rooms r where r.id = locations.room_id and r.status = 'active'));

-- groups / money
create policy g_read on groups for select using (is_group_member(id) or created_by = auth.uid());
create policy g_insert on groups for insert with check (created_by = auth.uid());
create policy gm_read on group_members for select using (user_id = auth.uid() or is_group_member(group_id));
create policy gm_insert on group_members for insert with check (
  user_id = auth.uid() or exists (select 1 from groups g where g.id = group_id and g.created_by = auth.uid()));
create policy exp_all on expenses for all using (is_group_member(group_id)) with check (is_group_member(group_id));
create policy sh_all on expense_shares for all using (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)))
  with check (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)));
create policy bi_all on bill_items for all using (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)))
  with check (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)));
create policy bc_all on bill_item_claims for all using (exists (select 1 from bill_items i join expenses e on e.id = i.expense_id where i.id = item_id and is_group_member(e.group_id)))
  with check (user_id = auth.uid());
create policy set_read on settlements for select using (from_user = auth.uid() or to_user = auth.uid());
create policy set_insert on settlements for insert with check (is_group_member(group_id) and from_user = auth.uid());
create policy set_update on settlements for update using (from_user = auth.uid() or to_user = auth.uid());

-- learning data: team/admin read fare quotes; trips and crowd are write-only for apps, read via aggregates
create policy fq_admin on fare_quotes for all using (is_admin()) with check (is_admin());
create policy trips_insert on trips for insert with check (auth.uid() is not null);
create policy trips_admin on trips for select using (is_admin());
create policy crowd_insert on crowd_reports for insert with check (auth.uid() is not null);
create function crowd_avg(pid int) returns numeric language sql security definer stable set search_path = public as
$$ select round(sum(busy * power(0.5, extract(epoch from now() - at) / 86400 / 14)) /
                 nullif(sum(power(0.5, extract(epoch from now() - at) / 86400 / 14)), 0), 2)
   from crowd_reports where place_id = pid $$;
create policy rev_read on reviews for select using (approved or user_id = auth.uid() or is_admin());
create policy rev_write on reviews for insert with check (user_id = auth.uid() and approved = false);
create policy rev_admin on reviews for update using (is_admin());
create policy push_own on push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- F35: delete my data in one call
create function delete_my_data() returns void language sql security definer set search_path = public as
$$ delete from locations where user_id = auth.uid();
   delete from push_subscriptions where user_id = auth.uid();
   delete from private_prefs where user_id = auth.uid();
   delete from votes where user_id = auth.uid();
   delete from room_members where user_id = auth.uid();
   delete from profiles where id = auth.uid(); $$;
