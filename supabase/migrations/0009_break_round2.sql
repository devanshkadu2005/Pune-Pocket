-- Break-test round 2 fixes.

-- Trip times come from the server clock: a member could otherwise type any leave or arrival
-- time, and fake trips would reach the weekly retraining data. Set once, never moved.
create function public.stamp_trip_times() returns trigger language plpgsql as $$
begin
  if current_user = 'authenticated' then
    if new.left_at is distinct from old.left_at then
      new.left_at := case when old.left_at is null then now() else old.left_at end; end if;
    if new.checked_in_at is distinct from old.checked_in_at then
      new.checked_in_at := case when old.checked_in_at is null then now() else old.checked_in_at end; end if;
  end if;
  return new;
end $$;
-- "a_" so it runs before check_in and log_trip (same-event triggers fire by name)
create trigger a_stamp_trip_times before update on room_members for each row execute function stamp_trip_times();

-- An organiser who leaves hands the outing to whoever joined first; otherwise nobody could run it.
create function public.hand_over_room() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update rooms set organiser = (select user_id from room_members where room_id = old.room_id order by joined_at, user_id limit 1)
   where id = old.room_id and organiser = old.user_id and exists (select 1 from room_members where room_id = old.room_id);
  return old;
end $$;
create trigger hand_over_room after delete on room_members for each row execute function hand_over_room();

alter table rooms add constraint outing_date_sane check (outing_date between date '2024-01-01' and date '2100-12-31'),
  add constraint shortlist_size check (cardinality(shortlist) <= 20);

-- Names: empty means "not set yet"; otherwise something visible, and no right-to-left override
-- (it reverses the text that follows, so "Shubham" plus an override can be made to read as anything).
alter table profiles add constraint profile_name_visible check (
  name = '' or (name !~ '[‪-‮⁦-⁩]'
                and btrim(regexp_replace(name, '[​-‏⁠﻿]', '', 'g')) <> ''));
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare n text := btrim(regexp_replace(coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', ''),
                                       '[​-‏⁠﻿‪-‮⁦-⁩]', '', 'g'));
begin
  insert into profiles (id, name) values (new.id, left(n, 60));
  return new;
end $$;

-- A real bill has tens of lines, not tens of thousands.
create function public.bill_items_cap() returns trigger language plpgsql as $$
begin
  if (select count(*) from bill_items where expense_id = new.expense_id) >= 200 then
    raise exception 'A bill can have at most 200 items' using errcode = '22023'; end if;
  return new;
end $$;
create trigger bill_items_cap before insert on bill_items for each row execute function bill_items_cap();
