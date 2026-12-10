-- Real app data: factories, products and sections, moved off the
-- browser-local Zustand/localStorage store and into Postgres so the same
-- data is visible to every visitor and survives across devices/browsers.
--
-- Written as its own migration (never edit 0001/0002 — see their header
-- notes). Idempotent: safe to re-run, and the seed rows use
-- ON CONFLICT DO NOTHING so an existing database is never overwritten.

create table if not exists section (
  id text primary key,
  name text not null,
  blurb text not null default '',
  sort_order int not null default 0
);

create table if not exists factory (
  id text primary key,
  section_id text not null references section (id),
  owner_user_id text references "user" (id) on delete set null,
  name text not null,
  area text not null default '',
  address text not null default '',
  phone text not null default '',
  quality_code text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'suspended')),
  daily_capacity int not null default 0,
  rating numeric(3, 1) not null default 0,
  cover text not null default '/media/workshop-1.jpg',
  specialties jsonb not null default '[]'::jsonb,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists factory_section_idx on factory (section_id);
create index if not exists factory_owner_idx on factory (owner_user_id);
create index if not exists factory_status_idx on factory (status);

create table if not exists machine (
  id text primary key,
  factory_id text not null references factory (id) on delete cascade,
  type text not null,
  count int not null default 0,
  sort_order int not null default 0
);

create index if not exists machine_factory_idx on machine (factory_id);

create table if not exists product (
  id text primary key,
  factory_id text not null references factory (id) on delete cascade,
  name text not null,
  category text not null default '',
  fabric text not null default '',
  image text not null default '/media/tee.jpg',
  sort_order int not null default 0
);

create index if not exists product_factory_idx on product (factory_id);

create table if not exists price_tier (
  id text primary key,
  product_id text not null references product (id) on delete cascade,
  min_qty int not null,
  max_qty int,
  price numeric(10, 2) not null,
  sort_order int not null default 0
);

create index if not exists price_tier_product_idx on price_tier (product_id);

-- Seed: the sections and demo factories the app has always shipped with, so
-- a fresh database (or the first run against a real one) looks the same as
-- the old localStorage seed did.
insert into section (id, name, blurb, sort_order) values
  ('clothes', 'ملابس', 'قص وخياطة وطباعة وتطريز', 0),
  ('furniture', 'أثاث', 'خشب وتنجيد ومفروشات', 1),
  ('food', 'أغذية', 'تصنيع وتعبئة غذائية', 2),
  ('plastic', 'بلاستيك', 'حقن وتشكيل عبوات', 3),
  ('metal', 'معادن', 'تشغيل وتشكيل معادن', 4),
  ('packaging', 'تعبئة وتغليف', 'كراتين وطباعة تغليف', 5),
  ('leather', 'جلود ومنتجات جلدية', 'أحذية وشنط وإكسسوارات جلد', 6),
  ('chemicals', 'كيماويات ومنظفات', 'تصنيع منظفات ومستحضرات كيميائية', 7),
  ('paper', 'ورق وطباعة', 'طباعة دفاتر وكتالوجات ومطبوعات', 8),
  ('glass_ceramics', 'زجاج وسيراميك', 'تشكيل زجاج وخزف وبلاط', 9),
  ('electronics', 'إلكترونيات وكهربائيات', 'تجميع أجهزة ولوحات كهربائية', 10)
on conflict (id) do nothing;

