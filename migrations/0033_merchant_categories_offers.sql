-- 0033: فئات نشاط التجار + عروض التاجر (إدارة داخلية — المرحلة الأولى)
-- فئة النشاط تُحدَّد عند التسجيل (مزوّد/تسجيل ذاتي) أو يعدّلها التاجر لاحقًا.
-- null = غير محددة → سلوك ☕ الافتراضي كما كان (لا تغيير على التجار الحاليين).
-- merchant_offers: إدارة داخلية (بوابة التاجر + زرع المزوّد). ظهورها للعميل مرحلة لاحقة منفصلة.

-- 1) فئة نشاط التاجر (+ اسم حر للفئة المخصصة)
alter table public.merchants add column if not exists category text;
alter table public.merchants add column if not exists category_label text;
alter table public.merchants drop constraint if exists merchants_category_check;
alter table public.merchants add constraint merchants_category_check
  check (category is null or category in ('cafe','bakery','salon','services','retail','fitness','laundry','auto','education','digital','custom'));

-- 2) عروض التاجر
create table if not exists public.merchant_offers (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  type text not null,
  title text not null,
  description text,
  value text,
  start_date date not null default current_date,
  end_date date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint merchant_offers_type_check check (type in ('percent','fixed','bogo','free','bundle')),
  constraint merchant_offers_title_len check (char_length(title) between 2 and 120),
  constraint merchant_offers_dates_check check (end_date is null or end_date >= start_date)
);
create index if not exists merchant_offers_merchant_idx on public.merchant_offers (merchant_id, created_at desc);
create index if not exists merchant_offers_branch_idx on public.merchant_offers (branch_id);

-- حماية: خادمي فقط (service_role يتجاوز RLS) — لا وصول لـ anon/authenticated
alter table public.merchant_offers enable row level security;
revoke all on public.merchant_offers from anon, authenticated;
