'use strict';
/* بصمة إبداع — خادم البوابة (تاجر / مزود / تسجيل ذاتي / كرت العميل)
   لا يضع مفتاح Supabase السري في المتصفح؛ كل النداءات الحساسة تمر من هنا. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const wallet = require('./wallet.js');
const cardart = require('./cardart.js');
const brandart = require('./brandart.js');
const subs = require('./subscription.js');
const samsung = require('./samsung.js');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8010);
const HOST = process.env.HOST || '0.0.0.0';
const SB_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SB_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const SECRET = process.env.PORTAL_SECRET || '';
if (!SB_URL || !SB_KEY || !SECRET) {
  console.error('Missing SUPABASE_URL / SUPABASE_SERVICE_KEY / PORTAL_SECRET');
  if (require.main === module) process.exit(1); else throw new Error('Missing SUPABASE_URL / SUPABASE_SERVICE_KEY / PORTAL_SECRET');
}
/* P0-1: dev OTP is opt-in AND never in production. Production without an SMS sender ⇒ 503, never leak the code. */
const DEV_OTP = process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_OTP === '1';
/* Task-41: وضع تجربة دخول العملاء بالإيميل — يُظهر الكود/الرابط للاختبار. معطّل دائمًا في الإنتاج (مثل DEV_OTP) حتى ربط خدمة بريد حقيقية؛ الإنتاج بلا مُرسل ⇒ 503 لا تسريب. */
const DEV_EMAIL = process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_EMAIL_OTP === '1';
const emailSenderConfigured = () => !!(process.env.BREVO_API_KEY || process.env.RESEND_API_KEY || process.env.SMTP_HOST);
/* P1-3: HMAC-SHA256 with a secret pepper for OTP / access-code hashes (lookup-friendly, unlike bcrypt). */
const PEPPER = process.env.HASH_PEPPER || '';
if (!PEPPER) console.warn('[security] HASH_PEPPER is empty — set a strong secret in production.');
const keyHash = s => crypto.createHmac('sha256', PEPPER).update(String(s)).digest('hex');
/* Task-41: كلمات مرور الدخول الموحّد — scrypt + salt لكل حساب (خادميًا فقط، لا تُرسل للمتصفح). */
function hashPassword(pw) { const salt = crypto.randomBytes(16).toString('hex'); const h = crypto.scryptSync(String(pw), salt, 64).toString('hex'); return `scrypt$${salt}$${h}`; }
function verifyPassword(pw, stored) { try { if (!stored || !stored.startsWith('scrypt$')) return false; const parts = stored.split('$'); const salt = parts[1], h = parts[2]; const test = crypto.scryptSync(String(pw), salt, 64).toString('hex'); return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(test, 'hex')); } catch { return false; } }
/* P1-4: allowed browser origins for state-changing requests (CSRF defense-in-depth). */
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
/* Render يضبط RENDER_EXTERNAL_URL تلقائيًا إلى رابط الخدمة العام؛ نضيفه للأصول المسموحة حتى يعمل CSRF دون ضبط يدوي. */
if (process.env.RENDER_EXTERNAL_URL) { const u = process.env.RENDER_EXTERNAL_URL.trim(); if (u && !ALLOWED_ORIGINS.includes(u)) ALLOWED_ORIGINS.push(u); }
/* Vercel يضبط VERCEL_PROJECT_PRODUCTION_URL / VERCEL_URL تلقائيًا؛ نضيفهما للأصول المسموحة ليعمل CSRF دون ضبط يدوي. */
for (const k of ['VERCEL_PROJECT_PRODUCTION_URL', 'VERCEL_URL']) { const v = (process.env[k] || '').trim(); if (v) { const u = v.startsWith('http') ? v : 'https://' + v; if (!ALLOWED_ORIGINS.includes(u)) ALLOWED_ORIGINS.push(u); } }
/* سلطة المزوّد: الباقات والمزايا المعروفة (لإدارة المصفوفة والتحقّق من المدخلات). */
const PROVIDER_PLANS = ['seed', 'athar', 'ibdaa', 'chains'];
const PROVIDER_FEATURES = ['customers', 'custom_links', 'circle_notifications', 'wallet_passes', 'basic_reports', 'campaigns', 'ai_taste', 'pos_integrations', 'advanced_reports', 'api_access', 'team_roles', 'unlimited_branches', 'custom_card_art', 'gift_stamps', 'group_challenges', 'referrals', 'rewards_market', 'weekly_reports', 'live_queue'];
/* الميزات الحصرية — كتالوج للعرض لدى المزود (اسم/وصف/سعر إضافة مقترح) */
const VIRAL_FEATURES = {
  gift_stamps: { ar: 'إهداء ختم', en: 'Gift a stamp', desc_ar: 'العميل يهدي ختمًا لصديق فيجرب المحل', desc_en: 'Customers gift a stamp to a friend', addon: 49 },
  group_challenges: { ar: 'تحديات جماعية', en: 'Group challenges', desc_ar: 'مكتب/عائلة تتنافس لهدف مشترك', desc_en: 'Teams compete toward a shared goal', addon: 49 },
  referrals: { ar: 'إحالة ثنائية', en: 'Two-sided referral', desc_ar: 'المُحيل والمُحال يكسبان عند أول زيارة', desc_en: 'Both referrer and referee earn on first visit', addon: 79 },
  rewards_market: { ar: 'سوق المكافآت', en: 'Rewards marketplace', desc_ar: 'كتالوج مكافآت متنوّع يُستبدل بالأختام', desc_en: 'A varied rewards catalog redeemable with stamps', addon: 79 },
  weekly_reports: { ar: 'تقرير أسبوعي بالبريد/واتساب', en: 'Weekly email/WhatsApp report', desc_ar: 'ملخص أداء أسبوعي يُرسل لصاحب المتجر تلقائيًا', desc_en: 'Automatic weekly performance digest to the owner', addon: 39 }
};
/* حالة نضج كل ميزة: working = مطبّقة وبوابتها فعلية · base = تعمل للجميع (أساسية) · nominal = اسمية/قريبًا (بلا تنفيذ بعد) */
const FEATURE_STATUS = { customers: 'base', custom_links: 'base', wallet_passes: 'base', circle_notifications: 'working', basic_reports: 'working', campaigns: 'working', pos_integrations: 'working', api_access: 'working', team_roles: 'working', custom_card_art: 'working', unlimited_branches: 'working', ai_taste: 'working', advanced_reports: 'working', gift_stamps: 'working', group_challenges: 'working', referrals: 'working', rewards_market: 'working', weekly_reports: 'working', live_queue: 'working' };

/* سقف الفروع حسب الباقة (سلاسل = غير محدود). يُفرض خادميًا عند إنشاء فرع. */
const BRANCH_CAP = { seed: 1, athar: 3, ibdaa: 10, chains: Infinity };
/* ===== v49: فئات نشاط التجار + عروض التاجر (إدارة داخلية — المرحلة الأولى) =====
   فئة null = غير محددة → السلوك الافتراضي ☕ كما كان (لا تغيير على التجار الحاليين).
   العروض تُدار في بوابة التاجر ويزرعها المزوّد عند التسجيل؛ ظهورها للعميل مرحلة لاحقة. */
const MERCHANT_CATEGORIES = ['cafe', 'bakery', 'salon', 'services', 'retail', 'fitness', 'laundry', 'auto', 'education', 'digital', 'custom'];
const OFFER_TYPES = ['percent', 'fixed', 'bogo', 'free', 'bundle'];
const OFFER_CAP = 50; /* سقف عروض التاجر الواحد — يمنع التضخم غير المقصود */
const cpi = (...c) => String.fromCodePoint(...c);
const CAT_CONF = {
  cafe: { icon: cpi(0x2615), reward: 'قهوتك المختصة مجانًا ☕', circle: 'يا {الاسم}، مرّيت من جنبنا؟ ☕ قهوتك المفضلة تنتظرك', payday: 'يوم الراتب يستاهل ☕ {item} على مزاجك اليوم' },
  bakery: { icon: cpi(0x1F950), reward: 'مخبوزاتك المفضلة مجانًا 🥐', circle: 'يا {الاسم}، مرّيت من جنبنا؟ 🥐 مخبوزاتنا الطازجة تنتظرك', payday: 'يوم الراتب يستاهل 🥐 {item} طازج على مزاجك اليوم' },
  salon: { icon: cpi(0x2702, 0xFE0F), reward: 'خدمة مجانية عند اكتمال الأختام ✂️', circle: 'يا {الاسم}، مرّيت من جنبنا؟ ✂️ إطلالتك تستاهل العناية', payday: 'يوم الراتب يستاهل ✂️ {item} تليق بك اليوم' },
  services: { icon: cpi(0x1F4C4), reward: 'خصم على معاملتك القادمة 📄', circle: 'يا {الاسم}، مرّيت من جنبنا؟ 📄 معاملاتك ننجزها بسرعة', payday: 'يوم الراتب يستاهل 📄 أنجز {item} اليوم' },
  retail: { icon: cpi(0x1F6CD, 0xFE0F), reward: 'خصم على مشترياتك القادمة 🛍️', circle: 'يا {الاسم}، مرّيت من جنبنا؟ 🛍️ جديدنا وصل المتجر', payday: 'يوم الراتب يستاهل 🛍️ {item} على مزاجك اليوم' },
  fitness: { icon: cpi(0x1F4AA), reward: 'حصة تدريبية مجانية 💪', circle: 'يا {الاسم}، مرّيت من جنبنا؟ 💪 حصتك تنتظرك', payday: 'يوم الراتب يستاهل 💪 استثمر في {item} اليوم' },
  laundry: { icon: cpi(0x1F9FA), reward: 'غسلة مجانية عند اكتمال الأختام 🧺', circle: 'يا {الاسم}، مرّيت من جنبنا؟ 🧺 ملابسك تستاهل النظافة', payday: 'يوم الراتب يستاهل 🧺 {item} نظيف اليوم' },
  auto: { icon: cpi(0x1F697), reward: 'خدمة مجانية عند اكتمال الأختام 🚗', circle: 'يا {الاسم}، مرّيت من جنبنا؟ 🚗 سيارتك تستاهل العناية', payday: 'يوم الراتب يستاهل 🚗 اعتنِ بـ{item} اليوم' },
  education: { icon: cpi(0x1F393), reward: 'حصة مجانية عند اكتمال الأختام 🎓', circle: 'يا {الاسم}، مرّيت من جنبنا؟ 🎓 مقعدك ينتظرك', payday: 'يوم الراتب يستاهل 🎓 استثمر في {item} اليوم' },
  digital: { icon: cpi(0x1F4F1), reward: 'خدمة مجانية عند اكتمال الأختام 📱', circle: 'يا {الاسم}، مرّيت من جنبنا؟ 📱 خدماتنا الرقمية بانتظارك', payday: 'يوم الراتب يستاهل 📱 رقّم {item} اليوم' },
  custom: { icon: cpi(0x2B50), reward: 'مكافأة عند اكتمال الأختام ⭐', circle: 'يا {الاسم}، مرّيت من جنبنا؟ ⭐ ننتظر زيارتك', payday: 'يوم الراتب يستاهل ⭐ {item} على مزاجك اليوم' }
};
function categoryDefaults(cat) { return CAT_CONF[cat] || CAT_CONF.cafe; }
/* كتالوج عروض الزرع — مفاتيح ثابتة يطابقها الخادم (لا نص حر من المتصفح عند الزرع) */
const OFFER_CATALOG = {
  cafe: [
    { key: 'cafe-pct10', type: 'percent', value: '10', title: 'خصم 10٪ على المشروبات', description: 'خصم 10٪ على جميع المشروبات الساخنة والباردة', days: 30 },
    { key: 'cafe-bogo', type: 'bogo', value: '1 + 1', title: 'اشترِ قهوة واحصل على الثانية مجانًا', description: 'عند شراء أي قهوة مختصة، الثانية مجانًا', days: 30 },
    { key: 'cafe-free', type: 'free', value: 'حلا', title: 'حلا مجاني مع المشروبات الكبيرة', description: 'قطعة حلا مجانية مع أي مشروب حجم كبير', days: 30 },
    { key: 'cafe-bundle', type: 'bundle', value: 'باقة الصباح', title: 'باقة الصباح: قهوة + كرواسون', description: 'قهوة مختصة مع كرواسون طازج بسعر خاص', days: 30 }
  ],
  bakery: [
    { key: 'bakery-bogo', type: 'bogo', value: '1 + 1', title: 'اشترِ 1 واحصل على 1 مجانًا', description: 'على أصناف المخبوزات المختارة', days: 30 },
    { key: 'bakery-pct10', type: 'percent', value: '10', title: 'خصم 10٪ على الطلبات', description: 'خصم 10٪ على طلبات المخبز والحلويات', days: 30 },
    { key: 'bakery-free', type: 'free', value: 'قطعة مجانية', title: 'قطعة مجانية مع الطلبات 50 ر.س فأكثر', description: 'قطعة مختارة مجانية عند بلوغ الطلب 50 ر.س', days: 30 },
    { key: 'bakery-bundle', type: 'bundle', value: 'صينية مناسبات', title: 'صينية مناسبات بسعر خاص', description: 'صينية حلويات للمناسبات بسعر مخفّض', days: 30 }
  ],
  salon: [
    { key: 'salon-pct20', type: 'percent', value: '20', title: 'خصم 20٪ على الخدمات', description: 'خصم 20٪ على خدمات القص والتصفيف والعناية', days: 30 },
    { key: 'salon-free', type: 'free', value: 'ترطيب', title: 'ترطيب مجاني مع أي خدمة', description: 'جلسة ترطيب مجانية مع أي خدمة مدفوعة', days: 30 },
    { key: 'salon-bogo', type: 'bogo', value: '1 + 1', title: 'احجز خدمة واحصل على الثانية مجانًا', description: 'على الخدمات المختارة — حسب توفر المواعيد', days: 30 },
    { key: 'salon-bundle', type: 'bundle', value: 'باقة العروس', title: 'باقة العروس الكاملة بسعر خاص', description: 'تجهيز كامل للعروس بسعر باقة مخفّض', days: 30 }
  ],
  services: [
    { key: 'services-pct15', type: 'percent', value: '15', title: 'خصم 15٪ على المعاملة القادمة', description: 'خصم 15٪ على المعاملة التالية بعد اكتمال الحالية', days: 30 },
    { key: 'services-free', type: 'free', value: 'معاملة', title: 'معاملة مجانية عند إنجاز 5 معاملات', description: 'معاملة سادسة مجانية لكل 5 معاملات منجزة', days: 30 },
    { key: 'services-fixed50', type: 'fixed', value: '50', title: 'خصم 50 ر.س على باقة الخدمات', description: 'خصم 50 ر.س عند طلب باقة خدمات متعددة', days: 30 },
    { key: 'services-bundle', type: 'bundle', value: 'باقة إنجاز الأسرة', title: 'باقة إنجاز الأسرة — معاملات متعددة بسعر واحد', description: 'معاملات أفراد الأسرة في باقة واحدة بسعر مخفّض', days: 30 }
  ],
  retail: [
    { key: 'retail-pct15', type: 'percent', value: '15', title: 'خصم 15٪ على المشتريات', description: 'خصم 15٪ على أصناف مختارة من المتجر', days: 30 },
    { key: 'retail-fixed30', type: 'fixed', value: '30', title: 'خصم 30 ر.س عند الشراء بـ 200 ر.س فأكثر', description: 'خصم 30 ر.س للطلبات التي تبلغ 200 ر.س فأكثر', days: 30 },
    { key: 'retail-bogo', type: 'bogo', value: '1 + 1', title: 'اشترِ قطعة واحصل على الثانية مجانًا', description: 'على أصناف مختارة — الأقل سعرًا مجانًا', days: 30 },
    { key: 'retail-bundle', type: 'bundle', value: 'باقة الموسم', title: 'باقة الموسم — أصناف مختارة بسعر خاص', description: 'مجموعة أصناف موسمية بسعر باقة مخفّض', days: 30 }
  ],
  fitness: [
    { key: 'fitness-free', type: 'free', value: 'حصة تجريبية', title: 'حصة تجريبية مجانية', description: 'حصة تدريبية تجريبية مجانية للزوار الجدد', days: 30 },
    { key: 'fitness-pct20', type: 'percent', value: '20', title: 'خصم 20٪ على الاشتراك الشهري', description: 'خصم 20٪ على الاشتراك الشهري الجديد', days: 30 },
    { key: 'fitness-fixed100', type: 'fixed', value: '100', title: 'خصم 100 ر.س على الاشتراك السنوي', description: 'خصم 100 ر.س عند الاشتراك السنوي', days: 30 },
    { key: 'fitness-bundle', type: 'bundle', value: 'باقة الشهرين', title: 'اشتراك شهرين بسعر شهر', description: 'اشترك شهرين واحصل على الشهر الثاني مجانًا', days: 30 }
  ],
  laundry: [
    { key: 'laundry-pct15', type: 'percent', value: '15', title: 'خصم 15٪ على الغسيل', description: 'خصم 15٪ على خدمات الغسيل والكي', days: 30 },
    { key: 'laundry-free', type: 'free', value: 'غسلة', title: 'غسلة مجانية عند 5 غسلات', description: 'غسلة سادسة مجانية لكل 5 غسلات', days: 30 },
    { key: 'laundry-fixed25', type: 'fixed', value: '25', title: 'خصم 25 ر.س على الباقة الشهرية', description: 'خصم 25 ر.س عند الاشتراك في الباقة الشهرية', days: 30 },
    { key: 'laundry-bundle', type: 'bundle', value: 'الباقة الشهرية', title: 'باقة غسيل شهرية بسعر خاص', description: 'عدد غسلات شهري ثابت بسعر مخفّض', days: 30 }
  ],
  auto: [
    { key: 'auto-pct15', type: 'percent', value: '15', title: 'خصم 15٪ على الصيانة', description: 'خصم 15٪ على خدمات الصيانة الدورية', days: 30 },
    { key: 'auto-free', type: 'free', value: 'غسيل', title: 'غسيل مجاني مع تغيير الزيت', description: 'غسيل خارجي مجاني مع كل تغيير زيت', days: 30 },
    { key: 'auto-fixed50', type: 'fixed', value: '50', title: 'خصم 50 ر.س على الباقة الشاملة', description: 'خصم 50 ر.س على باقة الفحص والصيانة الشاملة', days: 30 },
    { key: 'auto-bundle', type: 'bundle', value: 'باقة العناية', title: 'باقة العناية الشاملة بسعر خاص', description: 'فحص + صيانة + غسيل في باقة واحدة', days: 30 }
  ],
  education: [
    { key: 'education-free', type: 'free', value: 'حصة تجريبية', title: 'حصة تجريبية مجانية', description: 'حصة تجريبية مجانية قبل التسجيل', days: 30 },
    { key: 'education-pct20', type: 'percent', value: '20', title: 'خصم 20٪ على الدورة', description: 'خصم 20٪ على رسوم الدورة القادمة', days: 30 },
    { key: 'education-fixed100', type: 'fixed', value: '100', title: 'خصم 100 ر.س على التسجيل المبكر', description: 'خصم 100 ر.س للتسجيل قبل بدء الدورة', days: 30 },
    { key: 'education-bundle', type: 'bundle', value: 'باقة الفصل', title: 'باقة الفصل الدراسي كاملة بسعر خاص', description: 'جميع حصص الفصل بسعر باقة مخفّض', days: 30 }
  ],
  digital: [
    { key: 'digital-pct20', type: 'percent', value: '20', title: 'خصم 20٪ على الباقات', description: 'خصم 20٪ على باقات الخدمات الرقمية', days: 30 },
    { key: 'digital-free', type: 'free', value: 'تجربة أسبوع', title: 'تجربة مجانية لمدة أسبوع', description: 'أسبوع تجربة مجاني كامل قبل الاشتراك', days: 30 },
    { key: 'digital-fixed50', type: 'fixed', value: '50', title: 'خصم 50 ر.س على الاشتراك السنوي', description: 'خصم 50 ر.س عند الاشتراك السنوي', days: 30 },
    { key: 'digital-bundle', type: 'bundle', value: 'باقة الأعمال', title: 'باقة الأعمال — خدمات متعددة بسعر واحد', description: 'حزمة خدمات رقمية للأعمال بسعر مخفّض', days: 30 }
  ],
  custom: [
    { key: 'custom-pct10', type: 'percent', value: '10', title: 'خصم 10٪ على الطلبات', description: 'خصم 10٪ على طلبات العملاء', days: 30 },
    { key: 'custom-bogo', type: 'bogo', value: '1 + 1', title: 'اشترِ 1 واحصل على 1 مجانًا', description: 'عرض اشترِ 1 واحصل على 1 على أصناف مختارة', days: 30 },
    { key: 'custom-free', type: 'free', value: 'هدية', title: 'هدية مجانية مع أول زيارة', description: 'هدية ترحيبية مجانية لكل عميل جديد', days: 30 },
    { key: 'custom-bundle', type: 'bundle', value: 'باقة خاصة', title: 'باقة خاصة بسعر مميز', description: 'مجموعة خدمات/أصناف في باقة بسعر مخفّض', days: 30 }
  ]
};
function parseCategoryBody(b) {
  const out = { category: null, category_label: null };
  if (b.category !== undefined && b.category !== null && String(b.category).trim() !== '') {
    const c = String(b.category).trim();
    if (!MERCHANT_CATEGORIES.includes(c)) return { error: 'فئة النشاط غير صالحة' };
    out.category = c;
    if (c === 'custom') {
      const lbl = String(b.category_label || '').trim();
      if (lbl.length > 40) return { error: 'اسم النشاط المخصص 40 حرفًا كحد أقصى' };
      out.category_label = lbl || null;
    }
  }
  return out;
}
/* تخمين الفئة من نوع النشاط النصي في التسجيل الذاتي (يقبل تجاوزًا صريحًا من المزوّد) */
function guessCategory(text) {
  const t = String(text || '').toLowerCase();
  if (/مقه|كافيه|قهو|cafe|coffee/.test(t)) return 'cafe';
  if (/مخبز|حلويات|كيك|bakery|sweets/.test(t)) return 'bakery';
  if (/صالون|تجميل|حلاق|salon|barber|beauty/.test(t)) return 'salon';
  if (/خدمات|مكتب|معقب|services|office/.test(t)) return 'services';
  if (/تجزئة|متجر|محل|retail|shop|store/.test(t)) return 'retail';
  if (/رياض|لياقة|نادي|gym|fitness/.test(t)) return 'fitness';
  if (/مغسل|غسيل|laundry/.test(t)) return 'laundry';
  if (/سيار|ورشة|auto|car|workshop/.test(t)) return 'auto';
  if (/تعليم|تدريب|معهد|مدرسة|education|training|course/.test(t)) return 'education';
  if (/رقم|تطبيق|برمج|digital|software|app/.test(t)) return 'digital';
  return null;
}
function validDateStr(s) { const d = new Date(s + 'T00:00:00Z'); return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; }
function dateDiffDays(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000); }
function addDaysDate(s, n) { return new Date(new Date(s + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10); }
/* حالة العرض تُحسب خادميًا بتوقيت الرياض حتى تتفق كل الأجهزة */
function offerStatus(row, today) {
  if (!row.active) return 'paused';
  if (row.start_date && today < row.start_date) return 'scheduled';
  if (row.end_date && today > row.end_date) return 'ended';
  return 'active';
}
function decorateOffer(row, today) {
  const status = offerStatus(row, today);
  const days_left = (status === 'active' && row.end_date) ? dateDiffDays(today, row.end_date) : null;
  return { ...row, status, days_left };
}
function offerStats(rows) {
  const s = { total: rows.length, active: 0, scheduled: 0, ended: 0, paused: 0 };
  for (const r of rows) s[r.status] = (s[r.status] || 0) + 1;
  return s;
}
/* تحقق حقول العرض — يُستخدم للإنشاء والتعديل (existing=null للإنشاء). الحقول الاختيارية تقبل null للمسح. */
function buildOfferFields(b, existing) {
  const fields = {};
  const prov = k => b[k] !== undefined;
  const type = prov('type') ? String(b.type == null ? '' : b.type).trim() : (existing ? existing.type : null);
  if (!type || !OFFER_TYPES.includes(type)) return { error: 'نوع العرض غير صالح' };
  if (prov('type') || !existing) fields.type = type;
  if (prov('title') || !existing) {
    const title = String(b.title == null ? '' : b.title).trim();
    if (title.length < 2 || title.length > 120) return { error: 'عنوان العرض بين حرفين و120 حرفًا' };
    fields.title = title;
  }
  if (prov('description')) fields.description = String(b.description == null ? '' : b.description).trim().slice(0, 300) || null;
  if (prov('value') || !existing) {
    const raw = b.value == null ? '' : String(b.value).trim();
    if (type === 'percent') {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 90) return { error: 'نسبة الخصم عدد صحيح بين 1 و90' };
      fields.value = String(n);
    } else if (type === 'fixed') {
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0 || n > 100000) return { error: 'مبلغ الخصم بين 1 و100000 ر.س' };
      fields.value = String(Math.round(n * 100) / 100);
    } else if (type === 'bogo') {
      fields.value = (raw || '1 + 1').slice(0, 40);
    } else {
      fields.value = raw.slice(0, 60) || null;
    }
  }
  const today = riyadhDateStr();
  let start = existing ? existing.start_date : today;
  if (prov('start_date')) start = (b.start_date == null || String(b.start_date).trim() === '') ? today : String(b.start_date).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !validDateStr(start)) return { error: 'تاريخ البدء غير صالح (YYYY-MM-DD)' };
  if (prov('start_date') || !existing) fields.start_date = start;
  if (prov('end_date') || !existing) {
    if (b.end_date == null || String(b.end_date).trim() === '') fields.end_date = null;
    else {
      const end = String(b.end_date).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(end) || !validDateStr(end)) return { error: 'تاريخ الانتهاء غير صالح (YYYY-MM-DD)' };
      if (end < start) return { error: 'تاريخ الانتهاء قبل تاريخ البدء' };
      if (dateDiffDays(start, end) > 366) return { error: 'مدة العرض سنة واحدة كحد أقصى' };
      fields.end_date = end;
    }
  }
  if (prov('active') || !existing) fields.active = b.active === undefined ? true : !!b.active;
  /* v51: العرض الخاطف — مدة بالدقائق 15–60 أو null لعرض عادي */
  if (prov('flash_minutes')) {
    if (b.flash_minutes == null || String(b.flash_minutes).trim() === '') fields.flash_minutes = null;
    else { const n = Number(b.flash_minutes); if (!Number.isInteger(n) || n < 15 || n > 60) return { error: 'مدة العرض الخاطف بين 15 و60 دقيقة' }; fields.flash_minutes = n; }
  }
  return { fields };
}
async function resolveOfferBranch(mid, v) {
  if (v === undefined || v === null || String(v).trim() === '') return { value: null };
  const id = String(v).trim();
  if (!/^[0-9a-f-]{36}$/.test(id)) return { error: 'معرّف الفرع غير صالح' };
  const rows = await scoped(mid, `branches?merchant_id=eq.${mid}&id=eq.${id}&select=id`);
  if (!rows.length) return { error: 'الفرع غير تابع لمتجرك' };
  return { value: id };
}
async function countOffers(mid) { const rows = await scoped(mid, `merchant_offers?merchant_id=eq.${mid}&select=id`); return (rows || []).length; }
/* ===== v51: عروض العميل + الإهداء الثنائي + العرض الخاطف + عرض الذوق ===== */
/* شكل العرض الآمن للعميل — بلا حقول داخلية (active/created_at/merchant_id). */
function publicOffer(r) {
  return { id: r.id, type: r.type, title: r.title, description: r.description || null, value: r.value || null, end_date: r.end_date || null, days_left: r.days_left != null ? r.days_left : null, flash_minutes: r.flash_minutes || null, branch_id: r.branch_id || null };
}
/* العروض النشطة فقط لتاجر (بتوقيت الرياض)، مُصفّاة للفرع: عرض بلا فرع = كل الفروع. */
async function activeOffersFor(mid, branchId) {
  const rows = await one(`merchant_offers?merchant_id=eq.${mid}&active=eq.true&select=*&order=created_at.desc`);
  const today = riyadhDateStr();
  const dec = (rows || []).map(r => decorateOffer(r, today)).filter(r => r.status === 'active');
  const filtered = branchId ? dec.filter(r => !r.branch_id || r.branch_id === branchId) : dec;
  return filtered.map(publicOffer);
}
/* خ-3: ترشيح عرض حسب الصنف المفضّل — مطابقة كلمات مفتاحية، وإلا أول عرض نشط بصياغة ألطف. */
function pickRecommended(offers, favoriteItem) {
  if (!favoriteItem || !offers.length) return null;
  const fav = String(favoriteItem).trim(); const fl = fav.toLowerCase();
  const tokens = fl.split(/\s+/).filter(w => w.length > 1);
  let best = null, bestScore = 0;
  for (const o of offers) {
    const hay = ((o.title || '') + ' ' + (o.description || '') + ' ' + (o.value || '')).toLowerCase();
    let score = hay.includes(fl) ? 3 : 0;
    for (const tk of tokens) if (hay.includes(tk)) score += 1;
    if (score > bestScore) { bestScore = score; best = o; }
  }
  if (best && bestScore > 0) return { offer: best, matched: true, reason_item: fav };
  return { offer: offers[0], matched: false, reason_item: fav };
}
/* حزمة عروض العميل: العروض النشطة + المقترح حسب الذوق (إن فعّلت الميزة ولم يُوقفها العميل) + الخاطف الحي. */
async function customerOffersBundle(mid, customerId, cardId, branchId) {
  const out = { offers: [], recommended_offer: null, flash_offers: [], offers_personalized: true };
  try {
    out.offers = await activeOffersFor(mid, branchId);
    let fav = null;
    if (customerId) {
      try { const cust = await one(`customers?id=eq.${customerId}&select=favorite_item,offers_personalized`); const c = cust && cust[0]; if (c) { fav = c.favorite_item; out.offers_personalized = c.offers_personalized !== false; } } catch {}
    }
    try { const m = await merchantOr404(mid); const f = await featuresFor(m.plan, m.id); if (f.ai_taste && fav && out.offers_personalized && out.offers.length) out.recommended_offer = pickRecommended(out.offers, fav); } catch {}
    try {
      const now = new Date().toISOString();
      const claims = await one(`flash_claims?card_id=eq.${cardId}&expires_at=gt.${now}&select=*&order=expires_at.desc&limit=5`);
      if (claims && claims.length) {
        const ids = [...new Set(claims.map(c => c.offer_id))];
        const orows = await one(`merchant_offers?id=in.(${ids.join(',')})&select=*`);
        const omap = {}; for (const o of orows || []) omap[o.id] = o;
        const today = riyadhDateStr();
        for (const cl of claims) { const o = omap[cl.offer_id]; if (o && offerStatus(o, today) === 'active') out.flash_offers.push({ ...publicOffer(decorateOffer(o, today)), expires_at: cl.expires_at, claim_id: cl.id }); }
      }
    } catch {}
  } catch {}
  return out;
}
/* خ-2: لحظة دخول الدائرة (بعد نجاح التسجيل) — ننشئ/نعيد مطالبة عرض خاطف نشط للفرع. يحترم سقف الدائرة itself. */
async function maybeClaimFlash(mid, cardId, branchId) {
  try {
    const rows = await one(`merchant_offers?merchant_id=eq.${mid}&active=eq.true&flash_minutes=not.is.null&select=*`);
    const today = riyadhDateStr();
    const active = (rows || []).map(r => decorateOffer(r, today)).filter(r => r.status === 'active' && (!r.branch_id || r.branch_id === branchId));
    if (!active.length) return [];
    const now = new Date(); const claimed = [];
    for (const o of active.slice(0, 3)) {
      let claim = (await one(`flash_claims?card_id=eq.${cardId}&offer_id=eq.${o.id}&expires_at=gt.${now.toISOString()}&select=*&limit=1`))[0];
      if (!claim) {
        const exp = new Date(now.getTime() + o.flash_minutes * 60000).toISOString();
        claim = (await one('flash_claims', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, card_id: cardId, offer_id: o.id, branch_id: branchId || null, expires_at: exp } }))[0];
        try { await one('audit_log', { method: 'POST', body: { merchant_id: mid, actor: 'customer', action: 'flash_claim', entity: 'flash_claims', entity_id: claim.id, details: { offer_id: o.id, minutes: o.flash_minutes } } }); } catch {}
        /* v57: تنبيه العرض الخاطف لحظة المطالبة (مرة لكل عرض في 30 دقيقة). */
        await soft('push.flash_offer', () => pushFlashOffer(mid, cardId, o));
      }
      claimed.push({ ...publicOffer(o), expires_at: claim.expires_at, claim_id: claim.id });
    }
    return claimed;
  } catch { return []; }
}
/* زرع عروض الكتالوج لتاجر — المفاتيح فقط من المتصفح، والنصوص من الخادم */
async function seedOffersFor(mid, category, keys, branchId) {
  const cat = MERCHANT_CATEGORIES.includes(category) ? category : 'custom';
  const catalog = OFFER_CATALOG[cat] || [];
  const want = Array.isArray(keys) ? keys.map(String) : [];
  const picked = catalog.filter(o => want.includes(o.key));
  if (!picked.length) return [];
  const today = riyadhDateStr();
  const rows = picked.map(o => ({ merchant_id: mid, branch_id: branchId || null, type: o.type, title: o.title, description: o.description || null, value: o.value || null, start_date: today, end_date: addDaysDate(today, o.days || 30), active: true }));
  return (await one('merchant_offers', { method: 'POST', prefer: 'return=representation', body: rows })) || [];
}
/* Task-39 (المرحلة 1): إصدار التطبيق + مهلة احتفاظ المؤرشفات (30 يومًا) ثم حذف نهائي آمن. */
const APP_VERSION = 'v82.8';
const ORDER_READY_VIBRATE = Array.from({ length: 8 }, () => [450, 250, 450, 250, 450, 250, 450, 1250]).flat();
const ARCHIVE_RETENTION_DAYS = 30;
/* Task-40 (مرحلة الدفع): باقات وأسعار + تحويل بنكي (بلا بوابات عالمية). السنوي = شهران مجانًا. */
const PLANS = {
  seed: { ar: 'بذرة', en: 'Seed', monthly: 0, yearly: 0, tag_ar: 'للانطلاق المجاني', tag_en: 'Free to start' },
  athar: { ar: 'أثر', en: 'Athar', monthly: 149, yearly: 1490, tag_ar: 'للمتاجر النامية', tag_en: 'For growing stores' },
  ibdaa: { ar: 'إبداع', en: 'Ibdaa', monthly: 349, yearly: 3490, tag_ar: 'الأكثر طلبًا', tag_en: 'Most popular' },
  chains: { ar: 'سلاسل', en: 'Chains', monthly: 899, yearly: 8990, tag_ar: 'للسلاسل والفروع', tag_en: 'For chains' }
};
const TRIAL_DAYS = 14;
const payReqIp = new Map(); /* حد طلبات الدفع: 10/ساعة لكل IP */
const signupIp = new Map(); /* حد التسجيل الذاتي: 6/ساعة لكل IP */
/* ---------------- v60: تذكيرات الاشتراك (بريد + واتساب) ---------------- */
/* v71: المراحل مرتّبة بترتيب دورة الحياة — المؤشر لا يرجع للخلف أبدًا.
   trial_3/renew_* جديدة: التذكيرات كانت تغطي التجربة والانتهاء، ولا تغطي نهاية العقد المدفوع. */
const REMINDER_STAGES = ['trial_started', 'trial_7', 'trial_3', 'trial_1', 'grace_note', 'expired_1', 'expired_7', 'expired_14', 'renew_7', 'renew_3', 'renew_1'];
function stageIndex(stage) { const i = REMINDER_STAGES.indexOf(stage); return i < 0 ? 0 : i + 1; }
/* ═══════════════════════════════════════════════════════════════════════════
   v71 · أتمتة دورة الاشتراك — كل شيء مشتق من التواريخ، لا من ضغط زر.
   المبدأ: المرحلة تُحسب من الحالة الفعلية، وتُرسل مرة واحدة فقط لكل دورة.
   ═══════════════════════════════════════════════════════════════════════════ */
/* إشعار للمزوّد (يظهر في لوحة القيادة) — لا يُفشل أي عملية إن تعذّر تسجيله */
async function providerAlert(kind, title, body, opts) {
  const o = opts || {};
  try {
    await one('provider_alerts', { method: 'POST', body: { merchant_id: o.merchant_id || null, kind, title, body: body || null, amount: o.amount ?? null, meta: o.meta || null } });
  } catch (e) { console.error('[provider_alert]', e && e.message); }
}
/* يوم التجديد الفعلي: نحافظ على يوم الشهر الأصلي (٣١ → آخر يوم في الشهر القصير) */
function addMonthsAnchored(fromISO, months, anchorDay) {
  const d = new Date(fromISO); const day = anchorDay || d.getUTCDate();
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return target.toISOString();
}
/* نهاية الدورة القادمة من العقد الحالي (لا من لحظة الدفع) — فلا تنقص أيام ولا تتراكم */
function nextPeriodEnd(m, nowISO) {
  const cycle = m.subscription_cycle === 'yearly' ? 'yearly' : 'monthly';
  const cur = m.subscription_ends_at ? new Date(m.subscription_ends_at) : null;
  const baseISO = (cur && cur.getTime() > new Date(nowISO).getTime()) ? cur.toISOString() : nowISO;
  if (cycle === 'yearly') return addMonthsAnchored(baseISO, 12, m.cycle_anchor_day || null);
  if (m.cycle_anchor_day) return addMonthsAnchored(baseISO, 1, m.cycle_anchor_day);
  return addDaysISO(new Date(baseISO), 30);
}
/* مرحلة التذكير المستحقة الآن — تعمل على التجربة والسارية والسماح والمنتهية */
function stageForAny(sub) {
  if (!sub) return null;
  const D = (sub.days_left === null || sub.days_left === undefined) ? null : sub.days_left;
  if (sub.state === 'trial') {
    if (D === null) return null;
    /* نوافذ لا لحظات: لو فات يومٌ بسبب تعطّل أو نشر، يبقى التذكير مستحقًا بدل أن يضيع */
    if (D <= 1) return 'trial_1';
    if (D <= 3) return 'trial_3';
    if (D <= 7) return 'trial_7';
    return null;
  }
  if (sub.state === 'active') {
    if (D === null) return null;   /* عقد بلا تاريخ نهاية: لا تذكير (وتظهر للمزوّد كتنبيه) */
    if (D <= 1) return 'renew_1';
    if (D <= 3) return 'renew_3';
    if (D <= 7) return 'renew_7';
    return null;
  }
  if (sub.state === 'grace') return 'grace_note';
  if (sub.state === 'expired') {
    const s = sub.days_since || 0;
    if (s <= 2) return 'expired_1';
    if (s <= 8) return 'expired_7';
    if (s <= 15) return 'expired_14';
    return null; /* بعد أسبوعين: صمت كامل — لا إزعاج */
  }
  return null;
}
/* ═══════════════════════════════════════════════════════════════════════════
   runAutomation — المحرك الوحيد. يعمل من cron كل ساعة، ومن الزر اليدوي.
   الخطوات بالترتيب: (١) ترقية المجاني إلى تجربة (٢) إعادة ضبط المرحلة عند تجديد
   (٣) التجديد التلقائي للنقد المسبق (٤) إرسال التذكيرات المستحقة (٥) إشعارك أنت.
   ═══════════════════════════════════════════════════════════════════════════ */
async function runAutomation(base, opts) {
  const dry = !!(opts && opts.dry);
  const nowISO = new Date().toISOString();
  const out = { started_trials: [], auto_renewed: [], reminders: [], skipped: [], alerts: [], dry };
  const ms = (await one('merchants?select=*&archived_at=is.null&status=in.(trial,active)&limit=1000').catch(() => [])) || [];

  for (const mm of ms) {
    /* (١) ترقية تلقائية: مجاني (بلا نهاية) + مفتاح تجربة ← تجربة ١٤ يومًا
       هذه هي الأتمتة التي تجعل «انتهى اشتراك الكافيه» قابلة للحدوث أصلًا. */
    if (mm.plan !== 'seed' && !mm.subscription_ends_at && !mm.trial_ends_at) {
      const started = mm.trial_started_at || mm.created_at || nowISO;
      const ends = addDaysISO(new Date(started), TRIAL_DAYS);
      {
        if (!dry) {
          await one(`merchants?id=eq.${mm.id}`, { method: 'PATCH', body: { status: 'trial', trial_started_at: started, trial_ends_at: ends, renewal_reminder_stage: 0 } }).catch(() => {});
          await one('subscription_reminders', { method: 'POST', body: { merchant_id: mm.id, stage: 'trial_started', channel: 'system', meta: { auto: true, trial_ends_at: ends } } }).catch(() => {});
          await logAccountEvent(mm.id, 'trial_started', 'system:automation', null, { trial_ends_at: ends }).catch(() => {});
          await providerAlert('trial_started', `بدأت تجربة ${mm.name}`, `١٤ يومًا تنتهي ${ends.slice(0, 10)} — تابع الموقع ورابط الزبائن.`, { merchant_id: mm.id });
        }
        out.started_trials.push({ id: mm.id, name: mm.name, ends });
      }
    }

    const sub = subs.computeSubscription(mm);
    const cur = Number(mm.renewal_reminder_stage || 0);

    /* (٢) تجديد حقيقي حدث (نهاية العقد تحرّكت للأمام) ← صفّر مؤشر المراحل
       حتى تُرسل تذكيرات الدورة الجديدة في وقتها. */
    const stage = stageForAny(sub);
    if (!stage && (sub.state === 'active' || sub.state === 'trial') && cur > 0) {
      const lastSent = Number(mm.renewal_reminder_stage || 0);
      const looksReset = lastSent >= 1 && (sub.days_left ?? 0) > 20;
      if (looksReset && !dry) await one(`merchants?id=eq.${mm.id}`, { method: 'PATCH', body: { renewal_reminder_stage: 0 } }).catch(() => {});
    }
    if (!stage) continue;

    /* (٣) طلب تجديد تلقائي: مع التحويل البنكي لا يمكن «سحب» مبلغ،
       فالمهمة الآلية هي إصدار طلب الدفع نفسه عند بداية السماح/الانتهاء،
       فيجد التاجر رابطًا ومبلغًا جاهزين، ويجده المزوّد في اللوحة. */
    if ((sub.state === 'grace' || (sub.state === 'expired' && (sub.days_since || 0) <= 2)) && mm.auto_renew !== false && PLANS[mm.plan] && PLANS[mm.plan].monthly) {
      const open = (await one(`payment_requests?merchant_id=eq.${mm.id}&status=eq.pending&select=id,created_at&order=created_at.desc&limit=1`).catch(() => [])) || [];
      if (!open.length) {
        const cycle = mm.subscription_cycle === 'yearly' ? 'yearly' : 'monthly';
        const amount = cycle === 'yearly' ? PLANS[mm.plan].yearly : PLANS[mm.plan].monthly;
        const contactRows = (await one(`portal_accounts?merchant_id=eq.${mm.id}&role=eq.merchant&select=email&limit=1`).catch(() => [])) || [];
        const contact = (contactRows[0] && contactRows[0].email) || mm.phone || '—';
        if (!dry) {
          await one('payment_requests', { method: 'POST', body: {
            merchant_id: mm.id, business_name: mm.name, contact,
            plan: mm.plan, billing_cycle: cycle, amount, currency: 'SAR',
            note: 'طلب تجديد صادر تلقائيًا من أتمتة الاشتراك — عدّل أو احذف ما تشاء',
            status: 'pending'
          } }).catch((e) => { out.skipped.push({ id: mm.id, name: mm.name, stage: 'renewal_request', reason: 'create_failed' }); });
          await providerAlert('renewal_request', `طلب تجديد جاهز — ${mm.name}`, `${amount.toLocaleString('en-US')} ر.س (${cycle === 'yearly' ? 'سنوي' : 'شهري'}) — أكّده عند وصول التحويل.`, { merchant_id: mm.id, amount });
        }
        out.auto_renewed.push({ id: mm.id, name: mm.name, amount, cycle });
      }
    }

    /* (٤) الإرسال: تذكير واحد لكل مرحلة في كل دورة. المؤشر للأمام فقط. */
    if (cur >= stageIndex(stage)) { out.skipped.push({ id: mm.id, name: mm.name, stage, reason: 'already' }); continue; }
    const accts = (await one(`portal_accounts?merchant_id=eq.${mm.id}&role=eq.merchant&email=not.is.null&select=email&order=created_at.asc&limit=1`).catch(() => [])) || [];
    if (!accts.length) { out.skipped.push({ id: mm.id, name: mm.name, stage, reason: 'no_email' }); continue; }
    const tpl = pickTemplate(mm, sub, stage);
    if (!tpl) { out.skipped.push({ id: mm.id, name: mm.name, stage, reason: 'no_template' }); continue; }
    if (dry) { out.reminders.push({ id: mm.id, name: mm.name, stage, would_email: accts[0].email.replace(/^(.).*(@.*)$/, '$1***$2') }); continue; }
    try {
      await sendEmailLogged(accts[0].email, tpl.subject(mm, sub), tpl.html(mm, sub, base), tpl.body(mm, sub, base), 'renewal', mm.id);
    } catch (e) {
      const msg = String((e && e.message) || e).slice(0, 90);
      const reason = /cap/.test(msg) ? 'cap' : /configured/.test(msg) ? 'email_off' : /too_soon/.test(msg) ? 'too_soon' : 'send_failed';
      out.skipped.push({ id: mm.id, name: mm.name, stage, reason });
      if (reason === 'email_off' || reason === 'send_failed') await providerAlert('reminder_failed', `تذكير لم يُرسل — ${mm.name}`, `المرحلة ${stage} فشلت: ${msg}`, { merchant_id: mm.id });
      continue;
    }
    await one('subscription_reminders', { method: 'POST', body: { merchant_id: mm.id, stage, channel: 'email', meta: { auto: true, days_left: sub.days_left, days_since: sub.days_since } } }).catch(() => {});
    await one(`merchants?id=eq.${mm.id}`, { method: 'PATCH', body: { renewal_reminder_stage: stageIndex(stage) } }).catch(() => {});
    out.reminders.push({ id: mm.id, name: mm.name, stage, state: sub.state });
    if (/^expired_/.test(stage)) await providerAlert('expired', `انتهى اشتراك ${mm.name}`, `دخل فترة الإيقاف. الكرت يعمل، والميزات المدفوعة مقفلة حتى التجديد.`, { merchant_id: mm.id, amount: PLANS[mm.plan] ? PLANS[mm.plan].monthly : 0 });
    if (stage === 'renew_3' || stage === 'renew_1') await providerAlert('expiring', `عقد ${mm.name} ينتهي خلال ${sub.days_left} يوم`, 'جدّده قبل الانقطاع أو انتظر طلب الدفع من التاجر.', { merchant_id: mm.id, amount: PLANS[mm.plan] ? PLANS[mm.plan].monthly : 0 });
  }
  return out;
}
/* نسخة قديمة (v60) — لم تعد تُستخدم في الأتمتة، بديلها stageForAny.
   نُبقيها لأن مسارات أخرى قد تستدعيها، وحذفها بلا داعٍ مخاطرة. */
function stageForLegacy(sub) {
  if (sub.state === 'trial') { if (sub.days_left === 7) return 'trial_7'; if (sub.days_left === 1) return 'trial_1'; return null; }
  if (sub.state === 'expired') { if (sub.days_since <= 2) return 'expired_1'; if (sub.days_since <= 8) return 'expired_7'; if (sub.days_since <= 15) return 'expired_14'; return null; }
  return null;
}
function money(n) { return n === null || n === undefined ? '—' : `${Number(n).toLocaleString('en-US')} ر.س`; }
/* باقة بذرة مجانية: لا يوجد ما ينتهي ولا مبلغ مستحق — الرسالة دعوة لطيفة للترقية لا تذكير انتهاء. */
function pickTemplate(merchant, sub, stage) {
  const t = reminderTemplates();
  if (!sub || sub.state === 'free' || !PLANS[merchant.plan] || !PLANS[merchant.plan].monthly) return t.seed_upgrade || null;
  return t[stage] || null;
}
function reminderTemplates() {
  const base = 'https://basma-portal-imprint-cr.vercel.app';
  const wrap = (title, inner) => `<div style="font-family:system-ui,Tahoma;direction:rtl;max-width:560px;margin:auto;color:#1b2723"><div style="background:linear-gradient(160deg,#0f3d2e,#1c6b4f);color:#fff;padding:22px 24px;border-radius:16px 16px 0 0"><h2 style="margin:0;font-size:19px">${title}</h2></div><div style="border:1px solid #e4dac4;border-top:0;border-radius:0 0 16px 16px;padding:22px 24px;background:#fff">${inner}</div><p style="color:#8c9a93;font-size:12px;text-align:center;margin-top:14px">بصمة إبداع — كرت ولاء يعيش في محفظة جوال عميلك</p></div>`;
  const cta = (url) => `<p style="margin:20px 0 0"><a href="${url}" style="background:#0f3d2e;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;display:inline-block;font-weight:700">تجديد الباقة</a></p>`;
  return {
    trial_7: {
      subject: (m, s) => `باقتك تنتهي بعد ${(s && s.days_left) || 7} أيام — وكل شيء تحت السيطرة`,
      body: (m, s, u) => `أهلًا ${m.name} 👋\nبقي ${(s && s.days_left) || 7} أيام في تجربتك. عملاؤك وأختامهم وكروتهم بخير ولا شيء يضيع.\nللاستمرار بلا انقطاع: ${money(PLANS[m.plan] && PLANS[m.plan].monthly)} شهريًا.\n${u}/merchant.html#plan`,
      whatsapp: (m, s, u) => `أهلًا ${m.name} 👋 بقي ${(s && s.days_left) || 7} أيام في باقتك في بصمة إبداع. عملاؤك وأختامهم محفوظة كما هي. للاستمرار بلا انقطاع: ${money(PLANS[m.plan] && PLANS[m.plan].monthly)} شهريًا.\n${u}/merchant.html#plan`,
      html: (m, s, u) => wrap(`بقي ${(s && s.days_left) || 7} أيام — ولا شيء يضيع`, `<p>أهلًا <b>${m.name}</b> 👋</p><p>باقتك تنتهي بعد <b>${(s && s.days_left) || 7} أيام</b>. عملاؤك وأختامهم وكروتهم محفوظة كما هي — لن تفقد أحدًا.</p><p>للاستمرار بلا انقطاع: <b>${money(PLANS[m.plan] && PLANS[m.plan].monthly)}</b> شهريًا (أو سنويًا بشهرين مجانًا).</p>${cta(u + '/merchant.html#plan')}`)
    },
    trial_1: {
      subject: () => 'غدًا تنتهي تجربتك — دقيقة واحدة تكفي للتجديد',
      body: (m, s, u) => `أهلًا ${m.name}، تجربتك تنتهي غدًا.\nبعدها تبقى بياناتك كاملة، وتُقفل الميزات المدفوعة فقط.\nنمنحك 3 أيام سماح إضافية بكل الميزات.\n${u}/merchant.html#plan`,
      whatsapp: (m, s, u) => `أهلًا ${m.name}، تجربتك في بصمة إبداع تنتهي غدًا. عملاؤك محفوظون، ونمنحك 3 أيام سماح بكل الميزات. للتجديد: ${u}/merchant.html#plan`,
      html: (m, s, u) => wrap('غدًا تنتهي التجربة', `<p>أهلًا <b>${m.name}</b>،</p><p>تجربتك تنتهي <b>غدًا</b>. لا تقلق: بياناتك وعملاؤك يبقون كما هم، ونمنحك <b>3 أيام سماح</b> بكل الميزات.</p>${cta(u + '/merchant.html#plan')}`)
    },
    expired_1: {
      subject: () => 'اشتراكك انتهى — وعملاؤك بخير',
      body: (m, s, u) => `أهلًا ${m.name}، انتهى اشتراكك.\nما زال كرت عملائك يعمل والأختام تُسجّل — لم يتأثر أحد.\nالميزات المدفوعة فقط هي المقفلة. التجديد: ${money(PLANS[m.plan] && PLANS[m.plan].monthly)}.\n${u}/merchant.html#plan`,
      whatsapp: (m, s, u) => `أهلًا ${m.name}، انتهى اشتراكك في بصمة إبداع. كرت عملائك ما زال يعمل والأختام تُسجّل — لم يتأثر أحد. الميزات المدفوعة فقط مقفلة. التجديد: ${money(PLANS[m.plan] && PLANS[m.plan].monthly)}\n${u}/merchant.html#plan`,
      html: (m, s, u) => wrap('اشتراكك انتهى — وعملاؤك بخير', `<p>أهلًا <b>${m.name}</b>،</p><p>انتهى اشتراكك. أهم ما تريد سماعه: <b>كرت عملائك ما زال يعمل، والأختام تُسجَّل، ولا أحد فقد كرته.</b></p><p>المقفلة هي الميزات المدفوعة فقط (التقارير، الذوق، الفروع…). التجديد: <b>${money(PLANS[m.plan] && PLANS[m.plan].monthly)}</b> شهريًا.</p>${cta(u + '/merchant.html#plan')}`)
    },
    expired_7: {
      subject: () => 'أسبوع على انتهاء الاشتراك — رجّع كل الميزات بضغطة',
      body: (m, s, u) => `أهلًا ${m.name}، مضى أسبوع.\nبياناتك سليمة بالكامل. أعِد الميزات المدفوعة الآن: ${money(PLANS[m.plan] && PLANS[m.plan].monthly)}.\n${u}/merchant.html#plan`,
      whatsapp: (m, s, u) => `أهلًا ${m.name}، مضى أسبوع على انتهاء اشتراكك. بياناتك سليمة 100%. أعِد كل الميزات بضغطة: ${u}/merchant.html#plan`,
      html: (m, s, u) => wrap('أسبوع — وبياناتك سليمة', `<p>أهلًا <b>${m.name}</b>،</p><p>مضى أسبوع. بياناتك سليمة بالكامل، والكرت يعمل. إعادة الميزات المدفوعة تحتاج دقيقة واحدة.</p>${cta(u + '/merchant.html#plan')}`)
    },
    trial_started: {
      subject: (m, s) => `بدأت تجربتك — ${TRIAL_DAYS} يومًا بكل الميزات`,
      body: (m, s, u) => `أهلًا ${m.name} 👋\nحسابك جاهز وبدأت تجربتك ${TRIAL_DAYS} يومًا بلا بطاقة.\nخطوتان الآن: ثبّت موقع فرعك من لوحتك، ثم انسخ رابط الزبائن ووزّعه.\n${u}/merchant.html#overview`,
      whatsapp: (m, s, u) => `أهلًا ${m.name} 👋 بدأت تجربتك ${TRIAL_DAYS} يومًا في بصمة إبداع. ثبّت موقع فرعك وانسخ رابط الزبائن لتبدأ: ${u}/merchant.html`,
      html: (m, s, u) => wrap('بدأت تجربتك', `<p>أهلًا <b>${m.name}</b> 👋</p><p>حسابك جاهز وتجربتك بدأت <b>${TRIAL_DAYS} يومًا</b> بكل الميزات وبلا بطاقة.</p><p>خطوتان فقط: ثبّت موقع فرعك، ثم انسخ رابط الزبائن.</p>${cta(u + '/merchant.html#overview')}`)
    },
    trial_3: {
      subject: (m, s) => `بقيت ${(s && s.days_left) || 3} أيام في تجربتك — كل شيء يعمل`,
      body: (m, s, u) => `أهلًا ${m.name}، بقيت ${(s && s.days_left) || 3} أيام. كل عملائك وأختامهم محفوظة، ولن يُخصم شيء تلقائيًا.\nإن أراد الاستمرار: ${money(PLANS[m.plan] && PLANS[m.plan].monthly)} شهريًا، وبعدها ${subs.GRACE_DAYS} أيام سماح بكل الميزات.\n${u}/merchant.html#plan`,
      whatsapp: (m, s, u) => `أهلًا ${m.name}، بقيت ${(s && s.days_left) || 3} أيام في تجربتك في بصمة إبداع. عملاؤك محفوظون ولا خصم تلقائي. للتجديد: ${u}/merchant.html#plan`,
      html: (m, s, u) => wrap(`بقيت ${(s && s.days_left) || 3} أيام`, `<p>أهلًا <b>${m.name}</b>،</p><p>بقيت <b>${(s && s.days_left) || 3} أيام</b> في تجربتك. عملاؤك وأختامهم محفوظة، ولن يُخصم شيء تلقائيًا.</p><p>وإن أردت الاستمرار فالسعر <b>${money(PLANS[m.plan] && PLANS[m.plan].monthly)}</b> شهريًا — وبعد التجربة تمنحك المنصة <b>${subs.GRACE_DAYS} أيام سماح</b>.</p>${cta(u + '/merchant.html#plan')}`)
    },
    grace_note: {
      subject: () => `أنت في فترة السماح — ${subs.GRACE_DAYS} أيام وكل شيء يعمل`,
      body: (m, s, u) => `أهلًا ${m.name}، انتهت مدة باقتك وبدأت ${subs.GRACE_DAYS} أيام سماح: كل الميزات تعمل الآن كما هي.\nبعدها يُقفل المدفوع فقط — كرت عملائك وأختامهم تبقى تعمل ولا يُحذف شيء.\nللاستمرار: ${money(PLANS[m.plan] && PLANS[m.plan].monthly)}\n${u}/merchant.html#plan`,
      whatsapp: (m, s, u) => `أهلًا ${m.name}، أنت في ${subs.GRACE_DAYS} أيام سماح: كل شيء يعمل. بعدها يُقفل المدفوع فقط وعملاؤك محفوظون. التجديد: ${u}/merchant.html#plan`,
      html: (m, s, u) => wrap('فترة سماح — كل شيء يعمل', `<p>أهلًا <b>${m.name}</b>،</p><p>انتهت مدة باقتك وبدأت <b>${subs.GRACE_DAYS} أيام سماح</b> تعمل فيها كل الميزات كما هي.</p><p>بعدها يُقفل المدفوع فقط: التقارير وبصمة الذوق والكاشير والفروع الإضافية. <b>كرت عملائك وأختامهم تبقى تعمل.</b></p>${cta(u + '/merchant.html#plan')}`)
    },
    renew_7: {
      subject: () => 'عقدك ينتهي خلال أسبوع — التجديد يستغرق دقيقة',
      body: (m, s, u) => `أهلًا ${m.name}، ينتهي عقدك بعد ${(s && s.days_left) || 7} أيام.\nالتجديد يضمن استمرار كل شيء بلا انقطاع — حتى التقارير لا تنقطع.\n${money(PLANS[m.plan] && PLANS[m.plan].monthly)} شهريًا أو ${money(PLANS[m.plan] && PLANS[m.plan].yearly)} سنويًا.\n${u}/merchant.html#plan`,
      whatsapp: (m, s, u) => `أهلًا ${m.name}، عقدك في بصمة إبداع ينتهي بعد ${(s && s.days_left) || 7} أيام. التجديد: ${u}/merchant.html#plan`,
      html: (m, s, u) => wrap('عقدك ينتهي خلال أسبوع', `<p>أهلًا <b>${m.name}</b>،</p><p>ينتهي عقدك بعد <b>${(s && s.days_left) || 7} أيام</b>. التجديد يضمن استمرار كل شيء بلا انقطاع — حتى التقارير لا تتوقف.</p><p><b>${money(PLANS[m.plan] && PLANS[m.plan].monthly)}</b> شهريًا أو <b>${money(PLANS[m.plan] && PLANS[m.plan].yearly)}</b> سنويًا.</p>${cta(u + '/merchant.html#plan')}`)
    },
    renew_3: {
      subject: () => 'بقي ٣ أيام على انتهاء عقدك',
      body: (m, s, u) => `أهلًا ${m.name}، بقي ${(s && s.days_left) || 3} أيام على انتهاء عقدك.\nبعدها تبدأ ${subs.GRACE_DAYS} أيام سماح، ثم تُقفل الميزات المدفوعة (بياناتك تبقى).\nللتجديد: ${u}/merchant.html#plan`,
      whatsapp: (m, s, u) => `أهلًا ${m.name}، بقي ${(s && s.days_left) || 3} أيام على انتهاء عقدك في بصمة إبداع. التجديد: ${u}/merchant.html#plan`,
      html: (m, s, u) => wrap('بقي ٣ أيام على انتهاء عقدك', `<p>أهلًا <b>${m.name}</b>،</p><p>بقي <b>${(s && s.days_left) || 3} أيام</b> على انتهاء عقدك. بعدها <b>${subs.GRACE_DAYS} أيام سماح</b>، ثم تُقفل الميزات المدفوعة وتبقى بياناتك كاملة.</p>${cta(u + '/merchant.html#plan')}`)
    },
    renew_1: {
      subject: () => 'غدًا ينتهي عقدك — التجديد الآن يمنع الانقطاع',
      body: (m, s, u) => `أهلًا ${m.name}، عقدك ينتهي غدًا.\nجدّد الآن بلا انقطاع: ${money(PLANS[m.plan] && PLANS[m.plan].monthly)} شهريًا.\n${u}/merchant.html#plan`,
      whatsapp: (m, s, u) => `أهلًا ${m.name}، عقدك ينتهي غدًا. جدّد الآن: ${u}/merchant.html#plan`,
      html: (m, s, u) => wrap('غدًا ينتهي عقدك', `<p>أهلًا <b>${m.name}</b>،</p><p>عقدك ينتهي <b>غدًا</b>. التجديد الآن يمنع أي انقطاع في التقارير والميزات.</p>${cta(u + '/merchant.html#plan')}`)
    },
    seed_upgrade: {
      subject: () => 'باقتك المجانية مستمرة — وهذه مزايا تنتظرك',
      body: (m, s, u) => `أهلًا ${m.name} 👋\nباقتك المجانية مستمرة بلا نهاية — لا شيء مستحق عليك ولا انتهاء.\nإن أردت لاحقًا: التقارير وبصمة الذوق وربط الكاشير تفتح مع باقة أثر (149 ر.س شهريًا).\n${u}/merchant.html#plan`,
      whatsapp: (m, s, u) => `أهلًا ${m.name} 👋 باقتك المجانية مستمرة بلا نهاية — لا شيء مستحق عليك. وإن رغبت يومًا: التقارير وبصمة الذوق وربط الكاشير تفتح مع باقة أثر (149 ر.س شهريًا).\n${u}/merchant.html#plan`,
      html: (m, s, u) => wrap('باقتك المجانية مستمرة', `<p>أهلًا <b>${m.name}</b> 👋</p><p>باقتك المجانية مستمرة بلا نهاية — <b>لا شيء مستحق عليك</b> ولا تاريخ انتهاء.</p><p>وإن رغبت يومًا في التقارير وبصمة الذوق وربط الكاشير، فهي تفتح مع باقة أثر مقابل 149 ر.س شهريًا. القرار يبقى لك.</p>${cta(u + '/merchant.html#plan')}`)
    },
    expired_14: {
      subject: () => 'نفتقدك — أعِد كل شيء كما كان',
      body: (m, s, u) => `أهلًا ${m.name}، مرّ أسبوعان.\nنحفظ لك كل عميل وكل ختم. أعِد باقة ${PLANS[m.plan] ? PLANS[m.plan].ar : ''} الآن.\n${u}/merchant.html#plan`,
      whatsapp: (m, s, u) => `أهلًا ${m.name}، نحفظ لك كل عميل وكل ختم كما هو. أعِد باقة ${PLANS[m.plan] ? PLANS[m.plan].ar : ''} الآن: ${u}/merchant.html#plan`,
      html: (m, s, u) => wrap('نحفظ لك كل شيء', `<p>أهلًا <b>${m.name}</b>،</p><p>مرّ أسبوعان، وكل عميل وكل ختم محفوظ كما هو. إعادة باقة <b>${PLANS[m.plan] ? PLANS[m.plan].ar : ''}</b> تحتاج دقيقة.</p>${cta(u + '/merchant.html#plan')}`)
    }
  };
}
function planAmount(plan, cycle) { const p = PLANS[plan]; if (!p) return 0; return cycle === 'yearly' ? p.yearly : p.monthly; }
function addDaysISO(d, days) { return new Date(d.getTime() + days * 86400000).toISOString(); }
/* v71: الدفع المؤكد يثبّت دورة الاشتراك (يوم الشهر + مدة الدورة) حتى يتجدد آليًا في موعده */
function subscriptionPatchForPayment(pr, nowISO) {
  const days = pr.billing_cycle === 'yearly' ? 365 : 30;
  const anchorDay = new Date(nowISO).getUTCDate();
  return {
    plan: pr.plan, status: 'active', trial_ends_at: null,
    subscription_cycle: pr.billing_cycle,
    subscription_started_at: nowISO,
    subscription_ends_at: addDaysISO(new Date(nowISO), days),
    period_days: days,
    cycle_anchor_day: pr.billing_cycle === 'yearly' ? null : anchorDay,
    renewal_reminder_stage: 0,
    last_payment_request_id: pr.id
  };
}
async function logAccountEvent(merchant_id, type, actor, payment_request_id, details) { if (!merchant_id) return; await one('account_events', { method: 'POST', body: { merchant_id, type, actor: actor || 'system', payment_request_id: payment_request_id || null, details: details || {} } }).catch(() => {}); }
function ticketStatusPatch(status) { const patch = { status, updated_at: new Date().toISOString() }; patch.resolved_at = (status === 'resolved' || status === 'closed') ? new Date().toISOString() : null; return patch; }
const discountIp = new Map(); /* حد التحقق من كود الخصم: 30/ساعة لكل IP */
function computeDiscount(dc, base) {
  let discount = dc.type === 'percent' ? Math.round(base * (Number(dc.value) / 100) * 100) / 100 : Math.min(Number(dc.value), base);
  discount = Math.max(0, Math.min(discount, base));
  return { discount, final: Math.round((base - discount) * 100) / 100 };
}
async function findActiveDiscount(codeRaw) {
  const code = String(codeRaw || '').trim().toUpperCase().slice(0, 40);
  if (!code) return { error: 'أدخل كود الخصم' };
  const rows = await one(`discount_codes?code=ilike.${encodeURIComponent(code)}&select=*`);
  const dc = rows && rows[0];
  if (!dc) return { error: 'كود الخصم غير صحيح' };
  if (!dc.active) return { error: 'كود الخصم غير مفعّل' };
  const now = new Date();
  if (dc.starts_at && new Date(dc.starts_at) > now) return { error: 'كود الخصم لم يبدأ بعد' };
  if (dc.expires_at && new Date(dc.expires_at) < now) return { error: 'انتهت صلاحية كود الخصم' };
  if (dc.max_uses != null && dc.used_count >= dc.max_uses) return { error: 'استُنفد كود الخصم' };
  return { dc, code: dc.code };
}
const clientErrIp = new Map();  /* حد بلاغات أخطاء المتصفح: 30/دقيقة لكل IP */
const delReqIp = new Map();     /* حد طلبات حذف البيانات: 5/ساعة لكل IP */
let lastDownAlert = 0;
function alertDown(path) {
  const now = Date.now(); if (now - lastDownAlert < 600000) return; lastDownAlert = now;
  const url = process.env.ALERT_WEBHOOK_URL; if (!url) return;
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: '🚨 بصمة إبداع: قاعدة البيانات غير متاحة (' + path + ')', service: 'basma-portal', at: new Date().toISOString() }) }).catch(() => {});
}
/* ترويسات أمنية موحّدة. CSP يسمح بالموارد المحلية + OpenStreetMap للخرائط + محافظ/صور supabase، ويمنع التأطير الخارجي. */
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.supabase.co https://*.openstreetmap.org; font-src 'self' data:; connect-src 'self' https://*.openstreetmap.org; frame-ancestors 'self' https://*.e2b.app; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
function applySecurityHeaders(res) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(), microphone=()');
}
/* P1-6: portal sessions live 12h (was 7d) and carry a revocable session_version. */
const PORTAL_SESSION_MS = 12 * 3600 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.sql': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg'
};
const sha256 = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const b64u = b => Buffer.from(b).toString('base64url');
const sign = payload => b64u(JSON.stringify(payload)) + '.' + crypto.createHmac('sha256', SECRET).update(b64u(JSON.stringify(payload))).digest('base64url');
function verify(token) {
  if (!token || !token.includes('.')) return null;
  const [p, sig] = token.split('.');
  const expect = crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
  /* P0-3: timingSafeEqual throws RangeError on length mismatch — guard first so a forged cookie ⇒ 401, not 500. */
  const a = Buffer.from(sig || ''), b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const data = JSON.parse(Buffer.from(p, 'base64url').toString()); return data.exp > Date.now() ? data : null; } catch { return null; }
}
function baseUrl(req) {
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  return `${proto}://${host}`;
}
function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
/* الجسم الخام كما وصل — لازم للتحقق من توقيع HMAC للويبهوك (لا يُعاد ترتيب المفاتيح). */
function readRawBody(req, maxBytes = 1e6) {
  /* مهم: لا نلمس req.body قبل قراءة الدفق. على Vercel يكون req.body «getter» كسولًا —
     مجرد قراءته تُحلّل الجسم وتستهلك الدفق، فتضيع البايتات الخام اللازمة لتوقيع HMAC.
     نقرأ الدفق أولًا؛ وإن كان فارغًا/منتهيًا نعود إلى جسم خام مُقدَّم أو الكائن المُحلّل. */
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = []; let settled = false;
    const settle = v => { if (!settled) { settled = true; resolve(v); } };
    const fallback = () => {
      if (typeof req.body === 'string') return settle(req.body);
      if (Buffer.isBuffer(req.body)) return settle(req.body.toString('utf8'));
      if (req.body && typeof req.body === 'object') return settle(JSON.stringify(req.body));
      settle('');
    };
    req.on('data', c => { size += c.length; if (size > maxBytes) { settled = true; reject(new Error('body_too_large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (chunks.length) settle(Buffer.concat(chunks).toString('utf8')); else fallback(); });
    req.on('error', e => { if (!settled) { settled = true; reject(e); } });
    if (req.readableEnded) fallback();
  });
}
function readBody(req, maxBytes = 1e6) {
  /* Vercel serverless قد يحلّل الجسم مسبقًا (req.body) — نستخدمه إن وُجد بدل قراءة الدفق. */
  if (req.body !== undefined && req.body !== null) {
    try { return Promise.resolve(typeof req.body === 'string' ? (req.body ? JSON.parse(req.body) : {}) : req.body); }
    catch { return Promise.reject(new Error('invalid_json')); }
  }
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > maxBytes) { reject(new Error('body_too_large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { reject(new Error('invalid_json')); } });
    req.on('error', reject);
  });
}
async function sb(pathname, { method = 'GET', body, prefer, headers = {} } = {}) {
  const h = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json', ...headers };
  if (prefer) h.Prefer = prefer;
  const r = await fetch(`${SB_URL}/rest/v1/${pathname}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) { const err = new Error((data && data.message) || r.statusText); err.status = r.status; err.details = data; throw err; }
  return { data, headers: r.headers };
}
const one = async (pathname, opts) => (await sb(pathname, opts)).data;
/* B7: غلاف الفشل الناعم — يسجّل الأثر بدل الابتلاع الصامت (catch {}). */
const soft = async (label, fn) => { try { return await fn(); } catch (e) { console.error('[soft]', label, e && e.message); try { await one('audit_log', { method: 'POST', body: { actor: 'system', action: 'soft_fail', entity: 'op', entity_id: label, details: { message: String(e && e.message).slice(0, 300) } } }); } catch {} } };
/* ----- v57: إشعارات الويب (Web Push) — مجانية بالكامل، بلا أي مزوّد مدفوع.
   المفاتيح: VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT (بريد تواصل).
   بلا مفاتيح: الميزة تبقى صامتة تمامًا ولا تؤثر على أي مسار آخر. */
const push = (() => {
  const pub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:hello@basmat-ibdaa.sa').trim();
  /* web-push v4 حزمة ESM — لا تعمل مع require() على Node 26 (Vercel).
     نحمّلها تحميلًا ديناميكيًا مرة واحدة عند أول استخدام فعلي. */
  let libP = null, libErr = null, prepared = false;
  const getLib = async () => {
    if (!libP) {
      libP = import('web-push')
        .then(m => {
          const lib = m && (m.default || m);
          if (!pub || !priv) throw new Error('vapid_keys_missing');
          lib.setVapidDetails(subject, pub, priv);
          prepared = true;
          return lib;
        })
        .catch(e => { libErr = String((e && e.message) || e).slice(0, 200); console.error('[push] load failed:', libErr); libP = null; return null; });
    }
    const lib = await libP;
    return lib || null;
  };
  const enabled = !!(pub && priv);
  return { getLib, enabled, publicKey: pub, get libErr() { return libErr; }, get prepared() { return prepared; } };
})();
/* حالة الميزة للعميل — تُستخدم لإخفاء زر التنبيهات عند عدم التهيئة. */
function pushConfig() {
  return { enabled: push.enabled, public_key: push.enabled ? push.publicKey : null };
}
/* تشخيص آمن (بلا أسرار) — يكشف سبب تعطّل الإشعارات على أي بيئة. */
function pushDiag() {
  return {
    has_pub: !!process.env.VAPID_PUBLIC_KEY, pub_len: String(process.env.VAPID_PUBLIC_KEY || '').length,
    has_priv: !!process.env.VAPID_PRIVATE_KEY, priv_len: String(process.env.VAPID_PRIVATE_KEY || '').length,
    node_env: process.env.NODE_ENV || null, lib_prepared: push.prepared, lib_err: push.libErr || null, node: process.version, enabled: push.enabled,
    subject: String(process.env.VAPID_SUBJECT || '').slice(0, 40)
  };
}
/* إرسال لاشتراك واحد + تتبّع الفشل (410/404 = اشتراك منتهٍ → يُعطَّل نهائيًا) */
async function pushSend(sub, payload) {
  if (!push.enabled || !sub || !sub.endpoint) return { ok: false, error: 'push_disabled' };
  const lib = await push.getLib();
  if (!lib) return { ok: false, error: 'web_push_unavailable' };
  try {
    await lib.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: payload.kind === 'order_ready' ? 'high' : 'normal' });
    await sb(`push_subscriptions?id=eq.${sub.id}`, { method: 'PATCH', body: { last_ok_at: new Date().toISOString(), fail_count: 0, last_error: null } }).catch(() => {});
    await one('push_log', { method: 'POST', body: { merchant_id: sub.merchant_id, customer_id: sub.customer_id, subscription_id: sub.id, kind: payload.kind || 'generic', ref_id: payload.ref_id || null, status: 'sent' } }).catch(() => {});
    return { ok: true };
  } catch (e) {
    const code = (e && (e.statusCode || e.code)) || 0;
    const gone = code === 404 || code === 410;
    await sb(`push_subscriptions?id=eq.${sub.id}`, { method: 'PATCH', body: { fail_count: Number(sub.fail_count || 0) + 1, last_error: String(e && e.message).slice(0, 200), active: gone ? false : sub.active !== false } }).catch(() => {});
    await one('push_log', { method: 'POST', body: { merchant_id: sub.merchant_id, customer_id: sub.customer_id, subscription_id: sub.id, kind: payload.kind || 'generic', ref_id: payload.ref_id || null, status: gone ? 'gone' : 'failed', error: String(e && e.message).slice(0, 200) } }).catch(() => {});
    return { ok: false, error: String(e && e.message).slice(0, 200), gone };
  }
}
/* إرسال لكل أجهزة زبون واحد — بلا انتظار طويل ولا كسر لأي مسار (best-effort). */
async function pushToCustomer(mid, cid, payload) {
  if (!push.enabled || !mid || !cid) return { sent: 0, total: 0 };
  try {
    const subs = await one(`push_subscriptions?merchant_id=eq.${mid}&customer_id=eq.${cid}&active=is.true&order_only=is.false&select=*`);
    if (!subs || !subs.length) return { sent: 0, total: 0 };
    const rs = await Promise.all(subs.map(s => pushSend(s, payload)));
    return { sent: rs.filter(r => r.ok).length, total: subs.length };
  } catch (e) { console.error('[push] customer', e && e.message); return { sent: 0, total: 0 }; }
}
/* v82.3: رنين طلب محدد — اشتراك الزبون المجهول المرتبط بطلب الطابور الحي.
   لا يمر على customer_id ولا يُستخدم لقنوات الولاء أو التسويق. */
async function pushToOrder(orderId, payload) {
  if (!push.enabled || !orderId) return { sent: 0, total: 0 };
  try {
    const subs = await one(`push_subscriptions?order_id=eq.${orderId}&active=is.true&select=*`);
    if (!subs || !subs.length) return { sent: 0, total: 0 };
    const rs = await Promise.all(subs.map(s => pushSend(s, payload)));
    return { sent: rs.filter(r => r.ok).length, total: subs.length };
  } catch (e) { console.error('[push] order', e && e.message); return { sent: 0, total: 0 }; }
}
/* تكرار الإرسال: لا نُرسل نفس التنبيه لنفس العميل أكثر من مرة في النافذة المحددة. */
async function pushRecentlySent(cid, kind, refId, windowMin) {
  try {
    const since = new Date(Date.now() - windowMin * 60000).toISOString();
    const rows = await one(`push_log?customer_id=eq.${cid}&kind=eq.${encodeURIComponent(kind)}${refId ? '&ref_id=eq.' + refId : ''}&status=eq.sent&created_at=gte.${since}&select=id&limit=1`);
    return !!(rows && rows.length);
  } catch { return false; }
}
/* تنبيه «اقتربت من المكافأة» — يُستدعى بعد كل ختم. يُرسل مرة واحدة لكل كرت في اليوم. */
async function pushNearReward(mid, row) {
  if (!push.enabled || !row) return;
  const cnt = Number(row.stamps_count || 0), need = Number(row.stamps_required || 0);
  if (!need || cnt < need - 1 || cnt >= need) return;
  const left = need - cnt;
  if (await pushRecentlySent(row.id, 'near_reward', row.card_id, 20 * 60)) return;
  const title = left === 1 ? 'ختم واحد وتكتمل مكافأتك 🎉' : `بقيت ${left} أختام على مكافأتك ☕`;
  await pushToCustomer(mid, row.id, {
    kind: 'near_reward', ref_id: row.card_id, url: '/app.html',
    title, body: `${row.first_name ? row.first_name + '، ' : ''}زُرنا اليوم وأكمل ختمك القادم. ${need - cnt}/${need} — مكافأتك: ${row.reward_text || 'هدية'}`,
    tag: 'near-reward-' + row.card_id
  });
}
/* تنبيه العرض الخاطف — يُرسل لحظة فتح المطالبة (دخول العميل الفرع). */
async function pushFlashOffer(mid, cardId, offer) {
  if (!push.enabled || !offer) return { sent: 0 };
  const rows = await one(`wallet_cards?id=eq.${cardId}&select=customer_id`);
  const cid = rows && rows[0] && rows[0].customer_id;
  if (!cid) return { sent: 0 };
  if (await pushRecentlySent(cid, 'flash_offer', offer.id, 30)) return { sent: 0 };
  return pushToCustomer(mid, cid, {
    kind: 'flash_offer', ref_id: offer.id, url: '/app.html',
    title: '⚡ عرض خاطف عند الباب',
    body: `${offer.title}${offer.value ? ' — ' + offer.value : ''}. سارع، العرض لفترة محدودة.`,
    tag: 'flash-' + offer.id
  });
}

/* Lightweight DB reachability probe (short timeout) for /api/health and polite maintenance errors. */
async function dbPing() {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(`${SB_URL}/rest/v1/plan_features?select=plan&limit=1`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }, signal: ctl.signal });
    return r.ok;
  } catch { return false; } finally { clearTimeout(to); }
}
function cookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return decodeURIComponent(v.join('=')); }
  return null;
}
/* جلسات مفصولة حسب الدور: كوكي مستقل لكل بوابة (مزوّد/تاجر/موظف) حتى لا يستبدل دخولٌ في تبويب
   جلسةَ بوابة أخرى في تبويب مجاور. الكوكي القديم المشترك يُقرأ توافقًا فقط إن طابق دوره المطلوب. */
const PORTAL_ROLES = ['provider', 'merchant', 'staff'];
const portalCookieName = role => 'basma_portal_' + role;
function portalRoleHint(req) { const h = req.headers['x-basma-portal']; return PORTAL_ROLES.includes(h) ? h : null; }
function session(req, role) {
  const r = role || portalRoleHint(req);
  if (r) { const s = verify(cookie(req, portalCookieName(r))); if (s && s.role === r) return s; }
  const legacy = verify(cookie(req, 'basma_portal')); /* توافق رجعي للجلسات السابقة للترقية */
  if (legacy && (!r || legacy.role === r)) return legacy;
  return null;
}
function setSession(res, req, payload) {
  const token = sign({ ...payload, exp: Date.now() + PORTAL_SESSION_MS });
  const secure = (req.headers['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
  const name = PORTAL_ROLES.includes(payload.role) ? portalCookieName(payload.role) : 'basma_portal';
  res.setHeader('Set-Cookie', `${name}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${Math.floor(PORTAL_SESSION_MS / 1000)}${secure}`);
}
function clearSession(res, role) {
  const names = (role && PORTAL_ROLES.includes(role)) ? [portalCookieName(role), 'basma_portal'] : ['basma_portal', ...PORTAL_ROLES.map(portalCookieName)];
  res.setHeader('Set-Cookie', names.map(n => `${n}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`));
}
/* P1-4: Origin/Referer allow-list (when configured) in addition to the custom-header guard. */
/* ----- دقة الموقع الجغرافي: تحقق صارم من خطوط الطول والعرض (لا إحداثيات افتراضية) ----- */
const GEO_SOURCES = ['gps', 'map', 'manual'];
function parseCoord(v, kind) {
  const lim = kind === 'lat' ? 90 : 180;
  const label = kind === 'lat' ? 'خط العرض' : 'خط الطول';
  if (v === undefined || v === null || String(v).trim() === '') return { error: `${label} مطلوب` };
  const n = Number(v);
  if (!Number.isFinite(n)) return { error: `${label} يجب أن يكون رقمًا صحيحًا` };
  if (n < -lim || n > lim) return { error: `${label} يجب أن يكون بين -${lim} و${lim}` };
  return { value: Math.round(n * 1e7) / 1e7 }; /* 7 خانات عشرية ≈ 1 سم */
}
/* يجمع حقول الموقع من الجسم. required=true يرفض غياب الإحداثيات بدل اختلاق موقع وهمي. */
function parseGeoBody(b, { required = false } = {}) {
  const out = {};
  const has = v => v !== undefined && v !== null && String(v).trim() !== '';
  if (required && (!has(b.lat) || !has(b.lng))) return { error: 'حدّد موقع الفرع على الخريطة أو بزر «موقعي الحالي» — لا تُقبل إحداثيات افتراضية' };
  if (has(b.lat)) { const r = parseCoord(b.lat, 'lat'); if (r.error) return r; out.lat = r.value; }
  if (has(b.lng)) { const r = parseCoord(b.lng, 'lng'); if (r.error) return r; out.lng = r.value; }
  if (out.lat !== undefined && out.lng !== undefined) {
    if (out.lat === 0 && out.lng === 0) return { error: 'الإحداثيات (0,0) غير صالحة — حدّد الموقع الفعلي للفرع' };
    out.location_updated_at = new Date().toISOString();
    const src = String(b.location_source || '').trim();
    out.location_source = GEO_SOURCES.includes(src) ? src : 'manual';
    if (has(b.location_accuracy_m)) {
      const a = Number(b.location_accuracy_m);
      if (Number.isFinite(a) && a >= 0 && a <= 100000) out.location_accuracy_m = Math.round(a * 10) / 10;
    }
  }
  if (b.address !== undefined) out.address = String(b.address || '').trim().slice(0, 300) || null;
  return { geo: out };
}
function guardCsrf(req) {
  if (req.method === 'GET') return;
  if (ALLOWED_ORIGINS.length) {
    const raw = req.headers.origin || req.headers.referer || '';
    let origin = '';
    try { origin = raw ? new URL(raw).origin : ''; } catch { origin = ''; }
    const ok = origin
      ? ALLOWED_ORIGINS.some(o => { try { return new URL(o).origin === origin; } catch { return o === origin; } })
      : req.headers['x-basma-client'] === 'portal'; /* non-browser clients may use the custom header */
    if (!ok) { const e = new Error('csrf'); e.status = 403; throw e; }
  }
  if (req.headers['x-basma-client'] !== 'portal') { const e = new Error('csrf'); e.status = 403; throw e; }
}
/* P1-6: verify the account is active and its session_version matches the token (60s cache). */
const accountCache = new Map();
const SESSION_VERSION_CACHE_MS = Number(process.env.SESSION_VERSION_CACHE_MS || 60000);
async function accountState(id) {
  const now = Date.now();
  const hit = accountCache.get(id);
  if (hit && now - hit.at < SESSION_VERSION_CACHE_MS) return hit;
  const rows = await one(`portal_accounts?id=eq.${id}&select=active,session_version`);
  const a = rows && rows[0];
  const st = { active: !!(a && a.active), v: a ? a.session_version : -1, at: now };
  accountCache.set(id, st);
  return st;
}
async function requireRole(req, role) {
  const s = session(req, role);
  if (!s || (role && s.role !== role)) { const e = new Error('unauthorized'); e.status = 401; throw e; }
  const st = await accountState(s.sub);
  if (!st.active || (s.v || 0) !== st.v) { const e = new Error('unauthorized'); e.status = 401; throw e; }
  return s;
}
/* P0-5: scope guard — every merchant query must carry its merchant_id (or be a merchants/merchant_stats
   lookup by id, or a write whose body is bound to mid). Forgetting the tenant filter throws instead of leaking. */
function scopeError() { const e = new Error('scope_guard'); e.status = 500; return e; }
function assertScope(mid, pathname, opts = {}) {
  if (!mid) throw scopeError();
  const method = (opts.method || 'GET').toUpperCase();
  if (method === 'POST') {
    const b = opts.body;
    const ok = Array.isArray(b) ? b.every(x => x && x.merchant_id === mid) : (b && b.merchant_id === mid);
    if (!ok) throw scopeError();
    return;
  }
  const byMerchant = pathname.includes(`merchant_id=eq.${mid}`);
  const byId = /^(merchants|merchant_stats)\?/.test(pathname) && pathname.includes(`id=eq.${mid}`);
  if (!byMerchant && !byId) throw scopeError();
}
const scoped = (mid, pathname, opts) => { assertScope(mid, pathname, opts); return one(pathname, opts); };
const scopedSb = (mid, pathname, opts) => { assertScope(mid, pathname, opts); return sb(pathname, opts); };
/* ----- اللغة: البوابة الداخلية ترسل X-Basma-Lang: en فتعود النصوص بالإنجليزية ----- */
const langOf = req => (req.headers['x-basma-lang'] === 'en' ? 'en' : 'ar');
const T = (req, ar, en) => (langOf(req) === 'en' ? en : ar);
const TIER_EN = { 'فضية': 'Silver', 'ذهبية': 'Gold', 'بلاتينية': 'Platinum' };
/* ----- جلسة العميل المعزولة (كوكي مستقل عن البوابة) ----- */
function customerSession(req) { return verify(cookie(req, 'basma_customer')); }
function setCustomerSession(res, req, sub, channel) {
  const token = sign({ sub, role: 'customer', channel: channel || 'phone', exp: Date.now() + 30 * 864e5 });
  const secure = (req.headers['x-forwarded-proto'] || '').includes('https') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `basma_customer=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${30 * 86400}${secure}`);
}
function clearCustomerSession(res) { res.setHeader('Set-Cookie', 'basma_customer=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'); }
function requireCustomer(req) { const s = customerSession(req); if (!s || s.role !== 'customer') { const e = new Error('unauthorized'); e.status = 401; throw e; } return s; }
/* Task-41: مرشّح هوية العميل — هاتف أو إيميل حسب قناة الجلسة (دون كسر مسار الهاتف). */
function custFilter(s) { const col = s.channel === 'email' ? 'email' : 'phone'; return `${col}=eq.${encodeURIComponent(s.sub)}`; }
const otpCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');
const clientIp = req => { const parts = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean); return String(req.headers['x-real-ip'] || parts[parts.length - 1] || req.socket.remoteAddress || 'unknown').trim(); };
async function sendSms(phone, code) {
  const r = await fetch(process.env.SMS_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, code }) });
  if (!r.ok) throw new Error('sms_send_failed');
}
/* ----- إرسال رمز الدخول عبر واتساب (قناتان) -----
   A) WHATSAPP_WEBHOOK_URL: أي بوّابة واتساب تستقبل {phone, code, channel:'whatsapp'} (مثل نمط SMS).
   B) Meta WhatsApp Cloud API الرسمي: WHATSAPP_TOKEN + WHATSAPP_PHONE_ID + قالب مصادقة معتمد.
   الأسرار في البيئة فقط. لا يُسرّب الرمز إلى المتصفح. */
function whatsappConfigured() {
  return !!(process.env.WHATSAPP_GATEWAY_URL || process.env.WHATSAPP_WEBHOOK_URL || (process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID));
}
async function sendWhatsApp(phone, code) {
  const to = phone.replace(/^\+/, '');
  const text = `رمز الدخول إلى بصمة إبداع: ${code}\nصالح لمدة 10 دقائق. لا تشاركه مع أحد.`;
  // 0) بوّابة ذاتية مجانية (WAHA أو Evolution API) — الأسرع والأرخص (0 تكلفة/رسالة)
  if (process.env.WHATSAPP_GATEWAY_URL) {
    const base = process.env.WHATSAPP_GATEWAY_URL.replace(/\/$/, '');
    const kind = (process.env.WHATSAPP_GATEWAY || 'waha').toLowerCase();
    const key = process.env.WHATSAPP_GATEWAY_KEY || '';
    const session = process.env.WHATSAPP_GATEWAY_SESSION || 'default';
    let url, headers = { 'Content-Type': 'application/json' }, body;
    if (kind === 'evolution') {
      url = `${base}/message/sendText/${encodeURIComponent(session)}`;
      if (key) headers['apikey'] = key;
      body = { number: to, text };
    } else { // waha (افتراضي)
      url = `${base}/api/sendText`;
      if (key) headers['X-Api-Key'] = key;
      body = { session, chatId: `${to}@c.us`, text };
    }
    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error('whatsapp_gateway_failed: ' + t.slice(0, 200)); }
    return;
  }
  // A) بوّابة عامة عبر webhook
  if (process.env.WHATSAPP_WEBHOOK_URL) {
    const r = await fetch(process.env.WHATSAPP_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, code, channel: 'whatsapp' }) });
    if (!r.ok) throw new Error('whatsapp_send_failed');
    return;
  }
  // B) Meta WhatsApp Cloud API (قالب مصادقة AUTHENTICATION معتمد)
  const token = process.env.WHATSAPP_TOKEN, phoneId = process.env.WHATSAPP_PHONE_ID;
  if (!token || !phoneId) throw new Error('whatsapp_not_configured');
  const template = process.env.WHATSAPP_TEMPLATE || 'otp_login';
  const lang = process.env.WHATSAPP_LANG || 'ar';
  const btnMode = process.env.WHATSAPP_BUTTON || 'copy_code'; // copy_code | url | none
  const components = [{ type: 'body', parameters: [{ type: 'text', text: code }] }];
  if (btnMode === 'copy_code') components.push({ type: 'button', sub_type: 'copy_code', index: '0', parameters: [{ type: 'coupon_code', coupon_code: code }] });
  else if (btnMode === 'url') components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] });
  const body = { messaging_product: 'whatsapp', to, type: 'template', template: { name: template, language: { code: lang }, components } };
  const r = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
    method: 'POST', headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error('whatsapp_send_failed: ' + t.slice(0, 200)); }
}
/* إرسال الرمز: واتساب أولًا إن كان مُهيّأً، ثم SMS كتراجع، مع تحديد القناة في الاستجابة. */
async function deliverOtp(phone, code) {
  if (whatsappConfigured()) {
    try { await sendWhatsApp(phone, code); return 'whatsapp'; }
    catch (e) { if (!process.env.SMS_WEBHOOK_URL) throw e; /* تراجع إلى SMS إن وُجد */ }
  }
  if (process.env.SMS_WEBHOOK_URL) { await sendSms(phone, code); return 'sms'; }
  throw new Error('no_sender_configured');
}
/* ----- الدفعة 1: مُرسل بريد حقيقي — Brevo أولًا (المجاني 300/يوم، بلا نطاق: يكفي مُرسل موثّق) ثم Resend؛ لرمز الدخول والرابط السحري وحملات المناسبات ----- */
/* ═══════════════════════════════════════════════════════════════════════════
   v59 · سجل البريد وسقفه — Brevo المجاني 300/يوم فقط، والباقي يُبتلع بصمت.
   كل رسالة تُسجَّل في email_sends، والعدّاد في email_daily. وهذا ما يجعل
   «كم أرسلنا اليوم؟» سؤالًا له جواب، بدل تخمين.
   السقف اليومي يُضبط بـ EMAIL_DAILY_CAP (افتراضي 280 — هامش أمان قبل 300).
   ═══════════════════════════════════════════════════════════════════════════ */
const EMAIL_DAILY_CAP = Number(process.env.EMAIL_DAILY_CAP || 280);
const EMAIL_MIN_GAP_MS = Number(process.env.EMAIL_MIN_GAP_MS || 5000); /* v59: رسالتان لنفس المستلم لا تقلّان عن 5 ثوانٍ */
const emailRecent = new Map(); /* بريد → آخر طابع زمني (كاش داخلي سريع) */

async function emailSentToday() {
  try {
    const rows = await one(`email_daily?day=eq.${new Date().toISOString().slice(0, 10)}&select=sent,failed`);
    return (rows && rows[0]) ? { sent: rows[0].sent || 0, failed: rows[0].failed || 0 } : { sent: 0, failed: 0 };
  } catch { return null; }
}
async function logEmail(fields) {
  try {
    const day = new Date().toISOString().slice(0, 10);
    await one('email_sends', { method: 'POST', body: { ...fields, day } });
    await one('rpc/bump_email_daily', { method: 'POST', body: { p_day: day, p_ok: fields.status === 'sent' } });
  } catch (e) { console.error('[email_log]', e && e.message); }
}
/* غلاف الإرسال: يسجّل، ويحجب عند السقف، ويمنع التكرار السريع. */
async function sendEmailLogged(to, subject, html, text, kind = 'other', merchantId = null) {
  const addr = String(to || '').trim().toLowerCase();
  if (!addr) throw new Error('email_recipient_missing');
  const now = Date.now();
  const prev = emailRecent.get(addr) || 0;
  if (now - prev < EMAIL_MIN_GAP_MS) throw new Error('email_too_soon');
  const used = await emailSentToday();
  if (used && used.sent >= EMAIL_DAILY_CAP) {
    await logEmail({ recipient: addr, kind, subject, provider: 'none', status: 'failed', error: 'daily_cap_reached', merchant_id: merchantId });
    throw new Error('email_daily_cap_reached');
  }
  emailRecent.set(addr, now);
  const provider = process.env.BREVO_API_KEY ? 'brevo' : (process.env.RESEND_API_KEY ? 'resend' : 'none');
  try {
    await sendEmail(addr, subject, html, text);
    await logEmail({ recipient: addr, kind, subject, provider, status: 'sent', sent_at: new Date().toISOString(), merchant_id: merchantId });
    return { ok: true, provider };
  } catch (e) {
    await logEmail({ recipient: addr, kind, subject, provider, status: 'failed', error: String(e && e.message || e).slice(0, 300), merchant_id: merchantId });
    throw e;
  }
}

async function sendEmail(to, subject, html, text) {
  const brevoKey = process.env.BREVO_API_KEY;
  if (brevoKey) {
    /* EMAIL_FROM يقبل «اسم <بريد>» أو بريدًا مجردًا؛ يجب أن يكون مُرسلًا موثّقًا في Brevo (Senders). */
    const raw = String(process.env.EMAIL_FROM || '').trim();
    const m = raw.match(/^(.*?)\s*<([^>]+)>$/);
    const sender = m ? { name: m[1].trim() || 'بصمة إبداع', email: m[2].trim() } : (raw.includes('@') ? { name: 'بصمة إبداع', email: raw } : null);
    if (!sender) throw new Error('email_sender_missing');
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', 'accept': 'application/json' },
      body: JSON.stringify({ sender, to: [{ email: to }], subject, htmlContent: html || `<p>${text || ''}</p>`, textContent: text || undefined })
    });
    if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error('email_send_failed: ' + t.slice(0, 200)); }
    return r.json().catch(() => ({}));
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('email_not_configured');
  const from = process.env.EMAIL_FROM || 'بصمة إبداع <onboarding@resend.dev>';
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html: html || `<p>${text || ''}</p>`, text: text || undefined })
  });
  if (!r.ok) { const t = await r.text().catch(() => ''); throw new Error('email_send_failed: ' + t.slice(0, 200)); }
  return r.json().catch(() => ({}));
}
/* نص حملة عبر واتساب: البوّابة الذاتية تقبل نصًا حرًا؛ Meta Cloud يتطلب قالبًا معتمدًا (CAMPAIGN_WHATSAPP_TEMPLATE). */
async function sendCampaignWhatsApp(phone, text) {
  const to = phone.replace(/^\+/, '');
  if (process.env.WHATSAPP_GATEWAY_URL) {
    const base = process.env.WHATSAPP_GATEWAY_URL.replace(/\/$/, '');
    const kind = (process.env.WHATSAPP_GATEWAY || 'waha').toLowerCase();
    const key = process.env.WHATSAPP_GATEWAY_KEY || '';
    const session = process.env.WHATSAPP_GATEWAY_SESSION || 'default';
    let url, headers = { 'Content-Type': 'application/json' }, body;
    if (kind === 'evolution') { url = `${base}/message/sendText/${encodeURIComponent(session)}`; if (key) headers['apikey'] = key; body = { number: to, text }; }
    else { url = `${base}/api/sendText`; if (key) headers['X-Api-Key'] = key; body = { session, chatId: `${to}@c.us`, text }; }
    const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('whatsapp_gateway_failed');
    return 'whatsapp';
  }
  if (process.env.WHATSAPP_WEBHOOK_URL) {
    const r = await fetch(process.env.WHATSAPP_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone, text, channel: 'whatsapp' }) });
    if (!r.ok) throw new Error('whatsapp_send_failed');
    return 'whatsapp';
  }
  if (process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID && process.env.CAMPAIGN_WHATSAPP_TEMPLATE) {
    const body = { messaging_product: 'whatsapp', to, type: 'template', template: { name: process.env.CAMPAIGN_WHATSAPP_TEMPLATE, language: { code: process.env.WHATSAPP_LANG || 'ar' }, components: [{ type: 'body', parameters: [{ type: 'text', text: text.slice(0, 600) }] }] } };
    const r = await fetch(`https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_ID}/messages`, { method: 'POST', headers: { 'Authorization': `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('whatsapp_send_failed');
    return 'whatsapp';
  }
  throw new Error('whatsapp_not_configured');
}
function normPhone(v) {
  if (!v) return null;
  let p = String(v).replace(/[\s\-().]/g, '');
  if (p.startsWith('00')) p = '+' + p.slice(2);
  if (p.startsWith('05')) p = '+966' + p.slice(1);
  else if (p.startsWith('966')) p = '+' + p;
  else if (p.startsWith('5') && p.length === 9) p = '+966' + p;
  if (!p.startsWith('+')) p = '+' + p;
  if (!/^\+[1-9]\d{7,14}$/.test(p)) { const e = new Error('رقم الجوال غير صالح'); e.status = 400; throw e; }
  return p;
}
function normEmail(v) { if (!v) return null; const e = String(v).trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { const err = new Error('البريد غير صالح'); err.status = 400; throw err; } return e; }
/* تاريخ الميلاد: اختياري، بصيغة YYYY-MM-DD، ليس مستقبليًا ولا أقدم من 1900. يُخزّن كتاريخ ويُطابق باليوم/الشهر فقط للحملة. */
function normBirthday(v) {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) { const e = new Error('تاريخ الميلاد غير صالح (YYYY-MM-DD)'); e.status = 400; throw e; }
  const d = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) { const e = new Error('تاريخ الميلاد غير صالح'); e.status = 400; throw e; }
  const y = d.getUTCFullYear();
  if (y < 1900 || s > riyadhDateStr()) { const e = new Error('تاريخ الميلاد خارج النطاق المسموح'); e.status = 400; throw e; }
  return s;
}
function cleanSearch(q) { return String(q || '').replace(/[(),*\\]/g, '').trim().slice(0, 80); }
function searchOr(q) {
  /* مسح QR الكرت: القيمة هي معرّف الكرت (UUID) — يطابق مباشرة بلا بحث نصي. */
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q)) return `(card_id.eq.${q},id.eq.${q})`;
  const conds = [`first_name.ilike.*${q}*`, `phone.ilike.*${q}*`, `email.ilike.*${q}*`];
  const digits = q.replace(/\D/g, '');
  if (digits.length >= 7) { let local = digits; if (local.startsWith('966')) local = local.slice(3); if (local.startsWith('0')) local = local.slice(1); if (local !== digits) conds.push(`phone.ilike.*${local}*`); }
  return `(${conds.join(',')})`;
}
function publicMerchant(m) { return { id: m.id, name: m.name, plan: m.plan, status: m.status, category: m.category || null, category_label: m.category_label || null, card_image_url: m.card_image_url || null, card_image_updated_at: m.card_image_updated_at || null, logo_url: m.logo_url || null }; }
async function featuresFor(plan, merchantId) {
  const rows = await one(`plan_features?plan=eq.${encodeURIComponent(plan)}&select=feature_key,enabled`);
  const out = {}; for (const r of rows || []) out[r.feature_key] = r.enabled;
  /* حوكمة المزود: تجاوز لكل تاجر (منح/سحب) فوق افتراضي الباقة — مع صلاحية اختيارية */
  if (merchantId) {
    try {
      const ov = await one(`merchant_feature_overrides?merchant_id=eq.${merchantId}&select=feature_key,mode,expires_at`);
      const now = Date.now();
      for (const o of ov || []) {
        if (o.expires_at && new Date(o.expires_at).getTime() < now) continue; /* منتهية */
        out[o.feature_key] = o.mode === 'grant';
      }
    } catch {}
  }
  return out;
}
/* فرض الميزة خادميًا (Defense in Depth): 403 برسالة عربية إن لم تكن مفعّلة لباقة التاجر أو ممنوحة له. */
async function requireFeature(merchant, key, msg) {
  const f = await featuresFor(merchant.plan, merchant.id);
  if (!f[key]) { const e = new Error(msg || 'هذه الميزة غير متاحة في باقتك الحالية — تواصل مع المزود لتفعيلها'); e.status = 403; throw e; }
  return f;
}
/* معرّفات التجار المؤرشفين — لتصفيتهم من قوائم المزوّد دون تعديل view المملوكة لـ Imprint. */
async function purgeExpiredArchived() {
  const cutoff = new Date(Date.now() - ARCHIVE_RETENTION_DAYS * 864e5).toISOString();
  const expired = await one(`merchants?archived_at=not.is.null&archived_at=lt.${cutoff}&select=id,name,archived_at`);
  const purged = [];
  for (const mm of expired || []) {
    try {
      await sb(`merchants?id=eq.${mm.id}`, { method: 'DELETE' }); /* ON DELETE CASCADE يمحو الفروع/العملاء/الكروت/الأختام */
      await sb(`audit_log?merchant_id=eq.${mm.id}`, { method: 'DELETE' }).catch(() => {});
      await one('audit_log', { method: 'POST', body: { actor: 'provider', action: 'merchant_purged', entity: 'merchants', entity_id: mm.id, details: { name: mm.name, archived_at: mm.archived_at, retention_days: ARCHIVE_RETENTION_DAYS } } }).catch(() => {});
      purged.push({ id: mm.id, name: mm.name });
    } catch (e) { /* نتخطى عند الخطأ ولا نكسر النظرة العامة */ }
  }
  return { ok: true, purged, count: purged.length, retention_days: ARCHIVE_RETENTION_DAYS };
}
async function archivedMerchantIds() {
  const rows = await one('merchants?archived_at=not.is.null&select=id');
  return new Set((rows || []).map(x => x.id));
}

/* ═══════════════════════════════════════════════════════════════════════════
   v80 · حزمة الأتمتة (١١ خدمة)
   A2  درجة تفعيل التاجر            → /api/provider/activation
   A3  تقرير المالك اليومي          → /api/provider/daily-report · /api/cron/daily
   A4  مطابقة التحويل البنكي        → /api/provider/transfers/match · /confirm
   A12 فحص ذاتي ليلي                → /api/cron/selfcheck · /api/provider/selfcheck
   B9  ملصق QR تلقائي               → /api/provider/merchants/:id/qr-poster
   B10 فرز التذاكر وردود جاهزة      → /api/provider/tickets/:id/classify · /api/provider/ticket-templates
   B11 سلسلة ترحيب بثلاث رسائل      → /api/cron/welcome
   B16 مرشد الإطلاق داخل اللوحة     → /api/merchant/onboarding
   (D13 · D14 · D15 في أدوات الاستوديو لا في الخادم)
   كل الدوال هنا تُضاف إلى server.js قبل مسار /api/provider/ مباشرة.
   ═══════════════════════════════════════════════════════════════════════════ */

/* ─────────── أدوات مشتركة ─────────── */
const AUTO_TZ = 'Asia/Riyadh';
function ryadhDay(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: AUTO_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function daysAgo(n) { return new Date(Date.now() - n * 86400000).toISOString(); }
function fmtSAR(v) { return Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 0 }); }

/* ─────────── A2: درجة تفعيل التاجر ───────────
   أربع خطوات حقيقية تُقاس من البيانات نفسها لا من إدخال يدوي. */
async function activationStages() {
  const [merchants, progs, cards, stamps, branches, accounts] = await Promise.all([
    one('merchants?select=id,name,plan,status,created_at,trial_ends_at,subscription_ends_at,archived_at&order=created_at.desc'),
    one('loyalty_programs?select=merchant_id,stamps_required'),
    one('wallet_cards?select=id,merchant_id,created_at'),
    one('stamps?select=merchant_id,created_at,voided_at'),
    one('branches?select=merchant_id,join_slug'),
    one('portal_accounts?select=merchant_id,role,active,last_login_at'),
  ]);
  const byMerchant = (rows, key = 'merchant_id') => {
    const m = new Map();
    (rows || []).forEach(r => {
      if (!r[key]) return;
      if (!m.has(r[key])) m.set(r[key], []);
      m.get(r[key]).push(r);
    });
    return m;
  };
  const P = byMerchant(progs), C = byMerchant(cards), S = byMerchant(stamps), B = byMerchant(branches), ACC = byMerchant(accounts);
  return (merchants || []).filter(m => !m.archived_at).map(m => {
    const stamps = (S.get(m.id) || []).filter(s => !s.voided_at);
    const customersWithStamp = new Set(stamps.map(s => s.card_id)).size;
    const steps = [
      { key: 'account', label: 'حساب مفعّل', done: (ACC.get(m.id) || []).some(a => a.role === 'merchant' && a.active) },
      { key: 'program', label: 'برنامج ولاء', done: (P.get(m.id) || []).length > 0 },
      { key: 'branch', label: 'فرع برابط انضمام', done: (B.get(m.id) || []).some(b => b.join_slug) },
      { key: 'first_stamp', label: 'أول ختم', done: stamps.length > 0 },
      { key: 'ten_customers', label: '١٠ عملاء', done: customersWithStamp >= 10 },
    ];
    const score = Math.round(steps.filter(s => s.done).length / steps.length * 100);
    const firstStamp = stamps.length ? stamps.map(s => s.created_at).sort()[0] : null;
    const stuckAt = steps.find(s => !s.done);
    return {
      id: m.id, name: m.name, plan: m.plan, status: m.status,
      created_at: m.created_at, trial_ends_at: m.trial_ends_at, subscription_ends_at: m.subscription_ends_at,
      days_since_signup: Math.floor((Date.now() - new Date(m.created_at).getTime()) / 86400000),
      steps, score,
      stamps: stamps.length,
      customers: customersWithStamp,
      first_stamp_at: firstStamp,
      hours_to_first_stamp: firstStamp ? Math.round((new Date(firstStamp) - new Date(m.created_at)) / 3600000) : null,
      needs_help: !!stuckAt && score < 100,
      stuck_at: stuckAt ? stuckAt.label : null,
      risk: score < 60 && Math.floor((Date.now() - new Date(m.created_at).getTime()) / 86400000) >= 7 ? 'high'
          : score < 100 ? 'medium' : 'low',
    };
  });
}

/* ─────────── A3: تقرير المالك اليومي ─────────── */
async function buildDailyReport() {
  const day = ryadhDay();
  const since = daysAgo(1);
  const [merchants, tickets, payReqs, alerts, signups, stamps, reminders] = await Promise.all([
    one('merchants?select=id,name,plan,status,subscription_ends_at,trial_ends_at,archived_at'),
    one(`support_tickets?select=id,ref,subject,status,priority,created_at,last_message_at&status=in.(open,in_progress)`),
    one('payment_requests?select=id,ref,business_name,amount,status,created_at'),
    one('provider_alerts?select=id,kind,title,body,created_at,seen&seen=eq.false'),
    one('merchant_signups?select=id,business_name,status,created_at'),
    one(`stamps?select=id,merchant_id,created_at&created_at=gte.${since}`),
    one('subscription_reminders?select=merchant_id,stage,sent_at&order=sent_at.desc&limit=50'),
  ]);
  const act = await activationStages();
  const active = (merchants || []).filter(m => !m.archived_at && m.status !== 'suspended');
  const endingSoon = active.filter(m => {
    const end = m.subscription_ends_at || m.trial_ends_at;
    if (!end) return false;
    const d = (new Date(end) - Date.now()) / 86400000;
    return d >= 0 && d <= 7;
  });
  const overdueTickets = (tickets || []).filter(t => t.last_message_at && Date.now() - new Date(t.last_message_at) > 24 * 3600000);
  const paid = (payReqs || []).filter(p => p.status === 'confirmed');
  const revenueMonth = paid.filter(p => new Date(p.created_at).getTime() > Date.now() - 30 * 86400000)
    .reduce((a, p) => a + Number(p.amount || 0), 0);
  const payload = {
    day,
    kpis: {
      merchants_active: active.length,
      merchants_total: (merchants || []).length,
      revenue_30d: Math.round(revenueMonth),
      signups_new: (signups || []).filter(s => new Date(s.created_at).getTime() > Date.now() - 86400000).length,
      signups_pending: (signups || []).filter(s => s.status === 'pending').length,
      stamps_24h: (stamps || []).length,
      ending_soon: endingSoon.length,
      tickets_open: (tickets || []).length,
      tickets_overdue: overdueTickets.length,
      alerts_unseen: (alerts || []).length,
      activation_avg: act.length ? Math.round(act.reduce((a, m) => a + m.score, 0) / act.length) : 0,
      needs_help: act.filter(m => m.needs_help).length,
    },
    ending_soon: endingSoon.map(m => ({ name: m.name, plan: m.plan, ends_at: m.subscription_ends_at || m.trial_ends_at })),
    tickets_overdue: overdueTickets.slice(0, 10).map(t => ({ ref: t.ref, subject: t.subject, priority: t.priority })),
    needs_help: act.filter(m => m.needs_help).slice(0, 12).map(m => ({ name: m.name, plan: m.plan, score: m.score, stuck_at: m.stuck_at, days: m.days_since_signup })),
    alerts: (alerts || []).slice(0, 8).map(a => ({ kind: a.kind, title: a.title })),
    generated_at: new Date().toISOString(),
  };
  return payload;
}
async function saveDailyReport(payload) {
  await one('daily_reports?on_conflict=day', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: { day: payload.day, payload }
  }).catch(e => console.error('[daily_report]', e && e.message));
}

/* ─────────── A4: مطابقة التحويل البنكي ───────────
   تُدخل مبلغًا وتاريخًا → يقترح أعلى ٣ مطابقات مع درجة ثقة مفهومة. */
async function matchTransfer({ amount, date, payer }) {
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return { error: 'مبلغ غير صالح' };
  const at = date ? new Date(date) : new Date();
  const rows = (await one('payment_requests?select=id,ref,merchant_id,business_name,amount,status,created_at,payer_name,plan,billing_cycle&order=created_at.desc&limit=200')) || [];
  const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N}]/gu, '');
  const payerN = norm(payer);
  const scored = rows.map(r => {
    if (r.status === 'confirmed' || r.status === 'rejected') return null;
    const diff = Math.abs(Number(r.amount || 0) - amt);
    const daysApart = Math.abs((at - new Date(r.created_at)) / 86400000);
    let score = 0;
    if (diff === 0) score += 55;
    else if (diff <= 1) score += 40;
    else if (diff <= 5) score += 22;
    else if (diff <= 25) score += 8;
    else return null;
    if (daysApart <= 2) score += 25;
    else if (daysApart <= 7) score += 15;
    else if (daysApart <= 21) score += 5;
    let nameHit = false;
    if (payerN) {
      const bn = norm(r.business_name), pn = norm(r.payer_name);
      if (bn && (bn.includes(payerN) || payerN.includes(bn))) { score += 20; nameHit = true; }
      else if (pn && (pn.includes(payerN) || payerN.includes(pn))) { score += 18; nameHit = true; }
      else {
        /* تشابه جزئي بالكلمات */
        const words = String(payer || '').split(/\s+/).filter(w => w.length > 2).map(norm);
        if (words.some(w => w && (bn.includes(w) || pn.includes(w)))) { score += 10; nameHit = true; }
      }
    }
    if (r.status === 'pending') score += 8;
    return { ...r, score: Math.min(99, score), exact_amount: diff === 0, days_apart: Math.round(daysApart), name_hit: nameHit };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 3);
  return { amount: amt, date: at.toISOString(), matches: scored };
}

/* ─────────── A12: الفحص الذاتي ───────────
   فحوص قراءة فقط على بيانات المنصة — لا تكتب ولا تحذف ولا تمس بيانات تاجر. */
async function runSelfChecks() {
  const day = ryadhDay();
  const checks = [];
  const probe = async (name, fn) => {
    const t0 = Date.now();
    try {
      const detail = await fn();
      const ok = detail === true || (detail && detail.ok !== false);
      checks.push({ day, name, ok: !!ok, ms: Date.now() - t0, detail: typeof detail === 'string' ? detail : JSON.stringify(detail || {}).slice(0, 240) });
    } catch (e) {
      checks.push({ day, name, ok: false, ms: Date.now() - t0, detail: String(e && e.message || e).slice(0, 240) });
    }
  };
  await probe('قاعدة البيانات', async () => { const r = await one('merchants?select=id&limit=1'); return Array.isArray(r); });
  await probe('جدول التجار', async () => { const r = await one('merchants?select=id,name&limit=1'); return { ok: Array.isArray(r), count: (r || []).length }; });
  await probe('حسابات الدخول', async () => { const r = await one('portal_accounts?select=id,role,active&limit=5'); return { ok: Array.isArray(r), count: (r || []).length }; });
  await probe('برامج الولاء', async () => { const r = await one('loyalty_programs?select=id&limit=1'); return Array.isArray(r); });
  await probe('روابط الانضمام', async () => { const r = await one('branches?select=id,join_slug&join_slug=not.is.null&limit=1'); return Array.isArray(r); });
  await probe('الأختام', async () => { const r = await one('stamps?select=id&limit=1'); return Array.isArray(r); });
  await probe('الكروت', async () => { const r = await one('wallet_cards?select=id&limit=1'); return Array.isArray(r); });
  await probe('التذاكر', async () => { const r = await one('support_tickets?select=id&limit=1'); return Array.isArray(r); });
  await probe('أكواد الخصم', async () => { const r = await one('discount_codes?select=id&limit=1'); return Array.isArray(r); });
  await probe('سجل البريد', async () => { const r = await one('email_sends?select=id&limit=1'); return Array.isArray(r); });
  await probe('مُرسل البريد', async () => ({ ok: emailSenderConfigured(), configured: emailSenderConfigured() }));
  await probe('التنبيهات', async () => { const r = await one('provider_alerts?select=id&limit=1'); return Array.isArray(r); });
  const failed = checks.filter(c => !c.ok);
  if (checks.length) {
    await one('self_checks', { method: 'POST', prefer: 'return=minimal', body: checks }).catch(() => {});
  }
  if (failed.length) {
    await one('provider_alerts', {
      method: 'POST', body: {
        kind: 'selfcheck_failed',
        title: `فحص ليلي: ${failed.length} فحص فاشل`,
        body: failed.map(f => `${f.name}: ${f.detail}`).join('\n').slice(0, 900),
        meta: { day, failed: failed.map(f => f.name) }
      }
    }).catch(() => {});
  }
  return { day, total: checks.length, failed: failed.length, checks };
}

/* ─────────── B10: فرز التذاكر ─────────── */
const TICKET_RULES = [
  { cat: 'payment', pri: 'high', words: ['دفع', 'تحويل', 'فاتورة', 'اشتراك', 'سعر', 'خصم', 'كود', 'مبلغ', 'ريال', 'فاتوره', 'سداد', 'مدى', 'visa', 'مدفوع'] },
  { cat: 'technical', pri: 'high', words: ['خطأ', 'تعطل', 'لا يعمل', 'ما يفتح', 'ما يشتغل', 'انهار', 'باق', 'شاشة بيضاء', 'ختم ما', 'qr ما', 'بطيء', 'error', 'bug'] },
  { cat: 'complaint', pri: 'urgent', words: ['شكوى', 'زعلان', 'سيء', 'سيئه', 'غير راضي', 'استرجاع', 'الغاء', 'ألغي', 'مستحيل', 'تأخير', 'وعود'] },
  { cat: 'inquire', pri: 'normal', words: ['كيف', 'سؤال', 'استفسار', 'هل', 'متى', 'أين', 'ابغى اعرف', 'وش', 'شرح', 'تفاصيل', 'عرض'] },
];
function classifyTicket(subject, body) {
  const text = (String(subject || '') + ' ' + String(body || '')).toLowerCase();
  let best = { cat: 'inquire', pri: 'normal', hits: 0 };
  for (const r of TICKET_RULES) {
    const hits = r.words.filter(w => text.includes(w)).length;
    if (hits > best.hits) best = { cat: r.cat, pri: r.pri, hits };
  }
  if (best.cat === 'complaint') best.pri = 'urgent';
  if (!best.hits) { best.cat = 'inquire'; best.pri = 'normal'; }
  return best;
}
async function classifyOpenTickets() {
  const rows = (await one('support_tickets?select=id,ref,subject,category,priority,auto_scored_at&status=in.(open,in_progress)&order=created_at.desc&limit=100')) || [];
  let n = 0;
  for (const t of rows) {
    const msgs = (await one(`ticket_messages?ticket_id=eq.${t.id}&select=body&order=created_at.asc&limit=3`).catch(() => [])) || [];
    const body = msgs.map(m => m.body).join(' ');
    const res = classifyTicket(t.subject, body);
    const patch = { auto_category: res.cat, auto_priority: res.pri, auto_scored_at: new Date().toISOString() };
    if (!t.category) patch.category = res.cat;
    await one(`support_tickets?id=eq.${t.id}`, { method: 'PATCH', body: patch }).catch(() => {});
    n++;
  }
  return { classified: n };
}

/* ─────────── B11: سلسلة ترحيب بثلاث رسائل ───────────
   تُنشئ صفوف الخطوات عند أول تشغيل، ثم يُرسل الكرون ما استحق فقط. */
const WELCOME_STEPS = [
  { step: 1, after_hours: 0, subject: 'أول ٦٠ ثانية: أطلق كرتك الآن', build: (m) => `<p>مرحبًا ${m.name}،</p><p>لكي يعمل الكرت اليوم قبل الغد:</p><ol><li>افتح لوحتك ← «الفروع» ← انسخ رابط الانضمام.</li><li>اطبع ملصق QR من ملف التاجر في بوابة المزوّد وضعه على الكاشير.</li><li>امسحه بجوالك أنت أولًا، ثم جرّب ختمًا واحدًا.</li></ol><p>إن تعطّل شيء راسلنا من داخل اللوحة، وسنعود لك في نفس اليوم.</p>` },
  { step: 2, after_hours: 72, subject: 'كيف تحصل على أول ١٠ عملاء', build: (m) => `<p>${m.name}،</p><p>أول ١٠ عملاء لا يحتاجون إعلانًا:</p><ul><li>ضع QR على الطاولة بجانب الكوب، لا على الحائط.</li><li>قل للكاشير جملة واحدة: «تجمّع أختامك وتاخذ قهوة مجانية».</li><li>أرسل رابط الانضمام في قائمة واتساب العملاء.</li></ul><p>التاجر الذي يصل ١٠ عملاء في أول أسبوع يبقى مشتركًا عادة — لأن الكرت يصبح عادة.</p>` },
  { step: 3, after_hours: 168, subject: 'ثلاثة أخطاء تُضيّع أختام عملائك', build: (m) => `<p>${m.name}،</p><ol><li><b>ختم بلا مكافأة واضحة:</b> حدّد المكافأة نصًا («قهوة مجانية») لا «مكافأة».</li><li><b>ملصق واحد لعدة فروع:</b> لكل فرع رابط وملصق.</li><li><b>ختم مزدوج في نفس اليوم:</b> اضبط السقف اليومي حتى يبقى الحافز للعودة.</li></ol><p>هذه الثلاثة وحدها ترفع نسبة العملاء العائدين بوضوح.</p>` },
];
async function ensureWelcomeRows() {
  const rows = (await one('merchants?select=id,name,created_at,status,archived_at&order=created_at.desc&limit=200')) || [];
  const existing = (await one('merchant_welcome?select=merchant_id,step,status')) || [];
  const have = new Set(existing.map(r => r.merchant_id + ':' + r.step));
  const toAdd = [];
  rows.filter(m => !m.archived_at && m.status !== 'suspended').forEach(m => {
    WELCOME_STEPS.forEach(s => {
      if (!have.has(m.id + ':' + s.step)) toAdd.push({ merchant_id: m.id, step: s.step, status: 'pending' });
    });
  });
  if (toAdd.length) {
    await one('merchant_welcome', { method: 'POST', prefer: 'return=minimal,resolution=ignore-duplicates', body: toAdd }).catch(() => {});
  }
  return toAdd.length;
}
async function runWelcomeEmails() {
  await ensureWelcomeRows();
  const pending = (await one('merchant_welcome?status=eq.pending&select=*&order=created_at.asc&limit=40')) || [];
  const out = { sent: [], skipped: [], failed: [] };
  for (const row of pending) {
    const m = (await one(`merchants?id=eq.${row.merchant_id}&select=id,name,created_at`)) || [];
    if (!m.length) { await one(`merchant_welcome?id=eq.${row.id}`, { method: 'PATCH', body: { status: 'skipped', reason: 'merchant_missing' } }).catch(() => {}); continue; }
    const merchant = m[0];
    /* البريد: من حساب المالك في portal_accounts (بريد حقيقي) لا من جدول التسجيل */
    const acc = (await one(`portal_accounts?merchant_id=eq.${merchant.id}&role=eq.merchant&select=email,label&limit=1`).catch(() => [])) || [];
    const to = acc[0] && acc[0].email;
    const step = WELCOME_STEPS.find(s => s.step === row.step);
    if (!step) continue;
    /* شرط الإيقاف: أطلق الكرت فعليًا → لا حاجة للرسالة ٢ و٣ */
    if (row.step > 1) {
      const st = await one(`stamps?merchant_id=eq.${merchant.id}&select=id&limit=1`).catch(() => []);
      if (st && st.length) {
        await one(`merchant_welcome?id=eq.${row.id}`, { method: 'PATCH', body: { status: 'skipped', reason: 'already_active' } }).catch(() => {});
        out.skipped.push({ merchant: merchant.name, step: row.step, reason: 'already_active' });
        continue;
      }
    }
    const dueAt = new Date(merchant.created_at).getTime() + step.after_hours * 3600000;
    if (Date.now() < dueAt) continue;
    if (!to) {
      await one(`merchant_welcome?id=eq.${row.id}`, { method: 'PATCH', body: { status: 'skipped', reason: 'no_email' } }).catch(() => {});
      out.skipped.push({ merchant: merchant.name, step: row.step, reason: 'no_email' });
      continue;
    }
    if (!emailSenderConfigured()) {
      await one(`merchant_welcome?id=eq.${row.id}`, { method: 'PATCH', body: { status: 'skipped', reason: 'no_sender' } }).catch(() => {});
      out.skipped.push({ merchant: merchant.name, step: row.step, reason: 'no_sender' });
      continue;
    }
    try {
      await sendEmailLogged(to, step.subject, step.build(merchant), step.subject, 'welcome', merchant.id);
      await one(`merchant_welcome?id=eq.${row.id}`, { method: 'PATCH', body: { status: 'sent', sent_at: new Date().toISOString() } });
      out.sent.push({ merchant: merchant.name, step: row.step });
    } catch (e) {
      await one(`merchant_welcome?id=eq.${row.id}`, { method: 'PATCH', body: { status: 'failed', reason: String(e && e.message || e).slice(0, 200) } }).catch(() => {});
      out.failed.push({ merchant: merchant.name, step: row.step, error: String(e && e.message || e).slice(0, 120) });
    }
  }
  return out;
}

/* ─────────── B16: مرشد الإطلاق داخل لوحة التاجر ─────────── */
async function onboardingChecklist(merchantId) {
  const [m, branch, prog, stamps, art] = await Promise.all([
    one(`merchants?id=eq.${merchantId}&select=id,name,plan,logo_url,category,card_image_url`),
    one(`branches?merchant_id=eq.${merchantId}&select=id,join_slug,lat,lng&limit=1`),
    one(`loyalty_programs?merchant_id=eq.${merchantId}&select=id,reward_text,stamps_required`),
    one(`stamps?merchant_id=eq.${merchantId}&select=id&limit=1`),
    one(`merchants?id=eq.${merchantId}&select=card_image_url`),
  ]);
  const mm = (m || [])[0] || {};
  const b = (branch || [])[0] || {};
  const p = (prog || [])[0] || {};
  const steps = [
    { key: 'logo', label: 'اضبط شعار محلك ولونه', done: !!(mm.logo_url || mm.card_image_url) },
    { key: 'category', label: 'اختر تصنيف المحل', done: !!mm.category },
    { key: 'reward', label: 'حدّد المكافأة نصًا', done: !!(p.reward_text && p.stamps_required) },
    { key: 'branch', label: 'اضبط موقع الفرع', done: !!(b.lat && b.lng) },
    { key: 'join', label: 'فعّل رابط الانضمام', done: !!b.join_slug },
    { key: 'poster', label: 'اطبع ملصق QR', done: !!b.join_slug },
    { key: 'first_stamp', label: 'جرّب أول ختم', done: (stamps || []).length > 0 },
  ];
  const done = steps.filter(s => s.done).length;
  return { steps, done, total: steps.length, percent: Math.round(done / steps.length * 100), join_slug: b.join_slug || null, reward: p.reward_text || null };
}

/* ─────────── D15: أرقام التاجر الشهرية (تُستخدم في التقرير والتقرير الشهري) ─────────── */
/* v80 · D15 — أرقام الفترة + مقارنة بالفترة التي قبلها.
   ما كانت تنقصه النسخة الأولى: لا مقارنة، فالسؤال الحقيقي للتاجر ليس
   «كم ختمًا؟» بل «هل أنا أفضل من الشهر الماضي؟».
   المقارنة تُقرأ من نفس الجداول بنافذة مُزاحة — لا جدول جديد ولا ترحيل. */
async function merchantMonthlyStats(merchantId, days = 30) {
  const DAY = 86400000;
  const sinceNow = daysAgo(days);
  const sincePrev = daysAgo(days * 2);
  const [stamps, prevStamps, custs, redemptions, prevRedemptions] = await Promise.all([
    one(`stamps?merchant_id=eq.${merchantId}&voided_at=is.null&select=id,created_at&created_at=gte.${sinceNow}`),
    one(`stamps?merchant_id=eq.${merchantId}&voided_at=is.null&select=id,created_at&created_at=gte.${sincePrev}&created_at=lt.${sinceNow}`).catch(() => []),
    one(`customers?merchant_id=eq.${merchantId}&select=id,last_visit_at,created_at`),
    one(`redemptions?merchant_id=eq.${merchantId}&select=id,created_at&created_at=gte.${sinceNow}`).catch(() => []),
    one(`redemptions?merchant_id=eq.${merchantId}&select=id,created_at&created_at=gte.${sincePrev}&created_at=lt.${sinceNow}`).catch(() => []),
  ]);
  const byDay = {};
  (stamps || []).forEach(s => { const d = String(s.created_at).slice(0, 10); byDay[d] = (byDay[d] || 0) + 1; });
  const days7 = Object.entries(byDay).sort((a, b) => b[1] - a[1]).slice(0, 7);
  const returning = (custs || []).filter(c => c.last_visit_at && (custs || []).length && new Date(c.last_visit_at).getTime() > Date.now() - days * DAY).length;
  /* عملاء جدد في الفترة الحالية مقابل السابقة */
  const newNow = (custs || []).filter(c => c.created_at && new Date(c.created_at).getTime() >= Date.now() - days * DAY).length;
  const newPrev = (custs || []).filter(c => c.created_at && new Date(c.created_at).getTime() >= Date.now() - 2 * days * DAY
    && new Date(c.created_at).getTime() < Date.now() - days * DAY).length;

  const now = { stamps: (stamps || []).length, redemptions: (redemptions || []).length, new_customers: newNow };
  const prev = { stamps: (prevStamps || []).length, redemptions: (prevRedemptions || []).length, new_customers: newPrev };
  /* نسبة التغيّر: null لا صفر-كذبًا حين لا توجد فترة سابقة تُقارَن بها */
  const delta = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : (a > 0 ? null : 0));
  const trend = (a, b) => (b === 0 && a === 0 ? 'flat' : b === 0 ? 'new' : a > b ? 'up' : a < b ? 'down' : 'flat');

  return {
    days,
    ...now,
    customers_total: (custs || []).length,
    customers_active: returning,
    peak_days: days7.map(([d, n]) => ({ day: d, stamps: n })),
    best_day: days7[0] ? days7[0][0] : null,
    /* المقارنة — جاهزة للرسم بلا حساب إضافي في المتصفح */
    compare: {
      previous: prev,
      stamps_pct: delta(now.stamps, prev.stamps),
      redemptions_pct: delta(now.redemptions, prev.redemptions),
      new_customers_pct: delta(now.new_customers, prev.new_customers),
      stamps_trend: trend(now.stamps, prev.stamps),
      redemptions_trend: trend(now.redemptions, prev.redemptions),
      new_customers_trend: trend(now.new_customers, prev.new_customers),
      /* جملة واحدة يفهمها التاجر — لا نسبة صمّاء */
      verdict: (() => {
        const d = now.stamps - prev.stamps;
        if (prev.stamps === 0 && now.stamps === 0) return 'لا حركة أختام في الفترتين — ابدأ بتشجيع أول ٥ عملاء على الانضمام.';
        if (prev.stamps === 0) return `بداية نشاط: ${now.stamps} ختمًا هذا الشهر بلا شهر سابق للمقارنة.`;
        if (d > 0) return `أفضل من الشهر الماضي بـ${d} ختمًا (+${delta(now.stamps, prev.stamps)}%).`;
        if (d < 0) return `أقل من الشهر الماضي بـ${Math.abs(d)} ختمًا (${delta(now.stamps, prev.stamps)}%).`;
        return 'ثابت مقارنة بالشهر الماضي — الحركة نفسها، والفرصة في تحريك العملاء الخاملين.';
      })(),
    },
  };
}


/* ═══════════════════════════════════════════════════════════════════════════
   v80 · مولّد ملصق QR (B9) — بلا مكتبات خارجية
   ملصق A6 عمودي (595×842 نقطة) · QR تصحيح أخطاء M · حتى النسخة ١٠
   ═══════════════════════════════════════════════════════════════════════════ */
function qrMatrix(text) {
  /* جداول المستوى M للنسخ ١–١٠ فقط: رابط انضمام لا يبلغ ٢١٠ بايت */
  const DATA_CW = [0, 16, 28, 44, 64, 86, 108, 124, 154, 182, 216];
  const ECC_CW = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
  const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

  const bytes = Array.from(new TextEncoder().encode(String(text)));
  let version = 0;
  for (let v = 1; v <= 10; v++) {
    /* وضع بايت: 4 بت للوضع + عدّاد 8 بت (النسخ 1–9) أو 16 بت (النسخ 10+) */
    const need = 4 + (v <= 9 ? 8 : 16) + bytes.length * 8;
    if (need <= DATA_CW[v] * 8) { version = v; break; }
  }
  if (!version) throw new Error('qr_too_long');

  const dim = 17 + 4 * version;
  const m = Array.from({ length: dim }, () => new Array(dim).fill(0));
  const fixed = Array.from({ length: dim }, () => new Array(dim).fill(false));
  const set = (r, c, v) => { if (r >= 0 && r < dim && c >= 0 && c < dim) { m[r][c] = v; fixed[r][c] = true; } };

  /* أنماط الكشف الثلاثة */
  const finder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
      if (!inside) { set(r0 + r, c0 + c, 0); continue; }
      const ring = r === 0 || r === 6 || c === 0 || c === 6;
      const core = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      set(r0 + r, c0 + c, ring || core ? 1 : 0);
    }
  };
  finder(0, 0); finder(0, dim - 7); finder(dim - 7, 0);
  /* التوقيت */
  for (let i = 8; i < dim - 8; i++) { set(6, i, i % 2 === 0 ? 1 : 0); set(i, 6, i % 2 === 0 ? 1 : 0); }
  /* المحاذاة */
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const ap = ALIGN[version] || [];
  ap.forEach(r => ap.forEach(c => {
    if ((r <= 8 && c <= 8) || (r <= 8 && c >= dim - 9) || (r >= dim - 9 && c <= 8)) return;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      const ring = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
      set(r + dr, c + dc, ring ? 1 : 0);
    }
  }));
  /* حجز مناطق التنسيق */
  const reserve = (r0, c0, h, w) => { for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (r0 + r < dim && c0 + c < dim) fixed[r0 + r][c0 + c] = true; };
  reserve(8, 0, 1, 9); reserve(0, 8, 9, 1); reserve(8, dim - 8, 1, 8); reserve(dim - 7, 8, 7, 1);
  if (version >= 7) { reserve(0, dim - 11, 6, 3); reserve(dim - 11, 0, 3, 6); }
  set(dim - 8, 8, 1); /* الوحدة الداكنة الإلزامية */

  /* معلومات النسخة (٧+): BCH(18,6) بالمولّد 0x1F25 — تُكتب في الموضعين */
  if (version >= 7) {
    let v = version << 12;
    for (let i = 17; i >= 12; i--) if ((v >> i) & 1) v ^= 0x1F25 << (i - 12);
    const vb = (version << 12) | v;
    const bit = (i) => (vb >> i) & 1; /* b0 أولًا في القراءة الصفّية */
    for (let i = 0; i < 18; i++) {
      const r = Math.floor(i / 3), c = i % 3;
      set(r, dim - 11 + c, bit(i));
      set(dim - 11 + c, r, bit(i));
    }
  }

  /* تسلسل البيانات */
  const bits = [];
  const push = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(0b0100, 4);
  push(bytes.length, version <= 9 ? 8 : 16);
  bytes.forEach(b => push(b, 8));
  /* الحشو كما يفرضه المعيار: مُنهٍ بأصفار حتى حدّ البايت، ثم 0xEC و0x11 بالتناوب */
  const capBits = DATA_CW[version] * 8;
  if (bits.length > capBits) throw new Error('qr_overflow');
  while (bits.length % 8 !== 0) bits.push(0);
  const dc = [];
  for (let i = 0; i < bits.length; i += 8) { let v = 0; for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j]; dc.push(v); }
  let pad = 0;
  while (dc.length < DATA_CW[version]) dc.push(pad++ % 2 === 0 ? 0xEC : 0x11);

  /* ريد-سولومون على GF(256) */
  const EXP = new Array(512), LOG = new Array(256);
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const mul = (a, b) => (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
  const gen = (n) => {
    let g = [1];
    for (let i = 0; i < n; i++) {
      const ng = new Array(g.length + 1).fill(0);
      for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= mul(g[j], EXP[i]); }
      g = ng;
    }
    return g;
  };
  const encode = (data, n) => {
    const g = gen(n), res = new Array(n).fill(0);
    for (const b of data) {
      const f = b ^ res.shift();
      res.push(0);
      for (let i = 0; i < n; i++) res[i] ^= mul(g[i + 1], f);
    }
    return res;
  };

  const nb = BLOCKS[version], eccN = ECC_CW[version];
  const shortLen = Math.floor(DATA_CW[version] / nb), numLong = DATA_CW[version] % nb;
  const dataBlocks = [], eccBlocks = [];
  let off = 0;
  for (let i = 0; i < nb; i++) {
    const len = shortLen + (i >= nb - numLong ? 1 : 0);
    const blk = dc.slice(off, off + len); off += len;
    dataBlocks.push(blk); eccBlocks.push(encode(blk, eccN));
  }
  const stream = [];
  const maxLen = Math.max(...dataBlocks.map(b => b.length));
  for (let i = 0; i < maxLen; i++) for (const b of dataBlocks) if (i < b.length) stream.push(b[i]);
  for (let i = 0; i < eccN; i++) for (const b of eccBlocks) stream.push(b[i]);
  const streamBits = [];
  stream.forEach(b => { for (let i = 7; i >= 0; i--) streamBits.push((b >> i) & 1); });

  /* التنسيق */
  /* بتّات التنسيق: تُعاد من الأعلى (b14) إلى الأدنى (b0) — كما يفرضها ISO/IEC 18004 */
  const formatBits = (mask) => {
    const data = (0 << 3) | mask; /* 0 = المستوى M */
    let rem = data << 10;
    for (let i = 14; i >= 10; i--) if ((rem >> i) & 1) rem ^= 0x537 << (i - 10);
    const v = ((data << 10) | rem) ^ 0x5412;
    return Array.from({ length: 15 }, (_, i) => (v >> (14 - i)) & 1);
  };
  const MASK = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => ((((r * c) % 2) + ((r * c) % 3)) % 2) === 0,
    (r, c) => ((((r + c) % 2) + ((r * c) % 3)) % 2) === 0,
  ];
  /* موضعان لكل بت: A أفقي أعلى اليسار · B عمودي */
  const posA = (i) => [8, i < 6 ? i : (i < 8 ? i + 1 : dim - 15 + i)];
  const posB = (i) => [i < 8 ? dim - 1 - i : (i === 8 ? 7 : 14 - i), 8];

  const build = (mask) => {
    const g = m.map(row => row.slice());
    let idx = 0, up = true;
    for (let col = dim - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (let k = 0; k < dim; k++) {
        const row = up ? dim - 1 - k : k;
        for (const c of [col, col - 1]) {
          if (fixed[row][c]) continue;
          let bit = idx < streamBits.length ? streamBits[idx++] : 0;
          if (MASK[mask](row, c)) bit ^= 1;
          g[row][c] = bit;
        }
      }
      up = !up;
    }
    const fb = formatBits(mask);
    for (let i = 0; i < 15; i++) {
      const [r1, c1] = posA(i); g[r1][c1] = fb[i];
      const [r2, c2] = posB(i); g[r2][c2] = fb[i];
    }
    g[dim - 8][8] = 1; /* الوحدة الداكنة الثابتة */
    return g;
  };
  const penalty = (g) => {
    let p = 0;
    const line = (arr) => {
      let run = 1, sc = 0;
      for (let i = 1; i < arr.length; i++) { if (arr[i] === arr[i - 1]) run++; else { if (run >= 5) sc += 3 + run - 5; run = 1; } }
      if (run >= 5) sc += 3 + run - 5;
      /* أنماط 1:1:3:1:1 المماثلة للكشف */
      for (let i = 0; i + 10 < arr.length; i++) {
        const s = arr.slice(i, i + 11).join('');
        if (s === '10111010000' || s === '00001011101') sc += 40;
      }
      return sc;
    };
    for (let r = 0; r < dim; r++) p += line(g[r]);
    for (let c = 0; c < dim; c++) p += line(g.map(row => row[c]));
    let dark = 0;
    for (let r = 0; r < dim; r++) for (let c = 0; c < dim; c++) if (g[r][c]) dark++;
    p += Math.floor(Math.abs(dark / (dim * dim) - 0.5) * 20) * 10;
    return p;
  };
  let best = null, bestP = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const g = build(mask);
    const pn = penalty(g);
    if (pn < bestP) { bestP = pn; best = g; }
  }
  return best;
}

function buildPosterSVG({ merchant, branch, city, link }) {
  const matrix = qrMatrix(link);
  const N = matrix.length;
  const QUIET = 4;
  const qrPx = 300;
  const cell = qrPx / (N + QUIET * 2);
  let rects = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (!matrix[r][c]) continue;
    rects += `<rect x="${((c + QUIET) * cell).toFixed(2)}" y="${((r + QUIET) * cell).toFixed(2)}" width="${(cell * 1.02).toFixed(2)}" height="${(cell * 1.02).toFixed(2)}"/>`;
  }
  const W = 595, H = 842;
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#FBF8F1"/>
  <rect x="0" y="0" width="${W}" height="112" fill="#0E4436"/>
  <text x="${W / 2}" y="48" text-anchor="middle" direction="rtl" unicode-bidi="isolate" font-family="Cairo,Tahoma,sans-serif" font-size="27" font-weight="700" fill="#FBF8F1">${esc(merchant)}</text>
  <text x="${W / 2}" y="82" text-anchor="middle" direction="rtl" unicode-bidi="isolate" font-family="Cairo,Tahoma,sans-serif" font-size="15" fill="#E0A93B">${esc(branch)}${city ? ' — ' + esc(city) : ''}</text>
  <rect x="${(W - 344) / 2}" y="150" width="344" height="344" rx="18" fill="#ffffff" stroke="#135643" stroke-width="2"/>
  <g transform="translate(${(W - qrPx) / 2}, 172)" fill="#0E4436">${rects}</g>
  <text x="${W / 2}" y="546" text-anchor="middle" direction="rtl" unicode-bidi="isolate" font-family="Cairo,Tahoma,sans-serif" font-size="26" font-weight="700" fill="#1A2B33">اجمع أختامك واحصل على مكافأتك</text>
  <text x="${W / 2}" y="580" text-anchor="middle" direction="rtl" unicode-bidi="isolate" font-family="Cairo,Tahoma,sans-serif" font-size="16" fill="#6B7C86">امسح الرمز بكاميرا جوالك — بلا تطبيق</text>
  <rect x="70" y="616" width="${W - 140}" height="2" fill="#E7EDF2"/>
  <text x="${W / 2}" y="658" text-anchor="middle" direction="rtl" unicode-bidi="isolate" font-family="Cairo,Tahoma,sans-serif" font-size="18" font-weight="700" fill="#135643">خطوتان فقط</text>
  <text x="${W / 2}" y="692" text-anchor="middle" direction="rtl" unicode-bidi="isolate" font-family="Cairo,Tahoma,sans-serif" font-size="15" fill="#1A2B33">١. امسح الرمز · ٢. اكتب اسمك الأول</text>
  <text x="${W / 2}" y="724" text-anchor="middle" direction="rtl" unicode-bidi="isolate" font-family="Cairo,Tahoma,sans-serif" font-size="14" fill="#6B7C86">كرتك يبقى في جوالك — لا ورق ولا بطاقة تُنسى</text>
  <rect x="0" y="${H - 84}" width="${W}" height="84" fill="#0E4436"/>
  <text x="${W / 2}" y="${H - 50}" text-anchor="middle" direction="rtl" unicode-bidi="isolate" font-family="Cairo,Tahoma,sans-serif" font-size="17" font-weight="700" fill="#E0A93B">بصمة إبداع</text>
  <text x="${W / 2}" y="${H - 24}" text-anchor="middle" font-family="Cairo,Tahoma,sans-serif" font-size="11" fill="#FBF8F1" opacity="0.7">${esc(link)}</text>
</svg>`;
}

async function merchantOr404(mid) {
  const rows = await scoped(mid, `merchants?id=eq.${mid}&select=*`);
  if (!rows || !rows.length) { const e = new Error('merchant_not_found'); e.status = 404; throw e; }
  return rows[0];
}
async function customerRow(mid, cid) {
  const rows = await scoped(mid, `customer_directory?merchant_id=eq.${mid}&id=eq.${cid}&select=*`);
  return rows && rows[0];
}
function linkUrl(req, token) { return `${baseUrl(req)}/card/${token}`; }
/* منطق تشغيلي مشترك بين التاجر والكاشير (نفس الفحوص + نفس idempotency). الكاشير لا يملك أي منطق مختلف. */
async function applyStamp(mid, b, req) {
  const row = await customerRow(mid, b.customer_id);
  if (!row || !row.card_id) return { status: 404, body: { error: 'لا يوجد كرت لهذا العميل' } };
  const dup = await existingIdempotent(mid, 'stamps', req, b);
  if (dup) return { status: 200, body: { ok: true, duplicate: true, customer: await customerRow(mid, row.id) } };
  if (row.status === 'deleted' || row.status === 'blocked' || row.card_status !== 'active') return { status: 400, body: { error: 'الكرت غير نشط' } };
  /* حاجز الاكتمال: الكرت المكتمل لا يقبل أختامًا جديدة قبل الاستبدال.
     بدونه كان بإمكان الختم أن يتجاوز الحد (9/8 و10/8…) فيضيع الفائض عند التصفير
     لأن fn_apply_redemption يخصم stamps_required فقط. */
  const reqN = Number(row.stamps_required || 8), cntN = Number(row.stamps_count || 0);
  if (cntN >= reqN) {
    return { status: 409, body: { error: 'الكرت مكتمل — استبدل المكافأة أولًا ثم أضف ختمًا جديدًا', code: 'card_complete', stamps_count: cntN, stamps_required: reqN } };
  }
  const src = b.source || 'manual';
  if (!['qr', 'nfc', 'pos', 'manual', 'gift', 'referral', 'api'].includes(src)) return { status: 400, body: { error: 'مصدر ختم غير صالح' } };
  const r = await insertIdempotent(mid, 'stamps', { merchant_id: mid, card_id: row.card_id, branch_id: b.branch_id || row.origin_branch_id, source: src, idempotency_key: b.idempotency_key }, req);
  if (!r.duplicate && r.row) {
    try {
      const since = new Date(Date.now() - 24 * 3600000).toISOString();
      const ev = await scoped(mid, `circle_events?merchant_id=eq.${mid}&card_id=eq.${row.card_id}&event_type=in.(open,enter)&created_at=gte.${since}&select=id&limit=1`);
      if (ev && ev.length) await logCircleEvent(mid, row.card_id, b.branch_id || row.origin_branch_id, 'stamp_after_open', r.row.id);
    } catch {}
    /* الدفعة 2: مكافأة الإحالة عند أول ختم للمُحال (إن كانت الميزة مفعّلة) */
    await soft('referral.reward', async () => { const m = await merchantOr404(mid); const f = await featuresFor(m.plan, m.id); if (f.referrals) await maybeRewardReferral(mid, row.id, row.card_id); });
  }
  const after = await customerRow(mid, row.id);
  await syncWalletPass(mid, after);
  /* v57: تنبيه «اقتربت من المكافأة» — مرة واحدة لكل كرت، ولا يكسر الختم إن فشل. */
  if (!r.duplicate && after) await soft('push.near_reward', () => pushNearReward(mid, after));
  return { status: r.duplicate ? 200 : 201, body: { ok: true, duplicate: r.duplicate, customer: after } };
}
async function applyRedemption(mid, b, req) {
  const row = await customerRow(mid, b.customer_id);
  if (!row || !row.card_id) return { status: 404, body: { error: 'لا يوجد كرت' } };
  const dup = await existingIdempotent(mid, 'redemptions', req, b);
  if (dup) return { status: 200, body: { ok: true, duplicate: true, customer: await customerRow(mid, row.id) } };
  if (row.stamps_count < row.stamps_required) return { status: 400, body: { error: 'الأختام غير مكتملة' } };
  let r;
  try {
    r = await insertIdempotent(mid, 'redemptions', { merchant_id: mid, card_id: row.card_id, branch_id: b.branch_id || row.origin_branch_id, reward_text: row.reward_text, idempotency_key: b.idempotency_key }, req);
  } catch (e) {
    /* سباق: طلبان متزامنان على نفس الكرت — المشغّل يرفع insufficient_stamps للأول بعد
       أن صفّر الثاني الرصيد. نُعيد رفضًا واضحًا بدل 500، ونعيد حالة الكرت الحالية. */
    const msg = String((e && (e.details && e.details.message)) || (e && e.message) || '');
    if (/insufficient_stamps/.test(msg)) {
      return { status: 409, body: { error: 'تم استبدال المكافأة للتو — حدّث الشاشة', code: 'already_redeemed', customer: await customerRow(mid, row.id) } };
    }
    throw e;
  }
  const after = await customerRow(mid, row.id);
  await syncWalletPass(mid, after);
  return { status: r.duplicate ? 200 : 201, body: { ok: true, duplicate: r.duplicate, customer: after } };
}
/* إلغاء ختم أُضيف بالخطأ — إلغاء منطقي يحفظ السجل، والمشغّل (trigger) يخصم العدّادات.
   التاجر: أي ختم. الكاشير: أختام اليوم فقط. المزود: أي ختم لأي تاجر. */
async function voidStamp(mid, stampId, actor, reason, { todayOnly = false } = {}) {
  const rows = await scoped(mid, `stamps?id=eq.${stampId}&merchant_id=eq.${mid}&select=*`);
  const st = rows && rows[0];
  if (!st) { const e = new Error('الختم غير موجود'); e.status = 404; throw e; }
  if (st.voided_at) { const e = new Error('هذا الختم ملغى مسبقًا'); e.status = 409; throw e; }
  if (todayOnly) {
    const day = new Date(st.created_at).toISOString().slice(0, 10);
    if (day !== new Date().toISOString().slice(0, 10)) { const e = new Error('الكاشير يستطيع إلغاء أختام اليوم فقط — راجع صاحب المتجر'); e.status = 403; throw e; }
  }
  const why = String(reason || '').trim().slice(0, 200) || 'تصحيح خطأ';
  const updated = await scoped(mid, `stamps?id=eq.${stampId}&merchant_id=eq.${mid}`, {
    method: 'PATCH', prefer: 'return=representation',
    body: { voided_at: new Date().toISOString(), voided_by: actor, void_reason: why }
  });
  try {
    await one('audit_log', { method: 'POST', body: { merchant_id: mid, actor, action: 'stamp.void', entity: 'stamp', entity_id: String(stampId), details: { card_id: st.card_id, reason: why } } });
  } catch {}
  const cardRows = await scoped(mid, `wallet_cards?merchant_id=eq.${mid}&id=eq.${st.card_id}&select=customer_id`);
  const cid = cardRows && cardRows[0] && cardRows[0].customer_id;
  const after = cid ? await customerRow(mid, cid) : null;
  if (after) await syncWalletPass(mid, after);
  return { stamp: updated[0], customer: after };
}
/* ----- الدفعة 1: الدائرة الذكية + السلسلة/المفاجأة ----- */
async function circleBranches(mid) {
  return (await scoped(mid, `branches?merchant_id=eq.${mid}&active=eq.true&select=id,name,city,address,lat,lng,radius_m,circle_message,weekly_cap,quiet_hours,active&order=created_at.asc`)) || [];
}
function renderTpl(tpl, v) {
  return String(tpl || '')
    .replace(/\{الاسم\}|\{name\}/gi, v.name || '')
    .replace(/\{المتبقي\}|\{remaining\}/gi, String(v.remaining ?? ''))
    .replace(/\{المكافأة\}|\{reward\}/gi, v.reward || '')
    .replace(/\{الصنف_المفضل\}|\{item\}|\{favorite\}/gi, v.item || '');
}
async function cardWalletExtras(mid, row) {
  const extras = { streak_weeks: 0, longest_streak: 0, surprise_text: null, circle_message: null };
  try {
    const wc = await scoped(mid, `wallet_cards?merchant_id=eq.${mid}&id=eq.${row.card_id}&select=streak_weeks,longest_streak,surprise_text,origin_branch_id`);
    const w = wc && wc[0];
    if (w) { extras.streak_weeks = w.streak_weeks || 0; extras.longest_streak = w.longest_streak || 0; extras.surprise_text = w.surprise_text || null; }
    const branches = await circleBranches(mid);
    const br = branches.find(b => b.id === (w && w.origin_branch_id)) || branches[0];
    if (br && br.circle_message) {
      extras.circle_message = renderTpl(br.circle_message, { name: row.first_name, remaining: Math.max((row.stamps_required || 8) - (row.stamps_count || 0), 0), reward: row.reward_text, item: row.favorite_item });
    }
  } catch {}
  return extras;
}
async function walletPayload(mid, row) {
  const branches = await circleBranches(mid);
  const extras = await cardWalletExtras(mid, row);
  return { branches, card: { card_id: row.card_id, card_code: row.card_id, first_name: row.first_name, stamps_count: row.stamps_count, stamps_required: row.stamps_required, reward_text: row.reward_text, tier: row.tier, branch_name: row.branch_name, ...extras } };
}
/* تحديث كرت Google Wallet بعد كل ختم/استبدال — لا يُفشل العملية الأساسية أبدًا. */
/* يُنتظر عمدًا: في Serverless (Vercel) تُقتل المهام المعلّقة بعد إرجاع الاستجابة،
   فكان كارت المحفظة يبقى قديمًا (8/8) رغم تصفير العدّاد في قاعدة البيانات.
   مهلة 6 ثوانٍ وسقف زمني يحفظ سرعة الاستجابة، وأي فشل يُسجَّل ولا يُفشل العملية. */
const WALLET_SYNC_TIMEOUT_MS = 6000;
/* منع التراكب: عدة مزامنات لنفس الكرت في لحظة واحدة كانت تتصادم على 409
   وتُنتج أخطاء وتحديثات مكررة. نُبقي واحدة جارية لكل كرت. */
const walletSyncInFlight = new Map();
async function syncWalletPass(mid, row) {
  try {
    if (!row || !row.card_id || !wallet.config().enabled) return;
    if (walletSyncInFlight.has(row.card_id)) return walletSyncInFlight.get(row.card_id);
    const run = (async () => {
      const m = await merchantOr404(mid);
      const payload = await walletPayload(mid, row);
      const out = await wallet.updateCard({ merchant: m, card: payload.card, branches: payload.branches });
      /* فشل المزامنة لم يكن يُسجَّل أبدًا (catch صامت) فبقيت المحفظة قديمة بلا أثر.
         الآن يُسجَّل في سجل التدقيق ليظهر في لوحة المزود ويُشخَّص. */
      if (out && out.ok === false && out.status !== 409) {
        await one('audit_log', { method: 'POST', body: {
          merchant_id: mid, actor: 'system', action: 'wallet.sync_failed', entity: 'wallet_cards',
          entity_id: String(row.card_id),
          details: { step: out.step || 'object', status: out.status || null, message: (out.body && out.body.error && out.body.error.message) || null }
        } }).catch(() => {});
        console.warn('[wallet.sync]', mid, row.card_id, out.status, out.step || '');
      }
    })().catch(e => console.warn('[wallet.sync] exception', mid, row && row.card_id, e && e.message))
       .finally(() => walletSyncInFlight.delete(row.card_id));
    walletSyncInFlight.set(row.card_id, run);
    await Promise.race([run, new Promise(r => setTimeout(r, WALLET_SYNC_TIMEOUT_MS))]);
  } catch (e) { console.warn('[wallet.sync] outer', e && e.message); }
}
/* تحديث مواقع الدائرة على قالب Google بعد تغيير الفروع — best-effort. */
function syncCircleClass(mid, origin) {
  try {
    if (!wallet.config().enabled) return;
    (async () => {
      const m = await merchantOr404(mid);
      const branches = await circleBranches(mid);
      await wallet.syncClass({ merchant: m, branches, origin });
    })().catch(() => {});
  } catch {}
}
/* تسجيل حدث دائرة ذكية (بموافقة/تفاعل العميل فقط) — يُستخدم في لوحة التحويل. */
async function logCircleEvent(mid, cardId, branchId, type, stampId) {
  try {
    await one('circle_events', { method: 'POST', body: { merchant_id: mid, card_id: cardId, branch_id: branchId || null, event_type: type, consented: true, stamp_id: stampId || null } });
  } catch {}
}
function riyadhNow() { return new Date(Date.now() + 3 * 3600000); } /* تقريب UTC+3 */
function riyadhHour() { return riyadhNow().getUTCHours(); }
function inQuietHours() { const h = riyadhHour(); return h >= 22 || h < 8; }
async function createCardLink(mid, cid, branchId, channel = 'link') {
  const rows = await scoped(mid, 'card_links', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, customer_id: cid, branch_id: branchId || null, channel } });
  return rows[0];
}
/* P0-4: look up an already-applied operation by its idempotency key (before preconditions,
   so a retry still returns the original success even after the card state has changed). */
async function existingIdempotent(mid, table, req, body) {
  const raw = String(req.headers['idempotency-key'] || body.idempotency_key || '').trim().slice(0, 200);
  if (!raw) return null;
  const key = `${mid}:${raw}`;
  const ex = await scoped(mid, `${table}?merchant_id=eq.${mid}&idempotency_key=eq.${encodeURIComponent(key)}&select=*`);
  return (ex && ex.length) ? ex[0] : null;
}
/* P0-4: idempotent insert. Key is namespaced per merchant to avoid cross-tenant collisions.
   On unique-violation (23505) we return the existing row instead of double-applying. */
async function insertIdempotent(mid, table, body, req) {
  const raw = String(req.headers['idempotency-key'] || body.idempotency_key || '').trim().slice(0, 200);
  const key = raw ? `${mid}:${raw}` : null;
  try {
    const rows = await scoped(mid, table, { method: 'POST', prefer: 'return=representation', body: { ...body, idempotency_key: key } });
    return { row: rows[0], duplicate: false };
  } catch (e) {
    if (key && e.details && e.details.code === '23505') {
      const ex = await scoped(mid, `${table}?merchant_id=eq.${mid}&idempotency_key=eq.${encodeURIComponent(key)}&select=*`);
      if (ex && ex.length) return { row: ex[0], duplicate: true };
    }
    throw e;
  }
}


/* ----- الدفعة 1: محرك المناسبات التلقائية (جدولة + إرسال حقيقي) ----- */
const DAY_MS = 864e5;
/* تواريخ المناسبات السعودية. الهجري تقريبي (±1 يوم حسب الرؤية) — يُحدَّث سنويًا. */
const SA_OCCASIONS = {
  national_day: { month: 9, day: 23 },
  founding_day: { month: 2, day: 22 },
  payday: { day: 27 }, /* يوم الراتب الحكومي ~27 من كل شهر */
  ramadan_eid: {
    2025: { ramadan: '2025-03-01', eid_fitr: '2025-03-30', eid_adha: '2025-06-06' },
    2026: { ramadan: '2026-02-18', eid_fitr: '2026-03-20', eid_adha: '2026-05-27' },
    2027: { ramadan: '2027-02-08', eid_fitr: '2027-03-10', eid_adha: '2027-05-17' },
    2028: { ramadan: '2028-01-28', eid_fitr: '2028-02-26', eid_adha: '2028-05-05' }
  }
};
function riyadhDateStr(d = new Date()) { return new Date(d.getTime() + 3 * 3600000).toISOString().slice(0, 10); }
function occasionDates(kind, year) {
  if (kind === 'national_day') return [`${year}-09-23`];
  if (kind === 'founding_day') return [`${year}-02-22`];
  if (kind === 'ramadan_eid') { const t = SA_OCCASIONS.ramadan_eid[year]; return t ? [t.ramadan, t.eid_fitr, t.eid_adha] : []; }
  return [];
}
/* هل الحملة مستحقة اليوم؟ (birthday يوم ميلاد العميل، payday يوم 27، المناسبات بتواريخها) */
function campaignDueToday(c, todayStr) {
  const sch = c.schedule || {};
  if (c.kind === 'payday') { const day = Number(sch.day || 27); const y = Number(todayStr.slice(0, 4)), m = Number(todayStr.slice(5, 7)); const last = new Date(Date.UTC(y, m, 0)).getUTCDate(); return Number(todayStr.slice(8, 10)) === Math.min(day, last); }
  if (c.kind === 'national_day' || c.kind === 'founding_day' || c.kind === 'ramadan_eid') {
    const year = Number(todayStr.slice(0, 4));
    return occasionDates(c.kind, year).includes(todayStr);
  }
  if (c.kind === 'custom') { return sch.date === todayStr; }
  return false; /* birthday يُعالج لكل عميل على حدة */
}
function nextRunAt(c, from = new Date()) {
  const today = riyadhDateStr(from);
  if (c.kind === 'payday') {
    const day = Number((c.schedule || {}).day || 27);
    let y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
    for (let i = 0; i < 14; i++) {
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate(); const d = Math.min(day, last);
      const cand = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (cand > today) return cand + 'T06:00:00.000Z'; /* 09:00 الرياض */
      m++; if (m > 12) { m = 1; y++; }
    }
  }
  if (c.kind === 'national_day' || c.kind === 'founding_day' || c.kind === 'ramadan_eid') {
    for (let y = Number(today.slice(0, 4)); y <= Number(today.slice(0, 4)) + 1; y++) {
      for (const d of occasionDates(c.kind, y)) if (d >= today) return d + 'T06:00:00.000Z';
    }
  }
  if (c.kind === 'custom' && (c.schedule || {}).date) return c.schedule.date >= today ? c.schedule.date + 'T06:00:00.000Z' : null;
  if (c.kind === 'birthday') return null; /* يومي */
  return null;
}
function campaignChannelStatus() {
  return { whatsapp: whatsappConfigured(), email: emailSenderConfigured(), sms: !!process.env.SMS_WEBHOOK_URL };
}
/* عملاء مؤهلون للحملة: موافقة تواصل + نشطون. birthday يُصفّى باليوم. */
async function eligibleCustomers(mid, c, todayStr) {
  const rows = await scoped(mid, `customer_directory?merchant_id=eq.${mid}&contact_consent=eq.true&status=eq.active&select=id,first_name,phone,email,favorite_item,birthday,card_id,stamps_count,stamps_required,reward_text`);
  let list = rows || [];
  if (c.kind === 'birthday') {
    const md = todayStr.slice(5);
    list = list.filter(x => x.birthday && String(x.birthday).slice(5) === md);
  }
  return list;
}
/* ----- هدية الميلاد: يتحكم التاجر بالنوع (none/stamps/dessert/service/discount/custom) ----- */
function birthdayGiftLabel(c) {
  if (!c || c.gift_type === 'none') return '';
  const custom = String(c.gift_label || '').trim();
  if (c.gift_type === 'stamps') return custom || `${c.gift_stamps || 2} أختام إضافية في يوم ميلادك ☕`;
  if (custom) return custom;
  return ({ dessert: 'حلا هدية 🍰', service: 'خدمة هدية 🎁', discount: 'بطاقة خصم 🎟️', custom: 'هدية عيد الميلاد 🎁' })[c.gift_type] || 'هدية عيد الميلاد 🎁';
}
const birthdayCode = () => 'BD-' + crypto.randomBytes(3).toString('hex').toUpperCase();
/* إصدار قسيمة فريدة للأنواع غير الختمية — مرة واحدة سنويًا (unique customer_id+year)، ذرّي عبر منع التكرار. */
async function issueBirthdayVoucher(mid, c, x, today) {
  if (!['dessert', 'service', 'discount', 'custom'].includes(c.gift_type)) return null;
  const year = Number(today.slice(0, 4));
  const existing = await one(`birthday_gifts?customer_id=eq.${x.id}&year=eq.${year}&select=*`);
  if (existing && existing.length) return existing[0];
  const expires = new Date(new Date(today + 'T00:00:00Z').getTime() + (c.gift_valid_days || 7) * DAY_MS).toISOString();
  try {
    return (await one('birthday_gifts', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, customer_id: x.id, card_id: x.card_id || null, campaign_id: c.id, year, gift_type: c.gift_type, gift_label: birthdayGiftLabel(c), code: birthdayCode(), status: 'issued', expires_at: expires } }))[0];
  } catch (e) { if (String(e.details && e.details.code) === '23505') { const r = await one(`birthday_gifts?customer_id=eq.${x.id}&year=eq.${year}&select=*`); return r && r[0]; } throw e; }
}
function birthdayGiftSuffix(c, gift) {
  if (!c || c.kind !== 'birthday' || c.gift_type === 'none') return '';
  const label = birthdayGiftLabel(c);
  if (c.gift_type === 'stamps') return `\n🎁 ${label} — تُضاف تلقائيًا عند أول ختم في يوم ميلادك.`;
  if (gift && gift.code) return `\n🎁 ${label}\nرمز الهدية: ${gift.code}\nصالح حتى ${String(gift.expires_at || '').slice(0, 10)} — أظهره عند الكاشير لاستبدال هديتك.`;
  return `\n🎁 ${label} — تصدر قسيمته في يوم ميلادك.`;
}
/* استبدال قسيمة هدية الميلاد (كاشير/تاجر) — ذرّي: الشرط status=issued داخل التحديث يمنع الاستبدال المزدوج. */
async function redeemBirthdayGift(mid, code, actor) {
  const clean = String(code || '').trim().toUpperCase();
  if (!clean) return { status: 400, body: { error: 'أدخل رمز الهدية' } };
  const rows = await scoped(mid, `birthday_gifts?merchant_id=eq.${mid}&code=eq.${encodeURIComponent(clean)}&select=*`);
  const g = rows && rows[0];
  if (!g) return { status: 404, body: { error: 'رمز الهدية غير موجود' } };
  if (g.status === 'redeemed') return { status: 409, body: { error: 'هذه الهدية استُبدلت مسبقًا', gift: g } };
  if (g.status === 'applied') return { status: 409, body: { error: 'هدية الأختام تُطبّق تلقائيًا عند الختم', gift: g } };
  if (g.expires_at && new Date(g.expires_at) < new Date()) return { status: 410, body: { error: 'انتهت صلاحية هذه الهدية', gift: g } };
  const upd = await scoped(mid, `birthday_gifts?id=eq.${g.id}&merchant_id=eq.${mid}&status=eq.issued`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'redeemed', redeemed_at: new Date().toISOString(), redeemed_by: actor } });
  if (!upd || !upd.length) return { status: 409, body: { error: 'تعذر الاستبدال (ربما استُبدلت للتو)' } };
  return { status: 200, body: { ok: true, gift: upd[0] } };
}
async function runCampaign(mid, c, { dryRun = false, force = false } = {}) {
  const today = riyadhDateStr();
  const due = c.kind === 'birthday' ? true : campaignDueToday(c, today);
  if (!due && !force) return { ok: true, skipped: 'not_due', today, next_run_at: nextRunAt(c) };
  if (!force && inQuietHours()) return { ok: true, skipped: 'quiet_hours', today };
  const customers = await eligibleCustomers(mid, c, today);
  const channels = campaignChannelStatus();
  const mName = (await merchantOr404(mid)).name;
  const result = { ok: true, today, campaign_id: c.id, kind: c.kind, eligible: customers.length, sent: 0, failed: 0, skipped: 0, dry_run: dryRun, channels, deliveries: [] };
  if (dryRun) {
    result.preview = customers.slice(0, 3).map(x => ({ name: x.first_name, message: renderTpl(c.message_template, { name: x.first_name, remaining: Math.max((x.stamps_required || 8) - (x.stamps_count || 0), 0), reward: x.reward_text, item: x.favorite_item }) + birthdayGiftSuffix(c, null) }));
    result.gift = c.kind === 'birthday' ? { type: c.gift_type, label: birthdayGiftLabel(c) } : null;
    result.next_run_at = nextRunAt(c);
    return result;
  }
  /* إصدار قسائم هدية الميلاد للأنواع غير الختمية قبل التوصيل (مرة سنويًا، ذرّي). هدية الأختام تُطبّق تلقائيًا عند الختم. */
  const giftByCustomer = {};
  if (c.kind === 'birthday' && ['dessert', 'service', 'discount', 'custom'].includes(c.gift_type)) {
    for (const x of customers) { try { const g = await issueBirthdayVoucher(mid, c, x, today); if (g) giftByCustomer[x.id] = g; } catch (e) { /* لا يفشل التشغيل إن تعذر إصدار قسيمة */ } }
  }
  const weekAgo = new Date(Date.now() - 7 * DAY_MS).toISOString();
  for (const x of customers) {
    const msg = renderTpl(c.message_template, { name: x.first_name, remaining: Math.max((x.stamps_required || 8) - (x.stamps_count || 0), 0), reward: x.reward_text, item: x.favorite_item }) + birthdayGiftSuffix(c, giftByCustomer[x.id] || null);
    let channel = c.channel || 'auto';
    let status = 'skipped', error = null;
    /* سقف PDPL: إشعار واحد أسبوعيًا لكل عميل عبر كل الحملات */
    const recent = await one(`campaign_deliveries?customer_id=eq.${x.id}&status=eq.sent&sent_at=gte.${weekAgo}&select=id&limit=1`);
    if (recent && recent.length) { status = 'skipped'; error = 'weekly_cap'; }
    else {
      if (channel === 'auto') channel = (x.phone && channels.whatsapp) ? 'whatsapp' : (x.email && channels.email) ? 'email' : 'none';
      if (channel === 'whatsapp' && x.phone && channels.whatsapp) {
        try { await sendCampaignWhatsApp(x.phone, msg); status = 'sent'; } catch (e) { status = 'failed'; error = String(e.message).slice(0, 200); }
      } else if (channel === 'email' && x.email && channels.email) {
        try { await sendEmail(x.email, 'مناسبة سعيدة من ' + mName, `<p>${msg.replace(/\n/g, '<br>')}</p>`, msg); status = 'sent'; } catch (e) { status = 'failed'; error = String(e.message).slice(0, 200); }
      } else { status = 'skipped'; error = 'no_channel'; }
    }
    try {
      await one('campaign_deliveries', { method: 'POST', body: { merchant_id: mid, campaign_id: c.id, customer_id: x.id, card_id: x.card_id || null, run_date: today, channel, status, message: msg, error, sent_at: status === 'sent' ? new Date().toISOString() : null } });
    } catch (e) { if (String(e.details && e.details.code) === '23505') { status = 'skipped'; error = 'duplicate'; } }
    if (status === 'sent') result.sent++; else if (status === 'failed') result.failed++; else result.skipped++;
    result.deliveries.push({ customer_id: x.id, name: x.first_name, channel, status, error });
  }
  const stats = { last_run: today, sent: result.sent, failed: result.failed, skipped: result.skipped, eligible: result.eligible };
  await sb(`campaigns?id=eq.${c.id}&merchant_id=eq.${mid}`, { method: 'PATCH', body: { last_run_at: new Date().toISOString(), next_run_at: nextRunAt(c), stats } });
  return result;
}
async function runDueCampaigns({ force = false } = {}) {
  const today = riyadhDateStr();
  const camps = await one(`campaigns?active=eq.true&select=*`);
  const out = [];
  for (const c of camps || []) {
    const merchant = await merchantOr404(c.merchant_id).catch(() => null);
    if (!merchant || merchant.status === 'suspended' || merchant.archived_at) continue;
    const feats = await featuresFor(merchant.plan, merchant.id);
    if (!feats.campaigns) continue;
    const due = c.kind === 'birthday' ? true : campaignDueToday(c, today);
    if (!due && !force) continue;
    if (c.last_run_at && riyadhDateStr(new Date(c.last_run_at)) === today && !force) continue;
    try { out.push(await runCampaign(c.merchant_id, c, { force })); } catch (e) { out.push({ campaign_id: c.id, error: String(e.message).slice(0, 200) }); }
  }
  return { ok: true, today, ran: out.length, results: out };
}


/* ----- الدفعة 2: أدوات النمو الفيروسي ----- */
const viralToken = () => crypto.randomBytes(8).toString('hex'); /* 16 hex */
const refCode = () => crypto.randomBytes(5).toString('hex'); /* 10 hex */
const rewardCode = () => 'RWD-' + crypto.randomBytes(4).toString('hex').toUpperCase();
/* تقدّم تحدّي: مجموع أختام الأعضاء منذ بدايته (تقريبي عبر lifetime diff غير متاح ⇒ نعد أختام الفترة) */
async function challengeProgress(mid, ch) {
  const members = await one(`challenge_members?challenge_id=eq.${ch.id}&select=customer_id,card_id`);
  const cardIds = (members || []).map(m => m.card_id).filter(Boolean);
  let total = 0; const perMember = [];
  if (cardIds.length) {
    const since = new Date(ch.starts_at).toISOString();
    const stamps = await one(`stamps?card_id=in.(${cardIds.join(',')})&voided_at=is.null&created_at=gte.${since}&select=card_id,created_at`);
    const byCard = {}; for (const st of stamps || []) byCard[st.card_id] = (byCard[st.card_id] || 0) + 1;
    total = (stamps || []).length;
    for (const m of members || []) perMember.push({ customer_id: m.customer_id, card_id: m.card_id, stamps: byCard[m.card_id] || 0 });
  }
  perMember.sort((a, b) => b.stamps - a.stamps);
  return { total, members: (members || []).length, per_member: perMember };
}
/* مكافأة الإحالة عند أول ختم للمُحال: +للمُحيل و+للمُحال (أختام هدية) */
async function maybeRewardReferral(mid, customerId, cardId) {
  const refs = await one(`referrals?merchant_id=eq.${mid}&referee_customer_id=eq.${customerId}&status=eq.joined&select=*`);
  const ref = refs && refs[0]; if (!ref) return;
  const referrerCards = await one(`wallet_cards?customer_id=eq.${ref.referrer_customer_id}&merchant_id=eq.${mid}&select=id&limit=1`);
  const rc = referrerCards && referrerCards[0];
  /* المُحيل: ختمان إضافيان بمفتاح تكرار (يمنع المضاعفة عند التزامن) · المُحال: ختم الزيارة نفسه — كما تعد واجهة gw.refSettings. */
  if (rc) {
    await insertIdempotent(mid, 'stamps', { merchant_id: mid, card_id: rc.id, source: 'referral', idempotency_key: `ref-${ref.id}-1` }, { headers: {} });
    await insertIdempotent(mid, 'stamps', { merchant_id: mid, card_id: rc.id, source: 'referral', idempotency_key: `ref-${ref.id}-2` }, { headers: {} });
  }
  /* مطالبة ذرّية joined → rewarded: فائز واحد فقط عند التزامن، ولا يُعلَّم rewarded قبل نجاح الإدراج. */
  await sb(`referrals?id=eq.${ref.id}&status=eq.joined`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'rewarded', rewarded_at: new Date().toISOString(), visited_at: new Date().toISOString() } });
}

/* إنشاء/إيجاد عميل + كرت لروابط الإهداء/الإحالة العامة (مثل التسجيل الذاتي) */
/* ===== v61: سقف عملاء الباقة المجانية =====
   المنطق في customer-cap.js (نقي ومُختبر)، وهنا الغلاف الذي يقرأ العدّ من قاعدة البيانات. */
const capRule = require('./customer-cap.js');
function freeCapOf() { return capRule.freeCapOf(); }
function planHasCustomerCap(merchant) { return capRule.planHasCustomerCap(merchant); }
async function customerCount(merchantId) {
  const rows = await one(`customers?merchant_id=eq.${merchantId}&status=neq.deleted&select=id&limit=100000`).catch(() => []);
  return (rows || []).length;
}
/* كم عميلًا متبقيًا قبل السقف (للعدّاد في البوابتين) */
async function capInfo(merchant) {
  const cap = planHasCustomerCap(merchant);
  if (!cap) return { cap: null, used: null, left: null, hit: false };
  const used = await customerCount(merchant.id);
  return { cap, used, left: Math.max(0, cap - used), hit: used >= cap };
}
async function viralEnsureCard(mid, firstName, phone, email, source, birthday) {
  const bd = normBirthday(birthday); /* تاريخ الميلاد اختياري — يُجمع عند تسجيل العميل عبر الهدية/الإحالة */
  const merchant = await merchantOr404(mid);
  const programs = await one(`loyalty_programs?merchant_id=eq.${mid}&select=*&order=created_at.asc&limit=1`);
  const program = programs && programs[0]; if (!program) { const e = new Error('لا يوجد برنامج ولاء'); e.status = 400; throw e; }
  const branches = await one(`branches?merchant_id=eq.${mid}&active=eq.true&select=*&order=created_at.asc&limit=1`);
  const branch = branches && branches[0];
  const phone_hash = phone ? sha256(`${mid}:${phone}`) : null;
  let cust = null;
  if (phone_hash) { const ex = await one(`customers?merchant_id=eq.${mid}&phone_hash=eq.${phone_hash}&select=*`); cust = ex && ex[0]; }
  if (!cust && email) { const ex = await one(`customers?merchant_id=eq.${mid}&email=ilike.${encodeURIComponent(email)}&select=*`); cust = ex && ex[0]; }
  /* v61: لا عميل جديد فوق سقف الباقة المجانية — والقائم يمرّ دائمًا */
  if (!cust) {
    const cap = planHasCustomerCap(merchant);
    if (cap && (await customerCount(mid)) >= cap) { const e = new Error(`اكتمل عدد الكروت في الباقة المجانية (${cap}). يمكن لصاحب المتجر الترقية لفتح المجال.`); e.status = 409; e.code = 'cap_reached'; throw e; }
  }
  let isNew = false;
  if (!cust) {
    isNew = true;
    cust = (await one('customers', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, first_name: firstName, phone, email, phone_hash, origin_branch_id: branch ? branch.id : null, birthday: bd, source, status: 'active', activated_at: new Date().toISOString() } }))[0];
  } else if (bd && !cust.birthday) {
    /* عميل قائم بلا ميلاد مسجّل أدخل ميلاده بنفسه في النموذج → نعبّئه فقط، ولا نستبدل قيمة موجودة أبدًا */
    cust = (await one(`customers?id=eq.${cust.id}`, { method: 'PATCH', prefer: 'return=representation', body: { birthday: bd } }))[0] || cust;
  }
  let cards = await one(`wallet_cards?customer_id=eq.${cust.id}&select=*`);
  let card = cards && cards[0];
  if (!card) card = (await one('wallet_cards', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, program_id: program.id, customer_id: cust.id, origin_branch_id: branch ? branch.id : null, status: 'active' } }))[0];
  return { merchant, customer: cust, card, branch, isNew };
}

/* ===== الدفعة 3: الذكاء والتكامل — الكاشير + بصمة الذوق + التقارير الأسبوعية ===== */
const POS_PROVIDERS = {
  foodics: { ar: 'فودكس', en: 'Foodics', kind: 'pos', sig_header: 'x-foodics-signature', docs: 'https://developers.foodics.com/docs/webhooks' },
  salla: { ar: 'سلة', en: 'Salla', kind: 'store', sig_header: 'x-salla-signature', docs: 'https://docs.salla.dev/' },
  zid: { ar: 'زد', en: 'Zid', kind: 'store', sig_header: 'x-zid-signature', docs: 'https://docs.zid.dev/' },
  generic: { ar: 'ربط عام (Webhook)', en: 'Generic webhook', kind: 'pos', sig_header: 'x-basma-signature', docs: '' }
};
const posSecret = () => 'whsec_' + crypto.randomBytes(24).toString('hex');
const posWebhookRate = new Map(); /* سقف 300 حدث/دقيقة لكل اتصال */
/* تحقّق توقيع الويبهوك: HMAC-SHA256 على الجسم الخام، مقارنة ثابتة الزمن. */
function verifyPosSignature(secret, rawBody, headerVal) {
  if (!secret || !headerVal) return false;
  const given = String(headerVal).trim().replace(/^sha256=/i, '');
  const calc = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  try { return given.length === calc.length && crypto.timingSafeEqual(Buffer.from(given, 'hex'), Buffer.from(calc, 'hex')); } catch { return false; }
}
/* تطبيع طلب وارد من أي مزوّد إلى شكل موحّد. يتحمّل أشكال الحقول الشائعة لكل منصة. */
function normalizePosOrder(provider, payload) {
  const p = payload || {};
  const o = p.order || p.data || p.payload || p;
  const cust = o.customer || o.client || p.customer || {};
  const pick = (...vals) => vals.find(v => v !== undefined && v !== null && String(v).trim() !== '') || null;
  const external_id = pick(o.id, o.order_id, o.reference, o.order_number, o.number, p.id, p.order_id);
  const phone = pick(cust.phone_number, cust.mobile, cust.phone, cust.phone_number_e164, o.customer_phone, o.mobile, p.phone);
  const email = pick(cust.email, cust.email_address, o.customer_email, p.email);
  const name = pick(cust.name, cust.first_name, cust.full_name, o.customer_name, p.first_name, 'عميل');
  const totalRaw = pick(o.total, o.total_amount, o.grand_total, o.final_total, o.amount, o.totals && o.totals.total, p.total);
  const total = totalRaw == null ? null : Number(totalRaw);
  const currency = pick(o.currency, o.currency_code, p.currency, 'SAR');
  const rawItems = o.products || o.items || o.order_items || o.lines || p.items || [];
  const items = (Array.isArray(rawItems) ? rawItems : []).map(it => ({
    name: String(pick(it.name, it.product_name, it.product && it.product.name, it.title, it.item_name, '') || '').trim().slice(0, 120),
    qty: Math.max(1, Number(pick(it.quantity, it.qty, it.count, 1)) || 1)
  })).filter(it => it.name);
  const branch_ref = pick(o.branch_id, o.branch && o.branch.id, o.store_id, o.location_id, p.branch_id);
  const occurred_at = pick(o.closed_at, o.created_at, o.order_date, o.completed_at, p.created_at) || new Date().toISOString();
  return { external_id: external_id == null ? null : String(external_id).slice(0, 120), phone, email, name: String(name).slice(0, 80), total: Number.isFinite(total) ? total : null, currency: String(currency).slice(0, 8), items, branch_ref: branch_ref == null ? null : String(branch_ref), occurred_at };
}
/* بصمة الذوق: يتعلّم الصنف المفضّل من الطلبات — لا يستبدل اختيار التاجر اليدوي. */
async function learnTaste(mid, customerId) {
  try {
    const rows = await one(`customer_item_counts?merchant_id=eq.${mid}&customer_id=eq.${customerId}&select=item_name,qty&order=qty.desc&limit=5`);
    const top = rows && rows[0]; if (!top) return null;
    const cs = await one(`customers?id=eq.${customerId}&merchant_id=eq.${mid}&select=favorite_item,favorite_source`);
    const c = cs && cs[0]; if (!c) return null;
    if (c.favorite_source === 'manual' && c.favorite_item) return { favorite_item: c.favorite_item, source: 'manual', top_items: rows };
    if (c.favorite_item !== top.item_name || c.favorite_source !== 'auto') {
      await sb(`customers?id=eq.${customerId}&merchant_id=eq.${mid}`, { method: 'PATCH', body: { favorite_item: top.item_name, favorite_source: 'auto', taste_updated_at: new Date().toISOString() } });
    }
    return { favorite_item: top.item_name, source: 'auto', top_items: rows };
  } catch { return null; }
}
/* استقبال طلب من الكاشير/المتجر: idempotent + ختم تلقائي + تعلّم الذوق. */
async function ingestPosOrder(mid, conn, norm, { provider }) {
  if (!norm.external_id) { const e = new Error('معرّف الطلب الخارجي مطلوب (external_id)'); e.status = 400; throw e; }
  const ex = await one(`pos_orders?merchant_id=eq.${mid}&provider=eq.${encodeURIComponent(provider)}&external_id=eq.${encodeURIComponent(norm.external_id)}&select=*`);
  if (ex && ex.length) return { duplicate: true, order: ex[0], stamped: ex[0].status === 'stamped' };
  if (!norm.phone && !norm.email) {
    const row = (await one('pos_orders', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, connection_id: conn ? conn.id : null, provider, external_id: norm.external_id, total: norm.total, currency: norm.currency, items: norm.items, status: 'skipped', skip_reason: 'no_customer_contact' } }))[0];
    return { duplicate: false, order: row, stamped: false, skipped: 'no_customer_contact' };
  }
  const phone = norm.phone ? normPhone(norm.phone) : null;
  const email = norm.email ? normEmail(norm.email) : null;
  const { customer, card, branch } = await viralEnsureCard(mid, norm.name, phone, email, 'pos');
  /* الفرع: مطابقة المرجع الخارجي إن وُجد، وإلا فرع العميل الأصلي */
  let branchId = card.origin_branch_id || (branch && branch.id) || null;
  if (norm.branch_ref) {
    const bs = await one(`branches?merchant_id=eq.${mid}&select=id,name,join_slug`).catch(() => []);
    const hit = (bs || []).find(b => String(b.id) === norm.branch_ref || b.name === norm.branch_ref || String(b.join_slug || '') === norm.branch_ref);
    if (hit) branchId = hit.id;
  }
  let status = 'received', skipReason = null, stampId = null;
  const minTotal = conn ? Number(conn.min_total || 0) : 0;
  const autoStamp = conn ? conn.auto_stamp !== false : true;
  const perOrder = conn ? Math.min(Math.max(Number(conn.stamps_per_order || 1), 1), 5) : 1;
  if (!autoStamp) { status = 'skipped'; skipReason = 'auto_stamp_off'; }
  else if (norm.total != null && norm.total < minTotal) { status = 'skipped'; skipReason = 'below_min_total'; }
  const row = (await one('pos_orders', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, connection_id: conn ? conn.id : null, provider, external_id: norm.external_id, customer_id: customer.id, card_id: card.id, branch_id: branchId, total: norm.total, currency: norm.currency, items: norm.items, status, skip_reason: skipReason } }))[0];
  if (status !== 'skipped') {
    try {
      await applyStamp(mid, { customer_id: customer.id, branch_id: branchId, source: 'pos', idempotency_key: `pos-${provider}-${norm.external_id}` }, { headers: {} });
      const st = await one(`stamps?merchant_id=eq.${mid}&card_id=eq.${card.id}&idempotency_key=eq.${encodeURIComponent(mid + ':pos-' + provider + '-' + norm.external_id)}&select=id&limit=1`);
      stampId = st && st[0] ? st[0].id : null;
      await sb(`pos_orders?id=eq.${row.id}&merchant_id=eq.${mid}`, { method: 'PATCH', body: { status: 'stamped', stamp_id: stampId } });
      row.status = 'stamped'; row.stamp_id = stampId;
      /* أختام إضافية للطلب الواحد (حتى 5) */
      for (let i = 1; i < perOrder; i++) await applyStamp(mid, { customer_id: customer.id, branch_id: branchId, source: 'pos', idempotency_key: `pos-${provider}-${norm.external_id}-x${i}` }, { headers: {} }).catch(() => {});
    } catch (e) { await sb(`pos_orders?id=eq.${row.id}&merchant_id=eq.${mid}`, { method: 'PATCH', body: { status: 'skipped', skip_reason: String(e.message).slice(0, 180) } }); row.status = 'skipped'; }
  }
  /* تعلّم الذوق من أصناف الطلب */
  if ((!conn || conn.learn_taste !== false) && norm.items.length) {
    for (const it of norm.items) await one('rpc/fn_bump_item_count', { method: 'POST', body: { p_merchant: mid, p_customer: customer.id, p_item: it.name, p_qty: it.qty } }).catch(() => {});
    await learnTaste(mid, customer.id);
  }
  if (conn) {
    const stats = conn.stats || {}; stats.orders = (stats.orders || 0) + 1; if (row.status === 'stamped') stats.stamped = (stats.stamped || 0) + 1;
    await sb(`pos_connections?id=eq.${conn.id}&merchant_id=eq.${mid}`, { method: 'PATCH', body: { last_event_at: new Date().toISOString(), status: 'connected', last_error: null, stats, updated_at: new Date().toISOString() } }).catch(() => {});
  }
  return { duplicate: false, order: row, stamped: row.status === 'stamped', customer_id: customer.id, card_id: card.id };
}
/* ----- التقرير الأسبوعي ----- */
function reportWeekRange(from = new Date()) {
  const end = new Date(riyadhDateStr(from) + 'T00:00:00.000Z');
  const start = new Date(end.getTime() - 7 * DAY_MS);
  return { week_start: start.toISOString().slice(0, 10), week_end: new Date(end.getTime() - DAY_MS).toISOString().slice(0, 10), startIso: start.toISOString(), endIso: end.toISOString() };
}
async function buildWeeklyReport(mid) {
  const m = await merchantOr404(mid);
  const { week_start, week_end, startIso, endIso } = reportWeekRange();
  const range = `created_at=gte.${startIso}&created_at=lt.${endIso}`;
  const [stamps, reds, newCusts, cards, circle, gifts, refs, marketReds, items, branches] = await Promise.all([
    one(`stamps?merchant_id=eq.${mid}&voided_at=is.null&${range}&select=id,card_id,branch_id,created_at,source`),
    one(`redemptions?merchant_id=eq.${mid}&${range}&select=id,branch_id`),
    one(`customers?merchant_id=eq.${mid}&${range}&select=id`),
    one(`wallet_cards?merchant_id=eq.${mid}&select=id,stamps_count,lifetime_stamps,customer_id`),
    one(`circle_events?merchant_id=eq.${mid}&${range}&select=event_type`),
    one(`gift_stamps?merchant_id=eq.${mid}&${range}&select=id,status`),
    one(`referrals?merchant_id=eq.${mid}&${range}&select=id,status`),
    one(`reward_redemptions?merchant_id=eq.${mid}&${range}&select=id,status,cost`),
    one(`customer_item_counts?merchant_id=eq.${mid}&select=item_name,qty&order=qty.desc&limit=5`),
    one(`branches?merchant_id=eq.${mid}&select=id,name`)
  ]);
  const bmap = Object.fromEntries((branches || []).map(b => [b.id, b.name]));
  const perBranch = {}; for (const s of stamps || []) { const k = s.branch_id || 'none'; perBranch[k] = (perBranch[k] || 0) + 1; }
  const bestBranch = Object.keys(perBranch).sort((a, b) => perBranch[b] - perBranch[a])[0];
  const byCard = {}; for (const s of stamps || []) byCard[s.card_id] = (byCard[s.card_id] || 0) + 1;
  const visitors = Object.keys(byCard).length, repeaters = Object.values(byCard).filter(n => n >= 2).length;
  const ce = { enter: 0, open: 0, stamp_after_open: 0 }; for (const e of circle || []) if (ce[e.event_type] != null) ce[e.event_type]++;
  const dormantCutoff = new Date(Date.now() - 30 * DAY_MS).toISOString();
  const dormant = await one(`customers?merchant_id=eq.${mid}&status=eq.active&last_visit_at=lt.${dormantCutoff}&select=id`);
  const stampsN = (stamps || []).length, redsN = (reds || []).length;
  const payload = {
    merchant_name: m.name, week_start, week_end,
    stamps: stampsN, redemptions: redsN, new_customers: (newCusts || []).length,
    active_cards: (cards || []).filter(c => (c.stamps_count || 0) > 0).length,
    total_cards: (cards || []).length,
    visitors, repeaters, repeat_rate: visitors ? Math.round(repeaters / visitors * 100) : 0,
    circle: { entered: ce.enter, opened: ce.open, stamped: ce.stamp_after_open, open_rate: ce.enter ? Math.round(ce.open / ce.enter * 100) : 0 },
    viral: { gifts: (gifts || []).length, gifts_accepted: (gifts || []).filter(g => g.status === 'accepted').length, referrals: (refs || []).length, referrals_rewarded: (refs || []).filter(r => r.status === 'rewarded').length, market_redemptions: (marketReds || []).length },
    top_items: (items || []).map(x => ({ name: x.item_name, qty: x.qty })),
    best_branch: bestBranch ? (bmap[bestBranch] || null) : null,
    dormant: (dormant || []).length,
    pos_stamps: (stamps || []).filter(s => s.source === 'pos').length
  };
  /* توصية واحدة عملية بناءً على أضعف مؤشر */
  let recommendation;
  if (!stampsN) recommendation = 'لا أختام هذا الأسبوع — فعّل رابط التسجيل على الطاولات ونبّه الكاشير لطلب الكرت.';
  else if (payload.repeat_rate < 30) recommendation = 'معدل العودة منخفض — شغّل حملة «بصمتك ناقصة ختم» أو فعّل تحديًا جماعيًا.';
  else if (payload.dormant > visitors) recommendation = 'لديك عملاء خاملون أكثر من الزائرين — أرسل حملة إعادة تنشيط للموافقين على التواصل.';
  else if (payload.viral.gifts === 0 && payload.viral.referrals === 0) recommendation = 'أدوات النمو غير مستخدمة — فعّل الإهداء أو الإحالة لجذب زبائن جدد بلا تكلفة إعلانية.';
  else recommendation = 'الأداء جيد — حافظ على الوتيرة وجرّب مكافأة جديدة في سوق المكافآت لرفع متوسط الزيارات.';
  payload.recommendation = recommendation;
  return payload;
}
function renderReportHtml(r) {
  const row = (k, v) => `<tr><td style="padding:7px 10px;border-bottom:1px solid #E6DCC6;color:#5B6B62">${k}</td><td style="padding:7px 10px;border-bottom:1px solid #E6DCC6;font-weight:700;color:#135643;text-align:left">${v}</td></tr>`;
  const items = (r.top_items || []).map(x => `${x.name} (${x.qty})`).join(' · ') || '—';
  return `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;max-width:560px;margin:auto">
    <div style="background:#135643;color:#fff;padding:18px;border-radius:12px 12px 0 0"><h2 style="margin:0;font-size:19px">تقريرك الأسبوعي — ${r.merchant_name}</h2><div style="opacity:.85;font-size:13px;margin-top:4px">${r.week_start} ← ${r.week_end}</div></div>
    <div style="background:#fff;border:1px solid #E6DCC6;border-top:none;padding:14px;border-radius:0 0 12px 12px">
      <table style="width:100%;border-collapse:collapse;font-size:14px">
        ${row('أختام جديدة', r.stamps)}${row('مكافآت مُستبدلة', r.redemptions)}${row('عملاء جدد', r.new_customers)}
        ${row('زوار هذا الأسبوع', r.visitors)}${row('معدل العودة', r.repeat_rate + '%')}${row('كروت نشطة', r.active_cards + ' / ' + r.total_cards)}
        ${row('الدائرة الذكية (دخول ← فتح)', r.circle.entered + ' ← ' + r.circle.opened)}
        ${row('هدايا / إحالات / سوق', r.viral.gifts + ' / ' + r.viral.referrals + ' / ' + r.viral.market_redemptions)}
        ${row('أختام عبر الكاشير', r.pos_stamps)}${row('أفضل فرع', r.best_branch || '—')}${row('الأصناف الأكثر طلبًا', items)}${row('عملاء خاملون (30 يومًا)', r.dormant)}
      </table>
      <div style="margin-top:14px;background:#F7ECD6;border-radius:10px;padding:12px;font-size:13.5px;color:#5B4A1F"><b>توصية الأسبوع:</b> ${r.recommendation}</div>
      <p style="font-size:11.5px;color:#8A968E;margin-top:14px">بصمة إبداع · ننادي مرة، لا نطارد. يمكنك إيقاف هذا التقرير من بوابة التاجر.</p>
    </div></div>`;
}
function renderReportText(r) {
  return `تقريرك الأسبوعي — ${r.merchant_name} (${r.week_start} ← ${r.week_end})
أختام: ${r.stamps} · مكافآت: ${r.redemptions} · عملاء جدد: ${r.new_customers}
زوار: ${r.visitors} · معدل العودة: ${r.repeat_rate}% · كروت نشطة: ${r.active_cards}
الدائرة: ${r.circle.entered} دخول ← ${r.circle.opened} فتح
هدايا: ${r.viral.gifts} · إحالات: ${r.viral.referrals} · سوق: ${r.viral.market_redemptions}
أفضل فرع: ${r.best_branch || '—'}
توصية: ${r.recommendation}`;
}
/* وجهة التقرير: بريد المالك من portal_accounts أو تجاوز يدوي، وهاتف المتجر لواتساب. */
async function reportDestinations(m) {
  let email = m.weekly_report_to || null;
  if (!email) {
    const accts = await one(`portal_accounts?merchant_id=eq.${m.id}&role=eq.merchant&active=eq.true&email=not.is.null&select=email&order=created_at.asc&limit=1`).catch(() => []);
    email = accts && accts[0] ? accts[0].email : null;
  }
  return { email, phone: m.phone || null };
}
async function sendWeeklyReport(m, payload, { force = false, channel = null } = {}) {
  const { week_start, week_end } = payload;
  const channels = campaignChannelStatus();
  const dest = await reportDestinations(m);
  let ch = channel || m.weekly_report_channel || 'auto';
  if (ch === 'off') return { skipped: 'off' };
  if (ch === 'auto') ch = (dest.email && channels.email) ? 'email' : (dest.phone && channels.whatsapp) ? 'whatsapp' : 'none';
  if (ch === 'none' || (ch === 'email' && (!dest.email || !channels.email)) || (ch === 'whatsapp' && (!dest.phone || !channels.whatsapp))) {
    const row = (await one('merchant_reports?on_conflict=merchant_id,week_start,channel', { method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body: { merchant_id: m.id, week_start, week_end, channel: ch === 'none' ? 'email' : ch, status: 'skipped', payload, error: 'no_channel' } }))[0];
    return { skipped: 'no_channel', report: row };
  }
  let status = 'sent', error = null;
  try {
    if (ch === 'email') await sendEmail(dest.email, `تقريرك الأسبوعي — ${m.name}`, renderReportHtml(payload), renderReportText(payload));
    else await sendCampaignWhatsApp(dest.phone, renderReportText(payload));
  } catch (e) { status = 'failed'; error = String(e.message).slice(0, 200); }
  const row = (await one('merchant_reports?on_conflict=merchant_id,week_start,channel', { method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body: { merchant_id: m.id, week_start, week_end, channel: ch, status, payload, error, sent_at: status === 'sent' ? new Date().toISOString() : null } }))[0];
  return { channel: ch, status, error, report: row };
}
async function runWeeklyReports({ force = false } = {}) {
  const merchants = await one('merchants?archived_at=is.null&status=neq.suspended&select=*');
  const out = [];
  for (const m of merchants || []) {
    if (!force && m.weekly_report_enabled === false) continue;
    if ((m.weekly_report_channel || 'auto') === 'off' && !force) continue;
    const feats = await featuresFor(m.plan, m.id);
    if (!feats.weekly_reports) continue;
    const { week_start } = reportWeekRange();
    if (!force) {
      const done = await one(`merchant_reports?merchant_id=eq.${m.id}&week_start=eq.${week_start}&status=eq.sent&select=id&limit=1`);
      if (done && done.length) continue;
    }
    try { const payload = await buildWeeklyReport(m.id); out.push({ merchant_id: m.id, name: m.name, ...(await sendWeeklyReport(m, payload, { force })) }); }
    catch (e) { out.push({ merchant_id: m.id, error: String(e.message).slice(0, 200) }); }
  }
  return { ok: true, week: reportWeekRange().week_start, ran: out.length, results: out };
}

/* ---------------- API ---------------- */

const loginAttempts = new Map();
const analyticsIp = new Map(); /* حد أحداث التحليلات لكل IP: 120/دقيقة (ضد الإغراق) */
const posRate = new Map();   /* حد طلبات POS لكل مفتاح: 240/دقيقة */
const posBadIp = new Map();  /* حد المفاتيح الخاطئة لكل IP: 30/دقيقة (ضد تخمين المفاتيح) */
const posUsedAt = new Map(); /* آخر استخدام لكل مفتاح — كتابة مخنوقة مرة/60 ثانية */
/* ═══════════════════════════════════════════════════════════════════════════
   v82 · الطابور الحي (Live Queue)
   - الرابط العام: /o/<token> — توكن 128-bit يُنشأ هنا ولا يُخزَّن إلا sha256 منه.
   - الصفحة العامة لا تكشف اسم/جوال الزبون ولا الطلبية: رقم/حالة/متجر/فرع فقط.
   - الانتقالات ذرّية (شرط الحالة في UPDATE) ⇒ لا رنينتين ولا تعارض بين جهازين.
   ═══════════════════════════════════════════════════════════════════════════ */
const LQ_ACTIVE = ['new', 'preparing', 'ready'];
const LQ_GRACE_MS = 15 * 60 * 1000;          /* مدة إظهار «بالعافية/أُلغي» قبل قفل الرابط */
const LQ_RETENTION_DAYS = 90;                 /* حذف الصف المضغوط بعد 90 يوماً (تقارير الفترة محفوظة) */
const LQ_TTL_HOURS = 24;                      /* سقف صلاحية الرابط مهما حدث */
const LQ_NEXT = {
  new: ['preparing', 'ready', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['delivered', 'cancelled'],
  delivered: [], cancelled: []
};
const LQ_DEFAULT_SETTINGS = { size: 8, dark: '#135643', light: '#ffffff', logo: false, show_num: true, show_store: true, show_branch: true, show_date: true, line: 'امسح الرمز وتابع طلبك' };
const lqTxt = (v, n = 120) => String(v ?? '').trim().slice(0, n);
const lqUuid = v => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || '')) ? String(v).toLowerCase() : null);
const lqDay = (d = new Date()) => new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 10); /* الرياض UTC+3 */
const lqToken = () => crypto.randomBytes(16).toString('hex');
const lqHash = t => sha256(`live-queue:${t}`);
const lqUrl = (req, t) => `${baseUrl(req)}/o/${t}`;
const lqLoyaltyKey = id => `queue-loyalty-${id}`;

/* رقم الفاتورة قد يكون أرقاماً أو حروفاً أو أصفاراً بادئة. قارئ الباركود USB/Bluetooth
   يعمل كلوحة مفاتيح؛ ننظّف ما يكتبه فقط دون افتراض أنه رقم صحيح، ونوحّد الأرقام
   العربية والفارسية حتى لا يتكرر الطلب نفسه بصيغتين. */
function lqInvoiceNumber(raw) {
  let s = String(raw ?? '');
  try { s = s.normalize('NFKC'); } catch {}
  s = s.replace(/^\](?:C1|e0|Q3|J1)/i, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^#+/, '')
    .toUpperCase();
  if (!s) return '';
  if (s.length > 64) return null;
  if (!/^[\p{L}\p{N}][\p{L}\p{N}\s._\/#()-]*$/u.test(s)) return null;
  return s;
}
function lqDisplayNum(o) {
  if (!o) return '';
  return o.invoice_number ? String(o.invoice_number) : String(o.num ?? '');
}

/* عرض آمن لبيانات ولاء العميل داخل شاشة الطابور — لا نُرجع الجوال ولا البريد. */
function lqLoyaltyOut(row) {
  if (!row) return null;
  const required = Number(row.stamps_required) || 0;
  const count = Number(row.stamps_count) || 0;
  const cardStatus = row.card_status || 'none';
  return {
    id: row.id,
    first_name: String(row.first_name || '').slice(0, 80),
    card_id: row.card_id || null,
    card_status: cardStatus,
    stamps_count: count,
    stamps_required: required,
    reward_text: String(row.reward_text || '').slice(0, 120),
    can_stamp: !!row.card_id && cardStatus === 'active' && required > 0 && count < required
  };
}
async function lqLoyaltySnapshot(mid, customerId) {
  if (!customerId) return null;
  const row = await customerRow(mid, customerId);
  return row ? lqLoyaltyOut(row) : null;
}
async function lqOrderHasStamp(mid, orderId) {
  const key = `${mid}:${lqLoyaltyKey(orderId)}`;
  const rows = await one(`stamps?merchant_id=eq.${mid}&idempotency_key=eq.${encodeURIComponent(key)}&select=id,voided_at&limit=1`).catch(() => []);
  return !!(rows && rows[0] && !rows[0].voided_at);
}
async function lqLoyaltyByPhone(mid, rawPhone) {
  const phone = normPhone(rawPhone);
  if (!phone) return null;
  const ph = sha256(`${mid}:${phone}`);
  const rows = await one(`customers?merchant_id=eq.${mid}&phone_hash=eq.${ph}&select=id,first_name`);
  const customer = rows && rows[0];
  if (!customer) return null;
  const snap = await lqLoyaltySnapshot(mid, customer.id);
  return snap || { id: customer.id, first_name: String(customer.first_name || '').slice(0, 80), card_id: null, card_status: 'none', stamps_count: 0, stamps_required: 0, reward_text: '', can_stamp: false };
}

function lqSettings(raw) {
  const s = { ...LQ_DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return s;
  if ([6, 8, 10, 12].includes(Number(raw.size))) s.size = Number(raw.size);
  for (const k of ['dark', 'light']) if (/^#[0-9a-f]{6}$/i.test(String(raw[k] || ''))) s[k] = String(raw[k]);
  for (const k of ['logo', 'show_num', 'show_store', 'show_branch', 'show_date']) if (typeof raw[k] === 'boolean') s[k] = raw[k];
  if (raw.line !== undefined) s.line = lqTxt(raw.line, 80);
  return s;
}
function lqOrderOut(r, extra = {}) {
  return {
    id: r.id, num: r.num, invoice_number: r.invoice_number || null,
    display_num: lqDisplayNum(r), status: r.status, label: r.label || null,
    branch_id: r.branch_id || null, eta_minutes: r.eta_minutes || null,
    order_day: r.order_day || null,
    created_at: r.created_at, ready_at: r.ready_at || null,
    delivered_at: r.delivered_at || null, cancelled_at: r.cancelled_at || null,
    cancel_reason: r.cancel_reason || null, expires_at: r.expires_at,
    has_customer: !!r.customer_id, push_ready: extra.push_ready === true, ...extra
  };
}
async function lqAudit(actor, action, mid, id, details) {
  await one('audit_log', { method: 'POST', body: { actor, action, entity: 'service_orders', entity_id: id, merchant_id: mid, details: details || {} } }).catch(() => {});
}

/* ختم ولاء واحد لكل طلب — مفتاح idempotency حتمي يمنع التكرار عند الختم اليدوي
   أو التلقائي أو الضغط المزدوج. مصدر «pos» لأن العملية تتم عند الكاشير/التسليم. */
async function lqAwardLoyalty(mid, order, actor) {
  if (!order || !order.customer_id) return { ok: false, skipped: true, error: 'الطلب غير مرتبط بعميل ولاء' };
  let out;
  try {
    const r = await applyStamp(mid, {
      customer_id: order.customer_id,
      branch_id: order.branch_id || null,
      source: 'pos',
      idempotency_key: lqLoyaltyKey(order.id)
    }, { headers: {} });
    const body = r.body || {};
    out = {
      ok: r.status === 200 || r.status === 201,
      duplicate: !!body.duplicate,
      customer: body.customer ? lqLoyaltyOut(body.customer) : null,
      error: body.error || null,
      code: body.code || null
    };
  } catch (e) {
    out = { ok: false, error: String((e && e.message) || e).slice(0, 200) };
  }
  await lqAudit(actor || 'system', 'queue.loyalty_stamp', mid, order.id, {
    num: order.num, ok: out.ok, duplicate: out.duplicate === true, code: out.code || undefined
  });
  return out;
}
async function lqLookupPhone(req, res, { mid, u }) {
  let customer;
  try { customer = await lqLoyaltyByPhone(mid, u.searchParams.get('phone')); }
  catch (e) { return json(res, e.status || 400, { error: e.message || 'رقم الجوال غير صالح' }); }
  if (!customer) return json(res, 200, { found: false });
  return json(res, 200, { found: true, loyalty: customer });
}
async function lqManualStamp(res, { mid, actor, id }) {
  const rows = await one(`service_orders?id=eq.${id}&merchant_id=eq.${mid}&select=*`);
  const order = rows && rows[0];
  if (!order) return json(res, 404, { error: 'الطلب غير موجود' });
  if (!order.customer_id) return json(res, 400, { error: 'هذا الطلب غير مرتبط بعميل ولاء' });
  if (order.status === 'cancelled') return json(res, 409, { error: 'لا يمكن ختم طلب ملغى' });
  const result = await lqAwardLoyalty(mid, order, actor);
  return json(res, result.ok ? 200 : 409, result);
}

/* إنشاء طلب: idempotency بـclient_ref + رقم يومي محمي بفهرس فريد (إعادة محاولة عند التزاحم).
   رقم الفاتورة اختياري في الإدخال اليدوي، ومطلوب في وضع المسح؛ إن كان موجوداً
   في طلبات اليوم يعيده وضع المسح بدل إنشاء طلب مكرر. */
async function lqCreate(req, res, { mid, actor, body }) {
  const scan = body.scan === true || body.mode === 'scan';
  const invoice = lqInvoiceNumber(body.invoice_number);
  if (invoice === null) return json(res, 400, { error: 'رقم الفاتورة غير صالح — استخدم حروفاً وأرقاماً حتى 64 خانة' });
  if (scan && !invoice) return json(res, 400, { error: 'امسح باركود الفاتورة أو اكتب رقمها أولاً' });
  let label = lqTxt(body.label, 120);
  if (!label && invoice) label = `فاتورة ${invoice}`.slice(0, 120);
  if (!label) return json(res, 400, { error: 'اكتب الطلب/الصنف (مثال: كنافة) أو أدخل رقم الفاتورة' });
  const branchId = lqUuid(body.branch_id);
  if (branchId) {
    const br = await one(`branches?id=eq.${branchId}&merchant_id=eq.${mid}&select=id`);
    if (!br || !br.length) return json(res, 400, { error: 'الفرع غير موجود' });
  }
  const clientRef = lqUuid(body.client_ref) || crypto.randomUUID();
  const day = lqDay();
  const existing = await one(`service_orders?merchant_id=eq.${mid}&client_ref=eq.${clientRef}&select=*`);
  if (existing && existing.length) {
    return json(res, 200, { order: lqOrderOut(existing[0]), duplicate: true, note: 'الطلب مسجّل مسبقًا — استخدم «إعادة إصدار QR» إن احتجت رابطًا جديدًا' });
  }
  const invoiceConflict = r => scan
    ? json(res, 200, { found: true, order: lqOrderOut(r), note: 'الطلب موجود في قائمة البيجر' })
    : json(res, 409, { error: `رقم الفاتورة ${invoice} مسجّل مسبقاً في طلبات اليوم`, order: lqOrderOut(r) });
  if (invoice) {
    const sameInvoice = await one(`service_orders?merchant_id=eq.${mid}&order_day=eq.${day}&invoice_number=eq.${encodeURIComponent(invoice)}&select=*&limit=1`);
    if (sameInvoice && sameInvoice.length) return invoiceConflict(sameInvoice[0]);
  }
  let customerId = null;
  let loyalty = null;
  const phone = normPhone(body.phone);
  if (phone) {
    const ph = sha256(`${mid}:${phone}`);
    const c = await one(`customers?merchant_id=eq.${mid}&phone_hash=eq.${ph}&select=id`);
    customerId = (c && c[0] && c[0].id) || null;
    if (customerId) loyalty = await lqLoyaltySnapshot(mid, customerId);
  }
  const eta = Math.min(120, Math.max(1, parseInt(body.eta_minutes, 10) || 8));
  const dupOut = r => json(res, 200, { order: lqOrderOut(r), duplicate: true, note: 'الطلب مسجّل مسبقًا — استخدم «إعادة إصدار QR» إن احتجت رابطًا جديدًا' });
  let token = null, row = null, lastErr = null;
  /* التزامن: لو وصل طلبان بنفس client_ref في اللحظة نفسها، أحدهما يُنشئ والآخر
     يقرأ الصف نفسه ويعيده (لا 500 ولا طلب مكرر). ولو تزاحم رقمان نعيد قراءة
     أكبر رقم بدلاً من ترك فجوات أو الاعتماد على +attempt. */
  for (let attempt = 0; attempt < 8 && !row; attempt++) {
    const dup = await one(`service_orders?merchant_id=eq.${mid}&client_ref=eq.${clientRef}&select=*`);
    if (dup && dup.length) return dupOut(dup[0]);
    const nums = await one(`service_orders?merchant_id=eq.${mid}&order_day=eq.${day}&select=num&order=num.desc&limit=1`);
    const nextNum = ((nums && nums[0] && nums[0].num) || 0) + 1;
    token = lqToken();
    try {
      const ins = await one('service_orders', {
        method: 'POST', prefer: 'return=representation',
        body: { merchant_id: mid, branch_id: branchId, customer_id: customerId, client_ref: clientRef, num: nextNum, order_day: day, invoice_number: invoice || null, label, status: 'new', eta_minutes: eta, token_hash: lqHash(token) }
      });
      row = ins && ins[0];
    } catch (e) {
      lastErr = e;
      if (e.status !== 409) throw e;
      const raced = await one(`service_orders?merchant_id=eq.${mid}&client_ref=eq.${clientRef}&select=*`);
      if (raced && raced.length) return dupOut(raced[0]);
      if (invoice) {
        const racedInvoice = await one(`service_orders?merchant_id=eq.${mid}&order_day=eq.${day}&invoice_number=eq.${encodeURIComponent(invoice)}&select=*&limit=1`);
        if (racedInvoice && racedInvoice.length) return invoiceConflict(racedInvoice[0]);
      }
    }
  }
  if (!row) throw lastErr || new Error('تعذر إنشاء الطلب');
  await lqAudit(actor, 'queue.create', mid, row.id, { num: row.num, invoice_number: invoice || undefined, branch_id: branchId, has_customer: !!customerId });
  return json(res, 201, { created: true, scan: scan || undefined, order: lqOrderOut(row), loyalty, loyalty_found: !!customerId, token, url: lqUrl(req, token) });
}

async function lqList(res, { mid, u }) {
  const day = lqDay();
  const limit = Math.min(200, Math.max(1, parseInt(u.searchParams.get('limit') || '100', 10)));
  /* اللوحة يومية: التصفية في قاعدة البيانات أولاً (لا تعتمد على limit بعد خلط أيام المتجر) */
  const rows = await one(`service_orders?merchant_id=eq.${mid}&order_day=eq.${day}&select=*&order=created_at.desc&limit=${limit}`);
  const today = (rows || []).filter(r => String(r.order_day) === day);
  const waits = today.filter(r => r.status === 'delivered' && r.delivered_at)
    .map(r => (new Date(r.delivered_at) - new Date(r.created_at)) / 60000)
    .filter(n => n >= 0 && n < 600);
  const stats = {
    today: today.length,
    waiting: today.filter(r => r.status === 'new' || r.status === 'preparing').length,
    ready: today.filter(r => r.status === 'ready').length,
    delivered: today.filter(r => r.status === 'delivered').length,
    avg_wait_min: waits.length ? Math.round(waits.reduce((a, b) => a + b, 0) / waits.length) : 0
  };
  /* إظهار «رنين مفعّل» للطلبات المرتبطة بجهاز زبون فعلاً (لا بمجرد إدخال رقم جوال). */
  const pushReady = new Set();
  try {
    const subs = await one(`push_subscriptions?merchant_id=eq.${mid}&active=is.true&order_id=not.is.null&select=order_id`);
    for (const s of subs || []) if (s.order_id) pushReady.add(s.order_id);
  } catch { /* لا تكسر اللوحة لو تعذّر استعلام الاشتراكات */ }
  /* ربط الطابور بالولاء: اسم العميل ورصيد الكرت للطلبات المرتبطة برقم جوال معروف.
     لا نُرجع الجوال/البريد، ولا نعتمد على customer_id بعد التسليم لأنه يُصفَّر للخصوصية. */
  const customerIds = [...new Set((rows || []).map(r => r.customer_id).filter(Boolean))];
  const loyaltyByCustomer = new Map();
  if (customerIds.length) {
    const cs = await one(`customer_directory?merchant_id=eq.${mid}&id=in.(${customerIds.join(',')})&select=id,first_name,card_id,card_status,stamps_count,stamps_required,reward_text`).catch(() => []);
    for (const c of cs || []) loyaltyByCustomer.set(c.id, lqLoyaltyOut(c));
  }
  /* حالة ختم كل طلب تُستمد من مفتاح idempotency الحتمي؛ تبقى ظاهرة بعد تصفير customer_id.
     لا نرسل قائمة مفاتيح طويلة في URL — بادئة الطابور + نافذة اليوم تكفي. */
  const stampByOrder = new Map();
  if ((rows || []).length) {
    const since = new Date(Date.now() - 36 * 3600e3).toISOString();
    const ss = await one(`stamps?merchant_id=eq.${mid}&idempotency_key=like.*queue-loyalty-*&created_at=gte.${since}&select=id,idempotency_key,voided_at`).catch(() => []);
    for (const s of ss || []) stampByOrder.set(s.idempotency_key, s);
  }
  return json(res, 200, {
    rows: (rows || []).map(r => {
      const extra = { push_ready: pushReady.has(r.id) };
      if (r.customer_id && loyaltyByCustomer.has(r.customer_id)) extra.loyalty = loyaltyByCustomer.get(r.customer_id);
      const stamp = stampByOrder.get(`${mid}:${lqLoyaltyKey(r.id)}`);
      if (stamp) extra.loyalty_stamp = { id: stamp.id, voided_at: stamp.voided_at || null };
      return lqOrderOut(r, extra);
    }),
    stats, day
  });
}

async function lqSetStatus(req, res, { mid, actor, id, to, reason }) {
  if (![...LQ_ACTIVE, 'delivered', 'cancelled'].includes(to)) return json(res, 400, { error: 'حالة غير صالحة' });
  const rows = await one(`service_orders?id=eq.${id}&merchant_id=eq.${mid}&select=*`);
  const cur = rows && rows[0];
  if (!cur) return json(res, 404, { error: 'الطلب غير موجود' });
  if (cur.status === to) return json(res, 200, { order: lqOrderOut(cur), unchanged: true });
  if (!LQ_NEXT[cur.status] || !LQ_NEXT[cur.status].includes(to)) {
    return json(res, 409, { error: `لا يمكن الانتقال من «${cur.status}» إلى «${to}»`, order: lqOrderOut(cur) });
  }
  const now = new Date().toISOString();
  const patch = { status: to };
  if (to === 'ready') patch.ready_at = cur.ready_at || now;
  if (to === 'delivered') { patch.delivered_at = now; patch.customer_id = null; patch.label = null; }
  if (to === 'cancelled') { patch.cancelled_at = now; patch.cancel_reason = lqTxt(reason, 200) || null; patch.customer_id = null; }
  /* شرط status في WHERE: الضغطة المزدوجة/جهازان = تحديث واحد فقط */
  const upd = await one(`service_orders?id=eq.${id}&merchant_id=eq.${mid}&status=eq.${cur.status}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
  const row = upd && upd[0];
  if (!row) return json(res, 409, { error: 'تغيّرت حالة الطلب من جهاز آخر — حدّث اللوحة' });
  /* v82.3: الرنين الحقيقي للزبون — لا نكتفي برنين جهاز الكاشير. */
  let notify = null;
  let loyalty = null;
  if (to === 'ready') notify = await lqNotifyOrder({ ...cur, status: 'ready' });
  if (to === 'delivered' || to === 'cancelled') {
    /* اشتراك الطلب المجهول لم يعد له غرض؛ اشتراك الولاء (customer_id) يبقى كما هو. */
    await sb(`push_subscriptions?order_id=eq.${id}&order_only=is.true`, { method: 'PATCH', body: { active: false } }).catch(() => {});
  }
  /* v82.7: عند التسليم نمنح ختم ولاء واحداً إن كان الطلب مرتبطاً بعميل له كرت. */
  if (to === 'delivered' && cur.customer_id) loyalty = await lqAwardLoyalty(mid, cur, actor);
  await lqAudit(actor, `queue.${to}`, mid, row.id, { from: cur.status, num: row.num, invoice_number: row.invoice_number || undefined, reason: patch.cancel_reason || undefined, push_sent: notify ? notify.sent : undefined, loyalty_stamp: loyalty ? loyalty.ok === true : undefined });
  return json(res, 200, { order: lqOrderOut(row), notify, loyalty });
}

/* إعادة إصدار QR: يولّد توكناً جديداً ويُبطل القديم ذرّياً (طبعة خاطئة/ضياع) */
async function lqReissue(req, res, { mid, actor, id }) {
  const rows = await one(`service_orders?id=eq.${id}&merchant_id=eq.${mid}&select=*`);
  const cur = rows && rows[0];
  if (!cur) return json(res, 404, { error: 'الطلب غير موجود' });
  if (!LQ_ACTIVE.includes(cur.status)) return json(res, 409, { error: 'الطلب منتهٍ — لا يمكن إصدار رابط جديد له' });
  const token = lqToken();
  const upd = await one(`service_orders?id=eq.${id}&merchant_id=eq.${mid}&status=in.(${LQ_ACTIVE.join(',')})`, {
    method: 'PATCH', prefer: 'return=representation',
    body: { token_hash: lqHash(token), expires_at: new Date(Date.now() + LQ_TTL_HOURS * 3600e3).toISOString() }
  });
  const row = upd && upd[0];
  if (!row) return json(res, 409, { error: 'تغيّرت حالة الطلب — حدّث اللوحة' });
  await lqAudit(actor, 'queue.reissue', mid, row.id, { num: row.num, invoice_number: row.invoice_number || undefined });
  return json(res, 200, { order: lqOrderOut(row), token, url: lqUrl(req, token) });
}

async function lqSettingsGet(res, merchant) {
  const branches = await one(`branches?merchant_id=eq.${merchant.id}&active=eq.true&select=id,name&order=created_at.asc`).catch(() => []);
  return json(res, 200, {
    settings: lqSettings(merchant.queue_settings),
    review_url: merchant.google_review_url || '',
    merchant: { name: merchant.name, logo_url: merchant.logo_url || null },
    branches: branches || []
  });
}
async function lqSettingsPut(req, res, { mid, actor, merchant, body }) {
  const merged = { ...lqSettings(merchant.queue_settings), ...(body.settings && typeof body.settings === 'object' ? body.settings : {}) };
  const settings = lqSettings(merged);
  const patch = { queue_settings: settings };
  if (body.review_url !== undefined) {
    const url = lqTxt(body.review_url, 500);
    if (url && !/^https:\/\/(g\.page|search\.google\.com|maps\.app\.goo\.gl|www\.google\.com|goo\.gl)\//i.test(url)) {
      return json(res, 400, { error: 'رابط التقييم يجب أن يكون رابط Google صحيحاً يبدأ بـ https' });
    }
    patch.google_review_url = url || null;
  }
  await one(`merchants?id=eq.${mid}`, { method: 'PATCH', body: patch });
  await lqAudit(actor, 'queue.settings', mid, mid, { review_url: patch.google_review_url !== undefined ? !!patch.google_review_url : undefined });
  return json(res, 200, { settings, review_url: patch.google_review_url !== undefined ? (patch.google_review_url || '') : (merchant.google_review_url || '') });
}

/* ── القراءة العامة: 404/410 كسلياً (نفس فلسفة card_links) ── */
async function lqPublicLookup(token) {
  if (!/^[a-f0-9]{32}$/.test(String(token || ''))) return null;
  const rows = await one(`service_orders?token_hash=eq.${lqHash(token)}&select=*`);
  return (rows && rows[0]) || null;
}
async function lqPublicBase(o) {
  const merchant = await merchantOr404(o.merchant_id);
  if (merchant.status === 'suspended' || merchant.archived_at) { const e = new Error('المتجر غير متاح حالياً'); e.status = 403; throw e; }
  let branchName = null;
  if (o.branch_id) { const b = await one(`branches?id=eq.${o.branch_id}&merchant_id=eq.${o.merchant_id}&select=name`); branchName = (b && b[0] && b[0].name) || null; }
  return {
    merchant: { name: merchant.name, logo_url: merchant.logo_url || null },
    branch: branchName,
    order: { num: o.num, invoice_number: o.invoice_number || null, display_num: lqDisplayNum(o), status: o.status },
    review_url: merchant.google_review_url || null
  };
}
async function lqPublicGet(res, token) {
  const o = await lqPublicLookup(token);
  if (!o) return json(res, 404, { error: 'الرابط غير موجود' });
  const base = await lqPublicBase(o);
  const now = Date.now();
  if (o.status === 'delivered') {
    const at = o.delivered_at ? new Date(o.delivered_at).getTime() : now;
    if (now - at <= LQ_GRACE_MS) return json(res, 200, { ...base, done: true, loyalty_awarded: await lqOrderHasStamp(o.merchant_id, o.id) });
    await sb(`service_orders?id=eq.${o.id}`, { method: 'PATCH', body: { token_hash: null } }).catch(() => {});
    return json(res, 410, { error: 'انتهت صلاحية رابط الطلب' });
  }
  if (o.status === 'cancelled') {
    const at = o.cancelled_at ? new Date(o.cancelled_at).getTime() : now;
    if (now - at <= LQ_GRACE_MS) return json(res, 200, { ...base, cancelled: true });
    await sb(`service_orders?id=eq.${o.id}`, { method: 'PATCH', body: { token_hash: null } }).catch(() => {});
    return json(res, 410, { error: 'انتهت صلاحية رابط الطلب' });
  }
  if (!o.expires_at || new Date(o.expires_at).getTime() < now) {
    await sb(`service_orders?id=eq.${o.id}`, { method: 'PATCH', body: { token_hash: null } }).catch(() => {});
    return json(res, 410, { error: 'انتهت صلاحية رابط الطلب، اطلب رابطاً جديداً من المتجر' });
  }
  return json(res, 200, {
    ...base,
    order: { ...base.order, created_at: o.created_at, ready_at: o.ready_at, eta_minutes: o.eta_minutes || null, expires_at: o.expires_at },
    loyalty_linked: !!o.customer_id,
    poll_seconds: 4
  });
}
async function lqPublicDelivered(res, token) {
  const o = await lqPublicLookup(token);
  if (!o) return json(res, 404, { error: 'الرابط غير موجود' });
  const base = await lqPublicBase(o);
  if (o.status === 'delivered') return json(res, 200, { ok: true, done: true, review_url: base.review_url });
  if (o.status === 'cancelled') return json(res, 410, { error: 'أُلغي هذا الطلب — راجع الكاشير' });
  if (o.status !== 'ready') return json(res, 409, { error: 'الطلب لم يُجهَّز بعد' });
  if (!o.expires_at || new Date(o.expires_at).getTime() < Date.now()) return json(res, 410, { error: 'انتهت صلاحية رابط الطلب' });
  const upd = await one(`service_orders?id=eq.${o.id}&status=eq.ready`, {
    method: 'PATCH', prefer: 'return=representation',
    body: { status: 'delivered', delivered_at: new Date().toISOString(), customer_id: null, label: null }
  });
  if (!upd || !upd.length) return json(res, 409, { error: 'تغيّرت حالة الطلب — حدّث الصفحة' });
  await sb(`push_subscriptions?order_id=eq.${o.id}&order_only=is.true`, { method: 'PATCH', body: { active: false } }).catch(() => {});
  /* v82.7: نفس ختم التسليم عندما يؤكد الزبون الاستلام من صفحة الطلب. */
  const loyalty = o.customer_id ? await lqAwardLoyalty(o.merchant_id, o, 'customer:public') : null;
  await lqAudit('customer:public', 'queue.delivered', o.merchant_id, o.id, { num: o.num, invoice_number: o.invoice_number || undefined, via: 'qr', loyalty_stamp: loyalty ? loyalty.ok === true : undefined });
  return json(res, 200, { ok: true, done: true, review_url: base.review_url, loyalty_awarded: !!(loyalty && loyalty.ok) });
}
/* v82.3: رنين موحّد للطلب — جهاز/أجهزة الزبون المرتبطة بالطلب، ثم اشتراك الولاء إن وُجد.
   لا يُرسل أي إشعار للزبون إذا كان الطلب بلا اشتراك؛ النتيجة تُعاد بصدق للواجهة. */
async function lqNotifyOrder(o) {
  if (!o || o.status !== 'ready') return { sent: 0, total: 0 };
  const payload = {
    kind: 'order_ready', ref_id: o.id, url: '/', order_page: true,
    title: 'طلبك جاهز 🔔',
    body: `طلبك رقم ${lqDisplayNum(o)} جاهز — استلمه من الفرع.`,
    tag: 'order-ready-' + o.id,
    vibrate: ORDER_READY_VIBRATE
  };
  let r = await pushToOrder(o.id, payload);
  /* توافق مع الزبون المسجّل مسبقًا في تطبيق الولاء: لا نكرر الإرسال إذا نجح رنين الطلب. */
  if (r.sent === 0 && o.customer_id) {
    const c = await pushToCustomer(o.merchant_id, o.customer_id, payload);
    r = { sent: c.sent, total: r.total + (c.total || 0) };
  }
  if (r.sent > 0) {
    await sb(`service_orders?id=eq.${o.id}`, { method: 'PATCH', body: { last_push_at: new Date().toISOString() } }).catch(() => {});
  }
  return r;
}

/* إعدادات Web Push لصفحة الطلب العامة — المفتاح العام فقط، والتوكن مطلوب. */
async function lqPublicPushConfig(res, token) {
  const o = await lqPublicLookup(token);
  if (!o) return json(res, 404, { error: 'الرابط غير موجود' });
  if (o.status === 'delivered' || o.status === 'cancelled') return json(res, 410, { error: 'انتهت صلاحية رابط الطلب' });
  if (!o.expires_at || new Date(o.expires_at).getTime() < Date.now()) return json(res, 410, { error: 'انتهت صلاحية رابط الطلب' });
  const cfg = pushConfig();
  return json(res, 200, { enabled: !!cfg.enabled, public_key: cfg.public_key || null });
}

/* اشتراك جهاز الزبون في رنين هذا الطلب فقط. لا يُطلب اسم/جوال ولا يُحفظ التوكن الخام. */
async function lqPublicPushSubscribe(req, res, token) {
  const o = await lqPublicLookup(token);
  if (!o) return json(res, 404, { error: 'الرابط غير موجود' });
  if (!['new', 'preparing', 'ready'].includes(o.status)) return json(res, 410, { error: 'انتهت صلاحية رابط الطلب' });
  if (!o.expires_at || new Date(o.expires_at).getTime() < Date.now()) return json(res, 410, { error: 'انتهت صلاحية رابط الطلب' });
  const b = await readBody(req).catch(() => ({}));
  const sub = b && b.subscription;
  const endpoint = String((sub && sub.endpoint) || '');
  const p256dh = String((sub && sub.keys && sub.keys.p256dh) || '');
  const auth = String((sub && sub.keys && sub.keys.auth) || '');
  let validEndpoint = false;
  try { const u = new URL(endpoint); validEndpoint = u.protocol === 'https:' && endpoint.length <= 2000; } catch {}
  if (!validEndpoint || !/^[A-Za-z0-9_-]{20,200}$/.test(p256dh) || !/^[A-Za-z0-9_-]{8,100}$/.test(auth)) {
    return json(res, 400, { error: 'اشتراك الإشعارات غير صالح' });
  }
  /* إذا كان المتصفح مشتركًا سابقًا في ولاء نفس العميل نحافظ على customer_id؛
     وإذا كان اشتراك طلب قديم ننقله للطلب الحالي (اشتراك واحد لكل متصفح/endpoint). */
  const found = await one(`push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}&select=id,customer_id,order_only`);
  const existing = found && found[0];
  const customerId = o.customer_id || (existing && existing.customer_id) || null;
  const orderOnly = existing ? existing.order_only !== false : true;
  const row = {
    merchant_id: o.merchant_id,
    customer_id: customerId,
    order_id: o.id,
    order_only: orderOnly,
    endpoint, p256dh, auth,
    lang: String(b.lang || '').toLowerCase() === 'en' ? 'en' : 'ar',
    active: true,
    fail_count: 0,
    last_error: null
  };
  if (existing) {
    await one(`push_subscriptions?id=eq.${existing.id}`, { method: 'PATCH', body: row });
  } else {
    await one('push_subscriptions', { method: 'POST', body: row });
  }
  return json(res, 200, { ok: true, enabled: push.enabled, note: push.enabled ? 'تم تفعيل رنين هذا الطلب على الجهاز' : 'الإشعارات غير مُهيّأة على الخادم' });
}

async function lqPublicNotify(res, token) {
  const o = await lqPublicLookup(token);
  if (!o) return json(res, 404, { error: 'الرابط غير موجود' });
  if (o.status !== 'ready') return json(res, 409, { error: 'الطلب ليس في حالة «جاهز»' });
  if (o.last_push_at && Date.now() - new Date(o.last_push_at).getTime() < 15 * 60000) {
    return json(res, 200, { ok: true, sent: 0, deduped: true, note: 'أُرسل الرنين قبل أقل من 15 دقيقة' });
  }
  const r = await lqNotifyOrder(o);
  const note = r.sent ? 'تم إرسال الرنين إلى جهازك 🔔' : (r.total ? 'تعذّر إرسال الرنين الآن — حدّث الصفحة وحاول مجدداً' : 'لم يُفعّل رنين هذا الطلب على أي جهاز بعد');
  return json(res, 200, { ok: true, sent: r.sent, total: r.total, note });
}
/* إعادة رنين يدوية من شاشة التشغيل — مقيدة بدقيقة لمنع الازدواج والإزعاج */
async function lqRenotify(req, res, { mid, actor, id }) {
  const rows = await one(`service_orders?id=eq.${id}&merchant_id=eq.${mid}&select=*`);
  const o = rows && rows[0];
  if (!o) return json(res, 404, { error: 'الطلب غير موجود' });
  if (o.status !== 'ready') return json(res, 409, { error: 'الرنين متاح فقط بعد تحويل الطلب إلى «جاهز»' });
  if (o.last_push_at && Date.now() - new Date(o.last_push_at).getTime() < 60000) {
    return json(res, 200, { ok: true, sent: 0, deduped: true, note: 'أُرسل الرنين قبل أقل من دقيقة' });
  }
  const r = await lqNotifyOrder(o);
  await lqAudit(actor, 'queue.renotify', mid, o.id, { num: o.num, invoice_number: o.invoice_number || undefined, sent: r.sent || 0 });
  const note = r.sent ? 'تم إرسال الرنين للزبون 🔔' : (r.total ? 'تعذّر إرسال الرنين الآن' : 'لا يوجد رنين مفعّل لهذا الطلب — اطلب من الزبون تفعيل رنين صفحة الطلب');
  return json(res, 200, { ok: true, sent: r.sent, total: r.total, note });
}
/* تنظيف دوري: يُستدعى من /api/cron/daily — لا كرون جديد */
async function lqRetentionSweep() {
  const now = new Date().toISOString();
  const cutoff = new Date(Date.now() - LQ_RETENTION_DAYS * 864e5).toISOString();
  try { await sb(`service_orders?token_hash=not.is.null&expires_at=lt.${now}`, { method: 'PATCH', body: { token_hash: null } }); } catch {}
  try { await sb(`service_orders?status=in.(delivered,cancelled)&created_at=lt.${cutoff}`, { method: 'DELETE' }); } catch {}
}

async function api(req, res, u) {
  const p = u.pathname;
  const method = req.method;
  /* تشخيص آمن لحالة الإشعارات — قبل /api/health لأن المطابقة بادئة. */
  if (p === '/api/health/push' && method === 'GET') {
    return json(res, 200, { version: APP_VERSION, ...pushDiag() });
  }
  if (p === '/api/health') {
    const up = await dbPing();
    return json(res, up ? 200 : 503, { ok: up, service: 'basma-portal', version: APP_VERSION, db: up ? 'up' : 'down', maintenance: !up, ts: new Date().toISOString(), uptime_s: Math.round(process.uptime()) });
  }

  /* ----- الدفعة 1: جدولة المناسبات (Vercel Cron يوميًا 06:00 UTC = 09:00 الرياض) ----- */
  if (p === '/api/cron/campaigns' && (method === 'GET' || method === 'POST')) {
    const secret = process.env.CRON_SECRET || '';
    const auth = String(req.headers.authorization || '');
    const ok = secret && (auth === `Bearer ${secret}` || u.searchParams.get('secret') === secret);
    if (!ok) return json(res, 401, { error: 'unauthorized' });
    const force = u.searchParams.get('force') === '1';
    const out = await runDueCampaigns({ force });
    /* احتفاظ التحليلات 180 يومًا ثم حذف نهائي (خصوصية + حجم). */
    const cutoff = new Date(Date.now() - 180 * DAY_MS).toISOString().slice(0, 10);
    await sb(`analytics_events?day=lt.${cutoff}`, { method: 'DELETE' }).catch(() => {});
    return json(res, 200, out);
  }
  /* v69: مهمة الإشعارات اليومية — تذكيرات الاشتراك (تجربة/سماح/منتهٍ) قبل 06:00 UTC لتقرير الأحد */

  /* ═══════════════════════════════════════════════════════════════════════
     v80 · مسارات الكرون — تُدرَج قبل /api/cron/reminders أو بجانبه
     ═══════════════════════════════════════════════════════════════════════ */

  /* A3 · بناء وحفظ التقرير اليومي (٦:٠٠ صباحًا الرياض) */
  if (p === '/api/cron/daily' && (method === 'GET' || method === 'POST')) {
    const secret = process.env.CRON_SECRET || '';
    const auth = String(req.headers.authorization || '');
    const byVercel = !!req.headers['x-vercel-cron'] || /vercel-cron/i.test(String(req.headers['user-agent'] || ''));
    const ok = byVercel || (secret && (auth === `Bearer ${secret}` || u.searchParams.get('secret') === secret));
    if (!ok) return json(res, 401, { error: 'unauthorized' });
    const report = await buildDailyReport();
    await saveDailyReport(report);
    await lqRetentionSweep(); /* v82: إقفال الروابط المنتهية + حذف صفوف الطابور المضغوطة بعد 90 يوماً */
    return json(res, 200, { ok: true, day: report.day, kpis: report.kpis });
  }

  /* A12 · الفحص الذاتي الليلي */
  if (p === '/api/cron/selfcheck' && (method === 'GET' || method === 'POST')) {
    const secret = process.env.CRON_SECRET || '';
    const auth = String(req.headers.authorization || '');
    const byVercel = !!req.headers['x-vercel-cron'] || /vercel-cron/i.test(String(req.headers['user-agent'] || ''));
    const ok = byVercel || (secret && (auth === `Bearer ${secret}` || u.searchParams.get('secret') === secret));
    if (!ok) return json(res, 401, { error: 'unauthorized' });
    const out = await runSelfChecks();
    return json(res, 200, { ok: out.failed === 0, ...out });
  }

  /* B11 · سلسلة الترحيب */
  if (p === '/api/cron/welcome' && (method === 'GET' || method === 'POST')) {
    const secret = process.env.CRON_SECRET || '';
    const auth = String(req.headers.authorization || '');
    const byVercel = !!req.headers['x-vercel-cron'] || /vercel-cron/i.test(String(req.headers['user-agent'] || ''));
    const ok = byVercel || (secret && (auth === `Bearer ${secret}` || u.searchParams.get('secret') === secret));
    if (!ok) return json(res, 401, { error: 'unauthorized' });
    const out = await runWelcomeEmails();
    return json(res, 200, { ok: true, ...out });
  }

  if (p === '/api/cron/reminders' && (method === 'GET' || method === 'POST')) {
    /* التحقق: سر إن وُجد، أو ترويسة Vercel Cron الرسمية (x-vercel-cron).
       بلا هذا كان غياب CRON_SECRET يجعل المهمة ترجع 401 دائمًا — أي أن الأتمتة لا تعمل أبدًا. */
    const secret = process.env.CRON_SECRET || '';
    const auth = String(req.headers.authorization || '');
    const byVercel = !!req.headers['x-vercel-cron'] || /vercel-cron/i.test(String(req.headers['user-agent'] || ''));
    const ok = byVercel || (secret && (auth === `Bearer ${secret}` || u.searchParams.get('secret') === secret));
    if (!ok) return json(res, 401, { error: 'unauthorized' });
    const out = await runAutomation(baseUrl(req));
    return json(res, 200, {
      ok: true,
      sent: out.reminders.length, skipped: out.skipped.length,
      started_trials: out.started_trials.length, auto_renewed: out.auto_renewed.length,
      details: { reminders: out.reminders, started_trials: out.started_trials, auto_renewed: out.auto_renewed, skipped: out.skipped }
    });
  }
  /* v71: تشغيل الأتمتة يدويًا من اللوحة — نفس المحرك، بلا تكرار بفضل مؤشر المرحلة */
  if (p === '/api/provider/automation/run' && method === 'POST') {
    guardCsrf(req); const b = await readBody(req).catch(() => ({}));
    const out = await runAutomation(baseUrl(req), { dry: !!b.dry });
    return json(res, 200, { ok: true, ...out });
  }
  /* v71: معاينة الأتمتة: من سيُرسل له ماذا لو عملت الآن — بلا إرسال */
  if (p === '/api/provider/automation/preview' && method === 'GET') {
    const out = await runAutomation(baseUrl(req), { dry: true });
    return json(res, 200, { ok: true, ...out });
  }
  /* v71: إشعاراتك — كل ما يحدث تلقائيًا يظهر هنا */
  if (p === '/api/provider/alerts' && method === 'GET') {
    const rows = (await one('provider_alerts?select=*&order=created_at.desc&limit=60').catch(() => [])) || [];
    const unseen = rows.filter(r => !r.seen).length;
    return json(res, 200, { alerts: rows, unseen });
  }
  if (p === '/api/provider/alerts/seen' && method === 'POST') {
    guardCsrf(req);
    await one('provider_alerts?seen=eq.false', { method: 'PATCH', body: { seen: true } }).catch(() => {});
    return json(res, 200, { ok: true });
  }
  /* الدفعة 3: تقرير أسبوعي لكل متجر (الأحد 06:00 UTC = 09:00 الرياض) */
  if (p === '/api/cron/reports' && (method === 'GET' || method === 'POST')) {
    const secret = process.env.CRON_SECRET || '';
    const auth = String(req.headers.authorization || '');
    const ok = secret && (auth === `Bearer ${secret}` || u.searchParams.get('secret') === secret);
    if (!ok) return json(res, 401, { error: 'unauthorized' });
    const force = u.searchParams.get('force') === '1';
    const out = await runWeeklyReports({ force });
    return json(res, 200, out);
  }

  /* ----- تحليلات الخصوصية: حدث عام (بلا كوكيز/بلا IP خام) — beacon من صفحات التسويق ----- */
  if (p === '/api/analytics/event' && method === 'POST') {
    const ip = clientIp(req); const now = Date.now();
    const ar = analyticsIp.get(ip) || { n: 0, reset: now + 60000 };
    if (now > ar.reset) { ar.n = 0; ar.reset = now + 60000; }
    if (ar.n >= 120) return json(res, 429, { ok: false });
    ar.n++; analyticsIp.set(ip, ar);
    const b = await readBody(req).catch(() => ({}));
    const path = String(b.path || '').slice(0, 200);
    if (!path || path[0] !== '/') return json(res, 400, { error: 'bad_path' });
    const EVENTS = ['pageview', 'plan_view', 'signup_start', 'signup_complete', 'checkout_start', 'cta_click'];
    const event = EVENTS.includes(b.event) ? b.event : 'pageview';
    const plan = ['seed', 'athar', 'ibdaa', 'chains'].includes(b.plan) ? b.plan : null;
    let ref_host = null; try { if (b.ref) ref_host = new URL(String(b.ref)).hostname.slice(0, 120) || null; } catch {}
    const lang = b.lang === 'en' ? 'en' : 'ar';
    const day = new Date().toISOString().slice(0, 10);
    /* بصمة زائر تدور يوميًا (ملح = التاريخ + HASH_PEPPER) — لا تُربط عبر الأيام، لا تُخزَّن IP/UA. */
    const ua = String(req.headers['user-agent'] || '').slice(0, 200);
    const visitor_hash = sha256(`${day}:${process.env.HASH_PEPPER || 'basma'}:${ip}:${ua}`).slice(0, 32);
    await one('analytics_events', { method: 'POST', body: { day, path, event, plan, ref_host, lang, visitor_hash } }).catch(() => {});
    return json(res, 200, { ok: true });
  }

  if (p === '/api/auth/login' && method === 'POST') {
    guardCsrf(req);
    const ip = clientIp(req); /* IP العميل الحقيقي خلف وكيل Render — لا نعامل كل المستخدمين كعنوان واحد */
    const now = Date.now(); const rec = loginAttempts.get(ip) || { n: 0, reset: now + 9e5 };
    if (now > rec.reset) { rec.n = 0; rec.reset = now + 9e5; }
    if (rec.n >= 12) return json(res, 429, { error: 'محاولات كثيرة، انتظر قليلًا' });
    rec.n++; loginAttempts.set(ip, rec);
    const body = await readBody(req);
    let acc = null;
    if (body.email && body.password) {
      const email = normEmail(body.email);
      const rows = await one(`portal_accounts?email=ilike.${encodeURIComponent(email)}&select=*`);
      acc = rows && rows[0];
      if (!acc || !verifyPassword(body.password, acc.password_hash)) return json(res, 401, { error: 'البريد أو كلمة المرور غير صحيحة' });
    } else {
      const code = String(body.code || '').trim();
      if (code.length < 8) return json(res, 400, { error: 'أدخل رمز الدخول أو البريد وكلمة المرور' });
      const rows = await one(`portal_accounts?access_code_hash=eq.${keyHash(code)}&select=*`);
      acc = rows && rows[0];
      if (!acc) return json(res, 401, { error: 'رمز الدخول غير صحيح' });
    }
    /* بوابة الدخول يجب أن تطابق نوع الحساب: لا يدخل مزود من بوابة التاجر ولا تاجر من بوابة المزود.
       (الدور في الجلسة هو دور الحساب الحقيقي دائمًا؛ هذا الحجز لمنع الالتباس بين البوابات.) */
    const portal = String(body.portal || '').trim();
    if (portal) {
      const allowed = portal === 'provider' ? ['provider'] : portal === 'staff' ? ['staff'] : portal === 'merchant' ? ['merchant'] : null;
      if (allowed && !allowed.includes(acc.role)) {
        /* رسالة عامة عمدًا: لا تكشف نوع الحساب ولا البوابة الصحيحة (تقليل إفشاء المعلومات). */
        return json(res, 403, { error: T(req, 'تعذّر تسجيل الدخول. تحقق من بياناتك أو تواصل مع الدعم الفني.', 'Unable to sign in. Please check your details or contact technical support.') });
      }
    }
    let merchant = null;
    if (acc.role === 'merchant' || acc.role === 'staff') {
      merchant = await merchantOr404(acc.merchant_id);
      if (merchant.archived_at) return json(res, 403, { error: 'حساب المتجر مؤرشف — تواصل مع المزود لاستعادته' });
      if (merchant.status === 'suspended') return json(res, 403, { error: 'حساب التاجر موقوف، تواصل مع المزود' });
    }
    if (!acc.active) return json(res, 403, { error: 'الحساب معطّل — تواصل مع المزود' });
    await sb(`portal_accounts?id=eq.${acc.id}`, { method: 'PATCH', body: { last_login_at: new Date().toISOString() } });
    accountCache.delete(acc.id);
    setSession(res, req, { sub: acc.id, role: acc.role, merchant_id: acc.merchant_id, label: acc.label, v: acc.session_version || 0 });
    return json(res, 200, { role: acc.role, merchant: merchant ? publicMerchant(merchant) : null, label: acc.label });
  }
  if (p === '/api/auth/logout' && method === 'POST') { guardCsrf(req); clearSession(res, portalRoleHint(req)); return json(res, 200, { ok: true }); }
  if (p === '/api/auth/me' && method === 'GET') {
    const s = await requireRole(req, null);
    let merchant = null, features = {};
    if (s.role === 'merchant') { merchant = await merchantOr404(s.merchant_id); features = await featuresFor(merchant.plan, merchant.id); }
    return json(res, 200, { role: s.role, label: s.label, merchant: merchant ? publicMerchant(merchant) : null, features });
  }

  /* ----- Merchant ----- */
  if (p.startsWith('/api/merchant/')) {
    const s = await requireRole(req, 'merchant'); const mid = s.merchant_id;
    const merchant = await merchantOr404(mid);
    if (merchant.status === 'suspended' || merchant.archived_at) return json(res, 403, { error: merchant.archived_at ? 'حساب المتجر مؤرشف' : 'الحساب موقوف' });
    /* v80 · B16: مرشد الإطلاق — يقرأ حالة الإعداد الحقيقية ويعيد الخطوة التالية */
    if (p === '/api/merchant/onboarding' && method === 'GET') {
      const chk = await onboardingChecklist(mid);
      return json(res, 200, chk);
    }
    /* v80 · D15: أرقام آخر ٣٠ يومًا — تُستخدم في التقرير الشهري داخل اللوحة */
    if (p === '/api/merchant/monthly-stats' && method === 'GET') {
      /* Number('abc') = NaN → كان NaN يتسرّب إلى التاريخ فيُسقط الطلب بـ500.
         الآن أي إدخال غير رقمي يعود إلى 30 بدل أن يُعطّل الصفحة. */
      const rawDays = Number(u.searchParams.get('days') ?? 30);
      const days = Number.isFinite(rawDays) ? Math.min(180, Math.max(7, Math.round(rawDays))) : 30;
      const stats = await merchantMonthlyStats(mid, days);
      return json(res, 200, { stats, merchant: { name: merchant.name, plan: merchant.plan } });
    }
    /* v60: بعد انتهاء التجربة/الاشتراك وفترة السماح تُقفل الميزات المدفوعة،
       ويبقى كل ما يمسّ عملاء المتجر (الكرت والروابط والأختام) والدفع والدعم. */
    const sub = subs.computeSubscription(merchant);
    if (sub.paywall && !subs.pathAllowedWhenExpired(p)) {
      return json(res, 402, {
        error: 'انتهى اشتراكك — جدّد لتعود كل الميزات فورًا. عملاؤك وكروتهم بخير ولم يتأثروا.',
        code: 'subscription_expired', state: sub.state, plan: sub.plan,
        amount_monthly: PLANS[sub.plan] ? PLANS[sub.plan].monthly : null,
        amount_yearly: PLANS[sub.plan] ? PLANS[sub.plan].yearly : null,
        upgrade_url: `${baseUrl(req)}/merchant.html#plan`
      });
    }

    /* ---------------- v60: الاشتراك والترقية ---------------- */
    if (p === '/api/merchant/billing' && method === 'GET') {
      const sub = subs.computeSubscription(merchant);
      const plan = merchant.plan || 'seed';
      const nextPlan = plan === 'seed' ? 'athar' : plan === 'athar' ? 'ibdaa' : plan === 'ibdaa' ? 'chains' : null;
      const promo = await one(`discount_codes?select=code,type,value,active,expires_at&active=eq.true&order=created_at.desc&limit=1`).catch(() => []);
      const dc = (promo || [])[0] || null;
      const priceOf = (pl, cyc) => (PLANS[pl] ? (cyc === 'yearly' ? PLANS[pl].yearly : PLANS[pl].monthly) : null);
      const withDiscount = (amt) => {
        if (!dc || !amt) return amt;
        const off = dc.type === 'percent' ? Math.round(amt * (Number(dc.value) / 100) * 100) / 100 : Math.min(Number(dc.value), amt);
        return Math.round((amt - off) * 100) / 100;
      };
      const pending = await one(`payment_requests?merchant_id=eq.${mid}&status=eq.pending&select=id,ref,amount,plan,billing_cycle,created_at&order=created_at.desc&limit=3`).catch(() => []);
      const lastPaid = await one(`payment_requests?merchant_id=eq.${mid}&status=eq.confirmed&select=id,ref,amount,plan,billing_cycle,reviewed_at,created_at&order=reviewed_at.desc&limit=1`).catch(() => []);
      return json(res, 200, {
        subscription: sub,
        current: { plan, name: PLANS[plan] ? PLANS[plan].ar : plan, monthly: priceOf(plan, 'monthly'), yearly: priceOf(plan, 'yearly'), cycle: merchant.subscription_cycle || 'monthly' },
        upgrade: nextPlan ? {
          plan: nextPlan, name: PLANS[nextPlan].ar,
          monthly: priceOf(nextPlan, 'monthly'), yearly: priceOf(nextPlan, 'yearly'),
          monthly_after_promo: withDiscount(priceOf(nextPlan, 'monthly')),
          yearly_after_promo: withDiscount(priceOf(nextPlan, 'yearly')),
          promo: dc ? { code: dc.code, type: dc.type, value: Number(dc.value) } : null,
          gains: await (async () => {
            const now = await featuresFor(plan, mid); const nx = await featuresFor(nextPlan, mid);
            return Object.keys(nx).filter(k => nx[k] && !now[k]);
          })(),
          url: `${baseUrl(req)}/checkout.html?plan=${nextPlan}`
        } : null,
        pending_requests: pending || [],
        last_payment: (lastPaid || [])[0] || null,
        contact_whatsapp: process.env.SALES_WHATSAPP || null,
        grace_days: subs.GRACE_DAYS,
        capacity: await capInfo(merchant).catch(() => ({ cap: null, used: null, left: null, hit: false }))
      });
    }
    if (p === '/api/merchant/upgrade/request' && method === 'POST') {
      guardCsrf(req);
      const b = await readBody(req);
      const plan = ['seed', 'athar', 'ibdaa', 'chains'].includes(b.plan) ? b.plan : null;
      if (!plan) return json(res, 400, { error: 'اختر الباقة' });
      const cycle = b.billing_cycle === 'yearly' ? 'yearly' : 'monthly';
      const amount = planAmount(plan, cycle);
      /* contact غير قابل للفراغ في الجدول — نستخدم جوال التاجر وإلا بريد حسابه، وإلا اسم النشاط. */
      let contactVal = merchant.phone || null;
      if (!contactVal) { const acc = (await one(`portal_accounts?merchant_id=eq.${mid}&role=eq.merchant&select=email&limit=1`).catch(() => [])) || []; contactVal = (acc[0] && acc[0].email) || merchant.name; }
      const row = (await one('payment_requests', { method: 'POST', prefer: 'return=representation', body: {
        merchant_id: mid, business_name: merchant.name, contact: contactVal,
        plan, billing_cycle: cycle, amount, original_amount: amount, currency: 'SAR',
        note: String(b.note || 'طلب ترقية من لوحة التاجر').slice(0, 500), status: 'pending'
      } }))[0];
      await logAccountEvent(mid, 'upgrade_requested', `merchant:${s.sub}`, row.id, { plan, cycle, amount });
      return json(res, 201, { ref: row.ref, amount, plan, cycle, next: 'سنتواصل معك لتأكيد الدفع ثم تُفعّل الباقة فورًا' });
    }
    /* ---------------- v60: شعار المتجر والفرع ---------------- */
    if (p === '/api/merchant/logo' && method === 'POST') {
      guardCsrf(req);
      const b = await readBody(req, 3e6);
      const ownerType = b.branch_id ? 'branch' : 'merchant';
      const ownerId = ownerType === 'branch' ? String(b.branch_id) : mid;
      if (ownerType === 'branch') {
        const found = await one(`branches?id=eq.${ownerId}&merchant_id=eq.${mid}&select=id,logo_path`);
        if (!found || !found.length) return json(res, 404, { error: 'الفرع غير موجود لهذا المتجر' });
      }
      const oldRow = ownerType === 'branch'
        ? (await one(`branches?id=eq.${ownerId}&select=logo_path`))[0]
        : { logo_path: merchant.logo_path };
      const up = await brandart.upload({ sbUrl: SB_URL, sbKey: SB_KEY, ownerType, ownerId, dataUrl: b.image });
      const table = ownerType === 'branch' ? 'branches' : 'merchants';
      let rows;
      try {
        rows = await one(`${table}?id=eq.${ownerId}`, { method: 'PATCH', prefer: 'return=representation', body: { logo_url: up.url, logo_path: up.path, logo_updated_at: new Date().toISOString() } });
      } catch (e) {
        await cardart.remove({ sbUrl: SB_URL, sbKey: SB_KEY, path: up.path }).catch(() => {});
        throw e;
      }
      if (oldRow && oldRow.logo_path) await brandart.removeOld({ sbUrl: SB_URL, sbKey: SB_KEY, oldPath: oldRow.logo_path, newPath: up.path });
      await one('audit_log', { method: 'POST', body: { merchant_id: mid, actor: `merchant:${s.sub}`, action: 'logo.upload', entity: table, entity_id: ownerId, details: { path: up.path, bytes: up.bytes } } }).catch(() => {});
      return json(res, 200, { logo_url: rows[0].logo_url, scope: ownerType, bytes: up.bytes });
    }
    if (p === '/api/merchant/logo' && method === 'DELETE') {
      guardCsrf(req);
      const b = await readBody(req).catch(() => ({}));
      const ownerType = b.branch_id ? 'branch' : 'merchant';
      const ownerId = ownerType === 'branch' ? String(b.branch_id) : mid;
      const table = ownerType === 'branch' ? 'branches' : 'merchants';
      const row = (await one(`${table}?id=eq.${ownerId}&select=logo_path`))[0];
      if (row && row.logo_path) await cardart.remove({ sbUrl: SB_URL, sbKey: SB_KEY, path: row.logo_path }).catch(() => {});
      await one(`${table}?id=eq.${ownerId}`, { method: 'PATCH', body: { logo_url: null, logo_path: null, logo_updated_at: null } });
      return json(res, 200, { ok: true });
    }
    if (p === '/api/merchant/brand' && method === 'GET') {
      const brs = await one(`branches?merchant_id=eq.${mid}&select=id,name,logo_url&order=created_at.asc`).catch(() => []);
      return json(res, 200, { merchant_logo: merchant.logo_url || null, merchant_name: merchant.name, plan: merchant.plan, branches: brs || [] });
    }
    /* ---------------- v60: بطاقة QR (A5) وطلب تصميم ---------------- */
    if (p === '/api/merchant/poster' && method === 'GET') {
      const brs = await one(`branches?merchant_id=eq.${mid}&select=id,name,city,join_slug,join_enabled,logo_url,address&order=created_at.asc`).catch(() => []);
      const prog = (await one(`loyalty_programs?merchant_id=eq.${mid}&select=name,stamps_required,reward_text&order=created_at.asc&limit=1`).catch(() => []))[0] || null;
      const recent = await one(`card_poster_requests?merchant_id=eq.${mid}&select=id,size,template,note,status,created_at&order=created_at.desc&limit=5`).catch(() => []);
      return json(res, 200, {
        merchant: { name: merchant.name, logo_url: merchant.logo_url || null, plan: merchant.plan },
        program: prog, branches: (brs || []).map(b => ({ id: b.id, name: b.name, city: b.city, logo_url: b.logo_url || null, join_enabled: b.join_enabled !== false, join_url: b.join_slug ? `${baseUrl(req)}/join/${b.join_slug}` : null })),
        requests: recent || []
      });
    }
    if (p === '/api/merchant/poster/request' && method === 'POST') {
      guardCsrf(req);
      const b = await readBody(req);
      const size = ['a5', 'a4', 'a6', 'square'].includes(b.size) ? b.size : 'a5';
      const template = ['basma', 'minimal', 'photo'].includes(b.template) ? b.template : 'basma';
      const branchId = b.branch_id ? String(b.branch_id) : null;
      if (branchId) {
        const found = await one(`branches?id=eq.${branchId}&merchant_id=eq.${mid}&select=id`);
        if (!found || !found.length) return json(res, 404, { error: 'الفرع غير موجود' });
      }
      const row = (await one('card_poster_requests', { method: 'POST', prefer: 'return=representation', body: {
        merchant_id: mid, branch_id: branchId, size, template, status: 'requested',
        note: String(b.note || '').trim().slice(0, 400) || null
      } }))[0];
      await one('audit_log', { method: 'POST', body: { merchant_id: mid, actor: `merchant:${s.sub}`, action: 'poster.request', entity: 'card_poster_requests', entity_id: row.id, details: { size, template } } }).catch(() => {});
      return json(res, 201, { ok: true, id: row.id, size, template });
    }
    if (p === '/api/merchant/overview' && method === 'GET') {
      const [statsR, branches, programs, campaigns, features] = await Promise.all([
        scoped(mid, `merchant_stats?id=eq.${mid}&select=*`),
        scoped(mid, `branches?merchant_id=eq.${mid}&select=*&order=created_at.asc`),
        scoped(mid, `loyalty_programs?merchant_id=eq.${mid}&select=*&order=created_at.asc`),
        scoped(mid, `campaigns?merchant_id=eq.${mid}&select=*&order=created_at.asc`),
        featuresFor(merchant.plan, merchant.id)
      ]);
      const [stamps, reds, links, circles] = await Promise.all([
        scoped(mid, `stamps?merchant_id=eq.${mid}&select=id,created_at,source,card_id&order=created_at.desc&limit=8`),
        scoped(mid, `redemptions?merchant_id=eq.${mid}&select=id,created_at,reward_text,card_id&order=created_at.desc&limit=8`),
        scoped(mid, `card_links?merchant_id=eq.${mid}&select=id,created_at,channel,sent_at,opened_at,activated_at,customer_id&order=created_at.desc&limit=8`),
        scoped(mid, `circle_events?merchant_id=eq.${mid}&select=id,created_at,event_type,card_id&order=created_at.desc&limit=8`)
      ]);
      const activity = [
        ...(stamps || []).map(x => ({ at: x.created_at, kind: 'stamp', text: T(req, 'ختم زيارة جديد', 'New visit stamp') })),
        ...(reds || []).map(x => ({ at: x.created_at, kind: 'redeem', text: T(req, `استبدال مكافأة: ${x.reward_text}`, `Reward redeemed: ${x.reward_text}`) })),
        ...(links || []).map(x => ({ at: x.activated_at || x.opened_at || x.sent_at || x.created_at, kind: 'link', text: x.activated_at ? T(req, 'تفعيل كرت عبر رابط', 'Card activated via link') : x.opened_at ? T(req, 'فتح رابط الكرت', 'Card link opened') : x.sent_at ? T(req, 'إرسال رابط كرت', 'Card link sent') : T(req, 'إنشاء رابط كرت', 'Card link created') })),
        ...(circles || []).map(x => ({ at: x.created_at, kind: 'circle', text: T(req, 'حدث الدائرة الذكية', 'Smart circle event') }))
      ].filter(x => x.at).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 12);
      return json(res, 200, { merchant: publicMerchant(merchant), stats: statsR[0] || {}, branches, program: programs[0] || null, campaigns, features, activity });
    }

    if (p === '/api/merchant/analytics' && method === 'GET') {
      await requireFeature(merchant, 'basic_reports', 'التقارير والتحليلات متاحة في باقة أثر فأعلى');
      const since = new Date(Date.now() - 14 * 864e5).toISOString();
      const [stamps, reds, custs] = await Promise.all([
        scoped(mid, `stamps?merchant_id=eq.${mid}&created_at=gte.${since}&select=created_at`),
        scoped(mid, `redemptions?merchant_id=eq.${mid}&created_at=gte.${since}&select=created_at`),
        scoped(mid, `customer_directory?merchant_id=eq.${mid}&select=tier,source,status`)
      ]);
      const days = [...Array(14)].map((_, i) => ({ date: new Date(Date.now() - (13 - i) * 864e5).toISOString().slice(0, 10), stamps: 0, redemptions: 0 }));
      const idx = Object.fromEntries(days.map((d, i) => [d.date, i]));
      for (const s of stamps || []) { const k = String(s.created_at).slice(0, 10); if (k in idx) days[idx[k]].stamps++; }
      for (const r of reds || []) { const k = String(r.created_at).slice(0, 10); if (k in idx) days[idx[k]].redemptions++; }
      const tiers = { Silver: 0, Gold: 0, Platinum: 0 }, sources = {}, statuses = {};
      for (const c of custs || []) { tiers[TIER_EN[c.tier] || 'Silver']++; sources[c.source] = (sources[c.source] || 0) + 1; statuses[c.status] = (statuses[c.status] || 0) + 1; }
      return json(res, 200, { days, tiers, sources, statuses });
    }

    /* Task-38: advanced analytics — real cohorts / retention / peak hours / branch performance (gated). */
    if (p === '/api/merchant/analytics/advanced' && method === 'GET') {
      await requireFeature(merchant, 'advanced_reports', 'التحليلات المتقدمة متاحة في باقة إبداع فأعلى');
      const DAY = 864e5, now = Date.now();
      const since30 = new Date(now - 30 * DAY).toISOString();
      const [custs, stamps, reds, branches] = await Promise.all([
        scoped(mid, `customer_directory?merchant_id=eq.${mid}&select=first_name,created_at,last_visit_at,lifetime_stamps,stamps_count,tier,source,status,branch_name`),
        scoped(mid, `stamps?merchant_id=eq.${mid}&created_at=gte.${since30}&select=created_at,branch_id`),
        scoped(mid, `redemptions?merchant_id=eq.${mid}&created_at=gte.${since30}&select=created_at,branch_id`),
        scoped(mid, `branches?merchant_id=eq.${mid}&select=id,name`)
      ]);
      const cohorts = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i);
        const key = d.toISOString().slice(0, 7);
        const members = (custs || []).filter(c => String(c.created_at).slice(0, 7) === key);
        cohorts.push({ month: key, joined: members.length, retained: members.filter(c => c.last_visit_at && (now - new Date(c.last_visit_at).getTime()) <= 30 * DAY).length, stamps: members.reduce((a, c) => a + (c.lifetime_stamps || 0), 0) });
      }
      const activated = (custs || []).filter(c => c.status === 'active');
      const repeat = activated.filter(c => (c.lifetime_stamps || 0) >= 2).length;
      const dormant = activated.filter(c => !c.last_visit_at || (now - new Date(c.last_visit_at).getTime()) > 30 * DAY).length;
      const retention_rate = activated.length ? Math.round(repeat / activated.length * 100) : 0;
      const hours = Array(24).fill(0);
      for (const s of stamps || []) { const h = (new Date(s.created_at).getUTCHours() + 3) % 24; hours[h]++; }
      const bmap = Object.fromEntries((branches || []).map(b => [b.id, b.name]));
      const perf = {};
      for (const s of stamps || []) { const k = s.branch_id || 'none'; perf[k] = perf[k] || { branch: bmap[k] || 'غير محدد', stamps: 0, redeems: 0 }; perf[k].stamps++; }
      for (const r of reds || []) { const k = r.branch_id || 'none'; perf[k] = perf[k] || { branch: bmap[k] || 'غير محدد', stamps: 0, redeems: 0 }; perf[k].redeems++; }
      const branch_perf = Object.values(perf).sort((a, b) => b.stamps - a.stamps);
      const top = (custs || []).slice().sort((a, b) => (b.lifetime_stamps || 0) - (a.lifetime_stamps || 0)).slice(0, 5).map(c => ({ name: c.first_name, tier: c.tier, lifetime: c.lifetime_stamps || 0 }));
      const stamps30 = (stamps || []).length, reds30 = (reds || []).length;
      return json(res, 200, { cohorts, retention: { activated: activated.length, repeat, retention_rate, dormant }, hours, branch_perf, top, totals: { stamps30, reds30, rewards_per_100_stamps: stamps30 ? Math.round(reds30 / stamps30 * 100) : 0 } });
    }

    /* Task-38: AI taste — real per-customer pattern analysis + suggested message (gated). */
    let tm = p.match(/^\/api\/merchant\/customers\/([a-f0-9-]{36})\/taste$/);
    if (tm && method === 'GET') {
      await requireFeature(merchant, 'ai_taste', 'بصمة الذوق متاحة في باقة إبداع فأعلى');
      const id = tm[1];
      const rows = await scoped(mid, `customer_directory?id=eq.${id}&merchant_id=eq.${mid}&select=*`);
      const c = rows && rows[0]; if (!c) return json(res, 404, { error: 'العميل غير موجود' });
      const cards = await scoped(mid, `wallet_cards?customer_id=eq.${id}&merchant_id=eq.${mid}&select=id`);
      const cid = cards && cards[0] && cards[0].id;
      const stamps = cid ? await scoped(mid, `stamps?card_id=eq.${cid}&merchant_id=eq.${mid}&select=created_at,branch_id&order=created_at.asc`) : [];
      const branches = await scoped(mid, `branches?merchant_id=eq.${mid}&select=id,name`);
      const bmap = Object.fromEntries((branches || []).map(b => [b.id, b.name]));
      const visits = (stamps || []).length;
      const hours = {}, bc = {};
      for (const s of stamps || []) { const h = (new Date(s.created_at).getUTCHours() + 3) % 24; hours[h] = (hours[h] || 0) + 1; if (s.branch_id) bc[s.branch_id] = (bc[s.branch_id] || 0) + 1; }
      const peakHour = Object.keys(hours).sort((a, b) => hours[b] - hours[a])[0];
      const period = peakHour == null ? '—' : (peakHour < 11 ? 'صباحًا' : peakHour < 16 ? 'ظهرًا' : peakHour < 21 ? 'مساءً' : 'ليلًا');
      const topBranch = Object.keys(bc).sort((a, b) => bc[b] - bc[a])[0];
      let avgGap = null;
      if (visits >= 2) { let g = 0; for (let i = 1; i < visits; i++) g += new Date(stamps[i].created_at) - new Date(stamps[i - 1].created_at); avgGap = Math.round(g / (visits - 1) / 864e5); }
      const fav = c.favorite_item || null;
      const insights = [];
      if (fav) insights.push(T(req, `مشروبه المفضّل: ${fav}.`, `Favorite item: ${fav}.`));
      if (topBranch) insights.push(T(req, `أكثر فرع يزوره: ${bmap[topBranch]}.`, `Most visited branch: ${bmap[topBranch]}.`));
      if (peakHour != null) insights.push(T(req, `ذروة زياراته ${period} (حوالي ${peakHour}:00).`, `Visit peak around ${peakHour}:00.`));
      if (avgGap != null) insights.push(T(req, `يعود كل ${avgGap} يومًا تقريبًا.`, `Returns about every ${avgGap} days.`));
      const name = c.first_name;
      const suggestion = fav
        ? T(req, `أهلًا ${name}! ☕ جهّزنا لك ${fav} — مرّ علينا هذا الأسبوع وخلّ بصمتك تكمل.`, `Hi ${name}! ☕ Your ${fav} is ready — drop by this week and keep your stamp streak going.`)
        : T(req, `أهلًا ${name}! ☕ كرتك ينتظر بصمة جديدة — مرّ علينا وخلّ خدمتك القادمة علينا.`, `Hi ${name}! ☕ Your card is waiting for a new stamp — drop by and let your next one be on us.`);
      /* الدفعة 3: أصناف متعلّمة من طلبات الكاشير + مصدر المفضّل */
      const itemCounts = await one(`customer_item_counts?merchant_id=eq.${mid}&customer_id=eq.${id}&select=item_name,qty&order=qty.desc&limit=5`).catch(() => []);
      const topItems = (itemCounts || []).map(x => ({ name: x.item_name, qty: x.qty }));
      if (topItems.length) insights.push(T(req, `أكثر ما يطلبه: ${topItems[0].name} (${topItems[0].qty} مرة).`, `Most ordered: ${topItems[0].name} (${topItems[0].qty}×).`));
      const posOrders = await one(`pos_orders?merchant_id=eq.${mid}&customer_id=eq.${id}&select=id,status&limit=200`).catch(() => []);
      return json(res, 200, { favorite_item: fav, favorite_source: c.favorite_source || 'manual', top_items: topItems, pos_orders: (posOrders || []).length, top_branch: topBranch ? bmap[topBranch] : null, peak_period: period, peak_hour: peakHour == null ? null : Number(peakHour), visits, avg_gap_days: avgGap, tier: c.tier, insights, suggestion });
    }

    if (p === '/api/merchant/customers' && method === 'GET') {
      const q = cleanSearch(u.searchParams.get('search'));
      const status = u.searchParams.get('status'); const tier = u.searchParams.get('tier');
      const branch = u.searchParams.get('branch'); const source = u.searchParams.get('source');
      const sort = u.searchParams.get('sort') || 'created_desc';
      const limit = Math.min(100, Math.max(5, Number(u.searchParams.get('limit') || 20)));
      const page = Math.max(1, Number(u.searchParams.get('page') || 1));
      const params = new URLSearchParams(); params.set('merchant_id', `eq.${mid}`); params.set('select', '*');
      if (status) params.set('status', `eq.${status}`);
      if (tier) params.set('tier', `eq.${tier}`);
      if (branch) params.set('origin_branch_id', `eq.${branch}`);
      if (source) params.set('source', `eq.${source}`);
      if (q) params.set('or', searchOr(q));
      const order = { created_desc: 'created_at.desc', name_asc: 'first_name.asc', visits_desc: 'last_visit_at.desc.nullslast', stamps_desc: 'stamps_count.desc' }[sort] || 'created_at.desc';
      params.set('order', order); params.set('limit', String(limit)); params.set('offset', String((page - 1) * limit));
      const r = await scopedSb(mid, `customer_directory?${params}`, { prefer: 'count=exact' });
      const range = r.headers.get('content-range') || ''; const total = Number(range.split('/')[1] || (r.data || []).length);
      const rows = (r.data || []).map(x => ({ ...x, link_url: x.link_token ? linkUrl(req, x.link_token) : null }));
      return json(res, 200, { rows, total, page, limit });
    }

    if (p === '/api/merchant/customers/export' && method === 'GET') {
      /* P2-2 (PDPL): consented contacts only by default; explicit override; audited; ≤3 exports / 24h. */
      const includeAll = u.searchParams.get('include_all') === '1';
      const allowed = await one('rpc/bump_otp_throttle', { method: 'POST', body: { p_key: `export:${mid}`, p_max: 3, p_window: '24 hours' } });
      if (allowed === false) return json(res, 429, { error: T(req, 'بلغت الحد اليومي للتصدير (3). حاول غدًا.', 'Daily export limit reached (3). Try again tomorrow.') });
      const q = cleanSearch(u.searchParams.get('search')); const status = u.searchParams.get('status');
      const params = new URLSearchParams(); params.set('merchant_id', `eq.${mid}`); params.set('select', 'first_name,phone,email,status,tier,stamps_count,lifetime_stamps,source,branch_name,last_visit_at,created_at'); params.set('order', 'created_at.desc'); params.set('limit', '5000');
      if (!includeAll) params.set('contact_consent', 'eq.true');
      if (status) params.set('status', `eq.${status}`); if (q) params.set('or', searchOr(q));
      const rows = await scoped(mid, `customer_directory?${params}`);
      await one('audit_log', { method: 'POST', body: { actor: s.sub, action: 'customers_export', entity: 'customers', merchant_id: mid, details: { rows: (rows || []).length, include_all: includeAll, lang: langOf(req) } } });
      const en = langOf(req) === 'en';
      const head = en ? ['Name', 'Phone', 'Email', 'Status', 'Tier', 'Stamps', 'Lifetime', 'Source', 'Branch', 'Last visit', 'Joined'] : ['الاسم', 'الجوال', 'البريد', 'الحالة', 'المستوى', 'الأختام', 'السجل الدائم', 'المصدر', 'الفرع', 'آخر زيارة', 'تاريخ التسجيل'];
      const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const csv = '\uFEFF' + [head.join(','), ...(rows || []).map(r => [r.first_name, r.phone, r.email, r.status, en ? (TIER_EN[r.tier] || r.tier) : r.tier, r.stamps_count, r.lifetime_stamps, r.source, r.branch_name, r.last_visit_at, r.created_at].map(esc).join(','))].join('\n');
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="basma-customers.csv"', 'Cache-Control': 'no-store' });
      return res.end(csv);
    }

    if (p === '/api/merchant/customers' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const first_name = String(b.first_name || '').trim().slice(0, 80);
      if (!first_name) return json(res, 400, { error: 'الاسم مطلوب' });
      const phone = normPhone(b.phone); const email = normEmail(b.email);
      if (!phone && !email && !b.allow_no_contact) return json(res, 400, { error: 'أدخل جوالًا أو بريدًا، أو فعّل الإضافة بدون وسيلة تواصل' });
      const phone_hash = phone ? sha256(`${mid}:${phone}`) : null;
      if (phone_hash) { const ex = await scoped(mid, `customers?merchant_id=eq.${mid}&phone_hash=eq.${phone_hash}&select=id`); if (ex && ex.length) return json(res, 409, { error: 'العميل موجود بهذا الجوال', customer_id: ex[0].id }); }
      if (email) { const ex = await scoped(mid, `customers?merchant_id=eq.${mid}&email=ilike.${encodeURIComponent(email)}&select=id`); if (ex && ex.length) return json(res, 409, { error: 'العميل موجود بهذا البريد', customer_id: ex[0].id }); }
      const programs = await scoped(mid, `loyalty_programs?merchant_id=eq.${mid}&select=id&order=created_at.asc&limit=1`);
      if (!programs.length) return json(res, 400, { error: 'لا يوجد برنامج ولاء' });
      const origin_branch_id = b.origin_branch_id || null;
      /* v61: سقف عملاء الباقة المجانية — يخصّ العملاء الجدد فقط، ولا يمسّ عميلًا قائمًا */
      {
        const mch = await merchantOr404(mid);
        const cap = planHasCustomerCap(mch);
        if (cap) {
          const used = await customerCount(mid);
          if (used >= cap) return json(res, 409, { code: 'cap_reached', cap, used,
            error: `اكتمل عدد العملاء في الباقة المجانية (${cap}). الترقية تفتح المجال فورًا، وعملاؤك الحاليون يعملون كما هم.` });
        }
      }
      const cust = (await scoped(mid, 'customers', { method: 'POST', prefer: 'return=representation', body: {
        merchant_id: mid, first_name, phone, email, phone_hash, origin_branch_id,
        favorite_item: b.favorite_item || null, birthday: normBirthday(b.birthday),
        location_consent: !!b.location_consent, contact_consent: !!b.contact_consent, push_consent: !!b.location_consent,
        source: b.source || 'manual', status: 'invited'
      } }))[0];
      await scoped(mid, 'wallet_cards', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, program_id: programs[0].id, customer_id: cust.id, origin_branch_id } });
      const link = await createCardLink(mid, cust.id, origin_branch_id, b.channel || 'link');
      const row = await customerRow(mid, cust.id);
      return json(res, 201, { customer: { ...row, link_url: linkUrl(req, link.token) }, link_url: linkUrl(req, link.token) });
    }

    let m = p.match(/^\/api\/merchant\/customers\/([0-9a-f-]{36})$/);
    if (m && method === 'GET') {
      const row = await customerRow(mid, m[1]); if (!row) return json(res, 404, { error: 'العميل غير موجود' });
      return json(res, 200, { customer: { ...row, link_url: row.link_token ? linkUrl(req, row.link_token) : null } });
    }
    if (m && (method === 'PATCH' || method === 'DELETE')) {
      guardCsrf(req); const cid = m[1]; const existing = await customerRow(mid, cid); if (!existing) return json(res, 404, { error: 'العميل غير موجود' });
      const b = method === 'DELETE' ? { status: 'deleted' } : await readBody(req);
      const patch = {};
      for (const k of ['first_name', 'favorite_item', 'status', 'source', 'origin_branch_id']) if (b[k] !== undefined) patch[k] = b[k] || null;
      if (b.birthday !== undefined) patch.birthday = normBirthday(b.birthday);
      if (b.first_name !== undefined) patch.first_name = String(b.first_name).trim().slice(0, 80);
      if (b.phone !== undefined) { const ph = normPhone(b.phone); patch.phone = ph; patch.phone_hash = ph ? sha256(`${mid}:${ph}`) : null; }
      if (b.email !== undefined) patch.email = normEmail(b.email);
      for (const k of ['location_consent', 'contact_consent', 'push_consent']) if (b[k] !== undefined) patch[k] = !!b[k];
      if (patch.status === 'deleted') {
        await scopedSb(mid, `card_links?merchant_id=eq.${mid}&customer_id=eq.${cid}&status=eq.active`, { method: 'PATCH', body: { status: 'revoked' } });
        await scopedSb(mid, `wallet_cards?merchant_id=eq.${mid}&customer_id=eq.${cid}`, { method: 'PATCH', body: { status: 'deleted' } });
      }
      await scopedSb(mid, `customers?merchant_id=eq.${mid}&id=eq.${cid}`, { method: 'PATCH', body: patch });
      return json(res, 200, { customer: await customerRow(mid, cid) });
    }

    m = p.match(/^\/api\/merchant\/customers\/([0-9a-f-]{36})\/card-link$/);
    if (m && method === 'POST') {
      guardCsrf(req); const cid = m[1]; const row = await customerRow(mid, cid); if (!row) return json(res, 404, { error: 'العميل غير موجود' });
      await scopedSb(mid, `card_links?merchant_id=eq.${mid}&customer_id=eq.${cid}&status=eq.active`, { method: 'PATCH', body: { status: 'revoked' } });
      const link = await createCardLink(mid, cid, row.origin_branch_id, 'link');
      return json(res, 201, { link_url: linkUrl(req, link.token), link });
    }
    m = p.match(/^\/api\/merchant\/card-links\/([0-9a-f-]{36})\/(sent|revoke)$/);
    if (m && method === 'POST') {
      guardCsrf(req); const id = m[1]; const action = m[2]; const b = await readBody(req).catch(() => ({}));
      const links = await scoped(mid, `card_links?merchant_id=eq.${mid}&id=eq.${id}&select=*`); if (!links.length) return json(res, 404, { error: 'الرابط غير موجود' });
      const patch = action === 'sent' ? { sent_at: new Date().toISOString(), channel: b.channel || 'link' } : { status: 'revoked' };
      const updated = await scoped(mid, `card_links?merchant_id=eq.${mid}&id=eq.${id}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      return json(res, 200, { link: updated[0], link_url: updated[0].status === 'active' ? linkUrl(req, updated[0].token) : null });
    }

    if (p === '/api/merchant/stamps' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const r = await applyStamp(mid, b, req); return json(res, r.status, r.body);
    }
    if (p === '/api/merchant/redemptions' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const r = await applyRedemption(mid, b, req); return json(res, r.status, r.body);
    }

    let sv = p.match(/^\/api\/merchant\/customers\/([0-9a-f-]{36})\/stamps$/);
    if (sv && method === 'GET') {
      const row = await customerRow(mid, sv[1]);
      if (!row || !row.card_id) return json(res, 200, { rows: [] });
      const rows = await scoped(mid, `stamps?card_id=eq.${row.card_id}&merchant_id=eq.${mid}&select=id,created_at,source,voided_at,voided_by,void_reason,branch_id&order=created_at.desc&limit=40`);
      return json(res, 200, { rows: rows || [] });
    }
    sv = p.match(/^\/api\/merchant\/stamps\/([0-9a-f-]{36})\/void$/);
    if (sv && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const out = await voidStamp(mid, sv[1], `merchant:${s.sub}`, b.reason);
      return json(res, 200, { ok: true, ...out });
    }
    if (p === '/api/merchant/wallet/status' && method === 'GET') {
      return json(res, 200, wallet.status(baseUrl(req)));
    }
    if (p === '/api/merchant/settings' && method === 'GET') {
      const [branches, programs, campaigns, features] = await Promise.all([
        scoped(mid, `branches?merchant_id=eq.${mid}&select=*&order=created_at.asc`),
        scoped(mid, `loyalty_programs?merchant_id=eq.${mid}&select=*&order=created_at.asc`),
        scoped(mid, `campaigns?merchant_id=eq.${mid}&select=*&order=created_at.asc`),
        featuresFor(merchant.plan, merchant.id)
      ]);
      return json(res, 200, { merchant: publicMerchant(merchant), branches, program: programs[0] || null, campaigns, features });
    }
    m = p.match(/^\/api\/merchant\/branches\/([0-9a-f-]{36})$/);
    if (m && method === 'PUT') {
      guardCsrf(req); const b = await readBody(req); const patch = {};
      for (const k of ['name', 'city', 'circle_message', 'join_slug']) if (b[k] !== undefined) patch[k] = String(b[k]).trim();
      if (b.radius_m !== undefined) { const r = Number(b.radius_m); if (!Number.isFinite(r) || r < 50 || r > 300) return json(res, 400, { error: 'نصف القطر بين 50 و300 متر' }); patch.radius_m = Math.round(r); }
      if (b.weekly_cap !== undefined) { const w = Number(b.weekly_cap); if (!Number.isFinite(w) || w < 0 || w > 4) return json(res, 400, { error: 'السقف الأسبوعي بين 0 و4' }); patch.weekly_cap = Math.round(w); }
      { const g = parseGeoBody(b); if (g.error) return json(res, 400, { error: g.error }); Object.assign(patch, g.geo); }
      for (const k of ['quiet_hours', 'join_enabled', 'active']) if (b[k] !== undefined) patch[k] = !!b[k];
      if (['circle_message', 'weekly_cap', 'quiet_hours'].some(k => patch[k] !== undefined)) await requireFeature(merchant, 'circle_notifications', 'الدائرة الذكية متاحة في باقة أثر فأعلى');
      if (patch.radius_m !== undefined && (patch.radius_m < 50 || patch.radius_m > 300)) return json(res, 400, { error: 'نصف القطر بين 50 و300 متر' });
      if (patch.join_slug !== undefined && !/^[a-z0-9-]{4,40}$/.test(patch.join_slug)) return json(res, 400, { error: 'الرابط المخصص: أحرف إنجليزية صغيرة وأرقام وشرطات فقط' });
      const rows = await scoped(mid, `branches?merchant_id=eq.${mid}&id=eq.${m[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      if (!rows.length) return json(res, 404, { error: 'الفرع غير موجود' });
      syncCircleClass(mid, baseUrl(req));
      return json(res, 200, { branch: rows[0], join_url: `${baseUrl(req)}/join/${rows[0].join_slug}` });
    }
    if (p === '/api/merchant/branches' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const name = String(b.name || '').trim(); if (!name) return json(res, 400, { error: 'اسم الفرع مطلوب' });
      const existing = await scoped(mid, `branches?merchant_id=eq.${mid}&select=id`);
      const bfeats = await featuresFor(merchant.plan, merchant.id);
      const cap = bfeats.unlimited_branches ? Infinity : (BRANCH_CAP[merchant.plan] ?? 1);
      if ((existing || []).length >= cap) return json(res, 403, { error: `بلغت حد الفروع لباقتك (${cap}). رقِّ إلى باقة سلاسل لفروع غير محدودة` });
      const city = String(b.city || '').trim();
      if (!city) return json(res, 400, { error: 'المدينة مطلوبة' });
      const g = parseGeoBody(b, { required: true }); if (g.error) return json(res, 400, { error: g.error });
      const radius = Number(b.radius_m ?? 120);
      if (!Number.isFinite(radius) || radius < 50 || radius > 300) return json(res, 400, { error: 'نصف القطر بين 50 و300 متر' });
      const row = (await one('branches', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, name, city, radius_m: radius, circle_message: categoryDefaults(merchant.category).circle, ...g.geo } }))[0];
      await one('audit_log', { method: 'POST', body: { actor: 'merchant', action: 'branch_create', entity: 'branches', entity_id: row.id, merchant_id: mid, details: { name, city } } }).catch(() => {});
      syncCircleClass(mid, baseUrl(req));
      return json(res, 201, { branch: row, join_url: `${baseUrl(req)}/join/${row.join_slug}`, cap: cap === Infinity ? null : cap, used: (existing || []).length + 1 });
    }
    if (p === '/api/merchant/program' && method === 'PUT') {
      guardCsrf(req); const b = await readBody(req); const programs = await scoped(mid, `loyalty_programs?merchant_id=eq.${mid}&select=id&order=created_at.asc&limit=1`);
      if (!programs.length) return json(res, 404, { error: 'لا يوجد برنامج' });
      const patch = {}; if (b.name !== undefined) patch.name = String(b.name).trim(); if (b.reward_text !== undefined) patch.reward_text = String(b.reward_text).trim();
      if (b.stamps_required !== undefined) { const n = Number(b.stamps_required); if (n < 3 || n > 20) return json(res, 400, { error: 'عدد الأختام بين 3 و20' }); patch.stamps_required = n; }
      const rows = await scoped(mid, `loyalty_programs?merchant_id=eq.${mid}&id=eq.${programs[0].id}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      return json(res, 200, { program: rows[0] });
    }
    m = p.match(/^\/api\/merchant\/campaigns\/([0-9a-f-]{36})$/);
    if (m && method === 'PUT') {
      guardCsrf(req); await requireFeature(merchant, 'campaigns', 'المناسبات التلقائية متاحة في باقة إبداع فأعلى');
      const b = await readBody(req); const patch = {}; if (b.active !== undefined) patch.active = !!b.active; if (b.message_template !== undefined) patch.message_template = String(b.message_template);
      if (b.channel !== undefined && ['auto', 'whatsapp', 'email'].includes(b.channel)) patch.channel = b.channel;
      if (b.schedule !== undefined && typeof b.schedule === 'object') patch.schedule = b.schedule;
      /* تهيئة هدية الميلاد يتحكم بها التاجر: النوع + الوصف + عدد الأختام + مدة صلاحية القسيمة */
      if (b.gift_type !== undefined) {
        if (!['none', 'stamps', 'dessert', 'service', 'discount', 'custom'].includes(b.gift_type)) return json(res, 400, { error: 'نوع الهدية غير صالح' });
        patch.gift_type = b.gift_type;
      }
      if (b.gift_label !== undefined) patch.gift_label = String(b.gift_label || '').trim().slice(0, 120) || null;
      if (b.gift_stamps !== undefined) { const n = Number(b.gift_stamps); if (!Number.isInteger(n) || n < 1 || n > 10) return json(res, 400, { error: 'عدد أختام الهدية بين 1 و10' }); patch.gift_stamps = n; }
      if (b.gift_valid_days !== undefined) { const n = Number(b.gift_valid_days); if (!Number.isInteger(n) || n < 1 || n > 60) return json(res, 400, { error: 'صلاحية القسيمة بين 1 و60 يومًا' }); patch.gift_valid_days = n; }
      const existing = await scoped(mid, `campaigns?merchant_id=eq.${mid}&id=eq.${m[1]}&select=*`);
      if (!existing.length) return json(res, 404, { error: 'الحملة غير موجودة' });
      const merged = { ...existing[0], ...patch };
      patch.next_run_at = nextRunAt(merged);
      const rows = await scoped(mid, `campaigns?merchant_id=eq.${mid}&id=eq.${m[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      return json(res, 200, { campaign: rows[0], channels: campaignChannelStatus() });
    }
    /* ----- الدفعة 1: لوحة تحويل المارّة (الدائرة الذكية) ----- */
    if (p === '/api/merchant/circle/conversion' && method === 'GET') {
      await requireFeature(merchant, 'circle_notifications', 'الدائرة الذكية متاحة في باقة أثر فأعلى');
      const days = Math.min(Math.max(Number(u.searchParams.get('days') || 30), 7), 90);
      const since = new Date(Date.now() - days * DAY_MS).toISOString();
      const [events, branches] = await Promise.all([
        scoped(mid, `circle_events?merchant_id=eq.${mid}&created_at=gte.${since}&select=event_type,card_id,branch_id,created_at&order=created_at.asc`),
        scoped(mid, `branches?merchant_id=eq.${mid}&select=id,name`)
      ]);
      const ev = events || [];
      const entered = new Set(ev.filter(e => e.event_type === 'enter').map(e => e.card_id));
      const opened = new Set(ev.filter(e => e.event_type === 'open').map(e => e.card_id));
      const stamped = new Set(ev.filter(e => e.event_type === 'stamp_after_open').map(e => e.card_id));
      const funnel = { entered: entered.size, opened: opened.size, stamped: stamped.size };
      const rates = {
        open_rate: funnel.entered ? Math.round(funnel.opened / funnel.entered * 100) : 0,
        stamp_rate: funnel.opened ? Math.round(funnel.stamped / funnel.opened * 100) : 0,
        overall: funnel.entered ? Math.round(funnel.stamped / funnel.entered * 100) : 0
      };
      /* سلسلة أسبوعية (آخر 8 أسابيع) */
      const weeks = [];
      for (let i = 7; i >= 0; i--) {
        const end = new Date(Date.now() - i * 7 * DAY_MS); const start = new Date(end.getTime() - 7 * DAY_MS);
        const inW = ev.filter(e => { const t = new Date(e.created_at); return t >= start && t < end; });
        weeks.push({ week: riyadhDateStr(start), entered: new Set(inW.filter(e => e.event_type === 'enter').map(e => e.card_id)).size, opened: new Set(inW.filter(e => e.event_type === 'open').map(e => e.card_id)).size, stamped: new Set(inW.filter(e => e.event_type === 'stamp_after_open').map(e => e.card_id)).size });
      }
      const bmap = Object.fromEntries((branches || []).map(b => [b.id, b.name]));
      const perBranch = (branches || []).map(b => {
        const be = ev.filter(e => e.branch_id === b.id);
        return { branch_id: b.id, name: b.name, entered: new Set(be.filter(e => e.event_type === 'enter').map(e => e.card_id)).size, opened: new Set(be.filter(e => e.event_type === 'open').map(e => e.card_id)).size, stamped: new Set(be.filter(e => e.event_type === 'stamp_after_open').map(e => e.card_id)).size };
      });
      let recommendation = null;
      if (funnel.entered === 0) recommendation = T(req, 'لا توجد أحداث بعد — فعّل الدائرة وشارك رابط التسجيل الذاتي قرب الفرع.', 'No events yet — enable the circle and share the self sign-up link near the branch.');
      else if (rates.open_rate < 25) recommendation = T(req, 'نسبة الفتح منخفضة — جرّب رسالة دائرة أقصر وأكثر إغراءً.', 'Low open rate — try a shorter, more tempting circle message.');
      else if (rates.stamp_rate < 40) recommendation = T(req, 'يفتحون ولا يختمون — ذكّرهم بالمكافأة عند الكاشير.', 'They open but don’t stamp — remind them of the reward at the counter.');
      else recommendation = T(req, 'تحويل ممتاز — حافظ على الرسالة مرة أسبوعيًا ولا تزد.', 'Excellent conversion — keep the once-a-week message, don’t increase it.');
      return json(res, 200, { days, funnel, rates, weeks, per_branch: perBranch, recommendation, total_events: ev.length, note: T(req, 'الأرقام من أحداث بموافقة العميل فقط. نصف قطر التنبيه تحدده المحفظة (~100م) وليس التطبيق.', 'Numbers come from consented customer events only. The alert radius is set by the wallet (~100m), not the app.') });
    }
    /* ----- الدفعة 1: حالة قنوات الإرسال ----- */
    if (p === '/api/merchant/campaigns/channels' && method === 'GET') {
      return json(res, 200, { channels: campaignChannelStatus() });
    }
    /* ----- الدفعة 1: تشغيل/معاينة حملة يدويًا ----- */
    m = p.match(/^\/api\/merchant\/campaigns\/([0-9a-f-]{36})\/(run|preview)$/);
    if (m && method === 'POST') {
      guardCsrf(req); await requireFeature(merchant, 'campaigns', 'المناسبات التلقائية متاحة في باقة إبداع فأعلى');
      const camps = await scoped(mid, `campaigns?merchant_id=eq.${mid}&id=eq.${m[1]}&select=*`);
      const c = camps && camps[0]; if (!c) return json(res, 404, { error: 'الحملة غير موجودة' });
      const b = await readBody(req).catch(() => ({}));
      const out = await runCampaign(mid, c, { dryRun: m[2] === 'preview', force: !!b.force });
      return json(res, 200, out);
    }
    /* ----- هدايا الميلاد: قائمة + استبدال قسيمة برمزها (يتحكم التاجر بالنوع من الحملة) ----- */
    if (p === '/api/merchant/birthday-gifts' && method === 'GET') {
      const status = u.searchParams.get('status');
      let q = `birthday_gifts?merchant_id=eq.${mid}&select=*&order=issued_at.desc&limit=100`;
      if (status && ['issued', 'applied', 'redeemed'].includes(status)) q += `&status=eq.${status}`;
      const rows = await scoped(mid, q);
      const ids = [...new Set((rows || []).map(r => r.customer_id))];
      const custs = ids.length ? await scoped(mid, `customers?merchant_id=eq.${mid}&id=in.(${ids.join(',')})&select=id,first_name`) : [];
      const cmap = {}; for (const cu of custs || []) cmap[cu.id] = cu.first_name;
      return json(res, 200, { rows: (rows || []).map(r => ({ ...r, customer_name: cmap[r.customer_id] || null })) });
    }
    if (p === '/api/merchant/birthday-gifts/redeem' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const r = await redeemBirthdayGift(mid, b.code, `merchant:${s.sub}`);
      if (r.status === 200) await one('audit_log', { method: 'POST', body: { actor: `merchant:${s.sub}`, action: 'birthday_gift_redeem', entity: 'birthday_gifts', entity_id: r.body.gift.id, merchant_id: mid, details: { code: r.body.gift.code, gift_type: r.body.gift.gift_type } } }).catch(() => {});
      return json(res, r.status, r.body);
    }
    /* ===== الدفعة 3: الذكاء والتكامل (بوابة المتجر) ===== */
    /* --- ربط الكاشير/المتجر --- */
    if (p === '/api/merchant/pos/connections' && method === 'GET') {
      await requireFeature(merchant, 'pos_integrations', 'ربط الكاشير ميزة حصرية — فعّلها من المزود');
      const rows = await scoped(mid, `pos_connections?merchant_id=eq.${mid}&select=*&order=created_at.asc`);
      const list = (rows || []).map(c => ({ ...c, webhook_secret: undefined, webhook_url: `${baseUrl(req)}/api/pos/webhook/${c.provider}/${mid}`, sig_header: (POS_PROVIDERS[c.provider] || {}).sig_header }));
      return json(res, 200, { rows: list, providers: POS_PROVIDERS, channels: campaignChannelStatus() });
    }
    if (p === '/api/merchant/pos/connections' && method === 'POST') {
      guardCsrf(req); await requireFeature(merchant, 'pos_integrations', 'ربط الكاشير ميزة حصرية — فعّلها من المزود');
      const b = await readBody(req);
      const provider = String(b.provider || '');
      if (!POS_PROVIDERS[provider]) return json(res, 400, { error: 'مزوّد غير مدعوم' });
      const secret = posSecret();
      const row = (await one('pos_connections', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, provider, label: String(b.label || POS_PROVIDERS[provider].ar).slice(0, 80), webhook_secret: secret, external_ref: String(b.external_ref || '').slice(0, 120) || null, auto_stamp: b.auto_stamp !== false, min_total: Number(b.min_total || 0), stamps_per_order: Math.min(Math.max(Number(b.stamps_per_order || 1), 1), 5), learn_taste: b.learn_taste !== false, status: 'disconnected' } }))[0];
      await one('audit_log', { method: 'POST', body: { actor: `merchant:${s.sub}`, action: 'pos_connection_create', entity: 'pos_connections', entity_id: row.id, merchant_id: mid, details: { provider } } }).catch(() => {});
      return json(res, 201, { connection: { ...row, webhook_secret: undefined }, webhook_secret: secret, webhook_url: `${baseUrl(req)}/api/pos/webhook/${provider}/${mid}`, sig_header: POS_PROVIDERS[provider].sig_header });
    }
    let pcm = p.match(/^\/api\/merchant\/pos\/connections\/([0-9a-f-]{36})(?:\/(rotate-secret))?$/);
    if (pcm && (method === 'PUT' || method === 'DELETE')) {
      guardCsrf(req); await requireFeature(merchant, 'pos_integrations', 'ربط الكاشير ميزة حصرية');
      if (method === 'DELETE') {
        await scoped(mid, `pos_connections?merchant_id=eq.${mid}&id=eq.${pcm[1]}`, { method: 'DELETE' });
        await one('audit_log', { method: 'POST', body: { actor: `merchant:${s.sub}`, action: 'pos_connection_delete', entity: 'pos_connections', entity_id: pcm[1], merchant_id: mid, details: {} } }).catch(() => {});
        return json(res, 200, { ok: true });
      }
      const b = await readBody(req); const patch = { updated_at: new Date().toISOString() };
      if (b.label !== undefined) patch.label = String(b.label).slice(0, 80);
      if (b.external_ref !== undefined) patch.external_ref = String(b.external_ref || '').slice(0, 120) || null;
      if (b.auto_stamp !== undefined) patch.auto_stamp = !!b.auto_stamp;
      if (b.learn_taste !== undefined) patch.learn_taste = !!b.learn_taste;
      if (b.status !== undefined && ['connected', 'disconnected', 'error'].includes(b.status)) patch.status = b.status;
      if (b.min_total !== undefined) patch.min_total = Math.max(0, Number(b.min_total) || 0);
      if (b.stamps_per_order !== undefined) patch.stamps_per_order = Math.min(Math.max(Number(b.stamps_per_order) || 1, 1), 5);
      const rows = await scoped(mid, `pos_connections?merchant_id=eq.${mid}&id=eq.${pcm[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      if (!rows.length) return json(res, 404, { error: 'الاتصال غير موجود' });
      return json(res, 200, { connection: { ...rows[0], webhook_secret: undefined } });
    }
    if (pcm && pcm[2] === 'rotate-secret' && method === 'POST') {
      guardCsrf(req); await requireFeature(merchant, 'pos_integrations', 'ربط الكاشير ميزة حصرية');
      const secret = posSecret();
      const rows = await scoped(mid, `pos_connections?merchant_id=eq.${mid}&id=eq.${pcm[1]}`, { method: 'PATCH', prefer: 'return=representation', body: { webhook_secret: secret, updated_at: new Date().toISOString() } });
      if (!rows.length) return json(res, 404, { error: 'الاتصال غير موجود' });
      await one('audit_log', { method: 'POST', body: { actor: `merchant:${s.sub}`, action: 'pos_secret_rotate', entity: 'pos_connections', entity_id: pcm[1], merchant_id: mid, details: {} } }).catch(() => {});
      return json(res, 200, { webhook_secret: secret, webhook_url: `${baseUrl(req)}/api/pos/webhook/${rows[0].provider}/${mid}`, sig_header: POS_PROVIDERS[rows[0].provider].sig_header });
    }
    if (p === '/api/merchant/pos/orders' && method === 'GET') {
      await requireFeature(merchant, 'pos_integrations', 'ربط الكاشير ميزة حصرية');
      const rows = await scoped(mid, `pos_orders?merchant_id=eq.${mid}&select=*&order=created_at.desc&limit=50`);
      const list = rows || [];
      const names = await one(`customer_directory?merchant_id=eq.${mid}&select=id,first_name`);
      const nmap = Object.fromEntries((names || []).map(x => [x.id, x.first_name]));
      for (const o of list) o.customer_name = o.customer_id ? (nmap[o.customer_id] || '—') : '—';
      const stats = { total: list.length, stamped: list.filter(x => x.status === 'stamped').length, skipped: list.filter(x => x.status === 'skipped').length };
      return json(res, 200, { rows: list, stats });
    }
    /* اختبار الربط: يحاكي طلبًا حقيقيًا عبر نفس مسار الاستقبال (يختم فعليًا) */
    if (p === '/api/merchant/pos/test' && method === 'POST') {
      guardCsrf(req); await requireFeature(merchant, 'pos_integrations', 'ربط الكاشير ميزة حصرية');
      const b = await readBody(req);
      const conns = await scoped(mid, `pos_connections?merchant_id=eq.${mid}&select=*&order=created_at.asc`);
      const conn = (conns || []).find(c => c.id === b.connection_id) || (conns || [])[0];
      if (!conn) return json(res, 400, { error: 'أنشئ اتصالًا أولًا' });
      const norm = normalizePosOrder(conn.provider, { id: b.external_id || ('test-' + Date.now()), customer: { name: b.name || 'عميل تجريبي', phone: b.phone || null, email: b.email || null }, total: Number(b.total || 25), items: (b.items || [{ name: 'قهوة مختصة', quantity: 1 }]) });
      const out = await ingestPosOrder(mid, conn, norm, { provider: conn.provider });
      return json(res, 200, out);
    }
    /* --- بصمة الذوق: خريطة أصناف المتجر --- */
    if (p === '/api/merchant/taste/map' && method === 'GET') {
      await requireFeature(merchant, 'ai_taste', 'بصمة الذوق ميزة حصرية — فعّلها من المزود');
      const rows = await scoped(mid, `customer_item_counts?merchant_id=eq.${mid}&select=item_name,qty,customer_id&order=qty.desc&limit=500`);
      const byItem = {}; for (const r of rows || []) { byItem[r.item_name] = byItem[r.item_name] || { name: r.item_name, qty: 0, customers: 0 }; byItem[r.item_name].qty += r.qty; byItem[r.item_name].customers++; }
      const top = Object.values(byItem).sort((a, b) => b.qty - a.qty).slice(0, 10);
      const auto = await one(`customers?merchant_id=eq.${mid}&favorite_source=eq.auto&select=id`);
      const manual = await one(`customers?merchant_id=eq.${mid}&favorite_source=eq.manual&favorite_item=not.is.null&select=id`);
      const orders = await one(`pos_orders?merchant_id=eq.${mid}&select=id,status&limit=1000`);
      return json(res, 200, { top_items: top, learned_profiles: (auto || []).length, manual_profiles: (manual || []).length, orders: (orders || []).length, orders_stamped: (orders || []).filter(o => o.status === 'stamped').length });
    }
    /* --- التقارير الأسبوعية --- */
    if (p === '/api/merchant/reports' && method === 'GET') {
      await requireFeature(merchant, 'weekly_reports', 'التقارير الأسبوعية ميزة حصرية — فعّلها من المزود');
      const rows = await scoped(mid, `merchant_reports?merchant_id=eq.${mid}&select=*&order=week_start.desc&limit=20`);
      const dest = await reportDestinations(merchant);
      return json(res, 200, { rows: rows || [], settings: { enabled: merchant.weekly_report_enabled !== false, channel: merchant.weekly_report_channel || 'auto', to: merchant.weekly_report_to || null }, destinations: { email: dest.email, phone: dest.phone }, channels: campaignChannelStatus(), week: reportWeekRange() });
    }
    if (p === '/api/merchant/reports/settings' && method === 'PUT') {
      guardCsrf(req); await requireFeature(merchant, 'weekly_reports', 'التقارير الأسبوعية ميزة حصرية');
      const b = await readBody(req); const patch = {};
      if (b.enabled !== undefined) patch.weekly_report_enabled = !!b.enabled;
      if (b.channel !== undefined) { if (!['auto', 'email', 'whatsapp', 'off'].includes(b.channel)) return json(res, 400, { error: 'قناة غير صالحة' }); patch.weekly_report_channel = b.channel; }
      if (b.to !== undefined) patch.weekly_report_to = b.to ? normEmail(b.to) : null;
      const rows = await one(`merchants?id=eq.${mid}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      return json(res, 200, { settings: { enabled: rows[0].weekly_report_enabled !== false, channel: rows[0].weekly_report_channel || 'auto', to: rows[0].weekly_report_to || null } });
    }
    if (p === '/api/merchant/reports/preview' && method === 'GET') {
      await requireFeature(merchant, 'weekly_reports', 'التقارير الأسبوعية ميزة حصرية');
      const payload = await buildWeeklyReport(mid);
      return json(res, 200, { report: payload, html: renderReportHtml(payload), text: renderReportText(payload) });
    }
    if (p === '/api/merchant/reports/send' && method === 'POST') {
      guardCsrf(req); await requireFeature(merchant, 'weekly_reports', 'التقارير الأسبوعية ميزة حصرية');
      const b = await readBody(req).catch(() => ({}));
      const payload = await buildWeeklyReport(mid);
      const out = await sendWeeklyReport(merchant, payload, { force: true, channel: b.channel || null });
      return json(res, 200, { ...out, report_payload: payload });
    }
    /* ===== الدفعة 2: النمو الفيروسي (بوابة المتجر) — كلها محكومة بالميزات ===== */
    /* --- إهداء ختم: لوحة --- */
    if (p === '/api/merchant/gifts' && method === 'GET') {
      await requireFeature(merchant, 'gift_stamps', 'إهداء الأختام ميزة حصرية — فعّلها من المزود');
      const rows = await scoped(mid, `gift_stamps?merchant_id=eq.${mid}&select=*&order=created_at.desc&limit=100`);
      const list = rows || [];
      const names = await one(`customer_directory?merchant_id=eq.${mid}&select=id,first_name`);
      const nmap = Object.fromEntries((names || []).map(x => [x.id, x.first_name]));
      for (const g of list) { g.from_name = nmap[g.from_customer_id] || '—'; g.accepted_name = g.accepted_by ? (nmap[g.accepted_by] || '—') : null; }
      const stats = { total: list.length, pending: list.filter(x => x.status === 'pending').length, accepted: list.filter(x => x.status === 'accepted').length, accept_rate: list.length ? Math.round(list.filter(x => x.status === 'accepted').length / list.length * 100) : 0 };
      return json(res, 200, { rows: list, stats });
    }
    /* --- التحديات الجماعية --- */
    if (p === '/api/merchant/challenges' && method === 'GET') {
      await requireFeature(merchant, 'group_challenges', 'التحديات الجماعية ميزة حصرية — فعّلها من المزود');
      const rows = await scoped(mid, `challenges?merchant_id=eq.${mid}&select=*&order=created_at.desc`);
      const out = [];
      for (const ch of rows || []) { const pr = await challengeProgress(mid, ch); out.push({ ...ch, progress: pr.total, members: pr.members }); }
      return json(res, 200, { rows: out });
    }
    if (p === '/api/merchant/challenges' && method === 'POST') {
      guardCsrf(req); await requireFeature(merchant, 'group_challenges', 'التحديات الجماعية ميزة حصرية — فعّلها من المزود');
      const b = await readBody(req);
      const name = String(b.name || '').trim(); if (name.length < 3) return json(res, 400, { error: 'اسم التحدّي مطلوب (3 أحرف على الأقل)' });
      const goal = Number(b.goal); if (!Number.isFinite(goal) || goal < 10 || goal > 1000) return json(res, 400, { error: 'الهدف بين 10 و1000 ختم' });
      const days = Math.min(Math.max(Number(b.days || 30), 7), 90);
      const row = (await one('challenges', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, name, goal: Math.round(goal), reward_text: String(b.reward_text || '').slice(0, 200), ends_at: new Date(Date.now() + days * DAY_MS).toISOString() } }))[0];
      return json(res, 201, { challenge: row });
    }
    let chm = p.match(/^\/api\/merchant\/challenges\/([0-9a-f-]{36})(?:\/(cancel))?$/);
    if (chm && method === 'GET') {
      await requireFeature(merchant, 'group_challenges', 'التحديات الجماعية ميزة حصرية');
      const chs = await scoped(mid, `challenges?merchant_id=eq.${mid}&id=eq.${chm[1]}&select=*`); const ch = chs && chs[0];
      if (!ch) return json(res, 404, { error: 'التحدّي غير موجود' });
      const pr = await challengeProgress(mid, ch);
      const names = await one(`customer_directory?merchant_id=eq.${mid}&select=id,first_name`);
      const nmap = Object.fromEntries((names || []).map(x => [x.id, x.first_name]));
      const leaderboard = pr.per_member.map((x, i) => ({ rank: i + 1, customer_id: x.customer_id, name: nmap[x.customer_id] || '—', stamps: x.stamps }));
      return json(res, 200, { challenge: ch, progress: pr.total, members: pr.members, leaderboard });
    }
    if (chm && chm[2] === 'cancel' && method === 'POST') {
      guardCsrf(req); await requireFeature(merchant, 'group_challenges', 'التحديات الجماعية ميزة حصرية');
      const rows = await scoped(mid, `challenges?merchant_id=eq.${mid}&id=eq.${chm[1]}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'cancelled' } });
      if (!rows.length) return json(res, 404, { error: 'التحدّي غير موجود' });
      return json(res, 200, { challenge: rows[0] });
    }
    /* --- الإحالة الثنائية --- */
    if (p === '/api/merchant/referrals' && method === 'GET') {
      await requireFeature(merchant, 'referrals', 'الإحالة الثنائية ميزة حصرية — فعّلها من المزود');
      const rows = await scoped(mid, `referrals?merchant_id=eq.${mid}&select=*&order=created_at.desc&limit=200`);
      const list = rows || [];
      const names = await one(`customer_directory?merchant_id=eq.${mid}&select=id,first_name`);
      const nmap = Object.fromEntries((names || []).map(x => [x.id, x.first_name]));
      for (const x of list) { x.referrer_name = nmap[x.referrer_customer_id] || '—'; x.referee_name = x.referee_customer_id ? (nmap[x.referee_customer_id] || '—') : null; }
      const stats = { total: list.length, joined: list.filter(x => ['joined','visited','rewarded'].includes(x.status)).length, visited: list.filter(x => ['visited','rewarded'].includes(x.status)).length, rewarded: list.filter(x => x.status === 'rewarded').length };
      return json(res, 200, { rows: list, stats, settings: { referrer_reward: 2, referee_reward: 1 } });
    }
    /* --- سوق المكافآت: الكتالوج --- */
    if (p === '/api/merchant/rewards' && method === 'GET') {
      await requireFeature(merchant, 'rewards_market', 'سوق المكافآت ميزة حصرية — فعّلها من المزود');
      const rows = await scoped(mid, `reward_items?merchant_id=eq.${mid}&select=*&order=sort.asc,created_at.asc`);
      return json(res, 200, { rows: rows || [] });
    }
    if (p === '/api/merchant/rewards' && method === 'POST') {
      guardCsrf(req); await requireFeature(merchant, 'rewards_market', 'سوق المكافآت ميزة حصرية — فعّلها من المزود');
      const b = await readBody(req);
      const name = String(b.name || '').trim(); if (!name) return json(res, 400, { error: 'اسم المكافأة مطلوب' });
      const cost = Number(b.cost); if (!Number.isFinite(cost) || cost < 1 || cost > 200) return json(res, 400, { error: 'التكلفة بين 1 و200 ختم' });
      const row = (await one('reward_items', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, name, description: String(b.description || '').slice(0, 300), icon: String(b.icon || '🎁').slice(0, 8), category: String(b.category || 'drinks').slice(0, 30), cost: Math.round(cost), daily_limit: b.daily_limit ? Math.round(Number(b.daily_limit)) : null, active: b.active !== false, sort: Number(b.sort || 0) } }))[0];
      return json(res, 201, { reward: row });
    }
    let rwm = p.match(/^\/api\/merchant\/rewards\/([0-9a-f-]{36})$/);
    if (rwm && (method === 'PUT' || method === 'DELETE')) {
      guardCsrf(req); await requireFeature(merchant, 'rewards_market', 'سوق المكافآت ميزة حصرية');
      if (method === 'DELETE') { await scoped(mid, `reward_items?merchant_id=eq.${mid}&id=eq.${rwm[1]}`, { method: 'DELETE' }); return json(res, 200, { ok: true }); }
      const b = await readBody(req); const patch = {};
      for (const k of ['name', 'description', 'icon', 'category']) if (b[k] !== undefined) patch[k] = String(b[k]).slice(0, 300);
      if (b.cost !== undefined) { const c = Number(b.cost); if (!Number.isFinite(c) || c < 1 || c > 200) return json(res, 400, { error: 'التكلفة بين 1 و200' }); patch.cost = Math.round(c); }
      if (b.active !== undefined) patch.active = !!b.active;
      if (b.daily_limit !== undefined) patch.daily_limit = b.daily_limit ? Math.round(Number(b.daily_limit)) : null;
      if (b.sort !== undefined) patch.sort = Number(b.sort);
      const rows = await scoped(mid, `reward_items?merchant_id=eq.${mid}&id=eq.${rwm[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      if (!rows.length) return json(res, 404, { error: 'المكافأة غير موجودة' });
      return json(res, 200, { reward: rows[0] });
    }
    if (p === '/api/merchant/rewards/redemptions' && method === 'GET') {
      await requireFeature(merchant, 'rewards_market', 'سوق المكافآت ميزة حصرية');
      const rows = await scoped(mid, `reward_redemptions?merchant_id=eq.${mid}&select=*&order=created_at.desc&limit=100`);
      const list = rows || [];
      const names = await one(`customer_directory?merchant_id=eq.${mid}&select=id,first_name`);
      const nmap = Object.fromEntries((names || []).map(x => [x.id, x.first_name]));
      const items = await one(`reward_items?merchant_id=eq.${mid}&select=id,name,icon`);
      const imap = Object.fromEntries((items || []).map(x => [x.id, x]));
      for (const x of list) { x.customer_name = nmap[x.customer_id] || '—'; const it = imap[x.reward_item_id]; x.reward_name = it ? it.name : '—'; x.reward_icon = it ? it.icon : '🎁'; }
      return json(res, 200, { rows: list });
    }
    let rrf = p.match(/^\/api\/merchant\/rewards\/redemptions\/([0-9a-f-]{36})\/fulfill$/);
    if (rrf && method === 'POST') {
      guardCsrf(req); await requireFeature(merchant, 'rewards_market', 'سوق المكافآت ميزة حصرية');
      const rows = await scoped(mid, `reward_redemptions?merchant_id=eq.${mid}&id=eq.${rrf[1]}&status=eq.pending`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'fulfilled', fulfilled_at: new Date().toISOString() } });
      if (!rows.length) return json(res, 404, { error: 'الاستبدال غير موجود أو مُنفّذ' });
      return json(res, 200, { redemption: rows[0] });
    }
    /* ----- فريق المتجر (الكاشير/الموظفون) — ميزة team_roles (باقة سلاسل) ----- */
    /* ----- v49: عروض التاجر (إدارة داخلية) + فئة النشاط ----- */
    if (p === '/api/merchant/offers' && method === 'GET') {
      const rows = await scoped(mid, `merchant_offers?merchant_id=eq.${mid}&select=*&order=created_at.desc`);
      const today = riyadhDateStr();
      const dec = (rows || []).map(r => decorateOffer(r, today));
      return json(res, 200, { rows: dec, stats: offerStats(dec), category: merchant.category || null, category_label: merchant.category_label || null, cap: OFFER_CAP });
    }
    if (p === '/api/merchant/offers' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      if (await countOffers(mid) >= OFFER_CAP) return json(res, 403, { error: `بلغت حد العروض (${OFFER_CAP}) — احذف عروضًا قديمة أولًا` });
      const f = buildOfferFields(b, null); if (f.error) return json(res, 400, { error: f.error });
      const rb = await resolveOfferBranch(mid, b.branch_id); if (rb.error) return json(res, 400, { error: rb.error });
      const row = (await one('merchant_offers', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, ...f.fields, branch_id: rb.value } }))[0];
      await one('audit_log', { method: 'POST', body: { actor: `merchant:${s.sub}`, action: 'offer_create', entity: 'merchant_offers', entity_id: row.id, merchant_id: mid, details: { type: row.type, title: row.title } } }).catch(() => {});
      return json(res, 201, { offer: decorateOffer(row, riyadhDateStr()) });
    }
    m = p.match(/^\/api\/merchant\/offers\/([0-9a-f-]{36})$/);
    if (m && (method === 'PATCH' || method === 'DELETE')) {
      guardCsrf(req);
      const existing = await scoped(mid, `merchant_offers?merchant_id=eq.${mid}&id=eq.${m[1]}&select=*`);
      if (!existing.length) return json(res, 404, { error: 'العرض غير موجود' });
      if (method === 'DELETE') {
        await scoped(mid, `merchant_offers?merchant_id=eq.${mid}&id=eq.${m[1]}`, { method: 'DELETE' });
        await one('audit_log', { method: 'POST', body: { actor: `merchant:${s.sub}`, action: 'offer_delete', entity: 'merchant_offers', entity_id: m[1], merchant_id: mid, details: { title: existing[0].title } } }).catch(() => {});
        return json(res, 200, { ok: true });
      }
      const b = await readBody(req);
      const f = buildOfferFields(b, existing[0]); if (f.error) return json(res, 400, { error: f.error });
      const branchPatch = {};
      if (b.branch_id !== undefined) { const rb = await resolveOfferBranch(mid, b.branch_id); if (rb.error) return json(res, 400, { error: rb.error }); branchPatch.branch_id = rb.value; }
      const rows = await scoped(mid, `merchant_offers?merchant_id=eq.${mid}&id=eq.${m[1]}`, { method: 'PATCH', prefer: 'return=representation', body: { ...f.fields, ...branchPatch, updated_at: new Date().toISOString() } });
      await one('audit_log', { method: 'POST', body: { actor: `merchant:${s.sub}`, action: 'offer_update', entity: 'merchant_offers', entity_id: m[1], merchant_id: mid, details: { fields: Object.keys(f.fields) } } }).catch(() => {});
      return json(res, 200, { offer: decorateOffer(rows[0], riyadhDateStr()) });
    }
    if (p === '/api/merchant/category' && method === 'PUT') {
      guardCsrf(req); const b = await readBody(req);
      const c = parseCategoryBody(b); if (c.error) return json(res, 400, { error: c.error });
      const rows = await scoped(mid, `merchants?id=eq.${mid}`, { method: 'PATCH', prefer: 'return=representation', body: { category: c.category, category_label: c.category_label, updated_at: new Date().toISOString() } });
      await one('audit_log', { method: 'POST', body: { actor: `merchant:${s.sub}`, action: 'merchant_category_set', entity: 'merchants', entity_id: mid, merchant_id: mid, details: { category: c.category, category_label: c.category_label } } }).catch(() => {});
      return json(res, 200, { merchant: publicMerchant(rows[0]) });
    }
    if (p.startsWith('/api/merchant/team')) await requireFeature(merchant, 'team_roles', 'أدوار الفريق متاحة في باقة سلاسل — تواصل مع مزود الخدمة للترقية');
    if (p === '/api/merchant/team' && method === 'GET') {
      const rows = await one(`portal_accounts?merchant_id=eq.${mid}&role=eq.staff&select=id,label,active,last_login_at,created_at&order=created_at.asc`);
      return json(res, 200, { rows: rows || [] });
    }
    if (p === '/api/merchant/team' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const label = String(b.label || '').trim();
      if (!label) return json(res, 400, { error: 'اسم الموظف مطلوب' });
      const code = 'basma-staff-' + crypto.randomBytes(16).toString('base64url');
      const acc = (await one('portal_accounts', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, role: 'staff', label: label.slice(0, 80), access_code_hash: keyHash(code), hint_label: label.slice(0, 80) } }))[0];
      await one('audit_log', { method: 'POST', body: { actor: 'merchant', action: 'staff_create', entity: 'portal_accounts', entity_id: acc.id, merchant_id: mid, details: { label } } }).catch(() => {});
      return json(res, 201, { staff: { id: acc.id, label: acc.label, active: acc.active, created_at: acc.created_at }, access_code: code, login_url: `${baseUrl(req)}/staff-login.html` });
    }
    m = p.match(/^\/api\/merchant\/team\/([0-9a-f-]{36})$/);
    if (m && method === 'PATCH') {
      guardCsrf(req); const b = await readBody(req); const patch = {};
      if (b.label !== undefined) { const l = String(b.label).trim(); if (!l) return json(res, 400, { error: 'اسم الموظف مطلوب' }); patch.label = l.slice(0, 80); }
      if (b.active !== undefined) patch.active = !!b.active;
      const accs = await one(`portal_accounts?merchant_id=eq.${mid}&role=eq.staff&id=eq.${m[1]}&select=id,session_version`);
      if (!accs.length) return json(res, 404, { error: 'الموظف غير موجود' });
      if (patch.active === false) patch.session_version = (accs[0].session_version || 0) + 1; /* تعطيل = إبطال فوري للجلسات */
      const rows = await one(`portal_accounts?merchant_id=eq.${mid}&role=eq.staff&id=eq.${m[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      accountCache.delete(m[1]);
      return json(res, 200, { staff: { id: rows[0].id, label: rows[0].label, active: rows[0].active } });
    }
    m = p.match(/^\/api\/merchant\/team\/([0-9a-f-]{36})\/access-code$/);
    if (m && method === 'POST') {
      guardCsrf(req);
      const accs = await one(`portal_accounts?merchant_id=eq.${mid}&role=eq.staff&id=eq.${m[1]}&select=id,session_version`);
      if (!accs.length) return json(res, 404, { error: 'الموظف غير موجود' });
      const code = 'basma-staff-' + crypto.randomBytes(16).toString('base64url');
      await sb(`portal_accounts?id=eq.${accs[0].id}`, { method: 'PATCH', body: { access_code_hash: keyHash(code), active: true, session_version: (accs[0].session_version || 0) + 1 } });
      accountCache.delete(m[1]);
      await one('audit_log', { method: 'POST', body: { actor: 'merchant', action: 'staff_code_reissue', entity: 'portal_accounts', entity_id: m[1], merchant_id: mid, details: {} } }).catch(() => {});
      return json(res, 200, { access_code: code });
    }
    /* ----- مفاتيح API + تكامل POS — ميزة api_access (باقة سلاسل) ----- */
    if (p.startsWith('/api/merchant/api-keys')) await requireFeature(merchant, 'api_access', 'مفاتيح API متاحة في باقة سلاسل — تواصل مع مزود الخدمة للترقية');
    if (p === '/api/merchant/api-keys' && method === 'GET') {
      const rows = await scoped(mid, `merchant_api_keys?merchant_id=eq.${mid}&select=id,label,key_prefix,active,created_at,last_used_at&order=created_at.asc`);
      return json(res, 200, { rows: rows || [], pos_base: `${baseUrl(req)}/api/pos` });
    }
    if (p === '/api/merchant/api-keys' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const label = String(b.label || '').trim();
      if (!label) return json(res, 400, { error: 'اسم المفتاح مطلوب (مثال: كاشير الفرع الرئيسي)' });
      const existing = await scoped(mid, `merchant_api_keys?merchant_id=eq.${mid}&select=id`);
      if ((existing || []).length >= 10) return json(res, 403, { error: 'الحد الأقصى 10 مفاتيح لكل متجر — احذف مفتاحًا قديمًا أولًا' });
      const code = 'basma-api-' + crypto.randomBytes(24).toString('base64url');
      const row = (await one('merchant_api_keys', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, label: label.slice(0, 80), key_hash: keyHash(code), key_prefix: code.slice(0, 12) } }))[0];
      await one('audit_log', { method: 'POST', body: { actor: 'merchant', action: 'api_key_create', entity: 'merchant_api_keys', entity_id: row.id, merchant_id: mid, details: { label, key_prefix: row.key_prefix } } }).catch(() => {});
      return json(res, 201, { key: { id: row.id, label: row.label, key_prefix: row.key_prefix, active: row.active, created_at: row.created_at }, api_key: code });
    }
    m = p.match(/^\/api\/merchant\/api-keys\/([0-9a-f-]{36})$/);
    if (m && method === 'PATCH') {
      guardCsrf(req); const b = await readBody(req); const patch = {};
      if (b.label !== undefined) { const l = String(b.label).trim(); if (!l) return json(res, 400, { error: 'اسم المفتاح مطلوب' }); patch.label = l.slice(0, 80); }
      if (b.active !== undefined) patch.active = !!b.active;
      const rows = await scoped(mid, `merchant_api_keys?merchant_id=eq.${mid}&id=eq.${m[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      if (!rows.length) return json(res, 404, { error: 'المفتاح غير موجود' });
      await one('audit_log', { method: 'POST', body: { actor: 'merchant', action: patch.active === false ? 'api_key_revoke' : 'api_key_update', entity: 'merchant_api_keys', entity_id: m[1], merchant_id: mid, details: { active: rows[0].active } } }).catch(() => {});
      return json(res, 200, { key: { id: rows[0].id, label: rows[0].label, active: rows[0].active } });
    }
    if (m && method === 'DELETE') {
      guardCsrf(req);
      const rows = await scoped(mid, `merchant_api_keys?merchant_id=eq.${mid}&id=eq.${m[1]}&select=id`);
      if (!rows.length) return json(res, 404, { error: 'المفتاح غير موجود' });
      await scopedSb(mid, `merchant_api_keys?merchant_id=eq.${mid}&id=eq.${m[1]}`, { method: 'DELETE' });
      await one('audit_log', { method: 'POST', body: { actor: 'merchant', action: 'api_key_delete', entity: 'merchant_api_keys', entity_id: m[1], merchant_id: mid, details: {} } }).catch(() => {});
      return json(res, 200, { ok: true });
    }
    /* ----- Task-46: تذاكر الدعم الفني (بوابة المتجر) ----- */
    if (p === '/api/merchant/tickets' && method === 'GET') {
      const rows = await one(`support_tickets?merchant_id=eq.${mid}&select=*&order=last_message_at.desc&limit=100`);
      const stats = { total: rows.length, open: rows.filter(r => r.status === 'open' || r.status === 'in_progress').length, resolved: rows.filter(r => r.status === 'resolved' || r.status === 'closed').length };
      return json(res, 200, { rows, stats });
    }
    if (p === '/api/merchant/tickets' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const subject = String(b.subject || '').trim().slice(0, 160); const body = String(b.body || '').trim().slice(0, 4000);
      const category = ['billing','technical','account','feature','other'].includes(b.category) ? b.category : 'technical';
      const priority = ['low','normal','high','urgent'].includes(b.priority) ? b.priority : 'normal';
      if (subject.length < 5 || body.length < 10) return json(res, 400, { error: 'أدخل عنوانًا واضحًا ووصفًا لا يقل عن 10 أحرف' });
      const ticket = (await one('support_tickets', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, created_by: s.sub, subject, category, priority } }))[0];
      await one('ticket_messages', { method: 'POST', body: { ticket_id: ticket.id, author_role: 'merchant', author_id: s.sub, author_label: s.label || merchant.name, body } });
      await one('audit_log', { method: 'POST', body: { actor: `merchant:${s.sub}`, action: 'ticket.create', entity: 'support_tickets', entity_id: ticket.id, merchant_id: mid, details: { ref: ticket.ref, category, priority } } }).catch(() => {});
      return json(res, 201, { ticket });
    }
    let mt = p.match(/^\/api\/merchant\/tickets\/([0-9a-f-]{36})$/);
    if (mt && method === 'GET') {
      const rows = await one(`support_tickets?id=eq.${mt[1]}&merchant_id=eq.${mid}&select=*`); const ticket = rows && rows[0];
      if (!ticket) return json(res, 404, { error: 'التذكرة غير موجودة' });
      const messages = await one(`ticket_messages?ticket_id=eq.${ticket.id}&select=*&order=created_at.asc`);
      return json(res, 200, { ticket, messages });
    }
    if (mt && method === 'PATCH') {
      guardCsrf(req); const b = await readBody(req);
      const rows = await one(`support_tickets?id=eq.${mt[1]}&merchant_id=eq.${mid}&select=*`); const ticket = rows && rows[0];
      if (!ticket) return json(res, 404, { error: 'التذكرة غير موجودة' });
      const status = b.status === 'closed' ? 'closed' : (b.status === 'open' ? 'open' : null);
      if (!status) return json(res, 400, { error: 'حالة غير صالحة' });
      const upd = (await one(`support_tickets?id=eq.${ticket.id}`, { method: 'PATCH', prefer: 'return=representation', body: ticketStatusPatch(status) }))[0];
      await one('audit_log', { method: 'POST', body: { actor: `merchant:${s.sub}`, action: 'ticket.status', entity: 'support_tickets', entity_id: ticket.id, merchant_id: mid, details: { status } } }).catch(() => {});
      return json(res, 200, { ticket: upd });
    }
    mt = p.match(/^\/api\/merchant\/tickets\/([0-9a-f-]{36})\/messages$/);
    if (mt && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const body = String(b.body || '').trim().slice(0, 4000);
      if (body.length < 2) return json(res, 400, { error: 'اكتب ردًا أولًا' });
      const rows = await one(`support_tickets?id=eq.${mt[1]}&merchant_id=eq.${mid}&select=*`); const ticket = rows && rows[0];
      if (!ticket) return json(res, 404, { error: 'التذكرة غير موجودة' });
      const msg = (await one('ticket_messages', { method: 'POST', prefer: 'return=representation', body: { ticket_id: ticket.id, author_role: 'merchant', author_id: s.sub, author_label: s.label || merchant.name, body } }))[0];
      const patch = { last_message_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      if (ticket.status === 'resolved' || ticket.status === 'closed') { patch.status = 'open'; patch.resolved_at = null; }
      await one(`support_tickets?id=eq.${ticket.id}`, { method: 'PATCH', body: patch });
      await one('audit_log', { method: 'POST', body: { actor: `merchant:${s.sub}`, action: 'ticket.reply', entity: 'support_tickets', entity_id: ticket.id, merchant_id: mid, details: {} } }).catch(() => {});
      return json(res, 201, { message: msg });
    }

    /* ── v82: الطابور الحي — إدارة من حساب التاجر ── */
    if (p.startsWith('/api/merchant/queue')) {
      await requireFeature(merchant, 'live_queue', 'الطابور الحي غير متاح في باقتك الحالية — رقِّ باقتك أو تواصل مع المزود');
      if (p === '/api/merchant/queue/settings' && method === 'GET') return lqSettingsGet(res, merchant);
      if (p === '/api/merchant/queue/settings' && method === 'PUT') {
        guardCsrf(req); const b = await readBody(req);
        return lqSettingsPut(req, res, { mid, actor: `merchant:${s.sub}`, merchant, body: b });
      }
      if (p === '/api/merchant/queue' && method === 'GET') return lqList(res, { mid, u });
      if (p === '/api/merchant/queue/customer' && method === 'GET') return lqLookupPhone(req, res, { mid, u });
      if (p === '/api/merchant/queue/orders' && method === 'POST') {
        guardCsrf(req); const b = await readBody(req);
        return lqCreate(req, res, { mid, actor: `merchant:${s.sub}`, body: b });
      }
      const ql = p.match(/^\/api\/merchant\/queue\/orders\/([0-9a-f-]{36})\/loyalty$/);
      if (ql && method === 'POST') {
        guardCsrf(req);
        return lqManualStamp(res, { mid, actor: `merchant:${s.sub}`, id: ql[1] });
      }
      const qm = p.match(/^\/api\/merchant\/queue\/orders\/([0-9a-f-]{36})\/(status|reissue|notify)$/);
      if (qm && method === 'POST') {
        guardCsrf(req); const b = await readBody(req);
        if (qm[2] === 'reissue') return lqReissue(req, res, { mid, actor: `merchant:${s.sub}`, id: qm[1] });
        if (qm[2] === 'notify') return lqRenotify(req, res, { mid, actor: `merchant:${s.sub}`, id: qm[1] });
        return lqSetStatus(req, res, { mid, actor: `merchant:${s.sub}`, id: qm[1], to: String(b.status || ''), reason: b.reason });
      }
      return json(res, 404, { error: 'not_found' });
    }
    return json(res, 404, { error: 'not_found' });
  }

  /* ----- Provider ----- */
  if (p.startsWith('/api/provider/')) {
    const ps = await requireRole(req, 'provider');

  /* ═══════════════════════════════════════════════════════════════════════
     v80 · مسارات الأتمتة — تُدرَج داخل كتلة /api/provider/ بعد requireRole
     ═══════════════════════════════════════════════════════════════════════ */
  /* تعريف pv قبل أي استخدام: كان التصريح لاحقًا في الكتلة، واستخدامه هنا (B9)
     يقع في منطقة الموت المؤقتة ⇒ ReferenceError ⇒ 500 لكل مسارات المزوّد. */
  let pv;

  /* A2 · درجة تفعيل كل تاجر */
  if (p === '/api/provider/activation' && method === 'GET') {
    const rows = await activationStages();
    const filter = u.searchParams.get('filter') || 'all';
    const filtered = filter === 'help' ? rows.filter(r => r.needs_help)
      : filter === 'stuck' ? rows.filter(r => r.score < 100)
      : rows;
    return json(res, 200, {
      rows: filtered,
      summary: {
        total: rows.length,
        avg: rows.length ? Math.round(rows.reduce((a, r) => a + r.score, 0) / rows.length) : 0,
        needs_help: rows.filter(r => r.needs_help).length,
        high_risk: rows.filter(r => r.risk === 'high').length,
        avg_hours_to_first_stamp: (() => { const v = rows.map(r => r.hours_to_first_stamp).filter(x => x != null); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; })(),
      }
    });
  }

  /* A3 · التقرير اليومي */
  if (p === '/api/provider/daily-report' && method === 'GET') {
    const day = u.searchParams.get('day') || ryadhDay();
    const saved = await one(`daily_reports?day=eq.${day}&select=*`).catch(() => []);
    if (saved && saved.length) return json(res, 200, { report: saved[0].payload, cached: true });
    const report = await buildDailyReport();
    return json(res, 200, { report, cached: false });
  }

  /* A4 · مطابقة التحويل */
  if (p === '/api/provider/transfers/match' && method === 'POST') {
    guardCsrf(req); const b = await readBody(req);
    const out = await matchTransfer(b);
    if (out.error) return json(res, 400, { error: out.error });
    return json(res, 200, out);
  }
  if (p === '/api/provider/transfers/confirm' && method === 'POST') {
    guardCsrf(req); const b = await readBody(req);
    const prId = String(b.payment_request_id || '');
    const found = await one(`payment_requests?id=eq.${prId}&select=*`);
    if (!found || !found.length) return json(res, 404, { error: 'طلب الدفع غير موجود' });
    const pr = found[0];
    if (pr.status === 'confirmed') return json(res, 409, { error: 'هذا الطلب مؤكد مسبقًا' });
    if (pr.status !== 'pending') return json(res, 400, { error: 'الطلب مُعالج مسبقًا' });
    const note = String(b.note || 'مطابقة تحويل بنكي — تأكيد المزوّد').slice(0, 400);
    let invoice_no, upd;
    for (let attempt = 0; attempt < 6; attempt++) {
      invoice_no = 'INV-' + new Date().getFullYear() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      try {
        upd = (await one(`payment_requests?id=eq.${pr.id}`, {
          method: 'PATCH', prefer: 'return=representation', body: {
            status: 'confirmed', invoice_no, reviewed_at: new Date().toISOString(), provider_note: note,
            transfer_ref: b.transfer_ref ? String(b.transfer_ref).slice(0, 80) : pr.transfer_ref,
            payer_name: b.payer ? String(b.payer).slice(0, 120) : pr.payer_name,
          }
        }))[0];
        break;
      } catch (e) { if (e.details && e.details.code === '23505' && attempt < 5) continue; throw e; }
    }
    let activated = null;
    if (pr.merchant_id) {
      const beforeRows = await one(`merchants?id=eq.${pr.merchant_id}&select=id,status,subscription_ends_at`); const before = beforeRows && beforeRows[0];
      const nowISO = new Date().toISOString();
      const mrows = await one(`merchants?id=eq.${pr.merchant_id}`, { method: 'PATCH', prefer: 'return=representation', body: subscriptionPatchForPayment(pr, nowISO) });
      activated = mrows[0] || null;
      const evType = before && before.status === 'active' && before.subscription_ends_at && new Date(before.subscription_ends_at) > new Date(nowISO) ? 'renewed' : 'activated';
      await logAccountEvent(pr.merchant_id, evType, `provider:${ps.sub}`, pr.id, { ref: pr.ref, invoice_no, plan: pr.plan, cycle: pr.billing_cycle, amount: pr.amount, via: 'transfer_match' }).catch(() => {});
    }
    if (pr.discount_code) { await one('rpc/fn_use_discount', { method: 'POST', body: { p_code: pr.discount_code } }).catch(() => {}); }
    await providerAlert('payment_confirmed', `دفعة مؤكدة — ${pr.business_name || 'تاجر'}`, `فاتورة ${invoice_no} · ${Number(pr.amount || 0).toLocaleString('en-US')} ر.س · طابقت تحويلًا بنكيًا.`, { merchant_id: pr.merchant_id, amount: pr.amount, meta: { invoice_no, via: 'transfer_match' } }).catch(() => {});
    await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'transfer.confirm', entity: 'payment_requests', entity_id: pr.id, merchant_id: pr.merchant_id || null, details: { ref: pr.ref, invoice_no, amount: pr.amount } } }).catch(() => {});
    return json(res, 200, { ok: true, ref: pr.ref, invoice_no, activated: !!activated });
  }

  /* A12 · عرض نتائج الفحص الذاتي */
  if (p === '/api/provider/selfcheck' && method === 'GET') {
    const day = u.searchParams.get('day') || ryadhDay();
    const rows = (await one(`self_checks?day=eq.${day}&select=*&order=name.asc`).catch(() => [])) || [];
    return json(res, 200, { day, rows, failed: rows.filter(r => !r.ok).length, total: rows.length });
  }
  if (p === '/api/provider/selfcheck/run' && method === 'POST') {
    guardCsrf(req);
    const out = await runSelfChecks();
    return json(res, 200, out);
  }

  /* B10 · تصنيف التذاكر والقوالب */
  if (p === '/api/provider/tickets/classify' && method === 'POST') {
    guardCsrf(req);
    const out = await classifyOpenTickets();
    return json(res, 200, out);
  }
  if (p === '/api/provider/ticket-templates' && method === 'GET') {
    const rows = (await one('ticket_templates?select=*&order.category.asc').catch(() => [])) || [];
    return json(res, 200, { rows });
  }

  /* B9 · ملصق QR — يعيد SVG جاهزًا للطباعة (A6) بشعار العلامة ورابط الفرع */
  pv = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/qr-poster$/);
  if (pv && method === 'GET') {
    const m = await merchantOr404(pv[1]);
    const br = (await one(`branches?merchant_id=eq.${pv[1]}&select=id,name,join_slug,city&order=created_at.asc&limit=1`)) || [];
    if (!br.length || !br[0].join_slug) return json(res, 400, { error: 'لا يوجد رابط انضمام لهذا التاجر — فعّل رابط الفرع أولًا' });
    const slug = br[0].join_slug;
    const link = `${baseUrl(req)}/join/${slug}`;
    const svg = buildPosterSVG({ merchant: m.name, branch: br[0].name, city: br[0].city, link, plan: m.plan });
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(svg);
  }

  /* B11 · لوحة سلسلة الترحيب */
  if (p === '/api/provider/welcome' && method === 'GET') {
    const rows = (await one('merchant_welcome?select=*,merchants(name)&order=created_at.desc&limit=120').catch(() => [])) || [];
    return json(res, 200, {
      rows,
      sender: emailSenderConfigured(),
      summary: {
        pending: rows.filter(r => r.status === 'pending').length,
        sent: rows.filter(r => r.status === 'sent').length,
        skipped: rows.filter(r => r.status === 'skipped').length,
        failed: rows.filter(r => r.status === 'failed').length,
      }
    });
  }

    /* ----- صلاحيات المزود: تحرير بيانات الفروع والموقع + تصميم الكرت ----- */
    pv = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/branches$/);
    if (pv && method === 'GET') {
      await merchantOr404(pv[1]);
      const rows = await one(`branches?merchant_id=eq.${pv[1]}&select=*&order=created_at.asc`);
      return json(res, 200, { rows: rows || [] });
    }
    if (pv && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const pm = await merchantOr404(pv[1]);
      const name = String(b.name || '').trim(); if (!name) return json(res, 400, { error: 'اسم الفرع مطلوب' });
      const city = String(b.city || '').trim(); if (!city) return json(res, 400, { error: 'المدينة مطلوبة' });
      const g = parseGeoBody(b, { required: true }); if (g.error) return json(res, 400, { error: g.error });
      const existing = await one(`branches?merchant_id=eq.${pv[1]}&select=id`);
      const pfeats = await featuresFor(pm.plan, pm.id);
      const cap = pfeats.unlimited_branches ? Infinity : (BRANCH_CAP[pm.plan] ?? 1);
      if ((existing || []).length >= cap) return json(res, 403, { error: `بلغت حد الفروع لباقة ${pm.plan} (${cap}). رقِّ الباقة أولًا` });
      const radius = Number(b.radius_m ?? 120);
      if (!Number.isFinite(radius) || radius < 50 || radius > 300) return json(res, 400, { error: 'نصف القطر بين 50 و300 متر' });
      const row = (await one('branches', { method: 'POST', prefer: 'return=representation', body: { merchant_id: pv[1], name, city, radius_m: Math.round(radius), ...g.geo } }))[0];
      try { await one('audit_log', { method: 'POST', body: { merchant_id: pv[1], actor: `provider:${ps.sub}`, action: 'branch.create', entity: 'branch', entity_id: String(row.id), details: { name, city, lat: row.lat, lng: row.lng } } }); } catch {}
      return json(res, 201, { branch: row });
    }
    pv = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/branches\/([0-9a-f-]{36})$/);
    if (pv && method === 'PUT') {
      guardCsrf(req); const b = await readBody(req); await merchantOr404(pv[1]);
      const found = await one(`branches?id=eq.${pv[2]}&merchant_id=eq.${pv[1]}&select=id`);
      if (!found || !found.length) return json(res, 404, { error: 'الفرع غير موجود لهذا التاجر' });
      const patch = {};
      for (const k of ['name', 'city', 'circle_message', 'join_slug']) if (b[k] !== undefined) patch[k] = String(b[k]).trim();
      if (patch.name === '') return json(res, 400, { error: 'اسم الفرع مطلوب' });
      if (patch.city === '') return json(res, 400, { error: 'المدينة مطلوبة' });
      if (patch.join_slug !== undefined && !/^[a-z0-9-]{4,40}$/.test(patch.join_slug)) return json(res, 400, { error: 'الرابط المخصص: أحرف إنجليزية صغيرة وأرقام وشرطات فقط' });
      if (b.radius_m !== undefined) { const r = Number(b.radius_m); if (!Number.isFinite(r) || r < 50 || r > 300) return json(res, 400, { error: 'نصف القطر بين 50 و300 متر' }); patch.radius_m = Math.round(r); }
      if (b.weekly_cap !== undefined) { const w = Number(b.weekly_cap); if (!Number.isFinite(w) || w < 0 || w > 4) return json(res, 400, { error: 'السقف الأسبوعي بين 0 و4' }); patch.weekly_cap = Math.round(w); }
      { const g = parseGeoBody(b); if (g.error) return json(res, 400, { error: g.error }); Object.assign(patch, g.geo); }
      for (const k of ['quiet_hours', 'join_enabled', 'active']) if (b[k] !== undefined) patch[k] = !!b[k];
      if (!Object.keys(patch).length) return json(res, 400, { error: 'لا تغييرات' });
      const rows = await one(`branches?id=eq.${pv[2]}&merchant_id=eq.${pv[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      try { await one('audit_log', { method: 'POST', body: { merchant_id: pv[1], actor: `provider:${ps.sub}`, action: 'branch.update', entity: 'branch', entity_id: pv[2], details: patch } }); } catch {}
      return json(res, 200, { branch: rows[0] });
    }
    /* تصميم الكرت: رفع/استبدال يتحكم به المزود — ميزة مدفوعة (عدا المجانية) */
    pv = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/card-art$/);
    if (pv && method === 'POST') {
      guardCsrf(req); const b = await readBody(req, 3e6); const pm = await merchantOr404(pv[1]);
      await requireFeature(pm, 'custom_card_art', 'تصميم الكرت المخصص متاح في الباقات المدفوعة — رقِّ باقة التاجر أولًا');
      const up = await cardart.upload({ sbUrl: SB_URL, sbKey: SB_KEY, merchantId: pv[1], dataUrl: b.image });
      const oldPath = pm.card_image_path;
      let rows;
      try {
        rows = await one(`merchants?id=eq.${pv[1]}`, { method: 'PATCH', prefer: 'return=representation', body: { card_image_url: up.url, card_image_path: up.path, card_image_updated_at: new Date().toISOString() } });
      } catch (e) {
        /* فشل حفظ السجل بعد نجاح الرفع → احذف الملف الجديد حتى لا يبقى يتيمًا. */
        await cardart.remove({ sbUrl: SB_URL, sbKey: SB_KEY, path: up.path }).catch(() => {});
        throw e;
      }
      if (oldPath && oldPath !== up.path) await cardart.remove({ sbUrl: SB_URL, sbKey: SB_KEY, path: oldPath });
      try { await one('audit_log', { method: 'POST', body: { merchant_id: pv[1], actor: `provider:${ps.sub}`, action: 'card_art.upload', entity: 'merchant', entity_id: pv[1], details: { path: up.path, bytes: up.bytes, mime: up.mime } } }); } catch {}
      return json(res, 200, { card_image_url: rows[0].card_image_url, bytes: up.bytes });
    }
    if (pv && method === 'DELETE') {
      guardCsrf(req); const pm = await merchantOr404(pv[1]);
      if (pm.card_image_path) await cardart.remove({ sbUrl: SB_URL, sbKey: SB_KEY, path: pm.card_image_path });
      await one(`merchants?id=eq.${pv[1]}`, { method: 'PATCH', body: { card_image_url: null, card_image_path: null, card_image_updated_at: null } });
      try { await one('audit_log', { method: 'POST', body: { merchant_id: pv[1], actor: `provider:${ps.sub}`, action: 'card_art.delete', entity: 'merchant', entity_id: pv[1], details: {} } }); } catch {}
      return json(res, 200, { ok: true });
    }
    /* v60: المزوّد يرفع شعار المتجر أو الفرع بدل التاجر */
    pv = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/logo$/);
    if (pv && method === 'POST') {
      guardCsrf(req); const b = await readBody(req, 3e6); const pm = await merchantOr404(pv[1]);
      const ownerType = b.branch_id ? 'branch' : 'merchant';
      const ownerId = ownerType === 'branch' ? String(b.branch_id) : pv[1];
      if (ownerType === 'branch') {
        const found = await one(`branches?id=eq.${ownerId}&merchant_id=eq.${pv[1]}&select=id,logo_path`);
        if (!found || !found.length) return json(res, 404, { error: 'الفرع غير موجود لهذا التاجر' });
      }
      const oldRow = ownerType === 'branch' ? (await one(`branches?id=eq.${ownerId}&select=logo_path`))[0] : { logo_path: pm.logo_path };
      const up = await brandart.upload({ sbUrl: SB_URL, sbKey: SB_KEY, ownerType, ownerId, dataUrl: b.image });
      const table = ownerType === 'branch' ? 'branches' : 'merchants';
      let rows;
      try { rows = await one(`${table}?id=eq.${ownerId}`, { method: 'PATCH', prefer: 'return=representation', body: { logo_url: up.url, logo_path: up.path, logo_updated_at: new Date().toISOString() } }); }
      catch (e) { await cardart.remove({ sbUrl: SB_URL, sbKey: SB_KEY, path: up.path }).catch(() => {}); throw e; }
      if (oldRow && oldRow.logo_path) await brandart.removeOld({ sbUrl: SB_URL, sbKey: SB_KEY, oldPath: oldRow.logo_path, newPath: up.path });
      try { await one('audit_log', { method: 'POST', body: { merchant_id: pv[1], actor: `provider:${ps.sub}`, action: 'logo.upload', entity: table, entity_id: ownerId, details: { path: up.path, bytes: up.bytes } } }); } catch {}
      return json(res, 200, { logo_url: rows[0].logo_url, scope: ownerType, bytes: up.bytes });
    }
    if (pv && method === 'DELETE') {
      guardCsrf(req); const b = await readBody(req).catch(() => ({})); const pm = await merchantOr404(pv[1]);
      const ownerType = b.branch_id ? 'branch' : 'merchant';
      const ownerId = ownerType === 'branch' ? String(b.branch_id) : pv[1];
      const table = ownerType === 'branch' ? 'branches' : 'merchants';
      const row = (await one(`${table}?id=eq.${ownerId}&select=logo_path`).catch(() => []))[0];
      if (row && row.logo_path) await cardart.remove({ sbUrl: SB_URL, sbKey: SB_KEY, path: row.logo_path }).catch(() => {});
      await one(`${table}?id=eq.${ownerId}`, { method: 'PATCH', body: { logo_url: null, logo_path: null, logo_updated_at: null } }).catch(() => {});
      return json(res, 200, { ok: true });
    }
    if (p === '/api/provider/card-art' && method === 'GET') {
      const rows = await one(`merchants?select=id,name,plan,status,card_image_url,card_image_updated_at&order=created_at.desc`);
      const feats = {}; for (const pl of ['seed', 'athar', 'ibdaa', 'chains']) feats[pl] = !!(await featuresFor(pl)).custom_card_art;
      return json(res, 200, { rows: (rows || []).filter(x => x), plan_allowed: feats });
    }
    if (p === '/api/provider/wallet/status' && method === 'GET') {
      return json(res, 200, wallet.status(baseUrl(req)));
    }
    if (p === '/api/provider/wallet/google/verify' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const out = await wallet.verify(baseUrl(req), b.merchant_id || null);
      return json(res, out.ok ? 200 : 400, out);
    }
    /* ---------------- v60: بيانات الاشتراكات (داشبورد صريح) ---------------- */
    if (p === '/api/provider/subscriptions' && method === 'GET') {
      const filter = String(req.url.includes('state=') ? new URL(req.url, 'http://x').searchParams.get('state') || '' : '');
      const ms = (await one('merchants?select=*&order=created_at.desc&limit=500')) || [];
      const rows = ms.map(mm => {
        const sub = subs.computeSubscription(mm);
        return {
          id: mm.id, name: mm.name, plan: mm.plan, plan_name: PLANS[mm.plan] ? PLANS[mm.plan].ar : mm.plan,
          status: mm.status, state: sub.state, ends_at: sub.ends_at, days_left: sub.days_left ?? null,
          grace_left: sub.grace_left ?? null, days_since: sub.days_since ?? null,
          amount_monthly: PLANS[mm.plan] ? PLANS[mm.plan].monthly : 0,
          amount_yearly: PLANS[mm.plan] ? PLANS[mm.plan].yearly : 0,
          cycle: mm.subscription_cycle || 'monthly', phone: mm.phone || null,
          reminder_stage: mm.renewal_reminder_stage || 0,
          last_reminder: null
        };
      });
      /* v61: استخدم/السقف لكل تاجر في نفس الاستدعاء (استعلام واحد للجميع) */
      const capsActive = freeCapOf();
      const custRows = capsActive ? ((await one('customers?select=merchant_id,status&status=neq.deleted&limit=100000').catch(() => [])) || []) : [];
      const custByM = {};
      for (const c of custRows) custByM[c.merchant_id] = (custByM[c.merchant_id] || 0) + 1;
      const byId = {};
      for (const mm of ms) byId[mm.id] = mm;
      for (const r of rows) {
        /* نفس قاعدة البوابة: السقف يخصّ من لا اشتراك مدفوع ساريًا (مجانية أو منتهية) */
        const cap = planHasCustomerCap(byId[r.id]) || null;
        r.customer_cap = cap; r.customers_used = custByM[r.id] ?? 0; r.cap_hit = !!(cap && r.customers_used >= cap);
      }
      const reminders = (await one('subscription_reminders?select=merchant_id,stage,sent_at,channel&order=sent_at.desc&limit=500').catch(() => [])) || [];
      const byM = {}; for (const r of reminders) { if (!byM[r.merchant_id]) byM[r.merchant_id] = r; }
      for (const r of rows) { const x = byM[r.id]; if (x) { r.last_reminder = { stage: x.stage, at: x.sent_at, channel: x.channel }; r.reminder_stage = Math.max(r.reminder_stage || 0, stageIndex(x.stage)); } }
      const counts = { total: rows.length, expired: 0, grace: 0, expiring7: 0, trial: 0, active: 0, free: 0 };
      for (const r of rows) {
        if (r.state === 'expired') counts.expired++;
        else if (r.state === 'grace') counts.grace++;
        else if (r.state === 'trial') { counts.trial++; if (r.days_left !== null && r.days_left <= 7) counts.expiring7++; }
        else if (r.state === 'active') { counts.active++; if (r.days_left !== null && r.days_left <= 7) counts.expiring7++; }
        else if (r.state === 'free') counts.free++;
      }
      /* MRR صادق: السارية وفترة السماح فقط — التجريبية والمجانية ليست إيرادًا. */
      const mrr = rows.filter(r => ['active', 'grace'].includes(r.state)).reduce((a, r) => a + (r.cycle === 'yearly' ? (r.amount_yearly || 0) / 12 : (r.amount_monthly || 0)), 0);
      const out = filter ? rows.filter(r => r.state === filter) : rows;
      return json(res, 200, { rows: out, counts, mrr_month: Math.round(mrr), grace_days: subs.GRACE_DAYS, currency: 'SAR', templates: reminderTemplates() });
    }
    if (p === '/api/provider/reminders/preview' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const mm = await merchantOr404(String(b.merchant_id || '')); const sub = subs.computeSubscription(mm);
      const tpl = pickTemplate(mm, sub, String(b.stage || 'expired'));
      return json(res, 200, { subject: tpl.subject(mm, sub), body: tpl.body(mm, sub, baseUrl(req)), whatsapp: tpl.whatsapp(mm, sub, baseUrl(req)), phone: mm.phone || null, state: sub.state, days_left: sub.days_left ?? null, days_since: sub.days_since ?? null, plan_name: PLANS[mm.plan] ? PLANS[mm.plan].ar : mm.plan, amount: planAmount(mm.plan, mm.subscription_cycle || 'monthly') });
    }
    if (p === '/api/provider/reminders/send' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const mm = await merchantOr404(String(b.merchant_id || ''));
      const stage = String(b.stage || 'expired'); const channel = b.channel === 'whatsapp' ? 'whatsapp' : 'email';
      const sub = subs.computeSubscription(mm);
      const tpl = pickTemplate(mm, sub, stage);
      let result = { email: 'skipped', whatsapp: false };
      if (channel === 'email') {
        const accts = (await one(`portal_accounts?merchant_id=eq.${mm.id}&role=eq.merchant&email=not.is.null&select=email&order=created_at.asc&limit=1`).catch(() => [])) || [];
        const to = (accts[0] && accts[0].email) || null;
        if (!to) return json(res, 400, { error: 'لا يوجد بريد مسجّل لهذا التاجر' });
        try { await sendEmailLogged(to, tpl.subject(mm, sub), tpl.html(mm, sub, baseUrl(req)), tpl.body(mm, sub, baseUrl(req)), 'renewal', mm.id); result.email = 'sent'; }
        catch (e) { result.email = 'failed:' + String(e.message || '').slice(0, 60); }
      }
      await one('subscription_reminders', { method: 'POST', body: { merchant_id: mm.id, stage, channel, meta: { by: `provider:${ps.sub}`, manual: true } } }).catch(() => {});
      await one(`merchants?id=eq.${mm.id}`, { method: 'PATCH', body: { renewal_reminder_stage: stageIndex(stage) } }).catch(() => {});
      return json(res, 200, { ok: true, ...result, whatsapp_link: tpl.whatsapp(mm, sub, baseUrl(req)), phone: mm.phone || null });
    }
    if (p === '/api/provider/reminders/auto' && method === 'POST') {
      guardCsrf(req);
      const out = await runAutomation(baseUrl(req));
      return json(res, 200, { ok: true, sent: out.reminders, skipped: out.skipped, count: out.reminders.length, started_trials: out.started_trials, auto_renewed: out.auto_renewed });
    }
    if (p === '/api/provider/overview' && method === 'GET') {
      await purgeExpiredArchived().catch(() => {}); /* احتفاظ 30 يومًا: تنظيف آمن للمؤرشفات المنتهية */
      const archivedIds = await archivedMerchantIds();
      const merchants = (await one('merchant_stats?select=*&order=created_at.desc')).filter(x => !archivedIds.has(x.id));
      const totals = { merchants: merchants.length, active: merchants.filter(x => x.status === 'active').length, trial: merchants.filter(x => x.status === 'trial').length, suspended: merchants.filter(x => x.status === 'suspended').length,
        customers: merchants.reduce((a, x) => a + Number(x.customers_total || 0), 0), cards: merchants.reduce((a, x) => a + Number(x.cards_active || 0), 0),
        stamps_today: merchants.reduce((a, x) => a + Number(x.stamps_today || 0), 0), links_activated: merchants.reduce((a, x) => a + Number(x.links_activated || 0), 0) };
      const plans = {}; for (const x of merchants) plans[x.plan] = (plans[x.plan] || 0) + 1;
      return json(res, 200, { totals, plans, merchants });
    }
    /* ═══ v68: لوحة قيادة الاشتراكات — كل رقم مشتق من البيانات الفعلية، بلا تقدير ═══
       المصادر: merchants + trial_ends_at/subscription_ends_at (subscription.js) + payment_requests + merchant_signups.
       قاعدة الحساب واحدة مع بوابة التاجر: حالة الاشتراك تأتي من subs.computeSubscription. */
    if (p === '/api/provider/revenue' && method === 'GET') {
      const DAY = 864e5, now = Date.now();
      let dataError = null;
      const [ms, prs, signups] = await Promise.all([
        one('merchants?select=id,name,plan,status,trial_ends_at,subscription_ends_at,subscription_cycle,subscription_started_at,created_at,archived_at,renewal_reminder_stage&limit=1000').catch(e => { dataError = 'merchants:' + (e.message || 'fail'); return []; }),
        one('payment_requests?select=id,merchant_id,plan,billing_cycle,amount,status,created_at,reviewed_at&order=created_at.desc&limit=1000').catch(e => { dataError = 'payment_requests:' + (e.message || 'fail'); return []; }),
        one('merchant_signups?select=id,status,created_at,plan').catch(e => { dataError = 'merchant_signups:' + (e.message || 'fail'); return []; })
      ]);
      const price = (plan, cycle) => { const p = PLANS[plan]; if (!p) return 0; return cycle === 'yearly' ? p.yearly : p.monthly; };
      /* من دفع فعليًا (طلبات مؤكدة) — لا اعتماد على حالة التاجر وحدها */
      const paidIds = new Set((prs || []).filter(r => r.status === 'confirmed' && r.merchant_id).map(r => r.merchant_id));
      const confirmedRows = (prs || []).filter(r => r.status === 'confirmed');
      const rows = (ms || []).filter(m => !m.archived_at).map(m => {
        const sub = subs.computeSubscription(m);
        const st = sub.state;                       /* trial | active | grace | expired | free | suspended | archived */
        const amount = price(m.plan, m.subscription_cycle || 'monthly');
        return {
          id: m.id, name: m.name, plan: m.plan, plan_name: PLANS[m.plan] ? PLANS[m.plan].ar : m.plan,
          state: st, days_left: sub.days_left ?? null, grace_left: sub.grace_left ?? null, days_since: sub.days_since ?? null,
          ends_at: sub.ends_at || null, cycle: m.subscription_cycle || 'monthly',
          amount_monthly: amount, amount_yearly: PLANS[m.plan] ? PLANS[m.plan].yearly : 0,
          /* الإيراد يدخل الحساب فقط بعقد له تاريخ انتهاء مسجّل (أي: اشتراك مُفعَّل فعليًا).
             حساب «نشط» بلا تاريخ انتهاء ولا دفعة مؤكدة لا يُحتسب — لأننا لا نعرف مدته ولا أنه دُفع. */
          mrr: ((st === 'active' || st === 'grace') && m.subscription_ends_at) ? (m.subscription_cycle === 'yearly' ? Math.round(amount / 12) : amount) : 0,
          no_end: st === 'active' && !m.subscription_ends_at,
          ever_paid: paidIds.has(m.id), reminder_stage: m.renewal_reminder_stage || 0, created_at: m.created_at
        };
      });
      const byState = {}; for (const r of rows) byState[r.state] = (byState[r.state] || 0) + 1;
      const mrr = rows.reduce((a, r) => a + (r.mrr || 0), 0);
      /* التوقع الشهري = MRR الحالي (عقود سارية فقط). سنوي بلا تجديد = 0 لأنه لن يُحصَّل شهريًا. */
      const forecast = mrr;
      /* منتهية فعليًا ولم يدفع: تجاوزت فترة السماح */
      const overdue = rows.filter(r => r.state === 'expired');
      /* تجارب تنتهي خلال 7 أيام */
      const trialEnding = rows.filter(r => r.state === 'trial' && (r.days_left ?? 99) <= 7);
      /* تجديدات: من له اشتراك مدفوع نشط + موعد انتهائه */
      const renewals = rows.filter(r => r.state === 'active' && r.ends_at).sort((a, b) => new Date(a.ends_at) - new Date(b.ends_at));
      /* سلسلة آخر 6 أشهر: محصّل مؤكد لكل شهر + تجار جدد */
      const months = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
        const key = d.toISOString().slice(0, 7);
        months.push({
          month: key,
          collected: confirmedRows.filter(r => String(r.reviewed_at || r.created_at || '').slice(0, 7) === key).reduce((a, r) => a + Number(r.amount || 0), 0),
          confirmed_count: confirmedRows.filter(r => String(r.reviewed_at || r.created_at || '').slice(0, 7) === key).length,
          joined: (ms || []).filter(m => String(m.created_at || '').slice(0, 7) === key).length
        });
      }
      const collectedTotal = confirmedRows.reduce((a, r) => a + Number(r.amount || 0), 0);
      return json(res, 200, {
        generated_at: new Date(now).toISOString(),
        data_error: dataError,
        grace_days: subs.GRACE_DAYS,
        trial_days: TRIAL_DAYS,
        currency: 'SAR',
        totals: {
          merchants: rows.length, paying: rows.filter(r => r.ever_paid || r.state === 'active').length,
          by_state: byState,
          mrr, forecast,
          collected_total: collectedTotal,
          confirmed_requests: confirmedRows.length,
          pending_requests: (prs || []).filter(r => r.status === 'pending').length,
          unpaid_expired: overdue.length,
          active_without_end: rows.filter(r => r.no_end).length,
          contracts_dated: rows.filter(r => (r.state === 'active' || r.state === 'grace') && r.ends_at).length,
          trials_ending_7d: trialEnding.length,
          signups_total: (signups || []).length,
          signups_by_status: (signups || []).reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a; }, {})
        },
        months,
        rows: rows.sort((a, b) => (b.mrr - a.mrr) || String(a.name).localeCompare(String(b.name), 'ar')),
        overdue: overdue.map(r => ({ id: r.id, name: r.name, plan: r.plan, plan_name: r.plan_name, days_since: r.days_since, amount_monthly: r.amount_monthly })),
        trials_ending: trialEnding.map(r => ({ id: r.id, name: r.name, plan: r.plan, plan_name: r.plan_name, days_left: r.days_left, ends_at: r.ends_at })),
        no_end: rows.filter(r => r.no_end).map(r => ({ id: r.id, name: r.name, plan_name: r.plan_name, amount_monthly: r.amount_monthly, ever_paid: r.ever_paid })),
        renewals: renewals.map(r => ({ id: r.id, name: r.name, plan_name: r.plan_name, ends_at: r.ends_at, days_left: r.days_left, amount_monthly: r.amount_monthly })),
        /* جدول التذكيرات الفعلي: نفس المراحل التي يستخدمها الخادم */
        /* v69: الأقرب للحركة — تجديدات خلال ١٤ يومًا */
        renewals_14d: renewals.filter(r => (r.days_left ?? 999) <= 14).length,
        reminders: REMINDER_STAGES.map(k => ({ stage: k, index: stageIndex(k), subject: (() => { try { return reminderTemplates()[k].subject({ name: '…' }, { days_left: 7, days_since: 1 }, ''); } catch (e) { return ''; } })() }))
      });
    }
    /* v69: تجديد/تمديد عقد دون دفعة جديدة (تجربة، ترحيل عقد، تصحيح) — يضبط نهاية الاشتراك صراحةً.
       نستخدمه من لوحة القيادة لتصحيح حساب «نشط بلا تاريخ انتهاء» بضغطة واحدة. */
    if (p === '/api/provider/merchants/renew' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const mm = await merchantOr404(String(b.merchant_id || ''));
      const days = Math.max(1, Math.min(400, Math.round(Number(b.days || 30))));
      const nowISO = new Date().toISOString();
      const baseDate = (b.from === 'end' && mm.subscription_ends_at && new Date(mm.subscription_ends_at) > new Date(nowISO)) ? new Date(mm.subscription_ends_at) : new Date(nowISO);
      const ends = new Date(baseDate.getTime() + days * 864e5).toISOString();
      const rows = await one(`merchants?id=eq.${mm.id}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'active', subscription_ends_at: ends, subscription_started_at: mm.subscription_started_at || nowISO, subscription_cycle: b.cycle === 'yearly' ? 'yearly' : (mm.subscription_cycle || 'monthly'), renewal_reminder_stage: 0 } });
      await logAccountEvent(mm.id, 'renewed', `provider:${ps.sub}`, null, { days, ends, manual: true, note: String(b.note || '').slice(0, 200) }).catch(() => {});
      await one('audit_log', { method: 'POST', body: { actor: 'provider', action: 'subscription_renewed', entity: 'merchants', entity_id: mm.id, merchant_id: mm.id, details: { days, ends } } }).catch(() => {});
      return json(res, 200, { ok: true, merchant: rows[0], ends, days });
    }
    if (p === '/api/provider/backup' && method === 'GET') {
      const [merchants, branches, programs, features, audit, counts] = await Promise.all([
        one('merchants?select=*&order=created_at.asc'),
        one('branches?select=*&order=created_at.asc'),
        one('loyalty_programs?select=*&order=created_at.asc'),
        one('plan_features?select=*'),
        one('audit_log?select=at,actor,action,entity,entity_id&order=at.desc&limit=500'),
        one('merchant_stats?select=id,name,customers_total,cards_active,stamps_total')
      ]);
      const snapshot = { exported_at: new Date().toISOString(), version: APP_VERSION, merchants, branches, programs, plan_features: features, merchant_counts: counts, recent_audit: audit };
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="basma-backup-' + new Date().toISOString().slice(0, 10) + '.json"', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(snapshot, null, 2));
    }
    if (p === '/api/provider/purge-expired' && method === 'POST') {
      guardCsrf(req);
      return json(res, 200, await purgeExpiredArchived());
    }
    if (p === '/api/provider/bank-accounts' && method === 'GET') {
      return json(res, 200, { accounts: (await one('bank_accounts?select=*&order=sort.asc,created_at.asc')) || [] });
    }
    if (p === '/api/provider/bank-accounts' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const bank_name = String(b.bank_name || '').trim().slice(0, 80), account_name = String(b.account_name || '').trim().slice(0, 120), iban = String(b.iban || '').trim().replace(/\s+/g, '').toUpperCase().slice(0, 34);
      if (!bank_name || !account_name || !iban) return json(res, 400, { error: 'اسم البنك واسم الحساب والآيبان مطلوبة' });
      const row = (await one('bank_accounts', { method: 'POST', prefer: 'return=representation', body: { bank_name, account_name, iban, account_number: String(b.account_number || '').trim().slice(0, 40) || null, currency: 'SAR', active: b.active !== false, sort: Number(b.sort) || 0 } }))[0];
      await one('audit_log', { method: 'POST', body: { actor: 'provider', action: 'bank_account_add', entity: 'bank_accounts', entity_id: row.id, details: { bank_name } } }).catch(() => {});
      return json(res, 201, { account: row });
    }
    let bam = p.match(/^\/api\/provider\/bank-accounts\/([0-9a-f-]{36})$/);
    if (bam && method === 'PATCH') {
      guardCsrf(req); const b = await readBody(req); const patch = {};
      for (const k of ['bank_name', 'account_name', 'iban', 'account_number']) if (b[k] !== undefined) patch[k] = String(b[k]).trim() || null;
      if (b.active !== undefined) patch.active = !!b.active; if (b.sort !== undefined) patch.sort = Number(b.sort) || 0;
      const rows = await one(`bank_accounts?id=eq.${bam[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      return json(res, 200, { account: rows[0] });
    }
    if (bam && method === 'DELETE') { guardCsrf(req); await sb(`bank_accounts?id=eq.${bam[1]}`, { method: 'DELETE' }); return json(res, 200, { ok: true }); }
    /* ----- Task-44: أكواد الخصم (إدارة المزوّد) ----- */
    if (p === '/api/provider/discount-codes' && method === 'GET') {
      const rows = (await one('discount_codes?select=*&order=created_at.desc')) || [];
      return json(res, 200, { codes: rows });
    }
    if (p === '/api/provider/discount-codes' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const code = String(b.code || '').trim().toUpperCase().slice(0, 40);
      if (!/^[A-Z0-9_-]{2,40}$/.test(code)) return json(res, 400, { error: 'كود غير صالح (أحرف/أرقام إنجليزية 2-40)' });
      const type = b.type === 'fixed' ? 'fixed' : 'percent';
      const value = Number(b.value);
      if (!Number.isFinite(value) || value < 0) return json(res, 400, { error: 'قيمة الخصم غير صالحة' });
      if (type === 'percent' && value > 100) return json(res, 400, { error: 'النسبة يجب ألا تتجاوز 100' });
      const ex = await one(`discount_codes?code=ilike.${encodeURIComponent(code)}&select=id`);
      if (ex && ex.length) return json(res, 409, { error: 'الكود موجود مسبقًا' });
      const max_uses = (b.max_uses != null && b.max_uses !== '') ? Math.max(1, parseInt(b.max_uses) || 0) : null;
      const expires_at = b.expires_at ? new Date(b.expires_at).toISOString() : null;
      const row = (await one('discount_codes', { method: 'POST', prefer: 'return=representation', body: { code, type, value, active: b.active !== false, max_uses, expires_at, description: String(b.description || '').trim().slice(0, 200) || null } }))[0];
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'discount.create', entity: 'discount_codes', entity_id: row.id, details: { code, type, value } } }).catch(() => {});
      return json(res, 201, { code: row });
    }
    let dcm = p.match(/^\/api\/provider\/discount-codes\/([0-9a-f-]{36})$/);
    if (dcm && method === 'PATCH') {
      guardCsrf(req); const b = await readBody(req); const patch = {};
      if (b.active !== undefined) patch.active = !!b.active;
      if (b.type !== undefined) patch.type = b.type === 'fixed' ? 'fixed' : 'percent';
      if (b.value !== undefined) { const v = Number(b.value); if (!Number.isFinite(v) || v < 0 || (patch.type === 'percent' && v > 100)) return json(res, 400, { error: 'قيمة غير صالحة' }); patch.value = v; }
      if (b.max_uses !== undefined) patch.max_uses = (b.max_uses != null && b.max_uses !== '') ? Math.max(1, parseInt(b.max_uses) || 0) : null;
      if (b.expires_at !== undefined) patch.expires_at = b.expires_at ? new Date(b.expires_at).toISOString() : null;
      if (b.description !== undefined) patch.description = String(b.description || '').trim().slice(0, 200) || null;
      const rows = await one(`discount_codes?id=eq.${dcm[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      if (!rows || !rows[0]) return json(res, 404, { error: 'الكود غير موجود' });
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'discount.update', entity: 'discount_codes', entity_id: dcm[1], details: patch } }).catch(() => {});
      return json(res, 200, { code: rows[0] });
    }
    if (dcm && method === 'DELETE') {
      guardCsrf(req); await sb(`discount_codes?id=eq.${dcm[1]}`, { method: 'DELETE' });
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'discount.delete', entity: 'discount_codes', entity_id: dcm[1], details: {} } }).catch(() => {});
      return json(res, 200, { ok: true });
    }
    /* ----- Task-44 Part A: البانر الترويجي (إدارة المزوّد) ----- */
    if (p === '/api/provider/banners' && method === 'GET') {
      const rows = (await one('promo_banners?select=*&order=created_at.desc')) || [];
      return json(res, 200, { banners: rows });
    }
    if (p === '/api/provider/banners' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const title = String(b.title || '').trim().slice(0, 120);
      if (!title) return json(res, 400, { error: 'أدخل عنوان البانر' });
      const display_type = b.display_type === 'spotlight' ? 'spotlight' : 'carousel';
      const image_data = (typeof b.image_data === 'string' && b.image_data.startsWith('data:image/')) ? b.image_data.slice(0, 560000) : null;
      const row = (await one('promo_banners', { method: 'POST', prefer: 'return=representation', body: { title, subtitle: String(b.subtitle || '').trim().slice(0, 200) || null, cta_text: String(b.cta_text || '').trim().slice(0, 40) || null, link_url: String(b.link_url || '').trim().slice(0, 300) || null, image_data, display_type, slide_order: Math.max(1, parseInt(b.slide_order) || 1), active: b.active !== false, starts_at: b.starts_at ? new Date(b.starts_at).toISOString() : null, expires_at: b.expires_at ? new Date(b.expires_at).toISOString() : null, target_merchant_id: (b.target_merchant_id && /^[0-9a-f-]{36}$/.test(b.target_merchant_id)) ? b.target_merchant_id : null } }))[0];
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'banner.create', entity: 'promo_banners', entity_id: row.id, details: { title, display_type } } }).catch(() => {});
      return json(res, 201, { banner: row });
    }
    let bnm = p.match(/^\/api\/provider\/banners\/([0-9a-f-]{36})$/);
    if (bnm && method === 'PATCH') {
      guardCsrf(req); const b = await readBody(req); const patch = {};
      if (b.title !== undefined) { const ti = String(b.title).trim().slice(0, 120); if (!ti) return json(res, 400, { error: 'أدخل عنوان البانر' }); patch.title = ti; }
      if (b.subtitle !== undefined) patch.subtitle = String(b.subtitle || '').trim().slice(0, 200) || null;
      if (b.cta_text !== undefined) patch.cta_text = String(b.cta_text || '').trim().slice(0, 40) || null;
      if (b.link_url !== undefined) patch.link_url = String(b.link_url || '').trim().slice(0, 300) || null;
      if (b.image_data !== undefined) patch.image_data = (typeof b.image_data === 'string' && b.image_data.startsWith('data:image/')) ? b.image_data.slice(0, 560000) : null;
      if (b.display_type !== undefined) patch.display_type = b.display_type === 'spotlight' ? 'spotlight' : 'carousel';
      if (b.slide_order !== undefined) patch.slide_order = Math.max(1, parseInt(b.slide_order) || 1);
      if (b.active !== undefined) patch.active = !!b.active;
      if (b.starts_at !== undefined) patch.starts_at = b.starts_at ? new Date(b.starts_at).toISOString() : null;
      if (b.expires_at !== undefined) patch.expires_at = b.expires_at ? new Date(b.expires_at).toISOString() : null;
      if (b.target_merchant_id !== undefined) patch.target_merchant_id = (b.target_merchant_id && /^[0-9a-f-]{36}$/.test(b.target_merchant_id)) ? b.target_merchant_id : null;
      const rows = await one(`promo_banners?id=eq.${bnm[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      if (!rows || !rows[0]) return json(res, 404, { error: 'البانر غير موجود' });
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'banner.update', entity: 'promo_banners', entity_id: bnm[1], details: { active: patch.active, display_type: patch.display_type } } }).catch(() => {});
      return json(res, 200, { banner: rows[0] });
    }
    if (bnm && method === 'DELETE') {
      guardCsrf(req); await sb(`promo_banners?id=eq.${bnm[1]}`, { method: 'DELETE' });
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'banner.delete', entity: 'promo_banners', entity_id: bnm[1], details: {} } }).catch(() => {});
      return json(res, 200, { ok: true });
    }
    if (p === '/api/provider/payment-requests' && method === 'GET') {
      const status = u.searchParams.get('status');
      const params = new URLSearchParams(); params.set('select', '*'); params.set('order', 'created_at.desc'); params.set('limit', '200');
      if (status) params.set('status', `eq.${status}`);
      const rows = (await one(`payment_requests?${params}`)) || [];
      const ids = [...new Set(rows.map(r => r.merchant_id).filter(Boolean))];
      let mmap = {}; if (ids.length) { const ms = await one(`merchants?id=in.(${ids.join(',')})&select=id,name,plan,status`); for (const m of ms || []) mmap[m.id] = m; }
      const out = rows.map(r => ({ ...r, merchant: r.merchant_id ? mmap[r.merchant_id] || null : null }));
      const pending = rows.filter(r => r.status === 'pending').length;
      const revenue = rows.filter(r => r.status === 'confirmed').reduce((a, r) => a + Number(r.amount || 0), 0);
      return json(res, 200, { rows: out, pending, revenue });
    }
    let prm = p.match(/^\/api\/provider\/payment-requests\/([0-9a-f-]{36})\/(confirm|reject)$/);
    if (prm && method === 'POST') {
      guardCsrf(req); const b = await readBody(req).catch(() => ({}));
      const rows = await one(`payment_requests?id=eq.${prm[1]}&select=*`); const pr = rows && rows[0];
      if (!pr) return json(res, 404, { error: 'الطلب غير موجود' });
      if (pr.status !== 'pending') return json(res, 400, { error: 'الطلب مُعالج مسبقًا' });
      if (prm[2] === 'reject') {
        const upd = (await one(`payment_requests?id=eq.${pr.id}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'rejected', provider_note: String(b.note || '').slice(0, 500) || null, reviewed_at: new Date().toISOString() } }))[0];
        await one('audit_log', { method: 'POST', body: { actor: 'provider', action: 'payment_rejected', entity: 'payment_requests', entity_id: pr.id, merchant_id: pr.merchant_id, details: { ref: pr.ref } } }).catch(() => {});
        return json(res, 200, { request: upd });
      }
      let invoice_no, upd;
      for (let attempt = 0; attempt < 6; attempt++) {
        invoice_no = 'INV-' + new Date().getFullYear() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
        try {
          upd = (await one(`payment_requests?id=eq.${pr.id}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'confirmed', invoice_no, reviewed_at: new Date().toISOString(), provider_note: String(b.note || '').slice(0, 500) || null } }))[0];
          break;
        } catch (e) { if (e.details && e.details.code === '23505' && attempt < 5) continue; throw e; /* إعادة محاولة عند تصادم رقم الفاتورة */ }
      }
      let activated = null;
      if (pr.merchant_id) {
        const beforeRows = await one(`merchants?id=eq.${pr.merchant_id}&select=id,status,subscription_ends_at`); const before = beforeRows && beforeRows[0];
        const nowISO = new Date().toISOString();
        const mrows = await one(`merchants?id=eq.${pr.merchant_id}`, { method: 'PATCH', prefer: 'return=representation', body: subscriptionPatchForPayment(pr, nowISO) }); activated = mrows[0] || null;
        const evType = before && before.status === 'active' && before.subscription_ends_at && new Date(before.subscription_ends_at) > new Date(nowISO) ? 'renewed' : 'activated';
        await logAccountEvent(pr.merchant_id, evType, `provider:${ps.sub}`, pr.id, { ref: pr.ref, invoice_no, plan: pr.plan, cycle: pr.billing_cycle, amount: pr.amount, subscription_ends_at: activated && activated.subscription_ends_at });
      }
      if (pr.discount_code) { await one('rpc/fn_use_discount', { method: 'POST', body: { p_code: pr.discount_code } }).catch(() => {}); /* ذرّي: لا يتجاوز max_uses */ }
      await providerAlert('payment_confirmed', `دفعة مؤكدة — ${pr.business_name || 'تاجر'}`, `فاتورة ${invoice_no} · ${Number(pr.amount || 0).toLocaleString('en-US')} ر.س · العقد مفعّل.`, { merchant_id: pr.merchant_id, amount: pr.amount, meta: { invoice_no, plan: pr.plan } });
      await one('audit_log', { method: 'POST', body: { actor: 'provider', action: 'payment_confirmed', entity: 'payment_requests', entity_id: pr.id, merchant_id: pr.merchant_id, details: { ref: pr.ref, invoice_no, amount: pr.amount, plan: pr.plan, activated: !!activated } } }).catch(() => {});
      return json(res, 200, { request: upd, invoice_no, activated });
    }
    /* ----- Task-42: طلبات التسجيل الذاتي للأنشطة الجديدة (معلّقة حتى الموافقة) ----- */

/* ═══════════════════════════════════════════════════════════════════════════
   v59 · تجهيز تاجر جديد بالكامل — دالة واحدة يستخدمها مساران:
   (أ) موافقة المزوّد اليدوية، (ب) التفعيل الذاتي الفوري عند التسجيل.
   الفرق الوحيد: من يُسجَّل في audit_log، ومن يحدد قيمة الفرع.
   ═══════════════════════════════════════════════════════════════════════════ */

    /* ---------------- v60: طلبات تصميم البطاقة (A5) ---------------- */
    if (p === '/api/provider/posters' && method === 'GET') {
      const rows = (await one('card_poster_requests?select=*&order=created_at.desc&limit=200').catch(() => [])) || [];
      const mids = [...new Set(rows.map(r => r.merchant_id))];
      const names = {};
      if (mids.length) {
        const ms = (await one(`merchants?id=in.(${mids.join(',')})&select=id,name,plan,phone`).catch(() => [])) || [];
        for (const m of ms) names[m.id] = m;
      }
      return json(res, 200, { rows: rows.map(r => ({ ...r, merchant: names[r.merchant_id] || null })) });
    }
    let ppm = p.match(/^\/api\/provider\/posters\/([0-9a-f-]{36})$/);
    if (ppm && method === 'PATCH') {
      guardCsrf(req); const b = await readBody(req);
      const status = ['requested', 'in_progress', 'delivered', 'cancelled'].includes(b.status) ? b.status : 'in_progress';
      const rows = await one(`card_poster_requests?id=eq.${ppm[1]}`, { method: 'PATCH', prefer: 'return=representation', body: { status, delivered_at: status === 'delivered' ? new Date().toISOString() : null, provider_note: b.note ? String(b.note).slice(0, 400) : null } });
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'poster.' + status, entity: 'card_poster_requests', entity_id: ppm[1], merchant_id: rows[0] ? rows[0].merchant_id : null } }).catch(() => {});
      return json(res, 200, { ok: true, row: rows[0] });
    }
    if (p === '/api/provider/signups' && method === 'GET') {
      const st = ['pending', 'approved', 'rejected'].includes(u.searchParams.get('status')) ? u.searchParams.get('status') : null;
      const filter = st ? `status=eq.${st}&` : '';
      const rows = (await one(`merchant_signups?${filter}select=id,ref,business_name,owner_name,email,phone,city,business_type,address,lat,lng,plan,billing_cycle,email_verified,status,provider_note,merchant_id,created_at,reviewed_at&order=created_at.desc`)) || [];
      return json(res, 200, { signups: rows });
    }
    let sgm = p.match(/^\/api\/provider\/signups\/([0-9a-f-]{36})\/(approve|reject)$/);
    if (sgm && method === 'POST') {
      guardCsrf(req); const b = await readBody(req).catch(() => ({}));
      const rows = await one(`merchant_signups?id=eq.${sgm[1]}&select=*`); const sg = rows && rows[0];
      if (!sg) return json(res, 404, { error: 'الطلب غير موجود' });
      if (sg.status !== 'pending') return json(res, 400, { error: 'الطلب مُعالج مسبقًا' });
      if (sgm[2] === 'reject') {
        const upd = (await one(`merchant_signups?id=eq.${sg.id}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'rejected', provider_note: String(b.note || '').slice(0, 500) || null, reviewed_at: new Date().toISOString() } }))[0];
        await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'signup_rejected', entity: 'merchant_signups', entity_id: sg.id, details: { ref: sg.ref, email: sg.email } } }).catch(() => {});
        return json(res, 200, { signup: upd });
      }
      /* الموافقة: موقع فرع حقيقي إلزامي (لا إحداثيات افتراضية)، ثم تجهيز التاجر بالكامل */
      const city = String(b.city || sg.city || '').trim(); if (!city) return json(res, 400, { error: 'المدينة مطلوبة' });
      const geo = parseGeoBody(b, { required: true }); if (geo.error) return json(res, 400, { error: geo.error });
      let provisioned;
      try {
        provisioned = await provisionMerchant({ sg, body: b, actor: `provider:${ps.sub}`, city, geo: geo.geo, baseUrlStr: baseUrl(req) });
      } catch (e) {
        if (e.code === 409) return json(res, 409, { error: 'البريد مسجّل مسبقًا كمستخدم — اربطه يدويًا' });
        throw e;
      }
      return json(res, 200, provisioned);
    }
    /* ----- Task-41: إدارة المستخدمين (مزوّدون/تجار/موظفون) — الدخول الموحّد عبر الداتابيس ----- */
    if (p === '/api/provider/users' && method === 'GET') {
      const rows = (await one('portal_accounts?select=id,role,label,email,active,merchant_id,last_login_at,created_at,password_hash&order=created_at.asc')) || [];
      const mids = [...new Set(rows.map(r => r.merchant_id).filter(Boolean))];
      let mmap = {}; if (mids.length) { const ms = await one(`merchants?id=in.(${mids.join(',')})&select=id,name`); for (const m of ms || []) mmap[m.id] = m.name; }
      const users = rows.map(r => { const { password_hash, ...rest } = r; return { ...rest, merchant_name: r.merchant_id ? mmap[r.merchant_id] || null : null, has_password: !!password_hash }; });
      return json(res, 200, { users });
    }
    if (p === '/api/provider/users' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const role = ['provider', 'merchant', 'staff'].includes(b.role) ? b.role : 'provider';
      const label = String(b.label || '').trim().slice(0, 80) || (role === 'provider' ? 'مزوّد خدمة' : 'مستخدم');
      const email = b.email ? normEmail(b.email) : null;
      const password = String(b.password || '');
      if (email && password.length < 8) return json(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' });
      const merchant_id = role === 'provider' ? null : (typeof b.merchant_id === 'string' && /^[0-9a-f-]{36}$/.test(b.merchant_id) ? b.merchant_id : null);
      if (role !== 'provider' && !merchant_id) return json(res, 400, { error: 'اختر تاجرًا صالحًا لهذا الحساب' });
      if (email) { const ex = await one(`portal_accounts?email=ilike.${encodeURIComponent(email)}&select=id`); if (ex && ex.length) return json(res, 409, { error: 'البريد مستخدم مسبقًا' }); }
      const code = 'basma-' + role + '-' + crypto.randomBytes(18).toString('base64url');
      const row = (await one('portal_accounts', { method: 'POST', prefer: 'return=representation', body: { role, label, email, password_hash: password ? hashPassword(password) : null, merchant_id, access_code_hash: keyHash(code), hint_label: label, active: true } }))[0];
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'user.create', entity: 'portal_accounts', entity_id: row.id, details: { role, email } } }).catch(() => {});
      return json(res, 201, { user: { id: row.id, role: row.role, label: row.label, email: row.email, active: row.active }, access_code: code });
    }
    let um = p.match(/^\/api\/provider\/users\/([0-9a-f-]{36})$/);
    if (um && method === 'PATCH') {
      guardCsrf(req); const b = await readBody(req); const patch = {};
      const cur = await one(`portal_accounts?id=eq.${um[1]}&select=session_version,role`);
      if (!cur || !cur[0]) return json(res, 404, { error: 'المستخدم غير موجود' });
      if (b.label !== undefined) patch.label = String(b.label).trim().slice(0, 80);
      if (b.email !== undefined) patch.email = b.email ? normEmail(b.email) : null;
      if (b.active !== undefined) patch.active = !!b.active;
      if (b.password) { if (String(b.password).length < 8) return json(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' }); patch.password_hash = hashPassword(b.password); }
      if (b.password || b.active !== undefined) patch.session_version = (cur[0].session_version || 0) + 1;
      const rows = await one(`portal_accounts?id=eq.${um[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      accountCache.delete(um[1]);
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'user.update', entity: 'portal_accounts', entity_id: um[1], details: { active: patch.active, password_reset: !!b.password } } }).catch(() => {});
      const r = rows[0]; return json(res, 200, { user: { id: r.id, role: r.role, label: r.label, email: r.email, active: r.active }, self: um[1] === ps.sub, session_invalidated: !!(b.password || b.active !== undefined) && um[1] === ps.sub });
    }
    if (um && method === 'DELETE') {
      guardCsrf(req);
      if (um[1] === ps.sub) return json(res, 400, { error: 'لا يمكنك حذف حسابك الحالي' });
      const cur = await one(`portal_accounts?id=eq.${um[1]}&select=role`);
      if (cur && cur[0] && cur[0].role === 'provider') { const others = await one(`portal_accounts?role=eq.provider&active=eq.true&id=neq.${um[1]}&select=id`); if (!others || !others.length) return json(res, 400, { error: 'لا يمكن حذف آخر مزوّد نشط' }); }
      await sb(`portal_accounts?id=eq.${um[1]}`, { method: 'DELETE' });
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'user.delete', entity: 'portal_accounts', entity_id: um[1], details: {} } }).catch(() => {});
      return json(res, 200, { ok: true });
    }
    if (p === '/api/provider/merchants' && method === 'GET') {
      const q = cleanSearch(u.searchParams.get('search')); const status = u.searchParams.get('status'); const plan = u.searchParams.get('plan');
      const params = new URLSearchParams(); params.set('select', '*'); params.set('order', 'created_at.desc'); params.set('limit', '200');
      if (status) params.set('status', `eq.${status}`); if (plan) params.set('plan', `eq.${plan}`); if (q) params.set('name', `ilike.*${q}*`);
      let rows = await one(`merchant_stats?${params}`);
      const ids = (rows || []).map(x => x.id);
      const extra = {};
      if (ids.length) { const mrows = await one(`merchants?id=in.(${ids.join(',')})&select=id,archived_at,phone,commercial_reg,category,category_label`); for (const mm of mrows || []) extra[mm.id] = mm; }
      rows = (rows || []).map(x => ({ ...x, archived: !!(extra[x.id] && extra[x.id].archived_at), archived_at: (extra[x.id] && extra[x.id].archived_at) || null, phone: (extra[x.id] && extra[x.id].phone) || null, commercial_reg: (extra[x.id] && extra[x.id].commercial_reg) || null, category: (extra[x.id] && extra[x.id].category) || null, category_label: (extra[x.id] && extra[x.id].category_label) || null }));
      if (u.searchParams.get('include_archived') !== '1') rows = rows.filter(x => !x.archived);
      return json(res, 200, { rows });
    }
    if (p === '/api/provider/merchants' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const name = String(b.name || '').trim(); if (!name) return json(res, 400, { error: 'اسم التاجر مطلوب' });
      const plan = ['seed', 'athar', 'ibdaa', 'chains'].includes(b.plan) ? b.plan : 'seed';
      /* الموقع إلزامي وبدقة حقيقية قبل إنشاء أي سجل — لا إحداثيات افتراضية ولا تاجر يتيم. */
      const obCity = String(b.city || '').trim();
      if (!obCity) return json(res, 400, { error: 'المدينة مطلوبة' });
      const obGeo = parseGeoBody(b, { required: true }); if (obGeo.error) return json(res, 400, { error: obGeo.error });
      /* دخول التاجر بالبريد+كلمة السر (اختياري — إضافة بجانب رمز الدخول، لا استغناء عنه). يُتحقق قبل إنشاء أي سجل. */
      const obEmail = b.email ? normEmail(b.email) : null;
      const obPassword = String(b.password || '');
      if (obEmail || obPassword) {
        if (!obEmail || !obPassword) return json(res, 400, { error: 'أدخل البريد وكلمة المرور معًا، أو اتركهما فارغين' });
        if (obPassword.length < 8) return json(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' });
        const exAcc = await one(`portal_accounts?email=ilike.${encodeURIComponent(obEmail)}&select=id`);
        if (exAcc && exAcc.length) return json(res, 409, { error: 'البريد مستخدم مسبقًا' });
      }
      /* v49: فئة النشاط (اختيارية) + عروض مقترحة تُزرع عند التسجيل */
      const obCat = parseCategoryBody(b); if (obCat.error) return json(res, 400, { error: obCat.error });
      const obDefaults = categoryDefaults(obCat.category);
      const merchant = (await one('merchants', { method: 'POST', prefer: 'return=representation', body: { name, plan, phone: b.phone || null, commercial_reg: b.commercial_reg || null, provider_notes: b.provider_notes || null, status: 'trial', category: obCat.category, category_label: obCat.category_label } }))[0];
      await logAccountEvent(merchant.id, 'trial_started', `provider:${ps.sub}`, null, { plan, source: 'manual_onboard', category: obCat.category });
      const branch = (await one('branches', { method: 'POST', prefer: 'return=representation', body: { merchant_id: merchant.id, name: b.branch_name || 'الفرع الرئيسي', city: obCity, radius_m: 120, circle_message: obDefaults.circle, ...obGeo.geo } }))[0];
      await one('loyalty_programs', { method: 'POST', body: { merchant_id: merchant.id, name: 'كرت البصمة', stamps_required: 8, reward_text: obDefaults.reward } });
      await one('campaigns', { method: 'POST', body: [
        { merchant_id: merchant.id, kind: 'birthday', message_template: 'كل عام وأنت بخير 🎂 هديتك منّا: ختم مضاعف في يوم ميلادك', active: true },
        { merchant_id: merchant.id, kind: 'payday', message_template: obDefaults.payday, active: true },
        { merchant_id: merchant.id, kind: 'national_day', message_template: 'يوم وطني سعيد 🇸🇦 احتفل معنا بمكافأة مضاعفة', active: false },
        { merchant_id: merchant.id, kind: 'founding_day', message_template: 'يوم التأسيس 🌴 جذورنا واحدة — احتفل معنا بهدية خاصة', active: false },
        { merchant_id: merchant.id, kind: 'ramadan_eid', message_template: 'رمضان كريم 🌙 تقبّل الله طاعتكم — عرض موسمي بمناسبة الشهر الفضيل', active: false }
      ] });
      let obSeeded = 0;
      if (Array.isArray(b.seed_offers) && b.seed_offers.length) {
        const seeded = await seedOffersFor(merchant.id, obCat.category, b.seed_offers, null);
        obSeeded = seeded.length;
        if (obSeeded) await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'offers_seeded', entity: 'merchant_offers', entity_id: merchant.id, merchant_id: merchant.id, details: { count: obSeeded, category: obCat.category, source: 'onboard' } } }).catch(() => {});
      }
      const code = 'basma-merchant-' + crypto.randomBytes(16).toString('base64url');
      const obAcc = (await one('portal_accounts', { method: 'POST', prefer: 'return=representation', body: { merchant_id: merchant.id, role: 'merchant', label: name, access_code_hash: keyHash(code), hint_label: b.hint_label ? String(b.hint_label).slice(0, 80) : name, email: obEmail, password_hash: obPassword ? hashPassword(obPassword) : null } }))[0];
      if (obEmail) await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'merchant_credentials_set', entity: 'portal_accounts', entity_id: obAcc.id, merchant_id: merchant.id, details: { email: obEmail, at_creation: true } } }).catch(() => {});
      return json(res, 201, { merchant, branch, access_code: code, login_email: obEmail, seeded_offers: obSeeded, join_url: `${baseUrl(req)}/join/${branch.join_slug}` });
    }
    let m = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})$/);
    if (m && method === 'PATCH') {
      guardCsrf(req); const b = await readBody(req); const patch = {};
      const before = await merchantOr404(m[1]);
      for (const k of ['name', 'phone', 'commercial_reg', 'provider_notes']) if (b[k] !== undefined) patch[k] = b[k] || null;
      if (b.category !== undefined || b.category_label !== undefined) {
        const c = parseCategoryBody(b); if (c.error) return json(res, 400, { error: c.error });
        patch.category = c.category; patch.category_label = c.category_label;
      }
      if (b.plan !== undefined && ['seed', 'athar', 'ibdaa', 'chains'].includes(b.plan)) patch.plan = b.plan;
      if (b.status !== undefined && ['trial', 'active', 'suspended'].includes(b.status)) patch.status = b.status;
      if (b.trial_ends_at !== undefined) patch.trial_ends_at = b.trial_ends_at || null;
      /* استعادة فعلية: archived_at يُصفَر وكان مؤرشفًا → نعيد تفعيل الحسابات ونبطل الجلسات القديمة */
      const restoring = b.archived_at !== undefined && !b.archived_at && !!before.archived_at;
      if (b.archived_at !== undefined) patch.archived_at = b.archived_at || null;
      const rows = await one(`merchants?id=eq.${m[1]}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      if (!rows.length) return json(res, 404, { error: 'التاجر غير موجود' });
      if (restoring) {
        const accs = await one(`portal_accounts?merchant_id=eq.${m[1]}&select=id,session_version`);
        for (const a of accs || []) { await sb(`portal_accounts?id=eq.${a.id}`, { method: 'PATCH', body: { active: true, session_version: (a.session_version || 0) + 1 } }); accountCache.delete(a.id); }
        await one('audit_log', { method: 'POST', body: { actor: 'provider', action: 'merchant_restore', entity: 'merchants', entity_id: m[1], merchant_id: m[1], details: {} } }).catch(() => {});
        await logAccountEvent(m[1], 'restored', `provider:${ps.sub}`, null, {});
      }
      if (patch.status && patch.status !== before.status) await logAccountEvent(m[1], patch.status === 'suspended' ? 'suspended' : (patch.status === 'active' ? 'reactivated' : 'trial_started'), `provider:${ps.sub}`, null, { from: before.status, to: patch.status });
      if (patch.plan && patch.plan !== before.plan) await logAccountEvent(m[1], 'plan_changed', `provider:${ps.sub}`, null, { from: before.plan, to: patch.plan });
      if (patch.trial_ends_at !== undefined && String(patch.trial_ends_at || '') !== String(before.trial_ends_at || '')) await logAccountEvent(m[1], 'trial_extended', `provider:${ps.sub}`, null, { trial_ends_at: patch.trial_ends_at });
      return json(res, 200, { merchant: rows[0], restored: restoring });
    }
    if (m && method === 'DELETE') {
      guardCsrf(req); const mid = m[1]; await merchantOr404(mid);
      /* نؤرشف دون مسح الحالة الأصلية (active/trial) حتى تعود كما كانت عند الاستعادة */
      const rows = await one(`merchants?id=eq.${mid}`, { method: 'PATCH', prefer: 'return=representation', body: { archived_at: new Date().toISOString() } });
      /* أبطل كل جلسات التاجر فورًا عند الأرشفة */
      const accs = await one(`portal_accounts?merchant_id=eq.${mid}&select=id,session_version`);
      for (const a of accs || []) { await sb(`portal_accounts?id=eq.${a.id}`, { method: 'PATCH', body: { active: false, session_version: (a.session_version || 0) + 1 } }); accountCache.delete(a.id); }
      await one('audit_log', { method: 'POST', body: { actor: 'provider', action: 'merchant_archive', entity: 'merchants', entity_id: mid, merchant_id: mid, details: {} } }).catch(() => {});
      await logAccountEvent(mid, 'archived', `provider:${ps.sub}`, null, {});
      return json(res, 200, { ok: true, archived: true, merchant: rows[0] });
    }
    m = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/access-code$/);
    if (m && method === 'POST') {
      guardCsrf(req); const mid = m[1]; const b = await readBody(req).catch(() => ({})); await merchantOr404(mid);
      const code = 'basma-merchant-' + crypto.randomBytes(16).toString('base64url');
      const accs = await one(`portal_accounts?merchant_id=eq.${mid}&role=eq.merchant&select=id,session_version`);
      if (accs.length) {
        /* P1-6: reissuing the code also revokes every existing session for this account. */
        await sb(`portal_accounts?id=eq.${accs[0].id}`, { method: 'PATCH', body: { access_code_hash: keyHash(code), hint_label: b.hint_label ? String(b.hint_label).slice(0, 80) : undefined, active: true, session_version: (accs[0].session_version || 0) + 1 } });
        accountCache.delete(accs[0].id);
      } else {
        await one('portal_accounts', { method: 'POST', body: { merchant_id: mid, role: 'merchant', label: 'التاجر', access_code_hash: keyHash(code), hint_label: b.hint_label ? String(b.hint_label).slice(0, 80) : 'التاجر' } });
      }
      return json(res, 200, { access_code: code });
    }
    /* بيانات دخول التاجر بالبريد+كلمة السر — إضافة بجانب الرمز (الرمز يبقى صالحًا دائمًا).
       أي تعديل يُبطل الجلسات القديمة فورًا (session_version) ولا يمسّ رمز الدخول. */
    m = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/credentials$/);
    if (m && (method === 'GET' || method === 'POST')) {
      const mid = m[1]; await merchantOr404(mid);
      const accs = await one(`portal_accounts?merchant_id=eq.${mid}&role=eq.merchant&select=id,email,password_hash,session_version&order=created_at.asc&limit=1`);
      const acc = accs && accs[0];
      if (method === 'GET') return json(res, 200, { email: (acc && acc.email) || null, has_password: !!(acc && acc.password_hash) });
      guardCsrf(req); const b = await readBody(req);
      const email = b.email !== undefined && b.email !== null && String(b.email).trim() !== '' ? normEmail(b.email) : undefined;
      const password = b.password ? String(b.password) : '';
      if (email === undefined && !password) return json(res, 400, { error: 'أدخل بريدًا أو كلمة مرور جديدة' });
      if (password && password.length < 8) return json(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' });
      if (email) {
        const exAcc = await one(`portal_accounts?email=ilike.${encodeURIComponent(email)}&select=id`);
        if ((exAcc || []).some(x => !acc || x.id !== acc.id)) return json(res, 409, { error: 'البريد مستخدم مسبقًا' });
      }
      let outAcc = acc, newCode = null;
      if (acc) {
        const patch = { session_version: (acc.session_version || 0) + 1 };
        if (email !== undefined) patch.email = email;
        if (password) patch.password_hash = hashPassword(password);
        outAcc = (await one(`portal_accounts?id=eq.${acc.id}`, { method: 'PATCH', prefer: 'return=representation', body: patch }))[0];
        accountCache.delete(acc.id);
      } else {
        /* لا يوجد حساب تاجر (حالة نادرة) — ننشئه بالبريد+كلمة السر مع رمز دخول جديد معًا */
        if (!email || !password) return json(res, 400, { error: 'أدخل البريد وكلمة المرور معًا لإنشاء الحساب' });
        newCode = 'basma-merchant-' + crypto.randomBytes(16).toString('base64url');
        outAcc = (await one('portal_accounts', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, role: 'merchant', label: 'التاجر', email, password_hash: hashPassword(password), access_code_hash: keyHash(newCode), hint_label: 'التاجر' } }))[0];
      }
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'merchant_credentials_set', entity: 'portal_accounts', entity_id: outAcc.id, merchant_id: mid, details: { email: email !== undefined ? email : (acc && acc.email) || null, password_reset: !!password, sessions_revoked: !!acc } } }).catch(() => {});
      return json(res, 200, { ok: true, email: outAcc.email || null, has_password: !!outAcc.password_hash, access_code: newCode || undefined });
    }
    m = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/customers$/);
    if (m && method === 'GET') {
      const rows = await one(`customer_directory?merchant_id=eq.${m[1]}&select=first_name,status,tier,stamps_count,source,branch_name,last_visit_at&order=created_at.desc&limit=50`);
      return json(res, 200, { rows });
    }
    /* ----- v49: إدارة المزوّد لعروض تاجر قائم (قائمة/إنشاء/زرع/تعديل/حذف) ----- */
    m = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/offers$/);
    if (m && (method === 'GET' || method === 'POST')) {
      const mid = m[1]; const mm = await merchantOr404(mid);
      if (method === 'GET') {
        const rows = await one(`merchant_offers?merchant_id=eq.${mid}&select=*&order=created_at.desc`);
        const today = riyadhDateStr(); const dec = (rows || []).map(r => decorateOffer(r, today));
        return json(res, 200, { rows: dec, stats: offerStats(dec), category: mm.category || null, category_label: mm.category_label || null, cap: OFFER_CAP });
      }
      guardCsrf(req); const b = await readBody(req);
      if (await countOffers(mid) >= OFFER_CAP) return json(res, 403, { error: `بلغت حد العروض (${OFFER_CAP}) — احذف عروضًا قديمة أولًا` });
      const f = buildOfferFields(b, null); if (f.error) return json(res, 400, { error: f.error });
      const rb = await resolveOfferBranch(mid, b.branch_id); if (rb.error) return json(res, 400, { error: rb.error });
      const row = (await one('merchant_offers', { method: 'POST', prefer: 'return=representation', body: { merchant_id: mid, ...f.fields, branch_id: rb.value } }))[0];
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'offer_create', entity: 'merchant_offers', entity_id: row.id, merchant_id: mid, details: { type: row.type, title: row.title, by: 'provider' } } }).catch(() => {});
      return json(res, 201, { offer: decorateOffer(row, riyadhDateStr()) });
    }
    m = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/offers\/seed$/);
    if (m && method === 'POST') {
      guardCsrf(req); const mid = m[1]; const mm = await merchantOr404(mid); const b = await readBody(req);
      const keys = Array.isArray(b.keys) ? b.keys.map(String) : [];
      if (!keys.length) return json(res, 400, { error: 'اختر عرضًا واحدًا على الأقل للزرع' });
      const room = OFFER_CAP - await countOffers(mid);
      if (room <= 0) return json(res, 403, { error: `بلغت حد العروض (${OFFER_CAP}) — احذف عروضًا قديمة أولًا` });
      const seeded = await seedOffersFor(mid, mm.category, keys.slice(0, room), null);
      if (!seeded.length) return json(res, 400, { error: 'لا عروض مطابقة لفئة هذا التاجر — حدّد الفئة أولًا' });
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'offers_seeded', entity: 'merchant_offers', entity_id: mid, merchant_id: mid, details: { count: seeded.length, category: mm.category, source: 'manual' } } }).catch(() => {});
      return json(res, 201, { seeded: seeded.length, offers: seeded.map(r => decorateOffer(r, riyadhDateStr())) });
    }
    m = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/offers\/([0-9a-f-]{36})$/);
    if (m && (method === 'PATCH' || method === 'DELETE')) {
      guardCsrf(req); const mid = m[1]; await merchantOr404(mid);
      const existing = await one(`merchant_offers?merchant_id=eq.${mid}&id=eq.${m[2]}&select=*`);
      if (!existing.length) return json(res, 404, { error: 'العرض غير موجود' });
      if (method === 'DELETE') {
        await one(`merchant_offers?merchant_id=eq.${mid}&id=eq.${m[2]}`, { method: 'DELETE' });
        await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'offer_delete', entity: 'merchant_offers', entity_id: m[2], merchant_id: mid, details: { title: existing[0].title, by: 'provider' } } }).catch(() => {});
        return json(res, 200, { ok: true });
      }
      const b = await readBody(req);
      const f = buildOfferFields(b, existing[0]); if (f.error) return json(res, 400, { error: f.error });
      const branchPatch = {};
      if (b.branch_id !== undefined) { const rb = await resolveOfferBranch(mid, b.branch_id); if (rb.error) return json(res, 400, { error: rb.error }); branchPatch.branch_id = rb.value; }
      const rows = await one(`merchant_offers?merchant_id=eq.${mid}&id=eq.${m[2]}`, { method: 'PATCH', prefer: 'return=representation', body: { ...f.fields, ...branchPatch, updated_at: new Date().toISOString() } });
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'offer_update', entity: 'merchant_offers', entity_id: m[2], merchant_id: mid, details: { fields: Object.keys(f.fields), by: 'provider' } } }).catch(() => {});
      return json(res, 200, { offer: decorateOffer(rows[0], riyadhDateStr()) });
    }
    /* ----- سلطة المزوّد العليا: إدارة مصفوفة الباقات/المزايا + سجلّ تدقيق المنصّة ----- */
    /* ----- تحليلات الخصوصية للمزود: تجميعات فقط (لا بيانات شخصية) ----- */
    if (p === '/api/provider/analytics' && method === 'GET') {
      const days = Math.min(Math.max(Number(u.searchParams.get('days') || 30), 1), 90);
      const since = new Date(Date.now() - (days - 1) * DAY_MS).toISOString().slice(0, 10);
      const rows = (await one(`analytics_events?day=gte.${since}&select=day,path,event,plan,ref_host,visitor_hash&limit=100000`)) || [];
      const byDay = new Map(), pathCount = new Map(), refCount = new Map(), planCount = new Map();
      const funnel = { pageview: 0, plan_view: 0, signup_start: 0, checkout_start: 0, signup_complete: 0 };
      const dayVisitors = new Map();
      for (const r of rows) {
        if (funnel[r.event] != null) funnel[r.event]++;
        const d = byDay.get(r.day) || { day: r.day, pageviews: 0, visitors: 0 };
        if (r.event === 'pageview') d.pageviews++;
        byDay.set(r.day, d);
        const vs = dayVisitors.get(r.day) || new Set(); if (r.visitor_hash) vs.add(r.visitor_hash); dayVisitors.set(r.day, vs);
        if (r.event === 'pageview') pathCount.set(r.path, (pathCount.get(r.path) || 0) + 1);
        if (r.ref_host) refCount.set(r.ref_host, (refCount.get(r.ref_host) || 0) + 1);
        if (r.plan && (r.event === 'plan_view' || r.event === 'signup_start')) planCount.set(r.plan, (planCount.get(r.plan) || 0) + 1);
      }
      let visitors = 0; for (const [, set] of dayVisitors) visitors += set.size;
      const series = []; for (let i = 0; i < days; i++) { const day = new Date(Date.now() - (days - 1 - i) * DAY_MS).toISOString().slice(0, 10); const d = byDay.get(day) || { day, pageviews: 0 }; series.push({ day, pageviews: d.pageviews, visitors: (dayVisitors.get(day) || new Set()).size }); }
      const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ key: k, count: v }));
      const pageviews = funnel.pageview;
      const totals = { pageviews, visitors, events: rows.length, signup_start: funnel.signup_start, signup_complete: funnel.signup_complete, conversion: pageviews ? Math.round(funnel.signup_start / pageviews * 100) : 0 };
      return json(res, 200, { days, since, totals, series, funnel, top_paths: top(pathCount, 10), top_refs: top(refCount, 10), by_plan: top(planCount, 4) });
    }
    if (p === '/api/provider/plans' && method === 'GET') {
      const rows = await one('plan_features?select=plan,feature_key,enabled&order=plan.asc,feature_key.asc');
      const matrix = {}; for (const pl of PROVIDER_PLANS) matrix[pl] = {};
      for (const r of rows || []) if (matrix[r.plan]) matrix[r.plan][r.feature_key] = r.enabled;
      return json(res, 200, { plans: PROVIDER_PLANS, features: PROVIDER_FEATURES, matrix, status: FEATURE_STATUS, branch_cap: BRANCH_CAP });
    }
    if (p === '/api/provider/plans' && method === 'PUT') {
      guardCsrf(req); const b = await readBody(req);
      const plan = String(b.plan || ''), key = String(b.feature_key || ''), enabled = !!b.enabled;
      if (!PROVIDER_PLANS.includes(plan)) return json(res, 400, { error: 'باقة غير صالحة' });
      if (!PROVIDER_FEATURES.includes(key)) return json(res, 400, { error: 'ميزة غير صالحة' });
      await one('plan_features?on_conflict=plan,feature_key', { method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body: { plan, feature_key: key, enabled } });
      await one('audit_log', { method: 'POST', body: { actor: 'provider', action: 'plan_feature_set', entity: 'plan_features', entity_id: plan + ':' + key, details: { plan, feature_key: key, enabled } } }).catch(() => {});
      return json(res, 200, { ok: true, plan, feature_key: key, enabled });
    }
    /* ----- الدفعة 2: حوكمة الميزات الحصرية لكل تاجر (منح/سحب/تلقائي) ----- */
    let mfo = p.match(/^\/api\/provider\/merchants\/([0-9a-f-]{36})\/features$/);
    if (mfo && method === 'GET') {
      const mm = await merchantOr404(mfo[1]);
      const [effective, defaults, overrides] = await Promise.all([
        featuresFor(mm.plan, mm.id),
        featuresFor(mm.plan),
        one(`merchant_feature_overrides?merchant_id=eq.${mm.id}&select=*&order=feature_key.asc`)
      ]);
      return json(res, 200, { merchant_id: mm.id, plan: mm.plan, effective, plan_defaults: defaults, overrides: overrides || [], catalog: VIRAL_FEATURES, all_features: PROVIDER_FEATURES });
    }
    if (mfo && method === 'PUT') {
      guardCsrf(req); const b = await readBody(req);
      const mm = await merchantOr404(mfo[1]);
      const key = String(b.feature_key || '');
      if (!PROVIDER_FEATURES.includes(key)) return json(res, 400, { error: 'ميزة غير صالحة' });
      const mode = String(b.mode || 'auto');
      if (!['auto', 'grant', 'revoke'].includes(mode)) return json(res, 400, { error: 'وضع غير صالح' });
      if (mode === 'auto') {
        await sb(`merchant_feature_overrides?merchant_id=eq.${mm.id}&feature_key=eq.${encodeURIComponent(key)}`, { method: 'DELETE' });
      } else {
        let expires = null;
        if (b.expires_at) { const d = new Date(b.expires_at); if (isNaN(d.getTime())) return json(res, 400, { error: 'تاريخ انتهاء غير صالح' }); expires = d.toISOString(); }
        await one('merchant_feature_overrides?on_conflict=merchant_id,feature_key', { method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body: { merchant_id: mm.id, feature_key: key, mode, expires_at: expires, note: String(b.note || '').slice(0, 300) || null, granted_by: ps.sub, updated_at: new Date().toISOString() } });
      }
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'merchant_feature_override', entity: 'merchant_feature_overrides', entity_id: mm.id + ':' + key, merchant_id: mm.id, details: { feature_key: key, mode, expires_at: b.expires_at || null } } }).catch(() => {});
      const effective = await featuresFor(mm.plan, mm.id);
      return json(res, 200, { ok: true, feature_key: key, mode, effective });
    }
    if (p === '/api/provider/audit' && method === 'GET') {
      const limit = Math.min(Number(u.searchParams.get('limit') || 100), 200);
      const action = u.searchParams.get('action'), mid = u.searchParams.get('merchant_id');
      const params = new URLSearchParams(); params.set('select', '*'); params.set('order', 'at.desc'); params.set('limit', String(limit));
      if (action) params.set('action', `eq.${action}`); if (mid) params.set('merchant_id', `eq.${mid}`);
      const rows = await one(`audit_log?${params}`); return json(res, 200, { rows });
    }
    /* ----- A3: طلبات حذف البيانات (PDPL) — عرض وتنفيذ التجهيل ----- */
    if (p === '/api/provider/deletion-requests' && method === 'GET') {
      const st = u.searchParams.get('status');
      const params = new URLSearchParams(); params.set('select', '*'); params.set('order', 'created_at.desc'); params.set('limit', '200');
      if (st && ['pending', 'processed', 'rejected'].includes(st)) params.set('status', `eq.${st}`);
      const rows = await one(`deletion_requests?${params}`);
      return json(res, 200, { rows: rows || [], pending: (rows || []).filter(x => x.status === 'pending').length });
    }
    let pdel = p.match(/^\/api\/provider\/deletion-requests\/([0-9a-f-]{36})\/(process|reject)$/);
    if (pdel && method === 'POST') {
      guardCsrf(req); /* N1: حماية CSRF لمسار تنفيذ/رفض طلب الحذف */
      const rows = await one(`deletion_requests?id=eq.${pdel[1]}&select=*`); const dr = rows && rows[0];
      if (!dr) return json(res, 404, { error: 'الطلب غير موجود' });
      if (dr.status !== 'pending') return json(res, 400, { error: 'الطلب مُعالج مسبقًا' });
      if (pdel[2] === 'reject') {
        const upd = (await one(`deletion_requests?id=eq.${dr.id}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'rejected', processed_at: new Date().toISOString(), processed_by: `provider:${ps.sub}` } }))[0];
        await soft('deletion.reject.audit', () => one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'data_deletion_rejected', entity: 'deletion_request', entity_id: dr.ref, details: { contact: dr.contact } } }));
        return json(res, 200, { request: upd });
      }
      /* تنفيذ التجهيل: إيجاد العملاء المطابقين (جوال/بريد) عبر كل التجار وتجهيل هويتهم مع إبقاء الإحصاء */
      const contact = String(dr.contact || '').trim();
      let phone = null, email = null;
      try { phone = normPhone(contact); } catch {}
      if (contact.includes('@')) { try { email = normEmail(contact); } catch {} }
      const ors = [];
      if (phone) ors.push(`phone.eq.${encodeURIComponent(phone)}`);
      if (email) ors.push(`email.ilike.${encodeURIComponent(email)}`);
      let matched = [];
      if (ors.length) matched = await one(`customers?or=(${ors.join(',')})&select=id,merchant_id`) || [];
      for (const c of matched) {
        await sb(`customers?id=eq.${c.id}`, { method: 'PATCH', body: { first_name: 'عميل محذوف', phone: null, email: null, phone_hash: null, status: 'deleted', birthday: null, favorite_item: null, contact_consent: false, location_consent: false, push_consent: false } });
      }
      const upd = (await one(`deletion_requests?id=eq.${dr.id}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'processed', matched_customers: matched.length, processed_at: new Date().toISOString(), processed_by: `provider:${ps.sub}` } }))[0];
      await soft('deletion.process.audit', () => one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'data_deletion_processed', entity: 'deletion_request', entity_id: dr.ref, details: { contact: dr.contact, matched: matched.length } } }));
      return json(res, 200, { request: upd, matched: matched.length });
    }
    /* ----- Task-46: مركز الحسابات والتفعيل + التذاكر + روابط الدفع ----- */
    if (p === '/api/provider/accounts' && method === 'GET') {
      const q = cleanSearch(u.searchParams.get('search')); const plan = u.searchParams.get('plan'); const cycle = u.searchParams.get('cycle'); const state = u.searchParams.get('state');
      const params = new URLSearchParams(); params.set('select', '*'); params.set('order', 'created_at.desc'); params.set('limit', '200');
      if (plan) params.set('plan', `eq.${plan}`); if (q) params.set('name', `ilike.*${q}*`);
      let ms = await one(`merchants?${params}`) || [];
      if (u.searchParams.get('include_archived') !== '1') ms = ms.filter(x => !x.archived_at);
      const ids = ms.map(x => x.id);
      let stats = [], pays = [], accs = [], tcks = [], evs = [];
      if (ids.length) {
        const inq = ids.join(',');
        [stats, pays, accs, tcks, evs] = await Promise.all([
          one(`merchant_stats?id=in.(${inq})&select=id,customers_total,cards_active,stamps_today,links_activated`),
          one(`payment_requests?merchant_id=in.(${inq})&select=id,merchant_id,ref,status,amount,plan,billing_cycle,created_at,invoice_no&order=created_at.desc`),
          one(`portal_accounts?merchant_id=in.(${inq})&select=id,merchant_id,role,active`),
          one(`support_tickets?merchant_id=in.(${inq})&select=id,merchant_id,status,priority`),
          one(`account_events?merchant_id=in.(${inq})&select=merchant_id,type,created_at&order=created_at.desc&limit=1000`)
        ]);
      }
      const now = new Date(); const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      const rows = ms.map(m => {
        const st = (stats || []).find(x => x.id === m.id) || {};
        const mp = (pays || []).filter(x => x.merchant_id === m.id);
        const lastConfirmed = mp.find(x => x.status === 'confirmed') || null;
        const lastAny = mp[0] || null;
        const pending = mp.filter(x => x.status === 'pending').length;
        const users = (accs || []).filter(x => x.merchant_id === m.id && x.role !== 'provider').length;
        const openTickets = (tcks || []).filter(x => x.merchant_id === m.id && (x.status === 'open' || x.status === 'in_progress')).length;
        const lastEvent = (evs || []).find(x => x.merchant_id === m.id) || null;
        let account_state = m.status;
        if (m.archived_at) account_state = 'archived';
        else if (m.status === 'suspended') account_state = 'suspended';
        else if (m.status === 'trial') account_state = 'trial';
        else if (m.plan === 'seed') account_state = 'free';
        else if (m.subscription_ends_at && new Date(m.subscription_ends_at) < now) account_state = 'expired';
        else account_state = 'active';
        const ends = m.status === 'trial' ? m.trial_ends_at : m.subscription_ends_at;
        const expiring = ends && new Date(ends) > now && (new Date(ends).getTime() - now.getTime()) <= 7 * 86400000;
        return { ...m, archived: !!m.archived_at, customers_total: st.customers_total || 0, cards_active: st.cards_active || 0, users_count: users, open_tickets: openTickets, pending_payments: pending, last_payment: lastConfirmed || lastAny, last_event: lastEvent, account_state, expiring_soon: !!expiring, ends_at: ends || null };
      }).filter(r => (!state || r.account_state === state) && (!cycle || r.subscription_cycle === cycle));
      const allPays = pays || [];
      const statsOut = {
        total: rows.length,
        active: rows.filter(r => r.account_state === 'active' || r.account_state === 'free').length,
        trial: rows.filter(r => r.account_state === 'trial').length,
        pending_transfers: allPays.filter(r => r.status === 'pending').length,
        expiring_7d: rows.filter(r => r.expiring_soon).length,
        revenue_month: allPays.filter(r => r.status === 'confirmed' && new Date(r.created_at).getTime() >= monthStart).reduce((a, r) => a + Number(r.amount || 0), 0),
        activations_month: (evs || []).filter(e => ['activated','renewed','trial_started'].includes(e.type) && new Date(e.created_at).getTime() >= monthStart).length,
        open_tickets: (tcks || []).filter(t => t.status === 'open' || t.status === 'in_progress').length
      };
      return json(res, 200, { rows, stats: statsOut });
    }
    let acm = p.match(/^\/api\/provider\/accounts\/([0-9a-f-]{36})$/);
    if (acm && method === 'GET') {
      const m = await merchantOr404(acm[1]);
      const [stats, payments, events, users, tickets, audit, branches, links] = await Promise.all([
        one(`merchant_stats?id=eq.${m.id}&select=*`),
        one(`payment_requests?merchant_id=eq.${m.id}&select=*&order=created_at.desc&limit=50`),
        one(`account_events?merchant_id=eq.${m.id}&select=*&order=created_at.desc&limit=50`),
        one(`portal_accounts?merchant_id=eq.${m.id}&select=id,role,label,email,active,last_login_at,created_at&order=created_at.asc`),
        one(`support_tickets?merchant_id=eq.${m.id}&select=*&order=last_message_at.desc&limit=50`),
        one(`audit_log?merchant_id=eq.${m.id}&select=*&order=at.desc&limit=50`),
        one(`branches?merchant_id=eq.${m.id}&select=id,name,city,active`),
        one(`payment_links?merchant_id=eq.${m.id}&select=*&order=created_at.desc&limit=20`)
      ]);
      return json(res, 200, { merchant: m, stats: (stats || [])[0] || {}, payments: payments || [], events: events || [], users: users || [], tickets: tickets || [], audit: audit || [], branches: branches || [], payment_links: links || [] });
    }
    acm = p.match(/^\/api\/provider\/accounts\/([0-9a-f-]{36})\/payment-link$/);
    if (acm && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const m = await merchantOr404(acm[1]);
      const plan = PROVIDER_PLANS.includes(b.plan) ? b.plan : m.plan;
      const cycle = b.billing_cycle === 'yearly' ? 'yearly' : 'monthly';
      const days = Math.max(1, Math.min(90, Number(b.expires_days || 30)));
      const note = String(b.note || '').trim().slice(0, 300) || null;
      const link = (await one('payment_links', { method: 'POST', prefer: 'return=representation', body: { merchant_id: m.id, plan, billing_cycle: cycle, note, created_by: ps.sub, expires_at: addDaysISO(new Date(), days) } }))[0];
      await logAccountEvent(m.id, 'payment_link_created', `provider:${ps.sub}`, null, { plan, cycle, link_id: link.id });
      const url = `${baseUrl(req)}/pay?link=${link.token}`;
      const amount = planAmount(plan, cycle);
      const message = `السلام عليكم،\nهذا رابط دفع باقة ${PLANS[plan].ar} (${cycle === 'yearly' ? 'سنوي' : 'شهري'}) بمبلغ ${amount} ر.س لنشاط ${m.name}:\n${url}\nبعد التحويل أرفق رقم الحوالة والإيصال ليتم التفعيل بعد المراجعة.`;
      return json(res, 201, { link, url, amount, message });
    }
    acm = p.match(/^\/api\/provider\/accounts\/([0-9a-f-]{36})\/payment-links$/);
    if (acm && method === 'GET') { await merchantOr404(acm[1]); const rows = await one(`payment_links?merchant_id=eq.${acm[1]}&select=*&order=created_at.desc&limit=50`); return json(res, 200, { rows: rows || [] }); }
    acm = p.match(/^\/api\/provider\/accounts\/([0-9a-f-]{36})\/extend-trial$/);
    if (acm && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const m = await merchantOr404(acm[1]);
      const days = Math.max(1, Math.min(30, Number(b.days || 7)));
      if (m.status !== 'trial') return json(res, 400, { error: 'تمديد التجربة متاح للحسابات التجريبية فقط' });
      const base = m.trial_ends_at && new Date(m.trial_ends_at) > new Date() ? new Date(m.trial_ends_at) : new Date();
      const ends = addDaysISO(base, days);
      const rows = await one(`merchants?id=eq.${m.id}`, { method: 'PATCH', prefer: 'return=representation', body: { trial_ends_at: ends } });
      await logAccountEvent(m.id, 'trial_extended', `provider:${ps.sub}`, null, { days, trial_ends_at: ends });
      return json(res, 200, { merchant: rows[0], trial_ends_at: ends });
    }
    if (p === '/api/provider/activations' && method === 'GET') {
      const mid = u.searchParams.get('merchant_id'); const type = u.searchParams.get('type');
      const params = new URLSearchParams(); params.set('select', '*'); params.set('order', 'created_at.desc'); params.set('limit', '200');
      if (mid) params.set('merchant_id', `eq.${mid}`); if (type) params.set('type', `eq.${type}`);
      const rows = await one(`account_events?${params}`) || [];
      const ids = [...new Set(rows.map(r => r.merchant_id))]; let mmap = {};
      if (ids.length) { const ms = await one(`merchants?id=in.(${ids.join(',')})&select=id,name`); for (const m of ms || []) mmap[m.id] = m.name; }
      return json(res, 200, { rows: rows.map(r => ({ ...r, merchant_name: mmap[r.merchant_id] || '—' })) });
    }
    if (p === '/api/provider/tickets' && method === 'GET') {
      const status = u.searchParams.get('status'); const priority = u.searchParams.get('priority'); const mid = u.searchParams.get('merchant_id'); const q = cleanSearch(u.searchParams.get('search'));
      const params = new URLSearchParams(); params.set('select', '*'); params.set('order', 'last_message_at.desc'); params.set('limit', '200');
      if (status) params.set('status', `eq.${status}`); if (priority) params.set('priority', `eq.${priority}`); if (mid) params.set('merchant_id', `eq.${mid}`);
      let rows = await one(`support_tickets?${params}`) || [];
      const ids = [...new Set(rows.map(r => r.merchant_id))]; let mmap = {};
      if (ids.length) { const ms = await one(`merchants?id=in.(${ids.join(',')})&select=id,name`); for (const m of ms || []) mmap[m.id] = m.name; }
      rows = rows.map(r => ({ ...r, merchant_name: mmap[r.merchant_id] || '—' })).filter(r => !q || r.subject.includes(q) || r.ref.includes(q) || r.merchant_name.includes(q));
      const stats = { total: rows.length, open: rows.filter(r => r.status === 'open').length, in_progress: rows.filter(r => r.status === 'in_progress').length, urgent: rows.filter(r => r.priority === 'urgent' || r.priority === 'high').length, resolved: rows.filter(r => r.status === 'resolved' || r.status === 'closed').length };
      return json(res, 200, { rows, stats });
    }
    let pt = p.match(/^\/api\/provider\/tickets\/([0-9a-f-]{36})$/);
    if (pt && method === 'GET') {
      const rows = await one(`support_tickets?id=eq.${pt[1]}&select=*`); const ticket = rows && rows[0];
      if (!ticket) return json(res, 404, { error: 'التذكرة غير موجودة' });
      const [messages, ms] = await Promise.all([one(`ticket_messages?ticket_id=eq.${ticket.id}&select=*&order=created_at.asc`), one(`merchants?id=eq.${ticket.merchant_id}&select=id,name,plan,status`)]);
      return json(res, 200, { ticket, messages: messages || [], merchant: (ms || [])[0] || null });
    }
    if (pt && method === 'PATCH') {
      guardCsrf(req); const b = await readBody(req);
      const rows = await one(`support_tickets?id=eq.${pt[1]}&select=*`); const ticket = rows && rows[0];
      if (!ticket) return json(res, 404, { error: 'التذكرة غير موجودة' });
      const patch = { updated_at: new Date().toISOString() };
      if (b.status !== undefined) { if (!['open','in_progress','resolved','closed'].includes(b.status)) return json(res, 400, { error: 'حالة غير صالحة' }); Object.assign(patch, ticketStatusPatch(b.status)); }
      if (b.priority !== undefined) { if (!['low','normal','high','urgent'].includes(b.priority)) return json(res, 400, { error: 'أولوية غير صالحة' }); patch.priority = b.priority; }
      const upd = (await one(`support_tickets?id=eq.${ticket.id}`, { method: 'PATCH', prefer: 'return=representation', body: patch }))[0];
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'ticket.update', entity: 'support_tickets', entity_id: ticket.id, merchant_id: ticket.merchant_id, details: patch } }).catch(() => {});
      return json(res, 200, { ticket: upd });
    }
    pt = p.match(/^\/api\/provider\/tickets\/([0-9a-f-]{36})\/messages$/);
    if (pt && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const body = String(b.body || '').trim().slice(0, 4000);
      if (body.length < 2) return json(res, 400, { error: 'اكتب ردًا أولًا' });
      const rows = await one(`support_tickets?id=eq.${pt[1]}&select=*`); const ticket = rows && rows[0];
      if (!ticket) return json(res, 404, { error: 'التذكرة غير موجودة' });
      const msg = (await one('ticket_messages', { method: 'POST', prefer: 'return=representation', body: { ticket_id: ticket.id, author_role: 'provider', author_id: ps.sub, author_label: 'مزود الخدمة', body } }))[0];
      const patch = { last_message_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      if (ticket.status === 'open') patch.status = 'in_progress';
      await one(`support_tickets?id=eq.${ticket.id}`, { method: 'PATCH', body: patch });
      await one('audit_log', { method: 'POST', body: { actor: `provider:${ps.sub}`, action: 'ticket.reply', entity: 'support_tickets', entity_id: ticket.id, merchant_id: ticket.merchant_id, details: {} } }).catch(() => {});
      return json(res, 201, { message: msg });
    }
    return json(res, 404, { error: 'not_found' });
  }

  /* ----- Staff / الكاشير (معزول: صلاحيات تشغيلية فقط — ختم/استبدال/بحث، لا إعدادات ولا تصدير) ----- */
  if (p.startsWith('/api/staff/')) {
    const s = await requireRole(req, 'staff'); const mid = s.merchant_id;
    const merchant = await merchantOr404(mid);
    if (merchant.status === 'suspended' || merchant.archived_at) return json(res, 403, { error: 'حساب المتجر موقوف' });
    /* صلاحية الكاشير مشتقة من باقة التاجر: إن أُلغيت ميزة الفريق تُغلق واجهته فورًا */
    await requireFeature(merchant, 'team_roles', 'أدوار الفريق لم تعد متاحة في باقة المتجر');
    if (p === '/api/staff/me' && method === 'GET') return json(res, 200, { role: 'staff', label: s.label, merchant: publicMerchant(merchant) });
    if (p === '/api/staff/overview' && method === 'GET') {
      const rows = await one(`merchant_stats?id=eq.${mid}&select=stamps_today,redemptions_today,customers_total,cards_active`);
      const x = rows && rows[0] || {};
      return json(res, 200, { merchant: publicMerchant(merchant), stats: { stamps_today: x.stamps_today || 0, redemptions_today: x.redemptions_today || 0, customers_total: x.customers_total || 0, cards_active: x.cards_active || 0 } });
    }
    if (p === '/api/staff/customers' && method === 'GET') {
      const q = cleanSearch(u.searchParams.get('search'));
      if (!q) return json(res, 200, { rows: [] });
      const params = new URLSearchParams(); params.set('merchant_id', `eq.${mid}`);
      params.set('select', 'id,first_name,status,tier,stamps_count,stamps_required,reward_text,card_id,card_status,origin_branch_id');
      params.set('or', searchOr(q)); params.set('order', 'last_visit_at.desc.nullslast'); params.set('limit', '20');
      const rows = await scoped(mid, `customer_directory?${params}`);
      return json(res, 200, { rows: rows || [] });
    }
    let ssv = p.match(/^\/api\/staff\/customers\/([0-9a-f-]{36})\/stamps$/);
    if (ssv && method === 'GET') {
      const row = await customerRow(mid, ssv[1]);
      if (!row || !row.card_id) return json(res, 200, { rows: [] });
      const rows = await scoped(mid, `stamps?card_id=eq.${row.card_id}&merchant_id=eq.${mid}&select=id,created_at,source,voided_at&order=created_at.desc&limit=15`);
      return json(res, 200, { rows: rows || [] });
    }
    ssv = p.match(/^\/api\/staff\/stamps\/([0-9a-f-]{36})\/void$/);
    if (ssv && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const out = await voidStamp(mid, ssv[1], `staff:${s.sub}`, b.reason, { todayOnly: true });
      return json(res, 200, { ok: true, ...out });
    }
    if (p === '/api/staff/stamps' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); b.source = 'pos';
      const r = await applyStamp(mid, b, req); return json(res, r.status, r.body);
    }
    if (p === '/api/staff/redemptions' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const r = await applyRedemption(mid, b, req); return json(res, r.status, r.body);
    }
    if (p === '/api/staff/birthday-gifts/redeem' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const r = await redeemBirthdayGift(mid, b.code, `staff:${s.sub}`);
      if (r.status === 200) await one('audit_log', { method: 'POST', body: { actor: `staff:${s.sub}`, action: 'birthday_gift_redeem', entity: 'birthday_gifts', entity_id: r.body.gift.id, merchant_id: mid, details: { code: r.body.gift.code, gift_type: r.body.gift.gift_type } } }).catch(() => {});
      return json(res, r.status, r.body);
    }

    /* ── v82: الطابور الحي — تشغيل من شاشة الكاشير (نفس منطق التاجر، بلا إعدادات) ── */
    if (p.startsWith('/api/staff/queue')) {
      await requireFeature(merchant, 'live_queue', 'الطابور الحي غير متاح في باقة المتجر');
      if (p === '/api/staff/queue/settings' && method === 'GET') return lqSettingsGet(res, merchant);
      if (p === '/api/staff/queue' && method === 'GET') return lqList(res, { mid, u });
      if (p === '/api/staff/queue/customer' && method === 'GET') return lqLookupPhone(req, res, { mid, u });
      if (p === '/api/staff/queue/orders' && method === 'POST') {
        guardCsrf(req); const b = await readBody(req);
        return lqCreate(req, res, { mid, actor: `staff:${s.sub}`, body: b });
      }
      const ql = p.match(/^\/api\/staff\/queue\/orders\/([0-9a-f-]{36})\/loyalty$/);
      if (ql && method === 'POST') {
        guardCsrf(req);
        return lqManualStamp(res, { mid, actor: `staff:${s.sub}`, id: ql[1] });
      }
      const qm = p.match(/^\/api\/staff\/queue\/orders\/([0-9a-f-]{36})\/(status|reissue|notify)$/);
      if (qm && method === 'POST') {
        guardCsrf(req); const b = await readBody(req);
        if (qm[2] === 'reissue') return lqReissue(req, res, { mid, actor: `staff:${s.sub}`, id: qm[1] });
        if (qm[2] === 'notify') return lqRenotify(req, res, { mid, actor: `staff:${s.sub}`, id: qm[1] });
        return lqSetStatus(req, res, { mid, actor: `staff:${s.sub}`, id: qm[1], to: String(b.status || ''), reason: b.reason });
      }
      return json(res, 404, { error: 'not_found' });
    }
    return json(res, 404, { error: 'not_found' });
  }

  /* ----- POS / تكامل نقاط البيع — مصادقة بمفتاح API (Authorization: Bearer basma-api-…) -----
     لا كوكي ولا guardCsrf هنا: ترويسة Bearer لا يرسلها المتصفح تلقائيًا ⇒ لا سطح CSRF.
     الصلاحيات تشغيلية فقط (ختم/استبدال/قراءة عملاء) ومقيّدة بمتجر المفتاح، بنفس منطق الكاشير. */
  /* الويبهوك له مساره العام الخاص (توقيع HMAC بدل مفتاح Bearer) — يُستثنى من كتلة POS. */
  if (p.startsWith('/api/pos/') && !p.startsWith('/api/pos/webhook/')) {
    const auth = String(req.headers.authorization || '');
    const km = auth.match(/^Bearer\s+(basma-api-[A-Za-z0-9_-]{20,64})\s*$/);
    if (!km) return json(res, 401, { error: 'مفتاح API مطلوب — Authorization: Bearer basma-api-…' });
    const ip = clientIp(req); const now = Date.now();
    const bad = posBadIp.get(ip) || { n: 0, reset: now + 60000 };
    if (now > bad.reset) { bad.n = 0; bad.reset = now + 60000; }
    if (bad.n >= 30) return json(res, 429, { error: 'محاولات كثيرة، انتظر قليلًا' });
    const keys = await one(`merchant_api_keys?key_hash=eq.${keyHash(km[1])}&active=eq.true&select=*`);
    const k = keys && keys[0];
    if (!k) { bad.n++; posBadIp.set(ip, bad); return json(res, 401, { error: 'مفتاح API غير صالح أو مُلغى' }); }
    const rec = posRate.get(k.id) || { n: 0, reset: now + 60000 };
    if (now > rec.reset) { rec.n = 0; rec.reset = now + 60000; }
    if (rec.n >= 240) return json(res, 429, { error: 'تجاوزت حد الطلبات لهذا المفتاح (240/دقيقة)' });
    rec.n++; posRate.set(k.id, rec);
    const mid = k.merchant_id;
    const merchant = await merchantOr404(mid);
    if (merchant.status === 'suspended' || merchant.archived_at) return json(res, 403, { error: 'حساب المتجر موقوف' });
    await requireFeature(merchant, 'api_access', 'وصول API لم يعد متاحًا في باقة المتجر');
    await requireFeature(merchant, 'pos_integrations', 'تكامل POS لم يعد متاحًا في باقة المتجر');
    const last = posUsedAt.get(k.id) || 0;
    if (now - last > 60000) { posUsedAt.set(k.id, now); sb(`merchant_api_keys?id=eq.${k.id}&merchant_id=eq.${mid}`, { method: 'PATCH', body: { last_used_at: new Date(now).toISOString() } }).catch(() => {}); }
    if (p === '/api/pos/me' && method === 'GET') return json(res, 200, { merchant: publicMerchant(merchant), key: { id: k.id, label: k.label, key_prefix: k.key_prefix } });
    if (p === '/api/pos/customers' && method === 'GET') {
      const q = cleanSearch(u.searchParams.get('search'));
      if (!q) return json(res, 200, { rows: [] });
      const params = new URLSearchParams(); params.set('merchant_id', `eq.${mid}`);
      params.set('select', 'id,first_name,status,tier,stamps_count,stamps_required,reward_text,card_id,card_status,origin_branch_id');
      params.set('or', searchOr(q)); params.set('order', 'last_visit_at.desc.nullslast'); params.set('limit', '20');
      const rows = await scoped(mid, `customer_directory?${params}`);
      return json(res, 200, { rows: rows || [] });
    }
    if (p === '/api/pos/stamps' && method === 'POST') {
      const b = await readBody(req); b.source = 'pos';
      const r = await applyStamp(mid, b, req); return json(res, r.status, r.body);
    }
    if (p === '/api/pos/redemptions' && method === 'POST') {
      const b = await readBody(req); const r = await applyRedemption(mid, b, req); return json(res, r.status, r.body);
    }
    /* الدفعة 3: استقبال طلب كامل من الكاشير/المتجر — ختم تلقائي + تعلّم بصمة الذوق */
    if (p === '/api/pos/orders' && method === 'POST') {
      const b = await readBody(req);
      const provider = String(b.provider || 'generic').toLowerCase();
      if (!POS_PROVIDERS[provider]) return json(res, 400, { error: 'مزوّد غير مدعوم' });
      const conns = await one(`pos_connections?merchant_id=eq.${mid}&provider=eq.${provider}&select=*`);
      const conn = conns && conns[0];
      const norm = normalizePosOrder(provider, b.order || b);
      const out = await ingestPosOrder(mid, conn || null, norm, { provider });
      return json(res, out.duplicate ? 200 : 201, out);
    }
    if (p === '/api/pos/orders' && method === 'GET') {
      const rows = await one(`pos_orders?merchant_id=eq.${mid}&select=id,provider,external_id,status,total,created_at&order=created_at.desc&limit=50`);
      return json(res, 200, { rows: rows || [] });
    }
    return json(res, 404, { error: 'not_found' });
  }

  /* ----- Customer app (معزول: جوال + OTP، كوكي basma_customer) ----- */
  if (p.startsWith('/api/customer/')) {
    if (p === '/api/customer/otp/request' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req);
      const isEmail = !b.phone && !!b.email;
      const phone = isEmail ? null : normPhone(b.phone);
      const email = isEmail ? normEmail(b.email) : null;
      if (!phone && !email) return json(res, 400, { error: 'أدخل جوالًا أو بريدًا' });
      const destKey = isEmail ? `email:${email}` : `phone:${phone}`;
      const ok1 = await one('rpc/bump_otp_throttle', { method: 'POST', body: { p_key: destKey, p_max: 5, p_window: '15 minutes' } });
      if (ok1 === false) return json(res, 429, { error: 'محاولات كثيرة، انتظر قليلًا' });
      const ipOk = await one('rpc/bump_otp_throttle', { method: 'POST', body: { p_key: `ip:${clientIp(req)}`, p_max: 10, p_window: '1 hour' } });
      if (ipOk === false) return json(res, 429, { error: 'محاولات كثيرة، انتظر قليلًا' });
      const code = otpCode(); const now = Date.now();
      if (isEmail) {
        if (!DEV_EMAIL && !emailSenderConfigured()) return json(res, 503, { error: 'خدمة البريد غير مُهيّأة' });
        await sb(`customer_otps?email=eq.${encodeURIComponent(email)}&channel=eq.email&consumed_at=is.null`, { method: 'PATCH', body: { consumed_at: new Date(now).toISOString() } });
        await one('customer_otps', { method: 'POST', body: { email, channel: 'email', code_hash: keyHash(code), expires_at: new Date(now + 600000).toISOString() } });
        const out = { ok: true, expires_in: 600, channel: 'email' };
        if (DEV_EMAIL) { out.dev_code = code; out.delivery = 'dev'; }
        else { try { await sendEmail(email, 'رمز الدخول إلى بصمة إبداع', `<p>رمز الدخول: <b>${code}</b></p><p>صالح لمدة 10 دقائق. لا تشاركه مع أحد.</p>`, `رمز الدخول: ${code} — صالح 10 دقائق`); out.delivery = 'email'; } catch { return json(res, 503, { error: 'تعذر إرسال الرمز، حاول لاحقًا' }); } }
        return json(res, 200, out);
      }
      if (!DEV_OTP && !whatsappConfigured() && !process.env.SMS_WEBHOOK_URL) return json(res, 503, { error: 'خدمة الرسائل غير مُهيّأة' });
      await sb(`customer_otps?phone=eq.${encodeURIComponent(phone)}&consumed_at=is.null`, { method: 'PATCH', body: { consumed_at: new Date(now).toISOString() } });
      await one('customer_otps', { method: 'POST', body: { phone, channel: 'phone', code_hash: keyHash(code), expires_at: new Date(now + 600000).toISOString() } });
      const out = { ok: true, expires_in: 600 };
      if (DEV_OTP) { out.dev_code = code; out.delivery = 'dev'; }
      else { try { out.delivery = await deliverOtp(phone, code); } catch { return json(res, 503, { error: 'تعذر إرسال الرمز، حاول لاحقًا' }); } }
      return json(res, 200, out);
    }
    if (p === '/api/customer/otp/verify' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const code = String(b.code || '').trim();
      if (!/^\d{6}$/.test(code)) return json(res, 400, { error: 'أدخل الرمز المكوّن من 6 أرقام' });
      const isEmail = !b.phone && !!b.email;
      const phone = isEmail ? null : normPhone(b.phone);
      const email = isEmail ? normEmail(b.email) : null;
      if (!phone && !email) return json(res, 400, { error: 'أدخل جوالًا أو بريدًا' });
      const filter = isEmail ? `email=eq.${encodeURIComponent(email)}&channel=eq.email` : `phone=eq.${encodeURIComponent(phone)}`;
      const rows = await one(`customer_otps?${filter}&consumed_at=is.null&order=created_at.desc&limit=1&select=*`);
      const otp = rows && rows[0]; if (!otp) return json(res, 400, { error: 'اطلب رمزًا أولًا' });
      if (new Date(otp.expires_at) < new Date()) return json(res, 400, { error: 'انتهت صلاحية الرمز، اطلب رمزًا جديدًا' });
      if (otp.attempts >= 5) return json(res, 429, { error: 'محاولات كثيرة، اطلب رمزًا جديدًا' });
      if (otp.code_hash !== keyHash(code)) { await sb(`customer_otps?id=eq.${otp.id}`, { method: 'PATCH', body: { attempts: otp.attempts + 1 } }); return json(res, 401, { error: 'الرمز غير صحيح' }); }
      await sb(`customer_otps?id=eq.${otp.id}`, { method: 'PATCH', body: { consumed_at: new Date().toISOString() } });
      setCustomerSession(res, req, isEmail ? email : phone, isEmail ? 'email' : 'phone');
      return json(res, 200, { ok: true, phone: isEmail ? null : phone, email: isEmail ? email : null, channel: isEmail ? 'email' : 'phone' });
    }
    /* Task-41: الرابط السحري بالدخول عبر الإيميل (ضغطة واحدة، صالح 15 دقيقة، لمرة واحدة). */
    if (p === '/api/customer/magic/request' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const email = normEmail(b.email);
      const ok1 = await one('rpc/bump_otp_throttle', { method: 'POST', body: { p_key: `magic:${email}`, p_max: 5, p_window: '15 minutes' } });
      if (ok1 === false) return json(res, 429, { error: 'محاولات كثيرة، انتظر قليلًا' });
      const ipOk = await one('rpc/bump_otp_throttle', { method: 'POST', body: { p_key: `ip:${clientIp(req)}`, p_max: 10, p_window: '1 hour' } });
      if (ipOk === false) return json(res, 429, { error: 'محاولات كثيرة، انتظر قليلًا' });
      if (!DEV_EMAIL && !emailSenderConfigured()) return json(res, 503, { error: 'خدمة البريد غير مُهيّأة' });
      const token = crypto.randomBytes(24).toString('base64url'); const now = Date.now();
      await sb(`customer_otps?email=eq.${encodeURIComponent(email)}&channel=eq.magic&consumed_at=is.null`, { method: 'PATCH', body: { consumed_at: new Date(now).toISOString() } });
      await one('customer_otps', { method: 'POST', body: { email, channel: 'magic', code_hash: keyHash(token), expires_at: new Date(now + 900000).toISOString() } });
      const link = `${baseUrl(req)}/app.html?magic=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
      const out = { ok: true, expires_in: 900 };
      if (DEV_EMAIL) { out.dev_link = link; out.delivery = 'dev'; }
      else { try { await sendEmail(email, 'رابط الدخول إلى بصمة إبداع', `<p>اضغط للدخول إلى كروتك:</p><p><a href="${link}">${link}</a></p><p>صالح 15 دقيقة ولمرة واحدة.</p>`, link); out.delivery = 'email'; } catch { return json(res, 503, { error: 'تعذر إرسال الرابط، حاول لاحقًا' }); } }
      return json(res, 200, out);
    }
    if (p === '/api/customer/magic/verify' && method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const email = normEmail(b.email); const token = String(b.token || '').trim();
      if (!token) return json(res, 400, { error: 'الرابط غير صالح' });
      const rows = await one(`customer_otps?email=eq.${encodeURIComponent(email)}&channel=eq.magic&consumed_at=is.null&order=created_at.desc&limit=1&select=*`);
      const otp = rows && rows[0]; if (!otp) return json(res, 400, { error: 'الرابط غير صالح أو مستخدم' });
      if (new Date(otp.expires_at) < new Date()) return json(res, 400, { error: 'انتهت صلاحية الرابط، اطلب رابطًا جديدًا' });
      if (otp.code_hash !== keyHash(token)) return json(res, 401, { error: 'الرابط غير صالح' });
      await sb(`customer_otps?id=eq.${otp.id}`, { method: 'PATCH', body: { consumed_at: new Date().toISOString() } });
      setCustomerSession(res, req, email, 'email');
      return json(res, 200, { ok: true, email, channel: 'email' });
    }
    if (p === '/api/customer/logout' && method === 'POST') { guardCsrf(req); clearCustomerSession(res); return json(res, 200, { ok: true }); }
    let cw = p.match(/^\/api\/customer\/wallet\/google\/([0-9a-f-]{36})$/);
    if (cw && method === 'GET') {
      const cs = requireCustomer(req);
      const rows = await one(`customer_wallet?card_id=eq.${cw[1]}&${custFilter(cs)}&select=*`);
      const card = rows && rows[0]; if (!card) return json(res, 404, { error: 'الكرت غير موجود' });
      if (!wallet.config().enabled) return json(res, 200, { enabled: false, reason: 'not_configured' });
      const cm = await merchantOr404(card.merchant_id);
      try {
        const payload = await walletPayload(card.merchant_id, card);
        const out = await wallet.saveUrl({ merchant: cm, origin: baseUrl(req), card: payload.card, branches: payload.branches });
        return json(res, 200, { enabled: true, ...out });
      } catch (e) { return json(res, 200, { enabled: false, reason: String(e.code || e.message) }); }
    }
    let sw = p.match(/^\/api\/customer\/wallet\/samsung\/([0-9a-f-]{36})$/);
    if (sw && method === 'GET') {
      const cs = requireCustomer(req);
      const rows = await one(`customer_wallet?card_id=eq.${sw[1]}&${custFilter(cs)}&select=*`);
      const card = rows && rows[0]; if (!card) return json(res, 404, { error: 'الكرت غير موجود' });
      if (!samsung.config().enabled) return json(res, 200, { enabled: false, reason: 'not_configured' });
      const cm = await merchantOr404(card.merchant_id);
      try {
        const payload = await walletPayload(card.merchant_id, card);
        const out = samsung.saveUrl({ merchant: cm, origin: baseUrl(req), branches: payload.branches, card: payload.card });
        return json(res, 200, { enabled: true, ...out });
      } catch (e) { return json(res, 200, { enabled: false, reason: String(e.code || e.message) }); }
    }
    if ((p === '/api/customer/me' || p === '/api/customer/cards') && method === 'GET') {
      const s = requireCustomer(req);
      const cards = await one(`customer_wallet?${custFilter(s)}&select=*&order=card_updated_at.desc`);
      const mids = [...new Set((cards || []).map(c => c.merchant_id))];
      const arts = mids.length ? await one(`merchants?id=in.(${mids.join(',')})&select=id,card_image_url,card_image_updated_at`) : [];
      const artMap = {}; for (const a of arts || []) artMap[a.id] = a;
      const withArt = (cards || []).map(c => ({ ...c, card_image_url: (artMap[c.merchant_id] && artMap[c.merchant_id].card_image_url) || null, card_image_updated_at: (artMap[c.merchant_id] && artMap[c.merchant_id].card_image_updated_at) || null }));
      return json(res, 200, { phone: s.channel === 'email' ? null : s.sub, email: s.channel === 'email' ? s.sub : null, channel: s.channel || 'phone', identifier: s.sub, name: (cards[0] && cards[0].first_name) || null, cards: withArt });
    }
    /* ----- v57: اشتراكات إشعارات الويب ----- */
    if (p === '/api/customer/push/config' && method === 'GET') {
      const s = requireCustomer(req);
      const cards = await one(`customer_wallet?${custFilter(s)}&select=card_id&limit=50`);
      const n = (cards || []).length;
      return json(res, 200, { ...pushConfig(), cards: n });
    }
    if (p === '/api/customer/push/subscribe' && method === 'POST') {
      guardCsrf(req); const s = requireCustomer(req);
      if (!push.enabled) return json(res, 503, { error: 'الإشعارات غير مُهيّأة بعد' });
      const b = await readBody(req);
      const sub = b && b.subscription ? b.subscription : null;
      const ep = sub && String(sub.endpoint || '').trim();
      const keys = (sub && sub.keys) || {};
      if (!ep || !keys.p256dh || !keys.auth) return json(res, 400, { error: 'بيانات الاشتراك ناقصة' });
      if (!/^https:\/\//.test(ep)) return json(res, 400, { error: 'نقطة اشتراك غير صالحة' });
      /* نربط الاشتراك بأول كرت لهذا العميل (أو بالكرت المحدد) */
      const cards = await one(`customer_wallet?${custFilter(s)}&select=customer_id,merchant_id,card_id,first_name`);
      const wanted = b.card_id ? (cards || []).find(c => c.card_id === b.card_id) : (cards || [])[0];
      if (!wanted) return json(res, 404, { error: 'لا كرت لهذا الحساب' });
      const row = {
        merchant_id: wanted.merchant_id, customer_id: wanted.customer_id, card_id: wanted.card_id,
        endpoint: ep, p256dh: String(keys.p256dh), auth: String(keys.auth),
        ua: String(req.headers['user-agent'] || '').slice(0, 200), lang: (b.lang === 'en' ? 'en' : 'ar'),
        active: true, fail_count: 0, order_only: false, order_id: null
      };
      const saved = await one('push_subscriptions?on_conflict=endpoint', { method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body: row });
      return json(res, 201, { ok: true, id: (saved && saved[0] && saved[0].id) || null });
    }
    if (p === '/api/customer/push/unsubscribe' && method === 'POST') {
      guardCsrf(req); const s = requireCustomer(req);
      const b = await readBody(req);
      const ep = String((b && b.endpoint) || '').trim();
      if (!ep) return json(res, 400, { error: 'نقطة الاشتراك مطلوبة' });
      /* نُعطّل الاشتراك فقط إن كان يخصّ هذا العميل — لا يستطيع أحد تعطيل اشتراك غيره. */
      const mine = await one(`push_subscriptions?endpoint=eq.${encodeURIComponent(ep)}&select=id,customer_id,merchant_id`);
      if (!mine || !mine.length) return json(res, 200, { ok: true, removed: 0 });
      const cards = await one(`customer_wallet?${custFilter(s)}&select=customer_id,merchant_id`);
      const ok = (cards || []).some(c => c.customer_id === mine[0].customer_id && c.merchant_id === mine[0].merchant_id);
      if (!ok) return json(res, 403, { error: 'غير مسموح' });
      await sb(`push_subscriptions?id=eq.${mine[0].id}`, { method: 'PATCH', body: { active: false } });
      return json(res, 200, { ok: true, removed: 1 });
    }
    if (p === '/api/customer/push/test' && method === 'POST') {
      guardCsrf(req); const s = requireCustomer(req);
      if (!push.enabled) return json(res, 503, { error: 'الإشعارات غير مُهيّأة بعد' });
      const cards = await one(`customer_wallet?${custFilter(s)}&select=customer_id,merchant_id`);
      if (!cards || !cards.length) return json(res, 404, { error: 'لا كرت' });
      const r = await pushToCustomer(cards[0].merchant_id, cards[0].customer_id, { kind: 'test', title: 'إشعار تجريبي ✅', body: 'الإشعارات تعمل — سنخبرك عند اقتراب مكافأتك.', url: '/app.html' });
      return json(res, 200, { ok: r.sent > 0, ...r });
    }
    let m = p.match(/^\/api\/customer\/card\/([0-9a-f-]{36})\/(consent|activate)$/);
    if (m && method === 'POST') {
      guardCsrf(req); const s = requireCustomer(req);
      const rows = await one(`customer_wallet?card_id=eq.${m[1]}&${custFilter(s)}&select=customer_id,card_id`);
      const card = rows && rows[0]; if (!card) return json(res, 404, { error: 'الكرت غير موجود' });
      const b = await readBody(req);
      if (m[2] === 'consent') {
        const patch = { location_consent: !!b.location_consent, push_consent: !!b.location_consent, contact_consent: !!b.contact_consent };
        if (b.birthday !== undefined) patch.birthday = normBirthday(b.birthday); /* العميل يضيف/يعدّل ميلاده من التطبيق */
        if (b.offers_personalized !== undefined) patch.offers_personalized = !!b.offers_personalized; /* v51 خ-3: إيقاف/تفعيل العرض المقترح حسب الذوق */
        await sb(`customers?id=eq.${card.customer_id}`, { method: 'PATCH', body: patch });
      } else {
        const now = new Date().toISOString();
        await sb(`customers?id=eq.${card.customer_id}`, { method: 'PATCH', body: { status: 'active', activated_at: now } });
        await sb(`wallet_cards?id=eq.${card.card_id}`, { method: 'PATCH', body: { status: 'active' } });
      }
      return json(res, 200, { ok: true });
    }
    /* الدفعة 1: إشارة «دخول الدائرة» من جهاز العميل (بموافقة صريحة، بلا إحداثيات) */
    let ce = p.match(/^\/api\/customer\/card\/([0-9a-f-]{36})\/circle\/enter$/);
    if (ce && method === 'POST') {
      guardCsrf(req); const cs = requireCustomer(req);
      const rows = await one(`customer_wallet?card_id=eq.${ce[1]}&${custFilter(cs)}&select=card_id,merchant_id,origin_branch_id,location_consent,push_consent`);
      const card = rows && rows[0]; if (!card) return json(res, 404, { error: 'الكرت غير موجود' });
      if (!card.location_consent || !card.push_consent) return json(res, 403, { error: 'التنبيه يتطلب موافقة الموقع والإشعارات' });
      const b = await readBody(req).catch(() => ({}));
      const bid = b.branch_id || card.origin_branch_id;
      const brs = bid ? await one(`branches?id=eq.${bid}&merchant_id=eq.${card.merchant_id}&select=id,active,weekly_cap,quiet_hours`) : [];
      const br = brs && brs[0];
      if (!br || !br.active) return json(res, 400, { error: 'الفرع غير متاح' });
      if (Number(br.weekly_cap) === 0) return json(res, 200, { ok: true, logged: false, reason: 'cap_zero' });
      if (br.quiet_hours && inQuietHours()) return json(res, 200, { ok: true, logged: false, reason: 'quiet_hours' });
      const weekAgo = new Date(Date.now() - 7 * DAY_MS).toISOString();
      const capN = Number(br.weekly_cap || 1);
      const cnt = await one(`circle_events?card_id=eq.${card.card_id}&branch_id=eq.${bid}&event_type=eq.enter&created_at=gte.${weekAgo}&select=id&limit=${capN}`);
      if ((cnt || []).length >= capN) return json(res, 200, { ok: true, logged: false, reason: 'weekly_cap' });
      await logCircleEvent(card.merchant_id, card.card_id, bid, 'enter');
      const flash = await maybeClaimFlash(card.merchant_id, card.card_id, bid);
      return json(res, 200, { ok: true, logged: true, flash_offers: flash });
    }
    m = p.match(/^\/api\/customer\/card\/([0-9a-f-]{36})$/);
    if (m && method === 'GET') {
      const s = requireCustomer(req);
      const rows = await one(`customer_wallet?card_id=eq.${m[1]}&${custFilter(s)}&select=*`);
      const card = rows && rows[0]; if (!card) return json(res, 404, { error: 'الكرت غير موجود' });
      const [stamps, reds] = await Promise.all([
        one(`stamps?card_id=eq.${card.card_id}&select=created_at,source&order=created_at.desc&limit=60`),
        one(`redemptions?card_id=eq.${card.card_id}&select=created_at,reward_text&order=created_at.desc&limit=30`)
      ]);
      const timeline = [...(stamps || []).map(x => ({ at: x.created_at, kind: 'stamp', source: x.source })), ...(reds || []).map(x => ({ at: x.created_at, kind: 'redeem', text: x.reward_text }))].sort((a, b) => String(b.at).localeCompare(String(a.at)));
      /* موقع الفرع لزر «الاتجاهات» في واجهة العميل — إحداثيات فقط، بلا أي بيانات حساسة. */
      let branch = null;
      if (card.origin_branch_id) {
        const br = await one(`branches?id=eq.${card.origin_branch_id}&select=id,name,city,address,lat,lng,active,radius_m`);
        const x = br && br[0];
        if (x && x.active) branch = { id: x.id, name: x.name, city: x.city, address: x.address || null, lat: x.lat, lng: x.lng, radius_m: x.radius_m };
      }
      const cm = await one(`merchants?id=eq.${card.merchant_id}&select=card_image_url,card_image_updated_at,category,category_label`);
      /* الدفعة 1: تسجيل «فتح» إن سبقه «دخول» بموافقة خلال 48 ساعة */
      try {
        const since = new Date(Date.now() - 48 * 3600000).toISOString();
        const ent = await one(`circle_events?card_id=eq.${card.card_id}&event_type=eq.enter&created_at=gte.${since}&select=id&limit=1`);
        if (ent && ent.length && card.location_consent) await logCircleEvent(card.merchant_id, card.card_id, card.origin_branch_id, 'open');
      } catch {}
      const extras = await cardWalletExtras(card.merchant_id, { card_id: card.card_id, first_name: card.first_name, stamps_count: card.stamps_count, stamps_required: card.stamps_required, reward_text: card.reward_text });
      let viral = {}; try { const mm = await merchantOr404(card.merchant_id); const ff = await featuresFor(mm.plan, mm.id); viral = { gift_stamps: !!ff.gift_stamps, group_challenges: !!ff.group_challenges, referrals: !!ff.referrals, rewards_market: !!ff.rewards_market }; } catch {}
      /* هدية الميلاد النشطة لهذا العام (قسيمة issued أو أختام applied) — تظهر للعميل في كرته. */
      let birthday_gift = null;
      try {
        const yr = Number(riyadhDateStr().slice(0, 4));
        const bg = await one(`birthday_gifts?customer_id=eq.${card.customer_id}&year=eq.${yr}&select=*&limit=1`);
        const g = bg && bg[0];
        if (g && g.status !== 'redeemed' && (!g.expires_at || new Date(g.expires_at) >= new Date())) birthday_gift = g;
      } catch {}
      /* v51: عروض المتجر النشطة + المقترح حسب الذوق + الخاطف الحيّ — تظهر للعميل في تطبيقه. */
      const offersBundle = await customerOffersBundle(card.merchant_id, card.customer_id, card.card_id, card.origin_branch_id);
      return json(res, 200, { card: { ...card, circle_message: extras.circle_message }, timeline, branch, card_image_url: (cm && cm[0] && cm[0].card_image_url) || null, card_image_updated_at: (cm && cm[0] && cm[0].card_image_updated_at) || null, category: (cm && cm[0] && cm[0].category) || null, category_label: (cm && cm[0] && cm[0].category_label) || null, viral_features: viral, birthday_gift, offers: offersBundle.offers, recommended_offer: offersBundle.recommended_offer, flash_offers: offersBundle.flash_offers, offers_personalized: offersBundle.offers_personalized, wallet: { google_enabled: wallet.config().enabled, samsung_enabled: samsung.config().enabled } });
    }
    /* ===== الدفعة 2: النمو الفيروسي (تطبيق العميل) ===== */
    const custCard = async (cs, id) => { const r = await one(`customer_wallet?card_id=eq.${id}&${custFilter(cs)}&select=*`); return r && r[0]; };
    const custFeat = async (card, key) => { const m = await merchantOr404(card.merchant_id); return featuresFor(m.plan, m.id).then(f => !!f[key]); };
    /* إهداء ختم: ينشئ رابط هدية ويخصم ختمًا من الرصيد */
    let cg = p.match(/^\/api\/customer\/card\/([0-9a-f-]{36})\/gift$/);
    if (cg && method === 'POST') {
      guardCsrf(req); const cs = requireCustomer(req); const card = await custCard(cs, cg[1]);
      if (!card) return json(res, 404, { error: 'الكرت غير موجود' });
      if (!(await custFeat(card, 'gift_stamps'))) return json(res, 403, { error: 'إهداء الأختام غير متاح لهذا المتجر' });
      if ((card.stamps_count || 0) < 1) return json(res, 400, { error: 'رصيدك لا يكفي للإهداء (تحتاج ختمًا واحدًا)' });
      const b = await readBody(req).catch(() => ({}));
      const weekAgo = new Date(Date.now() - 7 * DAY_MS).toISOString();
      const recent = await one(`gift_stamps?from_customer_id=eq.${card.customer_id}&created_at=gte.${weekAgo}&select=id`);
      if ((recent || []).length >= 3) return json(res, 429, { error: 'بلغت حد الإهداء الأسبوعي (3)' });
      const ok = await one('rpc/fn_spend_stamps', { method: 'POST', body: { p_card_id: card.card_id, p_amount: 1 } });
      if (ok !== true) return json(res, 400, { error: 'رصيدك لا يكفي للإهداء' });
      const token = viralToken();
      const row = (await one('gift_stamps', { method: 'POST', prefer: 'return=representation', body: { merchant_id: card.merchant_id, from_customer_id: card.customer_id, from_card_id: card.card_id, token, to_name: String(b.to_name || '').slice(0, 60) || null, expires_at: new Date(Date.now() + 7 * DAY_MS).toISOString() } }))[0];
      return json(res, 201, { gift: row, gift_url: `${baseUrl(req)}/gift/${token}`, balance: (card.stamps_count || 0) - 1 });
    }
    /* الإحالة: احصل/أنشئ رمز إحالتك */
    let cr = p.match(/^\/api\/customer\/card\/([0-9a-f-]{36})\/referral$/);
    if (cr && method === 'GET') {
      const cs = requireCustomer(req); const card = await custCard(cs, cr[1]);
      if (!card) return json(res, 404, { error: 'الكرت غير موجود' });
      if (!(await custFeat(card, 'referrals'))) return json(res, 403, { error: 'الإحالة غير متاحة لهذا المتجر' });
      let refs = await one(`referrals?merchant_id=eq.${card.merchant_id}&referrer_customer_id=eq.${card.customer_id}&referee_customer_id=is.null&select=*&limit=1`);
      let ref = refs && refs[0];
      if (!ref) ref = (await one('referrals', { method: 'POST', prefer: 'return=representation', body: { merchant_id: card.merchant_id, referrer_customer_id: card.customer_id, code: refCode() } }))[0];
      const all = await one(`referrals?merchant_id=eq.${card.merchant_id}&referrer_customer_id=eq.${card.customer_id}&select=status`);
      const stats = { invited: (all || []).length, joined: (all || []).filter(x => x.status !== 'pending').length, rewarded: (all || []).filter(x => x.status === 'rewarded').length };
      return json(res, 200, { code: ref.code, referral_url: `${baseUrl(req)}/r/${ref.code}`, stats });
    }
    /* التحديات: المتاحة لكرت العميل + حالة الانضمام */
    let cch = p.match(/^\/api\/customer\/card\/([0-9a-f-]{36})\/challenges$/);
    if (cch && method === 'GET') {
      const cs = requireCustomer(req); const card = await custCard(cs, cch[1]);
      if (!card) return json(res, 404, { error: 'الكرت غير موجود' });
      if (!(await custFeat(card, 'group_challenges'))) return json(res, 403, { error: 'التحديات غير متاحة لهذا المتجر' });
      const chs = await one(`challenges?merchant_id=eq.${card.merchant_id}&status=eq.active&ends_at=gte.${new Date().toISOString()}&select=*&order=created_at.desc`);
      const mine = await one(`challenge_members?customer_id=eq.${card.customer_id}&select=challenge_id`);
      const joined = new Set((mine || []).map(x => x.challenge_id));
      const out = [];
      for (const ch of chs || []) { const pr = await challengeProgress(card.merchant_id, ch); out.push({ ...ch, progress: pr.total, members: pr.members, joined: joined.has(ch.id) }); }
      return json(res, 200, { rows: out });
    }
    let cj = p.match(/^\/api\/customer\/card\/([0-9a-f-]{36})\/challenges\/([0-9a-f-]{36})\/join$/);
    if (cj && method === 'POST') {
      guardCsrf(req); const cs = requireCustomer(req); const card = await custCard(cs, cj[1]);
      if (!card) return json(res, 404, { error: 'الكرت غير موجود' });
      if (!(await custFeat(card, 'group_challenges'))) return json(res, 403, { error: 'التحديات غير متاحة لهذا المتجر' });
      const chs = await one(`challenges?id=eq.${cj[2]}&merchant_id=eq.${card.merchant_id}&status=eq.active&select=*`); const ch = chs && chs[0];
      if (!ch) return json(res, 404, { error: 'التحدّي غير متاح' });
      await one('challenge_members?on_conflict=challenge_id,customer_id', { method: 'POST', prefer: 'resolution=merge-duplicates', body: { challenge_id: ch.id, merchant_id: card.merchant_id, customer_id: card.customer_id, card_id: card.card_id } });
      return json(res, 200, { ok: true, joined: true });
    }
    /* سوق المكافآت: الكتالوج + الرصيد */
    let crw = p.match(/^\/api\/customer\/card\/([0-9a-f-]{36})\/rewards$/);
    if (crw && method === 'GET') {
      const cs = requireCustomer(req); const card = await custCard(cs, crw[1]);
      if (!card) return json(res, 404, { error: 'الكرت غير موجود' });
      if (!(await custFeat(card, 'rewards_market'))) return json(res, 403, { error: 'سوق المكافآت غير متاح لهذا المتجر' });
      const items = await one(`reward_items?merchant_id=eq.${card.merchant_id}&active=eq.true&select=*&order=sort.asc,created_at.asc`);
      return json(res, 200, { balance: card.stamps_count || 0, rows: items || [] });
    }
    let crd = p.match(/^\/api\/customer\/card\/([0-9a-f-]{36})\/rewards\/([0-9a-f-]{36})\/redeem$/);
    if (crd && method === 'POST') {
      guardCsrf(req); const cs = requireCustomer(req); const card = await custCard(cs, crd[1]);
      if (!card) return json(res, 404, { error: 'الكرت غير موجود' });
      if (!(await custFeat(card, 'rewards_market'))) return json(res, 403, { error: 'سوق المكافآت غير متاح لهذا المتجر' });
      const items = await one(`reward_items?id=eq.${crd[2]}&merchant_id=eq.${card.merchant_id}&active=eq.true&select=*`); const item = items && items[0];
      if (!item) return json(res, 404, { error: 'المكافأة غير متاحة' });
      if (item.daily_limit) {
        const dayStart = new Date(riyadhDateStr() + 'T00:00:00+03:00'); /* بداية اليوم بتوقيت الرياض */
        const today = await one(`reward_redemptions?reward_item_id=eq.${item.id}&created_at=gte.${dayStart.toISOString()}&status=neq.cancelled&select=id`);
        if ((today || []).length >= item.daily_limit) return json(res, 429, { error: 'بلغت هذه المكافأة حدّها اليومي' });
      }
      const ok = await one('rpc/fn_spend_stamps', { method: 'POST', body: { p_card_id: card.card_id, p_amount: item.cost } });
      if (ok !== true) return json(res, 400, { error: `رصيدك لا يكفي (تحتاج ${item.cost} ختمًا)` });
      const row = (await one('reward_redemptions', { method: 'POST', prefer: 'return=representation', body: { merchant_id: card.merchant_id, reward_item_id: item.id, customer_id: card.customer_id, card_id: card.card_id, cost: item.cost, code: rewardCode() } }))[0];
      syncWalletPass(card.merchant_id, { card_id: card.card_id, first_name: card.first_name, stamps_count: (card.stamps_count || 0) - item.cost, stamps_required: card.stamps_required, reward_text: card.reward_text });
      return json(res, 201, { redemption: row, reward_name: item.name, balance: (card.stamps_count || 0) - item.cost });
    }
    return json(res, 404, { error: 'not_found' });
  }

  /* ----- محافظ الجوال: Google Wallet + حالة الربط ----- */
  let wm = p.match(/^\/api\/public\/wallet\/google\/([a-f0-9]{32})$/);
  if (wm && method === 'GET') {
    const links = await one(`card_links?token=eq.${wm[1]}&select=*`); const link = links && links[0];
    if (!link) return json(res, 404, { error: 'الرابط غير موجود' });
    if (link.status !== 'active' || new Date(link.expires_at) < new Date()) return json(res, 410, { error: 'انتهت صلاحية الرابط، اطلب رابطًا جديدًا' });
    const merchant = await merchantOr404(link.merchant_id);
    if (!wallet.config().enabled) return json(res, 200, { enabled: false, reason: 'not_configured' });
    const row = await customerRow(link.merchant_id, link.customer_id);
    if (!row || !row.card_id) return json(res, 404, { error: 'لا يوجد كرت لهذا العميل' });
    try {
      const payload = await walletPayload(link.merchant_id, row);
      const out = await wallet.saveUrl({ merchant, origin: baseUrl(req), card: payload.card, branches: payload.branches });
      return json(res, 200, { enabled: true, ...out });
    } catch (e) { return json(res, 200, { enabled: false, reason: String(e.code || e.message) }); }
  }
  let sm = p.match(/^\/api\/public\/wallet\/samsung\/([a-f0-9]{32})$/);
  if (sm && method === 'GET') {
    const links = await one(`card_links?token=eq.${sm[1]}&select=*`); const link = links && links[0];
    if (!link) return json(res, 404, { error: 'الرابط غير موجود' });
    if (link.status !== 'active' || new Date(link.expires_at) < new Date()) return json(res, 410, { error: 'انتهت صلاحية الرابط، اطلب رابطًا جديدًا' });
    const merchant = await merchantOr404(link.merchant_id);
    if (!samsung.config().enabled) return json(res, 200, { enabled: false, reason: 'not_configured' });
    const row = await customerRow(link.merchant_id, link.customer_id);
    if (!row || !row.card_id) return json(res, 404, { error: 'لا يوجد كرت لهذا العميل' });
    try {
      const payload = await walletPayload(link.merchant_id, row);
      const out = samsung.saveUrl({ merchant, origin: baseUrl(req), branches: payload.branches, card: payload.card });
      return json(res, 200, { enabled: true, ...out });
    } catch (e) { return json(res, 200, { enabled: false, reason: String(e.code || e.message) }); }
  }

  /* ----- Public plans / bank accounts / bank-transfer payment requests (Task-40) ----- */
  if (p === '/api/public/plans' && method === 'GET') {
    const feats = {}; for (const pl of PROVIDER_PLANS) feats[pl] = await featuresFor(pl);
    const plans = PROVIDER_PLANS.map(k => ({ key: k, name: PLANS[k].ar, name_en: PLANS[k].en, monthly: PLANS[k].monthly, yearly: PLANS[k].yearly, tag: PLANS[k].tag_ar, tag_en: PLANS[k].tag_en, features: feats[k] }));
    return json(res, 200, { plans, features: PROVIDER_FEATURES, status: FEATURE_STATUS, trial_days: TRIAL_DAYS, currency: 'SAR' });
  }
  if (p === '/api/public/bank-accounts' && method === 'GET') {
    return json(res, 200, { accounts: (await one('bank_accounts?active=eq.true&select=*&order=sort.asc,created_at.asc')) || [] });
  }
  /* ----- Task-44 Part A: البانرات النشطة للوحة المتجر (عام) ----- */
  if (p === '/api/public/banners' && method === 'GET') {
    const mid = u.searchParams.get('merchant_id') || '';
    const rows = (await one('promo_banners?active=eq.true&select=*&order=slide_order.asc')) || [];
    const now = new Date();
    const live = rows.filter(r => {
      if (r.starts_at && new Date(r.starts_at) > now) return false;
      if (r.expires_at && new Date(r.expires_at) < now) return false;
      if (r.target_merchant_id && r.target_merchant_id !== mid) return false;
      return true;
    });
    const carousel = live.filter(r => r.display_type === 'carousel').sort((a, b) => a.slide_order - b.slide_order);
    const spotlight = live.filter(r => r.display_type === 'spotlight').sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0] || null;
    return json(res, 200, { carousel, spotlight });
  }
  /* ----- Task-44: التحقق من كود الخصم (عام) ----- */
  if (p === '/api/public/discount/validate' && method === 'POST') {
    guardCsrf(req);
    const ip = clientIp(req); const now = Date.now(); const rec = discountIp.get(ip) || { n: 0, reset: now + 3600000 };
    if (now > rec.reset) { rec.n = 0; rec.reset = now + 3600000; } if (rec.n >= 30) return json(res, 429, { error: 'محاولات كثيرة، حاول لاحقًا' }); rec.n++; discountIp.set(ip, rec);
    const b = await readBody(req).catch(() => ({}));
    const plan = PROVIDER_PLANS.includes(b.plan) ? b.plan : 'seed';
    const cycle = b.billing_cycle === 'yearly' ? 'yearly' : 'monthly';
    const base = planAmount(plan, cycle);
    const r = await findActiveDiscount(b.code);
    if (r.error) return json(res, 400, { error: r.error });
    const c = computeDiscount(r.dc, base);
    return json(res, 200, { valid: true, code: r.dc.code, type: r.dc.type, value: Number(r.dc.value), original_amount: base, discount_amount: c.discount, final_amount: c.final, description: r.dc.description || null });
  }
  let plm = p.match(/^\/api\/public\/payment-link\/([a-f0-9]{32})$/);
  if (plm && method === 'GET') {
    const rows = await one(`payment_links?token=eq.${plm[1]}&select=*`); const lk = rows && rows[0];
    if (!lk || !lk.active) return json(res, 404, { error: 'رابط الدفع غير موجود أو معطّل' });
    if (lk.expires_at && new Date(lk.expires_at) < new Date()) return json(res, 410, { error: 'انتهت صلاحية رابط الدفع' });
    const ms = await one(`merchants?id=eq.${lk.merchant_id}&select=id,name,archived_at`); const mm = ms && ms[0];
    if (!mm || mm.archived_at) return json(res, 404, { error: 'النشاط غير متاح' });
    return json(res, 200, { ok: true, merchant_id: mm.id, merchant_name: mm.name, plan: lk.plan, billing_cycle: lk.billing_cycle, amount: planAmount(lk.plan, lk.billing_cycle), currency: 'SAR', note: lk.note || null, expires_at: lk.expires_at || null });
  }
  /* v60: بانر الترقية — يُقرأ من site_promos حتى يتحكم المزوّد بالنص دون نشر جديد. */
  if (p === '/api/public/promo' && method === 'GET') {
    const key = String(u.searchParams.get('key') || 'seed_upgrade').slice(0, 40);
    const rows = await one(`site_promos?key=eq.${encodeURIComponent(key)}&active=eq.true&select=key,title_ar,body_ar,cta_ar,href,active&limit=1`).catch(() => []);
    if (!rows || !rows.length) return json(res, 200, { promo: null });
    return json(res, 200, { promo: rows[0] });
  }
  if (p === '/api/public/payment-request' && method === 'POST') {
    guardCsrf(req);
    const ip = clientIp(req); const now = Date.now(); const rec = payReqIp.get(ip) || { n: 0, reset: now + 3600000 };
    if (now > rec.reset) { rec.n = 0; rec.reset = now + 3600000; } if (rec.n >= 10) return json(res, 429, { error: 'طلبات كثيرة، حاول لاحقًا' }); rec.n++; payReqIp.set(ip, rec);
    const b = await readBody(req).catch(() => ({}));
    let link = null;
    if (b.payment_link_token) {
      const lrows = await one(`payment_links?token=eq.${String(b.payment_link_token).trim()}&select=*`); link = lrows && lrows[0];
      if (!link || !link.active) return json(res, 400, { error: 'رابط الدفع غير صالح' });
      if (link.expires_at && new Date(link.expires_at) < new Date()) return json(res, 400, { error: 'انتهت صلاحية رابط الدفع' });
    }
    const business = String(b.business_name || '').trim().slice(0, 120), contact = String(b.contact || '').trim().slice(0, 120);
    const plan = link ? link.plan : (PROVIDER_PLANS.includes(b.plan) ? b.plan : 'seed');
    const cycle = link ? link.billing_cycle : (b.billing_cycle === 'yearly' ? 'yearly' : 'monthly');
    if (!business || !contact) return json(res, 400, { error: 'اسم المنشأة ووسيلة التواصل مطلوبان' });
    const base = planAmount(plan, cycle);
    let amount = base, discount_amount = 0, discount_code = null;
    if (b.discount_code) { const r = await findActiveDiscount(b.discount_code); if (r.error) return json(res, 400, { error: r.error }); const c = computeDiscount(r.dc, base); amount = c.final; discount_amount = c.discount; discount_code = r.dc.code; }
    const transfer_ref = String(b.transfer_ref || '').trim().slice(0, 80);
    if (amount > 0 && !transfer_ref) return json(res, 400, { error: 'أدخل رقم الحوالة/المرجع للتحويل' });
    let receipt = null; if (typeof b.receipt_data === 'string' && b.receipt_data.length <= 560000 && /^data:image\//.test(b.receipt_data)) receipt = b.receipt_data;
    const merchant_id = link ? link.merchant_id : ((typeof b.merchant_id === 'string' && /^[0-9a-f-]{36}$/.test(b.merchant_id)) ? b.merchant_id : null);
    const row = (await one('payment_requests', { method: 'POST', prefer: 'return=representation', body: { merchant_id, business_name: business, contact, plan, billing_cycle: cycle, amount, original_amount: base, discount_amount, discount_code, currency: 'SAR', payer_name: String(b.payer_name || '').trim().slice(0, 120) || null, transfer_ref: transfer_ref || null, receipt_data: receipt, note: String(b.note || '').trim().slice(0, 500) || null, status: 'pending', payment_link_id: link ? link.id : null } }))[0];
    if (link) await sb(`payment_links?id=eq.${link.id}`, { method: 'PATCH', body: { used_count: (link.used_count || 0) + 1, last_used_at: new Date().toISOString() } }).catch(() => {});
    await one('audit_log', { method: 'POST', body: { actor: 'public', action: 'payment_request', entity: 'payment_requests', entity_id: row.id, merchant_id, details: { plan, cycle, amount, ref: row.ref } } }).catch(() => {});
    return json(res, 201, { ok: true, ref: row.ref, id: row.id, amount, discount_amount, discount_code, status: 'pending' });
  }


async function provisionMerchant({ sg, body, actor, city, geo, baseUrlStr }) {
  const ex = await one(`portal_accounts?email=ilike.${encodeURIComponent(sg.email)}&select=id`);
  if (ex && ex.length) { const e = new Error('email_taken'); e.code = 409; throw e; }
  const isFree = sg.plan === 'seed';
  const trialEnds = isFree ? null : new Date(Date.now() + TRIAL_DAYS * 86400000).toISOString();
  const sgCat = MERCHANT_CATEGORIES.includes(body.category) ? body.category : guessCategory(sg.business_type);
  const sgDefaults = categoryDefaults(sgCat);
  const merchant = (await one('merchants', { method: 'POST', prefer: 'return=representation', body: { name: sg.business_name, plan: sg.plan, phone: sg.phone || null, provider_notes: `تسجيل ذاتي ${sg.ref}${sg.business_type ? ' · ' + sg.business_type : ''}${(geo && (geo.lat === undefined)) ? ' · بانتظار تثبيت الموقع' : ''}`, status: isFree ? 'active' : 'trial', trial_ends_at: trialEnds, subscription_cycle: sg.billing_cycle || 'monthly', category: sgCat, category_label: null } }))[0];
  await logAccountEvent(merchant.id, isFree ? 'activated' : 'trial_started', actor, null, { ref: sg.ref, plan: sg.plan, trial_ends_at: trialEnds, category: sgCat });
  /* الإحداثيات: إن لم يقدمها المزوّد، نستخدم مركز المدينة ونعلّم المصدر صراحةً. */
  let geoFinal = { ...geo };
  let geoNote = null;
  if (geoFinal.lat === undefined || geoFinal.lng === undefined) {
    const cc = cityCoords(city);
    if (cc) { geoFinal.lat = cc[0]; geoFinal.lng = cc[1]; geoFinal.location_source = 'manual'; geoFinal.location_updated_at = new Date().toISOString(); geoNote = 'location_city_default'; }
    else { geoFinal.lat = 24.7136; geoFinal.lng = 46.6753; geoFinal.location_source = 'manual'; geoFinal.location_updated_at = new Date().toISOString(); geoNote = 'location_unverified'; }
  }
  const branch = (await one('branches', { method: 'POST', prefer: 'return=representation', body: { merchant_id: merchant.id, name: String(body.branch_name || 'الفرع الرئيسي').slice(0, 120), city, radius_m: 120, circle_message: sgDefaults.circle, ...geoFinal } }))[0];
  await one('loyalty_programs', { method: 'POST', body: { merchant_id: merchant.id, name: 'كرت البصمة', stamps_required: 8, reward_text: sgDefaults.reward } });
  await one('campaigns', { method: 'POST', body: [
    { merchant_id: merchant.id, kind: 'birthday', message_template: 'كل عام وأنت بخير 🎂 هديتك منّا: ختم مضاعف في يوم ميلادك', active: true },
    { merchant_id: merchant.id, kind: 'payday', message_template: sgDefaults.payday, active: true },
    { merchant_id: merchant.id, kind: 'national_day', message_template: 'يوم وطني سعيد 🇸🇦 احتفل معنا بمكافأة مضاعفة', active: false },
    { merchant_id: merchant.id, kind: 'founding_day', message_template: 'يوم التأسيس 🌴 جذورنا واحدة — احتفل معنا بهدية خاصة', active: false },
    { merchant_id: merchant.id, kind: 'ramadan_eid', message_template: 'رمضان كريم 🌙 تقبّل الله طاعتكم — عرض موسمي بمناسبة الشهر الفضيل', active: false }
  ] });
  let sgSeeded = 0;
  if (Array.isArray(body.seed_offers) && body.seed_offers.length) {
    const seeded = await seedOffersFor(merchant.id, sgCat, body.seed_offers, null);
    sgSeeded = seeded.length;
    if (sgSeeded) await one('audit_log', { method: 'POST', body: { actor, action: 'offers_seeded', entity: 'merchant_offers', entity_id: merchant.id, merchant_id: merchant.id, details: { count: sgSeeded, category: sgCat, source: 'auto' } } }).catch(() => {});
  }
  const code = 'basma-merchant-' + crypto.randomBytes(16).toString('base64url');
  await one('portal_accounts', { method: 'POST', body: { merchant_id: merchant.id, role: 'merchant', label: sg.business_name, email: sg.email, password_hash: sg.password_hash, access_code_hash: keyHash(code), hint_label: sg.business_name, active: true } });
  const upd = (await one(`merchant_signups?id=eq.${sg.id}`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'approved', merchant_id: merchant.id, reviewed_at: new Date().toISOString(), activated_at: new Date().toISOString(), provider_note: String(body.note || '').slice(0, 500) || null } }))[0];
  /* v60: الشعار المرفوع وقت التسجيل ينتقل إلى التاجر الجديد — وإن تعذّر لا نُفشل التسجيل. */
  if (sg.logo_path) {
    try {
      const ext = (String(sg.logo_path).split('.').pop() || 'png').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'png';
      const target = `merchants/${merchant.id}/logo-${crypto.randomBytes(5).toString('hex')}.${ext}`;
      const mv = await fetch(`${SB_URL}/storage/v1/object/move`, { method: 'POST', headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ bucketId: brandart.bucket(), sourceKey: sg.logo_path, destinationKey: target }) });
      const patch = mv.ok
        ? { logo_url: `${SB_URL}/storage/v1/object/public/${brandart.bucket()}/${target}`, logo_path: target }
        : { logo_url: sg.logo_url || null, logo_path: sg.logo_path };
      await one(`merchants?id=eq.${merchant.id}`, { method: 'PATCH', body: { ...patch, logo_updated_at: new Date().toISOString() } }).catch(() => {});
    } catch (e) { console.warn('logo transfer skipped', e.message); }
  }
  await one('audit_log', { method: 'POST', body: { actor, action: 'signup_approved', entity: 'merchant_signups', entity_id: sg.id, merchant_id: merchant.id, details: { ref: sg.ref, plan: sg.plan, trial_ends_at: trialEnds } } }).catch(() => {});
  return { signup: upd, merchant, branch, access_code: code, seeded_offers: sgSeeded, join_url: `${baseUrlStr}/join/${branch.join_slug}`, trial_ends_at: trialEnds };
}

/* ═══════════════════════════════════════════════════════════════════════════
   v59 · مركز المدينة — لأن جدول branches يشترط إحداثيات.
   التفعيل الذاتي لا يعرف موقع المحل الفعلي، ولا نكذب بإحداثيات وهمية:
   نضع مركز المدينة، ونعلّم الفرع location_source='city_default' مع رسالة
   في لوحة التاجر تطلب تثبيت الموقع. المزوّد يرى نفس العلامة.
   ═══════════════════════════════════════════════════════════════════════════ */
const CITY_COORDS = {
  'الدمام': [26.4207, 50.0888], 'الخبر': [26.2794, 50.2083], 'الظهران': [26.2361, 50.1570],
  'الرياض': [24.7136, 46.6753], 'جدة': [21.4858, 39.1925], 'مكة المكرمة': [21.3891, 39.8579],
  'المدينة المنورة': [24.5247, 39.5692], 'الطائف': [21.2703, 40.4158], 'بريدة': [26.3260, 43.9750],
  'عنيزة': [26.0833, 43.9833], 'حائل': [27.5114, 41.7208], 'تبوك': [28.3835, 36.5662],
  'أبها': [18.2164, 42.5053], 'خميس مشيط': [18.3000, 42.7333], 'نجران': [17.4917, 44.1322],
  'جيزان': [16.8892, 42.5511], 'الأحساء': [25.3833, 49.5833], 'الهفوف': [25.3646, 49.5874],
  'الجبيل': [27.0174, 49.6603], 'القطيف': [26.5196, 50.0115], 'سيهات': [26.4739, 50.0425],
  'صفوى': [26.6522, 49.9496], 'رأس تنورة': [26.6417, 50.1606], 'بقيق': [25.9367, 49.6672],
  'عرعر': [30.9753, 41.0381], 'سكاكا': [29.9697, 40.2064], 'القريات': [31.3320, 37.3428],
  'ينبع': [24.0895, 38.0618], 'رابغ': [22.7986, 39.0349], 'الليث': [20.1500, 40.2667],
  'الباحة': [20.0129, 41.4677], 'شقراء': [25.2444, 45.2600], 'الخرج': [24.1500, 47.3000],
  'دبي': [25.2048, 55.2708], 'أبوظبي': [24.4539, 54.3773], 'الكويت': [29.3759, 47.9774],
  'الدوحة': [25.2854, 51.5310], 'المنامة': [26.2285, 50.5860], 'مسقط': [23.5880, 58.3829]
};
function cityCoords(city) {
  const c = String(city || '').trim();
  if (CITY_COORDS[c]) return CITY_COORDS[c];
  /* بحث مرن: «الدمام الشرقية» تطابق «الدمام» */
  for (const k of Object.keys(CITY_COORDS)) if (c.includes(k) || k.includes(c)) return CITY_COORDS[k];
  return null;
}

/* ----- Task-42: التسجيل الذاتي للأنشطة الجديدة (طلب معلّق حتى موافقة المزوّد) ----- */
  /* ══════════════════════════════════════════════════════════════════════════
     v59 · التفعيل الذاتي الفوري — لا طابور انتظار.
     التسجيل يُنشئ التاجر والفرع والكرت والحساب ويُرسل دعوة الدخول في نفس الطلب.
     الحماية: CSRF + حد 6/ساعة لكل IP + تحقق بريد اختياري + علم يعطّله فورًا.
     الافتراضي: مفعّل (SELF_ACTIVATE=off لإيقافه دون نشر).
     ══════════════════════════════════════════════════════════════════════════ */
  /* ══════════════════════════════════════════════════════════════════════════
     v59 · طلب رابط دفع — بدل زر «قريبًا» الميت.
     لا نَعِد ببوابة دفع غير موجودة؛ نسجّل طلبًا حقيقيًا ونرسل إشعارًا للتاجر
     (لوحة المزوّد) + نسجّله في audit_log حتى لا يضيع أي طلب.
     ══════════════════════════════════════════════════════════════════════════ */
  if (p === '/api/public/paylink-request' && method === 'POST') {
    guardCsrf(req);
    const ip = clientIp(req); const now = Date.now(); const rec = signupIp.get('pl:' + ip) || { n: 0, reset: now + 3600000 };
    if (now > rec.reset) { rec.n = 0; rec.reset = now + 3600000; } if (rec.n >= 8) return json(res, 429, { error: 'طلبات كثيرة، حاول لاحقًا' }); rec.n++; signupIp.set('pl:' + ip, rec);
    const b = await readBody(req).catch(() => ({}));
    const business = String(b.business_name || '').trim().slice(0, 120);
    const phone = String(b.phone || '').replace(/[^\d+]/g, '').slice(0, 20);
    if (!business || phone.replace(/\D/g, '').length < 9) return json(res, 400, { error: 'أدخل اسم المنشأة ورقم جوال صحيح' });
    const row = (await one('paylink_requests', { method: 'POST', prefer: 'return=representation', body: { business_name: business, phone, contact: String(b.contact || '').trim().slice(0, 120) || null, note: String(b.note || '').trim().slice(0, 300) || null, plan: PROVIDER_PLANS.includes(b.plan) ? b.plan : null, ip_hash: keyHash(ip).slice(0, 40) } }))[0];
    await one('audit_log', { method: 'POST', body: { actor: 'public', action: 'paylink_request', entity: 'paylink_requests', entity_id: row.id, details: { ref: row.ref, business } } }).catch(() => {});
    /* تنبيه فوري للتاجر عبر البريد — وفشله لا يُفشل الطلب */
    const notify = String(process.env.PAYLINK_NOTIFY_EMAIL || process.env.EMAIL_FROM || '').replace(/^.*<([^>]+)>$/, '$1').trim();
    if (notify) {
      try {
        await sendEmailLogged(notify, `💳 طلب رابط دفع — ${business}`, `<p><b>${business}</b> طلب رابط دفع.</p><p>الجوال: <b dir="ltr">${phone}</b><br>تواصل بديل: ${row.contact || '—'}<br>ملاحظة: ${row.note || '—'}</p><p>المرجع: <code>${row.ref}</code></p>`, `طلب رابط دفع من ${business} — ${phone} — ${row.ref}`, 'internal');
      } catch (e) { console.error('[paylink_notify]', e && e.message); }
    }
    return json(res, 201, { ok: true, ref: row.ref });
  }
  if (p === '/api/public/signup/auto' && method === 'POST') {
    guardCsrf(req);
    if (String(process.env.SELF_ACTIVATE || 'on').toLowerCase() === 'off') return json(res, 503, { error: 'التفعيل الذاتي متوقف حاليًا — تواصل معنا' });
    const ip = clientIp(req); const now = Date.now(); const rec = signupIp.get(ip) || { n: 0, reset: now + 3600000 };
    if (now > rec.reset) { rec.n = 0; rec.reset = now + 3600000; } if (rec.n >= 6) return json(res, 429, { error: 'طلبات كثيرة، حاول لاحقًا' }); rec.n++; signupIp.set(ip, rec);
    const b = await readBody(req).catch(() => ({}));
    const business = String(b.business_name || '').trim().slice(0, 120);
    const city = String(b.city || '').trim().slice(0, 120);
    const password = String(b.password || '');
    let email; try { email = normEmail(b.email); } catch (e) { return json(res, 400, { error: e.message }); }
    if (!business || !city) return json(res, 400, { error: 'اسم المنشأة والمدينة مطلوبان' });
    if (password.length < 8) return json(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' });
    const plan = PROVIDER_PLANS.includes(b.plan) ? b.plan : 'seed';
    const cycle = b.billing_cycle === 'yearly' ? 'yearly' : 'monthly';
    const exAcc = await one(`portal_accounts?email=ilike.${encodeURIComponent(email)}&select=id`);
    if (exAcc && exAcc.length) return json(res, 409, { error: 'البريد مسجّل مسبقًا — سجّل الدخول بدلًا من ذلك' });
    const exReq = await one(`merchant_signups?email=ilike.${encodeURIComponent(email)}&status=eq.pending&select=id,ref`);
    if (exReq && exReq.length) return json(res, 409, { error: 'لديك طلب قيد المعالجة بالفعل', ref: exReq[0].ref });
    /* الفرع بلا إحداثيات عند التسجيل الذاتي — التاجر يضبط الموقع لاحقًا من لوحته
       (الموافقة اليدوية تبقى تشترط الموقع، لأن المزوّد هو من يتحقق منه). */
    const logoIn = (typeof b.logo_data === 'string' && b.logo_data.length <= 1400000 && /^data:image\//.test(b.logo_data)) ? b.logo_data : null;
    const row = (await one('merchant_signups', { method: 'POST', prefer: 'return=representation', body: { business_name: business, owner_name: String(b.owner_name || '').trim().slice(0, 120) || null, email, password_hash: hashPassword(password), phone: String(b.phone || '').trim().slice(0, 40) || null, city, business_type: String(b.business_type || '').trim().slice(0, 80) || null, plan, billing_cycle: cycle, status: 'pending', email_verified: false } }))[0];
    if (logoIn) { try { const lg = await brandart.upload({ sbUrl: SB_URL, sbKey: SB_KEY, ownerType: 'signup', ownerId: row.id, dataUrl: logoIn }); row.logo_url = lg.url; row.logo_path = lg.path; await sb(`merchant_signups?id=eq.${row.id}`, { method: 'PATCH', body: { logo_url: lg.url, logo_path: lg.path } }); } catch (e) { console.warn('signup logo skipped', e.message); } }
    let provisioned;
    try {
      /* v68: الموقع صار اختياريًا في نموذج التجربة — يُمرَّر فقط إن حُدِّد فعلًا */
    const geoIn = parseGeoBody(b, { required: false });
    provisioned = await provisionMerchant({ sg: row, body: { ...b, category: b.category }, actor: 'self_activate', city, geo: (geoIn && !geoIn.error && geoIn.geo) ? geoIn.geo : {}, baseUrlStr: baseUrl(req) });
    } catch (e) {
      /* تراجع: لا نترك طلبًا معلّقًا إن فشل التجهيز — يمنع تكرار البريد */
      await sb(`merchant_signups?id=eq.${row.id}`, { method: 'DELETE' }).catch(() => {});
      if (e.code === 409) return json(res, 409, { error: 'البريد مسجّل مسبقًا' });
      console.error('[self_activate]', e && e.message);
      return json(res, 500, { error: 'تعذّر تجهيز الحساب — تواصل معنا وسنكمل يدويًا' });
    }
    /* دعوة الدخول — تُرسل الآن، وفشلها لا يُفشل التسجيل (الحساب جاهز والمزوّد يرى الطلب). */
    let mail = 'skipped';
    try {
      const loginUrl = `${baseUrl(req)}/login.html`;
      await sendEmailLogged(email, 'حسابك في بصمة إبداع جاهز ✓', `<div style="font-family:system-ui;direction:rtl"><h2>أهلًا ${business} 👋</h2><p>حسابك جاهز — تجربتك ${TRIAL_DAYS} يومًا بدأت الآن.</p><p><b>البريد:</b> ${email}<br><b>كلمة المرور:</b> التي اخترتها عند التسجيل</p><p><a href="${loginUrl}">ادخل إلى لوحتك</a></p><p>رابط انضمام عملائك: <code>${provisioned.join_url}</code></p></div>`, `حسابك جاهز. ادخل: ${loginUrl}`, 'welcome', provisioned.merchant.id);
      mail = 'sent';
      await sb(`merchant_signups?id=eq.${row.id}`, { method: 'PATCH', body: { welcome_sent_at: new Date().toISOString() } }).catch(() => {});
    } catch (e) { mail = 'failed:' + String(e.message || '').slice(0, 60); }
    return json(res, 201, { ok: true, ref: row.ref, status: 'active', trial_days: TRIAL_DAYS, plan, login_url: `${baseUrl(req)}/login.html`, join_url: provisioned.join_url, dashboard: `${baseUrl(req)}/merchant.html`, email: { sent: mail === 'sent', state: mail } });
  }

  if (p === '/api/public/signup' && method === 'POST') {
    guardCsrf(req);
    const ip = clientIp(req); const now = Date.now(); const rec = signupIp.get(ip) || { n: 0, reset: now + 3600000 };
    if (now > rec.reset) { rec.n = 0; rec.reset = now + 3600000; } if (rec.n >= 6) return json(res, 429, { error: 'طلبات كثيرة، حاول لاحقًا' }); rec.n++; signupIp.set(ip, rec);
    const b = await readBody(req).catch(() => ({}));
    const business = String(b.business_name || '').trim().slice(0, 120);
    const owner = String(b.owner_name || '').trim().slice(0, 120) || null;
    const city = String(b.city || '').trim().slice(0, 120);
    const password = String(b.password || '');
    let email; try { email = normEmail(b.email); } catch (e) { return json(res, 400, { error: e.message }); }
    if (!business || !city) return json(res, 400, { error: 'اسم المنشأة والمدينة مطلوبان' });
    if (password.length < 8) return json(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' });
    const plan = PROVIDER_PLANS.includes(b.plan) ? b.plan : 'seed';
    const cycle = b.billing_cycle === 'yearly' ? 'yearly' : 'monthly';
    const exAcc = await one(`portal_accounts?email=ilike.${encodeURIComponent(email)}&select=id`);
    if (exAcc && exAcc.length) return json(res, 409, { error: 'البريد مسجّل مسبقًا — سجّل الدخول بدلًا من ذلك' });
    const exReq = await one(`merchant_signups?email=ilike.${encodeURIComponent(email)}&status=eq.pending&select=id,ref`);
    if (exReq && exReq.length) return json(res, 409, { error: 'لديك طلب قيد المراجعة بالفعل', ref: exReq[0].ref });
    const geo = parseGeoBody(b, { required: false }); if (geo.error) return json(res, 400, { error: geo.error });
    const logoIn2 = (typeof b.logo_data === 'string' && b.logo_data.length <= 1400000 && /^data:image\//.test(b.logo_data)) ? b.logo_data : null;
    const row = (await one('merchant_signups', { method: 'POST', prefer: 'return=representation', body: { business_name: business, owner_name: owner, email, password_hash: hashPassword(password), phone: String(b.phone || '').trim().slice(0, 40) || null, city, business_type: String(b.business_type || '').trim().slice(0, 80) || null, address: geo.geo.address || null, lat: geo.geo.lat ?? null, lng: geo.geo.lng ?? null, plan, billing_cycle: cycle, status: 'pending' } }))[0];
    if (logoIn2) { try { const lg = await brandart.upload({ sbUrl: SB_URL, sbKey: SB_KEY, ownerType: 'signup', ownerId: row.id, dataUrl: logoIn2 }); await sb(`merchant_signups?id=eq.${row.id}`, { method: 'PATCH', body: { logo_url: lg.url, logo_path: lg.path } }); } catch (e) { console.warn('signup logo skipped', e.message); } }
    await one('audit_log', { method: 'POST', body: { actor: 'public', action: 'merchant_signup', entity: 'merchant_signups', entity_id: row.id, details: { ref: row.ref, plan, city } } }).catch(() => {});
    return json(res, 201, { ok: true, ref: row.ref, status: 'pending', plan, trial_days: TRIAL_DAYS });
  }
  if (p === '/api/public/signup/status' && method === 'GET') {
    const ref = String(u.searchParams.get('ref') || '').trim().toUpperCase().slice(0, 20);
    if (!/^REG-[A-F0-9]{8}$/.test(ref)) return json(res, 400, { error: 'مرجع غير صالح' });
    const rows = await one(`merchant_signups?ref=eq.${encodeURIComponent(ref)}&select=ref,business_name,plan,billing_cycle,status,email_verified,provider_note,created_at,reviewed_at`);
    const sg = rows && rows[0]; if (!sg) return json(res, 404, { error: 'الطلب غير موجود' });
    return json(res, 200, { signup: sg, trial_days: TRIAL_DAYS });
  }
  if (p === '/api/public/signup/otp' && method === 'POST') {
    guardCsrf(req); const b = await readBody(req).catch(() => ({}));
    let email; try { email = normEmail(b.email); } catch (e) { return json(res, 400, { error: e.message }); }
    const ok1 = await one('rpc/bump_otp_throttle', { method: 'POST', body: { p_key: `email:${email}`, p_max: 5, p_window: '15 minutes' } });
    if (ok1 === false) return json(res, 429, { error: 'محاولات كثيرة، انتظر قليلًا' });
    const ipOk = await one('rpc/bump_otp_throttle', { method: 'POST', body: { p_key: `ip:${clientIp(req)}`, p_max: 10, p_window: '1 hour' } });
    if (ipOk === false) return json(res, 429, { error: 'محاولات كثيرة، انتظر قليلًا' });
    if (!DEV_EMAIL && !emailSenderConfigured()) return json(res, 503, { error: 'خدمة البريد غير مُهيّأة — التحقق اختياري، يمكنك المتابعة' });
    const code = otpCode(); const now = Date.now();
    await sb(`customer_otps?email=eq.${encodeURIComponent(email)}&channel=eq.signup&consumed_at=is.null`, { method: 'PATCH', body: { consumed_at: new Date(now).toISOString() } });
    await one('customer_otps', { method: 'POST', body: { email, channel: 'signup', code_hash: keyHash(code), expires_at: new Date(now + 600000).toISOString() } });
    const out = { ok: true, expires_in: 600 };
    if (DEV_EMAIL) { out.dev_code = code; out.delivery = 'dev'; }
    else { try { await sendEmailLogged(email, 'رمز التحقق — بصمة إبداع', `<p>رمز التحقق: <b>${code}</b></p><p>صالح 10 دقائق.</p>`, `رمز التحقق: ${code}`, 'otp'); out.delivery = 'email'; } catch (e) { out.delivery = 'failed'; out.reason = String(e.message || '').slice(0, 80); if (e.message === 'email_daily_cap_reached') out.hint = 'تجاوزنا سقف الرسائل اليومي — التحقق اختياري، تابع التسجيل'; return json(res, 200, out); } }
    return json(res, 200, out);
  }
  if (p === '/api/public/signup/verify' && method === 'POST') {
    guardCsrf(req); const b = await readBody(req).catch(() => ({})); const code = String(b.code || '').trim();
    if (!/^\d{6}$/.test(code)) return json(res, 400, { error: 'أدخل الرمز المكوّن من 6 أرقام' });
    let email; try { email = normEmail(b.email); } catch (e) { return json(res, 400, { error: e.message }); }
    const rows = await one(`customer_otps?email=eq.${encodeURIComponent(email)}&channel=eq.signup&consumed_at=is.null&order=created_at.desc&limit=1&select=*`);
    const otp = rows && rows[0]; if (!otp) return json(res, 400, { error: 'اطلب رمزًا أولًا' });
    if (new Date(otp.expires_at) < new Date()) return json(res, 400, { error: 'انتهت صلاحية الرمز' });
    if (otp.attempts >= 5) return json(res, 429, { error: 'محاولات كثيرة، اطلب رمزًا جديدًا' });
    if (otp.code_hash !== keyHash(code)) { await sb(`customer_otps?id=eq.${otp.id}`, { method: 'PATCH', body: { attempts: otp.attempts + 1 } }); return json(res, 401, { error: 'الرمز غير صحيح' }); }
    await sb(`customer_otps?id=eq.${otp.id}`, { method: 'PATCH', body: { consumed_at: new Date().toISOString() } });
    await sb(`merchant_signups?email=ilike.${encodeURIComponent(email)}&status=eq.pending`, { method: 'PATCH', body: { email_verified: true } });
    return json(res, 200, { ok: true, email_verified: true });
  }

  /* ----- Public monitoring + PDPL data-deletion requests (Task-39) ----- */
  if (p === '/api/public/client-error' && method === 'POST') {
    const ip = clientIp(req); const now = Date.now(); const rec = clientErrIp.get(ip) || { n: 0, reset: now + 60000 };
    if (now > rec.reset) { rec.n = 0; rec.reset = now + 60000; } if (rec.n >= 30) return json(res, 429, { ok: false }); rec.n++; clientErrIp.set(ip, rec);
    const b = await readBody(req, 2000).catch(() => ({}));
    /* حجب رموز الوصول قبل التخزين في audit_log (دفاع إضافي ضد عملاء مخزّنين قدامى). */
    const redactTokens = s => String(s || '').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]').replace(/\b[0-9a-f]{10,}\b/gi, '[token]');
    const msg = redactTokens(b.message).slice(0, 300), page = redactTokens(b.page).slice(0, 120), src = redactTokens(b.source).slice(0, 200);
    if (!msg) return json(res, 400, { ok: false });
    await one('audit_log', { method: 'POST', body: { actor: 'client', action: 'client_error', entity: 'page', entity_id: page, details: { message: msg, source: src, line: b.line || null } } }).catch(() => {});
    return json(res, 200, { ok: true });
  }
  if (p === '/api/public/data-deletion' && method === 'POST') {
    guardCsrf(req);
    const ip = clientIp(req); const now = Date.now(); const rec = delReqIp.get(ip) || { n: 0, reset: now + 3600000 };
    if (now > rec.reset) { rec.n = 0; rec.reset = now + 3600000; } if (rec.n >= 5) return json(res, 429, { error: 'محاولات كثيرة، حاول لاحقًا' }); rec.n++; delReqIp.set(ip, rec);
    const b = await readBody(req, 4000).catch(() => ({}));
    const contact = String(b.contact || '').trim().slice(0, 120), name = String(b.name || '').trim().slice(0, 80), note = String(b.note || '').trim().slice(0, 500);
    if (!contact) return json(res, 400, { error: 'أدخل جوالًا أو بريدًا للتواصل' });
    const ref = 'DEL-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    await one('deletion_requests', { method: 'POST', body: { ref, contact, name: name || null, note: note || null, status: 'pending' } });
    await soft('deletion.audit', () => one('audit_log', { method: 'POST', body: { actor: 'public', action: 'data_deletion_request', entity: 'customer', entity_id: ref, details: { contact, name, note } } }));
    return json(res, 200, { ok: true, ref });
  }

  /* ----- Public platform stats (aggregate only, no personal data) — landing «الأرقام تتكلم» ----- */
  if (p === '/api/public/stats' && method === 'GET') {
    const now = Date.now();
    if (!global.__pubStats || now - global.__pubStats.at > 60000) {
      const [ms, arch, reds] = await Promise.all([
        one('merchant_stats?select=id,status,customers_total,cards_active,stamps_total'),
        one('merchants?archived_at=not.is.null&select=id'),
        one('redemptions?select=id,merchant_id')
      ]);
      const archIds = new Set((arch || []).map(x => x.id));
      const live = (ms || []).filter(x => !archIds.has(x.id) && x.status === 'active');
      const liveIds = new Set(live.map(x => x.id));
      const sum = k => live.reduce((a, x) => a + (Number(x[k]) || 0), 0);
      global.__pubStats = { at: now, data: { merchants: live.length, customers: sum('customers_total'), cards: sum('cards_active'), stamps: sum('stamps_total'), rewards: (reds || []).filter(r => liveIds.has(r.merchant_id)).length } };
    }
    return json(res, 200, { ...global.__pubStats.data, updated_at: new Date(global.__pubStats.at).toISOString() });
  }

  /* ── v82: الطابور الحي — الصفحة العامة للزبون (توكن 128-bit، بلا جلسة) ── */
let lqPub = p.match(/^\/api\/public\/order\/([a-f0-9]{32})$/);
if (lqPub && method === 'GET') return lqPublicGet(res, lqPub[1]);
lqPub = p.match(/^\/api\/public\/order\/([a-f0-9]{32})\/push\/(config|subscribe)$/);
if (lqPub && lqPub[2] === 'config' && method === 'GET') return lqPublicPushConfig(res, lqPub[1]);
if (lqPub && lqPub[2] === 'subscribe' && method === 'POST') {
  guardCsrf(req);
  return lqPublicPushSubscribe(req, res, lqPub[1]);
}
lqPub = p.match(/^\/api\/public\/order\/([a-f0-9]{32})\/(delivered|notify)$/);
if (lqPub && method === 'POST') {
  guardCsrf(req);
  return lqPub[2] === 'delivered' ? lqPublicDelivered(res, lqPub[1]) : lqPublicNotify(res, lqPub[1]);
}

/* ----- Public join / card ----- */
  let m = p.match(/^\/api\/public\/join\/([a-z0-9-]{4,40})$/);
  if (m) {
    const slug = m[1];
    const branches = await one(`branches?join_slug=eq.${slug}&join_enabled=eq.true&active=eq.true&select=*`);
    const branch = branches && branches[0]; if (!branch) return json(res, 404, { error: 'رابط التسجيل غير متاح' });
    const merchant = await merchantOr404(branch.merchant_id); if (merchant.status === 'suspended') return json(res, 403, { error: 'المتجر غير متاح حاليًا' });
    const programs = await one(`loyalty_programs?merchant_id=eq.${merchant.id}&select=*&order=created_at.asc&limit=1`);
    const program = programs[0] || null;
    if (method === 'GET') {
      const cinfo = await capInfo(merchant).catch(() => ({ cap: null, used: null, left: null, hit: false }));
      return json(res, 200, { merchant: publicMerchant(merchant), branch: { id: branch.id, name: branch.name, city: branch.city, address: branch.address || null, lat: branch.lat, lng: branch.lng, circle_message: branch.circle_message, logo_url: branch.logo_url || null }, program, capacity: cinfo });
    }
    if (method === 'POST') {
      guardCsrf(req); const b = await readBody(req); const first_name = String(b.first_name || '').trim().slice(0, 80); if (!first_name) return json(res, 400, { error: 'الاسم مطلوب' });
      const phone = normPhone(b.phone); const email = normEmail(b.email);
      if (!phone && !email) return json(res, 400, { error: 'أدخل جوالًا أو بريدًا لاستلام الكرت' });
      const phone_hash = phone ? sha256(`${merchant.id}:${phone}`) : null;
      let cust = null;
      if (phone_hash) { const ex = await one(`customers?merchant_id=eq.${merchant.id}&phone_hash=eq.${phone_hash}&select=*`); cust = ex && ex[0]; }
      if (!cust && email) { const ex = await one(`customers?merchant_id=eq.${merchant.id}&email=ilike.${encodeURIComponent(email)}&select=*`); cust = ex && ex[0]; }
      /* v61: السقف يخصّ الجديد فقط — من عنده كرت سابق يدخل دائمًا ولو امتلأ العدد. */
      if (!cust) {
        const cap = planHasCustomerCap(merchant);
        if (cap) {
          const used = await customerCount(merchant.id);
          if (used >= cap) {
            return json(res, 409, {
              error: `اكتمل عدد الكروت في هذه الباقة (${cap} عميلًا). صاحب المتجر يستطيع الترقية لفتح المجال — كرتك السابق (إن وُجد) يعمل دائمًا.`,
              code: 'cap_reached', cap, used,
              merchant: publicMerchant(merchant)
            });
          }
        }
      }
      const birthday = normBirthday(b.birthday);
      if (!cust) {
        cust = (await one('customers', { method: 'POST', prefer: 'return=representation', body: { merchant_id: merchant.id, first_name, phone, email, phone_hash, origin_branch_id: branch.id, birthday, location_consent: !!b.location_consent, push_consent: !!b.location_consent, contact_consent: !!b.contact_consent, source: 'self_signup', status: 'invited' } }))[0];
        await one('wallet_cards', { method: 'POST', body: { merchant_id: merchant.id, program_id: program.id, customer_id: cust.id, origin_branch_id: branch.id } });
      } else {
        const patch = { location_consent: !!b.location_consent, push_consent: !!b.location_consent, contact_consent: !!b.contact_consent };
        if (birthday) patch.birthday = birthday; /* لا نمسح تاريخًا موجودًا إن لم يُرسل */
        await sb(`customers?id=eq.${cust.id}`, { method: 'PATCH', body: patch });
        const cards = await one(`wallet_cards?customer_id=eq.${cust.id}&select=id`); if (!cards.length) await one('wallet_cards', { method: 'POST', body: { merchant_id: merchant.id, program_id: program.id, customer_id: cust.id, origin_branch_id: branch.id } });
      }
      await sb(`card_links?customer_id=eq.${cust.id}&status=eq.active`, { method: 'PATCH', body: { status: 'revoked' } });
      const link = await createCardLink(merchant.id, cust.id, branch.id, 'self_signup');
      return json(res, 201, { redirect: `/card/${link.token}`, link_url: linkUrl(req, link.token) });
    }
  }
  m = p.match(/^\/api\/public\/card\/([a-f0-9]{32})(?:\/(activate|consent))?$/);
  if (m) {
    const token = m[1]; const action = m[2];
    const links = await one(`card_links?token=eq.${token}&select=*`); const link = links && links[0];
    if (!link) return json(res, 404, { error: 'الرابط غير موجود' });
    if (link.status !== 'active' || new Date(link.expires_at) < new Date()) {
      if (link.status === 'active') await sb(`card_links?id=eq.${link.id}`, { method: 'PATCH', body: { status: 'expired' } });
      const msg = link.status === 'revoked' ? 'تم إلغاء هذا الرابط — اطلب رابطًا جديدًا من المتجر' : 'انتهت صلاحية الرابط، اطلب رابطًا جديدًا';
      return json(res, 410, { error: msg });
    }
    const merchant = await merchantOr404(link.merchant_id); if (merchant.status === 'suspended') return json(res, 403, { error: 'المتجر غير متاح حاليًا' });
    const row = await customerRow(link.merchant_id, link.customer_id); if (!row || row.status === 'deleted' || row.status === 'blocked') return json(res, 404, { error: 'الكرت غير متاح' });
    if (method === 'GET') {
      if (!link.opened_at) await sb(`card_links?id=eq.${link.id}`, { method: 'PATCH', body: { opened_at: new Date().toISOString() } });
      const branchId = link.branch_id || row.origin_branch_id;
      const branches = branchId ? await one(`branches?id=eq.${branchId}&select=id,name,city,address,lat,lng,circle_message,active,radius_m,logo_url`) : [];
      const br = branches[0];
      const branchOut = br && br.active !== false ? { id: br.id, name: br.name, city: br.city, address: br.address || null, lat: br.lat, lng: br.lng, radius_m: br.radius_m, circle_message: br.circle_message, logo_url: br.logo_url || null } : null;
      try {
        const since = new Date(Date.now() - 48 * 3600000).toISOString();
        const ent = await one(`circle_events?card_id=eq.${row.card_id}&event_type=eq.enter&created_at=gte.${since}&select=id&limit=1`);
        if (ent && ent.length && row.location_consent) await logCircleEvent(link.merchant_id, row.card_id, branchId, 'open');
      } catch {}
      const extras = await cardWalletExtras(link.merchant_id, row);
      /* v51: عروض المتجر النشطة + المقترح حسب الذوق + الخاطف الحيّ — تظهر على الكرت العام. */
      const offersBundle = await customerOffersBundle(link.merchant_id, row.id, row.card_id, branchId);
      return json(res, 200, { merchant: publicMerchant(merchant), customer: { first_name: row.first_name, status: row.status, location_consent: row.location_consent, contact_consent: row.contact_consent }, card: { stamps_count: row.stamps_count, stamps_required: row.stamps_required, reward_text: row.reward_text, tier: row.tier, lifetime_stamps: row.lifetime_stamps, streak_weeks: row.streak_weeks || 0, longest_streak: row.longest_streak || 0, surprise_text: row.surprise_text || null, circle_message: extras.circle_message, card_code: row.card_id || null }, branch: branchOut, activated: !!link.activated_at, offers: offersBundle.offers, recommended_offer: offersBundle.recommended_offer, flash_offers: offersBundle.flash_offers, wallet: { google_enabled: wallet.config().enabled, samsung_enabled: samsung.config().enabled } });
    }
    if (method === 'POST' && action === 'activate') {
      guardCsrf(req); const now = new Date().toISOString();
      await sb(`card_links?id=eq.${link.id}`, { method: 'PATCH', body: { activated_at: now } });
      await sb(`customers?id=eq.${row.id}`, { method: 'PATCH', body: { status: 'active', activated_at: now } });
      await sb(`wallet_cards?customer_id=eq.${row.id}`, { method: 'PATCH', body: { status: 'active' } });
      return json(res, 200, { ok: true });
    }
    if (method === 'POST' && action === 'consent') {
      guardCsrf(req); const b = await readBody(req);
      const patch = { location_consent: !!b.location_consent, push_consent: !!b.location_consent, contact_consent: !!b.contact_consent };
      if (b.offers_personalized !== undefined) patch.offers_personalized = !!b.offers_personalized; /* v51 خ-3 */
      await sb(`customers?id=eq.${row.id}`, { method: 'PATCH', body: patch });
      return json(res, 200, { ok: true });
    }
  }
  /* الدفعة 1: إشارة دخول الدائرة عبر رابط الكرت العام (بموافقة، بلا إحداثيات) */
  let pc = p.match(/^\/api\/public\/card\/([a-f0-9]{32})\/circle\/enter$/);
  if (pc && method === 'POST') {
    guardCsrf(req);
    const links = await one(`card_links?token=eq.${pc[1]}&select=*`); const link = links && links[0];
    if (!link || link.status !== 'active') return json(res, 404, { error: 'الرابط غير صالح' });
    const row = await customerRow(link.merchant_id, link.customer_id);
    if (!row || !row.card_id) return json(res, 404, { error: 'لا يوجد كرت' });
    if (!row.location_consent || !row.push_consent) return json(res, 403, { error: 'التنبيه يتطلب موافقة الموقع والإشعارات' });
    const b = await readBody(req).catch(() => ({}));
    const bid = b.branch_id || link.branch_id || row.origin_branch_id;
    const brs = bid ? await one(`branches?id=eq.${bid}&merchant_id=eq.${link.merchant_id}&select=id,active,weekly_cap,quiet_hours`) : [];
    const br = brs && brs[0];
    if (!br || !br.active) return json(res, 400, { error: 'الفرع غير متاح' });
    if (Number(br.weekly_cap) === 0) return json(res, 200, { ok: true, logged: false, reason: 'cap_zero' });
    if (br.quiet_hours && inQuietHours()) return json(res, 200, { ok: true, logged: false, reason: 'quiet_hours' });
    const weekAgo = new Date(Date.now() - 7 * DAY_MS).toISOString();
    const capN = Number(br.weekly_cap || 1);
    const cnt = await one(`circle_events?card_id=eq.${row.card_id}&branch_id=eq.${bid}&event_type=eq.enter&created_at=gte.${weekAgo}&select=id&limit=${capN}`);
    if ((cnt || []).length >= capN) return json(res, 200, { ok: true, logged: false, reason: 'weekly_cap' });
    await logCircleEvent(link.merchant_id, row.card_id, bid, 'enter');
    const flash = await maybeClaimFlash(link.merchant_id, row.card_id, bid);
    return json(res, 200, { ok: true, logged: true, flash_offers: flash });
  }
  /* ===== الدفعة 2: روابط الإهداء والإحالة العامة ===== */
  let pg = p.match(/^\/api\/public\/gift\/([a-f0-9]{16})(?:\/(accept))?$/);
  if (pg) {
    const gifts = await one(`gift_stamps?token=eq.${pg[1]}&select=*`); const gift = gifts && gifts[0];
    if (!gift) return json(res, 404, { error: 'الهدية غير موجودة' });
    const merchant = await merchantOr404(gift.merchant_id);
    if (gift.status === 'pending' && new Date(gift.expires_at) < new Date()) { await sb(`gift_stamps?id=eq.${gift.id}`, { method: 'PATCH', body: { status: 'expired' } }); gift.status = 'expired'; }
    const fromRows = await one(`customers?id=eq.${gift.from_customer_id}&select=first_name`);
    const fromName = (fromRows && fromRows[0] && fromRows[0].first_name) || 'صديق';
    if (method === 'GET') return json(res, 200, { merchant: publicMerchant(merchant), from_name: fromName, to_name: gift.to_name, status: gift.status, expires_at: gift.expires_at });
    if (method === 'POST' && pg[2] === 'accept') {
      guardCsrf(req);
      if (gift.status !== 'pending') return json(res, 410, { error: gift.status === 'accepted' ? 'هذه الهدية مقبولة مسبقًا' : 'انتهت صلاحية الهدية' });
      const b = await readBody(req); const first_name = String(b.first_name || '').trim().slice(0, 80); if (!first_name) return json(res, 400, { error: 'الاسم مطلوب' });
      const phone = normPhone(b.phone); const email = b.email ? normEmail(b.email) : null;
      if (!phone && !email) return json(res, 400, { error: 'أدخل جوالًا أو بريدًا لاستلام الهدية' });
      const { customer, card } = await viralEnsureCard(gift.merchant_id, first_name, phone, email, 'gift', b.birthday);
      if (customer.id === gift.from_customer_id) return json(res, 400, { error: 'لا يمكنك قبول هديتك بنفسك' });
      /* v51 خ-1: حجز ذرّي pending→accepted يمنع منح المكافأة مرتين عند قبول متزامن. */
      const claimed = await one(`gift_stamps?id=eq.${gift.id}&status=eq.pending`, { method: 'PATCH', prefer: 'return=representation', body: { status: 'accepted', accepted_by: customer.id, accepted_card_id: card.id, accepted_at: new Date().toISOString() } });
      if (!claimed || !claimed.length) return json(res, 410, { error: 'هذه الهدية مقبولة مسبقًا' });
      const st = (await one('stamps', { method: 'POST', prefer: 'return=representation', body: { merchant_id: gift.merchant_id, card_id: card.id, branch_id: card.origin_branch_id, source: 'gift' } }))[0];
      /* ختم ترحيبي إضافي للصديق + ختم شكر للمُهدي (إن كان كرت المُهدي نشطًا)._best-effort لا يكسر القبول. */
      let welcome = null, thankyou = null;
      try { welcome = (await one('stamps', { method: 'POST', prefer: 'return=representation', body: { merchant_id: gift.merchant_id, card_id: card.id, branch_id: card.origin_branch_id, source: 'gift' } }))[0]; } catch {}
      try {
        if (gift.from_card_id) {
          const gc = await one(`wallet_cards?id=eq.${gift.from_card_id}&select=id,status,customer_id`); const gcard = gc && gc[0];
          if (gcard && gcard.status === 'active') {
            thankyou = (await one('stamps', { method: 'POST', prefer: 'return=representation', body: { merchant_id: gift.merchant_id, card_id: gift.from_card_id, branch_id: null, source: 'gift' } }))[0];
            const gAfter = await customerRow(gift.merchant_id, gcard.customer_id); if (gAfter) syncWalletPass(gift.merchant_id, gAfter);
          }
        }
      } catch {}
      await sb(`gift_stamps?id=eq.${gift.id}`, { method: 'PATCH', body: { stamp_id: st ? st.id : null, welcome_stamp_id: welcome ? welcome.id : null, thankyou_stamp_id: thankyou ? thankyou.id : null } });
      const link = await createCardLink(gift.merchant_id, customer.id, card.origin_branch_id, 'gift');
      const fAfter = await customerRow(gift.merchant_id, customer.id); if (fAfter) syncWalletPass(gift.merchant_id, fAfter);
      return json(res, 201, { ok: true, redirect: `/card/${link.token}`, link_url: linkUrl(req, link.token), stamp_added: true, welcome_added: !!welcome, thankyou_given: !!thankyou });
    }
  }
  let prf = p.match(/^\/api\/public\/ref\/([a-f0-9]{10})(?:\/(join))?$/);
  if (prf) {
    const refs = await one(`referrals?code=eq.${prf[1]}&select=*`); const ref = refs && refs[0];
    if (!ref) return json(res, 404, { error: 'رابط الإحالة غير صالح' });
    const merchant = await merchantOr404(ref.merchant_id);
    const fromRows = await one(`customers?id=eq.${ref.referrer_customer_id}&select=first_name`);
    const referrerName = (fromRows && fromRows[0] && fromRows[0].first_name) || 'صديق';
    if (method === 'GET') return json(res, 200, { merchant: publicMerchant(merchant), referrer_name: referrerName, status: ref.status, referee_reward: ref.referee_reward });
    if (method === 'POST' && prf[2] === 'join') {
      guardCsrf(req);
      if (ref.status !== 'pending') return json(res, 409, { error: 'رابط الإحالة مستخدم مسبقًا' });
      const b = await readBody(req); const first_name = String(b.first_name || '').trim().slice(0, 80); if (!first_name) return json(res, 400, { error: 'الاسم مطلوب' });
      const phone = normPhone(b.phone); const email = b.email ? normEmail(b.email) : null;
      if (!phone && !email) return json(res, 400, { error: 'أدخل جوالًا أو بريدًا' });
      const { customer, card } = await viralEnsureCard(ref.merchant_id, first_name, phone, email, 'referral', b.birthday);
      if (customer.id === ref.referrer_customer_id) return json(res, 400, { error: 'لا يمكنك إحالة نفسك' });
      await sb(`referrals?id=eq.${ref.id}`, { method: 'PATCH', body: { status: 'joined', referee_customer_id: customer.id } });
      const link = await createCardLink(ref.merchant_id, customer.id, card.origin_branch_id, 'referral');
      return json(res, 201, { ok: true, redirect: `/card/${link.token}`, link_url: linkUrl(req, link.token) });
    }
  }
  /* ===== الدفعة 3: ويبهوك الكاشير/المتجر (Foodics / سلة / زد / عام) بتوقيع HMAC ===== */
  let pwh = p.match(/^\/api\/pos\/webhook\/(foodics|salla|zid|generic)\/([0-9a-f-]{36})$/);
  if (pwh && method === 'POST') {
    const provider = pwh[1], wmid = pwh[2];
    const conns = await one(`pos_connections?merchant_id=eq.${wmid}&provider=eq.${provider}&select=*`);
    const conn = conns && conns[0];
    if (!conn) return json(res, 404, { error: 'الاتصال غير موجود' });
    const now = Date.now();
    const wr = posWebhookRate.get(conn.id) || { n: 0, reset: now + 60000 };
    if (now > wr.reset) { wr.n = 0; wr.reset = now + 60000; }
    if (wr.n >= 300) return json(res, 429, { error: 'تجاوزت حد الأحداث لهذا الاتصال' });
    wr.n++; posWebhookRate.set(conn.id, wr);
    const raw = await readRawBody(req);
    const sig = req.headers[POS_PROVIDERS[provider].sig_header] || req.headers['x-basma-signature'];
    if (!verifyPosSignature(conn.webhook_secret, raw, sig)) {
      await sb(`pos_connections?id=eq.${conn.id}&merchant_id=eq.${wmid}`, { method: 'PATCH', body: { last_error: 'invalid_signature', updated_at: new Date().toISOString() } }).catch(() => {});
      return json(res, 401, { error: 'توقيع الويبهوك غير صالح' });
    }
    const wm = await merchantOr404(wmid);
    if (wm.status === 'suspended' || wm.archived_at) return json(res, 403, { error: 'حساب المتجر موقوف' });
    await requireFeature(wm, 'pos_integrations', 'ربط الكاشير غير متاح في باقة المتجر');
    let payload; try { payload = JSON.parse(raw || '{}'); } catch { return json(res, 400, { error: 'جسم الطلب غير صالح' }); }
    /* أحداث غير الطلبات (مثل اختبار الاتصال) تُقبل بلطف دون ختم */
    const norm = normalizePosOrder(provider, payload);
    if (!norm.external_id) return json(res, 200, { ok: true, ignored: 'no_order_id' });
    const out = await ingestPosOrder(wmid, conn, norm, { provider });
    return json(res, out.duplicate ? 200 : 201, out);
  }
  return json(res, 404, { error: 'not_found' });
}

/* ---------------- Static ---------------- */
/* ملفات الخادم والإعداد ليست أصولًا عامة — تُحجب على مسارَي Vercel وRender. */
const STATIC_DENY = [/^\/server\.js$/, /^\/wallet\.js$/, /^\/cardart\.js$/, /^\/samsung\.js$/, /^\/apple\.js$/, /^\/api\//, /^\/migrations\//, /^\/qa\//,
  /^\/package(-lock)?\.json$/, /^\/Dockerfile$/, /^\/render\.yaml$/, /^\/vercel\.json$/, /^\/\.env/, /^\/\.git\//, /^\/supabase-schema\.sql$/, /^\/معاينة-/, /^\/tools\//];
function serveStatic(req, res, u) {
  let pathname = decodeURIComponent(u.pathname);
  if (STATIC_DENY.some(rx => rx.test(pathname))) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/login') pathname = '/login.html';
  if (pathname === '/provider-login' || pathname === '/provider/login') pathname = '/provider-login.html';
  if (pathname === '/staff-login' || pathname === '/staff/login') pathname = '/staff-login.html';
  if (pathname === '/staff') pathname = '/staff.html';
  if (pathname === '/app' || pathname.startsWith('/app/')) pathname = '/app.html';
  if (pathname.startsWith('/join/')) pathname = '/join.html';
  if (pathname.startsWith('/card/')) pathname = '/card.html';
  /* v82: صفحة طلب الطابور الحي العامة — الرابط نفسه هو الصلاحية */
  if (pathname.startsWith('/o/')) pathname = '/order.html';
  if (pathname.startsWith('/gift/')) pathname = '/gift.html';
  if (pathname.startsWith('/r/')) pathname = '/r.html';
  if (pathname === '/pay' || pathname === '/checkout') pathname = '/checkout.html';
  if (pathname === '/signup' || pathname === '/register') pathname = '/signup.html';
  /* v59: صفحة «جرّب كرتك» — أقصر طريق من الإعلان إلى كرت حقيقي */
  if (pathname === '/preview' || pathname === '/try' || pathname === '/demo-card') pathname = '/preview.html';
  if (pathname === '/banner-models' || pathname === '/banner-preview') pathname = '/banner-models.html';
  if (pathname === '/pricing') pathname = '/pricing.html';
  if (pathname === '/blog' || pathname === '/blog/') pathname = '/blog/index.html';
  if (/^\/plans\/(seed|athar|ibdaa|chains)$/.test(pathname)) pathname += '.html';
  const safe = path.normalize(path.join(ROOT, pathname));
  if (!safe.startsWith(ROOT)) { res.writeHead(403); return res.end('forbidden'); }
  fs.stat(safe, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
    const ext = path.extname(safe).toLowerCase();
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600' };
    res.writeHead(200, headers); fs.createReadStream(safe).pipe(res);
  });
}

async function handler(req, res) {
  applySecurityHeaders(res);
  const u = new URL(req.url, 'http://local');
  /* Vercel: إعادة التوجيه /api/:path* -> /api/index?__path=... ؛ نعيد بناء المسار الأصلي. */
  if (process.env.VERCEL && u.searchParams.has('__path')) {
    u.pathname = '/api/' + u.searchParams.get('__path');
    u.searchParams.delete('__path');
  }
  try {
    if (u.pathname.startsWith('/api/')) return await api(req, res, u);
    return serveStatic(req, res, u);
  } catch (e) {
    const code = e.status || 500;
    /* P1-5: never leak internal / PostgREST detail to the client. Log server-side with a correlation ref. */
    if (code >= 500 || e.details) {
      const ref = crypto.randomUUID();
      console.error(`[error ref=${ref}]`, e && e.stack || e);
      one('audit_log', { method: 'POST', body: { actor: 'system', action: 'server_error', entity: 'request', entity_id: ref, details: { path: u.pathname, message: String(e && e.message || e).slice(0, 300) } } }).catch(() => {});
      /* If the database is unreachable, answer with a polite maintenance 503 (not a raw 500). */
      if (!(await dbPing())) { alertDown(u.pathname); return json(res, 503, { error: T(req, 'الخدمة تحت الصيانة المؤقتة، نعود قريبًا', 'Service under temporary maintenance, back soon'), maintenance: true, ref }); }
      return json(res, code >= 500 ? code : 500, { error: T(req, 'حدث خطأ غير متوقع', 'Unexpected error'), ref });
    }
    return json(res, code, { error: e.message || 'خطأ غير متوقع' });
  }
}
/* وضع الخادم المستقل (Render / محلي / حاوية): استمع على المنفذ. */
if (require.main === module) {
  http.createServer(handler).listen(PORT, HOST, () => console.log(`Basma portal on http://${HOST}:${PORT}`));
}
/* وضع Vercel serverless: يُصدَّر المعالج كدالة (api/[...path].js). الملفات الثابتة تخدمها Vercel أصلًا. */
module.exports = handler;
/* v57: مُعالج التشخيص — للتأكد من أن الإشعارات مُهيّأة فعليًا على هذه النسخة (بلا أي أسرار). */
handler.__selftest = function () { return { push_enabled: push.enabled, key_len: push.publicKey.length, env_has_priv: !!process.env.VAPID_PRIVATE_KEY }; };
handler.__pushInternals = { pushNearReward, pushToCustomer, pushRecentlySent, pushConfig };
