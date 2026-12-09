-- 0042_live_queue_settings.sql
-- إكمال الطابور الحي: مدة التحضير المتوقعة لكل طلب + إعدادات طباعة الـQR لكل متجر.
-- الحالة: طُبّق على قاعدة الإنتاج في 2026-12-09 (إضافي وحارس).
--
-- التراجع:
--   alter table public.service_orders drop column if exists eta_minutes;
--   alter table public.merchants drop column if exists queue_settings;

alter table public.service_orders
  add column if not exists eta_minutes integer;

comment on column public.service_orders.eta_minutes is
  'المدة المتوقعة للتحضير بالدقائق (1–120) — تُستخدم في عدّاد الزبون فقط، لا تغيّر صلاحية الرابط.';

alter table public.merchants
  add column if not exists queue_settings jsonb;

comment on column public.merchants.queue_settings is
  'إعدادات ملصق/QR الطابور الحي: {size,dark,light,logo,show_num,show_store,show_branch,show_date,line}. لا أسرار ولا بيانات شخصية.';
