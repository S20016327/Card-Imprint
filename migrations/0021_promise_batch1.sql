-- 0021: الدفعة 1 — تحقيق الوعد
-- الدائرة الذكية في المحافظ + تحويل المارّة + جدولة المناسبات + السلسلة/المفاجأة.

-- 1) حقول السلسلة والمفاجأة على الكرت
alter table public.wallet_cards
  add column if not exists streak_weeks integer not null default 0,
  add column if not exists longest_streak integer not null default 0,
  add column if not exists last_streak_week text,
  add column if not exists surprise_text text,
  add column if not exists surprise_at timestamptz;

-- 2) ربط حدث التحويل بالختم الذي نتج عنه (لمنع التكرار)
alter table public.circle_events
  add column if not exists stamp_id uuid references public.stamps(id) on delete set null;
create unique index if not exists circle_events_stamp_once
  on public.circle_events (stamp_id) where event_type = 'stamp_after_open' and stamp_id is not null;
create index if not exists idx_circle_card_type_time on public.circle_events (card_id, event_type, created_at desc);

-- 3) جدولة المناسبات + صندوق الإرسال
alter table public.campaigns
  add column if not exists last_run_at timestamptz,
  add column if not exists next_run_at timestamptz,
  add column if not exists channel text not null default 'auto',
  add column if not exists stats jsonb not null default '{}'::jsonb;

create table if not exists public.campaign_deliveries (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  card_id uuid references public.wallet_cards(id) on delete set null,
  run_date date not null default current_date,
  channel text not null default 'auto',
  status text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  message text not null default '',
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (campaign_id, customer_id, run_date)
);
create index if not exists idx_campaign_deliveries_merchant on public.campaign_deliveries (merchant_id, created_at desc);
create index if not exists idx_campaign_deliveries_customer on public.campaign_deliveries (customer_id, created_at desc);

alter table public.campaign_deliveries enable row level security;
drop policy if exists server_only on public.campaign_deliveries;
create policy server_only on public.campaign_deliveries for all using (false) with check (false);
revoke all on public.campaign_deliveries from anon, authenticated;

-- 4) تحديث الكرت عند الختم: المستويات + السلسلة الأسبوعية + مكافأة المفاجأة
create or replace function public.fn_apply_stamp()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  w public.wallet_cards%rowtype;
  rules jsonb;
  life integer;
  wk text;
  prev_wk text;
  new_streak integer;
  surprise text;
begin
  select * into w from public.wallet_cards where id = new.card_id for update;
  if not found then return new; end if;
  select coalesce(tier_rules, '{"gold":24,"silver":0,"platinum":64}'::jsonb) into rules
    from public.loyalty_programs where id = w.program_id;
  life := w.lifetime_stamps + 1;
  -- أسبوع ISO (الاثنين بداية الأسبوع) بتوقيت الرياض
  wk := to_char((new.created_at at time zone 'Asia/Riyadh')::date, 'IYYY-IW');
  prev_wk := to_char(((new.created_at at time zone 'Asia/Riyadh')::date - 7), 'IYYY-IW');
  if w.last_streak_week = wk then
    new_streak := greatest(w.streak_weeks, 1);
  elsif w.last_streak_week = prev_wk then
    new_streak := w.streak_weeks + 1;
  else
    new_streak := 1;
  end if;
  surprise := w.surprise_text;
  if life % 10 = 0 then
    surprise := case (life / 10) % 3
      when 0 then 'مكافأة مفاجأة: ترقية مشروبك القادمة 🎁'
      when 1 then 'مكافأة مفاجأة: ختم إضافي هدية من المتجر ☕'
      else 'مكافأة مفاجأة: حلوى صغيرة مع طلبك القادم 🍪'
    end;
  end if;
  update public.wallet_cards set
    stamps_count = w.stamps_count + 1,
    lifetime_stamps = life,
    tier = case when life >= coalesce((rules->>'platinum')::int, 64) then 'بلاتينية'
                when life >= coalesce((rules->>'gold')::int, 24) then 'ذهبية'
                else 'فضية' end,
    streak_weeks = new_streak,
    longest_streak = greatest(w.longest_streak, new_streak),
    last_streak_week = wk,
    surprise_text = surprise,
    surprise_at = case when life % 10 = 0 then new.created_at else w.surprise_at end,
    updated_at = now()
  where id = new.card_id;
  return new;
end $function$;

-- 5) فهرس مساعد لتحويل المارّة
create index if not exists idx_stamps_card_active_time on public.stamps (card_id, created_at desc) where voided_at is null;