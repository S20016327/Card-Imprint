/* ══════════════════════════════════════════════════════════════════════════════
   بصمة إبداع · v59 — صفحة «جرّب كرتك الآن»
   الفكرة: التاجر يكتب اسم محله ⇒ يرى كرته بعلامته ولونه في ثانية واحدة،
   بلا تسجيل وبلا بريد. هذا أعلى تحويل من أي وصف مكتوب.
   كل شيء محلي في المتصفح — لا نُرسل شيئًا إلى الخادم حتى يضغط «ابدأ 14 يومًا».
   ══════════════════════════════════════════════════════════════════════════════ */
'use strict';

/* لوحات ألوان مشتقة من فئة النشاط — نفس منطق CAT_CONF في الخادم */
const THEMES = {
  cafe:     { c1: '#1A6B54', c2: '#0B3529', accent: '#F2C46A', icon: '☕', def: 'قهوة مختصة',  reward: 'قهوتك المختصة مجانًا' },
  bakery:   { c1: '#B4703F', c2: '#6F3F1C', accent: '#F7DFA8', icon: '🥐', def: 'مخبوزات طازجة', reward: 'مخبوزاتك المفضلة مجانًا' },
  salon:    { c1: '#6E4E8C', c2: '#3E2A56', accent: '#EBD9F5', icon: '✂️', def: 'قص وتصفيف',   reward: 'خدمة مجانية عند اكتمال الأختام' },
  fitness:  { c1: '#1F5B8C', c2: '#123A5C', accent: '#9ED3F5', icon: '💪', def: 'تدريب',        reward: 'حصة تدريبية مجانية' },
  retail:   { c1: '#8C3F52', c2: '#57222F', accent: '#F5C6D1', icon: '🛍️', def: 'متجر',        reward: 'خصم على مشترياتك القادمة' },
  laundry:  { c1: '#2F7F8C', c2: '#1A4F57', accent: '#B3E4EB', icon: '🧺', def: 'غسيل',        reward: 'غسلة مجانية عند اكتمال الأختام' },
  auto:     { c1: '#3C4650', c2: '#20262C', accent: '#C9D6E2', icon: '🚗', def: 'خدمة سيارات',  reward: 'خدمة مجانية عند اكتمال الأختام' },
  education:{ c1: '#2E6B4A', c2: '#19402C', accent: '#BDEAC9', icon: '🎓', def: 'تعليم',        reward: 'حصة مجانية عند اكتمال الأختام' },
  services: { c1: '#2A5E7A', c2: '#163A4C', accent: '#B7DCEE', icon: '📄', def: 'خدمات',       reward: 'خصم على معاملتك القادمة' },
  digital:  { c1: '#40476E', c2: '#252A47', accent: '#C4CBF5', icon: '📱', def: 'خدمة رقمية',   reward: 'خدمة مجانية عند اكتمال الأختام' },
  custom:   { c1: '#135643', c2: '#0B3529', accent: '#F2C46A', icon: '⭐', def: 'كرت الولاء',   reward: 'مكافأة عند اكتمال الأختام' }
};

const $ = s => document.querySelector(s);
const el = id => document.getElementById(id);
const state = { name: '', cat: 'cafe', stamps: 8, reward: '', logo: null, color: null };

/* تخمين الفئة من الاسم — نفس منطق guessCategory في الخادم (بسيط ومتوقع) */
const CAT_WORDS = [
  [/مقهى|قهوة|كوفي|كافيه|كافي|cafe|coffee|باريستا|إسبريسو|espresso|شاي|tea/i, 'cafe'],
  [/مخبز|مخبزة|حلويات|كيك|بيكري|bakery|baklava|كيك|معجنات|دونات/i, 'bakery'],
  [/حلاق|صالون|تجميل|مشغل|باربر|salon|barber|spa|سبا|أظافر|nail/i, 'salon'],
  [/نادي|جيم|رياض|لياقة|fitness|gym|تدريب|كروس/i, 'fitness'],
  [/متجر|بقالة|سوبرماركت|ماركت|store|shop|بوتيك|عبايات|عطور/i, 'retail'],
  [/مغسلة|غسيل|كي|تنظيف|laundry|دراي كلين/i, 'laundry'],
  [/سيارة|سيارات|ورشة|بنشر|زيوت|auto|car|غيار/i, 'auto'],
  [/مدرسة|مركز تدريب|دورة|أكاديمية|تعليم|academy|school|معهد/i, 'education'],
  [/مكتب|خدمات|معقب|محاسبة|استشار|services|office/i, 'services'],
  [/رقمي|تطبيق|تصميم|برمجة|digital|agency|وكالة/i, 'digital']
];
function guessCat(text) {
  const t = String(text || '');
  for (const [re, cat] of CAT_WORDS) if (re.test(t)) return cat;
  return 'custom';
}

