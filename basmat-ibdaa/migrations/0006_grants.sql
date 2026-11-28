-- 0006_grants.sql
-- P0-5: ensure the anon/authenticated roles can SELECT these tables so that RLS (not a
-- missing GRANT) is what blocks them. Server-only tables have a deny policy ⇒ 0 rows.
-- plan_features has an intentional public-read policy ⇒ the pricing matrix is readable.
-- (Fresh Supabase projects auto-grant; this makes the migrations self-contained everywhere.)

grant usage on schema public to anon, authenticated;
grant select on public.card_links      to anon, authenticated;
grant select on public.customer_otps   to anon, authenticated;
grant select on public.portal_accounts to anon, authenticated;
grant select on public.plan_features   to anon, authenticated;
