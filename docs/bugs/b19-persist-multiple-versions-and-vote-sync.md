---
status: OPEN
---

# B19 — Persist multiple versions per song and sync vote counts

Status: OPEN · Reported: 2026-04-29 · Last updated: 2026-05-17
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

Display-side multi-version is now done — search results group transcriptions per song with a "N versions" chip ([SearchResultGroup.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/SearchResultGroup.kt), [HomeScreen.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt)), and display-side dedup of duplicates is solved ([B17](b17-pagination-duplicates-same-song-id.md), [B18](b18-db-and-ug-duplicate-same-song.md)).

What's still missing on the **data / persistence** side:

1. **Multi-version DB**: [SongEntity](../../app/src/main/java/com/raziber/chordsapp/data/local/SongEntity.kt) holds one row per `id` and has no version or vote fields. The DB cannot represent two transcriptions of the same song side-by-side.
2. **Vote sync to DB**: when a UG search returns a fresher vote count for a song already in the DB, [`mergeDbAndUg`](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt) only enriches the in-memory result. Nothing is written back to local Room or remote Supabase, so the next search that hits DB-only mode shows stale votes again.
3. **Auto-ingest fresher version**: if UG has a different transcription with more votes than the cached one, we should ingest it into the DB (as a new version row, picking version-number bookkeeping) and treat *that* as the canonical version going forward.

## What it would take

- Room migration: add `version: Int` (or use UG's `data-tab-id` as part of the key), add `votes: Int`, add `sourceUrl: String`. Allow multiple rows per song slug.
- Replace `SongDao.getSongById(id)` consumers with a "best version for slug" query that mirrors `dedupKey()`.
- Repo write-paths:
  - On DB+UG merge, if UG's votes > stored votes for the matching version, write the new count.
  - If UG returns a *different* version with more votes than any cached version of that song, fetch + insert it.
- Decide what to do with the existing one-version-per-id seed in [`seedSongsIfEmpty`](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt#L65-L70).

## Notes

- The display layer's `dedupKey()` already implements the "single instance per song, highest votes" contract, so the DB-side change is purely about data freshness and the ability to keep more than one version cached. Search UX won't visibly change once B19 ships — it'll just become more accurate over time.
- Skip until the user explicitly asks to start. CLAUDE.md: *do not implement large features unless explicitly requested.*
