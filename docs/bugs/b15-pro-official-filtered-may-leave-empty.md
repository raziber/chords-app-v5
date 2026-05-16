# B15 — UG `Official`/`Pro` filtering can leave a page empty while still claiming `hasMore`

Status: FIXED · Reported: 2026-04-26 · Last updated: 2026-05-17
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

Pro/Official filtering happens *after* the page boundary, so the user can land on a page with very few items, scroll, fetch the next, see another mostly-empty page, repeat. Or land on page 1 with zero rows despite UG having lots of tabs for the artist.

Note: the live path is the on-device WebView fetcher, not the edge function. The edge function's UG path is currently dead code (the client only calls it with `mode: "db"`).

## Reproduction

1. Pick an artist whose UG search page is mostly Pro content (e.g. very popular contemporary artists).
2. Search them.
3. Observe few or zero rows.

## Suspected location

- [SupabaseSongRepository.kt:145-148](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt#L145-L148) — `keepableUgResult` drops Pro/Official.
- [SupabaseSongRepository.kt:119-132](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt#L119-L132) — `toSearchPage` returns `ug.hasMore` from UG metadata regardless of how many rows survived the filter.
- (Stale, kept for reference) [supabase/functions/search-songs/index.ts:42-47](../../supabase/functions/search-songs/index.ts#L42-L47) — same filter on the edge-function side, currently unused.

## Hypotheses

- [ ] H1 — Many user-reported "no results" cases are actually "all UG hits were Pro/Official, all filtered out".

## Not yet checked

- Log raw vs. filtered counts in the edge function. If filter is dropping >80% routinely, treat as confirmation.

## Fix sketch

- Auto-fetch additional UG pages on the client until at least one non-Pro hit exists or N pages are exhausted, then return the merged list.
- Or surface Pro/Official rows as disabled rows with a "Pro on Ultimate Guitar" label, instead of hiding them — at least the user sees that the song exists.

## Notes

Tied to [B01](b01-ug-results-not-appended-after-db.md), [B03](b03-common-queries-return-nothing.md) — could explain a chunk of those reports.

## Resolution

- 2026-05-17: `SupabaseSongRepository.invokeUgSearchSkippingEmpty` now skips forward up to 2 extra UG pages when the current one is empty after Pro/Official filtering. `SearchPage` gained a `pagesConsumed` field so the caller (`HomeViewModel`) advances its cursor by what was actually fetched, not just by 1. Page 1 no longer dead-ends on Pro-heavy queries; deeper pagination self-heals through the same mechanism.
