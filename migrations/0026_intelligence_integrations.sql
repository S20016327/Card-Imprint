-- 0026 · الدفعة 3 «الذكاء والتكامل»: ربط الكاشير (Foodics/سلة/زد) + بصمة الذوق التلقائية + التقارير الأسبوعية
-- كل الجداول server_only (لا وصول من anon/authenticated) — الخادم فقط عبر service key.

/* ----- اتصالات الكاشير/المتجر ----- */
create table if not exists public.pos_connections (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  provider text not null check (provider in ('foodics','salla','zid','generic')),
  label text,
  status text not null default 'disconnected' check (status in ('connected','disconnected','error')),
  webhook_secret text not null,
  external_ref text,
  auto_stamp boolean not null default true,
  min_total numeric(12,2) not null default 0,
  stamps_per_order integer not null default 1 check (stamps_per_order between 1 and 5),
  learn_taste boolean not null default true,
  last_event_at timestamptz,
  last_error text,
  stats jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, provider)
);
create index if not exists idx_pos_conn_merchant on public.pos_connections (merchant_id);
alter table public.pos_connections enable row level security;
drop policy if exists server_only on public.pos_connections;
create policy server_only on public.pos_connections for all using (false) with check (false);
revoke all on public.pos_connections from anon, authenticated;

/* ----- الطلبات الواردة (idempotent لكل طلب خارجي) ----- */
create table if not exists public.pos_orders (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  connection_id uuid references public.pos_connections(id) on delete set null,
  provider text not null,
  external_id text not null,
  customer_id uuid references public.customers(id) on delete set null,
  card_id uuid references public.wallet_cards(id) on delete set null,
  branch_id uuid references public.branches(id) on delete set null,
  total numeric(12,2),
  currency text not null default 'SAR',
  items jsonb not null default '[]'::jsonb,
  stamp_id uuid references public.stamps(id) on delete set null,
  status text not null default 'received' check (status in ('received','stamped','skipped','duplicate')),
  skip_reason text,
  created_at timestamptz not null default now(),
  unique (merchant_id, provider, external_id)
);
create index if not exists idx_pos_orders_merchant on public.pos_orders (merchant_id, created_at desc);
create index if not exists idx_pos_orders_customer on public.pos_orders (customer_id);
alter table public.pos_orders enable row level security;
drop policy if exists server_only on public.pos_orders;
create policy server_only on public.pos_orders for all using (false) with check (false);
revoke all on public.pos_orders from anon, authenticated;

/* ----- بصمة الذوق: مصدر المفضّل (يدوي/تلقائي) + عدّادات الأصناف ----- */
alter table public.customers add column if not exists favorite_source text not null default 'manual';
alter table public.customers add column if not exists taste_updated_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'customers_favorite_source_check') then
    alter table public.customers add constraint customers_favorite_source_check check (favorite_source in ('manual','auto'));
  end if;
end $$;

create table if not exists public.customer_item_counts (
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  item_name text not null,
  qty integer not null default 0,
  last_at timestamptz not null default now(),
  primary key (customer_id, item_name)
);
create index if not exists idx_item_counts_merchant on public.customer_item_counts (merchant_id, qty desc);
alter table public.customer_item_counts enable row level security;
drop policy if exists server_only on public.customer_item_counts;
create policy server_only on public.customer_item_counts for all using (false) with check (false);
revoke all on public.customer_item_counts from anon, authenticated;

/* ----- التقارير الأسبوعية ----- */
alter table public.merchants add column if not exists weekly_report_enabled boolean not null default true;
alter table public.merchants add column if not exists weekly_report_channel text not null default 'auto';
alter table public.merchants add column if not exists weekly_report_to text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'merchants_weekly_report_channel_check') then
    alter table public.merchants add constraint merchants_weekly_report_channel_check check (weekly_report_channel in ('auto','email','whatsapp','off'));
  end if;
end $$;

create table if not exists public.merchant_reports (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  week_start date not null,
  week_end date not null,
  channel text not null check (channel in ('email','whatsapp')),
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  payload jsonb not null default '{}'::jsonb,
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (merchant_id, week_start, channel)
);
create index if not exists idx_reports_merchant on public.merchant_reports (merchant_id, week_start desc);
alter table public.merchant_reports enable row level security;
drop policy if exists server_only on public.merchant_reports;
create policy server_only on public.merchant_reports for all using (false) with check (false);
revoke all on public.merchant_reports from anon, authenticated;

/* ----- بوابة المزود: التقارير الأسبوعية ميزة محكومة (إبداع فأعلى) ----- */
insert into public.plan_features (plan, feature_key, enabled) values
  ('seed','weekly_reports',false),
  ('athar','weekly_reports',false),
  ('ibdaa','weekly_reports',true),
  ('chains','weekly_reports',true)
on conflict (plan, feature_key) do nothing;

/* ----- عدّاد الأصناف ذرّي (upsert) ----- */
create or replace function public.fn_bump_item_count(p_merchant uuid, p_customer uuid, p_item text, p_qty integer)
 returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if p_item is null or length(trim(p_item)) = 0 then return; end if;
  insert into public.customer_item_counts (merchant_id, customer_id, item_name, qty, last_at)
  values (p_merchant, p_customer, trim(p_item), greatest(p_qty, 1), now())
  on conflict (customer_id, item_name)
  do update set qty = public.customer_item_counts.qty + greatest(p_qty, 1), last_at = now();
end $function$;
