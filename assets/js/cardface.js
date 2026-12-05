'use strict';
/* ===== بطاقة البصمة ذات الوجهين (v46) =====
   تُستخدم في: رابط العميل العام (card.html)، تطبيق العميل (app.js)، ومعاينة محرر الكرت (provider.js).
   • الوجه: صورة التاجر المرفوعة (لها الأولوية دائمًا) أو التصميم الافتراضي الفاخر + شعار كعلامة مائية.
   • الظهر: الأختام والتقدّم والمكافأة.
   • التباين: تُقاس سطوع الصورة فتُضبط طبقة الحماية تلقائيًا، مع ظل نص دائم فوق أي خلفية.
   • تغيير الكرت: يُمرَّر artVersion (card_image_updated_at) فيُكسر كاش الصورة، وتنعكس على كل الروابط السابقة. */
(function () {
  const AR = {
    brandSub: 'بطاقة بصمة · برنامج الولاء', holderLb: 'حامل البطاقة', membership: 'عضوية {tier}',
    flipHint: 'اقلب لأختامك', backHint: 'اقلب لوجه البطاقة',
    flipToStamps: 'اقلب البطاقة لرؤية أختامك', flipToFront: 'اقلب البطاقة لرؤية وجهها',
    stampsTitle: 'أختام بصمتك', done: 'اكتملت 🎉',
    ready: 'مكافأتك جاهزة — أظهرها للكاشير', left1: 'ختم واحد يفصلك عن مكافأتك',
    left2: 'ختمان يفصلانك عن مكافأتك', leftMany: '{n} أختام تفصلك عن مكافأتك', left11: '{n} ختمًا يفصلك عن مكافأتك',
    rewardFallback: 'مكافأة عند اكتمال الأختام', brand: 'بصمة إبداع', wmAlt: 'شعار بصمة إبداع'
  };
  const EN = {
    brandSub: 'Imprint card · loyalty program', holderLb: 'Card holder', membership: '{tier} member',
    flipHint: 'Flip for stamps', backHint: 'Flip to card front',
    flipToStamps: 'Flip the card to see your stamps', flipToFront: 'Flip the card to see its front',
    stampsTitle: 'Your stamps', done: 'Completed 🎉',
    ready: 'Your reward is ready — show it to the cashier', left1: 'One stamp away from your reward',
    left2: 'Two stamps away from your reward', leftMany: '{n} stamps away from your reward', left11: '{n} stamps away from your reward',
    rewardFallback: 'A reward when your stamps are complete', brand: 'Basma Ibdaa', wmAlt: 'Basma Ibdaa logo'
  };
  function lang() { try { return (localStorage.getItem('basma_lang') === 'en') ? 'en' : 'ar'; } catch (e) { return 'ar'; } }
  /* يفضّل قاموس الصفحة (t) إن وُجد المفتاح، وإلا يستخدم قاموس المكوّن — يعمل في كل الصفحات */
  function tt(key, vars) {
    let s = null;
    try { if (typeof t === 'function') { const v = t('cf.' + key); if (v && v !== 'cf.' + key) s = v; } } catch (e) {}
    if (s == null) s = (lang() === 'en' ? EN : AR)[key] || key;
    if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]);
    return s;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function tierLabel(tier) {
    const map = { 'فضية': 'silver', 'ذهبية': 'gold', 'بلاتينية': 'platinum', Silver: 'silver', Gold: 'gold', Platinum: 'platinum' };
    const k = map[tier] || 'silver';
    try { if (typeof t === 'function') { const v = t('tier.' + k); if (v && v !== 'tier.' + k) return v; } } catch (e) {}
    return { silver: lang() === 'en' ? 'Silver' : 'فضية', gold: lang() === 'en' ? 'Gold' : 'ذهبية', platinum: lang() === 'en' ? 'Platinum' : 'بلاتينية' }[k];
  }
  function remaining(left) {
    if (left <= 0) return tt('ready');
    if (left === 1) return tt('left1');
    if (left === 2) return tt('left2');
    if (left <= 10) return tt('leftMany', { n: left });
    return tt('left11', { n: left });
  }
  /* كسر الكاش: كل رفع جديد يحمل طابعًا زمنيًا، فتظهر الصورة الجديدة على الروابط القديمة فورًا */
  function artSrc(url, version) {
    if (!url) return '';
    if (!version) return url;
    const v = encodeURIComponent(String(version).replace(/[^0-9A-Za-z]/g, '').slice(0, 20));
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'v=' + v;
  }

  const SYMBOLS = '<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">'
    + '<symbol id="cfFp" viewBox="0 0 512 512"><g fill="none" stroke="currentColor" stroke-width="27" stroke-linecap="round" transform="translate(256 272)">'
    + '<circle r="206" stroke-dasharray="1010 285" transform="rotate(-58)"/><circle r="163" stroke-dasharray="760 264" transform="rotate(38)"/>'
    + '<circle r="120" stroke-dasharray="540 214" transform="rotate(-128)"/><circle r="78" stroke-dasharray="330 160" transform="rotate(72)"/></g>'
    + '<path d="M300 150 C305 178 314 187 342 192 C314 197 305 206 300 234 C295 206 286 197 258 192 C286 187 295 178 300 150 Z" fill="#DAAD53"/>'
    + '<circle cx="250" cy="268" r="21" fill="#DAAD53"/></symbol>'
    /* نسخة أحادية اللون — للعلامة المائية حتى لا تتعارض ألوانها مع صورة التاجر */
    + '<symbol id="cfFpMono" viewBox="0 0 512 512"><g fill="none" stroke="currentColor" stroke-width="27" stroke-linecap="round" transform="translate(256 272)">'
    + '<circle r="206" stroke-dasharray="1010 285" transform="rotate(-58)"/><circle r="163" stroke-dasharray="760 264" transform="rotate(38)"/>'
    + '<circle r="120" stroke-dasharray="540 214" transform="rotate(-128)"/><circle r="78" stroke-dasharray="330 160" transform="rotate(72)"/></g>'
    + '<path d="M300 150 C305 178 314 187 342 192 C314 197 305 206 300 234 C295 206 286 197 258 192 C286 187 295 178 300 150 Z" fill="currentColor"/>'
    + '<circle cx="250" cy="268" r="21" fill="currentColor"/></symbol>'
    + '<symbol id="cfStar" viewBox="0 0 40 40"><path d="M20 2 C22 14 26 18 38 20 C26 22 22 26 20 38 C18 26 14 22 2 20 C14 18 18 14 20 2 Z" fill="currentColor"/></symbol>'
    + '<symbol id="cfFlip" viewBox="0 0 24 24"><path d="M4 9a8 8 0 0 1 14-3l2 2M20 15a8 8 0 0 1-14 3l-2-2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'
    + '<path d="M20 4v4h-4M4 20v-4h4" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></symbol>'
    + '<symbol id="cfNfc" viewBox="0 0 24 24"><path d="M6 8.5a8 8 0 0 1 0 7M9.5 6.5a11 11 0 0 1 0 11M13 4.5a14 14 0 0 1 0 15M16.5 2.8a17 17 0 0 1 0 18.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></symbol>'
    + '</svg>';
  function ensureSymbols() { if (!document.getElementById('cfSymbols')) { const d = document.createElement('div'); d.id = 'cfSymbols'; d.innerHTML = SYMBOLS; document.body.appendChild(d); } }

  /* قياس سطوع الصورة لضبط طبقة الحماية. إن منع CORS القراءة نستخدم قيمة آمنة افتراضية. */
  const lumCache = new Map();
  function measureLum(url, cb) {
    if (!url) return cb(null);
    if (lumCache.has(url)) return cb(lumCache.get(url));
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = function () {
      try {
        const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
        const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, 32, 32);
        const d = cx.getImageData(0, 0, 32, 32).data;
        let sum = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) { sum += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255; n++; }
        const lum = n ? sum / n : 0.5; lumCache.set(url, lum); cb(lum);
      } catch (e) { cb(null); }
    };
    img.onerror = function () { cb(null); };
    img.src = url;
  }

  function mount(container, opts) {
    if (!container) return null;
    ensureSymbols();
    const o = Object.assign({ merchant: '', customer: '', tier: '', branch: '', code: '', count: 0, required: 8, reward: '', art: '', artVersion: '', category: '', mini: false }, opts || {});
    let flipped = false, destroyed = false;
    /* v49: أيقونة الختم ولون الكرت يتبعان فئة النشاط (☕ افتراضًا عند غياب الفئة/الملف) */
    const catIcon = () => (window.BasmaCategories && window.BasmaCategories.icon(o.category)) || '☕';
    const catAccent = () => (window.BasmaCategories && window.BasmaCategories.accent(o.category)) || null;

    container.classList.add('cf-wrap');
    if (o.mini) container.classList.add('cf-mini');
    container.innerHTML =
      '<div class="cf-scene"><div class="cf-tilt"><div class="cf-card" role="button" tabindex="0" aria-pressed="false">'
      + '<div class="cf-face cf-front">'
      + '<div class="cf-art"></div><div class="cf-scrim"></div>'
      + '<svg class="cf-wm2" aria-hidden="true"><use href="#cfFpMono"/></svg>'
      + '<svg class="cf-wm" role="img" aria-label="' + esc(tt('wmAlt')) + '"><use href="#cfFpMono"/></svg>'
      + '<div class="cf-grain"></div><div class="cf-sweep"></div><div class="cf-glare"></div><div class="cf-edge"></div>'
      + '<div class="cf-fc">'
      + '<div class="cf-top"><svg class="cf-mark" aria-hidden="true"><use href="#cfFp"/></svg>'
      + '<div style="min-width:0"><div class="cf-mname"></div><div class="cf-msub">' + esc(tt('brandSub')) + '</div></div>'
      + '<svg class="cf-nfc" aria-hidden="true"><use href="#cfNfc"/></svg></div>'
      + '<div class="cf-mid"><div class="cf-holder-lb">' + esc(tt('holderLb')) + '</div><div class="cf-holder"></div>'
      + '<span class="cf-tier"><svg aria-hidden="true"><use href="#cfStar"/></svg><span class="cf-tier-t"></span></span></div>'
      + '<div class="cf-bot"><div style="min-width:0"><div class="cf-code"></div><div class="cf-branch"></div></div>'
      + '<span class="cf-hint"><svg aria-hidden="true"><use href="#cfFlip"/></svg><span class="cf-hint-t"></span></span></div>'
      + '</div></div>'
      + '<div class="cf-face cf-back">'
      + '<svg class="cf-wm" aria-hidden="true"><use href="#cfFpMono"/></svg>'
      + '<div class="cf-grain"></div><div class="cf-glare"></div><div class="cf-edge"></div>'
      + '<div class="cf-bc">'
      + '<div class="cf-bhead"><svg class="cf-bmark" aria-hidden="true"><use href="#cfFp"/></svg>'
      + '<span class="cf-btitle">' + esc(tt('stampsTitle')) + '</span><span class="cf-count"></span></div>'
      + '<div class="cf-grid"></div>'
      + '<div class="cf-prog"><div class="cf-bar"><div class="cf-fill"></div></div>'
      + '<div class="cf-plbl"><span class="cf-remain"></span><span class="cf-pct"></span></div></div>'
      + '<div class="cf-reward"></div>'
      + '<div class="cf-bfoot"><span class="cf-bmerchant"></span><span class="cf-backhint"></span></div>'
      + '</div></div>'
      + '</div></div></div>'
      + '<button type="button" class="cf-flipbtn"><svg aria-hidden="true"><use href="#cfFlip"/></svg><span class="cf-flip-lbl"></span></button>';

    const card = container.querySelector('.cf-card'), tilt = container.querySelector('.cf-tilt');
    const front = container.querySelector('.cf-front'), artEl = container.querySelector('.cf-art');
    const grid = container.querySelector('.cf-grid'), btn = container.querySelector('.cf-flipbtn');
    const scene = container.querySelector('.cf-scene');

    function codeText(code) {
      const clean = String(code || '').replace(/[^0-9A-Za-z]/g, '');
      const last4 = (clean.slice(-4) || '0000').toUpperCase();
      return 'BP •••• ' + last4;
    }
    function sizeGrid() {
      if (destroyed) return;
      const req = Math.min(24, Math.max(1, Number(o.required) || 8));
      const cols = req <= 8 ? 4 : req <= 12 ? 6 : 7;
      const rows = Math.ceil(req / cols);
      const w = card.clientWidth || 320, h = card.clientHeight || Math.round(w / 1.44);
      const gap = w < 360 ? 7 : 9;
      const padX = Math.max(26, Math.round(w * 0.075)), padY = Math.max(22, Math.round(h * 0.09));
      /* الارتفاع المتاح للأختام بعد الرأس والتقدّم والمكافأة والتذييل */
      const chrome = 104;
      const byW = (w - padX - gap * (cols - 1)) / cols;
      const byH = (h - padY - chrome - gap * (rows - 1)) / rows;
      const dot = Math.max(20, Math.min(66, Math.floor(Math.min(byW, byH))));
      grid.style.setProperty('--cf-cols', cols);
      grid.style.setProperty('--cf-dot', dot + 'px');
      grid.style.setProperty('--cf-gap', gap + 'px');
    }
    function paintStamps() {
      const req = Math.min(24, Math.max(1, Number(o.required) || 8));
      const cnt = Math.min(Math.max(0, Number(o.count) || 0), req);
      const left = req - cnt, done = left === 0;
      grid.innerHTML = Array.from({ length: req }, function (_, i) {
        const full = i < cnt, next = i === cnt && !done;
        return '<div class="cf-dot ' + (full ? 'cf-full' : 'cf-empty') + (next ? ' cf-next' : '') + '">' + (full ? catIcon() : (next ? '' : (i + 1))) + '</div>';
      }).join('');
      const pct = Math.round(cnt / req * 100);
      container.querySelector('.cf-count').textContent = done ? tt('done') : (cnt + ' / ' + req);
      container.querySelector('.cf-count').classList.toggle('cf-done', done);
      container.querySelector('.cf-fill').style.width = pct + '%';
      container.querySelector('.cf-pct').textContent = pct + '%';
      container.querySelector('.cf-remain').textContent = remaining(left);
      const rw = container.querySelector('.cf-reward');
      rw.textContent = (done ? '🎉 ' : catIcon() + ' ') + (o.reward || tt('rewardFallback'));
      rw.classList.toggle('cf-done', done);
      sizeGrid();
    }
    function paintLabels() {
      container.querySelector('.cf-msub').textContent = tt('brandSub');
      container.querySelector('.cf-holder-lb').textContent = tt('holderLb');
      container.querySelector('.cf-hint-t').textContent = tt('flipHint');
      container.querySelector('.cf-btitle').textContent = tt('stampsTitle');
      container.querySelector('.cf-backhint').textContent = tt('backHint');
      container.querySelector('.cf-wm').setAttribute('aria-label', tt('wmAlt'));
    }
    function paintFace() {
      paintLabels();
      container.querySelector('.cf-mname').textContent = o.merchant || tt('brand');
      container.querySelector('.cf-holder').textContent = o.customer || '';
      container.querySelector('.cf-tier-t').textContent = tt('membership', { tier: tierLabel(o.tier) });
      container.querySelector('.cf-code').textContent = codeText(o.code);
      container.querySelector('.cf-branch').textContent = o.branch || '';
      container.querySelector('.cf-bmerchant').textContent = (o.merchant || '') + (o.branch ? ' · ' + o.branch : '');
    }
    function paintArt() {
      const src = artSrc(o.art, o.artVersion);
      if (!src) {
        front.classList.remove('cf-has-art'); artEl.style.backgroundImage = '';
        /* لا صورة للتاجر → لون الكرت الافتراضي يتبع الفئة (وإلا الزمردي الأصلي) */
        const ac = catAccent();
        front.style.background = ac ? ('linear-gradient(135deg, ' + ac[0] + ', ' + ac[1] + ')') : '';
        return;
      }
      front.style.background = '';
      artEl.style.backgroundImage = 'url("' + src.replace(/"/g, '%22') + '")';
      front.classList.add('cf-has-art');
      measureLum(src, function (lum) {
        if (destroyed) return;
        /* صورة فاتحة → طبقة أقوى، داكنة → أخف. القيمة الآمنة عند تعذّر القياس 0.62 */
        const base = lum == null ? 0.62 : Math.min(0.80, Math.max(0.34, 0.34 + lum * 0.44));
        front.style.setProperty('--cf-scrim', base.toFixed(2));
        const s = container.querySelector('.cf-scrim');
        s.style.background = 'linear-gradient(to bottom, rgba(8,26,20,' + (base * 0.92).toFixed(2) + ') 0%, rgba(8,26,20,'
          + (base * 0.42).toFixed(2) + ') 34%, rgba(8,26,20,' + (base * 0.60).toFixed(2) + ') 66%, rgba(8,26,20,'
          + Math.min(0.88, base * 1.12).toFixed(2) + ') 100%)';
      });
    }
    function setFlip(v) {
      flipped = !!v;
      card.classList.toggle('cf-flipped', flipped);
      card.setAttribute('aria-pressed', flipped ? 'true' : 'false');
      const lbl = flipped ? tt('flipToFront') : tt('flipToStamps');
      container.querySelector('.cf-flip-lbl').textContent = lbl;
      card.setAttribute('aria-label', lbl);
    }
    btn.addEventListener('click', function () { setFlip(!flipped); });
    card.addEventListener('click', function () { setFlip(!flipped); });
    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); setFlip(!flipped); }
    });
    /* إمالة خفيفة وانعكاس يتبع المؤشر — تُلغى تلقائيًا لمن يفضّل تقليل الحركة */
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce && !o.mini) {
      scene.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'touch') return;
        const r = scene.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        tilt.style.transform = 'rotateY(' + ((x - .5) * 10).toFixed(2) + 'deg) rotateX(' + ((.5 - y) * 8).toFixed(2) + 'deg)';
        container.querySelectorAll('.cf-glare').forEach(function (g) { g.style.setProperty('--gx', (x * 100) + '%'); g.style.setProperty('--gy', (y * 100) + '%'); });
      });
      scene.addEventListener('pointerleave', function () { tilt.style.transform = 'none'; });
    }
    const onResize = function () { sizeGrid(); };
    window.addEventListener('resize', onResize);
    let ro = null;
    if (window.ResizeObserver) { ro = new ResizeObserver(onResize); ro.observe(card); }

    paintFace(); paintArt(); paintStamps(); setFlip(false);
    requestAnimationFrame(sizeGrid);

    return {
      update: function (next) { Object.assign(o, next || {}); paintFace(); paintArt(); paintStamps(); setFlip(flipped); },
      flip: setFlip,
      isFlipped: function () { return flipped; },
      destroy: function () { destroyed = true; window.removeEventListener('resize', onResize); if (ro) ro.disconnect(); container.innerHTML = ''; }
    };
  }

  window.BasmaCardFace = { mount: mount, artSrc: artSrc, remaining: remaining };
})();
