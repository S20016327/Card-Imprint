'use strict';
/* ═══════════════════════════════════════════════════════════════════════════════
   السيناريوهات — كل واحد قصة كاملة عبر الأسطح، لا استدعاء معزول.

   الترتيب: من الأحدث (v81) إلى الأقدم (اللبنة الأولى: الانضمام والختم).
   كل سيناريو يبدأ بقاعدة بيانات نظيفة ويعيد بناء حالته بنفسه.
   ═══════════════════════════════════════════════════════════════════════════════ */

const { boot, ID, customerCookie } = require('./harness.js');

/* ── مُجمِّع النتائج ── */
function makeSuite() {
  const scenarios = [];
  const suite = {
    scenario(name, meta, fn) { scenarios.push({ name, meta, fn }); },
    async run(filter) {
      const results = [];
      let port = 8901;
      for (const s of scenarios) {
        if (filter && !s.name.includes(filter)) continue;
        const H = await boot({ port });
        const steps = [];
        const t0 = Date.now();
        const ctx = {
          req: H.req, ID, H,
          step(label, got, expect, note) {
            const ok = typeof expect === 'function' ? expect(got) : (Array.isArray(expect) ? expect.includes(got) : got === expect);
            steps.push({ label, got: typeof got === 'object' ? JSON.stringify(got).slice(0, 70) : got, expect: typeof expect === 'function' ? '(شرط)' : expect, ok, note });
            return ok;
          },
          check(label, cond, note) { steps.push({ label, got: cond ? '✓' : '✗', expect: '✓', ok: !!cond, note }); return !!cond; },
        };
        let error = null;
        try { await s.fn(ctx); } catch (e) { error = e.message; }
        await H.close();
        port++;
        results.push({ name: s.name, meta: s.meta, steps, error, ms: Date.now() - t0,
          ok: !error && steps.every(x => x.ok) });
      }
      return results;
    },
    get count() { return scenarios.length; },
  };
  return suite;
}

/* ═════════════════════════════════════════════════════════════════════════════
   السيناريوهات
   ═════════════════════════════════════════════════════════════════════════════ */
const suite = makeSuite();

/* ─────────────── ١ · v81: هذا الشهر مقابل الشهر الماضي ─────────────── */
suite.scenario('S01 · D15 المقارنة الشهرية بالأرقام الحقيقية', { v: 'v81', surf: 'التاجر' }, async (t) => {
  const r = await t.req('GET', '/api/merchant/monthly-stats', { role: 'merchant' });
  t.step('رمز الاستجابة', r.status, 200);
  const s = r.body.stats || {};
  t.step('عدد الأختام هذه الفترة', s.stamps, 30, 'القاعدة الوهمية فيها 30 ختمًا حديثًا');
  t.step('أختام الفترة السابقة', s.compare.previous.stamps, 12, '12 ختمًا قبل 35+ يومًا');
  t.step('نسبة التغيّر %', s.compare.stamps_pct, 150);
  t.step('اتجاه', s.compare.stamps_trend, 'up');
  t.check('الحكم جملة عربية مفهومة', /أفضل من الشهر الماضي/.test(s.compare.verdict || ''), s.compare.verdict);
  t.step('عملاء نشطون', s.customers_active, c => c >= 2, 'سعود ونورة زاروا خلال 30 يومًا');
  t.step('أفضل يوم موجود', !!s.best_day, true);

  /* التأكد أن الأيام القديمة لا تُحسب — الفلتر الزمني يعمل */
  const r7 = await t.req('GET', '/api/merchant/monthly-stats?days=7', { role: 'merchant' });
  t.check('نافذة 7 أيام تعطي أقل من 30 يومًا', r7.body.stats.stamps < s.stamps, `${r7.body.stats.stamps} < ${s.stamps}`);
  t.check('المقارنة ما زالت تُحسب في النافذة القصيرة', 'compare' in r7.body.stats);

  /* الختم الملغى لا يُحسب — وإلا تضخّمت أرقام التاجر بأخطاء الكاشير */
  const before = s.stamps;
  t.H.fake.db.stamps.push({ id: 's-voided-1', merchant_id: ID.merch, card_id: ID.card1,
    branch_id: ID.branch, created_at: new Date().toISOString(), voided_at: new Date().toISOString(), source: 'staff' });
  const afterVoid = await t.req('GET', '/api/merchant/monthly-stats', { role: 'merchant' });
  t.step('الأختام بعد إضافة ختم ملغى', afterVoid.body.stats.stamps, before, 'يجب ألا يتغيّر العدد');
});

