-- 0012_branch_location_accuracy.sql
-- دقة الموقع الجغرافي للفروع (خطوط الطول والعرض):
-- عنوان وصفي + مصدر التحديد + دقة القياس بالأمتار + وقت آخر تحديث،
-- وقيود مدى صارمة تمنع إحداثيات غير صالحة. الأعمدة الجديدة ترث RLS القائم على الجدول.

alter table public.branches
  add column if not exists address text,
  add column if not exists location_source text,
  add column if not exists location_accuracy_m double precision,
  add column if not exists location_updated_at timestamptz;

alter table public.branches drop constraint if exists branches_lat_range;
alter table public.branches add constraint branches_lat_range check (lat >= -90 and lat <= 90);

alter table public.branches drop constraint if exists branches_lng_range;
alter table public.branches add constraint branches_lng_range check (lng >= -180 and lng <= 180);

alter table public.branches drop constraint if exists branches_location_source_kind;
alter table public.branches add constraint branches_location_source_kind
  check (location_source is null or location_source in ('gps','map','manual'));

alter table public.branches drop constraint if exists branches_location_accuracy_range;
alter table public.branches add constraint branches_location_accuracy_range
  check (location_accuracy_m is null or (location_accuracy_m >= 0 and location_accuracy_m <= 100000));

comment on column public.branches.address is 'عنوان وصفي للفرع (شارع/حي/معلم) — اختياري';
comment on column public.branches.location_source is 'مصدر الإحداثيات: gps | map | manual. null = غير مؤكد';
comment on column public.branches.location_accuracy_m is 'دقة القياس بالأمتار كما أبلغها جهاز المستخدم (GPS)';
comment on column public.branches.location_updated_at is 'آخر تحديث للإحداثيات';

-- RLS صريح: الأعمدة الجديدة محمية بسياسة tenant_isolation القائمة على الجدول.
alter table public.branches enable row level security;

create index if not exists branches_geo_idx on public.branches (lat, lng);

-- Rollback مستقل:
-- drop index if exists public.branches_geo_idx;
-- alter table public.branches drop constraint if exists branches_lat_range;
-- alter table public.branches drop constraint if exists branches_lng_range;
-- alter table public.branches drop constraint if exists branches_location_source_kind;
-- alter table public.branches drop constraint if exists branches_location_accuracy_range;
-- alter table public.branches drop column if exists address, drop column if exists location_source,
--   drop column if exists location_accuracy_m, drop column if exists location_updated_at;
