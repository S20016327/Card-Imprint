-- 0023: إكمال حملات المناسبات للتجار الحاليين + جدولة أولية
insert into public.campaigns (merchant_id, kind, message_template, active)
select m.id, k.kind, k.tpl, false
from public.merchants m
cross join (values
  ('founding_day', 'يوم التأسيس 🌴 جذورنا واحدة — احتفل معنا بهدية خاصة'),
  ('ramadan_eid', 'رمضان كريم 🌙 تقبّل الله طاعتكم — عرض موسمي بمناسبة الشهر الفضيل')
) as k(kind, tpl)
where not exists (select 1 from public.campaigns c where c.merchant_id = m.id and c.kind = k.kind);

update public.campaigns set next_run_at = case
  when kind = 'payday' then date_trunc('month', now() at time zone 'Asia/Riyadh') + interval '26 days' + interval '6 hours'
  when kind = 'national_day' then make_timestamptz(extract(year from now() at time zone 'Asia/Riyadh')::int, 9, 23, 6, 0, 0, 'UTC')
  when kind = 'founding_day' then make_timestamptz(extract(year from now() at time zone 'Asia/Riyadh')::int + 1, 2, 22, 6, 0, 0, 'UTC')
  when kind = 'ramadan_eid' then make_timestamptz(2027, 2, 8, 6, 0, 0, 'UTC')
  else null end
where next_run_at is null and kind in ('payday','national_day','founding_day','ramadan_eid');

update public.campaigns set next_run_at = make_timestamptz(2027, 9, 23, 6, 0, 0, 'UTC') where kind = 'national_day' and next_run_at < now();