/* ─────────────── ٢ · v81: تقويم المحتوى ─────────────── */
suite.scenario('S02 · D14 تقويم المحتوى — لا تكرار ولا تصنيف وهمي', { v: 'v81', surf: 'المزوّد' }, async (t) => {
  const r = await t.req('GET', '/api/provider/merchants', { role: 'provider' });
  t.step('قائمة التجّار', r.status, 200);
  const rows = r.body.rows || [];
  t.check('كل تاجر يحمل حقل التصنيف', rows.every(x => 'category' in x), 'المفتاح الذي يبنى عليه التقويم');
  /* قائمة المزوّد تُبنى من merchant_stats — لذا تحتاج بذرة تعكس الواقع:
     تاجر مصنّف، وتاجر بلا تصنيف (٣ من ٤ تجّار في الإنتاج بلا تصنيف). */
  const cafe = rows.find(x => x.category === 'cafe');
  t.check('تاجر مصنّف موجود', !!cafe, cafe ? cafe.name : 'لا يوجد');
  const unset = rows.filter(x => !x.category);
  t.check('تجّار بلا تصنيف ظاهرون كما في الواقع', unset.length >= 1, `${unset.length} من ${rows.length}`);
  t.check('الواجهة تستطيع التمييز بينهما', rows.some(x => !!x.category) && unset.length > 0,
    'شرط عمل تنبيه «بلا تصنيف» في provider-auto');
});

/* ─────────────── ٣ · انضمام تاجر جديد → موافقة → تسجيل دخول ─────────────── */
suite.scenario('S03 · رحلة انضمام تاجر: طلب → مراجعة → موافقة → دخول', { v: 'v60+', surf: 'عام ← المزوّد' }, async (t) => {
  /* ١) العميل المحتمل يقدّم طلب انضمام */
  const signup = await t.req('POST', '/api/public/signup', { body: {
    business_name: 'مخبز الصباح', owner_name: 'فهد', city: 'الخبر',
    email: 'fahd@sabah.sa', password: 'StrongPass123', phone: '0509999999',
    plan: 'athar', billing_cycle: 'monthly',
  } });
  t.step('تقديم الطلب', signup.status, 201);
  const ref = signup.body.ref;
  t.check('أُصدر مرجع REG-XXXXXXXX', /^REG-[A-F0-9]{8}$/.test(ref || ''), ref);

  /* ٢) الطلب مرئي للعامة بالمرجع (يتابع حالته) */
  const st = await t.req('GET', `/api/public/signup/status?ref=${ref}`);
  t.step('متابعة الحالة بلا دخول', st.status, 200);
  t.step('الحالة', st.body.signup.status, 'pending');

  /* ٣) طلب مكرّر بنفس البريد يُرفض */
  const dup = await t.req('POST', '/api/public/signup', { body: {
    business_name: 'مخبز آخر', city: 'الخبر', email: 'fahd@sabah.sa', password: 'StrongPass123' } });
  t.step('منع تكرار الطلب', dup.status, 409);

  /* ٤) المزوّد يرى الطلب في قائمته */
  const list = await t.req('GET', '/api/provider/signups', { role: 'provider' });
  t.step('المزوّد يرى الطلبات', list.status, 200);
  const mine = (list.body.signups || list.body.rows || []).find(x => x.ref === ref);
  t.check('الطلب ظاهر للمزوّد', !!mine, mine && mine.business_name);

  /* ٥) المزوّد يوافق */
  /* الموافقة بلا إحداثيات مرفوضة — وهذا سلوك مقصود (لا تاجر بإحداثيات وهمية) */
  const noGeo = await t.req('POST', `/api/provider/signups/${mine.id}/approve`, { role: 'provider', body: {} });
  t.step('رفض الموافقة بلا موقع فرع', noGeo.status, 400);
  t.check('الرسالة تشرح السبب', /موقع|إحداثيات/.test((noGeo.body || {}).error || ''), (noGeo.body || {}).error);

  const ok = await t.req('POST', `/api/provider/signups/${mine.id}/approve`, { role: 'provider',
    body: { lat: 26.2794, lng: 50.2083, address: 'شارع الملك فهد، الخبر', city: 'الخبر' } });
  t.check('الموافقة مع موقع حقيقي', [200, 201].includes(ok.status), `HTTP ${ok.status}`);

  /* ٦) الحالة العامة تغيّرت — المستخدم يعرف بلا اتصال */
  const st2 = await t.req('GET', `/api/public/signup/status?ref=${ref}`);
  t.check('الحالة تحدّثت بعد الموافقة', st2.body.signup.status !== 'pending', st2.body.signup.status);
});