/* اللون الفعلي: اختيار التاجر أولًا، ثم لون فئة النشاط */
function themeNow() {
  const th = THEMES[state.cat] || THEMES.custom;
  return state.color ? { ...th, ...state.color } : th;
}
function applyTheme(cat) {
  const th = themeNow();
  /* الكرت يعرّف متغيّراته محليًا، فتُضبط عليه مباشرةً (وليس على الجذر فقط) */
  const card = el('cardLive');
  [document.documentElement, card].forEach(t => {
    if (!t) return;
    t.style.setProperty('--c1', th.c1);
    t.style.setProperty('--c2', th.c2);
    t.style.setProperty('--accent', th.accent);
  });
  /* مزامنة دوائر اللون مع الحالة: لا اختيار يدوي = لون النشاط يتحكم */
  document.querySelectorAll('.sw').forEach(b => {
    const same = state.color && b.dataset.c1.toLowerCase() === String(state.color.c1).toLowerCase();
    b.classList.toggle('on', !!same);
  });
  if (el('catIcon')) el('catIcon').textContent = th.icon;
  if (el('catDef')) el('catDef').textContent = th.def;
  if (!state.reward || el('fReward').dataset.auto !== '0') {
    el('fReward').value = th.reward;
    state.reward = th.reward;
  }
}

/* رسم الكرت — كل شيء من الحالة، بلا خادم */
function paint() {
  const th = themeNow();
  const name = (state.name || '').trim() || 'اسم محلك هنا';
  el('cardName').textContent = name;
  el('cardIcon').textContent = (THEMES[state.cat] || THEMES.custom).icon;
  el('cardReward').textContent = state.reward || (THEMES[state.cat] || THEMES.custom).reward;
  el('cardCat').textContent = (THEMES[state.cat] || THEMES.custom).def;
  const n = state.stamps;
  const dots = el('cardDots');
  dots.innerHTML = '';
  for (let i = 0; i < n; i++) {
    const d = document.createElement('i');
    if (i < Math.max(1, Math.ceil(n * 0.6))) d.className = 'on';
    dots.appendChild(d);
  }
  if (el('cardCount')) el('cardCount').textContent = `${Math.max(1, Math.ceil(n * 0.6))} / ${n}`;
  if (el('joinSlug')) el('joinSlug').textContent = '/' + slugify(name);
  /* العلامة المائية: شعار التاجر إن رفعه، وإلا شعار بصمة إبداع */
  const mark = el('cardMark');
  if (mark) {
    const src = state.logo || '/logo-mark-white.png';
    if (mark.getAttribute('src') !== src) mark.setAttribute('src', src);
    mark.hidden = false;
    el('cardLive').classList.toggle('has-mark', !!state.logo);
  }
  if (el('logoClr')) el('logoClr').hidden = !state.logo;
  if (el('logoBtn')) { el('logoBtn').textContent = state.logo ? 'شعارك ✓' : 'ارفع شعارك'; el('logoBtn').classList.toggle('ok', !!state.logo); }
}

function slugify(s) {
  const latin = String(s).toLowerCase().replace(/[^a-z0-9\u0600-\u06FF\s-]/g, '').trim().replace(/\s+/g, '-');
  return latin || 'my-shop';
}

