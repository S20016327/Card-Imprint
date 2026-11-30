-- 0024: الدفعة 2 — حوكمة الميزات الحصرية + النمو الفيروسي
-- ============================================================
-- (أ) حوكمة: تجاوز الميزات لكل تاجر (منح/سحب) فوق افتراضي الباقة
create table if not exists public.merchant_feature_overrides (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  feature_key text not null,
  mode text not null check (mode in ('grant','revoke')),
  expires_at timestamptz,
  note text,
  granted_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, feature_key)
);
create index if not exists idx_mfo_merchant on public.merchant_feature_overrides (merchant_id);
alter table public.merchant_feature_overrides enable row level security;
drop policy if exists server_only on public.merchant_feature_overrides;
create policy server_only on public.merchant_feature_overrides for all using (false) with check (false);
revoke all on public.merchant_feature_overrides from anon, authenticated;

-- الميزات الحصرية للدفعة 2: افتراضيًا مقفلة إلا أعلى باقة (سلاسل)
insert into public.plan_features (plan, feature_key, enabled) values
  ('seed','gift_stamps',false),('seed','group_challenges',false),('seed','referrals',false),('seed','rewards_market',false),
  ('athar','gift_stamps',false),('athar','group_challenges',false),('athar','referrals',false),('athar','rewards_market',false),
  ('ibdaa','gift_stamps',false),('ibdaa','group_challenges',false),('ibdaa','referrals',false),('ibdaa','rewards_market',false),
  ('chains','gift_stamps',true),('chains','group_challenges',true),('chains','referrals',true),('chains','rewards_market',true)
on conflict (plan, feature_key) do nothing;

-- (ب) إهداء ختم
create table if not exists public.gift_stamps (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  from_customer_id uuid not null references public.customers(id) on delete cascade,
  from_card_id uuid references public.wallet_cards(id) on delete set null,
  token text not null unique,
  to_name text,
  status text not null default 'pending' check (status in ('pending','accepted','expired','revoked')),
  accepted_by uuid references public.customers(id) on delete set null,
  accepted_card_id uuid references public.wallet_cards(id) on delete set null,
  stamp_id uuid references public.stamps(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);
create index if not exists idx_gift_merchant on public.gift_stamps (merchant_id, created_at desc);
alter table public.gift_stamps enable row level security;
drop policy if exists server_only on public.gift_stamps;
create policy server_only on public.gift_stamps for all using (false) with check (false);
revoke all on public.gift_stamps from anon, authenticated;

-- (ج) التحديات الجماعية
create table if not exists public.challenges (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  name text not null,
  goal integer not null check (goal between 10 and 1000),
  reward_text text not null default '',
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  status text not null default 'active' check (status in ('active','completed','cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists idx_challenges_merchant on public.challenges (merchant_id, created_at desc);
create table if not exists public.challenge_members (
  id uuid default gen_random_uuid() primary key,
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  card_id uuid references public.wallet_cards(id) on delete set null,
  joined_at timestamptz not null default now(),
  unique (challenge_id, customer_id)
);
create index if not exists idx_chmembers_challenge on public.challenge_members (challenge_id);
alter table public.challenges enable row level security;
drop policy if exists server_only on public.challenges;
create policy server_only on public.challenges for all using (false) with check (false);
revoke all on public.challenges from anon, authenticated;
alter table public.challenge_members enable row level security;
drop policy if exists server_only on public.challenge_members;
create policy server_only on public.challenge_members for all using (false) with check (false);
revoke all on public.challenge_members from anon, authenticated;

-- (د) الإحالة الثنائية
create table if not exists public.referrals (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  referrer_customer_id uuid not null references public.customers(id) on delete cascade,
  code text not null unique,
  referee_customer_id uuid references public.customers(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','joined','visited','rewarded')),
  referrer_reward integer not null default 2,
  referee_reward integer not null default 1,
  rewarded_at timestamptz,
  visited_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_referrals_merchant on public.referrals (merchant_id, created_at desc);
create index if not exists idx_referrals_referrer on public.referrals (referrer_customer_id);
alter table public.referrals enable row level security;
drop policy if exists server_only on public.referrals;
create policy server_only on public.referrals for all using (false) with check (false);
revoke all on public.referrals from anon, authenticated;

-- (هـ) سوق المكافآت
create table if not exists public.reward_items (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  name text not null,
  description text not null default '',
  icon text not null default '🎁',
  category text not null default 'drinks',
  cost integer not null check (cost between 1 and 200),
  daily_limit integer,
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_reward_items_merchant on public.reward_items (merchant_id, sort);
create table if not exists public.reward_redemptions (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  reward_item_id uuid not null references public.reward_items(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  card_id uuid references public.wallet_cards(id) on delete set null,
  cost integer not null,
  code text not null unique,
  status text not null default 'pending' check (status in ('pending','fulfilled','cancelled')),
  created_at timestamptz not null default now(),
  fulfilled_at timestamptz
);
create index if not exists idx_reward_red_merchant on public.reward_redemptions (merchant_id, created_at desc);
alter table public.reward_items enable row level security;
drop policy if exists server_only on public.reward_items;
create policy server_only on public.reward_items for all using (false) with check (false);
revoke all on public.reward_items from anon, authenticated;
alter table public.reward_redemptions enable row level security;
drop policy if exists server_only on public.reward_redemptions;
create policy server_only on public.reward_redemptions for all using (false) with check (false);
revoke all on public.reward_redemptions from anon, authenticated;

-- (و) خصم أختام	atomic (للسوق/الإهداء) — لا يمس lifetime/tier
create or replace function public.fn_spend_stamps(p_card_id uuid, p_amount integer)
 returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare cur integer;
begin
  select stamps_count into cur from public.wallet_cards where id = p_card_id for update;
  if cur is null or cur < p_amount then return false; end if;
  update public.wallet_cards set stamps_count = cur - p_amount, updated_at = now() where id = p_card_id;
  return true;
end $function$;
