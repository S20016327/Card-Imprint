-- 0103_functions.sql — the decision logic (order §4) + atomic consume (makes T1–T5 testable) + OTP throttle.
-- All discount/eligibility logic lives HERE, never in the frontend. Functions are revoked from
-- anon/authenticated so they cannot be called as public RPCs; only service_role (Node API) executes them.

-- Riyadh-time period boundary for per-customer / global quotas.
create or replace function period_start(p_period text) returns timestamptz
language sql stable as $$
  select case p_period
    when 'day'   then date_trunc('day',   now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh'
    when 'week'  then date_trunc('week',  now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh'
    when 'month' then date_trunc('month', now() at time zone 'Asia/Riyadh') at time zone 'Asia/Riyadh'
    else 'epoch'::timestamptz
  end;
$$;

create or replace function tier_rank(t text) returns int
language sql immutable as $$
  select case t when 'silver' then 1 when 'gold' then 2 when 'platinum' then 3 else 0 end;
$$;

-- Atomic OTP rate limit (survives restarts / multiple instances). Returns true if allowed.
create or replace function bump_otp_throttle(p_key text, p_max int, p_window interval) returns boolean
language plpgsql as $$
declare r otp_throttle;
begin
  insert into otp_throttle as ot (key, attempts, window_start) values (p_key, 1, now())
  on conflict (key) do update set
    attempts     = case when ot.window_start < now() - p_window then 1 else ot.attempts + 1 end,
    window_start = case when ot.window_start < now() - p_window then now() else ot.window_start end
  returning * into r;
  return r.attempts <= p_max;
end;
$$;

-- ============ issue_redemption_token (order §4) ============
create or replace function issue_redemption_token(p_customer_id uuid, p_offer_id uuid, p_secret text)
returns jsonb language plpgsql as $$
declare
  v_offer offers; v_merchant merchants; v_card cards; v_customer customers;
  v_cd_hours int; v_last timestamptz; v_cnt int;
  v_nonce text; v_exp timestamptz; v_sig text; v_msg text;
begin
  -- 1) offer + merchant + subscription
  select * into v_offer from offers where id = p_offer_id;
  if not found then return jsonb_build_object('error_code','OFFER_NOT_FOUND','message','العرض غير موجود'); end if;
  select * into v_merchant from merchants where id = v_offer.merchant_id;
  if v_offer.status = 'paused' then return jsonb_build_object('error_code','OFFER_PAUSED','message','العرض موقوف مؤقتًا'); end if;
  if v_offer.status <> 'active' or (v_offer.starts_at is not null and v_offer.starts_at > now())
     or (v_offer.ends_at is not null and v_offer.ends_at <= now()) then
    return jsonb_build_object('error_code','OFFER_ENDED','message','انتهى العرض'); end if;
  if v_merchant.status not in ('trial','active')
     or (v_merchant.subscription_expires_at is not null and v_merchant.subscription_expires_at <= now()) then
    return jsonb_build_object('error_code','SUBSCRIPTION_READ_ONLY','message','العرض غير متاح حالياً'); end if;

  -- 2) card + customer
  select * into v_customer from customers where id = p_customer_id;
  select * into v_card from cards where customer_id = p_customer_id;
  if not found or v_card.status <> 'active' or (v_card.expires_at is not null and v_card.expires_at <= now())
     or v_customer.status <> 'active' then
    return jsonb_build_object('error_code','CARD_BLOCKED','message','البطاقة غير نشطة'); end if;

  -- 3) tier
  if v_offer.min_tier is not null and tier_rank(v_card.tier) < tier_rank(v_offer.min_tier) then
    return jsonb_build_object('error_code','TIER_TOO_LOW','message','هذا العرض يتطلب مستوى أعلى'); end if;

  -- 4) cooldown per (customer, merchant); duration = offer.cooldown_hours or 24
  v_cd_hours := coalesce(v_offer.cooldown_hours, 24);
  select max(created_at) into v_last from redemptions
    where customer_id = p_customer_id and merchant_id = v_offer.merchant_id and status = 'applied';
  if v_last is not null and v_last > now() - make_interval(hours => v_cd_hours) then
    return jsonb_build_object('error_code','COOLDOWN_ACTIVE','message','لا يمكن استخدامه قبل ' || v_cd_hours || ' ساعة',
      'nextEligibleAt', v_last + make_interval(hours => v_cd_hours)); end if;

  -- 5) per-customer limit per offer (Riyadh time)
  if v_offer.per_customer_max is not null then
    select count(*) into v_cnt from redemptions
      where customer_id = p_customer_id and offer_id = p_offer_id and status = 'applied'
        and created_at >= period_start(v_offer.per_customer_period);
    if v_cnt >= v_offer.per_customer_max then
      return jsonb_build_object('error_code','CUSTOMER_LIMIT_REACHED','message','بلغت الحد المسموح لهذا العرض'); end if;
  end if;

  -- 6) global offer quota
  if v_offer.global_max is not null then
    select count(*) into v_cnt from redemptions
      where offer_id = p_offer_id and status = 'applied' and created_at >= period_start(v_offer.global_period);
    if v_cnt >= v_offer.global_max then
      return jsonb_build_object('error_code','OFFER_QUOTA_REACHED','message','نفدت كمية العرض'); end if;
  end if;

  -- 7) nonce + signature + 120s expiry
  v_nonce := rtrim(replace(replace(encode(gen_random_bytes(16),'base64'),'+','-'),'/','_'), '=');
  v_exp   := now() + interval '120 seconds';
  v_msg   := v_nonce || '|' || p_offer_id::text || '|' || p_customer_id::text || '|' || floor(extract(epoch from v_exp))::bigint::text;
  v_sig   := encode(hmac(v_msg, p_secret, 'sha256'), 'hex');

  -- 8) persist
  insert into redemption_tokens (offer_id, customer_id, nonce, signature, expires_at)
    values (p_offer_id, p_customer_id, v_nonce, v_sig, v_exp);

  -- 9) return token (nonce.signature) — Node renders the QR server-side
  return jsonb_build_object('token', v_nonce || '.' || v_sig, 'expires_at', v_exp, 'ttl', 120);
