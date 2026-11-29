# تفعيل «أضف إلى Google Wallet» — دليل خطوة بخطوة

الكود جاهز ومُختبَر بالكامل. المتبقي **حساب مُصدِر** لا يمكن إنشاؤه نيابةً عنك (يتطلب موافقتك على شروط Google).
التكلفة: **مجانية** — لا رسوم على كل كارت. المدة المتوقعة: 15–25 دقيقة.

---

## 1) Google Cloud — المشروع وواجهة البرمجة
1. افتح <https://console.cloud.google.com> وأنشئ مشروعًا (مثال: `basma-wallet`).
2. من **APIs & Services → Library** ابحث عن **Google Wallet API** واضغط **Enable**، ووافق على الشروط.

## 2) حساب الخدمة (Service Account)
1. **IAM & Admin → Service Accounts → Create service account**، اسم مقترح: `basma-pass-issuer`.
2. افتح الحساب → **Keys → Add key → Create new key → JSON** — يُنزَّل ملف. **هذا الملف سرّي ككلمة المرور.**
3. انسخ بريد الحساب، شكله: `basma-pass-issuer@basma-wallet.iam.gserviceaccount.com`.

## 3) حساب المُصدِر (Issuer)
1. افتح <https://pay.google.com/business/console> وسجّل حساب مُصدِر لـ Google Wallet API.
2. أدخل اسم النشاط التجاري العام ووافق على الشروط.
3. انسخ **Issuer ID** (رقم طويل، مثال `3388000000012345678`).

## 4) ربط حساب الخدمة بالمُصدِر
في نفس كونسول Google Pay & Wallet → **Users** → أضف بريد حساب الخدمة (الخطوة 2.3) بصلاحية **Developer**.
> بدون هذه الخطوة يرجع الخطأ `403` عند إصدار الكارت.

## 5) الوضع التجريبي — مهم لتجربتك الفعلية
حساب المُصدِر الجديد يبدأ في **Demo mode**: الحفظ يعمل فقط لحسابات Google المُضافة كمستخدمي اختبار.
أضف **بريدك الشخصي** (الذي على جوّالك) كمستخدم اختبار — بعدها يظهر زر الحفظ ويعمل على جهازك فورًا.
للنشر لكل العملاء لاحقًا: اطلب **Publishing access** من نفس اللوحة.

## 6) أضف المتغيّرين في Vercel
في مشروع `basma-portal` → **Settings → Environment Variables** أضف:

| المتغيّر | القيمة |
|---|---|
| `GOOGLE_WALLET_ISSUER_ID` | الرقم من الخطوة 3.3 |
| `GOOGLE_WALLET_SERVICE_ACCOUNT_JSON` | محتوى ملف JSON كاملًا **أو** نفس المحتوى مُرمّزًا base64 |

اختياري: `GOOGLE_WALLET_ORIGINS` = `https://basma-portal-imprint-cr.vercel.app` (تُقيَّد روابط الحفظ بهذا النطاق).

لترميز الملف base64 على جهازك:
```bash
base64 -w0 basma-wallet-key.json     # Linux
base64 -i basma-wallet-key.json      # macOS
```

ثم **Redeploy** (أو أي دفعة جديدة على `main` تُنشر تلقائيًا).

## 7) تحقّق من الربط
لوحة المزود → **محافظ الجوال** → زر **اختبار الربط**:
- `step: oauth` + `token_acquired: true` ⇒ المفتاح صحيح.
- `class_check.exists` ⇒ القالب أُنشئ لدى Google.
- `403` ⇒ راجع الخطوة 4 (إضافة حساب الخدمة كمستخدم Developer) و**Issuer ID**.

الرابط المباشر: <https://basma-portal-imprint-cr.vercel.app/provider.html#wallets>

---

## كيف يعمل الإصدار تقنيًا
- `wallet.js` يوقّع **JWT RS256** بمفتاح حساب الخدمة (crypto المدمج — بلا مكتبات).
- رابط الحفظ: `https://pay.google.com/gp/v/save/<JWT>` ويحمل:
  - **loyaltyClass** — قالب لكل تاجر: `ISSUER.basma_m_<merchant_uuid>` (اسم المتجر + الشعار + اللون).
  - **loyaltyObject** — كارت لكل عميل: `ISSUER.basma_c_<card_uuid>` (الأختام `3/8`، المكافأة، الفرع، وQR).
- **QR الكارت** = معرّف الكارت (UUID). الكاشير يمسحه في شاشة الكاشير أو عبر `GET /api/pos/customers?search=<uuid>`.
- بعد كل ختم/استبدال يُحدَّث الكارت في محفظة العميل تلقائيًا (`PATCH loyaltyObject`) — ولا يُفشل العملية الأساسية أبدًا.

## نقاط API
| المسار | الوظيفة |
|---|---|
| `GET /api/public/wallet/google/:token` | رابط حفظ لكارت رابط عام |
| `GET /api/customer/wallet/google/:cardId` | رابط حفظ داخل محفظة العميل |
| `GET /api/merchant/wallet/status` | حالة الربط للتاجر (بلا أسرار) |
| `GET /api/provider/wallet/status` | حالة الربط للمزود |
| `POST /api/provider/wallet/google/verify` | فحص فعلي: مصادقة + قراءة القالب |

---

## ما يعمل اليوم بلا أي حسابات
- **أضف إلى الشاشة الرئيسية** (PWA): أيقونة «بصمتي» على آيفون وسامسونج وأندرويد، وتفتح الكارت كتطبيق.
- **رمز QR** يُولَّد داخل المتصفح ويُمسح عند الكاشير — مُختبَر بفك تشفير فعلي.
- الكارت يعمل دون اتصال بعد أول فتح (عامل الخدمة يخزّن الهيكل فقط، ولا يخزّن أي بيانات عميل).

## Apple وSamsung لاحقًا
- **Apple Wallet**: يتطلب حساب Apple Developer (99$/سنة) + Pass Type ID + شهادة، ثم ملف `.pkpass` موقّع. لم يُبنَ بعد بقرارك.
- **Samsung Wallet**: يتطلب تسجيل شريك في بوابة Samsung وموافقتها، ثم Card ID/Partner ID وشهادة. الكود الحالي يعرضها بصدق كـ«غير مفعّل».
