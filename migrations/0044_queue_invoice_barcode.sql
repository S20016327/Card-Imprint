-- 0044_queue_invoice_barcode.sql
-- ─────────────────────────────────────────────────────────────────────────────
-- ربط طلب البيجر برقم الطلب/الفاتورة القادم من نظام الكاشير، وقراءته بالباركود.
--
-- additions فقط:
--   • invoice_number نصّي يحافظ على الأصفار البادئة والحروف (مثل 00125 أو INV-8).
--   • الرقم الداخلي num يبقى للتوافق والتقارير، ويُعرض رقم الفاتورة بدلاً منه
--     للزبون والكاشير كلما وُجد.
--   • فهرس فريد يمنع تسجيل الفاتورة نفسها مرتين في يوم المتجر.
--
-- التشغيل: طبّق مرة واحدة بعد 0041_live_queue.sql، ثم تحقق:
--   select column_name from information_schema.columns
--    where table_name='service_orders' and column_name='invoice_number';
--   select indexname from pg_indexes
--    where tablename='service_orders' and indexname='service_orders_invoice_day_uidx';
--
-- التراجع:
--   drop index if exists public.service_orders_invoice_day_uidx;
--   alter table public.service_orders drop column if exists invoice_number;
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.service_orders
  add column if not exists invoice_number text;

comment on column public.service_orders.invoice_number is
  'رقم الطلب كما يظهر على فاتورة الكاشير/الباركود. نصّي للحفاظ على الأصفار والحروف؛ NULL للطلبات اليدوية القديمة.';

create unique index if not exists service_orders_invoice_day_uidx
  on public.service_orders (merchant_id, order_day, upper(invoice_number))
  where invoice_number is not null;
