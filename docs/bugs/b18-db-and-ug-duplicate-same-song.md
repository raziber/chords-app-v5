---
status: FIXED
---

# B18 — Same song appears twice when present in both DB and UG

Status: FIXED · Reported: 2026-04-29 · Last updated: 2026-04-29
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

Searching `love` showed *Love Story* by Taylor Swift at the top (DB hit), then again later in the same list (UG hit). DB↔UG dedup keyed on exact `tab_url` match, but the DB row's `source_url` is usually a different transcription URL than what UG returns today, so the two rows for the same song never matched and both were kept.

## Reproduction

1. Save a popular UG song into the local DB (any path that writes a `source_url`).
2. Open Search, type `love` (or another query that hits both the DB row and a UG transcription of the same song).
3. Expected: one row per song.
4. Actual: two rows — one from DB, one from UG.

## Suspected location

- [SupabaseSongRepository.mergeDbAndUg:154](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt#L154) — `ugByUrl` and `savedUrls` use exact `tab_url` strings.
- Same regex/slug logic already existed inside [`toSearchPage`](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt#L114-L136) but was scoped to UG-only collapse and not reused for the DB+UG merge.

## Resolution

- New `SearchResult.dedupKey()` in [SearchResultDedup.kt](../../app/src/main/java/com/raziber/chordsapp/domain/model/SearchResultDedup.kt) returns `<song-level URL slug>|<type>`. The slug part (`/tab/<artist>/<title>`) is host-agnostic and type-stripped; the trailing `|<type>` keeps a chords version and a ukulele version of the same song as distinct rows (different instruments are different products). Falls back to `id` when the row has no `/tab/...` URL.
- `mergeDbAndUg` now indexes UG by `dedupKey()` and the saved-URL set is also a dedupKey set. When the same song is present in both, the DB row is kept (so user-edited content stays visible) and votes/rating are enriched: `votes = max(db.votes, ug.votes)`, since UG is the live source of truth for vote counts.
- `toSearchPage` now keys its within-page collapse on `dedupKey()` too, so the same logic governs all three dedup boundaries: within UG page, across UG pages ([B17](b17-pagination-duplicates-same-song-id.md)), and across DB+UG.

Tests: [SearchResultDedupTest.kt](../../app/src/test/java/com/raziber/chordsapp/domain/model/SearchResultDedupTest.kt), expanded [SearchResultsMergeTest.kt](../../app/src/test/java/com/raziber/chordsapp/ui/screen/home/SearchResultsMergeTest.kt).

### How to verify the fix

Positive case (DB+UG):
1. Make sure *Love Story* by Taylor Swift (or any other UG song) is in the local DB.
2. Search `love`. Expected: *Love Story* appears exactly once. Vote count should reflect the higher of DB vs UG values.

Positive case (cross-page, the old B17 still works):
1. Search a query that paginates (e.g. `love`).
2. Scroll to trigger pagination.
3. Confirm two transcriptions of the same song *of the same type* never both appear. Different *types* (e.g. *Can't Help Falling In Love* — chords vs ukulele) are an intentional product choice and should remain visible as distinct rows.

Negative case:
- A song only in UG, not in DB → still appears, in its UG-ranked position.
- A song only in DB, no UG hit → still appears, on top, with its stored data.
- Two genuinely different songs that happen to share an artist → both appear (slug includes the title segment).

## Out of scope (tracked as B19)

The user also asked for the DB to:
- Hold multiple versions of the same song (per-version rows).
- Auto-ingest a fresh UG version when its votes exceed the cached one and persist the new vote count to the DB.

That is a Room schema/migration + ingestion change. Tracked in [B19](b19-persist-multiple-versions-and-vote-sync.md).
