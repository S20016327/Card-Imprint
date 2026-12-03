'use strict';
/* بصمة إبداع · رفع تصميم الكرت المخصص (يتحكم به المزود)
   التخزين: حاوية Supabase عامة card-art. التحقق من النوع والحجم قبل الرفع،
   وحذف الملف القديم عند الاستبدال حتى لا تتراكم ملفات غير مستخدمة. */
const crypto = require('crypto');
const MAX_BYTES = 1_500_000; /* 1.5MB بعد الضغط في المتصفح */
const MAX_PIXELS = 16_000_000; /* حد دفاعي ضد قنبلة فك الضغط: 16 مليون بكسل */
const UPLOAD_TIMEOUT_MS = 20_000;
const ALLOWED = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

function bucket() { return process.env.CARD_ART_BUCKET || 'card-art'; }

/* قراءة الأبعاد من ترويسة الصورة (PNG/JPEG/WebP) للتحقق قبل الرفع. تعيد null إن تعذّر. */
function imageDimensions(buf, mime) {
  try {
    if (mime === 'image/png') {
      if (buf.length < 24) return null;
      return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
    }
    if (mime === 'image/jpeg') {
      let off = 2;
      while (off + 9 < buf.length) {
        if (buf[off] !== 0xFF) { off++; continue; }
        const marker = buf[off + 1];
        if (marker === 0xFF) { off++; continue; }
        if (marker === 0xD8 || (marker >= 0xD0 && marker <= 0xD9)) { off += 2; continue; }
        if (off + 4 > buf.length) return null;
        const len = buf.readUInt16BE(off + 2);
        if (len < 2) return null;
        if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
          if (off + 9 > buf.length) return null;
          return { h: buf.readUInt16BE(off + 5), w: buf.readUInt16BE(off + 7) };
        }
        off += 2 + len;
      }
      return null;
    }
    if (mime === 'image/webp') {
      if (buf.length < 30) return null;
      const fourcc = buf.slice(12, 16).toString('ascii');
      if (fourcc === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3FFF, h: buf.readUInt16LE(28) & 0x3FFF };
      if (fourcc === 'VP8L') {
        const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
        return { w: 1 + (((b1 & 0x3F) << 8) | b0), h: 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6)) };
      }
      if (fourcc === 'VP8X') {
        return { w: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)), h: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)) };
      }
      return null;
    }
  } catch { return null; }
  return null;
}

function parseDataUrl(s) {
  const m = /^data:([a-z/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(s || '').trim());
  if (!m) return { error: 'صيغة الصورة غير صالحة — ارفع PNG أو JPG أو WebP' };
  const mime = m[1].toLowerCase();
  if (!ALLOWED[mime]) return { error: 'نوع الصورة غير مدعوم — المسموح: PNG أو JPG أو WebP' };
  /* حد مبكر لطول Base64 قبل فك الترميز (يتجنب استهلاك الذاكرة على حمولة ضخمة). */
  if (m[2].length > Math.ceil(MAX_BYTES / 3) * 4 + 16) return { error: 'حجم الصورة كبير — الحد 1.5 ميجابايت' };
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
  /* فحص الأبعاد: ارفض قنبلة فك الضغط (صورة صغيرة الحجم مضغوطة لكن هائلة الأبعاد). */
  const dim = imageDimensions(buf, mime);
  if (!dim || !dim.w || !dim.h) return { error: 'تعذّر قراءة أبعاد الصورة — ملف غير صالح' };
  if (dim.w * dim.h > MAX_PIXELS) return { error: 'أبعاد الصورة كبيرة جدًا — الحد 16 مليون بكسل' };
  return { buf, mime, ext: ALLOWED[mime], width: dim.w, height: dim.h };
}

async function upload({ sbUrl, sbKey, merchantId, dataUrl }) {
  const parsed = parseDataUrl(dataUrl);
  if (parsed.error) { const e = new Error(parsed.error); e.status = 400; throw e; }
  const path = `${merchantId}/card-${crypto.randomUUID()}.${parsed.ext}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), UPLOAD_TIMEOUT_MS);
  let r;
  try {
    r = await fetch(`${sbUrl}/storage/v1/object/${bucket()}/${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sbKey}`, 'Content-Type': parsed.mime, 'x-upsert': 'true', 'cache-control': '3600' },
      body: parsed.buf, signal: ctrl.signal
    });
  } catch (e) {
    const err = new Error(e && e.name === 'AbortError' ? 'انتهت مهلة رفع الصورة — حاول مجددًا' : 'تعذّر رفع الصورة إلى التخزين'); err.status = 502; throw err;
  } finally { clearTimeout(timer); }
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

module.exports = { parseDataUrl, upload, remove, bucket, imageDimensions, MAX_BYTES, MAX_PIXELS, ALLOWED };
