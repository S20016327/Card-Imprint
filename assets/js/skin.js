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
      b.innerHTML = '<span class="skin-ic">🎨</span> <span class="skin-lbl">' + label(s) + '</span>';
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
