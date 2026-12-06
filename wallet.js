'use strict';
/* بصمة إبداع · إصدار كروت Google Wallet
   بلا أي مكتبات خارجية: توقيع RS256 عبر crypto المدمج، ونداءات REST بـ fetch.
   التفعيل يتم بمتغيّري بيئة فقط:
     GOOGLE_WALLET_ISSUER_ID            معرّف المُصدِر من Google Pay & Wallet Console
     GOOGLE_WALLET_SERVICE_ACCOUNT_JSON مفتاح حساب الخدمة (JSON خام أو base64)
   اختياري: GOOGLE_WALLET_ORIGINS (مفصولة بفواصل) — تُقيَّد روابط الحفظ بها.
   ملاحظة: حساب المُصدِر الجديد يبدأ في «الوضع التجريبي»: الحفظ يعمل لحسابات الاختبار فقط. */
const crypto = require('crypto');
const samsung = require('./samsung.js');
const apple = require('./apple.js');

const TOKEN_URI = 'https://oauth2.googleapis.com/token';
const API_BASE = 'https://walletobjects.googleapis.com/walletobjects/v1';
const SAVE_BASE = 'https://pay.google.com/gp/v/save/';
const SCOPE = 'https://www.googleapis.com/auth/wallet_object.issuer';
const BRAND = { green: '#135643', gold: '#DAAD53', cream: '#F7ECD6' };

function readServiceAccount() {
  const raw = String(process.env.GOOGLE_WALLET_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) return null;
  let txt = raw;
  if (!txt.startsWith('{')) { try { txt = Buffer.from(txt, 'base64').toString('utf8'); } catch { return null; } }
  try {
    const j = JSON.parse(txt);
    if (!j.client_email || !j.private_key) return null;
    return j;
  } catch { return null; }
}

function config() {
  const issuerId = String(process.env.GOOGLE_WALLET_ISSUER_ID || '').trim();
  const sa = readServiceAccount();
  const missing = [];
  if (!issuerId) missing.push('GOOGLE_WALLET_ISSUER_ID');
  if (!sa) missing.push('GOOGLE_WALLET_SERVICE_ACCOUNT_JSON');
  return { issuerId, sa, enabled: !!(issuerId && sa), missing };
}

/* حالة الإعداد للعرض في اللوحات — لا تُسرّب أي مادة سرية. */
function status(origin) {
  const c = config();
  return {
    google: {
      enabled: c.enabled,
      issuer_id: c.issuerId || null,
      service_account_email: c.sa ? c.sa.client_email : null,
      project_id: c.sa ? (c.sa.project_id || null) : null,
      missing_env: c.missing,
      demo_mode_note: 'حساب المُصدِر الجديد يبدأ في الوضع التجريبي: أضف بريدك كمستخدم اختبار في Google Pay & Wallet Console ليُقبل الحفظ على جهازك.',
      setup_docs: '/GOOGLE-WALLET-SETUP.md',
      origins: origins(origin)
    },
    apple: apple.status(),
    samsung: samsung.status(origin)
  };
}

function origins(origin) {
  const env = String(process.env.GOOGLE_WALLET_ORIGINS || '').trim();
  if (env) return env.split(',').map(s => s.trim()).filter(Boolean);
  return origin ? [origin] : [];
}

/* نطاق HTTPS لروابط الصور والروابط داخل الكرت.
   Google ترفض أي URI غير HTTPS داخل القالب، لذا في التطوير المحلي (http://localhost)
   نستخدم أول نطاق HTTPS مضبوط في GOOGLE_WALLET_ORIGINS بدلًا من أصل الطلب. */
