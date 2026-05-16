---
status: FIXED
---

# B17 — Same song_id appears multiple times across paginated pages

Status: FIXED · Reported: 2026-04-29 · Last updated: 2026-04-29
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

When a search spans multiple UG pages, the same `song_id` (different transcriptions of the same song) can appear on more than one page. The viewmodel was concatenating each page directly onto the existing list, so the user saw the same song twice (once per page) — each row reflecting only the top-voted transcription within its own page, not across pages.

## Reproduction

1. Search for a popular query that paginates (e.g. one that returns more than ~30 results).
2. Scroll to trigger `loadNextPage`.
3. Expected: each song appears once with its highest-voted transcription, regardless of which page it came from.
4. Actual: songs that exist on both pages appear twice — once with the page-1 best transcription, once with the page-2 best transcription.

## Suspected location

- [HomeViewModel.kt:97-99](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeViewModel.kt#L97-L99) — `it.results + result.results` concatenated without dedup.
- [SupabaseSongRepository.toSearchPage()](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt#L114-L136) — already collapses by URL slug *within* a page; no cross-page state.

## Resolution

Added [SearchResultsMerge.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/SearchResultsMerge.kt) `mergePagedResults(existing, incoming)`. `HomeViewModel.loadNextPage` now uses it instead of `+`. Unit tests in [SearchResultsMergeTest.kt](../../app/src/test/java/com/raziber/chordsapp/ui/screen/home/SearchResultsMergeTest.kt).

**Initial keying mistake (now fixed):** the first version keyed on `SearchResult.id`, but `id` is set to UG's `data-tab-id` which is per-transcription, not per-song — so two ukulele transcriptions of the same song would still survive across pages. Re-fixed in the same change as [B18](b18-db-and-ug-duplicate-same-song.md): introduced `SearchResult.dedupKey()` in the domain layer, computed from the song-level URL slug `/tab/<artist>/<title>` (host-agnostic, type-agnostic), and `mergePagedResults` now keys on that.

### How to verify the fix

Positive case (the bug):
1. Run a search that paginates — try `love` or `wonderwall` (queries that fill multiple UG pages).
2. Scroll to the bottom of page 1 to trigger pagination.
3. Confirm no song title/artist pair appears twice. Songs that previously duplicated now appear once with the higher vote count visible.

Negative case (regressions):
- A search that returns a single page should look identical to before — no items removed, order unchanged.
- Loading page 2 should still extend the list with new songs (those that did not appear on page 1).
- DB-only matches (no UG hit) on page 1 should still appear, in the same position, after page 2 loads.

## Follow-ups (not in this fix)

Tracked in [B18](b18-db-and-ug-duplicate-same-song.md) and [B19](b19-persist-multiple-versions-and-vote-sync.md).
