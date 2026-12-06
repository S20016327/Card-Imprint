-- 0035: v57 — إشعارات الويب (Web Push) لعميل بصمة إبداع
-- كل التغييرات إضافية وحارسة بـ if not exists — لا تكسر أي بيانات قائمة ولا تلمس أي جدول قديم.

-- 1) اشتراكات الدفع لكل عميل (جهاز واحد = صف واحد)
create table if not exists public.push_subscriptions (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  card_id uuid references public.wallet_cards(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  ua text,
  lang text default 'ar',
  active boolean not null default true,
  fail_count int not null default 0,
  last_ok_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create unique index if not exists push_subscriptions_endpoint_uidx on public.push_subscriptions (endpoint);
create index if not exists push_subscriptions_customer_idx on public.push_subscriptions (customer_id, active);
create index if not exists push_subscriptions_merchant_idx on public.push_subscriptions (merchant_id, active);

-- 2) سجل الإرسال — لمنع التكرار وقياس النجاح
create table if not exists public.push_log (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid references public.merchants(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete cascade,
  subscription_id uuid references public.push_subscriptions(id) on delete set null,
  kind text not null,
  ref_id uuid,
  status text not null,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists push_log_dedupe_idx on public.push_log (customer_id, kind, ref_id, created_at desc);
create index if not exists push_log_merchant_idx on public.push_log (merchant_id, created_at desc);

-- 3) حماية: خادمي فقط (service_role يتجاوز RLS)
alter table public.push_subscriptions enable row level security;
alter table public.push_log enable row level security;
drop policy if exists server_only on public.push_subscriptions;
create policy server_only on public.push_subscriptions for all using (false) with check (false);
drop policy if exists server_only on public.push_log;
create policy server_only on public.push_log for all using (false) with check (false);
revoke all on public.push_subscriptions from anon, authenticated;
revoke all on public.push_log from anon, authenticated;
