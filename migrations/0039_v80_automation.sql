-- ═══════════════════════════════════════════════════════════════════════
-- v80 · حزمة الأتمتة: تقرير يومي · فحص ذاتي · فرز التذاكر · سلسلة ترحيب
-- إضافي فقط: لا حذف ولا تعديل لأي جدول قائم.
-- ═══════════════════════════════════════════════════════════════════════

-- ١) تقرير المالك اليومي (A3)
create table if not exists daily_reports (
  day        date primary key,
  payload    jsonb not null,
  created_at timestamptz not null default now()
);

-- ٢) سجل الفحص الذاتي الليلي (A12)
create table if not exists self_checks (
  id         uuid primary key default gen_random_uuid(),
  day        date not null,
  name       text not null,
  ok         boolean not null,
  ms         integer,
  detail     text,
  created_at timestamptz not null default now()
);
create index if not exists self_checks_day_idx on self_checks (day desc);

-- ٣) سلسلة الترحيب بالتاجر (B11): أي رسالة أُرسلت ومتى
create table if not exists merchant_welcome (
  id          uuid primary key default gen_random_uuid(),
  merchant_id uuid not null,
  step        smallint not null,            -- 1 · 2 · 3
  sent_at     timestamptz,
  status      text not null default 'pending', -- pending | sent | skipped | failed
  reason      text,
  created_at  timestamptz not null default now(),
  unique (merchant_id, step)
);
create index if not exists merchant_welcome_pending_idx on merchant_welcome (status, created_at);

-- ٤) تصنيف التذاكر (B10): حقل التصنيف الآلي وقوالب الردّ
alter table support_tickets add column if not exists auto_category text;
alter table support_tickets add column if not exists auto_priority text;
alter table support_tickets add column if not exists auto_scored_at timestamptz;

create table if not exists ticket_templates (
  id         uuid primary key default gen_random_uuid(),
  category   text not null,               -- payment | technical | inquire | complaint
  title      text not null,
  body       text not null,
  active     boolean not null default true,
  uses       integer not null default 0,
  created_at timestamptz not null default now()
);

-- قوالب أولية — تُعدّل من اللوحة لاحقًا
insert into ticket_templates (category, title, body)
select * from (values
  ('payment','لم يظهر التحويل بعد',
   'وصلنا طلبك. التحويل البنكي يحتاج عادةً حتى ساعة عمل للمطابقة. سنؤكد التفعيل فور مطابقته ونرسل لك إشعارًا. رقم طلبك: '),
  ('technical','الختم لا يُسجَّل',
   'جرّب أولًا: تحديث الصفحة (Ctrl+Shift+R) ثم إعادة المحاولة على شبكة أخرى. إن استمرت المشكلة أرسل لنا صورة الشاشة ووقت المحاولة وسنفحص السجل الخاص بمتجرك.'),
  ('inquire','سؤال عن الباقات',
   'باقة «بذرة» مجانية بلا حدّ زمني، و«أثر» 149 ريالًا شهريًا، و«إبداع» 349 ريالًا، و«سلاسل» 899. التجربة 14 يومًا بلا بطاقة. أخبرنا حجم فروعك وأرشّح لك الأنسب.'),
  ('complaint','اعتذار ومتابعة',
   'نعتذر عن التجربة. سجّلنا ملاحظتك وسيتابعها المسؤول مباشرة، وسنعود لك خلال 24 ساعة بحل واضح لا بوعود.')
) as v(category,title,body)
where not exists (select 1 from ticket_templates);
