'use strict';
/* اختبار الطابور الحي — خادم حقيقي + قاعدة وهمية + جلسات موقّعة (تاجر/كاشير/بذرة). */
const http = require('http');
const crypto = require('crypto');

const SECRET = 'local-test-secret';
const HOST = 'http://127.0.0.1:8793';
const MERCH_ID = 'bbbbbbbb-2222-4222-8222-222222222222';
const STAFF_ACC = 'eeeeeeee-5555-4555-8555-555555555555';
const SEED_MERCH = 'ffffffff-6666-4666-8666-666666666666';
const SEED_ACC = '99999999-7777-4777-8777-777777777777';
const BRANCH_ID = 'cccccccc-3333-4333-8333-333333333333';
const CUST_ID = 'c1c1c1c1-1111-4111-8111-111111111111';
const CARD_ID = 'c2c2c2c2-2222-4222-8222-222222222222';
const NOW = new Date().toISOString();
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const lqHash = t => sha('live-queue:' + t);
const day = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);

const db = {
  portal_accounts: [
    { id: 'dddddddd-4444-4444-4444-444444444444', role: 'merchant', active: true, session_version: 0, label: 'تاجر اختبار', merchant_id: MERCH_ID },
    { id: STAFF_ACC, role: 'staff', active: true, session_version: 0, label: 'كاشير اختبار', merchant_id: MERCH_ID },
    { id: SEED_ACC, role: 'merchant', active: true, session_version: 0, label: 'تاجر بذرة', merchant_id: SEED_MERCH },
  ],
  merchants: [
    { id: MERCH_ID, name: 'كافيه الموج', plan: 'ibdaa', status: 'active', archived_at: null, created_at: '2026-01-05T08:00:00.000Z', subscription_ends_at: '2027-01-05T08:00:00.000Z', logo_url: null, google_review_url: 'https://g.page/r/test/review', queue_settings: null },
    { id: SEED_MERCH, name: 'متجر البذرة', plan: 'seed', status: 'active', archived_at: null, created_at: '2026-01-05T08:00:00.000Z', subscription_ends_at: '2027-01-05T08:00:00.000Z' },
  ],
  branches: [{ id: BRANCH_ID, merchant_id: MERCH_ID, name: 'فرع الدمام', city: 'الدمام', active: true, created_at: NOW }],
  plan_features: [
    { plan: 'ibdaa', feature_key: 'live_queue', enabled: true },
    { plan: 'ibdaa', feature_key: 'team_roles', enabled: true },
    { plan: 'seed', feature_key: 'live_queue', enabled: false },
  ],
  customers: [{ id: CUST_ID, merchant_id: MERCH_ID, first_name: 'سارة', phone: '+966555555555', phone_hash: sha(`${MERCH_ID}:+966555555555`), status: 'active' }],
  service_orders: [],
  audit_log: [], push_log: [], push_subscriptions: [], merchant_feature_overrides: [],
};
/* جداول حقيقية أخرى قد يلمسها التقرير اليومي — فارغة حتى تمر صرامة 42P01 */
for (const t of ["account_events", "analytics_events", "bank_accounts", "birthday_gifts", "campaign_deliveries", "campaigns", "card_links", "card_poster_requests", "challenge_members", "challenges", "circle_events", "customer_directory", "customer_item_counts", "customer_otps", "customer_wallet", "daily_reports", "deletion_requests", "discount_codes", "email_daily", "email_sends", "flash_claims", "gift_stamps", "loyalty_programs", "merchant_api_keys", "merchant_offers", "merchant_reports", "merchant_signups", "merchant_stats", "merchant_welcome", "otp_throttle", "paylink_requests", "payment_links", "payment_requests", "pos_connections", "pos_orders", "promo_banners", "provider_alerts", "publish_events", "publish_jobs", "redemptions", "referrals", "reward_items", "reward_redemptions", "self_checks", "site_promos", "social_accounts", "stamps", "subscription_reminders", "support_tickets", "ticket_messages", "ticket_templates", "wallet_cards"]) if (!(t in db)) db[t] = [];
/* عميل ولاء بكرت نشط — لاختبار ربط الطابور وختم الزيارة دون تكرار. */
db.customer_directory = [{
  id: CUST_ID, merchant_id: MERCH_ID, first_name: 'سارة', phone: '+966555555555', email: null,
  status: 'active', tier: 'فضية', card_id: CARD_ID, card_status: 'active', stamps_count: 2,
  stamps_required: 8, lifetime_stamps: 2, reward_text: 'قهوة مجانية', origin_branch_id: BRANCH_ID
}];
db.wallet_cards = [{
  id: CARD_ID, merchant_id: MERCH_ID, customer_id: CUST_ID, program_id: 'p1p1p1p1-1111-4111-8111-111111111111',
  origin_branch_id: BRANCH_ID, stamps_count: 2, lifetime_stamps: 2, tier: 'فضية', status: 'active'
}];