insert into factory (id, section_id, name, area, address, phone, quality_code, status, daily_capacity, rating, cover, specialties, notes) values
  ('kheir', 'clothes', 'مصنع الخير للملابس', 'شبرا الخيمة — بيجام', 'أعلى محل جيمي الحلاق، شارع المعز، بيجام', '01155999410', 'SM-2026-014', 'approved', 4000, 4.5, '/media/workshop-1.jpg', '["تيشيرت","هودي"]', 'ورشة صغيرة منظمة. الزيارة الميدانية أكدت جودة الخياطة والتزام المواعيد.'),
  ('khawaga', 'clothes', 'مصنع الخواجة', 'بهتيم', 'بهتيم، قسم ثان شبرا الخيمة', '01212793989', 'SM-2026-021', 'pending', 6000, 4.7, '/media/workshop-2.jpg', '["جينز","ملابس رياضية"]', 'في انتظار مراجعة فريق الجودة قبل الاعتماد.'),
  ('sayyad', 'clothes', 'مصنع الصياد', 'شبرا الخيمة', 'شارع الوحدة، نزلة الشارع الجديد من الدائري', '01142159374', '', 'rejected', 2500, 3.8, '/media/machines.jpg', '["تيشيرت","أطفال"]', 'الصور غير واضحة والقدرة الإنتاجية غير مثبتة. يُعاد الطلب بعد زيارة جديدة.'),
  ('happy', 'clothes', 'مصنع هابي كيدز', 'باسوس', 'باسوس، شبرا الخيمة', '01000003321', 'SM-2026-033', 'approved', 2500, 4.2, '/media/workshop-2.jpg', '["أطفال","تيشيرت"]', 'مقاسات أطفال من سنة لحد 12. الزيارة أكدت انتظام القص والخياطة.'),
  ('naggar', 'furniture', 'ورشة النجار للمفروشات', 'باسوس', 'شارع الترعة، باسوس', '01011223344', 'SM-FUR-2026-004', 'approved', 40, 4.4, '/media/workshop-2.jpg', '["تنجيد"]', 'تفصيل كنب وكراسي. الزيارة أكدت تشطيب الخشب والقماش.'),
  ('nile-food', 'food', 'مصنع نيل للأغذية', 'شبرا الخيمة', 'المنطقة الصناعية، شبرا الخيمة', '01122334455', 'SM-FOOD-2026-002', 'approved', 8000, 4.6, '/media/machines.jpg', '["تعبئة"]', 'تعبئة جافة فقط. الزيارة راجعت النظافة وتاريخ الصلاحية.'),
  ('masr-plastic', 'plastic', 'مصنع مصر للبلاستيك', 'بهتيم', 'بهتيم، خلف الدائري', '01233445566', 'SM-PLS-2026-007', 'approved', 20000, 4.3, '/media/machines.jpg', '["حقن"]', 'قوالب جاهزة للبرطمان والغطا. الزيارة راجعت سماكة الجدار.'),
  ('hadid', 'metal', 'ورشة الحديد الدقيق', 'شبرا الخيمة — بيجام', 'شارع المعز، بيجام', '01555667788', 'SM-MET-2026-003', 'approved', 300, 4.1, '/media/workshop-1.jpg', '["تشكيل"]', 'قص ولحام وتجميع. الزيارة أكدت انتظام اللحام والدهان.'),
  ('carton', 'packaging', 'مطبعة الكرتون', 'باسوس', 'مدخل باسوس من الدائري', '01099887766', 'SM-PKG-2026-011', 'approved', 15000, 4.5, '/media/workshop-2.jpg', '["كراتين"]', 'طباعة شعار على الكرتونة. الزيارة راجعت تحمل الشحن.'),
  -- "ليدز" من أدلة أعمال عامة (يلوبيدجز مصر وصناع المال) — بيانات تمهيدية لسه
  -- ما اتأكدتش ولا اتصل بيها حد، فحالتها "pending" ومش بتظهر للعملاء إلا بعد
  -- ما الأدمن يتواصل ويتأكد ويعتمدها يدويًا.
  ('lead-alamir', 'clothes', 'مصنع الأمير للملابس', 'شبرا الخيمة، القليوبية', 'ش ماهر عبد الرازق، شبرا الخيمة، بجوار قسم شرطة ثانى شبرا الخيمة', '', '', 'pending', 0, 0, '/media/workshop-1.jpg', '[]', 'مصدر: دليل يلوبيدجز مصر العام (yellowpages.com.eg) — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.'),
  ('lead-jeans-world', 'clothes', 'مصنع عالم الجينز السوري', 'شبرا الخيمة، القليوبية', '', '', '', 'pending', 0, 0, '/media/workshop-1.jpg', '[]', 'مصدر: دليل مصانع الملابس — misrconnect.com — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.'),
  ('lead-damietta-furniture-city', 'furniture', 'شركة مدينة دمياط للأثاث', 'دمياط', 'الطريق الدولي الساحلي، دمياط', '', '', 'pending', 0, 0, '/media/workshop-2.jpg', '[]', 'مصدر: دليل مصانع الأثاث في دمياط — almaal.org — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.'),
  ('lead-masr-furniture', 'furniture', 'مصنع أثاث مصر', 'دمياط', 'ترعة الشعراء، قسم دمياط، دمياط', '', '', 'pending', 0, 0, '/media/workshop-2.jpg', '[]', 'مصدر: دليل مصانع الأثاث في دمياط — almaal.org — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.'),
  ('lead-elhoda-plastic', 'plastic', 'الهدى والنور لتصنيع البلاستيك', 'العاشر من رمضان، الشرقية', 'القطعة 510، المنطقة الصناعية - جنوب غرب الروبيكي، العاشر من رمضان', '', '', 'pending', 0, 0, '/media/machines.jpg', '[]', 'مصدر: دليل يلوبيدجز مصر العام (yellowpages.com.eg) — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.'),
  ('lead-delta-nile', 'plastic', 'دلتا النيل للصناعة', 'الصالحية الجديدة، الشرقية', 'القطعة 22/د، المنطقة الصناعية الأولى، الصالحية الجديدة', '', '', 'pending', 0, 0, '/media/machines.jpg', '[]', 'مصدر: دليل يلوبيدجز مصر العام (yellowpages.com.eg) — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.'),
  ('lead-anwar-elshamy-leather', 'leather', 'أنور الشامي للمصنوعات الجلدية', 'دمياط', 'ش علي السقا، دمياط', '', '', 'pending', 0, 0, '/media/workshop-1.jpg', '[]', 'مصدر: دليل يلوبيدجز مصر العام (yellowpages.com.eg) — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.'),
  ('lead-awlad-elrabie-food', 'food', 'أولاد الربيعي للمواد الغذائية', 'بنها، القليوبية', 'ش الكوبري، بنها', '', '', 'pending', 0, 0, '/media/workshop-2.jpg', '[]', 'مصدر: دليل يلوبيدجز مصر العام (yellowpages.com.eg) — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.'),
  ('lead-aboda-food', 'food', 'عبودة للمواد الغذائية', 'بنها الجديدة، القليوبية', 'ش مستشفى الأمل، بنها الجديدة', '', '', 'pending', 0, 0, '/media/workshop-2.jpg', '[]', 'مصدر: دليل يلوبيدجز مصر العام (yellowpages.com.eg) — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.'),
  ('lead-elhamd-paper', 'paper', 'الحمد للمنتجات الورقية', 'السادس من أكتوبر، الجيزة', 'القطعة ف ب 31، المنطقة الصناعية الرابعة، السادس من أكتوبر', '', '', 'pending', 0, 0, '/media/workshop-2.jpg', '[]', 'مصدر: دليل يلوبيدجز مصر العام (yellowpages.com.eg) — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.'),
  ('lead-finesteel-metal', 'metal', 'فاين ستيل — المعادي للصناعات المتطورة', 'السادس من أكتوبر، الجيزة', 'القطعة 82، المحور الخدمي الثاني، المنطقة الصناعية الثالثة، السادس من أكتوبر', '', '', 'pending', 0, 0, '/media/machines.jpg', '[]', 'مصدر: دليل يلوبيدجز مصر العام (yellowpages.com.eg) — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.'),
  ('lead-elshorouk-chemicals', 'chemicals', 'الشروق للكيماويات', 'السادس من أكتوبر، الجيزة', 'ميدان ليلة القدر، السادس من أكتوبر، داخل مول الجمهورية', '', '', 'pending', 0, 0, '/media/machines.jpg', '[]', 'مصدر: دليل يلوبيدجز مصر العام (yellowpages.com.eg) — محتاج تواصل وتأكيد البيانات قبل أي اعتماد.')
