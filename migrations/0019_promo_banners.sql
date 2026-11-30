-- 0019_promo_banners.sql
-- Task-44 Part A: البانر الترويجي — نموذجا Carousel وSpotlight يُداران من لوحة المزوّد ويظهران في لوحة المتجر.
-- display_type: carousel (شرائح تتقلب) أو spotlight (نافذة ترحيبية). target_merchant_id فارغ = كل التجار.

create table if not exists public.promo_banners (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  subtitle text,
  cta_text text,
  link_url text,
  image_data text,
  display_type text not null default 'carousel' check (display_type in ('carousel', 'spotlight')),
  slide_order integer not null default 1,
  active boolean not null default true,
  starts_at timestamptz,
  expires_at timestamptz,
  target_merchant_id uuid references public.merchants (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists promo_banners_type_active_idx on public.promo_banners (display_type, active, slide_order);

alter table public.promo_banners enable row level security;
drop policy if exists server_only on public.promo_banners;
create policy server_only on public.promo_banners for all to anon, authenticated using (false) with check (false);
revoke all on public.promo_banners from anon, authenticated;
