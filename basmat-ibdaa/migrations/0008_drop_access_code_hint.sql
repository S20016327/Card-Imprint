-- 0008_drop_access_code_hint.sql
-- تنظيف نهائي: العمود لم يعد يُستخدم (القيم كلها null) ووجوده خطر عودة مستقبلي.
-- (0002 صفّره ووسمه DEPRECATED؛ 0007 أغلق تسريب العروض؛ الآن نحذفه نهائيًا.)
alter table public.portal_accounts drop column if exists access_code_hint;
