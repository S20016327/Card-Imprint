/* بصمة إبداع · عامل خدمة بسيط: يخزّن هيكل التطبيق فقط.
   لا يخزّن أي نداء API ولا أي بيانات عميل — الكرت يُجلب حيًّا من الخادم دائمًا. */
const CACHE = 'basma-shell-v82.7';
const SHELL = [
  '/assets/css/portal.css', '/assets/css/skin.css', '/assets/css/app.css', '/assets/css/geo.css', '/assets/css/wallet.css', '/assets/css/cardface.css', '/assets/css/offers.css',
  '/assets/js/shared.js', '/assets/js/skin.js', '/assets/js/app.js', '/assets/js/wallet.js', '/assets/js/geo.js', '/assets/js/categories.js', '/assets/js/offers.js', '/assets/js/cardface.js',
  '/assets/js/monitor.js', '/assets/vendor/qrcode/qrcode.js', '/assets/vendor/leaflet/leaflet.js', '/assets/vendor/leaflet/leaflet.css',
  '/pwa-icon-192.png', '/pwa-icon-512.png', '/logo-mark-light.png', '/logo-icon.png', '/assets/audio/order-ready-v4.mp3'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(u => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  /* صفحات HTML ونداءات API: الشبكة أولًا دائمًا (بيانات حيّة، لا كرت قديم). */
  if (url.pathname.startsWith('/api/') || req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match(req).then(r => r || new Response('offline', { status: 503 }))));
    return;
  }
  /* الأصول الثابتة: من التخزين ثم الشبكة. */
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res && res.status === 200 && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => hit)));
});

/* ----- v57: إشعارات الويب — استقبال الدفع والضغط على التنبيه ----- */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'بصمة إبداع', body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'بصمة إبداع';
  const body = d.body || '';
  const url = d.url || '/app.html';
  e.waitUntil((async () => {
    /* إن كانت صفحة الطلب مفتوحة: اطلب تحديثها لتعمل النغمة المطولة محلياً،
       واجعل إشعار النظام صامتاً حتى لا يتداخل صوت قصير مع النغمة. */
    let orderVisible = false;
    try {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of all) {
        try {
          const u = new URL(c.url);
          if (u.origin === self.location.origin && u.pathname.startsWith('/o/') && c.visibilityState === 'visible') {
            orderVisible = true;
            c.postMessage({ type: 'order:status-check' });
          }
        } catch { }
      }
    } catch { }
    await self.registration.showNotification(title, {
      body,
      tag: d.tag || undefined,
      dir: 'rtl',
      lang: 'ar',
      icon: '/pwa-icon-192.png',
      badge: '/pwa-icon-192.png',
      vibrate: Array.isArray(d.vibrate) ? d.vibrate : [220, 90, 220],
      renotify: !!d.tag,
      silent: orderVisible && d.kind === 'order_ready',
      data: { url, order_page: d.order_page === true }
    });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const data = e.notification.data || {};
  const url = data.url || '/app.html';
  const wantsOrder = data.order_page === true;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    let fallback = null;
    for (const c of all) {
      try {
        if (new URL(c.url).origin !== self.location.origin) continue;
        if (wantsOrder && new URL(c.url).pathname.startsWith('/o/')) { await c.focus(); return; }
        if (!fallback) fallback = c;
      } catch { }
    }
    if (fallback) {
      await fallback.focus();
      if ('navigate' in fallback && url) { try { await fallback.navigate(url); } catch {} }
      return;
    }
    if (self.clients.openWindow) await self.clients.openWindow(url);
  })());
});
self.addEventListener('pushsubscriptionchange', e => {
  /* المتصفح جدّد الاشتراك — نطلب من الصفحة إعادة التسجيل (لا شيء يضيع). */
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => cs.forEach(c => c.postMessage({ type: 'push:resubscribe' }))));
});
