-- Runs against plain PostGIS with a stub of Supabase's auth schema. Any failed assert aborts with an error.
create schema auth;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
create role authenticated nologin;
\i /s/migrations/0001_schema.sql
\i /s/migrations/0002_profile_on_signup.sql
\i /s/migrations/0003_phase2_rooms_voting.sql
\i /s/migrations/0004_phase3_planner.sql
\i /s/seed.sql
do $$ begin assert (select count(*) from places) = 25, 'seed must load 25 places'; end $$;
delete from places;
grant usage on schema public, auth to authenticated;
grant all on all tables in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

insert into auth.users(id) values ('00000000-0000-0000-0000-00000000000a'),('00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000c'),('00000000-0000-0000-0000-00000000000d');
do $$ begin assert (select count(*) from profiles) = 4, 'signup trigger must create profiles'; end $$;
insert into rooms(id, organiser, status, shortlist) values ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-00000000000a','voting','{1,2,3}'),
  ('44444444-4444-4444-4444-444444444444','00000000-0000-0000-0000-00000000000a','voting','{1,2}');
insert into room_members(room_id,user_id) select '44444444-4444-4444-4444-444444444444', id from profiles where right(id::text,1) in ('a','b');
insert into room_members(room_id,user_id) select '11111111-1111-1111-1111-111111111111', id from profiles where right(id::text,1) in ('a','b','c');
insert into places(id,name,loc,price_min) values (1,'FC Road','POINT(73.84 18.52)',300),(2,'Vaishali','POINT(73.84 18.53)',200),(3,'Mall','POINT(73.9 18.5)',400);

set role authenticated;

-- A, B, C enter private budgets
set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
insert into private_prefs values ('11111111-1111-1111-1111-111111111111', default, 450, 'veg', 'food', 500);
do $$ begin assert (select room_budget_range('11111111-1111-1111-1111-111111111111')) is null, 'range must hide with <3 people'; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
insert into private_prefs values ('11111111-1111-1111-1111-111111111111', default, 520, 'jain', 'chill', 500);
set request.jwt.sub = '00000000-0000-0000-0000-00000000000c';
insert into private_prefs values ('11111111-1111-1111-1111-111111111111', default, 600, 'any', 'food', 500);

-- the headline viva question: B cannot read A's (or anyone else's) budget
set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  assert (select count(*) from private_prefs) = 1, 'B must see only own prefs';
  assert (select budget from private_prefs) = 520;
  assert (select room_budget_range('11111111-1111-1111-1111-111111111111')) = array[400,500], 'range = lowest budget floored';
  -- planner input: strictest food, every mood, shortest walk, budget floor; never one person's row
  assert (select row(food, walk_limit_m, budget, people)::text from room_group_prefs('11111111-1111-1111-1111-111111111111')) = '(jain,500,400,3)', 'group prefs';
  assert (select array_length(moods, 1) from room_group_prefs('11111111-1111-1111-1111-111111111111')) = 3;
end $$;
-- only the organiser saves the plan; members read it
do $$ begin
  begin insert into plans(room_id, stops) values ('11111111-1111-1111-1111-111111111111', '[]');
    raise exception 'member must not write the plan'; exception when insufficient_privilege then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
insert into plans(room_id, stops, summary) values ('11111111-1111-1111-1111-111111111111', '[1,2]', '{"home_at": 1225}');
set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin assert (select count(*) from plans) = 1, 'members read the plan'; end $$;

-- outsider D sees nothing and gets no range
set request.jwt.sub = '00000000-0000-0000-0000-00000000000d';
do $$ begin
  assert (select count(*) from private_prefs) = 0;
  assert (select count(*) from rooms) = 0, 'outsider cannot see room';
  assert (select count(*) from room_members) = 0;
  assert (select room_budget_range('11111111-1111-1111-1111-111111111111')) is null;
  assert (select count(*) from room_group_prefs('11111111-1111-1111-1111-111111111111')) = 0, 'outsider gets no group prefs';
  assert (select count(*) from plans) = 0, 'outsider cannot read plan';
