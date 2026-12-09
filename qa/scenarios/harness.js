'use strict';
/* ═══════════════════════════════════════════════════════════════════════════════
   محرّك السيناريوهات — يشغّل الخادم الحقيقي (server.js) على قاعدة وهمية دقيقة،
   وينفّذ سيناريوهات لها بداية ووسط ونهاية، لا استدعاءات متفرقة.

   كل خطوة تُسجَّل بـ: من قام بها · ماذا طلب · ماذا عاد · وماذا تغيّر في البيانات.
   ═══════════════════════════════════════════════════════════════════════════════ */

const http = require('http');
const crypto = require('crypto');
const { createFakeDb } = require('./fake-db.js');

const SECRET = 'scenario-secret-local';
const PORT = Number(process.env.SCENARIO_PORT || 8899);
const HOST = `http://127.0.0.1:${PORT}`;

/* ── معرّفات ثابتة ── */
const ID = {
  prov: 'aaaaaaaa-1111-4111-8111-111111111111',
  merch: 'bbbbbbbb-2222-4222-8222-222222222222',
  merch2: 'bbbbbbbb-9999-4999-8999-999999999999',
  branch: 'cccccccc-3333-4333-8333-333333333333',
  program: 'eeeeeeee-5555-4555-8555-555555555555',
  cust1: 'c1111111-1111-4111-8111-111111111111',
  cust2: 'c2222222-2222-4222-8222-222222222222',
  custDormant: 'c3333333-3333-4333-8333-333333333333',
  card1: 'ddd11111-1111-4111-8111-111111111111',
  card2: 'ddd22222-2222-4222-8222-222222222222',
  cardDormant: 'ddd33333-3333-4333-8333-333333333333',
  merchAcc: 'f0000000-1111-4111-8111-111111111111',
  staffAcc: 'f0000000-2222-4222-8222-222222222222',
  days: n => new Date(Date.now() - n * 864e5).toISOString(),
};

