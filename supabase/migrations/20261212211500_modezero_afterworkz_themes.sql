-- Mode Zero: the theme nights on the Afterworkz page (Halloween, Christmas, birthdays…). Each is a
-- folder of photos the crew fills in the admin (/admin/photos/); the page shows a few of them at
-- random. The three nights the site came with live in the code (src/data/afterworkz.ts) until
-- someone changes one in the admin: from then on its row here is what counts.
create table if not exists public.afterworkz_themes (
  id text primary key,
  created_at timestamptz not null default now(),
  title text not null,
  -- one sentence under the title
  line text not null default '',
  -- the name of a light from src/data/lights.ts
  light text not null default 'aw',
  -- shown: on the page. hidden: only in the admin. removed: gone from both (for a night the site came with)
  status text not null default 'shown' check (status in ('shown', 'hidden', 'removed')),
  sort integer not null default 0,
  -- [{ src, w, h }]
  photos jsonb not null default '[]'::jsonb,
  -- the src of the wide photo behind
  cover text not null default '',
  -- the cover is black and white and takes the colours of the light
  tint boolean not null default false
);

alter table public.afterworkz_themes enable row level security;
revoke all on public.afterworkz_themes from anon, authenticated;
grant select, insert, update, delete on public.afterworkz_themes to service_role;

-- The photos: a private bucket, read and written by the Worker only. The site serves them from its
-- own address (/api/photo/).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('afterworkz', 'afterworkz', false, 3145728, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;
