# النسخ الاحتياطي الأسبوعي

## الوضع
`pg_dump` غير متاح من بيئة العمل، لذلك التصدير يتم عبر PostgREST
(نفس القناة التي يستخدمها التطبيق)، **قراءة فقط** — لا يكتب الأداة أي صف.

## التشغيل اليدوي
```bash
SUPABASE_URL=https://yxmetzdoxbqndecslhlu.supabase.co \
SUPABASE_SERVICE_KEY=... \
node tools/backup.js
# → backups/backup-YYYY-MM-DD.json
```
ثم ارفع الملف إلى مجلد Drive «بصمة إبداع — النسخ الاحتياطي».

## التشغيل التلقائي (خطوتان من واجهة GitHub)
1. انسخ محتوى `tools/github-workflow-backup.yml` إلى ملف جديد باسم
   `.github/workflows/backup.yml` من داخل GitHub (Add file → Create new file).
2. Settings → Secrets and variables → Actions → أضف:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_KEY`

الجدول: كل أحد 03:00 UTC (06:00 الرياض). يحفظ GitHub النسخة ٩٠ يومًا.

> لماذا لا يكون الملف داخل `.github/workflows` الآن؟ لأن التوكن المستخدم
> في الدفع لا يملك صلاحية `workflow`، وتوسيعه يزيد المخاطر. الإضافة من
> واجهة GitHub آمنة ولا تحتاج صلاحيات إضافية.

## لماذا Drive أيضًا؟
GitHub يحفظ ٩٠ يومًا فقط، و Drive يحفظ للأبد. الأفضل الاثنان معًا:
GitHub للأتمتة، و Drive للاحتفاظ الطويل (ارفع نسخة آخر كل شهر).
