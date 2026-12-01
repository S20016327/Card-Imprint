-- 0030: إغلاق A0 (صلاحيات الدوال) + قفل A1 (الاستبدال) + B4 (كود خصم نشط)
-- ملاحظة: current_merchant_id() مساعد RLS للقراءة فقط (يعيد متجر المستدعي عبر auth.uid())
-- وتستخدمه 8 سياسات RLS؛ إبقاؤه قابلًا للتنفيذ من anon/authenticated ضروري ولا يشكّل خطرًا.

-- ===== A1: قفل صف الكرت + فحص كفاية الرصيد قبل الخصم (يمنع استبدالًا مزدوجًا متزامنًا) =====
create or replace function public.fn_apply_redemption()
returns trigger language plpgsql security definer set search_path to public as $$
declare req integer; cur integer;
begin
  select coalesce(lp.stamps_required, 8) into req
    from public.wallet_cards wc join public.loyalty_programs lp on lp.id = wc.program_id
   where wc.id = new.card_id;
  select stamps_count into cur from public.wallet_cards where id = new.card_id for update; -- A1: قفل الصف
  if cur is null or cur < coalesce(req, 8) then
    raise exception 'insufficient_stamps'; -- A1: منع استبدال ثانٍ على رصيد لا يكفي
  end if;
  update public.wallet_cards set stamps_count = greatest(stamps_count - coalesce(req, 8), 0), updated_at = now()
   where id = new.card_id;
  return new;
end $$;

-- ===== B4: استهلاك كود الخصم يشترط أن يكون نشطًا =====
create or replace function public.fn_use_discount(p_code text)
returns public.discount_codes language plpgsql security definer set search_path to public as $$
declare r public.discount_codes;
begin
  update public.discount_codes set used_count = used_count + 1
   where code ilike p_code and active and (max_uses is null or used_count < max_uses) -- B4: and active
   returning * into r;
  return r;
end $$;

-- ===== A0: سحب تنفيذ الدوال المعرّفة بـ SECURITY DEFINER من العام/anon/authenticated =====
-- الخادم يستخدم service_role فقط؛ المشغّلات (triggers) تعمل بلا حاجة إلى صلاحية تنفيذ من المستدعي.
revoke execute on function public.bump_otp_throttle(text, integer, interval) from public, anon, authenticated;
revoke execute on function public.fn_apply_redemption() from public, anon, authenticated;
revoke execute on function public.fn_apply_stamp() from public, anon, authenticated;
revoke execute on function public.fn_audit_row() from public, anon, authenticated;
revoke execute on function public.fn_bump_item_count(uuid, uuid, text, integer) from public, anon, authenticated;
revoke execute on function public.fn_recalc_tier(integer, uuid) from public, anon, authenticated;
revoke execute on function public.fn_spend_stamps(uuid, integer) from public, anon, authenticated;
revoke execute on function public.fn_touch_customer_visit() from public, anon, authenticated;
revoke execute on function public.fn_use_discount(text) from public, anon, authenticated;
revoke execute on function public.fn_void_stamp() from public, anon, authenticated;
revoke execute on function public.publish_jobs_log_event() from public, anon, authenticated;
revoke execute on function public.social_accounts_cleanup_vault() from public, anon, authenticated;

grant execute on function public.bump_otp_throttle(text, integer, interval) to service_role;
grant execute on function public.fn_apply_redemption() to service_role;
grant execute on function public.fn_apply_stamp() to service_role;
grant execute on function public.fn_audit_row() to service_role;
grant execute on function public.fn_bump_item_count(uuid, uuid, text, integer) to service_role;
grant execute on function public.fn_recalc_tier(integer, uuid) to service_role;
grant execute on function public.fn_spend_stamps(uuid, integer) to service_role;
grant execute on function public.fn_touch_customer_visit() to service_role;
grant execute on function public.fn_use_discount(text) to service_role;
grant execute on function public.fn_void_stamp() to service_role;
grant execute on function public.publish_jobs_log_event() to service_role;
grant execute on function public.social_accounts_cleanup_vault() to service_role;
