-- Full schema reset: drop and recreate songs + add song_strummings.
-- Safe to run during testing (all data is discarded).

drop table if exists song_strummings cascade;
drop table if exists songs cascade;

create table songs (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid references auth.users(id) on delete cascade,

  -- Core content
  title            text not null,
  artist           text not null,
  raw_content      text not null,
  parsed_content   jsonb,            -- Section[], pre-parsed cache of raw_content

  -- Flat metadata (queryable scalars)
  ug_tab_id        text,
  tonality         text,
  capo             integer,
  difficulty       text,
  tuning           text,
  bpm              integer,          -- first strumming's BPM, for quick filtering
  album_cover_url  text,
  artist_cover_url text,
  votes            integer,

  -- Complex display data (read as a whole, never queried into)
  chord_shapes     jsonb,            -- Record<chordName, ChordShape[]>
  other_versions   jsonb,            -- TabVersion[]
  song_stats       jsonb,            -- { view_total, favorites_count }

  -- Source tracking
  source_url       text unique,
  content_version  integer,

  created_at       timestamptz default now()
);

alter table songs enable row level security;
create policy "Users can manage their own songs"
  on songs for all using (auth.uid() = user_id);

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
