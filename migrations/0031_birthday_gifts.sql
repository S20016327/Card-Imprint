-- 0031: هدية عيد الميلاد قابلة للتحكم من التاجر + جمع تاريخ الميلاد + تشغيل مضمون
-- gift_type: none | stamps (ختم مضاعف تلقائي) | dessert | service | discount | custom (قسيمة برمز فريد)
-- birthday_gifts: هدية واحدة لكل عميل سنويًا (unique customer_id+year) — ذرّية عبر القفل ومنع التكرار.

-- 1) أعمدة تهيئة الهدية على حملة الميلاد
alter table public.campaigns
  add column if not exists gift_type text not null default 'stamps',
  add column if not exists gift_label text,
  add column if not exists gift_stamps integer not null default 2,
  add column if not exists gift_valid_days integer not null default 7;

alter table public.campaigns drop constraint if exists campaigns_gift_type_check;
alter table public.campaigns add constraint campaigns_gift_type_check
  check (gift_type in ('none','stamps','dessert','service','discount','custom'));
alter table public.campaigns drop constraint if exists campaigns_gift_stamps_check;
alter table public.campaigns add constraint campaigns_gift_stamps_check
  check (gift_stamps between 1 and 10);
alter table public.campaigns drop constraint if exists campaigns_gift_valid_days_check;
alter table public.campaigns add constraint campaigns_gift_valid_days_check
  check (gift_valid_days between 1 and 60);

-- 2) جدول هدايا الميلاد (قسيمة أو ختم مطبّق) — مرة واحدة سنويًا لكل عميل
create table if not exists public.birthday_gifts (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  card_id uuid references public.wallet_cards(id) on delete set null,
  campaign_id uuid references public.campaigns(id) on delete set null,
  year integer not null,
  gift_type text not null,
  gift_label text,
  gift_stamps integer,
  code text unique,
  status text not null default 'issued' check (status in ('issued','applied','redeemed')),
  issued_at timestamptz not null default now(),
  redeemed_at timestamptz,
  redeemed_by text,
  expires_at timestamptz,
  unique (customer_id, year)
);
create index if not exists idx_birthday_gifts_merchant on public.birthday_gifts (merchant_id, issued_at desc);
create index if not exists idx_birthday_gifts_code on public.birthday_gifts (code);

alter table public.birthday_gifts enable row level security;
drop policy if exists server_only on public.birthday_gifts;
create policy server_only on public.birthday_gifts for all using (false) with check (false);
revoke all on public.birthday_gifts from anon, authenticated;

-- 3) fn_apply_stamp: إضافة الختم المضاعف في يوم الميلاد (ذرّي، مرة سنويًا) مع الحفاظ على كل المنطق السابق
create or replace function public.fn_apply_stamp()
returns trigger language plpgsql security definer set search_path to public as $$
declare
  w public.wallet_cards%rowtype;
  life integer; wk text; prev_wk text; new_streak integer; surprise text;
  cust_birthday date; camp public.campaigns%rowtype; extra integer := 0;
  today_rd date; yr integer; gift_id uuid;
begin
  select * into w from public.wallet_cards where id = new.card_id for update;
  if not found then return new; end if;
  life := w.lifetime_stamps + 1;

  -- هدية الميلاد (نوع stamps): أول ختم في يوم الميلاد يمنح أختامًا إضافية، مرة واحدة سنويًا.
  today_rd := (new.created_at at time zone 'Asia/Riyadh')::date;
  yr := extract(year from today_rd)::integer;
  select c.birthday into cust_birthday from public.customers c where c.id = w.customer_id;
  if cust_birthday is not null and to_char(cust_birthday, 'MM-DD') = to_char(today_rd, 'MM-DD') then
    select * into camp from public.campaigns cp
      where cp.merchant_id = w.merchant_id and cp.kind = 'birthday' and cp.active and cp.gift_type = 'stamps'
      limit 1;
    if found then
      insert into public.birthday_gifts
        (merchant_id, customer_id, card_id, campaign_id, year, gift_type, gift_label, gift_stamps, status, issued_at)
      values
        (w.merchant_id, w.customer_id, w.id, camp.id, yr, 'stamps', camp.gift_label, camp.gift_stamps, 'applied', now())
      on conflict (customer_id, year) do nothing
      returning id into gift_id;
      if gift_id is not null then
        extra := camp.gift_stamps;
        life := life + extra;
      end if;
    end if;
  end if;

  wk := to_char((new.created_at at time zone 'Asia/Riyadh')::date, 'IYYY-IW');
  prev_wk := to_char(((new.created_at at time zone 'Asia/Riyadh')::date - 7), 'IYYY-IW');
  if w.last_streak_week = wk then new_streak := greatest(w.streak_weeks, 1);
  elsif w.last_streak_week = prev_wk then new_streak := w.streak_weeks + 1;
  else new_streak := 1; end if;
  surprise := w.surprise_text;
  if life % 10 = 0 then
    surprise := case (life / 10) % 3
      when 0 then 'مكافأة مفاجأة: ترقية مشروبك القادمة 🎁'
      when 1 then 'مكافأة مفاجأة: ختم إضافي هدية من المتجر ☕'
      else 'مكافأة مفاجأة: حلوى صغيرة مع طلبك القادم 🍪' end;
  end if;
  update public.wallet_cards set
    stamps_count = w.stamps_count + 1 + extra,
    lifetime_stamps = life,
    tier = public.fn_recalc_tier(life, w.program_id),
    streak_weeks = new_streak,
    longest_streak = greatest(w.longest_streak, new_streak),
    last_streak_week = wk,
    surprise_text = surprise,
    surprise_at = case when life % 10 = 0 then new.created_at else w.surprise_at end,
    updated_at = now()
  where id = new.card_id;
  return new;
end $$;

-- 4) customer_wallet view: إضافة birthday في النهاية (شرط CREATE OR REPLACE VIEW) ليظهر/يُعدّل في تطبيق العميل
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
    b.city AS branch_city,
    c.email,
    w.streak_weeks,
    w.longest_streak,
    w.last_streak_week,
    w.surprise_text,
    w.surprise_at,
    c.birthday
   FROM customers c
     JOIN wallet_cards w ON w.customer_id = c.id
     JOIN merchants m ON m.id = c.merchant_id
     JOIN loyalty_programs p ON p.id = w.program_id
     LEFT JOIN branches b ON b.id = w.origin_branch_id;
-- إعادة تأكيد الحماية (security_invoker يمنع تسريب PII عبر العرض)
alter view public.customer_wallet set (security_invoker = true);
revoke all on public.customer_wallet from anon, authenticated;

-- 5) حماية SECURITY DEFINER (تماشيًا مع A0): المنفّذ خادمي فقط
revoke execute on function public.fn_apply_stamp() from public, anon, authenticated;