function assetOrigin(origin) {
  const https = origins(origin).filter(o => /^https:\/\//i.test(o));
  if (origin && /^https:\/\//i.test(origin)) return origin;
  if (https.length) return https[0];
  return origin || '';
}

const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function signRs256(payload, sa) {
  const header = { alg: 'RS256', typ: 'JWT' };
  const body = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
  const sig = crypto.createSign('RSA-SHA256').update(body).sign(sa.private_key);
  return `${body}.${b64u(sig)}`;
}

/* معرّف قالب الكرت: واحد لكل تاجر (اسم المتجر وشعاره ثابتان داخل القالب). */
function classId(issuerId, merchantId) { return `${issuerId}.basma_m_${String(merchantId).replace(/-/g, '')}`; }
function objectId(issuerId, cardId) { return `${issuerId}.basma_c_${String(cardId).replace(/-/g, '')}`; }

/* الدائرة الذكية: مواقع الفروع تُحقن في القالب لتُظهر المحفظة الكرت عند الاقتراب.
   الحد 10 مواقع. إذا كان السقف الأسبوعي للفرع 0 نُعطّل دائرته. */
function merchantLocations(branches) {
  const out = [];
  for (const b of branches || []) {
    if (!b || b.active === false) continue;
    if (b.lat == null || b.lng == null) continue;
    if (Number(b.weekly_cap) === 0) continue;
    const lat = Number(b.lat), lng = Number(b.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    out.push({ latitude: lat, longitude: lng });
    if (out.length >= 10) break;
  }
  return out;
}
function extraModules(card) {
  const mods = [];
  if (card.circle_message) mods.push({ id: 'circle', header: 'قرب الفرع', body: String(card.circle_message).slice(0, 200) });
  if (Number(card.streak_weeks) > 0) mods.push({ id: 'streak', header: 'سلسلة الزيارات 🔥', body: `${card.streak_weeks} أسابيع متتالية — حافظ عليها!` });
  if (card.surprise_text) mods.push({ id: 'surprise', header: 'مكافأة مفاجأة 🎁', body: String(card.surprise_text).slice(0, 200) });
  return mods;
}

function buildClass({ issuerId, merchant, origin, branches }) {
  const locs = merchantLocations(branches);
  const aOrigin = assetOrigin(origin);
  const cls = {
    id: classId(issuerId, merchant.id),
    issuerName: 'بصمة إبداع',
    programName: merchant.name || 'كرت البصمة',
    reviewStatus: 'underReview',
    programLogo: {
      sourceUri: { uri: `${aOrigin}/wallet-logo.png` },
      contentDescription: { defaultValue: { language: 'ar', value: 'شعار المتجر' } }
    },
    hexBackgroundColor: BRAND.green,
    localizedIssuerName: { defaultValue: { language: 'ar', value: 'بصمة إبداع' }, translatedValues: [{ language: 'en', value: 'Imprint Creative' }] },
    localizedProgramName: { defaultValue: { language: 'ar', value: merchant.name || 'كرت البصمة' } },
    country: 'SA',
    allowMultipleUsersPerObject: false
  };
  if (locs.length) cls.merchantLocations = locs;
  return cls;
}

function buildObject({ issuerId, merchant, card, origin, branches }) {
  const req = Number(card.stamps_required || 8), cnt = Number(card.stamps_count || 0);
  const aOrigin = assetOrigin(origin);
  const code = String(card.card_code || card.card_id || '');
  const obj = {
    id: objectId(issuerId, card.card_id),
    classId: classId(issuerId, merchant.id),
    state: 'active',
    accountName: card.first_name || 'عميل',
    accountId: code.slice(0, 12),
    hexBackgroundColor: BRAND.green,
    loyaltyPoints: {
      localizedLabel: { defaultValue: { language: 'ar', value: 'الأختام' }, translatedValues: [{ language: 'en', value: 'Stamps' }] },
      balance: { string: `${cnt}/${req}` }
    },
    barcode: { type: 'qrCode', value: code, alternateText: 'امسح عند الكاشير' },
    textModulesData: [
      { id: 'reward', header: 'المكافأة', body: String(card.reward_text || 'مكافأتك عند اكتمال الأختام') },
      { id: 'progress', header: 'تقدّمك', body: cnt >= req ? 'اكتملت الأختام — اطلب مكافأتك 🎁' : `باقي ${Math.max(req - cnt, 0)} أختام على مكافأتك` }
    ],
    linksModuleData: { uris: [{ uri: `${aOrigin}/app`, description: 'محفظة بصمتي', id: 'wallet' }] }
  };
  if (card.branch_name) obj.textModulesData.push({ id: 'branch', header: 'الفرع', body: String(card.branch_name) });
  obj.textModulesData.push(...extraModules(card));
  const locs = merchantLocations(branches);
  if (locs.length) obj.merchantLocations = locs;
  return obj;
}

/* رابط «أضف إلى Google Wallet» — JWT نحيف (skinny) يحمل مرجع الكرت فقط.
   السبب: تضمين القالب+الكارت كاملين في الحمولة يُنتج روابط ~3.2 ألف حرف،
   وحد Google الآمن 1800 حرف (بعده تُقتطع الروابط في المتصفحات/الرسائل ويفشل الحفظ).
   لذلك نضمن وجود القالب والكارت عبر REST API ثم نوقّع JWT بالمعرّفات فقط (~500 حرف). */
async function saveUrl({ merchant, card, origin, branches }) {
  const c = config();
  if (!c.enabled) { const e = new Error('google_wallet_not_configured'); e.code = 'not_configured'; throw e; }
  const cid = classId(c.issuerId, merchant.id), oid = objectId(c.issuerId, card.card_id);

  /* 1) ضمان وجود القالب: PATCH، وإن لم يوجد أنشئه. */
  const cls = await apiCall('PATCH', `/loyaltyClass/${encodeURIComponent(cid)}`, { reviewStatus: 'underReview', ...(merchantLocations(branches).length ? { merchantLocations: merchantLocations(branches) } : {}) });
  if (cls.status === 404) {
    const mk = await apiCall('POST', '/loyaltyClass', buildClass({ issuerId: c.issuerId, merchant, origin, branches }));
    if (!mk.ok && mk.status !== 409) return skinnyFallback(mk, { c, merchant, card, origin, branches });
  } else if (cls.status === 403) {
    return skinnyFallback(cls, { c, merchant, card, origin, branches });
  }

  /* 2) ضمان وجود الكارت: PATCH، وإن لم يوجد أنشئه. */
  const obj = await apiCall('PATCH', `/loyaltyObject/${encodeURIComponent(oid)}`, {
    loyaltyPoints: {
      localizedLabel: { defaultValue: { language: 'ar', value: 'الأختام' } },
      balance: { string: `${Number(card.stamps_count || 0)}/${Number(card.stamps_required || 8)}` }
    }
  });
  if (obj.status === 404) {
    const mk = await apiCall('POST', '/loyaltyObject', buildObject({ issuerId: c.issuerId, merchant, card, origin, branches }));
    if (!mk.ok && mk.status !== 409) return skinnyFallback(mk, { c, merchant, card, origin, branches });
  }

  /* 3) توقيع JWT بالمعرّفات فقط — رابط قصير ومستقر. */
  const jwt = signRs256({
    iss: c.sa.client_email,
    aud: 'google',
    typ: 'savetowallet',
    origins: origins(origin),
    iat: Math.floor(Date.now() / 1000),
    payload: { loyaltyObjects: [{ id: oid, classId: cid }] }
  }, c.sa);
  return { save_url: SAVE_BASE + jwt, object_id: oid, class_id: cid, skinny: true };
}

/* احتياط: إن تعذّر ضمان الكائن عبر REST (شبكة/صلاحية) نعود للحمولة الكاملة
   حتى لا تتعطل الواجهة، مع وسم يوضّح السبب للوحات التشخيص. */
function skinnyFallback(res, { c, merchant, card, origin, branches }) {
  const jwt = signRs256({
    iss: c.sa.client_email, aud: 'google', typ: 'savetowallet',
    origins: origins(origin), iat: Math.floor(Date.now() / 1000),
    payload: {
      loyaltyClasses: [buildClass({ issuerId: c.issuerId, merchant, origin, branches })],
      loyaltyObjects: [buildObject({ issuerId: c.issuerId, merchant, card, origin, branches })]
    }
  }, c.sa);
  return {
    save_url: SAVE_BASE + jwt,
    object_id: objectId(c.issuerId, card.card_id),
    class_id: classId(c.issuerId, merchant.id),
    skinny: false,
    fallback_reason: `rest_${res.status}`
  };
}

/* OAuth لتحديث الكرت بعد كل ختم/استبدال (لا يؤثر على نجاح العملية الأساسية). */
let cachedToken = null;
async function accessToken() {
  const c = config();
  if (!c.enabled) throw new Error('google_wallet_not_configured');
  if (cachedToken && cachedToken.exp > Date.now() + 60000) return cachedToken.token;
  const now = Math.floor(Date.now() / 1000);
  const assertion = signRs256({ iss: c.sa.client_email, scope: SCOPE, aud: TOKEN_URI, iat: now, exp: now + 3600 }, c.sa);
  const r = await fetch(TOKEN_URI, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) { const e = new Error(j.error_description || j.error || `oauth_${r.status}`); e.status = r.status; throw e; }
  cachedToken = { token: j.access_token, exp: Date.now() + (Number(j.expires_in || 3600) * 1000) };
  return cachedToken.token;
}

async function apiCall(method, path, body) {
  const tok = await accessToken();
  const r = await fetch(API_BASE + path, {
    method,
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const txt = await r.text();
  let j = null; try { j = txt ? JSON.parse(txt) : null; } catch { j = { raw: txt.slice(0, 400) }; }
  return { ok: r.ok, status: r.status, body: j };
}

/* تحديث عدد الأختام على كرت مُصدَر سابقًا — best-effort. */
async function updateCard({ merchant, card, branches }) {
  const c = config();
  if (!c.enabled) return { skipped: 'not_configured' };
  const id = objectId(c.issuerId, card.card_id);
  const req = Number(card.stamps_required || 8), cnt = Number(card.stamps_count || 0);
  const patch = {
    loyaltyPoints: {
      localizedLabel: { defaultValue: { language: 'ar', value: 'الأختام' } },
      balance: { string: `${cnt}/${req}` }
    },
    textModulesData: [
      { id: 'reward', header: 'المكافأة', body: String(card.reward_text || '') },
      { id: 'progress', header: 'تقدّمك', body: cnt >= req ? 'اكتملت الأختام — اطلب مكافأتك 🎁' : `باقي ${Math.max(req - cnt, 0)} أختام على مكافأتك` },
      ...extraModules(card)
    ]
  };
  const locs = merchantLocations(branches);
  if (locs.length) patch.merchantLocations = locs;
  const r = await apiCall('PATCH', `/loyaltyObject/${encodeURIComponent(id)}`, patch);
  /* 409 = كائن آخر أنشأه للتو (مزامنة متزامنة) ⇒ الحالة المطلوبة تحققت؛ أعد تطبيق الرصيد. */
  if (r.status === 409) return apiCall('PATCH', `/loyaltyObject/${encodeURIComponent(id)}`, patch);
  if (r.status === 404) {
    /* الكرت لم يُضَف إلى محفظة العميل بعد — أنشئه ليصبح جاهزًا عند أول حفظ.
       تاجر جديد لا قالب له بعد: ننشئ القالب (loyaltyClass) أولًا، وإلا فشل إنشاء
       الكارت برسالة «Wallet Object Class … not found» وبقيت المحفظة بلا تحديث. */
    const cid = classId(c.issuerId, merchant.id);
    const cls = await apiCall('GET', `/loyaltyClass/${encodeURIComponent(cid)}`);
    if (cls.status === 404) {
      const mk = await apiCall('POST', '/loyaltyClass', buildClass({ issuerId: c.issuerId, merchant, origin: origins()[0] || assetOrigin(''), branches }));
      if (!mk.ok && mk.status !== 409) return { ok: false, status: mk.status, body: mk.body, step: 'class_create' };
    }
    const created = await apiCall('POST', '/loyaltyObject', buildObject({ issuerId: c.issuerId, merchant, card, origin: origins()[0] || assetOrigin(''), branches }));
    /* سباق: مزامنة أخرى أنشأت الكائن بين قراءتنا وكتابتنا — أعد تطبيق الرصيد بدل اعتباره فشلًا. */
    if (created.status === 409) return apiCall('PATCH', `/loyaltyObject/${encodeURIComponent(id)}`, patch);
    return created;
  }
  return r;
}

/* تحديث مواقع الدائرة على القالب بعد تغيير الفروع/الرسالة — best-effort. */
async function syncClass({ merchant, branches, origin }) {
  const c = config();
  if (!c.enabled) return { skipped: 'not_configured' };
  const id = classId(c.issuerId, merchant.id);
  const patch = { reviewStatus: 'underReview' };
  const locs = merchantLocations(branches);
  patch.merchantLocations = locs;
  const r = await apiCall('PATCH', `/loyaltyClass/${encodeURIComponent(id)}`, patch);
  if (r.status === 404) return apiCall('POST', '/loyaltyClass', buildClass({ issuerId: c.issuerId, merchant, origin: origin || origins()[0] || '', branches }));
  return r;
}

/* فحص الربط فعليًا: مصادقة + قراءة القالب. يُستخدم من زر «اختبار الربط» في لوحة المزود. */
async function verify(origin, merchantId) {
  const c = config();
  if (!c.enabled) return { ok: false, step: 'config', missing_env: c.missing };
  let tok;
  try { tok = await accessToken(); } catch (e) { return { ok: false, step: 'oauth', error: String(e.message || e) }; }
  const out = { ok: true, step: 'oauth', service_account: c.sa.client_email, issuer_id: c.issuerId };
  if (merchantId) {
    const id = classId(c.issuerId, merchantId);
    const r = await apiCall('GET', `/loyaltyClass/${encodeURIComponent(id)}`);
    out.class_check = { id, status: r.status, exists: r.ok, error: r.ok ? null : (r.body && (r.body.error && r.body.error.message)) || null };
    out.step = 'class';
    if (r.status === 403) { out.ok = false; out.hint = 'أضف بريد حساب الخدمة كمستخدم Developer في Google Pay & Wallet Console، وتحقّق من Issuer ID.'; }
  }
  out.token_acquired = !!tok;
  return out;
}

module.exports = { config, status, saveUrl, assetOrigin, updateCard, syncClass, verify, classId, objectId, buildClass, buildObject, merchantLocations, signRs256, origins };
