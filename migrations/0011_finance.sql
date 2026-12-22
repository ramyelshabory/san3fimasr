-- Phase 12: turn "الحسابات" (`/admin/accounts`, RBAC module "accounts" —
-- already seeded in migration 0009 for role-owner, role-accountant and
-- role-viewer) from a page that only toggles a factory between free/
-- subscribed into an actual accounts/finance module with real money
-- tracked in it:
--
--   1. Commission revenue earned on completed orders (a % of order value,
--      captured once at the moment an order reaches `completed` so it
--      reflects the rate that applied then, not whatever the rate is when
--      someone later runs a report).
--   2. Factory subscription billing — reusing the *existing* `factory.plan`
--      toggle (migration 0006) as the billing signal: once an admin flips a
--      factory from 'free' to 'subscribed' on this same page, it becomes
--      eligible for a recurring invoice the admin team generates and
--      tracks to paid/waived. No new "is this factory billable" logic is
--      introduced — the page already had exactly the manual decision this
--      needs.
--   3. General operating expenses (marketing spend, salaries, etc.),
--      optionally tagged to one of the existing `department` rows.
--
-- No role/permission changes needed: "accounts" already exists as a module
-- with view/add/edit/delete/approve seeded for role-owner, view/edit for
-- role-accountant (the obvious owner of this page), and view for
-- role-viewer — see migration 0009. New endpoints here are gated at
-- whichever of those levels fits (see finance.functions.ts).
--
-- `finance_setting` is a single-row settings table (id='default') rather
-- than scattered constants, so the commission rate and subscription price
-- are admin-editable without a code change or deploy.
create table if not exists finance_setting (
  id text primary key default 'default',
  commission_rate numeric not null default 0.08 check (commission_rate >= 0 and commission_rate <= 1),
  subscription_price numeric not null default 500 check (subscription_price >= 0),
  updated_at timestamptz not null default now()
);

insert into finance_setting (id) values ('default') on conflict (id) do nothing;

-- Commission captured at completion time — nullable because most orders
-- never reach `completed`, and because orders created before this
-- migration (or still in flight) have none yet.
alter table "order" add column if not exists commission_rate numeric;
alter table "order" add column if not exists commission_amount numeric;

create table if not exists factory_subscription_invoice (
  id text primary key,
  factory_id text not null references factory(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  amount numeric not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'waived', 'overdue')),
  due_date date not null,
  paid_at timestamptz,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists factory_subscription_invoice_factory_idx on factory_subscription_invoice (factory_id);
create index if not exists factory_subscription_invoice_status_idx on factory_subscription_invoice (status, due_date);
-- One invoice per factory per billing period.
create unique index if not exists factory_subscription_invoice_period_uq
  on factory_subscription_invoice (factory_id, period_start);

create table if not exists expense (
  id text primary key,
  category text not null,
  department_id text references department(id) on delete set null,
  amount numeric not null check (amount > 0),
  note text not null default '',
  spent_at date not null default current_date,
  created_by text references "user"(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists expense_spent_idx on expense (spent_at desc);
create index if not exists expense_department_idx on expense (department_id);
