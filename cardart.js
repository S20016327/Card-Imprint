'use strict';
/* بصمة إبداع · رفع تصميم الكارت المخصص (يتحكم به المزود)
   التخزين: حاوية Supabase عامة card-art. التحقق من النوع والحجم قبل الرفع،
   وحذف الملف القديم عند الاستبدال حتى لا تتراكم ملفات غير مستخدمة. */
const MAX_BYTES = 1_500_000; /* 1.5MB بعد الضغط في المتصفح */
const ALLOWED = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

function bucket() { return process.env.CARD_ART_BUCKET || 'card-art'; }

function parseDataUrl(s) {
  const m = /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(s || '').trim());
  if (!m) return { error: 'صيغة الصورة غير صالحة — ارفع PNG أو JPG أو WebP' };
  const mime = m[1].toLowerCase();
  if (!ALLOWED[mime]) return { error: 'نوع الصورة غير مدعوم — المسموح: PNG أو JPG أو WebP' };
  let buf;
  try { buf = Buffer.from(m[2].replace(/\s/g, ''), 'base64'); } catch { return { error: 'تعذّر قراءة بيانات الصورة' }; }
  if (!buf.length) return { error: 'الصورة فارغة' };
  if (buf.length > MAX_BYTES) return { error: 'حجم الصورة كبير — الحد 1.5 ميجابايت' };
  /* توقيع الملف must يطابق النوع المعلن */
  const isPng = buf[0] === 0x89 && buf[1] === 0x50;
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
  const isWebp = buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  if ((mime === 'image/png' && !isPng) || (mime === 'image/jpeg' && !isJpg) || (mime === 'image/webp' && !isWebp))
    return { error: 'محتوى الصورة لا يطابق امتدادها' };
  return { buf, mime, ext: ALLOWED[mime] };
}

async function upload({ sbUrl, sbKey, merchantId, dataUrl }) {
  const parsed = parseDataUrl(dataUrl);
  if (parsed.error) { const e = new Error(parsed.error); e.status = 400; throw e; }
  const path = `${merchantId}/card-${Date.now()}.${parsed.ext}`;
  const r = await fetch(`${sbUrl}/storage/v1/object/${bucket()}/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${sbKey}`, 'Content-Type': parsed.mime, 'x-upsert': 'true', 'cache-control': '3600' },
    body: parsed.buf
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => '');
    const e = new Error('تعذّر رفع الصورة إلى التخزين' + (txt ? ` (${r.status})` : '')); e.status = 502; throw e;
  }
  return { path, url: `${sbUrl}/storage/v1/object/public/${bucket()}/${path}`, bytes: parsed.buf.length, mime: parsed.mime };
}

async function remove({ sbUrl, sbKey, path }) {
  if (!path) return { skipped: true };
  try {
    const r = await fetch(`${sbUrl}/storage/v1/object/${bucket()}/${encodeURIComponent(path).replace(/%2F/g, '/')}`, {
      method: 'DELETE', headers: { Authorization: `Bearer ${sbKey}` }
    });
    return { ok: r.ok, status: r.status };
  } catch { return { ok: false }; }
}

module.exports = { parseDataUrl, upload, remove, bucket, MAX_BYTES, ALLOWED };