function seedSchema() {
  const now = new Date().toISOString();
  return {
    portal_accounts: [
      { id: ID.prov, role: 'provider', active: true, session_version: 0, label: 'مزوّد', merchant_id: null, email: 'admin@imprint-cr.sa' },
      { id: ID.merchAcc, role: 'merchant', active: true, session_version: 0, label: 'مالك المتجر', merchant_id: ID.merch, email: 'owner@mawj.sa' },
      { id: ID.staffAcc, role: 'staff', active: true, session_version: 0, label: 'كاشير', merchant_id: ID.merch, email: null },
    ],
    merchants: [
      { id: ID.merch, name: 'كافيه الموج', plan: 'ibdaa', status: 'active', archived_at: null, category: 'cafe',
        created_at: ID.days(120), subscription_ends_at: ID.days(-200), subscription_started_at: ID.days(120),
        trial_ends_at: ID.days(-200), phone: '0555555555', city: 'الدمام', weekly_report_enabled: true },
      { id: ID.merch2, name: 'مخبز نجد', plan: 'seed', status: 'trial', archived_at: null, category: null,
        created_at: ID.days(10), trial_ends_at: ID.days(-20), phone: '0566666666', city: 'الرياض' },
    ],
    branches: [{ id: ID.branch, merchant_id: ID.merch, name: 'الفرع الرئيسي', city: 'الدمام',
      join_slug: 'al-mawj-main', active: true, created_at: ID.days(120), radius_m: 120, lat: 26.42, lng: 50.09 }],
    loyalty_programs: [{ id: ID.program, merchant_id: ID.merch, name: 'كرت البصمة', stamps_required: 8,
      reward_text: 'قهوة مجانية', created_at: ID.days(120) }],
    customers: [
      { id: ID.cust1, merchant_id: ID.merch, first_name: 'سعود', phone: '966501111111', email: null,
        created_at: ID.days(60), last_visit_at: ID.days(1), status: 'active', source: 'qr', origin_branch_id: ID.branch },
      { id: ID.cust2, merchant_id: ID.merch, first_name: 'نورة', phone: '966502222222', email: 'noura@example.com',
        created_at: ID.days(40), last_visit_at: ID.days(2), status: 'active', source: 'link', origin_branch_id: ID.branch },
      { id: ID.custDormant, merchant_id: ID.merch, first_name: 'خالد', phone: '966503333333', email: null,
        created_at: ID.days(100), last_visit_at: ID.days(75), status: 'active', source: 'manual', origin_branch_id: ID.branch },
    ],
    wallet_cards: [
      { id: ID.card1, merchant_id: ID.merch, program_id: ID.program, customer_id: ID.cust1, stamps_count: 6,
        lifetime_stamps: 14, tier: 'gold', status: 'active', created_at: ID.days(60), updated_at: now },
      { id: ID.card2, merchant_id: ID.merch, program_id: ID.program, customer_id: ID.cust2, stamps_count: 2,
        lifetime_stamps: 2, tier: 'silver', status: 'active', created_at: ID.days(40), updated_at: now },
      { id: ID.cardDormant, merchant_id: ID.merch, program_id: ID.program, customer_id: ID.custDormant, stamps_count: 3,
        lifetime_stamps: 3, tier: 'silver', status: 'dormant', created_at: ID.days(100), updated_at: ID.days(75) },
    ],
    /* أختام: ٣٠ هذا الشهر مقابل ١٢ الشهر الماضي — لاختبار المقارنة بأرقام حقيقية */
    stamps: [
      ...Array.from({ length: 30 }, (_, i) => ({ id: `s-now-${i}`, merchant_id: ID.merch, card_id: ID.card1,
        branch_id: ID.branch, created_at: ID.days(1 + (i % 20)), source: 'staff', voided_at: null })),
      ...Array.from({ length: 12 }, (_, i) => ({ id: `s-prev-${i}`, merchant_id: ID.merch, card_id: ID.card1,
        branch_id: ID.branch, created_at: ID.days(35 + i), source: 'staff', voided_at: null })),
    ],
    redemptions: [
      { id: 'r1', merchant_id: ID.merch, card_id: ID.card1, branch_id: ID.branch, reward_text: 'قهوة مجانية', created_at: ID.days(3) },
      { id: 'r2', merchant_id: ID.merch, card_id: ID.card2, branch_id: ID.branch, reward_text: 'قهوة مجانية', created_at: ID.days(50) },
    ],
    customer_directory: [
      { id: ID.cust1, merchant_id: ID.merch, first_name: 'سعود', tier: 'Gold', source: 'qr', status: 'active',
        stamps_count: 6, stamps_required: 8, reward_text: 'قهوة مجانية', card_id: ID.card1, card_status: 'active',
        last_visit_at: ID.days(1), lifetime_stamps: 14, created_at: ID.days(60), origin_branch_id: ID.branch },
      { id: ID.cust2, merchant_id: ID.merch, first_name: 'نورة', tier: 'Silver', source: 'link', status: 'active',
        stamps_count: 2, stamps_required: 8, reward_text: 'قهوة مجانية', card_id: ID.card2, card_status: 'active',
        last_visit_at: ID.days(2), lifetime_stamps: 2, created_at: ID.days(40), origin_branch_id: ID.branch },
      { id: ID.custDormant, merchant_id: ID.merch, first_name: 'خالد', tier: 'Silver', source: 'manual', status: 'active',
        stamps_count: 3, stamps_required: 8, reward_text: 'قهوة مجانية', card_id: ID.cardDormant, card_status: 'dormant',
        last_visit_at: ID.days(75), lifetime_stamps: 3, created_at: ID.days(100), origin_branch_id: ID.branch },
    ],
    /* مصفوفة الميزات — يقرأها الخادم من plan_features لا من الشيفرة.
       بلا هذه الصفوف كل ميزة تُغلق بـ403 وتصير السيناريوهات اختبار حراسة لا ميزات.
       سلاسل = كل الميزات (الكاشير يحتاج team_roles). */
    plan_features: ['customers','custom_links','circle_notifications','wallet_passes','basic_reports',
      'campaigns','ai_taste','pos_integrations','advanced_reports','api_access','team_roles',
      'unlimited_branches','custom_card_art','gift_stamps','group_challenges','referrals',
      'rewards_market','weekly_reports'].map(k => ({ id: 'pf-chains-' + k, plan: 'chains', feature_key: k, enabled: true }))
      .concat(['customers','custom_links','wallet_passes','circle_notifications','basic_reports','campaigns']
        .map(k => ({ id: 'pf-ibdaa-' + k, plan: 'ibdaa', feature_key: k, enabled: true })))
      .concat(['customers','custom_links'].map(k => ({ id: 'pf-seed-' + k, plan: 'seed', feature_key: k, enabled: true }))),
    merchant_stats: [{ id: ID.merch, name: 'كافيه الموج', plan: 'ibdaa', status: 'active', created_at: ID.days(120),
      stamps_today: 3, redemptions_today: 1, customers_total: 3, cards_active: 2, branches_total: 1,
      weekly_report_enabled: true, subscription_ends_at: ID.days(-200) },
      { id: ID.merch2, name: 'مخبز نجد', plan: 'seed', status: 'trial', created_at: ID.days(10),
        stamps_today: 0, redemptions_today: 0, customers_total: 0, cards_active: 0, branches_total: 0 }],
    merchant_signups: [], support_tickets: [], ticket_messages: [], ticket_templates: [
      { id: 'tt1', category: 'billing', title_ar: 'مشكلة فوترة', body_ar: 'نموذج فوترة', active: true }],
    payment_requests: [], payment_links: [], paylink_requests: [], deletion_requests: [], card_poster_requests: [],
    discount_codes: [], bank_accounts: [], promo_banners: [], site_promos: [], provider_alerts: [],
    merchant_offers: [], campaigns: [{ id: 'ca111111-1111-4111-8111-111111111111', merchant_id: ID.merch, kind: 'birthday', active: true,
      message_template: 'كل عام وأنت بخير 🎂', created_at: ID.days(100) }],
    campaign_deliveries: [], challenges: [], challenge_members: [], reward_items: [],
    rewards_redemptions: [], reward_redemptions: [], gift_stamps: [], referrals: [], birthday_gifts: [],
    email_sends: [], email_daily: [], daily_reports: [], self_checks: [], audit_log: [], account_events: [],
    analytics_events: [], circle_events: [], push_subscriptions: [], push_log: [], customer_otps: [],
    /* customer_wallet عرض (view) لا جدول — يُبنى من customers×wallet_cards×merchants×programs.
       بذره فارغًا كان يجعل واجهة العميل تبدو فارغة رغم وجود كروت. */
    customer_wallet: [], customer_item_counts: [], pos_connections: [], pos_orders: [], merchant_api_keys: [],
    /* المزوّد منح «سلاسل» ميزة الفريق لهذا التاجر — نفس آلية الحوكمة الحقيقية
       (featuresFor يقرأ التجاوز فوق افتراضي الباقة). */
    merchant_feature_overrides: [{ id: 'ov1', merchant_id: ID.merch, feature_key: 'team_roles',
      mode: 'grant', expires_at: null, created_at: ID.days(30) }],
    plan_features: [], merchant_welcome: [], subscription_reminders: [],
    merchant_reports: [], flash_claims: [], card_links: [], deletion_requests_guard: [],
  };
}