const sbHits = [];
const realFetch = global.fetch;
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
const uniq = [
  r => r.token_hash && `token:${r.token_hash}`,
  r => r.client_ref && `client:${r.merchant_id}:${r.client_ref}`,
  r => `num:${r.merchant_id}:${r.order_day}:${r.num}`,
  r => r.invoice_number && `invoice:${r.merchant_id}:${r.order_day}:${String(r.invoice_number).toUpperCase()}`,
];
function checkUnique(row, ignoreId) {
  for (const other of db.service_orders) {
    if (other.id === ignoreId) continue;
    for (const f of uniq) { const a = f(row), b = f(other); if (a && b && a === b) return a; }
  }
  return null;
}
function applyFilters(rows, q) {
  let out = rows.slice();
  for (const [k, v] of q.entries()) {
    if (k === 'select' || k === 'limit' || k === 'order' || k === 'offset') continue;
    if (v.startsWith('eq.')) { const w = v.slice(3); out = out.filter(r => String(r[k]) === w); }
    else if (v.startsWith('in.(') && v.endsWith(')')) { const vals = v.slice(4, -1).split(','); out = out.filter(r => vals.includes(String(r[k]))); }
    else if (v === 'not.is.null') out = out.filter(r => r[k] !== null && r[k] !== undefined);
    else if (v === 'is.null') out = out.filter(r => r[k] === null || r[k] === undefined);
    else if (v === 'is.true') out = out.filter(r => r[k] === true);
    else if (v === 'is.false') out = out.filter(r => r[k] === false || r[k] === undefined);
    else if (v.startsWith('lt.')) { const w = v.slice(3); out = out.filter(r => String(r[k]) < w); }
    else if (v.startsWith('gt.')) { const w = v.slice(3); out = out.filter(r => String(r[k]) > w); }
  }
  const ord = q.get('order');
  if (ord) {
    const [col, dir] = ord.split('.');
    out.sort((a, b) => (String(a[col]) > String(b[col]) ? 1 : String(a[col]) < String(b[col]) ? -1 : 0) * (dir === 'desc' ? -1 : 1));
  }
  if (q.get('limit')) out = out.slice(0, Number(q.get('limit')));
  return out;
}
global.fetch = async (url, opts = {}) => {
  const u = new URL(String(url));
  if (!u.hostname.endsWith('.supabase.co')) return realFetch(url, opts);
  const m = u.pathname.match(/\/rest\/v1\/(.*)$/);
  if (!m) return json({ message: 'not found' }, 404);
  const table = m[1].split('?')[0].split('/')[0];
  sbHits.push((opts.method || 'GET') + ' ' + m[1].slice(0, 70));
  if (!Object.prototype.hasOwnProperty.call(db, table)) return json({ code: '42P01', message: `relation "public.${table}" does not exist` }, 404);
  const q = u.searchParams;
  const method = (opts.method || 'GET').toUpperCase();
  if (method === 'GET') return json(applyFilters(db[table], q));
  if (method === 'POST') {
    let body = []; try { body = JSON.parse(opts.body || '{}'); } catch { body = {}; }
    const arr = Array.isArray(body) ? body : [body];
    const made = arr.map(x => ({
      id: crypto.randomUUID(), created_at: NOW, order_day: day(), expires_at: new Date(Date.now() + 86400e3).toISOString(),
      status: 'new', ...x,
    }));
    if (table === 'service_orders') {
      for (const r of made) {
        const hit = checkUnique(r);
        if (hit) return json({ code: '23505', message: 'duplicate key value violates unique constraint', details: hit }, 409);
      }
    }
    db[table] = db[table].concat(made);
    const rep = opts.headers && String(opts.headers.Prefer || '').includes('return=representation');
    return json(rep ? made : null, 201);
  }
  if (method === 'PATCH') {
    let body = {}; try { body = JSON.parse(opts.body || '{}'); } catch {}
    const out = applyFilters(db[table], q);
    if (table === 'service_orders') {
      for (const r of out) { const hit = checkUnique({ ...r, ...body }, r.id); if (hit) return json({ code: '23505', message: 'duplicate key', details: hit }, 409); }
    }
    for (const r of out) Object.assign(r, body);
    return json(out);
  }
  if (method === 'DELETE') {
    const out = applyFilters(db[table], q);
    db[table] = db[table].filter(r => !out.includes(r));
    return new Response(null, { status: 204 });
  }
  return json(null, 200);
};