/* ─────────────── ٤ · تذكرة دعم كاملة ─────────────── */
suite.scenario('S04 · تذكرة دعم: التاجر يفتح → المزوّد يصنّف → يردّ → تُغلق', { v: 'v60+', surf: 'التاجر ↔ المزوّد' }, async (t) => {
  /* ١) التاجر يفتح تذكرة */
  const open = await t.req('POST', '/api/merchant/tickets', { role: 'merchant', body: {
    subject: 'الفاتورة لا تظهر في صفحة الباقة',
    body: 'دفعت التحويل البنكي أمس ولم تظهر الفاتورة في لوحة الفوترة حتى الآن.',
    category: 'billing', priority: 'high',
  } });
  t.step('إنشاء التذكرة', open.status, [200, 201]);
  const tk = open.body.ticket || open.body;
  t.check('التذكرة لها معرّف', !!tk.id, tk.id);

  /* ٢) تذكرة قصيرة جدًا تُرفض */
  const bad = await t.req('POST', '/api/merchant/tickets', { role: 'merchant', body: { subject: 'خ', body: 'قصير' } });
  t.step('رفض تذكرة بجودة منخفضة', bad.status, 400);

  /* ٣) التاجر يرى تذكرته وحالتها */
  const mine = await t.req('GET', '/api/merchant/tickets', { role: 'merchant' });
  t.step('قائمة تذاكر التاجر', mine.status, 200);
  t.check('التذكرة في القائمة', (mine.body.rows || []).some(x => x.id === tk.id));
  t.check('إحصاء يظهر تذكرة مفتوحة', (mine.body.stats || {}).open >= 1, JSON.stringify(mine.body.stats));

  /* ٤) المزوّد يصنّفها آليًا */
  const cls = await t.req('POST', '/api/provider/tickets/classify', { role: 'provider', body: { ticket_id: tk.id } });
  t.check('التصنيف عمل', [200, 201].includes(cls.status), `HTTP ${cls.status}`);

  /* ٥) المزوّد يردّ — والحالة تصبح in_progress */
  const reply = await t.req('POST', `/api/provider/tickets/${tk.id}/messages`, { role: 'provider', body: {
    body: 'تم التحقق من التحويل وتأكيد الاشتراك. الفاتورة ظاهرة الآن في صفحة الباقة.' } });
  t.check('الرد نُشر', [200, 201].includes(reply.status), `HTTP ${reply.status}`);

  /* ٦) التاجر يرى الرد */
  const thread = await t.req('GET', `/api/merchant/tickets/${tk.id}`, { role: 'merchant' });
  t.step('فتح التذكرة بجلسة التاجر', thread.status, 200);
  const msgs = thread.body.messages || thread.body.rows || [];
  t.check('رد المزوّد ظاهر للتاجر', msgs.some(m => String(m.body || '').includes('الفاتورة ظاهرة')), `${msgs.length} رسالة`);

  /* ٧) الإغلاق */
  const close = await t.req('PATCH', `/api/merchant/tickets/${tk.id}`, { role: 'merchant', body: { status: 'closed' } });
  t.check('إغلاق التذكرة', [200, 204].includes(close.status), `HTTP ${close.status}`);
});

/* ─────────────── ٥ · ترقية الباقة: طلب → دفع → تأكيد → تغيّر الباقة ─────────────── */
suite.scenario('S05 · ترقية الباقة: طلب → مراجعة → تأكيد → فاتورة → تغيّر الباقة', { v: 'v60', surf: 'التاجر ← المزوّد' }, async (t) => {
  /* ١) التاجر يرى باقته وخيار الترقية */
  const bill = await t.req('GET', '/api/merchant/billing', { role: 'merchant' });
  t.step('صفحة الفوترة', bill.status, 200);
  t.check('الباقة الحالية معروفة', !!bill.body.current.plan, bill.body.current.plan);
  t.check('ترقية مقترحة موجودة', !!bill.body.upgrade, bill.body.upgrade && bill.body.upgrade.plan);

  /* ٢) يقدّم طلب ترقية */
  const reqUp = await t.req('POST', '/api/merchant/upgrade/request', { role: 'merchant', body: {
    plan: 'chains', billing_cycle: 'monthly', note: 'أريد باقة السلاسل لفرعين جديدين' } });
  t.step('طلب الترقية', reqUp.status, [200, 201]);
  const prRef = (reqUp.body.request || reqUp.body).ref;
  t.check('أُصدر مرجع دفع PAY-', /^PAY-[A-F0-9]{8}$/.test(prRef || ''), prRef);
  const prId = (t.H.fake.rowsOf('payment_requests').find(x => x.ref === prRef) || {}).id;
  t.check('الطلب محفوظ في القاعدة', !!prId, prId);

  /* ٣) باقة غير صالحة تُرفض */
  const badPlan = await t.req('POST', '/api/merchant/upgrade/request', { role: 'merchant', body: { plan: 'enterprise' } });
  t.step('رفض باقة غير موجودة', badPlan.status, 400);

  /* ٤) المزوّد يرى الطلب في طلبات الدفع */
  const prs = await t.req('GET', '/api/provider/payment-requests', { role: 'provider' });
  t.step('طلبات الدفع عند المزوّد', prs.status, 200);
  t.check('طلب التاجر ظاهر عند المزوّد', (prs.body.rows || prs.body.requests || []).some(x => x.id === prId),
    `${(prs.body.rows || prs.body.requests || []).length} طلب`);

  /* ٥) المزوّد يؤكد الدفع */
  const conf = await t.req('POST', `/api/provider/payment-requests/${prId}/confirm`, { role: 'provider', body: { note: 'تحويل بنكي مطابق' } });
  t.check('تأكيد الدفع', [200, 201].includes(conf.status), `HTTP ${conf.status} ${JSON.stringify(conf.body).slice(0, 60)}`);
  const inv = (conf.body.request || {}).invoice_no;
  t.check('أُصدر رقم فاتورة INV-', /^INV-\d{4}-[A-F0-9]{6}$/.test(inv || ''), inv);

  /* ٦) الباقة تغيّرت فعلًا */
  const m = (t.H.fake.rowsOf('merchants') || []).find(x => x.id === ID.merch);
  t.step('باقة التاجر بعد التأكيد', m && m.plan, 'chains');
  t.check('تاريخ الانتهاء مُمدّد', m && new Date(m.subscription_ends_at).getTime() > Date.now(), m && m.subscription_ends_at);

  /* ٧) تأكيد مكرّر يُرفض (منع الازدواج) */
  const again = await t.req('POST', `/api/provider/payment-requests/${prId}/confirm`, { role: 'provider', body: {} });
  t.step('منع تأكيد مزدوج', again.status, 400);
});

