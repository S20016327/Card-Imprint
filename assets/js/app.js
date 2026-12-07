'use strict';
/* تطبيق العميل المعزول — جوال + OTP، محفظة كروت عبر المتاجر. عربي افتراضيًا / إنجليزي بزر، أرقام لاتينية دائمًا */
let PHONE = null, EMAIL = null, CHANNEL = 'email', CARDS = [], CUR = null, WNAME = null, SCREEN = 'login';
let CARD_FACE = null; /* بطاقة الوجهين — تُهدم وتُركّب من جديد عند كل فتح كرت */
function show(s) { SCREEN = s; $$('.app-screen').forEach(x => x.classList.remove('active')); $('#screen-' + s).classList.add('active'); $('#appLogout').classList.toggle('hidden', s === 'login'); window.scrollTo(0, 0); if (window.__syncDock) window.__syncDock(); }
function onLangChange() { if (SCREEN === 'wallet') renderWallet(WNAME); else if (SCREEN === 'card' && CUR) renderCard(CUR); }
/* ===== v61: تفاعلات الشريط السفلي وسطر التنبيهات ===== */
window.__syncDock = function(){ syncDock(); };
function syncDock() {
  const map = { wallet: 'wallet', card: 'wallet', offers: 'offers' };
  document.querySelectorAll('#appDock .ad-item[data-go]').forEach(b => {
    b.classList.toggle('active', map[SCREEN] === b.getAttribute('data-go'));
  });
  $('#appDock').classList.toggle('hidden', SCREEN === 'login');
}
$('#appDock').addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b) return;
  const go = b.getAttribute('data-go');
  if (go === 'wallet') {
    if (SCREEN === 'card' || SCREEN !== 'wallet') { renderWallet(WNAME); show('wallet'); }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } else if (go === 'offers') {
    if (SCREEN !== 'wallet') { renderWallet(WNAME); show('wallet'); }
    requestAnimationFrame(() => {
      const tgt = $('#offersSection') || document.querySelector('[data-offers]') || $('#walletList');
      if (tgt) tgt.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  syncDock();
});
function bindWalletChrome() {
  const pt = $('#pushToggle'), pl = $('#pushCard');
  if (pt && pl && !pt.__b) { pt.__b = 1; pt.addEventListener('click', () => { const open = pl.classList.toggle('open'); pt.setAttribute('aria-expanded', open ? 'true' : 'false'); }); }
  /* دخول من رابط الكرت: نُظهر «خروج» فقط عند وجود جلسة */
  const lg = $('#appLogout'); if (lg) lg.classList.toggle('hidden', SCREEN === 'login');
}
async function boot() {
  applyLang(); bindLang(); if (window.BasmaWallet) BasmaWallet.registerSW();
  bindWalletChrome();
  const qs = new URLSearchParams(location.search);
  if (qs.get('magic') && qs.get('email')) {
    try { await api('/api/customer/magic/verify', { method: 'POST', body: { token: qs.get('magic'), email: qs.get('email') } }); history.replaceState(null, '', '/app.html'); const r = await api('/api/customer/me'); CARDS = r.cards; WNAME = r.name; renderWallet(r.name); show('wallet'); toast(t('a.welcomeToast'), 'ok'); return; }
    catch (e) { toast(e.message, 'bad'); }
  }
  try { const r = await api('/api/customer/me'); CARDS = r.cards; WNAME = r.name; renderWallet(r.name); show('wallet'); if (window.BasmaPush) BasmaPush.refresh(); } catch { show('login'); }
}
$('#phoneForm').addEventListener('submit', async e => {
  e.preventDefault(); $('#phoneAlert').innerHTML = ''; $('#phoneBtn').disabled = true;
  try { const r = await api('/api/customer/otp/request', { method: 'POST', body: { phone: $('#phone').value } }); PHONE = $('#phone').value; CHANNEL = 'phone'; $('#otpPhone').textContent = PHONE; $('#phoneForm').classList.add('hidden'); $('#emailForm').classList.add('hidden'); $('#otpForm').classList.remove('hidden'); if (r.dev_code) { $('#devHint').classList.remove('hidden'); $('#devHint').innerHTML = t('a.devCode') + ' <b>' + r.dev_code + '</b>'; } $$('.otp')[0].focus(); }
  catch (err) { $('#phoneAlert').innerHTML = '<div class="alert bad">' + esc(err.message) + '</div>'; }
  $('#phoneBtn').disabled = false;
});
function setChannel(ch) {
  CHANNEL = ch;
  $('#emailForm').classList.toggle('hidden', ch !== 'email');
  $('#phoneForm').classList.toggle('hidden', ch !== 'phone');
  $('#otpForm').classList.add('hidden');
  $('#chanEmail').style.background = ch === 'email' ? '#135643' : 'none';
  $('#chanEmail').style.color = ch === 'email' ? '#fff' : '#6B7C86';
  $('#chanPhone').style.background = ch === 'phone' ? '#135643' : 'none';
  $('#chanPhone').style.color = ch === 'phone' ? '#fff' : '#6B7C86';
}
$('#chanEmail').addEventListener('click', () => setChannel('email'));
$('#chanPhone').addEventListener('click', () => setChannel('phone'));
$('#emailForm').addEventListener('submit', async e => {
  e.preventDefault(); $('#phoneAlert').innerHTML = ''; $('#emailCodeBtn').disabled = true;
  try { const r = await api('/api/customer/otp/request', { method: 'POST', body: { email: $('#email').value.trim() } }); EMAIL = $('#email').value.trim(); CHANNEL = 'email'; $('#otpPhone').textContent = EMAIL; $('#emailForm').classList.add('hidden'); $('#otpForm').classList.remove('hidden'); if (r.dev_code) { $('#devHint').classList.remove('hidden'); $('#devHint').innerHTML = t('a.devCode') + ' <b>' + r.dev_code + '</b>'; } $$('.otp')[0].focus(); }
  catch (err) { $('#phoneAlert').innerHTML = '<div class="alert bad">' + esc(err.message) + '</div>'; }
  $('#emailCodeBtn').disabled = false;
});
$('#emailMagicBtn').addEventListener('click', async () => {
  const email = $('#email').value.trim(); if (!email) { $('#phoneAlert').innerHTML = '<div class="alert bad">' + t('a.enterEmail') + '</div>'; return; }
  $('#emailMagicBtn').disabled = true;
  try { const r = await api('/api/customer/magic/request', { method: 'POST', body: { email } }); if (r.dev_link) { $('#magicHint').classList.remove('hidden'); $('#magicHint').innerHTML = t('a.devLink') + ' <a href="' + esc(r.dev_link) + '" style="color:var(--green,#135643);font-weight:700;word-break:break-all">' + t('a.openLink') + '</a>'; } else { toast(t('a.magicSent'), 'ok'); } }
  catch (err) { $('#phoneAlert').innerHTML = '<div class="alert bad">' + esc(err.message) + '</div>'; }
  $('#emailMagicBtn').disabled = false;
});
$$('.otp').forEach((inp, i, arr) => {
  inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 1); if (inp.value && arr[i + 1]) arr[i + 1].focus(); });
  inp.addEventListener('keydown', e => { if (e.key === 'Backspace' && !inp.value && arr[i - 1]) arr[i - 1].focus(); });
  inp.addEventListener('paste', e => { const d = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6); if (d.length) { e.preventDefault(); d.split('').forEach((ch, j) => { if (arr[j]) arr[j].value = ch; }); arr[Math.min(d.length, 5)].focus(); } });
});
$('#otpForm').addEventListener('submit', async e => {
  e.preventDefault(); const code = $$('.otp').map(x => x.value).join(''); $('#otpAlert').innerHTML = '';
  if (code.length < 6) { $('#otpAlert').innerHTML = '<div class="alert bad">' + t('a.sixDigits') + '</div>'; return; }
  $('#otpBtn').disabled = true;
  try { await api('/api/customer/otp/verify', { method: 'POST', body: CHANNEL === 'email' ? { email: EMAIL, code } : { phone: PHONE, code } }); const r = await api('/api/customer/me'); CARDS = r.cards; WNAME = r.name; renderWallet(r.name); show('wallet'); toast(t('a.welcomeToast'), 'ok'); if (window.BasmaPush) BasmaPush.refresh(); }
  catch (err) { $('#otpAlert').innerHTML = '<div class="alert bad">' + esc(err.message) + '</div>'; }
  $('#otpBtn').disabled = false;
});
$('#resendBtn').addEventListener('click', async () => { try { const r = await api('/api/customer/otp/request', { method: 'POST', body: CHANNEL === 'email' ? { email: EMAIL } : { phone: PHONE } }); if (r.dev_code) { $('#devHint').classList.remove('hidden'); $('#devHint').innerHTML = t('a.devCode') + ' <b>' + r.dev_code + '</b>'; } toast(t('a.newCodeSent'), 'ok'); } catch (err) { toast(err.message, 'bad'); } });
function resetLogin() { $('#otpForm').classList.add('hidden'); $('#devHint').classList.add('hidden'); $('#magicHint').classList.add('hidden'); $('#phoneAlert').innerHTML = ''; $('#otpAlert').innerHTML = ''; $$('.otp').forEach(x => x.value = ''); $('#phone').value = ''; $('#email').value = ''; PHONE = null; EMAIL = null; setChannel('email'); }
$('#changePhone').addEventListener('click', resetLogin);
$('#appLogout').addEventListener('click', async () => { await api('/api/customer/logout', { method: 'POST', body: {} }); resetLogin(); show('login'); });
$('#cardBack').addEventListener('click', () => { renderWallet(WNAME); show('wallet'); if (window.BasmaPush) BasmaPush.refresh(); });
function renderWallet(name) {
  WNAME = name;
  /* ===== الترحيب بصاحب المحفظة: اسمه هو البطل، ثم متاجره وعدد كروته ===== */
  {
    const nm = String(name || '').trim();
    const first = nm.split(/\s+/)[0] || '';
    const shops = [...new Set((CARDS || []).map(c => c.merchant_name).filter(Boolean))];
    const greetEl = $('#wGreet');
    if (greetEl) {
      greetEl.innerHTML = nm
        ? `أهلًا <span class="g-name">${esc(first)}</span> <span class="g-wave" aria-hidden="true">👋</span>`
        : `${t('a.hi')} <span class="g-wave" aria-hidden="true">👋</span>`;
      if (nm) greetEl.setAttribute('title', nm);
    }
    const subEl = document.querySelector('.wallet-greet p');
    if (subEl) {
      const n = (CARDS || []).length;
      if (!nm) subEl.textContent = 'محفظتك جاهزة — أول كرت يصلك من متجر تتعامل معه.';
      else if (!n) subEl.textContent = `محفظتك جاهزة يا ${first} — أول كرت يصلك من متجر تتعامل معه.`;
      else if (n === 1) subEl.textContent = `كرتك جاهزة عند ${shops[0]} — بالتوفيق يا ${first}.`;
      else if (n === 2) subEl.textContent = `لديك كرتان يا ${first}: ${shops.slice(0,2).join(' و')}.`;
      else subEl.textContent = `لديك ${n} كروت يا ${first} — أحدثها من ${shops[0]}.`;
    }
    /* اسم صاحب المحفظة في عنوان التبويب فقط عند وجود اسم */
    try { document.title = nm ? `محفظة ${first} · بصمة إبداع` : 'محفظة بصمة إبداع'; } catch (e) {}
    /* مفتاح اللغة لا يُترجم الاسم */
    document.querySelectorAll('.wallet-greet [data-i18n]').forEach(x => { if (nm) x.removeAttribute('data-i18n'); });
  }
  if (!CARDS.length) {
    $('#walletList').innerHTML = '<div class="empty-wallet">'
      + '<div class="ecard" aria-hidden="true"></div>'
      + '<div class="et">لا توجد كروت بعد</div>'
      + '<div class="es">اطلب رابط كرتك من متجرك المفضّل — يصل الكرت إلى محفظة جوالك في ثوانٍ.<br>أو جرّب كرتك الآن لتشوف شكله بعلامتك.</div>'
      + '<a class="ecta" href="/try">✨ جرّب كرتك الآن</a>'
      + '</div>';
    return;
  }
  $('#walletList').innerHTML = CARDS.map(c => { const req = c.stamps_required || 8, cnt = Math.min(c.stamps_count || 0, req), pct = Math.round(cnt / req * 100); return '<button class="wcard" data-id="' + c.card_id + '"><div class="m">' + esc(c.merchant_name) + '</div><div class="sub">' + esc(c.branch_name || '') + (c.branch_city ? ' · ' + esc(c.branch_city) : '') + '</div><div class="row"><span class="cnt mono">' + cnt + '/' + req + '</span><div class="pbar"><i style="width:' + pct + '%"></i></div>' + tierBadge(c.tier) + '</div><div class="reward">' + esc(c.reward_text || '') + '</div></button>'; }).join('');
  $$('#walletList .wcard').forEach(b => b.addEventListener('click', () => openCard(b.dataset.id)));
}
async function openCard(id) { try { const r = await api('/api/customer/card/' + id); CUR = r; renderCard(r); show('card'); } catch (err) { toast(err.message, 'bad'); } }
function renderCard(r) {
  const c = r.card, req = c.stamps_required || 8, cnt = c.stamps_count || 0;
  const sIcon = (window.BasmaCategories && window.BasmaCategories.icon(r.category)) || '☕';
  const invited = c.customer_status === 'invited';
  const tl = (r.timeline || []).map(x => '<li><span class="ic">' + (x.kind === 'stamp' ? sIcon : '🎁') + '</span><span>' + (x.kind === 'stamp' ? t('a.visitStamp') : t('a.redeem') + ' ' + esc(x.text || '')) + '</span><span class="at">' + rel(x.at) + '</span></li>').join('') || '<li class="muted">' + t('a.noActivity') + '</li>';
  const streak = Number(c.streak_weeks || 0);
  const streakHtml = streak > 0 ? '<div class="app-panel" style="margin-top:14px;background:linear-gradient(120deg,#FFF6E5,#F7ECD6);border:1px solid #E6DCC6"><div style="display:flex;align-items:center;gap:12px"><div style="font-size:30px">🔥</div><div style="flex:1"><div style="font-weight:800;color:var(--green,#135643)">' + t('a.streak') + ' · <span class="mono">' + streak + '</span> ' + t('a.week') + '</div><div class="small muted">' + t('a.streakWeeks', { n: streak }) + ' · ' + t('a.longest') + ': <span class="mono">' + Number(c.longest_streak || 0) + '</span></div></div></div><div class="small" style="margin-top:8px;color:#8A6D1F">' + t('a.keepStreak') + '</div></div>' : '';
  const surpriseHtml = c.surprise_text ? '<div class="app-panel" style="margin-top:14px;background:linear-gradient(120deg,#135643,#1A6B54);color:#fff"><div style="display:flex;align-items:center;gap:12px"><div style="font-size:30px">🎁</div><div style="flex:1"><div style="font-weight:800">' + t('a.surprise') + '</div><div class="small" style="opacity:.92">' + esc(c.surprise_text) + '</div></div></div></div>' : '';
  const bg = r.birthday_gift; let giftHtml = '';
  if (bg && (bg.gift_type === 'stamps' || bg.status === 'applied')) {
    giftHtml = '<div class="app-panel" style="margin-top:14px;background:linear-gradient(120deg,#FFF6E5,#F7ECD6);border:1px solid #E6DCC6"><div style="display:flex;align-items:center;gap:12px"><div style="font-size:30px">🎂</div><div style="flex:1"><div style="font-weight:800;color:var(--green,#135643)">' + t('a.birthdayGift') + '</div><div class="small muted">' + esc(bg.gift_label || '') + ' · ' + t('a.giftStampsApplied') + '</div></div></div></div>';
  } else if (bg && bg.code) {
    giftHtml = '<div class="app-panel" style="margin-top:14px;background:linear-gradient(120deg,#135643,#1A6B54);color:#fff"><div style="font-weight:800;margin-bottom:6px">🎂 ' + t('a.birthdayGift') + '</div><div class="small" style="opacity:.92">' + esc(bg.gift_label || '') + '</div><div style="margin:10px 0;padding:10px;background:rgba(255,255,255,.15);border-radius:8px;text-align:center"><div class="small" style="opacity:.8">' + t('a.giftCode') + '</div><div class="mono" style="font-size:22px;font-weight:800;letter-spacing:2px">' + esc(bg.code) + '</div></div><div class="small" style="opacity:.9">' + t('a.giftShow') + (bg.expires_at ? ' · ' + t('a.giftValidUntil') + ' ' + String(bg.expires_at).slice(0, 10) : '') + '</div></div>';
  }
  $('#cardDetail').innerHTML = '<div id="cardFace"></div>'
    + streakHtml + surpriseHtml + giftHtml
    + (r.branch ? '<div style="margin-top:14px">' + BasmaGeo.staticCard({ name: r.branch.name, city: r.branch.city, address: r.branch.address, lat: r.branch.lat, lng: r.branch.lng, askDistance: true }) + '</div>' : '')
    + '<div id="cWallet"></div>'
    + '<div id="cOffers"></div>'
    + '<div id="cGrowth"></div>'
    + (invited ? '<div class="app-panel" style="text-align:center"><p class="muted small">' + t('a.activateHint') + '</p><button class="btn block" id="cActivate">' + t('a.activate') + '</button></div>' : '<div class="alert ok" style="margin-top:14px">' + t('a.cardActive') + '</div>')
    + '<div class="app-panel"><div style="font-size:13px;font-weight:700;color:var(--muted);margin-bottom:10px">' + t('a.privacy') + '</div><div class="field" style="margin-bottom:12px"><label style="font-size:13px">' + t('a.birthday') + '</label><input type="date" id="cBirthday" dir="ltr" value="' + esc(String(c.birthday || '').slice(0, 10)) + '" max="' + new Date().toISOString().slice(0, 10) + '"><span class="hint">' + t('a.birthdayHint') + '</span></div><label class="check" style="margin-bottom:10px"><input type="checkbox" id="cLoc" ' + (c.location_consent ? 'checked' : '') + '><span>' + t('a.locConsent') + '</span></label><label class="check" style="margin-bottom:12px"><input type="checkbox" id="cContact" ' + (c.contact_consent ? 'checked' : '') + '><span>' + t('a.contactConsent') + '</span></label><label class="check" style="margin-bottom:12px"><input type="checkbox" id="cPersonalized" ' + (r.offers_personalized !== false ? 'checked' : '') + '><span>' + t('off.personalized') + '</span></label><span class="hint" style="display:block;margin-bottom:12px">' + t('off.personalizedHint') + '</span><button class="btn ghost sm" id="cConsent">' + t('a.savePrefs') + '</button></div>'
    + '<div class="app-panel"><div style="font-size:13px;font-weight:700;color:var(--muted);margin-bottom:6px">' + t('a.activity') + '</div><ul class="timeline">' + tl + '</ul></div>';
  /* الوجه: صورة التاجر أولًا (أو الافتراضي الفاخر) + شعار كعلامة مائية؛ الظهر: الأختام. الطابع الزمني يكسر الكاش على كل الأجهزة. */
  if (CARD_FACE) { CARD_FACE.destroy(); CARD_FACE = null; }
  CARD_FACE = BasmaCardFace.mount($('#cardFace'), { merchant: c.merchant_name, customer: c.first_name, tier: c.tier, branch: (r.branch && r.branch.name) || '', code: c.card_id, count: cnt, required: req, reward: c.reward_text || '', art: r.card_image_url || '', artVersion: r.card_image_updated_at || '', category: r.category || '' });
  $('#cActivate')?.addEventListener('click', async () => { try { await api('/api/customer/card/' + c.card_id + '/activate', { method: 'POST', body: {} }); toast(t('a.activated'), 'ok'); openCard(c.card_id); } catch (err) { toast(err.message, 'bad'); } });
  BasmaWallet.render($('#cWallet'), { cardCode: c.card_id, googleEnabled: !!(r.wallet && r.wallet.google_enabled), walletApi: '/api/customer/wallet/google/' + c.card_id, samsungEnabled: !!(r.wallet && r.wallet.samsung_enabled), samsungApi: '/api/customer/wallet/samsung/' + c.card_id });
  renderCustomerGrowth(c, r.viral_features || {});
  /* v51: عروض المتجر + المقترح حسب الذوق + الخاطف الحيّ */
  if (window.BasmaOffers) BasmaOffers.render($('#cOffers'), { offers: r.offers, recommended_offer: r.recommended_offer, flash_offers: r.flash_offers, category: r.category });
  $('#cConsent').addEventListener('click', async () => { try { await api('/api/customer/card/' + c.card_id + '/consent', { method: 'POST', body: { location_consent: $('#cLoc').checked, contact_consent: $('#cContact').checked, birthday: $('#cBirthday').value || null, offers_personalized: $('#cPersonalized') ? $('#cPersonalized').checked : true } }); toast(t('a.prefsSaved'), 'ok'); openCard(c.card_id); } catch (err) { toast(err.message, 'bad'); } });
  maybeCircleEnter('/api/customer/card/' + c.card_id + '/circle/enter', c, r.branch);
}
/* الدفعة 1: إشارة «دخول الدائرة» — فحص قرب لمرة واحدة بموافقة صريحة. لا تُرسل الإحداثيات لأي جهة. */
function maybeCircleEnter(url, card, branch) {
  try {
    if (!card.location_consent || !branch || branch.lat == null || branch.lng == null) return;
    if (!navigator.geolocation) return;
    const key = 'basma_circle_' + card.card_id; const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last < 6 * 3600000) return; /* مرة كل 6 ساعات كحد أقصى على الجهاز */
    navigator.geolocation.getCurrentPosition(async pos => {
      const d = BasmaGeo.distanceM(pos.coords.latitude, pos.coords.longitude, branch.lat, branch.lng);
      const radius = Number(branch.radius_m || 120);
      if (d <= radius) {
        sessionStorage.setItem(key, String(Date.now()));
        try { const r = await api(url, { method: 'POST', body: { branch_id: branch.id } }); if (r && r.logged) { toast(t('a.circleNear').replace('☕', (window.BasmaCategories && CUR && window.BasmaCategories.icon(CUR.category)) || '☕'), 'ok'); if (r.flash_offers && r.flash_offers.length && window.BasmaOffers && $('#cOffers')) { BasmaOffers.render($('#cOffers'), { offers: (CUR && CUR.offers) || [], recommended_offer: CUR && CUR.recommended_offer, flash_offers: r.flash_offers, category: CUR && CUR.category }); toast(t('off.flashNear'), 'ok'); } } } catch {}
      }
    }, () => {}, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
  } catch {}
}
/* ----- الدفعة 2: النمو الفيروسي (تطبيق العميل) ----- */
function cgShare(url, msg) { return 'https://wa.me/?text=' + encodeURIComponent(msg + '\n' + url); }
function cgLinkBox(url, msg) {
  return '<div class="copybox" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px"><code dir="ltr" style="flex:1;word-break:break-all;font-size:12px">' + esc(url) + '</code>'
    + '<button class="btn xs ghost" data-cgcopy="' + esc(url) + '">' + t('cg.giftCopy') + '</button>'
    + '<a class="btn xs" style="text-decoration:none" target="_blank" rel="noopener" href="' + esc(cgShare(url, msg)) + '">' + t('cg.giftShare') + '</a></div>';
}
function renderCustomerGrowth(c, viral) {
  const el = $('#cGrowth'); if (!el) return;
  const any = viral.gift_stamps || viral.group_challenges || viral.referrals || viral.rewards_market;
  if (!any) { el.innerHTML = ''; return; }
  const active = c.customer_status !== 'invited';
  let html = '<div class="app-panel" style="margin-top:16px"><div style="font-size:14px;font-weight:800;color:var(--green,#135643);margin-bottom:12px">🚀 ' + t('cg.growth') + '</div>';
  if (viral.gift_stamps) html += '<div id="cgGift" class="cgblock"></div>';
  if (viral.referrals) html += '<div id="cgRef" class="cgblock"></div>';
  if (viral.group_challenges) html += '<div id="cgCh" class="cgblock"></div>';
  if (viral.rewards_market) html += '<div id="cgRw" class="cgblock"></div>';
  html += '</div>';
  el.innerHTML = html;
  if (viral.gift_stamps) cgGift(c, active);
  if (viral.referrals) cgRef(c, active);
  if (viral.group_challenges) cgCh(c, active);
  if (viral.rewards_market) cgRw(c, active);
  $$('#cGrowth [data-cgcopy]').forEach(b => b.addEventListener('click', () => copyText(b.dataset.cgcopy)));
}
function cgBlockTitle(icon, title, sub) { return '<div style="border-top:1px solid var(--line,#E6DCC6);padding-top:12px;margin-top:12px"><div style="font-weight:700;font-size:13px">' + icon + ' ' + title + '</div><div class="small muted" style="margin:4px 0 8px">' + sub + '</div>'; }
/* --- إهداء --- */
function cgGift(c, active) {
  const el = $('#cgGift');
  el.innerHTML = cgBlockTitle('🎁', t('cg.gift'), t('cg.giftSub'))
    + (active ? '<div class="field"><label class="small">' + t('cg.giftName') + '</label><input id="cgGiftName" placeholder="' + t('cg.giftNamePh') + '"></div><button class="btn sm block" id="cgGiftBtn">' + t('cg.giftBtn') + '</button><div id="cgGiftOut" style="margin-top:8px"></div>' : '<div class="small muted">' + t('cg.joinFirst') + '</div>')
    + '</div>';
  if (!active) return;
  $('#cgGiftBtn').addEventListener('click', async () => {
    const out = $('#cgGiftOut'); out.innerHTML = '';
    try {
      const r = await api('/api/customer/card/' + c.card_id + '/gift', { method: 'POST', body: { to_name: $('#cgGiftName').value } });
      const msg = t('cg.giftMsg', { m: c.merchant_name });
      out.innerHTML = '<div class="alert ok">' + t('cg.giftCreated') + '</div>' + cgLinkBox(r.gift_url, msg) + '<div class="small muted" style="margin-top:6px">' + t('cg.giftBalance', { n: r.balance }) + '</div>';
      $$('#cgGiftOut [data-cgcopy]').forEach(b => b.addEventListener('click', () => copyText(b.dataset.cgcopy)));
      c.stamps_count = r.balance;
    } catch (e) { out.innerHTML = '<div class="alert bad">' + esc(e.message) + '</div>'; }
  });
}
/* --- إحالة --- */
async function cgRef(c, active) {
  const el = $('#cgRef');
  el.innerHTML = cgBlockTitle('🤝', t('cg.referral'), t('cg.referralSub')) + '<div id="cgRefOut"><div class="skeleton" style="height:40px"></div></div></div>';
  if (!active) { $('#cgRefOut').innerHTML = '<div class="small muted">' + t('cg.joinFirst') + '</div>'; return; }
  try {
    const r = await api('/api/customer/card/' + c.card_id + '/referral');
    const msg = t('cg.refMsg', { m: c.merchant_name });
    const st = r.stats || {};
    $('#cgRefOut').innerHTML = '<div class="small muted" style="margin-bottom:4px">' + t('cg.refYourLink') + '</div>' + cgLinkBox(r.referral_url, msg)
      + '<div style="display:flex;gap:14px;margin-top:8px" class="small"><span>' + t('cg.refInvited') + ': <b class="mono">' + num(st.invited) + '</b></span><span>' + t('cg.refJoined') + ': <b class="mono">' + num(st.joined) + '</b></span><span>' + t('cg.refRewarded') + ': <b class="mono">' + num(st.rewarded) + '</b></span></div>';
    $$('#cgRefOut [data-cgcopy]').forEach(b => b.addEventListener('click', () => copyText(b.dataset.cgcopy)));
  } catch (e) { $('#cgRefOut').innerHTML = '<div class="alert bad">' + esc(e.message) + '</div>'; }
}
/* --- تحديات --- */
async function cgCh(c, active) {
  const el = $('#cgCh');
  el.innerHTML = cgBlockTitle('🏆', t('cg.challenges'), t('cg.challengesSub')) + '<div id="cgChOut"><div class="skeleton" style="height:40px"></div></div></div>';
  try {
    const r = await api('/api/customer/card/' + c.card_id + '/challenges');
    const rows = r.rows || [];
    if (!rows.length) { $('#cgChOut').innerHTML = '<div class="small muted">' + t('cg.chNone') + '</div>'; return; }
    $('#cgChOut').innerHTML = rows.map(ch => {
      const pct = ch.goal ? Math.min(100, Math.round((ch.progress || 0) / ch.goal * 100)) : 0;
      return '<div style="border:1px solid var(--line,#E6DCC6);border-radius:10px;padding:10px;margin-bottom:8px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b style="font-size:13px">' + esc(ch.name) + '</b>'
        + (ch.joined ? '<span class="badge ok"><span class="dot"></span>' + t('cg.chJoined') + '</span>' : (active ? '<button class="btn xs" data-cgjoin="' + ch.id + '">' + t('cg.chJoin') + '</button>' : '')) + '</div>'
        + '<div class="small muted" style="margin:4px 0">' + esc(ch.reward_text || '') + '</div>'
        + '<div class="small mono">' + t('cg.chProgress', { p: num(ch.progress || 0), g: num(ch.goal) }) + ' · ' + num(ch.members || 0) + ' ' + t('cg.chMembers') + '</div>'
        + '<div class="pbar" style="height:7px;background:var(--line,#E6DCC6);border-radius:6px;overflow:hidden;margin-top:5px"><i style="display:block;height:100%;width:' + pct + '%;background:var(--gold,#DAAD53)"></i></div></div>';
    }).join('');
    $$('#cgChOut [data-cgjoin]').forEach(b => b.addEventListener('click', async () => {
      try { await api('/api/customer/card/' + c.card_id + '/challenges/' + b.dataset.cgjoin + '/join', { method: 'POST', body: {} }); toast(t('cg.chJoined'), 'ok'); cgCh(c, active); } catch (e) { toast(e.message, 'bad'); }
    }));
  } catch (e) { $('#cgChOut').innerHTML = '<div class="alert bad">' + esc(e.message) + '</div>'; }
}
/* --- سوق المكافآت --- */
async function cgRw(c, active) {
  const el = $('#cgRw');
  el.innerHTML = cgBlockTitle('🛍️', t('cg.rewards'), t('cg.rewardsSub')) + '<div id="cgRwOut"><div class="skeleton" style="height:40px"></div></div></div>';
  try {
    const r = await api('/api/customer/card/' + c.card_id + '/rewards');
    const bal = r.balance || 0; const rows = r.rows || [];
    let head = '<div class="small" style="margin-bottom:8px;font-weight:700">' + t('cg.balance', { n: num(bal) }) + '</div>';
    if (!rows.length) { $('#cgRwOut').innerHTML = head + '<div class="small muted">' + t('cg.rewardsNone') + '</div>'; return; }
    $('#cgRwOut').innerHTML = head + '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px">' + rows.map(it => {
      const can = active && bal >= it.cost;
      return '<div style="border:1px solid var(--line,#E6DCC6);border-radius:10px;padding:10px;text-align:center"><div style="font-size:26px">' + esc(it.icon || '🎁') + '</div><div style="font-weight:700;font-size:12.5px;margin:4px 0">' + esc(it.name) + '</div><div class="small muted mono">' + t('cg.cost', { n: num(it.cost) }) + '</div>'
        + '<button class="btn xs block" style="margin-top:8px" ' + (can ? '' : 'disabled') + ' data-cgredeem="' + it.id + '">' + (can ? t('cg.redeem') : t('cg.notEnough')) + '</button></div>';
    }).join('') + '</div><div id="cgRwResult" style="margin-top:8px"></div>';
    $$('#cgRwOut [data-cgredeem]').forEach(b => b.addEventListener('click', async () => {
      try {
        const rr = await api('/api/customer/card/' + c.card_id + '/rewards/' + b.dataset.cgredeem + '/redeem', { method: 'POST', body: {} });
        $('#cgRwResult').innerHTML = '<div class="alert ok">' + t('cg.redeemed') + ' — ' + esc(rr.reward_name) + '</div><div class="copybox" style="text-align:center"><div class="small muted">' + t('cg.redeemCode') + '</div><code dir="ltr" style="font-size:18px;font-weight:800">' + esc(rr.redemption.code) + '</code><div class="small muted">' + t('cg.redeemShow') + '</div></div>';
        c.stamps_count = rr.balance; cgRw(c, active);
      } catch (e) { toast(e.message, 'bad'); }
    }));
  } catch (e) { $('#cgRwOut').innerHTML = '<div class="alert bad">' + esc(e.message) + '</div>'; }
}

boot();
