/* بصمة إبداع · مولّد صفحات التسويق (هبوط الباقات + المقارنة + المدونة).
   شغّل: node tools/build-marketing.js  — يُخرج HTML ثابتًا صديقًا لمحركات البحث. */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = 'https://basma-portal-imprint-cr.vercel.app';
const V = '45';
const bi = (ar, en) => `<span data-ar>${ar}</span><span data-en>${en}</span>`;
const biBlock = (ar, en) => `<div class="block-ar">${ar}</div><div class="block-en">${en}</div>`;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PLANS = {
  seed:   { ar: 'بذرة', en: 'Seed',   m: 0,   y: 0,    branches: '1',  hot: false, tag_ar: 'للانطلاق المجاني', tag_en: 'Free to start',
    desc_ar: 'ابدأ مجانًا بكرت ولاء رقمي في محفظة الجوال ودائرة ذكية حول فرعك — بلا تطبيق وبلا بطاقة.',
    desc_en: 'Start free with a digital loyalty card in the mobile wallet and a smart circle around your branch — no app, no card.',
    hi_ar: ['كرت ولاء في محفظة الجوال (Google / Samsung)', 'حتى 50 عميلًا (قابل للرفع بالترقية)', 'الدائرة الذكية حول فرعك', 'روابط كروت مخصصة', 'فرع واحد'],
    hi_en: ['Loyalty card in the mobile wallet (Google / Samsung)', 'Unlimited customers', 'Smart circle around your branch', 'Custom card links', 'One branch'] },
  athar:  { ar: 'أثر', en: 'Athar',  m: 149, y: 1490, branches: '3',  hot: false, tag_ar: 'للمتاجر النامية', tag_en: 'For growing stores',
    desc_ar: 'كل مزايا بذرة + تقارير أساسية وحتى 3 فروع — افهم زياراتك ووسّع حضورك.',
    desc_en: 'Everything in Seed plus basic reports and up to 3 branches — understand your visits and expand.',
    hi_ar: ['كل مزايا باقة بذرة', 'تقارير أساسية (أختام، زيارات، مكافآت)', 'حتى 3 فروع', 'الدائرة الذكية لكل فرع', 'روابط مخصصة'],
    hi_en: ['Everything in Seed', 'Basic reports (stamps, visits, rewards)', 'Up to 3 branches', 'Smart circle per branch', 'Custom links'] },
  ibdaa:  { ar: 'إبداع', en: 'Ibdaa', m: 349, y: 3490, branches: '10', hot: true, tag_ar: 'الأكثر طلبًا', tag_en: 'Most popular',
    desc_ar: 'الذكاء والتكامل: بصمة ذوق العميل، ربط الكاشير (فودكس/سلة/زد)، حملات وتقارير أسبوعية — حتى 10 فروع.',
    desc_en: 'Intelligence & integrations: taste fingerprint, POS sync (Foodics/Salla/Zid), campaigns and weekly reports — up to 10 branches.',
    hi_ar: ['كل مزايا باقة أثر', 'بصمة الذوق (تعلّم تفضيلات العميل)', 'ربط الكاشير: فودكس / سلة / زد', 'حملات المناسبات المتقدمة', 'تقارير متقدمة + تقرير أسبوعي تلقائي', 'تصميم كرت مخصص', 'حتى 10 فروع'],
    hi_en: ['Everything in Athar', 'Taste fingerprint (learns preferences)', 'POS sync: Foodics / Salla / Zid', 'Advanced occasion campaigns', 'Advanced reports + automatic weekly report', 'Custom card design', 'Up to 10 branches'] },
  chains: { ar: 'سلاسل', en: 'Chains', m: 899, y: 8990, branches: '∞', hot: false, tag_ar: 'للسلاسل والفروع', tag_en: 'For chains & branches',
    desc_ar: 'كل شيء بلا حدود: فروع غير محدودة، نمو فيروسي (إهداء/تحديات/إحالة/سوق مكافآت)، أدوار فريق ومفاتيح API.',
    desc_en: 'Everything without limits: unlimited branches, viral growth (gifts/challenges/referrals/rewards market), team roles and API keys.',
    hi_ar: ['كل مزايا باقة إبداع', 'فروع غير محدودة', 'النمو الفيروسي: إهداء ختم + تحديات جماعية', 'إحالة ثنائية + سوق مكافآت', 'أدوار الفريق (صلاحيات الكاشير)', 'مفاتيح API للتكامل', 'دعم ذو أولوية'],
    hi_en: ['Everything in Ibdaa', 'Unlimited branches', 'Viral growth: gift stamps + group challenges', 'Two-sided referrals + rewards market', 'Team roles (cashier permissions)', 'API keys for integration', 'Priority support'] }
};
const ORDER = ['seed', 'athar', 'ibdaa', 'chains'];