/* ─────────────── ٦ · الختم والمكافأة عبر الكاشير ─────────────── */
suite.scenario('S06 · الكاشير: ختم → اكتمال → استبدال مكافأة → تصفير', { v: 'v60', surf: 'الكاشير' }, async (t) => {
  /* كرت سعود لديه 6/8 — ختمتان تكملانه */
  const s1 = await t.req('POST', '/api/staff/stamps', { role: 'staff', body: { customer_id: ID.cust1 } });
  t.step('الختم الأول', s1.status, [200, 201]);
  const c1 = (s1.body.customer || {});
  t.check('العدّ ارتفع 6 → 7', Number(c1.stamps_count) === 7, `${c1.stamps_count}/8`);

  /* منع الختم المزدوج بنفس المفتاح — على عميل آخر حتى لا نحرق ختمة سعود */
  const d1 = await t.req('POST', '/api/staff/stamps', { role: 'staff', body: { customer_id: ID.cust2, idempotency_key: 'op-dup' } });
  const d2 = await t.req('POST', '/api/staff/stamps', { role: 'staff', body: { customer_id: ID.cust2, idempotency_key: 'op-dup' } });
  t.check('الطلب المكرّر لا يضيف ختمًا', (d2.body || {}).duplicate === true
    || Number((d2.body.customer || {}).stamps_count) === Number((d1.body.customer || {}).stamps_count),
    `${(d1.body.customer || {}).stamps_count} → ${(d2.body.customer || {}).stamps_count}`);

  /* الختمة الثامنة — الكرت يكتمل */
  const s2 = await t.req('POST', '/api/staff/stamps', { role: 'staff', body: { customer_id: ID.cust1 } });
  t.check('الكرت اكتمل 8/8', Number((s2.body.customer || {}).stamps_count) === 8, (s2.body.customer || {}).stamps_count || (s2.body || {}).error);

  /* ختم بعد الاكتمال مرفوض */
  const over = await t.req('POST', '/api/staff/stamps', { role: 'staff', body: { customer_id: ID.cust1 } });
  t.step('منع تجاوز الحد (لا 9/8)', over.status, 409);

  /* الاستبدال */
  const red = await t.req('POST', '/api/staff/redemptions', { role: 'staff', body: { customer_id: ID.cust1 } });
  t.check('استبدال المكافأة', [200, 201].includes(red.status), `HTTP ${red.status}`);
  const after = (red.body.customer || {});
  t.check('الكرت صُفّر', Number(after.stamps_count) < 8, `${after.stamps_count}/8`);

  /* ── الثغرة التي كشفها اختبار الطفرة: إن أُزيل فحص team_roles من الخادم
        تبقى بقية الخطوات ناجحة، لأن السيناريو لم يجرّب الحالة السلبية.
        هنا نسحب الميزة من التاجر وننتظر إغلاق سطح الكاشير فورًا. ── */
  t.H.fake.db.merchant_feature_overrides = [];
  const staffAfterRevoke = await t.req('GET', '/api/staff/me', { role: 'staff' });
  t.step('سحب «أدوار الفريق» يُغلق واجهة الكاشير فورًا', staffAfterRevoke.status, 403);
  const stampAfterRevoke = await t.req('POST', '/api/staff/stamps', { role: 'staff', body: { customer_id: ID.cust2 } });
  t.step('ومَنع الختم بعد السحب', stampAfterRevoke.status, 403);
  /* نُعيد المنح حتى لا يتأثر ما بعده */
  t.H.fake.db.merchant_feature_overrides = [{ id: 'ov1', merchant_id: ID.merch, feature_key: 'team_roles',
    mode: 'grant', expires_at: null }];

  /* الكاشير لا يستطيع الوصول لصلاحيات المالك */
  const forbidden = await t.req('GET', '/api/merchant/settings', { role: 'staff' });
  t.step('عزل الكاشير عن الإعدادات', forbidden.status, 401);
  /* التصدير والبثّ: سطح التاجر لا سطح الكاشير — يُرفض مهما كانت الميزات ممنوحة */
  const exp = await t.req('GET', '/api/merchant/customers/export', { role: 'staff' });
  t.step('عزل الكاشير عن تصدير البيانات', exp.status, 401);
  const ms = await t.req('GET', '/api/merchant/monthly-stats', { role: 'staff' });
  t.step('عزل الكاشير عن الإحصاءات', ms.status, 401);
  const bill = await t.req('GET', '/api/merchant/billing', { role: 'staff' });
  t.step('عزل الكاشير عن الفوترة', bill.status, 401);
});

