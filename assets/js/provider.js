'use strict';
/* Provider Console — bilingual (AR default / EN toggle), Latin numbers */
let CURRENT = null, currentPage = 'overview', PV_READY = false;
let BILL_BANKS = [], billStatus = '';
let USERS = [];
let SIGNUPS = [], signupStatus = '';
let DISCOUNTS = [];
let BANNERS = [];
async function init() { await requireAuth('provider'); applyLang(); bindLang(); bindTheme(); bindMenu(); bindLogout(); bindNav(); bindDrawer(); bindOnboard(); bindFilters(); await showPage(initialPage()); PV_READY = true; }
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
  if (!PV_READY) return; /* تجاهل تغيّر الهاش قبل اكتمال init */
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
  $('#bannerAddBtn').addEventListener('click', () => showBannerForm(null));
  $('#signupFilter').addEventListener('change', e => { signupStatus = e.target.value; loadSignups(); });
  $('#anRefresh').addEventListener('click', loadAnalytics);
  $('#anDays').addEventListener('change', loadAnalytics);
  bindTask46();
  bindSubs();
}
async function showPage(page) {
  currentPage = page;
  $$('.page').forEach(p => p.classList.remove('active')); $('#page-' + page).classList.add('active');
  $$('.side-nav a').forEach(a => a.classList.toggle('active', a.dataset.page === page));
  const ptitle = t('nav.' + page);
  $('#pageTitle').textContent = (page === 'studio' && (!ptitle || ptitle === 'nav.studio')) ? 'استوديو الإنتاج' : ptitle;
  try { history.replaceState(null, '', '#' + page); } catch {}
  if (page === 'overview') { await Promise.all([loadOverview(), loadRevenue(), Promise.resolve().then(addAutoToOverview)]); }
  if (page === 'merchants') await loadMerchants();
  if (page === 'plans') await loadPlans();
  if (page === 'audit') await loadAudit();
  if (page === 'deletions') await loadDeletions();
  if (page === 'onboard' && obPicker) obPicker.refresh();
  if (page === 'wallets') await loadWallets();
  if (page === 'cardart') await loadCardArtGallery();
  if (page === 'subs') await loadSubs();
  if (page === 'billing') await loadBilling();
  if (page === 'users') await loadUsers();
  if (page === 'signups') await loadSignups();
  if (page === 'discounts') await loadDiscounts();
  if (page === 'banners') await loadBanners();
  if (page === 'accounts') await loadAccounts();
  if (page === 'tickets') await loadProviderTickets();
  if (page === 'analytics') await loadAnalytics();
  if (page === 'studio') loadStudioFrame();
}
/* فتح صفحة مباشرة عبر الرابط: ‎/provider.html#onboard‎ */
const PROVIDER_PAGES = ['overview', 'merchants', 'accounts', 'onboard', 'wallets', 'cardart', 'banners', 'plans', 'subs', 'billing', 'discounts', 'signups', 'users', 'tickets', 'audit', 'deletions', 'analytics', 'studio'];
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
let ART_FACE = null; /* معاينة حية لبطاقة الوجهين داخل محرر الكرت */
async function loadCardArt() {
  const box = $('#mdArt'); if (!box || !CURRENT) return;
  const allowed = CURRENT.plan !== 'seed';
  if (!allowed) { box.innerHTML = `<div class="alert warn">${t('md.artGate')}</div>`; return; }
  let m = CURRENT;
  try { const r = await api('/api/provider/card-art'); const f = (r.rows || []).find(x => x.id === CURRENT.id); if (f) m = { ...CURRENT, ...f }; } catch {}
  if (ART_FACE) { ART_FACE.destroy(); ART_FACE = null; }
  box.innerHTML = `${m.card_image_url
      ? `<div class="art-preview"><img src="${esc(m.card_image_url)}" alt=""><div class="ov">${esc(m.name)}</div></div>`
      : `<div class="art-empty">${t('md.artNone')}</div>`}
    <div class="art-tools">
      <button class="btn" id="artPick">${m.card_image_url ? t('md.artReplace') : t('md.artUpload')}</button>
      ${m.card_image_url ? `<button class="btn danger" id="artDel">${t('md.artDelete')}</button>` : ''}
    </div>
    <div class="mini" style="margin-top:8px">${t('md.artHint')}</div>
    <div class="mini" style="margin-top:10px;font-weight:700">${t('md.artLivePreview')}</div>
    <div id="artFace" style="margin-top:6px"></div>`;
  /* المعاينة الحية: صورة التاجر على الوجه + الشعار كعلامة مائية + طبقة تباين تلقائية؛ الظهر للأختام. */
  ART_FACE = BasmaCardFace.mount($('#artFace'), { merchant: m.name, customer: t('md.artSampleHolder'), tier: 'ذهبية', branch: '', code: 'PREVIEW', count: 5, required: 8, reward: '', art: m.card_image_url || '', artVersion: m.card_image_updated_at || '', category: m.category || '', mini: true });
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
/* ----- A3: طلبات حذف البيانات (PDPL) — عرض وتنفيذ التجهيل ----- */
let delBound = false;
async function loadDeletions() {
  if (!delBound) { delBound = true; $('#delRefresh').addEventListener('click', loadDeletions); $('#delStatus').addEventListener('change', loadDeletions); }
  $('#delBody').innerHTML = '<div class="skeleton" style="height:120px"></div>';
  const st = $('#delStatus').value;
  let r; try { r = await api('/api/provider/deletion-requests' + (st ? '?status=' + st : '')); } catch (e) { $('#delBody').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const stMap = { pending: ['warn', t('del.pending')], processed: ['ok', t('del.processed')], rejected: ['neutral', t('del.rejected')] };
  const rows = (r.rows || []).map(x => {
    const sb = stMap[x.status] || ['neutral', x.status];
    const actions = x.status === 'pending' ? `<button class="btn sm delProcess" data-id="${x.id}">${t('del.process')}</button> <button class="btn ghost sm delReject" data-id="${x.id}">${t('del.reject')}</button>` : `<span class="mini">${num(x.matched_customers)} ${t('del.matched')}</span>`;
    return `<tr><td class="mono mini">${esc(x.ref)}</td><td class="name" dir="ltr">${esc(x.contact)}</td><td class="mini">${esc(x.name || '—')}</td><td class="mini">${fmtDateTime(x.created_at)}</td><td>${badge(sb[1], sb[0])}</td><td>${actions}</td></tr>`;
  }).join('');
  $('#delBody').innerHTML = `<table class="data" style="min-width:640px"><thead><tr><th>${t('del.ref')}</th><th>${t('del.contact')}</th><th>${t('del.name')}</th><th>${t('del.when')}</th><th>${t('del.status')}</th><th>${t('del.actions')}</th></tr></thead><tbody>${rows || `<tr><td colspan="6"><div class="empty">${t('del.none')}</div></td></tr>`}</tbody></table>`;
  $$('#delBody .delProcess').forEach(b => b.addEventListener('click', async () => {
    if (!confirm(t('del.processConfirm'))) return;
    b.disabled = true;
    try { const rr = await api(`/api/provider/deletion-requests/${b.dataset.id}/process`, { method: 'POST', body: {} }); toast(t('del.processedToast') + ' (' + rr.matched + ')', 'ok'); await loadDeletions(); }
    catch (e) { toast(e.message, 'bad'); b.disabled = false; }
  }));
  $$('#delBody .delReject').forEach(b => b.addEventListener('click', async () => {
    if (!confirm(t('del.rejectConfirm'))) return;
    b.disabled = true;
    try { await api(`/api/provider/deletion-requests/${b.dataset.id}/reject`, { method: 'POST', body: {} }); toast(t('del.rejectedToast'), 'ok'); await loadDeletions(); }
    catch (e) { toast(e.message, 'bad'); b.disabled = false; }
  }));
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
  const secH = (icon, key) => `<div class="bnsec-h"><span class="si">${icon}</span><span>${t(key)}</span><span class="ln"></span></div>`;
  const ov = billModal(`
    <div class="bnhead"><div class="hic">🏦</div><div><h3>${b.id ? t('bill.edit') : t('bill.addBank')}</h3><div class="mini">${t('bill.formSub')}</div></div></div>
    <div class="bnsec">${secH('🏦', 'bill.secBank')}
      <div class="field"><label>${t('bill.bankName')} *</label><input id="bfBank" value="${esc(b.bank_name || '')}" placeholder="${t('bill.bankNamePh')}"></div>
      <div class="field"><label>${t('bill.accountName')} *</label><input id="bfName" value="${esc(b.account_name || '')}" placeholder="${t('bill.accountNamePh')}"></div>
    </div>
    <div class="bnsec">${secH('💳', 'bill.secAccount')}
      <div class="field"><label>${t('bill.iban')} *</label><input id="bfIban" class="ltr" value="${esc(b.iban || '')}" placeholder="SA00 0000 0000 0000 0000 0000" maxlength="29" style="letter-spacing:.04em;font-weight:600"><span class="hint" id="bfIbanHint">${t('bill.ibanHint')}</span></div>
      <div class="field"><label>${t('bill.accountNumber')}</label><input id="bfNum" class="ltr" value="${esc(b.account_number || '')}" placeholder="${t('bill.accountNumberPh')}"></div>
      <label class="bnswitch"><input type="checkbox" id="bfActive" ${b.active === false ? '' : 'checked'}><span class="track"></span><span class="swl"><b>${t('bill.active')}</b><span>${t('bill.activeHint')}</span></span></label>
    </div>
    <div class="bnfoot"><button class="btn" id="bfSave" style="flex:1">${t('bill.save')}</button><button class="btn ghost" id="bfCancel">${t('bill.cancel')}</button></div>`);
  ov.firstChild.style.maxWidth = '560px';
  const q = s => ov.querySelector(s);
  const iban = q('#bfIban');
  function fmtIban() { let v = iban.value.replace(/\s+/g, '').toUpperCase().slice(0, 24); iban.value = v.replace(/(.{4})/g, '$1 ').trim(); const raw = v; const h = q('#bfIbanHint'); if (!raw) { h.textContent = t('bill.ibanHint'); h.style.color = ''; } else if (/^SA\d{22}$/.test(raw)) { h.textContent = '✓ ' + t('bill.ibanValid'); h.style.color = 'var(--ok)'; } else { h.textContent = t('bill.ibanInvalid'); h.style.color = 'var(--bad)'; } }
  iban.addEventListener('input', fmtIban); if (b.iban) fmtIban();
  q('#bfCancel').onclick = () => ov.remove();
  q('#bfSave').onclick = async () => {
    const body = { bank_name: q('#bfBank').value.trim(), account_name: q('#bfName').value.trim(), iban: iban.value.trim(), account_number: q('#bfNum').value.trim(), active: q('#bfActive').checked };
    if (!body.bank_name || !body.account_name || !body.iban) return toast(t('bill.needFields'), 'bad');
    const btn = q('#bfSave'); btn.disabled = true;
    try { if (b.id) await api('/api/provider/bank-accounts/' + b.id, { method: 'PATCH', body }); else await api('/api/provider/bank-accounts', { method: 'POST', body }); toast(t('bill.saved'), 'ok'); ov.remove(); loadBilling(); } catch (e) { toast(e.message, 'bad'); btn.disabled = false; }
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
/* ----- أدوات مشتركة: مولّد كلمة مرور + مقياس قوة + نافذة تأكيد ----- */
function genPassword(len = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', sym = '!@#$%&*';
  const a = new Uint32Array(len); crypto.getRandomValues(a);
  let out = ''; for (let i = 0; i < len; i++) out += chars[a[i] % chars.length];
  return out.slice(0, len - 2) + sym[a[0] % sym.length] + (a[1] % 10);
}
function pwStrength(pw) { let s = 0; if (pw.length >= 8) s++; if (pw.length >= 12) s++; if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++; if (/\d/.test(pw)) s++; if (/[^A-Za-z0-9]/.test(pw)) s++; return Math.min(s, 4); }
function pwMeterHTML() { return '<div class="pwmeter" style="display:flex;gap:4px;margin-top:7px">' + [0, 1, 2, 3].map(() => '<i style="flex:1;height:5px;border-radius:99px;background:var(--line);transition:.2s"></i>').join('') + '</div>'; }
function paintMeter(wrap, pw) { const bars = wrap.querySelectorAll('.pwmeter i'); const s = pwStrength(pw); const cols = ['var(--line)', 'var(--bad)', 'var(--warn)', 'var(--gold)', 'var(--ok)']; bars.forEach((b, i) => b.style.background = i < s ? cols[s] : 'var(--line)'); }
function confirmModal(title, body, okText, danger) {
  return new Promise(resolve => {
    const ov = billModal(`<div style="text-align:center"><div style="font-size:36px;margin-bottom:8px">${danger ? '🗑️' : '❓'}</div><h3 style="margin-bottom:8px">${esc(title)}</h3><p class="mini" style="margin-bottom:18px;line-height:1.7">${esc(body)}</p><div style="display:flex;gap:8px;justify-content:center"><button class="btn" id="cmOk" ${danger ? 'style="background:var(--bad);color:#fff"' : ''}>${esc(okText)}</button><button class="btn ghost" id="cmCancel">${t('bill.cancel')}</button></div></div>`);
    ov.querySelector('#cmCancel').onclick = () => { ov.remove(); resolve(false); };
    ov.querySelector('#cmOk').onclick = () => { ov.remove(); resolve(true); };
  });
}
/* ----- Task-41/44: إدارة المستخدمين — نموذج محسّن ----- */
async function showUserForm() {
  let merchants = []; try { const r = await api('/api/provider/merchants'); merchants = r.rows || []; } catch (e) {}
  const mopts = merchants.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('');
  let role = 'provider';
  const roleCard = (r, icon, descKey) => `<div class="urole" data-role="${r}" style="border:2px solid var(--line);border-radius:13px;padding:12px 8px;cursor:pointer;text-align:center;transition:.15s"><div style="font-size:22px">${icon}</div><b style="font-size:12.5px;color:var(--green);display:block;margin:3px 0">${t('users.' + r)}</b><div class="mini" style="font-size:10.5px;line-height:1.5">${t(descKey)}</div></div>`;
  const ov = billModal(`
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px"><div style="width:46px;height:46px;border-radius:14px;background:var(--green);color:#fff;display:flex;align-items:center;justify-content:center;font-size:23px;flex-shrink:0">👤</div><div><h3>${t('users.add')}</h3><div class="mini">${t('users.formSub')}</div></div></div>
    <div class="field"><label>${t('users.role')}</label><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:9px" id="ufRoles">${roleCard('provider', '🛡️', 'users.roleProviderDesc')}${roleCard('merchant', '🏬', 'users.roleMerchantDesc')}${roleCard('staff', '🧑‍💼', 'users.roleStaffDesc')}</div></div>
    <div class="field"><label>${t('users.label')} *</label><input id="ufLabel" maxlength="80" placeholder="${t('users.labelPh')}"></div>
    <div class="field"><label>${t('users.email')}</label><input id="ufEmail" class="ltr" type="email" placeholder="user@example.com" autocomplete="off"><span class="hint" id="ufEmailHint">${t('users.emailHint')}</span></div>
    <div class="field"><label>${t('users.password')}</label>
      <div style="display:flex;gap:7px"><input id="ufPassword" class="ltr" type="password" style="flex:1" autocomplete="new-password"><button class="btn ghost sm" id="ufToggle" type="button" title="${t('users.show')}">👁️</button><button class="btn ghost sm" id="ufGen" type="button" title="${t('users.generate')}">🎲</button></div>
      ${pwMeterHTML()}<span class="hint" id="ufPwHint">${t('users.passwordHint')}</span>
    </div>
    <div class="field" id="ufMerchantField" style="display:none"><label>${t('users.merchantPick')} *</label><input id="ufMerchantSearch" placeholder="${t('users.searchMerchant')}" style="margin-bottom:7px"><select id="ufMerchant">${mopts}</select><span class="hint" id="ufMerchantHint"></span></div>
    <div id="ufErr" class="alert bad" style="display:none;margin-top:4px"></div>
    <div style="display:flex;gap:8px;margin-top:16px"><button class="btn" id="ufCreate" style="flex:1">${t('users.create')}</button><button class="btn ghost" id="ufCancel">${t('bill.cancel')}</button></div>
    <div id="ufResult" style="margin-top:12px"></div>`);
  ov.firstChild.style.maxWidth = '560px';
  const q = s => ov.querySelector(s);
  const err = m => { const e = q('#ufErr'); if (m) { e.textContent = m; e.style.display = 'block'; } else e.style.display = 'none'; };
  function syncRole() { $$('#ufRoles .urole').forEach(c => { const on = c.dataset.role === role; c.style.borderColor = on ? 'var(--green)' : 'var(--line)'; c.style.background = on ? 'var(--soft)' : '#fff'; }); q('#ufMerchantField').style.display = role === 'provider' ? 'none' : 'block'; }
  $$('#ufRoles .urole').forEach(c => c.onclick = () => { role = c.dataset.role; syncRole(); err(''); });
  syncRole();
  // password toggle + generate + meter
  const pw = q('#ufPassword');
  q('#ufToggle').onclick = () => { pw.type = pw.type === 'password' ? 'text' : 'password'; q('#ufToggle').textContent = pw.type === 'password' ? '👁️' : '🙈'; };
  q('#ufGen').onclick = () => { pw.value = genPassword(12); pw.type = 'text'; q('#ufToggle').textContent = '🙈'; paintMeter(ov, pw.value); q('#ufPwHint').textContent = t('users.pwGenerated'); };
  pw.addEventListener('input', () => paintMeter(ov, pw.value));
  // email hint
  q('#ufEmail').addEventListener('input', function () { const v = this.value.trim(); const h = q('#ufEmailHint'); if (!v) { h.textContent = t('users.emailHint'); h.style.color = ''; } else if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { h.textContent = '✓ ' + t('users.emailValid'); h.style.color = 'var(--ok)'; } else { h.textContent = t('users.emailInvalid'); h.style.color = 'var(--bad)'; } });
  // merchant search filter
  const msel = q('#ufMerchant'); const allOpts = merchants.slice();
  q('#ufMerchantSearch').addEventListener('input', function () { const term = this.value.trim().toLowerCase(); msel.innerHTML = allOpts.filter(m => m.name.toLowerCase().includes(term)).map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join(''); q('#ufMerchantHint').textContent = msel.options.length ? '' : t('users.noMerchantMatch'); });
  q('#ufCancel').onclick = () => ov.remove();
  q('#ufCreate').onclick = async () => {
    err('');
    const label = q('#ufLabel').value.trim(), email = q('#ufEmail').value.trim(), password = pw.value;
    if (!label) return err(t('users.labelRequired'));
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err(t('users.emailInvalid'));
    if (email && password.length < 8) return err(t('users.needEmailPw'));
    if (!email && !password) return err(t('users.needEmailOrCode'));
    if (password && password.length < 8) return err(t('users.needEmailPw'));
    const body = { role, label, email, password };
    if (role !== 'provider') { body.merchant_id = msel.value; if (!body.merchant_id) return err(t('users.pickMerchant')); }
    const btn = q('#ufCreate'); btn.disabled = true; btn.textContent = t('users.creating');
    try {
      const r = await api('/api/provider/users', { method: 'POST', body });
      toast(t('users.created'), 'ok'); loadUsers();
      ov.firstChild.innerHTML = `<div style="text-align:center"><div style="width:60px;height:60px;border-radius:50%;background:var(--ok-bg);color:var(--ok);display:flex;align-items:center;justify-content:center;font-size:30px;margin:0 auto 12px">✓</div><h3 style="margin-bottom:6px">${t('users.successTitle')}</h3><p class="mini" style="margin-bottom:16px">${t('users.successSub')}</p>
        <div style="background:var(--soft);border:1.5px dashed var(--gold);border-radius:13px;padding:16px;text-align:start"><div class="mini" style="margin-bottom:7px">${t('users.codeIssued')}</div><div style="display:flex;gap:8px;align-items:center"><code class="mono ltr" style="flex:1;word-break:break-all;font-size:12.5px;background:#fff;border:1px solid var(--line);border-radius:9px;padding:10px">${esc(r.access_code)}</code><button class="btn sm" id="ufCopy">📋 ${t('users.copyCode')}</button></div>
        <div class="mini" style="margin-top:12px;line-height:1.8">${t('users.loginInstructions')}</div></div>
        <button class="btn" id="ufDone" style="margin-top:18px;width:100%">${t('users.done')}</button></div>`;
      ov.firstChild.style.maxWidth = '520px';
      ov.querySelector('#ufCopy').onclick = () => copyText(r.access_code);
      ov.querySelector('#ufDone').onclick = () => ov.remove();
    } catch (e) { err(e.message); btn.disabled = false; btn.textContent = t('users.create'); }
  };
}
async function resetUserPw(id) {
  const u = USERS.find(x => x.id === id);
  const ov = billModal(`<div style="display:flex;align-items:center;gap:12px;margin-bottom:14px"><div style="width:44px;height:44px;border-radius:13px;background:var(--gold);color:#3D2F0E;display:flex;align-items:center;justify-content:center;font-size:21px">🔑</div><div><h3>${t('users.resetPwTitle')}</h3><div class="mini">${esc(u ? (u.label || u.email || '') : '')}</div></div></div>
    <div class="field"><label>${t('users.newPassword')}</label><div style="display:flex;gap:7px"><input id="rpPw" class="ltr" type="password" style="flex:1" autocomplete="new-password"><button class="btn ghost sm" id="rpToggle" type="button">👁️</button><button class="btn ghost sm" id="rpGen" type="button">🎲</button></div>${pwMeterHTML()}<span class="hint">${t('users.passwordHint')}</span></div>
    <div id="rpErr" class="alert bad" style="display:none"></div>
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" id="rpSave" style="flex:1">${t('users.resetPw')}</button><button class="btn ghost" id="rpCancel">${t('bill.cancel')}</button></div>`);
  const q = s => ov.querySelector(s); const pw = q('#rpPw');
  q('#rpToggle').onclick = () => { pw.type = pw.type === 'password' ? 'text' : 'password'; q('#rpToggle').textContent = pw.type === 'password' ? '👁️' : '🙈'; };
  q('#rpGen').onclick = () => { pw.value = genPassword(12); pw.type = 'text'; q('#rpToggle').textContent = '🙈'; paintMeter(ov, pw.value); };
  pw.addEventListener('input', () => paintMeter(ov, pw.value));
  q('#rpCancel').onclick = () => ov.remove();
  q('#rpSave').onclick = async () => {
    if (pw.value.length < 8) { const e = q('#rpErr'); e.textContent = t('users.needEmailPw'); e.style.display = 'block'; return; }
    try {
      const r = await api('/api/provider/users/' + id, { method: 'PATCH', body: { password: pw.value } });
      ov.remove();
      /* تغيير كلمة سر الحساب الحالي يُبطل جلسته فورًا — وجّه لإعادة الدخول برسالة واضحة بدل خطأ غامض. */
      if (r && r.session_invalidated) { toast(t('users.selfPwChanged'), 'ok'); setTimeout(() => { location.href = '/provider-login.html?expired=1'; }, 1400); return; }
      toast(t('users.updated'), 'ok'); loadUsers();
    } catch (e) { const el = q('#rpErr'); el.textContent = e.message; el.style.display = 'block'; }
  };
}
async function toggleUser(u) { try { await api('/api/provider/users/' + u.id, { method: 'PATCH', body: { active: !u.active } }); toast(t('users.updated'), 'ok'); loadUsers(); } catch (e) { toast(e.message, 'bad'); } }
async function deleteUser(id) {
  const u = USERS.find(x => x.id === id);
  const ok = await confirmModal(t('users.deleteTitle'), t('users.deleteBody') + (u ? ' «' + (u.label || u.email || '') + '»' : ''), t('users.confirmDelete'), true);
  if (!ok) return;
  try { await api('/api/provider/users/' + id, { method: 'DELETE' }); toast(t('users.deleted'), 'ok'); loadUsers(); } catch (e) { toast(e.message, 'bad'); }
}
/* ----- Task-44 Part A: البانر الترويجي (Carousel + Spotlight) ----- */
async function loadBanners() {
  $('#bannerStats').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  $('#bannerBody').innerHTML = '<div class="skeleton" style="height:120px"></div>';
  try {
    const r = await api('/api/provider/banners'); BANNERS = r.banners || [];
    const active = BANNERS.filter(x => x.active).length, car = BANNERS.filter(x => x.display_type === 'carousel').length, spot = BANNERS.filter(x => x.display_type === 'spotlight').length;
    $('#bannerStats').innerHTML = stat(t('bnr.statTotal'), BANNERS.length, t('bnr.sub'), '🖼️') + stat(t('bnr.statActive'), active, t('bnr.active'), '✅') + stat(t('bnr.statCarousel'), car, t('bnr.carousel'), '🎠') + stat(t('bnr.statSpotlight'), spot, t('bnr.spotlight'), '🌟');
    renderBanners();
  } catch (e) { $('#bannerBody').innerHTML = '<div class="alert bad">' + esc(e.message) + '</div>'; }
}
function bnrTypeBadge(x) { return x.display_type === 'spotlight' ? badge(t('bnr.spotlight'), 'gold') : badge(t('bnr.carousel'), 'info'); }
function renderBanners() {
  const head = `<thead><tr><th>${t('bnr.thPreview')}</th><th>${t('bnr.thTitle')}</th><th>${t('bnr.thType')}</th><th>${t('bnr.thTarget')}</th><th>${t('bnr.thStatus')}</th><th>${t('bnr.thDates')}</th><th></th></tr></thead>`;
  const body = BANNERS.map(x => {
    const thumb = x.image_data ? `<img src="${x.image_data}" style="width:90px;height:34px;object-fit:cover;border-radius:7px;border:1px solid var(--line)">` : '<div style="width:90px;height:34px;border-radius:7px;background:var(--soft);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;font-size:16px">🖼️</div>';
    const target = x.target_merchant_id ? t('bnr.specific') : t('bnr.allMerchants');
    const dates = (x.starts_at || x.expires_at) ? `<span class="mini">${x.starts_at ? fmtDate(x.starts_at) : '…'} ← ${x.expires_at ? fmtDate(x.expires_at) : '…'}</span>` : '<span class="mini">' + t('bnr.always') + '</span>';
    const actions = `<button class="btn xs ghost b-edit" data-id="${x.id}">${t('bill.edit')}</button><button class="btn xs ghost b-toggle" data-id="${x.id}">${x.active ? t('bill.deactivate') : t('bill.activate')}</button><button class="btn xs danger b-del" data-id="${x.id}">${t('bill.delete')}</button>`;
    return `<tr><td>${thumb}</td><td class="name">${esc(x.title)}${x.subtitle ? '<div class="mini">' + esc(x.subtitle) + '</div>' : ''}</td><td>${bnrTypeBadge(x)}${x.display_type === 'carousel' ? '<div class="mini">#' + x.slide_order + '</div>' : ''}</td><td class="mini">${target}</td><td>${x.active ? badge(t('bnr.active'), 'ok') : badge(t('bnr.inactive'), 'neutral')}</td><td>${dates}</td><td class="rowactions">${actions}</td></tr>`;
  }).join('');
  $('#bannerBody').innerHTML = `<table class="data" style="min-width:900px">${head}<tbody>${body || `<tr><td colspan="7"><div class="empty">${t('bnr.none')}</div></td></tr>`}</tbody></table>`;
  $$('#bannerBody .b-edit').forEach(b => b.onclick = () => { const x = BANNERS.find(r => r.id === b.dataset.id); if (x) showBannerForm(x); });
  $$('#bannerBody .b-toggle').forEach(b => b.onclick = () => { const x = BANNERS.find(r => r.id === b.dataset.id); if (x) toggleBanner(x); });
  $$('#bannerBody .b-del').forEach(b => b.onclick = () => deleteBanner(b.dataset.id));
}
function showBannerForm(b) {
  b = b || {};
  let imgData = b.image_data || null, dtype = b.display_type || 'carousel';
  const secH = (icon, key) => `<div class="bnsec-h"><span class="si">${icon}</span><span>${t(key)}</span><span class="ln"></span></div>`;
  const ov = billModal(`<div class="bngrid">
    <div class="bnmain">
      <div class="bnhead"><div class="hic">🖼️</div><div><h3>${b.id ? t('bnr.edit') : t('bnr.add')}</h3><div class="mini">${t('bnr.formSub')}</div></div></div>
      <div class="bnsec">${secH('🎯', 'bnr.secType')}
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px" id="bnTypeWrap">
          <div class="btype" data-type="carousel"><div class="ti">🎠</div><b>${t('bnr.carousel')}</b><div class="mini">${t('bnr.carouselDesc')}</div></div>
          <div class="btype" data-type="spotlight"><div class="ti">🌟</div><b>${t('bnr.spotlight')}</b><div class="mini">${t('bnr.spotlightDesc')}</div></div>
        </div>
      </div>
      <div class="bnsec">${secH('🖼️', 'bnr.secImage')}
        <div class="bnimg" id="bnImgBox">
          <div class="prev" id="bnImgPrev">${t('bnr.noImage')}</div>
          <div class="acts"><label class="btn sm" style="cursor:pointer">${t('bnr.upload')}<input type="file" id="bnFile" accept="image/*" style="display:none"></label><button class="btn sm ghost" id="bnSample" type="button">${t('bnr.useSample')}</button><button class="btn sm ghost" id="bnClear" type="button">${t('bnr.removeImg')}</button></div>
          <div class="hint" style="margin-top:9px">${t('bnr.imgHint')}</div>
        </div>
      </div>
      <div class="bnsec">${secH('✍️', 'bnr.secContent')}
        <div class="field"><label>${t('bnr.titleField')} *</label><input id="bnTitle" maxlength="120" value="${esc(b.title || '')}" placeholder="${t('bnr.titlePh')}"></div>
        <div class="field"><label>${t('bnr.subtitle')}</label><input id="bnSubtitle" maxlength="200" value="${esc(b.subtitle || '')}" placeholder="${t('bnr.subtitlePh')}"></div>
        <div class="bnrow">
          <div class="field"><label>${t('bnr.cta')}</label><input id="bnCta" maxlength="40" value="${esc(b.cta_text || '')}" placeholder="${t('bnr.ctaPh')}"></div>
          <div class="field"><label>${t('bnr.link')}</label><input id="bnLink" class="ltr" maxlength="300" value="${esc(b.link_url || '')}" placeholder="/pay?plan=ibdaa"></div>
        </div>
      </div>
      <div class="bnsec">${secH('📅', 'bnr.secSchedule')}
        <div class="bnrow">
          <div class="field" id="bnOrderField"><label>${t('bnr.order')}</label><input id="bnOrder" class="ltr" type="number" min="1" value="${b.slide_order || 1}"><span class="hint">${t('bnr.orderHint')}</span></div>
          <div class="field"><label>${t('bnr.target')}</label><select id="bnTarget"><option value="">${t('bnr.allMerchants')}</option></select></div>
        </div>
        <div class="bnrow">
          <div class="field"><label>${t('bnr.starts')}</label><input id="bnStarts" class="ltr" type="date" value="${b.starts_at ? String(b.starts_at).slice(0, 10) : ''}"></div>
          <div class="field"><label>${t('bnr.expires')}</label><input id="bnExpires" class="ltr" type="date" value="${b.expires_at ? String(b.expires_at).slice(0, 10) : ''}"></div>
        </div>
        <label class="bnswitch"><input type="checkbox" id="bnActive" ${b.active === false ? '' : 'checked'}><span class="track"></span><span class="swl"><b>${t('bnr.activeNow')}</b><span>${t('bnr.activeHint')}</span></span></label>
      </div>
      <div class="bnfoot"><button class="btn" id="bnSave" style="flex:1">${b.id ? t('bill.save') : t('bnr.create')}</button><button class="btn ghost" id="bnCancel">${t('bill.cancel')}</button></div>
      <div id="bnResult" style="margin-top:12px"></div>
    </div>
    <div class="bnpreview">
      <div class="pvh">👁️ ${t('bnr.livePreview')}</div>
      <div class="pvbox"><div id="bnLive"></div></div>
      <div class="pvhint" id="bnPvHint"></div>
    </div>
  </div>`);
  ov.firstChild.style.maxWidth = '900px';
  const q = s => ov.querySelector(s);
  api('/api/provider/merchants').then(r => { const sel = q('#bnTarget'); (r.rows || []).forEach(m => { const o = document.createElement('option'); o.value = m.id; o.textContent = m.name; if (b.target_merchant_id === m.id) o.selected = true; sel.appendChild(o); }); }).catch(() => {});
  function syncType() {
    $$('#bnTypeWrap .btype').forEach(c => { const on = c.dataset.type === dtype; c.style.borderColor = on ? 'var(--green)' : 'var(--line)'; c.style.background = on ? 'var(--soft)' : '#fff'; });
    q('#bnOrderField').style.display = dtype === 'carousel' ? 'block' : 'none';
    q('#bnPvHint').innerHTML = dtype === 'carousel' ? t('bnr.previewHintCarousel') : t('bnr.previewHintSpotlight');
    livePreview();
  }
  $$('#bnTypeWrap .btype').forEach(c => c.onclick = () => { dtype = c.dataset.type; syncType(); });
  function setImg(d) { imgData = d; const p = q('#bnImgPrev'), box = q('#bnImgBox'); if (d) { p.style.backgroundImage = 'url(' + d + ')'; p.textContent = ''; box.classList.add('has'); } else { p.style.backgroundImage = 'none'; p.textContent = t('bnr.noImage'); box.classList.remove('has'); } livePreview(); }
  q('#bnFile').onchange = function () { const f = this.files[0]; if (!f) return; if (f.size > 400000) { toast(t('bnr.imgTooBig'), 'bad'); this.value = ''; return; } const rd = new FileReader(); rd.onload = () => setImg(rd.result); rd.readAsDataURL(f); };
  q('#bnSample').onclick = async () => { try { const resp = await fetch('/assets/img/sample-banner.jpg'); const blob = await resp.blob(); const rd = new FileReader(); rd.onload = () => { setImg(rd.result); if (!q('#bnTitle').value) { q('#bnTitle').value = t('bnr.sampleTitle'); q('#bnSubtitle').value = t('bnr.sampleSub'); q('#bnCta').value = t('bnr.sampleCta'); q('#bnLink').value = '/pay'; livePreview(); } }; rd.readAsDataURL(blob); } catch (e) { toast(t('bnr.sampleFail'), 'bad'); } };
  q('#bnClear').onclick = () => setImg(null);
  function livePreview() {
    const title = q('#bnTitle').value || t('bnr.titlePh'), sub = q('#bnSubtitle').value, cta = q('#bnCta').value;
    const bg = imgData ? 'background-image:url(' + imgData + ');background-size:cover;background-position:center' : 'background:linear-gradient(120deg,#0E4436,#1A6B54)';
    if (dtype === 'spotlight') {
      q('#bnLive').innerHTML = '<div style="background:rgba(14,36,30,.5);padding:16px;display:flex;justify-content:center"><div style="width:230px;background:#fff;border-radius:13px;overflow:hidden;box-shadow:0 12px 30px rgba(0,0,0,.25)"><div style="height:104px;' + bg + '"></div><div style="padding:13px;text-align:center"><div style="font-weight:800;color:var(--green);font-size:13.5px;line-height:1.4">' + esc(title) + '</div>' + (sub ? '<div class="mini" style="margin:5px 0;line-height:1.6">' + esc(sub) + '</div>' : '') + (cta ? '<div style="margin-top:9px;background:var(--green);color:#fff;border-radius:99px;padding:6px 14px;font-size:11px;font-weight:700;display:inline-block">' + esc(cta) + '</div>' : '') + '</div></div></div>';
    } else {
      q('#bnLive').innerHTML = '<div style="height:134px;position:relative;' + bg + '"><div style="position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:13px 15px;max-width:74%;background:linear-gradient(90deg,rgba(14,68,54,.85),rgba(14,68,54,.5) 60%,transparent)"><div style="color:#fff;font-weight:800;font-size:13px;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">' + esc(title) + '</div>' + (sub ? '<div style="color:#EAF3EE;font-size:10px;margin:4px 0 8px;line-height:1.5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(sub) + '</div>' : '') + (cta ? '<div style="align-self:flex-start;background:#fff;color:var(--green);border-radius:99px;padding:5px 12px;font-size:10.5px;font-weight:800">' + esc(cta) + '</div>' : '') + '</div><div style="position:absolute;bottom:8px;inset-inline-start:50%;transform:translateX(50%);display:flex;gap:5px"><i style="width:16px;height:6px;border-radius:99px;background:#fff"></i><i style="width:6px;height:6px;border-radius:50%;background:rgba(255,255,255,.5)"></i></div></div>';
    }
  }
  ['#bnTitle', '#bnSubtitle', '#bnCta'].forEach(s => q(s).addEventListener('input', livePreview));
  syncType(); setImg(imgData);
  q('#bnCancel').onclick = () => ov.remove();
  q('#bnSave').onclick = async () => {
    const body = { title: q('#bnTitle').value.trim(), subtitle: q('#bnSubtitle').value.trim(), cta_text: q('#bnCta').value.trim(), link_url: q('#bnLink').value.trim(), image_data: imgData, display_type: dtype, slide_order: q('#bnOrder').value, target_merchant_id: q('#bnTarget').value, starts_at: q('#bnStarts').value, expires_at: q('#bnExpires').value, active: q('#bnActive').checked };
    if (!body.title) return toast(t('bnr.needTitle'), 'bad');
    const btn = q('#bnSave'); btn.disabled = true;
    try { if (b.id) await api('/api/provider/banners/' + b.id, { method: 'PATCH', body }); else await api('/api/provider/banners', { method: 'POST', body }); toast(b.id ? t('bnr.updated') : t('bnr.created'), 'ok'); ov.remove(); loadBanners(); } catch (e) { toast(e.message, 'bad'); btn.disabled = false; }
  };
}
async function toggleBanner(x) { try { await api('/api/provider/banners/' + x.id, { method: 'PATCH', body: { active: !x.active } }); toast(t('bnr.updated'), 'ok'); loadBanners(); } catch (e) { toast(e.message, 'bad'); } }
async function deleteBanner(id) { if (!confirm(t('bnr.deleteConfirm'))) return; try { await api('/api/provider/banners/' + id, { method: 'DELETE' }); toast(t('bnr.deleted'), 'ok'); loadBanners(); } catch (e) { toast(e.message, 'bad'); } }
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
  let dtype = 'percent';
  const secH = (icon, key) => `<div class="bnsec-h"><span class="si">${icon}</span><span>${t(key)}</span><span class="ln"></span></div>`;
  const ov = billModal(`
    <div class="bnhead"><div class="hic" style="background:var(--gold);color:#3D2F0E">🎟️</div><div><h3>${t('disc.add')}</h3><div class="mini">${t('disc.formSub')}</div></div></div>
    <div class="bnsec">${secH('🏷️', 'disc.secCode')}
      <div class="field"><label>${t('disc.code')} *</label><div style="display:flex;gap:8px"><input id="dcCode" class="ltr" placeholder="CR27" maxlength="40" style="flex:1;text-transform:uppercase;letter-spacing:.05em;font-weight:700"><button class="btn ghost sm" id="dcGen" type="button" title="${t('disc.generate')}">🎲</button></div><span class="hint">${t('disc.codeHint')}</span></div>
    </div>
    <div class="bnsec">${secH('💰', 'disc.secValue')}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px" id="dcTypeWrap">
        <div class="btype" data-type="percent"><div class="ti" style="font-size:22px;font-weight:800;color:var(--gold-deep)">٪</div><b>${t('disc.percent')}</b><div class="mini">${t('disc.percentDesc')}</div></div>
        <div class="btype" data-type="fixed"><div class="ti" style="font-size:18px;font-weight:800;color:var(--gold-deep)">ر.س</div><b>${t('disc.fixed')}</b><div class="mini">${t('disc.fixedDesc')}</div></div>
      </div>
      <div class="field"><label>${t('disc.value')} *</label><div style="display:flex;align-items:center;gap:9px"><input id="dcValue" class="ltr" type="number" min="0" step="0.01" placeholder="27" style="flex:1"><span id="dcUnit" style="font-weight:800;color:var(--green);min-width:34px">٪</span></div></div>
      <div id="dcCalc" style="background:var(--soft);border:1px solid var(--line);border-radius:11px;padding:11px 13px;font-size:12.5px"></div>
    </div>
    <div class="bnsec">${secH('⚙️', 'disc.secLimits')}
      <div class="bnrow">
        <div class="field"><label>${t('disc.maxUses')}</label><input id="dcMax" class="ltr" type="number" min="1" placeholder="${t('disc.unlimited')}"></div>
        <div class="field"><label>${t('disc.expires')}</label><input id="dcExp" class="ltr" type="date"></div>
      </div>
      <div class="field"><label>${t('disc.desc')}</label><input id="dcDesc" maxlength="200" placeholder="${t('disc.descPh')}"></div>
      <label class="bnswitch"><input type="checkbox" id="dcActive" checked><span class="track"></span><span class="swl"><b>${t('disc.activeNow')}</b><span>${t('disc.activeHint')}</span></span></label>
    </div>
    <div class="bnfoot"><button class="btn" id="dcCreate" style="flex:1">${t('disc.create')}</button><button class="btn ghost" id="dcCancel">${t('bill.cancel')}</button></div>
    <div id="dcResult" style="margin-top:12px"></div>`);
  ov.firstChild.style.maxWidth = '560px';
  const q = s => ov.querySelector(s);
  function syncType() { $$('#dcTypeWrap .btype').forEach(c => { const on = c.dataset.type === dtype; c.style.borderColor = on ? 'var(--green)' : 'var(--line)'; c.style.background = on ? 'var(--soft)' : '#fff'; }); q('#dcUnit').textContent = dtype === 'percent' ? '٪' : t('bill.sar'); calc(); }
  $$('#dcTypeWrap .btype').forEach(c => c.onclick = () => { dtype = c.dataset.type; syncType(); });
  function calc() {
    const v = parseFloat(q('#dcValue').value) || 0, base = 349;
    let d = dtype === 'percent' ? base * Math.min(v, 100) / 100 : Math.min(v, base); d = Math.round(d * 100) / 100; const f = Math.round((base - d) * 100) / 100;
    q('#dcCalc').innerHTML = '<div class="mini" style="margin-bottom:5px">' + t('disc.previewExample') + '</div><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="mono" style="text-decoration:line-through;color:var(--muted)">' + num(base) + ' ' + t('bill.sar') + '</span><span style="color:var(--gold-deep);font-weight:700">− ' + num(d) + '</span><span style="color:var(--green);font-weight:800;font-size:15px" class="mono">' + num(f) + ' ' + t('bill.sar') + '</span></div>';
  }
  q('#dcValue').addEventListener('input', calc);
  q('#dcGen').onclick = () => { const a = new Uint32Array(6); crypto.getRandomValues(a); const ch = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 6; i++) c += ch[a[i] % ch.length]; q('#dcCode').value = c; };
  syncType();
  q('#dcCancel').onclick = () => ov.remove();
  q('#dcCreate').onclick = async () => {
    const body = { code: q('#dcCode').value.trim(), type: dtype, value: q('#dcValue').value, max_uses: q('#dcMax').value, expires_at: q('#dcExp').value, description: q('#dcDesc').value.trim(), active: q('#dcActive').checked };
    if (!body.code || body.value === '') return toast(t('disc.needFields'), 'bad');
    const btn = q('#dcCreate'); btn.disabled = true;
    try { await api('/api/provider/discount-codes', { method: 'POST', body }); toast(t('disc.created'), 'ok'); ov.remove(); loadDiscounts(); } catch (e) { toast(e.message, 'bad'); btn.disabled = false; }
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
    const selfActivated = SIGNUPS.filter(x => x.status === 'approved' && x.merchant_id).length;
  const autoInMerchants = (window.__pvAutoCount != null ? window.__pvAutoCount : null);
  $('#signupStats').innerHTML = stat(t('signups.statTotal'), SIGNUPS.length, t('signups.sub'), '📝')
    + stat(t('signups.statPending'), pending, t('signups.pending'), '⏳')
    + stat(t('signups.statApproved'), approved, t('signups.approved'), '✅')
    + stat('انضموا ذاتيًا', autoInMerchants != null ? autoInMerchants : selfActivated, 'بدأوا التجربة فورًا بلا موافقة', '⚡');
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
  /* v68: توضيح صريح — التسجيل الذاتي لا يخلّف طلبًا معلّقًا؛ التجربة تبدأ فورًا */
  const pendingN = SIGNUPS.filter(x => x.status === 'pending').length;
  const _self = `<div class="alert ok" style="margin-bottom:12px">⚡ <b>التسجيل الذاتي يبدأ التجربة فورًا</b> — لا يمرّ بحالة «معلّق» ولا يحتاج موافقة. الطلبات المعلّقة تظهر هنا فقط إن أُوقف التفعيل الذاتي أو أُنشئ طلب من نموذج «تسجيل تاجر» اليدوي. المعلّق الآن: <b class="mono">${num(pendingN)}</b></div>`;
  $('#signupBody').innerHTML = _self + `<table class="data" style="min-width:880px">${head}<tbody>${body || `<tr><td colspan="7"><div class="empty">${t('signups.noSignups')}</div></td></tr>`}</tbody></table>`;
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
/* ----- تحليلات التسويق (خصوصية أولًا): تستهلك /api/provider/analytics ----- */
async function loadAnalytics() {
  const days = Number($('#anDays').value || 30);
  $('#anStats').innerHTML = '<div class="skeleton" style="height:90px;grid-column:1/-1"></div>';
  let r;
  try { r = await api('/api/provider/analytics?days=' + days); }
  catch (e) { $('#anStats').innerHTML = `<div class="alert bad" style="grid-column:1/-1">${esc(e.message)}</div>`; return; }
  const x = r.totals;
  const convCard = `<div class="stat"><div class="kpi-ic">🎯</div><div class="l">${t('an.conv')}</div><div class="v mono">${num(x.conversion)}%</div><div class="d">${t('an.convSub')}</div></div>`;
  $('#anStats').innerHTML =
    stat(t('an.pageviews'), x.pageviews, t('an.days') + ': ' + num(r.days), '👁️') +
    stat(t('an.visitors'), x.visitors, '', '🧭') + convCard +
    stat(t('an.events'), x.events, num(x.signup_start) + ' ← ' + num(x.signup_complete), '⚡');
  const f = r.funnel, fkeys = ['pageview', 'plan_view', 'signup_start', 'checkout_start', 'signup_complete'];
  const fmax = Math.max(1, ...fkeys.map(k => f[k] || 0));
  $('#anFunnel').innerHTML = (x.events === 0 ? `<div class="empty" style="margin-bottom:10px">${t('an.none')}</div>` : '') +
    '<div class="hbar">' + fkeys.map(k => `<div class="row"><span>${t('an.ev.' + k)}</span><div class="track"><div class="fill" style="width:${Math.round((f[k] || 0) / fmax * 100)}%"></div></div><span class="n">${num(f[k] || 0)}</span></div>`).join('') + '</div>';
  const planMap = {}; (r.by_plan || []).forEach(p => { planMap[p.key] = p.count; });
  $('#anPlan').innerHTML = hbars(planMap, { seed: planName('seed'), athar: planName('athar'), ibdaa: planName('ibdaa'), chains: planName('chains') });
  const srows = (r.series || []).map(d => `<tr><td class="mini">${d.day}</td><td class="mono">${num(d.pageviews)}</td><td class="mono">${num(d.visitors)}</td></tr>`).join('');
  $('#anSeries').innerHTML = `<div class="tablewrap" style="max-height:300px;overflow:auto"><table class="data" style="min-width:0"><thead><tr><th>${t('an.day')}</th><th>${t('an.pageviews')}</th><th>${t('an.visitors')}</th></tr></thead><tbody>${srows}</tbody></table></div>`;
  const prows = (r.top_paths || []).map(p => `<tr><td class="mini" style="direction:ltr;text-align:left">${esc(p.key)}</td><td class="mono">${num(p.count)}</td></tr>`).join('');
  $('#anPaths').innerHTML = prows ? `<div class="tablewrap" style="overflow-x:auto"><table class="data" style="min-width:0"><thead><tr><th>${t('an.path')}</th><th>${t('an.views')}</th></tr></thead><tbody>${prows}</tbody></table></div>` : `<div class="empty">${t('an.none')}</div>`;
  const rrows = (r.top_refs || []).map(p => `<tr><td class="mini" style="direction:ltr;text-align:left">${esc(p.key)}</td><td class="mono">${num(p.count)}</td></tr>`).join('');
  $('#anRefs').innerHTML = rrows ? `<div class="tablewrap" style="overflow-x:auto"><table class="data" style="min-width:0"><thead><tr><th>${t('an.ref')}</th><th>${t('an.views')}</th></tr></thead><tbody>${rrows}</tbody></table></div>` : `<div class="empty">${t('an.direct')}</div>`;
}
async function loadOverview() {
  const r = await api('/api/provider/overview'); const x = r.totals;
  /* عدد من انضم ذاتيًا (بلا موافقة) — يُستخدم في صفحة الطلبات */
  window.__pvAutoCount = (r.merchants || []).filter(m => String(m.provider_notes || '').includes('تسجيل ذاتي')).length;
  $('#pvStats').innerHTML = stat(t('pv.merchants'), x.merchants, t('pv.activeTrial', { a: num(x.active), t: num(x.trial) }), '🏬') + stat(t('pv.customers'), x.customers, t('pv.acrossPlatform'), '👥') + stat(t('pv.activeCards'), x.cards, t('pv.walletCards'), '💳') + stat(t('pv.stampsToday'), x.stamps_today, t('pv.allMerchants'), '🔖') + stat(t('pv.linksActivated'), x.links_activated, t('pv.cardsLive'), '🔗');
  $('#pvPlans').innerHTML = hbars(r.plans, { seed: planName('seed'), athar: planName('athar'), ibdaa: planName('ibdaa'), chains: planName('chains') });
  $('#pvTotals').innerHTML = `<div class="kv"><span class="k">${t('pv.active')}</span><span class="v mono">${num(x.active)}</span><span class="k">${t('pv.trial')}</span><span class="v mono">${num(x.trial)}</span><span class="k">${t('pv.suspended')}</span><span class="v mono">${num(x.suspended)}</span><span class="k">${t('pv.customers')}</span><span class="v mono">${num(x.customers)}</span><span class="k">${t('pv.activeCards')}</span><span class="v mono">${num(x.cards)}</span></div>`;
  $('#pvMerchants').innerHTML = merchantTable(r.merchants); bindMerchantRows('#pvMerchants');
  const bk = $('#pvBackup'); if (bk) bk.onclick = async () => { try { const rr = await fetch('/api/provider/backup', { headers: { 'X-Basma-Client': 'portal' }, credentials: 'same-origin' }); if (!rr.ok) throw new Error('fail'); const blob = await rr.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'basma-backup-' + new Date().toISOString().slice(0, 10) + '.json'; document.body.appendChild(a); a.click(); a.remove(); toast(t('pv.backupDone'), 'ok'); } catch (e) { toast(t('toast.loadFail'), 'bad'); } };
  const pg = $('#pvPurge'); if (pg) pg.onclick = async () => { if (!confirm(t('pv.purgeConfirm'))) return; try { const rr = await api('/api/provider/purge-expired', { method: 'POST', body: {} }); toast(t('pv.purged', { n: num(rr.count) }), 'ok'); loadOverview(); loadMerchants(); } catch (e) { toast(e.message, 'bad'); } };
}
/* ═══ v68: لوحة قيادة الاشتراكات ═══ */
const SAR = n => `${num(Math.round(Number(n) || 0))} ر.س`;
const STATE_META = {
  trial:   { label: 'تجربة سارية',  cls: 'info' },
  active:  { label: 'مدفوع ساري',   cls: 'ok' },
  grace:   { label: 'فترة سماح',    cls: 'warn' },
  expired: { label: 'منتهٍ بلا دفع', cls: 'bad' },
  free:    { label: 'بذرة مجانية',  cls: 'ok' },
  suspended: { label: 'موقوف',      cls: 'bad' },
  archived: { label: 'مؤرشف',       cls: 'neutral' }
};
function stPill(s) { const m = STATE_META[s] || { label: s, cls: 'neutral' }; return `<span class="pill-x ${m.cls}">${esc(m.label)}</span>`; }
function fmtShort(d) { return d ? new Date(d).toLocaleDateString(dateLoc(), { month: 'short', day: 'numeric' }) : '—'; }

/* ═══ v69: «انتبه لي» — ثلاث بطاقات تنفيذية أعلى اللوحة:
   ١) منتهٍ ولم يدفع  ٢) تجربة تنتهي خلال ٧ أيام  ٣) عقد ساري ينتهي خلال ١٤ يومًا. ═══ */
function renderWatch(r) {
  const box = $('#revWatch');
  if (!box) return;
  const T = r.totals || {};
  const cards = [
    { n: (r.overdue || []).length, icon: '⛔', title: 'منتهٍ ولم يدفع', sub: 'أوقف الميزات المدفوعة — البيانات سليمة', tone: 'bad', href: '#revOverdue' },
    { n: (r.trials_ending || []).length, icon: '⏳', title: 'تجربة تنتهي خلال ٧ أيام', sub: `فترة السماح ${num(r.grace_days)} أيام بعدها`, tone: 'warn', href: '#revTrials' },
    { n: T.renewals_14d || 0, icon: '🔁', title: 'عقد ساري ينتهي خلال ١٤ يومًا', sub: 'جدّده قبل الانقطاع', tone: 'ok', href: '#revRenewals' }
  ];
  box.innerHTML = cards.map(c => `
    <a class="watch-card ${c.tone}" href="${c.href}" data-jump>
      <div class="wc-top"><span class="wc-ico">${c.icon}</span><b class="wc-n">${num(c.n)}</b></div>
      <div class="wc-t">${esc(c.title)}</div>
      <div class="wc-s">${esc(c.sub)}</div>
      <span class="wc-go">عرض ↓</span>
    </a>`).join('')
    + `<div class="watch-card neutral"><div class="wc-top"><span class="wc-ico">📨</span><b class="wc-n">${num((T.pending_requests || 0))}</b></div>
        <div class="wc-t">طلب دفع معلّق</div><div class="wc-s">لم يُؤكَّد بعد — لن يدخل الإيراد قبل التأكيد</div>
        <a class="wc-go" href="#subs" data-goto="subs">فتح الاشتراكات ←</a></div>`
    + `<div class="watch-card neutral"><div class="wc-top"><span class="wc-ico">🧪</span><b class="wc-n" style="font-size:15px">تجربة كاملة</b></div>
        <div class="wc-t">اختبر المسار بنفسك</div><div class="wc-s">تسجيل → تجربة → حساب → نسخ رابط → طلب دفع</div>
        <div style="display:flex;gap:6px;margin-top:6px"><a class="wc-go" href="/try?plan=athar" target="_blank" rel="noopener">/try</a><a class="wc-go" href="/merchant.html#plan" target="_blank" rel="noopener">بوابة التاجر</a><a class="wc-go" href="/provider-login.html" target="_blank" rel="noopener">دخول المزوّد</a></div></div>`;
  box.querySelectorAll('[data-jump]').forEach(a => a.addEventListener('click', ev => {
    ev.preventDefault(); const el = $(a.getAttribute('href')); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));
  const go = box.querySelector('[data-goto]'); if (go) go.addEventListener('click', ev => { ev.preventDefault(); location.hash = '#subs'; showPage('subs'); });
}
/* تنفيذ الإجراءات من الجداول: تذكير فوري أو تمديد عقد */
function bindRevActions() {
  const root = $('#page-overview');
  if (!root || root.__revBound) return; root.__revBound = true;
  root.addEventListener('click', async ev => {
    const rem = ev.target.closest('[data-remind]'), ren = ev.target.closest('[data-renew]');
    if (!rem && !ren) return;
    ev.preventDefault();
    const btn = rem || ren;
    const id = btn.dataset.remind || btn.dataset.renew;
    btn.disabled = true; const old = btn.textContent;
    try {
      if (rem) {
        btn.textContent = '…يُرسل';
        const stage = await (async () => {
          const rw = await api('/api/provider/revenue');
          const row = (rw.rows || []).find(x => x.id === id);
          if (!row) return 'expired_1';
          return row.state === 'trial' ? (row.days_left <= 1 ? 'trial_1' : 'trial_7') : row.days_since <= 2 ? 'expired_1' : row.days_since <= 8 ? 'expired_7' : 'expired_14';
        })();
        const out = await api('/api/provider/reminders/send', { method: 'POST', body: { merchant_id: id, stage, channel: 'email' } });
        toast(out.email === 'sent' ? 'أُرسل التذكير بالبريد ✅' : (out.email ? `البريد: ${out.email}` : 'لم يُرسل — راجع بريد التاجر'), out.email === 'sent' ? 'ok' : 'warn');
        if (out.whatsapp_link) window.__lastWa = out.whatsapp_link;
      } else {
        btn.textContent = '…يُمدّد';
        const days = Number(btn.dataset.days || 30);
        const out = await api('/api/provider/merchants/renew', { method: 'POST', body: { merchant_id: id, days, from: 'end' } });
        toast(`مُدّد العقد ${num(out.days)} يومًا — ينتهي ${fmtShort(out.ends)}`, 'ok');
      }
    } catch (e) { toast(e.message || 'تعذّر التنفيذ', 'bad'); }
    finally { btn.disabled = false; btn.textContent = old; await loadRevenue().catch(() => {}); }
  });
}

/* ═══ v71: لوحة الأتمتة — معاينة ما سيحدث + سجل ما حدث ═══
   الفكرة: المزوّد يرى الأتمتة تعمل أمامه، لا يثق بوعد بأنها تعمل. */
const AUTO_LABEL = {
  trial_started:'بدأت تجربة', trial_7:'تذكير: ٧ أيام للتجربة', trial_3:'تذكير: ٣ أيام للتجربة', trial_1:'تذكير: التجربة تنتهي غدًا',
  grace_note:'دخل فترة السماح', expired_1:'انتهى الاشتراك', expired_7:'أسبوع على الانتهاء', expired_14:'أسبوعان على الانتهاء',
  renew_7:'تذكير: العقد ينتهي بعد أسبوع', renew_3:'تذكير: العقد ينتهي بعد ٣ أيام', renew_1:'تذكير: العقد ينتهي غدًا'
};
const AUTO_REASON = { no_email:'لا بريد مسجّل للتاجر', already:'أُرسل مسبقًا في هذه الدورة', cap:'بلغ سقف البريد اليومي', email_off:'إعداد البريد غير مكتمل', send_failed:'فشل إرسال البريد', too_soon:'أُرسل له قبل قليل' };
async function loadAutomation() {
  const box = $('#autoPreview'); if (!box) return;
  try {
    const r = await api('/api/provider/automation/preview');
    const upcoming = (r.reminders || []);
    const trials = (r.started_trials || []);
    const renewReq = (r.auto_renewed || []);
    const skipped = (r.skipped || []).filter(s => s.reason !== 'already');
    box.innerHTML = `
      <div class="stats" style="margin-bottom:10px">
        <div class="stat"><b class="mono-x">${num(upcoming.length)}</b><span>تذكير مستحق الآن</span></div>
        <div class="stat"><b class="mono-x">${num(trials.length)}</b><span>تجربة ستبدأ تلقائيًا</span></div>
        <div class="stat"><b class="mono-x">${num(renewReq.length)}</b><span>طلب تجديد سيُنشأ</span></div>
        <div class="stat"><b class="mono-x">${num(skipped.length)}</b><span>حالة تحتاج انتباهك</span></div>
      </div>
      ${upcoming.length ? `<div class="tablewrap"><table class="data" style="min-width:0"><thead><tr><th>التاجر</th><th>ما سيُرسل</th><th>الحالة</th></tr></thead><tbody>
        ${upcoming.map(x => `<tr><td class="name">${esc(x.name)}</td><td class="mini">${esc(AUTO_LABEL[x.stage] || x.stage)}</td><td>${stPill(x.state || 'trial')}</td></tr>`).join('')}
      </tbody></table></div>` : `<div class="empty" style="padding:12px 0">لا تذكيرات مستحقة في هذه الساعة — وهذا طبيعي</div>`}
      ${skipped.length ? `<div class="mini" style="margin-top:8px">تحتاج انتباهك: ${skipped.map(x => `${esc(x.name)} — ${esc(AUTO_REASON[x.reason] || x.reason)}`).join(' · ')}</div>` : ''}`;
    const st = $('#autoStamp'); if (st) st.textContent = 'آخر معاينة: ' + new Date().toLocaleTimeString('ar-SA-u-nu-latn', { hour:'2-digit', minute:'2-digit' });
  } catch (e) {
    box.innerHTML = `<div class="alert bad">${esc(e.message || 'تعذّرت المعاينة')}</div>`;
  }
  /* سجل التذكيرات الحقيقي */
  const log = $('#autoLog');
  if (log) {
    try {
      const r = await api('/api/provider/subscriptions');
      const rows = (r.rows || []).filter(x => x.last_reminder);
      log.innerHTML = rows.length
        ? `<div class="tablewrap"><table class="data" style="min-width:0"><thead><tr><th>التاجر</th><th>المرحلة</th><th>القناة</th><th>متى</th></tr></thead><tbody>${rows.slice(0, 20).map(x => `<tr><td class="name">${esc(x.name)}</td><td class="mini">${esc(AUTO_LABEL[x.last_reminder.stage] || x.last_reminder.stage)}</td><td class="mini">${esc(x.last_reminder.channel || '—')}</td><td class="mini">${esc(fmtShort(x.last_reminder.at))}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="empty" style="padding:12px 0">لم يُرسل شيء بعد — أول تذكير سيظهر هنا بعد تشغيل الأتمتة</div>`;
    } catch (e) { log.innerHTML = `<div class="mini">${esc(e.message)}</div>`; }
  }
}
function bindAutomation() {
  const run = $('#autoRun'); if (!run || run.__b) return; run.__b = true;
  run.addEventListener('click', async () => {
    if (!confirm('تشغيل الأتمتة الآن؟ ستُرسل التذكيرات المستحقة وتُنشأ طلبات التجديد.')) return;
    run.disabled = true; const old = run.textContent; run.textContent = '…يعمل';
    try {
      const r = await api('/api/provider/automation/run', { method: 'POST', body: {} });
      const parts = [];
      if (r.reminders && r.reminders.length) parts.push(`${r.reminders.length} تذكير أُرسل`);
      if (r.started_trials && r.started_trials.length) parts.push(`${r.started_trials.length} تجربة بدأت`);
      if (r.auto_renewed && r.auto_renewed.length) parts.push(`${r.auto_renewed.length} طلب تجديد أُنشئ`);
      $('#autoResult').innerHTML = `<div class="alert ${parts.length ? 'ok' : 'info'}">${parts.length ? '✅ ' + parts.join(' · ') : 'لا شيء مستحق الآن — لا حاجة لأي إجراء'}</div>`;
      await loadAutomation(); await loadRevenue().catch(() => {});
    } catch (e) { $('#autoResult').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
    finally { run.disabled = false; run.textContent = old; }
  });
  const rf = $('#autoRefresh'); if (rf) rf.addEventListener('click', loadAutomation);
}
function addAutoToOverview() { bindAutomation(); loadAutomation(); }

async function loadRevenue() {
  let r;
  try { r = await api('/api/provider/revenue'); }
  catch (e) {
    const hero = $('#revMrr'); if (hero) hero.textContent = '—';
    ['revFunnel','revMonths','revOverdue','revTrials','revReminders','revRenewals'].forEach(id => { const el = $('#' + id); if (el) el.innerHTML = `<div class="mini">${esc(e.message || 'تعذّر التحميل')}</div>`; });
    return;
  }
  if (r.data_error) {
    const box = $('#revDataErr');
    if (box) box.innerHTML = `<div class="alert bad">⚠️ تعذّر قراءة بعض البيانات (${esc(r.data_error)}) — الأرقام أدناه ناقصة وليست صفرًا حقيقيًا.</div>`;
  } else { const box = $('#revDataErr'); if (box) box.innerHTML = ''; }
  const T = r.totals, S = T.by_state || {};
  const set = (id, v) => { const el = $('#' + id); if (el) el.textContent = v; };
  set('revMrr', num(T.mrr)); set('revForecast', num(T.forecast)); set('revCollected', num(T.collected_total));
  set('revPaying', num(T.paying)); set('revPending', num(T.pending_requests));
  set('lsTrial', num(S.trial || 0)); set('lsActive', num(S.active || 0)); set('lsGrace', num(S.grace || 0)); set('lsExpired', num(S.expired || 0));

  /* القُمع: زوّار التسجيل ← تسجيلات ← تجار فعليون ← دافعون ← سارٍ الآن */
  const sTotal = T.signups_total || 0, mm = T.merchants || 0;
  const approved = (T.signups_by_status && T.signups_by_status.approved) || 0;
  const funnel = [
    ['طلبات تسجيل', sTotal, '#1A6B54'],
    ['حساب مُنشأ', mm, '#227c62'],
    ['بدأ دفعًا', T.paying, '#3f9a78'],
    ['دفع مؤكد', T.confirmed_requests, '#5cb894'],
    ['عقد ساري الآن', (S.active || 0) + (S.grace || 0), '#8ad0b2']
  ];
  const fmax = Math.max(1, ...funnel.map(f => f[1]));
  $('#revFunnel').innerHTML = funnel.map(([l, v, c]) => `<div class="funnel-row"><span class="fl">${l}</span><div class="ft"><div class="ff" style="width:${Math.round(v / fmax * 100)}%;background:${c}"></div></div><span class="fn mono-x">${num(v)}</span></div>`).join('')
    + `<div class="mini" style="margin-top:8px">طلبات معلّقة الآن: <b class="mono-x">${num(T.pending_requests)}</b> · بانتظار المراجعة: <b class="mono-x">${num((T.signups_by_status && T.signups_by_status.pending) || 0)}</b> · مقبولة: <b class="mono-x">${num(approved)}</b></div>`;

  /* آخر ٦ أشهر: محصّل مقابل تجار جدد */
  const months = r.months || [];
  const mmax = Math.max(1, ...months.map(m => Math.max(m.collected, m.joined)));
  $('#revMonths').innerHTML = months.map(m => {
    const lbl = new Date(m.month + '-01').toLocaleDateString(dateLoc(), { month: 'short' });
    return `<div class="funnel-row"><span class="fl">${esc(lbl)}</span><div class="ft"><div class="ff" style="width:${Math.round(m.collected / mmax * 100)}%"></div></div><span class="fn mono-x">${num(m.collected)}</span></div>`;
  }).join('') + `<div class="mini" style="margin-top:8px">الأعمدة = المبالغ المحصّلة المؤكدة. تجار جدد في نفس الفترة: <b class="mono-x">${num(months.reduce((a, m) => a + (m.joined || 0), 0))}</b></div>`;

  /* منتهٍ ولم يدفع */
  $('#revOverdue').innerHTML = (r.overdue || []).length
    ? `<div class="tablewrap"><table class="data" style="min-width:0"><thead><tr><th>التاجر</th><th>الباقة</th><th>منذ</th><th>قيمة شهرية</th><th>إجراء</th></tr></thead><tbody>${r.overdue.map(x => `<tr><td class="name">${esc(x.name)}</td><td>${badge(x.plan_name, 'gold')}</td><td class="mono-x">${num(x.days_since)} يوم</td><td class="mono-x">${num(x.amount_monthly)}</td><td style="white-space:nowrap;min-width:150px"><button class="btn tiny ghost" data-remind="${x.id}" data-stage="expired">✉ تذكير</button> <button class="btn tiny" data-renew="${x.id}" data-days="30">＋ ٣٠ يومًا</button></td></tr>`).join('')}</tbody></table></div>`
    : `<div class="empty" style="padding:14px 0">✅ لا أحد متأخر بلا دفع الآن</div>`;

  /* تجارب تنتهي قريبًا */
  $('#revTrials').innerHTML = (r.trials_ending || []).length
    ? `<div class="tablewrap"><table class="data" style="min-width:0"><thead><tr><th>التاجر</th><th>الباقة</th><th>يتبقى</th><th>تنتهي</th><th>إجراء</th></tr></thead><tbody>${r.trials_ending.map(x => `<tr><td class="name">${esc(x.name)}</td><td>${badge(x.plan_name, 'gold')}</td><td class="mono-x">${num(x.days_left)} يوم</td><td class="mini">${fmtShort(x.ends_at)}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="empty" style="padding:14px 0">لا تجارب تنتهي خلال ٧ أيام</div>`;

  /* جدول التنبيهات */
  const REM_HELP = {
    trial_7: 'قبل الانتهاء بـ٧ أيام', trial_1: 'قبل الانتهاء بيوم',
    expired_1: 'أول ٣ أيام سماح', expired_7: 'بعد أسبوع', expired_14: 'بعد أسبوعين',
    seed_upgrade: 'باقة بذرة — لا انتهاء'
  };
  $('#revRemSub').textContent = `فترة السماح الفعلية: ${r.grace_days} أيام · التجربة: ${r.trial_days} يومًا`;
  $('#revReminders').innerHTML = `<div class="tablewrap"><table class="data" style="min-width:0"><thead><tr><th>المرحلة</th><th>متى تُرسل</th><th>الموضوع</th><th>التجار الآن</th></tr></thead><tbody>${(r.reminders || []).map(x => {
    const cnt = (r.rows || []).filter(w => w.state === 'trial' && x.stage === (w.days_left === 7 ? 'trial_7' : w.days_left === 1 ? 'trial_1' : '')).length;
    return `<tr><td><code>${esc(x.stage)}</code></td><td class="mini">${esc(REM_HELP[x.stage] || '—')}</td><td class="mini">${esc(x.subject || '—')}</td><td class="mono-x">${x.stage.startsWith('trial') ? num(cnt) : '—'}</td></tr>`;
  }).join('')}</tbody></table></div>
  <div class="mini" style="margin-top:8px">التذكيرات تُرسل تلقائيًا عبر المهمة اليومية (06:00) لمن دخل مرحلته فعلًا. البريد والواتساب حسب ما هو مضبوط للمنصة.</div>`;

  /* ⚠️ عقود «نشطة» بلا تاريخ انتهاء: لا تُحتسب في الإيراد حتى يُضبط تاريخها */
  const noEnd = r.no_end || [];
  const neBox = $('#revNoEnd');
  if (neBox) {
    neBox.innerHTML = noEnd.length
      ? `<div class="alert warn" style="align-items:flex-start"><div style="font-size:18px">⚠️</div><div style="flex:1;min-width:200px"><b style="display:block;margin-bottom:3px">${num(noEnd.length)} حساب «نشط» بلا تاريخ انتهاء مسجّل — غير محسوب في الإيراد</b>
         <span style="font-size:12.5px;line-height:1.7">حساب نشط بلا تاريخ انتهاء ولا دفعة مؤكدة لا يدخل في التوقع، لأن مدته غير معروفة. اضبط تاريخ الانتهاء من بيانات التاجر ليظهر رقمه الفعلي.</span>
         <div class="mini" style="margin-top:6px">${noEnd.map(x => `<span style="display:inline-block;margin:2px 0 2px 10px">${esc(x.name)} — ${num(x.amount_monthly)} ر.س/شهر (${x.ever_paid ? 'دُفع سابقًا' : 'لا دفعة مؤكدة'}) <button class="btn tiny" data-renew="${x.id}" data-days="30">＋ اضبط ٣٠ يومًا</button></span>`).join('')}</div></div></div>`
      : '';
  }

  /* التجديدات */
  $('#revRenewals').innerHTML = (r.renewals || []).length
    ? `<div class="tablewrap"><table class="data" style="min-width:0"><thead><tr><th>التاجر</th><th>الباقة</th><th>يتجدد</th><th>يتبقى</th><th>القيمة</th></tr></thead><tbody>${r.renewals.map(x => `<tr><td class="name">${esc(x.name)}</td><td>${badge(x.plan_name, 'gold')}</td><td class="mini">${fmtShort(x.ends_at)}</td><td class="mono-x">${num(x.days_left)} يوم</td><td class="mono-x">${num(x.amount_monthly)}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="empty" style="padding:14px 0">لا عقود مدفوعة سارية بعد — أول تجديد سيظهر هنا تلقائيًا</div>`;
  renderWatch(r);
  bindRevActions();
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
  $$('[data-close="reminderModal"]').forEach(b => b.addEventListener('click', () => $('#reminderModal').classList.remove('show')));
  $('#mdClose').addEventListener('click', () => drawer('mDrawer', false));
  $$('#mdTabs button').forEach(b => b.addEventListener('click', () => { $$('#mdTabs button').forEach(x => x.classList.remove('active')); b.classList.add('active'); $$('.tabpane').forEach(p => p.classList.remove('active')); $('#md' + b.dataset.tab.charAt(0).toUpperCase() + b.dataset.tab.slice(1)).classList.add('active'); if (b.dataset.tab === 'customers') loadMerchantCustomers(); if (b.dataset.tab === 'features') loadMerchantFeatures(); if (b.dataset.tab === 'offers') loadMerchantOffers(); }));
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
      <div class="field"><label>${t('cat.label')}</label><select id="mdECategory"><option value="">${t('cat.none')}</option>${BasmaCategories.LIST.map(c => `<option value="${c.key}" ${x.category === c.key ? 'selected' : ''}>${esc(c.icon + ' ' + (LANG === 'en' ? c.en : c.ar))}</option>`).join('')}</select></div>
      <div class="field" id="mdECatCustomWrap" style="${x.category === 'custom' ? '' : 'display:none'}"><label>${t('cat.customLabel')}</label><input id="mdECategoryLabel" maxlength="40" value="${esc(x.category_label || '')}"></div>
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
  $('#mdECategory').addEventListener('change', () => { $('#mdECatCustomWrap').style.display = $('#mdECategory').value === 'custom' ? '' : 'none'; });
  loadProviderBranches(); loadCardArt();
  $('#mdOffers').innerHTML = '<div class="skeleton" style="height:60px"></div>';
  $('#mdCustomers').innerHTML = '<div class="skeleton" style="height:60px"></div>';
  $('#mdFeatures').innerHTML = '<div class="skeleton" style="height:60px"></div>';
  $('#mdAccess').innerHTML = `
    <div class="sectiontitle">${t('md.credsTitle')}</div>
    <div class="mini" style="margin-bottom:10px">${t('md.credsSub')}</div>
    <div id="mdCredsState" class="mini" style="margin-bottom:10px"><div class="skeleton" style="height:20px"></div></div>
    <div class="formgrid">
      <div class="field"><label>${t('md.credsEmail')}</label><input type="email" id="mdCredEmail" dir="ltr" placeholder="merchant@store.com" autocomplete="off"></div>
      <div class="field"><label>${t('md.credsPassword')}</label><input type="password" id="mdCredPassword" dir="ltr" autocomplete="new-password" placeholder="${t('md.credsPasswordPh')}"></div>
    </div>
    <button class="btn" id="mdCredSave">${t('md.credsSave')}</button>
    <div id="mdCredResult" style="margin-top:10px"></div>
    <div class="sectiontitle" style="margin-top:22px">${t('md.codeTitle')}</div>
    <div class="alert warn">${t('md.reissueNote')}</div><button class="btn gold" id="mdReissue" style="margin-top:12px">${t('md.reissue')}</button><div id="mdCode" style="margin-top:12px"></div>`;
  $('#mdReissue').addEventListener('click', reissueCode);
  $('#mdCredSave').addEventListener('click', saveMerchantCredentials);
  loadMerchantCredentials();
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
async function saveMerchant() { try { await api('/api/provider/merchants/' + CURRENT.id, { method: 'PATCH', body: { name: $('#mdEName').value, plan: $('#mdEPlan').value, status: $('#mdEStatus').value, trial_ends_at: $('#mdETrial').value || null, phone: $('#mdEPhone').value || null, commercial_reg: $('#mdEReg').value || null, provider_notes: $('#mdENotes').value || null, category: $('#mdECategory').value || null, category_label: $('#mdECategory').value === 'custom' ? $('#mdECategoryLabel').value.trim() : null } }); toast(t('toast.saved'), 'ok'); await reloadCurrent(); loadMerchants(); } catch (e) { toast(e.message, 'bad'); } }
async function toggleSuspend() { const next = CURRENT.status === 'suspended' ? 'active' : 'suspended'; try { await api('/api/provider/merchants/' + CURRENT.id, { method: 'PATCH', body: { status: next } }); toast(next === 'suspended' ? t('toast.suspended') : t('toast.reactivated'), 'ok'); await reloadCurrent(); loadMerchants(); } catch (e) { toast(e.message, 'bad'); } }
async function archiveMerchant() { if (!confirm(t('md.archiveConfirm'))) return; try { await api('/api/provider/merchants/' + CURRENT.id, { method: 'DELETE' }); toast(t('toast.merchantArchived'), 'ok'); drawer('mDrawer', false); CURRENT = null; loadMerchants(); loadOverview(); } catch (e) { toast(e.message, 'bad'); } }
async function restoreMerchant() { if (!confirm(t('md.restoreConfirm'))) return; try { const r = await api('/api/provider/merchants/' + CURRENT.id, { method: 'PATCH', body: { archived_at: null } }); toast(t('toast.merchantRestored'), 'ok'); await reloadCurrent(); loadMerchants(); loadOverview(); } catch (e) { toast(e.message, 'bad'); } }
async function reissueCode() { try { const r = await api('/api/provider/merchants/' + CURRENT.id + '/access-code', { method: 'POST', body: {} }); $('#mdCode').innerHTML = `<div class="alert ok">${t('md.newCode')}</div><div class="copybox"><code>${r.access_code}</code><button class="btn xs ghost" onclick="copyText('${r.access_code}')">${t('action.copy')}</button></div>`; } catch (e) { toast(e.message, 'bad'); } }
/* بيانات دخول التاجر بالبريد+كلمة السر — إضافة بجانب الرمز، وأي تعديل يُبطل الجلسات القديمة */
async function loadMerchantCredentials() {
  try {
    const r = await api('/api/provider/merchants/' + CURRENT.id + '/credentials');
    if (!$('#mdCredEmail')) return; /* الدرج أُغلق/أعيد رسمه */
    $('#mdCredEmail').value = r.email || '';
    $('#mdCredsState').innerHTML = r.email
      ? `${t('md.credsCurrent')} <b dir="ltr">${esc(r.email)}</b> · ${r.has_password ? badge(t('md.credsHasPassword'), 'ok') : badge(t('md.credsNoPassword'), 'neutral')}`
      : `<span class="muted">${t('md.credsNone')}</span>`;
  } catch (e) { if ($('#mdCredsState')) $('#mdCredsState').innerHTML = `<span class="muted">${esc(e.message)}</span>`; }
}
async function saveMerchantCredentials() {
  const email = $('#mdCredEmail').value.trim(), password = $('#mdCredPassword').value;
  if (!email && !password) { toast(t('md.credsNeedOne'), 'warn'); return; }
  if (password && password.length < 8) { toast(t('ob.credsMin'), 'bad'); return; }
  const body = {}; if (email) body.email = email; if (password) body.password = password;
  try {
    const r = await api('/api/provider/merchants/' + CURRENT.id + '/credentials', { method: 'POST', body });
    $('#mdCredPassword').value = '';
    $('#mdCredResult').innerHTML = `<div class="alert ok">${t('md.credsSaved')}</div>` + (r.access_code ? `<div class="copybox" style="margin-top:8px"><code>${r.access_code}</code><button class="btn xs ghost" onclick="copyText('${r.access_code}')">${t('action.copy')}</button></div>` : '');
    toast(t('md.credsSaved'), 'ok'); loadMerchantCredentials();
  } catch (e) { toast(e.message, 'bad'); }
}
async function loadMerchantCustomers() {
  const r = await api('/api/provider/merchants/' + CURRENT.id + '/customers');
  $('#mdCustomers').innerHTML = `<div class="tablewrap"><table class="data" style="min-width:520px"><thead><tr><th>${t('f.name')}</th><th>${t('th.status')}</th><th>${t('th.tier')}</th><th>${t('th.stamps')}</th><th>${t('th.source')}</th></tr></thead><tbody>${r.rows.map(c => `<tr><td class="name">${esc(c.first_name)}</td><td>${statusBadge(c.status)}</td><td>${tierBadge(c.tier)}</td><td class="mono">${num(c.stamps_count)}</td><td class="mini">${esc(sourceLabel(c.source))}</td></tr>`).join('') || `<tr><td colspan="5"><div class="empty">${t('md.noCustomers')}</div></td></tr>`}</tbody></table></div>`;
}
/* ----- الدفعة 2: حوكمة الميزات الحصرية لكل تاجر ----- */
const VIRAL_KEYS = ['gift_stamps', 'group_challenges', 'referrals', 'rewards_market', 'weekly_reports'];
async function loadMerchantFeatures() {
  $('#mdFeatures').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  let r; try { r = await api('/api/provider/merchants/' + CURRENT.id + '/features'); } catch (e) { $('#mdFeatures').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const eff = r.effective || {}, def = r.plan_defaults || {}, ov = {}; (r.overrides || []).forEach(o => ov[o.feature_key] = o);
  const cards = VIRAL_KEYS.map(k => {
    const cat = (r.catalog || {})[k] || {}; const on = !!eff[k]; const o = ov[k];
    const mode = o ? o.mode : 'auto';
    const expired = o && o.expires_at && new Date(o.expires_at) < new Date();
    const stateLabel = o && !expired ? (o.mode === 'grant' ? t('pvfeat.granted') : t('pvfeat.revoked')) : t('pvfeat.inherited');
    const stateCls = o && !expired ? (o.mode === 'grant' ? 'ok' : 'bad') : 'gold';
    return `<div class="card" style="margin-bottom:12px"><div class="bd">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px">
        <strong style="font-size:15px">${esc(cat.ar || featLabel(k))}</strong>
        ${badge(on ? t('pvfeat.on') : t('pvfeat.off'), on ? 'ok' : 'bad')}
        ${badge(stateLabel, stateCls)}
        ${expired ? badge(t('pvfeat.expired'), 'warn') : ''}
        <span class="mini" style="margin-inline-start:auto">${t('pvfeat.planDefault')}: ${def[k] ? '✓' : '—'} · ${t('pvfeat.addon')} ${cat.addon || '—'} ${t('pvfeat.sar')}</span>
      </div>
      <div class="mini" style="margin-bottom:10px">${esc(cat.desc_ar || '')}</div>
      <div class="formgrid">
        <div class="field"><label>${t('pvfeat.mode')}</label><select data-fmode="${k}"><option value="auto" ${mode === 'auto' ? 'selected' : ''}>${t('pvfeat.auto')}</option><option value="grant" ${mode === 'grant' ? 'selected' : ''}>${t('pvfeat.grant')}</option><option value="revoke" ${mode === 'revoke' ? 'selected' : ''}>${t('pvfeat.revoke')}</option></select></div>
        <div class="field"><label>${t('pvfeat.expires')}</label><input type="date" data-fexp="${k}" value="${o && o.expires_at ? String(o.expires_at).slice(0, 10) : ''}"></div>
      </div>
      <div class="field"><label>${t('pvfeat.note')}</label><input data-fnote="${k}" value="${esc(o && o.note || '')}" placeholder="${t('pvfeat.notePh')}"></div>
      <button class="btn sm" data-fsave="${k}">${t('pvfeat.save')}</button>
    </div></div>`;
  }).join('');
  $('#mdFeatures').innerHTML = `<div class="sectiontitle">${t('pvfeat.title')}</div><div class="mini" style="margin-bottom:14px">${t('pvfeat.sub')}</div>${cards}`;
  $$('#mdFeatures [data-fsave]').forEach(b => b.addEventListener('click', () => saveMerchantFeature(b.dataset.fsave)));
}
async function saveMerchantFeature(k) {
  const mode = $(`#mdFeatures [data-fmode="${k}"]`).value;
  const exp = $(`#mdFeatures [data-fexp="${k}"]`).value;
  const note = $(`#mdFeatures [data-fnote="${k}"]`).value;
  try {
    await api('/api/provider/merchants/' + CURRENT.id + '/features', { method: 'PUT', body: { feature_key: k, mode, expires_at: exp || null, note } });
    toast(t('pvfeat.saved'), 'ok'); await loadMerchantFeatures();
  } catch (e) { toast(e.message, 'bad'); }
}
let obPicker = null;
function bindOnboard() {
  $('#obForm').addEventListener('submit', submitOnboard);
  obPicker = BasmaGeo.mount($('#obGeo'), {});
  /* v49: فئة النشاط + عروض الزرع عند التسجيل */
  const sel = $('#obCategory');
  sel.innerHTML = `<option value="">${t('cat.none')}</option>` + BasmaCategories.LIST.map(c => `<option value="${c.key}">${esc(c.icon + ' ' + (LANG === 'en' ? c.en : c.ar))}</option>`).join('');
  sel.addEventListener('change', renderObSeed);
  renderObSeed();
}
function renderObSeed() {
  const k = $('#obCategory').value;
  $('#obCatCustomWrap').style.display = k === 'custom' ? '' : 'none';
  const wrap = $('#obSeedWrap');
  if (!k) { wrap.style.display = 'none'; $('#obSeed').innerHTML = ''; return; }
  wrap.style.display = '';
  const list = BasmaCategories.offers(k);
  $('#obSeed').innerHTML = list.map(s => `<label class="seed-item"><input type="checkbox" value="${s.key}" checked><div class="si-b"><div class="si-t">${esc(s.title)}</div><div class="si-d">${esc(s.desc || '')}</div></div><span class="si-type">${esc((BasmaCategories.TYPES[s.type] || {}).icon || '')} ${esc(LANG === 'en' ? (BasmaCategories.TYPES[s.type] || {}).en : (BasmaCategories.TYPES[s.type] || {}).ar)}</span></label>`).join('');
}
async function submitOnboard(e) {
  e.preventDefault(); $('#obResult').innerHTML = '';
  if (!$('#obCity').value.trim()) { $('#obResult').innerHTML = `<div class="alert bad">${t('geo.needCity')}</div>`; return; }
  const g = obPicker ? obPicker.get() : {};
  if (g.lat == null || g.lng == null || (obPicker && !obPicker.validate())) { $('#obResult').innerHTML = `<div class="alert bad">${t('geo.needLoc')}</div>`; return; }
  const obEmail = $('#obEmail').value.trim(), obPassword = $('#obPassword').value;
  if ((obEmail || obPassword) && (!obEmail || !obPassword)) { $('#obResult').innerHTML = `<div class="alert bad">${t('ob.credsBoth')}</div>`; return; }
  if (obPassword && obPassword.length < 8) { $('#obResult').innerHTML = `<div class="alert bad">${t('ob.credsMin')}</div>`; return; }
  try { const r = await api('/api/provider/merchants', { method: 'POST', body: { name: $('#obName').value, plan: $('#obPlan').value, phone: $('#obPhone').value || null, commercial_reg: $('#obReg').value || null, branch_name: $('#obBranch').value || null, city: $('#obCity').value.trim(), lat: g.lat, lng: g.lng, address: g.address, location_source: g.location_source, location_accuracy_m: g.location_accuracy_m, provider_notes: $('#obNotes').value || null, email: obEmail || null, password: obPassword || null, category: $('#obCategory').value || null, category_label: $('#obCategory').value === 'custom' ? $('#obCategoryLabel').value.trim() : null, seed_offers: $$('#obSeed input:checked').map(x => x.value) } });
    $('#obResult').innerHTML = `<div class="alert ok">${t('ob.created')}${r.seeded_offers ? ` · ${t('ob.seeded', { n: num(r.seeded_offers) })}` : ''}</div>
      ${r.login_email ? `<div class="field"><label>${t('ob.loginEmail')}</label><div class="copybox"><code>${esc(r.login_email)}</code><button class="btn xs ghost" onclick="copyText('${esc(r.login_email)}')">${t('action.copy')}</button></div><span class="hint">${t('ob.loginEmailHint')}</span></div>` : ''}
      <div class="field"><label>${t('ob.code')}</label><div class="copybox"><code>${r.access_code}</code><button class="btn xs ghost" onclick="copyText('${r.access_code}')">${t('action.copy')}</button></div></div>
      <div class="field"><label>${t('ob.joinLink')}</label><div class="copybox"><code>${r.join_url}</code><button class="btn xs ghost" onclick="copyText('${r.join_url}')">${t('action.copy')}</button></div></div>`;
    $('#obForm').reset(); if (obPicker) obPicker.reset(); renderObSeed(); toast(t('toast.onboarded'), 'ok');
  } catch (err) { $('#obResult').innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
}

/* ================= v60: اشتراكات تنتهي/انتهت + تذكيرات لطيفة + شعارات + طلبات تصميم ================= */
let SUBS = null, SUB_STAGE = { expired: 'expired_1' };
const SUB_STATE_AR = { free: ['مجانية', 'ok'], trial: ['تجريبية', 'info'], active: ['سارية', 'ok'], grace: ['فترة سماح', 'warn'], expired: ['منتهية', 'bad'], suspended: ['موقوفة', 'warn'], archived: ['مؤرشفة', 'neutral'] };
const SARv = n => `SAR ${Number(n || 0).toLocaleString('en-US')}`;
const STAGE_AR = { trial_7: 'قبل الانتهاء ٧ أيام', trial_1: 'قبل الانتهاء يوم', expired_1: 'انتهى حديثًا', expired_7: 'انتهى قبل أسبوع', expired_14: 'انتهى قبل أسبوعين' };

async function loadSubs() {
  $('#subsBody').innerHTML = '<div class="skeleton" style="height:120px"></div>';
  try { SUBS = await api('/api/provider/subscriptions' + ($('#subsFilter').value ? '?state=' + $('#subsFilter').value : '')); }
  catch (e) { $('#subsBody').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const c = SUBS.counts || {};
  $('#subsStats').innerHTML = stat('تنتهي خلال ٧ أيام', c.expiring7 || 0, 'تذكير ودّي قبل الانتهاء', '⏳')
    + stat('منتهية', c.expired || 0, 'بياناتهم محفوظة كما هي', '🤍')
    + stat('في فترة السماح', c.grace || 0, `${SUBS.grace_days || 3} أيام بكل الميزات`, '🕊️')
    + stat('إيراد شهري متكرر', SARv(SUBS.mrr_month || 0), 'من الاشتراكات السارية فقط', '💰');
  renderSubsTable();
  loadPosters();
}
function renderSubsTable() {
  const rows = (SUBS && SUBS.rows) || [];
  if (!rows.length) { $('#subsBody').innerHTML = '<div class="empty">لا توجد اشتراكات في هذا التصنيف</div>'; return; }
  $('#subsBody').innerHTML = `<table class="data"><thead><tr>
    <th>التاجر</th><th>الباقة</th><th>العملاء / السقف</th><th>الحالة</th><th>التوقيت</th><th>المستحق</th><th>آخر تذكير</th><th>إجراءات</th></tr></thead><tbody>
    ${rows.map(r => {
      const [st, kind] = SUB_STATE_AR[r.state] || [r.state, 'neutral'];
      let when = '—';
      if (r.state === 'expired' && r.days_since !== null) when = `انتهى قبل ${r.days_since} يوم`;
      else if (r.days_left !== null && r.days_left !== undefined) when = `متبقٍ ${r.days_left} يوم`;
      if (r.state === 'grace') when = `سماح: ${r.grace_left} يوم`;
      if (r.state === 'free') when = 'بلا انتهاء';
      const amount = r.cycle === 'yearly' ? r.amount_yearly : r.amount_monthly;
      const stage = r.state === 'expired' ? (r.days_since <= 2 ? 'expired_1' : r.days_since <= 8 ? 'expired_7' : 'expired_14') : (r.days_left === 1 ? 'trial_1' : 'trial_7');
      return `<tr>
        <td class="name">${esc(r.name)}<div class="mini">${esc(r.phone || '—')}</div></td>
        <td>${esc(r.plan_name || r.plan)}<div class="mini">${r.cycle === 'yearly' ? 'سنوي' : 'شهري'}</div></td>
        <td class="mono" style="font-size:12.5px">${r.customers_used === null || r.customers_used === undefined ? '—' : `${r.customers_used}${r.customer_cap ? ' / ' + r.customer_cap : ''}`}${r.cap_hit ? '<div class="mini" style="color:#b0453b">اكتمل</div>' : ''}</td>
        <td>${badge(st, kind)}</td>
        <td class="mini">${esc(when)}</td>
        <td class="mono">${SARv(amount)}</td>
        <td class="mini">${r.last_reminder ? esc(STAGE_AR[r.last_reminder.stage] || r.last_reminder.stage) : '—'}</td>
        <td class="rowactions">
          <button class="btn xs" data-remind="${r.id}" data-stage="${stage}">تذكير</button>
          <button class="btn xs ghost" data-logo="${r.id}">شعار</button>
        </td></tr>`;
    }).join('')}</tbody></table>`;
  $$('[data-remind]').forEach(b => b.onclick = () => openReminder(b.dataset.remind, b.dataset.stage));
  $$('[data-logo]').forEach(b => b.onclick = () => pickProviderLogo(b.dataset.logo));
}
async function openReminder(id, stage) {
  try {
    const p = await api('/api/provider/reminders/preview', { method: 'POST', body: { merchant_id: id, stage } });
    const wa = p.phone ? `https://wa.me/${String(p.phone).replace(/\D/g, '')}?text=${encodeURIComponent(p.whatsapp)}` : null;
    const box = document.getElementById('reminderModal');
    box.querySelector('#remText').value = p.whatsapp;
    box.querySelector('#remMail').textContent = p.body;
    box.querySelector('#remStage').textContent = (STAGE_AR[stage] || stage) + ` · الباقة: ${p.plan_name || ''}` + (p.amount ? ` · المستحق: ${SARv(p.amount)}` : '') + (p.days_left !== null && p.days_left !== undefined ? ` · متبقٍ ${p.days_left} يوم` : (p.days_since !== null && p.days_since !== undefined ? ` · انتهى قبل ${p.days_since} يوم` : ''));
    box.querySelector('#remWa').onclick = wa ? () => window.open(wa, '_blank') : () => toast('لا يوجد رقم جوال مسجّل', 'bad');
    box.querySelector('#remSend').onclick = async () => {
      try {
        const r = await api('/api/provider/reminders/send', { method: 'POST', body: { merchant_id: id, stage, channel: 'email' } });
        toast(r.email === 'sent' ? 'أُرسل بالبريد' : ('البريد: ' + r.email), r.email === 'sent' ? 'ok' : 'bad');
        loadSubs();
      } catch (e) { toast(e.message, 'bad'); }
    };
    box.classList.add('show');
  } catch (e) { toast(e.message, 'bad'); }
}
function pickProviderLogo(id) {
  const inp = document.getElementById('pvLogoFile');
  inp.onchange = async () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    try {
      const dataUrl = await new Promise((res, rej) => {
        const fr = new FileReader(); fr.onerror = () => rej(new Error('read'));
        fr.onload = () => {
          const img = new Image();
          img.onerror = () => rej(new Error('img'));
          img.onload = () => {
            const side = Math.min(img.width, img.height);
            const out = Math.min(512, side);
            const cv = document.createElement('canvas'); cv.width = out; cv.height = out;
            const ctx = cv.getContext('2d'); ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, out, out);
            let u = cv.toDataURL('image/webp', 0.88);
            if (u.indexOf('image/webp') < 0 || u.length > 1300000) u = cv.toDataURL('image/jpeg', 0.85);
            res(u);
          };
          img.src = String(fr.result);
        };
        fr.readAsDataURL(f);
      });
      await api('/api/provider/merchants/' + id + '/logo', { method: 'POST', body: { image: dataUrl } });
      toast('تم حفظ شعار التاجر', 'ok'); loadSubs();
    } catch (e) { toast(e.message, 'bad'); }
    inp.value = '';
  };
  inp.click();
}
async function loadPosters() {
  try {
    const r = await api('/api/provider/posters');
    const rows = r.rows || [];
    $('#postersBody').innerHTML = rows.length ? `<table class="data"><thead><tr><th>التاجر</th><th>المقاس</th><th>القالب</th><th>ملاحظة</th><th>التاريخ</th><th>الحالة</th><th></th></tr></thead><tbody>
      ${rows.map(x => `<tr><td class="name">${esc((x.merchant && x.merchant.name) || '—')}</td><td>${esc((x.size || '').toUpperCase())}</td><td>${esc(x.template)}</td><td class="mini">${esc(x.note || '—')}</td><td class="mini">${fmtDate(x.created_at)}</td><td>${badge(x.status, x.status === 'delivered' ? 'ok' : x.status === 'requested' ? 'warn' : 'info')}</td>
        <td class="rowactions">${x.status !== 'delivered' ? `<button class="btn xs" data-pdel="${x.id}">تم التسليم</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">لا توجد طلبات تصميم</div>';
    $$('[data-pdel]').forEach(b => b.onclick = async () => { try { await api('/api/provider/posters/' + b.dataset.pdel, { method: 'PATCH', body: { status: 'delivered' } }); toast('تم', 'ok'); loadPosters(); } catch (e) { toast(e.message, 'bad'); } });
  } catch (e) { $('#postersBody').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
}
function bindSubs() {
  if ($('#subsRefresh')) $('#subsRefresh').onclick = loadSubs;
  if ($('#subsFilter')) $('#subsFilter').onchange = loadSubs;
  if ($('#subsAuto')) $('#subsAuto').onclick = async () => {
    const btn = $('#subsAuto'); btn.disabled = true; btn.textContent = 'جارٍ الإرسال…';
    try { const r = await api('/api/provider/reminders/auto', { method: 'POST', body: {} });
      $('#subsAutoResult').innerHTML = `<div class="alert ${r.count ? 'ok' : 'info'}">${r.count ? `أُرسلت ${r.count} تذكيرات: ${r.sent.map(x => esc(x.name) + ' (' + esc(STAGE_AR[x.stage] || x.stage) + ')').join(' · ')}` : 'لا تذكيرات مستحقة الآن — كل شيء مُرسل'}</div>`;
      loadSubs();
    } catch (e) { $('#subsAutoResult').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
    finally { btn.disabled = false; btn.textContent = '✉ إرسال التذكيرات المستحقة'; }
  };
}

init().catch(e => { if (e.status !== 401) toast(e.message || t('toast.loadFail'), 'bad'); });

/* ----- Task-46: مركز الحسابات والتفعيل + التذاكر + روابط الدفع ----- */
let ACCOUNTS = null, ACCT_DATA = null, PV_TICKETS = [], CURRENT_TICKET = null;
const ACCT_STATE_BADGE = { active: ['نشط', 'ok'], free: ['مجاني', 'ok'], trial: ['تجريبي', 'info'], expired: ['منتهي', 'bad'], suspended: ['موقوف', 'bad'], archived: ['مؤرشف', 'neutral'] };
const ACCT_EVENT_AR = { trial_started: 'بدء تجربة', activated: 'تفعيل', renewed: 'تجديد', suspended: 'إيقاف', reactivated: 'إعادة تفعيل', trial_extended: 'تمديد تجربة', archived: 'أرشفة', restored: 'استعادة', payment_link_created: 'رابط دفع', plan_changed: 'تغيير باقة' };
function acctStateBadge(s) { const x = ACCT_STATE_BADGE[s] || [s, 'neutral']; return badge(t('acct.st_' + s) || x[0], x[1]); }
function acctEventName(type) { return t('acct.ev_' + type) || ACCT_EVENT_AR[type] || type; }
async function loadAccounts() {
  $('#acctStats').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  $('#acctBody').innerHTML = '<tr><td colspan="8"><div class="skeleton" style="height:60px"></div></td></tr>';
  const p = new URLSearchParams();
  if ($('#acctSearch').value.trim()) p.set('search', $('#acctSearch').value.trim());
  if ($('#acctState').value) p.set('state', $('#acctState').value);
  if ($('#acctPlan').value) p.set('plan', $('#acctPlan').value);
  if ($('#acctCycle').value) p.set('cycle', $('#acctCycle').value);
  try {
    const [a, pr, sg, tk, ev] = await Promise.all([
      api('/api/provider/accounts?' + p), api('/api/provider/payment-requests'), api('/api/provider/signups'), api('/api/provider/tickets'), api('/api/provider/activations')
    ]);
    ACCOUNTS = a; SIGNUPS = sg.signups || [];
    const st = a.stats || {};
    $('#acctStats').innerHTML = stat(t('acct.statActive'), st.active || 0, t('acct.statTotal') + ': ' + num(st.total || 0), '✅') + stat(t('acct.statTrial'), st.trial || 0, t('acct.statExpiring') + ': ' + num(st.expiring_7d || 0), '⏳') + stat(t('acct.statPending'), st.pending_transfers || 0, t('acct.tabTransfers'), '💸') + stat(t('acct.statRevenue'), st.revenue_month || 0, t('bill.sar'), '💰') + stat(t('acct.statTickets'), st.open_tickets || 0, t('tickets.title'), '🛟');
    renderAcctAccounts(a.rows || []); renderAcctTransfers(pr.rows || []); renderAcctActivations(ev.rows || []); renderAcctInbox(a.rows || [], pr.rows || [], sg.signups || [], tk.rows || []);
  } catch (e) { $('#acctBody').innerHTML = '<tr><td colspan="8"><div class="alert bad">' + esc(e.message) + '</div></td></tr>'; }
}
function renderAcctAccounts(rows) {
  $('#acctBody').innerHTML = rows.map(m => `<tr data-acct="${m.id}" style="cursor:pointer"><td><div class="cellperson"><span class="avatar">${esc(initials(m.name))}</span><div><div class="name">${esc(m.name)}</div><div class="mini">${m.pending_payments ? badge(t('acct.pendingN', { n: m.pending_payments }), 'warn') : ''}</div></div></div></td><td>${badge(planName(m.plan), 'gold')}<div class="mini">${m.subscription_cycle === 'yearly' ? t('bill.cycleYearly') : t('bill.cycleMonthly')}</div></td><td>${acctStateBadge(m.account_state)}${m.expiring_soon ? ' ' + badge(t('acct.soon'), 'warn') : ''}</td><td class="mini">${fmtDate(m.ends_at)}</td><td class="mono ltr">${m.last_payment ? esc(m.last_payment.ref) : '—'}<div class="mini">${m.last_payment ? num(m.last_payment.amount) + ' ' + t('bill.sar') : ''}</div></td><td class="mono">${num(m.users_count)}</td><td class="mono">${m.open_tickets ? badge(num(m.open_tickets), 'warn') : '0'}</td><td class="rowactions"><button class="btn xs ghost">${t('acct.openFile')}</button></td></tr>`).join('') || `<tr><td colspan="8"><div class="empty">${t('acct.none')}</div></td></tr>`;
  $$('#acctBody tr[data-acct]').forEach(tr => tr.onclick = () => openAccount(tr.dataset.acct));
}
function renderAcctTransfers(rows) {
  const stMap = { pending: ['warn', t('bill.pending')], confirmed: ['ok', t('bill.confirmed')], rejected: ['bad', t('bill.rejected')] };
  $('#acctTransfersBody').innerHTML = rows.map(x => `<tr><td class="mono ltr">${esc(x.ref)}</td><td class="name">${esc(x.business_name)}</td><td>${badge(planName(x.plan), 'gold')}<div class="mini">${x.billing_cycle === 'yearly' ? t('bill.cycleYearly') : t('bill.cycleMonthly')}</div></td><td class="mono">${num(x.amount)} ${t('bill.sar')}</td><td>${badge(stMap[x.status][1], stMap[x.status][0])}</td><td class="mini">${fmtDateTime(x.created_at)}</td><td class="rowactions">${x.status === 'pending' ? `<button class="btn xs" onclick="reviewRequest('${x.id}','confirm')">${t('bill.confirm')}</button>` : (x.invoice_no ? `<span class="mini mono">${esc(x.invoice_no)}</span>` : '')}</td></tr>`).join('') || `<tr><td colspan="7"><div class="empty">${t('bill.noRequests')}</div></td></tr>`;
}
function renderAcctActivations(rows) {
  $('#acctActivationsBody').innerHTML = rows.map(e => `<tr><td class="name">${esc(e.merchant_name)}</td><td>${badge(acctEventName(e.type), e.type === 'suspended' || e.type === 'archived' ? 'bad' : e.type === 'renewed' || e.type === 'activated' ? 'ok' : 'info')}</td><td class="mini">${esc(e.actor)}</td><td class="mini">${fmtDateTime(e.created_at)}</td><td class="mini">${esc(JSON.stringify(e.details || {}))}</td></tr>`).join('') || `<tr><td colspan="5"><div class="empty">${t('acct.noEvents')}</div></td></tr>`;
}
function renderAcctInbox(accounts, pays, signups, tickets) {
  const items = [];
  pays.filter(x => x.status === 'pending').forEach(x => items.push({ icon: '💸', title: t('acct.inboxTransfer'), name: x.business_name, sub: `${planName(x.plan)} · ${num(x.amount)} ${t('bill.sar')}`, meta: x.ref, action: `<button class="btn xs" onclick="reviewRequest('${x.id}','confirm')">${t('acct.review')}</button>` }));
  signups.filter(x => x.status === 'pending').forEach(x => items.push({ icon: '📝', title: t('acct.inboxSignup'), name: x.business_name, sub: `${planName(x.plan)} · ${esc(x.city || '')}`, meta: x.ref, action: `<button class="btn xs" onclick="showApproveFormById('${x.id}')">${t('acct.review')}</button>` }));
  accounts.filter(x => x.expiring_soon).forEach(x => items.push({ icon: '⏰', title: x.account_state === 'trial' ? t('acct.inboxTrial') : t('acct.inboxRenewal'), name: x.name, sub: fmtDate(x.ends_at), meta: x.id, action: `<button class="btn xs gold" onclick="showPaymentLinkForm('${x.id}')">${t('acct.paymentLink')}</button>` }));
  tickets.filter(x => x.status === 'open' || x.status === 'in_progress').forEach(x => items.push({ icon: '🛟', title: t('acct.inboxTicket'), name: x.merchant_name, sub: x.subject, meta: x.ref, action: `<button class="btn xs" onclick="openProviderTicket('${x.id}')">${t('tickets.openFile')}</button>` }));
  $('#acctInboxCount').textContent = num(items.length);
  $('#acctInbox').innerHTML = items.map(i => `<div class="acct-q"><div class="top"><span class="ic">${i.icon}</span><b>${esc(i.title)}</b></div><div class="name" style="font-weight:700">${esc(i.name)}</div><div class="meta">${esc(i.sub)}</div><div class="mini mono ltr">${esc(i.meta)}</div><div>${i.action}</div></div>`).join('') || `<div class="empty" style="grid-column:1/-1"><div class="big">✅</div>${t('acct.inboxEmpty')}</div>`;
}
function showApproveFormById(id) { const sg = SIGNUPS.find(x => x.id === id); if (sg) showApproveForm(sg); else loadSignups().then(() => { const s2 = SIGNUPS.find(x => x.id === id); if (s2) showApproveForm(s2); }); }
async function openAccount(id) {
  try { ACCT_DATA = await api('/api/provider/accounts/' + id); renderAcctDrawer(); drawer('acctDrawer', true); } catch (e) { toast(e.message, 'bad'); }
}
function renderAcctDrawer() {
  const d = ACCT_DATA, m = d.merchant; $('#acctDAvatar').textContent = initials(m.name); $('#acctDName').textContent = m.name;
  const ends = m.status === 'trial' ? m.trial_ends_at : m.subscription_ends_at;
  $('#acctD-summary').innerHTML = `<div class="acct-kpis">
    <div class="settingcard"><div class="sub">${t('th.plan')}</div><h4>${planName(m.plan)} · ${m.subscription_cycle === 'yearly' ? t('bill.cycleYearly') : t('bill.cycleMonthly')}</h4><div class="mini">${acctStateBadge(m.account_state || m.status)}</div></div>
    <div class="settingcard"><div class="sub">${t('acct.ends')}</div><h4>${fmtDate(ends)}</h4><div class="mini">${m.status === 'trial' ? t('acct.trialEnds') : t('acct.subscriptionEnds')}</div></div>
    <div class="settingcard"><div class="sub">${t('acct.lastTransfer')}</div><h4 class="mono ltr">${d.payments[0] ? esc(d.payments[0].ref) : '—'}</h4><div class="mini">${d.payments[0] ? num(d.payments[0].amount) + ' ' + t('bill.sar') : ''}</div></div>
  </div>
  <div class="kv"><span class="k">${t('th.customers')}</span><span class="v mono">${num(d.stats.customers_total)}</span><span class="k">${t('th.activeCards')}</span><span class="v mono">${num(d.stats.cards_active)}</span><span class="k">${t('acct.users')}</span><span class="v mono">${num(d.users.length)}</span><span class="k">${t('acct.openTickets')}</span><span class="v mono">${num(d.tickets.filter(x => x.status === 'open' || x.status === 'in_progress').length)}</span><span class="k">${t('md.branches')}</span><span class="v mono">${num(d.branches.length)}</span></div>
  <div class="sectiontitle" style="margin-top:18px">${t('acct.quickActions')}</div>
  <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" onclick="showPaymentLinkForm('${m.id}')">${t('acct.paymentLink')}</button>${m.status === 'trial' ? `<button class="btn gold" onclick="extendTrial('${m.id}')">${t('acct.extendTrial')}</button>` : ''}<button class="btn ghost" onclick="openMerchant('${m.id}');drawer('acctDrawer',false)">${t('acct.editMerchant')}</button></div>`;
  $('#acctD-subscription').innerHTML = `<div class="kv" style="margin-bottom:16px"><span class="k">${t('th.plan')}</span><span class="v">${planName(m.plan)}</span><span class="k">${t('acct.cycle')}</span><span class="v">${m.subscription_cycle === 'yearly' ? t('bill.cycleYearly') : t('bill.cycleMonthly')}</span><span class="k">${t('th.status')}</span><span class="v">${acctStateBadge(m.account_state || m.status)}</span><span class="k">${t('acct.subscriptionStart')}</span><span class="v">${fmtDate(m.subscription_started_at)}</span><span class="k">${t('acct.subscriptionEnds')}</span><span class="v">${fmtDate(m.subscription_ends_at)}</span><span class="k">${t('acct.trialEnds')}</span><span class="v">${fmtDate(m.trial_ends_at)}</span><span class="k">${t('acct.paymentMethod')}</span><span class="v">${t('acct.bankTransferOnly')}</span></div>
  <div class="sectiontitle">${t('acct.paymentLinks')}</div>
  <div class="tablewrap"><table class="data" style="min-width:560px"><thead><tr><th>${t('acct.linkPlan')}</th><th>${t('bill.thAmount')}</th><th>${t('acct.linkExpires')}</th><th>${t('acct.linkUses')}</th><th></th></tr></thead><tbody>${(d.payment_links || []).map(l => `<tr><td>${planName(l.plan)} · ${l.billing_cycle === 'yearly' ? t('bill.cycleYearly') : t('bill.cycleMonthly')}</td><td class="mono">${num(planAmountClient(l.plan, l.billing_cycle))} ${t('bill.sar')}</td><td class="mini">${fmtDate(l.expires_at)}</td><td class="mono">${num(l.used_count)}</td><td class="rowactions"><button class="btn xs ghost" onclick="copyText('${location.origin}/pay?link=${l.token}')">${t('action.copy')}</button></td></tr>`).join('') || `<tr><td colspan="5"><div class="empty">${t('acct.noLinks')}</div></td></tr>`}</tbody></table></div>`;
  $('#acctD-transfers').innerHTML = `<div class="tablewrap"><table class="data" style="min-width:640px"><thead><tr><th>${t('bill.thRef')}</th><th>${t('bill.thAmount')}</th><th>${t('bill.thStatus')}</th><th>${t('bill.thDate')}</th><th></th></tr></thead><tbody>${d.payments.map(x => `<tr><td class="mono ltr">${esc(x.ref)}</td><td class="mono">${num(x.amount)} ${t('bill.sar')}</td><td>${badge(x.status === 'pending' ? t('bill.pending') : x.status === 'confirmed' ? t('bill.confirmed') : t('bill.rejected'), x.status === 'pending' ? 'warn' : x.status === 'confirmed' ? 'ok' : 'bad')}</td><td class="mini">${fmtDateTime(x.created_at)}</td><td class="rowactions">${x.status === 'pending' ? `<button class="btn xs" onclick="reviewRequest('${x.id}','confirm')">${t('bill.confirm')}</button>` : ''}</td></tr>`).join('') || `<tr><td colspan="5"><div class="empty">${t('bill.noRequests')}</div></td></tr>`}</tbody></table></div>`;
  $('#acctD-activations').innerHTML = `<div class="timeline">${d.events.map(e => `<div class="tl-item ${e.type === 'suspended' || e.type === 'archived' ? 'bad' : 'ok'}"><div class="t">${acctEventName(e.type)}</div><div class="d">${fmtDateTime(e.created_at)} · ${esc(e.actor)}</div></div>`).join('') || `<div class="empty">${t('acct.noEvents')}</div>`}</div>`;
  $('#acctD-users').innerHTML = `<div class="tablewrap"><table class="data" style="min-width:560px"><thead><tr><th>${t('users.label')}</th><th>${t('users.role')}</th><th>${t('f.email')}</th><th>${t('th.status')}</th></tr></thead><tbody>${d.users.map(u => `<tr><td class="name">${esc(u.label || '—')}</td><td>${badge(u.role === 'merchant' ? t('users.merchant') : t('users.staff'), u.role === 'merchant' ? 'dark' : 'neutral')}</td><td class="ltr mini">${esc(u.email || '—')}</td><td>${badge(u.active ? t('bill.activeShort') : t('bill.inactive'), u.active ? 'ok' : 'bad')}</td></tr>`).join('') || `<tr><td colspan="4"><div class="empty">${t('users.none')}</div></td></tr>`}</tbody></table></div>`;
  $('#acctD-tickets').innerHTML = `<div class="tablewrap"><table class="data" style="min-width:560px"><thead><tr><th>${t('tickets.ref')}</th><th>${t('tickets.subject')}</th><th>${t('tickets.status')}</th><th></th></tr></thead><tbody>${d.tickets.map(x => `<tr><td class="mono ltr">${esc(x.ref)}</td><td class="name">${esc(x.subject)}</td><td>${ticketStatusBadge(x.status)}</td><td class="rowactions"><button class="btn xs ghost" onclick="openProviderTicket('${x.id}')">${t('tickets.openFile')}</button></td></tr>`).join('') || `<tr><td colspan="4"><div class="empty">${t('tickets.none')}</div></td></tr>`}</tbody></table></div>`;
  $('#acctD-audit').innerHTML = `<div class="tablewrap"><table class="data" style="min-width:560px"><thead><tr><th>${t('audit.when')}</th><th>${t('audit.actor')}</th><th>${t('audit.action')}</th></tr></thead><tbody>${d.audit.map(a => `<tr><td class="mini">${fmtDateTime(a.at)}</td><td class="mini">${esc(a.actor)}</td><td class="mono">${esc(a.action)}</td></tr>`).join('') || `<tr><td colspan="3"><div class="empty">${t('audit.none')}</div></td></tr>`}</tbody></table></div>`;
  $('#acctDActions').innerHTML = `<button class="btn" onclick="showPaymentLinkForm('${m.id}')">${t('acct.paymentLink')}</button>${m.status === 'trial' ? `<button class="btn gold" onclick="extendTrial('${m.id}')">${t('acct.extendTrial')}</button>` : ''}<div style="flex:1"></div><button class="btn ghost" onclick="drawer('acctDrawer',false)">${t('action.close')}</button>`;
}
function planAmountClient(plan, cycle) { const P = { seed: 0, athar: 149, ibdaa: 349, chains: 899 }; const Y = { seed: 0, athar: 1490, ibdaa: 3490, chains: 8990 }; return cycle === 'yearly' ? (Y[plan] || 0) : (P[plan] || 0); }
function showPaymentLinkForm(mid) {
  const m = ACCT_DATA && ACCT_DATA.merchant.id === mid ? ACCT_DATA.merchant : (ACCOUNTS && ACCOUNTS.rows.find(x => x.id === mid)) || { plan: 'ibdaa', name: '' };
  const ov = billModal(`<div class="bnhead"><div class="hic">🔗</div><div><h3>${t('acct.paymentLink')}</h3><div class="mini">${t('acct.linkHint')}</div></div></div>
  <div class="bnsec"><div class="bnsec-h"><span class="si">🏷️</span><span>${t('acct.linkPlan')}</span><span class="ln"></span></div>
    <div class="bnrow"><div class="field"><label>${t('th.plan')}</label><select id="plPlan">${['seed', 'athar', 'ibdaa', 'chains'].map(p => `<option value="${p}" ${p === m.plan ? 'selected' : ''}>${planName(p)}</option>`).join('')}</select></div><div class="field"><label>${t('acct.cycle')}</label><select id="plCycle"><option value="monthly">${t('bill.cycleMonthly')}</option><option value="yearly">${t('bill.cycleYearly')}</option></select></div></div>
    <div class="bnrow"><div class="field"><label>${t('acct.linkExpires')}</label><input type="number" id="plDays" min="1" max="90" value="30"></div><div class="field"><label>${t('acct.linkNote')}</label><input type="text" id="plNote" maxlength="300" placeholder="${t('acct.linkNotePh')}"></div></div>
  </div>
  <div class="bnfoot"><button class="btn" id="plCreate" style="flex:1">${t('acct.createLink')}</button><button class="btn ghost" id="plCancel">${t('action.cancel')}</button></div><div id="plResult" style="margin-top:14px"></div>`);
  ov.firstChild.style.maxWidth = '560px';
  ov.querySelector('#plCancel').onclick = () => ov.remove();
  ov.querySelector('#plCreate').onclick = async () => {
    const btn = ov.querySelector('#plCreate'); btn.disabled = true;
    try {
      const r = await api('/api/provider/accounts/' + mid + '/payment-link', { method: 'POST', body: { plan: ov.querySelector('#plPlan').value, billing_cycle: ov.querySelector('#plCycle').value, expires_days: Number(ov.querySelector('#plDays').value || 30), note: ov.querySelector('#plNote').value.trim() } });
      ov.querySelector('#plResult').innerHTML = `<div class="alert ok">${t('acct.linkCreated')}</div><div class="copybox"><code class="ltr">${esc(r.url)}</code><button class="btn xs ghost" id="plCopy">${t('action.copy')}</button></div><div class="field" style="margin-top:12px"><label>${t('acct.linkMessage')}</label><textarea id="plMsg" readonly style="min-height:120px">${esc(r.message)}</textarea></div><button class="btn ghost sm" id="plCopyMsg">${t('acct.copyMessage')}</button>`;
      ov.querySelector('#plCopy').onclick = () => copyText(r.url); ov.querySelector('#plCopyMsg').onclick = () => copyText(r.message);
      if (ACCT_DATA && ACCT_DATA.merchant.id === mid) openAccount(mid);
      toast(t('acct.linkCreated'), 'ok');
    } catch (e) { toast(e.message, 'bad'); btn.disabled = false; }
  };
}
async function extendTrial(mid) { const days = prompt(t('acct.extendPrompt'), '7'); if (days === null) return; try { const r = await api('/api/provider/accounts/' + mid + '/extend-trial', { method: 'POST', body: { days: Number(days) } }); toast(t('acct.trialExtended'), 'ok'); if (ACCT_DATA && ACCT_DATA.merchant.id === mid) openAccount(mid); loadAccounts(); } catch (e) { toast(e.message, 'bad'); } }
function ticketStatusBadge(s) { const map = { open: ['warn', t('tickets.open')], in_progress: ['info', t('tickets.inProgress')], resolved: ['ok', t('tickets.resolved')], closed: ['neutral', t('tickets.closed')] }; const x = map[s] || ['neutral', s]; return badge(x[1], x[0]); }
function ticketPriorityBadge(p) { const map = { urgent: ['bad', t('tickets.urgent')], high: ['warn', t('tickets.high')], normal: ['neutral', t('tickets.normal')], low: ['neutral', t('tickets.low')] }; const x = map[p] || ['neutral', p]; return badge(x[1], x[0]); }
function ticketCategoryName(c) { return t('tickets.cat_' + c) || c; }
async function loadProviderTickets() {
  $('#pvTicketStats').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  const p = new URLSearchParams(); if ($('#pvTicketSearch').value.trim()) p.set('search', $('#pvTicketSearch').value.trim()); if ($('#pvTicketStatus').value) p.set('status', $('#pvTicketStatus').value); if ($('#pvTicketPriority').value) p.set('priority', $('#pvTicketPriority').value);
  try { const r = await api('/api/provider/tickets?' + p); PV_TICKETS = r.rows || []; const st = r.stats || {};
    $('#pvTicketStats').innerHTML = stat(t('tickets.statTotal'), st.total || 0, t('tickets.title'), '🛟') + stat(t('tickets.statOpen'), st.open || 0, t('tickets.open'), '📂') + stat(t('tickets.statInProgress'), st.in_progress || 0, t('tickets.inProgress'), '🔧') + stat(t('tickets.statUrgent'), st.urgent || 0, t('tickets.urgent'), '🚨') + stat(t('tickets.statResolved'), st.resolved || 0, t('tickets.resolved'), '✅');
    $('#pvTicketBody').innerHTML = PV_TICKETS.map(x => `<tr data-ticket="${x.id}" style="cursor:pointer"><td class="mono ltr">${esc(x.ref)}</td><td class="name">${esc(x.merchant_name)}</td><td>${esc(x.subject)}</td><td>${ticketCategoryName(x.category)}</td><td>${ticketPriorityBadge(x.priority)}</td><td>${ticketStatusBadge(x.status)}</td><td class="mini">${fmtDateTime(x.last_message_at)}</td><td class="rowactions"><button class="btn xs ghost">${t('tickets.openFile')}</button></td></tr>`).join('') || `<tr><td colspan="8"><div class="empty">${t('tickets.none')}</div></td></tr>`;
    $$('#pvTicketBody tr[data-ticket]').forEach(tr => tr.onclick = () => openProviderTicket(tr.dataset.ticket));
  } catch (e) { $('#pvTicketBody').innerHTML = '<tr><td colspan="8"><div class="alert bad">' + esc(e.message) + '</div></td></tr>'; }
}
async function openProviderTicket(id) {
  try { const r = await api('/api/provider/tickets/' + id); CURRENT_TICKET = r; renderTicketDrawer(); drawer('ticketDrawer', true); } catch (e) { toast(e.message, 'bad'); }
}
function renderTicketDrawer() {
  const r = CURRENT_TICKET, x = r.ticket; $('#ticketDTitle').textContent = x.ref + ' · ' + x.subject; $('#ticketDStatus').innerHTML = ticketStatusBadge(x.status);
  $('#ticketDMeta').innerHTML = badge(r.merchant ? r.merchant.name : '—', 'dark') + ticketCategoryName(x.category) + ' ' + ticketPriorityBadge(x.priority) + `<span class="mini">${fmtDateTime(x.created_at)}</span>`;
  $('#ticketDThread').innerHTML = r.messages.map(m => `<div class="thread-msg ${m.author_role}"><div class="who"><span>${m.author_role === 'provider' ? t('tickets.provider') : t('tickets.merchantRole')}</span><span>${esc(m.author_label || '')}</span><span class="when">${fmtDateTime(m.created_at)}</span></div><div class="body">${esc(m.body)}</div></div>`).join('') || `<div class="empty">${t('tickets.emptyThread')}</div>`;
  $('#ticketDStatusSel').value = x.status; $('#ticketDReply').value = '';
}
async function sendProviderTicketReply() { const body = $('#ticketDReply').value.trim(); if (!body) return toast(t('tickets.needReply'), 'bad'); const btn = $('#ticketDSend'); btn.disabled = true; try { await api('/api/provider/tickets/' + CURRENT_TICKET.ticket.id + '/messages', { method: 'POST', body: { body } }); $('#ticketDReply').value = ''; toast(t('tickets.replied'), 'ok'); await openProviderTicket(CURRENT_TICKET.ticket.id); loadProviderTickets(); } catch (e) { toast(e.message, 'bad'); } finally { btn.disabled = false; } }
async function setProviderTicketStatus(status) { try { await api('/api/provider/tickets/' + CURRENT_TICKET.ticket.id, { method: 'PATCH', body: { status } }); toast(t('tickets.updated'), 'ok'); await openProviderTicket(CURRENT_TICKET.ticket.id); loadProviderTickets(); } catch (e) { toast(e.message, 'bad'); } }
function bindTask46() {
  $('#acctRefresh').addEventListener('click', loadAccounts);
  $('#acctSearch').addEventListener('input', debounce(loadAccounts, 350));
  ['acctState', 'acctPlan', 'acctCycle'].forEach(id => $('#' + id).addEventListener('change', loadAccounts));
  $$('#acctTabs button').forEach(b => b.onclick = () => { $$('#acctTabs button').forEach(x => x.classList.remove('active')); b.classList.add('active'); $$('#page-accounts .tabpane').forEach(p => p.classList.remove('active')); $('#acct-' + b.dataset.tab).classList.add('active'); });
  $$('#acctDTabs button').forEach(b => b.onclick = () => { $$('#acctDTabs button').forEach(x => x.classList.remove('active')); b.classList.add('active'); $$('#acctDrawer .tabpane').forEach(p => p.classList.remove('active')); $('#acctD-' + b.dataset.tab).classList.add('active'); });
  $('#acctDClose').addEventListener('click', () => drawer('acctDrawer', false));
  $('#pvTicketRefresh').addEventListener('click', loadProviderTickets);
  $('#pvTicketSearch').addEventListener('input', debounce(loadProviderTickets, 350));
  ['pvTicketStatus', 'pvTicketPriority'].forEach(id => $('#' + id).addEventListener('change', loadProviderTickets));
  $('#ticketDClose').addEventListener('click', () => drawer('ticketDrawer', false));
  $('#ticketDCloseFt').addEventListener('click', () => drawer('ticketDrawer', false));
  $('#ticketDSend').addEventListener('click', sendProviderTicketReply);
  $('#ticketDStatusSel').addEventListener('change', e => setProviderTicketStatus(e.target.value));
}

/* ===== v49: إدارة المزوّد لعروض تاجر قائم (تبويب العروض في الدرج) ===== */
let MD_OFFERS = [];
function pvOfferType(type) { const x = (BasmaCategories.TYPES || {})[type] || {}; return LANG === 'en' ? (x.en || type) : (x.ar || type); }
function pvOfferStatus(status) { const x = (BasmaCategories.STATUS || {})[status] || BasmaCategories.STATUS.active; return badge(LANG === 'en' ? x.en : x.ar, x.kind); }
function pvOfferValue(o) { if (o.type === 'percent') return esc(o.value) + '٪'; if (o.type === 'fixed') return esc(o.value) + ' ' + t('offers.sar'); return esc(o.value || pvOfferType(o.type)); }
async function loadMerchantOffers() {
  $('#mdOffers').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  try {
    const r = await api('/api/provider/merchants/' + CURRENT.id + '/offers');
    MD_OFFERS = r.rows || []; renderMerchantOffers(r);
  } catch (e) { $('#mdOffers').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
}
function renderMerchantOffers(r) {
  const cat = r.category;
  const seedList = cat ? BasmaCategories.offers(cat) : [];
  const seedHtml = cat
    ? `<div id="mdOfferSeed" class="seed-list">${seedList.map(s => `<label class="seed-item"><input type="checkbox" value="${s.key}"><div class="si-b"><div class="si-t">${esc(s.title)}</div><div class="si-d">${esc(s.desc || '')}</div></div><span class="si-type">${esc((BasmaCategories.TYPES[s.type] || {}).icon || '')} ${esc(pvOfferType(s.type))}</span></label>`).join('')}</div>
       <button class="btn sm" id="mdSeedBtn">${t('md.seedBtn')}</button>`
    : `<div class="alert warn">${t('md.seedNoCat')}</div>`;
  const cards = MD_OFFERS.length ? MD_OFFERS.map(o => `<div class="offer-card">
      <div class="oc-top"><span class="oc-type">${esc((BasmaCategories.TYPES[o.type] || {}).icon || '')} ${esc(pvOfferType(o.type))}</span>${pvOfferStatus(o.status)}</div>
      <div class="oc-title">${esc(o.title)}</div><div class="oc-value">${pvOfferValue(o)}</div>
      <div class="oc-meta"><span>🗓️ ${fmtDate(o.start_date)} ← ${o.end_date ? fmtDate(o.end_date) : t('offers.openEnd')}</span></div>
      <div class="oc-actions"><button class="btn xs ${o.active ? 'ghost' : ''}" data-mtoggle="${o.id}" data-active="${o.active ? 1 : 0}">${o.active ? t('offers.pause') : t('offers.resume')}</button><button class="btn xs danger" data-mdel="${o.id}">${t('offers.delete')}</button></div>
    </div>`).join('') : `<div class="offer-empty"><div class="big">🏷️</div>${t('offers.none')}</div>`;
  const today = new Date().toISOString().slice(0, 10), plus30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  $('#mdOffers').innerHTML = `
    <div class="sectiontitle">${t('md.offersTitle')}</div>
    <div class="mini" style="margin-bottom:12px">${t('md.offersSub')}</div>
    <div class="sectiontitle">${t('md.seedTitle')} ${cat ? `(${esc(BasmaCategories.label(cat, r.category_label, LANG))})` : ''}</div>
    ${seedHtml}
    <div class="sectiontitle" style="margin-top:18px">${t('md.offersCurrent')} · <span class="mono">${num(MD_OFFERS.length)}</span></div>
    <div id="mdOfferList" class="offer-grid">${cards}</div>
    <div class="sectiontitle" style="margin-top:18px">${t('md.offerAdd')}</div>
    <form id="mdOfferForm">
      <div class="formgrid">
        <div class="field"><label>${t('offers.type')}</label><select id="mdOfType">${Object.keys(BasmaCategories.TYPES).map(k => `<option value="${k}">${esc((BasmaCategories.TYPES[k].icon || '') + ' ' + pvOfferType(k))}</option>`).join('')}</select></div>
        <div class="field"><label>${t('offers.value')}</label><input type="text" id="mdOfValue" maxlength="60" placeholder="10 / 50 / 1 + 1"></div>
      </div>
      <div class="field"><label>${t('offers.titleF')}</label><input type="text" id="mdOfTitle" maxlength="120"></div>
      <div class="formgrid">
        <div class="field"><label>${t('offers.start')}</label><input type="date" id="mdOfStart" dir="ltr" value="${today}"></div>
        <div class="field"><label>${t('offers.end')}</label><input type="date" id="mdOfEnd" dir="ltr" value="${plus30}"></div>
      </div>
      <button class="btn sm" type="submit">${t('md.offerAddBtn')}</button>
    </form>`;
  if ($('#mdSeedBtn')) $('#mdSeedBtn').addEventListener('click', seedMerchantOffers);
  $('#mdOfferForm').addEventListener('submit', createMerchantOffer);
  $$('#mdOfferList [data-mtoggle]').forEach(b => b.addEventListener('click', () => toggleMerchantOffer(b.dataset.mtoggle, b.dataset.active === '1')));
  $$('#mdOfferList [data-mdel]').forEach(b => b.addEventListener('click', () => deleteMerchantOffer(b.dataset.mdel)));
}
async function seedMerchantOffers() {
  const keys = $$('#mdOfferSeed input:checked').map(x => x.value);
  if (!keys.length) return toast(t('md.seedNone'), 'bad');
  try { const r = await api('/api/provider/merchants/' + CURRENT.id + '/offers/seed', { method: 'POST', body: { keys } }); toast(t('ob.seeded', { n: num(r.seeded) }), 'ok'); await loadMerchantOffers(); } catch (e) { toast(e.message, 'bad'); }
}
async function createMerchantOffer(e) {
  e.preventDefault();
  const title = $('#mdOfTitle').value.trim();
  if (title.length < 2) return toast(t('offers.needTitle'), 'bad');
  const body = { type: $('#mdOfType').value, title, value: $('#mdOfValue').value.trim(), start_date: $('#mdOfStart').value || null, end_date: $('#mdOfEnd').value || null, active: true };
  try { await api('/api/provider/merchants/' + CURRENT.id + '/offers', { method: 'POST', body }); toast(t('offers.created'), 'ok'); await loadMerchantOffers(); } catch (err) { toast(err.message, 'bad'); }
}
async function toggleMerchantOffer(id, active) { try { await api('/api/provider/merchants/' + CURRENT.id + '/offers/' + id, { method: 'PATCH', body: { active: !active } }); toast(t('offers.updated'), 'ok'); await loadMerchantOffers(); } catch (e) { toast(e.message, 'bad'); } }
async function deleteMerchantOffer(id) {
  const ok = await confirmDialog({ title: t('offers.delete'), body: t('offers.deleteConfirm'), okLabel: t('offers.delete'), danger: true });
  if (!ok.ok) return;
  try { await api('/api/provider/merchants/' + CURRENT.id + '/offers/' + id, { method: 'DELETE' }); toast(t('offers.deleted'), 'ok'); await loadMerchantOffers(); } catch (e) { toast(e.message, 'bad'); }
}

/* ═══ استوديو الإنتاج — يُحمّل داخل إطار بعد التحقق من الجلسة ═══ */
function loadStudioFrame() {
  const f = $('#stFrame'); if (!f) return;
  const wrap = $('#stFrameWrap');
  if (wrap && !$('#stFrameMsg')) {
    const msg = document.createElement('div');
    msg.id = 'stFrameMsg';
    msg.style.cssText = 'text-align:center;color:#6B7C86;font-size:13px;padding:40px 16px;line-height:1.9';
    msg.innerHTML = '⏳ جارٍ تحميل الاستوديو…';
    wrap.appendChild(msg);
    const t = setTimeout(() => {
      if (f.dataset.ok !== '1') msg.innerHTML = 'تعذّر تحميل الاستوديو.<br><a href="/provider-studio.html" target="_blank" style="color:#135643;font-weight:800">افتحه في نافذة مستقلة</a> أو حدّث الصفحة (F5).';
    }, 12000);
    f.addEventListener('load', () => { f.dataset.ok = '1'; clearTimeout(t); msg.remove(); });
  }
  if (f.dataset.loaded !== '1') { f.src = '/provider-studio.html'; f.dataset.loaded = '1'; }
}