const FEATURES = [
  { ar: 'عدد العملاء', en: 'Customers', k: 'customers' },
  { ar: 'كرت محفظة الجوال', en: 'Mobile wallet card', k: 'wallet_passes' },
  { ar: 'الدائرة الذكية', en: 'Smart circle', k: 'circle_notifications' },
  { ar: 'روابط مخصصة', en: 'Custom links', k: 'custom_links' },
  { ar: 'تقارير أساسية', en: 'Basic reports', k: 'basic_reports' },
  { ar: 'تصميم كرت مخصص', en: 'Custom card art', k: 'custom_card_art' },
  { ar: 'بصمة الذوق', en: 'Taste fingerprint', k: 'ai_taste' },
  { ar: 'ربط الكاشير (POS)', en: 'POS integration', k: 'pos_integrations' },
  { ar: 'حملات المناسبات', en: 'Occasion campaigns', k: 'campaigns' },
  { ar: 'تقارير متقدمة', en: 'Advanced reports', k: 'advanced_reports' },
  { ar: 'تقرير أسبوعي تلقائي', en: 'Weekly report', k: 'weekly_reports' },
  { ar: 'النمو الفيروسي', en: 'Viral growth', k: 'gift_stamps' },
  { ar: 'أدوار الفريق', en: 'Team roles', k: 'team_roles' },
  { ar: 'مفاتيح API', en: 'API access', k: 'api_access' }
];
const MATRIX = {
  customers: { seed: 1, athar: 1, ibdaa: 1, chains: 1 }, wallet_passes: { seed: 1, athar: 1, ibdaa: 1, chains: 1 },
  circle_notifications: { seed: 1, athar: 1, ibdaa: 1, chains: 1 }, custom_links: { seed: 1, athar: 1, ibdaa: 1, chains: 1 },
  basic_reports: { seed: 0, athar: 1, ibdaa: 1, chains: 1 }, custom_card_art: { seed: 0, athar: 0, ibdaa: 1, chains: 1 },
  ai_taste: { seed: 0, athar: 0, ibdaa: 1, chains: 1 }, pos_integrations: { seed: 0, athar: 0, ibdaa: 1, chains: 1 },
  campaigns: { seed: 0, athar: 0, ibdaa: 1, chains: 1 }, advanced_reports: { seed: 0, athar: 0, ibdaa: 1, chains: 1 },
  weekly_reports: { seed: 0, athar: 0, ibdaa: 1, chains: 1 }, gift_stamps: { seed: 0, athar: 0, ibdaa: 0, chains: 1 },
  team_roles: { seed: 0, athar: 0, ibdaa: 0, chains: 1 }, api_access: { seed: 0, athar: 0, ibdaa: 0, chains: 1 }
};

function head({ title, desc, canonical, jsonld, ogType }) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="theme-color" content="#F5F7FA">
<link rel="canonical" href="${canonical}">
<link rel="alternate" hreflang="ar" href="${canonical}">
<link rel="alternate" hreflang="en" href="${canonical}?lang=en">
<link rel="alternate" hreflang="x-default" href="${canonical}">
<meta property="og:type" content="${ogType || 'website'}">
<meta property="og:site_name" content="بصمة إبداع | Imprint Creative">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${BASE}/og-image.png">
<meta property="og:locale" content="ar_SA">
<meta property="og:locale:alternate" content="en_US">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${BASE}/og-image.png">
<script type="application/ld+json">${JSON.stringify(jsonld)}</script>
<link rel="icon" href="/أيقونة-البصمة.svg">
<link rel="stylesheet" href="/assets/fonts/fonts-local.css?v=${V}">
<link rel="stylesheet" href="/assets/css/landing.css?v=${V}">
</head>
<body>`;
}
function nav() {
  return `<header><div class="wrap hrow">
  <a class="brand" href="/"><img src="/logo-mark.png" alt="بصمة إبداع"><span><span class="bt">بصمة إبداع</span><span class="bs">IMPRINT CREATIVE</span></span></a>
  <nav class="hnav"><a href="/pricing.html">${bi('الباقات', 'Pricing')}</a><a href="/blog/">${bi('المدونة', 'Blog')}</a><a href="/#faq">${bi('الأسئلة', 'FAQ')}</a></nav>
  <div class="hactions"><button class="lang-btn" id="langBtn">EN</button><a class="hlogin" href="/signup" data-analytics="signup_start">${bi('سجّل نشاطك', 'Sign up')}</a></div>
