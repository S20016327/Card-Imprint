-- 0020: مركز الحسابات والتفعيل + التذاكر + روابط الدفع المخصصة
-- يضيف: حقول اشتراك للتاجر، أحداث تفعيل/تجديد، تذاكر دعم ورسائلها، روابط دفع مخصصة.

alter table public.merchants
  add column if not exists subscription_cycle text not null default 'monthly' check (subscription_cycle in ('monthly','yearly')),
  add column if not exists subscription_started_at timestamptz,
  add column if not exists subscription_ends_at timestamptz,
  add column if not exists last_payment_request_id uuid;

create table if not exists public.account_events (
  id uuid default gen_random_uuid() primary key,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  type text not null check (type in ('trial_started','activated','renewed','suspended','reactivated','trial_extended','archived','restored','payment_link_created','plan_changed')),
  actor text not null default 'system',
  payment_request_id uuid references public.payment_requests(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_account_events_merchant on public.account_events (merchant_id, created_at desc);
create index if not exists idx_account_events_type on public.account_events (type, created_at desc);

create table if not exists public.support_tickets (
  id uuid default gen_random_uuid() primary key,
  ref text not null default ('TCK-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 8))),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  created_by uuid references public.portal_accounts(id) on delete set null,
  subject text not null,
  category text not null default 'technical' check (category in ('billing','technical','account','feature','other')),
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  status text not null default 'open' check (status in ('open','in_progress','resolved','closed')),
  assigned_to uuid references public.portal_accounts(id) on delete set null,
  last_message_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists support_tickets_ref_uniq on public.support_tickets (ref);
create index if not exists idx_support_tickets_merchant on public.support_tickets (merchant_id, created_at desc);
create index if not exists idx_support_tickets_status on public.support_tickets (status, priority, last_message_at desc);

create table if not exists public.ticket_messages (
  id uuid default gen_random_uuid() primary key,
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_role text not null check (author_role in ('merchant','provider','system')),
  author_id uuid references public.portal_accounts(id) on delete set null,
  author_label text,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_ticket_messages_ticket on public.ticket_messages (ticket_id, created_at asc);

create table if not exists public.payment_links (
  id uuid default gen_random_uuid() primary key,
  token text not null default encode(gen_random_bytes(16), 'hex'),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  plan text not null check (plan in ('seed','athar','ibdaa','chains')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly','yearly')),
  note text,
  created_by uuid references public.portal_accounts(id) on delete set null,
  active boolean not null default true,
  expires_at timestamptz,
  used_count integer not null default 0,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists payment_links_token_uniq on public.payment_links (token);
create index if not exists idx_payment_links_merchant on public.payment_links (merchant_id, created_at desc);

alter table public.payment_requests
  add column if not exists payment_link_id uuid references public.payment_links(id) on delete set null;

alter table public.account_events enable row level security;
alter table public.support_tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.payment_links enable row level security;

drop policy if exists server_only on public.account_events;
create policy server_only on public.account_events for all to anon, authenticated using (false) with check (false);
drop policy if exists server_only on public.support_tickets;
create policy server_only on public.support_tickets for all to anon, authenticated using (false) with check (false);
drop policy if exists server_only on public.ticket_messages;
create policy server_only on public.ticket_messages for all to anon, authenticated using (false) with check (false);
drop policy if exists server_only on public.payment_links;
create policy server_only on public.payment_links for all to anon, authenticated using (false) with check (false);

revoke all on public.account_events from anon, authenticated;
revoke all on public.support_tickets from anon, authenticated;
revoke all on public.ticket_messages from anon, authenticated;
revoke all on public.payment_links from anon, authenticated;
