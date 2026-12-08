'use strict';
/* حزمة اختبار v80 — خادم حقيقي + قاعدة بيانات وهمية داخل العملية + جلسة مزوّد موقّعة. */
const http = require('http');
const crypto = require('crypto');

const SECRET = 'local-test-secret';
const HOST = 'http://127.0.0.1:8791';
const PROV_ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const MERCH_ID = 'bbbbbbbb-2222-4222-8222-222222222222';
const BRANCH_ID = 'cccccccc-3333-4333-8333-333333333333';
const NOW = new Date().toISOString();

const db = {
  portal_accounts: [{ id: PROV_ID, role: 'provider', active: true, session_version: 0, label: 'مزوّد اختبار', merchant_id: null, email: 'admin@imprint-cr.sa' }],
  merchants: [{ id: MERCH_ID, name: 'كافيه الموج', plan: 'ibdaa', status: 'active', archived_at: null, created_at: '2026-01-05T08:00:00.000Z', subscription_ends_at: '2027-01-05T08:00:00.000Z', phone: '0555555555', email: 'm@example.sa', city: 'الدمام', logo_url: null }],
  branches: [{ id: BRANCH_ID, merchant_id: MERCH_ID, name: 'الفرع الرئيسي', city: 'الدمام', join_slug: 'al-mawj-main', active: true, created_at: '2026-01-05T08:10:00.000Z', radius_m: 120 }],
  loyalty_programs: [{ id: 'p1', merchant_id: MERCH_ID, stamps_required: 8, reward_text: 'قهوة مجانية', active: true }],
  stamps: [{ id: 's1', merchant_id: MERCH_ID, created_at: NOW, branch_id: BRANCH_ID, card_id: 'k1', voided_at: null }],
  wallet_cards: [{ id: 'k1', merchant_id: MERCH_ID, created_at: NOW, customer_id: 'c1' }],
  customers: [{ id: 'c1', merchant_id: MERCH_ID, created_at: NOW }],
  support_tickets: [], discount_codes: [], email_sends: [], daily_reports: [], self_checks: [],
  merchant_welcome: [], payment_requests: [], audit_log: [], circle_events: [], redemptions: [], merchant_stats: [], account_events: [],
  ticket_templates: [{ id: 't1', category: 'billing', body_ar: 'نموذج', body_en: 'template' }],
};
/* كل الجداول الحقيقية (58) موجودة في المخطط — تُضاف فارغة حتى تبقى الصرامة على الأسماء الخاطئة. */
for (const t of ["account_events", "analytics_events", "audit_log", "bank_accounts", "birthday_gifts", "branches", "campaign_deliveries", "campaigns", "card_links", "card_poster_requests", "challenge_members", "challenges", "circle_events", "customer_directory", "customer_item_counts", "customer_otps", "customer_wallet", "customers", "daily_reports", "deletion_requests", "discount_codes", "email_daily", "email_sends", "flash_claims", "gift_stamps", "loyalty_programs", "merchant_api_keys", "merchant_feature_overrides", "merchant_offers", "merchant_reports", "merchant_signups", "merchant_stats", "merchant_welcome", "merchants", "paylink_requests", "payment_links", "payment_requests", "plan_features", "portal_accounts", "pos_connections", "pos_orders", "promo_banners", "provider_alerts", "push_log", "push_subscriptions", "redemptions", "referrals", "reward_items", "reward_redemptions", "self_checks", "site_promos", "stamps", "subscription_reminders", "support_tickets", "ticket_messages", "ticket_templates", "wallet_cards"]) if (!(t in db)) db[t] = [];

const sbHits = [];

