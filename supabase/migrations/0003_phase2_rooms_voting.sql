-- Phase 2: room flow (planning -> voting -> decided), ballot validation, discovery fields, realtime.

alter table places add column student_discount text, add column best_time text;

alter table rooms
  add column title text not null default 'Outing',
  add column shortlist int[] not null default '{}',
  add column winner_place int references places;
alter table rooms drop constraint rooms_status_check;
alter table rooms add constraint rooms_status_check check (status in ('planning','voting','decided','active','done'));

-- A ballot must rank exactly the room's shortlist, and only while voting is open.
create function valid_ballot(rid uuid, ranking int[]) returns bool language sql security definer stable set search_path = public as
$$ select exists (select 1 from rooms r where r.id = rid and r.status = 'voting' and is_room_member(rid)
     and cardinality(ranking) = cardinality(r.shortlist) and ranking @> r.shortlist and ranking <@ r.shortlist) $$;

drop policy votes_own on votes;
create policy votes_read on votes for select using (user_id = auth.uid());
create policy votes_insert on votes for insert with check (user_id = auth.uid() and valid_ballot(room_id, ranking));
create policy votes_update on votes for update using (user_id = auth.uid()) with check (user_id = auth.uid() and valid_ballot(room_id, ranking));

-- Borda totals; ties go to the cheaper place (plan, Algorithms #7).
create or replace function room_vote_totals(rid uuid) returns table (place_id int, points int)
  language sql security definer stable set search_path = public as
$$ select x.pid, sum(cardinality(v.ranking) - x.ord)::int
   from votes v cross join unnest(v.ranking) with ordinality x(pid, ord)
   left join places p on p.id = x.pid
   where v.room_id = rid and is_room_member(rid)
   group by x.pid, p.price_min
   order by 2 desc, p.price_min asc nulls last, x.pid $$;

create function room_ballot_count(rid uuid) returns int language sql security definer stable set search_path = public as
$$ select count(*)::int from votes where room_id = rid and is_room_member(rid) $$;

-- Organiser closes voting any time; any member may close it once the deadline has passed.
create function close_vote(rid uuid) returns int language plpgsql security definer set search_path = public as $$
declare r rooms; w int;
begin
  select * into r from rooms where id = rid;
  if r.id is null or not is_room_member(rid) then raise exception 'not a member of this outing' using errcode = '42501'; end if;
  if r.status <> 'voting' then raise exception 'voting is not open'; end if;
  if r.organiser <> auth.uid() and (r.vote_deadline is null or now() < r.vote_deadline) then
    raise exception 'only the organiser can close voting before the deadline' using errcode = '42501';
  end if;
  select t.place_id into w from room_vote_totals(rid) t limit 1;
  if w is null then raise exception 'no votes yet'; end if;
  update rooms set winner_place = w, status = 'decided' where id = rid;
  return w;
end $$;

-- Live member list and room status on every phone (Realtime still applies RLS).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table rooms, room_members;
  end if;
end $$;