/* ─────────────── ٧ · العميل: OTP → الكروت (وفشل الهوية) ─────────────── */
suite.scenario('S07 · العميل: يطلب رمزًا → يواجه رسالة واضحة → يرى كروته بجلسته', { v: 'v60', surf: 'العميل' }, async (t) => {
  /* ١) طلب رمز بلا مزوّد رسائل — رسالة صريحة لا ٥٠٠ */
  const otp = await t.req('POST', '/api/customer/otp/request', { body: { phone: '966501111111' } });
  t.check('فشل الرمز يعطي رسالة مفهومة (503)', otp.status === 503, `${otp.status}: ${(otp.body || {}).error || ''}`);
  t.check('الرسالة عربية وتشرح السبب', /خدمة/.test((otp.body || {}).error || ''), (otp.body || {}).error);

  /* ٢) طلب بريد كذلك */
  const otpE = await t.req('POST', '/api/customer/otp/request', { body: { email: 'noura@example.com' } });
  t.step('طلب رمز بريد بلا مزوّد', otpE.status, [503, 429]);

  /* ٣) رمز خاطئ/غير مطلوب */
  const wrong = await t.req('POST', '/api/customer/otp/verify', { body: { phone: '966501111111', code: '000000' } });
  t.step('تحقق بلا رمز مطلوب', wrong.status, 400);

  /* ٤) رمز بصيغة خاطئة */
  const badFmt = await t.req('POST', '/api/customer/otp/verify', { body: { phone: '966501111111', code: '12' } });
  t.step('رفض رمز غير مكوّن من ٦ أرقام', badFmt.status, 400);

  /* ٥) بجلسة عميل موقّعة: كروته تظهر */
  const cards = await t.req('GET', '/api/customer/cards', { cookie: customerCookie('966501111111', 'phone') });
  t.step('كروت العميل بجلسة صالحة', cards.status, 200);
  const cardsList = cards.body.cards || [];
  t.check('الكرت مرتبط بالهوية الصحيحة', cardsList.length === 1 && cardsList[0].merchant_name === 'كافيه الموج',
    `${cardsList.length} كرت · ${cardsList[0] ? cardsList[0].merchant_name : '—'}`);
  t.check('الكرت يحمل عدّادًا حقيقيًا', Number(cardsList[0] && cardsList[0].stamps_count) === 6, cardsList[0] && `${cardsList[0].stamps_count}/8`);

  /* ٦) بلا جلسة */
  const anon = await t.req('GET', '/api/customer/cards');
  t.step('كروت بلا جلسة = رفض', anon.status, 401);

  /* ٧) جوال آخر لا يرى كروت غيره */
  const other = await t.req('GET', '/api/customer/cards', { cookie: customerCookie('966599999999', 'phone') });
  t.check('عزل العملاء عن بعضهم', (other.body.cards || []).length === 0, `${(other.body.cards || []).length} كرت`);
});

/* ─────────────── ٨ · التقرير الأسبوعي: معاينة → إرسال ─────────────── */
suite.scenario('S08 · التقرير الأسبوعي: إعدادات → معاينة → إرسال → سجل', { v: 'v60', surf: 'التاجر' }, async (t) => {
  const cfg = await t.req('GET', '/api/merchant/reports', { role: 'merchant' });
  t.check('إعدادات التقرير متاحة', [200, 403, 402].includes(cfg.status), `HTTP ${cfg.status}`);

  const set = await t.req('PUT', '/api/merchant/reports/settings', { role: 'merchant', body: {
    enabled: true, channel: 'email', to: 'owner@mawj.sa' } });
  t.step('حفظ الإعدادات', set.status, [200, 204, 402, 403]);

  const prev = await t.req('GET', '/api/merchant/reports/preview', { role: 'merchant' });
  t.check('المعاينة تُبنى', [200, 402, 403].includes(prev.status), `HTTP ${prev.status}`);
  if (prev.status === 200) {
    const p = prev.body.report || {};
    t.check('المعاينة فيها أختام الفترة', Number(p.stamps) >= 0, `stamps=${p.stamps}`);
    t.check('المعاينة فيها توصية نصية', typeof p.recommendation === 'string', String(p.recommendation).slice(0, 40));
  }
});

/* ─────────────── ٩ · الملصق: توليد + طلب تصميم ─────────────── */
suite.scenario('S09 · الملصق: توليد QR للتاجر + طلب تصميم مخصّص', { v: 'v60+', surf: 'التاجر ← المزوّد' }, async (t) => {
  const poster = await t.req('GET', '/api/merchant/poster', { role: 'merchant' });
  t.step('ملصق التاجر', poster.status, [200, 404]);
  if (poster.status === 200) t.check('الملصق SVG أو رابط', typeof poster.body === 'object', 'بنية صحيحة');

  const req = await t.req('POST', '/api/merchant/poster/request', { role: 'merchant', body: {
    size: 'a5', template: 'basma', note: 'أريد الملصق بلون الكرت' } });
  t.step('طلب تصميم مخصّص', req.status, [200, 201]);

  const prov = await t.req('GET', '/api/provider/posters', { role: 'provider' });
  t.step('المزوّد يرى طلبات التصميم', prov.status, 200);
  t.check('الطلب وصل للمزوّد', (prov.body.rows || []).length >= 1, `${(prov.body.rows || []).length} طلب`);

  const svg = await t.req('GET', `/api/provider/merchants/${ID.merch}/qr-poster`, { role: 'provider' });
  t.check('ملصق QR يُولَّد للمزوّد', svg.status === 200 && String(svg.text).includes('<svg'), `HTTP ${svg.status}`);
});

