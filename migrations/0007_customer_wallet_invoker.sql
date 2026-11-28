-- 0007_customer_wallet_invoker.sql
-- إغلاق تسريب PII عبر عرض customer_wallet:
-- العرض بلا security_invoker ⇒ يتخطى RLS ⇒ anon يقرأ كل العملاء. (تم التحقق: HTTP 206 · 6 صفوف)
alter view public.customer_wallet set (security_invoker = true);

-- تعميق الدفاع: لا يوجد أي وصول مباشر من المتصفح إلى Supabase (كل الطلبات عبر خادم Node
-- بمفتاح service_role)، لذا لا حاجة لمنح anon/authenticated أي صلاحية على هذه العناصر.
revoke all on public.customer_wallet from anon, authenticated;
revoke all on public.audit_log       from anon, authenticated;
revoke all on public.otp_throttle    from anon, authenticated;
