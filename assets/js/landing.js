/* بصمة إبداع · صفحات التسويق: تبديل اللغة (عربي/EN) + السنة + تفاعل خفيف. بلا اعتماد خارجي. */
(function () {
  function getLang() {
    try {
      var q = new URLSearchParams(location.search).get('lang');
      if (q === 'en' || q === 'ar') return q;
      var s = localStorage.getItem('basma_lang');
      if (s === 'en' || s === 'ar') return s;
    } catch (e) {}
    return 'ar';
  }
  function applyLang(lang) {
    var html = document.documentElement;
    html.lang = lang; html.dir = lang === 'en' ? 'ltr' : 'rtl';
    try { localStorage.setItem('basma_lang', lang); } catch (e) {}
    var btn = document.getElementById('langBtn');
    if (btn) btn.textContent = lang === 'en' ? 'عربي' : 'EN';
  }
  applyLang(getLang());
  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('langBtn');
    if (btn) btn.addEventListener('click', function () {
      applyLang(document.documentElement.lang === 'en' ? 'ar' : 'en');
    });
    var y = document.getElementById('year'); if (y) y.textContent = new Date().getFullYear();
  });
})();
