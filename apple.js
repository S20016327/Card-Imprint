'use strict';
/* بصمة إبداع · تجهيز Apple Wallet (PassKit)
   ------------------------------------------------------------------
   هذه الوحدة تُجهّز حمولة الـ pass (pass.json) بمواقع الفروع ورسالة الدائرة.
   التوقيع الفعلي (.pkpass) يتطلب شهادة Pass Type ID من حساب Apple Developer،
   ويُفعّل لاحقًا عند توفير المتغيرات البيئية أدناه. حتى ذلك الحين تبقى الحالة
   «غير مفعّل» بصدق في اللوحات، ولا يُعرض زر حفظ مضلّل للعميل.

   المتغيرات المتوقعة عند التفعيل:
     APPLE_PASS_TYPE_ID        مثل pass.sa.imprint.basma
     APPLE_TEAM_ID             معرّف فريق Apple
     APPLE_PASS_CERT_PEM       شهادة Pass Type ID (PEM خام أو base64)
     APPLE_PASS_KEY_PEM        المفتاح الخاص للشهادة (PEM خام أو base64)
     APPLE_WWDR_CERT_PEM       شهادة Apple WWDR الوسيطة
   ------------------------------------------------------------------ */
const crypto = require('crypto');

function pem(raw) {
  const v = String(raw || '').trim();
  if (!v) return null;
  if (v.includes('-----BEGIN')) return v.replace(/\\n/g, '\n');
  try { const dec = Buffer.from(v, 'base64').toString('utf8'); if (dec.includes('-----BEGIN')) return dec; } catch {}
  return null;
}

function config() {
  const passTypeId = String(process.env.APPLE_PASS_TYPE_ID || '').trim();
  const teamId = String(process.env.APPLE_TEAM_ID || '').trim();
  const cert = pem(process.env.APPLE_PASS_CERT_PEM);
  const key = pem(process.env.APPLE_PASS_KEY_PEM);
  const wwdr = pem(process.env.APPLE_WWDR_CERT_PEM);
  const missing = [];
  if (!passTypeId) missing.push('APPLE_PASS_TYPE_ID');
  if (!teamId) missing.push('APPLE_TEAM_ID');
  if (!cert) missing.push('APPLE_PASS_CERT_PEM');
  if (!key) missing.push('APPLE_PASS_KEY_PEM');
  if (!wwdr) missing.push('APPLE_WWDR_CERT_PEM');
  return { enabled: missing.length === 0, missing, passTypeId, teamId, cert, key, wwdr };
}

function status() {
  const c = config();
  return {
    enabled: c.enabled,
    pass_type_id: c.passTypeId || null,
    team_id: c.teamId || null,
    missing_env: c.missing,
    note: 'يتطلب حساب Apple Developer (99$/سنة) وشهادة Pass Type ID. عند تفعيلها تُحقن مواقع الفروع ورسالة الدائرة في الـ pass تلقائيًا.',
    requires: 'حساب Apple Developer + شهادة Pass Type ID'
  };
}

/* مواقع الدائرة لـ Apple: حتى 10 مواقع، مع رسالة relevantText تظهر على شاشة القفل. */
function appleLocations(branches, card) {
  const out = [];
  for (const b of branches || []) {
    if (!b || b.active === false) continue;
    if (b.lat == null || b.lng == null) continue;
    if (Number(b.weekly_cap) === 0) continue;
    const lat = Number(b.lat), lng = Number(b.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const msg = String(card.circle_message || b.circle_message || 'بصمتك ناقصة — مرّ علينا ☕').slice(0, 120);
    out.push({ latitude: lat, longitude: lng, relevantText: msg });
    if (out.length >= 10) break;
  }
  return out;
}

/* بناء pass.json — يُستخدم لاحقًا داخل حزمة .pkpass الموقّعة. */
function buildPassJson({ merchant, card, branches, origin }) {
  const c = config();
  const req = Number(card.stamps_required || 8), cnt = Number(card.stamps_count || 0);
  const code = String(card.card_code || card.card_id || '');
  const originBase = String(origin || '').replace(/\/$/, '');
  const pass = {
    formatVersion: 1,
    passTypeIdentifier: c.passTypeId || 'pass.sa.imprint.basma',
    serialNumber: code.replace(/-/g, '').slice(0, 32) || crypto.randomBytes(12).toString('hex'),
    teamIdentifier: c.teamId || '',
    organizationName: 'بصمة إبداع',
    description: merchant.name || 'كرت البصمة',
    logoText: merchant.name || 'بصمة إبداع',
    foregroundColor: 'rgb(255,255,255)',
    backgroundColor: 'rgb(19,86,67)',
    labelColor: 'rgb(247,236,214)',
    storeCard: {
      primaryFields: [{ key: 'stamps', label: 'الأختام', value: `${cnt}/${req}` }],
      secondaryFields: [{ key: 'tier', label: 'المستوى', value: card.tier || 'فضية' }],
      auxiliaryFields: [
        { key: 'reward', label: 'المكافأة', value: String(card.reward_text || '').slice(0, 60) },
        ...(Number(card.streak_weeks) > 0 ? [{ key: 'streak', label: 'السلسلة 🔥', value: `${card.streak_weeks} أسابيع` }] : [])
      ],
      backFields: [
        { key: 'progress', label: 'تقدّمك', value: cnt >= req ? 'اكتملت الأختام — اطلب مكافأتك 🎁' : `باقي ${Math.max(req - cnt, 0)} أختام على مكافأتك` },
        ...(card.circle_message ? [{ key: 'circle', label: 'قرب الفرع', value: String(card.circle_message).slice(0, 200) }] : []),
        ...(card.surprise_text ? [{ key: 'surprise', label: 'مكافأة مفاجأة 🎁', value: String(card.surprise_text).slice(0, 200) }] : [])
      ]
    },
    barcode: { message: code, format: 'PKBarcodeFormatQR', messageEncoding: 'iso-8859-1', altText: 'امسح عند الكاشير' },
    locations: appleLocations(branches, card),
    webServiceURL: originBase ? `${originBase}/api/apple/pass` : undefined,
    authenticationToken: undefined
  };
  if (!pass.webServiceURL) delete pass.webServiceURL;
  delete pass.authenticationToken;
  return pass;
}

module.exports = { config, status, buildPassJson, appleLocations, pem };