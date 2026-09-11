-- App-owned catalog playlists and raw UG snapshots.
--
-- These playlists are global app content, not user-owned playlists. Users can
-- read them, but local/admin tooling writes them with the service role key.
-- Raw UG snapshots stay service-role only so we can reparse catalog data later
-- without exposing provider payloads directly to clients.

create table if not exists ug_raw_song_snapshots (
  source_url        text primary key,
  ug_tab_id         text,
  title             text,
  artist            text,
  source            text,
  raw_content       text,
  page_data_json    jsonb,
  song_json         jsonb not null,
  response_json     jsonb not null,
  summary_json      jsonb not null,
  fetched_at        timestamptz,
  source_updated_at timestamptz,
  last_seen_at      timestamptz,
  fetch_count       integer not null default 1,
  uploaded_at       timestamptz not null default now()
);

create index if not exists ug_raw_song_snapshots_tab_id_idx
  on ug_raw_song_snapshots (ug_tab_id);

create index if not exists ug_raw_song_snapshots_artist_title_idx
  on ug_raw_song_snapshots (artist, title);

alter table ug_raw_song_snapshots enable row level security;

create table if not exists app_playlists (
  id                  text primary key,
  name                text not null unique,
  source_template_url text not null,
  source_status       text not null,
  source_created_at   timestamptz,
  source_finished_at  timestamptz,
  stop_reason         text,
  url_count           integer not null default 0,
  params_json         jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists app_playlists_updated_idx
  on app_playlists (updated_at desc);

alter table app_playlists enable row level security;

create policy "app playlists are readable by any authenticated user"
  on app_playlists for select to authenticated using (true);

create table if not exists app_playlist_items (
  playlist_id text not null references app_playlists(id) on delete cascade,
  ordinal     integer not null,
  source_url  text not null,
  added_at    timestamptz not null default now(),
  primary key (playlist_id, ordinal),
  unique (playlist_id, source_url)
);

create index if not exists app_playlist_items_source_url_idx
  on app_playlist_items (source_url);

create index if not exists app_playlist_items_playlist_source_idx
  on app_playlist_items (playlist_id, source_url);

alter table app_playlist_items enable row level security;

create policy "app playlist items are readable by any authenticated user"
  on app_playlist_items for select to authenticated using (true);

create or replace function touch_app_playlist_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists app_playlists_touch_updated_at on app_playlists;
create trigger app_playlists_touch_updated_at
  before update on app_playlists
  for each row execute function touch_app_playlist_updated_at();
