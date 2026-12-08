create table if not exists rooms (
  code text primary key,
  puzzle_date date not null,
  found_words text[] not null default '{}',
  updated_at timestamptz default now()
);

alter table rooms enable row level security;

drop policy if exists "anon all rooms" on rooms;
create policy "anon all rooms" on rooms for all to anon, authenticated using (true) with check (true);

-- RLS is not enough: PostgREST needs table grants for anon/authenticated.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.rooms to anon, authenticated;
