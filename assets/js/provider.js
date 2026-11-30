'use strict';
/* Provider Console — bilingual (AR default / EN toggle), Latin numbers */
let CURRENT = null, currentPage = 'overview';
let BILL_BANKS = [], billStatus = '';
let USERS = [];
let SIGNUPS = [], signupStatus = '';
let DISCOUNTS = [];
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
  $('#billRefresh').addEventListener('click', loadBilling);
  $('#billFilter').addEventListener('change', e => { billStatus = e.target.value; loadBilling(); });
  $('#bankAddBtn').addEventListener('click', () => showBankForm(null));
  $('#userAddBtn').addEventListener('click', () => showUserForm());
  $('#signupRefresh').addEventListener('click', loadSignups);
  $('#discAddBtn').addEventListener('click', () => showDiscForm());
  $('#signupFilter').addEventListener('change', e => { signupStatus = e.target.value; loadSignups(); });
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
  if (page === 'cardart') await loadCardArtGallery();
  if (page === 'billing') await loadBilling();
  if (page === 'users') await loadUsers();
  if (page === 'signups') await loadSignups();
  if (page === 'discounts') await loadDiscounts();
}
/* فتح صفحة مباشرة عبر الرابط: ‎/provider.html#onboard‎ */
const PROVIDER_PAGES = ['overview', 'merchants', 'onboard', 'wallets', 'cardart', 'plans', 'billing', 'discounts', 'signups', 'users', 'audit'];
function initialPage() {
  const h = String(location.hash || '').replace('#', '').trim();
  return PROVIDER_PAGES.includes(h) ? h : 'overview';
}
/* ----- تحرير فروع التاجر وموقعه (صلاحية المزود) ----- */
let pvPickers = [];
async function loadProviderBranches() {
  pvPickers.forEach(p => { try { p.destroy(); } catch {} }); pvPickers = [];
  const box = $('#mdBranches'); if (!box || !CURRENT) return;
  let rows = [];
  try { rows = (await api('/api/provider/merchants/' + CURRENT.id + '/branches')).rows || []; }
  catch (e) { box.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  if (!rows.length) { box.innerHTML = `<div class="empty">${t('md.noBranches')}</div>`; return; }
  box.innerHTML = rows.map(b => `<div class="settingcard pv-branch" data-b="${b.id}">
    <h4>${esc(b.name)}</h4><div class="sub">${esc(b.city)}${b.address ? ' · ' + esc(b.address) : ''}</div>
    <div class="formgrid">
      <div class="field"><label>${t('geo.branchName')}</label><input class="pvName" value="${esc(b.name)}"></div>
      <div class="field"><label>${t('geo.city')}</label><input class="pvCity" value="${esc(b.city)}"></div>
    </div>
    <div class="pvGeo" style="margin-top:10px"></div>
    <label class="check" style="margin:12px 0"><input type="checkbox" class="pvActive" ${b.active ? 'checked' : ''}><span>${t('geo.active')}</span></label>
    <button class="btn pvSave">${t('geo.save')}</button>
  </div>`).join('');
  box.querySelectorAll('.pv-branch').forEach(card => {
    const b = rows.find(x => x.id === card.dataset.b);
    const picker = BasmaGeo.mount(card.querySelector('.pvGeo'), { lat: b.lat, lng: b.lng, address: b.address || '', source: b.location_source || null, accuracy: b.location_accuracy_m, compact: true });
    pvPickers.push(picker);
    card.querySelector('.pvSave').addEventListener('click', async ev => {
      const btn = ev.currentTarget;
      const name = card.querySelector('.pvName').value.trim(), city = card.querySelector('.pvCity').value.trim();
      if (!name) return toast(t('geo.needName'), 'bad');
      if (!city) return toast(t('geo.needCity'), 'bad');
      const g = picker.get();
      if (g.lat == null || g.lng == null || !picker.validate()) return toast(t('geo.needLoc'), 'bad');
      btn.disabled = true;
      try {
        await api(`/api/provider/merchants/${CURRENT.id}/branches/${b.id}`, { method: 'PUT', body: { name, city, active: card.querySelector('.pvActive').checked, lat: g.lat, lng: g.lng, address: g.address, location_source: g.location_source, location_accuracy_m: g.location_accuracy_m } });
        toast(t('md.branchSaved'), 'ok'); await loadProviderBranches();
      } catch (e) { toast(e.message, 'bad'); } finally { btn.disabled = false; }
    });
  });
  setTimeout(() => pvPickers.forEach(p => p.refresh()), 100);
}
/* ----- تصميم الكرت: رفع/استبدال/حذف بتحكم المزود ----- */
const ART_MAX = 1500000;
function pickImage() {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp';
    inp.onchange = () => resolve(inp.files && inp.files[0] ? inp.files[0] : null);
    inp.click();
  });
}
/* ضغط الصورة داخل المتصفح قبل الرفع (1000×600 كحد أقصى) */
async function compressImage(file) {
  const bmp = await createImageBitmap(file);
  const maxW = 1000, maxH = 600;
  const scale = Math.min(1, maxW / bmp.width, maxH / bmp.height);
  const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
  let q = 0.9, out = cv.toDataURL('image/jpeg', q);
  while (out.length > ART_MAX * 1.34 && q > 0.4) { q -= 0.1; out = cv.toDataURL('image/jpeg', q); }
  return out;
}
async function loadCardArt() {
  const box = $('#mdArt'); if (!box || !CURRENT) return;
  const allowed = CURRENT.plan !== 'seed';
  if (!allowed) { box.innerHTML = `<div class="alert warn">${t('md.artGate')}</div>`; return; }
  let m = CURRENT;
  try { const r = await api('/api/provider/card-art'); const f = (r.rows || []).find(x => x.id === CURRENT.id); if (f) m = { ...CURRENT, ...f }; } catch {}
  box.innerHTML = `${m.card_image_url
      ? `<div class="art-preview"><img src="${esc(m.card_image_url)}" alt=""><div class="ov">${esc(m.name)}</div></div>`
      : `<div class="art-empty">${t('md.artNone')}</div>`}
    <div class="art-tools">
      <button class="btn" id="artPick">${m.card_image_url ? t('md.artReplace') : t('md.artUpload')}</button>
      ${m.card_image_url ? `<button class="btn danger" id="artDel">${t('md.artDelete')}</button>` : ''}
    </div>
    <div class="mini" style="margin-top:8px">${t('md.artHint')}</div>`;
  $('#artPick').addEventListener('click', async ev => {
    const btn = ev.currentTarget; const file = await pickImage(); if (!file) return;
    btn.disabled = true;
    try {
      const dataUrl = await compressImage(file);
      await api(`/api/provider/merchants/${CURRENT.id}/card-art`, { method: 'POST', body: { image: dataUrl } });
      toast(t('md.artUploaded'), 'ok'); await loadCardArt();
    } catch (e) { toast(e.message || t('md.artTooBig'), 'bad'); } finally { btn.disabled = false; }
  });
  const del = $('#artDel');
  if (del) del.addEventListener('click', async () => {
    if (!confirm(t('md.artDeleteConfirm'))) return;
    try { await api(`/api/provider/merchants/${CURRENT.id}/card-art`, { method: 'DELETE' }); toast(t('md.artDeleted'), 'ok'); await loadCardArt(); }
    catch (e) { toast(e.message, 'bad'); }
  });
}
/* صفحة «تصاميم الكروت» — كل التصاميم المرفوعة في مكان واحد */
async function loadCardArtGallery() {
  const box = $('#artGrid'); if (!box) return;
  box.innerHTML = '<div class="skeleton" style="height:80px"></div>';
  let r;
  try { r = await api('/api/provider/card-art'); } catch (e) { box.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const rows = r.rows || [];
  if (!rows.length) { box.innerHTML = `<div class="empty">${t('art.none')}</div>`; return; }
  box.innerHTML = rows.map(m => {
    const ok = r.plan_allowed[m.plan];
    return `<div class="wal-card">
      <h4>${esc(m.name)}</h4>
      <div style="margin-bottom:8px">${badge(planName(m.plan), 'gold')} <span class="st ${ok ? 'on' : 'off'}">${ok ? t('art.allowed') : t('art.blocked')}</span></div>
      ${m.card_image_url ? `<div class="art-preview" style="min-height:120px"><img src="${esc(m.card_image_url)}" alt=""><div class="ov">${t('art.updated')}: ${fmtDate(m.card_image_updated_at)}</div></div>` : `<div class="art-empty">${t('md.artNone')}</div>`}
      <div class="art-tools">
        <button class="btn sm" data-open="${m.id}">${t('md.art')}</button>
        ${m.card_image_url ? `<button class="btn danger sm" data-del="${m.id}">${t('md.artDelete')}</button>` : ''}
      </div></div>`;
  }).join('');
  box.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', async () => {
    const id = b.dataset.open;
    try { const ms = await api('/api/provider/merchants?limit=200'); CURRENT = ms.rows.find(x => x.id === id); renderMerchantDrawer(); drawer('mDrawer', true); setTimeout(loadCardArt, 200); } catch (e) { toast(e.message, 'bad'); }
  }));
  box.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
    if (!confirm(t('md.artDeleteConfirm'))) return;
    try { await api(`/api/provider/merchants/${b.dataset.del}/card-art`, { method: 'DELETE' }); toast(t('md.artDeleted'), 'ok'); loadCardArtGallery(); } catch (e) { toast(e.message, 'bad'); }
  }));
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
  const st = r.status || {};
  const sb = f => { const s = st[f] || 'working'; const cls = { working: 'ok', base: 'neutral', nominal: 'warn' }[s] || 'neutral'; return `<span class="badge ${cls}" style="font-size:10.5px;margin-inline-start:8px">${t('plans.st_' + s)}</span>`; };
  const legend = `<div class="mini" style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:12px;align-items:center"><span><span class="badge ok">●</span> ${t('plans.st_working')}</span><span><span class="badge neutral">●</span> ${t('plans.st_base')}</span><span><span class="badge warn">●</span> ${t('plans.st_nominal')}</span></div>`;
  const head = `<thead><tr><th>${t('plans.feature')}</th>${r.plans.map(p => `<th style="text-align:center">${planName(p)}</th>`).join('')}</tr></thead>`;
  const body = r.features.map(f => { const d = t('feat.' + f + 'D'); const desc = d === 'feat.' + f + 'D' ? '' : `<div class="mini" style="font-weight:400;color:var(--muted)">${d}</div>`; return `<tr><td class="name">${featLabel(f)}${sb(f)}${desc}</td>${r.plans.map(p => { const on = !!(r.matrix[p] && r.matrix[p][f]); return `<td style="text-align:center"><button class="btn xs ${on ? '' : 'ghost'} feat-toggle" data-plan="${p}" data-feat="${f}" data-on="${on ? 1 : 0}" aria-pressed="${on}" title="${featLabel(f)}">${on ? '✓' : '—'}</button></td>`; }).join('')}</tr>`; }).join('');
  $('#plansMatrix').innerHTML = legend + `<table class="data" style="min-width:620px">${head}<tbody>${body}</tbody></table>`;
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
/* ----- Task-40: الدفع والاشتراكات (تحويل بنكي) — وجه المزوّد ----- */
async function loadBilling() {
  $('#billStats').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  $('#bankList').innerHTML = '<div class="skeleton" style="height:60px"></div>';
  $('#billBody').innerHTML = '<div class="skeleton" style="height:120px"></div>';
  try {
    const [banks, reqs] = await Promise.all([api('/api/provider/bank-accounts'), api('/api/provider/payment-requests' + (billStatus ? '?status=' + billStatus : ''))]);
    BILL_BANKS = banks.accounts || [];
    const activeBanks = BILL_BANKS.filter(b => b.active).length;
    $('#billStats').innerHTML = stat(t('bill.statPending'), reqs.pending || 0, t('bill.reqSub'), '⏳') + stat(t('bill.statRevenue'), reqs.revenue || 0, t('bill.sar'), '💰') + stat(t('bill.statBanks'), activeBanks, t('bill.banksTitle'), '🏦');
    renderBanks(); renderRequests(reqs);
  } catch (e) { $('#billBody').innerHTML = '<div class="alert bad">' + esc(e.message) + '</div>'; }
}
function renderBanks() {
  const box = $('#bankList');
  if (!BILL_BANKS.length) { box.innerHTML = '<div class="empty">' + t('bill.noBanks') + '</div>'; return; }
  box.innerHTML = BILL_BANKS.map(b => `<div class="settingcard" data-bank="${b.id}" style="margin-bottom:10px">
    <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
      <div style="flex:1;min-width:200px"><h4 style="margin:0">${esc(b.bank_name)} ${b.active ? badge(t('bill.activeShort'), 'ok') : badge(t('bill.inactive'), 'neutral')}</h4>
        <div class="sub" style="margin:2px 0">${esc(b.account_name)}${b.account_number ? ' · ' + esc(b.account_number) : ''}</div>
        <div class="mono ltr" style="font-size:12.5px">${esc(b.iban)}</div></div>
      <div class="rowactions"><button class="btn xs ghost bank-edit">${t('bill.edit')}</button><button class="btn xs ghost bank-toggle">${b.active ? t('bill.deactivate') : t('bill.activate')}</button><button class="btn xs danger bank-del">${t('bill.delete')}</button></div>
    </div></div>`).join('');
  $$('#bankList .settingcard').forEach(card => {
    const b = BILL_BANKS.find(x => x.id === card.dataset.bank);
    card.querySelector('.bank-edit').onclick = () => showBankForm(b);
    card.querySelector('.bank-toggle').onclick = async () => { try { await api('/api/provider/bank-accounts/' + b.id, { method: 'PATCH', body: { active: !b.active } }); toast(t('bill.saved'), 'ok'); loadBilling(); } catch (e) { toast(e.message, 'bad'); } };
    card.querySelector('.bank-del').onclick = async () => { if (!confirm(t('bill.deleteConfirm'))) return; try { await api('/api/provider/bank-accounts/' + b.id, { method: 'DELETE' }); toast(t('bill.deleted'), 'ok'); loadBilling(); } catch (e) { toast(e.message, 'bad'); } };
  });
}
function billModal(html) {
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(14,68,54,.5);backdrop-filter:blur(3px);z-index:200;display:flex;align-items:flex-start;justify-content:center;padding:30px 16px;overflow-y:auto';
  ov.innerHTML = '<div style="background:var(--card);border-radius:18px;max-width:520px;width:100%;padding:24px;margin:auto;box-shadow:0 30px 80px rgba(0,0,0,.3)">' + html + '</div>';
  ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov); return ov;
}
function showBankForm(b) {
  b = b || {};
  const ov = billModal(`<h3 style="margin-bottom:14px">${b.id ? t('bill.edit') : t('bill.addBank')}</h3>
    <div class="field"><label>${t('bill.bankName')}</label><input id="bfBank" value="${esc(b.bank_name || '')}"></div>
    <div class="field"><label>${t('bill.accountName')}</label><input id="bfName" value="${esc(b.account_name || '')}"></div>
    <div class="field"><label>${t('bill.iban')}</label><input id="bfIban" class="ltr" value="${esc(b.iban || '')}" placeholder="SA00 0000 0000 0000 0000 0000"></div>
    <div class="field"><label>${t('bill.accountNumber')}</label><input id="bfNum" class="ltr" value="${esc(b.account_number || '')}"></div>
    <label class="check" style="margin:10px 0"><input type="checkbox" id="bfActive" ${b.active === false ? '' : 'checked'}><span>${t('bill.active')}</span></label>
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" id="bfSave">${t('bill.save')}</button><button class="btn ghost" id="bfCancel">${t('bill.cancel')}</button></div>`);
  ov.querySelector('#bfCancel').onclick = () => ov.remove();
  ov.querySelector('#bfSave').onclick = async () => {
    const body = { bank_name: ov.querySelector('#bfBank').value.trim(), account_name: ov.querySelector('#bfName').value.trim(), iban: ov.querySelector('#bfIban').value.trim(), account_number: ov.querySelector('#bfNum').value.trim(), active: ov.querySelector('#bfActive').checked };
    if (!body.bank_name || !body.account_name || !body.iban) return toast(t('bill.needFields'), 'bad');
    try { if (b.id) await api('/api/provider/bank-accounts/' + b.id, { method: 'PATCH', body }); else await api('/api/provider/bank-accounts', { method: 'POST', body }); toast(t('bill.saved'), 'ok'); ov.remove(); loadBilling(); } catch (e) { toast(e.message, 'bad'); }
  };
}
function renderRequests(r) {
  const rows = r.rows || [];
  const head = `<thead><tr><th>${t('bill.thRef')}</th><th>${t('bill.thBusiness')}</th><th>${t('bill.thPlan')}</th><th>${t('bill.thAmount')}</th><th>${t('bill.thTransfer')}</th><th>${t('bill.thStatus')}</th><th>${t('bill.thDate')}</th><th></th></tr></thead>`;
  const body = rows.map(x => {
    const st = { pending: ['warn', t('bill.pending')], confirmed: ['ok', t('bill.confirmed')], rejected: ['bad', t('bill.rejected')] }[x.status] || ['neutral', x.status];
    const cyc = x.billing_cycle === 'yearly' ? t('bill.cycleYearly') : t('bill.cycleMonthly');
    const merch = x.merchant ? esc(x.merchant.name) : t('bill.newMerchant');
    const actions = x.status === 'pending' ? `<button class="btn xs bill-confirm" data-id="${x.id}">${t('bill.confirm')}</button><button class="btn xs danger bill-reject" data-id="${x.id}">${t('bill.reject')}</button>` : (x.invoice_no ? `<span class="mini mono">${esc(x.invoice_no)}</span>` : '');
    const receipt = x.receipt_data ? `<button class="btn xs ghost bill-receipt" data-id="${x.id}" title="${t('bill.viewReceipt')}">📎</button>` : '';
    return `<tr><td class="mono">${esc(x.ref)}</td><td class="name">${esc(x.business_name)}<div class="mini">${merch} · <span class="ltr">${esc(x.contact)}</span></div></td><td>${badge(planName(x.plan), 'gold')}<div class="mini">${cyc}</div></td><td class="mono">${num(x.amount)} ${t('bill.sar')}</td><td class="mono ltr">${esc(x.transfer_ref || '—')} ${receipt}</td><td>${badge(st[1], st[0])}</td><td class="mini">${fmtDateTime(x.created_at)}</td><td class="rowactions">${actions}</td></tr>`;
  }).join('');
  $('#billBody').innerHTML = `<table class="data" style="min-width:860px">${head}<tbody>${body || `<tr><td colspan="8"><div class="empty">${t('bill.noRequests')}</div></td></tr>`}</tbody></table>`;
  $$('#billBody .bill-confirm').forEach(b => b.onclick = () => reviewRequest(b.dataset.id, 'confirm'));
  $$('#billBody .bill-reject').forEach(b => b.onclick = () => reviewRequest(b.dataset.id, 'reject'));
  $$('#billBody .bill-receipt').forEach(b => b.onclick = () => { const x = rows.find(rr => rr.id === b.dataset.id); if (x && x.receipt_data) showReceipt(x.receipt_data); });
}
async function reviewRequest(id, action) {
  const note = prompt(action === 'confirm' ? t('bill.confirmPrompt') : t('bill.rejectPrompt'), '');
  if (note === null) return;
  try { await api('/api/provider/payment-requests/' + id + '/' + action, { method: 'POST', body: { note } }); toast(action === 'confirm' ? t('bill.confirmedMsg') : t('bill.rejectedMsg'), 'ok'); loadBilling(); } catch (e) { toast(e.message, 'bad'); }
}
function showReceipt(src) {
  const ov = billModal('<div style="text-align:center"><img src="' + esc(src) + '" style="max-width:100%;border-radius:12px"><div style="margin-top:14px"><button class="btn ghost" id="rcClose">' + t('bill.close') + '</button></div></div>');
  ov.querySelector('#rcClose').onclick = () => ov.remove();
}
/* ----- Task-41: إدارة المستخدمين (الدخول الموحّد عبر الداتابيس) ----- */
async function loadUsers() {
  $('#userStats').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  $('#userBody').innerHTML = '<div class="skeleton" style="height:120px"></div>';
  try {
    const r = await api('/api/provider/users'); USERS = r.users || [];
    const providers = USERS.filter(u => u.role === 'provider').length, active = USERS.filter(u => u.active).length;
    $('#userStats').innerHTML = stat(t('users.statTotal'), USERS.length, t('users.sub'), '👥') + stat(t('users.statProviders'), providers, t('users.provider'), '🛡️') + stat(t('users.statActive'), active, t('users.active'), '✅');
    renderUsers();
  } catch (e) { $('#userBody').innerHTML = '<div class="alert bad">' + esc(e.message) + '</div>'; }
}
function renderUsers() {
  const head = `<thead><tr><th>${t('users.thRole')}</th><th>${t('users.thLabel')}</th><th>${t('users.thEmail')}</th><th>${t('users.thMerchant')}</th><th>${t('users.thStatus')}</th><th>${t('users.thLogin')}</th><th></th></tr></thead>`;
  const roleBadge = r => ({ provider: badge(t('users.provider'), 'gold'), merchant: badge(t('users.merchant'), 'info'), staff: badge(t('users.staff'), 'neutral') }[r] || badge(r, 'neutral'));
  const body = USERS.map(u => {
    const actions = `<button class="btn xs ghost u-pw" data-id="${u.id}">${t('users.resetPw')}</button><button class="btn xs ghost u-toggle" data-id="${u.id}">${u.active ? t('bill.deactivate') : t('bill.activate')}</button><button class="btn xs danger u-del" data-id="${u.id}">${t('bill.delete')}</button>`;
    return `<tr><td>${roleBadge(u.role)}</td><td class="name">${esc(u.label || '—')}${u.has_password ? '' : ' <span class="mini">(' + t('users.codeOnly') + ')</span>'}</td><td class="mini ltr">${esc(u.email || '—')}</td><td class="mini">${esc(u.merchant_name || '—')}</td><td>${u.active ? badge(t('users.active'), 'ok') : badge(t('users.inactive'), 'neutral')}</td><td class="mini">${u.last_login_at ? fmtDateTime(u.last_login_at) : '—'}</td><td class="rowactions">${actions}</td></tr>`;
  }).join('');
  $('#userBody').innerHTML = `<table class="data" style="min-width:840px">${head}<tbody>${body || `<tr><td colspan="7"><div class="empty">${t('users.noUsers')}</div></td></tr>`}</tbody></table>`;
  $$('#userBody .u-pw').forEach(b => b.onclick = () => resetUserPw(b.dataset.id));
  $$('#userBody .u-toggle').forEach(b => b.onclick = () => { const u = USERS.find(x => x.id === b.dataset.id); if (u) toggleUser(u); });
  $$('#userBody .u-del').forEach(b => b.onclick = () => deleteUser(b.dataset.id));
}
async function showUserForm() {
  let merchants = []; try { const r = await api('/api/provider/merchants'); merchants = r.rows || []; } catch (e) {}
  const mopts = merchants.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  const ov = billModal(`<h3 style="margin-bottom:14px">${t('users.add')}</h3>
    <div class="field"><label>${t('users.role')}</label><select id="ufRole"><option value="provider">${t('users.provider')}</option><option value="merchant">${t('users.merchant')}</option><option value="staff">${t('users.staff')}</option></select></div>
    <div class="field"><label>${t('users.label')}</label><input id="ufLabel"></div>
    <div class="field"><label>${t('users.email')}</label><input id="ufEmail" class="ltr" type="email" placeholder="user@example.com"></div>
    <div class="field"><label>${t('users.password')}</label><input id="ufPassword" class="ltr" type="text"><span class="hint">${t('users.passwordHint')}</span></div>
    <div class="field" id="ufMerchantField" style="display:none"><label>${t('users.merchantPick')}</label><select id="ufMerchant">${mopts}</select></div>
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" id="ufCreate">${t('users.create')}</button><button class="btn ghost" id="ufCancel">${t('bill.cancel')}</button></div>
    <div id="ufResult" style="margin-top:12px"></div>`);
  const roleSel = ov.querySelector('#ufRole');
  const syncRole = () => { ov.querySelector('#ufMerchantField').style.display = roleSel.value === 'provider' ? 'none' : 'block'; };
  roleSel.onchange = syncRole; syncRole();
  ov.querySelector('#ufCancel').onclick = () => ov.remove();
  ov.querySelector('#ufCreate').onclick = async () => {
    const role = roleSel.value;
    const body = { role, label: ov.querySelector('#ufLabel').value.trim(), email: ov.querySelector('#ufEmail').value.trim(), password: ov.querySelector('#ufPassword').value };
    if (role !== 'provider') body.merchant_id = ov.querySelector('#ufMerchant').value;
    if (body.email && body.password.length < 8) return toast(t('users.needEmailPw'), 'bad');
    try { const r = await api('/api/provider/users', { method: 'POST', body }); toast(t('users.created'), 'ok'); ov.querySelector('#ufResult').innerHTML = '<div class="alert ok">' + t('users.codeIssued') + ' <b class="mono ltr" style="word-break:break-all">' + esc(r.access_code) + '</b></div>'; loadUsers(); } catch (e) { toast(e.message, 'bad'); }
  };
}
async function resetUserPw(id) {
  const pw = prompt(t('users.resetPwPrompt'), ''); if (pw === null) return;
  if (pw.length < 8) return toast(t('users.needEmailPw'), 'bad');
  try { await api('/api/provider/users/' + id, { method: 'PATCH', body: { password: pw } }); toast(t('users.updated'), 'ok'); loadUsers(); } catch (e) { toast(e.message, 'bad'); }
}
async function toggleUser(u) { try { await api('/api/provider/users/' + u.id, { method: 'PATCH', body: { active: !u.active } }); toast(t('users.updated'), 'ok'); loadUsers(); } catch (e) { toast(e.message, 'bad'); } }
async function deleteUser(id) { if (!confirm(t('users.deleteConfirm'))) return; try { await api('/api/provider/users/' + id, { method: 'DELETE' }); toast(t('users.deleted'), 'ok'); loadUsers(); } catch (e) { toast(e.message, 'bad'); } }
/* ----- Task-44: أكواد الخصم ----- */
async function loadDiscounts() {
  $('#discStats').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  $('#discBody').innerHTML = '<div class="skeleton" style="height:120px"></div>';
  try {
    const r = await api('/api/provider/discount-codes'); DISCOUNTS = r.codes || [];
    const active = DISCOUNTS.filter(x => x.active).length, used = DISCOUNTS.reduce((a, x) => a + (x.used_count || 0), 0);
    $('#discStats').innerHTML = stat(t('disc.statTotal'), DISCOUNTS.length, t('disc.sub'), '🎟️') + stat(t('disc.statActive'), active, t('disc.active'), '✅') + stat(t('disc.statUsed'), used, t('disc.uses'), '🔁');
    renderDiscounts();
  } catch (e) { $('#discBody').innerHTML = '<div class="alert bad">' + esc(e.message) + '</div>'; }
}
function discValue(x) { return x.type === 'percent' ? num(x.value) + '٪' : num(x.value) + ' ' + t('bill.sar'); }
function renderDiscounts() {
  const head = `<thead><tr><th>${t('disc.thCode')}</th><th>${t('disc.thValue')}</th><th>${t('disc.thUses')}</th><th>${t('disc.thStatus')}</th><th>${t('disc.thExpiry')}</th><th></th></tr></thead>`;
  const body = DISCOUNTS.map(x => {
    const uses = (x.used_count || 0) + (x.max_uses != null ? ' / ' + x.max_uses : ' / ∞');
    const actions = `<button class="btn xs ghost d-toggle" data-id="${x.id}">${x.active ? t('bill.deactivate') : t('bill.activate')}</button><button class="btn xs danger d-del" data-id="${x.id}">${t('bill.delete')}</button>`;
    return `<tr><td class="mono name">${esc(x.code)}${x.description ? '<div class="mini">' + esc(x.description) + '</div>' : ''}</td><td>${badge(discValue(x), x.type === 'percent' ? 'info' : 'gold')}</td><td class="mini mono">${uses}</td><td>${x.active ? badge(t('disc.active'), 'ok') : badge(t('disc.inactive'), 'neutral')}</td><td class="mini">${x.expires_at ? fmtDateTime(x.expires_at) : '—'}</td><td class="rowactions">${actions}</td></tr>`;
  }).join('');
  $('#discBody').innerHTML = `<table class="data" style="min-width:760px">${head}<tbody>${body || `<tr><td colspan="6"><div class="empty">${t('disc.none')}</div></td></tr>`}</tbody></table>`;
  $$('#discBody .d-toggle').forEach(b => b.onclick = () => { const x = DISCOUNTS.find(rr => rr.id === b.dataset.id); if (x) toggleDisc(x); });
  $$('#discBody .d-del').forEach(b => b.onclick = () => deleteDisc(b.dataset.id));
}
function showDiscForm() {
  const ov = billModal(`<h3 style="margin-bottom:14px">${t('disc.add')}</h3>
    <div class="field"><label>${t('disc.code')}</label><input id="dcCode" class="ltr" placeholder="CR27" maxlength="40" style="text-transform:uppercase"></div>
    <div class="grid2" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
      <div class="field"><label>${t('disc.type')}</label><select id="dcType"><option value="percent">${t('disc.percent')}</option><option value="fixed">${t('disc.fixed')}</option></select></div>
      <div class="field"><label>${t('disc.value')}</label><input id="dcValue" class="ltr" type="number" min="0" step="0.01" placeholder="27"></div>
    </div>
    <div class="grid2" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
      <div class="field"><label>${t('disc.maxUses')}</label><input id="dcMax" class="ltr" type="number" min="1" placeholder="${t('disc.unlimited')}"></div>
      <div class="field"><label>${t('disc.expires')}</label><input id="dcExp" class="ltr" type="date"></div>
    </div>
    <div class="field"><label>${t('disc.desc')}</label><input id="dcDesc" maxlength="200" placeholder="${t('disc.descPh')}"></div>
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" id="dcCreate">${t('disc.create')}</button><button class="btn ghost" id="dcCancel">${t('bill.cancel')}</button></div>
    <div id="dcResult" style="margin-top:12px"></div>`);
  ov.querySelector('#dcCancel').onclick = () => ov.remove();
  ov.querySelector('#dcCreate').onclick = async () => {
    const body = { code: ov.querySelector('#dcCode').value.trim(), type: ov.querySelector('#dcType').value, value: ov.querySelector('#dcValue').value, max_uses: ov.querySelector('#dcMax').value, expires_at: ov.querySelector('#dcExp').value, description: ov.querySelector('#dcDesc').value.trim() };
    if (!body.code || body.value === '') return toast(t('disc.needFields'), 'bad');
    try { await api('/api/provider/discount-codes', { method: 'POST', body }); toast(t('disc.created'), 'ok'); ov.remove(); loadDiscounts(); } catch (e) { toast(e.message, 'bad'); }
  };
}
async function toggleDisc(x) { try { await api('/api/provider/discount-codes/' + x.id, { method: 'PATCH', body: { active: !x.active } }); toast(t('disc.updated'), 'ok'); loadDiscounts(); } catch (e) { toast(e.message, 'bad'); } }
async function deleteDisc(id) { if (!confirm(t('disc.deleteConfirm'))) return; try { await api('/api/provider/discount-codes/' + id, { method: 'DELETE' }); toast(t('disc.deleted'), 'ok'); loadDiscounts(); } catch (e) { toast(e.message, 'bad'); } }
/* ----- Task-42: طلبات التسجيل الذاتي (مراجعة → موافقة/رفض) ----- */
async function loadSignups() {
  $('#signupStats').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  $('#signupBody').innerHTML = '<div class="skeleton" style="height:120px"></div>';
  try {
    const r = await api('/api/provider/signups' + (signupStatus ? '?status=' + signupStatus : '')); SIGNUPS = r.signups || [];
    const pending = SIGNUPS.filter(x => x.status === 'pending').length, approved = SIGNUPS.filter(x => x.status === 'approved').length;
    $('#signupStats').innerHTML = stat(t('signups.statTotal'), SIGNUPS.length, t('signups.sub'), '📝') + stat(t('signups.statPending'), pending, t('signups.pending'), '⏳') + stat(t('signups.statApproved'), approved, t('signups.approved'), '✅');
    renderSignups();
  } catch (e) { $('#signupBody').innerHTML = '<div class="alert bad">' + esc(e.message) + '</div>'; }
}
function renderSignups() {
  const head = `<thead><tr><th>${t('signups.thRef')}</th><th>${t('signups.thBusiness')}</th><th>${t('signups.thCity')}</th><th>${t('signups.thPlan')}</th><th>${t('signups.thStatus')}</th><th>${t('signups.thDate')}</th><th></th></tr></thead>`;
  const stBadge = x => x.status === 'approved' ? badge(t('signups.approved'), 'ok') : x.status === 'rejected' ? badge(t('signups.rejected'), 'danger') : badge(t('signups.pending'), 'gold');
  const body = SIGNUPS.map(x => {
    const actions = x.status === 'pending'
      ? `<button class="btn xs sg-approve" data-id="${x.id}">${t('signups.approve')}</button><button class="btn xs danger sg-reject" data-id="${x.id}">${t('signups.reject')}</button>`
      : `<span class="mini">${x.merchant_id ? t('signups.linked') : '—'}</span>`;
    const ver = x.email_verified ? ' <span class="mini" style="color:var(--ok,#1A7A52)">✓</span>' : '';
    return `<tr><td class="mono">${esc(x.ref)}</td><td class="name">${esc(x.business_name)}<div class="mini ltr">${esc(x.email)}${ver}</div>${x.owner_name ? '<div class="mini">' + esc(x.owner_name) + '</div>' : ''}</td><td class="mini">${esc(x.city)}</td><td>${badge(planName(x.plan), 'info')}<div class="mini">${x.billing_cycle === 'yearly' ? t('bill.cycleYearly') : t('bill.cycleMonthly')}</div></td><td>${stBadge(x)}</td><td class="mini">${fmtDateTime(x.created_at)}</td><td class="rowactions">${actions}</td></tr>`;
  }).join('');
  $('#signupBody').innerHTML = `<table class="data" style="min-width:880px">${head}<tbody>${body || `<tr><td colspan="7"><div class="empty">${t('signups.noSignups')}</div></td></tr>`}</tbody></table>`;
  $$('#signupBody .sg-approve').forEach(b => b.onclick = () => { const x = SIGNUPS.find(rr => rr.id === b.dataset.id); if (x) showApproveForm(x); });
  $$('#signupBody .sg-reject').forEach(b => b.onclick = () => rejectSignup(b.dataset.id));
}
function showApproveForm(sg) {
  const ov = billModal(`<h3 style="margin-bottom:6px">${t('signups.approveTitle')}</h3>
    <div class="mini" style="margin-bottom:14px">${esc(sg.business_name)} · <span class="ltr">${esc(sg.email)}</span> · ${esc(sg.city)} · ${badge(planName(sg.plan), 'info')}</div>
    <div class="field"><label>${t('signups.branchName')}</label><input id="sgBranch" value="${t('signups.mainBranch')}"></div>
    <div class="field"><label>${t('signups.city')}</label><input id="sgCity" value="${esc(sg.city)}"></div>
    <div class="field"><label>${t('signups.location')}</label>
      <div style="display:flex;gap:8px"><input id="sgLat" class="ltr" type="number" step="any" placeholder="24.7136" value="${sg.lat != null ? sg.lat : ''}"><input id="sgLng" class="ltr" type="number" step="any" placeholder="46.6753" value="${sg.lng != null ? sg.lng : ''}"></div>
      <button class="btn ghost sm" id="sgGeo" type="button" style="margin-top:8px">📍 ${t('signups.myLocation')}</button>
      <span class="hint">${t('signups.geoHint')}</span></div>
    <div class="field"><label>${t('signups.note')}</label><input id="sgNote" placeholder="${t('signups.notePh')}"></div>
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" id="sgApprove">${t('signups.approve')}</button><button class="btn ghost" id="sgCancel">${t('bill.cancel')}</button></div>
    <div id="sgResult" style="margin-top:12px"></div>`);
  ov.querySelector('#sgCancel').onclick = () => ov.remove();
  ov.querySelector('#sgGeo').onclick = () => { if (navigator.geolocation) navigator.geolocation.getCurrentPosition(pos => { ov.querySelector('#sgLat').value = pos.coords.latitude.toFixed(6); ov.querySelector('#sgLng').value = pos.coords.longitude.toFixed(6); }, () => toast(t('signups.geoErr'), 'bad')); else toast(t('signups.geoErr'), 'bad'); };
  ov.querySelector('#sgApprove').onclick = async () => {
    const body = { branch_name: ov.querySelector('#sgBranch').value.trim(), city: ov.querySelector('#sgCity').value.trim(), lat: ov.querySelector('#sgLat').value, lng: ov.querySelector('#sgLng').value, location_source: 'manual', note: ov.querySelector('#sgNote').value.trim() };
    if (!body.lat || !body.lng) return toast(t('signups.geoRequired'), 'bad');
    const btn = ov.querySelector('#sgApprove'); btn.disabled = true;
    try {
      const r = await api('/api/provider/signups/' + sg.id + '/approve', { method: 'POST', body }); toast(t('signups.approvedMsg'), 'ok');
      ov.querySelector('#sgResult').innerHTML = '<div class="alert ok">' + t('signups.ready') + '<br>' + t('signups.loginEmail') + ' <b class="mono ltr">' + esc(sg.email) + '</b><br>' + t('signups.codeIssued') + ' <b class="mono ltr" style="word-break:break-all">' + esc(r.access_code) + '</b><br><a href="' + esc(r.join_url) + '" target="_blank" style="color:var(--green,#135643);font-weight:700">' + t('signups.joinLink') + ' ←</a></div>';
      btn.remove(); loadSignups();
    } catch (e) { toast(e.message, 'bad'); btn.disabled = false; }
  };
}
async function rejectSignup(id) {
  const note = prompt(t('signups.rejectPrompt'), ''); if (note === null) return;
  try { await api('/api/provider/signups/' + id + '/reject', { method: 'POST', body: { note } }); toast(t('signups.rejectedMsg'), 'ok'); loadSignups(); } catch (e) { toast(e.message, 'bad'); }
}
function stat(label, value, sub, icon) { return `<div class="stat"><div class="kpi-ic">${icon}</div><div class="l">${label}</div><div class="v mono">${num(value)}</div><div class="d">${sub || ''}</div></div>`; }
async function loadOverview() {
  const r = await api('/api/provider/overview'); const x = r.totals;
  $('#pvStats').innerHTML = stat(t('pv.merchants'), x.merchants, t('pv.activeTrial', { a: num(x.active), t: num(x.trial) }), '🏬') + stat(t('pv.customers'), x.customers, t('pv.acrossPlatform'), '👥') + stat(t('pv.activeCards'), x.cards, t('pv.walletCards'), '💳') + stat(t('pv.stampsToday'), x.stamps_today, t('pv.allMerchants'), '☕') + stat(t('pv.linksActivated'), x.links_activated, t('pv.cardsLive'), '🔗');
  $('#pvPlans').innerHTML = hbars(r.plans, { seed: planName('seed'), athar: planName('athar'), ibdaa: planName('ibdaa'), chains: planName('chains') });
  $('#pvTotals').innerHTML = `<div class="kv"><span class="k">${t('pv.active')}</span><span class="v mono">${num(x.active)}</span><span class="k">${t('pv.trial')}</span><span class="v mono">${num(x.trial)}</span><span class="k">${t('pv.suspended')}</span><span class="v mono">${num(x.suspended)}</span><span class="k">${t('pv.customers')}</span><span class="v mono">${num(x.customers)}</span><span class="k">${t('pv.activeCards')}</span><span class="v mono">${num(x.cards)}</span></div>`;
  $('#pvMerchants').innerHTML = merchantTable(r.merchants); bindMerchantRows('#pvMerchants');
  const bk = $('#pvBackup'); if (bk) bk.onclick = async () => { try { const rr = await fetch('/api/provider/backup', { headers: { 'X-Basma-Client': 'portal' }, credentials: 'same-origin' }); if (!rr.ok) throw new Error('fail'); const blob = await rr.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'basma-backup-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); a.remove(); toast(t('pv.backupDone'), 'ok'); } catch (e) { toast(t('toast.loadFail'), 'bad'); } };
  const pg = $('#pvPurge'); if (pg) pg.onclick = async () => { if (!confirm(t('pv.purgeConfirm'))) return; try { const rr = await api('/api/provider/purge-expired', { method: 'POST', body: {} }); toast(t('pv.purged', { n: num(rr.count) }), 'ok'); loadOverview(); loadMerchants(); } catch (e) { toast(e.message, 'bad'); } };
}
function mRow(x) { return `<tr data-id="${x.id}" style="cursor:pointer${x.archived ? ';opacity:.62' : ''}"><td class="name">${esc(x.name)}${x.archived ? ' 🗄️' : ''}</td><td>${badge(planName(x.plan), 'gold')}</td><td>${x.archived ? badge(t('mstatus.archived'), 'neutral') : badge(merchantStatus(x.status)[0], merchantStatus(x.status)[1])}</td><td class="mono">${num(x.customers_total)}</td><td class="mono">${num(x.cards_active)}</td><td class="mono">${num(x.stamps_today)}</td><td class="mono">${num(x.links_activated)}</td><td class="mini">${fmtDate(x.created_at)}</td><td class="rowactions"><button class="btn xs ghost">${t('action.open')}</button></td></tr>`; }
function mHead() { return `<thead><tr><th>${t('th.merchant')}</th><th>${t('th.plan')}</th><th>${t('th.status')}</th><th>${t('th.customers')}</th><th>${t('th.activeCards')}</th><th>${t('th.stampsToday')}</th><th>${t('th.linksActivated')}</th><th>${t('th.joined')}</th><th></th></tr></thead>`; }
function merchantTable(rows) { return `<div class="tablewrap"><table class="data">${mHead()}<tbody>${(rows || []).map(mRow).join('') || `<tr><td colspan="9"><div class="empty">${t('pv.none')}</div></td></tr>`}</tbody></table></div>`; }
function bindMerchantRows(sel) { $$(sel + ' tr[data-id]').forEach(tr => tr.addEventListener('click', () => openMerchant(tr.dataset.id))); }
function bindFilters() { $('#mSearch').addEventListener('input', debounce(loadMerchants, 350)); $('#mStatus').addEventListener('change', loadMerchants); $('#mPlan').addEventListener('change', loadMerchants); $('#mArchived')?.addEventListener('change', loadMerchants); }
async function loadMerchants() {
  const p = new URLSearchParams(); if ($('#mSearch').value.trim()) p.set('search', $('#mSearch').value.trim());
  if ($('#mStatus').value) p.set('status', $('#mStatus').value); if ($('#mPlan').value) p.set('plan', $('#mPlan').value);
  if ($('#mArchived') && $('#mArchived').checked) p.set('include_archived', '1');
  $('#mBody').innerHTML = '<tr><td colspan="9"><div class="skeleton" style="height:40px"></div></td></tr>';
  const r = await api('/api/provider/merchants?' + p);
  $('#mBody').innerHTML = r.rows.length ? r.rows.map(mRow).join('') : `<tr><td colspan="9"><div class="empty"><div class="big">🏬</div>${t('pv.noneMatch')}</div></td></tr>`;
  bindMerchantRows('#mBody');
}
function bindDrawer() {
  $('#mdClose').addEventListener('click', () => drawer('mDrawer', false));
  $$('#mdTabs button').forEach(b => b.addEventListener('click', () => { $$('#mdTabs button').forEach(x => x.classList.remove('active')); b.classList.add('active'); $$('.tabpane').forEach(p => p.classList.remove('active')); $('#md' + b.dataset.tab.charAt(0).toUpperCase() + b.dataset.tab.slice(1)).classList.add('active'); if (b.dataset.tab === 'customers') loadMerchantCustomers(); }));
}
async function openMerchant(id) { const r = await api('/api/provider/merchants?limit=200&include_archived=1'); CURRENT = r.rows.find(x => x.id === id); if (!CURRENT) { toast(t('toast.notFound'), 'bad'); return; } renderMerchantDrawer(); drawer('mDrawer', true); }
function renderMerchantDrawer() {
  const x = CURRENT; $('#mdAvatar').textContent = initials(x.name); $('#mdName').textContent = x.name;
  $('#mdDetails').innerHTML = `
    ${x.archived ? `<div class="alert warn" style="margin-bottom:14px">🗄️ ${t('md.archivedBanner')}${x.archived_at ? `<div style="margin-top:6px;font-size:12.5px">⏳ ${t('md.retentionLeft', { d: num(Math.max(0, 30 - Math.floor((Date.now() - new Date(x.archived_at).getTime()) / 864e5))) })}</div>` : ''}</div>` : ''}
    <div class="kv" style="margin-bottom:16px"><span class="k">${t('th.plan')}</span><span class="v">${badge(planName(x.plan), 'gold')}</span><span class="k">${t('th.status')}</span><span class="v">${badge(merchantStatus(x.status)[0], merchantStatus(x.status)[1])}</span><span class="k">${t('th.customers')}</span><span class="v mono">${num(x.customers_total)}</span><span class="k">${t('th.activeCards')}</span><span class="v mono">${num(x.cards_active)}</span><span class="k">${t('md.trialEnds')}</span><span class="v">${fmtDate(x.trial_ends_at)}</span><span class="k">${t('th.joined')}</span><span class="v">${fmtDate(x.created_at)}</span></div>
    <div class="sectiontitle">${t('drawer.edit')}</div>
    <div class="formgrid">
      <div class="field"><label>${t('f.name')}</label><input id="mdEName" value="${esc(x.name)}"></div>
      <div class="field"><label>${t('ob.plan')}</label><select id="mdEPlan">${['seed', 'athar', 'ibdaa', 'chains'].map(p => `<option value="${p}" ${x.plan === p ? 'selected' : ''}>${planName(p)}</option>`).join('')}</select></div>
      <div class="field"><label>${t('f.status')}</label><select id="mdEStatus">${['trial', 'active', 'suspended'].map(s => `<option value="${s}" ${x.status === s ? 'selected' : ''}>${merchantStatus(s)[0]}</option>`).join('')}</select></div>
      <div class="field"><label>${t('md.trialEnds')}</label><input type="date" id="mdETrial" value="${x.trial_ends_at ? String(x.trial_ends_at).slice(0, 10) : ''}"></div>
    </div>
    <div class="formgrid">
      <div class="field"><label>${t('ob.phone')}</label><input id="mdEPhone" dir="ltr" value="${esc(x.phone || '')}"></div>
      <div class="field"><label>${t('ob.reg')}</label><input id="mdEReg" dir="ltr" value="${esc(x.commercial_reg || '')}"></div>
    </div>
    <div class="field"><label>${t('md.notes')}</label><textarea id="mdENotes">${esc(x.provider_notes || '')}</textarea></div>
    <button class="btn" id="mdSave">${t('drawer.saveChanges')}</button>
    <div class="sectiontitle" style="margin-top:22px">${t('md.branches')}</div>
    <div class="mini" style="margin-bottom:10px">${t('md.branchesSub')}</div>
    <div id="mdBranches"><div class="skeleton" style="height:60px"></div></div>
    <div class="sectiontitle" style="margin-top:22px">${t('md.art')}</div>
    <div class="mini" style="margin-bottom:10px">${t('md.artSub')}</div>
    <div id="mdArt"><div class="skeleton" style="height:60px"></div></div>`;
  $('#mdSave').addEventListener('click', saveMerchant);
  loadProviderBranches(); loadCardArt();
  $('#mdCustomers').innerHTML = '<div class="skeleton" style="height:60px"></div>';
  $('#mdAccess').innerHTML = `<div class="alert warn">${t('md.reissueNote')}</div><button class="btn gold" id="mdReissue" style="margin-top:12px">${t('md.reissue')}</button><div id="mdCode" style="margin-top:12px"></div>`;
  $('#mdReissue').addEventListener('click', reissueCode);
  if (x.archived) {
    $('#mdActions').innerHTML = `<button class="btn gold" id="mdRestore">♻️ ${t('md.restore')}</button><div style="flex:1"></div><button class="btn ghost" id="mdCloseFt">${t('action.close')}</button>`;
    $('#mdRestore').addEventListener('click', restoreMerchant);
  } else {
    $('#mdActions').innerHTML = `<button class="btn danger" id="mdSuspend">${x.status === 'suspended' ? t('md.reactivate') : t('md.suspend')}</button><button class="btn danger" id="mdArchive">${t('md.archive')}</button><div style="flex:1"></div><button class="btn ghost" id="mdCloseFt">${t('action.close')}</button>`;
    $('#mdSuspend').addEventListener('click', toggleSuspend); $('#mdArchive').addEventListener('click', archiveMerchant);
  }
  $('#mdCloseFt').addEventListener('click', () => drawer('mDrawer', false));
}
async function reloadCurrent() { const r = await api('/api/provider/merchants?limit=200&include_archived=1'); CURRENT = r.rows.find(x => x.id === CURRENT.id); renderMerchantDrawer(); }
async function saveMerchant() { try { await api('/api/provider/merchants/' + CURRENT.id, { method: 'PATCH', body: { name: $('#mdEName').value, plan: $('#mdEPlan').value, status: $('#mdEStatus').value, trial_ends_at: $('#mdETrial').value || null, phone: $('#mdEPhone').value || null, commercial_reg: $('#mdEReg').value || null, provider_notes: $('#mdENotes').value || null } }); toast(t('toast.saved'), 'ok'); await reloadCurrent(); loadMerchants(); } catch (e) { toast(e.message, 'bad'); } }
async function toggleSuspend() { const next = CURRENT.status === 'suspended' ? 'active' : 'suspended'; try { await api('/api/provider/merchants/' + CURRENT.id, { method: 'PATCH', body: { status: next } }); toast(next === 'suspended' ? t('toast.suspended') : t('toast.reactivated'), 'ok'); await reloadCurrent(); loadMerchants(); } catch (e) { toast(e.message, 'bad'); } }
async function archiveMerchant() { if (!confirm(t('md.archiveConfirm'))) return; try { await api('/api/provider/merchants/' + CURRENT.id, { method: 'DELETE' }); toast(t('toast.merchantArchived'), 'ok'); drawer('mDrawer', false); CURRENT = null; loadMerchants(); loadOverview(); } catch (e) { toast(e.message, 'bad'); } }
async function restoreMerchant() { if (!confirm(t('md.restoreConfirm'))) return; try { const r = await api('/api/provider/merchants/' + CURRENT.id, { method: 'PATCH', body: { archived_at: null } }); toast(t('toast.merchantRestored'), 'ok'); await reloadCurrent(); loadMerchants(); loadOverview(); } catch (e) { toast(e.message, 'bad'); } }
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