/* قاعدة البيانات الوهمية تُركَّب داخل العملية — نفس fetch الذي يستدعيه server.js */
const realFetch = global.fetch;
global.fetch = async (url, opts = {}) => {
  const u = new URL(String(url));
  if (!u.hostname.endsWith('.supabase.co') && !String(url).includes('127.0.0.1:8792')) return realFetch(url, opts);
  const m = u.pathname.match(/\/rest\/v1\/(.*)$/);
  if (!m) return new Response(JSON.stringify({ message: 'not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  const pathname = m[1];
  const table = pathname.split('/')[0].split('?')[0];
  sbHits.push((opts.method || 'GET') + ' ' + pathname.slice(0, 60));
  if (pathname.startsWith('rpc/')) return new Response(JSON.stringify(null), { status: 200, headers: { 'Content-Type': 'application/json' } });

  /* صرامة: PostgREST يرجع 404 لجدول غير موجود. القاعدة الوهمية يجب أن تفعل مثله،
     وإلا يمرّ استدعاء جدول وهمي هنا ويفشل في الإنتاج (حدث فعلًا مع جدول cards). */
  if (!Object.prototype.hasOwnProperty.call(db, table)) {
    return new Response(JSON.stringify({ code: '42P01', message: `relation "public.${table}" does not exist` }),
      { status: 404, headers: { 'Content-Type': 'application/json' } });
  }
  const rows = db[table];
  const q = u.searchParams;
  let out = rows.slice();
  for (const [k, v] of q.entries()) {
    if (!v.startsWith('eq.')) continue;
    const want = v.slice(3);
    out = out.filter(r => String(r[k]) === want);
  }
  if (q.get('limit')) out = out.slice(0, Number(q.get('limit')));

  const method = (opts.method || 'GET').toUpperCase();
  if (method === 'POST') {
    let body = []; try { body = JSON.parse(opts.body || '{}'); } catch { body = {}; }
    const arr = Array.isArray(body) ? body : [body];
    const made = arr.map(x => ({ id: crypto.randomUUID(), created_at: NOW, ...x }));
    db[table] = (db[table] || []).concat(made);
    return new Response(JSON.stringify(opts.headers && String(opts.headers.Prefer || '').includes('return=representation') ? made : null), { status: 201, headers: { 'Content-Type': 'application/json' } });
  }
  if (method === 'PATCH') {
    let body = {}; try { body = JSON.parse(opts.body || '{}'); } catch {}
    for (const r of out) Object.assign(r, body);
    return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Range': `0-${Math.max(0, out.length - 1)}/${out.length}` } });
};

const b64u = b => Buffer.from(b).toString('base64url');
const signTok = p => b64u(JSON.stringify(p)) + '.' + crypto.createHmac('sha256', SECRET).update(b64u(JSON.stringify(p))).digest('base64url');
const provCookie = 'basma_portal_provider=' + signTok({ sub: PROV_ID, role: 'provider', merchant_id: null, label: 'مزوّد اختبار', v: 0, exp: Date.now() + 3600e3 });
const MERCH_ACC = 'dddddddd-4444-4444-8444-444444444444';
db.portal_accounts.push({ id: MERCH_ACC, role: 'merchant', active: true, session_version: 0, label: 'تاجر اختبار', merchant_id: MERCH_ID, email: 'm@example.sa' });
const merchCookie = 'basma_portal_merchant=' + signTok({ sub: MERCH_ACC, role: 'merchant', merchant_id: MERCH_ID, label: 'تاجر اختبار', v: 0, exp: Date.now() + 3600e3 });

process.env.SUPABASE_URL = 'https://fake.supabase.co';
process.env.SUPABASE_SERVICE_KEY = 'fake';
process.env.PORTAL_SECRET = SECRET;
process.env.HASH_PEPPER = 'pepper';
process.env.NODE_ENV = 'test';
process.env.ALLOW_DEV_OTP = '0';
process.env.CRON_SECRET = 'cron-test-secret';
process.env.SESSION_VERSION_CACHE_MS = '0';
process.env.ALLOWED_ORIGINS = HOST;

const handler = require('../server.js');
const srv = http.createServer((req, res) => {
  Promise.resolve(handler(req, res)).catch(e => {
    if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'unhandled', detail: String(e && e.message) })); }
  });
});

const call = async (method, path, opts = {}) => {
  const h = { 'X-Basma-Portal': 'provider', Origin: HOST, Referer: HOST + '/', ...(opts.headers || {}) };
  if (opts.auth) h.Cookie = provCookie;
  if (opts.merchantAuth) h.Cookie = merchCookie;
  if (opts.body) { h['Content-Type'] = 'application/json'; h['X-Basma-Client'] = 'portal'; }
  const r = await realFetch(HOST + path, { method, headers: h, body: opts.body ? JSON.stringify(opts.body) : undefined });
  return { status: r.status, body: await r.text() };
};