</div></header>`;
}
function footer() {
  return `<footer><div class="wrap frow">
  <a class="brand" href="/"><img src="/logo-mark.png" alt="بصمة إبداع" style="height:38px"><span><span class="bt" style="font-size:16px">بصمة إبداع</span><span class="bs">IMPRINT CREATIVE</span></span></a>
  <div class="links"><a href="/pricing.html">${bi('الباقات', 'Pricing')}</a><a href="/blog/">${bi('المدونة', 'Blog')}</a><a href="/privacy.html">${bi('الخصوصية', 'Privacy')}</a><a href="/terms.html">${bi('الشروط', 'Terms')}</a><a href="/delete-data.html">${bi('حذف البيانات', 'Delete data')}</a><a href="/status.html">${bi('الحالة', 'Status')}</a></div>
  <div class="copy">© <span id="year">2026</span> ${bi('بصمة إبداع', 'Imprint Creative')} · ${bi('كل زيارة تترك بصمة', 'Every visit leaves a mark')}</div>
</div></footer>
<script src="/assets/js/analytics.js?v=${V}"></script>
<script src="/assets/js/landing.js?v=${V}"></script>
</body></html>`;
}
const org = { '@type': 'Organization', '@id': BASE + '/#org', name: 'بصمة إبداع', alternateName: 'Imprint Creative', url: BASE + '/', logo: BASE + '/logo-mark.png' };
function breadcrumb(items) { return { '@type': 'BreadcrumbList', itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it[0], item: it[1] })) }; }
function priceStr(p) { return p.m === 0 ? bi('مجانًا', 'Free') : `${p.m} <small>${bi('ر.س/شهر', 'SAR/mo')}</small>`; }

function planPage(key) {
  const p = PLANS[key];
  const canonical = `${BASE}/plans/${key}.html`;
  const title = `باقة ${p.ar} (${p.en}) — ${p.m === 0 ? 'مجانًا' : p.m + ' ر.س/شهر'} | بصمة إبداع`;
  const jsonld = { '@context': 'https://schema.org', '@graph': [org,
    { '@type': 'Product', name: `بصمة إبداع — باقة ${p.ar}`, description: p.desc_ar, brand: { '@id': BASE + '/#org' }, category: 'Loyalty software',
      offers: { '@type': 'Offer', price: String(p.m), priceCurrency: 'SAR', url: canonical, availability: 'https://schema.org/InStock', priceValidUntil: '2027-12-31' } },
    breadcrumb([['الرئيسية', BASE + '/'], ['الباقات', BASE + '/pricing.html'], [p.ar, canonical]])] };
  const lis = p.hi_ar.map((a, i) => `<li>${bi(a, p.hi_en[i])}</li>`).join('');
  const others = ORDER.filter(k => k !== key).map(k => `<a class="btn ghost" href="/plans/${k}.html" data-analytics="plan_view" data-plan="${k}">${bi(PLANS[k].ar, PLANS[k].en)}</a>`).join('');
  return head({ title, desc: p.desc_ar, canonical, jsonld, ogType: 'product' }) + nav() + `
