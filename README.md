# بصمة إبداع — Imprint Creative

منصة ولاء رقمي للسوق السعودي: كرت أختام في محفظة الجوال بلا تطبيق، ودائرة ذكية تنبّه العميل عند اقترابه من الفرع. كل زيارة تترك بصمة.

## المكوّنات
- **بوابة المزوّد** (`provider.html`): إدارة المنصة، التجار، الباقات، الدفع، التحليلات، طلبات حذف البيانات.
- **بوابة التاجر** (`merchant.html`): العملاء، الأختام، الروابط، الدائرة الذكية، المناسبات، النمو (هدايا/إحالات/سوق مكافآت)، الكاشير، التقارير.
- **بوابة الكاشير** (`staff.html`): ختم/استبدال سريع بصلاحيات محدودة.
- **تطبيق العميل** (`app.html`, `card.html`, `gift.html`, `join.html`, `r.html`): محفظة الكروت، التفعيل، الإهداء، الإحالة.
- **صفحات التسويق** (`index.html`, `pricing.html`, `plans/*`, `blog/*`): تُولّد من `tools/build-marketing.js`.
- **الخادم** (`server.js`): يخدم الصفحات والـ API من نفس الأصل، ويتصل بـ Supabase.

## التشغيل محليًا
```bash
cp env.example .env      # ثم املأ القيم السرّية
npm start                # node server.js  (المنفذ الافتراضي 8010)
```
المتطلبات: Node ≥ 20، مشروع Supabase مطبّقة عليه الترحيلات `migrations/0001…0029`.

## متغيّرات البيئة الأدنى
`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `PORTAL_SECRET`, `HASH_PEPPER`, `ALLOWED_ORIGINS`.
للتجربة محليًا فقط: `ALLOW_DEV_OTP=1` (يجب أن يكون `0` في الإنتاج). التفاصيل في `env.example`.

## النشر
الإنتاج على **Vercel** (دفع إلى `main` ⇒ نشر تلقائي). الخطوات الكاملة في `README-DEPLOY.md`.
الروابط النظيفة والمهام المجدولة مُعرّفة في `vercel.json`.

## البناء والإصدار
- صفحات التسويق: `node tools/build-marketing.js` (يضبط طابع النسخة `?v=`).
- عند الشحن: ارفع `V` في `tools/build-marketing.js` و`CACHE` في `sw.js` و`APP_VERSION` في `server.js` معًا.
- فحص النحو: `npm run check` (`node --check server.js`).

## وثائق إضافية
- `README-PORTAL.md` — دليل البوابة.
- `GOOGLE-WALLET-SETUP.md` / `SAMSUNG-WALLET-SETUP.md` — محافظ الجوال.
- `GEO-LOCATION.md` — الدائرة الذكية والخصوصية.
- `وثيقة-المشروع.md` — الرؤية والمعمارية.

> الأسرار لا تُرفع إلى GitHub أبدًا (`.gitignore` يستبعد `.env` والرموز والشهادات).
