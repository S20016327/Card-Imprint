-- 0043_live_queue_order_push.sql
-- رنين الطابور الحي للزبون نفسه: اشتراك Web Push مرتبط بالطلب، لا بحساب ولاء ولا برسائل تسويقية.
--\n-- لماذا تعديل push_subscriptions بدلاً من جدول جديد؟
--   البنية التحتية (VAPID/web-push/سجل الإرسال/تنظيف 410) موجودة ومختبرة؛ نضيف فقط
--   مرجع الطلب ونسمح بعميل مجهول. اشتراك الطلب المجهول لا يُستخدم لأي غرض آخر،
--   ويُعطَّل عند التسليم/الإلغاء، ويختفي مع حذف الطلب بعد مدة الاحتفاظ.
--
-- الأمان: RLS خادمي فقط كما في 0035. لا نخزّن توكن /o/<token> الخام هنا؛
--   endpoint/p256dh/auth بيانات اشتراك المتصفح الضرورية للإرسال فقط.

alter table public.push_subscriptions
  alter column customer_id drop not null;

alter table public.push_subscriptions
  add column if not exists order_id uuid references public.service_orders(id) on delete cascade;

create index if not exists push_subscriptions_order_idx
  on public.push_subscriptions (order_id, active)
  where order_id is not null;

comment on column public.push_subscriptions.order_id is
  'طلب الطابور الحي المرتبط بهذا الاشتراك (اختياري). customer_id يبقى NULL للزبون المجهول؛ لا يُستخدم هذا الاشتراك للتسويق.';

-- اشتراك الطلب غرضه رنين الطلب فقط؛ اشتراك تطبيق الولاء غرضه إشعارات الولاء.
-- الفصل يمنع استخدام «فعّل رنين طلبي» كاشتراك تسويقي ضمني.
alter table public.push_subscriptions
  add column if not exists order_only boolean not null default false;

comment on column public.push_subscriptions.order_only is
  'true = اشتراك أُنشئ من صفحة /o/<token> لرنین الطلب فقط؛ pushToCustomer يستبعده من إشعارات الولاء والتسويق.';

-- منع تكرار الرنين التلقائي/اليدوي على مستوى الطلب (حتى لو تعددت الأجهزة).
alter table public.service_orders
  add column if not exists last_push_at timestamptz;

comment on column public.service_orders.last_push_at is
  'آخر رنين طلب أُرسل بنجاح لأحد أجهزة الزبون — يُستخدم لمنع الازدواج بين الرنين التلقائي واليدوي.';

-- RLS الأصلي في 0035_web_push.sql يحمي الجدول كله (server_only). لا سياسات جديدة مطلوبة.

-- التراجع:
--   update public.push_subscriptions set active=false where order_id is not null;
--   alter table public.service_orders drop column if exists last_push_at;
--   drop index if exists public.push_subscriptions_order_idx;
--   alter table public.push_subscriptions drop column if exists order_id;
--   -- لا تُعد customer_id إلى NOT NULL إلا بعد حذف/ربط الاشتراكات المجهولة.