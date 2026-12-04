-- Mode Zero: booking requests for Avi and the waiting list for the online course.
-- Only the site's Worker reads and writes these tables, with the project's secret key.
-- Row level security is on with no policies, so the public key can do nothing here.

create table if not exists public.booking_requests (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  kind text,
  organisation text,
  place text,
  event_date text,
  message text,
  -- a one-way fingerprint of the sender's IP address for that day, only to slow down floods
  sender text,
  -- for Mode Zero's own follow-up
  handled_at timestamptz,
  notes text
);
create index if not exists booking_requests_sender_idx on public.booking_requests (sender, created_at desc);

create table if not exists public.course_waitlist (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  email text not null unique,
  sender text,
  notified_at timestamptz
);
create index if not exists course_waitlist_sender_idx on public.course_waitlist (sender, created_at desc);

alter table public.booking_requests enable row level security;
alter table public.course_waitlist enable row level security;

revoke all on public.booking_requests, public.course_waitlist from anon, authenticated;
grant select, insert, update, delete on public.booking_requests, public.course_waitlist to service_role;
