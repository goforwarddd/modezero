-- Mode Zero: the shop. Products the crew adds in the admin (/admin/shop/), their pictures, and the
-- orders that were paid through Stripe. Only the site's Worker reads and writes these, with the
-- project's secret key.
create table if not exists public.shop_products (
  id text primary key,
  created_at timestamptz not null default now(),
  -- the last part of the product's address: /shop/<slug>/
  slug text not null unique,
  name text not null,
  -- in cents, btw included
  price integer not null check (price >= 0),
  description text not null default '',
  -- a few short lines: the fabric, the fit, the print
  details text not null default '',
  -- the sizes to pick from; empty for a product without sizes
  sizes jsonb not null default '[]'::jsonb,
  -- the addresses of its pictures, the first is the one the shop shows
  pictures jsonb not null default '[]'::jsonb,
  -- hidden: only in the admin. soon: on the shop, not for sale yet. on: for sale
  status text not null default 'hidden' check (status in ('hidden', 'soon', 'on')),
  sort integer not null default 0
);

-- One row per checkout that was started; it counts as an order from the moment it is paid.
create table if not exists public.shop_orders (
  -- Stripe's id of the checkout
  id text primary key,
  created_at timestamptz not null default now(),
  -- open: the checkout was started. paid: Stripe has the money. sent: the crew marked it as sent
  status text not null default 'open' check (status in ('open', 'paid', 'sent')),
  -- what was ordered, as it was at that moment: [{ id, name, size, qty, price }]
  items jsonb not null default '[]'::jsonb,
  total integer not null default 0,
  shipping integer not null default 0,
  email text,
  name text,
  -- where it goes, as Stripe collected it
  address jsonb,
  paid_at timestamptz,
  sent_at timestamptz
);
create index if not exists shop_orders_created_idx on public.shop_orders (created_at desc);

alter table public.shop_products enable row level security;
alter table public.shop_orders enable row level security;
revoke all on public.shop_products from anon, authenticated;
revoke all on public.shop_orders from anon, authenticated;
grant select, insert, update, delete on public.shop_products to service_role;
grant select, insert, update, delete on public.shop_orders to service_role;

-- The product pictures: a private bucket, read and written by the Worker only. The site serves
-- them from its own address (/api/shop-picture/).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop', 'shop', false, 3145728, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