end $$;
do $$ begin
  begin insert into private_prefs values ('11111111-1111-1111-1111-111111111111', default, 100, 'any', 'food', 1);
    raise exception 'outsider insert should fail'; exception when insufficient_privilege or check_violation then null; end;
end $$;

-- votes: ranks private, Borda totals visible. 3 options: FC first for A,C; Vaishali first for B
set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
insert into votes values ('11111111-1111-1111-1111-111111111111', default, array[1,2,3]);
set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
insert into votes values ('11111111-1111-1111-1111-111111111111', default, array[2,1,3]);
set request.jwt.sub = '00000000-0000-0000-0000-00000000000c';
insert into votes values ('11111111-1111-1111-1111-111111111111', default, array[1,3,2]);
do $$ begin
  assert (select count(*) from votes) = 1, 'ballots are private';
  assert (select place_id from room_vote_totals('11111111-1111-1111-1111-111111111111') limit 1) = 1, 'FC Road wins';
  assert (select points from room_vote_totals('11111111-1111-1111-1111-111111111111') where place_id = 1) = 5;  -- 2+1+2
end $$;

-- a ballot must rank exactly the shortlist
set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  begin update votes set ranking = array[1,2] where user_id = auth.uid(); raise exception 'partial ballot must fail';
  exception when insufficient_privilege then null; end;
  begin update votes set ranking = array[1,2,9] where user_id = auth.uid(); raise exception 'foreign place must fail';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000d';
do $$ begin
  begin insert into votes values ('11111111-1111-1111-1111-111111111111', default, array[1,2,3]); raise exception 'outsider vote must fail';
  exception when insufficient_privilege then null; end;
end $$;

-- tie goes to the cheaper place: A ranks FC first, B ranks Vaishali first
set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
insert into votes values ('44444444-4444-4444-4444-444444444444', default, array[1,2]);
set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
insert into votes values ('44444444-4444-4444-4444-444444444444', default, array[2,1]);
do $$ begin
  assert (select place_id from room_vote_totals('44444444-4444-4444-4444-444444444444') limit 1) = 2, 'tie -> cheaper Vaishali';
  assert room_ballot_count('11111111-1111-1111-1111-111111111111') = 3;
  begin perform close_vote('11111111-1111-1111-1111-111111111111'); raise exception 'non-organiser close must fail';
  exception when insufficient_privilege then null; end;
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  assert close_vote('11111111-1111-1111-1111-111111111111') = 1, 'organiser closes, FC Road wins';
  assert (select status from rooms where id = '11111111-1111-1111-1111-111111111111') = 'decided';
end $$;
do $$ begin
  begin insert into votes values ('11111111-1111-1111-1111-111111111111', default, array[1,2,3])
    on conflict (room_id, user_id) do update set ranking = excluded.ranking; raise exception 'vote after close must fail';
  exception when insufficient_privilege then null; end;
end $$;

-- locations hidden unless outing is active AND user opted in
do $$ begin
  begin insert into locations(room_id,pos) values ('11111111-1111-1111-1111-111111111111','POINT(73.8 18.5)');
    raise exception 'location insert must fail before active+opt-in'; exception when insufficient_privilege then null; end;
end $$;

-- money: group-only access
reset role;
insert into groups(id,name,created_by) values ('22222222-2222-2222-2222-222222222222','hostel','00000000-0000-0000-0000-00000000000a');
insert into group_members values ('22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-00000000000a'),
                                  ('22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-00000000000b');
insert into expenses(id,group_id,payer,amount) values ('33333333-3333-3333-3333-333333333333','22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-00000000000a',400);
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin assert (select count(*) from expenses) = 1, 'member sees group expenses'; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000c';
do $$ begin assert (select count(*) from expenses) = 0, 'non-member sees none'; end $$;

-- a user cannot make themselves admin
set request.jwt.sub = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  begin update profiles set is_admin = true where id = auth.uid(); raise exception 'self-promotion must fail';
  exception when insufficient_privilege or check_violation then null; end;
end $$;
select 'ALL RLS CHECKS PASSED' as result;
