/* بصمة إبداع · واجهة كارت المحفظة
   1) QR محلي (بلا خدمة خارجية) يمسحه الكاشير.
   2) «أضف إلى Google Wallet» — رابط حفظ موقّع من الخادم.
   3) «أضف إلى الشاشة الرئيسية» — يعمل اليوم على iPhone وSamsung وAndroid بلا أي حسابات.
   Apple/Samsung Wallet تُعرضان بصدق كحالتَي «يتطلب حساب» حتى تُستكمل الشهادات. */
(function () {
  'use strict';
  const AR = () => (typeof LANG === 'undefined' ? true : LANG !== 'en');
  const gt = (a, e) => (AR() ? a : e);
  const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---- QR يُولَّد محليًا بالكامل ---- */
  function qrSvg(text, px) {
    if (typeof qrcode !== 'function') return '';
    const qr = qrcode(0, 'M');
    qr.addData(String(text)); qr.make();
    const n = qr.getModuleCount(), cell = Math.max(2, Math.floor((px || 190) / (n + 8))), pad = cell * 4;
    const size = n * cell + pad * 2;
    let rects = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) rects += `<rect x="${pad + c * cell}" y="${pad + r * cell}" width="${cell}" height="${cell}"/>`;
    return `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="QR" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><g fill="#135643">${rects}</g></svg>`;
  }

  /* ---- كشف الجهاز والتعليمات المناسبة ---- */
  function platform() {
    const ua = navigator.userAgent || '';
    const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document);
    const samsung = /SamsungBrowser/.test(ua);
    const android = /Android/.test(ua);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    return { iOS, samsung, android, standalone };
  }
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; document.dispatchEvent(new CustomEvent('basma-installable')); });

  async function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    try { await navigator.serviceWorker.register('/sw.js', { scope: '/' }); } catch {}
  }

  /* ---- العرض ---- */
  function render(el, opts) {
    const o = opts || {};
    const code = o.cardCode || '';
    const pf = platform();
    const googleEnabled = !!o.googleEnabled;
    const walletApi = o.walletApi || null;
    const samsungEnabled = !!o.samsungEnabled;
    const samsungApi = o.samsungApi || null;

    el.innerHTML = `<div class="wal-box">
      <div class="wal-title">🎫 ${gt('كارتك عند الكاشير', 'Your card at the counter')}</div>
      ${code ? `<div class="wal-qr"><div class="qr" data-el="qr">${qrSvg(code, 190)}</div>
        <div class="wal-code">${escH(code)}</div>
        <div class="wal-hint">${gt('أظهر هذا الرمز للكاشير ليضيف ختمك — يعمل حتى بلا إنترنت بعد أول فتح.', 'Show this code to the cashier to add your stamp — works offline after the first open.')}</div></div>` : ''}
      <div class="wal-actions">
        ${googleEnabled
          ? `<button type="button" class="wal-btn google" data-el="gw"><span class="ic">🟢</span><span class="tx">${gt('أضف إلى Google Wallet', 'Add to Google Wallet')}<small>${gt('يعمل على أندرويد وسامسونج — ويظهر في تطبيق المحفظة', 'Android & Samsung — lives in the Wallet app')}</small></span></button>`
          : `<div class="wal-btn soon"><span class="ic">🟢</span><span class="tx">Google Wallet<small>${gt('يُفعّل بعد ربط حساب المُصدِر من لوحة المزود', 'Enabled once the issuer account is linked in the provider console')}</small></span></div>`}
        ${pf.standalone ? '' : `<button type="button" class="wal-btn install" data-el="install"><span class="ic">📲</span><span class="tx">${gt('أضف إلى الشاشة الرئيسية', 'Add to Home Screen')}<small>${gt('أيقونة كارتك مثل التطبيقات — آيفون وسامسونج وأندرويد', 'An app-like card icon — iPhone, Samsung & Android')}</small></span></button>`}
        <div class="wal-btn soon"><span class="ic">💳</span><span class="tx">Apple Wallet<small>${gt('يتطلب حساب Apple Developer وشهادة Pass Type ID', 'Requires an Apple Developer account and a Pass Type ID certificate')}</small></span></div>
        ${samsungEnabled
          ? `<button type="button" class="wal-btn samsung" data-el="sw"><span class="ic">🔵</span><span class="tx">${gt('أضف إلى Samsung Wallet', 'Add to Samsung Wallet')}<small>${gt('يعمل على أجهزة سامسونج — يظهر في تطبيق المحفظة', 'Galaxy devices — lives in the Wallet app')}</small></span></button>`
          : `<div class="wal-btn soon"><span class="ic">🔵</span><span class="tx">Samsung Wallet<small>${gt('يُفعّل بعد ربط حساب الشريك من لوحة المزود', 'Enabled once the partner account is linked in the provider console')}</small></span></div>`}
      </div>
      <div data-el="msg"></div>
    </div>`;

    const msg = el.querySelector('[data-el=msg]');
    const gw = el.querySelector('[data-el=gw]');
    if (gw) gw.addEventListener('click', async () => {
      gw.disabled = true; const old = gw.innerHTML;
      try {
        const r = await fetch(walletApi, { headers: { 'X-Basma-Client': 'portal' }, credentials: 'same-origin' });
        const j = await r.json();
        if (j && j.enabled && j.save_url) { window.location.href = j.save_url; }
        else { msg.innerHTML = `<div class="wal-note">${gt('لم يكتمل ربط Google Wallet بعد. استخدم «أضف إلى الشاشة الرئيسية» الآن، وسنفعّل المحفظة بعد إكمال حساب المُصدِر.', 'Google Wallet is not linked yet. Use “Add to Home Screen” for now.')}</div>`; }
      } catch { msg.innerHTML = `<div class="wal-note">${gt('تعذّر تجهيز رابط المحفظة — حاول مرة أخرى.', 'Could not prepare the wallet link — try again.')}</div>`; }
      finally { gw.disabled = false; gw.innerHTML = old; }
    });

    const sw = el.querySelector('[data-el=sw]');
    if (sw) sw.addEventListener('click', async () => {
      sw.disabled = true; const old = sw.innerHTML;
      try {
        const r = await fetch(samsungApi, { headers: { 'X-Basma-Client': 'portal' }, credentials: 'same-origin' });
        const j = await r.json();
        if (j && j.enabled && j.save_url) { window.location.href = j.save_url; }
        else { msg.innerHTML = `<div class="wal-note">${gt('لم يكتمل ربط Samsung Wallet بعد. استخدم «أضف إلى الشاشة الرئيسية» الآن.', 'Samsung Wallet is not linked yet. Use “Add to Home Screen” for now.')}</div>`; }
      } catch { msg.innerHTML = `<div class="wal-note">${gt('تعذّر تجهيز رابط المحفظة — حاول مرة أخرى.', 'Could not prepare the wallet link — try again.')}</div>`; }
      finally { sw.disabled = false; sw.innerHTML = old; }
    });

    const inst = el.querySelector('[data-el=install]');
    if (inst) inst.addEventListener('click', async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice.catch(() => null);
        deferredPrompt = null;
        if (choice && choice.outcome === 'accepted') { msg.innerHTML = `<div class="wal-note ok">${gt('تمت الإضافة — ستجد «بصمتي» على شاشتك الرئيسية ✅', 'Added — “Basma” is now on your home screen ✅')}</div>`; inst.remove(); }
        return;
      }
      if (pf.iOS) {
        msg.innerHTML = `<div class="wal-note">${gt('على الآيفون (Safari):', 'On iPhone (Safari):')}
          <ol class="wal-steps"><li>${gt('اضغط زر المشاركة ⬆️ أسفل المتصفح', 'Tap the Share ⬆️ button')}</li>
          <li>${gt('اختر «إضافة إلى الشاشة الرئيسية»', 'Choose “Add to Home Screen”')}</li>
          <li>${gt('اضغط «إضافة» — تظهر أيقونة بصمتي', 'Tap “Add” — the Basma icon appears')}</li></ol></div>`;
      } else if (pf.samsung) {
        msg.innerHTML = `<div class="wal-note">${gt('في متصفح سامسونج:', 'In Samsung Internet:')}
          <ol class="wal-steps"><li>${gt('اضغط قائمة ☰ أسفل المتصفح', 'Tap the ☰ menu')}</li>
          <li>${gt('اختر «إضافة الصفحة إلى» ← «الشاشة الرئيسية»', 'Choose “Add page to” → “Home screen”')}</li></ol></div>`;
      } else {
        msg.innerHTML = `<div class="wal-note">${gt('من قائمة المتصفح ⋮ اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».', 'From the browser menu ⋮ choose “Install app” or “Add to Home screen”.')}</div>`;
      }
    });
  }

  window.BasmaWallet = { render, qrSvg, platform, registerSW };
})();
