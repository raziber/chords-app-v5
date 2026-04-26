# B15 — UG `Official`/`Pro` filtering can leave a page empty while still claiming `hasMore`

Status: OPEN · Reported: 2026-04-26 · Last updated: 2026-04-26
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

`searchUG` filters out `type === "Official" | "Pro"` and any URL under `/pro`. For some queries (especially popular artists that UG monetises hard) this can remove most or all of a page. Combined with [B08](b08-hasmore-is-broken-heuristic.md), the user can see a page with very few items, scroll, fetch the next, see another mostly-empty page, repeat. Or, on page 1, see literally zero UG results despite UG having lots of tabs for the artist.

## Reproduction

1. Pick an artist whose UG search page is mostly Pro content (e.g. very popular contemporary artists).
2. Search them.
3. Observe few or zero rows.

## Suspected location

- [supabase/functions/search-songs/index.ts:42-47](../../supabase/functions/search-songs/index.ts#L42-L47)

## Hypotheses

- [ ] H1 — Many user-reported "no results" cases are actually "all UG hits were Pro/Official, all filtered out".

## Not yet checked

- Log raw vs. filtered counts in the edge function. If filter is dropping >80% routinely, treat as confirmation.

## Fix sketch

- Auto-fetch additional UG pages until at least one non-Pro hit exists or N pages are exhausted, then return the merged list.
- Or surface Pro/Official rows as disabled rows with a "Pro on Ultimate Guitar" label, instead of hiding them — at least the user sees that the song exists.

## Notes

Tied to [B01](b01-ug-results-not-appended-after-db.md), [B03](b03-common-queries-return-nothing.md) — could explain a chunk of those reports.

## Resolution

—
