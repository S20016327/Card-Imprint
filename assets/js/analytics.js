/* بصمة إبداع · تحليلات تحترم الخصوصية: بلا كوكيز، بلا معرّف دائم، بلا بيانات شخصية.
   يرسل صفحة مشاهدة + أحداث قمع (CTA) إلى /api/analytics/event. يحترم Do-Not-Track. */
(function () {
  try {
    if (navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
    var ENDPOINT = '/api/analytics/event';
    function planFromContext() {
      try {
        var q = new URLSearchParams(location.search).get('plan');
        if (q && /^(seed|athar|ibdaa|chains)$/.test(q)) return q;
        var m = location.pathname.match(/\/plans\/(seed|athar|ibdaa|chains)/);
        if (m) return m[1];
        if (document.body && document.body.dataset.plan) return document.body.dataset.plan;
      } catch (e) {}
      return null;
    }
    function send(event, extra) {
      var payload = {
        path: location.pathname.slice(0, 200),
        event: event || 'pageview',
        plan: (extra && extra.plan) || planFromContext(),
        ref: document.referrer || '',
        lang: (document.documentElement.lang === 'en' ? 'en' : 'ar')
      };
      try {
        var body = JSON.stringify(payload);
        if (navigator.sendBeacon) {
          navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' }));
        } else {
          fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(function () {});
        }
      } catch (e) {}
    }
    window.basmaAnalytics = { send: send };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { send('pageview'); });
    } else { send('pageview'); }
    document.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest('[data-analytics]') : null;
      if (el) send(el.getAttribute('data-analytics'), { plan: el.getAttribute('data-plan') || undefined });
    }, true);
  } catch (e) {}
})();
