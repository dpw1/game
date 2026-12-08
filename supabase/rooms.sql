create table if not exists rooms (
  code text primary key,
  puzzle_date date not null,
  found_words text[] not null default '{}',
  updated_at timestamptz default now()
);

alter table rooms enable row level security;

drop policy if exists "anon all rooms" on rooms;
create policy "anon all rooms" on rooms for all using (true) with check (true);
