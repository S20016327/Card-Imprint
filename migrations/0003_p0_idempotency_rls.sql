-- 0003_p0_idempotency_rls.sql
-- P0-4: idempotency keys on stamps / redemptions (prevent double stamp / double redeem).
-- P0-5: explicit deny policies on server-only tables + intentional public read of plan_features.

-- P0-4 ----------------------------------------------------------------------
alter table public.stamps      add column if not exists idempotency_key text;
alter table public.redemptions add column if not exists idempotency_key text;

create unique index if not exists stamps_idem_uq
  on public.stamps (idempotency_key) where idempotency_key is not null;
create unique index if not exists redemptions_idem_uq
  on public.redemptions (idempotency_key) where idempotency_key is not null;

-- P0-5 ----------------------------------------------------------------------
-- These tables are reachable only through the Node API using service_role (which
-- bypasses RLS). anon / authenticated must read 0 rows. Deny is explicit, not accidental.
do $$
declare t text;
begin
  foreach t in array array['card_links','customer_otps','portal_accounts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists server_only on public.%I', t);
    execute format('create policy server_only on public.%I for all to anon, authenticated using (false) with check (false)', t);
    execute format('comment on table public.%I is %L', t, 'service_role only — access via Node API. anon/authenticated denied.');
  end loop;
end $$;

-- plan_features is a public, non-sensitive pricing matrix: intentional public read.
drop policy if exists plan_features_public_read on public.plan_features;
create policy plan_features_public_read on public.plan_features
  for select to anon, authenticated using (true);
