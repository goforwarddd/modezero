-- Mode Zero: member accounts for Avi's classes. People sign in with six digits sent by email.
-- Only the site's Worker reads and writes these tables, with the project's secret key.
-- Row level security is on with no policies, so the public key can do nothing here.
-- Codes and sessions are stored as one-way fingerprints, never as the code or the cookie itself.

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  email text not null unique,
  name text,
  last_login timestamptz
);

create table if not exists public.member_codes (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  email text not null,
  code_hash text not null,
  expires_at timestamptz not null,
  tries int not null default 0,
  -- a one-way fingerprint of the visitor's IP address for that day, only to slow down floods
  sender text
);
create index if not exists member_codes_email_idx on public.member_codes (email, created_at desc);
create index if not exists member_codes_sender_idx on public.member_codes (sender, created_at desc);

create table if not exists public.member_sessions (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  member_id uuid not null references public.members (id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists member_sessions_member_idx on public.member_sessions (member_id);

alter table public.members enable row level security;
alter table public.member_codes enable row level security;
alter table public.member_sessions enable row level security;

revoke all on public.members, public.member_codes, public.member_sessions from anon, authenticated;
grant select, insert, update, delete on public.members, public.member_codes, public.member_sessions to service_role;