<main class="wrap">
  <div class="plan-hero">
    <div>
      <span class="eyebrow">${bi(p.tag_ar, p.tag_en)}</span>
      <h1 style="font-size:38px;color:var(--green);margin-bottom:12px">${bi('باقة ' + p.ar, p.en + ' plan')}</h1>
      <p class="lead" style="font-size:17px;color:var(--muted);margin-bottom:22px">${bi(p.desc_ar, p.desc_en)}</p>
      <div class="cta" style="display:flex;gap:12px;flex-wrap:wrap">
        <a class="btn gold lg" href="/signup?plan=${key}" data-analytics="signup_start" data-plan="${key}">${p.m === 0 ? bi('ابدأ مجانًا ←', 'Start free →') : bi('ابدأ التجربة ←', 'Start trial →')}</a>
        <a class="btn ghost lg" href="/pay?plan=${key}" data-analytics="checkout_start" data-plan="${key}">${bi('اشترك الآن', 'Subscribe')}</a>
      </div>
      <p class="note" style="margin-top:14px;font-size:13px;color:var(--muted)">${bi('تجربة 14 يومًا بلا بطاقة · السنوي = شهران مجانًا · بلا عمولة على المكافآت', '14-day trial, no card · Yearly = 2 months free · No reward commissions')}</p>
    </div>
    <div class="plan-card">
      ${p.hot ? `<span class="tag">${bi('الأكثر طلبًا ⭐', 'Most popular ⭐')}</span>` : ''}
      <div class="nm">${bi(p.ar, p.en)}</div>
      <div class="amount">${priceStr(p)}</div>
      ${p.m > 0 ? `<div class="yr">${bi('أو ' + p.y + ' ر.س/سنة (شهران مجانًا)', 'or ' + p.y + ' SAR/yr (2 months free)')}</div>` : `<div class="yr">${bi('مجاني للأبد', 'Free forever')}</div>`}
      <ul>${lis}</ul>
      <a class="btn block" href="/signup?plan=${key}" data-analytics="signup_start" data-plan="${key}">${bi('اختر ' + p.ar, 'Choose ' + p.en)}</a>
    </div>
  </div>
  <section class="block">
    <h2 class="sec">${bi('لماذا بصمة إبداع؟', 'Why Imprint Creative?')}</h2>
    <p class="sec-sub">${bi('كرت ولاء يعيش في محفظة جوال عميلك — بلا تطبيق يتعبه، ودائرة ذكية تناديه عند اقترابه من فرعك.', 'A loyalty card that lives in your customer’s phone wallet — no app to install, and a smart circle that greets them near your branch.')}</p>
    <div class="grid3">
      <div class="feature"><div class="ic">📲</div><h3>${bi('بلا تطبيق', 'No app')}</h3><p>${bi('يمسح QR فينزل الكرت في محفظة الجوال خلال ثوانٍ.', 'Scan a QR and the card lands in the mobile wallet in seconds.')}</p></div>
      <div class="feature"><div class="ic">📍</div><h3>${bi('دائرة ذكية', 'Smart circle')}</h3><p>${bi('تنبيه على شاشة القفل عند دخول العميل نطاق فرعك، بموافقته.', 'A lock-screen alert when the customer enters your branch area, with consent.')}</p></div>
      <div class="feature"><div class="ic">🔒</div><h3>${bi('خصوصية أولًا', 'Privacy first')}</h3><p>${bi('موافقة صريحة، حد أسبوعي، وحذف فوري — متوافق مع PDPL.', 'Explicit consent, weekly cap, instant deletion — PDPL aligned.')}</p></div>
    </div>
  </section>
  <section class="block">
    <h2 class="sec">${bi('قارن الباقات', 'Compare plans')}</h2>
    <p class="sec-sub">${bi('كل الباقات تشمل كرت المحفظة والدائرة الذكية. اختر ما ينمو معك.', 'Every plan includes the wallet card and smart circle. Pick what grows with you.')}</p>
    ${compareTable(key)}
    <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:22px">${others}</div>
  </section>
  <div class="cta-band">
    <h2>${bi('جاهز تترك بصمة؟', 'Ready to leave a mark?')}</h2>
    <p>${bi('ابدأ اليوم بتجربة 14 يومًا — بلا بطاقة، وبلا التزام.', 'Start today with a 14-day trial — no card, no commitment.')}</p>
    <a class="btn gold lg" href="/signup?plan=${key}" data-analytics="signup_start" data-plan="${key}">${bi('سجّل نشاطك الآن ✍️', 'Sign up now ✍️')}</a>
  </div>
