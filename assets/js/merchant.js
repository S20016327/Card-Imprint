'use strict';
/* Merchant Console — bilingual (AR default / EN toggle), Latin numbers */
let ME = null, MERCHANT = null, FEATURES = {}, BRANCHES = [], PROGRAM = null, CAMPAIGNS = [], ANALYTICS = null;
let custPage = 1, custTotal = 0, custLimit = 20, current = null, currentPage = 'overview';
const FEAT_ICON = { customers: '👥', custom_links: '🔗', circle_notifications: '📍', wallet_passes: '💳', basic_reports: '📊', campaigns: '🎉', ai_taste: '✨', pos_integrations: '🧾', advanced_reports: '📈', api_access: '🔌', team_roles: '🧑‍💼', unlimited_branches: '🏬', custom_card_art: '🎨', gift_stamps: '🎁', group_challenges: '🏆', referrals: '🤝', rewards_market: '🛍️', weekly_reports: '📊', live_queue: '🔔' };
const PLAN_PRICE = { seed: 'SAR 0', athar: 'SAR 149', ibdaa: 'SAR 349', chains: 'SAR 899+' };
/* أيقونة الختم تتبع فئة النشاط (v49) — لا نفترض القهوة لغير المقاهي */
const mCatIcon = () => (window.BasmaCategories && MERCHANT && window.BasmaCategories.icon(MERCHANT.category)) || '☕';

