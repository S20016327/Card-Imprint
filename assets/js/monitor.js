'use strict';
/* Task-39: بلاغ أخطاء المتصفح → /api/public/client-error (مخنوق، بلا بيانات شخصية). */
(function () {
  var sent = 0, MAX = 5, seen = {};
  /* حجب رموز الوصول (كرت 32-hex، هدية 16-hex، إحالة 10-hex، ومعرّفات UUID) قبل إرسال أي بلاغ — خصوصية PDPL. */
  function redact(s) {
    return String(s == null ? '' : s)
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]')
      .replace(/\b[0-9a-f]{10,}\b/gi, '[token]');
  }
  function send(message, source, line) {
    if (sent >= MAX) return; var key = redact(message).slice(0, 120); if (seen[key]) return; seen[key] = 1; sent++;
    try {
      fetch('/api/public/client-error', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Basma-Client': 'portal' }, credentials: 'same-origin', keepalive: true,
        body: JSON.stringify({ message: redact(message).slice(0, 300), source: redact(source).slice(0, 200), line: line || null, page: redact(location.pathname).slice(0, 120) }) }).catch(function () {});
    } catch (e) {}
  }
  window.addEventListener('error', function (ev) { send(ev.message || 'script error', ev.filename || '', ev.lineno || null); });
  window.addEventListener('unhandledrejection', function (ev) { var r = ev.reason; send((r && r.message) || String(r) || 'unhandled rejection', '', null); });
})();