const b64u = b => Buffer.from(b).toString('base64url');
const signTok = p => b64u(JSON.stringify(p)) + '.' + crypto.createHmac('sha256', SECRET).update(b64u(JSON.stringify(p))).digest('base64url');
const cookie = (role, acc, mid) => `basma_portal_${role}=` + signTok({ sub: acc, role, merchant_id: mid, label: 'اختبار', v: 0, exp: Date.now() + 3600e3 });
const MERCH_COOKIE = cookie('merchant', 'dddddddd-4444-4444-4444-444444444444', MERCH_ID);
const STAFF_COOKIE = cookie('staff', STAFF_ACC, MERCH_ID);
const SEED_COOKIE = cookie('merchant', SEED_ACC, SEED_MERCH);

process.env.SUPABASE_URL = 'https://fake.supabase.co';
process.env.SUPABASE_SERVICE_KEY = 'fake';
process.env.PORTAL_SECRET = SECRET;
process.env.HASH_PEPPER = 'pepper';
process.env.NODE_ENV = 'test';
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
  const h = { 'X-Basma-Portal': opts.portal || 'merchant', Origin: HOST, Referer: HOST + '/', ...(opts.headers || {}) };
  if (opts.auth) h.Cookie = opts.auth;
  if (opts.body !== undefined && !opts.noCsrf) { h['Content-Type'] = 'application/json'; h['X-Basma-Client'] = 'portal'; }
  const r = await realFetch(HOST + path, { method, headers: h, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  const text = await r.text();
  let data = null; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, body: text, data };
};

