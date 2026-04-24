-- Prevents duplicate UG tab entries and enables safe concurrent upserts.
-- NULL values are excluded from the unique check (existing rows without a source_url are unaffected).
ALTER TABLE songs
  ADD CONSTRAINT songs_source_url_unique UNIQUE (source_url);
