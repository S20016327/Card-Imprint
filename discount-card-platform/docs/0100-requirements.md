# دفعة أوامر 0100 — كرت الخصم وصفحة العميل

> **المنتج:** منصة بطاقات الخصم الإلكترونية (منتج جديد — `D-12`، مشروع Supabase مستقل عن Imprint Studio)
> **النطاق:** الموجة الأولى فقط = **كرت الخصم + صفحة العميل**. واجهة التاجر وصفحة الكاشير في الموجة 0200.
> **المرجع البصري:** `prototype/customer-app.html` (نموذج عامل — افتحه على الجوال)
> **القرارات المقفلة:** عميل مجاني · التاجر يدفع · QR ديناميكي 120 ثانية · عربي RTL أولاً · PWA · عمولة صفر

---

## 0) قواعد حاكمة قبل أي سطر

1. **مشروع Supabase جديد** باسم `discount-card-platform` — لا تُضاف أي جداول إلى Imprint Studio.
2. **لا منطق خصم في الواجهة:** الواجهة تعرض وترسل فقط؛ القرار في دالة `issue_redemption_token` في القاعدة/الخادم.
3. **لا مفاتيح في المتصفح:** `service_role` في الخادم فقط. لا `anon` مكشوف في HTML.
4. **كل migration مرقّمة** وقابلة للتراجع وحدها (`0100_…`, `0101_…`).
5. **قبل أي تسليم:** مسح `anon` على كل علاقة جديدة (كما تعلّمنا من `customer_wallet`).

---

## 1) المخطط — migration `0100_core_card.sql`

```sql
create extension if not exists pgcrypto;

-- ============ التجار والفروع ============
create table merchants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,                    -- مطاعم، مقاهي، تجزئة…
  logo_url text, phone text, commercial_reg text,
  status text not null default 'trial' check (status in ('trial','active','suspended','closed')),
  created_at timestamptz not null default now()
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references merchants(id) on delete cascade,
  name text not null, city text not null,
  lat double precision, lng double precision,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ============ العميل (للمنصة، لا لتاجر) ============
create table customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,                -- E.164: +9665…
  first_name text,
  email text,
  status text not null default 'active' check (status in ('active','blocked','deleted')),
  marketing_consent boolean not null default false,   -- منفصلة عن الخدمة (PDPL)
  created_at timestamptz not null default now()
);

-- ============ الكرت (واحد لكل عميل) ============
create table cards (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null unique references customers(id) on delete cascade,
  member_no text not null unique,            -- DC-000123
  tier text not null default 'silver' check (tier in ('silver','gold','platinum')),
  status text not null default 'active' check (status in ('active','blocked','expired')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- ============ العروض ============
create table offers (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references merchants(id) on delete cascade,
  title text not null,
  description text,
  discount_type text not null check (discount_type in ('percentage','fixed','free_item','bogo')),
  discount_value numeric(10,2),
  item_name text,
  status text not null default 'draft' check (status in ('draft','active','paused','ended')),
  starts_at timestamptz, ends_at timestamptz,
  min_tier text check (min_tier in ('silver','gold','platinum')),
  cooldown_hours int,                        -- null ⇒ الافتراضي 24
  per_customer_period text check (per_customer_period in ('day','week','month','total')),
  per_customer_max int,
  global_period text check (global_period in ('day','week','month','total')),
  global_max int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table offer_branches (
  offer_id uuid references offers(id) on delete cascade,
  branch_id uuid references branches(id) on delete cascade,
  primary key (offer_id, branch_id)
);

-- ============ أكواد التحقق (قلب الأمان) ============
create table redemption_tokens (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references offers(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  nonce text not null unique,                -- 16 بايت عشوائي
  signature text not null,                   -- HMAC(server_secret, nonce|offer|customer|exp)
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,           -- issued_at + 120s
  used_at timestamptz,
  used_by text                               -- معرّف الموظف لاحقاً
);

-- ============ سجل العمليات ============
create table redemptions (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references merchants(id) on delete cascade,
  branch_id uuid references branches(id),
  offer_id uuid not null references offers(id),
  customer_id uuid not null references customers(id),
  token_id uuid references redemption_tokens(id),
  discount_type text, discount_value numeric(10,2),
  status text not null default 'applied' check (status in ('applied','reversed','disputed')),
  idempotency_key text unique,
  created_at timestamptz not null default now()
);

create index offers_active_idx on offers (status, starts_at, ends_at);
create index tokens_nonce_idx  on redemption_tokens (nonce, expires_at desc);
create index redemptions_cust_idx on redemptions (customer_id, offer_id, created_at desc);
```

**فهارس إلزامية:** أي عمود يُستخدم في `where` أو `order by` على جدول سينمو ⇒ فهرس.

---

## 2) سياسات RLS — migration `0101_rls.sql`

النموذج: **كل وصول من الخادم (`service_role`)** + سياسات منع صريحة للعملاء المباشرين، **إلا** ما هو عام بطبيعته.

