-- 0100_core_card.sql — discount-card-platform (D-12, independent Supabase project)
-- Wave 1: discount card + customer page. Merchant/cashier UI is wave 0200.
-- Based on order 0100 §1, with the gaps found in review closed:
--   * merchants.subscription_expires_at  → subscription gating (§4.1 / §7.6 / SUBSCRIPTION_READ_ONLY)
--   * card_member_seq + cards.member_no default → DC-000123 generation
--   * customer_otps + otp_throttle        → OTP login + rate limit (§3.1/§3.2, T8)
-- Consume logic lives in 0103 (consume_redemption_token) so T1–T5 are testable in wave 1.

create extension if not exists pgcrypto;

-- ============ merchants & branches ============
create table merchants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  logo_url text, phone text, commercial_reg text,
  status text not null default 'trial' check (status in ('trial','active','suspended','closed')),
  subscription_expires_at timestamptz,          -- null ⇒ no expiry; past ⇒ read-only (offers hidden)
  created_at timestamptz not null default now()
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references merchants(id) on delete cascade,
  name text not null, city text not null,
  lat double precision, lng double precision,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============ customer (platform-wide, not per-merchant) ============
create table customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,                   -- E.164: +9665…
  first_name text,
  email text,
  status text not null default 'active' check (status in ('active','blocked','deleted')),
  marketing_consent boolean not null default false,   -- separate from service (PDPL)
  created_at timestamptz not null default now()
);

-- ============ card (one per customer) ============
create sequence card_member_seq start 100;
create table cards (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null unique references customers(id) on delete cascade,
  member_no text not null unique default ('DC-' || lpad(nextval('card_member_seq')::text, 6, '0')),
  tier text not null default 'silver' check (tier in ('silver','gold','platinum')),
  status text not null default 'active' check (status in ('active','blocked','expired')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- ============ offers ============
create table offers (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references merchants(id) on delete cascade,
  title text not null,
  description text,
  discount_type text not null check (discount_type in ('percentage','fixed','free_item','bogo')),
  discount_value numeric(10,2),
  item_name text,
  status text not null default 'draft' check (status in ('draft','active','paused','ended')),
  starts_at timestamptz, ends_at timestamptz,
  min_tier text check (min_tier in ('silver','gold','platinum')),
  cooldown_hours int,                           -- null ⇒ default 24 (per customer+merchant)
  per_customer_period text check (per_customer_period in ('day','week','month','total')),
  per_customer_max int,
  global_period text check (global_period in ('day','week','month','total')),
  global_max int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table offer_branches (
  offer_id uuid references offers(id) on delete cascade,
  branch_id uuid references branches(id) on delete cascade,
  primary key (offer_id, branch_id)
);

-- ============ redemption tokens (security core) ============
create table redemption_tokens (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references offers(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  nonce text not null unique,                   -- 16 random bytes (base64url)
  signature text not null,                      -- HMAC(server_secret, nonce|offer|customer|exp)
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,              -- issued_at + 120s
  used_at timestamptz,
  used_by text                                  -- staff id later (wave 0200)
);

-- ============ redemptions ledger ============
create table redemptions (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references merchants(id) on delete cascade,
  branch_id uuid references branches(id),
  offer_id uuid not null references offers(id),
  customer_id uuid not null references customers(id),
  token_id uuid references redemption_tokens(id),
  discount_type text, discount_value numeric(10,2),
  status text not null default 'applied' check (status in ('applied','reversed','disputed')),
  idempotency_key text unique,
  created_at timestamptz not null default now()
);

-- ============ OTP login + throttle (gap fix; basma pattern) ============
create table customer_otps (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  code_hash text not null,                      -- HMAC(pepper, code)
  expires_at timestamptz not null,
  attempts int not null default 0,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create table otp_throttle (
  key text primary key,                         -- phone:+9665… | ip:…
  attempts int not null default 0,
  window_start timestamptz not null default now()
);

-- ============ indexes (any growing where/order-by column) ============
create index offers_active_idx on offers (status, starts_at, ends_at);
create index offers_merchant_idx on offers (merchant_id);
create index tokens_nonce_idx on redemption_tokens (nonce, expires_at desc);
create index tokens_customer_idx on redemption_tokens (customer_id, offer_id, issued_at desc);
create index redemptions_cust_idx on redemptions (customer_id, offer_id, created_at desc);
create index redemptions_merchant_idx on redemptions (merchant_id, customer_id, created_at desc);
create index redemptions_token_idx on redemptions (token_id);
create index branches_merchant_idx on branches (merchant_id);
create index otps_phone_idx on customer_otps (phone, created_at desc);