</main>` + footer();
}
function compareTable(highlight) {
  const th = ORDER.map(k => `<th class="${k === highlight ? 'hotcol' : ''}">${bi(PLANS[k].ar, PLANS[k].en)}</th>`).join('');
  const rows = FEATURES.map(f => `<tr><td>${bi(f.ar, f.en)}</td>${ORDER.map(k => `<td class="${k === highlight ? 'hotcol' : ''} ${MATRIX[f.k][k] ? 'yes' : 'no'}">${MATRIX[f.k][k] ? '✓' : '—'}</td>`).join('')}</tr>`).join('');
  const br = `<tr><td>${bi('عدد الفروع', 'Branches')}</td>${ORDER.map(k => `<td class="${k === highlight ? 'hotcol' : ''}"><b>${PLANS[k].branches}</b></td>`).join('')}</tr>`;
  const pr = `<tr><td>${bi('السعر الشهري', 'Monthly price')}</td>${ORDER.map(k => `<td class="${k === highlight ? 'hotcol' : ''}"><b>${PLANS[k].m === 0 ? bi('مجانًا', 'Free') : PLANS[k].m + ' ' + bi('ر.س', 'SAR')}</b></td>`).join('')}</tr>`;
  return `<div style="overflow-x:auto"><table class="compare"><thead><tr><th>${bi('الميزة', 'Feature')}</th>${th}</tr></thead><tbody>${pr}${br}${rows}</tbody></table></div>`;
}
function pricingPage() {
  const canonical = `${BASE}/pricing.html`;
  const title = 'الباقات والأسعار — بصمة إبداع | كرت ولاء رقمي من 0 إلى 899 ر.س';
  const desc = 'قارن باقات بصمة إبداع: بذرة مجانًا، أثر 149، إبداع 349، سلاسل 899 ر.س/شهر. كرت ولاء في محفظة الجوال، دائرة ذكية، ربط كاشير، وتقارير. تجربة 14 يومًا.';
  const jsonld = { '@context': 'https://schema.org', '@graph': [org,
    { '@type': 'SoftwareApplication', name: 'بصمة إبداع — Imprint Creative', applicationCategory: 'BusinessApplication', operatingSystem: 'Web', url: canonical,
      offers: { '@type': 'AggregateOffer', lowPrice: '0', highPrice: '899', priceCurrency: 'SAR', offerCount: '4' } },
    breadcrumb([['الرئيسية', BASE + '/'], ['الباقات', canonical]])] };
  const cards = ORDER.map(k => { const p = PLANS[k]; return `<div class="plan-card" style="${p.hot ? '' : 'border-color:var(--line)'}">
    ${p.hot ? `<span class="tag">${bi('الأكثر طلبًا ⭐', 'Most popular ⭐')}</span>` : ''}
    <div class="nm">${bi(p.ar, p.en)}</div><div class="amount">${priceStr(p)}</div>
    ${p.m > 0 ? `<div class="yr">${bi('أو ' + p.y + ' ر.س/سنة', 'or ' + p.y + ' SAR/yr')}</div>` : `<div class="yr">${bi('مجاني للأبد', 'Free forever')}</div>`}
    <ul>${p.hi_ar.slice(0, 5).map((a, i) => `<li>${bi(a, p.hi_en[i])}</li>`).join('')}</ul>
    <a class="btn block ${p.hot ? 'gold' : ''}" href="/plans/${k}.html" data-analytics="plan_view" data-plan="${k}">${bi('التفاصيل ←', 'Details →')}</a>
  </div>`; }).join('');
  return head({ title, desc, canonical, jsonld }) + nav() + `
<main class="wrap">
  <section class="hero"><span class="eyebrow">${bi('أسعار شفافة بالريال السعودي', 'Transparent SAR pricing')}</span>
    <h1>${bi('باقات تنمو مع نشاطك', 'Plans that grow with you')}</h1>
    <p class="lead">${bi('من الانطلاق المجاني إلى السلاسل بلا حدود. بلا عمولة على المكافآت، والسنوي يمنحك شهرين مجانًا.', 'From free startup to unlimited chains. No reward commissions, and yearly gives you two months free.')}</p>
  </section>
  <section class="block"><div class="grid2" style="grid-template-columns:repeat(4,1fr)">${cards}</div></section>
  <section class="block"><h2 class="sec">${bi('المقارنة الكاملة', 'Full comparison')}</h2><p class="sec-sub">${bi('كل ميزة في كل باقة — بوضوح.', 'Every feature in every plan — clearly.')}</p>${compareTable('ibdaa')}</section>
  <div class="cta-band"><h2>${bi('جرّب 14 يومًا مجانًا', 'Try 14 days free')}</h2><p>${bi('بلا بطاقة، وبلا التزام. فعّل باقتك متى شئت.', 'No card, no commitment. Activate your plan anytime.')}</p><a class="btn gold lg" href="/signup" data-analytics="signup_start">${bi('سجّل نشاطك ✍️', 'Sign up ✍️')}</a></div>
</main>` + footer();
}

const POSTS = [
  { slug: 'digital-loyalty-cards-guide', icon: '📲', read: 6,
    title_ar: 'دليل كرت الولاء الرقمي: لماذا تتفوق المحافظ على الكروت الورقية؟', title_en: 'Digital loyalty cards: why wallets beat paper cards',
    desc_ar: 'ما هو كرت الولاء الرقمي في محفظة الجوال، وكيف يزيد زيارات عملائك بلا تطبيق — دليل عملي لأصحاب المقاهي والمتاجر.',
    desc_en: 'What a mobile-wallet loyalty card is and how it lifts repeat visits without an app — a practical guide for cafés and stores.',
    body_ar: `<p>كرت الولاء الورقي يُفقد، يُنسى، ولا يذكّر العميل بشيء. أما الكرت الرقمي فيعيش داخل محفظة الجوال (Google Wallet أو Samsung Wallet) حيث ينظر العميل عشرات المرات يوميًا.</p>
