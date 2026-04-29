# B10 — DB↔UG dedup keyed on `tab_url`, so the same song with a different URL duplicates

Status: FIXED · Reported: 2026-04-26 · Last updated: 2026-04-29
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

Page-1 dedup builds `savedUrls` from `cached.source_url` and filters UG results by `r.tab_url`. UG often returns multiple tabs for the same `song_id` (e.g. chord vs. tab vs. ukulele); dedup-within-UG is by `song_id`, but the DB-vs-UG step is by URL. If a saved song's `source_url` was the chord version and UG returns the tab version, both appear and look like duplicates to the user.

## Reproduction

1. Save a song whose `source_url` is the chord-tab URL.
2. Search that song.
3. Observe two rows with the same title/artist — one from DB, one from UG (different `tab_url`).

## Suspected location

- [supabase/functions/search-songs/index.ts:127-130](../../supabase/functions/search-songs/index.ts#L127-L130)
- The within-UG dedup at [search-songs/index.ts:49-53](../../supabase/functions/search-songs/index.ts#L49-L53) is correctly by `song_id`.

## Hypotheses

- N/A — verified.

## Fix sketch

- Store `ug_song_id` on the DB row when ingested, and dedup on that.
- Or normalise both sides on `(title, artist)` lowercased — fuzzier but doesn't require schema changes.

## Notes

User has not reported this directly yet, but it's worth tracking because it'll show up as soon as more songs are saved.

## Resolution

UG no longer exposes a per-song `song_id` in the rendered page — only the per-transcription
`data-tab-id`. The closest stable per-song key we still get is the URL slug:
`/tab/<artist-slug>/<title-slug>` is identical across every transcription of the same song.

Within-UG dedup now groups by that slug and keeps the highest-voted entry
([SupabaseSongRepository.kt](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt)
`ugSongKey` + `toSearchPage`). DB-vs-UG dedup uses the same `tab_url` Set as before, which is
now sufficient because UG's de-duped result set carries one URL per song. Commit `a488aa8`.

### How to verify the fix

1. Search a song with many transcriptions on UG (e.g. `wonderwall`). The list shows one row
   per song, not one per uploader.
2. Save the top-voted version, search again — only one row appears (the saved DB row), not a
   duplicate UG entry for a different transcription of the same song.
