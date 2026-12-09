'use strict';
/* ═══════════════════════════════════════════════════════════════════════════════
   قاعدة بيانات وهمية تحاكي PostgREST بدقة أعلى من الحقنة السابقة.

   الفرق الجوهري: الحقنة القديمة كانت تُطبّق فلاتر eq فقط، فكان أي استعلام
   بنافذة زمنية (gte/lt) يعيد كل الصفوف. معنى ذلك أن اختبار D15 «المقارنة
   بالشهر الماضي» كان يمرّ بلا أن يحسب شيئًا — اختبار أخضر يقيس لا شيء.

   ما تُدعمه الآن: eq · neq · gt · gte · lt · lte · like · ilike · in · is ·
   or=(...) · select= · order= · limit= · offset= · Prefer: count=exact
   ═══════════════════════════════════════════════════════════════════════════════ */

const crypto = require('crypto');

function createFakeDb(schema) {
  const db = {};
  const hits = [];
  const writes = [];

  /* كل جدول يبدأ من صفوفه الأولية أو فارغًا */
  for (const [t, rows] of Object.entries(schema || {})) db[t] = rows.map(r => ({ ...r }));

  const splitTop = (s) => {
    const out = []; let depth = 0, cur = '';
    for (const ch of s) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  };
  const parseOr = (raw) => splitTop(raw.slice(1, -1)).map(part => {
    const i = part.indexOf('.');
    return { col: part.slice(0, i), cond: part.slice(i + 1) };
  });

  function cmp(cell, cond) {
    const i = cond.indexOf('.');
    const op = cond.slice(0, i), val = decodeURIComponent(cond.slice(i + 1));
    const cv = cell === null || cell === undefined ? null : String(cell);
    if (op === 'is') return val === 'null' ? cv === null : val === 'true' ? cell === true : cell === false;
    if (cv === null) return false;
    switch (op) {
      case 'eq': return cv === val;
      case 'neq': return cv !== val;
      case 'gt': return cv > val;
      case 'gte': return cv >= val;
      case 'lt': return cv < val;
      case 'lte': return cv <= val;
      case 'like': return new RegExp('^' + val.replace(/%/g, '.*').replace(/_/g, '.') + '$').test(cv);
      case 'ilike': return new RegExp('^' + val.replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i').test(cv);
      case 'in': return splitTop(val.slice(1, -1)).map(x => x.replace(/^"|"$/g, '')).includes(cv);
      default: return true;
    }
  }

  /* القاعدة الحقيقية تُولّد هذه القيم بـdefault — نقليدها هنا حتى لا يمرّ
     كود يعتمد على undefined ثم يفشل في الإنتاج. اكتُشفت هذه الفجوة لأن
     رقم المرجع REG- خرج فارغًا في السيناريو بينما هو موجود في الإنتاج. */
  const DEFAULTS = {
    merchant_signups: () => ({ ref: 'REG-' + crypto.randomBytes(4).toString('hex').toUpperCase() }),
    payment_requests: () => ({ ref: 'PAY-' + crypto.randomBytes(4).toString('hex').toUpperCase() }),
    support_tickets: () => ({ ref: 'TCK-' + crypto.randomBytes(4).toString('hex').toUpperCase() }),
  };
  const SYSTEM_COLS = {
    support_tickets: { status: 'open', created_at: new Date().toISOString(), last_message_at: new Date().toISOString() },
    merchant_signups: { status: 'pending' },
  };

  /* مُشغّلات القاعدة الحقيقية: إدراج ختم يزيد عدّاد الكرت، وإدراج استبدال يصفّره.
     بلا محاكاتها يبدو الختم «ناجحًا» بينما العدّاد ثابت — أي اختبار أجوف. */
  function runTriggers(table, made) {
    const bump = (cardId, dStamps) => {
      for (const c of db.wallet_cards || []) {
        if (c.id !== cardId) continue;
        c.stamps_count = Math.max(0, Number(c.stamps_count || 0) + dStamps);
        if (dStamps > 0) c.lifetime_stamps = Number(c.lifetime_stamps || 0) + dStamps;
        c.updated_at = new Date().toISOString();
      }
      /* customer_directory عرض (view) — نُحدّثه معها حتى تبقى القراءات متسقة */
      for (const d of db.customer_directory || []) {
        if (d.card_id !== cardId) continue;
        d.stamps_count = Math.max(0, Number(d.stamps_count || 0) + dStamps);
        if (dStamps > 0) { d.lifetime_stamps = Number(d.lifetime_stamps || 0) + dStamps; d.last_visit_at = new Date().toISOString(); }
      }
    };
    if (table === 'stamps') for (const r of made) bump(r.card_id, 1);
    if (table === 'redemptions') for (const r of made) {
      const prog = (db.loyalty_programs || []).find(p => p.id === (db.wallet_cards || []).find(c => c.id === r.card_id)?.program_id);
      bump(r.card_id, -(Number(prog && prog.stamps_required) || 8));
    }
  }

  function insert(table, arr) {
    const made = arr.map(x => ({ id: x.id || crypto.randomUUID(), created_at: x.created_at || new Date().toISOString(),
      ...(SYSTEM_COLS[table] || {}), ...(DEFAULTS[table] ? DEFAULTS[table]() : {}), ...x }));
    db[table] = (db[table] || []).concat(made);
    runTriggers(table, made);
    writes.push({ table, n: made.length, at: new Date().toISOString() });
    return made;
  }

  function handle(url, opts = {}) {
    const u = new URL(String(url));
    if (!u.hostname.endsWith('.supabase.co')) return null;
    const m = u.pathname.match(/\/rest\/v1\/(.*)$/);
    if (!m) return null;
    const pathname = m[1];
    const table = pathname.split('/')[0].split('?')[0];
    const q = u.searchParams;
    const method = (opts.method || 'GET').toUpperCase();
    hits.push(method + ' ' + pathname.slice(0, 70));

    /* الصرامة: جدول غير موجود = 404 كما يفعل PostgREST الحقيقي.
       هذا ما كشف خطأ «cards» سابقًا. */
    if (pathname.startsWith('rpc/')) {
      const J = (v) => new Response(JSON.stringify(v), { status: 200, headers: { 'Content-Type': 'application/json' } });
      const fn = pathname.slice(4);
      if (fn === 'bump_otp_throttle') return J(true);
      return J(null);
    }
    if (!Object.prototype.hasOwnProperty.call(db, table)) {
      return new Response(JSON.stringify({ code: '42P01', message: `relation "public.${table}" does not exist` }),
        { status: 404, headers: { 'Content-Type': 'application/json' } });
    }

    /* جدول مفرد (Accept: application/vnd.pgrst.object) — يُستخدم حيث يتوقع كود الصف الواحد */
    let rows = db[table].slice();

    /* id=eq.x في المسار (PATCH/DELETE) */
    const idFilter = pathname.includes('?') ? q.get('id') : null;

    for (const [k, v] of q.entries()) {
      if (k === 'select' || k === 'order' || k === 'limit' || k === 'offset' || k === 'or' || k === 'on_conflict') continue;
      rows = rows.filter(r => cmp(r[k], v));
    }
    if (q.get('or')) {
      const conds = parseOr(q.get('or'));
      rows = rows.filter(r => conds.some(c => cmp(r[c.col], c.cond)));
    }
    if (q.get('order')) {
      const [col, dirRaw] = q.get('order').split('.');
      const dir = /desc/i.test(dirRaw || '') ? -1 : 1;
      rows.sort((a, b) => {
        const x = a[col], y = b[col];
        if (x === y) return 0;
        if (x === null || x === undefined) return 1;
        if (y === null || y === undefined) return -1;
        return (String(x) > String(y) ? 1 : -1) * dir;
      });
    }
    if (q.get('offset')) rows = rows.slice(Number(q.get('offset')));
    if (q.get('limit')) rows = rows.slice(0, Number(q.get('limit')));

    const prefer = String(opts.headers && (opts.headers.Prefer || opts.headers.prefer) || '');
    const wantCount = /count=(exact|planned)/.test(prefer);

    const project = (r) => {
      const sel = q.get('select');
      if (!sel || sel === '*') return r;
      const cols = sel.split(',').map(c => c.trim().split(':').pop());
      const out = {};
      for (const c of cols) if (c in r) out[c] = r[c];
      return out;
    };

    /* 204 لا يقبل جسمًا — Response في Node يرفض ذلك صراحةً (كان 500 كاذبًا) */
    const json = (body, status, extra = {}) => new Response(status === 204 ? null : JSON.stringify(body), {
      status, headers: status === 204 ? {} : { 'Content-Type': 'application/json', ...extra },
    });

    if (method === 'POST') {
      let body = []; try { body = JSON.parse(opts.body || '{}'); } catch { body = {}; }
      const arr = Array.isArray(body) ? body : [body];
      const made = insert(table, arr);
      const rep = prefer.includes('return=representation');
      return json(rep ? made.map(project) : null, 201, wantCount ? { 'Content-Range': `0-0/${made.length}` } : {});
    }
    if (method === 'PATCH') {
      let body = {}; try { body = JSON.parse(opts.body || '{}'); } catch {}
      const touched = [];
      for (const r of db[table]) {
        const hit = rows.includes(r);
        if (hit) { Object.assign(r, body); touched.push(r); }
      }
      writes.push({ table, n: touched.length, op: 'PATCH', at: new Date().toISOString() });
      const rep = prefer.includes('return=representation');
      return json(rep ? touched.map(project) : null, rep ? 200 : 204);
    }
    if (method === 'DELETE') {
      const kill = new Set(rows.map(r => r.id));
      db[table] = db[table].filter(r => !kill.has(r.id));
      writes.push({ table, n: kill.size, op: 'DELETE', at: new Date().toISOString() });
      return json(null, 204);
    }
    return json(rows.map(project), 200, wantCount ? { 'Content-Range': `0-${Math.max(0, rows.length - 1)}/${rows.length}` } : {});
  }

  return {
    db, hits, writes,
    fetch: (url, opts) => {
      const r = handle(url, opts);
      return r || null;
    },
    count: (t) => (db[t] || []).length,
    rowsOf: (t) => db[t] || [],
    reset() { hits.length = 0; writes.length = 0; },
  };
}

module.exports = { createFakeDb };
