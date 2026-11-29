'use strict';
/* Task-39: بلاغ أخطاء المتصفح → /api/public/client-error (مخنوق، بلا بيانات شخصية). */
(function () {
  var sent = 0, MAX = 5, seen = {};
  function send(message, source, line) {
    if (sent >= MAX) return; var key = String(message).slice(0, 120); if (seen[key]) return; seen[key] = 1; sent++;
    try {
      fetch('/api/public/client-error', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Basma-Client': 'portal' }, credentials: 'same-origin', keepalive: true,
        body: JSON.stringify({ message: String(message).slice(0, 300), source: String(source || '').slice(0, 200), line: line || null, page: location.pathname }) }).catch(function () {});
    } catch (e) {}
  }
  window.addEventListener('error', function (ev) { send(ev.message || 'script error', ev.filename || '', ev.lineno || null); });
  window.addEventListener('unhandledrejection', function (ev) { var r = ev.reason; send((r && r.message) || String(r) || 'unhandled rejection', '', null); });
})();
