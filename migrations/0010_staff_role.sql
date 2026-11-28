-- 0010_staff_role.sql
-- دور الكاشير/الموظف: توسيع قيد الدور ليشمل staff (بنفس جدول portal_accounts، بنفس RLS الخادمي فقط).
-- لا جدول جديد ⇒ لا RLS جديد مطلوب؛ سياسات portal_accounts القائمة (server-only) تغطي الصفوف الجديدة تلقائيًا.

alter table public.portal_accounts drop constraint if exists portal_accounts_role_check;
alter table public.portal_accounts add constraint portal_accounts_role_check check (role = any (array['merchant'::text,'provider'::text,'staff'::text]));

alter table public.portal_accounts drop constraint if exists portal_accounts_check;
alter table public.portal_accounts add constraint portal_accounts_check check (
  ((role = 'provider'::text) and (merchant_id is null))
  or ((role = any (array['merchant'::text,'staff'::text])) and (merchant_id is not null))
);

-- عكس الترحيل (مستقل):
--   delete from public.portal_accounts where role='staff';
--   alter table public.portal_accounts drop constraint if exists portal_accounts_role_check;
--   alter table public.portal_accounts add constraint portal_accounts_role_check check (role = any (array['merchant'::text,'provider'::text]));
--   alter table public.portal_accounts drop constraint if exists portal_accounts_check;
--   alter table public.portal_accounts add constraint portal_accounts_check check (
--     ((role = 'provider'::text) and (merchant_id is null)) or ((role = 'merchant'::text) and (merchant_id is not null)));