-- 0101_rls.sql — explicit RLS. Server (service_role) is the only writer/reader of private data.
-- Public-by-nature reads are allowed for anon/authenticated, but gated so offers of a merchant
-- whose subscription is not valid are NEVER exposed (order §7.6) — enforced at the DB, not only the API.
-- Lesson customer_wallet: any new VIEW must be created WITH (security_invoker = true) and anon-scanned.

alter table merchants          enable row level security;
alter table branches           enable row level security;
alter table customers          enable row level security;
alter table cards              enable row level security;
alter table offers             enable row level security;
alter table offer_branches     enable row level security;
alter table redemption_tokens  enable row level security;
alter table redemptions        enable row level security;
alter table customer_otps      enable row level security;
alter table otp_throttle       enable row level security;

-- helper predicate: merchant is allowed to be publicly visible (valid subscription)
-- (inlined in each policy below to keep policies self-contained)

-- Public offers: only active + in-window + merchant subscription valid.
create policy offers_public_read on offers
  for select to anon, authenticated
  using (
    status = 'active'
    and (starts_at is null or starts_at <= now())
    and (ends_at   is null or ends_at   >  now())
    and exists (select 1 from merchants m
                where m.id = offers.merchant_id
                  and m.status in ('trial','active')
                  and (m.subscription_expires_at is null or m.subscription_expires_at > now()))
  );

-- Public branches: active branch of a publicly-visible merchant (fixes exposing suspended merchants' branches).
create policy branches_public_read on branches
  for select to anon, authenticated
  using (
    active
    and exists (select 1 from merchants m
                where m.id = branches.merchant_id and m.status in ('trial','active'))
  );

-- Public merchants: valid subscription only.
create policy merchants_public_read on merchants
  for select to anon, authenticated
  using (status in ('trial','active')
         and (subscription_expires_at is null or subscription_expires_at > now()));

-- Everything else: server-only, explicit documented deny (not accidental).
do $$ declare t text;
begin
  foreach t in array array['customers','cards','redemption_tokens','redemptions','offer_branches','customer_otps','otp_throttle'] loop
    execute format('create policy server_only on %I for all using (false) with check (false)', t);
    execute format($f$comment on table %I is 'service_role only — access via Node API'$f$, t);
  end loop;
end $$;

-- service_role bypasses RLS by design; the Node API is the only path that uses it.
-- anon/authenticated get NO grant on private tables beyond what RLS already denies; we also
-- revoke direct privileges on the sensitive tables so a missing policy can never leak (defense in depth).
revoke all on public.customers         from anon, authenticated;
revoke all on public.cards             from anon, authenticated;
revoke all on public.redemption_tokens from anon, authenticated;
revoke all on public.redemptions       from anon, authenticated;
revoke all on public.offer_branches    from anon, authenticated;
revoke all on public.customer_otps     from anon, authenticated;
revoke all on public.otp_throttle      from anon, authenticated;
