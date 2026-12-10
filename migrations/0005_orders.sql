-- Phase 3: real orders table.
--
-- Today `usePlatform.orders` (Zustand + localStorage) is the only place a
-- buyer's order/offer is recorded. The submission form on
-- `/directory/$factoryId` is public and anonymous (no login), so this is a
-- real, already-shipped data-loss bug: a buyer "sends" an order and sees a
-- success message, but it only ever lands in their own browser's
-- localStorage - the admin team never receives it, because `orders` is
-- never persisted anywhere the admin's browser can see. This migration (and
-- the matching orders.functions.ts/orders.ts) fixes that by making orders a
-- real table any browser can read from and write to via the server.
--
-- Anyone may create an order (it's how buyers reach the platform at all -
-- no auth required, matching the existing public form), but only an admin
-- may list or update one, exactly like `factory` reads.
create table if not exists "order" (
  id text primary key,
  factory_id text not null references factory(id) on delete cascade,
  factory_name text not null,
  product_name text not null,
  quantity integer not null,
  mode text not null check (mode in ('listed', 'offer')),
  unit_price numeric not null,
  buyer_name text not null,
  phone text not null,
  note text not null default '',
  status text not null default 'new' check (status in ('new', 'reviewing', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists order_factory_idx on "order" (factory_id);
create index if not exists order_created_idx on "order" (created_at desc);
