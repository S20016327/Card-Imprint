-- 0017_merchant_signups.sql
-- Task-42: التسجيل الذاتي للأنشطة/التجار الجدد — طلب معلّق حتى موافقة المزوّد.
-- لا يُنشأ حساب تاجر إلا عند الموافقة (يفعّل + يبدأ تجربة 14 يومًا للمدفوعة). التحقق من البريد اختياري.

create table if not exists public.merchant_signups (
  id uuid default gen_random_uuid() primary key,
  ref text not null default ('REG-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 8))),
  business_name text not null,
  owner_name text,
  email text not null,
  password_hash text not null,
  phone text,
  city text not null,
  business_type text,
  address text,
  lat double precision,
  lng double precision,
  plan text not null default 'seed' check (plan in ('seed', 'athar', 'ibdaa', 'chains')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'yearly')),
  email_verified boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  provider_note text,
  merchant_id uuid references public.merchants(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

-- طلب معلّق واحد لكل بريد (يمكن إعادة التقديم بعد الرفض).
create unique index if not exists merchant_signups_pending_email_uniq on public.merchant_signups (lower(email)) where status = 'pending';
create index if not exists idx_merchant_signups_status on public.merchant_signups (status, created_at desc);
create unique index if not exists merchant_signups_ref_uniq on public.merchant_signups (ref);

alter table public.merchant_signups enable row level security;
drop policy if exists server_only on public.merchant_signups;
create policy server_only on public.merchant_signups for all to anon, authenticated using (false) with check (false);
revoke all on public.merchant_signups from anon, authenticated;
