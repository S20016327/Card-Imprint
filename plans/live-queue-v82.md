# الطابور الحي (Live Queue) · v82

بيجر طلبات للتاجر والكاشير: رقم طلب + QR عام + تتبّع حتى الاستلام، دون تطبيق على الزبون.

## القرارات المعتمدة
- **من يرى الميزة:** التاجر (`merchant.html#queue`) والكاشير (`staff.html`) — حساب `staff` الموجود أصلاً، لا دور جديد.
- **الباقة:** مفتاح مستقل `live_queue` — أثر/إبداع/سلاسل مفعّل، البذرة مغلق. (مستقل عن `team_roles`.)
- **الرابط:** `/o/<token>` — توكن 128-bit (32 hex) لكل طلب. لا يُخزَّن الخام؛ `service_orders.token_hash = sha256('live-queue:'+token)`.
- **الصلاحية:** `expires_at = 24 ساعة` + قفل كسلي 410. بعد «سُلِّم/أُلغي» تظهر رسالة الإغلاق 15 دقيقة ثم يُبطَل التوكن.
- **الخصوصية:** صفحة الزبون تعرض رقم الطلب/الحالته/المتجر/الفرع فقط — لا اسم ولا جوال ولا طلبية. التوكن لا يظهر في الـlogs ولا في سجل التدقيق.
- **التداخل:** `UNIQUE(token_hash)` و`UNIQUE(merchant_id,client_ref)` و`UNIQUE(merchant_id,order_day,num)` + انتقالات بشرط الحالة في `UPDATE`.
- **التخزين:** صف صغير لكل طلب (~250 بايت). عند التسليم: `customer_id=NULL, label=NULL`، والتوكن يبقى لمهلة السماح فقط. بعد 90 يوماً يحذف الكرون اليومي الصف المضغوط.
- **التقييم:** `merchants.google_review_url` — يظهر زر Google بعد التسليم فقط.
- **الشاشة الثانية:** زر «شاشة العرض» في اللوحة: أرقام كبيرة + QR الطلب الأحدث + تثبيت. لا تحتاج جهازاً جديداً ولا endpoints إضافية.

## المسارات
| الطريقة | المسار | الصلاحية |
|---|---|---|
| GET | `/api/merchant/queue` | تاجر + live_queue |
| POST | `/api/merchant/queue/orders` | تاجر |
| POST | `/api/merchant/queue/orders/:id/status` | تاجر |
| POST | `/api/merchant/queue/orders/:id/reissue` | تاجر |
| GET/PUT | `/api/merchant/queue/settings` | تاجر |
| GET | `/api/staff/queue` + orders + status + reissue + settings | كاشير + live_queue |
| GET | `/api/public/order/:token` | عام (توكن) |
| POST | `/api/public/order/:token/delivered` | عام (توكن + CSRF header) |
| POST | `/api/public/order/:token/notify` | عام (توكن) |
| GET | `/api/public/order/:token/push/config` | عام (توكن) — مفتاح VAPID العام |
| POST | `/api/public/order/:token/push/subscribe` | عام (توكن + CSRF) — ربط جهاز الزبون بالطلب |

## الاختبار
```bash
node qa/v80_full_test.js      # 23/23 — لا تراجع
node qa/live_queue_test.js    # 40/40 — الطابور كاملاً + تزامن idempotency + حواف الأمان
# واجهة المتصفح (يتطلب Playwright + خادماً ثابتاً في جذر المستودع):
python3 -m http.server 8908 --bind 0.0.0.0 &   # أو أي خادم ثابت
python3 qa/live_queue_ui_test.py               # تاجر/كاشير/زبون + QR + عرض + تصميم + 410
```

## التراجع
- قاعدة البيانات: تعليمات التراجع في `migrations/0041_live_queue.sql` و`0042_live_queue_settings.sql`.
- الكود: النسخة الاحتياطية في `/home/user/backups/2026-12-09-pre-live-queue/` (git bundle + لقطة مخطط).
