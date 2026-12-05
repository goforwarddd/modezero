-- Mode Zero: paying for the course through Stripe.
-- Only the site's Worker reads and writes these tables, with the project's secret key.
-- Row level security is on with no policies, so the public key can do nothing here.
-- No card or bank details are ever stored here: those stay with Stripe.

-- What a member has with Stripe: their customer there, their subscription and where it stands.
-- A member has access while `paid` is true and the status is trialing, active or past_due.
-- `livemode` tells a test payment from a real one, so a try-out never opens the real course.
create table if not exists public.member_access (
  member_id uuid primary key references public.members (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  stripe_customer_id text unique,
  stripe_subscription_id text,
  status text,
  paid boolean not null default false,
  current_period_end timestamptz,
  cancel_at timestamptz,
  started_at timestamptz,
  -- the last invoice a "payment did not go through" email went out for
  failed_invoice text,
  livemode boolean not null default false
);

-- Every payment that came in (one line per Stripe invoice) and every refund (a line with a
-- negative amount), for the sales page in the admin. Amounts are in cents.
create table if not exists public.payments (
  id text primary key,
  created_at timestamptz not null default now(),
  paid_at timestamptz not null,
  member_id uuid references public.members (id) on delete set null,
  stripe_customer_id text,
  email text,
  kind text not null check (kind in ('start', 'monthly', 'refund')),
  amount integer not null,
  currency text not null default 'eur',
  number text,
  url text,
  livemode boolean not null default false
);
create index if not exists payments_paid_idx on public.payments (paid_at desc);

alter table public.member_access enable row level security;
alter table public.payments enable row level security;

revoke all on public.member_access, public.payments from anon, authenticated;
grant select, insert, update, delete on public.member_access, public.payments to service_role;
