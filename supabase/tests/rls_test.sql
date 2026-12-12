-- Runs against plain PostGIS with a stub of Supabase's auth schema. Any failed assert aborts with an error.
create schema auth;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
create role authenticated nologin;
create role anon nologin;
-- like Supabase: new tables are granted to signed-in users, so a migration's own revokes stick
alter default privileges in schema public grant all on tables to authenticated;
\i /s/migrations/0001_schema.sql
\i /s/migrations/0002_profile_on_signup.sql
\i /s/migrations/0003_phase2_rooms_voting.sql
\i /s/migrations/0004_phase3_planner.sql
\i /s/migrations/0005_phase4_guardian.sql
\i /s/migrations/0006_phase5_money.sql
\i /s/migrations/0007_phase6_learning.sql
\i /s/migrations/0008_phase7_evaluation.sql
\i /s/migrations/0009_break_round2.sql
\i /s/migrations/0010_advisor_hardening.sql
\i /s/seed.sql
do $$ begin assert (select count(*) from places) = 25, 'seed must load 25 places'; end $$;
delete from places;
grant usage on schema public, auth to authenticated;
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
with e as (insert into expenses(id,group_id,payer,amount) values ('33333333-3333-3333-3333-333333333333','22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-00000000000a',400) returning id)
insert into expense_shares(expense_id,user_id,paid,share) select id, '00000000-0000-0000-0000-00000000000a'::uuid, 400, 200 from e
  union all select id, '00000000-0000-0000-0000-00000000000b', 0, 200 from e;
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
-- ---------- Phase 5: money ----------
\set A '\'00000000-0000-0000-0000-00000000000a\''
\set B '\'00000000-0000-0000-0000-00000000000b\''
\set C '\'00000000-0000-0000-0000-00000000000c\''
\set R '\'11111111-1111-1111-1111-111111111111\''
insert into auth.users(id) values ('00000000-0000-0000-0000-00000000000e');
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin assert (select count(*) from group_members m join rooms r on r.group_id = m.group_id where r.id = '11111111-1111-1111-1111-111111111111') = 3,
  'joining an outing joins its friend group'; end $$;
-- F23 Dinner ₹300, A paid, split 3 ways
select add_expense((select group_id from rooms where id = :R), :R, 300, 'Dinner', 'food',
  jsonb_build_object(:A, jsonb_build_object('paid', 300, 'share', 100), :B, jsonb_build_object('share', 100), :C, jsonb_build_object('share', 100))) is not null as ok \gset
-- several payers: A 200 + B 100 for a ₹300 cab shared by A and B; a bill line claimed by both
select add_expense((select group_id from rooms where id = :R), :R, 300, 'Cab', 'travel',
  jsonb_build_object(:A, jsonb_build_object('paid', 200, 'share', 150), :B, jsonb_build_object('paid', 100, 'share', 150)),
  jsonb_build_array(jsonb_build_object('name', 'Ride', 'price', 300, 'users', jsonb_build_array(:A, :B)))) is not null as ok \gset
do $$ declare g uuid := (select group_id from rooms where id = '11111111-1111-1111-1111-111111111111'); begin
  begin perform add_expense(g, null, 300, 'x', 'food', '{"00000000-0000-0000-0000-00000000000a": {"paid": 300, "share": 200}}');
    assert false, 'shares must add up'; exception when sqlstate '23514' then null; end;
  begin perform add_expense(g, null, 100, 'x', 'food', '{"00000000-0000-0000-0000-00000000000a": {"paid": 100, "share": 50}, "00000000-0000-0000-0000-00000000000e": {"share": 50}}');
    assert false, 'outsider in split'; exception when insufficient_privilege then null; end;
  begin perform add_expense(g, null, 100, 'x', 'food', '{"00000000-0000-0000-0000-00000000000a": {"paid": 100, "share": 100}}',
    '[{"name": "Tea", "price": 100, "users": ["00000000-0000-0000-0000-00000000000b"]}]');
    assert false, 'item claimed outside split'; exception when sqlstate '22023' then null; end;
  begin perform add_expense(g, null, 100, 'x', 'food', '{"00000000-0000-0000-0000-00000000000a": {"paid": -100, "share": 100}}');
    assert false, 'negative payment'; exception when check_violation then null; end;
  begin insert into expenses(group_id, amount) values (g, 10); assert false, 'direct insert must be blocked';
    exception when insufficient_privilege then null; end;
  update expense_shares set share = 0;
  assert (select sum(share) from expense_shares) = 1000, 'shares are read-only (update changes nothing)';
  assert (select array_agg(round(net) order by user_id) from group_balances(g)) = '{250,-150,-100}', 'A +250, B -150, C -100';
