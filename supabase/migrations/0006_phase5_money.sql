-- Phase 5: money. F21/F22 scanned bills, F23 flexible splits, F24 settle up + UPI, F25 group tab, F26 insights.

-- ---------- profile additions: UPI id for pay links (F24), monthly budget for insights (F26) ----------
alter table profiles add column upi_id text check (upi_id ~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z]{2,64}$'),
  add column monthly_budget int check (monthly_budget between 0 and 1000000);

-- ---------- F25 every outing belongs to a friend group; balances carry across outings ----------
alter table rooms drop constraint rooms_group_id_fkey,
  add constraint rooms_group_id_fkey foreign key (group_id) references groups on delete set null;

create function room_group() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.group_id is null then
    insert into groups(name, created_by) values (new.title, new.organiser) returning id into new.group_id;
  elsif not exists (select 1 from group_members where group_id = new.group_id and user_id = new.organiser) then
    raise exception 'You can only reuse a friend group you belong to' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger before_room_insert before insert on rooms for each row execute function room_group();
-- the group can't be swapped later (that would hand a stranger's expenses to the room)
create function room_group_fixed() returns trigger language plpgsql as $$
begin
  if new.group_id is distinct from old.group_id and old.group_id is not null then
    raise exception 'An outing''s friend group cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger before_room_group_change before update of group_id on rooms for each row execute function room_group_fixed();

create function join_room_group() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into group_members(group_id, user_id) select r.group_id, new.user_id from rooms r
    where r.id = new.room_id and r.group_id is not null on conflict do nothing;
  return new;
end $$;
create trigger after_room_member_insert after insert on room_members for each row execute function join_room_group();

-- existing rooms get a group too
do $$ declare r record; g uuid; begin
  for r in select id, title, organiser from rooms where group_id is null loop
    insert into groups(name, created_by) values (r.title, r.organiser) returning id into g;
    update rooms set group_id = g where id = r.id;
    insert into group_members select g, user_id from room_members where room_id = r.id on conflict do nothing;
  end loop;
end $$;

-- Membership only by joining an outing of the group (consent by joining). Direct inserts would let anyone who learns
-- a group id read its money, or let a creator put people into splits they never agreed to.
drop policy gm_insert on group_members;

create function my_groups() returns table (id uuid, name text, members bigint, last_outing date)
language sql security definer stable set search_path = public as $$
  select g.id, g.name, (select count(*) from group_members x where x.group_id = g.id),
         (select max(outing_date) from rooms r where r.group_id = g.id)
  from groups g join group_members m on m.group_id = g.id and m.user_id = auth.uid()
  order by 4 desc nulls last $$;

-- ---------- F23 an expense records, per person, what they paid and what their share is ----------
-- Several payers = several people with paid > 0. Invariant (checked at commit): sum(paid) = sum(share) = amount.
alter table expenses
  add column created_by uuid default auth.uid() references profiles on delete set null,
  alter column payer drop not null,
  drop constraint expenses_payer_fkey,
  add constraint expenses_payer_fkey foreign key (payer) references profiles on delete set null,
  drop constraint expenses_group_id_fkey,
  add constraint expenses_group_id_fkey foreign key (group_id) references groups on delete cascade,
  drop constraint expenses_room_id_fkey,
  add constraint expenses_room_id_fkey foreign key (room_id) references rooms on delete set null,
  add constraint expenses_amount_cap check (amount <= 100000),
  add constraint expenses_text_len check (length(description) <= 120 and length(category) <= 30);
-- a deleted account keeps its money history as "deleted user" (user_id null), so everyone else's balance stays right
alter table expense_shares drop constraint expense_shares_pkey,
  add column id bigserial primary key,
  add column paid numeric(10,2) not null default 0 check (paid >= 0),
  alter column user_id drop not null,
  drop constraint expense_shares_user_id_fkey,
  add constraint expense_shares_user_id_fkey foreign key (user_id) references profiles on delete set null,
  add constraint expense_shares_one_row unique (expense_id, user_id);
alter table bill_item_claims drop constraint bill_item_claims_user_id_fkey,
  add constraint bill_item_claims_user_id_fkey foreign key (user_id) references profiles on delete cascade;

create function check_expense_totals() returns trigger language plpgsql as $$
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
create constraint trigger expense_totals after insert or update on expenses deferrable initially deferred
  for each row execute function check_expense_totals();
create constraint trigger expense_share_totals after insert or update or delete on expense_shares deferrable initially deferred
  for each row execute function check_expense_totals();

-- Writes go through add_expense (checks members and totals in one go); the app can read and delete.
drop policy exp_all on expenses;
drop policy sh_all on expense_shares;
drop policy bi_all on bill_items;
drop policy bc_all on bill_item_claims;
create policy exp_read on expenses for select using (is_group_member(group_id));
create policy exp_delete on expenses for delete using (is_group_member(group_id) and (created_by = auth.uid() or payer = auth.uid()));
create policy sh_read on expense_shares for select using (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)));
create policy bi_read on bill_items for select using (exists (select 1 from expenses e where e.id = expense_id and is_group_member(e.group_id)));
create policy bc_read on bill_item_claims for select using (
  exists (select 1 from bill_items i join expenses e on e.id = i.expense_id where i.id = item_id and is_group_member(e.group_id)));

