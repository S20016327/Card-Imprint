# نشر بوابة بصمة إبداع — GitHub + Vercel + Supabase

> التطبيق حيّ يعمل على **Vercel**: الخادم يخدم الصفحات والـ API من نفس الأصل، ويتصل بـ Supabase.
> الأسرار في لوحة الاستضافة فقط — لا في الكود ولا في GitHub.
> (كان النشر سابقًا على Render/Railway؛ انظر `MIGRATION-FROM-RENDER.md` و`legacy/render.yaml`.)

## الخريطة
```
جهازك ──git push──► GitHub ──auto-deploy──► Vercel ──► Supabase
                                            │ يخدم الصفحات + API (serverless)
                                            ▼
                                       متصفح الزائر
```

## المتطلبات
- حساب GitHub + مستودع جديد.
- حساب Vercel (خطة Hobby تكفي للتجربة).
- مشروع Supabase موجود (قاعدة البيانات).
- Node ≥ 20 (للاختبار محليًا فقط؛ الاستضافة تضبطه).

## 1) الرفع إلى GitHub
```bash
cd basmat-ibdaa
git init
git add .
git commit -m "بوابة بصمة إبداع"
git branch -M main
git remote add origin https://github.com/<USER>/<REPO>.git
git push -u origin main
```
- عند طلب كلمة المرور استخدم **Personal Access Token** (صلاحيات `repo`) وليس كلمة مرور الحساب.
- `.gitignore` يستبعد تلقائيًا: `.env`، `node_modules`، الرموز، الأسرار، وملفات zip.

