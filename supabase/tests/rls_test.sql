-- Runs against plain PostGIS with a stub of Supabase's auth schema. Any failed assert aborts with an error.
create schema auth;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
create role authenticated nologin;
\i /s/migrations/0001_schema.sql
\i /s/migrations/0002_profile_on_signup.sql
\i /s/migrations/0003_phase2_rooms_voting.sql
\i /s/migrations/0004_phase3_planner.sql
\i /s/migrations/0005_phase4_guardian.sql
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
-- ---------- Phase 4: guardian ----------
reset role;
insert into rooms(id, organiser, status) values ('55555555-5555-5555-5555-555555555555','00000000-0000-0000-0000-00000000000a','active');
insert into room_members(room_id,user_id) select '55555555-5555-5555-5555-555555555555', id from profiles where right(id::text,1) in ('a','b','c');
insert into plans(room_id, stops, leave_by) values ('55555555-5555-5555-5555-555555555555', '[]', now() + interval '10 minutes');
insert into push_subscriptions(user_id, endpoint, keys) values
  ('00000000-0000-0000-0000-00000000000a','https://push.example/a','{}'), ('00000000-0000-0000-0000-00000000000b','https://push.example/b','{}');
update room_members set checked_in_at = now() where room_id = '55555555-5555-5555-5555-555555555555' and user_id = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  -- leave-by is 10 min away: the 30- and 15-minute alerts are due, for a and b (c is already back)
  assert (select count(*) from due_alerts()) = 4, 'a and b each get two alerts';
  assert (select count(*) from due_alerts()) = 0, 'each alert goes out once';
  assert not exists (select 1 from alerts_sent where user_id = '00000000-0000-0000-0000-00000000000c'), 'no alerts once back';
end $$;

set role authenticated;
-- buddy check: b opts in and shares a position; a (room-mate) sees it, outsider d doesn't
set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
update room_members set shares_location = true where room_id = '55555555-5555-5555-5555-555555555555' and user_id = auth.uid();
insert into locations(room_id, pos) values ('55555555-5555-5555-5555-555555555555', 'SRID=4326;POINT(73.84 18.52)');
insert into sos_alerts(room_id, pos) values ('55555555-5555-5555-5555-555555555555', 'SRID=4326;POINT(73.84 18.52)');
set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  assert (select round(lat::numeric, 2) from locations) = 18.52, 'room-mate sees the shared position';
  assert (select count(*) from sos_alerts) = 1, 'room-mate sees the SOS';
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000d';
do $$ begin
  assert (select count(*) from locations) = 0 and (select count(*) from sos_alerts) = 0, 'outsider sees no position or SOS';
  begin insert into sos_alerts(room_id) values ('55555555-5555-5555-5555-555555555555');
    raise exception 'outsider SOS must fail'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert (select count(*) from due_alerts() where title like 'SOS from%') = 1, 'SOS pushed to a (c has no device)';
end $$;
set role authenticated;

-- "I'm back" deletes the position and stops sharing; when everyone is back the outing ends
set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
update room_members set checked_in_at = now() where room_id = '55555555-5555-5555-5555-555555555555' and user_id = auth.uid();
do $$ begin
  assert (select count(*) from locations) = 0, 'position deleted at check-in';
  assert not exists (select 1 from sos_alerts where resolved_at is null), 'checking in closes my SOS';
  assert not (select shares_location from room_members where room_id = '55555555-5555-5555-5555-555555555555' and user_id = auth.uid());
end $$;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
update room_members set checked_in_at = now() where room_id = '55555555-5555-5555-5555-555555555555' and user_id = auth.uid();
do $$ begin assert (select status from rooms where id = '55555555-5555-5555-5555-555555555555') = 'done', 'all back ends the outing'; end $$;
do $$ begin assert jsonb_array_length(export_my_data()->'outings') = 3, 'export has my 3 outings'; end $$;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin assert jsonb_array_length(export_my_data()->'preferences') = 1 and export_my_data()->'profile'->>'id' = '00000000-0000-0000-0000-00000000000b',
  'export holds only my own rows'; end $$;

-- deleting an account hands outings to another member, or deletes outings nobody else is in
reset role;
insert into rooms(id, organiser) values ('66666666-6666-6666-6666-666666666666','00000000-0000-0000-0000-00000000000d'),
                                       ('77777777-7777-7777-7777-777777777777','00000000-0000-0000-0000-00000000000d');
insert into push_subscriptions(user_id, endpoint, keys) values ('00000000-0000-0000-0000-00000000000d','https://push.example/d','{}');
insert into room_members(room_id,user_id) values ('66666666-6666-6666-6666-666666666666','00000000-0000-0000-0000-00000000000d'),
  ('66666666-6666-6666-6666-666666666666','00000000-0000-0000-0000-00000000000b'), ('77777777-7777-7777-7777-777777777777','00000000-0000-0000-0000-00000000000d');
delete from auth.users where id = '00000000-0000-0000-0000-00000000000d';
do $$ begin
  assert (select organiser from rooms where id = '66666666-6666-6666-6666-666666666666') = '00000000-0000-0000-0000-00000000000b', 'handed over';
  assert not exists (select 1 from rooms where id = '77777777-7777-7777-7777-777777777777'), 'empty outing deleted';
  assert not exists (select 1 from profiles where id = '00000000-0000-0000-0000-00000000000d');
end $$;
select 'ALL RLS CHECKS PASSED' as result;
