# النقل من Render إلى مستضيف ثابت — بصمة إبداع

> الهدف: استضافة **ثابتة** (لا نوم/بدء بارد مزعج)، مربوطة بـ GitHub، وقابلة لربط **دومين مخصص**، مع إبقاء الكود كما هو.

## 1) حقيقة تقنية مهمة (لماذا ليس Firebase/Supabase مباشرة)
التطبيق خادم **Node.js** واحد (`server.js`) يقدّم الملفات الثابتة **و** API كامل (جلسات HMAC، CSRF، حدود محاولات، مفاتيح API/POS).
- **Supabase** = قاعدة بيانات (مستخدم بالفعل). **لا يستضيف خادم Node**. إعادة الكتابة على Edge Functions (Deno) ممكنة لكنها مشروع كبير ومخاطرة — غير موصى بها.
- **Firebase Hosting** = ملفات ثابتة فقط. لا يشغّل الـ API. (يمكنه خدمة الواجهة + إعادة توجيه `/api` إلى Cloud Run، لكن ذلك تقسيم إضافي بلا حاجة.)
- **GitHub Pages** = ثابت فقط (جرّبناه سابقًا).

**الخلاصة:** نحتاج مستضيف حاويات/حوسبة. الخيار الذي يُبقي الكود بلا تعديل: **Google Cloud Run**.

## 2) التوصية: Google Cloud Run
- من Google (نفس عائلة Firebase) — مستقر وناضج.
- يقرأ `PORT` من البيئة، وخادمنا عديم الحالة ⇒ **صفر تعديل على الكود**.
- ربط GitHub للنشر التلقائي (Cloud Build trigger).
- **دومين مخصص** مدعوم (Domain mapping) مع شهادة TLS مُدارة.
- طبقة مجانية سخية (2 مليون طلب/شهر). الافتراضي scale-to-zero (بدء بارد ~1 ثانية لتطبيقنا الصغير — أسرع بكثير من Render المجاني).
- **لثبات دائم (لا بدء بارد إطلاقًا):** اضبط `min-instances=1` (تكلفة تقريبية 5–10$/شهر حسب الاستخدام).

بديل أبسط (مدفوع ~5$/شهر، بلا نوم، أقرب تجربة لـ Render): **Railway** — يستورد مستودع GitHub ويكتشف Node تلقائيًا (يستخدم نفس `Dockerfile` أو Nixpacks). مناسب إن أردت أقل خطوات ولا تمانع الدفع.

## 3) جهّزنا في المستودع (جاهز الآن)
- `Dockerfile` — صورة `node:20-alpine`، مستخدم غير root، منفذ 8080. يعمل على Cloud Run/Railway/Fly.
- `.dockerignore` — يستبعد `.git` والأسرار والملفات غير الضرورية.
- لا تبعيات npm ⇒ لا خطوة بناء/تثبيت.

## 4) خطوات Cloud Run (تحتاج حساب Google Cloud + فوترة)
1. أنشئ مشروع Google Cloud وفعّل الفوترة (طبقة مجانية متاحة).
2. فعّل APIs: `Cloud Run`, `Cloud Build`, `Artifact Registry`.
3. من Console: **Cloud Run ← Create service ← Continuously deploy from a repository** ← اختر مستودع `S20016327/Card-Imprint` فرع `main` ← اختر `Dockerfile`.
   - أو عبر gcloud:
     ```bash
     gcloud run deploy basma-portal \
       --source . --region me-central1 --platform managed \
       --allow-unauthenticated --port 8080 \
       --min-instances 0 --max-instances 3
     ```
4. اضبط **متغيرات البيئة** (نفس قيم Render، لا تضعها في الكود):
   `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `PORTAL_SECRET`, `HASH_PEPPER`,
   `ALLOWED_ORIGINS=https://<دومينك>,https://<خدمة>-<hash>.run.app`,
   `ALLOW_DEV_OTP=0`, `SESSION_VERSION_CACHE_MS=0`.
   (أسرار Cloud Run تُخزّن في Secret Manager وتُحقن كمتغيرات.)
5. **الدومين المخصص:** Cloud Run ← Manage custom domains ← أضف الدومين ← أنشئ سجلات DNS التي يعطيها (CNAME/TXT) ← انتظر شهادة TLS. ثم أضف الدومين إلى `ALLOWED_ORIGINS`.
6. **النشر التلقائي:** ربط المستودع في الخطوة 3 ينشئ Cloud Build trigger — كل push إلى `main` يبني وينشر.

## 5) التحقق بعد النقل
```bash
curl https://<دومينك>/api/health        # {"ok":true,...,"db":"up"}
curl -o /dev/null -w '%{http_code}\n' https://<دومينك>/api/pos/me   # 401 (المسارات موجودة)
```
- جرّب دخول مزوّد/تاجر/كاشير عبر الدومين الجديد (CSRF يمر لأن الدومين في ALLOWED_ORIGINS).
- **أبقِ Render يعمل** حتى تتحقق بالكامل، ثم أوقفه/احذفه. لا تحذف مشروع Supabase (قاعدة البيانات مشتركة).

## 6) ملاحظات
- `HASH_PEPPER` و`PORTAL_SECRET` يجب أن يكونا **نفس القيم** الحالية وإلا بطلت الرموز/الجلسات. انقلهما كما هما.
- الخادم عديم الحالة؛ تعدد النسخ (max-instances>1) آمن. حدود المحاولات في الذاكرة تُعاد عند التبريد (مقبول، والحدود الدurable في القاعدة لـ OTP).
- بعد النقل: أبطل مفتاح Render ومفتاحي GitHub PAT المكشوفة في المحادثة.
