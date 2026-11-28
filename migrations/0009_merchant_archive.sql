-- 0009_merchant_archive.sql
-- أرشفة التاجر (حذف ناعم): عمود archived_at قابل للعكس.
-- لا إسقاط/إعادة إنشاء أي كائن قائم؛ إضافة عمود nullable فقط (آمن على RLS القائمة).
-- ملاحظات أمنية: لا يتغيّر أي policy؛ الخادم يصفّي المؤرشفين عبر merchants ولا يعدّل view المملوكة لـ Imprint.

alter table public.merchants add column if not exists archived_at timestamptz;
create index if not exists idx_merchants_archived on public.merchants (archived_at);

-- عكس الترحيل (مستقل):
--   drop index if exists public.idx_merchants_archived;
--   alter table public.merchants drop column if exists archived_at;