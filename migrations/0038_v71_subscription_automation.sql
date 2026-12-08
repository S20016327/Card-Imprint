-- ═══════════════════════════════════════════════════════════════════════════
-- v71 · أتمتة دورة الاشتراك (Subscription automation)
-- الهدف: لا يعتمد أي تذكير أو إعادة ضبط على ضغط زر. كل شيء مشتق من التواريخ.
--   1) مفتاح دورة الاشتراك: trial_started_at + period_days + cycle_anchor_day
--      → يجعل التجديد الشهري يقع على نفس اليوم من كل شهر (لا ينزلق مع فبراير).
--   2) سجل تذكيرات أدق (إرسال، تجاوز، فشل) + جدول سجل إشعارات المزوّد.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE public.merchants
  ADD COLUMN IF NOT EXISTS trial_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS period_days integer,
  ADD COLUMN IF NOT EXISTS cycle_anchor_day smallint,
  ADD COLUMN IF NOT EXISTS auto_renew boolean NOT NULL DEFAULT true;  -- مفتاح إيقاف الأتمتة لتاجر واحد

-- عبّئ مفاتيح الدورة للحسابات القائمة (اشتقاقًا من التواريخ الموجودة، بلا لمس أي حالة)
UPDATE public.merchants SET trial_started_at = COALESCE(trial_started_at, created_at)
  WHERE trial_started_at IS NULL;
UPDATE public.merchants SET cycle_anchor_day = EXTRACT(DAY FROM subscription_started_at)::smallint
  WHERE cycle_anchor_day IS NULL AND subscription_started_at IS NOT NULL;
UPDATE public.merchants SET period_days = CASE WHEN subscription_cycle = 'yearly' THEN 365 ELSE 30 END
  WHERE period_days IS NULL AND subscription_started_at IS NOT NULL;

-- منع تكرار نفس المرحلة لنفس التاجر في نفس الدورة (تذكير واحد لا اثنان)
CREATE UNIQUE INDEX IF NOT EXISTS subscription_reminders_dedup_idx
  ON public.subscription_reminders (merchant_id, stage, channel, date_trunc('day', sent_at));

-- سجل إشعارات المزوّد: كل ما يحدث تلقائيًا يجب أن يكون مرئيًا في اللوحة
CREATE TABLE IF NOT EXISTS public.provider_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid REFERENCES public.merchants(id) ON DELETE SET NULL,
  kind text NOT NULL,                 -- payment_confirmed | expiring | expired | renewed | trial_started | reminder_failed
  title text NOT NULL,
  body text,
  amount numeric(10,2),
  meta jsonb,
  seen boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS provider_alerts_created_idx ON public.provider_alerts(created_at DESC);
CREATE INDEX IF NOT EXISTS provider_alerts_seen_idx ON public.provider_alerts(seen) WHERE seen = false;
