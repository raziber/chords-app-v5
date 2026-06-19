-- Populate the global chord-shape catalog from already-hydrated songs.

alter table chord_shape_catalog disable trigger chord_shape_catalog_touch_seen;

with raw_shapes as (
  select
    s.id as source_song_id,
    s.source_url,
    coalesce(nullif(btrim(s.tuning), ''), 'Standard') as tuning,
    chord.key as chord_name,
    shape.value as shape_json
  from songs s
  cross join lateral jsonb_each(s.chord_shapes) as chord(key, value)
  cross join lateral jsonb_array_elements(
    case
      when jsonb_typeof(chord.value) = 'array' then chord.value
      else '[]'::jsonb
    end
  ) as shape(value)
  where s.chord_shapes is not null
),
shape_arrays as (
  select
    source_song_id,
    source_url,
    tuning,
    chord_name,
    shape_json,
    coalesce((
      select array_agg(e.value::integer order by e.ordinality)
      from jsonb_array_elements_text(
        case
          when jsonb_typeof(shape_json -> 'frets') = 'array' then shape_json -> 'frets'
          else '[]'::jsonb
        end
      ) with ordinality as e(value, ordinality)
      where e.value ~ '^-?[0-9]+$'
    ), '{}'::integer[]) as frets,
    coalesce((
      select array_agg(e.value::integer order by e.ordinality)
      from jsonb_array_elements_text(
        case
          when jsonb_typeof(shape_json -> 'fingers') = 'array' then shape_json -> 'fingers'
          else '[]'::jsonb
        end
      ) with ordinality as e(value, ordinality)
      where e.value ~ '^-?[0-9]+$'
    ), '{}'::integer[]) as fingers,
    coalesce((
      select array_agg(e.value::integer order by e.ordinality)
      from jsonb_array_elements_text(
        case
          when jsonb_typeof(shape_json -> 'notes') = 'array' then shape_json -> 'notes'
          else '[]'::jsonb
        end
      ) with ordinality as e(value, ordinality)
      where e.value ~ '^-?[0-9]+$'
    ), '{}'::integer[]) as notes
  from raw_shapes
),
prepared as (
  select
    chord_name,
    lower(regexp_replace(btrim(chord_name), '\s+', '', 'g')) as normalized_chord_name,
    case
      when lower(source_url) like '%ukulele%' then 'ukulele'
      when lower(source_url) like '%bass%' then 'bass'
      when source_url is null or btrim(source_url) = '' then 'unknown'
      else 'guitar'
    end as instrument,
    tuning,
    lower(regexp_replace(btrim(tuning), '\s+', ' ', 'g')) as tuning_key,
    array_to_string(frets, ',') || '|' ||
      array_to_string(fingers, ',') || '|' ||
      case
        when coalesce(shape_json ->> 'fret', '') ~ '^-?[0-9]+$'
          then shape_json ->> 'fret'
        else '0'
      end || '|' ||
      coalesce(shape_json ->> 'type', '') || '|' ||
      coalesce(shape_json ->> 'note_index', shape_json ->> 'noteIndex', '') || '|' ||
      array_to_string(notes, ',') as shape_key,
    nullif(shape_json ->> 'id', '') as source_shape_id,
    'treble_to_bass' as string_order,
    frets,
    fingers,
    case
      when coalesce(shape_json ->> 'fret', '') ~ '^-?[0-9]+$'
        then (shape_json ->> 'fret')::integer
      else 0
    end as base_fret,
    nullif(shape_json ->> 'type', '') as shape_type,
    case
      when coalesce(shape_json ->> 'note_index', shape_json ->> 'noteIndex', '') ~ '^-?[0-9]+$'
        then coalesce(shape_json ->> 'note_index', shape_json ->> 'noteIndex')::integer
      else null
    end as note_index,
    notes,
    case
      when jsonb_typeof(coalesce(shape_json -> 'list_capos', shape_json -> 'listCapos')) = 'array'
        then coalesce(shape_json -> 'list_capos', shape_json -> 'listCapos')
      else '[]'::jsonb
    end as list_capos,
    nullif(coalesce(shape_json ->> 'base_display_note', shape_json ->> 'baseDisplayNote'), '') as base_display_note,
    source_song_id,
    source_url
  from shape_arrays
  where cardinality(frets) > 0 and btrim(chord_name) <> ''
),
ranked as (
  select
    *,
    count(*) over (
      partition by normalized_chord_name, instrument, tuning_key, shape_key
    ) as backfill_seen_count,
    row_number() over (
      partition by normalized_chord_name, instrument, tuning_key, shape_key
      order by source_url nulls last, source_song_id
    ) as row_number
  from prepared
)
insert into chord_shape_catalog (
  chord_name,
  normalized_chord_name,
  instrument,
  tuning,
  tuning_key,
  shape_key,
  source_shape_id,
  string_order,
  frets,
  fingers,
  base_fret,
  shape_type,
  note_index,
  notes,
  list_capos,
  base_display_note,
  source_song_id,
  source_url,
  seen_count
)
select
  chord_name,
  normalized_chord_name,
  instrument,
  tuning,
  tuning_key,
  shape_key,
  source_shape_id,
  string_order,
  frets,
  fingers,
  base_fret,
  shape_type,
  note_index,
  notes,
  list_capos,
  base_display_note,
  source_song_id,
  source_url,
  backfill_seen_count
from ranked
where row_number = 1
on conflict (normalized_chord_name, instrument, tuning_key, shape_key)
do update set
  chord_name = excluded.chord_name,
  source_shape_id = coalesce(chord_shape_catalog.source_shape_id, excluded.source_shape_id),
  string_order = excluded.string_order,
  frets = excluded.frets,
  fingers = excluded.fingers,
  base_fret = excluded.base_fret,
  shape_type = excluded.shape_type,
  note_index = excluded.note_index,
  notes = excluded.notes,
  list_capos = excluded.list_capos,
  base_display_note = excluded.base_display_note,
  source_song_id = coalesce(chord_shape_catalog.source_song_id, excluded.source_song_id),
  source_url = coalesce(chord_shape_catalog.source_url, excluded.source_url),
  last_seen_at = now(),
  seen_count = greatest(chord_shape_catalog.seen_count, excluded.seen_count);

alter table chord_shape_catalog enable trigger chord_shape_catalog_touch_seen;