(async () => {
  await new Promise(r => srv.listen(8791, '127.0.0.1', r));
  const results = [];
  const test = async (name, expect, fn) => {
    let res; try { res = await fn(); } catch (e) { res = { status: 'ERR', body: String(e.message) }; }
    const ok = Array.isArray(expect) ? expect.includes(res.status) : res.status === expect;
    results.push({ name, expect, got: res.status, ok, body: (res.body || '').slice(0, 130) });
  };

  await test('A2 تفعيل التاجر', 200, () => call('GET', '/api/provider/activation', { auth: 1 }));
  await test('A2 فلتر «يحتاج مساعدة»', 200, () => call('GET', '/api/provider/activation?filter=help', { auth: 1 }));
  await test('A3 تقرير يومي', 200, () => call('GET', '/api/provider/daily-report', { auth: 1 }));
  await test('A12 قراءة الفحص', 200, () => call('GET', '/api/provider/selfcheck', { auth: 1 }));
  await test('A12 تشغيل الفحص', 200, () => call('POST', '/api/provider/selfcheck/run', { auth: 1, body: {} }));
  await test('B10 تصنيف التذاكر', 200, () => call('POST', '/api/provider/tickets/classify', { auth: 1, body: {} }));
  await test('B10 قوالب التذاكر', 200, () => call('GET', '/api/provider/ticket-templates', { auth: 1 }));
  await test('B9 ملصق QR (SVG)', 200, () => call('GET', `/api/provider/merchants/${MERCH_ID}/qr-poster`, { auth: 1 }));
  await test('B11 لوحة الترحيب', 200, () => call('GET', '/api/provider/welcome', { auth: 1 }));
  await test('A4 مطابقة التحويل', [200, 400], () => call('POST', '/api/provider/transfers/match', { auth: 1, body: { amount: 199, ref: 'TRX-1' } }));
  /* D15: لا يكفي 200 — نتحقق من وجود المقارنة ومن صدق النِّسب */
  await test('D15 أرقام شهرية (تاجر)', 200, () => call('GET', '/api/merchant/monthly-stats', { merchantAuth: 1 }));
  await test('D15 شكل المقارنة', 200, async () => {
    const r = await call('GET', '/api/merchant/monthly-stats', { merchantAuth: 1 });
    const b = JSON.parse(r.body || '{}'); const c = (b.stats || {}).compare || {};
    const need = ['previous', 'stamps_pct', 'stamps_trend', 'verdict'];
    const missing = need.filter(k => !(k in c));
    const badTrend = ['stamps_trend', 'redemptions_trend', 'new_customers_trend']
      .some(k => c[k] && !['up', 'down', 'flat', 'new'].includes(c[k]));
    return { status: missing.length || badTrend ? 'FAIL' : 200, body: missing.length ? 'ناقص: ' + missing.join(',') : 'المقارنة مكتملة' };
  });
  await test('D15 نافذة 7 أيام', 200, () => call('GET', '/api/merchant/monthly-stats?days=7', { merchantAuth: 1 }));
  await test('D15 حدّ النافذة (غير رقم)', 200, () => call('GET', '/api/merchant/monthly-stats?days=abc', { merchantAuth: 1 }));
  await test('B16 مرشد الإطلاق (تاجر)', [200, 404], () => call('GET', '/api/merchant/onboarding', { merchantAuth: 1 }));
  await test('قديم · فروع التاجر', 200, () => call('GET', `/api/provider/merchants/${MERCH_ID}/branches`, { auth: 1 }));
  await test('حراسة · بلا جلسة', 401, () => call('GET', '/api/provider/activation'));
  await test('حراسة · كوكي مزوّد مزوّر', 401, () => call('GET', '/api/provider/activation', { headers: { Cookie: 'basma_portal_provider=x.y' } }));
  await test('حراسة · كرون بلا سر', 401, () => call('GET', '/api/cron/daily'));
  await test('حراسة · كرون بسر خاطئ', 401, () => call('GET', '/api/cron/daily', { headers: { Authorization: 'Bearer wrong' } }));
  await test('كرون · بسر صحيح', [200], () => call('GET', '/api/cron/daily', { headers: { Authorization: 'Bearer cron-test-secret' } }));
  await test('صفحة · provider-auto.html', 200, () => call('GET', '/provider-auto.html'));
  await test('صفحة · provider.html', 200, () => call('GET', '/provider.html'));

  const pass = results.filter(r => r.ok).length;
  console.log('\n' + '='.repeat(80));
  for (const r of results) {
    console.log(`${r.ok ? '✅' : '❌'} ${String(r.got).padEnd(4)} (متوقع ${String(r.expect).padEnd(10)}) ${r.name}`);
    if (!r.ok) console.log(`      ↳ ${r.body}`);
  }
  console.log('='.repeat(80));
  console.log(`النتيجة: ${pass}/${results.length} ناجح`);
  console.log(`استعلامات القاعدة الوهمية: ${sbHits.length}`);
  srv.close();
  process.exit(pass === results.length ? 0 : 1);
})();
