-- UG applicature stores fret arrays from treble string to bass string.
-- Keep that explicit so future UI rendering does not have to infer array order.

alter table chord_shape_catalog
  add column if not exists string_order text not null default 'treble_to_bass';

alter table chord_shape_catalog
  drop constraint if exists chord_shape_catalog_string_order_check;

alter table chord_shape_catalog
  add constraint chord_shape_catalog_string_order_check
  check (string_order in ('treble_to_bass'));