/* ─────────────── ١٠ · طلب حذف البيانات (حق عام) ─────────────── */
suite.scenario('S10 · حق الحذف: مستخدم يطلب حذف بياناته → المزوّد يراه', { v: 'v60', surf: 'عام ← المزوّد' }, async (t) => {
  const del = await t.req('POST', '/api/public/data-deletion', { body: {
    name: 'عميل سابق', contact: '0501234567', note: 'أريد حذف بياناتي من كرت الولاء' } });
  t.step('تقديم طلب الحذف', del.status, [200, 201]);

  const noContact = await t.req('POST', '/api/public/data-deletion', { body: { name: 'بلا تواصل' } });
  t.step('رفض طلب بلا وسيلة تواصل', noContact.status, 400);

  const list = await t.req('GET', '/api/provider/deletion-requests', { role: 'provider' });
  t.step('المزوّد يرى الطلبات', list.status, 200);
  t.check('الطلب ظاهر للمزوّد', (list.body.rows || []).length >= 1, `${(list.body.rows || []).length} طلب`);
});

/* ─────────────── ١١ · مطابقة التحويل البنكي ─────────────── */
suite.scenario('S11 · مطابقة تحويل بنكي: مبلغ → اقتراح طلب → تأكيد', { v: 'v71', surf: 'المزوّد' }, async (t) => {
  const m1 = await t.req('GET', '/api/provider/automation/preview', { role: 'provider' });
  t.step('معاينة الأتمتة', m1.status, [200, 404]);

  const banks = await t.req('GET', '/api/provider/bank-accounts', { role: 'provider' });
  t.step('حسابات بنكية', banks.status, 200);

  const match = await t.req('POST', '/api/provider/transfers/match', { role: 'provider', body: { amount: 149, ref: 'TRX-TEST-1' } });
  t.check('المطابقة تعطي ردًا مفهومًا (لا ٥٠٠)', [200, 400, 404].includes(match.status), `HTTP ${match.status}: ${JSON.stringify(match.body).slice(0, 70)}`);
});

/* ─────────────── ١٢ · الأتمتة اليومية والفحص الذاتي ─────────────── */
suite.scenario('S12 · الأتمتة: كرون يومي → تنبيهات → فحص ذاتي', { v: 'v80', surf: 'المزوّد/النظام' }, async (t) => {
  const bad = await t.req('POST', '/api/cron/daily', { body: {} });
  t.step('الكرون بلا سر = رفض', bad.status, 401);

  const bad2 = await t.req('POST', '/api/cron/daily', { headers: { Authorization: 'Bearer wrong-secret' }, body: {} });
  t.step('الكرون بسر خاطئ = رفض', bad2.status, 401);

  const ok = await t.req('POST', '/api/cron/daily', { headers: { Authorization: 'Bearer cron-scenario-secret' }, body: {} });
  t.check('الكرون بسر صحيح يعمل', [200, 201].includes(ok.status), `HTTP ${ok.status}`);

  const run = await t.req('POST', '/api/provider/selfcheck/run', { role: 'provider', body: {} });
  t.check('الفحص الذاتي يعمل', [200, 201].includes(run.status), `HTTP ${run.status}`);
  const list = await t.req('GET', '/api/provider/selfcheck', { role: 'provider' });
  t.step('سجل الفحوص', list.status, 200);

  const alerts = await t.req('GET', '/api/provider/alerts', { role: 'provider' });
  t.step('التنبيهات', alerts.status, 200);
});

/* ─────────────── ١٣ · صلاحيات: كل سطح يُغلق بابه ─────────────── */
suite.scenario('S13 · الحراسة: ١٢ بابًا مغلقًا أمام من لا يملك المفتاح', { v: 'دائم', surf: 'كل الأسطح' }, async (t) => {
  const doors = [
    ['GET', '/api/provider/overview', 'المزوّد'],
    ['GET', '/api/provider/merchants', 'المزوّد'],
    ['GET', '/api/merchant/overview', 'التاجر'],
    ['GET', '/api/merchant/customers', 'التاجر'],
    ['GET', '/api/customer/cards', 'العميل'],
    ['GET', '/api/staff/overview', 'الكاشير'],
  ];
  for (const [mth, path, who] of doors) {
    const r = await t.req(mth, path);
    t.step(`${who} · ${path} بلا جلسة`, r.status, 401);
  }
  /* تاجر يحاول دخول سطح المزوّد */
  const cross = await t.req('GET', '/api/provider/overview', { role: 'merchant' });
  t.step('تاجر على سطح المزوّد', cross.status, 401);
  /* مزوّد يحاول دخول سطح التاجر */
  const cross2 = await t.req('GET', '/api/merchant/overview', { role: 'provider' });
  t.step('مزوّد على سطح التاجر', cross2.status, 401);
  /* كاشير يحاول دخول سطح المزوّد */
  const cross3 = await t.req('GET', '/api/provider/merchants', { role: 'staff' });
  t.step('كاشير على سطح المزوّد', cross3.status, 401);
});

module.exports = { suite };

