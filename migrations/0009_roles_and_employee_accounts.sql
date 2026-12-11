-- Phase 9 (RBAC v2): the real role/permission system described in the
-- project's own planning doc ("site-updates.pdf", section 3/4) — moving
-- from today's binary "is this the one admin account, yes/no" boundary
-- (requireAdmin, src/lib/rbac.ts) to per-module, per-action permissions
-- an admin can grant to named team members, without ever weakening the
-- existing owner account's access.
--
-- Two new/changed pieces:
--
-- 1. `role`: named permission sets. `permissions` is a jsonb map of
--    moduleId -> array of actions from ("view","add","edit","approve",
--    "delete") — the same five actions the planning doc itself lists
--    ("عرض / إضافة / تعديل / حذف / موافقة"). Seeded with the exact six
--    roles the doc proposes.
--
-- 2. `employee` gains `email`, `account_user_id` (nullable FK to "user" —
--    an employee only gets real server-side access once this is set),
--    `role_id`, and `active`. An employee row is a *profile* until its
--    email matches a real login: `claimAccount` (account.functions.ts)
--    links the two automatically the first time that email signs in.
--
-- The actual enforcement (`requirePermission` in rbac.ts) always lets the
-- real `admin` app_role through unconditionally first — this migration and
-- the server functions that use it are purely ADDITIVE: no existing access
-- can regress because of this change.

create table if not exists role (
  id text primary key,
  name text not null,
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into role (id, name, permissions) values
  ('role-owner', 'مدير عام', '{
    "overview": ["view"],
    "factories": ["view","add","edit","delete","approve"],
    "orders": ["view","add","edit","delete","approve"],
    "employees": ["view","add","edit","delete","approve"],
    "campaigns": ["view","add","edit","delete","approve"],
    "field": ["view","add","edit","delete","approve"],
    "accounts": ["view","add","edit","delete","approve"],
    "quality": ["view","add","edit","delete","approve"],
    "products": ["view","add","edit","delete","approve"],
    "projects": ["view","add","edit","delete","approve"],
    "consultations": ["view","add","edit","delete","approve"],
    "departments": ["view","add","edit","delete","approve"]
  }'::jsonb),
  ('role-quality', 'مشرف جودة', '{
    "overview": ["view"],
    "quality": ["view","add","edit","approve"]
  }'::jsonb),
  ('role-field-marketing', 'مشرف تسويق ميداني', '{
    "overview": ["view"],
    "field": ["view","add","edit"],
    "campaigns": ["view","add","edit","approve"]
  }'::jsonb),
  ('role-operations', 'مشرف تشغيل', '{
    "overview": ["view"],
    "orders": ["view","edit","approve"],
    "projects": ["view","add","edit","approve"]
  }'::jsonb),
  ('role-accountant', 'محاسب', '{
    "overview": ["view"],
    "accounts": ["view","edit"]
  }'::jsonb),
  ('role-viewer', 'مشاهد فقط', '{
    "overview": ["view"],
    "factories": ["view"],
    "orders": ["view"],
    "campaigns": ["view"],
    "field": ["view"],
    "accounts": ["view"],
    "quality": ["view"],
    "products": ["view"],
    "projects": ["view"],
    "consultations": ["view"],
    "departments": ["view"]
  }'::jsonb)
on conflict (id) do nothing;

alter table employee add column if not exists email text not null default '';
alter table employee add column if not exists account_user_id text references "user" (id) on delete set null;
alter table employee add column if not exists role_id text references role (id) on delete set null;
alter table employee add column if not exists active boolean not null default true;

create index if not exists employee_account_idx on employee (account_user_id);
create index if not exists employee_email_idx on employee (lower(email));
