'use strict';
/* بصمة إبداع · إصدار كروت Samsung Wallet (Add to Samsung Wallet — Data Transmit Link)
   ------------------------------------------------------------------
   المتغيرات البيئية المطلوبة (تُضاف في Vercel):
     SAMSUNG_WALLET_PARTNER_ID      معرّف الشريك من بوابة الشركاء
     SAMSUNG_WALLET_CARD_ID         معرّف قالب بطاقة الولاء (يجب أن يكون منشورًا/Launched)
     SAMSUNG_WALLET_CERTIFICATE_ID  معرّف الشهادة (4 رموز) الناتج عن CSR أثناء التسجيل
     SAMSUNG_WALLET_PARTNER_KEY     المفتاح الخاص partner.key (PEM خام أو base64)
     SAMSUNG_WALLET_SAMSUNG_CERT    شهادة/مفتاح Samsung العام samsung.crt (PEM خام أو base64)
   اختياري:
     SAMSUNG_WALLET_CC2             رمز دولة حساب المستخدم (افتراضي SA)
   ------------------------------------------------------------------
   الأمان (راجع developer.samsung.com/wallet/api/security.html):
     cdata = JWS( JWE( cardJSON ) )
       JWE: alg=RSA1_5, enc=A128GCM — يُعمّى بمفتاح Samsung العام.
       JWS: alg=RS256, cty=CARD, ver=3, certificateId, partnerId, utc — يُوقّع بمفتاح الشريك الخاص.
     الرابط: https://a.swallet.link/atw/v3/{cardId}#Clip?cdata={JWS}
     صلاحية التوكن ~30 ثانية، لذا يُولّد الرابط عند كل ضغطة. */
const crypto = require('crypto');

const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64uStr = s => b64u(Buffer.from(s, 'utf8'));

/* يقبل PEM خامًا أو base64 (Vercel قد يخزّن base64 لتفادي مشاكل الأسطر الجديدة). */
function pem(raw) {
  const v = String(raw || '').trim();
  if (!v) return null;
  if (v.includes('-----BEGIN')) return v.replace(/\\n/g, '\n');
  try { const dec = Buffer.from(v, 'base64').toString('utf8'); if (dec.includes('-----BEGIN')) return dec; } catch {}
  return null;
}
/* يستخرج المفتاح العام من شهادة X.509 أو يقبل PEM مفتاح عام مباشرة. */
function publicKeyOf(p) {
  if (!p) return null;
  try { return new crypto.X509Certificate(p).publicKey; } catch {}
  try { return crypto.createPublicKey(p); } catch {}
  return null;
}

function config() {
  const partnerId = String(process.env.SAMSUNG_WALLET_PARTNER_ID || '').trim();
  const cardId = String(process.env.SAMSUNG_WALLET_CARD_ID || '').trim();
  const certificateId = String(process.env.SAMSUNG_WALLET_CERTIFICATE_ID || '').trim();
  const partnerKeyPem = pem(process.env.SAMSUNG_WALLET_PARTNER_KEY);
  const samsungCertPem = pem(process.env.SAMSUNG_WALLET_SAMSUNG_CERT);
  const cc2 = String(process.env.SAMSUNG_WALLET_CC2 || 'SA').trim().toUpperCase();
  const missing = [];
  if (!partnerId) missing.push('SAMSUNG_WALLET_PARTNER_ID');
  if (!cardId) missing.push('SAMSUNG_WALLET_CARD_ID');
  if (!certificateId) missing.push('SAMSUNG_WALLET_CERTIFICATE_ID');
  if (!partnerKeyPem) missing.push('SAMSUNG_WALLET_PARTNER_KEY');
  if (!samsungCertPem) missing.push('SAMSUNG_WALLET_SAMSUNG_CERT');
  const samsungPublicKey = publicKeyOf(samsungCertPem);
  if (samsungCertPem && !samsungPublicKey) missing.push('SAMSUNG_WALLET_SAMSUNG_CERT (مفتاح عام غير صالح)');
  return { enabled: missing.length === 0, missing, partnerId, cardId, certificateId, partnerKeyPem, samsungPublicKey, cc2 };
}

function status(origin) {
  const c = config();
  return {
    enabled: c.enabled,
    partner_id: c.partnerId || null,
    card_id: c.cardId || null,
    certificate_id: c.certificateId || null,
    cc2: c.cc2,
    missing_env: c.missing,
    note: 'يتطلب قالب بطاقة ولاء منشورًا (Launched) في بوابة الشركاء، وشهادة موقّعة من Samsung. التوكن صالح ~30 ثانية.',
    setup_docs: '/SAMSUNG-WALLET-SETUP.md'
  };
}

/* ---- JWE: تعمية بيانات الكرت بمفتاح Samsung العام (RSA1_5 + A128GCM) ---- */
function jweEncrypt(plaintext, samsungPublicKey) {
  const header = { kid: 'WLT.PUBKEY', alg: 'RSA1_5', enc: 'A128GCM' };
  const headerB64 = b64uStr(JSON.stringify(header));
  const cek = crypto.randomBytes(16);            // مفتاح محتوى 128-bit
  const iv = crypto.randomBytes(12);             // متجه بدء 96-bit لـ GCM
  const encryptedKey = crypto.publicEncrypt({ key: samsungPublicKey, padding: crypto.constants.RSA_PKCS1_PADDING }, cek);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, iv);
  cipher.setAAD(Buffer.from(headerB64, 'ascii')); // AAD = الترويسة المُرمّزة base64url
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [headerB64, b64u(encryptedKey), b64u(iv), b64u(ciphertext), b64u(tag)].join('.');
}

