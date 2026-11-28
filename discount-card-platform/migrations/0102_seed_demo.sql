-- 0102_seed_demo.sql — demo merchant + 3 offers + 2 demo customers/cards (for T1–T5).
-- Idempotent-ish: guarded by NOT EXISTS on the merchant phone so re-running won't duplicate.

insert into merchants (name, category, phone, status, subscription_expires_at)
select 'مقهى البصمة', 'مقاهي', '+966500000000', 'active', now() + interval '30 days'
where not exists (select 1 from merchants where phone = '+966500000000');

insert into branches (merchant_id, name, city, lat, lng, active)
select m.id, 'الفرع الرئيسي', 'الدمام', 26.4367, 50.1030, true
from merchants m where m.phone = '+966500000000'
  and not exists (select 1 from branches b where b.merchant_id = m.id);

-- 3 demo offers
insert into offers (merchant_id, title, description, discount_type, discount_value, item_name, status, min_tier, per_customer_period, per_customer_max)
select m.id, 'خصم 20% على المشروبات', 'على جميع المشروبات الساخنة والباردة', 'percentage', 20, null, 'active', 'silver', 'day', 1
from merchants m where m.phone = '+966500000000'
  and not exists (select 1 from offers o where o.merchant_id = m.id and o.title = 'خصم 20% على المشروبات');

insert into offers (merchant_id, title, description, discount_type, discount_value, item_name, status, min_tier, per_customer_period, per_customer_max)
select m.id, 'قهوتك المختصة مجانًا', 'قهوة مختصة من اختيارك', 'free_item', null, 'قهوة مختصة', 'active', 'gold', 'week', 1
from merchants m where m.phone = '+966500000000'
  and not exists (select 1 from offers o where o.merchant_id = m.id and o.title = 'قهوتك المختصة مجانًا');

insert into offers (merchant_id, title, description, discount_type, discount_value, item_name, status, min_tier, per_customer_period, per_customer_max)
select m.id, 'خصم 10 ريال على الطلب', 'على الطلبات داخل الفرع', 'fixed', 10, null, 'active', 'silver', 'total', 3
from merchants m where m.phone = '+966500000000'
  and not exists (select 1 from offers o where o.merchant_id = m.id and o.title = 'خصم 10 ريال على الطلب');

-- link every offer to the branch
insert into offer_branches (offer_id, branch_id)
select o.id, b.id from offers o join branches b on b.merchant_id = o.merchant_id
where o.merchant_id = (select id from merchants where phone = '+966500000000')
on conflict do nothing;

-- 2 demo customers + cards (customer A silver, customer B gold)
insert into customers (phone, first_name, status, marketing_consent)
select '+966500000001', 'عميل تجريبي', 'active', false
where not exists (select 1 from customers where phone = '+966500000001');
insert into cards (customer_id, tier) select id, 'silver' from customers where phone = '+966500000001'
  and not exists (select 1 from cards c join customers cu on cu.id = c.customer_id where cu.phone = '+966500000001');

insert into customers (phone, first_name, status, marketing_consent)
select '+966500000002', 'عميلة تجريبية', 'active', true
where not exists (select 1 from customers where phone = '+966500000002');
insert into cards (customer_id, tier) select id, 'gold' from customers where phone = '+966500000002'
  and not exists (select 1 from cards c join customers cu on cu.id = c.customer_id where cu.phone = '+966500000002');
