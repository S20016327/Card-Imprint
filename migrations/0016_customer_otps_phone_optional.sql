-- 0016_customer_otps_phone_optional.sql
-- Task-41 follow-up: دخول العملاء بالإيميل (كود/رابط سحري) يُدرج صفوف OTP بلا phone.
-- 0001 جعل phone NOT NULL؛ 0015 أضاف email/channel لكنه لم يُسقط القيد. نُسقطه هنا.
alter table public.customer_otps alter column phone drop not null;