async function init() {
  ME = await requireAuth('merchant');
  MERCHANT = ME.merchant; FEATURES = ME.features || {};
  applyLang(); bindLang(); bindMenu(); bindLogout(); bindNav(); bindAdd(); bindDrawer(); bindFilters(); bindBirthdayGifts();
  $('#sideMerchant').textContent = MERCHANT.name;
  await loadSettings();
  await showPage(initialMerchantPage());
}
const MERCHANT_PAGES = ['overview', 'customers', 'links', 'program', 'branches', 'circle', 'campaigns', 'offers', 'team', 'api', 'growth', 'pos', 'queue', 'reports', 'brand', 'poster', 'plan', 'tickets'];
function merchantHashPage() {
  /* ندعم #queue و #/queue?display=1 (وضع الشاشة الثانية) دون كسر التنقل الحالي. */
  const h = String(location.hash || '').replace(/^#\/?/, '').split('?')[0].trim();
  return MERCHANT_PAGES.includes(h) ? h : null;
}
function initialMerchantPage() {
  return merchantHashPage() || 'overview';
}
function onLangChange() {
  $('#sideMeta').innerHTML = `${badge(planName(MERCHANT.plan), 'gold')} ${badge(merchantStatus(MERCHANT.status)[0], merchantStatus(MERCHANT.status)[1])}`;
  $('#topPlan').innerHTML = badge(planName(MERCHANT.plan), 'gold');
  showPage(currentPage);
  if (current && $('#custDrawer').classList.contains('show')) renderDrawer();
}
/* تغيّر الهاش داخل نفس الصفحة يفتح الصفحة المطلوبة (روابط مباشرة + زر الرجوع). */
window.addEventListener('hashchange', () => {
  if (!MERCHANT) return; /* تجاهل تغيّر الهاش قبل اكتمال init (لا نداءات ولا رسم مبكر) */
  const h = merchantHashPage();
  if (h && h !== currentPage) showPage(h);
});
function bindNav() {
  $$('.side-nav a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); showPage(a.dataset.page); $('#sidebar').classList.remove('show'); }));
  $('#ovRefresh').addEventListener('click', () => loadOverview());
  $('#qaAdd').addEventListener('click', openAdd);
  $('#qaJoin').addEventListener('click', () => { const b = BRANCHES[0]; if (b) copyText(`${location.origin}/join/${b.join_slug}`); });
  $('#qaInactive').addEventListener('click', () => { $('#fStatus').value = 'inactive'; showPage('customers'); });
  $('#qaReward').addEventListener('click', () => showPage('program'));
  $('#exportBtn').addEventListener('click', exportCsv);
  bindTask46Merchant();
  bindOffers();
}
async function loadSettings() {
  const s = await api('/api/merchant/settings');
  BRANCHES = s.branches || []; PROGRAM = s.program; CAMPAIGNS = s.campaigns || []; FEATURES = s.features || {};
  $('#sideMeta').innerHTML = `${badge(planName(MERCHANT.plan), 'gold')} ${badge(merchantStatus(MERCHANT.status)[0], merchantStatus(MERCHANT.status)[1])}`;
  $('#topPlan').innerHTML = badge(planName(MERCHANT.plan), 'gold');
  const opts = BRANCHES.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('');
  $('#fBranch').innerHTML = `<option value="">${t('cust.allBranches')}</option>` + opts;
  $('#aBranch').innerHTML = '<option value="">—</option>' + opts;
  if (currentPage === 'branches') renderBranches();
}
async function showPage(page) {
  currentPage = page;
  $$('.page').forEach(p => p.classList.remove('active'));
  $('#page-' + page).classList.add('active');
  $$('.side-nav a').forEach(a => a.classList.toggle('active', a.dataset.page === page));
  $('#pageTitle').textContent = t('nav.' + page);
  try { history.replaceState(null, '', '#' + page); } catch {}
  if (page === 'overview') { await loadOverview(); mountSeedPromo(); }
  if (page === 'customers') { custPage = 1; await loadCustomers(); }
  if (page === 'links') await loadLinks();
  if (page === 'program') { renderProgram(); renderCategoryCard(); }
  if (page === 'branches') renderBranches();
  if (page === 'circle') renderCircle();
  if (page === 'campaigns') renderCampaigns();
  if (page === 'offers') await loadOffers();
  if (page === 'team') await loadTeam();
  if (page === 'api') await loadApi();
  if (page === 'growth') await renderGrowth();
  if (page === 'pos') await loadPos();
  if (page === 'queue' && window.BasmaQueue) window.BasmaQueue.mount($('#lqMerchant'), { role: 'merchant' });
  if (page === 'reports') await loadReports();
  if (page === 'brand') await renderBrand();
  if (page === 'poster') await renderPoster();
  if (page === 'plan') await renderPlan();
  if (page === 'tickets') await loadMerchantTickets();
}
/* ----- فريق المتجر (ميزة team_roles — باقة سلاسل) ----- */
let teamBound = false;
async function loadTeam() {
  const on = !!FEATURES.team_roles;
  $('#teamGate').classList.toggle('hidden', on);
  $('#teamBody').classList.toggle('hidden', !on);
  if (!on) return;
  if (!teamBound) {
    teamBound = true;
    $('#teamForm').addEventListener('submit', addStaff);
    $('#teamRefresh').addEventListener('click', renderTeamList);
  }
  await renderTeamList();
}
async function renderTeamList() {
  $('#teamList').innerHTML = '<div class="skeleton" style="height:60px"></div>';
  const r = await api('/api/merchant/team');
  const head = `<thead><tr><th>${t('team.colName')}</th><th>${t('th.status')}</th><th>${t('team.lastLogin')}</th><th></th></tr></thead>`;
  const rows = (r.rows || []).map(x => `<tr><td class="name">${esc(x.label)}</td><td>${x.active ? badge(t('mstatus.active'), 'ok') : badge(t('mstatus.suspended'), 'bad')}</td><td class="mini">${x.last_login_at ? fmtDateTime(x.last_login_at) : '—'}</td><td class="rowactions"><button class="btn xs ghost" data-reissue="${x.id}">${t('team.reissue')}</button><button class="btn xs ${x.active ? 'danger' : ''}" data-toggle="${x.id}" data-active="${x.active ? 1 : 0}">${x.active ? t('team.disable') : t('team.enable')}</button></td></tr>`).join('');
  $('#teamList').innerHTML = `<table class="data" style="min-width:520px">${head}<tbody>${rows || `<tr><td colspan="4"><div class="empty">${t('team.none')}</div></td></tr>`}</tbody></table>`;
  $$('#teamList [data-toggle]').forEach(b => b.addEventListener('click', () => toggleStaff(b.dataset.toggle, b.dataset.active === '1')));
  $$('#teamList [data-reissue]').forEach(b => b.addEventListener('click', () => reissueStaff(b.dataset.reissue)));
}
async function addStaff(e) {
  e.preventDefault(); $('#teamResult').innerHTML = '';
  try {
    const r = await api('/api/merchant/team', { method: 'POST', body: { label: $('#teamName').value } });
    $('#teamResult').innerHTML = `<div class="alert ok">${t('team.created')}</div><div class="copybox" style="margin-bottom:8px"><code>${r.access_code}</code><button class="btn xs ghost" onclick="copyText('${r.access_code}')">${t('action.copy')}</button></div><div class="mini">${t('team.loginAt')}: <code>${r.login_url}</code></div>`;
    $('#teamForm').reset(); toast(t('team.created'), 'ok'); await renderTeamList();
  } catch (err) { $('#teamResult').innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
}
async function toggleStaff(id, active) {
  try { await api('/api/merchant/team/' + id, { method: 'PATCH', body: { active: !active } }); toast(t('toast.saved'), 'ok'); await renderTeamList(); }
  catch (e) { toast(e.message, 'bad'); }
}
async function reissueStaff(id) {
  try { const r = await api('/api/merchant/team/' + id + '/access-code', { method: 'POST', body: {} });
    $('#teamResult').innerHTML = `<div class="alert ok">${t('team.newCode')}</div><div class="copybox"><code>${r.access_code}</code><button class="btn xs ghost" onclick="copyText('${r.access_code}')">${t('action.copy')}</button></div>`;
    toast(t('toast.saved'), 'ok');
  } catch (e) { toast(e.message, 'bad'); }
}
/* ----- مفاتيح API + تكامل POS (ميزة api_access — باقة سلاسل) ----- */
let apiBound = false, POS_BASE = '';
async function loadApi() {
  const on = !!FEATURES.api_access;
  $('#apiGate').classList.toggle('hidden', on);
  $('#apiBody').classList.toggle('hidden', !on);
  if (!on) return;
  if (!apiBound) {
    apiBound = true;
    $('#apiForm').addEventListener('submit', addApiKey);
    $('#apiRefresh').addEventListener('click', renderApiKeys);
  }
  await renderApiKeys();
}
function apiDocsText() {
  const b = POS_BASE || '/api/pos';
  return `GET  ${b}/me\nGET  ${b}/customers?search=05xxxxxxxx\nPOST ${b}/stamps       {"customer_id":"<uuid>","idempotency_key":"<uuid>"}\nPOST ${b}/redemptions  {"customer_id":"<uuid>"}\n\ncurl -X POST ${b}/stamps \\\n  -H "Authorization: Bearer basma-api-..." \\\n  -H "Content-Type: application/json" \\\n  -d '{"customer_id":"...","idempotency_key":"..."}'`;
}
async function renderApiKeys() {
  $('#apiList').innerHTML = '<div class="skeleton" style="height:60px"></div>';
  const r = await api('/api/merchant/api-keys');
  POS_BASE = r.pos_base || '';
  $('#apiDocs').textContent = apiDocsText();
  const head = `<thead><tr><th>${t('api.colName')}</th><th>${t('api.colPrefix')}</th><th>${t('th.status')}</th><th>${t('api.lastUsed')}</th><th></th></tr></thead>`;
  const rows = (r.rows || []).map(x => `<tr><td class="name">${esc(x.label)}</td><td><code>${esc(x.key_prefix)}…</code></td><td>${x.active ? badge(t('mstatus.active'), 'ok') : badge(t('api.revoked'), 'bad')}</td><td class="mini">${x.last_used_at ? fmtDateTime(x.last_used_at) : '—'}</td><td class="rowactions"><button class="btn xs ${x.active ? 'danger' : ''}" data-apitoggle="${x.id}" data-active="${x.active ? 1 : 0}">${x.active ? t('api.revoke') : t('api.enable')}</button><button class="btn xs ghost" data-apidel="${x.id}">${t('api.delete')}</button></td></tr>`).join('');
  $('#apiList').innerHTML = `<table class="data" style="min-width:640px">${head}<tbody>${rows || `<tr><td colspan="5"><div class="empty">${t('api.none')}</div></td></tr>`}</tbody></table>`;
  $$('#apiList [data-apitoggle]').forEach(b => b.addEventListener('click', () => toggleApiKey(b.dataset.apitoggle, b.dataset.active === '1')));
  $$('#apiList [data-apidel]').forEach(b => b.addEventListener('click', () => deleteApiKey(b.dataset.apidel)));
}
async function addApiKey(e) {
  e.preventDefault(); $('#apiResult').innerHTML = '';
  try {
    const r = await api('/api/merchant/api-keys', { method: 'POST', body: { label: $('#apiName').value } });
    $('#apiResult').innerHTML = `<div class="alert ok">${t('api.created')}</div><div class="copybox" style="margin-bottom:8px"><code>${r.api_key}</code><button class="btn xs ghost" onclick="copyText('${r.api_key}')">${t('action.copy')}</button></div><div class="mini">${t('api.onceWarning')}</div>`;
    $('#apiForm').reset(); toast(t('api.created'), 'ok'); await renderApiKeys();
  } catch (err) { $('#apiResult').innerHTML = `<div class="alert bad">${esc(err.message)}</div>`; }
}
async function toggleApiKey(id, active) {
  try { await api('/api/merchant/api-keys/' + id, { method: 'PATCH', body: { active: !active } }); toast(t('toast.saved'), 'ok'); await renderApiKeys(); }
  catch (e) { toast(e.message, 'bad'); }
}
async function deleteApiKey(id) {
  if (!confirm(t('api.deleteConfirm'))) return;
  try { await api('/api/merchant/api-keys/' + id, { method: 'DELETE' }); toast(t('toast.saved'), 'ok'); await renderApiKeys(); }
  catch (e) { toast(e.message, 'bad'); }
}
function statCard(label, value, sub, icon, spark) { return `<div class="stat"><div class="kpi-ic">${icon}</div><div class="l">${label}</div><div class="v mono">${num(value)}</div><div class="d">${sub || ''}</div>${spark ? sparkline(spark) : ''}</div>`; }
/* ----- Task-44 Part A: البانر الترويجي (Carousel + Spotlight) ----- */
let PROMO_CAR = [], promoIdx = 0, promoTimer = null;
async function loadPromo() {
  try {
    const r = await api('/api/public/banners?merchant_id=' + encodeURIComponent(MERCHANT.id));
    PROMO_CAR = r.carousel || [];
    renderPromoCarousel();
    if (r.spotlight) maybeSpotlight(r.spotlight);
  } catch (e) { /* البانر اختياري — لا يعطّل اللوحة */ }
}
function promoSlideHTML(x) {
  const bg = x.image_data ? 'background-image:url(' + x.image_data + ')' : 'background:linear-gradient(120deg,#0E4436,#1A6B54)';
  return '<div class="promo-slide" style="' + bg + '" data-link="' + esc(x.link_url || '') + '"><div class="ov"><h2>' + esc(x.title) + '</h2>' + (x.subtitle ? '<p>' + esc(x.subtitle) + '</p>' : '') + (x.cta_text ? '<span class="cta">' + esc(x.cta_text) + '</span>' : '') + '</div></div>';
}
function renderPromoCarousel() {
  const box = $('#promoCarousel'); if (!box) return;
  if (promoTimer) { clearInterval(promoTimer); promoTimer = null; }
  if (!PROMO_CAR.length) { box.innerHTML = ''; box.style.display = 'none'; return; }
  box.style.display = 'block';
  const multi = PROMO_CAR.length > 1;
  box.innerHTML = '<div class="promo-carousel"><div class="promo-slides" id="promoSlides">' + PROMO_CAR.map(promoSlideHTML).join('') + '</div>' + (multi ? '<button class="promo-nav prev" id="promoPrev">‹</button><button class="promo-nav next" id="promoNext">›</button><div class="promo-dots" id="promoDots">' + PROMO_CAR.map((_, i) => '<i class="' + (i === 0 ? 'on' : '') + '" data-i="' + i + '"></i>').join('') + '</div>' : '') + '</div>';
  promoIdx = 0;
  $$('#promoSlides .promo-slide').forEach(sl => sl.onclick = () => { const l = sl.dataset.link; if (l) location.href = l; });
  if (multi) {
    $('#promoPrev').onclick = e => { e.stopPropagation(); promoGo((promoIdx - 1 + PROMO_CAR.length) % PROMO_CAR.length); };
    $('#promoNext').onclick = e => { e.stopPropagation(); promoGo((promoIdx + 1) % PROMO_CAR.length); };
    $$('#promoDots i').forEach(d => d.onclick = e => { e.stopPropagation(); promoGo(+d.dataset.i); });
    promoTimer = setInterval(() => promoGo((promoIdx + 1) % PROMO_CAR.length), 4500);
  }
}
function promoGo(i) { promoIdx = i; const s = $('#promoSlides'); if (s) s.style.transform = 'translateX(' + (i * 100) + '%)'; $$('#promoDots i').forEach((d, j) => d.className = j === i ? 'on' : ''); }
function maybeSpotlight(x) {
  try { if (sessionStorage.getItem('basma_promo_spot_' + x.id)) return; } catch (e) {}
  const bg = x.image_data ? 'background-image:url(' + x.image_data + ')' : 'background:linear-gradient(120deg,#0E4436,#1A6B54)';
  const ov = document.createElement('div'); ov.className = 'promo-spot'; ov.id = 'promoSpot';
  ov.innerHTML = '<div class="pcard"><div class="img" style="' + bg + '"><button class="x" id="promoSpotX">×</button></div><div class="body"><h2>' + esc(x.title) + '</h2>' + (x.subtitle ? '<p>' + esc(x.subtitle) + '</p>' : '') + (x.cta_text ? '<button class="cta" id="promoSpotCta">' + esc(x.cta_text) + '</button>' : '') + '<button class="skip" id="promoSpotSkip">' + t('promo.skip') + '</button></div></div>';
  document.body.appendChild(ov);
  const close = () => { try { sessionStorage.setItem('basma_promo_spot_' + x.id, '1'); } catch (e) {} ov.remove(); };
  ov.querySelector('#promoSpotX').onclick = close;
  ov.querySelector('#promoSpotSkip').onclick = close;
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  const cta = ov.querySelector('#promoSpotCta'); if (cta) cta.onclick = () => { close(); if (x.link_url) location.href = x.link_url; };
}
/* ═══ v68: التاجر يعرف حالته بلا سؤال + تثبيت موقع الفرع + نسخ رابط الزبائن ═══ */
function renderSubBanner(ov) {
  const host = $('#ovSubBanner'); if (!host) return;
  const pn = $('#ovPlanName'); if (pn) pn.textContent = planName(MERCHANT && MERCHANT.plan);
  const mb = $('#ovMiniBar'); if (mb) mb.style.display = 'flex';
  const sub = ov.subscription || (ov.stats && ov.stats.subscription) || null;
  /* v71: طلب التجديد الذي أنشأته الأتمتة يظهر للتاجر فورًا — لا يبقى في الخلفية */
  const pend = (ov.billing && ov.billing.pending && ov.billing.pending[0]) || null;
  if (pend && $('#ovAutoPay')) {
    const box = $('#ovAutoPay');
    box.style.display = 'flex';
    box.innerHTML = `<span style="font-size:16px">🧾</span>
      <span style="font-size:12.5px;flex:1;min-width:200px">طلب تجديد جاهز — باقة <b>${esc(pend.plan)}</b> · <b>${num(pend.amount)}</b> ر.س · المرجع <b dir="ltr">${esc(pend.ref || '')}</b></span>
      <a class="btn xs" href="#plan">أكمل الدفع</a>`;
  }
  const st = sub && sub.state ? sub.state : null;
  const box = (kind, icon, title, body, ctaLabel, ctaHref) => `<div class="alert ${kind}" style="margin-bottom:14px;display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap">
      <div style="font-size:20px;line-height:1">${icon}</div>
      <div style="flex:1;min-width:220px"><b style="display:block;margin-bottom:3px">${title}</b><span style="font-size:12.5px;opacity:.9;line-height:1.75">${body}</span></div>
      ${ctaLabel ? `<a class="btn xs" href="${ctaHref}">${ctaLabel}</a>` : ''}
    </div>`;
  if (!st || st === 'active' || st === 'free') { host.innerHTML = ''; return; }
  if (st === 'trial') {
    host.innerHTML = box('', '🧪', `تجربتك سارية — يتبقى ${num(sub.days_left || 0)} ${(sub.days_left || 0) <= 2 ? 'يوم' : 'أيام'}`,
      'كل الميزات مفتوحة. لن يُخصم شيء تلقائيًا، ولن يُحذف شيء بعد التجربة.', 'اختر باقتك', '/merchant.html#plan');
  } else if (st === 'grace') {
    host.innerHTML = box('warn', '⏳', `فترة سماح — يتبقى ${num(sub.grace_left || 0)} ${(sub.grace_left || 0) <= 2 ? 'يوم' : 'أيام'}`,
      'كل شيء يعمل الآن. بعد انتهاء السماح تُقفل الميزات المدفوعة فقط — عملاؤك وكروتهم وأختامهم تبقى تعمل دائمًا.', 'جدّد الآن', '/merchant.html#plan');
  } else if (st === 'expired') {
    host.innerHTML = box('bad', '⛔', `اشتراكك انتهى منذ ${num(sub.days_since || 0)} ${(sub.days_since || 0) <= 2 ? 'يوم' : 'أيام'}`,
      'كرت عملائك ما زال يعمل والأختام تُسجَّل — لم يتأثر أحد. المقفلة هي التقارير وبصمة الذوق وربط الكاشير والفروع الإضافية.', 'أعد الميزات الآن', '/merchant.html#plan');
  } else if (st === 'suspended') {
    host.innerHTML = box('bad', '🚫', 'الحساب موقوف', 'تواصل مع الدعم لإعادة التفعيل.', 'الدعم', '/merchant.html#tickets');
  } else { host.innerHTML = ''; }
}
function renderLocNudge(ov) {
  const host = $('#ovLocNudge'); if (!host) return;
  host.innerHTML = '';
  const bs = (ov.branches || []).filter(b => b.active !== false);
  if (!bs.length) return;
  const unverified = bs.filter(b => !b.lat || !b.lng || b.location_source === 'city_default' || b.location_source === 'unverified' || (b.name || '').includes('الفرع الرئيسي') && b.location_source === 'manual');
  if (!unverified.length) return;
  const el = document.createElement('div');
  el.className = 'alert warn';
  el.style.cssText = 'margin-bottom:14px;display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap';
  el.innerHTML = `<div style="font-size:20px;line-height:1">📍</div>
    <div style="flex:1;min-width:220px"><b style="display:block;margin-bottom:3px">تثبيت موقع فرعك — خطوة واحدة</b>
    <span style="font-size:12.5px;opacity:.9;line-height:1.75">الدائرة الذكية لا تنادي عميلك قبل أن تحدّد مكان فرعك بدقة. اضغط «ثبّت الموقع» واسحب الدبوس على باب محلك.</span></div>
    <a class="btn xs" href="/merchant.html#branches">ثبّت الموقع</a>`;
  host.appendChild(el);
}
async function loadOverview() {
  loadPromo();
  const [ov, an] = await Promise.all([api('/api/merchant/overview'), api('/api/merchant/analytics')]);
  renderSubBanner(ov);
  renderLocNudge(ov);
  ANALYTICS = an; const st = ov.stats || {}; const spark = an.days.map(d => d.stamps);
  $('#ovStats').innerHTML =
    statCard(t('ov.customers'), st.customers_total, `${num(st.customers_active)} ${t('ov.active')}`, '👥') +
    statCard(t('ov.activeCards'), st.cards_active, `${num(st.branches_total)} ${t('ov.branches')}`, '💳') +
    statCard(t('ov.stampsToday'), st.stamps_today, `${num(st.stamps_total)} ${t('ov.total')}`, mCatIcon(), spark) +
    statCard(t('ov.redeemedToday'), st.redemptions_today, t('ov.rewardsGiven'), '🎁') +
    statCard(t('ov.linksActivated'), st.links_activated, `${num(st.links_sent)} ${t('ov.sent')}`, '🔗');
  $('#ovChart').innerHTML = barsChart(an.days);
  $('#ovTiers').innerHTML = donut(an.tiers);
  $('#ovSources').innerHTML = hbars(an.sources, Object.fromEntries(Object.keys(an.sources || {}).map(k => [k, sourceLabel(k)])));
  $('#ovStatuses').innerHTML = hbars(an.statuses, Object.fromEntries(Object.keys(an.statuses || {}).map(k => [k, t('status.' + k)])));
  const advOn = !!((ov.features && ov.features.advanced_reports) || FEATURES.advanced_reports); const advCard = $('#advCard'); if (advCard) advCard.hidden = !advOn;
  if (advOn) { try { const adv = await api('/api/merchant/analytics/advanced'); $('#ovAdvanced').innerHTML = renderAdvanced(adv); } catch (e) { $('#ovAdvanced').innerHTML = `<div class="mini">${esc(e.message)}</div>`; } }
  const icons = { stamp: mCatIcon(), redeem: '🎁', link: '🔗', circle: '📍' };
  $('#ovActivity').innerHTML = (ov.activity || []).length ? ov.activity.map(a => `<li><span class="ic">${icons[a.kind] || '•'}</span><span class="t">${esc(a.text)}</span><span class="at">${rel(a.at)}</span></li>`).join('') : `<li class="mini">${t('ov.noActivity')}</li>`;
  $('#ovBranchLinks').innerHTML = BRANCHES.map(b => { const u = `${location.origin}/join/${b.join_slug}`; return `<div class="copybox" style="margin-bottom:8px"><code style="direction:ltr">${u}</code><button class="btn xs" data-copy="${u}">📋 ${t('action.copy')}</button><a class="btn xs ghost" href="${u}" target="_blank" rel="noopener">↗ ${t('action.open')}</a></div>`; }).join('') || `<div class="mini">${t('ov.noBranches')}</div>`;
  $$('#ovBranchLinks [data-copy]').forEach(btn => btn.addEventListener('click', () => copyText(btn.dataset.copy)));
}
function renderAdvanced(a) {
  const r = a.retention || {}, tot = a.totals || {};
  const kpis = `<div class="adv-kpis">
    <div class="adv-kpi"><b class="mono">${num(r.retention_rate || 0)}%</b><span>${t('adv.repeatRate')}</span></div>
    <div class="adv-kpi"><b class="mono">${num(r.repeat || 0)}/${num(r.activated || 0)}</b><span>${t('adv.repeat')}</span></div>
    <div class="adv-kpi"><b class="mono">${num(r.dormant || 0)}</b><span>${t('adv.dormant')}</span></div>
    <div class="adv-kpi"><b class="mono">${num(tot.rewards_per_100_stamps || 0)}</b><span>${t('adv.rewardsPer100')}</span></div></div>`;
  const coh = `<h4 class="adv-h">${t('adv.cohorts')}</h4><table class="adv-tbl"><thead><tr><th>${t('adv.month')}</th><th>${t('adv.joined')}</th><th>${t('adv.retained')}</th><th>${t('adv.lifetime')}</th></tr></thead><tbody>${(a.cohorts || []).map(c => `<tr><td class="mono">${c.month}</td><td class="mono">${num(c.joined)}</td><td class="mono">${num(c.retained)}</td><td class="mono">${num(c.stamps)}</td></tr>`).join('')}</tbody></table>`;
  const maxH = Math.max(1, ...(a.hours || []));
  const hrs = `<h4 class="adv-h">${t('adv.peakHours')}</h4><div class="adv-hours">${(a.hours || []).map((v, h) => `<div class="adv-hcol" title="${h}:00 — ${v}"><i style="height:${Math.round(v / maxH * 100)}%"></i><span>${h % 6 === 0 ? h : ''}</span></div>`).join('')}</div>`;
  const bp = `<h4 class="adv-h">${t('adv.branchPerf')}</h4>` + ((a.branch_perf || []).length ? `<table class="adv-tbl"><thead><tr><th>${t('th.branch')}</th><th>${t('adv.stamps30')}</th><th>${t('adv.redeems30')}</th></tr></thead><tbody>${a.branch_perf.map(b => `<tr><td>${esc(b.branch)}</td><td class="mono">${num(b.stamps)}</td><td class="mono">${num(b.redeems)}</td></tr>`).join('')}</tbody></table>` : `<div class="mini">${t('adv.noData')}</div>`);
  const top = `<h4 class="adv-h">${t('adv.top')}</h4>` + ((a.top || []).length ? `<ol class="adv-top">${a.top.map(c => `<li><span>${esc(c.name)}</span>${tierBadge(c.tier)}<b class="mono">${num(c.lifetime)}</b></li>`).join('')}</ol>` : `<div class="mini">${t('adv.noData')}</div>`);
  return kpis + `<div class="adv-grid"><div>${coh}</div><div>${hrs}</div><div>${bp}</div><div>${top}</div></div>`;
}
async function loadTaste(id) {
  const box = $('#dTaste'); if (!box) return;
  try {
    const r = await api('/api/merchant/customers/' + id + '/taste');
    const items = r.top_items || [];
    const srcBadge = r.favorite_item ? badge(r.favorite_source === 'auto' ? t('taste.autoLearned') : t('taste.manualSet'), r.favorite_source === 'auto' ? 'ok' : 'neutral') : '';
    const itemsHtml = items.length ? `<div style="margin:8px 0"><div class="mini" style="margin-bottom:5px">${t('taste.topItems')} · ${t('taste.posOrders')}: <b class="mono">${num(r.pos_orders || 0)}</b></div>${items.map(x => `<span class="badge gold" style="margin-inline-end:5px"><span class="dot"></span>${esc(x.name)} <b class="mono">${num(x.qty)}</b></span>`).join('')}</div>` : '';
    box.innerHTML = `<div style="margin-bottom:6px">${srcBadge}</div><div class="taste-insights">${(r.insights || []).map(i => `<div class="ti">✨ ${esc(i)}</div>`).join('') || `<div class="mini">${t('taste.noData')}</div>`}</div>${itemsHtml}
      <div class="taste-sug"><div class="k">${t('taste.suggested')}</div><p>${esc(r.suggestion || '')}</p><button class="btn xs ghost" id="tasteCopy">${t('taste.copy')}</button></div>`;
    $('#tasteCopy')?.addEventListener('click', () => copyText(r.suggestion || ''));
  } catch (e) { box.innerHTML = `<div class="mini">${esc(e.message)}</div>`; }
}
function custParams() {
  const p = new URLSearchParams();
  if ($('#custSearch').value.trim()) p.set('search', $('#custSearch').value.trim());
  for (const [id, key] of [['fStatus', 'status'], ['fTier', 'tier'], ['fBranch', 'branch'], ['fSource', 'source'], ['fSort', 'sort']]) if ($('#' + id).value) p.set(key, $('#' + id).value);
  p.set('page', custPage); p.set('limit', custLimit); return p;
}
async function loadCustomers() {
  $('#custBody').innerHTML = '<tr><td colspan="10"><div class="skeleton" style="height:40px"></div></td></tr>';
  const r = await api('/api/merchant/customers?' + custParams()); custTotal = r.total;
  $('#custCount').textContent = t('cust.count', { n: num(r.total) });
  $('#custBody').innerHTML = r.rows.length ? r.rows.map(rowHtml).join('') : `<tr><td colspan="10"><div class="empty"><div class="big">🔍</div>${t('cust.none')}</div></td></tr>`;
  $$('#custBody tr[data-id]').forEach(tr => tr.addEventListener('click', () => openCustomer(tr.dataset.id)));
  const pages = Math.max(1, Math.ceil(r.total / custLimit));
  $('#custPager').innerHTML = `<button class="btn ghost sm" ${custPage <= 1 ? 'disabled' : ''} id="pgPrev">${t('pager.prev')}</button><span class="info">${t('pager.page', { p: num(custPage), t: num(pages) })}</span><button class="btn ghost sm" ${custPage >= pages ? 'disabled' : ''} id="pgNext">${t('pager.next')}</button>`;
  $('#pgPrev')?.addEventListener('click', () => { custPage--; loadCustomers(); });
  $('#pgNext')?.addEventListener('click', () => { custPage++; loadCustomers(); });
}
function rowHtml(x) {
  return `<tr data-id="${x.id}" style="cursor:pointer">
    <td><div class="cellperson"><span class="avatar">${esc(initials(x.first_name))}</span><span class="name">${esc(x.first_name)}</span></div></td>
    <td><div class="contact">${esc(x.phone || '—')}${x.email ? '<br>' + esc(x.email) : ''}</div></td>
    <td>${statusBadge(x.status)}</td><td>${tierBadge(x.tier)}</td><td>${progress(x)}</td>
    <td class="mini">${esc(sourceLabel(x.source))}</td><td class="mini">${esc(x.branch_name || '—')}</td><td class="mini">${rel(x.last_visit_at)}</td>
    <td>${linkBadge(x)}</td><td class="rowactions"><button class="btn xs ghost">${t('action.open')}</button></td></tr>`;
}
function bindFilters() {
  $('#custSearch').addEventListener('input', debounce(() => { custPage = 1; loadCustomers(); }, 350));
  for (const id of ['fStatus', 'fTier', 'fBranch', 'fSource', 'fSort']) $('#' + id).addEventListener('change', () => { custPage = 1; loadCustomers(); });
}
async function exportCsv() {
  const p = custParams(); p.set('limit', 5000);
  /* P2-2: consented contacts only by default; the checkbox is the explicit PDPL override. */
  if ($('#exportAll') && $('#exportAll').checked) p.set('include_all', '1');
  const r = await fetch('/api/merchant/customers/export?' + p, { headers: { 'X-Basma-Lang': LANG, 'X-Basma-Client': 'portal' }, credentials: 'same-origin' });
  if (!r.ok) { let msg = t('toast.loadFail'); try { const j = await r.json(); if (j && j.error) msg = locErr(j.error); } catch {} toast(msg, 'bad'); return; }
  const blob = await r.blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'basma-customers.csv'; document.body.appendChild(a); a.click(); a.remove();
  toast(t('toast.csv'), 'ok');
}
function bindDrawer() {
  $('#dClose').addEventListener('click', () => drawer('custDrawer', false));
  $$('#dTabs button').forEach(b => b.addEventListener('click', () => { $$('#dTabs button').forEach(x => x.classList.remove('active')); b.classList.add('active'); $$('.tabpane').forEach(p => p.classList.remove('active')); $('#d' + b.dataset.tab.charAt(0).toUpperCase() + b.dataset.tab.slice(1)).classList.add('active'); }));
}
async function openCustomer(id) { try { const r = await api('/api/merchant/customers/' + id); current = r.customer; renderDrawer(); drawer('custDrawer', true); } catch (e) { toast(e.message, 'bad'); } }
function renderDrawer() {
  const x = current;
  $('#dAvatar').textContent = initials(x.first_name); $('#dName').textContent = x.first_name;
  const req0 = x.stamps_required || 8, cnt0 = x.stamps_count || 0;
  $('#dProfile').innerHTML = `
    <div class="pf-hero">
      <div class="av">${esc(initials(x.first_name))}</div>
      <div class="who"><div class="nm">${esc(x.first_name)}</div>
        <div class="badges">${statusBadge(x.status)} ${tierBadge(x.tier)} <span class="badge neutral">${esc(sourceLabel(x.source))}</span></div></div>
    </div>
    <div class="pf-stats">
      <div class="pf-stat"><b class="mono">${cnt0}/${req0}</b><span>${t('pf.stamps')}</span></div>
      <div class="pf-stat"><b class="mono">${num(x.lifetime_stamps)}</b><span>${t('pf.lifetime')}</span></div>
      <div class="pf-stat"><b style="font-size:13px">${x.last_visit_at ? rel(x.last_visit_at) : '—'}</b><span>${t('pf.visits')}</span></div>
    </div>
    <div class="pf-sec"><h4>📇 ${t('pf.contact')}</h4>
      <div class="field"><label>${t('f.name')}</label><input id="eName" value="${esc(x.first_name)}"></div>
      <div class="field"><label>${t('f.phone')}</label><input id="ePhone" dir="ltr" inputmode="tel" value="${esc(x.phone || '')}"></div>
      <div class="field"><label>${t('f.email')}</label><input id="eEmail" dir="ltr" inputmode="email" value="${esc(x.email || '')}"></div>
    </div>
    <div class="pf-sec"><h4>⚙️ ${t('pf.prefs')}</h4>
      <div class="field"><label>${t('f.favorite')}</label><input id="eFav" value="${esc(x.favorite_item || '')}"></div>
      <div class="field"><label>${t('f.birthday')}</label><input type="date" id="eBirthday" dir="ltr" value="${esc(String(x.birthday || '').slice(0, 10))}"></div>
      <div class="field"><label>${t('f.status')}</label><select id="eStatus">${['invited', 'active', 'inactive', 'blocked'].map(st => `<option value="${st}" ${x.status === st ? 'selected' : ''}>${t('status.' + st)}</option>`).join('')}</select></div>
    </div>
    <div class="pf-sec"><h4>🔐 ${t('pf.consents')}</h4>
      <label class="pf-toggle"><span>${t('f.locConsent')}</span><span class="switch"><input type="checkbox" id="eLoc" ${x.location_consent ? 'checked' : ''}><span class="track"></span></span></label>
      <label class="pf-toggle"><span>${t('f.contactConsent')}</span><span class="switch"><input type="checkbox" id="eContact" ${x.contact_consent ? 'checked' : ''}><span class="track"></span></span></label>
    </div>
    <div class="pf-sec"><h4>📈 ${t('pf.activity')}</h4>
      <div class="pf-meta">
        <div><span class="k">${t('th.branch')}</span><span class="v">${esc(x.branch_name || '—')}</span></div>
        <div><span class="k">${t('drawer.joined')}</span><span class="v">${fmtDate(x.created_at)}</span></div>
        <div><span class="k">${t('th.lastVisit')}</span><span class="v">${fmtDateTime(x.last_visit_at)}</span></div>
      </div>
    </div>
    ${FEATURES.ai_taste ? `<div class="pf-sec"><h4>✨ ${t('pf.taste')}</h4><div id="dTaste"><div class="mini">…</div></div></div>` : ''}
    <div class="pf-save"><button class="btn" id="dSaveProfile">${t('drawer.saveChanges')}</button></div>`;
  $('#dSaveProfile').addEventListener('click', saveProfile);
  if (FEATURES.ai_taste) loadTaste(x.id);
  const req = x.stamps_required || 8, cnt = x.stamps_count || 0;
  const dots = [...Array(req)].map((_, i) => `<div class="stampdot ${i < cnt ? 'full' : ''}">${i < cnt ? '✓' : ''}</div>`).join('');
  $('#dCard').innerHTML = `
    <div class="bigcard"><div class="top"><img src="/logo-mark-light.png" alt=""><div><div class="merchant">${esc(MERCHANT.name)}</div><div class="sub">${t('drawer.loyaltyCard')} · ${esc(x.first_name)}</div></div></div>
      <div class="stampgrid">${dots}</div><div class="msg">${esc(x.reward_text || '')}</div>
      <div class="foot"><span>${tierBadge(x.tier)}</span><span class="mono">${cnt}/${req}</span></div></div>
    <div style="display:flex;gap:8px;margin-top:14px"><button class="btn" id="dStamp" ${x.card_status !== 'active' ? 'disabled' : ''}>${t('drawer.addStamp')}</button><button class="btn gold" id="dRedeem" ${cnt < req ? 'disabled' : ''}>${t('drawer.redeem')}</button></div>
    ${x.card_status !== 'active' ? `<div class="alert warn" style="margin-top:12px">${t('drawer.notActive')}</div>` : ''}
    <div class="st-log"><h4>🧾 ${t('pf.stampLog')}</h4><div id="stampLog"><div class="st-empty">…</div></div></div>`;
  $('#dStamp').addEventListener('click', addStamp); $('#dRedeem').addEventListener('click', redeem);
  loadStampLog(x.id);
  const url = x.link_url || (x.link_token ? `${location.origin}/card/${x.link_token}` : null);
  $('#dLinks').innerHTML = url ? `
    <div class="copybox" style="margin-bottom:12px"><code>${url}</code><button class="btn xs ghost" onclick="copyText('${url}')">${t('action.copy')}</button></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
      <a class="btn ghost sm" href="${waLink(x.phone, shareMessage(MERCHANT.name, x.first_name, url, MERCHANT.category))}" target="_blank">${t('drawer.whatsapp')}</a>
      ${x.email ? `<a class="btn ghost sm" href="${mailLink(x.email, 'Your loyalty card', shareMessage(MERCHANT.name, x.first_name, url, MERCHANT.category))}">${t('drawer.email')}</a>` : ''}
      <button class="btn ghost sm" id="dMarkSent">${t('drawer.markSent')}</button><button class="btn danger sm" id="dRevoke">${t('drawer.revoke')}</button>
    </div>
    <div class="mini">${t('drawer.state')} ${linkBadge(x)}</div>
    <button class="btn soft sm" id="dNewLink" style="margin-top:12px">${t('drawer.newLink')}</button>`
    : `<div class="empty"><div class="big">🔗</div>${t('drawer.noLink')}<button class="btn" id="dNewLink" style="margin-top:12px">${t('drawer.createLink')}</button></div>`;
  $('#dNewLink')?.addEventListener('click', newLink); $('#dMarkSent')?.addEventListener('click', () => linkAction('sent')); $('#dRevoke')?.addEventListener('click', () => linkAction('revoke'));
  $('#dActions').innerHTML = `<button class="btn danger" id="dArchive">${t('drawer.archive')}</button><div style="flex:1"></div><button class="btn ghost" id="dCloseFt">${t('action.close')}</button>`;
  $('#dArchive').addEventListener('click', archiveCustomer); $('#dCloseFt').addEventListener('click', () => drawer('custDrawer', false));
}
/* سجل الأختام مع إمكانية إزالة ختم أُضيف بالخطأ (برسالة تأكيد). */
async function loadStampLog(cid) {
  const box = $('#stampLog'); if (!box) return;
  try {
    const r = await api('/api/merchant/customers/' + cid + '/stamps');
    const rows = r.rows || [];
    if (!rows.length) { box.innerHTML = `<div class="st-empty">${t('pf.noStamps')}</div>`; return; }
    box.innerHTML = rows.map(x => `<div class="st-row ${x.voided_at ? 'voided' : ''}">
      <span class="ic">${x.voided_at ? '🚫' : mCatIcon()}</span>
      <span class="tx"><b>${t('pf.stampAt')}</b> <small>${fmtDateTime(x.created_at)} · ${esc(sourceLabel(x.source))}${x.voided_at ? ' · ' + t('pf.voided') : ''}${x.void_reason ? ' · ' + esc(x.void_reason) : ''}</small></span>
      ${x.voided_at ? '' : `<button class="btn xs danger" data-void="${x.id}">${t('pf.voidStamp')}</button>`}
    </div>`).join('');
    box.querySelectorAll('[data-void]').forEach(b => b.addEventListener('click', () => confirmVoidStamp(b.dataset.void)));
  } catch (e) { box.innerHTML = `<div class="st-empty">${esc(e.message)}</div>`; }
}
async function confirmVoidStamp(stampId) {
  const r = await confirmDialog({
    title: t('pf.voidTitle'), body: t('pf.voidBody'),
    warn: `${current.first_name} · ${current.stamps_count}/${current.stamps_required}`,
    reasonLabel: t('pf.voidReason'), reasonPh: t('pf.voidReasonPh'),
    okLabel: t('pf.voidConfirm'), danger: true
  });
  if (!r.ok) return;
  try {
    await api('/api/merchant/stamps/' + stampId + '/void', { method: 'POST', body: { reason: r.reason } });
    toast(t('pf.voidDone'), 'ok');
    await refreshCurrent(); await loadStampLog(current.id); await loadCustomers();
  } catch (e) { toast(e.message, 'bad'); }
}
async function refreshCurrent() { try { const r = await api('/api/merchant/customers/' + current.id); current = r.customer; renderDrawer(); } catch {} }
async function saveProfile() { try { await api('/api/merchant/customers/' + current.id, { method: 'PATCH', body: { first_name: $('#eName').value, phone: $('#ePhone').value || null, email: $('#eEmail').value || null, favorite_item: $('#eFav').value || null, birthday: $('#eBirthday').value || null, status: $('#eStatus').value, location_consent: $('#eLoc').checked, contact_consent: $('#eContact').checked } }); toast(t('toast.saved'), 'ok'); await refreshCurrent(); loadCustomers(); } catch (e) { toast(e.message, 'bad'); } }
let stampBusy = false, redeemBusy = false;
/* P0-4 (wave 2): a fresh crypto.randomUUID() per button press, reused ONLY when retrying the same
   unconfirmed operation (weak network). Scoped per customer so a pending key never leaks across
   customers. The old count-based key could block a legitimate action when the count was unchanged. */
let pendingStamp = null, pendingRedeem = null; // { cid, key }
function idemKey() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'idem-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10); }
async function addStamp() {
  if (stampBusy || !current) return; stampBusy = true;
  if (!pendingStamp || pendingStamp.cid !== current.id) pendingStamp = { cid: current.id, key: idemKey() };
  try { const r = await api('/api/merchant/stamps', { method: 'POST', body: { customer_id: current.id, source: 'manual', idempotency_key: pendingStamp.key } }); pendingStamp = null; current = r.customer; renderDrawer(); toast(t('toast.stamp').replace('☕', mCatIcon()), 'ok'); loadCustomers(); }
  catch (e) { toast(e.message, 'bad'); } finally { stampBusy = false; }
}
async function redeem() {
  if (redeemBusy || !current) return; redeemBusy = true;
  if (!pendingRedeem || pendingRedeem.cid !== current.id) pendingRedeem = { cid: current.id, key: idemKey() };
  try { const r = await api('/api/merchant/redemptions', { method: 'POST', body: { customer_id: current.id, idempotency_key: pendingRedeem.key } }); pendingRedeem = null; current = r.customer; renderDrawer(); toast(t('toast.redeem'), 'ok'); loadCustomers(); }
  catch (e) { toast(e.message, 'bad'); } finally { redeemBusy = false; }
}
async function newLink() { try { await api('/api/merchant/customers/' + current.id + '/card-link', { method: 'POST', body: {} }); toast(t('toast.newLink'), 'ok'); await refreshCurrent(); } catch (e) { toast(e.message, 'bad'); } }
async function linkAction(action) { if (!current.link_id) return; try { await api('/api/merchant/card-links/' + current.link_id + '/' + action, { method: 'POST', body: {} }); toast(action === 'sent' ? t('toast.markSent') : t('toast.revoked'), 'ok'); await refreshCurrent(); } catch (e) { toast(e.message, 'bad'); } }
async function archiveCustomer() { if (!confirm(t('drawer.archiveConfirm'))) return; try { await api('/api/merchant/customers/' + current.id, { method: 'DELETE' }); drawer('custDrawer', false); toast(t('toast.archived'), 'ok'); loadCustomers(); } catch (e) { toast(e.message, 'bad'); } }
function bindAdd() { $('#addCustomerBtn').addEventListener('click', openAdd); $$('[data-close="addModal"]').forEach(b => b.addEventListener('click', () => modal('addModal', false))); $('#addSubmit').addEventListener('click', submitAdd); }
function openAdd() { $('#addForm').reset(); $('#addResult').innerHTML = ''; if ($('#aBirthday')) $('#aBirthday').max = new Date().toISOString().slice(0, 10); modal('addModal', true); }
async function submitAdd() {
  $('#addResult').innerHTML = '';
  try { const r = await api('/api/merchant/customers', { method: 'POST', body: { first_name: $('#aName').value, phone: $('#aPhone').value || null, email: $('#aEmail').value || null, origin_branch_id: $('#aBranch').value || null, source: $('#aSource').value, favorite_item: $('#aFav').value || null, birthday: $('#aBirthday').value || null, location_consent: $('#aLoc').checked, contact_consent: $('#aContact').checked, allow_no_contact: $('#aNoContact').checked } });
    $('#addResult').innerHTML = `<div class="alert ok">${t('add.created')}</div><div class="copybox"><code>${r.link_url}</code><button class="btn xs ghost" onclick="copyText('${r.link_url}')">${t('action.copy')}</button></div>`;
    toast(t('toast.created'), 'ok'); loadCustomers();
  } catch (e) { $('#addResult').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
}
async function loadLinks() {
  $('#branchLinks').innerHTML = BRANCHES.map(b => `<div class="settingcard"><h4>${esc(b.name)}</h4><div class="sub">${esc(b.city)} · ${b.join_enabled ? t('links.enabled') : t('links.disabled')}</div><div class="copybox"><code>${location.origin}/join/${b.join_slug}</code><button class="btn xs ghost" onclick="copyText('${location.origin}/join/${b.join_slug}')">${t('action.copy')}</button></div></div>`).join('');
  const r = await api('/api/merchant/customers?limit=50&sort=created_desc');
  $('#cardLinksTable').innerHTML = `<div class="tablewrap"><table class="data"><thead><tr><th>${t('th.customer')}</th><th>${t('th.cardLink')}</th><th>${t('th.sent')}</th><th>${t('th.opened')}</th><th>${t('th.activated')}</th><th></th></tr></thead><tbody>${r.rows.filter(x => x.link_id).map(x => `<tr><td class="name">${esc(x.first_name)}</td><td>${linkBadge(x)}</td><td class="mini">${fmtDateTime(x.link_sent_at)}</td><td class="mini">${fmtDateTime(x.link_opened_at)}</td><td class="mini">${fmtDateTime(x.link_activated_at)}</td><td class="rowactions"><button class="btn xs ghost" onclick="copyText('${location.origin}/card/${x.link_token}')">${t('action.copy')}</button></td></tr>`).join('') || `<tr><td colspan="6"><div class="empty">${t('links.none')}</div></td></tr>`}</tbody></table></div>`;
}
function renderProgram() {
  if (!PROGRAM) return;
  $('#pName').value = PROGRAM.name; $('#pReward').value = PROGRAM.reward_text; $('#pStamps').value = PROGRAM.stamps_required; $('#pStampsVal').textContent = PROGRAM.stamps_required;
  drawPreview();
  $('#pStamps').oninput = () => { $('#pStampsVal').textContent = $('#pStamps').value; drawPreview(); };
  $('#pReward').oninput = drawPreview;
  $('#programForm').onsubmit = async e => { e.preventDefault(); try { const r = await api('/api/merchant/program', { method: 'PUT', body: { name: $('#pName').value, reward_text: $('#pReward').value, stamps_required: Number($('#pStamps').value) } }); PROGRAM = r.program; toast(t('toast.progSaved'), 'ok'); drawPreview(); } catch (err) { toast(err.message, 'bad'); } };
}
function drawPreview() {
  const req = Number($('#pStamps').value), reward = $('#pReward').value;
  const ic = window.BasmaCategories ? window.BasmaCategories.icon(MERCHANT.category) : '☕';
  const ac = window.BasmaCategories ? window.BasmaCategories.accent(MERCHANT.category) : null;
  const dots = [...Array(req)].map((_, i) => `<div class="stampdot ${i < 3 ? 'full' : ''}">${i < 3 ? ic : ''}</div>`).join('');
  const bg = ac ? ` style="background:linear-gradient(135deg,${ac[0]},${ac[1]})"` : '';
  $('#programPreview').innerHTML = `<div class="bigcard"${bg}><div class="top"><img src="/logo-mark-light.png" alt=""><div><div class="merchant">${esc(MERCHANT.name)}</div><div class="sub">${t('prog.loyaltyCard')}</div></div></div><div class="stampgrid">${dots}</div><div class="msg">${esc(reward)}</div><div class="foot"><span>${badge(t('tier.silver'), 'neutral')}</span><span class="mono">3/${req}</span></div></div>`;
}
/* ----- الفروع والمواقع: تحديد دقيق لخطوط الطول والعرض ----- */
const BRANCH_CAP_UI = { seed: 1, athar: 3, ibdaa: 10, chains: Infinity };
let geoPickers = [], nbPicker = null;
function branchLocChip(b) {
  const ok = b.lat != null && b.lng != null && b.location_source;
  return `<span class="geo-chip ${ok ? 'ok' : 'warn'}">${ok ? '✅ ' + t('geo.locOk') : '⚠️ ' + t('geo.locMissing')}</span>`;
}
function branchSrcLabel(b) {
  const k = { gps: 'geo.srcGps', map: 'geo.srcMap', manual: 'geo.srcManual' }[b.location_source];
  return k ? t(k) : t('geo.srcUnknown');
}
function fmtDay(iso) {
  if (!iso) return t('geo.never');
  try { return t('geo.updated', { d: new Date(iso).toLocaleDateString(LANG === 'ar' ? 'ar-SA-u-nu-latn' : 'en-GB', { year: 'numeric', month: 'short', day: 'numeric' }) }); }
  catch { return t('geo.updated', { d: String(iso).slice(0, 10) }); }
}
function renderBranches() {
  geoPickers.forEach(p => { try { p.destroy(); } catch {} }); geoPickers = [];
  const cap = BRANCH_CAP_UI[MERCHANT.plan] ?? 1, unlimited = !Number.isFinite(cap);
  $('#branchCapHint').textContent = unlimited ? t('geo.unlimited') : t('geo.capHint', { n: BRANCHES.length, cap });
  const full = !unlimited && BRANCHES.length >= cap;
  $('#addBranchCard').style.display = full ? 'none' : '';
  $('#branchesGeo').innerHTML = BRANCHES.map(b => `<div class="card geo-branch" data-b="${b.id}" style="margin-bottom:16px">
    <div class="hd"><h3>${esc(b.name)}</h3><span class="sub">${esc(b.city)}</span><div class="spacer" style="flex:1"></div>${branchLocChip(b)}</div>
    <div class="bd">
      <div class="formgrid">
        <div class="field"><label>${t('geo.branchName')}</label><input type="text" class="gName" value="${esc(b.name)}"></div>
        <div class="field"><label>${t('geo.city')}</label><input type="text" class="gCity" value="${esc(b.city)}"></div>
      </div>
      <div class="gGeo" style="margin-top:12px"></div>
      <div class="geo-meta" style="padding:12px 0 0">
        <span class="geo-chip">🛰️ ${branchSrcLabel(b)}</span>
        ${b.location_accuracy_m != null ? `<span class="geo-chip ${b.location_accuracy_m <= 20 ? 'ok' : 'warn'}">±${Math.round(b.location_accuracy_m)} m</span>` : ''}
        <span class="geo-chip">${fmtDay(b.location_updated_at)}</span>
      </div>
      <label class="check" style="margin:12px 0"><input type="checkbox" class="gActive" ${b.active ? 'checked' : ''}><span>${t('geo.active')}</span></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn gSave">${t('geo.save')}</button>
        <button class="btn ghost gCopyJoin">${t('geo.joinLink')}</button>
      </div>
    </div></div>`).join('') || `<div class="empty">${t('geo.none')}</div>`;

  $$('#branchesGeo .geo-branch').forEach(card => {
    const b = BRANCHES.find(x => x.id === card.dataset.b);
    const picker = BasmaGeo.mount(card.querySelector('.gGeo'), {
      lat: b.lat, lng: b.lng, address: b.address || '', source: b.location_source || null, accuracy: b.location_accuracy_m
    });
    geoPickers.push(picker);
    card.querySelector('.gCopyJoin').addEventListener('click', () => copyText(`${location.origin}/join/${b.join_slug}`));
    card.querySelector('.gSave').addEventListener('click', async ev => {
      const btn = ev.currentTarget;
      const name = card.querySelector('.gName').value.trim(), city = card.querySelector('.gCity').value.trim();
      if (!name) return toast(t('geo.needName'), 'bad');
      if (!city) return toast(t('geo.needCity'), 'bad');
      const g = picker.get();
      if (g.lat == null || g.lng == null || !picker.validate()) return toast(t('geo.needLoc'), 'bad');
      btn.disabled = true;
      try {
        await api('/api/merchant/branches/' + b.id, { method: 'PUT', body: { name, city, active: card.querySelector('.gActive').checked, lat: g.lat, lng: g.lng, address: g.address, location_source: g.location_source, location_accuracy_m: g.location_accuracy_m } });
        toast(t('toast.branchSaved'), 'ok'); await loadSettings();
      } catch (e) { toast(e.message, 'bad'); } finally { btn.disabled = false; }
    });
  });

  if (!full) {
    if (nbPicker) { try { nbPicker.destroy(); } catch {} }
    nbPicker = BasmaGeo.mount($('#nbGeo'), {});
    const save = $('#nbSave');
    save.onclick = async () => {
      const name = $('#nbName').value.trim(), city = $('#nbCity').value.trim();
      if (!name) return toast(t('geo.needName'), 'bad');
      if (!city) return toast(t('geo.needCity'), 'bad');
      const g = nbPicker.get();
      if (g.lat == null || g.lng == null || !nbPicker.validate()) return toast(t('geo.needLoc'), 'bad');
      save.disabled = true;
      try {
        await api('/api/merchant/branches', { method: 'POST', body: { name, city, lat: g.lat, lng: g.lng, address: g.address, location_source: g.location_source, location_accuracy_m: g.location_accuracy_m } });
        toast(t('geo.added'), 'ok'); $('#nbName').value = ''; $('#nbCity').value = ''; await loadSettings();
      } catch (e) { toast(e.message, 'bad'); } finally { save.disabled = false; }
    };
  }
  setTimeout(() => { geoPickers.forEach(p => p.refresh()); if (nbPicker) nbPicker.refresh(); }, 80);
}
let convBound = false;
async function loadConversion() {
  const days = Number($('#convDays')?.value || 30);
  $('#convStats').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  try {
    const r = await api('/api/merchant/circle/conversion?days=' + days);
    const f = r.funnel, rt = r.rates;
    $('#convStats').innerHTML = statCard(t('conv.entered'), f.entered, t('conv.sub'), '📍') + statCard(t('conv.opened'), f.opened, t('conv.openRate') + ' ' + rt.open_rate + '%', '📂') + statCard(t('conv.stamped'), f.stamped, t('conv.overall') + ' ' + rt.overall + '%', mCatIcon());
    const max = Math.max(1, f.entered);
    const step = (label, val, pct, color) => `<div style="margin-bottom:10px"><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px"><span>${label}</span><b class="mono">${num(val)}${pct != null ? ' · ' + pct + '%' : ''}</b></div><div style="height:14px;border-radius:7px;background:var(--line,#E6DCC6);overflow:hidden"><div style="height:100%;width:${Math.round(val / max * 100)}%;background:${color};border-radius:7px"></div></div></div>`;
    $('#convFunnel').innerHTML = step(t('conv.entered'), f.entered, null, '#135643') + step(t('conv.opened'), f.opened, rt.open_rate, '#1A6B54') + step(t('conv.stamped'), f.stamped, rt.stamp_rate, '#DAAD53');
    /* weekly SVG */
    const w = r.weeks || []; const W = 560, H = 120, pad = 24; const mx = Math.max(1, ...w.map(x => x.entered));
    const pts = key => w.map((x, i) => `${(pad + i * (W - 2 * pad) / (w.length - 1 || 1)).toFixed(1)},${(H - pad - (x[key] / mx) * (H - 2 * pad)).toFixed(1)}`).join(' ');
    $('#convChart').innerHTML = `<div class="sectiontitle" style="margin-bottom:8px">${t('conv.weekly')}</div><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;background:var(--cream,#F7ECD6);border-radius:12px"><polyline points="${pts('entered')}" fill="none" stroke="#135643" stroke-width="2.5"/><polyline points="${pts('opened')}" fill="none" stroke="#1A6B54" stroke-width="2.5" stroke-dasharray="4 3"/><polyline points="${pts('stamped')}" fill="none" stroke="#DAAD53" stroke-width="2.5"/></svg><div class="legend" style="margin-top:6px"><span class="k"><span class="sw" style="background:#135643"></span>${t('conv.entered')}</span><span class="k"><span class="sw" style="background:#1A6B54"></span>${t('conv.opened')}</span><span class="k"><span class="sw" style="background:#DAAD53"></span>${t('conv.stamped')}</span></div>`;
    $('#convBranches').innerHTML = (r.per_branch || []).length ? `<div class="sectiontitle" style="margin-bottom:8px">${t('conv.perBranch')}</div><div class="tablewrap"><table><thead><tr><th>${t('nav.branches')}</th><th>${t('conv.entered')}</th><th>${t('conv.opened')}</th><th>${t('conv.stamped')}</th></tr></thead><tbody>${r.per_branch.map(b => `<tr><td class="name">${esc(b.name)}</td><td class="mono">${num(b.entered)}</td><td class="mono">${num(b.opened)}</td><td class="mono">${num(b.stamped)}</td></tr>`).join('')}</tbody></table></div>` : '';
    $('#convNote').innerHTML = (r.recommendation ? `<div class="alert ok" style="margin-bottom:8px">💡 ${esc(r.recommendation)}</div>` : '') + `<span class="mini">${esc(r.note || t('conv.note'))}</span>`;
  } catch (e) { $('#convStats').innerHTML = '<div class="alert bad">' + esc(e.message) + '</div>'; }
}
function renderCircle() {
  if (!convBound) { convBound = true; $('#convRefresh')?.addEventListener('click', loadConversion); $('#convDays')?.addEventListener('change', loadConversion); }
  loadConversion();
  $('#circleBranches').innerHTML = BRANCHES.map(b => `<div class="settingcard" data-b="${b.id}">
    <h4>${esc(b.name)}</h4><div class="sub">${esc(b.city)}${b.address ? ' · ' + esc(b.address) : ''}</div>
    <div class="geo-meta" style="padding:0 0 12px">${branchLocChip(b)}<button class="btn xs ghost" onclick="showPage('branches')">${t('geo.editLoc')}</button></div>
    <div class="field"><label>${t('circle.radius')}</label><div class="range"><input type="range" class="cRadius" min="50" max="300" step="10" value="${b.radius_m}"><span class="val cRadiusVal">${b.radius_m} m</span></div></div>
    <div class="field"><label>${t('circle.msg')}</label><textarea class="cMsg">${esc(b.circle_message)}</textarea></div>
    <div class="formgrid">
      <div class="field"><label>${t('circle.cap')}</label><select class="cCap">${[0, 1, 2, 3, 4].map(n => `<option value="${n}" ${b.weekly_cap === n ? 'selected' : ''}>${n} ${t('circle.capUnit')}</option>`).join('')}</select></div>
      <div class="field"><label>${t('circle.quiet')}</label><label class="switch"><input type="checkbox" class="cQuiet" ${b.quiet_hours ? 'checked' : ''}><span class="track"></span></label></div>
    </div>
    <label class="check" style="margin-bottom:12px"><input type="checkbox" class="cJoin" ${b.join_enabled ? 'checked' : ''}><span>${t('circle.join')}</span></label>
    <button class="btn cSave">${t('circle.save')}</button></div>`).join('');
  $$('#circleBranches .settingcard').forEach(card => {
    const b = BRANCHES.find(x => x.id === card.dataset.b);
    card.querySelector('.cRadius').oninput = e => card.querySelector('.cRadiusVal').textContent = e.target.value + ' m';
    card.querySelector('.cSave').addEventListener('click', async () => { try { await api('/api/merchant/branches/' + b.id, { method: 'PUT', body: { radius_m: Number(card.querySelector('.cRadius').value), circle_message: card.querySelector('.cMsg').value, weekly_cap: Number(card.querySelector('.cCap').value), quiet_hours: card.querySelector('.cQuiet').checked, join_enabled: card.querySelector('.cJoin').checked } }); toast(t('toast.branchSaved'), 'ok'); await loadSettings(); } catch (e) { toast(e.message, 'bad'); } });
  });
}
function renderCampaigns() {
  const gated = !FEATURES.campaigns;
  $('#campaignGate').innerHTML = gated ? `<div class="alert warn" style="margin-bottom:16px">${t('camp.gate')}</div>` : '';
  loadCampChannels();
  $('#campaignList').innerHTML = CAMPAIGNS.map(c => {
    const st = c.stats || {};
    const next = c.kind === 'birthday' ? t('camp.daily') : (c.next_run_at ? fmtDateTime(c.next_run_at) : '—');
    const gt = c.gift_type || 'stamps';
    const giftHtml = c.kind === 'birthday' ? `
      <div style="margin-top:12px;padding:12px;background:var(--cream,#F7ECD6);border-radius:10px">
        <h4 style="margin:0 0 10px">🎁 ${t('camp.gift')}</h4>
        <div class="formgrid">
          <div class="field"><label>${t('camp.giftType')}</label><select class="cGiftType" ${gated ? 'disabled' : ''}>
            <option value="none" ${gt === 'none' ? 'selected' : ''}>${t('camp.giftNone')}</option>
            <option value="stamps" ${gt === 'stamps' ? 'selected' : ''}>${t('camp.giftStamps')}</option>
            <option value="dessert" ${gt === 'dessert' ? 'selected' : ''}>${t('camp.giftDessert')}</option>
            <option value="service" ${gt === 'service' ? 'selected' : ''}>${t('camp.giftService')}</option>
            <option value="discount" ${gt === 'discount' ? 'selected' : ''}>${t('camp.giftDiscount')}</option>
            <option value="custom" ${gt === 'custom' ? 'selected' : ''}>${t('camp.giftCustom')}</option>
          </select></div>
          <div class="field cGiftLabelWrap"><label>${t('camp.giftLabel')}</label><input class="cGiftLabel" maxlength="120" value="${esc(c.gift_label || '')}" placeholder="${t('camp.giftLabelPh')}" ${gated ? 'disabled' : ''}></div>
          <div class="field cGiftStampsWrap"><label>${t('camp.giftStampsCount')}</label><input type="number" class="cGiftStamps" min="1" max="10" value="${c.gift_stamps || 2}" ${gated ? 'disabled' : ''}></div>
          <div class="field cGiftDaysWrap"><label>${t('camp.giftValidDays')}</label><input type="number" class="cGiftDays" min="1" max="60" value="${c.gift_valid_days || 7}" ${gated ? 'disabled' : ''}></div>
        </div>
        <div class="sugg-chips cGiftSugg" style="margin:8px 0">${(((window.BasmaCategories && window.BasmaCategories.BY[MERCHANT.category || 'custom']) || { gifts: [] }).gifts || []).map(g => `<button type="button" class="chip" ${gated ? 'disabled' : ''}>${esc(g)}</button>`).join('')}</div>
        <span class="hint">${t('camp.giftHint')}</span>
      </div>` : '';
    return `<div class="settingcard" data-c="${c.id}">
      <div style="display:flex;align-items:center;gap:10px"><div style="flex:1"><h4>${t('camp.' + c.kind)}</h4><div class="sub">${t('camp.' + c.kind + 'D')}</div></div><label class="switch"><input type="checkbox" class="cActive" ${c.active ? 'checked' : ''} ${gated ? 'disabled' : ''}><span class="track"></span></label></div>
      <div class="formgrid" style="margin-top:12px">
        <div class="field"><label>${t('camp.channel')}</label><select class="cChannel" ${gated ? 'disabled' : ''}><option value="auto" ${c.channel === 'auto' ? 'selected' : ''}>${t('camp.chAuto')}</option><option value="whatsapp" ${c.channel === 'whatsapp' ? 'selected' : ''}>${t('camp.chWhatsapp')}</option><option value="email" ${c.channel === 'email' ? 'selected' : ''}>${t('camp.chEmail')}</option></select></div>
        <div class="field"><label>${t('camp.nextRun')}</label><div class="mono" style="padding:10px 0;font-weight:700;color:var(--green)">${next}</div></div>
      </div>
      <div class="field" style="margin-top:4px"><label>${t('camp.tpl')}</label><textarea class="cTpl" ${gated ? 'disabled' : ''}>${esc(c.message_template)}</textarea><span class="hint">${t('camp.tplHint')}</span></div>
      ${giftHtml}
      ${st.last_run ? `<div class="mini" style="margin:8px 0">${t('camp.lastRun')}: ${fmtDateTime(c.last_run_at)} · ${t('camp.sent')} <b class="mono">${num(st.sent || 0)}</b> · ${t('camp.failed')} <b class="mono">${num(st.failed || 0)}</b> · ${t('camp.skipped')} <b class="mono">${num(st.skipped || 0)}</b> · ${t('camp.eligible')} <b class="mono">${num(st.eligible || 0)}</b></div>` : ''}
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn cSave" ${gated ? 'disabled' : ''}>${t('action.save')}</button><button class="btn ghost cPreview" ${gated ? 'disabled' : ''}>${t('camp.preview')}</button><button class="btn gold cRun" ${gated ? 'disabled' : ''}>${t('camp.runNow')}</button></div>
      <div class="cPreviewBox" style="margin-top:10px"></div>
    </div>`;
  }).join('');
  $$('#campaignList .settingcard').forEach(card => {
    const c = CAMPAIGNS.find(x => x.id === card.dataset.c);
    const gtSel = card.querySelector('.cGiftType');
    if (gtSel) {
      const updGift = () => { const v = gtSel.value;
        card.querySelector('.cGiftStampsWrap').style.display = v === 'stamps' ? '' : 'none';
        card.querySelector('.cGiftDaysWrap').style.display = ['dessert', 'service', 'discount', 'custom'].includes(v) ? '' : 'none';
        card.querySelector('.cGiftLabelWrap').style.display = v === 'none' ? 'none' : ''; };
      gtSel.addEventListener('change', updGift); updGift();
      card.querySelectorAll('.cGiftSugg .chip').forEach(ch => ch.addEventListener('click', () => { const inp = card.querySelector('.cGiftLabel'); if (inp && !inp.disabled) inp.value = ch.textContent; }));
    }
    card.querySelector('.cSave').addEventListener('click', async () => { try {
      const body = { active: card.querySelector('.cActive').checked, message_template: card.querySelector('.cTpl').value, channel: card.querySelector('.cChannel').value };
      if (gtSel) { body.gift_type = gtSel.value; body.gift_label = card.querySelector('.cGiftLabel').value; body.gift_stamps = Number(card.querySelector('.cGiftStamps').value) || 2; body.gift_valid_days = Number(card.querySelector('.cGiftDays').value) || 7; }
      await api('/api/merchant/campaigns/' + c.id, { method: 'PUT', body }); toast(t('toast.campSaved'), 'ok'); await loadSettings(); renderCampaigns(); } catch (e) { toast(e.message, 'bad'); } });
    card.querySelector('.cPreview').addEventListener('click', async () => { const box = card.querySelector('.cPreviewBox'); box.innerHTML = '<div class="skeleton" style="height:60px"></div>'; try { const r = await api('/api/merchant/campaigns/' + c.id + '/preview', { method: 'POST', body: {} }); box.innerHTML = `<div class="alert ok"><b>${t('camp.previewTitle')} · ${t('camp.eligible')}: ${num(r.eligible)}</b>${(r.preview || []).map(p => `<div style="margin-top:6px;padding:8px;background:var(--cream,#F7ECD6);border-radius:8px"><b>${esc(p.name)}</b><br>${esc(p.message)}</div>`).join('') || '<div class="mini">' + t('conv.empty') + '</div>'}</div>`; } catch (e) { box.innerHTML = '<div class="alert bad">' + esc(e.message) + '</div>'; } });
    card.querySelector('.cRun').addEventListener('click', async () => { if (!confirm(t('camp.runConfirm'))) return; const btn = card.querySelector('.cRun'); btn.disabled = true; try { const r = await api('/api/merchant/campaigns/' + c.id + '/run', { method: 'POST', body: {} }); if (r.skipped === 'not_due') toast(t('camp.notDue'), 'warn'); else if (r.skipped === 'quiet_hours') toast(t('camp.quiet'), 'warn'); else toast(t('camp.ran') + ' · ' + t('camp.sent') + ' ' + num(r.sent || 0), 'ok'); await loadSettings(); renderCampaigns(); } catch (e) { toast(e.message, 'bad'); } finally { btn.disabled = false; } });
  });
  loadBirthdayGifts();
}
/* لوحة هدايا الميلاد: قائمة القسائم + استبدال برمز (يتحكم التاجر بالنوع من بطاقة الحملة) */
async function loadBirthdayGifts() {
  const box = $('#bgList'); if (!box) return;
  try {
    const r = await api('/api/merchant/birthday-gifts');
    const rows = r.rows || [];
    if (!rows.length) { box.innerHTML = `<div class="mini">${t('bg.none')}</div>`; return; }
    const statusLabel = s => s === 'issued' ? t('bg.issued') : s === 'applied' ? t('bg.applied') : t('bg.redeemedStatus');
    box.innerHTML = `<div class="tablewrap"><table class="data"><thead><tr><th>${t('bg.customer')}</th><th>${t('bg.gift')}</th><th>${t('bg.code')}</th><th>${t('bg.status')}</th><th>${t('bg.expires')}</th></tr></thead><tbody>${rows.map(g => `<tr><td class="name">${esc(g.customer_name || '—')}</td><td>${esc(g.gift_label || g.gift_type)}</td><td class="mono">${g.code ? esc(g.code) : '—'}</td><td><span class="badge ${g.status === 'redeemed' ? 'neutral' : 'ok'}">${statusLabel(g.status)}</span></td><td class="mini">${g.expires_at ? fmtDate(g.expires_at) : '—'}</td></tr>`).join('')}</tbody></table></div>`;
  } catch (e) { box.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
}
function bindBirthdayGifts() {
  const btn = $('#bgRedeem'); if (!btn) return;
  btn.addEventListener('click', async () => {
    const code = ($('#bgCode').value || '').trim();
    if (!code) { toast(t('bg.enterCode'), 'warn'); return; }
    btn.disabled = true;
    try { await api('/api/merchant/birthday-gifts/redeem', { method: 'POST', body: { code } }); toast(t('bg.redeemed'), 'ok'); $('#bgCode').value = ''; loadBirthdayGifts(); }
    catch (e) { toast(e.message, 'bad'); }
    finally { btn.disabled = false; }
  });
}
async function loadCampChannels() {
  const box = $('#campChannels'); if (!box) return;
  try {
    const r = await api('/api/merchant/settings');
    /* channel status from a lightweight preview of first campaign, or infer from wallet status */
    const ch = await api('/api/merchant/campaigns/channels').catch(() => null);
    const channels = (ch && ch.channels) || {};
    const chip = (name, on) => `<span class="badge ${on ? 'ok' : 'neutral'}"><span class="dot"></span>${name} ${on ? '✅' : '🔒'}</span>`;
    box.innerHTML = `<div class="alert ${channels.whatsapp || channels.email ? 'ok' : 'warn'}" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${chip(t('camp.chWhatsapp'), channels.whatsapp)} ${chip(t('camp.chEmail'), channels.email)} ${!channels.whatsapp && !channels.email ? '<span class="mini">' + t('camp.noChannel') + '</span>' : ''}</div>`;
  } catch { box.innerHTML = ''; }
}
/* ----- الدفعة 2: النمو الفيروسي (بوابة المتجر) ----- */
let gwBound = false, gwTab = 'gift';
async function renderGrowth() {
  if (!gwBound) {
    gwBound = true;
    $$('#gwTabs button').forEach(b => b.addEventListener('click', () => {
      $$('#gwTabs button').forEach(x => x.classList.remove('active')); b.classList.add('active');
      $$('.gwpane').forEach(p => p.classList.remove('active')); $('#gw-' + b.dataset.gw).classList.add('active');
      gwTab = b.dataset.gw; gwLoad(gwTab);
    }));
  }
  gwLoad(gwTab);
}
function gwGate(el) { el.innerHTML = `<div class="alert warn">${t('gw.gate')}</div>`; }
function gwLoad(tab) {
  if (tab === 'gift') return gwGift();
  if (tab === 'challenge') return gwChallenge();
  if (tab === 'referral') return gwReferral();
  if (tab === 'reward') return gwReward();
}
function gwStat(n, l) { return `<div class="gwstat"><div class="n mono">${num(n)}</div><div class="l">${l}</div></div>`; }
/* --- إهداء --- */
async function gwGift() {
  const el = $('#gw-gift');
  if (!FEATURES.gift_stamps) return gwGate(el);
  el.innerHTML = '<div class="skeleton" style="height:80px"></div>';
  let r; try { r = await api('/api/merchant/gifts'); } catch (e) { el.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const st = r.stats || {};
  const stMap = { pending: ['warn', t('gw.stPending')], accepted: ['ok', t('gw.stAccepted')], expired: ['neutral', t('gw.stExpired')], revoked: ['bad', t('gw.stRevoked')] };
  const rows = (r.rows || []).map(g => { const sb = stMap[g.status] || ['neutral', g.status]; return `<tr><td class="name">${esc(g.from_name)}</td><td>${esc(g.to_name || g.accepted_name || '—')}</td><td>${badge(sb[1], sb[0])}</td><td class="mini">${fmtDateTime(g.created_at)}</td></tr>`; }).join('');
  el.innerHTML = `<div class="card" style="margin-bottom:16px"><div class="hd"><h3>${t('gw.giftTitle')}</h3><span class="sub">${t('gw.giftSub')}</span></div><div class="bd">
    <div class="gwstats">${gwStat(st.total, t('gw.giftTotal'))}${gwStat(st.pending, t('gw.giftPending'))}${gwStat(st.accepted, t('gw.giftAccepted'))}${gwStat((st.accept_rate || 0) + '%', t('gw.giftRate'))}</div>
    <div class="tablewrap"><table class="data" style="min-width:480px"><thead><tr><th>${t('gw.giftFrom')}</th><th>${t('gw.giftTo')}</th><th>${t('gw.giftStatus')}</th><th>${t('gw.giftWhen')}</th></tr></thead><tbody>${rows || `<tr><td colspan="4"><div class="empty">${t('gw.giftNone')}</div></td></tr>`}</tbody></table></div>
  </div></div>`;
}
/* --- تحديات --- */
async function gwChallenge() {
  const el = $('#gw-challenge');
  if (!FEATURES.group_challenges) return gwGate(el);
  el.innerHTML = '<div class="skeleton" style="height:80px"></div>';
  let r; try { r = await api('/api/merchant/challenges'); } catch (e) { el.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const stMap = { active: ['ok', t('gw.chActive')], completed: ['gold', t('gw.chCompleted')], cancelled: ['neutral', t('gw.chCancelledSt')] };
  const rows = (r.rows || []).map(c => { const sb = stMap[c.status] || ['neutral', c.status]; const pct = c.goal ? Math.min(100, Math.round((c.progress || 0) / c.goal * 100)) : 0;
    return `<tr><td class="name">${esc(c.name)}<div class="mini">${esc(c.reward_text || '')}</div></td><td class="mono">${num(c.progress || 0)} / ${num(c.goal)}<div class="gwbar"><i style="width:${pct}%"></i></div></td><td class="mono">${num(c.members || 0)}</td><td>${badge(sb[1], sb[0])}</td><td class="mini">${fmtDate(c.ends_at)}</td><td class="rowactions"><button class="btn xs ghost" data-chview="${c.id}">${t('gw.chView')}</button>${c.status === 'active' ? `<button class="btn xs danger" data-chcancel="${c.id}">${t('gw.chCancel')}</button>` : ''}</td></tr>`; }).join('');
  el.innerHTML = `<div class="card" style="margin-bottom:16px"><div class="hd"><h3>${t('gw.chCreate')}</h3><span class="sub">${t('gw.chSub')}</span></div><div class="bd">
    <form id="gwChForm" class="formgrid">
      <div class="field"><label>${t('gw.chName')}</label><input id="gwChName" required placeholder="${t('gw.chNamePh')}"></div>
      <div class="field"><label>${t('gw.chGoal')}</label><input id="gwChGoal" type="number" min="10" max="1000" value="50" required></div>
      <div class="field"><label>${t('gw.chReward')}</label><input id="gwChReward" placeholder="${t('gw.chRewardPh')}"></div>
      <div class="field"><label>${t('gw.chDays')}</label><input id="gwChDays" type="number" min="7" max="90" value="30"></div>
    </form><button class="btn" id="gwChAdd" style="margin-top:10px">${t('gw.chAdd')}</button><div id="gwChResult" style="margin-top:10px"></div>
  </div></div>
  <div class="card"><div class="hd"><h3>${t('gw.chList')}</h3></div><div class="bd"><div class="tablewrap"><table class="data" style="min-width:640px"><thead><tr><th>${t('gw.chName')}</th><th>${t('gw.chProgress')}</th><th>${t('gw.chMembers')}</th><th>${t('f.status')}</th><th>${t('gw.chEnds')}</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="6"><div class="empty">${t('gw.chNone')}</div></td></tr>`}</tbody></table></div></div></div>
  <div id="gwChDetail" style="margin-top:16px"></div>`;
  $('#gwChAdd').addEventListener('click', gwChCreate);
  $$('#gw-challenge [data-chview]').forEach(b => b.addEventListener('click', () => gwChView(b.dataset.chview)));
  $$('#gw-challenge [data-chcancel]').forEach(b => b.addEventListener('click', () => gwChCancel(b.dataset.chcancel)));
}
async function gwChCreate() {
  try {
    await api('/api/merchant/challenges', { method: 'POST', body: { name: $('#gwChName').value, goal: Number($('#gwChGoal').value), reward_text: $('#gwChReward').value, days: Number($('#gwChDays').value) } });
    toast(t('gw.chCreated'), 'ok'); gwChallenge();
  } catch (e) { $('#gwChResult').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
}
async function gwChView(id) {
  const el = $('#gwChDetail'); el.innerHTML = '<div class="skeleton" style="height:60px"></div>';
  try {
    const r = await api('/api/merchant/challenges/' + id);
    const lb = (r.leaderboard || []).map(x => `<tr><td class="mono">${x.rank}</td><td class="name">${esc(x.name)}</td><td class="mono">${num(x.stamps)}</td></tr>`).join('');
    el.innerHTML = `<div class="card"><div class="hd"><h3>${t('gw.chLeader')} — ${esc(r.challenge.name)}</h3></div><div class="bd"><div class="tablewrap"><table class="data" style="min-width:360px"><thead><tr><th>${t('gw.chRank')}</th><th>${t('f.name')}</th><th>${t('gw.chStamps')}</th></tr></thead><tbody>${lb || `<tr><td colspan="3"><div class="empty">${t('gw.chNone')}</div></td></tr>`}</tbody></table></div></div></div>`;
  } catch (e) { el.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
}
async function gwChCancel(id) {
  const ok = await confirmDialog({ title: t('gw.chCancel'), body: t('gw.chCancelled'), okLabel: t('gw.chCancel'), danger: true });
  if (!ok) return;
  try { await api('/api/merchant/challenges/' + id + '/cancel', { method: 'POST', body: {} }); toast(t('gw.chCancelled'), 'ok'); gwChallenge(); } catch (e) { toast(e.message, 'bad'); }
}
/* --- إحالة --- */
async function gwReferral() {
  const el = $('#gw-referral');
  if (!FEATURES.referrals) return gwGate(el);
  el.innerHTML = '<div class="skeleton" style="height:80px"></div>';
  let r; try { r = await api('/api/merchant/referrals'); } catch (e) { el.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const st = r.stats || {};
  const stMap = { pending: ['warn', t('gw.refPending')], joined: ['info', t('gw.refJoinedSt')], visited: ['info', t('gw.refVisitedSt')], rewarded: ['ok', t('gw.refRewardedSt')] };
  const rows = (r.rows || []).map(x => { const sb = stMap[x.status] || ['neutral', x.status]; return `<tr><td class="name">${esc(x.referrer_name)}</td><td>${esc(x.referee_name || '—')}</td><td class="mono mini" dir="ltr">${esc(x.code)}</td><td>${badge(sb[1], sb[0])}</td><td class="mini">${fmtDateTime(x.created_at)}</td></tr>`; }).join('');
  el.innerHTML = `<div class="card" style="margin-bottom:16px"><div class="hd"><h3>${t('gw.refTitle')}</h3><span class="sub">${t('gw.refSub')}</span></div><div class="bd">
    <div class="alert ok" style="margin-bottom:14px">${t('gw.refSettings')}</div>
    <div class="gwstats">${gwStat(st.total, t('gw.refTotal'))}${gwStat(st.joined, t('gw.refJoined'))}${gwStat(st.visited, t('gw.refVisited'))}${gwStat(st.rewarded, t('gw.refRewarded'))}</div>
    <div class="tablewrap"><table class="data" style="min-width:560px"><thead><tr><th>${t('gw.giftFrom')}</th><th>${t('gw.refReferee')}</th><th>${t('gw.refCode')}</th><th>${t('gw.refStatus')}</th><th>${t('gw.refWhen')}</th></tr></thead><tbody>${rows || `<tr><td colspan="5"><div class="empty">${t('gw.refNone')}</div></td></tr>`}</tbody></table></div>
  </div></div>`;
}
/* --- سوق المكافآت --- */
async function gwReward() {
  const el = $('#gw-reward');
  if (!FEATURES.rewards_market) return gwGate(el);
  el.innerHTML = '<div class="skeleton" style="height:80px"></div>';
  let r, red; try { r = await api('/api/merchant/rewards'); red = await api('/api/merchant/rewards/redemptions'); } catch (e) { el.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const catOpts = ['drinks', 'food', 'merch', 'other'].map(c => `<option value="${c}">${t('gw.rwCat' + c.charAt(0).toUpperCase() + c.slice(1))}</option>`).join('');
  const items = (r.rows || []).map(x => `<tr><td class="name">${esc(x.icon)} ${esc(x.name)}<div class="mini">${esc(x.description || '')}</div></td><td class="mono">${num(x.cost)}</td><td>${x.active ? badge(t('gw.rwActive'), 'ok') : badge(t('gw.rwInactive'), 'neutral')}</td><td class="rowactions"><button class="btn xs ghost" data-rwtoggle="${x.id}" data-active="${x.active ? 1 : 0}">${x.active ? t('gw.rwInactive') : t('gw.rwActive')}</button><button class="btn xs danger" data-rwdel="${x.id}">${t('gw.rwDelete')}</button></td></tr>`).join('');
  const reds = (red.rows || []).map(x => `<tr><td class="name">${esc(x.customer_name)}</td><td>${esc(x.reward_icon)} ${esc(x.reward_name)}</td><td class="mono mini" dir="ltr">${esc(x.code)}</td><td>${x.status === 'fulfilled' ? badge(t('gw.rwFulfilled'), 'ok') : badge(t('gw.stPending'), 'warn')}</td><td class="rowactions">${x.status === 'pending' ? `<button class="btn xs" data-rwfulfill="${x.id}">${t('gw.rwFulfill')}</button>` : ''}</td></tr>`).join('');
  el.innerHTML = `<div class="card" style="margin-bottom:16px"><div class="hd"><h3>${t('gw.rwCreate')}</h3><span class="sub">${t('gw.rwSub')}</span></div><div class="bd">
    <form id="gwRwForm" class="formgrid">
      <div class="field"><label>${t('gw.rwName')}</label><input id="gwRwName" required placeholder="${t('gw.rwNamePh')}"></div>
      <div class="field"><label>${t('gw.rwCost')}</label><input id="gwRwCost" type="number" min="1" max="200" value="3" required></div>
      <div class="field"><label>${t('gw.rwIcon')}</label><input id="gwRwIcon" value="🎁" maxlength="4"></div>
      <div class="field"><label>${t('gw.rwCat')}</label><select id="gwRwCat">${catOpts}</select></div>
      <div class="field"><label>${t('gw.rwDesc')}</label><input id="gwRwDesc"></div>
      <div class="field"><label>${t('gw.rwLimit')}</label><input id="gwRwLimit" type="number" min="1"></div>
    </form><button class="btn" id="gwRwAdd" style="margin-top:10px">${t('gw.rwAdd')}</button><div id="gwRwResult" style="margin-top:10px"></div>
  </div></div>
  <div class="card" style="margin-bottom:16px"><div class="hd"><h3>${t('gw.rwList')}</h3></div><div class="bd"><div class="tablewrap"><table class="data" style="min-width:520px"><thead><tr><th>${t('gw.rwReward')}</th><th>${t('gw.rwCostCol')}</th><th>${t('f.status')}</th><th></th></tr></thead><tbody>${items || `<tr><td colspan="4"><div class="empty">${t('gw.rwNone')}</div></td></tr>`}</tbody></table></div></div></div>
  <div class="card"><div class="hd"><h3>${t('gw.rwRedemptions')}</h3></div><div class="bd"><div class="tablewrap"><table class="data" style="min-width:560px"><thead><tr><th>${t('gw.rwCustomer')}</th><th>${t('gw.rwReward')}</th><th>${t('gw.rwCode')}</th><th>${t('f.status')}</th><th></th></tr></thead><tbody>${reds || `<tr><td colspan="5"><div class="empty">${t('gw.rwRedNone')}</div></td></tr>`}</tbody></table></div></div></div>`;
  $('#gwRwAdd').addEventListener('click', gwRwCreate);
  $$('#gw-reward [data-rwtoggle]').forEach(b => b.addEventListener('click', () => gwRwToggle(b.dataset.rwtoggle, b.dataset.active === '1')));
  $$('#gw-reward [data-rwdel]').forEach(b => b.addEventListener('click', () => gwRwDelete(b.dataset.rwdel)));
  $$('#gw-reward [data-rwfulfill]').forEach(b => b.addEventListener('click', () => gwRwFulfill(b.dataset.rwfulfill)));
}
async function gwRwCreate() {
  try {
    await api('/api/merchant/rewards', { method: 'POST', body: { name: $('#gwRwName').value, cost: Number($('#gwRwCost').value), icon: $('#gwRwIcon').value, category: $('#gwRwCat').value, description: $('#gwRwDesc').value, daily_limit: $('#gwRwLimit').value ? Number($('#gwRwLimit').value) : null } });
    toast(t('gw.rwCreated'), 'ok'); gwReward();
  } catch (e) { $('#gwRwResult').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
}
async function gwRwToggle(id, active) { try { await api('/api/merchant/rewards/' + id, { method: 'PUT', body: { active: !active } }); toast(t('gw.rwSaved'), 'ok'); gwReward(); } catch (e) { toast(e.message, 'bad'); } }
async function gwRwDelete(id) { const ok = await confirmDialog({ title: t('gw.rwDelete'), body: t('gw.rwConfirmDel'), okLabel: t('gw.rwDelete'), danger: true }); if (!ok) return; try { await api('/api/merchant/rewards/' + id, { method: 'DELETE' }); toast(t('gw.rwDeleted'), 'ok'); gwReward(); } catch (e) { toast(e.message, 'bad'); } }
async function gwRwFulfill(id) { try { await api('/api/merchant/rewards/redemptions/' + id + '/fulfill', { method: 'POST', body: {} }); toast(t('gw.rwFulfilled'), 'ok'); gwReward(); } catch (e) { toast(e.message, 'bad'); } }

/* ----- الدفعة 3: ربط الكاشير + خريطة الذوق (بوابة المتجر) ----- */
let posBound = false, POS_CONNS = [], POS_PROVIDERS_MAP = {};
async function loadPos() {
  const on = !!FEATURES.pos_integrations;
  $('#posGate').classList.toggle('hidden', on);
  $('#posBody').classList.toggle('hidden', !on);
  if (!on) return;
  if (!posBound) {
    posBound = true;
    $('#posAdd').addEventListener('click', posCreate);
    $('#posRefresh').addEventListener('click', loadPos);
    $('#posTestBtn').addEventListener('click', posTest);
  }
  await renderPosConnections();
  await renderPosOrders();
  await renderTasteMap();
}
async function renderPosConnections() {
  $('#posList').innerHTML = '<div class="skeleton" style="height:60px"></div>';
  let r; try { r = await api('/api/merchant/pos/connections'); } catch (e) { $('#posList').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  POS_CONNS = r.rows || []; POS_PROVIDERS_MAP = r.providers || {};
  $('#posProvider').innerHTML = Object.keys(POS_PROVIDERS_MAP).map(k => `<option value="${k}">${esc(POS_PROVIDERS_MAP[k].ar)} — ${esc(POS_PROVIDERS_MAP[k].en)}</option>`).join('');
  const stMap = { connected: ['ok', t('pos.stConnected')], disconnected: ['neutral', t('pos.stDisconnected')], error: ['bad', t('pos.stError')] };
  const rows = POS_CONNS.map(c => {
    const sb = stMap[c.status] || ['neutral', c.status]; const st = c.stats || {};
    const pv = POS_PROVIDERS_MAP[c.provider] || {};
    return `<tr><td class="name">${esc(pv.ar || c.provider)}<div class="mini">${esc(pv.en || '')}</div></td><td>${esc(c.label || '—')}</td><td>${badge(sb[1], sb[0])}</td><td class="mono">${num(st.orders || 0)}</td><td class="mono">${num(st.stamped || 0)}</td><td class="mini">${c.last_event_at ? fmtDateTime(c.last_event_at) : '—'}</td><td class="rowactions"><button class="btn xs ghost" data-posview="${c.id}">${t('pos.settings')}</button><button class="btn xs ghost" data-posrotate="${c.id}">${t('pos.rotate')}</button><button class="btn xs danger" data-posdel="${c.id}">${t('pos.delete')}</button></td></tr>`;
  }).join('');
  $('#posList').innerHTML = `<table class="data" style="min-width:760px"><thead><tr><th>${t('pos.colProvider')}</th><th>${t('pos.colLabel')}</th><th>${t('pos.colStatus')}</th><th>${t('pos.colOrders')}</th><th>${t('pos.colStamped')}</th><th>${t('pos.colLast')}</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="7"><div class="empty">${t('pos.none')}</div></td></tr>`}</tbody></table>`;
  $$('#posList [data-posview]').forEach(b => b.addEventListener('click', () => posView(b.dataset.posview)));
  $$('#posList [data-posrotate]').forEach(b => b.addEventListener('click', () => posRotate(b.dataset.posrotate)));
  $$('#posList [data-posdel]').forEach(b => b.addEventListener('click', () => posDelete(b.dataset.posdel)));
  posDocs();
}
function posDocs() {
  const c = POS_CONNS[0];
  const url = c ? c.webhook_url : '/api/pos/webhook/{provider}/{merchant_id}';
  const hdr = c ? c.sig_header : 'x-basma-signature';
  $('#posDocs').textContent = `POST ${url}\n${hdr}: <HMAC-SHA256(secret, raw_body) hex>\nContent-Type: application/json\n\n{\n  "order": {\n    "id": "ORDER-1001",\n    "total": 42.5,\n    "currency": "SAR",\n    "customer": { "name": "Sara", "phone_number": "+9665xxxxxxx" },\n    "products": [ { "name": "Latte", "quantity": 2 } ]\n  }\n}\n\n# أو عبر مفتاح API (Bearer):\nPOST /api/pos/orders\nAuthorization: Bearer basma-api-...\n{ "provider": "generic", "order": { ... } }`;
}
function posSecretBox(r) {
  return `<div class="alert ok">${t('pos.created')}</div>
    <div class="field"><label>${t('pos.webhookUrl')}</label><div class="copybox"><code dir="ltr">${esc(r.webhook_url)}</code><button class="btn xs ghost" onclick="copyText('${esc(r.webhook_url)}')">${t('action.copy')}</button></div></div>
    <div class="field"><label>${t('pos.sigHeader')}</label><code dir="ltr">${esc(r.sig_header)}</code></div>
    <div class="field"><label>${t('pos.secretOnce')}</label><div class="copybox"><code dir="ltr">${esc(r.webhook_secret)}</code><button class="btn xs ghost" onclick="copyText('${esc(r.webhook_secret)}')">${t('action.copy')}</button></div></div>`;
}
async function posCreate() {
  $('#posResult').innerHTML = '';
  try {
    const r = await api('/api/merchant/pos/connections', { method: 'POST', body: { provider: $('#posProvider').value, label: $('#posLabel').value, min_total: Number($('#posMin').value || 0), stamps_per_order: Number($('#posPer').value || 1), auto_stamp: $('#posAuto').checked, learn_taste: $('#posLearn').checked } });
    $('#posResult').innerHTML = posSecretBox(r);
    toast(t('pos.created'), 'ok'); await renderPosConnections();
  } catch (e) { $('#posResult').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
}
function posView(id) {
  const c = POS_CONNS.find(x => x.id === id); if (!c) return;
  $('#posDetail').innerHTML = `<div class="card"><div class="bd">
    <div class="sectiontitle">${t('pos.settings')} — ${esc(c.label || c.provider)}</div>
    <div class="field"><label>${t('pos.webhookUrl')}</label><div class="copybox"><code dir="ltr">${esc(c.webhook_url)}</code><button class="btn xs ghost" onclick="copyText('${esc(c.webhook_url)}')">${t('action.copy')}</button></div></div>
    <div class="mini" style="margin-bottom:10px">${t('pos.sigHeader')}: <code dir="ltr">${esc(c.sig_header)}</code></div>
    <div class="formgrid">
      <div class="field"><label>${t('pos.label')}</label><input id="pdLabel" value="${esc(c.label || '')}"></div>
      <div class="field"><label>${t('pos.minTotal')}</label><input id="pdMin" type="number" min="0" value="${Number(c.min_total || 0)}"></div>
      <div class="field"><label>${t('pos.perOrder')}</label><input id="pdPer" type="number" min="1" max="5" value="${c.stamps_per_order || 1}"></div>
    </div>
    <label class="check" style="margin-top:8px"><input type="checkbox" id="pdAuto" ${c.auto_stamp ? 'checked' : ''}><span>${t('pos.autoStamp')}</span></label>
    <label class="check" style="margin-top:8px"><input type="checkbox" id="pdLearn" ${c.learn_taste ? 'checked' : ''}><span>${t('pos.learnTaste')}</span></label>
    <button class="btn sm" id="pdSave" style="margin-top:10px">${t('action.save')}</button>
  </div></div>`;
  $('#pdSave').addEventListener('click', async () => {
    try { await api('/api/merchant/pos/connections/' + id, { method: 'PUT', body: { label: $('#pdLabel').value, min_total: Number($('#pdMin').value || 0), stamps_per_order: Number($('#pdPer').value || 1), auto_stamp: $('#pdAuto').checked, learn_taste: $('#pdLearn').checked } }); toast(t('pos.saved'), 'ok'); await renderPosConnections(); $('#posDetail').innerHTML = ''; }
    catch (e) { toast(e.message, 'bad'); }
  });
}
async function posRotate(id) {
  try { const r = await api('/api/merchant/pos/connections/' + id + '/rotate-secret', { method: 'POST', body: {} }); $('#posResult').innerHTML = `<div class="alert ok">${t('pos.rotated')}</div>` + posSecretBox({ ...r, webhook_url: r.webhook_url, sig_header: r.sig_header }); toast(t('pos.rotated'), 'ok'); }
  catch (e) { toast(e.message, 'bad'); }
}
async function posDelete(id) {
  const ok = await confirmDialog({ title: t('pos.delete'), body: t('pos.deleteConfirm'), okLabel: t('pos.delete'), danger: true });
  if (!ok) return;
  try { await api('/api/merchant/pos/connections/' + id, { method: 'DELETE' }); toast(t('pos.deleted'), 'ok'); $('#posDetail').innerHTML = ''; await renderPosConnections(); }
  catch (e) { toast(e.message, 'bad'); }
}
async function posTest() {
  $('#posTestResult').innerHTML = '';
  try {
    const r = await api('/api/merchant/pos/test', { method: 'POST', body: { phone: $('#posTestPhone').value, total: Number($('#posTestTotal').value || 25), items: [{ name: $('#posTestItem').value || 'قهوة مختصة', quantity: 1 }] } });
    $('#posTestResult').innerHTML = `<div class="alert ${r.stamped ? 'ok' : 'warn'}">${r.stamped ? t('pos.testOk') : t('pos.testSkip')}${r.order && r.order.skip_reason ? ' — ' + esc(r.order.skip_reason) : ''}</div>`;
    await renderPosOrders(); await renderTasteMap(); await renderPosConnections();
  } catch (e) { $('#posTestResult').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
}
async function renderPosOrders() {
  let r; try { r = await api('/api/merchant/pos/orders'); } catch { return; }
  const st = r.stats || {};
  $('#posOrderStats').innerHTML = `<div class="gwstat"><div class="n mono">${num(st.total || 0)}</div><div class="l">${t('pos.colOrders')}</div></div><div class="gwstat"><div class="n mono">${num(st.stamped || 0)}</div><div class="l">${t('pos.stamped')}</div></div><div class="gwstat"><div class="n mono">${num(st.skipped || 0)}</div><div class="l">${t('pos.skipped')}</div></div>`;
  const stMap = { stamped: ['ok', t('pos.stamped')], skipped: ['warn', t('pos.skipped')], received: ['info', t('pos.received')], duplicate: ['neutral', t('pos.duplicate')] };
  const rows = (r.rows || []).map(o => { const sb = stMap[o.status] || ['neutral', o.status]; const items = (o.items || []).map(i => `${i.name}×${i.qty}`).join(' · ');
    return `<tr><td class="mono mini" dir="ltr">${esc(o.external_id)}</td><td class="name">${esc(o.customer_name || '—')}</td><td class="mono">${o.total != null ? num(o.total) : '—'}</td><td class="mini">${esc(items || '—')}</td><td>${badge(sb[1], sb[0])}${o.skip_reason ? `<div class="mini">${esc(o.skip_reason)}</div>` : ''}</td><td class="mini">${fmtDateTime(o.created_at)}</td></tr>`; }).join('');
  $('#posOrders').innerHTML = `<table class="data" style="min-width:720px"><thead><tr><th>${t('pos.colOrder')}</th><th>${t('pos.colCustomer')}</th><th>${t('pos.colTotal')}</th><th>${t('pos.colItems')}</th><th>${t('f.status')}</th><th>${t('pos.colWhen')}</th></tr></thead><tbody>${rows || `<tr><td colspan="6"><div class="empty">${t('pos.ordersNone')}</div></td></tr>`}</tbody></table>`;
}
async function renderTasteMap() {
  if (!FEATURES.ai_taste) { $('#posTasteMap').innerHTML = `<div class="mini">${t('gw.gate')}</div>`; return; }
  let r; try { r = await api('/api/merchant/taste/map'); } catch (e) { $('#posTasteMap').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const items = r.top_items || [];
  const max = items.length ? items[0].qty : 1;
  $('#posTasteMap').innerHTML = `<div class="gwstats"><div class="gwstat"><div class="n mono">${num(r.learned_profiles || 0)}</div><div class="l">${t('pos.learnedProfiles')}</div></div><div class="gwstat"><div class="n mono">${num(r.manual_profiles || 0)}</div><div class="l">${t('pos.manualProfiles')}</div></div><div class="gwstat"><div class="n mono">${num(r.orders || 0)}</div><div class="l">${t('pos.ordersCount')}</div></div><div class="gwstat"><div class="n mono">${num(r.orders_stamped || 0)}</div><div class="l">${t('pos.stamped')}</div></div></div>`
    + (items.length ? items.map(x => `<div style="margin-bottom:8px"><div style="display:flex;justify-content:space-between;font-size:13px"><b>${esc(x.name)}</b><span class="mono mini">${num(x.qty)} · ${num(x.customers)} ${t('nav.customers')}</span></div><div class="gwbar"><i style="width:${Math.round(x.qty / max * 100)}%"></i></div></div>`).join('') : `<div class="empty">${t('pos.noItems')}</div>`);
}
/* ----- v80 · D15: هذا الشهر مقابل الشهر الماضي -----
   تُقرأ من /api/merchant/monthly-stats وتُعرض داخل صفحة التقارير.
   لا رسم بياني جديد: هذا القسم يجيب سؤالًا واحدًا لا يجيبه غيره. */
const TREND_AR = { up: ['▲', 'أفضل'], down: ['▼', 'أقل'], flat: ['=', 'ثابت'], new: ['★', 'بداية'] };
function monDelta(kind, pct, prev, now) {
  const t = TREND_AR[kind] || TREND_AR.flat;
  const col = kind === 'up' ? 'var(--ok,#15935b)' : kind === 'down' ? 'var(--bad,#c0392b)' : 'var(--muted,#667)';
  const pctTxt = pct === null ? '—' : (pct > 0 ? '+' : '') + pct + '%';
  return `<div class="gwstat"><div class="n mono">${num(now)}</div>
    <div class="l">${prev !== null && prev !== undefined ? `${num(prev)} سابقًا` : ''}</div>
    <div style="font-size:11px;font-weight:700;color:${col}">${t[0]} ${pctTxt} ${t[1]}</div></div>`;
}
async function loadMonthly(days) {
  const box = $('#monBody'); if (!box) return;
  box.innerHTML = '<div class="skeleton" style="height:90px"></div>';
  let r; try { r = await api('/api/merchant/monthly-stats' + (days ? '?days=' + days : '')); }
  catch (e) { box.innerHTML = `<div class="alert warn">${esc(e.message)}</div>`; return; }
  const s = r.stats || {}, c = s.compare || {}, p = c.previous || {};
  const peak = (s.peak_days || []).slice(0, 5).map(d => `${d.day.slice(5)} (${d.stamps})`).join(' · ') || '—';
  box.innerHTML = `<div class="mini" style="margin-bottom:10px">آخر ${num(s.days || 30)} يومًا · إجمالي العملاء ${num(s.customers_total)} · نشِط ${num(s.customers_active)}</div>
    <div class="gwstats">
      ${monDelta(c.stamps_trend, c.stamps_pct, p.stamps, s.stamps)}
      ${monDelta(c.redemptions_trend, c.redemptions_pct, p.redemptions, s.redemptions)}
      ${monDelta(c.new_customers_trend, c.new_customers_pct, p.new_customers, s.new_customers)}
    </div>
    <div class="alert ok" style="margin-top:12px">${esc(c.verdict || '')}</div>
    <div class="mini" style="margin-top:8px"><b>أقوى أيامك:</b> ${esc(peak)}</div>`;
}
/* ----- الدفعة 3: التقارير الأسبوعية ----- */
let repBound = false;
async function loadReports() {
  const on = !!FEATURES.weekly_reports;
  $('#repGate').classList.toggle('hidden', on);
  $('#repBody').classList.toggle('hidden', !on);
  if (!on) return;
  if (!repBound) {
    repBound = true;
    $('#repSave').addEventListener('click', repSave);
    $('#repPreview').addEventListener('click', repPreview);
    $('#repSend').addEventListener('click', repSend);
    const monBtn = $('#monRefresh'); if (monBtn) monBtn.addEventListener('click', () => loadMonthly());
  }
  let r; try { r = await api('/api/merchant/reports'); } catch (e) { $('#repHistory').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const s = r.settings || {};
  $('#repEnabled').checked = s.enabled !== false;
  $('#repChannel').value = s.channel || 'auto';
  $('#repTo').value = s.to || '';
  const d = r.destinations || {}, ch = r.channels || {};
  $('#repDest').innerHTML = `<div class="mini"><b>${t('rep.dest')}:</b> ${t('rep.destEmail')}: <code dir="ltr">${esc(d.email || '—')}</code> ${ch.email ? '✅' : '⚠️'} · ${t('rep.destPhone')}: <code dir="ltr">${esc(d.phone || '—')}</code> ${ch.whatsapp ? '✅' : '⚠️'}</div>` + ((!ch.email && !ch.whatsapp) ? `<div class="alert warn" style="margin-top:8px">${t('rep.noDest')}</div>` : '');
  const stMap = { sent: ['ok', t('rep.stSent')], failed: ['bad', t('rep.stFailed')], skipped: ['warn', t('rep.stSkipped')], pending: ['neutral', t('rep.stPending')] };
  const rows = (r.rows || []).map(x => { const sb = stMap[x.status] || ['neutral', x.status]; return `<tr><td class="mono mini">${esc(x.week_start)} ← ${esc(x.week_end)}</td><td>${x.channel === 'email' ? t('rep.chEmail') : t('rep.chWhats')}</td><td>${badge(sb[1], sb[0])}${x.error ? `<div class="mini">${esc(x.error)}</div>` : ''}</td><td class="mini">${x.sent_at ? fmtDateTime(x.sent_at) : '—'}</td></tr>`; }).join('');
  $('#repHistory').innerHTML = `<table class="data" style="min-width:520px"><thead><tr><th>${t('rep.colWeek')}</th><th>${t('rep.colChannel')}</th><th>${t('rep.colStatus')}</th><th>${t('rep.colWhen')}</th></tr></thead><tbody>${rows || `<tr><td colspan="4"><div class="empty">${t('rep.none')}</div></td></tr>`}</tbody></table>`;
  await repPreview();
  loadMonthly();
}
async function repSave() {
  try { await api('/api/merchant/reports/settings', { method: 'PUT', body: { enabled: $('#repEnabled').checked, channel: $('#repChannel').value, to: $('#repTo').value || null } }); toast(t('rep.saved'), 'ok'); await loadReports(); }
  catch (e) { toast(e.message, 'bad'); }
}
function repKpi(l, v) { return `<div class="gwstat"><div class="n mono">${v}</div><div class="l">${l}</div></div>`; }
async function repPreview() {
  $('#repPreviewBox').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  let r; try { r = await api('/api/merchant/reports/preview'); } catch (e) { $('#repPreviewBox').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const p = r.report || {}; const c = p.circle || {}, v = p.viral || {};
  const items = (p.top_items || []).map(x => `${x.name} (${x.qty})`).join(' · ') || '—';
  $('#repPreviewBox').innerHTML = `<div class="mini" style="margin-bottom:10px">${esc(p.week_start)} ← ${esc(p.week_end)}</div>
    <div class="gwstats">${repKpi(t('rep.kStamps'), num(p.stamps))}${repKpi(t('rep.kRedeems'), num(p.redemptions))}${repKpi(t('rep.kNew'), num(p.new_customers))}${repKpi(t('rep.kVisitors'), num(p.visitors))}${repKpi(t('rep.kRepeat'), (p.repeat_rate || 0) + '%')}${repKpi(t('rep.kCards'), num(p.active_cards))}${repKpi(t('rep.kPos'), num(p.pos_stamps))}${repKpi(t('rep.kDormant'), num(p.dormant))}</div>
    <div class="kv" style="margin-top:12px"><span class="k">${t('rep.kCircle')}</span><span class="v mono">${num(c.entered)} ← ${num(c.opened)}</span><span class="k">${t('rep.kViral')}</span><span class="v mono">${num(v.gifts)} / ${num(v.referrals)} / ${num(v.market_redemptions)}</span><span class="k">${t('rep.kBranch')}</span><span class="v">${esc(p.best_branch || '—')}</span><span class="k">${t('rep.kItems')}</span><span class="v">${esc(items)}</span></div>
    <div class="alert ok" style="margin-top:12px"><b>${t('rep.recommend')}:</b> ${esc(p.recommendation || '')}</div>`;
}
async function repSend() {
  $('#repSendResult').innerHTML = '';
  try {
    const r = await api('/api/merchant/reports/send', { method: 'POST', body: {} });
    if (r.skipped === 'no_channel') $('#repSendResult').innerHTML = `<div class="alert warn">${t('rep.skippedNoChannel')}</div>`;
    else if (r.status === 'sent') { $('#repSendResult').innerHTML = `<div class="alert ok">${t('rep.sent')} — ${r.channel === 'email' ? t('rep.chEmail') : t('rep.chWhats')}</div>`; toast(t('rep.sent'), 'ok'); }
    else $('#repSendResult').innerHTML = `<div class="alert bad">${esc(r.error || r.skipped || '')}</div>`;
    await loadReports();
  } catch (e) { $('#repSendResult').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
}

/* ================= v60: الباقة والفوترة (حالة الاشتراك + الترقية اللطيفة) ================= */
const SUB_STATE_AR = {
  free: ['مجانية', 'ok'], trial: ['تجريبي', 'info'], active: ['سارية', 'ok'],
  grace: ['فترة سماح', 'warn'], expired: ['منتهية', 'bad'],
  suspended: ['موقوفة', 'warn'], archived: ['مؤرشفة', 'neutral']
};
const FEAT_LABEL_AR = {
  customers: 'عملاء بلا حدّ (50 في المجانية)', custom_links: 'روابط مخصصة', circle_notifications: 'الدائرة الذكية',
  wallet_passes: 'كرت في محفظة الجوال', basic_reports: 'تقارير أساسية', campaigns: 'حملات المناسبات',
  ai_taste: 'الذوق الذكي', pos_integrations: 'ربط الكاشير', advanced_reports: 'تقارير متقدمة',
  api_access: 'وصول API', team_roles: 'فريق وأدوار', unlimited_branches: 'فروع غير محدودة',
  custom_card_art: 'تصميم كرت خاص', gift_stamps: 'أختام الهدايا', group_challenges: 'تحديات جماعية',
  referrals: 'الإحالات', rewards_market: 'سوق المكافآت', weekly_reports: 'تقارير أسبوعية', live_queue: 'الطابور الحي'
};
const SAR = n => `SAR ${Number(n || 0).toLocaleString('en-US')}`;
let BILL = null;

function subBanner(b) {
  const s = b.subscription || {};
  if (s.state === 'grace') return `<div class="alert warn" style="margin-bottom:14px">🕊️ <b>فترة سماح لطيفة.</b> اشتراكك انتهى لكننا نمنحك <b>${s.grace_left} يوم</b> إضافية بكل الميزات — لا شيء توقف، وهذا مجرد تذكير ودي. عملاؤك وأختامهم بخير كما هم.</div>`;
  if (s.state === 'expired') return `<div class="alert bad" style="margin-bottom:14px">🤍 <b>اشتراكك انتهى — وعملاؤك بخير.</b> لم يفقد أحد كرته، والأختام ما زالت تُسجَّل. المقفلة هي الميزات المدفوعة فقط. جدّد وقتما تحب وترجع كل الميزات فورًا.</div>`;
  if (s.state === 'trial') return `<div class="alert info" style="margin-bottom:14px">☀️ تجربتك سارية، وبقي <b>${s.days_left} يوم</b>. كل الميزات مفتوحة — ولا شيء يضيع بعدها: بياناتك وعملاؤك يبقون دائمًا.</div>`;
  return '';
}

/* عرض ترويجي لباقة بذرة داخل البوابة — يُقرأ من site_promos ولا يظهر لغير بذرة */
let seedPromoDone = false;
function mountSeedPromo() {
  if (seedPromoDone || !window.BasmaPromo || (MERCHANT.plan || 'seed') !== 'seed') return;
  seedPromoDone = true;
  window.BasmaPromo.mount({ key: 'seed_upgrade', anchor: '#page-overview .stats', where: 'before' });
}

async function renderPlan() {
  $('#planCard').innerHTML = '<div class="skeleton" style="height:90px"></div>';
  try { BILL = await api('/api/merchant/billing'); } catch (e) { $('#planCard').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const b = BILL, s = b.subscription || {}, cur = b.current || {};
  const [stLabel, stKind] = SUB_STATE_AR[s.state] || [s.state, 'neutral'];
  const dueNow = (cur.cycle === 'yearly' ? cur.yearly : cur.monthly) || 0;
  const per = cur.cycle === 'yearly' ? '/سنويًا' : '/شهريًا';
  let timing = '';
  if (s.ends_at) timing = `ينتهي في <b>${fmtDate(s.ends_at)}</b>` + (s.days_left !== null && s.days_left !== undefined ? ` · متبقٍ <b>${s.days_left} يوم</b>` : '');
  if (s.state === 'expired' && s.days_since !== null && s.days_since !== undefined) timing = `انتهى قبل <b>${s.days_since} يوم</b>`;
  if (s.state === 'free') timing = 'باقة مجانية دائمة — لا انتهاء ولا مطالبة مالية';

  const wa = b.contact_whatsapp
    ? `https://wa.me/${String(b.contact_whatsapp).replace(/\D/g, '')}?text=${encodeURIComponent(`مرحبًا، معك ${MERCHANT.name}. أرغب بتجديد/ترقية باقة ${cur.name} (${SAR(dueNow)}${per}).`)}`
    : null;

  $('#planCard').innerHTML = subBanner(b) + `
    <div style="display:flex;align-items:flex-start;gap:16px;flex-wrap:wrap">
      <div style="flex:1;min-width:220px">
        <div class="sectiontitle">${t('plan.current')}</div>
        <div style="font-family:var(--font-display);font-size:26px;font-weight:800;color:var(--green)">${esc(cur.name || planName(MERCHANT.plan))} <span class="mono" style="font-size:15px;color:var(--gold-deep)">${SAR(dueNow)}${per}</span></div>
        <div class="mini" style="margin-top:6px">${badge(stLabel, stKind)} ${timing}</div>
        ${s.state === 'expired' || s.state === 'grace' ? `<div class="mini" style="margin-top:6px">المبلغ المستحق للتجديد: <b>${SAR(dueNow)}</b>${per}</div>` : ''}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        ${wa ? `<a class="btn gold" href="${wa}" target="_blank" rel="noopener" style="text-decoration:none">💬 تجديد عبر واتساب</a>` : ''}
        <a class="btn" href="/checkout.html?plan=${cur.plan}" style="text-decoration:none">💳 الدفع الأونلاين</a>
      </div>
    </div>
    ${(b.pending_requests || []).length ? `<div class="alert info" style="margin-top:14px">⏳ لديك ${b.pending_requests.length} طلب دفع قيد المراجعة (${b.pending_requests.map(r => esc(r.ref) + ' · ' + SAR(r.amount)).join(' · ')}). سنؤكده قريبًا — لا تحتاج إعادة الإرسال.</div>` : ''}
    ${b.last_payment ? `<div class="mini" style="margin-top:10px">آخر دفعة مؤكدة: ${esc(b.last_payment.ref || '')} · ${SAR(b.last_payment.amount)} · ${fmtDate(b.last_payment.confirmed_at)}</div>` : ''}
    <p class="mini" style="margin-top:12px">مهلة السماح ${b.grace_days || 3} أيام بعد الانتهاء — خلالها لا يتوقف شيء إطلاقًا. وبعدها يبقى كل عميل وكل ختم محفوظًا.</p>`;

  const cap = b.capacity || {};
  if (cap.cap) {
    const pct = Math.min(100, Math.round((cap.used / cap.cap) * 100));
    const barColor = cap.hit ? '#b0453b' : pct >= 80 ? '#c08a2a' : 'var(--green)';
    $('#planCard').insertAdjacentHTML('beforeend', `<div style="margin-top:16px;padding:14px;border:1px solid var(--line);border-radius:14px">
      <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700"><span>عملاء الباقة المجانية</span><span class="mono">${cap.used} / ${cap.cap}</span></div>
      <div style="height:8px;background:#eef1ee;border-radius:99px;margin:8px 0;overflow:hidden"><i style="display:block;height:100%;width:${pct}%;background:${barColor}"></i></div>
      <div class="mini">${cap.hit ? 'اكتمل العدد — عملاؤك الحاليون وكروتهم تعمل كما هي بلا أي تغيير. الترقية تفتح المجال لعملاء جدد.' : `متبقٍ ${cap.left} عميلًا قبل الحد. وبعد الحد: عملاؤك الحاليون يبقون كما هم بلا أي مساس.`}</div>
    </div>`);
  }
  renderUpgradeCard();
  $('#featureGrid').innerHTML = Object.keys(FEAT_ICON).map(k => { const on = !!FEATURES[k]; return `<div class="feature ${on ? '' : 'locked'}"><span class="ic">${FEAT_ICON[k]}</span><div><div class="t">${t('feat.' + k)}</div><div class="d">${t('feat.' + k + 'D')}</div></div><span class="lock">${on ? '✅' : '🔒'}</span></div>`; }).join('');
}

function renderUpgradeCard() {
  const b = BILL; if (!b) return;
  const up = b.upgrade;
  if (!up) { $('#upgradeCardWrap').classList.add('hidden'); return; }
  $('#upgradeCardWrap').classList.remove('hidden');
  const gains = (up.gains || []).map(k => `<span class="badge ok" style="margin:2px">${FEAT_ICON[k] || '✦'} ${FEAT_LABEL_AR[k] || k}</span>`).join('');
  const promo = up.promo ? `<div class="alert ok" style="margin-bottom:10px">🎟️ كود <b>${esc(up.promo.code)}</b> فعّال: خصم ${up.promo.type === 'percent' ? Number(up.promo.value) + '٪' : SAR(up.promo.value)} → ${SAR(up.monthly_after_promo)} شهريًا بدل ${SAR(up.monthly)}.</div>` : '';
  $('#upgradeCard').innerHTML = `
    <div style="display:flex;gap:16px;flex-wrap:wrap;align-items:flex-start">
      <div style="flex:1;min-width:240px">
        <div style="font-weight:800;font-size:17px;color:var(--green)">${esc(up.name)} — ${SAR(up.monthly)} /شهريًا</div>
        <div class="mini" style="margin:6px 0 10px">أو ${SAR(up.yearly)} سنويًا (شهران مجانًا). هذه هي الميزات التي ستُفتح لك فعليًا:</div>
        <div>${gains || '<span class="mini">لا ميزات إضافية في هذه الباقة</span>'}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;min-width:170px">
        <button class="btn gold" id="upgradeReqBtn">✉ طلب ترقية</button>
        <a class="btn ghost" href="${esc(up.url)}" style="text-decoration:none">صفحة الدفع</a>
      </div>
    </div>
    ${promo}
    <p class="mini" style="margin-top:6px">الترقية لا تمسّ عميلاً واحدًا: كل الكروت والأختام تنتقل معك كما هي. والرجوع للباقة الأدنى متاح لاحقًا دون فقدان بيانات.</p>
    <div id="upgradeReqBox" style="display:none;margin-top:10px">
      <div class="formgrid"><div class="field"><label>ملاحظة للمزوّد (اختياري)</label><input type="text" id="upgradeReqNote" maxlength="300" placeholder="مثال: أرغب بالترقية من الشهر القادم"></div></div>
      <div style="margin-top:8px"><button class="btn" id="upgradeReqSend">تأكيد الطلب</button></div>
    </div>
    <div id="upgradeReqResult" style="margin-top:8px"></div>`;
  $('#upgradeReqBtn').onclick = () => { $('#upgradeReqBox').style.display = 'block'; $('#upgradeReqBtn').style.display = 'none'; };
  $('#upgradeReqSend').onclick = async () => {
    const btn = $('#upgradeReqSend'); btn.disabled = true;
    try {
      const r = await api('/api/merchant/upgrade/request', { method: 'POST', body: { plan: up.plan, note: $('#upgradeReqNote').value } });
      $('#upgradeReqResult').innerHTML = `<div class="alert ok">تم تسجيل طلب الترقية (${esc(r.ref)}) بمبلغ ${SAR(r.amount)}. ${esc(r.next)}</div>`;
      btn.style.display = 'none';
    } catch (e) { $('#upgradeReqResult').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; btn.disabled = false; }
  };
}

/* ================= v60: شعار المتجر (قصّ + ضغط في المتصفح) ================= */
let BRAND = null;
/* يقصّ المربع الأوسط ويضغط إلى 512px WEBP/JPG — فيقلّ الحجم كثيرًا قبل الرفع */
function shrinkLogo(file, maxSide = 512) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('تعذّر قراءة الملف'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('الملف ليس صورة صالحة'));
      img.onload = () => {
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
        const out = Math.min(maxSide, side);
        const cv = document.createElement('canvas'); cv.width = out; cv.height = out;
        const ctx = cv.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out);
        let url = cv.toDataURL('image/webp', 0.88);
        if (url.indexOf('image/webp') < 0 || url.length > 1_300_000) url = cv.toDataURL('image/jpeg', 0.85);
        resolve({ dataUrl: url, w: out, h: out });
      };
      img.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  });
}

async function renderBrand() {
  $('#brandBox').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  try { BRAND = await api('/api/merchant/brand'); } catch (e) { $('#brandBox').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  const logo = BRAND.merchant_logo;
  $('#brandBox').innerHTML = `
    <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
      <div id="brandPreview" style="width:96px;height:96px;border-radius:18px;border:1px solid var(--line);background:#f4f7f5;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:34px;color:var(--green);font-weight:800">
        ${logo ? `<img src="${esc(logo)}" alt="logo" style="width:100%;height:100%;object-fit:cover">` : esc((MERCHANT.name || '؟').slice(0, 1))}
      </div>
      <div style="flex:1;min-width:200px">
        <div style="font-weight:700">شعار ${esc(MERCHANT.name)}</div>
        <div class="mini">${logo ? 'شعارك محفوظ ويظهر في صفحات الانضمام والبطاقات.' : 'لا يوجد شعار بعد — أضِفه ليظهر في صفحة الانضمام وبطاقة QR وكرت العميل.'}</div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn gold sm" id="brandPick">${logo ? 'استبدال الشعار' : '⬆ رفع شعار'}</button>
          ${logo ? '<button class="btn ghost sm" id="brandDel">حذف الشعار</button>' : ''}
        </div>
        <div id="brandMsg" style="margin-top:8px"></div>
      </div>
    </div>`;
  const inp = $('#brandFile');
  inp.onchange = async () => {
    const f = inp.files && inp.files[0]; if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return toast('صيغة غير مدعومة — PNG أو JPG أو WEBP', 'bad');
    if (f.size > 8 * 1024 * 1024) return toast('الصورة كبيرة جدًا (الحد 8 ميجابايت قبل الضغط)', 'bad');
    $('#brandMsg').innerHTML = '<span class="mini">جارٍ القصّ والضغط…</span>';
    try {
      const r = await shrinkLogo(f);
      $('#brandMsg').innerHTML = '<span class="mini">جارٍ الرفع…</span>';
      const up = await api('/api/merchant/logo', { method: 'POST', body: { image: r.dataUrl } });
      toast('تم حفظ الشعار', 'ok');
      MERCHANT.logo_url = up.logo_url;
      await renderBrand();
    } catch (e) { $('#brandMsg').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
    inp.value = '';
  };
  $('#brandPick').onclick = () => inp.click();
  if ($('#brandDel')) $('#brandDel').onclick = async () => {
    if (!confirm('حذف الشعار؟')) return;
    try { await api('/api/merchant/logo', { method: 'DELETE', body: {} }); toast('تم حذف الشعار', 'ok'); MERCHANT.logo_url = null; await renderBrand(); } catch (e) { toast(e.message, 'bad'); }
  };

  const brs = BRAND.branches || [];
  $('#brandBranchBox').innerHTML = brs.length > 1 ? `<div class="sectiontitle">شعارات الفروع (اختياري)</div>` + brs.map(bb => `
    <div style="display:flex;gap:12px;align-items:center;margin-top:10px;padding:10px;border:1px solid var(--line);border-radius:12px">
      <div style="width:52px;height:52px;border-radius:12px;overflow:hidden;background:#f4f7f5;display:flex;align-items:center;justify-content:center;font-weight:800;color:var(--green)">${bb.logo_url ? `<img src="${esc(bb.logo_url)}" style="width:100%;height:100%;object-fit:cover">` : esc((bb.name || '؟').slice(0, 1))}</div>
      <div style="flex:1"><div style="font-weight:700;font-size:13px">${esc(bb.name)}</div><div class="mini">${bb.logo_url ? 'له شعار خاص' : 'يستخدم شعار المتجر'}</div></div>
      <input type="file" id="bfl-${bb.id}" accept="image/png,image/jpeg,image/webp" style="display:none">
      <button class="btn sm ghost" data-bpick="${bb.id}">رفع</button>
      ${bb.logo_url ? `<button class="btn sm ghost" data-bdel="${bb.id}">حذف</button>` : ''}
    </div>`).join('') : '';
  $$('[data-bpick]').forEach(btn => btn.onclick = () => { const id = btn.dataset.bpick; const el = document.getElementById('bfl-' + id); el.onchange = async () => {
    const f = el.files && el.files[0]; if (!f) return;
    try { const r = await shrinkLogo(f); await api('/api/merchant/logo', { method: 'POST', body: { image: r.dataUrl, branch_id: id } }); toast('تم حفظ شعار الفرع', 'ok'); await renderBrand(); } catch (e) { toast(e.message, 'bad'); }
  }; el.click(); });
  $$('[data-bdel]').forEach(btn => btn.onclick = async () => { try { await api('/api/merchant/logo', { method: 'DELETE', body: { branch_id: btn.dataset.bdel } }); toast('تم الحذف', 'ok'); await renderBrand(); } catch (e) { toast(e.message, 'bad'); } });
}

/* ================= v60: بطاقة QR للطباعة ================= */
let POSTER = null;
async function renderPoster() {
  if (typeof window.BasmaPoster === 'undefined') { $('#posterStage').innerHTML = '<div class="alert bad">تعذّر تحميل مولّد البطاقة — حدّث الصفحة</div>'; return; }
  if (!POSTER) {
    try { POSTER = await api('/api/merchant/poster'); } catch (e) { $('#posterStage').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; return; }
  }
  const P = window.BasmaPoster;
  if (!$('#posterSize').options.length) {
    $('#posterSize').innerHTML = Object.keys(P.SIZES).map(k => `<option value="${k}">${P.SIZES[k].label}</option>`).join('');
    $('#posterTemplate').innerHTML = Object.keys(P.TEMPLATES).map(k => `<option value="${k}">${P.TEMPLATES[k]}</option>`).join('');
    $('#posterSize').onchange = () => { P.state.size = $('#posterSize').value; P.render(); P.fitStage(); };
    $('#posterTemplate').onchange = () => { P.state.template = $('#posterTemplate').value; P.render(); P.fitStage(); };
    $('#posterBranch').onchange = () => { applyBranch($('#posterBranch').value); P.render(); P.fitStage(); };
    $('#posterColor').oninput = () => { P.state.color = $('#posterColor').value; P.render(); P.fitStage(); };
    $('#posterPrint').onclick = () => { window.print(); };
    $('#posterPng').onclick = () => P.download();
    $('#posterShare').onclick = () => P.share();
    $('#posterRequestBtn').onclick = () => { const b = $('#posterReqBox'); b.style.display = b.style.display === 'none' ? 'block' : 'none'; };
    $('#posterReqSend').onclick = sendPosterRequest;
    window.addEventListener('resize', () => { if (currentPage === 'poster') P.fitStage(); });
  }
  $('#posterBranch').innerHTML = (POSTER.branches || []).map(b => `<option value="${b.id}">${esc(b.name)}${b.join_enabled ? '' : ' (رابط الانضمام موقوف)'}</option>`).join('') || '<option value="">—</option>';
  applyBranch($('#posterBranch').value || (POSTER.branches[0] || {}).id);
  P.render(); P.fitStage();
  renderPosterRequests(POSTER.requests || []);
}
function applyBranch(id) {
  const P = window.BasmaPoster;
  const b = (POSTER.branches || []).find(x => x.id === id) || (POSTER.branches || [])[0] || {};
  P.state.branchId = b.id || '';
  P.state.data = {
    merchant: POSTER.merchant, program: POSTER.program, branch: b,
    brand: { logo_url: (POSTER.merchant || {}).logo_url },
    cardImage: null
  };
  P.state.merchant = POSTER.merchant; P.state.program = POSTER.program; P.state.branch = b;
  if (b.logo_url) P.state.branch.logo_url = b.logo_url;
}
function renderPosterRequests(rows) {
  const box = $('#posterReqList'); if (!box) return;
  if (!rows.length) { box.innerHTML = ''; return; }
  const st = { requested: ['مطلوب', 'warn'], in_progress: ['قيد التصميم', 'info'], delivered: ['تم التسليم', 'ok'], cancelled: ['ملغى', 'neutral'] };
  box.innerHTML = `<div class="sectiontitle">طلبات التصميم السابقة</div><div class="tablewrap"><table class="data"><thead><tr><th>التاريخ</th><th>المقاس</th><th>القالب</th><th>الحالة</th><th>ملاحظتك</th></tr></thead><tbody>${rows.map(r => `<tr><td class="mini">${fmtDate(r.created_at)}</td><td>${esc((r.size || '').toUpperCase())}</td><td>${esc(window.BasmaPoster.TEMPLATES[r.template] || r.template)}</td><td>${badge((st[r.status] || [r.status, 'neutral'])[0], (st[r.status] || [r.status, 'neutral'])[1])}</td><td class="mini">${esc(r.note || '—')}</td></tr>`).join('')}</tbody></table></div>`;
}
async function sendPosterRequest() {
  const btn = $('#posterReqSend'); btn.disabled = true;
  try {
    await api('/api/merchant/poster/request', { method: 'POST', body: { size: $('#posterSize').value, template: $('#posterTemplate').value, branch_id: $('#posterBranch').value || null, note: $('#posterReqNote').value } });
    $('#posterReqResult').innerHTML = '<div class="alert ok">وصلنا طلبك — سنصمّم البطاقة ونرسلها لك عبر واتساب.</div>';
    POSTER = null; $('#posterReqNote').value = '';
    const again = await api('/api/merchant/poster'); POSTER = again; renderPosterRequests(again.requests || []);
  } catch (e) { $('#posterReqResult').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; }
  finally { btn.disabled = false; }
}

init().catch(e => { if (e.status !== 401) toast(e.message || t('toast.loadFail'), 'bad'); });

/* ----- Task-46: تذاكر الدعم الفني (بوابة المتجر) ----- */
let MT_TICKETS = [], MT_CURRENT = null;
function mtTicketStatusBadge(s) { const map = { open: ['warn', t('tickets.open')], in_progress: ['info', t('tickets.inProgress')], resolved: ['ok', t('tickets.resolved')], closed: ['neutral', t('tickets.closed')] }; const x = map[s] || ['neutral', s]; return badge(x[1], x[0]); }
function mtTicketPriorityBadge(p) { const map = { urgent: ['bad', t('tickets.urgent')], high: ['warn', t('tickets.high')], normal: ['neutral', t('tickets.normal')], low: ['neutral', t('tickets.low')] }; const x = map[p] || ['neutral', p]; return badge(x[1], x[0]); }
function mtTicketCategoryName(c) { return t('tickets.cat_' + c) || c; }
async function loadMerchantTickets() {
  $('#mtTicketStats').innerHTML = '<div class="skeleton" style="height:80px"></div>';
  try { const r = await api('/api/merchant/tickets'); MT_TICKETS = r.rows || []; const st = r.stats || {};
    $('#mtTicketStats').innerHTML = statCard(t('tickets.statTotal'), st.total || 0, t('tickets.title'), '🛟') + statCard(t('tickets.statOpen'), st.open || 0, t('tickets.open'), '📂') + statCard(t('tickets.statResolved'), st.resolved || 0, t('tickets.resolved'), '✅');
    $('#mtTicketBody').innerHTML = MT_TICKETS.map(x => `<tr data-mticket="${x.id}" style="cursor:pointer"><td class="mono ltr">${esc(x.ref)}</td><td class="name">${esc(x.subject)}</td><td>${mtTicketCategoryName(x.category)}</td><td>${mtTicketPriorityBadge(x.priority)}</td><td>${mtTicketStatusBadge(x.status)}</td><td class="mini">${fmtDateTime(x.last_message_at)}</td><td class="rowactions"><button class="btn xs ghost">${t('tickets.openFile')}</button></td></tr>`).join('') || `<tr><td colspan="7"><div class="empty"><div class="big">🛟</div>${t('tickets.none')}</div></td></tr>`;
    $$('#mtTicketBody tr[data-mticket]').forEach(tr => tr.onclick = () => openMerchantTicket(tr.dataset.mticket));
  } catch (e) { $('#mtTicketBody').innerHTML = '<tr><td colspan="7"><div class="alert bad">' + esc(e.message) + '</div></td></tr>'; }
}
async function openMerchantTicket(id) { try { MT_CURRENT = await api('/api/merchant/tickets/' + id); renderMerchantTicketDrawer(); drawer('mtTicketDrawer', true); } catch (e) { toast(e.message, 'bad'); } }
function renderMerchantTicketDrawer() {
  const x = MT_CURRENT.ticket; $('#mtTicketDTitle').textContent = x.ref + ' · ' + x.subject; $('#mtTicketDStatus').innerHTML = mtTicketStatusBadge(x.status);
  $('#mtTicketDMeta').innerHTML = mtTicketCategoryName(x.category) + ' ' + mtTicketPriorityBadge(x.priority) + `<span class="mini">${fmtDateTime(x.created_at)}</span>`;
  $('#mtTicketDThread').innerHTML = MT_CURRENT.messages.map(m => `<div class="thread-msg ${m.author_role}"><div class="who"><span>${m.author_role === 'provider' ? t('tickets.provider') : t('tickets.you')}</span><span>${esc(m.author_label || '')}</span><span class="when">${fmtDateTime(m.created_at)}</span></div><div class="body">${esc(m.body)}</div></div>`).join('') || `<div class="empty">${t('tickets.emptyThread')}</div>`;
  $('#mtTicketDReply').value = '';
}
async function createMerchantTicket() {
  const subject = $('#mtTicketSubject').value.trim(), body = $('#mtTicketDetails').value.trim();
  if (subject.length < 5 || body.length < 10) return toast(t('tickets.needFields'), 'bad');
  const btn = $('#mtTicketCreate'); btn.disabled = true;
  try { const r = await api('/api/merchant/tickets', { method: 'POST', body: { subject, body, category: $('#mtTicketCategory').value, priority: $('#mtTicketPriority').value } }); toast(t('tickets.created'), 'ok'); $('#ticketNewModal').classList.remove('show'); $('#mtTicketSubject').value = ''; $('#mtTicketDetails').value = ''; await loadMerchantTickets(); openMerchantTicket(r.ticket.id); } catch (e) { toast(e.message, 'bad'); } finally { btn.disabled = false; }
}
async function sendMerchantTicketReply() { const body = $('#mtTicketDReply').value.trim(); if (!body) return toast(t('tickets.needReply'), 'bad'); const btn = $('#mtTicketDSend'); btn.disabled = true; try { await api('/api/merchant/tickets/' + MT_CURRENT.ticket.id + '/messages', { method: 'POST', body: { body } }); $('#mtTicketDReply').value = ''; toast(t('tickets.replied'), 'ok'); await openMerchantTicket(MT_CURRENT.ticket.id); loadMerchantTickets(); } catch (e) { toast(e.message, 'bad'); } finally { btn.disabled = false; } }
async function closeMerchantTicket() { try { await api('/api/merchant/tickets/' + MT_CURRENT.ticket.id, { method: 'PATCH', body: { status: 'closed' } }); toast(t('tickets.closedMsg'), 'ok'); openMerchantTicket(MT_CURRENT.ticket.id); loadMerchantTickets(); } catch (e) { toast(e.message, 'bad'); } }
function bindTask46Merchant() {
  $('#mtNewTicketBtn').addEventListener('click', () => $('#ticketNewModal').classList.add('show'));
  $('#mtTicketCreate').addEventListener('click', createMerchantTicket);
  $$('#ticketNewModal [data-close]').forEach(b => b.addEventListener('click', () => $('#ticketNewModal').classList.remove('show')));
  $('#mtTicketDClose').addEventListener('click', () => drawer('mtTicketDrawer', false));
  $('#mtTicketDCloseFt').addEventListener('click', () => drawer('mtTicketDrawer', false));
  $('#mtTicketDSend').addEventListener('click', sendMerchantTicketReply);
  $('#mtTicketDCloseTicket').addEventListener('click', closeMerchantTicket);
}

/* ===== v49: عروض التاجر (إدارة داخلية) + فئة النشاط ===== */
let OFFERS = [], OFFER_STATS = {}, offerEditing = null, offersBound = false;
const BC = () => window.BasmaCategories;
function offerTypeLabel(type) { const x = (BC().TYPES || {})[type] || {}; return LANG === 'en' ? (x.en || type) : (x.ar || type); }
function offerStatusBadge(status) { const x = (BC().STATUS || {})[status] || BC().STATUS.active; return badge(LANG === 'en' ? x.en : x.ar, x.kind); }
function offerValueText(o) {
  if (o.type === 'percent') return esc(o.value) + '٪';
  if (o.type === 'fixed') return esc(o.value) + ' ' + t('offers.sar');
  return esc(o.value || offerTypeLabel(o.type));
}
function offerBranchName(id) { if (!id) return t('offers.allBranches'); const b = BRANCHES.find(x => x.id === id); return b ? b.name : t('offers.allBranches'); }
async function loadOffers() {
  if (!MERCHANT) return;
  $('#offerList').innerHTML = '<div class="skeleton" style="height:120px;grid-column:1/-1"></div>';
  try {
    const r = await api('/api/merchant/offers');
    OFFERS = r.rows || []; OFFER_STATS = r.stats || {};
    if (r.category !== undefined) { MERCHANT.category = r.category; MERCHANT.category_label = r.category_label; }
    $('#offerCatChip').innerHTML = MERCHANT.category ? `${BC().icon(MERCHANT.category)} ${esc(BC().label(MERCHANT.category, MERCHANT.category_label, LANG))}` : '';
    renderOfferStats(); renderOffers();
  } catch (e) { $('#offerList').innerHTML = `<div class="alert bad" style="grid-column:1/-1">${esc(e.message)}</div>`; }
}
function renderOfferStats() {
  const s = OFFER_STATS;
  $('#offerStats').innerHTML = statCard(t('offers.total'), s.total || 0, '', '🏷️') + statCard(t('offers.active'), s.active || 0, '', '✅') + statCard(t('offers.scheduled'), s.scheduled || 0, '', '🗓️') + statCard(t('offers.ended'), s.ended || 0, (s.paused ? t('offers.stPaused') + ': ' + num(s.paused) : ''), '⏳');
}
function renderOffers() {
  const f = $('#offerFilter').value;
  const rows = f ? OFFERS.filter(o => o.status === f) : OFFERS;
  if (!rows.length) { $('#offerList').innerHTML = `<div class="offer-empty"><div class="big">🏷️</div>${OFFERS.length ? t('offers.noneFiltered') : t('offers.none')}</div>`; return; }
  $('#offerList').innerHTML = rows.map(o => {
    const ty = (BC().TYPES || {})[o.type] || {};
    const days = (o.status === 'active' && o.days_left != null) ? `<span class="oc-days">⏳ ${t('offers.daysLeft', { n: num(o.days_left) })}</span>` : '';
    const flashBadge = o.flash_minutes != null ? `<span class="oc-flash">⚡ ${t('offers.flashBadge', { n: num(o.flash_minutes) })}</span>` : '';
    return `<div class="offer-card">
      <div class="oc-top"><span class="oc-type">${esc(ty.icon || '')} ${esc(offerTypeLabel(o.type))}</span>${offerStatusBadge(o.status)}${flashBadge}</div>
      <div class="oc-title">${esc(o.title)}</div>
      <div class="oc-value">${offerValueText(o)}</div>
      ${o.description ? `<div class="oc-desc">${esc(o.description)}</div>` : ''}
      <div class="oc-meta"><span>🗓️ ${fmtDate(o.start_date)} ← ${o.end_date ? fmtDate(o.end_date) : t('offers.openEnd')}</span><span>📍 ${esc(offerBranchName(o.branch_id))}</span>${days}</div>
      <div class="oc-actions">
        <button class="btn xs ghost" data-oedit="${o.id}">${t('offers.editBtn')}</button>
        <button class="btn xs ${o.active ? 'ghost' : ''}" data-otoggle="${o.id}" data-active="${o.active ? 1 : 0}">${o.active ? t('offers.pause') : t('offers.resume')}</button>
        <button class="btn xs ghost" data-odup="${o.id}">${t('offers.dup')}</button>
        <button class="btn xs danger" data-odel="${o.id}">${t('offers.delete')}</button>
      </div>
    </div>`;
  }).join('');
  $$('#offerList [data-oedit]').forEach(b => b.addEventListener('click', () => openOfferModal(b.dataset.oedit)));
  $$('#offerList [data-otoggle]').forEach(b => b.addEventListener('click', () => toggleOffer(b.dataset.otoggle, b.dataset.active === '1')));
  $$('#offerList [data-odup]').forEach(b => b.addEventListener('click', () => duplicateOffer(b.dataset.odup)));
  $$('#offerList [data-odel]').forEach(b => b.addEventListener('click', () => deleteOffer(b.dataset.odel)));
}
function offerValueLabel(type) {
  const k = { percent: 'offers.valuePercent', fixed: 'offers.valueFixed', bogo: 'offers.valueBogo', free: 'offers.valueFree', bundle: 'offers.valueBundle' }[type] || 'offers.value';
  return t(k);
}
function openOfferModal(id) {
  offerEditing = id || null;
  $('#offerModalTitle').textContent = id ? t('offers.edit') : t('offers.new');
  $('#ofType').innerHTML = Object.keys(BC().TYPES).map(k => `<option value="${k}">${esc((BC().TYPES[k].icon || '') + ' ' + (LANG === 'en' ? BC().TYPES[k].en : BC().TYPES[k].ar))}</option>`).join('');
  $('#ofBranch').innerHTML = `<option value="">${t('offers.allBranches')}</option>` + BRANCHES.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('');
  /* مقترحات الفئة */
  const sugg = BC().offers(MERCHANT.category);
  $('#offerSugg').innerHTML = sugg.map(s => `<button type="button" class="chip" data-skey="${s.key}"><span class="ci">${esc((BC().TYPES[s.type] || {}).icon || '')}</span>${esc(s.title)}</button>`).join('');
  $$('#offerSugg .chip').forEach(ch => ch.addEventListener('click', () => {
    const s = sugg.find(x => x.key === ch.dataset.skey); if (!s) return;
    $('#ofType').value = s.type; $('#ofTitle').value = s.title; $('#ofDesc').value = s.desc || ''; $('#ofValue').value = s.value || '';
    onOfferTypeChange(); updateOfferPreview();
  }));
  const today = new Date().toISOString().slice(0, 10);
  const plus30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  if (id) {
    const o = OFFERS.find(x => x.id === id); if (!o) return;
    $('#ofType').value = o.type; $('#ofTitle').value = o.title; $('#ofDesc').value = o.description || ''; $('#ofValue').value = o.value || '';
    $('#ofStart').value = o.start_date || today; $('#ofEnd').value = o.end_date || ''; $('#ofBranch').value = o.branch_id || ''; $('#ofActive').checked = !!o.active;
    $('#ofFlash').checked = o.flash_minutes != null; $('#ofFlashMinutes').value = o.flash_minutes || 30;
  } else {
    $('#ofType').value = 'percent'; $('#ofTitle').value = ''; $('#ofDesc').value = ''; $('#ofValue').value = '';
    $('#ofStart').value = today; $('#ofEnd').value = plus30; $('#ofBranch').value = ''; $('#ofActive').checked = true;
    $('#ofFlash').checked = false; $('#ofFlashMinutes').value = 30;
  }
  $('#ofFlashWrap').classList.toggle('hidden', !$('#ofFlash').checked);
  $('#ofError').innerHTML = ''; onOfferTypeChange(); updateOfferPreview(); modal('offerModal', true);
}
function onOfferTypeChange() {
  const type = $('#ofType').value, kind = (BC().TYPES[type] || {}).kind;
  $('#ofValueLabel').textContent = offerValueLabel(type);
  const v = $('#ofValue');
  if (kind === 'percent') { v.type = 'number'; v.min = '1'; v.max = '90'; v.placeholder = '10'; }
  else if (kind === 'fixed') { v.type = 'number'; v.min = '1'; v.max = '100000'; v.placeholder = '50'; }
  else { v.type = 'text'; v.removeAttribute('min'); v.removeAttribute('max'); v.placeholder = type === 'bogo' ? '1 + 1' : ''; }
}
function updateOfferPreview() {
  const type = $('#ofType').value, title = $('#ofTitle').value.trim() || t('offers.titleF').replace(' *', '');
  const val = $('#ofValue').value.trim();
  const ac = BC().accent(MERCHANT.category) || ['#0F3D30', '#1A6B54'];
  const valText = type === 'percent' ? (val ? val + '٪' : '—٪') : type === 'fixed' ? (val ? val + ' ' + t('offers.sar') : '—') : (val || offerTypeLabel(type));
  const start = $('#ofStart').value, end = $('#ofEnd').value;
  $('#ofPreview').innerHTML = `<div class="offer-preview" style="background:linear-gradient(135deg,${ac[0]},${ac[1]})">
    <span class="op-wm">${BC().icon(MERCHANT.category)}</span>
    <span class="op-badge">${esc((BC().TYPES[type] || {}).icon || '')} ${esc(offerTypeLabel(type))}</span>
    <div class="op-title">${esc(title)}</div>
    <div class="op-value">${esc(valText)}</div>
    ${$('#ofDesc').value.trim() ? `<div class="op-desc">${esc($('#ofDesc').value.trim())}</div>` : ''}
    ${$('#ofFlash').checked ? `<div class="op-flash">⚡ ${t('offers.flashBadge', { n: $('#ofFlashMinutes').value || 30 })}</div>` : ''}
    <div class="op-dates">🗓️ ${start || '—'} ← ${end || t('offers.openEnd')}</div>
  </div>`;
}
async function saveOffer() {
  const title = $('#ofTitle').value.trim();
  if (title.length < 2) { $('#ofError').innerHTML = `<div class="alert bad">${t('offers.needTitle')}</div>`; return; }
  const flashOn = $('#ofFlash').checked;
  const flashMin = flashOn ? Number($('#ofFlashMinutes').value) : null;
  if (flashOn && (!Number.isInteger(flashMin) || flashMin < 15 || flashMin > 60)) { $('#ofError').innerHTML = `<div class="alert bad">${t('offers.flashRange')}</div>`; return; }
  const body = { type: $('#ofType').value, title, description: $('#ofDesc').value.trim() || null, value: $('#ofValue').value.trim(), start_date: $('#ofStart').value || null, end_date: $('#ofEnd').value || null, branch_id: $('#ofBranch').value || null, active: $('#ofActive').checked, flash_minutes: flashMin };
  const btn = $('#ofSave'); btn.disabled = true; $('#ofError').innerHTML = '';
  try {
    if (offerEditing) await api('/api/merchant/offers/' + offerEditing, { method: 'PATCH', body });
    else await api('/api/merchant/offers', { method: 'POST', body });
    toast(offerEditing ? t('offers.updated') : t('offers.created'), 'ok'); modal('offerModal', false); await loadOffers();
  } catch (e) { $('#ofError').innerHTML = `<div class="alert bad">${esc(e.message)}</div>`; } finally { btn.disabled = false; }
}
async function toggleOffer(id, active) { try { await api('/api/merchant/offers/' + id, { method: 'PATCH', body: { active: !active } }); toast(t('offers.updated'), 'ok'); await loadOffers(); } catch (e) { toast(e.message, 'bad'); } }
async function duplicateOffer(id) {
  const o = OFFERS.find(x => x.id === id); if (!o) return;
  const title = (o.title + ' — ' + t('offers.copySuffix')).slice(0, 120);
  try { await api('/api/merchant/offers', { method: 'POST', body: { type: o.type, title, description: o.description, value: o.value, start_date: o.start_date, end_date: o.end_date, branch_id: o.branch_id, active: false } }); toast(t('offers.created'), 'ok'); await loadOffers(); } catch (e) { toast(e.message, 'bad'); }
}
async function deleteOffer(id) {
  const ok = await confirmDialog({ title: t('offers.delete'), body: t('offers.deleteConfirm'), okLabel: t('offers.delete'), danger: true });
  if (!ok.ok) return;
  try { await api('/api/merchant/offers/' + id, { method: 'DELETE' }); toast(t('offers.deleted'), 'ok'); await loadOffers(); } catch (e) { toast(e.message, 'bad'); }
}
function bindOffers() {
  if (offersBound) return; offersBound = true;
  $('#offerNew').addEventListener('click', () => openOfferModal());
  $('#offerRefresh').addEventListener('click', loadOffers);
  $('#offerFilter').addEventListener('change', renderOffers);
  $('#ofSave').addEventListener('click', saveOffer);
  $('#ofType').addEventListener('change', () => { onOfferTypeChange(); updateOfferPreview(); });
  $('#ofFlash').addEventListener('change', () => { $('#ofFlashWrap').classList.toggle('hidden', !$('#ofFlash').checked); updateOfferPreview(); });
  $('#ofFlashMinutes').addEventListener('input', updateOfferPreview);
  ['ofTitle', 'ofDesc', 'ofValue', 'ofStart', 'ofEnd'].forEach(id => $('#' + id).addEventListener('input', updateOfferPreview));
  $$('#offerModal [data-close]').forEach(b => b.addEventListener('click', () => modal('offerModal', false)));
}
/* ----- بطاقة فئة النشاط في صفحة البرنامج ----- */
let catBound = false;
function renderCategoryCard() {
  if (!MERCHANT) return;
  const sel = $('#catSelect');
  sel.innerHTML = `<option value="">${t('cat.none')}</option>` + BC().LIST.map(c => `<option value="${c.key}">${esc(c.icon + ' ' + (LANG === 'en' ? c.en : c.ar))}</option>`).join('');
  sel.value = MERCHANT.category || '';
  $('#catCustomLabel').value = MERCHANT.category_label || '';
  refreshCategoryUI();
  if (!catBound) {
    catBound = true;
    sel.addEventListener('change', refreshCategoryUI);
    $('#catSave').addEventListener('click', saveCategory);
  }
}
function refreshCategoryUI() {
  const k = $('#catSelect').value;
  $('#catCustomWrap').style.display = k === 'custom' ? '' : 'none';
  $('#catNow').innerHTML = `<span class="ci">${BC().icon(k)}</span> ${esc(BC().label(k, $('#catCustomLabel').value, LANG))}`;
  const c = BC().BY[k] || BC().BY.custom;
  $('#catRewardSugg').innerHTML = (c.rewards || []).map(r => `<button type="button" class="chip">${esc(r)}</button>`).join('');
  $$('#catRewardSugg .chip').forEach(ch => ch.addEventListener('click', () => { $('#pReward').value = ch.textContent; drawPreview(); }));
}
async function saveCategory() {
  const category = $('#catSelect').value || null;
  const category_label = category === 'custom' ? $('#catCustomLabel').value.trim() : null;
  try {
    const r = await api('/api/merchant/category', { method: 'PUT', body: { category, category_label } });
    MERCHANT.category = r.merchant.category; MERCHANT.category_label = r.merchant.category_label;
    toast(t('cat.saved'), 'ok'); refreshCategoryUI(); drawPreview();
  } catch (e) { toast(e.message, 'bad'); }
}