<h2>كيف يعمل؟</h2><p>يمسح العميل رمز QR على الكاشير، فينزل كرت الأختام مباشرة في محفظته خلال ثوانٍ — بلا تطبيق يتعبه وبلا تسجيل معقّد. كل زيارة تُضيف ختمًا، وعند اكتمال العدد يحصل على مكافأته.</p>
<h2>لماذا يزيد الزيارات؟</h2><ul><li>الكرت حاضر دائمًا على شاشة القفل — تذكير بصري دائم.</li><li>الأختام تُرى فورًا، فيشعر العميل بالتقدّم نحو المكافأة.</li><li>لا احتكاك: لا تطبيق، لا ورق، لا نسيان.</li></ul>
<div class="tip">💡 ابدأ ببساطة: كرت أختام واحد ومكافأة واضحة (مثل «قهوة مجانية بعد 8 أختام»). الوضوح يضاعف الالتزام.</div>
<h2>الخصوصية أولًا</h2><p>الكرت الرقمي الحديث يعمل بموافقة صريحة، وبلا تتبّع متطفّل. في بصمة إبداع تُعالَج بيانات الموقع على جهاز العميل نفسه، ويمكنه حذف بياناته فورًا.</p>
<p>الخلاصة: انقل ولاءك إلى المحفظة، واجعل كل زيارة تترك بصمة.</p>`,
    body_en: `<p>Paper loyalty cards get lost, forgotten, and remind the customer of nothing. A digital card lives inside the phone wallet (Google or Samsung Wallet), where customers look dozens of times a day.</p>
<h2>How it works</h2><p>The customer scans a QR at the register and the stamp card lands in their wallet in seconds — no app to install, no complex signup. Each visit adds a stamp; when the count completes, they earn the reward.</p>
<h2>Why it lifts visits</h2><ul><li>The card is always on the lock screen — a constant visual reminder.</li><li>Stamps are visible instantly, so customers feel progress toward the reward.</li><li>No friction: no app, no paper, no forgetting.</li></ul>
<div class="tip">💡 Start simple: one stamp card and a clear reward (e.g. “free coffee after 8 stamps”). Clarity doubles commitment.</div>
<h2>Privacy first</h2><p>A modern digital card runs on explicit consent without invasive tracking. In Imprint Creative, location is processed on the customer’s own device and they can delete their data instantly.</p><p>Bottom line: move your loyalty into the wallet, and let every visit leave a mark.</p>` },
  { slug: 'customer-retention-playbook', icon: '🔁', read: 7,
    title_ar: 'دليل الاحتفاظ بالعملاء: 7 تكتيكات ترفع معدل العودة', title_en: 'Customer retention playbook: 7 tactics that lift return rate',
    desc_ar: 'الاحتفاظ بالعميل أرخص من اكتسابه. سبع تكتيكات عملية — من الأختام إلى الدائرة الذكية — ترفع معدل العودة لمقهاك أو متجرك.',
    desc_en: 'Retention is cheaper than acquisition. Seven practical tactics — from stamps to the smart circle — that lift return rate.',
    body_ar: `<p>اكتساب عميل جديد يكلّف أضعاف الاحتفاظ بعميل حالي. الخبر الجيد: معدل العودة يُقاس ويُحسَّن بأدوات بسيطة.</p>
<h2>١. اجعل المكافأة قريبة وواضحة</h2><p>هدف من 6–8 أختام يشعر العميل أنه قابل للتحقيق قريبًا، فيعود sooner.</p>
<h2>٢. ذكّر في اللحظة المناسبة</h2><p>الدائرة الذكية تُظهر الكرت على شاشة القفل عند اقتراب العميل من فرعك — تذكير سياقي بلا إزعاج.</p>
<h2>٣. كافئ السلاسل</h2><p>سلسلة زيارات أسبوعية 🔥 تحفّز الانتظام. من يزور أسبوعين متتاليين يستحق دفعة إضافية.</p>
<h2>٤. خصّص الرسالة</h2><p>بصمة الذوق تتعلّم صنف العميل المفضّل، فتخاطبه بما يحب لا برسالة عامة.</p>
<h2>٥. فعّل الإحالة</h2><p>عميل سعيد يدعو صديقًا؛ يكسب المُحيل ختمين والمُحال ختمًا. نمو بتكلفة صفرية تقريبًا.</p>
<h2>٦. قِس أسبوعيًا</h2><p>تقرير أسبوعي تلقائي يرصد معدل العودة والخاملين (30 يومًا) لتتصرّف قبل أن يفقدوا.</p>
<h2>٧. احترم الخصوصية</h2><p>موافقة صريحة وحد أسبوعي للإشعارات يبني الثقة — والثقة هي أساس العودة.</p>
<div class="tip">💡 ركّز على عميل واحد يعود مرة إضافية شهريًا؛ الأثر التراكمي على الإيراد هائل.</div>`,
    body_en: `<p>Acquiring a new customer costs multiples of keeping an existing one. The good news: return rate is measurable and improvable with simple tools.</p>
