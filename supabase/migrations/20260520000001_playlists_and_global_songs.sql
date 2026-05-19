-- Playlists feature + move songs to a global, non-owned catalog.
-- Safe to run during testing (all data is discarded).

drop table if exists playlist_items cascade;
drop table if exists playlists cascade;
drop table if exists song_strummings cascade;
drop table if exists songs cascade;

-- =========================================================================
-- songs: global catalog. No user_id. Anyone authenticated can read; any
-- authenticated user can insert a stub or hydrate an existing row. Saving
-- a song to a library is modeled via playlist_items, not via ownership.
-- raw_content is nullable: null = stub (only title/artist/source_url known),
-- set = fully hydrated from UG.
-- =========================================================================
create table songs (
  id               uuid primary key default gen_random_uuid(),

  -- Core content
  title            text not null,
  artist           text not null,
  raw_content      text,             -- NULL = stub, populated = hydrated
  parsed_content   jsonb,            -- Section[], pre-parsed cache of raw_content

  -- Flat metadata (queryable scalars)
  ug_tab_id        text,
  tonality         text,
  capo             integer,
  difficulty       text,
  tuning           text,
  bpm              integer,
  album_cover_url  text,
  artist_cover_url text,
  votes            integer,

  -- Complex display data
  chord_shapes     jsonb,
  other_versions   jsonb,
  song_stats       jsonb,

  -- Source tracking
  source_url       text unique not null,
  content_version  integer,

  created_at       timestamptz default now()
);

create index on songs (ug_tab_id);

alter table songs enable row level security;

create policy "songs are readable by any authenticated user"
  on songs for select to authenticated using (true);

create policy "any authenticated user may insert a song row"
  on songs for insert to authenticated with check (true);

create policy "any authenticated user may hydrate a song row"
  on songs for update to authenticated using (true) with check (true);

-- =========================================================================
-- song_strummings: child of songs, same global-read model.
-- =========================================================================
create table song_strummings (
  id          uuid primary key default gen_random_uuid(),
  song_id     uuid not null references songs(id) on delete cascade,
  sort_order  integer not null,
  part        text,
  bpm         integer,
  denominator integer,
  is_triplet  boolean,
  measures    integer[]
);

create index on song_strummings (song_id);
create index on song_strummings (bpm);

alter table song_strummings enable row level security;

create policy "song_strummings are readable by any authenticated user"
  on song_strummings for select to authenticated using (true);

create policy "any authenticated user may write song_strummings"
  on song_strummings for all to authenticated using (true) with check (true);

-- =========================================================================
-- playlists: per-user. kind='liked' is the built-in Liked Songs playlist;
-- one per user (partial unique index). kind='user' is a normal playlist.
-- =========================================================================
create table playlists (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  name       text not null,
  kind       text not null default 'user' check (kind in ('user', 'liked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index playlists_one_liked_per_user
  on playlists (user_id) where kind = 'liked';

create index playlists_user_updated_idx
  on playlists (user_id, updated_at desc);

alter table playlists enable row level security;

create policy "users manage their own playlists"
  on playlists for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- =========================================================================
-- playlist_items: many-to-many between playlists and songs.
-- (playlist_id, song_id) is the primary key — no duplicates per playlist.
-- =========================================================================
create table playlist_items (
  playlist_id uuid not null references playlists(id) on delete cascade,
  song_id     uuid not null references songs(id) on delete cascade,
  added_at    timestamptz not null default now(),
  primary key (playlist_id, song_id)
);

create index playlist_items_playlist_added_idx
  on playlist_items (playlist_id, added_at desc);

create index playlist_items_song_idx
  on playlist_items (song_id);

alter table playlist_items enable row level security;

create policy "users read items of their own playlists"
  on playlist_items for select to authenticated
  using (exists (
    select 1 from playlists p
    where p.id = playlist_items.playlist_id and p.user_id = auth.uid()
  ));

create policy "users insert items into their own playlists"
  on playlist_items for insert to authenticated
  with check (exists (
    select 1 from playlists p
    where p.id = playlist_items.playlist_id and p.user_id = auth.uid()
  ));

create policy "users delete items from their own playlists"
  on playlist_items for delete to authenticated
  using (exists (
    select 1 from playlists p
    where p.id = playlist_items.playlist_id and p.user_id = auth.uid()
  ));

-- =========================================================================
-- updated_at maintenance: bump on rename and on item add/remove.
-- =========================================================================
create or replace function touch_playlist_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger playlists_touch_updated_at
  before update on playlists
  for each row execute function touch_playlist_updated_at();

create or replace function bump_playlist_on_item_change() returns trigger
language plpgsql as $$
declare
  pid uuid;
begin
  pid := coalesce(new.playlist_id, old.playlist_id);
  update playlists set updated_at = now() where id = pid;
  return coalesce(new, old);
end;
$$;

create trigger playlist_items_bump_parent
  after insert or delete on playlist_items
  for each row execute function bump_playlist_on_item_change();