/* ---- JWS: توقيع الـ JWE بمفتاح الشريك الخاص (RS256) ---- */
function jwsSign(jwe, partnerKeyPem, { certificateId, partnerId }) {
  const header = { alg: 'RS256', cty: 'CARD', ver: 3, certificateId, partnerId, utc: Date.now() };
  const headerB64 = b64uStr(JSON.stringify(header));
  const payloadB64 = b64uStr(jwe);               // الحمولة = سلسلة JWE مُرمّزة base64url
  const signingInput = headerB64 + '.' + payloadB64;
  const signature = crypto.sign('RSA-SHA256', Buffer.from(signingInput, 'ascii'), partnerKeyPem);
  return signingInput + '.' + b64u(signature);
}

const tierName = t => ({ silver: 'فضية', gold: 'ذهبية', platinum: 'بلاتينية' }[t] || 'فضية');

/* ---- بناء بيانات بطاقة الولاء وفق مواصفات Samsung ---- */
function buildCardData({ merchant, card, branch, branches, origin }) {
  const now = Date.now();
  const code = String(card.card_code || card.card_id || '').trim();
  const refId = code.replace(/-/g, '').slice(0, 32) || ('basma' + now);
  const originBase = String(origin || '').replace(/\/$/, '');
  const attrs = {
    title: String(merchant.name || 'بصمة إبداع').slice(0, 32),
    providerName: 'بصمة إبداع',
    subtitle1: ((card.first_name || '') + ' · ' + tierName(card.tier)).slice(0, 32),
    bgColor: '#135643',
    fontColor: 'light',
    logoImage: originBase + '/wallet-logo.png',
    'logoImage.darkUrl': originBase + '/wallet-logo.png',
    'logoImage.lightUrl': originBase + '/wallet-logo.png',
    appLinkLogo: originBase + '/wallet-logo.png',
    'barcode.value': code,
    'barcode.serialType': 'QRCODE',
    'barcode.ptFormat': 'QRCODESERIAL',
    'barcode.ptSubFormat': 'QR_CODE',
    'barcode.errorCorrectionLevel': 'M',
    balance: (card.stamps_count != null ? card.stamps_count : 0) + ' ختم',
    amount: (card.stamps_required != null ? card.stamps_required : 8) + ' ختم',
    merchantId: String(merchant.id || ''),
    merchantName: String(merchant.name || '').slice(0, 32),
    appLinkName: 'بصمة إبداع',
    appLinkData: originBase + '/app'
  };
  if (merchant.card_image_url) attrs.bgImage = merchant.card_image_url; // التصميم المخصص يظهر خلفيةً للكرت
  const notice = [];
  if (card.reward_text) notice.push(String(card.reward_text));
  if (card.circle_message) notice.push(String(card.circle_message));
  if (Number(card.streak_weeks) > 0) notice.push('سلسلة الزيارات 🔥: ' + card.streak_weeks + ' أسابيع متتالية');
  if (card.surprise_text) notice.push(String(card.surprise_text));
  if (notice.length) attrs.noticeDesc = notice.join('<br>').slice(0, 1000);
  const list = (branches && branches.length ? branches : (branch ? [branch] : [])).filter(b => b && b.active !== false && b.lat != null && b.lng != null && Number(b.weekly_cap) !== 0).slice(0, 10);
  if (list.length) {
    attrs.locations = JSON.stringify(list.map(b => ({ lat: Number(b.lat), lng: Number(b.lng), address: b.address || b.city || '', name: b.name || '' })));
  }
  return {
    card: {
      type: 'loyalty', subType: 'others',
      data: [{
        refId, createdAt: now, updatedAt: now, language: 'ar', attributes: attrs,
        localization: [{ language: 'en', attributes: { title: String(merchant.name || 'Imprint Creative').slice(0, 32), providerName: 'Imprint Creative', subtitle1: ('Loyalty · ' + (card.first_name || '')).slice(0, 32) } }]
      }]
    }
  };
}

/* ---- الرابط النهائي «أضف إلى Samsung Wallet» ---- */
function saveUrl({ merchant, card, branch, branches, origin }) {
  const c = config();
  if (!c.enabled) { const e = new Error('samsung_wallet_not_configured'); e.code = 'not_configured'; throw e; }
  const data = buildCardData({ merchant, card, branch, branches, origin });
  const jwe = jweEncrypt(JSON.stringify(data), c.samsungPublicKey);
  const jws = jwsSign(jwe, c.partnerKeyPem, { certificateId: c.certificateId, partnerId: c.partnerId });
  const save_url = `https://a.swallet.link/atw/v3/${c.cardId}#Clip?cdata=${jws}`;
  return { save_url, card_id: c.cardId, ref_id: data.card.data[0].refId };
}

module.exports = { config, status, saveUrl, buildCardData, jweEncrypt, jwsSign, b64u, b64uStr, pem, publicKeyOf, tierName };
