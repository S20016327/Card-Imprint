-- 0001_full_schema.sql — Baseline schema for basmat-ibdaa-portal (stamps product).
-- Generated from the live Imprint Studio catalog (public schema, portal objects only).
-- Replay order: 0001 baseline, then 0002+ security migrations. Idempotent where practical.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.merchants (
  id uuid default gen_random_uuid() not null,
  owner_id uuid,
  name text not null,
  commercial_reg text,
  phone text,
  plan text default 'seed'::text not null,
  created_at timestamptz default now() not null,
  status text default 'trial'::text not null,
  provider_notes text,
  trial_ends_at timestamptz default (now() + '14 days'::interval),
  updated_at timestamptz default now() not null
);

create table if not exists public.branches (
  id uuid default gen_random_uuid() not null,
  merchant_id uuid not null,
  name text not null,
  city text not null,
  lat double precision not null,
  lng double precision not null,
  radius_m integer default 120 not null,
  circle_message text default 'يا {الاسم}، مرّيت من جنبنا؟ ☕ قهوتك المفضلة تنتظرك'::text not null,
  quiet_hours boolean default true not null,
  weekly_cap integer default 1 not null,
  active boolean default true not null,
  created_at timestamptz default now() not null,
  join_slug text default encode(gen_random_bytes(5), 'hex'::text),
  join_enabled boolean default true not null,
  updated_at timestamptz default now() not null
);

