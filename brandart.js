'use strict';
/* بصمة إبداع · شعار المتجر (Brand art)
   التخزين: حاوية Supabase عامة brand-art. الملف الواحد لكل متجر/فرع يُستبدل في مكانه.
   إعادة استخدام نفس محرّك التحقق (النوع/الحجم/الأبعاد/توقيع الملف) من cardart.js
   حتى لا يتكرر منطق التحقق الدفاعي في مكانين. */
const crypto = require('crypto');
const cardart = require('./cardart.js');

const MAX_BYTES = 1_000_000; /* 1MB — الشعار يُضغط في المتصفح قبل الرفع */
const BUCKETS = { merchant: 'brand-art', branch: 'brand-art' };

function bucket() { return process.env.BRAND_ART_BUCKET || 'brand-art'; }

/* تحقق: نستخدم parseDataUrl من cardart ثم نرفض ما يتجاوز حدنا الأصغر. */
function parseLogo(dataUrl) {
  const parsed = cardart.parseDataUrl(dataUrl);
  if (parsed.error) return { error: parsed.error };
  if (parsed.buf.length > MAX_BYTES) return { error: 'حجم الشعار كبير — الحد 1 ميجابايت' };
  return parsed;
}

/* الرفع: مسار ثابت لكل مالك (نفس المسار عند الاستبدال) — لا تتراكم ملفات يتيمة،
   ولا نحتاج حذفًا قديمًا. اسم الملف يحمل بصمة المحتوى لكسر الكاش عند التغيير. */
async function upload({ sbUrl, sbKey, ownerType, ownerId, dataUrl }) {
  const parsed = parseLogo(dataUrl);
  if (parsed.error) { const e = new Error(parsed.error); e.status = 400; throw e; }
  const dir = ownerType === 'branch' ? `branches/${ownerId}` : `merchants/${ownerId}`;
  const digest = crypto.createHash('sha1').update(parsed.buf).digest('hex').slice(0, 10);
  const path = `${dir}/logo-${digest}.${parsed.ext}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  let r;
  try {
    r = await fetch(`${sbUrl}/storage/v1/object/${bucket()}/${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sbKey}`, 'Content-Type': parsed.mime, 'x-upsert': 'true', 'cache-control': '3600' },
      body: parsed.buf, signal: ctrl.signal
    });
  } catch (e) {
    const err = new Error(e && e.name === 'AbortError' ? 'انتهت مهلة رفع الشعار — حاول مجددًا' : 'تعذّر رفع الشعار إلى التخزين');
    err.status = 502; throw err;
  } finally { clearTimeout(timer); }

  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    const e = new Error('تعذّر رفع الشعار إلى التخزين' + (txt ? ` (${r.status})` : ''));
    e.status = 502; throw e;
  }
  return {
    path,
    url: `${sbUrl}/storage/v1/object/public/${bucket()}/${path}`,
    bytes: parsed.buf.length,
    mime: parsed.mime,
    width: parsed.width,
    height: parsed.height
  };
}

/* حذف ملف شعار قديم إن اختلف مساره عن الجديد (تنظيف عند تغيير الامتداد فقط). */
async function removeOld({ sbUrl, sbKey, oldPath, newPath }) {
  if (!oldPath || oldPath === newPath) return { skipped: true };
  return cardart.remove({ sbUrl, sbKey, path: oldPath }).catch(() => ({ ok: false }));
}

module.exports = { bucket, parseLogo, upload, removeOld, MAX_BYTES, ALLOWED: cardart.ALLOWED };