on conflict (id) do nothing;

insert into machine (id, factory_id, type, count, sort_order) values
  ('kheir-m1', 'kheir', 'أوفر', 45, 0), ('kheir-m2', 'kheir', 'أوفرلوك', 20, 1), ('kheir-m3', 'kheir', 'تطريز', 8, 2), ('kheir-m4', 'kheir', 'طباعة', 4, 3),
  ('khawaga-m1', 'khawaga', 'أوفر', 70, 0), ('khawaga-m2', 'khawaga', 'أوفرلوك', 28, 1), ('khawaga-m3', 'khawaga', 'مكواة بخار', 6, 2),
  ('sayyad-m1', 'sayyad', 'أوفر', 30, 0), ('sayyad-m2', 'sayyad', 'أوفرلوك', 12, 1),
  ('happy-m1', 'happy', 'أوفر', 36, 0), ('happy-m2', 'happy', 'أوفرلوك', 16, 1), ('happy-m3', 'happy', 'تطريز', 6, 2),
  ('naggar-m1', 'naggar', 'منشار', 4, 0), ('naggar-m2', 'naggar', 'مكبس تنجيد', 2, 1),
  ('nile-food-m1', 'nile-food', 'خط تعبئة', 2, 0), ('nile-food-m2', 'nile-food', 'خزان خلط', 3, 1),
  ('masr-plastic-m1', 'masr-plastic', 'ماكينة حقن', 6, 0), ('masr-plastic-m2', 'masr-plastic', 'مطحنة هالك', 1, 1),
  ('hadid-m1', 'hadid', 'مقص صاج', 2, 0), ('hadid-m2', 'hadid', 'لحام', 5, 1),
  ('carton-m1', 'carton', 'ماكينة كرتون', 3, 0), ('carton-m2', 'carton', 'طباعة فلكسو', 1, 1)