/* بناء عرض customer_wallet من الجداول — يحاكي الـview الحقيقي (migration 0015) */
function buildWalletView(schema) {
  const cust = schema.customers || [], cards = schema.wallet_cards || [];
  const merch = schema.merchants || [], progs = schema.loyalty_programs || [], brs = schema.branches || [];
  return cards.map(w => {
    const c = cust.find(x => x.id === w.customer_id) || {};
    const m = merch.find(x => x.id === w.merchant_id) || {};
    const p = progs.find(x => x.id === w.program_id) || {};
    const b = brs.find(x => x.id === w.origin_branch_id) || {};
    return {
      customer_id: c.id, phone: c.phone, email: c.email, first_name: c.first_name,
      customer_status: c.status, merchant_id: w.merchant_id, merchant_name: m.name,
      merchant_status: m.status, merchant_plan: m.plan, card_id: w.id,
      stamps_count: w.stamps_count, lifetime_stamps: w.lifetime_stamps, tier: w.tier,
      card_status: w.status, origin_branch_id: w.origin_branch_id,
      card_created_at: w.created_at, card_updated_at: w.updated_at,
      program_id: p.id, program_name: p.name, stamps_required: p.stamps_required,
      reward_text: p.reward_text, branch_name: b.name, branch_city: b.city,
    };
  });
}

