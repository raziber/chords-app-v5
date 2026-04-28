# B08 — `hasMore` is a broken heuristic

Status: FIXED · Reported: 2026-04-26 · Last updated: 2026-04-26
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

Drive `hasMore` off UG's pagination metadata (`store.page.data.pagination.current` vs `total`)
when present. Combine across the title and artist legs — there are more pages if either leg
reports more. Fall back to the old "got any unfiltered results" heuristic only when neither leg
exposes pagination (Cloudflare block, parser miss); the false-positive of one wasted request at
the end is bounded.

Eliminates the false-positive case (page 1 returns 1 UG result → page 2 wasted) and reduces the
false-negative case to genuine UG outages where there's no metadata to read either way. DB
overflow remains tracked under [B09](b09-page2-loses-db-overflow.md).

Changed: [supabase/functions/search-songs/index.ts](../../supabase/functions/search-songs/index.ts) — `fetchUGResults` now returns `{ results, hasMore }`; `searchUG` aggregates the legs; the handler surfaces UG's pagination signal.

### How to verify the fix

1. **False-positive case (was: page 1 returns 1 UG result → spinner triggers a wasted page 2 fetch).**
   - Search a query whose UG response has only 1 page total (typically a long, unique-ish query: e.g. `wonderwall acoustic` or any obscure artist name).
   - Scroll to the bottom — the loading spinner under the list should NOT appear.
   - Watch the network: no second call to the `search-songs` edge function should fire.
2. **Healthy multi-page case (regression check).**
   - Search a popular query (e.g. `love`).
   - Scroll to the bottom — the spinner appears, more rows load.
   - Repeat scroll-to-bottom and confirm pages keep coming until UG runs out, at which point the spinner stops appearing.
3. **Cloudflare-block fallback (regression check).**
   - Force the device prefetch to fail (airplane mode → toggle wifi back on quickly so the UG HTML fetch fails but Supabase is reachable; or temporarily change the UG URL in `SupabaseSongRepository.fetchUGHtml` to a bogus host).
   - Search anything. Pagination should still attempt one more fetch (`hasMore` falls back to `results.length > 0`) instead of being permanently disabled.
4. **Edge-function smoke test (optional, faster than running the app).**
   - `curl -s -X POST <SUPABASE_URL>/functions/v1/search-songs -H 'Authorization: Bearer <ANON>' -d '{"query":"wonderwall","page":1}' | jq '.hasMore, (.results|length)'`
   - With UG reachable, `hasMore` should be a boolean and reflect UG's `pagination.current < pagination.total`, not just `results.length > 0`.