end $$;
-- outsider E sees nothing and can't attach a new outing to the group
set request.jwt.sub = '00000000-0000-0000-0000-00000000000e';
do $$ begin
  assert (select count(*) from expenses) = 0 and (select count(*) from group_balances(
    (select group_id from expenses limit 1))) = 0, 'outsider sees no money';
end $$;
reset role;
do $$ declare g uuid := (select group_id from rooms where id = '11111111-1111-1111-1111-111111111111'); begin
  set role authenticated; perform set_config('request.jwt.sub', '00000000-0000-0000-0000-00000000000e', true);
  begin insert into rooms(group_id) values (g);
    assert false, 'stranger reused a group'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
set role authenticated;
-- F24 C pays A ₹100: C says "paid" (pending), only A can confirm; nobody can change the amount
set request.jwt.sub = '00000000-0000-0000-0000-00000000000c';
do $$ declare g uuid := (select group_id from rooms where id = '11111111-1111-1111-1111-111111111111'); begin
  begin insert into settlements(group_id, from_user, to_user, amount, paid) values (g, auth.uid(), '00000000-0000-0000-0000-00000000000a', 100, true);
    assert false, 'payer cannot self-confirm'; exception when insufficient_privilege then null; end;
  begin insert into settlements(group_id, from_user, to_user, amount) values (g, '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 100);
    assert false, 'cannot record a payment for others'; exception when insufficient_privilege then null; end;
  insert into settlements(group_id, from_user, to_user, amount) values (g, auth.uid(), '00000000-0000-0000-0000-00000000000a', 100);
  update settlements set paid = true;
  assert not (select paid from settlements limit 1), 'only the person paid confirms';
  begin update settlements set amount = 1; assert false, 'amount is fixed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  begin delete from auth.users where id = '00000000-0000-0000-0000-00000000000c'; assert false, 'C still owes';
  exception when raise_exception then null; end;
end $$;
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
update settlements set paid = true where from_user = :C;
delete from expenses where description = 'Dinner';  -- A created it: allowed, but put it back below via B? no: check C can't delete
do $$ begin assert (select count(*) from expenses where description = 'Dinner') = 0; end $$;
select add_expense((select group_id from rooms where id = :R), :R, 300, 'Dinner', 'food',
  jsonb_build_object(:A, jsonb_build_object('paid', 300, 'share', 100), :B, jsonb_build_object('share', 100), :C, jsonb_build_object('share', 100))) is not null as ok \gset
set request.jwt.sub = '00000000-0000-0000-0000-00000000000c';
delete from expenses where description = 'Dinner';
do $$ begin assert (select count(*) from expenses where description = 'Dinner') = 1, 'only the creator or payer deletes';
  assert (select round(net) from group_balances((select group_id from rooms where id = '11111111-1111-1111-1111-111111111111')) where user_id = auth.uid()) = 0, 'C settled';
end $$;
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000c';
do $$ declare g uuid := (select group_id from rooms where id = '11111111-1111-1111-1111-111111111111'); begin
  assert (select sum(net) from group_balances(g)) is null, 'balances need a member caller';
  perform set_config('request.jwt.sub', '00000000-0000-0000-0000-00000000000a', true);
  assert (select round(sum(net)) from group_balances(g)) = 0, 'money still adds up after a deletion';
  assert (select count(*) from group_balances(g) where name = 'Deleted user') = 1, 'kept as deleted user';
  assert jsonb_array_length(export_my_data()->'expenses') = 3, 'export has my 3 expenses';
end $$;
-- ---------- Phase 6: learning, reviews, admin ----------
reset role;
insert into places(id,name,loc,price_min,verified) values (4,'Tulsi Baug','POINT(73.85 18.51)',100,false) on conflict do nothing;
insert into rooms(id, organiser, status, outing_date) values ('88888888-8888-8888-8888-888888888888','00000000-0000-0000-0000-00000000000a','active', current_date + 1);
-- leaving time set here: members can't back-date it themselves (stamped by the server, asserted below)
insert into room_members(room_id,user_id,left_at,left_prediction) values ('88888888-8888-8888-8888-888888888888','00000000-0000-0000-0000-00000000000a',
  now() - interval '31 minutes', '{"p90_min": 38, "risk": 0.12}');
insert into plans(room_id, stops, summary) values ('88888888-8888-8888-8888-888888888888', '[]',
  '{"stops":[{"id":4,"name":"Tulsi Baug"}],"legs":[{"from":4,"to":"home","mode":"ride","km":6.2,"minutes":24,"per_person":45,"mix":{"auto":1}}]}');
set role authenticated;
set request.jwt.sub = '00000000-0000-0000-0000-00000000000a';
-- F27 leaving at 21:00, back 31 minutes later → one anonymous trip; a 1-minute "trip" is ignored
update room_members set left_at = now() - interval '5 hours' where room_id = '88888888-8888-8888-8888-888888888888' and user_id = auth.uid();
update room_members set checked_in_at = now() - interval '2 hours' where room_id = '88888888-8888-8888-8888-888888888888' and user_id = auth.uid();
reset role;
do $$ begin
  assert (select checked_in_at > now() - interval '1 minute' from room_members where room_id = '88888888-8888-8888-8888-888888888888'), 'check-in time is the server clock';
  assert (select count(*) from trips) = 1 and (select round(minutes) from trips) = 31 and (select vehicle from trips) = 'auto'
     and (select route from trips) = 'Tulsi Baug → hostel' and (select km from trips) = 6.2, 'trip logged at check-in';
  assert (select predicted_p90 from trips) = 38 and (select risk_at_leave from trips) = 0.12 and not (select late from trips),
    'what the app predicted at leave time is kept for evaluation';
end $$;
set role authenticated;
-- F29 crowd: one report per place per 30 min; averages by hour; no back-dating
do $$ begin
  insert into crowd_reports(place_id, busy, at) values (4, 4, '2000-01-01');
  assert (select count(*) from crowd_reports) = 1, 'I can read my own report';
  assert jsonb_array_length(export_my_data()->'crowd_reports') = 1, 'and it is in my data export';
  assert (select hour from crowd_by_hour(4, extract(dow from now() at time zone 'Asia/Kolkata')::int)) = extract(hour from now() at time zone 'Asia/Kolkata'), 'no back-dating';
  begin insert into crowd_reports(place_id, busy) values (4, 5); assert false, 'rate limit';
  exception when raise_exception then null; end;
  assert (select level from crowd_by_hour(4, extract(dow from now() at time zone 'Asia/Kolkata')::int)) = 4;
end $$;
-- F30 reviews: my unapproved review is mine alone; tips show after approval with a first name, never an id
insert into reviews(place_id, rating, tip) values (4, 5, 'Get the misal before 8');
set request.jwt.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  assert (select count(*) from reviews) = 0, 'others cannot read unapproved reviews';
  assert (select count(*) from crowd_reports) = 0, 'others cannot read my crowd reports one by one';
  assert (select count(*) from place_tips(4)) = 0, 'unapproved tips hidden';
  update reviews set approved = true;
  begin insert into reviews(place_id, rating, approved) values (4, 1, true); assert false, 'cannot self-approve';
  exception when insufficient_privilege then null; end;
  begin perform data_quality(); assert false, 'admins only'; exception when insufficient_privilege then null; end;
  begin insert into model_params(name, params, n) values ('x', '{}', 1); assert false, 'models written by the job only';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
update profiles set is_admin = true where id = '00000000-0000-0000-0000-00000000000b';
set role authenticated;
do $$ begin
  update reviews set approved = true where place_id = 4;
  assert (select tip from place_tips(4)) = 'Get the misal before 8' and (select reviews from place_ratings() where place_id = 4) = 1;
  assert (select (data_quality()->>'trips_logged')::int) = 1 and (data_quality()->>'unverified_places')::int >= 1, 'admin sees data quality';
end $$;
reset role;
select 'ALL RLS CHECKS PASSED' as result;
