-- ═══════════════════════════════════════════════════════════════════════════
--  0040 · إغلاق ثغرة أمنية حرجة: جداول بلا Row Level Security
--
--  المشكلة: تنبيه Supabase (٦ ديسمبر ٢٠٢٦) كشف ٨ جداول بدون RLS في المخطط
--  العام. أي شخص يملك رابط المشروع كان يستطيع القراءة والكتابة والحذف
--  عبر واجهة REST بمفتاح anon المنشور بطبيعته.
--
--  التحقق العملي قبل الإصلاح:
--    GET  self_checks       → 200 · صفوف مرئية
--    INSERT self_checks     → 201 (نجح)
--    DELETE self_checks     → 204 (نجح)
--
--  الأثر على التطبيق: صفر. server.js يستخدم مفتاح service_role حصرًا،
--  وهو يتجاوز RLS. بلا سياسات، تُغلق الجداول أمام anon و authenticated
--  وتبقى مفتوحة للخادم فقط — وهو الوضع المطلوب.
-- ═══════════════════════════════════════════════════════════════════════════

-- ١) تفعيل RLS على الثمانية
alter table public.self_checks             enable row level security;
alter table public.daily_reports           enable row level security;
alter table public.merchant_welcome        enable row level security;
alter table public.ticket_templates        enable row level security;
alter table public.provider_alerts         enable row level security;
alter table public.subscription_reminders  enable row level security;
alter table public.site_promos             enable row level security;
alter table public.card_poster_requests    enable row level security;

-- ٢) منع الصلاحيات على مستوى الجدول (حزام أمان ثانٍ فوق RLS).
--    الخادم بمفتاح service_role يبقى قادرًا (يتجاوز RLS والمنح)؛
--    anon و authenticated يُسحبان.
revoke all on public.self_checks             from anon, authenticated;
revoke all on public.daily_reports           from anon, authenticated;
revoke all on public.merchant_welcome        from anon, authenticated;
revoke all on public.ticket_templates        from anon, authenticated;
revoke all on public.provider_alerts         from anon, authenticated;
revoke all on public.subscription_reminders  from anon, authenticated;
revoke all on public.site_promos             from anon, authenticated;
revoke all on public.card_poster_requests    from anon, authenticated;

-- ٣) توثيق في التعليقات ليسهل التدقيق لاحقًا
comment on table public.self_checks            is 'RLS: server-only (0040)';
comment on table public.daily_reports          is 'RLS: server-only (0040)';
comment on table public.merchant_welcome       is 'RLS: server-only (0040)';
comment on table public.ticket_templates       is 'RLS: server-only (0040)';
comment on table public.provider_alerts        is 'RLS: server-only (0040)';
comment on table public.subscription_reminders is 'RLS: server-only (0040)';
comment on table public.site_promos            is 'RLS: server-only (0040)';
comment on table public.card_poster_requests   is 'RLS: server-only (0040)';