/* التهيئة */
document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(location.search);
  if (params.get('name')) { state.name = params.get('name'); el('fName').value = state.name; }
  if (params.get('cat') && THEMES[params.get('cat')]) { state.cat = params.get('cat'); }
  if (params.get('stamps')) state.stamps = Math.min(12, Math.max(4, Number(params.get('stamps')) || 8));
  el('fStamps').value = String(state.stamps);

  el('fName').addEventListener('input', e => {
    state.name = e.target.value;
    /* التخمين التلقائي يتوقف بمجرد أن يختار المستخدم فئة بنفسه */
    if (!state.catLocked) {
      const g = guessCat(state.name);
      if (g !== 'custom') { state.cat = g; syncPills(); applyTheme(g); }
    }
    paint();
  });
  el('fName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });

  document.querySelectorAll('[data-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.cat = btn.dataset.cat; state.catLocked = true;
      syncPills(); applyTheme(state.cat); paint();
    });
  });
  el('fStamps').addEventListener('input', e => { state.stamps = Number(e.target.value); paint(); });
  el('fReward').addEventListener('input', e => { state.reward = e.target.value; el('fReward').dataset.auto = '0'; paint(); });

  ['fCity', 'fEmail', 'fPassword'].forEach(id => el(id).addEventListener('input', checkReady));
  el('goBtn').addEventListener('click', go);

  /* رفع شعار التاجر — يبقى في المتصفح فقط (لا يُرسل لأي خادم) */
  el('logoBtn').addEventListener('click', () => el('fLogo').click());
  el('fLogo').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { alert('اختر صورة PNG أو JPG أو WebP'); return; }
    if (f.size > 3 * 1024 * 1024) { alert('حجم الشعار أكبر من 3 ميجابايت — اختر صورة أصغر'); return; }
    const r = new FileReader();
    r.onload = () => { state.logo = String(r.result); paint(); };
    r.readAsDataURL(f);
  });
  el('logoClr').addEventListener('click', () => { state.logo = null; el('fLogo').value = ''; paint(); });

  /* اختيار لون الكرت */
  document.querySelectorAll('.sw').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.sw').forEach(x => x.classList.remove('on'));
    b.classList.add('on');
    state.color = { c1: b.dataset.c1, c2: b.dataset.c2, accent: b.dataset.ac };
    applyTheme(state.cat); paint();
  }));

  /* التنزيل كصورة — يُرسل عبر واتساب كبطاقة عرض */
  el('dlBtn').addEventListener('click', downloadCard);

  /* خريطة الموقع (اختيارية): تُحمَّل عند وجود المكوّن فقط */
  if (window.BasmaGeo && el('fGeo')) {
    try {
      state.geo = BasmaGeo.mount(el('fGeo'), {});
      setTimeout(() => { try { state.geo.refresh(); } catch (e) {} }, 120);
    } catch (e) { state.geo = null; }
  }

  syncPills(); applyTheme(state.cat); paint();
  if (state.name) el('fEmail').focus();
});

function syncPills() {
  document.querySelectorAll('[data-cat]').forEach(b => b.classList.toggle('on', b.dataset.cat === state.cat));
}

/* زر «ابدأ 14 يومًا» لا يُفعَّل إلا ببيانات كافية — لكنه لا يمنع رؤية الكرت */
function checkReady() {
  const ok = state.name.trim().length >= 2
    && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el('fEmail').value.trim())
    && el('fPassword').value.length >= 8
    && el('fCity').value.trim().length >= 2;
  el('goBtn').disabled = !ok;
  el('goHint').textContent = ok ? '' : 'أكمل: اسم المحل · المدينة · بريدك · كلمة مرور 8 أحرف';
  return ok;
}

/* الوصف المختصر يُبنى مرة واحدة — يُستخدم في العرض والتسجيل (لون واحد على الخادم: لا نص حر يُنفَّذ) */
/* v70: زر نسخ رابط الزبائن مباشرة بعد النجاح — لا يحتاج الدخول أولًا */
function wireJoinCopy() {
  const btn = document.getElementById('okCopyJoin'); if (!btn || btn.__wired) return; btn.__wired = true;
  btn.addEventListener('click', async ev => {
    ev.preventDefault();
    const url = (document.getElementById('okJoin') || {}).textContent || '';
    if (!url) return;
    try { await navigator.clipboard.writeText(url.trim()); btn.textContent = '✅ نُسخ'; }
    catch { const r = document.createRange(); r.selectNodeContents(document.getElementById('okJoin')); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); btn.textContent = 'حدّده وانسخه'; }
    setTimeout(() => { btn.textContent = '📋 نسخ رابط الزبائن'; }, 2200);
  });
}
function planFromUrl() {
  const p = new URLSearchParams(location.search).get('plan');
  return ['seed', 'athar', 'ibdaa', 'chains'].includes(p) ? p : 'seed';
}