```sql
alter table merchants          enable row level security;
alter table branches           enable row level security;
alter table customers          enable row level security;
alter table cards              enable row level security;
alter table offers             enable row level security;
alter table offer_branches     enable row level security;
alter table redemption_tokens  enable row level security;
alter table redemptions        enable row level security;

-- العروض العامة: يقرأها أي زائر (تسويق) لكن لا يراها إلا الفعّالة
create policy offers_public_read on offers
  for select to anon, authenticated
  using (status = 'active' and (starts_at is null or starts_at <= now())
                              and (ends_at   is null or ends_at   >  now()));

create policy branches_public_read on branches
  for select to anon, authenticated using (active);

create policy merchants_public_read on merchants
  for select to anon, authenticated using (status = 'active');

-- كل الباقي: خادم فقط (منع صريح موثّق — لا منع بالصدفة)
do $$ declare t text;
begin
  foreach t in array array['customers','cards','redemption_tokens','redemptions','offer_branches'] loop
    execute format('create policy server_only on %I for all using (false) with check (false)', t);
    execute format($f$comment on table %I is 'service_role only — access via Node API$f$, t);
  end loop;
end $$;
```

**⚠️ درس `customer_wallet`:** أي `view` جديد يجب أن يُنشأ بـ`create view … with (security_invoker = true)`،
وأي عرض مخصص للعميل (مثل `customer_card_view`) يجب اختباره بمفتاح `anon` قبل التسليم.

---

## 3) عقود الـAPI (الخادم — لا واجهة تصل القاعدة مباشرة)

| # | الطريقة | المسار | الجسم | الاستجابة |
|---|---|---|---|---|
| 1 | POST | `/api/card/otp/request` | `{ phone }` | `{ ok, expires_in }` — أو `429` / `503` |
| 2 | POST | `/api/card/otp/verify` | `{ phone, code }` | `{ ok, customer }` + كوكي `discount_customer` |
| 3 | GET | `/api/card/me` | — | `{ name, phone, card: { member_no, tier, status, expires_at } }` |
| 4 | GET | `/api/card/offers` | `?category=&q=&near=` | `{ offers: [...] }` (مخفية: التاجر، عنوان، نسبة الخصم، المسافة) |
| 5 | GET | `/api/card/offers/:id` | — | تفاصيل العرض + شروط الاستخدام + `nextEligibleAt` |
| 6 | POST | `/api/card/token` | `{ offer_id }` | `{ token, expires_at, ttl:120, qr_svg }` — أو `403` مع سبب عربي |
| 7 | POST | `/api/card/consent` | `{ marketing_consent }` | `{ ok }` |

**قواعد إلزامية في كل نقطة:**
- `guardCsrf` (هيدر + Origin) على كل `POST`.
- حد معدل على OTP: 5/15د للجوال، 10/ساعة للـIP (كما في بصمة — أعد استخدام النمط).
- جلسة العميل: كوكي `HttpOnly; SameSite=Lax; Secure` + `HMAC` + `exp` 30 يوماً، **منفصلة** عن جلسة التاجر.
- كل خطأ ≥500: رسالة عامة + `ref` فقط.
- كل استعلام للعميل مقيّد بـ`customer_id` من الجلسة (`scope guard`) — لا معرّف من جسم الطلب.

---

## 4) قرار إصدار الكود — دالة `issue_redemption_token`

```
المدخلات: p_customer_id, p_offer_id, p_secret
المخرجات: { token, expires_at } أو { error_code, message }

الخطوات (في معاملة واحدة):
1. اجلب العرض + التاجر + الفرع → تحقق: العرض active، التاجر active، الاشتراك ساري.
2. اجلب الكرت → تحقق: active، غير منتهٍ، والعميل غير محظور.
3. تحقق من الطبقة (min_tier).
4. التبريد: آخر عملية لنفس (customer, merchant) < 24 ساعة ⇒ COOLDOWN_ACTIVE + nextEligibleAt.
5. حد العميل لكل عرض (يوم/أسبوع/شهر/كل) بتوقيت الرياض.
6. سقف العرض الكلي.
7. أنشئ nonce = 16 بايت؛ signature = HMAC_SHA256(secret, nonce|offer|customer|exp).
8. أدخل الصف في redemption_tokens بـ expires_at = now() + 120 ثانية.
9. أرجِع الرمز + SVG للـQR (توليد في الخادم عبر مكتبة qrcode — لا في المتصفح).
```

**أكواد الرفض العربية (إلزامية):** `COOLDOWN_ACTIVE` («لا يمكن استخدامه قبل X ساعة») · `CUSTOMER_LIMIT_REACHED` · `OFFER_QUOTA_REACHED` · `OFFER_PAUSED` · `OFFER_ENDED` · `TIER_TOO_LOW` · `CARD_BLOCKED` · `SUBSCRIPTION_READ_ONLY` («العرض غير متاح حالياً»).

