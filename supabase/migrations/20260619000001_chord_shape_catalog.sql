-- Global catalog of discovered chord fingerings.
-- Each row is one concrete way to play a chord for a specific instrument/tuning.

create table chord_shape_catalog (
  id                     uuid primary key default gen_random_uuid(),

  chord_name             text not null,
  normalized_chord_name  text not null,

  instrument             text not null default 'guitar'
    check (instrument in ('guitar', 'ukulele', 'bass', 'unknown')),
  tuning                 text not null default 'Standard',
  tuning_key             text not null default 'standard',

  -- Stable client/server key built from the physical fingering fields.
  shape_key              text not null,
  source_shape_id        text,

  frets                  integer[] not null,
  fingers                integer[] not null default '{}',
  base_fret              integer not null default 0,
  shape_type             text,
  note_index             integer,
  notes                  integer[] not null default '{}',
  list_capos             jsonb not null default '[]'::jsonb,
  base_display_note      text,

  source_song_id         uuid references songs(id) on delete set null,
  source_url             text,

  first_seen_at          timestamptz not null default now(),
  last_seen_at           timestamptz not null default now(),
  seen_count             integer not null default 1,

  constraint chord_shape_catalog_unique_shape
    unique (normalized_chord_name, instrument, tuning_key, shape_key),
  constraint chord_shape_catalog_has_frets
    check (cardinality(frets) > 0)
);

create index chord_shape_catalog_lookup_idx
  on chord_shape_catalog (normalized_chord_name, instrument, tuning_key);

create index chord_shape_catalog_source_song_idx
  on chord_shape_catalog (source_song_id);

alter table chord_shape_catalog enable row level security;

create policy "chord shapes are readable by any authenticated user"
  on chord_shape_catalog for select to authenticated using (true);

create policy "any authenticated user may add chord shapes"
  on chord_shape_catalog for insert to authenticated with check (true);

create policy "any authenticated user may refresh chord shapes"
  on chord_shape_catalog for update to authenticated using (true) with check (true);

create or replace function touch_chord_shape_catalog_seen() returns trigger
language plpgsql as $$
begin
  new.id := old.id;
  new.first_seen_at := old.first_seen_at;
  new.last_seen_at := now();
  new.seen_count := old.seen_count + 1;
  return new;
end;
$$;

create trigger chord_shape_catalog_touch_seen
  before update on chord_shape_catalog
  for each row execute function touch_chord_shape_catalog_seen();
