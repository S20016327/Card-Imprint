-- 0025: توسيع مصادر الأختام لتشمل الهدايا/الإحالة/تكامل نقاط البيع (الدفعة 2+3)
alter table public.stamps drop constraint if exists stamps_source_check;
alter table public.stamps add constraint stamps_source_check
  CHECK ((source = ANY (ARRAY['qr'::text, 'nfc'::text, 'pos'::text, 'manual'::text, 'gift'::text, 'referral'::text, 'api'::text])));
