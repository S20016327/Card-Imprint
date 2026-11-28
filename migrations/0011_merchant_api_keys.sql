-- 0011_merchant_api_keys.sql
-- الدفعة 4: مفاتيح API للتاجر (ميزة api_access) لتكامل POS.
-- المفتاح الخام لا يُخزَّن أبدًا — يُخزَّن HMAC-SHA256(key, HASH_PEPPER) فقط، ويُعرض مرة واحدة عند الإنشاء.
create table if not exists public.merchant_api_keys (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  label text not null,
  key_hash text not null unique,
  key_prefix text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists merchant_api_keys_merchant_idx on public.merchant_api_keys(merchant_id);

alter table public.merchant_api_keys enable row level security;
drop policy if exists server_only on public.merchant_api_keys;
create policy server_only on public.merchant_api_keys
  for all to anon, authenticated using (false) with check (false);
comment on table public.merchant_api_keys is 'service_role only — access via Node API. anon/authenticated denied.';

-- منح ذاتية الاكتفاء (نمط 0006 دون تعديله): الحجب بسياسة RLS لا بغياب المنح.
grant select on public.merchant_api_keys to anon, authenticated;
grant all on public.merchant_api_keys to service_role;

-- Rollback مستقل:
-- drop table if exists public.merchant_api_keys;
