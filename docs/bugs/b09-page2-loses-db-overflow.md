# B09 — Page 2+ comes only from UG, so DB rows past the page-1 limit are unreachable

Status: OPEN · Reported: 2026-04-26 · Last updated: 2026-04-26
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

Page 1 of the edge function does DB+UG. Page 2+ only does UG (`if (page > 1) { ... return ugResults }`). The DB query is `.limit(20)`. If the DB has 25 rows matching the query, only the first 20 ever appear and the remainder cannot be reached even by paginating.

## Reproduction

1. Seed DB so that >20 rows match a query.
2. Search that query.
3. Observe that no amount of scrolling reveals rows 21+.

## Suspected location

- [supabase/functions/search-songs/index.ts:89-103](../../supabase/functions/search-songs/index.ts#L89-L103)

## Hypotheses

- N/A — verified.

## Fix sketch

- Paginate DB independently: `range((page-1)*N, page*N - 1)`. Append DB rows for page N before UG rows for page N (or interleave by relevance).
- Track DB and UG cursors separately on the client and consume them in order.
- Cheaper short-term: bump the DB limit to something like 200 and accept the over-fetch on page 1.

## Notes

Currently low-impact because the DB only has the seeded handful of rows, but it'll bite as the saved-songs collection grows.

## Resolution

—
