'use strict';
/* تطبيق العميل المعزول — جوال + OTP، محفظة كروت عبر المتاجر. عربي افتراضيًا / إنجليزي بزر، أرقام لاتينية دائمًا */
let PHONE = null, EMAIL = null, CHANNEL = 'email', CARDS = [], CUR = null, WNAME = null, SCREEN = 'login';
function show(s) { SCREEN = s; $$('.app-screen').forEach(x => x.classList.remove('active')); $('#screen-' + s).classList.add('active'); $('#appLogout').classList.toggle('hidden', s === 'login'); window.scrollTo(0, 0); }
function onLangChange() { if (SCREEN === 'wallet') renderWallet(WNAME); else if (SCREEN === 'card' && CUR) renderCard(CUR); }
async function boot() {
  applyLang(); bindLang(); if (window.BasmaWallet) BasmaWallet.registerSW();
  const qs = new URLSearchParams(location.search);
  if (qs.get('magic') && qs.get('email')) {
    try { await api('/api/customer/magic/verify', { method: 'POST', body: { token: qs.get('magic'), email: qs.get('email') } }); history.replaceState(null, '', '/app.html'); const r = await api('/api/customer/me'); CARDS = r.cards; WNAME = r.name; renderWallet(r.name); show('wallet'); toast(t('a.welcomeToast'), 'ok'); return; }
    catch (e) { toast(e.message, 'bad'); }
  }
  try { const r = await api('/api/customer/me'); CARDS = r.cards; WNAME = r.name; renderWallet(r.name); show('wallet'); } catch { show('login'); }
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
  try { await api('/api/customer/otp/verify', { method: 'POST', body: CHANNEL === 'email' ? { email: EMAIL, code } : { phone: PHONE, code } }); const r = await api('/api/customer/me'); CARDS = r.cards; WNAME = r.name; renderWallet(r.name); show('wallet'); toast(t('a.welcomeToast'), 'ok'); }
  catch (err) { $('#otpAlert').innerHTML = '<div class="alert bad">' + esc(err.message) + '</div>'; }
  $('#otpBtn').disabled = false;
});
$('#resendBtn').addEventListener('click', async () => { try { const r = await api('/api/customer/otp/request', { method: 'POST', body: CHANNEL === 'email' ? { email: EMAIL } : { phone: PHONE } }); if (r.dev_code) { $('#devHint').classList.remove('hidden'); $('#devHint').innerHTML = t('a.devCode') + ' <b>' + r.dev_code + '</b>'; } toast(t('a.newCodeSent'), 'ok'); } catch (err) { toast(err.message, 'bad'); } });
function resetLogin() { $('#otpForm').classList.add('hidden'); $('#devHint').classList.add('hidden'); $('#magicHint').classList.add('hidden'); $('#phoneAlert').innerHTML = ''; $('#otpAlert').innerHTML = ''; $$('.otp').forEach(x => x.value = ''); $('#phone').value = ''; $('#email').value = ''; PHONE = null; EMAIL = null; setChannel('email'); }
$('#changePhone').addEventListener('click', resetLogin);
$('#appLogout').addEventListener('click', async () => { await api('/api/customer/logout', { method: 'POST', body: {} }); resetLogin(); show('login'); });
$('#cardBack').addEventListener('click', () => { renderWallet(WNAME); show('wallet'); });
function renderWallet(name) {
  WNAME = name;
  $('#wGreet').textContent = t('a.hi') + ' ' + (name || '👋');
  if (!CARDS.length) { $('#walletList').innerHTML = '<div class="empty-wallet"><div class="big">💳</div>' + t('a.noCards') + '</div>'; return; }
  $('#walletList').innerHTML = CARDS.map(c => { const req = c.stamps_required || 8, cnt = Math.min(c.stamps_count || 0, req), pct = Math.round(cnt / req * 100); return '<button class="wcard" data-id="' + c.card_id + '"><div class="m">' + esc(c.merchant_name) + '</div><div class="sub">' + esc(c.branch_name || '') + (c.branch_city ? ' · ' + esc(c.branch_city) : '') + '</div><div class="row"><span class="cnt mono">' + cnt + '/' + req + '</span><div class="pbar"><i style="width:' + pct + '%"></i></div>' + tierBadge(c.tier) + '</div><div class="reward">' + esc(c.reward_text || '') + '</div></button>'; }).join('');
  $$('#walletList .wcard').forEach(b => b.addEventListener('click', () => openCard(b.dataset.id)));
}
async function openCard(id) { try { const r = await api('/api/customer/card/' + id); CUR = r; renderCard(r); show('card'); } catch (err) { toast(err.message, 'bad'); } }
function renderCard(r) {
  const c = r.card, req = c.stamps_required || 8, cnt = c.stamps_count || 0;
  const dots = [...Array(req)].map((_, i) => '<div class="stampdot ' + (i < cnt ? 'full' : '') + '">' + (i < cnt ? '✓' : '') + '</div>').join('');
  const invited = c.customer_status === 'invited';
  const tl = (r.timeline || []).map(x => '<li><span class="ic">' + (x.kind === 'stamp' ? '☕' : '🎁') + '</span><span>' + (x.kind === 'stamp' ? t('a.visitStamp') : t('a.redeem') + ' ' + esc(x.text || '')) + '</span><span class="at">' + rel(x.at) + '</span></li>').join('') || '<li class="muted">' + t('a.noActivity') + '</li>';
  const artStyle = r.card_image_url ? ' style="background-image:linear-gradient(to bottom,rgba(19,86,67,.55),rgba(19,86,67,.82)),url(&quot;' + esc(r.card_image_url) + '&quot;);background-size:cover;background-position:center"' : '';
  const streak = Number(c.streak_weeks || 0);
  const streakHtml = streak > 0 ? '<div class="app-panel" style="margin-top:14px;background:linear-gradient(120deg,#FFF6E5,#F7ECD6);border:1px solid #E6DCC6"><div style="display:flex;align-items:center;gap:12px"><div style="font-size:30px">🔥</div><div style="flex:1"><div style="font-weight:800;color:var(--green,#135643)">' + t('a.streak') + ' · <span class="mono">' + streak + '</span> ' + t('a.week') + '</div><div class="small muted">' + t('a.streakWeeks', { n: streak }) + ' · ' + t('a.longest') + ': <span class="mono">' + Number(c.longest_streak || 0) + '</span></div></div></div><div class="small" style="margin-top:8px;color:#8A6D1F">' + t('a.keepStreak') + '</div></div>' : '';
  const surpriseHtml = c.surprise_text ? '<div class="app-panel" style="margin-top:14px;background:linear-gradient(120deg,#135643,#1A6B54);color:#fff"><div style="display:flex;align-items:center;gap:12px"><div style="font-size:30px">🎁</div><div style="flex:1"><div style="font-weight:800">' + t('a.surprise') + '</div><div class="small" style="opacity:.92">' + esc(c.surprise_text) + '</div></div></div></div>' : '';
  $('#cardDetail').innerHTML = '<div class="bigcard"' + artStyle + '><div class="top"><img src="/logo-mark-light.png" alt=""><div><div class="merchant">' + esc(c.merchant_name) + '</div><div class="sub">' + t('a.basmaCard') + ' ' + esc(c.first_name) + '</div></div></div><div class="stampgrid">' + dots + '</div><div class="msg">' + esc(c.reward_text || '') + '</div><div class="foot"><span>' + tierBadge(c.tier) + '</span><span class="mono">' + cnt + '/' + req + '</span></div></div>'
    + streakHtml + surpriseHtml
    + (r.branch ? '<div style="margin-top:14px">' + BasmaGeo.staticCard({ name: r.branch.name, city: r.branch.city, address: r.branch.address, lat: r.branch.lat, lng: r.branch.lng, askDistance: true }) + '</div>' : '')
    + '<div id="cWallet"></div>'
    + (invited ? '<div class="app-panel" style="text-align:center"><p class="muted small">' + t('a.activateHint') + '</p><button class="btn block" id="cActivate">' + t('a.activate') + '</button></div>' : '<div class="alert ok" style="margin-top:14px">' + t('a.cardActive') + '</div>')
    + '<div class="app-panel"><div style="font-size:13px;font-weight:700;color:var(--muted);margin-bottom:10px">' + t('a.privacy') + '</div><label class="check" style="margin-bottom:10px"><input type="checkbox" id="cLoc" ' + (c.location_consent ? 'checked' : '') + '><span>' + t('a.locConsent') + '</span></label><label class="check" style="margin-bottom:12px"><input type="checkbox" id="cContact" ' + (c.contact_consent ? 'checked' : '') + '><span>' + t('a.contactConsent') + '</span></label><button class="btn ghost sm" id="cConsent">' + t('a.savePrefs') + '</button></div>'
    + '<div class="app-panel"><div style="font-size:13px;font-weight:700;color:var(--muted);margin-bottom:6px">' + t('a.activity') + '</div><ul class="timeline">' + tl + '</ul></div>';
  $('#cActivate')?.addEventListener('click', async () => { try { await api('/api/customer/card/' + c.card_id + '/activate', { method: 'POST', body: {} }); toast(t('a.activated'), 'ok'); openCard(c.card_id); } catch (err) { toast(err.message, 'bad'); } });
  BasmaWallet.render($('#cWallet'), { cardCode: c.card_id, googleEnabled: !!(r.wallet && r.wallet.google_enabled), walletApi: '/api/customer/wallet/google/' + c.card_id, samsungEnabled: !!(r.wallet && r.wallet.samsung_enabled), samsungApi: '/api/customer/wallet/samsung/' + c.card_id });
  $('#cConsent').addEventListener('click', async () => { try { await api('/api/customer/card/' + c.card_id + '/consent', { method: 'POST', body: { location_consent: $('#cLoc').checked, contact_consent: $('#cContact').checked } }); toast(t('a.prefsSaved'), 'ok'); } catch (err) { toast(err.message, 'bad'); } });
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
        try { const r = await api(url, { method: 'POST', body: { branch_id: branch.id } }); if (r && r.logged) toast(t('a.circleNear'), 'ok'); } catch {}
      }
    }, () => {}, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
  } catch {}
}
boot();