<h2>1. Make the reward close and clear</h2><p>A 6–8 stamp goal feels achievable soon, so customers return sooner.</p>
<h2>2. Remind at the right moment</h2><p>The smart circle shows the card on the lock screen as the customer nears your branch — contextual, not spammy.</p>
<h2>3. Reward streaks</h2><p>A weekly visit streak 🔥 encourages consistency. Two consecutive weeks deserves a boost.</p>
<h2>4. Personalize the message</h2><p>The taste fingerprint learns the customer’s favorite item, so you address what they love.</p>
<h2>5. Enable referrals</h2><p>A happy customer invites a friend; the referrer earns two stamps, the referee one. Near-zero-cost growth.</p>
<h2>6. Measure weekly</h2><p>An automatic weekly report tracks return rate and dormant customers (30 days) so you act before they churn.</p>
<h2>7. Respect privacy</h2><p>Explicit consent and a weekly notification cap build trust — and trust is the foundation of return.</p>
<div class="tip">💡 Focus on one extra visit per customer per month; the cumulative revenue impact is huge.</div>` },
  { slug: 'geofencing-marketing-privacy', icon: '📍', read: 5,
    title_ar: 'التسويق الجغرافي والدائرة الذكية: كيف تنادي عميلك بلا انتهاك خصوصيته؟', title_en: 'Geofencing & the smart circle: greet customers without invading privacy',
    desc_ar: 'كيف تعمل الدائرة الذكية (50–300م) حول فرعك، وكيف تُرسل تنبيهًا سياقيًا بموافقة العميل ومعالجة الموقع على جهازه.',
    desc_en: 'How the smart circle (50–300m) around your branch sends a contextual alert with consent and on-device location.',
    body_ar: `<p>التسويق الجغرافي التقليدي يتتبّع موقع العميل باستمرار — وهذا مقلق وينتهك الخصوصية. الدائرة الذكية تقلب المعادلة.</p>
<h2>كيف تعمل الدائرة الذكية؟</h2><p>تُرسم دائرة غير مرئية (50–300 متر) حول فرعك. عند دخول العميل فيها تُظهر المحفظة الكرت على شاشة القفل برسالتك. المعالجة تتم على جهاز العميل، لا على خوادمنا.</p>
<h2>لماذا هي أفضل؟</h2><ul><li>موافقة صريحة من العميل قبل أي تنبيه.</li><li>لا يُخزَّن موقع العميل على الخادم.</li><li>حد أسبوعي للإشعارات يمنع الإزعاج.</li><li>نصف قطر التنبيه تحدده المحفظة (~100م) بدقة مناسبة.</li></ul>
<h2>نتيجة عملية</h2><p>تنبيه واحد في اللحظة المناسبة («أهلًا سارة، قهوتك المفضّلة على بعد خطوات ☕») يرفع الدخول والفتح دون أن يشعر العميل بالتتبّع.</p>
<div class="tip">💡 اجعل الرسالة قصيرة ودافئة ومخصّصة. الدائرة تنادي، والرسالة تُقنع.</div>
<p>الخصوصية ليست عائقًا أمام التسويق — بل هي ما يجعله مقبولًا وفعّالًا.</p>`,
    body_en: `<p>Traditional geofencing tracks a customer’s location constantly — intrusive and privacy-violating. The smart circle flips the equation.</p>
