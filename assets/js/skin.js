/* بصمة إبداع · مبدّل التصميم (فاخر / فاتح نظيف) — مشترك لكل البوابات
   يقرأ الاختيار المحفوظ، يطبّقه، يربط أزرار [data-skin-btn]، ويضيف العلامة المائية. */
(function () {
  'use strict';
  var KEY = 'basma_skin';
  var SKINS = ['luxe', 'clean'];
  function read() { try { var s = localStorage.getItem(KEY); return SKINS.indexOf(s) >= 0 ? s : 'luxe'; } catch (e) { return 'luxe'; } }
  function isAR() { try { return (typeof LANG !== 'undefined') ? LANG !== 'en' : (document.documentElement.lang !== 'en'); } catch (e) { return true; } }
  function label(s) {
    var ar = isAR();
    if (s === 'clean') return ar ? 'فاتح' : 'Clean';
    return ar ? 'فاخر' : 'Luxe';
  }
  function apply(s) {
    document.documentElement.setAttribute('data-skin', s);
    var ar = isAR();
    document.querySelectorAll('[data-skin-btn]').forEach(function (b) {
      b.innerHTML = '<svg class="skin-ic" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none"><path d="M12 3a9 9 0 1 0 0 18h1.6a2 2 0 0 0 1.3-3.5 1.7 1.7 0 0 1 1.1-3h1.4A4.6 4.6 0 0 0 22 9.9C21.6 6 17.3 3 12 3Z"/><circle cx="7.6" cy="10.2" r="1"/><circle cx="11" cy="7.4" r="1"/><circle cx="15" cy="9" r="1"/></svg> <span class="skin-lbl">' + label(s) + '</span>';
      b.title = ar ? 'تبديل التصميم (فاخر / فاتح نظيف)' : 'Switch design (Luxe / Clean)';
      b.setAttribute('aria-label', b.title);
    });
  }
  function set(s) { try { localStorage.setItem(KEY, s); } catch (e) {} apply(s); }
  function toggle() { set(read() === 'luxe' ? 'clean' : 'luxe'); }
  function watermark() {
    if (document.querySelector('.basma-wm')) return;
    var d = document.createElement('div'); d.className = 'basma-wm'; d.setAttribute('aria-hidden', 'true');
    document.body.appendChild(d);
  }
  function bind() {
    apply(read());
    document.querySelectorAll('[data-skin-btn]').forEach(function (b) {
      if (b.__skinBound) return; b.__skinBound = true;
      b.addEventListener('click', toggle);
    });
    watermark();
  }
  window.BasmaSkin = { apply: apply, set: set, toggle: toggle, current: read, bind: bind };
  // تطبيق مبكر لتفادي الوميض
  try { document.documentElement.setAttribute('data-skin', read()); } catch (e) {}
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind();
  // تحديث التسمية عند تغيير اللغة
  document.addEventListener('basma-lang', function () { apply(read()); });
})();
