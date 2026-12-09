-- 0041_live_queue.sql
-- ─────────────────────────────────────────────────────────────────────────────
-- بيجر/الطابور الحي (Live Queue) — طلبات الخدمة الحية عبر رابط QR عام آمن.
--
-- الحالة: طُبّق على قاعدة الإنتاج (Supabase) في 2026-12-09 بعد مراجعة صريحة.
-- مبني على خط الأساس: /home/user/backups/2026-12-09-pre-live-queue/
-- (المستودع @ 244b870 · 60 جدولاً · RLS 60/60 · service_orders غير موجود).
--
-- المبادئ:
--   1) إضافي 100%: لا DROP ولا ALTER يمسّ بيانات قائمة، ولا يلمس أي جدول قديم
--      عدا ADD COLUMN واحد اختياري (merchants.google_review_url).
--   2) التكرار محمي بقاعدة البيانات لا بالتطبيق:
--        - UNIQUE(token_hash)            → لا يتشارك طلبان رابطاً أبداً
--        - UNIQUE(merchant_id, client_ref) → إعادة المحاولة = نفس الطلب، لا طلب مكرر
--        - UNIQUE(merchant_id, order_day, num) → رقم الطلب لا يتكرر في يوم المتجر
--   3) خصوصية: لا يُخزَّن التوكن الخام، فقط sha256(token) — تسرّب الجدول
--      لا يكشف أي رابط حي. ولا يُخزَّن اسم/جوال الزبون في هذا الجدول.
--   4) تقليل الهدر: عند التسليم/الإلغاء يُبطَل التوكن وتُمسح الحمولة الحساسة
--      (يُنفَّذ في طبقة API)، وبعد فترة الاحتفاظ يُحذف الصف المضغوط بكرون.
--   5) RLS: الجدول خادمي فقط (سياسة رفض مطلقة للـ anon/authenticated)،
--      والخدمة تتصل بـ service_role الذي يتجاوز RLS. defense-in-depth إضافي:
--      REVOKE ALL من الأدوار العامة.
--
-- التشغيل (بعد مراجعة صريحة):
--   عبر أداة الـ migrations المعتادة في المشروع، ثم تحقق فوري:
--     select count(*) from information_schema.tables
--      where table_schema='public' and table_name='service_orders';  -- يجب 1
--     select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
--      where n.nspname='public' and c.relname='service_orders' and c.relrowsecurity; -- 1
--     select count(*) from plan_features where feature_key='live_queue'; -- 4
--
-- التراجع (عكس الترحيل — مستقل):
--   drop table if exists public.service_orders;
--   delete from public.plan_features where feature_key = 'live_queue';
--   alter table public.merchants drop column if exists google_review_url;
-- ─────────────────────────────────────────────────────────────────────────────

-- 1) رابط تقييم جوجل ماب للمتجر (اختياري — يظهر زر التقييم فقط عند تعبئته)
alter table public.merchants
  add column if not exists google_review_url text;

comment on column public.merchants.google_review_url is
  'رابط «اطلب تقييمات» من Google Business Profile (https://g.page/r/... أو search.google.com/local/writereview?placeid=...). يُضبط مرة واحدة من لوحة التاجر؛ لا يُرسل إلا لصفحة طلب مكتمل.';

-- 2) جدول الطلبات الحية
create table if not exists public.service_orders (
  id            uuid primary key default gen_random_uuid(),
  merchant_id   uuid not null references public.merchants(id) on delete cascade,
  branch_id     uuid references public.branches(id) on delete set null,
  customer_id   uuid references public.customers(id) on delete set null,
  client_ref    uuid,
  num           integer not null,
  order_day     date not null default ((now() at time zone 'Asia/Riyadh')::date),
  label         text,
  status        text not null default 'new'
                check (status in ('new','preparing','ready','delivered','cancelled')),
  cancel_reason text,
  token_hash    text,
  created_at    timestamptz not null default now(),
  ready_at      timestamptz,
  delivered_at  timestamptz,
  cancelled_at  timestamptz,
  expires_at    timestamptz not null default (now() + interval '24 hours'),
  updated_at    timestamptz not null default now()
);

comment on table public.service_orders is
  'طلبات الخدمة الحية للبيجر. صف لكل طلب؛ token_hash فقط (sha256 للرابط العام). لا يُخزَّن اسم/جوال الزبون هنا؛ customer_id اختياري ويُصفَّر عند الإقفال.';
comment on column public.service_orders.token_hash is
  'sha256 hex للتوكن العام (32 hex عشوائي 128-bit يُنشأ في API ولا يُخزَّن خاماً). NULL بعد التسليم/الإلغاء ⇒ الرابط مقفل.';
comment on column public.service_orders.client_ref is
  'UUID تولّده شاشة الكاشير قبل الإرسال؛ يمنع تكرار الطلب عند إعادة المحاولة/انقطاع الشبكة.';
comment on column public.service_orders.expires_at is
  'سقف صلاحية الرابط (افتراضي 24 ساعة من الإنشاء) — يُقفل كسلاً عند القراءة بعد انتهائه.';
comment on column public.service_orders.order_day is
  'يوم المتجر بتوقيت الرياض — مع num يمنع تكرار الرقم داخل اليوم (يشمل تصفير العدّاد اليومي).';

-- 3) فهارس: uniqueness أولاً (منع التداخل)، ثم القراءة السريعة
create unique index if not exists service_orders_token_uidx
  on public.service_orders (token_hash);
create unique index if not exists service_orders_client_ref_uidx
  on public.service_orders (merchant_id, client_ref);
create unique index if not exists service_orders_day_num_uidx
  on public.service_orders (merchant_id, order_day, num);
create index if not exists service_orders_merchant_recent_idx
  on public.service_orders (merchant_id, created_at desc);
create index if not exists service_orders_active_idx
  on public.service_orders (merchant_id, created_at desc)
  where status in ('new','preparing','ready');
create index if not exists service_orders_retention_idx
  on public.service_orders (status, delivered_at)
  where status in ('delivered','cancelled');

-- 4) updated_at trigger (الدالة موجودة منذ 0001_full_schema.sql)
drop trigger if exists trg_set_updated_at on public.service_orders;
create trigger trg_set_updated_at before update on public.service_orders
  for each row execute function fn_set_updated_at();

-- 5) حماية: خادمي فقط (نفس نمط 0035_web_push.sql)
alter table public.service_orders enable row level security;
drop policy if exists server_only on public.service_orders;
create policy server_only on public.service_orders for all using (false) with check (false);

-- حزام إضافي: لا صلاحيات مبدئية للأدوار العامة (دفاع مضاعف فوق RLS)
revoke all on public.service_orders from anon, authenticated;

-- 6) مفتاح الباقة: live_queue — مستقل عن team_roles
-- القرار المعتمد: أثر + إبداع + سلاسل = مفعّل؛ البذرة (مجاني) = غير مفعّل.
-- on conflict do nothing ⇒ إعادة التشغيل آمنة، وأي تعديل لاحق من لوحة المزود لا يُدهس.
insert into public.plan_features (plan, feature_key, enabled) values
  ('seed',   'live_queue', false),
  ('athar',  'live_queue', true),
  ('ibdaa',  'live_queue', true),
  ('chains', 'live_queue', true)
on conflict (plan, feature_key) do nothing;

-- 7) تحقق سريع (نفّذه بعد التطبيق — لا يُنفَّذ تلقائياً):
--   select relrowsecurity from pg_class where relname='service_orders';
--   select indexname from pg_indexes where tablename='service_orders' order by 1;
--   select plan, enabled from plan_features where feature_key='live_queue' order by plan;
