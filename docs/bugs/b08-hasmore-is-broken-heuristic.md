# B08 — `hasMore` is a broken heuristic

Status: OPEN · Reported: 2026-04-26 · Last updated: 2026-04-26
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

`hasMore` is computed as `ugResults.length > 0`. This is wrong in both directions:

- **False negatives.** Page 1 returns 0 UG results (Cloudflare blocked, all filtered as Pro/Official, parser broke). `hasMore = false`, so even if the user is browsing DB results that page 1 truncated to 20, they cannot reach the rest. See [B09](b09-page2-loses-db-overflow.md).
- **False positives.** Page 1 returns 1 UG result; `hasMore = true`. User scrolls; page 2 returns 0 → first time the user knows there's nothing more is when an empty page comes back. We trigger a wasted request and a flicker of the spinner.

## Reproduction

1. Search a query that has DB hits but UG returns 0 — confirm `canLoadMore` is false (related to [B02](b02-pagination-dead-on-small-first-page.md)).
2. Search a query with one UG hit — confirm pagination spins, fetches page 2, finds nothing.

## Suspected location

- [supabase/functions/search-songs/index.ts:91](../../supabase/functions/search-songs/index.ts#L91)
- [supabase/functions/search-songs/index.ts:132](../../supabase/functions/search-songs/index.ts#L132)

## Hypotheses

- N/A — verified.

## Fix sketch

UG doesn't expose a true total. Reasonable alternatives:

- Probe by looking for a "next page" link / pagination metadata in the parsed JSON; surface that as `hasMore`.
- Or: always allow `hasMore: true` until a page returns `[]`, and treat the first empty page as "exhausted" without showing it as a failure.
- Track DB and UG `hasMore` independently so DB overflow (B09) doesn't depend on UG availability.

## Notes

This bug is a force multiplier — fixing it unblocks B02 and lessens the impact of B01/B03.

## Resolution

—
