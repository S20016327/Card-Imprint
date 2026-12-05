'use strict';
/* ===== فئات نشاط التجار + أنواع العروض (v49) =====
   مصدر موحّد تستخدمه بوابة التاجر ولوحة المزوّد والكرت.
   الأيقونات عبر fromCodePoint حتى لا تُفقد المحارف عند التحرير.
   فئة null/غير معروفة → السلوك الافتراضي ☕ كما كان (توافق رجعي كامل). */
(function () {
  const cp = (...c) => String.fromCodePoint(...c);
  const IC = {
    cafe: cp(0x2615), bakery: cp(0x1F950), salon: cp(0x2702, 0xFE0F), services: cp(0x1F4C4),
    retail: cp(0x1F6CD, 0xFE0F), fitness: cp(0x1F4AA), laundry: cp(0x1F9FA), auto: cp(0x1F697),
    education: cp(0x1F393), digital: cp(0x1F4F1), custom: cp(0x2B50),
    gift: cp(0x1F381), box: cp(0x1F4E6), tag: cp(0x1F3F7, 0xFE0F), star: cp(0x2B50)
  };
  /* كل فئة: اسم، أيقونة الختم، وحدة الختم، لونَا الكرت الافتراضي، مقترحات مكافأة/هدية/عروض */
  const LIST = [
    { key: 'cafe', ar: 'مقهى وكافيه', en: 'Cafe & Coffee', icon: IC.cafe, unit: { ar: 'مشروب', en: 'drink' }, accent: ['#0F3D30', '#1A6B54'],
      rewards: ['قهوتك المختصة مجانًا ☕', 'مشروب مجاني عند اكتمال الأختام ☕', 'خصم 20٪ على طلبك القادم ☕'],
      gifts: ['حلا هدية 🍰', 'مشروب مجاني ☕', 'بطاقة خصم 🎟️'] },
    { key: 'bakery', ar: 'مخبز وحلويات', en: 'Bakery & Sweets', icon: IC.bakery, unit: { ar: 'مخبوز', en: 'bake' }, accent: ['#5C3A17', '#8F5B24'],
      rewards: ['مخبوزاتك المفضلة مجانًا 🥐', 'صينية صغيرة هدية 🥐', 'خصم 15٪ على الطلب القادم 🥐'],
      gifts: ['قطعة حلا هدية 🍰', 'صينية صغيرة 🥐', 'بطاقة خصم 🎟️'] },
    { key: 'salon', ar: 'صالون وتجميل', en: 'Salon & Beauty', icon: IC.salon, unit: { ar: 'خدمة', en: 'service' }, accent: ['#4A2140', '#7A3568'],
      rewards: ['خدمة مجانية عند اكتمال الأختام ✂️', 'ترطيب مجاني ✂️', 'خصم 20٪ على الخدمة القادمة ✂️'],
      gifts: ['خدمة هدية 🎁', 'ترطيب مجاني ✂️', 'بطاقة خصم 🎟️'] },
    { key: 'services', ar: 'خدمات ومكاتب', en: 'Services & Offices', icon: IC.services, unit: { ar: 'معاملة', en: 'transaction' }, accent: ['#16294A', '#27497A'],
      rewards: ['خصم على معاملتك القادمة 📄', 'معاملة مجانية عند اكتمال الأختام 📄', 'أولوية إنجاز المعاملات 📄'],
      gifts: ['معاملة مجانية 📄', 'خصم على المعاملة 🎟️', 'خدمة إضافية هدية 🎁'] },
    { key: 'retail', ar: 'تجزئة ومتاجر', en: 'Retail & Stores', icon: IC.retail, unit: { ar: 'شراء', en: 'purchase' }, accent: ['#4A1F24', '#7A323C'],
      rewards: ['خصم على مشترياتك القادمة 🛍️', 'قطعة مجانية عند اكتمال الأختام 🛍️', 'قسيمة شراء 25 ر.س 🛍️'],
      gifts: ['قطعة هدية 🎁', 'قسيمة شراء 🎟️', 'خصم على الطلب 🎟️'] },
    { key: 'fitness', ar: 'رياضة ولياقة', en: 'Fitness & Gym', icon: IC.fitness, unit: { ar: 'حصة', en: 'session' }, accent: ['#23301E', '#4A6B2E'],
      rewards: ['حصة تدريبية مجانية 💪', 'خصم على التجديد 💪', 'جلسة تقييم لياقة مجانية 💪'],
      gifts: ['حصة مجانية 💪', 'جلسة تقييم هدية 🏅', 'خصم على الاشتراك 🎟️'] },
    { key: 'laundry', ar: 'مغسلة', en: 'Laundry', icon: IC.laundry, unit: { ar: 'غسلة', en: 'wash' }, accent: ['#1E3A4A', '#2E6478'],
      rewards: ['غسلة مجانية عند اكتمال الأختام 🧺', 'خصم 15٪ على الطلب القادم 🧺', 'كي مجاني 🧺'],
      gifts: ['غسلة مجانية 🧺', 'كي هدية 👔', 'خصم على الباقة 🎟️'] },
    { key: 'auto', ar: 'سيارات وورش', en: 'Auto & Workshops', icon: IC.auto, unit: { ar: 'خدمة', en: 'service' }, accent: ['#26262E', '#44444F'],
      rewards: ['خدمة مجانية عند اكتمال الأختام 🚗', 'غسيل مجاني 🚗', 'خصم على الصيانة القادمة 🚗'],
      gifts: ['غسيل مجاني 🚗', 'فحص مجاني 🔧', 'خصم على الصيانة 🎟️'] },
    { key: 'education', ar: 'تعليم وتدريب', en: 'Education & Training', icon: IC.education, unit: { ar: 'حصة', en: 'class' }, accent: ['#2E2A4A', '#4F4878'],
      rewards: ['حصة مجانية عند اكتمال الأختام 🎓', 'خصم على الدورة القادمة 🎓', 'حقيبة مواد تعليمية هدية 🎓'],
      gifts: ['حصة مجانية 🎓', 'حقيبة مواد هدية 🎒', 'خصم على الدورة 🎟️'] },
    { key: 'digital', ar: 'خدمات رقمية', en: 'Digital Services', icon: IC.digital, unit: { ar: 'طلب', en: 'order' }, accent: ['#14343A', '#1F5F66'],
      rewards: ['خدمة مجانية عند اكتمال الأختام 📱', 'خصم على الباقة القادمة 📱', 'أسبوع تجربة إضافي 📱'],
      gifts: ['أسبوع مجاني 📱', 'ترقية باقة هدية ⬆️', 'خصم على الاشتراك 🎟️'] },
    { key: 'custom', ar: 'نشاط آخر (مخصص)', en: 'Other (custom)', icon: IC.custom, unit: { ar: 'زيارة', en: 'visit' }, accent: ['#3A3226', '#6B5B3E'],
      rewards: ['مكافأة عند اكتمال الأختام ⭐', 'هدية مجانية ⭐', 'خصم على طلبك القادم ⭐'],
      gifts: ['هدية مجانية 🎁', 'بطاقة خصم 🎟️', 'ختمان زيادة ✌️'] }
  ];
  const BY = {}; LIST.forEach(c => { BY[c.key] = c; });
  /* أنواع العروض الخمسة — تعريف موحّد للواجهتين */
  const TYPES = {
    percent: { ar: 'خصم نسبة ٪', en: 'Percent discount', icon: '٪', kind: 'percent' },
    fixed: { ar: 'خصم مبلغ', en: 'Fixed amount', icon: 'ر.س', kind: 'fixed' },
    bogo: { ar: 'اشترِ 1 واحصل على 1', en: 'Buy 1 get 1', icon: '1+1', kind: 'text' },
    free: { ar: 'صنف/خدمة مجانية', en: 'Free item/service', icon: IC.gift, kind: 'text' },
    bundle: { ar: 'باقة / موسمي', en: 'Bundle / seasonal', icon: IC.box, kind: 'text' }
  };
  /* عروض مقترحة لكل فئة — مفاتيح ثابتة يطابقها الخادم عند الزرع (لا نص حر من المتصفح) */
  const OFFERS = {
    cafe: [
      { key: 'cafe-pct10', type: 'percent', value: '10', title: 'خصم 10٪ على المشروبات', desc: 'خصم 10٪ على جميع المشروبات الساخنة والباردة' },
      { key: 'cafe-bogo', type: 'bogo', value: '1 + 1', title: 'اشترِ قهوة واحصل على الثانية مجانًا', desc: 'عند شراء أي قهوة مختصة، الثانية مجانًا' },
      { key: 'cafe-free', type: 'free', value: 'حلا', title: 'حلا مجاني مع المشروبات الكبيرة', desc: 'قطعة حلا مجانية مع أي مشروب حجم كبير' },
      { key: 'cafe-bundle', type: 'bundle', value: 'باقة الصباح', title: 'باقة الصباح: قهوة + كرواسون', desc: 'قهوة مختصة مع كرواسون طازج بسعر خاص' }
    ],
    bakery: [
      { key: 'bakery-bogo', type: 'bogo', value: '1 + 1', title: 'اشترِ 1 واحصل على 1 مجانًا', desc: 'على أصناف المخبوزات المختارة' },
      { key: 'bakery-pct10', type: 'percent', value: '10', title: 'خصم 10٪ على الطلبات', desc: 'خصم 10٪ على طلبات المخبز والحلويات' },
      { key: 'bakery-free', type: 'free', value: 'قطعة مجانية', title: 'قطعة مجانية مع الطلبات 50 ر.س فأكثر', desc: 'قطعة مختارة مجانية عند بلوغ الطلب 50 ر.س' },
      { key: 'bakery-bundle', type: 'bundle', value: 'صينية مناسبات', title: 'صينية مناسبات بسعر خاص', desc: 'صينية حلويات للمناسبات بسعر مخفّض' }
    ],
    salon: [
      { key: 'salon-pct20', type: 'percent', value: '20', title: 'خصم 20٪ على الخدمات', desc: 'خصم 20٪ على خدمات القص والتصفيف والعناية' },
      { key: 'salon-free', type: 'free', value: 'ترطيب', title: 'ترطيب مجاني مع أي خدمة', desc: 'جلسة ترطيب مجانية مع أي خدمة مدفوعة' },
      { key: 'salon-bogo', type: 'bogo', value: '1 + 1', title: 'احجز خدمة واحصل على الثانية مجانًا', desc: 'على الخدمات المختارة — حسب توفر المواعيد' },
      { key: 'salon-bundle', type: 'bundle', value: 'باقة العروس', title: 'باقة العروس الكاملة بسعر خاص', desc: 'تجهيز كامل للعروس بسعر باقة مخفّض' }
    ],
    services: [
      { key: 'services-pct15', type: 'percent', value: '15', title: 'خصم 15٪ على المعاملة القادمة', desc: 'خصم 15٪ على المعاملة التالية بعد اكتمال الحالية' },
      { key: 'services-free', type: 'free', value: 'معاملة', title: 'معاملة مجانية عند إنجاز 5 معاملات', desc: 'معاملة سادسة مجانية لكل 5 معاملات منجزة' },
      { key: 'services-fixed50', type: 'fixed', value: '50', title: 'خصم 50 ر.س على باقة الخدمات', desc: 'خصم 50 ر.س عند طلب باقة خدمات متعددة' },
      { key: 'services-bundle', type: 'bundle', value: 'باقة إنجاز الأسرة', title: 'باقة إنجاز الأسرة — معاملات متعددة بسعر واحد', desc: 'معاملات أفراد الأسرة في باقة واحدة بسعر مخفّض' }
    ],
    retail: [
      { key: 'retail-pct15', type: 'percent', value: '15', title: 'خصم 15٪ على المشتريات', desc: 'خصم 15٪ على أصناف مختارة من المتجر' },
      { key: 'retail-fixed30', type: 'fixed', value: '30', title: 'خصم 30 ر.س عند الشراء بـ 200 ر.س فأكثر', desc: 'خصم 30 ر.س للطلبات التي تبلغ 200 ر.س فأكثر' },
      { key: 'retail-bogo', type: 'bogo', value: '1 + 1', title: 'اشترِ قطعة واحصل على الثانية مجانًا', desc: 'على أصناف مختارة — الأقل سعرًا مجانًا' },
      { key: 'retail-bundle', type: 'bundle', value: 'باقة الموسم', title: 'باقة الموسم — أصناف مختارة بسعر خاص', desc: 'مجموعة أصناف موسمية بسعر باقة مخفّض' }
    ],
    fitness: [
      { key: 'fitness-free', type: 'free', value: 'حصة تجريبية', title: 'حصة تجريبية مجانية', desc: 'حصة تدريبية تجريبية مجانية للزوار الجدد' },
      { key: 'fitness-pct20', type: 'percent', value: '20', title: 'خصم 20٪ على الاشتراك الشهري', desc: 'خصم 20٪ على الاشتراك الشهري الجديد' },
      { key: 'fitness-fixed100', type: 'fixed', value: '100', title: 'خصم 100 ر.س على الاشتراك السنوي', desc: 'خصم 100 ر.س عند الاشتراك السنوي' },
      { key: 'fitness-bundle', type: 'bundle', value: 'باقة الشهرين', title: 'اشتراك شهرين بسعر شهر', desc: 'اشترك شهرين واحصل على الشهر الثاني مجانًا' }
    ],
    laundry: [
      { key: 'laundry-pct15', type: 'percent', value: '15', title: 'خصم 15٪ على الغسيل', desc: 'خصم 15٪ على خدمات الغسيل والكي' },
      { key: 'laundry-free', type: 'free', value: 'غسلة', title: 'غسلة مجانية عند 5 غسلات', desc: 'غسلة سادسة مجانية لكل 5 غسلات' },
      { key: 'laundry-fixed25', type: 'fixed', value: '25', title: 'خصم 25 ر.س على الباقة الشهرية', desc: 'خصم 25 ر.س عند الاشتراك في الباقة الشهرية' },
      { key: 'laundry-bundle', type: 'bundle', value: 'الباقة الشهرية', title: 'باقة غسيل شهرية بسعر خاص', desc: 'عدد غسلات شهري ثابت بسعر مخفّض' }
    ],
    auto: [
      { key: 'auto-pct15', type: 'percent', value: '15', title: 'خصم 15٪ على الصيانة', desc: 'خصم 15٪ على خدمات الصيانة الدورية' },
      { key: 'auto-free', type: 'free', value: 'غسيل', title: 'غسيل مجاني مع تغيير الزيت', desc: 'غسيل خارجي مجاني مع كل تغيير زيت' },
      { key: 'auto-fixed50', type: 'fixed', value: '50', title: 'خصم 50 ر.س على الباقة الشاملة', desc: 'خصم 50 ر.س على باقة الفحص والصيانة الشاملة' },
      { key: 'auto-bundle', type: 'bundle', value: 'باقة العناية', title: 'باقة العناية الشاملة بسعر خاص', desc: 'فحص + صيانة + غسيل في باقة واحدة' }
    ],
    education: [
      { key: 'education-free', type: 'free', value: 'حصة تجريبية', title: 'حصة تجريبية مجانية', desc: 'حصة تجريبية مجانية قبل التسجيل' },
      { key: 'education-pct20', type: 'percent', value: '20', title: 'خصم 20٪ على الدورة', desc: 'خصم 20٪ على رسوم الدورة القادمة' },
      { key: 'education-fixed100', type: 'fixed', value: '100', title: 'خصم 100 ر.س على التسجيل المبكر', desc: 'خصم 100 ر.س للتسجيل قبل بدء الدورة' },
      { key: 'education-bundle', type: 'bundle', value: 'باقة الفصل', title: 'باقة الفصل الدراسي كاملة بسعر خاص', desc: 'جميع حصص الفصل بسعر باقة مخفّض' }
    ],
    digital: [
      { key: 'digital-pct20', type: 'percent', value: '20', title: 'خصم 20٪ على الباقات', desc: 'خصم 20٪ على باقات الخدمات الرقمية' },
      { key: 'digital-free', type: 'free', value: 'تجربة أسبوع', title: 'تجربة مجانية لمدة أسبوع', desc: 'أسبوع تجربة مجاني كامل قبل الاشتراك' },
      { key: 'digital-fixed50', type: 'fixed', value: '50', title: 'خصم 50 ر.س على الاشتراك السنوي', desc: 'خصم 50 ر.س عند الاشتراك السنوي' },
      { key: 'digital-bundle', type: 'bundle', value: 'باقة الأعمال', title: 'باقة الأعمال — خدمات متعددة بسعر واحد', desc: 'حزمة خدمات رقمية للأعمال بسعر مخفّض' }
    ],
    custom: [
      { key: 'custom-pct10', type: 'percent', value: '10', title: 'خصم 10٪ على الطلبات', desc: 'خصم 10٪ على طلبات العملاء' },
      { key: 'custom-bogo', type: 'bogo', value: '1 + 1', title: 'اشترِ 1 واحصل على 1 مجانًا', desc: 'عرض اشترِ 1 واحصل على 1 على أصناف مختارة' },
      { key: 'custom-free', type: 'free', value: 'هدية', title: 'هدية مجانية مع أول زيارة', desc: 'هدية ترحيبية مجانية لكل عميل جديد' },
      { key: 'custom-bundle', type: 'bundle', value: 'باقة خاصة', title: 'باقة خاصة بسعر مميز', desc: 'مجموعة خدمات/أصناف في باقة بسعر مخفّض' }
    ]
  };
  const STATUS = {
    active: { ar: 'نشط', en: 'Active', kind: 'ok' },
    scheduled: { ar: 'مجدول', en: 'Scheduled', kind: 'info' },
    ended: { ar: 'منتهٍ', en: 'Ended', kind: 'neutral' },
    paused: { ar: 'موقوف', en: 'Paused', kind: 'warn' }
  };
  function norm(k) { return BY[k] ? k : null; }
  function icon(k) { const c = BY[k]; return c ? c.icon : IC.cafe; }
  function label(k, customLabel, lang) {
    const c = BY[k];
    if (!c) return lang === 'en' ? 'Not set' : 'غير محددة';
    if (k === 'custom' && customLabel) return String(customLabel);
    return lang === 'en' ? c.en : c.ar;
  }
  function offers(k) { return OFFERS[norm(k)] || OFFERS.custom; }
  function accent(k) { const c = BY[k]; return c ? c.accent : null; }
  window.BasmaCategories = { LIST, BY, TYPES, OFFERS, STATUS, IC, norm, icon, label, offers, accent };
})();
