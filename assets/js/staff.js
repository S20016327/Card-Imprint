'use strict';
/* شاشة الكاشير — تشغيلية فقط: بحث + ختم + استبدال. لا إعدادات ولا تصدير ولا إدارة. */
let STAFF = null, SEL = null;
/* أيقونة الختم تتبع فئة نشاط المتجر (v49) — ☕ افتراضًا عند غياب الفئة */
const stIcon = () => (window.BasmaCategories && STAFF && STAFF.merchant && window.BasmaCategories.icon(STAFF.merchant.category)) || '☕';
async function init() {
  await requireAuth('staff');
  STAFF = await api('/api/staff/me'); /* يجلب اسم المتجر + تسمية الموظف (auth/me لا يعيد المتجر للكاشير) */
  applyLang(); bindLang(); bindMenu(); bindLogout(); bindTheme();
  $('#stMerchant').textContent = STAFF.merchant ? STAFF.merchant.name : '—';
  $('#stLabel').textContent = STAFF.label || t('staff.badge');
  $('#stSearch').addEventListener('input', debounce(doSearch, 300));
  $('#stBgRedeem')?.addEventListener('click', async () => {
    const code = ($('#stBgCode').value || '').trim();
    if (!code) { toast(t('bg.enterCode'), 'warn'); return; }
    try { await api('/api/staff/birthday-gifts/redeem', { method: 'POST', body: { code } }); toast(t('bg.redeemed'), 'ok'); $('#stBgCode').value = ''; }
    catch (e) { toast(e.message, 'bad'); }
  });
  await loadToday();
}
function bindTheme() {
  const btn = $('#themeBtn'); if (!btn) return;
  const apply = th => { document.documentElement.setAttribute('data-theme', th); btn.textContent = th === 'dark' ? '☀️' : '🌙'; btn.title = th === 'dark' ? t('theme.toLight') : t('theme.toDark'); };
  let cur = 'light'; try { cur = localStorage.getItem('basma_theme') || 'light'; } catch (e) {}
  apply(cur);
  btn.addEventListener('click', () => { cur = cur === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('basma_theme', cur); } catch (e) {} apply(cur); });
}
function onLangChange() { $('#stLabel').textContent = STAFF.label || t('staff.badge'); loadToday(); if (SEL) renderSel(); const q = $('#stSearch').value.trim(); if (q) doSearch(); }
async function loadToday() { try { const r = await api('/api/staff/overview'); $('#stToday').textContent = t('staff.today', { n: num(r.stats.stamps_today) }); const a = $('#stStamps'), b = $('#stRedeems'); if (a) a.textContent = num(r.stats.stamps_today); if (b) b.textContent = num(r.stats.redemptions_today); } catch (e) {} }
async function doSearch() {
  const q = $('#stSearch').value.trim(); const box = $('#stResults');
  if (!q) { box.innerHTML = ''; return; }
  const r = await api('/api/staff/customers?search=' + encodeURIComponent(q));
  box.innerHTML = (r.rows || []).map(x => `<button class="staff-row" data-id="${x.id}"><span class="avatar">${initials(x.first_name)}</span><span class="nm">${esc(x.first_name)}</span>${tierBadge(x.tier)}<span class="mono cnt">${num(x.stamps_count)}/${num(x.stamps_required)}</span></button>`).join('') || `<div class="empty">${t('staff.none')}</div>`;
  $$('.staff-row').forEach(b => b.addEventListener('click', () => selectCustomer(r.rows.find(x => x.id === b.dataset.id))));
}
function selectCustomer(x) { SEL = x; $('#stResults').innerHTML = ''; $('#stSearch').value = ''; renderSel(); }
function renderSel() {
  const x = SEL; if (!x) { $('#stCustomer').innerHTML = ''; return; }
  const can = x.stamps_count >= x.stamps_required && x.card_status === 'active';
  $('#stCustomer').innerHTML = `<div class="card staff-card">
    <div class="bd">
      <div class="staff-cust-hd"><span class="avatar big">${initials(x.first_name)}</span><div class="who"><div class="n">${esc(x.first_name)}</div><div class="badges">${tierBadge(x.tier)} ${statusBadge(x.status)}</div></div><button class="iconbtn" id="stClear" title="${t('action.close')}">✕</button></div>
      <div class="staff-progress">${progress(x)}</div>
      <div class="reward">${esc(x.reward_text || '')}</div>
      <div class="staff-actions">
        <button class="btn staff-big" id="stStamp">${t('staff.stamp').replace('☕', stIcon())}</button>
        <button class="btn gold staff-big" id="stRedeem" ${can ? '' : 'disabled'}>${t('staff.redeem')}</button>
      </div>
      <div class="st-log" id="stStampLog" style="margin-top:14px"><h4>🧾 ${t('staff.todayLog')}</h4><div id="stLogBody"><div class="st-empty">…</div></div></div>
    </div></div>`;
  $('#stClear').addEventListener('click', () => { SEL = null; renderSel(); });
  $('#stStamp').addEventListener('click', () => act('stamps'));
  $('#stRedeem').addEventListener('click', () => act('redemptions'));
  loadStaffStamps(x.id);
}
/* أختام اليوم فقط — الكاشير يصحّح خطأه في نفس اليوم؛ الأقدم من صلاحية صاحب المتجر */
async function loadStaffStamps(cid) {
  const box = $('#stLogBody'); if (!box) return;
  try {
    const r = await api('/api/staff/customers/' + cid + '/stamps');
    const today = new Date().toDateString();
    const rows = (r.rows || []).filter(x => !x.voided_at && new Date(x.created_at).toDateString() === today);
    if (!rows.length) { box.innerHTML = `<div class="st-empty">${t('staff.noToday')}</div>`; return; }
    box.innerHTML = rows.map(x => `<div class="st-row">
      <span class="ic">${stIcon()}</span>
      <span class="tx"><b>${t('pf.stampAt')}</b> <small>${fmtDateTime(x.created_at)} · ${esc(sourceLabel(x.source))}</small></span>
      <button class="btn xs danger" data-svoid="${x.id}">${t('staff.undo')}</button>
    </div>`).join('');
    box.querySelectorAll('[data-svoid]').forEach(b => b.addEventListener('click', () => voidStaffStamp(b.dataset.svoid)));
  } catch (e) { box.innerHTML = `<div class="st-empty">${esc(e.message)}</div>`; }
}
async function voidStaffStamp(stampId) {
  const r = await confirmDialog({
    title: t('staff.undoTitle'), body: t('staff.undoBody'),
    warn: `${SEL.first_name} · ${SEL.stamps_count}/${SEL.stamps_required}`,
    reasonLabel: t('pf.voidReason'), reasonPh: t('pf.voidReasonPh'),
    okLabel: t('staff.undoConfirm'), danger: true
  });
  if (!r.ok) return;
  try {
    const out = await api('/api/staff/stamps/' + stampId + '/void', { method: 'POST', body: { reason: r.reason } });
    if (out.customer) SEL = out.customer;
    toast(t('staff.undoDone'), 'ok'); renderSel(); loadToday();
  } catch (e) { toast(e.message, 'bad'); }
}
async function act(kind) {
  if (!SEL) return;
  const btn = kind === 'stamps' ? $('#stStamp') : $('#stRedeem'); btn.disabled = true;
  try {
    const r = await api('/api/staff/' + kind, { method: 'POST', body: { customer_id: SEL.id, idempotency_key: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) ) } });
    SEL = r.customer; renderSel(); toast(kind === 'stamps' ? t('toast.stamp').replace('☕', stIcon()) : t('toast.redeem'), 'ok'); loadToday();
  } catch (e) { toast(e.message, 'bad'); btn.disabled = false; }
}
init().catch(e => { if (e.status !== 401 && e.message !== 'role_mismatch') toast(e.message || t('toast.loadFail'), 'bad'); });