end;
$$;

-- ============ consume_redemption_token (atomic single-use; T1–T5) ============
create or replace function consume_redemption_token(p_token text, p_secret text,
    p_branch_id uuid default null, p_used_by text default null, p_idempotency_key text default null)
returns jsonb language plpgsql as $$
declare
  v_nonce text; v_sig text; v_tok redemption_tokens; v_offer offers;
  v_exp_epoch bigint; v_expected text; v_red redemptions; v_parts text[];
begin
  v_parts := string_to_array(p_token, '.');
  if array_length(v_parts,1) <> 2 then return jsonb_build_object('error_code','INVALID_TOKEN','message','رمز غير صالح'); end if;
  v_nonce := v_parts[1]; v_sig := v_parts[2];

  select * into v_tok from redemption_tokens where nonce = v_nonce;
  if not found then return jsonb_build_object('error_code','INVALID_TOKEN','message','رمز غير صالح'); end if;

  -- verify signature binds nonce|offer|customer|exp (authenticity / anti-tamper)
  v_exp_epoch := floor(extract(epoch from v_tok.expires_at))::bigint;
  v_expected := encode(hmac(v_nonce || '|' || v_tok.offer_id::text || '|' || v_tok.customer_id::text || '|' || v_exp_epoch::text, p_secret, 'sha256'), 'hex');
  if v_sig <> v_expected or v_sig <> v_tok.signature then
    return jsonb_build_object('error_code','INVALID_TOKEN','message','رمز غير صالح'); end if;

  -- idempotent retry: same key already applied ⇒ return the existing row
  if p_idempotency_key is not null then
    select * into v_red from redemptions where idempotency_key = p_idempotency_key;
    if found then return jsonb_build_object('ok', true, 'duplicate', true, 'redemption', to_jsonb(v_red)); end if;
  end if;

  if v_tok.expires_at <= now() then return jsonb_build_object('error_code','TOKEN_EXPIRED','message','انتهت صلاحية الرمز، حدّثه'); end if;

  -- atomic single-use: only one concurrent caller wins (T3)
  update redemption_tokens set used_at = now(), used_by = p_used_by
    where id = v_tok.id and used_at is null returning * into v_tok;
  if not found then return jsonb_build_object('error_code','TOKEN_ALREADY_USED','message','استُخدم الرمز من قبل'); end if;

  select * into v_offer from offers where id = v_tok.offer_id;
  begin
    insert into redemptions (merchant_id, branch_id, offer_id, customer_id, token_id, discount_type, discount_value, idempotency_key)
      values (v_offer.merchant_id, p_branch_id, v_tok.offer_id, v_tok.customer_id, v_tok.id, v_offer.discount_type, v_offer.discount_value, p_idempotency_key)
      returning * into v_red;
  exception when unique_violation then
    select * into v_red from redemptions where idempotency_key = p_idempotency_key;
    return jsonb_build_object('ok', true, 'duplicate', true, 'redemption', to_jsonb(v_red));
  end;
  return jsonb_build_object('ok', true, 'duplicate', false, 'redemption', to_jsonb(v_red));
end;
$$;

-- Lock the RPC surface: only service_role may execute these (no public RPC via PostgREST).
revoke execute on function period_start(text)                       from public, anon, authenticated;
revoke execute on function tier_rank(text)                          from public, anon, authenticated;
revoke execute on function bump_otp_throttle(text,int,interval)     from public, anon, authenticated;
revoke execute on function issue_redemption_token(uuid,uuid,text)   from public, anon, authenticated;
revoke execute on function consume_redemption_token(text,text,uuid,text,text) from public, anon, authenticated;
grant execute on function period_start(text)                       to service_role;
grant execute on function tier_rank(text)                          to service_role;
grant execute on function bump_otp_throttle(text,int,interval)     to service_role;
grant execute on function issue_redemption_token(uuid,uuid,text)   to service_role;
grant execute on function consume_redemption_token(text,text,uuid,text,text) to service_role;
