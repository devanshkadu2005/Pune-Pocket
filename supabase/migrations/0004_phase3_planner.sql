-- Phase 3: plain lat/lng for the app and the planner, outing start point, group preferences, saved plans.

alter table places
  add column lat double precision generated always as (st_y(loc::geometry)) stored,
  add column lng double precision generated always as (st_x(loc::geometry)) stored,
  add column stay_min int check (stay_min between 10 and 300);
alter table hostels
  add column lat double precision generated always as (st_y(gate::geometry)) stored,
  add column lng double precision generated always as (st_x(gate::geometry)) stored;

-- Where the outing starts and ends: the organiser's hostel gate.
alter table rooms add column hostel_id int references hostels;

-- What the planner needs from everyone's private preferences, without revealing any one person's:
-- strictest food rule, the list of moods, the shortest walking limit, and the budget floor.
-- Same 3-person rule as the budget range.
create function room_group_prefs(rid uuid)
  returns table (food text, moods text[], walk_limit_m int, budget int, people int)
  language sql security definer stable set search_path = public as
$$ select case when bool_or(p.food = 'jain') then 'jain' when bool_or(p.food = 'veg') then 'veg' else 'any' end,
          array_agg(p.mood), min(p.walk_limit_m), min(p.budget) / 100 * 100, count(*)::int
   from private_prefs p
   where p.room_id = rid and is_room_member(rid)
   having count(*) >= 3 $$;

alter table plans add column summary jsonb not null default '{}', add column created_at timestamptz not null default now();

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table plans;
  end if;
end $$;
