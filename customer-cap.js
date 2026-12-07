'use strict';
/* بصمة إبداع · قاعدة سقف عملاء الباقة المجانية (v61)
   ملف نقي بلا شبكة — قابل للاختبار مباشرة.
   القاعدة الصادقة:
     • السقف يخصّ الباقة المجانية (بذرة) فقط، والباقات المدفوعة النشطة/التجربة/السماح بلا سقف.
     • السقف يمنع *عميلًا جديدًا* فقط؛ العميل القائم يدخل ويعمل دائمًا.
     • لا حذف ولا تعليق لأي عميل عند بلوغ السقف.
     • FREE_CUSTOMER_CAP = 0 يعني إيقاف السقف كليًا (مفتوح). */
const subs = require('./subscription.js');

const DEFAULT_CAP = 50;

function freeCapOf(env) {
  const src = env || process.env;
  const raw = src.FREE_CUSTOMER_CAP;
  if (raw === undefined || raw === '') return DEFAULT_CAP;
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_CAP; /* قيمة خاطئة لا تفتح السقف بالخطأ */
  if (n <= 0) return 0;                         /* 0 = مفتوح (قرار صريح) */
  return Math.floor(n);
}

function planHasCustomerCap(merchant, env) {
  const cap = freeCapOf(env);
  if (!cap) return 0;
  const m = merchant || {};
  const st = subs.computeSubscription(m);
  /* أي اشتراك مدفوع نشط/تجربة/سماح → بلا سقف */
  if (st.state === 'active' || st.state === 'trial' || st.state === 'grace') return 0;
  /* الباقة المجانية، أو باقة مدفوعة انتهت فعليًا (تعود لمعاملة المجانية) */
  return cap;
}

/* قرار واحد يستخدمه كل المسارات: هل نسمح بعميل جديد الآن؟ */
function decide(merchant, used, isExistingCustomer, env) {
  const cap = planHasCustomerCap(merchant, env);
  const u = Number(used) || 0;
  if (!cap) return { allowed: true, cap: null, used: u, left: null, code: null };
  const left = Math.max(0, cap - u);
  if (isExistingCustomer) return { allowed: true, cap, used: u, left, code: 'existing' };
  if (u >= cap) return { allowed: false, cap, used: u, left: 0, code: 'cap_reached' };
  return { allowed: true, cap, used: u, left, code: null };
}

module.exports = { DEFAULT_CAP, freeCapOf, planHasCustomerCap, decide };