<h2>How the smart circle works</h2><p>An invisible circle (50–300 meters) is drawn around your branch. When the customer enters it, the wallet shows the card on the lock screen with your message. Processing happens on the customer’s device, not our servers.</p>
<h2>Why it’s better</h2><ul><li>Explicit customer consent before any alert.</li><li>Customer location is not stored on the server.</li><li>A weekly notification cap prevents spam.</li><li>The wallet sets the alert radius (~100m) with suitable accuracy.</li></ul>
<h2>Practical result</h2><p>One alert at the right moment (“Hi Sara, your favorite coffee is steps away ☕”) lifts entries and opens without the customer feeling tracked.</p>
<div class="tip">💡 Keep the message short, warm, and personal. The circle calls; the message convinces.</div><p>Privacy isn’t a barrier to marketing — it’s what makes it acceptable and effective.</p>` }
];
function blogIndex() {
  const canonical = `${BASE}/blog/`;
  const title = 'مدونة بصمة إبداع — ولاء العملاء والتسويق خصوصية أولًا';
  const desc = 'مقالات عملية لأصحاب المقاهي والمتاجر: كروت الولاء الرقمية، الاحتفاظ بالعملاء، والتسويق الجغرافي الذي يحترم الخصوصية.';
  const jsonld = { '@context': 'https://schema.org', '@graph': [org, { '@type': 'Blog', name: 'مدونة بصمة إبداع', url: canonical, publisher: { '@id': BASE + '/#org' } }, breadcrumb([['الرئيسية', BASE + '/'], ['المدونة', canonical]])] };
  const cards = POSTS.map(p => `<a class="post-card" href="/blog/${p.slug}.html" data-analytics="cta_click"><div class="cover">${p.icon}</div><div class="body"><h3>${bi(p.title_ar, p.title_en)}</h3><p>${bi(p.desc_ar, p.desc_en)}</p><div class="meta">${bi('قراءة ' + p.read + ' دقائق', p.read + ' min read')}</div></div></a>`).join('');
  return head({ title, desc, canonical, jsonld }) + nav() + `
<main class="wrap">
  <section class="hero"><span class="eyebrow">${bi('مدونة بصمة إبداع', 'Imprint Creative blog')}</span><h1>${bi('ولاء العملاء، ببساطة', 'Customer loyalty, simplified')}</h1><p class="lead">${bi('أفكار عملية تنمّي زيارات متجرك وتحترم خصوصية عملائك.', 'Practical ideas that grow your store visits and respect customer privacy.')}</p></section>
  <section class="block"><div class="blog-grid">${cards}</div></section>
  <div class="cta-band"><h2>${bi('طبّق ما تقرأه', 'Put it into practice')}</h2><p>${bi('جرّب بصمة إبداع 14 يومًا مجانًا.', 'Try Imprint Creative free for 14 days.')}</p><a class="btn gold lg" href="/signup" data-analytics="signup_start">${bi('سجّل نشاطك ✍️', 'Sign up ✍️')}</a></div>
</main>` + footer();
}
function postPage(p) {
  const canonical = `${BASE}/blog/${p.slug}.html`;
  const jsonld = { '@context': 'https://schema.org', '@graph': [org,
    { '@type': 'Article', headline: p.title_ar, description: p.desc_ar, inLanguage: 'ar', author: { '@id': BASE + '/#org' }, publisher: { '@id': BASE + '/#org' }, mainEntityOfPage: canonical, image: BASE + '/og-image.png', datePublished: '2026-11-26', dateModified: '2026-11-26' },
    breadcrumb([['الرئيسية', BASE + '/'], ['المدونة', BASE + '/blog/'], [p.title_ar, canonical]])] };
  return head({ title: p.title_ar + ' | بصمة إبداع', desc: p.desc_ar, canonical, jsonld, ogType: 'article' }) + nav() + `
<main class="wrap"><article class="post">
  <div class="meta">${bi('مدونة بصمة إبداع · قراءة ' + p.read + ' دقائق', 'Imprint Creative blog · ' + p.read + ' min read')}</div>
  <h1>${bi(p.title_ar, p.title_en)}</h1>
  ${biBlock(p.body_ar, p.body_en)}
  <div class="cta-band" style="margin-top:32px"><h2>${bi('ابدأ بترك بصمة', 'Start leaving a mark')}</h2><p>${bi('كرت ولاء في محفظة الجوال + دائرة ذكية. تجربة 14 يومًا.', 'A wallet loyalty card + smart circle. 14-day trial.')}</p><a class="btn gold lg" href="/signup" data-analytics="signup_start">${bi('سجّل نشاطك ✍️', 'Sign up ✍️')}</a></div>
  <p style="margin-top:20px"><a href="/blog/" style="color:var(--green);font-weight:700">${bi('← كل المقالات', '← All articles')}</a></p>
</article></main>` + footer();
}

function write(rel, content) { const fp = path.join(ROOT, rel); fs.mkdirSync(path.dirname(fp), { recursive: true }); fs.writeFileSync(fp, content, 'utf8'); console.log('wrote', rel, content.length, 'bytes'); }
for (const k of ORDER) write(`plans/${k}.html`, planPage(k));
write('pricing.html', pricingPage());
write('blog/index.html', blogIndex());
for (const p of POSTS) write(`blog/${p.slug}.html`, postPage(p));
console.log('marketing pages generated.');
