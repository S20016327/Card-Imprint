/* بصمة إبداع · الطابور الحي — واجهة مشتركة للتاجر والكاشير (تعمل فوق مسارات الطابور في الخادم) */
(function () {
  'use strict';
  const Q = window.BasmaQueue = window.BasmaQueue || {};
  const LABELS = { new: 'جديد', preparing: 'قيد التحضير', ready: 'جاهز', delivered: 'سُلِّم', cancelled: 'ملغى' };
  /* نلتقط طلب وضع العرض قبل أن يوحّد التاجر صيغة الهاش (#queue). */
  const DISPLAY_REQUESTED = /(?:^|[?&#])display=1(?:&|$)/.test(location.search + '&' + location.hash.replace(/^#/, ''));
  const ACTIVE = ['new', 'preparing', 'ready'];
  const DEFAULT = { size: 8, dark: '#135643', light: '#ffffff', logo: false, show_num: true, show_store: true, show_branch: true, show_date: true, line: 'امسح الرمز وتابع طلبك' };
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const apiCall = (p, o) => (typeof api === 'function' ? api(p, o) : fetch(p, o).then(r => r.json()));
  const toastMsg = (m, k) => (typeof toast === 'function' ? toast(m, k) : alert(m));
  const confirmAsk = opts => (typeof confirmDialog === 'function' ? confirmDialog(opts) : Promise.resolve({ ok: confirm(opts.title || 'تأكيد؟') }));
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); }));
  const fmtHM = iso => { try { return new Date(iso).toLocaleTimeString('ar-u-nu-latn', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  const fmtDate = iso => { try { return new Date(iso).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'short' }); } catch { return ''; } };
  const orderDisplay = o => String(o && o.display_num != null ? o.display_num : (o && o.num != null ? o.num : ''));
  const orderHash = o => '#' + orderDisplay(o);
  /* نفس تطبيع الخادم: قارئ الباركود يكتب الرقم ثم Enter، ونحتفظ بالحروف والأصفار. */
  function normInvoice(raw) {
    let s = String(raw == null ? '' : raw);
    try { s = s.normalize('NFKC'); } catch (e) {}
    return s.replace(/^\](?:C1|e0|Q3|J1)/i, '')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/\s+/g, ' ').trim().replace(/^#+/, '').toUpperCase();
  }

  function beep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
      const ctx = new Ctx();
      [880, 1174, 1568].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const t = ctx.currentTime + i * 0.16;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.24);
      });
    } catch (e) {}
  }
  function ring() {
    beep();
    try { if (navigator.vibrate) navigator.vibrate([200, 80, 200, 80, 400]); } catch (e) {}
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('طلب جاهز 🔔', { body: 'اضغط «سُلِّم» عند تسليم الطلب للزبون', icon: '/logo-icon.png', tag: 'basma-queue-ready' });
      }
    } catch (e) {}
  }

  /* QR: المكتبة المحلية Arase — الرابط ASCII بالكامل (توكن hex) فلا تلف */
  function qrSvg(text, opts) {
    if (typeof qrcode !== 'function') return '<div class="lq-empty">مكتبة QR غير محمّلة — أعد تحميل الصفحة</div>';
    const qr = qrcode(0, opts.ec || 'M');
    qr.addData(String(text)); qr.make();
    const n = qr.getModuleCount(), cell = 8, pad = cell * 4, size = n * cell + pad * 2;
    let rects = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) rects += `<rect x="${pad + c * cell}" y="${pad + r * cell}" width="${cell}" height="${cell}"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="100%" height="100%" role="img" aria-label="QR" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="${opts.light}"/><g fill="${opts.dark}">${rects}</g></svg>`;
  }
  function qrData(text, opts) {
    const svg = qrSvg(text, opts);
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function contrast(a, b) {
    const lum = h => { const x = String(h).replace('#', ''); const v = [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function mount(el, opts) {
    if (!el) return;
    if (el.__lq) { el.__lq.refresh(); return el.__lq; }
    const role = (opts && opts.role) || 'merchant';
    const S = {
      el, role,
      base: role === 'merchant' ? '/api/merchant/queue' : '/api/staff/queue',
      settings: { ...DEFAULT }, review: '', merchant: {}, branches: [],
      orders: [], stats: {}, day: '', timer: null, clock: null, busy: false, last: null,
      displayOpen: false, displayPinned: false, locked: false
    };
    el.__lq = S;
    try { const saved = JSON.parse(sessionStorage.getItem('basma_lq_last_' + role) || 'null'); if (saved && saved.url) S.last = saved; } catch (e) {}

    el.innerHTML = `
      <div class="lq-wrap">
        <div class="lq-stats">
          <div class="lq-stat"><span class="v" data-s="today">0</span><span class="l">طلبات اليوم</span></div>
          <div class="lq-stat"><span class="v" data-s="waiting">0</span><span class="l">بانتظار/تحضير</span></div>
          <div class="lq-stat"><span class="v" data-s="ready">0</span><span class="l">جاهزة الآن</span></div>
          <div class="lq-stat"><span class="v" data-s="avg">0</span><span class="l">متوسط الانتظار (د)</span></div>
        </div>
        <div class="lq-panel">
          <h3>🧾 طلب جديد</h3>
          <div class="lq-sub">امسح باركود الفاتورة ليظهر رقمها في قائمة البيجر، أو أدخل الطلب يدوياً ثم يظهر QR للملصق.</div>
          <div class="lq-scan">
            <div class="lq-scan-row">
              <div class="lq-field"><label>رقم الطلب في الفاتورة / الباركود</label><input data-f="invoice" dir="ltr" inputmode="text" maxlength="64" placeholder="امسح الباركود أو اكتب رقم الفاتورة" autocomplete="off" autocapitalize="characters"></div>
              <button class="btn gold" data-act="scan-add">＋ إضافة للبيجر</button>
            </div>
            <div class="lq-scan-status" data-scan-status>جاهز للمسح — قارئ USB/Bluetooth يعمل مباشرة دون تعريف.</div>
          </div>
          <div class="lq-form">
            <div class="lq-field"><label>الطلب / الصنف (اختياري مع الفاتورة)</label><input data-f="label" maxlength="120" placeholder="مثال: كنافة — لاتيه"></div>
            <div class="lq-field"><label>الفرع</label><select data-f="branch"><option value="">—</option></select></div>
            <div class="lq-field"><label>جوال الزبون (اختياري — ربط بولاء)</label><input data-f="phone" dir="ltr" inputmode="tel" placeholder="05xxxxxxxx" autocomplete="off"></div>
            <div class="lq-field"><label>التحضير (دقيقة)</label><input data-f="eta" type="number" min="1" max="120" value="8" dir="ltr"></div>
          </div>
          <div class="lq-sub" data-loyalty-preview style="margin:8px 0 0">أدخل جوال عميل مسجّل في الولاء؛ يُربط الطلب بكرته ويُختم تلقائياً عند التسليم.</div>
          <div class="lq-sub" style="margin:4px 0 0">تنبيه الجاهزية لا يُرسل SMS؛ يفعّله الزبون من صفحة الـQR التي يفتحها.</div>
          <div class="lq-chips">
            ${['كنافة', 'قهوة مختصة', 'V60', 'كيك', 'مشروب بارد'].map(x => `<button class="lq-chip" data-chip="${esc(x)}">${esc(x)}</button>`).join('')}
            <button class="btn gold" data-act="create" style="margin-inline-start:auto">＋ إنشاء الطلب وإظهار QR</button>
          </div>
        </div>
        <div class="lq-toolbar lq-no-print">
          <div class="grp">
            <button class="btn ghost" data-act="refresh">↻ تحديث</button>
            <button class="btn ghost" data-act="display">🖥️ شاشة العرض</button>
            <button class="btn ghost" data-act="design">🎨 تصميم QR</button>
            <button class="btn ghost" data-act="notify">🔔 رنين جهاز الكاشير</button>
          </div>
          <div class="grp"><span class="lq-sub" data-s="sync" style="margin:0"></span></div>
        </div>
        <div class="lq-board">
          ${['new', 'preparing', 'ready', 'delivered'].map(st => `<div class="lq-col"><h4>${LABELS[st]} <b data-c="${st}">0</b></h4><div data-col="${st}"></div></div>`).join('')}
        </div>
        <div class="lq-panel">
          <h3>الملغاة اليوم</h3>
          <div id="lqCancelled" class="lq-sub" style="margin:0">لا شيء</div>
        </div>
      </div>
      <div data-modal></div>
      <div data-display></div>`;

    const setSync = txt => { const e = $('[data-s="sync"]', el); if (e) e.textContent = txt; };

    function renderStats() {
      const s = S.stats || {};
      $('[data-s="today"]', el).textContent = s.today || 0;
      $('[data-s="waiting"]', el).textContent = s.waiting || 0;
      $('[data-s="ready"]', el).textContent = s.ready || 0;
      $('[data-s="avg"]', el).textContent = s.avg_wait_min || 0;
    }
    function countdown(o) {
      if (o.status === 'ready' && o.ready_at) {
        const m = Math.max(0, Math.floor((Date.now() - new Date(o.ready_at)) / 60000));
        return `جاهز منذ ${m} د`;
      }
      if (!ACTIVE.includes(o.status) || !o.eta_minutes) return '';
      const left = Math.round((new Date(o.created_at).getTime() + o.eta_minutes * 60000 - Date.now()) / 1000);
      if (left <= 0) return 'لحظات ونجهّزه';
      const m = Math.floor(left / 60), s = left % 60;
      return `متبقٍ تقريباً ${m}:${s < 10 ? '0' : ''}${s}`;
    }
    function loyaltyLine(o) {
      const stamp = o.loyalty_stamp;
      if (stamp && !stamp.voided_at) return '<div class="meta loyalty">🎫 خُتم هذا الطلب في الولاء</div>';
      if (stamp && stamp.voided_at) return '<div class="meta loyalty">🎫 أُلغي ختم هذا الطلب — يمكن تصحيحه من سجل الولاء</div>';
      if (o.loyalty) {
        const l = o.loyalty;
        if (!l.card_id) return `<div class="meta loyalty">🎫 ${esc(l.first_name || 'عميل')} · لا يوجد كرت ولاء</div>`;
        const note = l.can_stamp ? '' : (l.card_status === 'active' ? ' · الكرت مكتمل — استبدل المكافأة' : ' · الكرت غير نشط');
        return `<div class="meta loyalty">🎫 ${esc(l.first_name || 'عميل')} · ${l.stamps_count}/${l.stamps_required}${note}</div>`;
      }
      if (o.has_customer) return '<div class="meta loyalty">🎫 مرتبط بعميل ولاء</div>';
      return '';
    }
    function card(o) {
      const acts = [];
      if (o.status === 'new') acts.push(['preparing', 'ابدأ التحضير', ''], ['ready', 'جاهز 🔔', 'gold']);
      if (o.status === 'preparing') acts.push(['ready', 'جاهز 🔔', 'gold']);
      if (o.status === 'ready') acts.push(['delivered', 'سُلِّم ✓', ''], ['ring', '🔔 رنين', 'ghost']);
      if (ACTIVE.includes(o.status)) acts.push(['qr', 'QR', 'ghost'], ['cancelled', 'إلغاء', 'ghost']);
      if (ACTIVE.includes(o.status) && o.loyalty && o.loyalty.can_stamp && !o.loyalty_stamp) acts.unshift(['loyalty-stamp', '🎫 ختم ولاء', '']);
      return `<div class="lq-card ${o.status}" data-id="${o.id}">
        <div class="top"><span class="num">${esc(orderHash(o))}</span><span class="time">${fmtHM(o.created_at)}</span></div>
        <div class="lbl">${esc(o.label || 'طلب ' + orderHash(o))}</div>
        <div class="meta">${o.push_ready ? '🔔 رنين مفعّل' : o.has_customer ? '🔔 زبون ولاء' : 'بدون رنين'}${o.invoice_number ? ' · فاتورة · داخلي #' + esc(o.num) : ''}${o.eta_minutes ? ' · ' + o.eta_minutes + ' د' : ''}${o.cancel_reason ? '<br>السبب: ' + esc(o.cancel_reason) : ''}</div>
        ${loyaltyLine(o)}
        <div class="cd" data-cd="${o.id}">${countdown(o)}</div>
        <div class="acts">${acts.map(a => `<button class="btn ${a[2]}" data-do="${a[0]}" data-id="${o.id}">${a[1]}</button>`).join('')}</div>
      </div>`;
    }
    function renderBoard() {
      const today = S.orders.filter(o => String(o.order_day || '') === S.day);
      for (const st of ['new', 'preparing', 'ready', 'delivered']) {
        const rows = today.filter(o => o.status === st);
        $(`[data-c="${st}"]`, el).textContent = rows.length;
        $(`[data-col="${st}"]`, el).innerHTML = rows.length ? rows.map(card).join('') : '<div class="lq-empty">لا طلبات</div>';
      }
      const cancelled = today.filter(o => o.status === 'cancelled');
      $('#lqCancelled', el).innerHTML = cancelled.length
        ? cancelled.map(o => `<div class="lq-card cancelled" style="display:inline-block;margin:4px;min-width:150px"><div class="top"><span class="num">${esc(orderHash(o))}</span><span class="time">${fmtHM(o.cancelled_at || o.created_at)}</span></div><div class="lbl">${esc(o.label || 'طلب')}</div><div class="meta">${esc(o.cancel_reason || 'بلا سبب')}</div></div>`).join('')
        : 'لا شيء';
      if (S.displayOpen) renderDisplay();
    }
    function tick() {
      for (const o of S.orders) {
        const e = document.querySelector(`[data-cd="${o.id}"]`);
        if (e) e.textContent = countdown(o);
      }
    }

    async function refresh() {
      if (S.busy || S.locked) return;
      try {
        const list = await apiCall(S.base);
        S.orders = list.rows || []; S.stats = list.stats || {}; S.day = list.day || S.day;
        renderStats(); renderBoard();
        setSync('آخر مزامنة ' + new Date().toLocaleTimeString('ar-u-nu-latn', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      } catch (e) {
        if (e.status === 403) return lock(e.message);
        setSync('تعذّر التحديث — إعادة المحاولة');
      }
    }
    async function loadSettings() {
      try {
        const s = await apiCall(S.base + '/settings');
        S.settings = { ...DEFAULT, ...(s.settings || {}) };
        S.review = s.review_url || ''; S.merchant = s.merchant || {}; S.branches = s.branches || [];
        const sel = $('[data-f="branch"]', el);
        sel.innerHTML = '<option value="">—</option>' + S.branches.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('');
      } catch (e) { if (e.status === 403) lock(e.message); }
    }
    function lock(msg) {
      S.locked = true;
      el.innerHTML = `<div class="lq-locked"><div style="font-size:34px">🧾</div><div style="font-weight:900;font-size:18px;color:var(--green,#135643)">الطابور الحي</div><div>${esc(msg || 'هذه الميزة غير مفعّلة في باقتك')}</div>${S.role === 'merchant' ? '<div style="margin-top:8px"><a class="btn" href="#plan" style="text-decoration:none">عرض الباقات</a></div>' : ''}</div>`;
    }
    function renderError(msg) { setSync(msg); }

    /* معاينة ربط الولاء قبل إنشاء الطلب — تعرض الاسم والرصيد فقط، لا الجوال. */
    let phoneLookupTimer = null;
    function loyaltyPreviewDefault() {
      const box = $('[data-loyalty-preview]', el);
      if (box) box.textContent = 'أدخل جوال عميل مسجّل في الولاء؛ يُربط الطلب بكرته ويُختم تلقائياً عند التسليم.';
    }
    function loyaltyPreview(l) {
      if (!l) return 'الرقم غير مسجّل في الولاء — سيُنشأ الطلب دون ختم.';
      const name = String(l.first_name || 'عميل');
      if (!l.card_id) return `🎫 ${name} — لا يوجد كرت ولاء بعد.`;
      const note = l.can_stamp ? 'سيُختم عند التسليم' : (l.card_status === 'active' ? 'الكرت مكتمل — استبدل المكافأة أولاً' : 'الكرت غير نشط');
      return `🎫 ${name} · ${l.stamps_count}/${l.stamps_required} — ${note}.`;
    }
    async function lookupPhoneLoyalty() {
      const input = $('[data-f="phone"]', el);
      const box = $('[data-loyalty-preview]', el);
      const phone = input.value.trim();
      if (!phone) { loyaltyPreviewDefault(); return; }
      box.textContent = 'جارٍ التحقق من الولاء…';
      try {
        const r = await apiCall(S.base + '/customer?phone=' + encodeURIComponent(phone));
        if (input.value.trim() !== phone) return;
        box.textContent = r.found ? loyaltyPreview(r.loyalty) : loyaltyPreview(null);
      } catch (e) {
        if (input.value.trim() !== phone) return;
        box.textContent = e.message || 'تعذّر التحقق من رقم الولاء';
      }
    }
    function scheduleLoyaltyLookup() {
      clearTimeout(phoneLookupTimer);
      const phone = $('[data-f="phone"]', el).value.trim();
      if (!phone) { loyaltyPreviewDefault(); return; }
      if (phone.replace(/\D/g, '').length < 9) return;
      phoneLookupTimer = setTimeout(lookupPhoneLoyalty, 450);
    }

    function setScanStatus(msg, kind) {
      const box = $('[data-scan-status]', el);
      if (!box) return;
      box.textContent = msg;
      box.style.color = kind === 'bad' ? '#a1221b' : (kind === 'ok' ? 'var(--green,#135643)' : '');
    }
    function revealOrder(id) {
      const card = [...el.querySelectorAll('.lq-card')].find(x => x.dataset.id === String(id));
      if (!card) return;
      try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
      card.classList.remove('lq-hit');
      void card.offsetWidth;
      card.classList.add('lq-hit');
      setTimeout(() => card.classList.remove('lq-hit'), 1800);
    }
    function focusInvoice() {
      const input = $('[data-f="invoice"]', el);
      if (!input) return;
      try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
    }

    /* مسح الباركود: إن كانت الفاتورة جديدة تُضاف للقائمة، وإن كانت موجودة
       تُعرض بطاقتها بدل تكرارها. لا نفتح نافذة QR حتى يبقى الكاشير جاهزاً للمسح التالي. */
    async function scanInvoice() {
      if (S.busy) return;
      const input = $('[data-f="invoice"]', el);
      const invoice = normInvoice(input.value);
      if (!invoice) {
        setScanStatus('امسح باركود الفاتورة أو اكتب رقمها ثم Enter', 'bad');
        toastMsg('امسح باركود الفاتورة أو اكتب رقمها أولاً');
        focusInvoice();
        return;
      }
      input.value = invoice;
      S.busy = true;
      setScanStatus('جارٍ البحث عن الفاتورة في قائمة اليوم…');
      try {
        const body = {
          invoice_number: invoice,
          scan: true,
          branch_id: $('[data-f="branch"]', el).value || null,
          eta_minutes: Number($('[data-f="eta"]', el).value) || 8,
          client_ref: uuid()
        };
        const r = await apiCall(S.base + '/orders', { method: 'POST', body });
        if (r.found && r.order) {
          await refresh();
          revealOrder(r.order.id);
          setScanStatus(`الفاتورة ${invoice} موجودة — ${LABELS[r.order.status] || r.order.status}`, 'ok');
          toastMsg(`الطلب ${orderHash(r.order)} موجود مسبقاً في قائمة البيجر`, 'ok');
          input.value = '';
        } else if (r.token && r.order) {
          S.last = { order: r.order, token: r.token, url: r.url };
          saveLast();
          await refresh();
          revealOrder(r.order.id);
          setScanStatus(`تمت إضافة الفاتورة ${invoice} — جاهز للمسح التالي`, 'ok');
          toastMsg(`أُضيف طلب الفاتورة ${invoice} إلى قائمة البيجر`, 'ok');
          input.value = '';
        } else {
          setScanStatus(r.note || 'لم يُنشأ طلب جديد', 'bad');
          toastMsg(r.note || 'لم يُنشأ طلب جديد');
        }
      } catch (e) {
        setScanStatus(e.message || 'تعذّر قراءة الباركود', 'bad');
        toastMsg(e.message || 'تعذّر قراءة الباركود');
        try { input.select(); } catch (err) {}
      }
      S.busy = false;
      focusInvoice();
    }

    async function createOrder() {
      if (S.busy) return;
      const label = $('[data-f="label"]', el).value.trim();
      const invoice = normInvoice($('[data-f="invoice"]', el).value);
      if (!label && !invoice) return toastMsg('اكتب الطلب/الصنف أو أدخل رقم الفاتورة أولاً');
      S.busy = true;
      try {
        const body = {
          label,
          invoice_number: invoice,
          branch_id: $('[data-f="branch"]', el).value || null,
          phone: $('[data-f="phone"]', el).value.trim(),
          eta_minutes: Number($('[data-f="eta"]', el).value) || 8,
          client_ref: uuid()
        };
        const r = await apiCall(S.base + '/orders', { method: 'POST', body });
        if (r.token) {
          S.last = { order: r.order, token: r.token, url: r.url };
          saveLast();
          openLabel(S.last);
          if (r.loyalty) toastMsg(`تم ربط الطلب بعميل الولاء ${r.loyalty.first_name || ''} 🎫`, 'ok');
          else if (body.phone) toastMsg('أُنشئ الطلب — الرقم غير مسجّل في الولاء', '');
          else if (invoice) toastMsg(`أُنشئ طلب الفاتورة ${invoice}`, 'ok');
        } else {
          toastMsg(r.note || 'الطلب مسجّل مسبقاً', 'ok');
        }
        $('[data-f="label"]', el).value = '';
        $('[data-f="invoice"]', el).value = '';
        $('[data-f="phone"]', el).value = '';
        loyaltyPreviewDefault();
        await refresh();
      } catch (e) { toastMsg(e.message || 'تعذّر إنشاء الطلب'); }
      S.busy = false;
    }
    async function setStatus(id, to) {
      if (S.busy) return;
      let reason = '';
      if (to === 'cancelled') {
        const r = await confirmAsk({ title: 'إلغاء الطلب', body: 'سيُقفل رابط الزبون ويظهر له أن الطلب أُلغي.', reasonLabel: 'سبب الإلغاء (اختياري)', reasonPh: 'نفد الصنف / طلب مكرر', okLabel: 'إلغاء الطلب', danger: true });
        if (!r || !r.ok) return;
        reason = r.reason || '';
      }
      S.busy = true;
      try {
        const r = await apiCall(`${S.base}/orders/${id}/status`, { method: 'POST', body: { status: to, reason } });
        if (to === 'ready') {
          ring();
          if (r && r.notify && r.notify.sent) toastMsg('تم إرسال الرنين للزبون 🔔', 'ok');
          else toastMsg('الطلب جاهز — لا يوجد رنين مفعّل على جهاز الزبون', '');
        }
        if (to === 'delivered' && r && r.loyalty) {
          if (r.loyalty.ok) toastMsg(r.loyalty.duplicate ? 'الطلب مختوم في الولاء مسبقاً 🎫' : 'تم ختم زيارة الولاء للعميل 🎫', 'ok');
          else toastMsg(r.loyalty.error || 'تعذّر ختم الولاء — يمكن إضافته من شاشة الولاء', 'bad');
        }
        await refresh();
      } catch (e) { toastMsg(e.message || 'تعذّر تحديث الحالة'); }
      S.busy = false;
    }
    async function stampLoyalty(id) {
      if (S.busy) return;
      S.busy = true;
      try {
        const r = await apiCall(`${S.base}/orders/${id}/loyalty`, { method: 'POST', body: {} });
        toastMsg(r.duplicate ? 'هذا الطلب مختوم في الولاء مسبقاً 🎫' : 'تمت إضافة ختم الولاء 🎫', 'ok');
        await refresh();
      } catch (e) { toastMsg(e.message || 'تعذّر ختم الولاء — راجع شاشة الولاء'); }
      S.busy = false;
    }
    async function reissue(id) {
      if (S.busy) return;
      S.busy = true;
      try {
        const r = await apiCall(`${S.base}/orders/${id}/reissue`, { method: 'POST', body: {} });
        S.last = { order: r.order, token: r.token, url: r.url }; saveLast();
        openLabel(S.last);
        toastMsg('أُصدر رابط جديد وأُبطل القديم', 'ok');
      } catch (e) { toastMsg(e.message || 'تعذّر إصدار الرابط'); }
      S.busy = false;
    }
    async function renotify(id) {
      if (S.busy) return;
      S.busy = true;
      try {
        const r = await apiCall(`${S.base}/orders/${id}/notify`, { method: 'POST', body: {} });
        if (r && r.sent) {
          ring();
          toastMsg(r.note || 'تم إرسال الرنين للزبون 🔔', 'ok');
        } else {
          toastMsg((r && r.note) || 'لا يوجد رنين مفعّل على جهاز الزبون', '');
        }
      } catch (e) { toastMsg(e.message || 'تعذّر إرسال الرنين'); }
      S.busy = false;
    }
    function saveLast() { try { sessionStorage.setItem('basma_lq_last_' + S.role, JSON.stringify(S.last)); } catch (e) {} }

    /* ---------- تصميم/طباعة/تنزيل QR ---------- */
    let editing = null;
    function openLabel(last) {
      /* قبل أول طلب: معاينة تصميم فقط — لا نولّد ملصقاً برابط وهمي قابل للطباعة. */
      editing = (last && last.url)
        ? { ...last, sample: false, cfg: { ...S.settings } }
        : { order: { num: '—', branch_id: null, created_at: new Date().toISOString() }, url: '', sample: true, cfg: { ...S.settings } };
      renderLabelModal();
    }
    function labelHtml(cfg, last, forPrint) {
      const o = last.order || {};
      const qr = qrSvg(last.sample ? (location.origin + '/o/' + '0'.repeat(32)) : last.url, { dark: cfg.dark, light: cfg.light, ec: cfg.logo ? 'H' : 'M' });
      const store = cfg.show_store ? esc(S.merchant.name || '') : '';
      const branch = cfg.show_branch && S.branches.length ? esc((S.branches.find(b => b.id === o.branch_id) || {}).name || '') : '';
      const date = cfg.show_date ? fmtDate(o.created_at || new Date()) : '';
      return `<div class="lq-label" style="background:${cfg.light};color:${cfg.dark}">
        ${store ? `<div class="store">${store}</div>` : ''}
        ${branch ? `<div class="oline">${branch}</div>` : ''}
        <div class="qr">${qr}${cfg.logo ? `<div style="position:absolute;width:22%;height:22%;border-radius:12px;background:${cfg.light};display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:900;color:${cfg.dark};box-shadow:0 0 0 3px ${cfg.light}">ب</div>` : ''}</div>
        ${cfg.show_num ? `<div class="onum" style="color:${cfg.dark}">${esc(orderHash(o))}</div>` : ''}
        <div class="oline" style="color:${cfg.dark}">${esc(cfg.line || '')}</div>
        <div class="oline" style="color:${cfg.dark}">${[date, 'صالح لهذه الزيارة'].filter(Boolean).join(' · ')}</div>
      </div>`;
    }
    function renderLabelModal() {
      const host = $('[data-modal]', el);
      const cfg = editing.cfg;
      host.innerHTML = `<div class="lq-modal-bg" data-close>
        <div class="lq-modal" onclick="event.stopPropagation()">
          <div class="mh"><h3>🎨 ملصق طلب ${esc(orderHash(editing.order))}</h3><button class="btn ghost" data-x>✕</button></div>
          <div class="lq-label-preview">
            ${editing.sample ? '<div class="lq-sub" style="text-align:center;margin:0 0 8px;color:#8a5a00">معاينة تصميم فقط — أنشئ طلباً لتفعيل الطباعة والتنزيل</div>' : ''}
            <div data-preview style="position:relative"></div>
            <div class="lq-qr-controls">
              <div class="lq-set-row"><label class="lq-opt">الحجم
                <select data-cfg="size">${[6, 8, 10, 12].map(n => `<option value="${n}" ${cfg.size === n ? 'selected' : ''}>${n} سم</option>`).join('')}</select></label>
              </div>
              <div class="lq-set-row">
                <label class="lq-opt">لون الوحدات <input type="color" data-cfg="dark" value="${cfg.dark}"></label>
                <label class="lq-opt">الخلفية <input type="color" data-cfg="light" value="${cfg.light}"></label>
                <span class="lq-contrast" data-contrast></span>
              </div>
              <label class="lq-opt"><input type="checkbox" data-cfg="show_num" ${cfg.show_num ? 'checked' : ''}> إظهار رقم الطلب</label>
              <label class="lq-opt"><input type="checkbox" data-cfg="show_store" ${cfg.show_store ? 'checked' : ''}> اسم المتجر</label>
              <label class="lq-opt"><input type="checkbox" data-cfg="show_branch" ${cfg.show_branch ? 'checked' : ''}> اسم الفرع</label>
              <label class="lq-opt"><input type="checkbox" data-cfg="show_date" ${cfg.show_date ? 'checked' : ''}> التاريخ</label>
              <label class="lq-opt"><input type="checkbox" data-cfg="logo" ${cfg.logo ? 'checked' : ''}> شعار داخل QR (تصحيح أخطاء H)</label>
              <div class="lq-field"><label>سطر أسفل الرمز</label><input data-cfg="line" maxlength="80" value="${esc(cfg.line)}"></div>
              <div class="lq-contrast" id="lqRatio"></div>
              <div class="lq-set-row">
                <button class="btn" data-print ${editing.sample ? 'disabled title="أنشئ طلباً أولاً"' : ''}>🖨️ طباعة</button>
                <button class="btn ghost" data-png ${editing.sample ? 'disabled title="أنشئ طلباً أولاً"' : ''}>⬇ PNG</button>
                <button class="btn ghost" data-copy ${editing.sample ? 'disabled title="أنشئ طلباً أولاً"' : ''}>نسخ الرابط</button>
              </div>
              ${S.role === 'merchant' ? '<button class="btn gold" data-save>حفظ التصميم للمتجر</button>' : '<div class="lq-sub" style="margin:0">التصميم يضبطه التاجر — يمكنك تعديله مؤقتاً للطباعة.</div>'}
            </div>
          </div>
        </div>
      </div>`;
      const preview = () => {
        const box = $('[data-preview]', host);
        box.innerHTML = labelHtml(editing.cfg, editing, false);
        const ratio = contrast(editing.cfg.dark, editing.cfg.light);
        const cr = $('[data-contrast]', host);
        cr.textContent = `تباين ${ratio.toFixed(1)}:1`;
        cr.className = 'lq-contrast' + (ratio < 4.5 ? ' bad' : '');
        $('[data-contrast]', host).title = ratio < 4.5 ? 'التباين أقل من 4.5 — قد يصعب مسح الرمز' : 'ممتاز للقراءة';
      };
      preview();
      host.querySelectorAll('[data-cfg]').forEach(inp => inp.addEventListener('input', () => {
        const k = inp.dataset.cfg;
        editing.cfg[k] = inp.type === 'checkbox' ? inp.checked : (inp.type === 'number' || k === 'size' ? Number(inp.value) : inp.value);
        preview();
      }));
      $('[data-x]', host).onclick = closeModal;
      host.querySelector('[data-close]').onclick = closeModal;
      if (!editing.sample) {
        $('[data-copy]', host).onclick = () => { if (typeof copyText === 'function') copyText(editing.url); else { navigator.clipboard?.writeText(editing.url); toastMsg('نُسخ الرابط'); } };
        $('[data-print]', host).onclick = () => printLabel(editing);
        $('[data-png]', host).onclick = () => downloadPng(editing);
      }
      const save = $('[data-save]', host);
      if (save) save.onclick = async () => {
        try {
          await apiCall(S.base + '/settings', { method: 'PUT', body: { settings: editing.cfg } });
          S.settings = { ...editing.cfg };
          toastMsg('حُفظ تصميم الملصق', 'ok');
        } catch (e) { toastMsg(e.message || 'تعذّر الحفظ'); }
      };
    }
    function closeModal() { const host = $('[data-modal]', el); if (host) host.innerHTML = ''; editing = null; }

    function printLabel(last) {
      const cfg = last.cfg;
      const w = window.open('', '_blank', 'width=480,height=720');
      if (!w) return toastMsg('اسمح بالنوافذ المنبثقة للطباعة');
      const mm = cfg.size * 10;
      const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ملصق ${esc(orderHash(last.order))}</title>
        <style>@page{margin:8mm}body{margin:0;font-family:Cairo,Tajawal,Arial,sans-serif;display:flex;justify-content:center}.lq-label{width:${mm}mm;min-height:${mm}mm;padding:6mm;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3mm;text-align:center}.qr{position:relative;width:${mm - 14}mm;height:${mm - 14}mm}.qr svg{width:100%;height:100%;display:block}.store{font-weight:900;font-size:6mm}.onum{font-weight:900;font-size:11mm;direction:ltr}.oline{font-size:3.6mm;line-height:1.7}@media print{.noprint{display:none}}</style></head>
        <body>${labelHtml(cfg, last, true)}<script>window.onload=function(){setTimeout(function(){window.print();},120);};</script></body></html>`;
      w.document.open(); w.document.write(html); w.document.close();
    }
    function downloadPng(last) {
      const cfg = last.cfg;
      const svg = qrSvg(last.url, { dark: cfg.dark, light: cfg.light, ec: cfg.logo ? 'H' : 'M' });
      const img = new Image();
      img.onload = () => {
        const W = 1000, qrSize = 760, pad = 80;
        const lines = [];
        if (cfg.show_store) lines.push({ t: S.merchant.name || '', s: 44, b: true });
        if (cfg.show_branch && S.branches.length) { const bn = (S.branches.find(b => b.id === last.order.branch_id) || {}).name; if (bn) lines.push({ t: bn, s: 30 }); }
        if (cfg.show_num) lines.push({ t: orderHash(last.order), s: 74, b: true });
        if (cfg.line) lines.push({ t: cfg.line, s: 28 });
        lines.push({ t: 'صالح لهذه الزيارة', s: 24 });
        const H = pad * 2 + qrSize + 40 + lines.reduce((a, l) => a + l.s + 26, 0);
        const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = cfg.light; ctx.fillRect(0, 0, W, H);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, pad, pad, qrSize, qrSize);
        if (cfg.logo) {
          const s = 170, x = (W - s) / 2, y = pad + (qrSize - s) / 2;
          ctx.fillStyle = cfg.light; ctx.fillRect(x - 10, y - 10, s + 20, s + 20);
          ctx.fillStyle = cfg.dark; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, s, s, 26) : ctx.rect(x, y, s, s); ctx.fill();
          ctx.fillStyle = cfg.light; ctx.font = '900 96px Cairo, Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('ب', W / 2, y + s / 2 + 4);
        }
        let y = pad + qrSize + 50;
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        for (const l of lines) {
          ctx.fillStyle = cfg.dark; ctx.font = `${l.b ? '900' : '600'} ${l.s}px Cairo, Arial`;
          ctx.fillText(l.t, W / 2, y); y += l.s + 26;
        }
        canvas.toBlob(b => {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(b); a.download = `طلب-${orderDisplay(last.order).replace(/[\\/:*?"<>|]/g, '-')}-QR.png`; a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        }, 'image/png');
      };
      img.onerror = () => toastMsg('تعذّر إنشاء الصورة');
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    /* ---------- شاشة العرض ---------- */
    function toggleDisplay(force) {
      S.displayOpen = force !== undefined ? force : !S.displayOpen;
      const host = $('[data-display]', el);
      if (!S.displayOpen) { host.innerHTML = ''; return; }
      host.innerHTML = `<div class="lq-display">
        <div class="dh"><div class="t">الطابور الحي · ${esc(S.merchant.name || '')}</div>
          <div class="grp" style="display:flex;gap:8px"><button class="btn gold" data-pin>📌 تثبيت</button><button class="btn ghost" data-dclose>✕ إغلاق</button></div></div>
        <div class="dg"><div class="dqr" data-dqr></div><div class="dnums" data-dnums></div></div>
        <div class="foot">صوّر الرمز بهاتفك وتابع طلبك — بلا تطبيق ولا تسجيل</div>
      </div>`;
      $('[data-dclose]', host).onclick = () => toggleDisplay(false);
      $('[data-pin]', host).onclick = () => { S.displayPinned = !S.displayPinned; $('[data-pin]', host).textContent = S.displayPinned ? '📌 مثبّت' : '📌 تثبيت'; };
      renderDisplay();
    }
    function renderDisplay() {
      const host = $('[data-display]', el); if (!host || !S.displayOpen) return;
      const qrBox = $('[data-dqr]', host), nums = $('[data-dnums]', host);
      const active = S.orders.filter(o => ACTIVE.includes(o.status) && String(o.order_day || '') === S.day);
      let last = S.last;
      if (last && last.order) {
        const cur = S.orders.find(o => o.id === last.order.id);
        if (cur) last.order = { ...last.order, ...cur };
      }
      if (last && last.url && last.order && ACTIVE.includes(last.order.status)) {
        qrBox.innerHTML = `<div style="width:100%"><div style="text-align:center;color:#135643;font-weight:900;font-size:20px;margin-bottom:8px">طلب ${esc(orderHash(last.order))}</div><div style="width:100%;aspect-ratio:1">${qrSvg(last.url, { dark: S.settings.dark, light: S.settings.light, ec: S.settings.logo ? 'H' : 'M' })}</div></div>`;
      } else {
        qrBox.innerHTML = `<div style="text-align:center;color:#135643"><div style="font-size:54px">🧾</div><div style="font-weight:900;font-size:22px">أنشئ طلباً لإظهار QR</div><div style="font-size:14px;opacity:.7;margin-top:8px">أو اضغط «QR» على أي طلب نشط</div></div>`;
      }
      nums.innerHTML = active.length ? active.map(o => `<div class="dnum ${o.status === 'ready' ? 'ready' : ''}"><div class="n">${esc(orderHash(o))}</div><div class="s">${LABELS[o.status]}${o.status === 'ready' ? ' · تفضّل بالاستلام' : ''}</div></div>`).join('') : '<div class="dnum"><div class="s" style="font-size:18px">لا طلبات نشطة الآن</div></div>';
    }

    /* ---------- الأحداث ---------- */
    el.addEventListener('click', e => {
      const chip = e.target.closest('[data-chip]');
      if (chip) { $('[data-f="label"]', el).value = chip.dataset.chip; return; }
      const btn = e.target.closest('[data-act],[data-do]');
      if (!btn) return;
      if (btn.dataset.act === 'create') return createOrder();
      if (btn.dataset.act === 'scan-add') return scanInvoice();
      if (btn.dataset.act === 'refresh') return refresh();
      if (btn.dataset.act === 'display') return toggleDisplay();
      if (btn.dataset.act === 'design') return openLabel(S.last);
      if (btn.dataset.act === 'notify') {
        if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(() => toastMsg('تم ضبط الرنين'));
        else { ring(); toastMsg('رنين الجهاز مفعّل'); }
        return;
      }
      const id = btn.dataset.id;
      const act = btn.dataset.do;
      if (act === 'qr') {
        const o = S.orders.find(x => x.id === id);
        if (S.last && S.last.order && S.last.order.id === id) return openLabel(S.last);
        return reissue(id);
      }
      if (act === 'ring') return renotify(id);
      if (act === 'loyalty-stamp') return stampLoyalty(id);
      if (id && act) setStatus(id, act);
    });
    el.addEventListener('input', e => {
      if (e.target.matches('[data-f="phone"]')) scheduleLoyaltyLookup();
      if (e.target.matches('[data-f="invoice"]') && e.target.value.trim()) setScanStatus('اضغط Enter أو «إضافة للبيجر»');
    });
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.matches('[data-f="invoice"]')) { e.preventDefault(); scanInvoice(); return; }
      if (e.key === 'Enter' && e.target.matches('[data-f="label"]')) { e.preventDefault(); createOrder(); return; }
      if (e.key === 'Enter' && e.target.matches('[data-f="phone"]')) { e.preventDefault(); lookupPhoneLoyalty(); }
    });

    /* قارئ الباركود USB/Bluetooth يرسل الحروف بسرعة ثم Enter. نلتقطه حتى لو لم
       يكن حقل الفاتورةfocused، دون اعتراض الكتابة العادية داخل الحقول. */
    let wedge = { buf: '', first: 0, last: 0 };
    function globalBarcodeKey(e) {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || S.busy || S.locked) return;
      if (editing || S.displayOpen || el.offsetParent === null) return;
      const t = e.target;
      if (t && (t.isContentEditable || (t.matches && t.matches('input,textarea,select')))) return;
      const now = Date.now();
      if (e.key === 'Enter') {
        if (wedge.buf.length >= 3 && now - wedge.first < 3000 && now - wedge.last < 300) {
          const invoice = normInvoice(wedge.buf);
          wedge.buf = '';
          if (invoice) {
            e.preventDefault();
            e.stopPropagation();
            $('[data-f="invoice"]', el).value = invoice;
            scanInvoice();
          }
        } else wedge.buf = '';
        return;
      }
      if (!e.key || e.key.length !== 1) return;
      if (!wedge.buf || now - wedge.last > 180) { wedge.buf = e.key; wedge.first = now; }
      else wedge.buf += e.key;
      wedge.last = now;
      if (wedge.buf.length > 256) wedge.buf = wedge.buf.slice(-256);
    }
    document.addEventListener('keydown', globalBarcodeKey, true);

    S.refresh = refresh;
    S.scanInvoice = scanInvoice;
    S.toggleDisplay = toggleDisplay;
    S.destroy = () => {
      clearInterval(S.timer); clearInterval(S.clock);
      document.removeEventListener('keydown', globalBarcodeKey, true);
    };
    (async () => {
      await loadSettings();
      if (S.locked) return;
      await refresh();
      /* ?display=1 أو #queue?display=1: شاشة ثانية جاهزة مباشرة بجلسة التاجر/الكاشير. */
      if (DISPLAY_REQUESTED) toggleDisplay(true);
      if (S.role === 'staff' || /^#queue/.test(location.hash)) setTimeout(focusInvoice, 250);
      S.timer = setInterval(() => { if (!document.hidden && el.offsetParent !== null) refresh(); }, 4000);
      S.clock = setInterval(tick, 1000);
    })();
    return S;
  }
  Q.mount = mount;

  /* شاشة الكاشير: تركيب تلقائي */
  document.addEventListener('DOMContentLoaded', () => {
    const st = document.getElementById('stQueue');
    if (st) mount(st, { role: 'staff' });
  });
})();