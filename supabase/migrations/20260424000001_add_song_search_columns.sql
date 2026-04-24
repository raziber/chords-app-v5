-- source_url: the Ultimate Guitar tab URL this content was fetched from
-- content_version: which parser version produced raw_content (null = not yet fetched)
ALTER TABLE songs
  ADD COLUMN IF NOT EXISTS source_url TEXT,
  ADD COLUMN IF NOT EXISTS content_version INTEGER;
