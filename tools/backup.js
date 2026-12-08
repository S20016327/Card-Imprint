#!/usr/bin/env node
/**
 * نسخة احتياطية لقاعدة البيانات عبر PostgREST (لا تحتاج منفذ 5432).
 *
 * التشغيل:
 *   SUPABASE_URL=https://xxx.supabase.co \
 *   SUPABASE_SERVICE_KEY=... \
 *   node tools/backup.js            # ينشئ backup-YYYY-MM-DD.json
 *
 * ثم ارفع الملف إلى Google Drive (مجلد «بصمة إبداع — النسخ الاحتياطي»).
 *
 * ملاحظات:
 *  - يقرأ على دفعات 1000 صف لتجنّب حدود الاستجابة.
 *  - يستثني الحقول السرّية من كل صف قبل الكتابة (حزام أمان ثانٍ بعد المُشغّل).
 *  - لا يكتب أي شيء في القاعدة: قراءة فقط.
 */

const fs = require('fs');
const path = require('path');

const URL_BASE = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_KEY || '';

// الحقول التي لا يجوز أن تغادر القاعدة أبدًا.
const SECRET_FIELDS = ['password_hash', 'access_code_hash', 'access_code_hint', 'code_hash', 'hash', 'pepper'];
const PAGE = 1000;

const TABLES = [
  'account_events', 'analytics_events', 'audit_log', 'bank_accounts', 'birthday_gifts',
  'branches', 'campaign_deliveries', 'campaigns', 'card_links', 'card_poster_requests',
  'challenge_members', 'challenges', 'circle_events', 'customer_directory',
  'customer_item_counts', 'customer_otps', 'customer_wallet', 'customers', 'daily_reports',
  'deletion_requests', 'discount_codes', 'email_daily', 'email_sends', 'flash_claims',
  'gift_stamps', 'loyalty_programs', 'merchant_api_keys', 'merchant_feature_overrides',
  'merchant_offers', 'merchant_reports', 'merchant_signups', 'merchant_stats',
  'merchant_welcome', 'merchants', 'paylink_requests', 'payment_links', 'payment_requests',
  'plan_features', 'portal_accounts', 'pos_connections', 'pos_orders', 'promo_banners',
  'provider_alerts', 'push_log', 'push_subscriptions', 'redemptions', 'referrals',
  'reward_items', 'reward_redemptions', 'self_checks', 'site_promos', 'stamps',
  'subscription_reminders', 'support_tickets', 'ticket_messages', 'ticket_templates',
  'wallet_cards',
];

function stripSecrets(row) {
  if (!row || typeof row !== 'object') return row;
  const out = { ...row };
  for (const f of SECRET_FIELDS) if (f in out) out[f] = '[محذوف في النسخة الاحتياطية]';
  return out;
}

async function fetchPage(table, offset, base) {
  const url = `${base}/rest/v1/${table}?select=*&limit=${PAGE}&offset=${offset}`;
  const res = await fetch(url, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Accept-Profile': 'public' },
  });
  if (!res.ok) {
    const body = await res.text();
    // جدول غير موجود أو بلا صلاحية: لا نُسقط النسخة كلها، نسجّل فقط.
    return { ok: false, status: res.status, error: body.slice(0, 200) };
  }
  return { ok: true, rows: await res.json() };
}

async function dumpTable(table, base) {
  const all = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await fetchPage(table, offset, base);
    if (!page.ok) return { table, rows: all, error: `${page.status}: ${page.error}` };
    for (const r of page.rows) all.push(stripSecrets(r));
    if (page.rows.length < PAGE) break;
  }
  return { table, rows: all };
}

async function main() {
  if (!URL_BASE || !KEY) {
    console.error('خطأ: عيّن SUPABASE_URL و SUPABASE_SERVICE_KEY');
    process.exit(1);
  }
  const base = URL_BASE;
  const stamp = new Date().toISOString().slice(0, 10); // YYYY-MM-DD (اسم ASCII)
  const outDir = process.env.BACKUP_DIR || path.join(process.cwd(), 'backups');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `backup-${stamp}.json`);

  const dump = { meta: { project: base, taken_at: new Date().toISOString(), tables: {} } };
  let total = 0, failed = [];

  for (const t of TABLES) {
    const { rows, error } = await dumpTable(t, base);
    dump.meta.tables[t] = { rows: rows.length, error: error || null };
    dump[t] = rows;
    total += rows.length;
    process.stdout.write(`  ${t}: ${rows.length}${error ? ' ⚠ ' + error : ''}\n`);
    if (error) failed.push(t);
  }

  dump.meta.total_rows = total;
  // كتابة متدفقة تُبقي الملف نصًا عربيًا مقروءًا
  fs.writeFileSync(outFile, JSON.stringify(dump, null, 0), 'utf8');
  const size = (fs.statSync(outFile).size / 1048576).toFixed(2);

  console.log(`\n✓ ${outFile}`);
  console.log(`  ${total} صفًا من ${TABLES.length - failed.length}/${TABLES.length} جدولًا · ${size} ميجابايت`);
  if (failed.length) console.log(`  ⚠ جداول فشلت: ${failed.join(', ')}`);
  if (Number(size) > 100) console.log('  ⚠ تجاوز 100 ميجابايت — سيرفضه Google Drive كاملًا؛ ارفع الجداول الكبيرة منفصلة.');
}

if (require.main === module) {
  main().catch((e) => { console.error('فشل:', e.message); process.exit(1); });
}

module.exports = { stripSecrets, dumpTable, TABLES, SECRET_FIELDS };
