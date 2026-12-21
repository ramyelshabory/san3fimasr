-- Phase 11: order lifecycle overhaul + disputes.
--
-- Today `setOrderStatus` (orders.functions.ts) lets an admin set ANY of 4
-- statuses on ANY order, in any order, with no record of who changed what
-- or when, and no way for the team to flag an order that's gone wrong
-- after it was accepted (wrong spec, late shipment, quality issue, …) —
-- other than typing it in a WhatsApp chat somewhere. This migration adds:
--
-- 1. A real multi-stage lifecycle (new -> reviewing -> accepted ->
--    in_production -> shipped -> completed), with declined/cancelled as
--    terminal branches and a disputed state reachable once an order is
--    accepted. Enforcement (which transitions are legal) lives in
--    orders.functions.ts, not the database — the CHECK below only pins the
--    allowed VALUES, same as before.
-- 2. `order_status_history`: an append-only audit trail of every status
--    change (who, from/to, optional note) — the lifecycle actually has
--    history now, not just a mutable "current status" column.
-- 3. `order_dispute`: buyers remain anonymous by design (see
--    migrations/0005_orders.sql), so a dispute is opened the same way an
--    order is tracked — order id + the phone number the order was placed
--    with, no account needed. One open dispute per order at a time.
--
-- The existing 4-value CHECK on "order".status has no explicit name (it
-- was declared inline at CREATE TABLE time), so it's located dynamically
-- rather than guessed, and replaced with the 9-value version.
do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    where rel.relname = 'order' and con.contype = 'c'
      and pg_get_constraintdef(con.oid) like '%status%'
  loop
    execute format('alter table "order" drop constraint %I', c.conname);
  end loop;
end $$;

alter table "order" add constraint order_status_check check (
  status in (
    'new', 'reviewing', 'accepted', 'in_production', 'shipped', 'completed',
    'declined', 'cancelled', 'disputed'
  )
);

create table if not exists order_status_history (
  id text primary key,
  order_id text not null references "order" (id) on delete cascade,
  from_status text not null,
  to_status text not null,
  actor_user_id text references "user" (id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists order_status_history_order_idx
  on order_status_history (order_id, created_at desc);

create table if not exists order_dispute (
  id text primary key,
  order_id text not null references "order" (id) on delete cascade,
  buyer_phone text not null,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'resolved', 'rejected')),
  resolution_note text not null default '',
  resolved_by text references "user" (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists order_dispute_order_idx on order_dispute (order_id);
create index if not exists order_dispute_status_idx on order_dispute (status, created_at desc);

-- Grant the new "disputes" module to the same seeded roles that already
-- hold "orders" permissions (migrations/0009_...), at the same level —
-- purely additive (jsonb `||` merge), never touching a role an admin has
-- since customized.
update role set permissions = permissions || '{"disputes": ["view","add","edit","delete","approve"]}'::jsonb
  where id = 'role-owner';
update role set permissions = permissions || '{"disputes": ["view","edit","approve"]}'::jsonb
  where id = 'role-operations';
update role set permissions = permissions || '{"disputes": ["view"]}'::jsonb
  where id = 'role-viewer';