async function go() {
  if (!checkReady()) return;
  const btn = el('goBtn');
  btn.disabled = true; btn.textContent = 'نجهّز حسابك…';
  el('goErr').textContent = '';
  const body = {
    business_name: state.name.trim(),
    city: el('fCity').value.trim(),
    email: el('fEmail').value.trim(),
    password: el('fPassword').value,
    plan: planFromUrl(),
    billing_cycle: 'monthly',
    category: state.cat
  };
  /* الموقع إن حُدِّد فعلًا — لا نرسل إحداثيات وهمية */
  try {
    const g = state.geo && state.geo.get ? state.geo.get() : null;
    if (g && g.lat != null && g.lng != null) {
      body.lat = g.lat; body.lng = g.lng; body.address = g.address || '';
      body.location_source = g.location_source || 'map';
    }
  } catch (e) {}
  try {
    const r = await fetch('/api/public/signup/auto', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Basma-Client': 'portal' },
      body: JSON.stringify(body)
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'تعذّر إنشاء الحساب');
    el('formWrap').classList.add('done');
    el('okBox').style.display = 'block';
    el('okTitle').textContent = `تم — ${state.name.trim()} جاهز الآن`;
    el('okRef').textContent = d.ref || '';
    el('okJoin').textContent = d.join_url || '';
    el('okMail').textContent = d.email && d.email.sent ? 'أرسلنا بيانات الدخول إلى بريدك ✓' : 'الحساب جاهز — بيانات الدخول هي التي اخترتها (البريد لم يُرسل الآن)';
    el('okLogin').href = d.login_url || '/login.html';
    el('okDash').href = '/plans/seed.html';
    el('okDash').textContent = 'أو اعرف باقتك (بذرة مجانية)';
    wireJoinCopy();
    el('okBox').scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (e) {
    el('goErr').textContent = e.message || 'حدث خطأ';
    btn.disabled = false; btn.textContent = 'ابدأ 14 يومًا مجانًا';
  }
}

/* العلامة المائية داخل صورة الكرت: شعار التاجر، وإلا شعار بصمة إبداع */
function finishWithMarked(cv, W, H) {
  const x = cv.getContext('2d');
  const img = new Image();
  img.crossOrigin = 'anonymous';
  const done = () => {
    x.save();
    x.fillStyle = 'rgba(255,255,255,.16)';
    x.fillRect(0, H - 96, W, 96);
    x.font = '800 28px "Segoe UI", Tahoma, Arial';
    x.fillStyle = '#fff';
    x.textAlign = 'right'; x.direction = 'rtl';
    x.fillText('بصمة إبداع · Imprint Creative', W - 70, H - 44);
    x.font = '600 24px "Segoe UI", Tahoma, Arial';
    x.fillStyle = 'rgba(255,255,255,.7)';
    x.direction = 'ltr'; x.textAlign = 'left';
    x.fillText('imprint-cr.com', 70, H - 44);
    x.restore();
    cv.toBlob(b => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = `card-${slugify(state.name || 'my-shop')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, 'image/png');
  };
  img.onload = () => {
    const size = 300;                     /* زاوية سفلية يسرى — لا تزاحم الاسم ولا الأختام */
    x.save();
    x.globalAlpha = state.logo ? 0.26 : 0.16;
    x.translate(70 + size / 2, H - 130 - size / 2);
    x.rotate(-8 * Math.PI / 180);
    x.drawImage(img, -size / 2, -size / 2, size, size);
    x.restore();
    done();
  };
  img.onerror = done;
  img.src = state.logo || '/logo-mark-white.png';
}

/* تنزيل الكرت كصورة PNG عبر canvas — بلا مكتبات خارجية */
function downloadCard() {
  const name = (state.name || '').trim() || 'اسم محلك هنا';
  const th = themeNow();
  const W = 1080, H = 680;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, th.c1); g.addColorStop(1, th.c2);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  /* دائرة ضوء */
  const rg = x.createRadialGradient(160, 90, 10, 160, 90, 420);
  rg.addColorStop(0, th.accent + '66'); rg.addColorStop(1, 'transparent');
  x.fillStyle = rg; x.fillRect(0, 0, W, H);
  x.textAlign = 'right'; x.direction = 'rtl';
  x.font = '700 34px "Segoe UI", Tahoma, Arial';
  x.fillStyle = 'rgba(255,255,255,.86)';
  x.fillText(th.icon + '  كرت الولاء', W - 70, 100);
  x.font = '800 66px "Segoe UI", Tahoma, Arial';
  x.fillStyle = '#fff';
  x.fillText(name, W - 70, 200);
  x.font = '600 30px "Segoe UI", Tahoma, Arial';
  x.fillStyle = 'rgba(255,255,255,.72)';
  x.fillText(th.def, W - 70, 250);
  /* الأختام */
  const n = state.stamps, on = Math.max(1, Math.ceil(n * 0.6));
  const r = 22, gap = 16, startX = W - 90;
  x.direction = 'ltr';
  for (let i = 0; i < n; i++) {
    const cx = startX - i * (r * 2 + gap);
    x.beginPath(); x.arc(cx, 350, r, 0, Math.PI * 2);
    if (i < on) { x.fillStyle = th.accent; x.fill(); }
    else { x.strokeStyle = 'rgba(255,255,255,.45)'; x.lineWidth = 3; x.stroke(); }
  }
  x.direction = 'rtl'; x.textAlign = 'right';
  x.font = '700 30px "Segoe UI", Tahoma, Arial';
  x.fillStyle = th.accent;
  x.fillText(`${on} / ${n} أختام`, W - 70, 430);
  x.font = '600 28px "Segoe UI", Tahoma, Arial';
  x.fillStyle = 'rgba(255,255,255,.9)';
  x.fillText('🎁 ' + (state.reward || th.reward), W - 70, 500);
  /* التذييل بعد العلامة المائية حتى يبقى واضحًا */
  finishWithMarked(cv, W, H);
}
