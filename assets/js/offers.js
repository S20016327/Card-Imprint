'use strict';
/* ===== v51: عارض عروض العميل (الكرت العام + التطبيق) =====
   يعرض العروض النشطة + المقترح حسب الذوق (خ-3) + الخاطف بعدّاد حيّ (خ-2).
   يعتمد على shared.js (t, esc, num) و categories.js (BasmaCategories).
   لا يرسل أي بيانات — يقرأ فقط ما يعيده الخادم من حقول آمنة. */
(function () {
  const timers = [];
  function clearTimers() { while (timers.length) clearInterval(timers.pop()); }
  function typeIcon(type) { const T = (window.BasmaCategories && window.BasmaCategories.TYPES) || {}; return (T[type] && T[type].icon) || '🏷️'; }
  function typeLabel(type) { const T = (window.BasmaCategories && window.BasmaCategories.TYPES) || {}; const x = T[type] || {}; return (window.__LANG === 'en' ? (x.en || type) : (x.ar || type)); }
  function valueText(o) {
    if (o.type === 'percent') return (o.value || '') + '٪';
    if (o.type === 'fixed') return (o.value || '') + ' ' + t('offers.sar');
    return o.value || typeLabel(o.type);
  }
  function fmtCountdown(ms) {
    if (ms <= 0) return null;
    const s = Math.floor(ms / 1000), m = Math.floor(s / 60), sec = s % 60;
    return (m > 0 ? m + ' ' + t('off.min') + ' ' : '') + sec + ' ' + t('off.sec');
  }
  function offerCard(o, opts) {
    opts = opts || {};
    const accent = (window.BasmaCategories && window.BasmaCategories.accent(opts.category)) || ['#0F3D30', '#1A6B54'];
    const days = o.days_left != null ? '<span class="po-days">⏳ ' + t('off.daysLeft', { n: o.days_left }) + '</span>' : '<span class="po-days po-open">' + t('off.openEnd') + '</span>';
    return '<div class="pub-offer' + (opts.flash ? ' po-flash' : '') + (opts.recommended ? ' po-rec' : '') + '" style="--po-accent:' + accent[1] + '">'
      + '<div class="po-top"><span class="po-type">' + typeIcon(o.type) + ' ' + esc(typeLabel(o.type)) + '</span>'
      + (opts.flash ? '<span class="po-flashbadge">⚡ ' + t('off.flash') + '</span>' : '')
      + (opts.recommended ? '<span class="po-recbadge">✨ ' + t('off.recommended') + '</span>' : '')
      + '</div>'
      + '<div class="po-title">' + esc(o.title) + '</div>'
      + '<div class="po-value">' + esc(valueText(o)) + '</div>'
      + (o.description ? '<div class="po-desc">' + esc(o.description) + '</div>' : '')
      + (opts.reason ? '<div class="po-reason">' + esc(opts.reason) + '</div>' : '')
      + '<div class="po-meta">' + days + (opts.flash && o.expires_at ? '<span class="po-countdown" data-expires="' + esc(o.expires_at) + '">⚡ ' + t('off.endsIn') + ' <b>…</b></span>' : '') + '</div>'
      + '</div>';
  }
  /* data: { offers, recommended_offer, flash_offers, category } */
  function render(container, data) {
    if (!container) return;
    clearTimers();
    data = data || {};
    const offers = data.offers || [], rec = data.recommended_offer, flash = data.flash_offers || [];
    if (!offers.length && !flash.length) { container.innerHTML = ''; return; }
    const cat = data.category || '';
    let html = '<div class="app-panel pub-offers-panel"><div class="po-head">🏷️ ' + t('off.title') + '</div><div class="po-list">';
    const flashIds = {};
    flash.forEach(f => { flashIds[f.id] = true; html += offerCard(f, { category: cat, flash: true }); });
    let recId = null;
    if (rec && rec.offer) {
      recId = rec.offer.id;
      const reason = rec.matched ? t('off.becauseLike', { item: rec.reason_item }) : t('off.pickedForYou');
      if (!flashIds[recId]) html += offerCard(rec.offer, { category: cat, recommended: true, reason });
    }
    offers.forEach(o => { if (o.id !== recId && !flashIds[o.id]) html += offerCard(o, { category: cat }); });
    html += '</div></div>';
    container.innerHTML = html;
    container.querySelectorAll('.po-countdown').forEach(el => {
      const exp = new Date(el.dataset.expires).getTime(), b = el.querySelector('b');
      let timer = null;
      function tick() {
        const txt = fmtCountdown(exp - Date.now());
        if (txt == null) { const card = el.closest('.pub-offer'); if (card) card.classList.add('po-expired'); b.textContent = t('off.expired'); if (timer) clearInterval(timer); return; }
        b.textContent = txt;
      }
      tick(); timer = setInterval(tick, 1000); timers.push(timer);
    });
  }
  window.BasmaOffers = { render, clearTimers };
})();