on conflict (id) do nothing;

insert into product (id, factory_id, name, category, fabric, image, sort_order) values
  ('tee-plain', 'kheir', 'تيشيرت قطن سادة', 'تيشيرت', 'قطن 100%', '/media/tee.jpg', 0),
  ('hoodie', 'kheir', 'هودي قطن ثقيل', 'هودي', 'قطن 320 جم', '/media/hoodie.jpg', 1),
  ('sport', 'khawaga', 'ترنج رياضي', 'ملابس رياضية', 'ميلتون مستورد', '/media/hoodie.jpg', 0),
  ('kids-tee', 'happy', 'تيشيرت أطفال قطن', 'أطفال', 'قطن 180 جم', '/media/tee.jpg', 0),
  ('sofa', 'naggar', 'كنبة ثلاثية قماش', 'تنجيد', 'قماش كتان', '/media/workshop-2.jpg', 0),
  ('spice-pack', 'nile-food', 'عبوة بهارات 100 جم', 'تعبئة جافة', 'كيس مغلف', '/media/machines.jpg', 0),
  ('jar', 'masr-plastic', 'برطمان بلاستيك 500 مل', 'عبوات', 'PP', '/media/machines.jpg', 0),
  ('stand', 'hadid', 'حامل معدني مخصص', 'تشكيل', 'صاج 1.5 مم', '/media/workshop-1.jpg', 0),
  ('box', 'carton', 'كرتونة شحن مقاس متوسط', 'كراتين', 'كرتون مضلع 5 طبقات', '/media/workshop-2.jpg', 0)
on conflict (id) do nothing;

insert into price_tier (id, product_id, min_qty, max_qty, price, sort_order) values
  ('tee-plain-1', 'tee-plain', 50, 99, 120, 0), ('tee-plain-2', 'tee-plain', 100, 299, 105, 1), ('tee-plain-3', 'tee-plain', 300, null, 90, 2),
  ('hoodie-1', 'hoodie', 30, 79, 260, 0), ('hoodie-2', 'hoodie', 80, null, 220, 1),
  ('sport-1', 'sport', 40, 99, 310, 0), ('sport-2', 'sport', 100, null, 270, 1),
  ('kids-tee-1', 'kids-tee', 50, 99, 70, 0), ('kids-tee-2', 'kids-tee', 100, null, 58, 1),
  ('sofa-1', 'sofa', 5, 14, 4500, 0), ('sofa-2', 'sofa', 15, null, 3900, 1),
  ('spice-pack-1', 'spice-pack', 500, 1999, 8, 0), ('spice-pack-2', 'spice-pack', 2000, null, 6, 1),
  ('jar-1', 'jar', 1000, 4999, 4, 0), ('jar-2', 'jar', 5000, null, 3, 1),
  ('stand-1', 'stand', 20, 49, 180, 0), ('stand-2', 'stand', 50, null, 150, 1),
  ('box-1', 'box', 200, 999, 12, 0), ('box-2', 'box', 1000, null, 9, 1)
on conflict (id) do nothing;