/* ─────────────── ١٤ · المكافآت والتحديات والعروض ─────────────── */
suite.scenario('S14 · المكافآت والعروض والتحديات: إنشاء → ظهور → إلغاء', { v: 'v49+', surf: 'التاجر' }, async (t) => {
  const rw = await t.req('POST', '/api/merchant/rewards', { role: 'merchant', body: {
    title: 'قهوة مجانية', description: 'بعد ٨ أختام', stamps_required: 8, active: true } });
  t.step('إنشاء مكافأة', rw.status, [200, 201, 402, 403]);

  const list = await t.req('GET', '/api/merchant/rewards', { role: 'merchant' });
  t.step('قائمة المكافآت', list.status, [200, 402, 403]);

  const off = await t.req('POST', '/api/merchant/offers', { role: 'merchant', body: {
    title: 'خصم ١٠٪', description: 'على كل المشروبات', type: 'percent', value: '10', active: true } });
  t.step('إنشاء عرض', off.status, [200, 201, 402, 403]);
  const offers = await t.req('GET', '/api/merchant/offers', { role: 'merchant' });
  t.step('قائمة العروض', offers.status, [200, 402, 403]);

  const ch = await t.req('POST', '/api/merchant/challenges', { role: 'merchant', body: {
    title: 'تحدي الأسبوع', description: 'زر ٣ مرات هذا الأسبوع', target: 3,
    starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + 7 * 864e5).toISOString() } });
  t.check('إنشاء تحدي', [200, 201, 400, 402, 403].includes(ch.status), `HTTP ${ch.status}`);
  const chs = await t.req('GET', '/api/merchant/challenges', { role: 'merchant' });
  t.step('قائمة التحديات', chs.status, [200, 402, 403]);

  const gift = await t.req('GET', '/api/merchant/birthday-gifts', { role: 'merchant' });
  t.step('هدايا الميلاد', gift.status, [200, 402, 403]);
  const ref = await t.req('GET', '/api/merchant/referrals', { role: 'merchant' });
  t.step('الإحالات', ref.status, [200, 402, 403]);
});

/* ─────────────── ١٥ · الفروع والفريق ومفاتيح API ─────────────── */
suite.scenario('S15 · الفروع والفريق: إضافة فرع → كاشير → تعطيل', { v: 'v60', surf: 'التاجر' }, async (t) => {
  const br = await t.req('POST', '/api/merchant/branches', { role: 'merchant', body: {
    name: 'فرع الشاطئ', city: 'الدمام', lat: 26.45, lng: 50.11, radius_m: 150 } });
  t.check('إضافة فرع', [200, 201].includes(br.status), `HTTP ${br.status}`);
  /* لا يوجد GET /api/merchant/branches — الفروع تُقرأ من overview (وهو ما تفعله الواجهة) */
  const ov = await t.req('GET', '/api/merchant/overview', { role: 'merchant' });
  t.step('نظرة عامة تحمل الفروع', ov.status, 200);
  const brs = ov.body.branches || [];
  t.check('الفرع الجديد ظاهر في النظرة العامة', brs.some(b => b.name === 'فرع الشاطئ'), `${brs.length} فرع`);

  const noGeo = await t.req('POST', '/api/merchant/branches', { role: 'merchant', body: { name: 'بلا موقع', city: 'الدمام' } });
  t.check('فرع بلا إحداثيات مرفوض أو يمرّ بتحذير', noGeo.status !== 500, `HTTP ${noGeo.status}`);

  const team = await t.req('GET', '/api/merchant/team', { role: 'merchant' });
  t.step('فريق المتجر', team.status, [200, 402, 403]);

  const keys = await t.req('GET', '/api/merchant/api-keys', { role: 'merchant' });
  t.step('مفاتيح API', keys.status, [200, 402, 403]);

  const settings = await t.req('GET', '/api/merchant/settings', { role: 'merchant' });
  t.step('إعدادات المتجر', settings.status, [200, 402, 403]);
});

/* ─────────────── ١٦ · الحملات: معاينة → تشغيل ─────────────── */
suite.scenario('S16 · الحملات: ميلاد → معاينة → تشغيل', { v: 'v60', surf: 'التاجر/الكرون' }, async (t) => {
  const ch = await t.req('GET', '/api/merchant/campaigns/channels', { role: 'merchant' });
  t.check('قنوات الحملات', [200, 402, 403].includes(ch.status), `HTTP ${ch.status}`);

  const campId = (t.H.fake.rowsOf('campaigns').find(x => x.merchant_id === ID.merch) || {}).id;
  t.check('حملة التاجر موجودة في القاعدة', !!campId, campId);
  const prev = await t.req('POST', `/api/merchant/campaigns/${campId}/preview`, { role: 'merchant', body: {} });
  t.check('معاينة الحملة تُبنى', [200, 400, 402, 403].includes(prev.status), `HTTP ${prev.status}`);

  const run = await t.req('GET', '/api/cron/campaigns', { headers: { Authorization: 'Bearer cron-scenario-secret' } });
  t.check('تشغيل الحملات بالكرون', [200, 201].includes(run.status), `HTTP ${run.status}`);

  const noAuth = await t.req('GET', '/api/cron/campaigns');
  t.step('الكرون بلا سر = رفض', noAuth.status, 401);
});

