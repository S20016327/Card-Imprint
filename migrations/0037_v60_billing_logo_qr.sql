-- v60: الاشتراكات والفوترة + الشعار + بطاقة QR
-- ملاحظة: نُفِّذت فعليًا على مشروع Supabase (yxmetzdoxbqndecslhlu) عبر لوحة/API، وهذا الملف توثيق قابل لإعادة التنفيذ.

ALTER TABLE public.merchants
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS logo_path text,
  ADD COLUMN IF NOT EXISTS logo_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS renewal_reminder_stage smallint DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paywall_note text;

ALTER TABLE public.branches
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS logo_path text,
  ADD COLUMN IF NOT EXISTS logo_updated_at timestamptz;

ALTER TABLE public.merchant_signups
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS logo_path text;

CREATE TABLE IF NOT EXISTS public.subscription_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  stage text NOT NULL,
  channel text NOT NULL DEFAULT 'email',
  sent_at timestamptz NOT NULL DEFAULT now(),
  meta jsonb
);
CREATE INDEX IF NOT EXISTS subscription_reminders_mid_idx ON public.subscription_reminders(merchant_id, sent_at DESC);

CREATE TABLE IF NOT EXISTS public.card_poster_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE CASCADE,
  size text NOT NULL DEFAULT 'a5' CHECK (size IN ('a5','a4','a6','square')),
  template text NOT NULL DEFAULT 'basma' CHECK (template IN ('basma','minimal','photo')),
  note text,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','in_progress','delivered','cancelled')),
  provider_note text,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.site_promos (
  key text PRIMARY KEY,
  title_ar text NOT NULL,
  body_ar text,
  cta_ar text,
  href text,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.site_promos (key, title_ar, body_ar, cta_ar, href, active)
VALUES ('seed_upgrade',
        'باقتك المجانية تعمل — ومعها طريق أسرع للنمو',
        'افتح التقارير وبصمة الذوق وربط الكاشير وحتى 3 فروع. والمعرض يشرح لك ماذا تكسب بالضبط مقابل كل ريال.',
        'اعرف مزايا الترقية', '/pricing.html', true)
ON CONFLICT (key) DO NOTHING;