/* ── بناء الجلسات ── */
const b64u = b => Buffer.from(b).toString('base64url');
const signTok = p => b64u(JSON.stringify(p)) + '.' + crypto.createHmac('sha256', SECRET).update(b64u(JSON.stringify(p))).digest('base64url');
const cookieFor = (role) => {
  const map = {
    provider: { cookie: 'basma_portal_provider', sub: ID.prov, merchant_id: null, label: 'مزوّد' },
    merchant: { cookie: 'basma_portal_merchant', sub: ID.merchAcc, merchant_id: ID.merch, label: 'مالك المتجر' },
    staff: { cookie: 'basma_portal_staff', sub: ID.staffAcc, merchant_id: ID.merch, label: 'كاشير' },
  }[role];
  return map.cookie + '=' + signTok({ sub: map.sub, role, merchant_id: map.merchant_id, label: map.label, v: 0, exp: Date.now() + 3600e3 });
};
const customerCookie = (sub, channel) =>
  'basma_customer=' + signTok({ sub, role: 'customer', channel, exp: Date.now() + 30 * 864e5 });

/* ── التشغيل ── */
async function boot({ schema, port } = {}) {
  const seed = schema || seedSchema();
  seed.customer_wallet = buildWalletView(seed);
  const fake = createFakeDb(seed);
  const realFetch = global.fetch;
  global.fetch = async (url, opts = {}) => {
    const r = fake.fetch(url, opts);
    if (r) return r;
    return realFetch(url, opts);
  };

  process.env.SUPABASE_URL = 'https://fake.supabase.co';
  process.env.SUPABASE_SERVICE_KEY = 'fake-service-key';
  process.env.PORTAL_SECRET = SECRET;
  process.env.HASH_PEPPER = 'scenario-pepper';
  process.env.NODE_ENV = 'test';
  process.env.ALLOW_DEV_OTP = '0';
  process.env.ALLOW_DEV_EMAIL_OTP = '0';
  process.env.CRON_SECRET = 'cron-scenario-secret';
  process.env.SESSION_VERSION_CACHE_MS = '0';
  process.env.ALLOWED_ORIGINS = `http://127.0.0.1:${port || PORT}`;
  delete process.env.SMS_WEBHOOK_URL;

  /* نُعيد تحميل server.js في كل تشغيل حتى لا تتسرّب حالة بين السيناريوهات */
  delete require.cache[require.resolve('../../server.js')];
  const handler = require('../../server.js');

  const srv = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(e => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'unhandled', detail: String(e && e.message) }));
      }
    });
  });
  const listenPort = port || PORT;
  await new Promise(r => srv.listen(listenPort, '127.0.0.1', r));
  const base = `http://127.0.0.1:${listenPort}`;

  /* ── عميل HTTP ── */
  const req = async (method, path, { role, cookie, body, headers = {}, raw } = {}) => {
    const h = { 'X-Basma-Portal': 'provider', Origin: base, Referer: base + '/', ...headers };
    if (role) h.Cookie = cookieFor(role);
    else if (cookie) h.Cookie = cookie;
    if (body !== undefined) { h['Content-Type'] = 'application/json'; h['X-Basma-Client'] = 'portal'; }
    const r = await realFetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = raw ? await r.text() : await r.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, body: json, text, headers: r.headers, setCookie: r.headers.get('set-cookie') };
  };

  return { fake, srv, base, req, close: () => new Promise(r => srv.close(r)), ID, SECRET, signTok };
}

module.exports = { boot, ID, seedSchema, cookieFor, customerCookie, SECRET, HOST };
