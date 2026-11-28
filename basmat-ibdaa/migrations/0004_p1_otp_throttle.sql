-- 0004_p1_otp_throttle.sql
-- P1-1: durable, atomic OTP rate limiting (survives restarts & shared across replicas).
-- Keys: 'phone:+9665…' (5 / 15 min) and 'ip:1.2.3.4' (10 / hour).

create table if not exists public.otp_throttle (
  key          text primary key,
  window_start timestamptz not null default now(),
  count        integer not null default 0
);

alter table public.otp_throttle enable row level security;
drop policy if exists server_only on public.otp_throttle;
create policy server_only on public.otp_throttle
  for all to anon, authenticated using (false) with check (false);

-- Atomic bump: resets the window when it has elapsed, otherwise increments.
-- Returns true when the request is allowed (count <= max after the bump).
create or replace function public.bump_otp_throttle(p_key text, p_max integer, p_window interval)
returns boolean
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_count integer;
begin
  -- opportunistic cleanup of stale windows (cheap, keeps the table small)
  delete from public.otp_throttle where window_start < now() - interval '1 day';

  insert into public.otp_throttle as t (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update set
    count = case when t.window_start < now() - p_window then 1 else t.count + 1 end,
    window_start = case when t.window_start < now() - p_window then now() else t.window_start end
  returning t.count into v_count;

  return v_count <= p_max;
end;
$fn$;