## 2) النشر على Vercel (الحالي)
1. Vercel → **Add New → Project** → اربط مستودع GitHub (`S20016327/Card-Imprint`).
2. Framework Preset: **Other** (الخادم Node مخصّص عبر `api/index.js` + `vercel.json`).
3. أضف متغيّرات البيئة من `env.example` (القيم الحقيقية سرّية):
   `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `PORTAL_SECRET`, `HASH_PEPPER`, `ALLOWED_ORIGINS`.
4. اضبط `ALLOWED_ORIGINS` على نطاق Vercel الناتج، مثل `https://basma-portal-imprint-cr.vercel.app`.
5. **Deploy**. كل دفع إلى `main` ينشر تلقائيًا. الصحّة `/api/health` يجب أن تُعيد `db:"up"`.
> الروابط النظيفة (‎/pricing‎، ‎/plans/*‎، ‎/blog‎، ‎/app‎…) مُعرّفة في `vercel.json` قبل `handle: filesystem`.
> المهام المجدولة (crons) تُعرّف في `vercel.json` فقط.

## 3) بديل قديم: Render / Railway
> لم يعد الاستخدام الحالي. للتاريخ فقط: كان النشر عبر Web Service (Start: `node server.js`) مع `render.yaml` (نُقل إلى `legacy/`). اضبط `ALLOWED_ORIGINS` على نطاق الاستضافة الناتج.

## 4) Supabase
- لا حاجة لإنشاء قاعدة جديدة — استخدم المشروع الموجود.
- تأكد أن الترحيلات `0001…0029` مطبّقة (مطبّقة حيًّا على `yxmetzdoxbqndecslhlu`).
- مفتاح `service_role` يؤخذ من: Supabase → Project Settings → API.

## 4.5) إرسال رمز الدخول عبر واتساب (OTP)
الخادم يرسل الرمز عبر **واتساب أولًا** إن كان مُهيّأً، ثم يتراجع إلى SMS إن فشل، ولا يسرّب الرمز للمتصفح أبدًا.

**الطريقة 0 — بوّابة ذاتية مجانية (WAHA / Evolution API) — 0 تكلفة/رسالة:**
الأنسب للمجاني. شغّل بوّابة على خادمك واربط رقم واتساب مخصّص عبر QR:
```bash
# WAHA (مثال Docker)
docker run -d --name waha -p 3000:3000 devlikeapro/waha
# افتح http://<server>:3000 → ابدأ جلسة default → امسح QR من واتساب الرقم المخصّص
```
ثم اضبط في بيئة الخادم:
```
WHATSAPP_GATEWAY_URL=http://<server>:3000
WHATSAPP_GATEWAY=waha            # أو evolution
WHATSAPP_GATEWAY_KEY=<api key إن وُجد>
WHATSAPP_GATEWAY_SESSION=default
```
لـ Evolution API: `WHATSAPP_GATEWAY=evolution` و`WHATSAPP_GATEWAY_SESSION=<اسم النسخة>`.
> ⚠️ **تنبيه:** البوّابات الذاتية غير رسمية وتخالف شروط واتساب → **خطر حظر الرقم**. استخدم رقمًا مخصّصًا، ورسائل لعملاء موافقين (OTP)، وأبقِ SMS احتياطًا (`SMS_WEBHOOK_URL`). للإنتاج الآمن استخدم الطريقة B الرسمية.

**الطريقة A — بوّابة واتساب عبر webhook (الأسهل إن لديك مزوّدًا):**
```
WHATSAPP_WEBHOOK_URL=https://your-gateway/send
```
يستقبل المزوّد `{phone, code, channel:'whatsapp'}` ويرسله للعميل على واتساب.

**الطريقة B — Meta WhatsApp Cloud API (الرسمي):**
1. أنشئ تطبيق Meta Business + WhatsApp Business Account ورقمًا.
2. أنشئ **قالب مصادقة (AUTHENTICATION)** باسم مثل `otp_login` يحوي الرمز في النص وزر «نسخ الرمز»، واعتمده.
3. اضبط:
   ```
   WHATSAPP_TOKEN=<access token>
   WHATSAPP_PHONE_ID=<phone number id>
   WHATSAPP_TEMPLATE=otp_login
   WHATSAPP_LANG=ar
   WHATSAPP_BUTTON=copy_code   # أو url أو none حسب قالبك
   ```
> ملاحظة: رسائل واتساب التي تبدأها الشركة تتطلب قالبًا معتمدًا من Meta. الرمز يُرسل عبر القالب فقط.

**التحقق:** `POST /api/customer/otp/request` يجب أن يُعيد `delivery:"whatsapp"` (دون `dev_code`). استلم الرمز على واتساب ثم `POST /api/customer/otp/verify`.

## 5) التحقق بعد النشر
```bash
curl https://<your-app>/api/health
# المتوقع: {"ok":true,"service":"basma-portal","db":"up","maintenance":false}
```
- افتح الصفحة الرئيسية وصفحة الدخول — يجب ألا تظهر صفحة الصيانة.
- جرّب دخول مزود/تاجر (مع `ALLOW_DEV_OTP=0` في الإنتاج).

## أمان (مهم)
- لا تضع `SUPABASE_SERVICE_KEY` أو `PORTAL_SECRET` أو `HASH_PEPPER` في الكود أو GitHub.
- ولّد `PORTAL_SECRET` و`HASH_PEPPER` بقيم عشوائية قوية جديدة للإنتاج.
- اضبط `ALLOW_DEV_OTP=0` في الإنتاج (كان 1 للتجربة فقط).
- غيّر رموز الدخول الافتراضية بعد النشر.
- إن تسرّب سرّ: بدّله فورًا في لوحة الاستضافة وأعد النشر.

## استكشاف الأخطاء
| العرض | السبب | الحل |
|---|---|---|
| صفحة الصيانة | `/api/health` يفشل | تحقّق من `SUPABASE_URL`/`SUPABASE_SERVICE_KEY` وأن الترحيلات مطبّقة |
| 403 على POST | Origin غير مسموح | أضف رابط موقعك إلى `ALLOWED_ORIGINS` |
| 401 على الدخول | رمز/جلسة | تحقّق من `PORTAL_SECRET` ورموز الدخول |
| المنفذ | الاستضافة تضبط PORT | لا تحدّد PORT يدويًا؛ الخادم يقرأه من البيئة |

## 6) مفاتيح API + تكامل POS (الدفعة 4 — ترحيل `0011`)

ميزة `api_access` (باقة سلاسل) تتيح للتاجر إصدار مفاتيح API لربط نظام نقاط البيع.
- **إدارة المفاتيح** من لوحة التاجر ← «التكامل»: إنشاء/إلغاء/حذف. المفتاح الخام يُعرض **مرة واحدة** عند الإنشاء؛ يُخزَّن `HMAC‑SHA256(key, HASH_PEPPER)` فقط (جدول `merchant_api_keys`، سياسة `server_only` بـ RLS — لا قراءة لـ `anon`).
- **مصادقة POS:** ترويسة `Authorization: Bearer basma-api-…` (لا كوكي ولا CSRF — الترويسة لا يرسلها المتصفح تلقائيًا).
- **نقاط النهاية** (مقيّدة بمتجر المفتاح، وبميزتي `api_access` + `pos_integrations`):
  - `GET  /api/pos/me` — بيانات المتجر والمفتاح.
  - `GET  /api/pos/customers?search=…` — بحث/قراءة العملاء.
  - `POST /api/pos/stamps` — `{customer_id, idempotency_key?}` (ختم؛ `source=pos`).
  - `POST /api/pos/redemptions` — `{customer_id}` (استبدال).
- **الحدود:** 240 طلب/دقيقة لكل مفتاح، و30 مفتاحًا خاطئًا/دقيقة لكل IP، و10 مفاتيح كحد أقصى لكل متجر.
- **الأمان:** تعطيل المفتاح أو حذفه أو أرشفة المتجر أو downgrade الباقة ⇒ رفض فوري (401/403). `Idempotency-Key` (ترويسة أو حقل) يمنع تكرار الختم.

```bash
curl -X POST https://<your-app>/api/pos/stamps \
  -H "Authorization: Bearer basma-api-..." \
  -H "Content-Type: application/json" \
  -d '{"customer_id":"<uuid>","idempotency_key":"<uuid>"}'
```


## 7) دقة الموقع الجغرافي (الدفعة 28 — ترحيل `0012`)

مُنتقي خريطة + GPS + بحث عناوين لتحديد خطوط الطول والعرض بسبع خانات عشرية، مع رفض أي إحداثيات افتراضية.
التفاصيل والخصوصية والاختبارات في `GEO-LOCATION.md`. Leaflet مستضاف محليًا في `assets/vendor/leaflet/` — لا مفاتيح ولا خدمات مدفوعة.


## 8) محافظ الجوال (الدفعة 29)

Google Wallet جاهز برمجيًا ويُفعّل بمتغيّري بيئة فقط — الخطوات الكاملة في `GOOGLE-WALLET-SETUP.md`.
يعمل اليوم بلا حسابات: «أضف إلى الشاشة الرئيسية» (PWA) + رمز QR يُمسح عند الكاشير.
لوحة المزود → محافظ الجوال: حالة الربط + زر اختبار فعلي.
