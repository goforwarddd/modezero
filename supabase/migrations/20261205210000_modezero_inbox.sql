-- Mode Zero: the inbox. One conversation per member, between the member and the crew (Avi).
-- A new member finds a welcome there (its words are a setting the crew can change in the admin).
-- Only the site's Worker reads and writes this table, with the project's secret key.
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  member_id uuid not null references public.members (id) on delete cascade,
  -- who wrote it: the crew or the member
  sender text not null check (sender in ('crew', 'member')),
  -- the name shown with a message from the crew
  author text,
  body text not null,
  -- when the other side opened it
  read_at timestamptz
);
create index if not exists messages_member_idx on public.messages (member_id, created_at);
create index if not exists messages_created_idx on public.messages (created_at desc);

alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated;
grant select, insert, update, delete on public.messages to service_role;
