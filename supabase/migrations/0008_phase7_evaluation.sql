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
