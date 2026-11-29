-- 0013_card_art_and_stamp_voids.sql
-- (1) تصميم كارت مخصص يرفعه المزود لكل تاجر — ميزة مدفوعة (عدا المجانية).
-- (2) إلغاء ختم أُضيف بالخطأ: إلغاء منطقي يحفظ السجل + خصم صحيح من العدّادات.

-- (1) تصميم الكارت ---------------------------------------------------------
alter table public.merchants
  add column if not exists card_image_url text,
  add column if not exists card_image_path text,
  add column if not exists card_image_updated_at timestamptz;

comment on column public.merchants.card_image_url is 'رابط عام لتصميم الكارت المخصص (يرفعه المزود)';
comment on column public.merchants.card_image_path is 'مسار الملف في حاوية التخزين card-art — للحذف عند الاستبدال';

insert into public.plan_features (plan, feature_key, enabled) values
  ('seed',   'custom_card_art', false),
  ('athar',  'custom_card_art', true),
  ('ibdaa',  'custom_card_art', true),
  ('chains', 'custom_card_art', true)
on conflict (plan, feature_key) do update set enabled = excluded.enabled;

-- (2) إلغاء الأختام --------------------------------------------------------
alter table public.stamps
  add column if not exists voided_at timestamptz,
  add column if not exists voided_by text,
  add column if not exists void_reason text;

comment on column public.stamps.voided_at is 'وقت إلغاء الختم (تصحيح خطأ) — لا يُحذف السجل';
comment on column public.stamps.voided_by is 'من ألغى الختم: merchant:<id> أو staff:<id> أو provider:<id>';

create or replace function public.fn_void_stamp()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  update wallet_cards
     set stamps_count    = greatest(stamps_count - 1, 0),
         lifetime_stamps = greatest(lifetime_stamps - 1, 0),
         tier = case when greatest(lifetime_stamps - 1, 0) >= 64 then 'بلاتينية'
                     when greatest(lifetime_stamps - 1, 0) >= 24 then 'ذهبية'
                     else 'فضية' end,
         updated_at = now()
   where id = old.card_id;
  return old;
end $function$;

drop trigger if exists trg_void_stamp on public.stamps;
create trigger trg_void_stamp
  after update of voided_at on public.stamps
  for each row
  when (new.voided_at is not null and old.voided_at is null)
  execute function public.fn_void_stamp();

create index if not exists stamps_active_idx on public.stamps (card_id, created_at desc) where voided_at is null;
create index if not exists stamps_voided_idx on public.stamps (card_id) where voided_at is not null;

-- Rollback مستقل:
-- drop trigger if exists trg_void_stamp on public.stamps;
-- drop function if exists public.fn_void_stamp();
-- drop index if exists public.stamps_active_idx; drop index if exists public.stamps_voided_idx;
-- alter table public.stamps drop column if exists voided_at, drop column if exists voided_by, drop column if exists void_reason;
-- delete from public.plan_features where feature_key='custom_card_art';
-- alter table public.merchants drop column if exists card_image_url, drop column if exists card_image_path, drop column if exists card_image_updated_at;