-- people: {"<uid>": {"paid": 300, "share": 100}, ...}; items (bill split, optional): [{"name","price","users":[uid,...]}]
create function add_expense(p_group uuid, p_room uuid, p_amount numeric, p_description text, p_category text,
                            p_people jsonb, p_items jsonb default '[]') returns uuid
language plpgsql security definer set search_path = public as $$
declare eid uuid; k text; v jsonb; it jsonb; iid uuid; u text; top uuid;
begin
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
  insert into expenses(group_id, room_id, payer, amount, description, category)
    values (p_group, p_room, top, p_amount, nullif(trim(p_description), ''), coalesce(nullif(p_category, ''), 'other'))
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

-- ---------- F24 settle up: the payer says "paid", the person paid confirms; only confirmed payments count ----------
alter table settlements
  add column created_at timestamptz not null default now(),
  alter column from_user drop not null, alter column to_user drop not null,
  drop constraint settlements_from_user_fkey, add constraint settlements_from_user_fkey foreign key (from_user) references profiles on delete set null,
  drop constraint settlements_to_user_fkey, add constraint settlements_to_user_fkey foreign key (to_user) references profiles on delete set null,
  drop constraint settlements_group_id_fkey, add constraint settlements_group_id_fkey foreign key (group_id) references groups on delete cascade,
  add constraint settlements_cap check (amount <= 100000),
  add constraint settlements_two_people check (from_user is distinct from to_user);
drop policy set_read on settlements;
drop policy set_insert on settlements;
drop policy set_update on settlements;
create policy set_read on settlements for select using (is_group_member(group_id));
create policy set_insert on settlements for insert with check (
  is_group_member(group_id)
  and exists (select 1 from group_members where group_id = settlements.group_id and user_id = from_user)
  and exists (select 1 from group_members where group_id = settlements.group_id and user_id = to_user)
  and ((from_user = auth.uid() and not paid) or to_user = auth.uid()));
create policy set_confirm on settlements for update using (to_user = auth.uid()) with check (to_user = auth.uid());
create policy set_cancel on settlements for delete using (from_user = auth.uid() and not paid);
revoke update on settlements from authenticated, anon;
grant update (paid) on settlements to authenticated;

-- net per member: + means the group owes them. Deleted accounts show as one "deleted user" row.
create function group_balances(gid uuid) returns table (user_id uuid, name text, upi_id text, net numeric)
language sql security definer stable set search_path = public as $$
  with moves as (
    select s.user_id u, s.paid - s.share amt from expense_shares s join expenses e on e.id = s.expense_id where e.group_id = gid
    union all select from_user, amount from settlements where group_id = gid and paid
    union all select to_user, -amount from settlements where group_id = gid and paid
    union all select user_id, 0 from group_members where group_id = gid)
  select m.u, coalesce(p.name, 'Deleted user'), p.upi_id, sum(m.amt)
  from moves m left join profiles p on p.id = m.u
  where is_group_member(gid)
  group by m.u, p.name, p.upi_id order by 4 $$;

-- ---------- F35 account deletion: only when you owe nobody and nobody owes you ----------
create or replace function hand_over_on_delete() returns trigger language plpgsql security definer set search_path = public as $$
declare open numeric;
begin
  select coalesce(sum(abs(b.net)), 0) into open from group_members gm, lateral (
    select sum(x.amt) net from (
      select s.paid - s.share amt from expense_shares s join expenses e on e.id = s.expense_id where e.group_id = gm.group_id and s.user_id = old.id
      union all select amount from settlements where group_id = gm.group_id and paid and from_user = old.id
      union all select -amount from settlements where group_id = gm.group_id and paid and to_user = old.id) x) b
  where gm.user_id = old.id;
  if open >= 0.01 then
    raise exception 'Settle up first: you still owe or are owed money in a group' using errcode = 'P0001';
  end if;
  update rooms r set organiser = m.user_id
    from (select distinct on (room_id) room_id, user_id from room_members where user_id <> old.id order by room_id, joined_at) m
    where r.organiser = old.id and m.room_id = r.id;
  delete from rooms where organiser = old.id;
  update groups g set created_by = m.user_id
    from (select distinct on (group_id) group_id, user_id from group_members where user_id <> old.id order by group_id, user_id) m
    where g.created_by = old.id and m.group_id = g.id;
  delete from groups where created_by = old.id;
  return old;
end $$;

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
    'push_devices', (select count(*) from push_subscriptions x where x.user_id = auth.uid())) $$;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table expenses, settlements;
  end if;
end $$;
