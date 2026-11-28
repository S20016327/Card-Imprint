# نشر بوابة بصمة إبداع — GitHub + Render/Railway + Supabase

> التطبيق حيّ يعمل: الخادم يخدم الصفحات والـ API من نفس الأصل، ويتصل بـ Supabase.
> الأسرار في لوحة الاستضافة فقط — لا في الكود ولا في GitHub.

## الخريطة
```
جهازك ──git push──► GitHub ──auto-deploy──► Render/Railway ──► Supabase
                                              │ يخدم الصفحات + API
                                              ▼
                                         متصفح الزائر
```

## المتطلبات
- حساب GitHub + مستودع جديد.
- حساب Render أو Railway (خطة مجانية تكفي).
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

## 2) النشر على Render (الأسهل)
1. Render → **New → Web Service** → اربط مستودع GitHub.
2. الإعدادات: Runtime **Node**، Build Command: اتركه فارغًا، Start Command: `node server.js`.
   (أو استخدم `render.yaml` المرفق عبر Blueprint.)
3. أضف متغيّرات البيئة من `env.example` (القيم الحقيقية سرّية):
   `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `PORTAL_SECRET`, `HASH_PEPPER`, `ALLOWED_ORIGINS`.
4. اضبط `ALLOWED_ORIGINS` على رابط Render الناتج، مثل `https://<app>.onrender.com`.
5. **Deploy**. افتح الرابط — التطبيق حيّ، والصحّة `/api/health` يجب أن تُعيد `db:"up"`.

## 3) بديل: Railway
1. Railway → **New Project → Deploy from GitHub repo**.
2. Start Command: `node server.js` (يكتشف Node تلقائيًا).
3. أضف نفس متغيّرات البيئة في تبويب Variables.
4. اضبط `ALLOWED_ORIGINS` على رابط Railway الناتج.
5. Deploy.

## 4) Supabase
- لا حاجة لإنشاء قاعدة جديدة — استخدم المشروع الموجود.
- تأكد أن الترحيلات `0001…0008` مطبّقة (مطبّقة حيًّا على `yxmetzdoxbqndecslhlu`).
- مفتاح `service_role` يؤخذ من: Supabase → Project Settings → API.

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
