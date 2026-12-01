-- 0028 · تحليلات ويب خفيفة تحترم الخصوصية (بلا كوكيز، بلا IP/UA خام، بلا تتبّع عبر الأيام)
-- measuring conversion without invasive tracking: pageviews + funnel events + daily-rotating visitor hash.
create table if not exists public.analytics_events (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  day          date not null default ((now() at time zone 'UTC')::date),
  path         text not null,
  event        text not null default 'pageview',
  plan         text,
  ref_host     text,
  lang         text,
  visitor_hash text
);
create index if not exists idx_analytics_day_event on public.analytics_events (day, event);
create index if not exists idx_analytics_path on public.analytics_events (path);
create index if not exists idx_analytics_created on public.analytics_events (created_at);

alter table public.analytics_events enable row level security;
drop policy if exists server_only on public.analytics_events;
create policy server_only on public.analytics_events for all using (false) with check (false);
revoke all on public.analytics_events from anon, authenticated;
