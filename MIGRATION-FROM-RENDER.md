# النقل من Render — بصمة إبداع (المنفّذ: Vercel)

> **الحالة (2026-11-29): تمّ النقل إلى Vercel وهو حيّ ومُتحقَّق 100%.**
> الإنتاج: **https://basma-portal-imprint-cr.vercel.app** — نشر تلقائي من GitHub (`S20016327/Card-Imprint` فرع `main`). الدومين المخصص يُربط لاحقًا.

## 1) لماذا ليس Firebase/Supabase مباشرة
التطبيق خادم **Node.js** واحد (`server.js`) يقدّم الملفات الثابتة **و** API كامل (جلسات HMAC، CSRF، حدود محاولات، مفاتيح API/POS).
- **Supabase** = قاعدة بيانات (مستخدم بالفعل). لا يستضيف خادم Node كما هو (Edge Functions = Deno ⇒ إعادة كتابة كبيرة).
- **Firebase Hosting / GitHub Pages** = ملفات ثابتة فقط، لا تشغّل الـ API.

## 2) المسار المختار: Vercel (خطة Hobby مجانية)
اختير لأنه **مجاني بلا بطاقة**، نشر تلقائي من GitHub، دومين مخصص مدعوم، وبنية serverless تناسب تطبيقنا عديم الحالة.
- الملفات الثابتة (الصفحات/الأصول) تخدمها Vercel أصلًا من جذر المستودع.
- كل `/api/*` يُوجَّه إلى دالة serverless واحدة تعيد استخدام معالج `server.js` الكامل (نفس منطق الأمان).

### ما أُضيف في المستودع
- `api/index.js` — الدالة: `module.exports = require('../server.js')`.
- `vercel.json` — إعادة توجيه `/api/:path* → /api/index?__path=:path*` (لضمان المسارات متعددة المقاطع مثل `/api/pos/me`)، وروابط نظيفة (`/login`, `/provider-login`, `/staff`, `/app/*`, `/join/*`, `/card/*`).
- `server.js` — تصدير المعالج (`module.exports = handler`)، وإبقاء `server.listen` خلف `require.main === module` (يعمل محليًا/Render/حاوية)، وقراءة جسم Vercel المُحلّل مسبقًا، وإعادة بناء المسار من `__path` على Vercel.
- `Dockerfile` + `.dockerignore` — ما زالت موجودة كخيار حاوية بديل (Cloud Run/Railway/Fly) إن أردت لاحقًا.

### متغيرات البيئة على Vercel (نفس قيم Render حرفيًا)
`SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `PORTAL_SECRET`, `HASH_PEPPER`, `NODE_ENV=production`, `ALLOW_DEV_OTP=0`, `SESSION_VERSION_CACHE_MS=0`, `ALLOWED_ORIGINS=https://basma-portal-imprint-cr.vercel.app,https://basma-portal-git-main-imprint-cr.vercel.app`.
> **مهم:** `HASH_PEPPER` و`PORTAL_SECRET` يجب أن يكونا نفس القيم وإلا بطلت الرموز/الجلسات. عند ربط الدومين المخصص أضفه إلى `ALLOWED_ORIGINS`.

## 3) الدومين المخصص (الخطوة التالية)
1. Vercel ← Project `basma-portal` ← Settings ← Domains ← أضف الدومين.
2. أنشئ سجلات DNS التي يعطيها Vercel (CNAME لـ `www`، وA/ALIAS للجذر) وانتظر شهادة TLS المُدارة.
3. أضف الدومين إلى `ALLOWED_ORIGINS` (ليعمل CSRF).
4. بعد التحقق عبر الدومين الجديد، أوقف خدمة Render.

## 4) التحقق (تمّ اجتيازه)
- `/api/health` → 200 `{"ok":true,...,"db":"up"}`.
- `/api/pos/me` بدون مفتاح → 401؛ بمفتاح POS الحقيقي → 200 («كافيه الموج» chains).
- المسارات متعددة المقاطع (`/api/pos/customers`, `/api/merchant/api-keys`) تعمل.
- دخول مزوّد/تاجر/كاشير → 200 + جلسة (CSRF يمر). كل الصفحات والروابط النظيفة → 200.

## 5) ملاحظات وقيود
- **Vercel Hobby للاستخدام غير التجاري** — بوابة اشتراكات تجارية قد تتطلب خطة Pro لاحقًا ($20/شهر) للامتثال.
- حدود المعدل في الذاكرة **لكل نسخة دالة** (ليست مشتركة بين النسخ) — مقبول حاليًا؛ حدود OTP الدائمة في القاعدة.
- البدء بارد مقبول (اخترت المجاني). لا نوم مزعج مثل Render.
- **أبقِ Render حيًا** حتى ربط الدومين والتحقق النهائي، ثم أوقفه. لا تحذف مشروع Supabase.
- بعد الانتهاء: أبطل مفتاح Render ومفتاحي GitHub PAT ورمز Vercel المكشوفة في المحادثة.