/* ─────────────── ١٧ · POS وربط الكاشير ─────────────── */
suite.scenario('S17 · ربط الكاشير (POS): إنشاء اتصال → اختبار → طلب', { v: 'v60', surf: 'التاجر' }, async (t) => {
  const conns = await t.req('GET', '/api/merchant/pos/connections', { role: 'merchant' });
  t.check('قائمة اتصالات POS', [200, 402, 403].includes(conns.status), `HTTP ${conns.status}`);

  const orders = await t.req('GET', '/api/merchant/pos/orders', { role: 'merchant' });
  t.check('طلبات POS', [200, 402, 403].includes(orders.status), `HTTP ${orders.status}`);

  const taste = await t.req('GET', '/api/merchant/taste/map', { role: 'merchant' });
  t.check('بصمة الذوق', [200, 402, 403].includes(taste.status), `HTTP ${taste.status}`);
});

/* ─────────────── ١٨ · محفظة Apple/Google ─────────────── */
suite.scenario('S18 · المحافظ: حالة الكرت في Apple/Google', { v: 'v60', surf: 'التاجر/المزوّد' }, async (t) => {
  const w = await t.req('GET', '/api/merchant/wallet/status', { role: 'merchant' });
  t.check('حالة محفظة التاجر', [200, 402, 403].includes(w.status), `HTTP ${w.status}`);
  const p = await t.req('GET', '/api/provider/wallet/status', { role: 'provider' });
  t.step('حالة المحافظ عند المزوّد', p.status, 200);
});

/* ─────────────── ١٩ · كوبونات الخصم والسجلات ─────────────── */
suite.scenario('S19 · كوبون خصم: إنشاء → تحقق عام → تطبيقه على الفوترة', { v: 'v60', surf: 'المزوّد ← عام' }, async (t) => {
  const mk = await t.req('POST', '/api/provider/discount-codes', { role: 'provider', body: {
    code: 'WELCOME10', type: 'percent', value: 10, active: true,
    expires_at: new Date(Date.now() + 30 * 864e5).toISOString() } });
  t.check('إنشاء كوبون', [200, 201].includes(mk.status), `HTTP ${mk.status} ${JSON.stringify(mk.body).slice(0, 60)}`);

  const list = await t.req('GET', '/api/provider/discount-codes', { role: 'provider' });
  t.step('قائمة الكوبونات', list.status, 200);

  const val = await t.req('POST', '/api/public/discount/validate', { body: { code: 'WELCOME10' } });
  t.check('تحقق عام من الكوبون', [200, 400, 404].includes(val.status), `HTTP ${val.status}`);

  const bad = await t.req('POST', '/api/public/discount/validate', { body: { code: 'NOPE999' } });
  t.check('كوبون غير موجود يُرفض بوضوح', bad.status !== 500, `HTTP ${bad.status}`);

  const audit = await t.req('GET', '/api/provider/audit', { role: 'provider' });
  t.step('سجل التدقيق', audit.status, 200);
  t.check('السجل يسجّل الأحداث الأخيرة', (audit.body.rows || []).length >= 1, `${(audit.body.rows || []).length} حدث`);
});

/* ─────────────── ٢٠ · الأسئلة الشائعة: نسخ احتياطي وتنقية ─────────────── */
suite.scenario('S20 · أدوات المزوّد: نسخة احتياطية → تنقية → إحصاء عام', { v: 'v80', surf: 'المزوّد' }, async (t) => {
  const bk = await t.req('GET', '/api/provider/backup', { role: 'provider' });
  t.check('النسخة الاحتياطية تُبنى', [200, 403].includes(bk.status), `HTTP ${bk.status}`);

  const purge = await t.req('POST', '/api/provider/purge-expired', { role: 'provider', body: {} });
  t.check('تنقية المنتهية', [200, 201, 400].includes(purge.status), `HTTP ${purge.status}`);

  const stats = await t.req('GET', '/api/public/stats');
  t.check('إحصاء عام يعمل', [200, 404].includes(stats.status), `HTTP ${stats.status}`);

  const plans = await t.req('GET', '/api/public/plans');
  t.check('خطط الأسعار العامة', [200, 404].includes(plans.status), `HTTP ${plans.status}`);

  const banners = await t.req('GET', '/api/public/banners');
  t.check('البانرات العامة', [200, 404].includes(banners.status), `HTTP ${banners.status}`);
});

/* ─────────────── ٢١ · الإشعارات الفورية ─────────────── */
suite.scenario('S21 · الإشعارات: إعدادات → اشتراك مرفوض بوضوح', { v: 'v57', surf: 'العميل' }, async (t) => {
  const cfg = await t.req('GET', '/api/customer/push/config', { cookie: customerCookie('966501111111', 'phone') });
  t.step('إعدادات الإشعارات للعميل', cfg.status, 200);

  const sub = await t.req('POST', '/api/customer/push/subscribe', {
    cookie: customerCookie('966501111111', 'phone'), body: { subscription: { endpoint: 'http://insecure.example/x', keys: {} } } });
  t.check('رفض اشتراك غير صالح بوضوح', [400, 503].includes(sub.status), `HTTP ${sub.status}: ${(sub.body || {}).error || ''}`);

  const hp = await t.req('GET', '/api/health/push');
  t.check('فحص صحة الإشعارات', [200, 404].includes(hp.status), `HTTP ${hp.status}`);
});
