-- Phase 4 (RBAC follow-up): move the LAST of the admin dashboard's business
-- data off the browser-local `usePlatform` Zustand/localStorage store and
-- into Postgres. Written as its own migration (never edit 0001-0005).
-- Idempotent: safe to re-run.
--
-- Same bug class already fixed for orders (0005) and employees (0004): every
-- one of these sections looked fully working in the admin dashboard, but
-- `usePlatform`'s data only ever lived in the one browser that wrote it —
-- invisible to any other admin employee or device, and (for consultations)
-- never actually reaching the admin team at all even though a real visitor
-- submitted it from the public `/consult` page.
--
-- Seeded with the same one demo row per section the old store shipped, so
-- an existing admin's dashboard looks the same immediately after this ships
-- instead of starting empty.

create table if not exists campaign (
  id text primary key,
  name text not null,
  area text not null default '',
  budget numeric not null default 0,
  status text not null default 'planned' check (status in ('planned', 'running', 'done')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists field_visit (
  id text primary key,
  factory_name text not null,
  agent text not null default '',
  area text not null default '',
  result text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);

-- Quality inspections are notes/history tied to a factory's quality review,
-- distinct from `factory.status` (approved/rejected/pending, set from the
-- same /admin/quality page) and `factory.quality_code` (the manufacturing
-- code issued on approval) — both already real, in migration 0003.
create table if not exists inspection (
  id text primary key,
  factory_id text references factory(id) on delete set null,
  factory_name text not null,
  result text not null default 'pending' check (result in ('pending', 'pass', 'fail')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists idea (
  id text primary key,
  title text not null,
  audience text not null default '',
  margin text not null default '',
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists project (
  id text primary key,
  name text not null,
  client text not null default '',
  factory_name text not null default '',
  stage text not null default 'study' check (stage in ('study', 'contract', 'production', 'delivered')),
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Anyone may create a consultation (public, anonymous form on /consult,
-- matching the existing order form on /directory/$factoryId) — only an
-- admin may list or update one.
create table if not exists consultation (
  id text primary key,
  name text not null,
  phone text not null default '',
  capital text not null default '',
  idea text not null default '',
  target text not null default '',
  status text not null default 'new' check (status in ('new', 'in_progress', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists department (
  id text primary key,
  name text not null,
  duty text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists field_visit_created_idx on field_visit (created_at desc);
create index if not exists inspection_factory_idx on inspection (factory_id);
create index if not exists project_stage_idx on project (stage);
create index if not exists consultation_status_idx on consultation (status);

-- The per-factory subscription plan ("free" during year 1, "subscribed"
-- after) was also only in the old Zustand store (`plans: Record<factoryId,
-- "free"|"subscribed">`) — add it as a real column on the factory itself
-- rather than a side table, since it's a 1:1 attribute of the factory.
alter table factory add column if not exists plan text not null default 'free' check (plan in ('free', 'subscribed'));

insert into campaign (id, name, area, budget, status, note) values
  ('c-shubra', 'حملة شبرا الخيمة', 'شبرا الخيمة وباسوس وبهتيم', 80000, 'running', 'فريق أرضي يعرّف الورش على المنصة ويجمع البيانات.')
on conflict (id) do nothing;

insert into field_visit (id, factory_name, agent, area, result, note) values
  ('v-kheir', 'مصنع الخير للملابس', 'سارة فهمي', 'بيجام', 'سجّل', 'الورشة بعيدة عن المنطقة الصناعية ومعاها عينات جاهزة.')
on conflict (id) do nothing;

insert into inspection (id, factory_id, factory_name, result, note) values
  ('q-kheir', null, 'مصنع الخير للملابس', 'pass', 'خياطة منتظمة. صدر كود SM-2026-014.')
on conflict (id) do nothing;

insert into idea (id, title, audience, margin, note) values
  ('i-hoodie', 'هودي شتوي قطن ثقيل', 'محلات الملابس في القاهرة والجيزة', 'تكلفة 220 ج، بيع جملة مقترح 310 ج', 'يُصنَّع عند الغير في مصنع الخير. التسويق يبدأ بعينة لـ 20 محل.')
on conflict (id) do nothing;

insert into project (id, name, client, factory_name, stage, note) values
  ('p-uniform', 'يونيفورم شركة توصيل', 'شركة مسار', 'مصنع الخواجة', 'study', '500 قطعة ترنج. في انتظار اعتماد الجودة.')
on conflict (id) do nothing;

insert into consultation (id, name, phone, capital, idea, target, status) values
  ('k-seed', 'هاني عبد الله', '01100004455', '400 ألف جنيه', 'خط تيشيرتات سادة للبيع أونلاين', 'شباب 18–30 في القاهرة', 'new')
on conflict (id) do nothing;

insert into department (id, name, duty) values
  ('d-field', 'التسويق الميداني', 'جمع بيانات الورش والتعريف بالمنصة.'),
  ('d-quality', 'رقابة الجودة', 'زيارة المصنع وإصدار كود التصنيع.'),
  ('d-ops', 'التشغيل', 'ربط الطلبات والعروض بالمصانع.'),
  ('d-product', 'تطوير المنتجات', 'اختيار المنتج وحساب التكلفة والهامش.'),
  ('d-consult', 'الاستشارات', 'توجيه أصحاب رؤوس الأموال حتى الربح.'),
  ('d-accounts', 'الحسابات', 'السنة الأولى مجانية، وبعدها اشتراك.')
on conflict (id) do nothing;
