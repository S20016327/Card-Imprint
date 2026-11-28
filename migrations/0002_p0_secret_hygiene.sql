-- 0002_p0_secret_hygiene.sql
-- P0-2: access_code_hint must never hold secret material. Add a safe display label,
--       null out every existing hint. Old access codes are invalidated & reissued by the app.
-- P1-6: session_version enables immediate revocation of portal sessions.

alter table public.portal_accounts add column if not exists hint_label text;
alter table public.portal_accounts add column if not exists session_version integer not null default 0;

comment on column public.portal_accounts.access_code_hint is 'DEPRECATED — always null. Never store secret material here.';
comment on column public.portal_accounts.hint_label is 'Safe human label entered by the provider (e.g. "رمز مقهى الموج"). No part of the code.';
comment on column public.portal_accounts.session_version is 'Bump to invalidate all existing portal sessions for this account.';

-- Purge any previously leaked hint material.
update public.portal_accounts set access_code_hint = null where access_code_hint is not null;