create table if not exists public.loyalty_programs (
  id uuid default gen_random_uuid() not null,
  merchant_id uuid not null,
  name text default 'كارت البصمة'::text not null,
  stamps_required integer default 8 not null,
  reward_text text default 'قهوتك المختصة مجانًا ☕'::text not null,
  tier_rules jsonb default '{"gold": 24, "silver": 0, "platinum": 64}'::jsonb not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create table if not exists public.campaigns (
  id uuid default gen_random_uuid() not null,
  merchant_id uuid not null,
  kind text not null,
  message_template text not null,
  active boolean default false not null,
  schedule jsonb default '{}'::jsonb not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create table if not exists public.customers (
  id uuid default gen_random_uuid() not null,
  merchant_id uuid not null,
  first_name text not null,
  phone_hash text,
  location_consent boolean default false not null,
  push_consent boolean default false not null,
  favorite_item text,
  birthday date,
  created_at timestamptz default now() not null,
  email text,
  phone text,
  contact_consent boolean default false not null,
  status text default 'invited'::text not null,
  source text default 'manual'::text not null,
  origin_branch_id uuid,
  invited_at timestamptz default now() not null,
  activated_at timestamptz,
  last_visit_at timestamptz,
  updated_at timestamptz default now() not null
);

create table if not exists public.wallet_cards (
  id uuid default gen_random_uuid() not null,
  merchant_id uuid not null,
  program_id uuid not null,
  customer_id uuid not null,
  origin_branch_id uuid,
  apple_serial text,
  google_object_id text,
  stamps_count integer default 0 not null,
  lifetime_stamps integer default 0 not null,
  tier text default 'فضية'::text not null,
  status text default 'active'::text not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create table if not exists public.card_links (
  id uuid default gen_random_uuid() not null,
  merchant_id uuid not null,
  customer_id uuid not null,
  branch_id uuid,
  token text default encode(gen_random_bytes(16), 'hex'::text) not null,
  status text default 'active'::text not null,
  channel text default 'link'::text not null,
  sent_at timestamptz,
  opened_at timestamptz,
  activated_at timestamptz,
  expires_at timestamptz default (now() + '30 days'::interval) not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create table if not exists public.stamps (
  id uuid default gen_random_uuid() not null,
  merchant_id uuid not null,
  card_id uuid not null,
  branch_id uuid,
  source text default 'qr'::text not null,
  created_at timestamptz default now() not null
);

create table if not exists public.redemptions (
  id uuid default gen_random_uuid() not null,
  merchant_id uuid not null,
  card_id uuid not null,
  branch_id uuid,
  reward_text text not null,
  created_at timestamptz default now() not null
);

create table if not exists public.circle_events (
  id uuid default gen_random_uuid() not null,
  merchant_id uuid not null,
  card_id uuid not null,
  branch_id uuid,
  event_type text not null,
  consented boolean default true not null,
  created_at timestamptz default now() not null
);

create table if not exists public.customer_otps (
  id uuid default gen_random_uuid() not null,
  phone text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer default 0 not null,
  consumed_at timestamptz,
  created_at timestamptz default now() not null
);

create table if not exists public.portal_accounts (
  id uuid default gen_random_uuid() not null,
  merchant_id uuid,
  role text not null,
  label text not null,
  access_code_hash text not null,
  access_code_hint text,
  active boolean default true not null,
  last_login_at timestamptz,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create table if not exists public.plan_features (
  plan text not null,
  feature_key text not null,
  enabled boolean default false not null
);

alter table public.branches add constraint branches_join_slug_key UNIQUE (join_slug);
alter table public.branches add constraint branches_pkey PRIMARY KEY (id);
alter table public.branches add constraint branches_radius_m_check CHECK (((radius_m >= 50) AND (radius_m <= 300)));
alter table public.branches add constraint branches_weekly_cap_check CHECK (((weekly_cap >= 0) AND (weekly_cap <= 4)));
alter table public.campaigns add constraint campaigns_kind_check CHECK ((kind = ANY (ARRAY['birthday'::text, 'payday'::text, 'national_day'::text, 'founding_day'::text, 'ramadan_eid'::text, 'custom'::text])));
alter table public.campaigns add constraint campaigns_pkey PRIMARY KEY (id);
alter table public.card_links add constraint card_links_pkey PRIMARY KEY (id);
alter table public.card_links add constraint card_links_status_check CHECK ((status = ANY (ARRAY['active'::text, 'revoked'::text, 'expired'::text])));
alter table public.card_links add constraint card_links_token_key UNIQUE (token);
alter table public.circle_events add constraint circle_events_consented_check CHECK ((consented = true));
alter table public.circle_events add constraint circle_events_event_type_check CHECK ((event_type = ANY (ARRAY['enter'::text, 'open'::text, 'stamp_after_open'::text])));
alter table public.circle_events add constraint circle_events_pkey PRIMARY KEY (id);
alter table public.customer_otps add constraint customer_otps_pkey PRIMARY KEY (id);
alter table public.customers add constraint customers_merchant_id_phone_hash_key UNIQUE (merchant_id, phone_hash);
alter table public.customers add constraint customers_pkey PRIMARY KEY (id);
alter table public.customers add constraint customers_status_check CHECK ((status = ANY (ARRAY['invited'::text, 'active'::text, 'inactive'::text, 'blocked'::text, 'deleted'::text])));
alter table public.loyalty_programs add constraint loyalty_programs_pkey PRIMARY KEY (id);
alter table public.loyalty_programs add constraint loyalty_programs_stamps_required_check CHECK (((stamps_required >= 3) AND (stamps_required <= 20)));
alter table public.merchants add constraint merchants_pkey PRIMARY KEY (id);
alter table public.merchants add constraint merchants_plan_check CHECK ((plan = ANY (ARRAY['seed'::text, 'athar'::text, 'ibdaa'::text, 'chains'::text])));
alter table public.merchants add constraint merchants_status_check CHECK ((status = ANY (ARRAY['trial'::text, 'active'::text, 'suspended'::text])));
alter table public.plan_features add constraint plan_features_pkey PRIMARY KEY (plan, feature_key);
alter table public.plan_features add constraint plan_features_plan_check CHECK ((plan = ANY (ARRAY['seed'::text, 'athar'::text, 'ibdaa'::text, 'chains'::text])));
alter table public.portal_accounts add constraint portal_accounts_access_code_hash_key UNIQUE (access_code_hash);
alter table public.portal_accounts add constraint portal_accounts_check CHECK ((((role = 'provider'::text) AND (merchant_id IS NULL)) OR ((role = 'merchant'::text) AND (merchant_id IS NOT NULL))));
alter table public.portal_accounts add constraint portal_accounts_pkey PRIMARY KEY (id);
alter table public.portal_accounts add constraint portal_accounts_role_check CHECK ((role = ANY (ARRAY['merchant'::text, 'provider'::text])));
alter table public.redemptions add constraint redemptions_pkey PRIMARY KEY (id);
alter table public.stamps add constraint stamps_pkey PRIMARY KEY (id);
alter table public.stamps add constraint stamps_source_check CHECK ((source = ANY (ARRAY['qr'::text, 'nfc'::text, 'pos'::text, 'manual'::text])));
alter table public.wallet_cards add constraint wallet_cards_apple_serial_key UNIQUE (apple_serial);
alter table public.wallet_cards add constraint wallet_cards_google_object_id_key UNIQUE (google_object_id);
alter table public.wallet_cards add constraint wallet_cards_pkey PRIMARY KEY (id);
alter table public.wallet_cards add constraint wallet_cards_program_id_customer_id_key UNIQUE (program_id, customer_id);
alter table public.wallet_cards add constraint wallet_cards_status_check CHECK ((status = ANY (ARRAY['active'::text, 'paused'::text, 'deleted'::text])));

alter table public.branches add constraint branches_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE;
alter table public.campaigns add constraint campaigns_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE;
alter table public.card_links add constraint card_links_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL;
alter table public.card_links add constraint card_links_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE;
alter table public.card_links add constraint card_links_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE;
alter table public.circle_events add constraint circle_events_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL;
alter table public.circle_events add constraint circle_events_card_id_fkey FOREIGN KEY (card_id) REFERENCES wallet_cards(id) ON DELETE CASCADE;
alter table public.circle_events add constraint circle_events_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE;
alter table public.customers add constraint customers_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE;
alter table public.customers add constraint customers_origin_branch_id_fkey FOREIGN KEY (origin_branch_id) REFERENCES branches(id) ON DELETE SET NULL;
alter table public.loyalty_programs add constraint loyalty_programs_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE;
alter table public.merchants add constraint merchants_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.portal_accounts add constraint portal_accounts_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE;
alter table public.redemptions add constraint redemptions_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL;
alter table public.redemptions add constraint redemptions_card_id_fkey FOREIGN KEY (card_id) REFERENCES wallet_cards(id) ON DELETE CASCADE;
alter table public.redemptions add constraint redemptions_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE;
alter table public.stamps add constraint stamps_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE SET NULL;
alter table public.stamps add constraint stamps_card_id_fkey FOREIGN KEY (card_id) REFERENCES wallet_cards(id) ON DELETE CASCADE;
alter table public.stamps add constraint stamps_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE;
alter table public.wallet_cards add constraint wallet_cards_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE;
alter table public.wallet_cards add constraint wallet_cards_merchant_id_fkey FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE;
alter table public.wallet_cards add constraint wallet_cards_origin_branch_id_fkey FOREIGN KEY (origin_branch_id) REFERENCES branches(id) ON DELETE SET NULL;
alter table public.wallet_cards add constraint wallet_cards_program_id_fkey FOREIGN KEY (program_id) REFERENCES loyalty_programs(id) ON DELETE CASCADE;

create index if not exists idx_branches_merchant ON public.branches USING btree (merchant_id);
create index if not exists idx_card_links_customer ON public.card_links USING btree (customer_id, created_at DESC);
create index if not exists idx_card_links_merchant_status ON public.card_links USING btree (merchant_id, status);
create index if not exists idx_circle_branch_time ON public.circle_events USING btree (branch_id, created_at DESC);
create index if not exists idx_customer_otps_phone ON public.customer_otps USING btree (phone, created_at DESC);
create unique index if not exists customers_merchant_email_uniq ON public.customers USING btree (merchant_id, lower(email)) WHERE (email IS NOT NULL);
create index if not exists idx_customers_branch ON public.customers USING btree (merchant_id, origin_branch_id);
create index if not exists idx_customers_merchant ON public.customers USING btree (merchant_id);
create index if not exists idx_customers_source ON public.customers USING btree (merchant_id, source);
create index if not exists idx_customers_status ON public.customers USING btree (merchant_id, status);
create index if not exists idx_stamps_card_time ON public.stamps USING btree (card_id, created_at DESC);
create index if not exists idx_cards_customer ON public.wallet_cards USING btree (customer_id);

create or replace function public.current_merchant_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select id from merchants where owner_id = auth.uid() limit 1
$function$
;

create or replace function public.fn_apply_redemption()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update wallet_cards set stamps_count = 0, updated_at = now() where id = new.card_id;
  return new;
end $function$
;

create or replace function public.fn_apply_stamp()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update wallet_cards
     set stamps_count = stamps_count + 1,
         lifetime_stamps = lifetime_stamps + 1,
         tier = case when lifetime_stamps + 1 >= 64 then 'بلاتينية'
                     when lifetime_stamps + 1 >= 24 then 'ذهبية'
                     else 'فضية' end,
         updated_at = now()
   where id = new.card_id;
  return new;
end $function$
;

create or replace function public.fn_set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin new.updated_at = now(); return new; end $function$
;

create or replace function public.fn_touch_customer_visit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update customers c
     set last_visit_at = new.created_at,
         status = case when c.status in ('invited','inactive') then 'active' else c.status end,
         activated_at = coalesce(c.activated_at, new.created_at),
         updated_at = now()
    from wallet_cards w
   where w.id = new.card_id and c.id = w.customer_id;
  return new;
end $function$
;

create trigger trg_set_updated_at BEFORE UPDATE ON public.branches FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
create trigger trg_set_updated_at BEFORE UPDATE ON public.campaigns FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
create trigger trg_set_updated_at BEFORE UPDATE ON public.card_links FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
create trigger trg_set_updated_at BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
create trigger trg_set_updated_at BEFORE UPDATE ON public.loyalty_programs FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
create trigger trg_set_updated_at BEFORE UPDATE ON public.merchants FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
create trigger trg_set_updated_at BEFORE UPDATE ON public.portal_accounts FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();
create trigger trg_apply_redemption AFTER INSERT ON public.redemptions FOR EACH ROW EXECUTE FUNCTION fn_apply_redemption();
create trigger trg_apply_stamp AFTER INSERT ON public.stamps FOR EACH ROW EXECUTE FUNCTION fn_apply_stamp();
create trigger trg_touch_customer_visit AFTER INSERT ON public.stamps FOR EACH ROW EXECUTE FUNCTION fn_touch_customer_visit();

create or replace view public.customer_directory as
 SELECT c.id,
    c.merchant_id,
    c.first_name,
    c.email,
    c.phone,
    c.location_consent,
    c.push_consent,
    c.contact_consent,
    c.favorite_item,
    c.birthday,
    c.status,
    c.source,
    c.origin_branch_id,
    c.invited_at,
    c.activated_at,
    c.last_visit_at,
    c.created_at,
    c.updated_at,
    w.id AS card_id,
    COALESCE(w.stamps_count, 0) AS stamps_count,
    COALESCE(w.lifetime_stamps, 0) AS lifetime_stamps,
    COALESCE(w.tier, 'فضية'::text) AS tier,
    COALESCE(w.status, 'none'::text) AS card_status,
    w.program_id,
    lp.stamps_required,
    lp.reward_text,
    b.name AS branch_name,
    b.city AS branch_city,
    ls.last_stamp_at,
    cl.id AS link_id,
    cl.token AS link_token,
    cl.status AS link_status,
    cl.channel AS link_channel,
    cl.sent_at AS link_sent_at,
    cl.opened_at AS link_opened_at,
    cl.activated_at AS link_activated_at,
    cl.expires_at AS link_expires_at,
    cl.created_at AS link_created_at
   FROM (((((customers c
     LEFT JOIN wallet_cards w ON ((w.customer_id = c.id)))
     LEFT JOIN loyalty_programs lp ON ((lp.id = w.program_id)))
     LEFT JOIN branches b ON ((b.id = COALESCE(c.origin_branch_id, w.origin_branch_id))))
     LEFT JOIN LATERAL ( SELECT max(s.created_at) AS last_stamp_at
           FROM stamps s
          WHERE (s.card_id = w.id)) ls ON (true))
     LEFT JOIN LATERAL ( SELECT k.id,
            k.merchant_id,
            k.customer_id,
            k.branch_id,
            k.token,
            k.status,
            k.channel,
            k.sent_at,
            k.opened_at,
            k.activated_at,
            k.expires_at,
            k.created_at,
            k.updated_at
           FROM card_links k
          WHERE (k.customer_id = c.id)
          ORDER BY k.created_at DESC
         LIMIT 1) cl ON (true));

create or replace view public.customer_wallet as
 SELECT c.id AS customer_id,
    c.phone,
    c.first_name,
    c.status AS customer_status,
    c.location_consent,
    c.contact_consent,
    c.push_consent,
    c.merchant_id,
    m.name AS merchant_name,
    m.status AS merchant_status,
    m.plan AS merchant_plan,
    w.id AS card_id,
    w.stamps_count,
    w.lifetime_stamps,
    w.tier,
    w.status AS card_status,
    w.origin_branch_id,
    w.created_at AS card_created_at,
    w.updated_at AS card_updated_at,
    p.id AS program_id,
    p.name AS program_name,
    p.stamps_required,
    p.reward_text,
    b.name AS branch_name,
    b.city AS branch_city
   FROM ((((customers c
     JOIN wallet_cards w ON ((w.customer_id = c.id)))
     JOIN merchants m ON ((m.id = c.merchant_id)))
     JOIN loyalty_programs p ON ((p.id = w.program_id)))
     LEFT JOIN branches b ON ((b.id = w.origin_branch_id)))
  WHERE ((c.phone IS NOT NULL) AND (w.status <> 'deleted'::text));

create or replace view public.merchant_stats as
 SELECT m.id,
    m.name,
    m.plan,
    m.status,
    m.provider_notes,
    m.trial_ends_at,
    m.created_at,
    m.updated_at,
    COALESCE(ct.total, (0)::bigint) AS customers_total,
    COALESCE(ct.active, (0)::bigint) AS customers_active,
    COALESCE(wc.active, (0)::bigint) AS cards_active,
    COALESCE(st.total, (0)::bigint) AS stamps_total,
    COALESCE(st.today, (0)::bigint) AS stamps_today,
    COALESCE(rd.today, (0)::bigint) AS redemptions_today,
    COALESCE(ce.today, (0)::bigint) AS circle_events_today,
    COALESCE(cl.sent, (0)::bigint) AS links_sent,
    COALESCE(cl.activated, (0)::bigint) AS links_activated,
    br.branches_total,
    GREATEST(m.updated_at, ct.last_at, st.last_at, rd.last_at, ce.last_at, cl.last_at) AS last_activity
   FROM (((((((merchants m
     LEFT JOIN LATERAL ( SELECT count(*) AS total,
            count(*) FILTER (WHERE (c.status = 'active'::text)) AS active,
            max(c.updated_at) AS last_at
           FROM customers c
          WHERE ((c.merchant_id = m.id) AND (c.status <> 'deleted'::text))) ct ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) FILTER (WHERE (w.status = 'active'::text)) AS active
           FROM wallet_cards w
          WHERE (w.merchant_id = m.id)) wc ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS total,
            count(*) FILTER (WHERE (s.created_at >= date_trunc('day'::text, now()))) AS today,
            max(s.created_at) AS last_at
           FROM stamps s
          WHERE (s.merchant_id = m.id)) st ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) FILTER (WHERE (r.created_at >= date_trunc('day'::text, now()))) AS today,
            max(r.created_at) AS last_at
           FROM redemptions r
          WHERE (r.merchant_id = m.id)) rd ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) FILTER (WHERE (e.created_at >= date_trunc('day'::text, now()))) AS today,
            max(e.created_at) AS last_at
           FROM circle_events e
          WHERE (e.merchant_id = m.id)) ce ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) FILTER (WHERE (k.sent_at IS NOT NULL)) AS sent,
            count(*) FILTER (WHERE (k.activated_at IS NOT NULL)) AS activated,
            max(k.updated_at) AS last_at
           FROM card_links k
          WHERE (k.merchant_id = m.id)) cl ON (true))
     LEFT JOIN LATERAL ( SELECT count(*) AS branches_total
           FROM branches b
          WHERE (b.merchant_id = m.id)) br ON (true));

-- Row Level Security
alter table public.merchants enable row level security;
alter table public.branches enable row level security;
alter table public.loyalty_programs enable row level security;
alter table public.campaigns enable row level security;
alter table public.customers enable row level security;
alter table public.wallet_cards enable row level security;
alter table public.card_links enable row level security;
alter table public.stamps enable row level security;
alter table public.redemptions enable row level security;
alter table public.circle_events enable row level security;
alter table public.customer_otps enable row level security;
alter table public.portal_accounts enable row level security;
alter table public.plan_features enable row level security;

create policy tenant_isolation on public.branches for all to public using (merchant_id = current_merchant_id()) with check (merchant_id = current_merchant_id());
create policy tenant_isolation on public.campaigns for all to public using (merchant_id = current_merchant_id()) with check (merchant_id = current_merchant_id());
create policy tenant_isolation on public.circle_events for all to public using (merchant_id = current_merchant_id()) with check (merchant_id = current_merchant_id());
create policy tenant_isolation on public.customers for all to public using (merchant_id = current_merchant_id()) with check (merchant_id = current_merchant_id());
create policy tenant_isolation on public.loyalty_programs for all to public using (merchant_id = current_merchant_id()) with check (merchant_id = current_merchant_id());
create policy tenant_isolation on public.merchants for all to public using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy tenant_isolation on public.redemptions for all to public using (merchant_id = current_merchant_id()) with check (merchant_id = current_merchant_id());
create policy tenant_isolation on public.stamps for all to public using (merchant_id = current_merchant_id()) with check (merchant_id = current_merchant_id());
create policy tenant_isolation on public.wallet_cards for all to public using (merchant_id = current_merchant_id()) with check (merchant_id = current_merchant_id());

-- Plan feature matrix (seed data)
insert into public.plan_features (plan, feature_key, enabled) values
  ('athar','basic_reports',true),
  ('athar','circle_notifications',true),
  ('athar','custom_links',true),
  ('athar','customers',true),
  ('athar','wallet_passes',true),
  ('chains','advanced_reports',true),
  ('chains','ai_taste',true),
  ('chains','api_access',true),
  ('chains','basic_reports',true),
  ('chains','campaigns',true),
  ('chains','circle_notifications',true),
  ('chains','custom_links',true),
  ('chains','customers',true),
  ('chains','pos_integrations',true),
  ('chains','team_roles',true),
  ('chains','unlimited_branches',true),
  ('chains','wallet_passes',true),
  ('ibdaa','advanced_reports',true),
  ('ibdaa','ai_taste',true),
  ('ibdaa','basic_reports',true),
  ('ibdaa','campaigns',true),
  ('ibdaa','circle_notifications',true),
  ('ibdaa','custom_links',true),
  ('ibdaa','customers',true),
  ('ibdaa','pos_integrations',true),
  ('ibdaa','wallet_passes',true),
  ('seed','custom_links',true),
  ('seed','customers',true)
on conflict (plan, feature_key) do update set enabled = excluded.enabled;
