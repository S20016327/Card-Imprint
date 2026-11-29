'use strict';
/* Provider Console — bilingual (AR default / EN toggle), Latin numbers */
let CURRENT = null, currentPage = 'overview';
async function init() { await requireAuth('provider'); applyLang(); bindLang(); bindTheme(); bindMenu(); bindLogout(); bindNav(); bindDrawer(); bindOnboard(); bindFilters(); await showPage(initialPage()); }
function bindTheme() {
  const btn = $('#themeBtn'); if (!btn) return;
  const apply = th => { document.documentElement.setAttribute('data-theme', th); btn.textContent = th === 'dark' ? '☀️' : '🌙'; btn.title = th === 'dark' ? t('theme.toLight') : t('theme.toDark'); };
  let cur = 'light'; try { cur = localStorage.getItem('basma_theme') || 'light'; } catch (e) {}
  apply(cur);
  btn.addEventListener('click', () => { cur = cur === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('basma_theme', cur); } catch (e) {} apply(cur); });
}
function onLangChange() { showPage(currentPage); if (CURRENT && $('#mDrawer').classList.contains('show')) renderMerchantDrawer(); }
/* تغيّر الهاش داخل نفس الصفحة يفتح الصفحة المطلوبة (روابط مباشرة + زر الرجوع). */
window.addEventListener('hashchange', () => {
  const h = String(location.hash || '').replace('#', '').trim();
  if (PROVIDER_PAGES.includes(h) && h !== currentPage) showPage(h);
});
function bindNav() {
  $$('.side-nav a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); showPage(a.dataset.page); $('#sidebar').classList.remove('show'); }));
  $('#goOnboard').addEventListener('click', () => showPage('onboard'));
  $('#pvRefresh').addEventListener('click', loadOverview);
  $('#plansRefresh').addEventListener('click', loadPlans);
  $('#auditRefresh').addEventListener('click', loadAudit);
}
async function showPage(page) {
  currentPage = page;
  $$('.page').forEach(p => p.classList.remove('active')); $('#page-' + page).classList.add('active');
  $$('.side-nav a').forEach(a => a.classList.toggle('active', a.dataset.page === page));
  $('#pageTitle').textContent = t('nav.' + page);
  try { history.replaceState(null, '', '#' + page); } catch {}
  if (page === 'overview') await loadOverview();
  if (page === 'merchants') await loadMerchants();
  if (page === 'plans') await loadPlans();
  if (page === 'audit') await loadAudit();
  if (page === 'onboard' && obPicker) obPicker.refresh();
  if (page === 'wallets') await loadWallets();
}
/* فتح صفحة مباشرة عبر الرابط: ‎/provider.html#onboard‎ */
const PROVIDER_PAGES = ['overview', 'merchants', 'onboard', 'wallets', 'plans', 'audit'];
function initialPage() {
  const h = String(location.hash || '').replace('#', '').trim();
  return PROVIDER_PAGES.includes(h) ? h : 'overview';
}
/* ----- محافظ الجوال: حالة الربط + اختبار فعلي ----- */
async function loadWallets() {
  const box = $('#walGrid'); box.innerHTML = `<div class="empty">${t('toast.loadFail')}…</div>`;
  let st;
  try { st = await api('/api/provider/wallet/status'); } catch (e) { box.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const g = st.google;
  box.innerHTML = `<div class="wal-card">
      <h4>🟢 Google Wallet</h4>
      <span class="st ${g.enabled ? 'on' : 'off'}">${g.enabled ? t('wal.on') : t('wal.off')}</span>
      <div class="wal-kv"><b>${t('wal.issuer')}:</b> ${esc(g.issuer_id || '—')}<br>
        <b>${t('wal.sa')}:</b> ${esc(g.service_account_email || '—')}<br>
        ${g.missing_env && g.missing_env.length ? `<b>${t('wal.missing')}:</b> <span class="mono">${esc(g.missing_env.join(', '))}</span>` : ''}</div>
      <div class="wal-note" style="margin-top:10px">${esc(g.demo_mode_note || '')}</div>
    </div>
    <div class="wal-card"><h4>💳 Apple Wallet</h4><span class="st off">${t('wal.off')}</span><div class="wal-kv">${esc(st.apple.requires)}</div></div>
    <div class="wal-card"><h4>🔵 Samsung Wallet</h4><span class="st off">${t('wal.off')}</span><div class="wal-kv">${esc(st.samsung.requires)}</div></div>
    <div class="wal-card"><h4>📲 ${t('wal.homeTitle')}</h4><span class="st on">${t('wal.on')}</span><div class="wal-kv">${t('wal.homeNote')}</div></div>`;
  const vb = $('#walVerify'), rb = $('#walRefresh');
  if (rb) rb.onclick = () => loadWallets();
  if (vb) vb.onclick = async () => {
    vb.disabled = true; $('#walResult').innerHTML = '';
    try {
      let mid = null;
      try { const ms = await api('/api/provider/merchants?limit=1'); mid = (ms.rows && ms.rows[0] && ms.rows[0].id) || null; } catch {}
      const r = await api('/api/provider/wallet/google/verify', { method: 'POST', body: { merchant_id: mid } });
      $('#walResult').innerHTML = `<div class="alert ok">${t('wal.ok')}</div><div class="wal-pre">${esc(JSON.stringify(r, null, 1))}</div>`;
    } catch (e) {
      $('#walResult').innerHTML = `<div class="alert bad">${t('wal.fail')}: ${esc(e.message)}</div>` + (e.data ? `<div class="wal-pre">${esc(JSON.stringify(e.data, null, 1))}</div>` : '');
    } finally { vb.disabled = false; }
  };
}
/* ----- سلطة المزوّد العليا: مصفوفة الباقات/المزايا + سجلّ التدقيق ----- */
function featLabel(f) { const k = 'feat.' + f, s = t(k); return s === k ? f : s; }
async function loadPlans() {
  $('#plansMatrix').innerHTML = '<div class="skeleton" style="height:120px"></div>';
  const r = await api('/api/provider/plans');
  const head = `<thead><tr><th>${t('plans.feature')}</th>${r.plans.map(p => `<th style="text-align:center">${planName(p)}</th>`).join('')}</tr></thead>`;
  const body = r.features.map(f => `<tr><td class="name">${featLabel(f)}</td>${r.plans.map(p => { const on = !!(r.matrix[p] && r.matrix[p][f]); return `<td style="text-align:center"><button class="btn xs ${on ? '' : 'ghost'} feat-toggle" data-plan="${p}" data-feat="${f}" data-on="${on ? 1 : 0}" aria-pressed="${on}" title="${featLabel(f)}">${on ? '✓' : '—'}</button></td>`; }).join('')}</tr>`).join('');
  $('#plansMatrix').innerHTML = `<table class="data" style="min-width:560px">${head}<tbody>${body}</tbody></table>`;
  $$('#plansMatrix .feat-toggle').forEach(b => b.addEventListener('click', () => toggleFeature(b)));
}
async function toggleFeature(btn) {
  const plan = btn.dataset.plan, feat = btn.dataset.feat, next = btn.dataset.on !== '1';
  btn.disabled = true;
  try { await api('/api/provider/plans', { method: 'PUT', body: { plan, feature_key: feat, enabled: next } }); toast(t('plans.updated'), 'ok'); await loadPlans(); }
  catch (e) { toast(e.message, 'bad'); btn.disabled = false; }
}
async function loadAudit() {
  $('#auditBody').innerHTML = '<div class="skeleton" style="height:120px"></div>';
  const r = await api('/api/provider/audit?limit=100');
  const head = `<thead><tr><th>${t('audit.when')}</th><th>${t('audit.actor')}</th><th>${t('audit.action')}</th><th>${t('audit.entity')}</th></tr></thead>`;
  const body = (r.rows || []).map(a => `<tr><td class="mini">${fmtDateTime(a.at)}</td><td>${esc(a.actor || '—')}</td><td class="name">${esc(a.action)}</td><td class="mini">${esc(a.entity)}${a.entity_id ? ' · ' + esc(String(a.entity_id).slice(0, 18)) : ''}</td></tr>`).join('');
  $('#auditBody').innerHTML = `<table class="data" style="min-width:560px">${head}<tbody>${body || `<tr><td colspan="4"><div class="empty">${t('audit.none')}</div></td></tr>`}</tbody></table>`;
}
function stat(label, value, sub, icon) { return `<div class="stat"><div class="kpi-ic">${icon}</div><div class="l">${label}</div><div class="v mono">${num(value)}</div><div class="d">${sub || ''}</div></div>`; }
async function loadOverview() {
  const r = await api('/api/provider/overview'); const x = r.totals;
  $('#pvStats').innerHTML = stat(t('pv.merchants'), x.merchants, t('pv.activeTrial', { a: num(x.active), t: num(x.trial) }), '🏬') + stat(t('pv.customers'), x.customers, t('pv.acrossPlatform'), '👥') + stat(t('pv.activeCards'), x.cards, t('pv.walletCards'), '💳') + stat(t('pv.stampsToday'), x.stamps_today, t('pv.allMerchants'), '☕') + stat(t('pv.linksActivated'), x.links_activated, t('pv.cardsLive'), '🔗');
  $('#pvPlans').innerHTML = hbars(r.plans, { seed: planName('seed'), athar: planName('athar'), ibdaa: planName('ibdaa'), chains: planName('chains') });
  $('#pvTotals').innerHTML = `<div class="kv"><span class="k">${t('pv.active')}</span><span class="v mono">${num(x.active)}</span><span class="k">${t('pv.trial')}</span><span class="v mono">${num(x.trial)}</span><span class="k">${t('pv.suspended')}</span><span class="v mono">${num(x.suspended)}</span><span class="k">${t('pv.customers')}</span><span class="v mono">${num(x.customers)}</span><span class="k">${t('pv.activeCards')}</span><span class="v mono">${num(x.cards)}</span></div>`;
  $('#pvMerchants').innerHTML = merchantTable(r.merchants); bindMerchantRows('#pvMerchants');
}
function mRow(x) { return `<tr data-id="${x.id}" style="cursor:pointer"><td class="name">${esc(x.name)}</td><td>${badge(planName(x.plan), 'gold')}</td><td>${badge(merchantStatus(x.status)[0], merchantStatus(x.status)[1])}</td><td class="mono">${num(x.customers_total)}</td><td class="mono">${num(x.cards_active)}</td><td class="mono">${num(x.stamps_today)}</td><td class="mono">${num(x.links_activated)}</td><td class="mini">${fmtDate(x.created_at)}</td><td class="rowactions"><button class="btn xs ghost">${t('action.open')}</button></td></tr>`; }
function mHead() { return `<thead><tr><th>${t('th.merchant')}</th><th>${t('th.plan')}</th><th>${t('th.status')}</th><th>${t('th.customers')}</th><th>${t('th.activeCards')}</th><th>${t('th.stampsToday')}</th><th>${t('th.linksActivated')}</th><th>${t('th.joined')}</th><th></th></tr></thead>`; }
function merchantTable(rows) { return `<div class="tablewrap"><table class="data">${mHead()}<tbody>${(rows || []).map(mRow).join('') || `<tr><td colspan="9"><div class="empty">${t('pv.none')}</div></td></tr>`}</tbody></table></div>`; }
function bindMerchantRows(sel) { $$(sel + ' tr[data-id]').forEach(tr => tr.addEventListener('click', () => openMerchant(tr.dataset.id))); }
function bindFilters() { $('#mSearch').addEventListener('input', debounce(loadMerchants, 350)); $('#mStatus').addEventListener('change', loadMerchants); $('#mPlan').addEventListener('change', loadMerchants); }
async function loadMerchants() {
  const p = new URLSearchParams(); if ($('#mSearch').value.trim()) p.set('search', $('#mSearch').value.trim());
  if ($('#mStatus').value) p.set('status', $('#mStatus').value); if ($('#mPlan').value) p.set('plan', $('#mPlan').value);
  $('#mBody').innerHTML = '<tr><td colspan="9"><div class="skeleton" style="height:40px"></div></td></tr>';
  const r = await api('/api/provider/merchants?' + p);
  $('#mBody').innerHTML = r.rows.length ? r.rows.map(mRow).join('') : `<tr><td colspan="9"><div class="empty"><div class="big">🏬</div>${t('pv.noneMatch')}</div></td></tr>`;
  bindMerchantRows('#mBody');
}
function bindDrawer() {
  $('#mdClose').addEventListener('click', () => drawer('mDrawer', false));
  $$('#mdTabs button').forEach(b => b.addEventListener('click', () => { $$('#mdTabs button').forEach(x => x.classList.remove('active')); b.classList.add('active'); $$('.tabpane').forEach(p => p.classList.remove('active')); $('#md' + b.dataset.tab.charAt(0).toUpperCase() + b.dataset.tab.slice(1)).classList.add('active'); if (b.dataset.tab === 'customers') loadMerchantCustomers(); }));
}
async function openMerchant(id) { const r = await api('/api/provider/merchants?limit=200'); CURRENT = r.rows.find(x => x.id === id); if (!CURRENT) { toast(t('toast.notFound'), 'bad'); return; } renderMerchantDrawer(); drawer('mDrawer', true); }
function renderMerchantDrawer() {
  const x = CURRENT; $('#mdAvatar').textContent = initials(x.name); $('#mdName').textContent = x.name;
  $('#mdDetails').innerHTML = `
    <div class="kv" style="margin-bottom:16px"><span class="k">${t('th.plan')}</span><span class="v">${badge(planName(x.plan), 'gold')}</span><span class="k">${t('th.status')}</span><span class="v">${badge(merchantStatus(x.status)[0], merchantStatus(x.status)[1])}</span><span class="k">${t('th.customers')}</span><span class="v mono">${num(x.customers_total)}</span><span class="k">${t('th.activeCards')}</span><span class="v mono">${num(x.cards_active)}</span><span class="k">${t('md.trialEnds')}</span><span class="v">${fmtDate(x.trial_ends_at)}</span><span class="k">${t('th.joined')}</span><span class="v">${fmtDate(x.created_at)}</span></div>
    <div class="sectiontitle">${t('drawer.edit')}</div>
    <div class="formgrid">
      <div class="field"><label>${t('f.name')}</label><input id="mdEName" value="${esc(x.name)}"></div>
      <div class="field"><label>${t('ob.plan')}</label><select id="mdEPlan">${['seed', 'athar', 'ibdaa', 'chains'].map(p => `<option value="${p}" ${x.plan === p ? 'selected' : ''}>${planName(p)}</option>`).join('')}</select></div>
      <div class="field"><label>${t('f.status')}</label><select id="mdEStatus">${['trial', 'active', 'suspended'].map(s => `<option value="${s}" ${x.status === s ? 'selected' : ''}>${merchantStatus(s)[0]}</option>`).join('')}</select></div>
      <div class="field"><label>${t('md.trialEnds')}</label><input type="date" id="mdETrial" value="${x.trial_ends_at ? String(x.trial_ends_at).slice(0, 10) : ''}"></div>
    </div>
    <div class="field"><label>${t('md.notes')}</label><textarea id="mdENotes">${esc(x.provider_notes || '')}</textarea></div>
    <button class="btn" id="mdSave">${t('drawer.saveChanges')}</button>`;
  $('#mdSave').addEventListener('click', saveMerchant);
  $('#mdCustomers').innerHTML = '<div class="skeleton" style="height:60px"></div>';
  $('#mdAccess').innerHTML = `<div class="alert warn">${t('md.reissueNote')}</div><button class="btn gold" id="mdReissue" style="margin-top:12px">${t('md.reissue')}</button><div id="mdCode" style="margin-top:12px"></div>`;
  $('#mdReissue').addEventListener('click', reissueCode);
  $('#mdActions').innerHTML = `<button class="btn danger" id="mdSuspend">${x.status === 'suspended' ? t('md.reactivate') : t('md.suspend')}</button><button class="btn danger" id="mdArchive">${t('md.archive')}</button><div style="flex:1"></div><button class="btn ghost" id="mdCloseFt">${t('action.close')}</button>`;
  $('#mdSuspend').addEventListener('click', toggleSuspend); $('#mdArchive').addEventListener('click', archiveMerchant); $('#mdCloseFt').addEventListener('click', () => drawer('mDrawer', false));
}
async function reloadCurrent() { const r = await api('/api/provider/merchants?limit=200'); CURRENT = r.rows.find(x => x.id === CURRENT.id); renderMerchantDrawer(); }
async function saveMerchant() { try { await api('/api/provider/merchants/' + CURRENT.id, { method: 'PATCH', body: { name: $('#mdEName').value, plan: $('#mdEPlan').value, status: $('#mdEStatus').value, trial_ends_at: $('#mdETrial').value || null, provider_notes: $('#mdENotes').value || null } }); toast(t('toast.saved'), 'ok'); await reloadCurrent(); loadMerchants(); } catch (e) { toast(e.message, 'bad'); } }
async function toggleSuspend() { const next = CURRENT.status === 'suspended' ? 'active' : 'suspended'; try { await api('/api/provider/merchants/' + CURRENT.id, { method: 'PATCH', body: { status: next } }); toast(next === 'suspended' ? t('toast.suspended') : t('toast.reactivated'), 'ok'); await reloadCurrent(); loadMerchants(); } catch (e) { toast(e.message, 'bad'); } }
async function archiveMerchant() { if (!confirm(t('md.archiveConfirm'))) return; try { await api('/api/provider/merchants/' + CURRENT.id, { method: 'DELETE' }); toast(t('toast.merchantArchived'), 'ok'); drawer('mDrawer', false); CURRENT = null; loadMerchants(); loadOverview(); } catch (e) { toast(e.message, 'bad'); } }
async function reissueCode() { try { const r = await api('/api/provider/merchants/' + CURRENT.id + '/access-code', { method: 'POST', body: {} }); $('#mdCode').innerHTML = `<div class="alert ok">${t('md.newCode')}</div><div class="copybox"><code>${r.access_code}</code><button class="btn xs ghost" onclick="copyText('${r.access_code}')">${t('action.copy')}</button></div>`; } catch (e) { toast(e.message, 'bad'); } }
async function loadMerchantCustomers() {
  const r = await api('/api/provider/merchants/' + CURRENT.id + '/customers');
  $('#mdCustomers').innerHTML = `<div class="tablewrap"><table class="data" style="min-width:520px"><thead><tr><th>${t('f.name')}</th><th>${t('th.status')}</th><th>${t('th.tier')}</th><th>${t('th.stamps')}</th><th>${t('th.source')}</th></tr></thead><tbody>${r.rows.map(c => `<tr><td class="name">${esc(c.first_name)}</td><td>${statusBadge(c.status)}</td><td>${tierBadge(c.tier)}</td><td class="mono">${num(c.stamps_count)}</td><td class="mini">${esc(sourceLabel(c.source))}</td></tr>`).join('') || `<tr><td colspan="5"><div class="empty">${t('md.noCustomers')}</div></td></tr>`}</tbody></table></div>`;
}
let obPicker = null;
function bindOnboard() {
  $('#obForm').addEventListener('submit', submitOnboard);
  obPicker = BasmaGeo.mount($('#obGeo'), {});
}
async function submitOnboard(e) {
  e.preventDefault(); $('#obResult').innerHTML = '';
  if (!$('#obCity').value.trim()) { $('#obResult').innerHTML = `<div class="alert bad">${t('geo.needCity')}</div>`; return; }
  const g = obPicker ? obPicker.get() : {};
  if (g.lat == null || g.lng == null || (obPicker && !obPicker.validate())) { $('#obResult').innerHTML = `<div class="alert bad">${t('geo.needLoc')}</div>`; return; }
  try { const r = await api('/api/provider/merchants', { method: 'POST', body: { name: $('#obName').value, plan: $('#obPlan').value, phone: $('#obPhone').value || null, commercial_reg: $('#obReg').value || null, branch_name: $('#obBranch').value || null, city: $('#obCity').value.trim(), lat: g.lat, lng: g.lng, address: g.address, location_source: g.location_source, location_accuracy_m: g.location_accuracy_m, provider_notes: $('#obNotes').value || null } });
    $('#obResult').innerHTML = `<div class="alert ok">${t('ob.created')}</div>
      <div class="field"><label>${t('ob.code')}</label><div class="copybox"><code>${r.access_code}</code><button class="btn xs ghost" onclick="copyText('${r.access_code}')">${t('action.copy')}</button></div></div>
      <div class="field"><label>${t('ob.joinLink')}</label><div class="copybox"><code>${r.join_url}</code><button class="btn xs ghost" onclick="copyText('${r.join_url}')">${t('action.copy')}</button></div></div>`;
    $('#obForm').reset(); if (obPicker) obPicker.reset(); toast(t('toast.onboarded'), 'ok');
  } catch (err) { $('#obResult').innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
}
init().catch(e => { if (e.status !== 401) toast(e.message || t('toast.loadFail'), 'bad'); });
