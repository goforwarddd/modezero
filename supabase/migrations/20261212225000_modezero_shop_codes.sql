-- Mode Zero: discount codes for the shop. The crew make them in the admin (/admin/shop/, Codes); a
-- buyer types one in the bag. Only the site's Worker reads and writes this, with the secret key.
create table if not exists public.shop_codes (
  -- the code as it is typed, in capitals
  code text primary key,
  created_at timestamptz not null default now(),
  -- percent: `value` is a share of the bag (1 to 100). amount: `value` is cents off the bag
  kind text not null check (kind in ('percent', 'amount')),
  value integer not null check (value > 0),
  active boolean not null default true,
  -- how many paid orders used it
  uses integer not null default 0,
  -- the coupon at Stripe that stands for this code, made the first time someone pays with it
  coupon text
);
alter table public.shop_codes enable row level security;
revoke all on public.shop_codes from anon, authenticated;
grant select, insert, update, delete on public.shop_codes to service_role;

-- an order remembers the code it was paid with and what that took off, in cents
alter table public.shop_orders add column if not exists code text;
alter table public.shop_orders add column if not exists discount integer not null default 0;
