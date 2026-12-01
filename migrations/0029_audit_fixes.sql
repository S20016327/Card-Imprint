-- 0029: إصلاحات التدقيق الشامل (v39)
-- A1: الاستبدال يخصم المطلوب فقط (لا يحرق الأختام الزائدة)
-- A2: حساب التيار موحّد عبر fn_recalc_tier يقرأ tier_rules (بدل حدود مثبّتة في الإلغاء)
-- B4: خصم كود الخصم ذرّي عبر fn_use_discount
-- B5: قيد unique على رقم الفاتورة
-- A3: جدول طلبات حذف البيانات (PDPL)

-- ===== A2: دالة موحّدة لحساب التيار =====
create or replace function public.fn_recalc_tier(p_life integer, p_program_id uuid)
returns text language sql stable security definer set search_path to public as $$
  select case
    when p_life >= coalesce((select (tier_rules->>'platinum')::int from public.loyalty_programs where id = p_program_id), 64) then 'بلاتينية'
    when p_life >= coalesce((select (tier_rules->>'gold')::int from public.loyalty_programs where id = p_program_id), 24) then 'ذهبية'
    else 'فضية' end;
$$;

-- ===== A1: الاستبدال يخصم stamps_required من البرنامج (floor 0) =====
create or replace function public.fn_apply_redemption()
returns trigger language plpgsql security definer set search_path to public as $$
declare req integer;
begin
  select coalesce(lp.stamps_required, 8) into req
    from public.wallet_cards wc
    join public.loyalty_programs lp on lp.id = wc.program_id
   where wc.id = new.card_id;
  update public.wallet_cards
     set stamps_count = greatest(stamps_count - coalesce(req, 8), 0),
         updated_at = now()
   where id = new.card_id;
  return new;
end $$;

-- ===== A2: إلغاء الختم يعيد حساب التيار بقواعد البرنامج =====
create or replace function public.fn_void_stamp()
returns trigger language plpgsql security definer set search_path to public as $$
declare w public.wallet_cards%rowtype; new_life integer;
begin
  select * into w from public.wallet_cards where id = old.card_id for update;
  if not found then return old; end if;
  new_life := greatest(w.lifetime_stamps - 1, 0);
  update public.wallet_cards set
    stamps_count = greatest(w.stamps_count - 1, 0),
    lifetime_stamps = new_life,
    tier = public.fn_recalc_tier(new_life, w.program_id),
    updated_at = now()
  where id = old.card_id;
  return old;
end $$;

-- ===== A2: إضافة الختم تستخدم نفس دالة التيار (اتساق المسارين) =====
create or replace function public.fn_apply_stamp()
returns trigger language plpgsql security definer set search_path to public as $$
declare
  w public.wallet_cards%rowtype;
  life integer; wk text; prev_wk text; new_streak integer; surprise text;
begin
  select * into w from public.wallet_cards where id = new.card_id for update;
  if not found then return new; end if;
  life := w.lifetime_stamps + 1;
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
    stamps_count = w.stamps_count + 1,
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

-- ===== B4: استهلاك كود الخصم ذرّي (الشرط داخل التحديث) =====
create or replace function public.fn_use_discount(p_code text)
returns public.discount_codes language plpgsql security definer set search_path to public as $$
declare r public.discount_codes;
begin
  update public.discount_codes
     set used_count = used_count + 1
   where code ilike p_code
     and (max_uses is null or used_count < max_uses)
   returning * into r;
  return r;
end $$;

-- ===== B5: رقم الفاتورة فريد =====
create unique index if not exists payment_requests_invoice_no_uq
  on public.payment_requests(invoice_no) where invoice_no is not null;

-- ===== A3: طلبات حذف البيانات =====
create table if not exists public.deletion_requests (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  contact text not null,
  name text,
  note text,
  status text not null default 'pending' check (status in ('pending','processed','rejected')),
  matched_customers integer default 0,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  processed_by text
);
create index if not exists deletion_requests_status_idx on public.deletion_requests(status, created_at desc);
alter table public.deletion_requests enable row level security;
