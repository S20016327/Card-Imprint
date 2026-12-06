/* بصمة إبداع · بانر الترقية — يُدار نصّه من قاعدة البيانات (site_promos) فلا حاجة لنشر جديد لتغيير الكلام.
   يُحقن أعلى الصفحة في index/pricing/signup، وداخل بوابة التاجر (نسخة مختصرة لباقة بذرة). */
(function () {
  'use strict';
  const AR = () => (typeof LANG === 'undefined' ? true : LANG !== 'en');
  const L = (a, e) => (AR() ? a : e);

  function style() {
    if (document.getElementById('promoStyle')) return;
    const st = document.createElement('style');
    st.id = 'promoStyle';
    st.textContent = `
    #sitePromo{max-width:1120px;margin:14px auto 0;padding:0 16px}
    #sitePromo .pv-inner{display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:linear-gradient(120deg,#0f3d2e,#1c7a58);color:#fff;border-radius:16px;padding:12px 18px;box-shadow:0 8px 26px rgba(12,40,30,.18)}
    #sitePromo .pv-t{font-weight:800;font-size:14px}
    #sitePromo .pv-b{font-size:13px;opacity:.92;flex:1;min-width:180px}
    #sitePromo a.pv-cta{background:#e8c37a;color:#12211b;font-weight:800;text-decoration:none;padding:9px 16px;border-radius:10px;font-size:13px;white-space:nowrap}
    #sitePromo button.pv-x{background:transparent;border:0;color:#cfe0d7;font-size:16px;cursor:pointer}
    [data-theme="dark"] #sitePromo .pv-inner{background:linear-gradient(120deg,#14352a,#1d5b44)}
    `;
    document.head.appendChild(st);
  }

  async function mount(opts) {
    const o = Object.assign({ key: 'seed_upgrade', anchor: null, where: 'before' }, opts || {});
    let promo = null;
    try {
      const r = await fetch('/api/public/promo?key=' + encodeURIComponent(o.key), { headers: { 'X-Basma-Client': 'portal' }, credentials: 'same-origin' });
      const d = await r.json();
      promo = d && d.promo;
    } catch (e) { promo = null; }
    if (!promo) return; /* بلا بانر مصطنع: لا نص = لا شيء */
    if (sessionStorage.getItem('promo_hide_' + o.key) === '1') return;
    style();
    const el = document.createElement('div');
    el.id = 'sitePromo';
    el.innerHTML = `<div class="pv-inner">
      <span style="font-size:20px">✦</span>
      <div><div class="pv-t">${esc(promo.title_ar || '')}</div><div class="pv-b">${esc(promo.body_ar || '')}</div></div>
      <a class="pv-cta" href="${esc(promo.href || '/pricing.html')}">${esc(promo.cta_ar || 'اعرف المزيد')}</a>
      <button class="pv-x" aria-label="إغلاق">✕</button>
    </div>`;
    el.querySelector('.pv-x').onclick = () => { sessionStorage.setItem('promo_hide_' + o.key, '1'); el.remove(); };
    const anchorEl = o.anchor ? document.querySelector(o.anchor) : null;
    if (anchorEl && o.where === 'after') anchorEl.insertAdjacentElement('afterend', el);
    else if (anchorEl) anchorEl.insertAdjacentElement('beforebegin', el);
    else document.body.insertBefore(el, document.body.firstChild);
  }

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  window.BasmaPromo = { mount, L };
  /* حقن تلقائي إن طلبت الصفحة ذلك عبر data-promo */
  document.addEventListener('DOMContentLoaded', function () {
    const host = document.querySelector('[data-promo]');
    if (!host) return;
    mount({ key: host.getAttribute('data-promo') || 'seed_upgrade', anchor: '[data-promo]', where: 'before' });
  });
})();