> هذه هي نفس قواعد `logic/rules.mjs` المُختبرة 28/28 — لا تُخترع قواعد جديدة، انقلها كما هي.

---

## 5) الواجهة — أربع شاشات (RTL، عرض 320→430px)

| الشاشة | المحتوى | الحالات الإلزامية |
|---|---|---|
| **1. الدخول** | رقم الجوال (+966) → إدخال OTP في 6 خانات | تحميل · رمز خاطئ · محاولات كثيرة · انتهاء الرمز · خدمة غير متاحة |
| **2. العروض** | تحية + بحث + شرائح فئات + كروت عروض (تاجر، نسبة، مسافة، ينتهي بعد) | فارغ · تحميل (skeleton) · خطأ مع إعادة محاولة |
| **3. بطاقتي** | كرت رقمي (الاسم، رقم العضوية، المستوى) + زر «استخدم الخصم» ⇒ ورقة QR | QR فعّال بعدّاد 120 ثانية · منتهٍ (زر تحديث + تنبيه) |
| **4. حسابي** | الاسم، الجوال (مقنّع)، موافقة التسويق، عن المنصة، خروج | — |

**مواصفات بصرية (نفس النموذج):**
- الألوان: أساسي `#0F3D3B` · ذهبي `#B48A2E` · خلفية `#F7F8F7` · نص `#12211F`.
- الخطوط: `IBM Plex Sans Arabic` (نص) + `Cairo` (عناوين) — مستضافة محلياً `woff2`.
- أرقام لاتينية دائماً (`font-variant-numeric` + `dir=ltr` للأرقام والتواريخ).
- أهداف اللمس ≥ 44px · تباين AA ≥ 4.5:1 · تركيز لوحة مفاتيح مرئي.
- عدّاد QR: حلقة دائرية تنقص + رقم بالثواني؛ عند الصفر تتغير الورقة إلى حالة «انتهى» تلقائياً.

---

## 6) اختبارات القبول (لا تسليم بلا أرقام)

| # | الاختبار | المقبول |
|---|---|---|
| T1 | `POST /api/card/token` ثم بعد 121 ثانية استخدامه | `TOKEN_EXPIRED` |
| T2 | استخدام نفس الرمز مرتين | الأول `200`، الثاني `TOKEN_ALREADY_USED`، وصف واحد في `redemptions` |
| T3 | 50 طلباً متزامناً بنفس الرمز | **صف واحد** فقط في `redemptions` |
| T4 | رمز صادر لعميل «أ» مستخدم بجلسة «ب» | `403` |
| T5 | تبريد: استخدامان في ساعة | الثاني `COOLDOWN_ACTIVE` مع `nextEligibleAt` |
| T6 | مسح `anon` على كل العلاقات الجديدة | لا صفوف إلا `offers/branches/merchants` الفعّالة |
| T7 | تسجيل دخول بلا OTP أو بكوكي مُلفَّق | `401` نظيف لا `500` |
| T8 | 6 طلبات OTP لنفس الجوال | السادس `429` |
| T9 | الصفحات على 320px و430px و768px | لا تمرير أفقي، لا نص مقطوع |
| T10 | عربي `<html lang="ar" dir="rtl">` + تبديل EN | الاتجاه والقوائم والتواريخ تنقلب كاملة |
| T11 | Lighthouse (جوال، 4G بطيء) | أداء ≥ 90 · وصول ≥ 95 |
| T12 | فتح «بطاقتي» بلا شبكة | رسالة عربية واضحة لا شاشة بيضاء |

---

## 7) ممنوعات

1. ❌ QR ثابت أو رمز يُعاد استخدامه — `D-05` مقفل.
2. ❌ توليد رمز QR في المتصفح، أو توليد `signature` في الواجهة.
3. ❌ أي `service_role` أو `anon` داخل HTML/JS عام.
4. ❌ حساب النسبة أو تطبيق الخصم في الواجهة — الخادم يعيد النص الجاهز.
5. ❌ جمع أي بيانات شخصية غير: الجوال + (اختياري) الاسم.
6. ❌ عرض عروض تاجر اشتراكه غير ساري — تُخفى، ويظهر «العرض غير متاح حالياً» فقط.
7. ❌ إضافة جدول جديد بلا سياسة RLS مكتوبة صراحةً (ولو `using(false)`).

---

## 8) التسليم المطلوب

1. `migrations/0100_core_card.sql` و`0101_rls.sql` و`0102_seed_demo.sql` (تاجر + 3 عروض تجريبية).
2. `server.js` بنقاط §3 + دالة §4 + `qrcode` مضمّنة في `package.json`.
3. أربع صفحات RTL + `app.css` (نفس هوية النموذج).
4. **تقرير اختبار** يعرض مخرجات T1–T12 بأرقامها (لا «تم بنجاح»).
5. `curl` يثبت T6 على كل علاقة جديدة.
