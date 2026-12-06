-- ═══════════════════════════════════════════════════════════════════════════
-- v59 · تفعيل ذاتي + تسجيل كل بريد مُرسل + مُرسل هوية مجاني
-- ═══════════════════════════════════════════════════════════════════════════
-- 1) email_sends : سجل كل رسالة بريد (كم أرسلنا اليوم؟ ولمن؟ وهل نجحت؟)
--    ضروري لأن Brevo المجاني = 300/يوم فقط؛ بلا سجل لا نعرف متى نقترب من السقف.
-- 2) email_daily : عدّاد يومي سريع (قراءة O(1) بدل عدّ الصفوف).
-- 3) signup invite: عمود لدعوة التاجر بعد التفعيل الذاتي.

create table if not exists public.email_sends (
  id           uuid primary key default gen_random_uuid(),
  recipient    text not null,
  kind         text not null default 'other',   -- otp | welcome | invite | campaign | receipt | other
  subject      text,
  provider     text not null default 'brevo',   -- brevo | resend | smtp
  status       text not null default 'queued',  -- queued | sent | failed
  error        text,
  merchant_id  uuid references public.merchants(id) on delete set null,
  meta         jsonb not null default '{}'::jsonb,
  day          date not null default (now() at time zone 'utc')::date,
  created_at   timestamptz not null default now(),
  sent_at      timestamptz
);
create index if not exists email_sends_day_idx on public.email_sends(day);
create index if not exists email_sends_recipient_idx on public.email_sends(lower(recipient), created_at desc);

create table if not exists public.email_daily (
  day        date primary key,
  sent       int  not null default 0,
  failed     int  not null default 0,
  updated_at timestamptz not null default now()
);

-- دالة زيادة العدّاد ذرّيًا (تفادي race بين طلبين متزامنين)
create or replace function public.bump_email_daily(p_day date, p_ok boolean)
returns void language sql security definer as $$
  insert into public.email_daily(day, sent, failed)
  values (p_day, case when p_ok then 1 else 0 end, case when p_ok then 0 else 1 end)
  on conflict (day) do update set
    sent   = public.email_daily.sent   + case when p_ok then 1 else 0 end,
    failed = public.email_daily.failed + case when p_ok then 0 else 1 end,
    updated_at = now();
$$;

-- استعلام سريع لسقف الساعة لنفس المستلم (منع التكرار)
create index if not exists email_sends_recent_idx on public.email_sends(recipient, created_at desc);

-- 4) دعوة التاجر بعد التفعيل الذاتي
alter table public.merchant_signups add column if not exists welcome_sent_at timestamptz;
alter table public.merchant_signups add column if not exists activated_at timestamptz;
