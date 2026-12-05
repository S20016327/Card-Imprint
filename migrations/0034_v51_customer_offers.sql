-- 0034: v51 — عروض العميل + الإهداء الثنائي + العرض الخاطف + عرض الذوق
-- كل التغييرات إضافية (additive) وحارسة بـ if not exists — لا تكسر أي بيانات قائمة.

-- 1) العرض الخاطف: مدة بالدقائق (15–60) أو null = عرض عادي
alter table public.merchant_offers add column if not exists flash_minutes int;
alter table public.merchant_offers drop constraint if exists merchant_offers_flash_minutes_check;
alter table public.merchant_offers add constraint merchant_offers_flash_minutes_check
  check (flash_minutes is null or (flash_minutes between 15 and 60));

-- 2) الإهداء الثنائي: تتبّع ختم الترحيب (للصديق) وختم الشكر (للمُهدي)
alter table public.gift_stamps add column if not exists welcome_stamp_id uuid references public.stamps(id) on delete set null;
alter table public.gift_stamps add column if not exists thankyou_stamp_id uuid references public.stamps(id) on delete set null;

-- 3) عرض الذوق: مفتاح إيقاف اختياري للعميل (مفعّل افتراضيًا)
alter table public.customers add column if not exists offers_personalized boolean not null default true;

-- 4) مطالبات العرض الخاطف: تُنشأ لحظة دخول الدائرة، تنتهي بعد flash_minutes
create table if not exists public.flash_claims (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  card_id uuid not null references public.wallet_cards(id) on delete cascade,
  offer_id uuid not null references public.merchant_offers(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists flash_claims_card_idx on public.flash_claims (card_id, expires_at desc);
create index if not exists flash_claims_offer_idx on public.flash_claims (offer_id);
create index if not exists flash_claims_merchant_idx on public.flash_claims (merchant_id, created_at desc);

-- حماية: خادمي فقط (service_role يتجاوز RLS) — لا وصول لـ anon/authenticated
alter table public.flash_claims enable row level security;
drop policy if exists server_only on public.flash_claims;
create policy server_only on public.flash_claims for all using (false) with check (false);
revoke all on public.flash_claims from anon, authenticated;
