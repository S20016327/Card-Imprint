-- 0018_discount_codes.sql
-- Task-44: أكواد الخصم — قسم إدارة للمزوّد + حقل تطبيق في صفحة الدفع /pay.
-- كود تجريبي Cr27 (خصم 27٪) يُزرع لاحقًا عبر الخادم.

create table if not exists public.discount_codes (
  id uuid default gen_random_uuid() primary key,
  code text not null,
  type text not null default 'percent' check (type in ('percent', 'fixed')),
  value numeric(10, 2) not null check (value >= 0),
  active boolean not null default true,
  max_uses integer,
  used_count integer not null default 0,
  starts_at timestamptz,
  expires_at timestamptz,
  description text,
  created_at timestamptz not null default now()
);

create unique index if not exists discount_codes_code_uniq on public.discount_codes (upper(code));

alter table public.discount_codes enable row level security;
drop policy if exists server_only on public.discount_codes;
create policy server_only on public.discount_codes for all to anon, authenticated using (false) with check (false);
revoke all on public.discount_codes from anon, authenticated;

-- حقول الخصم في طلبات الدفع (المبلغ الأصلي + الخصم + الكود)
alter table public.payment_requests add column if not exists discount_code text;
alter table public.payment_requests add column if not exists discount_amount numeric(10, 2) not null default 0;
alter table public.payment_requests add column if not exists original_amount numeric(10, 2);
