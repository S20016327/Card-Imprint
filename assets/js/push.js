'use strict';
/* v57 · إشعارات الويب (Web Push) — بلا أي مزوّد، بلا تكلفة.
   المبدأ: لا نطلب إذنًا إلا بضغطة صريحة من العميل (لا نافذة إذن مباغتة)،
   وإذا رفض العميل يبقى كل شيء يعمل كالمعتاد. */
(function () {
  const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let cfg = null;

  async function loadConfig(force) {
    if (cfg && !force) return cfg;
    try { cfg = await api('/api/customer/push/config'); } catch { cfg = { enabled: false }; }
    return cfg;
  }

  function b64ToU8(b64) {
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  async function reg() {
    try { return await navigator.serviceWorker.register('/sw.js', { scope: '/' }); } catch { return null; }
  }

  async function current() {
    const r = await reg(); if (!r) return null;
    await navigator.serviceWorker.ready.catch(() => {});
    try { return await r.pushManager.getSubscription(); } catch { return null; }
  }

  function paint(state) {
    const box = document.getElementById('pushCard'); if (!box) return;
    const on = document.getElementById('pushOn'), off = document.getElementById('pushOff'), note = document.getElementById('pushNote');
    box.classList.toggle('hidden', !state.show);
    if (on) on.classList.toggle('hidden', state.subscribed);
    if (off) off.classList.toggle('hidden', !state.subscribed);
    if (note) note.textContent = state.note || '';
  }

  async function refresh() {
    const box = document.getElementById('pushCard');
    if (!box) return;
    if (!supported()) { paint({ show: false }); return; }
    const c = await loadConfig();
    if (!c || !c.enabled) { paint({ show: false }); return; }
    const perm = Notification.permission;
    if (perm === 'denied') {
      paint({ show: true, subscribed: false, note: 'التنبيهات محظورة من إعدادات المتصفح لهذا الموقع — يمكنك السماح بها من أيقونة القفل بجانب العنوان.' });
      return;
    }
    const sub = await current();
    paint({ show: true, subscribed: !!sub, note: sub ? 'التنبيهات مفعّلة على هذا الجهاز ✅' : '' });
  }

  async function enable() {
    const btn = document.getElementById('pushOn'); const note = document.getElementById('pushNote');
    if (btn) btn.disabled = true;
    try {
      const c = await loadConfig(true);
      if (!c || !c.enabled) throw new Error('الإشعارات غير مُهيّأة');
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { if (note) note.textContent = 'لم تُمنح صلاحية الإشعارات.'; return; }
      const r = await reg(); if (!r) throw new Error('تعذّر تهيئة العامل');
      let sub = await current();
      if (!sub) {
        sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(c.public_key) });
      }
      const res = await api('/api/customer/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON(), lang: (localStorage.getItem('basma_lang') || 'ar') } });
      if (note) note.textContent = 'تم التفعيل ✅';
      toast('سنخبرك عند اقتراب مكافأتك ☕', 'ok');
      await refresh();
      return res;
    } catch (e) {
      if (note) note.textContent = String(e.message || e);
      toast(String(e.message || e), 'bad');
    } finally { if (btn) btn.disabled = false; }
  }

  async function disable() {
    try {
      const sub = await current();
      if (sub) {
        await api('/api/customer/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
        await sub.unsubscribe().catch(() => {});
      }
      toast('أوقفنا التنبيهات على هذا الجهاز', 'ok');
      await refresh();
    } catch { }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const on = document.getElementById('pushOn'), off = document.getElementById('pushOff');
    if (on) on.addEventListener('click', enable);
    if (off) off.addEventListener('click', disable);
  });

  /* رسائل الحالة من عامل الخدمة (مثل «اشتراك منتهٍ») */
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', ev => {
      const d = ev.data || {};
      if (d.type === 'push:resubscribe') refresh();
    });
  }

  window.BasmaPush = { refresh, enable, disable, supported, current };
})();
