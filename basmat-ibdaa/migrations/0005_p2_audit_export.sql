-- 0005_p2_audit_export.sql
-- P2-1: audit_log + triggers on the configuration / identity tables.
-- P2-2: export auditing & daily quota reuse the same audit_log table.

create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor       text,
  action      text not null,
  entity      text not null,
  entity_id   text,
  merchant_id uuid,
  details     jsonb not null default '{}'::jsonb
);

create index if not exists idx_audit_merchant_time on public.audit_log (merchant_id, at desc);
create index if not exists idx_audit_action_time   on public.audit_log (action, at desc);

alter table public.audit_log enable row level security;
drop policy if exists server_only on public.audit_log;
create policy server_only on public.audit_log
  for all to anon, authenticated using (false) with check (false);

-- Generic row-change audit. Secret columns are redacted before logging.
create or replace function public.fn_audit_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_row   jsonb;
  v_mid   uuid;
  v_id    text;
  v_actor text;
begin
  v_row := to_jsonb(coalesce(new, old));
  -- never write secret material into the audit trail
  v_row := v_row - 'access_code_hash' - 'access_code_hint' - 'code_hash';
  v_actor := coalesce(nullif(current_setting('basma.actor', true), ''), current_user);

  if tg_table_name = 'merchants' then
    v_mid := (v_row->>'id')::uuid;
  elsif v_row ? 'merchant_id' then
    v_mid := nullif(v_row->>'merchant_id','')::uuid;
  else
    v_mid := null;
  end if;

  if tg_table_name = 'plan_features' then
    v_id := (v_row->>'plan') || '/' || (v_row->>'feature_key');
  else
    v_id := v_row->>'id';
  end if;

  insert into public.audit_log (actor, action, entity, entity_id, merchant_id, details)
  values (v_actor, lower(tg_op), tg_table_name, v_id, v_mid, v_row);

  return coalesce(new, old);
end;
$fn$;

do $$
declare t text;
begin
  foreach t in array array['merchants','branches','loyalty_programs','portal_accounts','plan_features'] loop
    execute format('drop trigger if exists trg_audit_row on public.%I', t);
    execute format(
      'create trigger trg_audit_row after insert or update or delete on public.%I
       for each row execute function public.fn_audit_row()', t);
  end loop;
end $$;
