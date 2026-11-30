-- 0015_unified_auth_email_login.sql
-- Task-41: دخول موحّد للمزوّد/التاجر (إيميل + كلمة مرور) + دخول العملاء بالإيميل (كود/رابط سحري).

-- 1) portal_accounts: إيميل + كلمة مرور مُجزّأة (scrypt) — الدخول الموحّد عبر الداتابيس.
alter table public.portal_accounts add column if not exists email text;
alter table public.portal_accounts add column if not exists password_hash text;
create unique index if not exists portal_accounts_email_uniq on public.portal_accounts (lower(email)) where email is not null;

-- 2) customer_otps: قناة الإيميل + الرابط السحري (نفس جدول OTP، channel يميّز).
alter table public.customer_otps add column if not exists email text;
alter table public.customer_otps add column if not exists channel text not null default 'phone';
create index if not exists idx_customer_otps_email on public.customer_otps (email, created_at desc);

-- 3) customer_wallet view: كشف الإيميل ليُستعلم بهوية الإيميل (مع إبقاء security_invoker).
create or replace view public.customer_wallet as
 SELECT c.id AS customer_id,
    c.phone,
    c.first_name,
    c.status AS customer_status,
    c.location_consent,
    c.contact_consent,
    c.push_consent,
    c.merchant_id,
    m.name AS merchant_name,
    m.status AS merchant_status,
    m.plan AS merchant_plan,
    w.id AS card_id,
    w.stamps_count,
    w.lifetime_stamps,
    w.tier,
    w.status AS card_status,
    w.origin_branch_id,
    w.created_at AS card_created_at,
    w.updated_at AS card_updated_at,
    p.id AS program_id,
    p.name AS program_name,
    p.stamps_required,
    p.reward_text,
    b.name AS branch_name,
    b.city AS branch_city,
    c.email
   FROM ((((customers c
     JOIN wallet_cards w ON ((w.customer_id = c.id)))
     JOIN merchants m ON ((m.id = c.merchant_id)))
     JOIN loyalty_programs p ON ((p.id = w.program_id)))
     LEFT JOIN branches b ON ((b.id = w.origin_branch_id)));

alter view public.customer_wallet set (security_invoker = true);
revoke all on public.customer_wallet from anon, authenticated;