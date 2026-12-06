/* بصمة إبداع · واجهة كرت المحفظة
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
      <div class="wal-title">🎫 ${gt('كرتك عند الكاشير', 'Your card at the counter')}</div>
      ${code ? `<div class="wal-qr"><div class="qr" data-el="qr">${qrSvg(code, 190)}</div>
        <div class="wal-code">${escH(code)}</div>
        <div class="wal-hint">${gt('أظهر هذا الرمز للكاشير ليضيف ختمك — يعمل حتى بلا إنترنت بعد أول فتح.', 'Show this code to the cashier to add your stamp — works offline after the first open.')}</div></div>` : ''}
      <!-- v58: تبويب قابل للفتح — التسلسل يظهر فقط عند الضغط -->
      <div class="wal-add" data-el="addWrap">
        <button type="button" class="wal-add-btn" data-el="addToggle" aria-expanded="false" aria-controls="walAddBody">
          <span class="ic">📲</span>
          <span class="tx">
            <b>${gt('أضف الكرت إلى محفظة جوالك', 'Add the card to your phone wallet')}</b>
            <span>${gt('Google Wallet · Samsung Wallet · الشاشة الرئيسية — يظهر الكرت في تطبيق المحفظة', 'Google Wallet · Samsung Wallet · Home screen — the card lives in your wallet app')}</span>
          </span>
          <span class="chev" data-el="chev">▾</span>
        </button>
        <div class="wal-add-body" id="walAddBody">
          <div class="wal-steps-flow">
            <div class="wal-step" data-s="1"><span class="n">1</span><span class="t"><b>${gt('اختر محفظة جوالك', 'Choose your wallet')}</b><small>${gt('بضغطة واحدة تُضاف البطاقة داخل تطبيق المحفظة.', 'One tap adds the card inside the wallet app.')}</small></span></div>
            <div class="wal-step" data-s="2"><span class="n">2</span><span class="t"><b>${gt('تأكيد الإضافة', 'Confirm the addition')}</b><small>${gt('يُفتح تطبيق المحفظة — اضغط «إضافة» أو «Save».', 'The wallet app opens — tap “Add” or “Save”.')}</small></span></div>
            <div class="wal-step" data-s="3"><span class="n">3</span><span class="t"><b>${gt('جاهزة للاستخدام', 'Ready to use')}</b><small>${gt('تفتحها من المحفظة أو شاشة القفل، ويتحدث رصيد الأختام تلقائيًا.', 'Open it from the wallet or lock screen — stamps update automatically.')}</small></span></div>
          </div>
          <div class="wal-devices">
            <span class="lbl">${gt('جهازك:', 'Your device:')}</span>
            <span class="wal-chip ${pf.iOS ? 'me' : ''}">iPhone</span>
            <span class="wal-chip ${pf.samsung ? 'me' : ''}">Samsung</span>
            <span class="wal-chip ${!pf.iOS && !pf.samsung ? 'me' : ''}">Android</span>
            ${pf.standalone ? `<span class="wal-chip">${gt('مثبّت', 'Installed')}</span>` : ''}
          </div>
          <div class="wal-actions">
            ${googleEnabled
              ? `<button type="button" class="wal-btn google" data-el="gw"><span class="ic">🟢</span><span class="tx">${gt('أضف إلى Google Wallet', 'Add to Google Wallet')}<small>${gt('أندرويد وسامسونج — تظهر في تطبيق المحفظة', 'Android & Samsung — lives in the Wallet app')}</small></span></button>`
              : `<div class="wal-btn soon"><span class="ic">🟢</span><span class="tx">Google Wallet<small>${gt('يُفعّل بعد ربط حساب المُصدِر', 'Enabled once the issuer account is linked')}</small></span></div>`}
            ${samsungEnabled
              ? `<button type="button" class="wal-btn samsung" data-el="sw"><span class="ic">🔵</span><span class="tx">${gt('أضف إلى Samsung Wallet', 'Add to Samsung Wallet')}<small>${gt('أجهزة Galaxy — تظهر في تطبيق المحفظة', 'Galaxy devices — lives in the Wallet app')}</small></span></button>`
              : `<div class="wal-btn soon"><span class="ic">🔵</span><span class="tx">Samsung Wallet<small>${gt('يُفعّل بعد ربط حساب الشريك', 'Enabled once the partner account is linked')}</small></span></div>`}
            <div class="wal-btn soon"><span class="ic">🍎</span><span class="tx">Apple Wallet<small>${gt('يتطلب حساب Apple Developer وشهادة Pass Type ID — قيد التفعيل', 'Requires an Apple Developer account and a Pass Type ID certificate — pending')}</small></span></div>
            ${pf.standalone ? '' : `<button type="button" class="wal-btn install" data-el="install"><span class="ic">🏠</span><span class="tx">${gt('أضف إلى الشاشة الرئيسية', 'Add to Home Screen')}<small>${gt('يعمل الآن على كل الأجهزة — آيفون وسامسونج وأندرويد', 'Works right now on any device — iPhone, Samsung & Android')}</small></span></button>`}
          </div>
          <div class="wal-sec-note">${gt('🔒 الإضافة آمنة: تُنشأ بطاقة مشفّرة باسمك ورقم كرتك فقط، ولا تُشارَك أي بيانات دفع أو رقم جوال.', '🔒 Safe: a signed card containing only your name and card code is created — no payment details or phone number are shared.')}</div>
        </div>
      </div>
      <div data-el="msg"></div>
    </div>`;

    /* v58: فتح/إغلاق التبويب + إبراز التسلسل بالتدريج */
    const addWrap = el.querySelector('[data-el=addWrap]');
    const addToggle = el.querySelector('[data-el=addToggle]');
    if (addToggle) addToggle.addEventListener('click', () => {
      const open = addWrap.classList.toggle('open');
      addToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        el.querySelectorAll('.wal-step').forEach((st, i) => setTimeout(() => st.classList.add('on'), 120 + i * 260));
      } else {
        el.querySelectorAll('.wal-step').forEach(st => st.classList.remove('on'));
      }
    });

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
