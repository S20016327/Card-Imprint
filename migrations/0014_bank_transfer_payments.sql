-- 0014: الدفع عبر التحويل البنكي (بلا بوابات عالمية) — حسابات بنكية + طلبات دفع.
-- الوجهان: صفحة اشتراك للعميل/التاجر + لوحة مزوّد لإدارة الحسابات وتأكيد التحويلات وتفعيل الباقات.

create table if not exists public.bank_accounts (
  id uuid default gen_random_uuid() primary key,
  bank_name text not null,
  account_name text not null,
  iban text not null,
  account_number text,
  currency text not null default 'SAR',
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.payment_requests (
  id uuid default gen_random_uuid() primary key,
  ref text not null default ('PAY-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 8))),
  merchant_id uuid references public.merchants(id) on delete set null,
  business_name text not null,
  contact text not null,
  plan text not null check (plan in ('seed', 'athar', 'ibdaa', 'chains')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'yearly')),
  amount numeric(10, 2) not null default 0,
  currency text not null default 'SAR',
  payer_name text,
  transfer_ref text,
  receipt_data text,
  note text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  provider_note text,
  invoice_no text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists idx_payment_requests_status on public.payment_requests (status, created_at desc);
create index if not exists idx_payment_requests_merchant on public.payment_requests (merchant_id);

alter table public.bank_accounts enable row level security;
alter table public.payment_requests enable row level security;
drop policy if exists server_only on public.bank_accounts;
create policy server_only on public.bank_accounts for all to anon, authenticated using (false) with check (false);
drop policy if exists server_only on public.payment_requests;
create policy server_only on public.payment_requests for all to anon, authenticated using (false) with check (false);