(async () => {
  await new Promise(r => srv.listen(8793, '127.0.0.1', r));
  const results = [];
  const test = async (name, expect, fn) => {
    let res; try { res = await fn(); } catch (e) { res = { status: 'ERR', body: String(e && e.stack || e) }; }
    const ok = Array.isArray(expect) ? expect.includes(res.status) : res.status === expect;
    results.push({ name, expect, got: res.status, ok, body: String(res.body || '').slice(0, 180) });
    return res;
  };
  let created1 = null, created2 = null, token1 = null, token2 = null, token3 = null, staffToken = null;
  const clientRef = crypto.randomUUID();

  await test('حراسة · بلا جلسة', 401, () => call('GET', '/api/merchant/queue'));
  await test('تاجر ibdaa · قائمة فارغة', 200, async () => {
    const r = await call('GET', '/api/merchant/queue', { auth: MERCH_COOKIE });
    return { status: r.status === 200 && r.data.stats.today === 0 ? 200 : 'FAIL', body: r.body };
  });
  await test('إعدادات · الافتراضي + الفروع', 200, async () => {
    const r = await call('GET', '/api/merchant/queue/settings', { auth: MERCH_COOKIE });
    return { status: r.status === 200 && r.data.settings.size === 8 && r.data.branches.length === 1 && r.data.review_url.includes('g.page') ? 200 : 'FAIL', body: r.body };
  });
  await test('إعدادات · رابط تقييم غير صالح', 400, () => call('PUT', '/api/merchant/queue/settings', { auth: MERCH_COOKIE, body: { review_url: 'http://evil.example/x' } }));
  await test('إعدادات · حفظ التصميم والرابط', 200, async () => {
    const r = await call('PUT', '/api/merchant/queue/settings', { auth: MERCH_COOKIE, body: { settings: { size: 10, dark: '#000000', light: '#ffffff', logo: true, show_num: false }, review_url: 'https://g.page/r/test/review' } });
    const saved = db.merchants.find(m => m.id === MERCH_ID).queue_settings;
    return { status: r.status === 200 && saved && saved.size === 10 && saved.logo === true && saved.show_num === false && r.data.review_url.includes('g.page') ? 200 : 'FAIL', body: r.body };
  });
  await test('إنشاء · بلا صنف', 400, () => call('POST', '/api/merchant/queue/orders', { auth: MERCH_COOKIE, body: { label: '' } }));
  await test('ولاء · البحث بالجوال لا يكشف الرقم', 200, async () => {
    const r = await call('GET', '/api/merchant/queue/customer?phone=' + encodeURIComponent('0555555555'), { auth: MERCH_COOKIE });
    const txt = JSON.stringify(r.data);
    return { status: r.status === 200 && r.data.found === true && r.data.loyalty.first_name === 'سارة' && r.data.loyalty.stamps_count === 2 && r.data.loyalty.can_stamp === true && !txt.includes('555555555') ? 200 : 'FAIL', body: r.body };
  });
  await test('ولاء · رقم غير مسجل = found:false', 200, async () => {
    const r = await call('GET', '/api/merchant/queue/customer?phone=' + encodeURIComponent('0500000000'), { auth: MERCH_COOKIE });
    return { status: r.status === 200 && r.data.found === false ? 200 : 'FAIL', body: r.body };
  });
  await test('إنشاء · طلب #1 + ربط عميل', 201, async () => {
    const r = await call('POST', '/api/merchant/queue/orders', { auth: MERCH_COOKIE, body: { label: 'كنافة', branch_id: BRANCH_ID, phone: '0555555555', eta_minutes: 8, client_ref: clientRef } });
    created1 = r.data && r.data.order; token1 = r.data && r.data.token;
    const row = db.service_orders[0];
    const ok = r.status === 201 && created1 && created1.num === 1 && created1.has_customer === true && /^[a-f0-9]{32}$/.test(token1 || '') && r.data.url.includes('/o/' + token1) && row.token_hash === lqHash(token1) && row.token_hash !== token1 && r.data.loyalty && r.data.loyalty.id === CUST_ID && r.data.loyalty.can_stamp === true;
    return { status: ok ? 201 : 'FAIL', body: r.body };
  });
  await test('إنشاء · نفس client_ref = idempotent', 200, async () => {
    const r = await call('POST', '/api/merchant/queue/orders', { auth: MERCH_COOKIE, body: { label: 'كنافة', client_ref: clientRef } });
    return { status: r.status === 200 && r.data.duplicate === true && r.data.order.id === created1.id && db.service_orders.length === 1 ? 200 : 'FAIL', body: r.body };
  });
  await test('إنشاء · طلب #2 برقم متتابع', 201, async () => {
    const r = await call('POST', '/api/merchant/queue/orders', { auth: MERCH_COOKIE, body: { label: 'V60', phone: '0555555555', client_ref: crypto.randomUUID() } });
    created2 = r.data && r.data.order; token2 = r.data && r.data.token;
    return { status: r.status === 201 && created2.num === 2 ? 201 : 'FAIL', body: r.body };
  });
  await test('قائمة · إحصاءات اليوم', 200, async () => {
    const r = await call('GET', '/api/merchant/queue', { auth: MERCH_COOKIE });
    const s = r.data && r.data.stats;
    const row = r.data && (r.data.rows || []).find(x => x.id === created1.id);
    return { status: r.status === 200 && s && s.today === 2 && s.waiting === 2 && s.ready === 0 && row && row.loyalty && row.loyalty.first_name === 'سارة' && row.loyalty.stamps_count === 2 && row.loyalty.can_stamp === true ? 200 : 'FAIL', body: r.body };
  });
  await test('ولاء · ختم يدوي للطلب الثاني + منع التكرار', 200, async () => {
    const r1 = await call('POST', `/api/merchant/queue/orders/${created2.id}/loyalty`, { auth: MERCH_COOKIE, body: {} });
    const stamps = db.stamps.filter(s => s.idempotency_key === MERCH_ID + ':queue-loyalty-' + created2.id);
    const r2 = await call('POST', `/api/merchant/queue/orders/${created2.id}/loyalty`, { auth: MERCH_COOKIE, body: {} });
    const after = db.stamps.filter(s => s.idempotency_key === MERCH_ID + ':queue-loyalty-' + created2.id);
    const listed = await call('GET', '/api/merchant/queue', { auth: MERCH_COOKIE });
    const row = listed.data && (listed.data.rows || []).find(x => x.id === created2.id);
    const ok = r1.status === 200 && r1.data.ok === true && stamps.length === 1 && stamps[0].source === 'pos' && r2.status === 200 && r2.data.duplicate === true && after.length === 1 && row && row.loyalty_stamp && row.loyalty_stamp.id === stamps[0].id;
    return { status: ok ? 200 : 'FAIL', body: JSON.stringify({ first: r1.body, second: r2.body, stamps: stamps.length, after: after.length, listed: row && row.loyalty_stamp }) };
  });
  await test('قائمة · طلب أمس لا يظهر في لوحة اليوم', 200, async () => {
    db.service_orders.push({ id: crypto.randomUUID(), merchant_id: MERCH_ID, num: 999, order_day: '2000-01-01', label: 'طلب قديم', status: 'new', created_at: '2000-01-01T10:00:00.000Z', expires_at: '2099-01-01T00:00:00.000Z' });
    const r = await call('GET', '/api/merchant/queue', { auth: MERCH_COOKIE });
    const rows = r.data && r.data.rows;
    const ok = r.status === 200 && rows.length === 2 && rows.every(x => x.order_day === r.data.day) && !rows.some(x => x.num === 999) && r.data.stats.today === 2;
    db.service_orders = db.service_orders.filter(x => x.num !== 999);
    return { status: ok ? 200 : 'FAIL', body: r.body };
  });
  await test('عام · توكن غير صالح', 404, () => call('GET', '/api/public/order/' + 'a'.repeat(32)));
  await test('عام · لا يتسرب الاسم/الجوال/الطلبية', 200, async () => {
    const r = await call('GET', '/api/public/order/' + token1);
    const txt = JSON.stringify(r.data);
    const leak = txt.includes('سارة') || txt.includes('0555555555') || txt.includes('966555555555') || txt.includes('كنافة');
    return { status: r.status === 200 && !leak && r.data.order.num === 1 && r.data.merchant.name === 'كافيه الموج' ? 200 : 'FAIL', body: r.body };
  });
  await test('انتقال غير قانوني new→delivered', 409, () => call('POST', `/api/merchant/queue/orders/${created1.id}/status`, { auth: MERCH_COOKIE, body: { status: 'delivered' } }));
  await test('new→preparing', 200, async () => {
    const r = await call('POST', `/api/merchant/queue/orders/${created1.id}/status`, { auth: MERCH_COOKIE, body: { status: 'preparing' } });
    return { status: r.status === 200 && r.data.order.status === 'preparing' ? 200 : 'FAIL', body: r.body };
  });
  await test('preparing→ready + ready_at', 200, async () => {
    const r = await call('POST', `/api/merchant/queue/orders/${created1.id}/status`, { auth: MERCH_COOKIE, body: { status: 'ready' } });
    return { status: r.status === 200 && r.data.order.status === 'ready' && !!r.data.order.ready_at ? 200 : 'FAIL', body: r.body };
  });
  await test('عام · الحالة جاهز', 200, async () => {
    const r = await call('GET', '/api/public/order/' + token1);
    return { status: r.status === 200 && r.data.order.status === 'ready' && r.data.poll_seconds === 4 && r.data.loyalty_linked === true ? 200 : 'FAIL', body: r.body };
  });
  await test('رنين · إعدادات Web Push العامة', 200, async () => {
    const r = await call('GET', '/api/public/order/' + token1 + '/push/config');
    return { status: r.status === 200 && r.data.enabled === false && !r.data.public_key ? 200 : 'FAIL', body: r.body };
  });
  await test('رنين · اشتراك غير صالح', 400, () => call('POST', '/api/public/order/' + token1 + '/push/subscribe', { body: { subscription: { endpoint: 'http://evil', keys: {} } } }));
  await test('رنين · تفعيل جهاز الطلب بلا حساب ولاء', 200, async () => {
    const sub = { endpoint: 'https://push.example/order-device-1', keys: { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) } };
    const r = await call('POST', '/api/public/order/' + token1 + '/push/subscribe', { body: { subscription: sub, lang: 'ar' } });
    const row = db.push_subscriptions.find(x => x.endpoint === sub.endpoint);
    const ok = r.status === 200 && r.data.ok === true && row && row.order_id === created1.id && row.order_only === true && row.active === true && !row.token_hash;
    return { status: ok ? 200 : 'FAIL', body: r.body };
  });
  await test('رنين · اللوحة تعرض تفعيل الجهاز فعلاً', 200, async () => {
    const r = await call('GET', '/api/merchant/queue', { auth: MERCH_COOKIE });
    const row = r.data && (r.data.rows || []).find(x => x.id === created1.id);
    return { status: r.status === 200 && row && row.push_ready === true ? 200 : 'FAIL', body: r.body };
  });
  await test('رنين · الاشتراك يحتاج CSRF', 403, async () => {
    const sub = { endpoint: 'https://push.example/order-device-2', keys: { p256dh: 'C'.repeat(87), auth: 'D'.repeat(22) } };
    const r = await call('POST', '/api/public/order/' + token1 + '/push/subscribe', { body: { subscription: sub }, noCsrf: true });
    return { status: r.status, body: r.body };
  });
  await test('عام · إعادة الرنين', 200, async () => {
    const r = await call('POST', '/api/public/order/' + token1 + '/notify', { body: {} });
    return { status: r.status === 200 && r.data.ok === true ? 200 : 'FAIL', body: r.body };
  });
  await test('عام · POST تسليم بلا ترويسة CSRF', 403, async () => {
    const r = await realFetch(HOST + '/api/public/order/' + token1 + '/delivered', { method: 'POST', headers: { Origin: HOST, 'Content-Type': 'application/json' }, body: '{}' });
    return { status: r.status, body: await r.text() };
  });
  await test('عام · تأكيد الاستلام + رابط التقييم + ختم الولاء', 200, async () => {
    const r = await call('POST', '/api/public/order/' + token1 + '/delivered', { body: {} });
    const stamp = db.stamps.find(s => s.idempotency_key === MERCH_ID + ':queue-loyalty-' + created1.id);
    const again = await call('GET', '/api/public/order/' + token1);
    const ok = r.status === 200 && r.data.done === true && r.data.review_url.includes('g.page') && r.data.loyalty_awarded === true && stamp && stamp.source === 'pos' && again.status === 200 && again.data.loyalty_awarded === true;
    return { status: ok ? 200 : 'FAIL', body: JSON.stringify({ resp: r.body, stamp: stamp && stamp.id, refresh: again.body }) };
  });
  await test('عام · مهلة السماح تعرض «بالعافية»', 200, async () => {
    const r = await call('GET', '/api/public/order/' + token1);
    return { status: r.status === 200 && r.data.done === true ? 200 : 'FAIL', body: r.body };
  });
  await test('عام · بعد المهلة يُقفل الرابط 410 + token_hash=NULL', 410, async () => {
    db.service_orders.find(o => o.id === created1.id).delivered_at = new Date(Date.now() - 20 * 60000).toISOString();
    const r = await call('GET', '/api/public/order/' + token1);
    const row = db.service_orders.find(o => o.id === created1.id);
    return { status: r.status === 410 && row.token_hash === null ? 410 : 'FAIL', body: r.body };
  });
  await test('إعادة إصدار · القديم يموت والجديد يعمل', 200, async () => {
    const r = await call('POST', `/api/merchant/queue/orders/${created2.id}/reissue`, { auth: MERCH_COOKIE, body: {} });
    token3 = r.data && r.data.token;
    const old = await call('GET', '/api/public/order/' + token2);
    const neu = await call('GET', '/api/public/order/' + token3);
    return { status: r.status === 200 && token3 !== token2 && old.status === 404 && neu.status === 200 ? 200 : 'FAIL', body: `old=${old.status} new=${neu.status}` };
  });
  await test('إلغاء · transitioning + سبب', 200, async () => {
    const r = await call('POST', `/api/merchant/queue/orders/${created2.id}/status`, { auth: MERCH_COOKIE, body: { status: 'cancelled', reason: 'طلب مكرر' } });
    return { status: r.status === 200 && r.data.order.status === 'cancelled' && r.data.order.cancel_reason === 'طلب مكرر' ? 200 : 'FAIL', body: r.body };
  });
  await test('إلغاء · لا يمكن التسليم بعده', 409, () => call('POST', `/api/merchant/queue/orders/${created2.id}/status`, { auth: MERCH_COOKIE, body: { status: 'delivered' } }));
  await test('كاشير · يرى اللوحة وينشئ', 201, async () => {
    const list = await call('GET', '/api/staff/queue', { auth: STAFF_COOKIE, portal: 'staff' });
    const lk = await call('GET', '/api/staff/queue/customer?phone=' + encodeURIComponent('0555555555'), { auth: STAFF_COOKIE, portal: 'staff' });
    const r = await call('POST', '/api/staff/queue/orders', { auth: STAFF_COOKIE, portal: 'staff', body: { label: 'كيك', phone: '0555555555', client_ref: crypto.randomUUID() } });
    staffToken = r.data && r.data.token;
    return { status: list.status === 200 && lk.status === 200 && lk.data.found === true && r.status === 201 && r.data.order.num === 3 && r.data.loyalty && r.data.loyalty.id === CUST_ID ? 201 : 'FAIL', body: list.body.slice(0, 80) + ' ' + r.body };
  });
  await test('كاشير · لا يصل لمسارات التاجر', 401, () => call('GET', '/api/merchant/queue', { auth: STAFF_COOKIE }));
  await test('كاشير · لا يحفظ إعدادات QR (للتاجر فقط)', 404, () => call('PUT', '/api/staff/queue/settings', { auth: STAFF_COOKIE, portal: 'staff', body: { settings: { size: 12 } } }));
  await test('كاشير · new→ready', 200, async () => {
    const third = db.service_orders.find(o => o.num === 3);
    const r = await call('POST', `/api/staff/queue/orders/${third.id}/status`, { auth: STAFF_COOKIE, portal: 'staff', body: { status: 'ready' } });
    return { status: r.status === 200 && r.data.order.status === 'ready' ? 200 : 'FAIL', body: r.body };
  });
  await test('كاشير · ختم ولاء من الطلب', 200, async () => {
    const third = db.service_orders.find(o => o.num === 3);
    const r = await call('POST', `/api/staff/queue/orders/${third.id}/loyalty`, { auth: STAFF_COOKIE, portal: 'staff', body: {} });
    const stamp = db.stamps.find(s => s.idempotency_key === MERCH_ID + ':queue-loyalty-' + third.id);
    return { status: r.status === 200 && r.data.ok === true && stamp && stamp.source === 'pos' ? 200 : 'FAIL', body: r.body };
  });
  await test('كاشير · إعادة رنين', 200, async () => {
    const third = db.service_orders.find(o => o.num === 3);
    const r = await call('POST', `/api/staff/queue/orders/${third.id}/notify`, { auth: STAFF_COOKIE, portal: 'staff', body: {} });
    return { status: r.status === 200 && r.data.ok === true ? 200 : 'FAIL', body: r.body };
  });
  await test('تزامن · client_ref واحد = طلب واحد', 200, async () => {
    const ref = crypto.randomUUID();
    const body = { label: 'سبريسو', client_ref: ref };
    const rs = await Promise.all([
      call('POST', '/api/merchant/queue/orders', { auth: MERCH_COOKIE, body }),
      call('POST', '/api/merchant/queue/orders', { auth: MERCH_COOKIE, body })
    ]);
    const rows = db.service_orders.filter(o => o.client_ref === ref);
    const codes = rs.map(r => r.status).sort().join(',');
    return { status: rows.length === 1 && codes === '200,201' ? 200 : 'FAIL', body: `codes=${codes} rows=${rows.length} :: ${rs.map(r => r.body.slice(0,90)).join(' | ')}` };
  });
  let invoiceOrder = null, invoiceToken = null;
  await test('باركود · فاتورة جديدة بلا صنف تُضاف للقائمة', 201, async () => {
    const r = await call('POST', '/api/staff/queue/orders', { auth: STAFF_COOKIE, portal: 'staff', body: { invoice_number: ' inv-٠٠٤٢ ', scan: true, client_ref: crypto.randomUUID() } });
    invoiceOrder = r.data && r.data.order;
    invoiceToken = r.data && r.data.token;
    const ok = r.status === 201 && r.data.created === true && invoiceOrder && invoiceOrder.invoice_number === 'INV-0042' && invoiceOrder.display_num === 'INV-0042' && invoiceOrder.label === 'فاتورة INV-0042' && /^[a-f0-9]{32}$/.test(invoiceToken || '');
    return { status: ok ? 201 : 'FAIL', body: r.body };
  });
  await test('باركود · مسح الفاتورة نفسها يعرضها ولا يكررها', 200, async () => {
    const before = db.service_orders.length;
    const r = await call('POST', '/api/staff/queue/orders', { auth: STAFF_COOKIE, portal: 'staff', body: { invoice_number: 'INV-0042', scan: true, client_ref: crypto.randomUUID() } });
    const after = db.service_orders.length;
    return { status: r.status === 200 && r.data.found === true && r.data.order.id === invoiceOrder.id && before === after ? 200 : 'FAIL', body: `before=${before} after=${after} ${r.body}` };
  });
  await test('باركود · الإدخال اليدوي لا يسمح بتكرار الفاتورة', 409, async () => {
    const r = await call('POST', '/api/merchant/queue/orders', { auth: MERCH_COOKIE, body: { invoice_number: 'INV-0042', label: 'طلب مكرر', client_ref: crypto.randomUUID() } });
    return { status: r.status === 409 && r.data.order && r.data.order.id === invoiceOrder.id ? 409 : 'FAIL', body: r.body };
  });
  await test('باركود · رقم أطول من 64 خانة مرفوض', 400, async () => {
    const r = await call('POST', '/api/staff/queue/orders', { auth: STAFF_COOKIE, portal: 'staff', body: { invoice_number: 'A'.repeat(65), scan: true, client_ref: crypto.randomUUID() } });
    return { status: r.status, body: r.body };
  });
  await test('باركود · صفحة الزبون تعرض رقم الفاتورة', 200, async () => {
    const r = await call('GET', '/api/public/order/' + invoiceToken);
    return { status: r.status === 200 && r.data.order.display_num === 'INV-0042' && r.data.order.invoice_number === 'INV-0042' ? 200 : 'FAIL', body: r.body };
  });
  await test('باقة seed · 403', 403, () => call('GET', '/api/merchant/queue', { auth: SEED_COOKIE }));
  await test('انتهاء TTL · 410 + قفل كسول', 410, async () => {
    const third = db.service_orders.find(o => o.num === 3);
    third.expires_at = new Date(Date.now() - 1000).toISOString();
    const r = await call('GET', '/api/public/order/' + staffToken);
    return { status: r.status === 410 && db.service_orders.find(o => o.id === third.id).token_hash === null ? 410 : 'FAIL', body: r.body };
  });
  await test('كرون · احتفاظ 90 يوماً + إقفال المنتهي', 200, async () => {
    const old = db.service_orders.find(o => o.num === 2);
    old.created_at = new Date(Date.now() - 100 * 864e5).toISOString();
    old.status = 'cancelled'; old.cancelled_at = new Date(Date.now() - 100 * 864e5).toISOString();
    const r = await call('GET', '/api/cron/daily', { headers: { Authorization: 'Bearer cron-test-secret' } });
    const exists = db.service_orders.some(o => o.id === old.id);
    return { status: r.status === 200 && !exists ? 200 : 'FAIL', body: r.body };
  });
  await test('صفحة · /o/<token> تقدم order.html', 200, async () => {
    const r = await call('GET', '/o/' + 'a'.repeat(32));
    return { status: r.status === 200 && String(r.body).includes('طلبك') ? 200 : 'FAIL', body: String(r.body).slice(0, 80) };
  });

  const pass = results.filter(r => r.ok).length;
  console.log('\n' + '='.repeat(90));
  for (const r of results) {
    console.log(`${r.ok ? '✅' : '❌'} ${String(r.got).padEnd(5)} (متوقع ${String(r.expect).padEnd(11)}) ${r.name}`);
    if (!r.ok) console.log(`      ↳ ${r.body}`);
  }
  console.log('='.repeat(90));
  console.log(`النتيجة: ${pass}/${results.length} ناجح · استعلامات القاعدة الوهمية: ${sbHits.length}`);
  srv.close();
  process.exit(pass === results.length ? 0 : 1);
})();
