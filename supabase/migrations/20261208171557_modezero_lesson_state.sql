-- What a member keeps with the lessons: which ones are done, how far each film was watched, and
-- their own notes per lesson. One row per member; the Worker reads and writes it (src/lib/lessons.ts).
create table if not exists public.lesson_state (
  member_id uuid primary key references public.members(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.lesson_state enable row level security;
revoke all on public.lesson_state from anon, authenticated;
grant select, insert, update, delete on public.lesson_state to service_role;
