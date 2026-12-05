-- Mode Zero: the crew's side of the site (/admin/).
-- Only the site's Worker reads and writes these tables, with the project's secret key.
-- Row level security is on with no policies, so the public key can do nothing here.

-- Who may come into the admin, and as what. People sign in with the same email code as members.
-- The address in the Worker variable OWNER_EMAIL is always an owner and needs no row here.
create table if not exists public.admin_users (
  email text primary key,
  created_at timestamptz not null default now(),
  name text,
  role text not null default 'crew' check (role in ('owner', 'admin', 'crew')),
  added_by text
);

-- The nights Afterworkz is on, picked by the crew. The site shows the next one.
-- With no coming night in this table the site falls back to "the next Tuesday".
create table if not exists public.afterworkz_dates (
  date date primary key,
  created_at timestamptz not null default now(),
  note text,
  added_by text
);

-- Small settings the crew can change, one row per setting (for example "email:welcome").
create table if not exists public.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- Every email the site sent, as it was sent, so the crew can look at it again.
-- A login code is masked before it is written here. Rows older than 90 days are removed by the Worker.
create table if not exists public.email_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null,
  to_email text not null,
  subject text not null,
  html text not null,
  status text not null default 'sent' check (status in ('sent', 'failed'))
);
create index if not exists email_log_created_idx on public.email_log (created_at desc);

alter table public.admin_users enable row level security;
alter table public.afterworkz_dates enable row level security;
alter table public.settings enable row level security;
alter table public.email_log enable row level security;

revoke all on public.admin_users, public.afterworkz_dates, public.settings, public.email_log from anon, authenticated;
grant select, insert, update, delete on public.admin_users, public.afterworkz_dates, public.settings, public.email_log to service_role;
