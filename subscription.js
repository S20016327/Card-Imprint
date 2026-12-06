'use strict';
/* بصمة إبداع · دورة حياة الاشتراك (Subscription lifecycle)
   الهدف: لا خدمة مجانية بعد انتهاء التجربة أو الاشتراك، وبلا مفاجآت للتاجر.

   ثلاث حالات فقط تهم التاجر:
     trial / active  → كل شيء يعمل (+ تنبيه لطيف قبل الانتهاء)
     grace           → فترة سماح (افتراضي 3 أيام) كل شيء يعمل + شريط تنبيه واضح
     expired         → تُقفل الميزات المدفوعة، ويبقى ما يحفظ عملاءه في الميدان فقط
                       (الكرت العام، الروابط، الأختام، الاستبدال) + الدفع والدعم.

   هذه الوحدة نقية (بلا شبكة) لتكون قابلة للاختبار مباشرة. */

const GRACE_DAYS = Number(process.env.SUB_GRACE_DAYS || 3);
const DAY = 86400000;

/* المسارات التي تبقى متاحة للحساب المنتهي — كل ما يمسّ عميل المتجر وكرته،
   وكل ما يلزم للدفع والدعم وإدارة الحساب. ما عداها = ميزة مدفوعة → 402. */
const KEEP_WHEN_EXPIRED = [
  '/api/merchant/overview',
  '/api/merchant/billing',
  '/api/merchant/upgrade',
  '/api/merchant/settings',
  '/api/merchant/tickets',
  '/api/merchant/customers',
  '/api/merchant/stamps',
  '/api/merchant/redemptions',
  '/api/merchant/links',
  '/api/merchant/program',
  '/api/merchant/branches',
  '/api/merchant/offers',
  '/api/merchant/wallet/status'
];

function computeSubscription(merchant, nowMs) {
  const now = nowMs || Date.now();
  const m = merchant || {};
  const plan = m.plan || 'seed';
  const endsRaw = m.status === 'trial' ? m.trial_ends_at : m.subscription_ends_at;
  const base = { plan, ends_at: endsRaw || null, grace_days: GRACE_DAYS };

  if (m.archived_at) return Object.assign(base, { state: 'archived', usable: false, paywall: false });
  if (m.status === 'suspended') return Object.assign(base, { state: 'suspended', usable: false, paywall: false });

  const judge = (endISO) => {
    if (!endISO) return { state: plan === 'seed' ? 'free' : 'active', days_left: null };
    const end = new Date(endISO).getTime();
    if (!Number.isFinite(end)) return { state: 'active', days_left: null };
    const diff = end - now;
    if (diff > 0) return { state: m.status === 'trial' ? 'trial' : 'active', days_left: Math.ceil(diff / DAY) };
    if (diff > -GRACE_DAYS * DAY) return { state: 'grace', days_left: 0, grace_left: Math.max(1, Math.floor((diff + GRACE_DAYS * DAY) / DAY)) };
    return { state: 'expired', days_left: 0, days_since: Math.max(1, Math.floor(-diff / DAY)) };
  };

  const r = judge(endsRaw);
  return Object.assign(base, r, { usable: r.state !== 'expired', paywall: r.state === 'expired' });
}

function pathAllowedWhenExpired(pathname) {
  const p = String(pathname || '');
  return KEEP_WHEN_EXPIRED.some(k => p === k || p.startsWith(k + '/'));
}

module.exports = { computeSubscription, pathAllowedWhenExpired, KEEP_WHEN_EXPIRED, GRACE_DAYS, DAY };
