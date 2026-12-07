'use strict';
/* اختبار قاعدة سقف الباقة المجانية — يُشغّل بـ: node test-customer-cap.js */
const assert = require('assert');
const rule = require('./customer-cap.js');

const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();
const now = Date.now();
let n = 0;
function t(name, fn) { fn(); n++; console.log('✓', name); }

t('الباقة المجانية بلا تواريخ → سقف 50', () => {
  const m = { plan: 'seed', status: 'active' };
  assert.strictEqual(rule.planHasCustomerCap(m, {}), 50);
});

t('49 عميلًا → يُسمح بواحد، والمتبقي 1', () => {
  const d = rule.decide({ plan: 'seed', status: 'active' }, 49, false, {});
  assert.deepStrictEqual([d.allowed, d.left, d.code], [true, 1, null]);
});

t('50 عميلًا → يُمنع العميل الجديد', () => {
  const d = rule.decide({ plan: 'seed', status: 'active' }, 50, false, {});
  assert.deepStrictEqual([d.allowed, d.code], [false, 'cap_reached']);
});

t('51 عميلًا (تجاوز سابق) → يُمنع الجديد فقط', () => {
  const d = rule.decide({ plan: 'seed', status: 'active' }, 51, false, {});
  assert.strictEqual(d.allowed, false);
  assert.strictEqual(d.left, 0);
});

t('العميل القائم يمرّ دائمًا حتى لو بلغ السقف', () => {
  const d = rule.decide({ plan: 'seed', status: 'active' }, 50, true, {});
  assert.deepStrictEqual([d.allowed, d.code], [true, 'existing']);
});

t('باقة مدفوعة نشطة → بلا سقف', () => {
  const m = { plan: 'athar', status: 'active', subscription_ends_at: iso(now + 10 * DAY) };
  assert.strictEqual(rule.planHasCustomerCap(m, {}), 0);
});

t('تجربة مدفوعة سارية → بلا سقف', () => {
  const m = { plan: 'ibdaa', status: 'trial', trial_ends_at: iso(now + 5 * DAY) };
  assert.strictEqual(rule.planHasCustomerCap(m, {}), 0);
});

t('فترة سماح → بلا سقف', () => {
  const m = { plan: 'athar', status: 'active', subscription_ends_at: iso(now - DAY) };
  assert.strictEqual(rule.planHasCustomerCap(m, {}), 0);
});

t('باقة مدفوعة منتهية (expired) → يعود سقف 50', () => {
  const m = { plan: 'athar', status: 'active', subscription_ends_at: iso(now - 10 * DAY) };
  assert.strictEqual(rule.planHasCustomerCap(m, {}), 50);
});

t('بذرة في تجربة سارية → بلا سقف أثناء التجربة', () => {
  const m = { plan: 'seed', status: 'trial', trial_ends_at: iso(now + 3 * DAY) };
  assert.strictEqual(rule.planHasCustomerCap(m, {}), 0);
});

t('FREE_CUSTOMER_CAP=0 → مفتوح تمامًا', () => {
  assert.strictEqual(rule.planHasCustomerCap({ plan: 'seed', status: 'active' }, { FREE_CUSTOMER_CAP: '0' }), 0);
  assert.strictEqual(rule.decide({ plan: 'seed', status: 'active' }, 999, false, { FREE_CUSTOMER_CAP: '0' }).allowed, true);
});

t('FREE_CUSTOMER_CAP=10 → سقف 10', () => {
  assert.strictEqual(rule.planHasCustomerCap({ plan: 'seed', status: 'active' }, { FREE_CUSTOMER_CAP: '10' }), 10);
  assert.strictEqual(rule.decide({ plan: 'seed', status: 'active' }, 10, false, { FREE_CUSTOMER_CAP: '10' }).allowed, false);
});

t('قيمة غير رقمية → الافتراضي 50', () => {
  assert.strictEqual(rule.freeCapOf({ FREE_CUSTOMER_CAP: 'abc' }), 50);
});

t('القيمة الافتراضية 50', () => {
  assert.strictEqual(rule.DEFAULT_CAP, 50);
});

console.log(`\n${n} اختبارًا نجحت كلها.`);
