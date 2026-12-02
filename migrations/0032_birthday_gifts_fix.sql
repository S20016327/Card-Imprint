-- 0032: إصلاح fn_apply_stamp — المفت الأساسي لـ wallet_cards هو id وليس card_id (مرجع خاطئ في 0031 منع ختم الميلاد).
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
revoke execute on function public.fn_apply_stamp() from public, anon, authenticated;
