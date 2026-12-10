-- Phase 2 (RBAC): move the admin's employee roster/permissions off the
-- browser-local `usePlatform` Zustand store and into Postgres, and add a
-- simple audit log for sensitive admin actions (factory approval/rejection,
-- price changes). Written as its own migration (never edit 0001/0002/0003).
-- Idempotent: safe to re-run.
--
-- Note on scope: employees here are admin-managed staff *profiles* with a
-- set of dashboard module permissions (`MODULES` in src/lib/platform.ts) —
-- they are not separate login accounts. The actual security boundary (who
-- may reach /admin/* and call any mutating server function at all) is, and
-- remains, the real `admin` role check in `app_role` (see `requireAdmin` in
-- factories.server.ts) — this table lets the admin's own employee roster
-- and module-visibility choices persist and sync across devices, same as
-- the rest of the data moved in migration 0003.

create table if not exists employee (
  id text primary key,
  name text not null,
  role text not null default '',
  phone text not null default '',
  permissions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One simple audit trail for sensitive admin actions: who did what, to
-- which record, and when. `detail` is a free-form jsonb blob (e.g. the old
-- and new status) rather than more tables, since this is a read-mostly log,
-- not a domain entity.
create table if not exists audit_log (
  id text primary key,
  actor_user_id text references "user" (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_entity_idx on audit_log (entity_type, entity_id);
create index if not exists audit_log_created_idx on audit_log (created_at desc);

-- Seed the same three demo employees the old localStorage store shipped,
-- so an existing admin's dashboard looks the same after the migration
-- instead of starting empty.
insert into employee (id, name, role, phone, permissions) values
  ('e-market', 'سارة فهمي', 'تسويق ميداني', '01020000001', '["factories","field","campaigns"]'::jsonb),
  ('e-quality', 'محمود عادل', 'رقابة جودة', '01020000002', '["factories","quality"]'::jsonb),
  ('e-consult', 'ليلى حسن', 'استشارات', '01020000003', '["consultations","products","projects"]'::jsonb)
on conflict (id) do nothing;
