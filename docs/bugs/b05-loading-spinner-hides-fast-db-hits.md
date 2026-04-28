# B05 — Page-1 response waits for slow UG fetch before showing fast DB hits

Status: FIXED · Reported: 2026-04-26 · Last updated: 2026-04-26
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

The page-1 path uses `Promise.all([dbQuery, searchUG(...)])` and only returns once *both* finish. The DB lookup is fast (Supabase, indexed) but the UG fetch can take seconds (device HTML fetch + edge function parse) or fail entirely. The user stares at a spinner during the slow leg even though DB rows are already available.

## Reproduction

1. On a slow network, search a query that has DB hits.
2. Observe blank list + spinner for the full duration of the UG fetch.
3. When UG finally completes (or times out), DB rows appear together with UG rows.

## Suspected location

- [supabase/functions/search-songs/index.ts:95-103](../../supabase/functions/search-songs/index.ts#L95-L103) — `Promise.all` blocks the response on the slow leg.
- [HomeViewModel.kt:54-56](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeViewModel.kt#L54-L56) — VM treats search as a single shot.

## Hypotheses

- N/A — this is structural, not a defect.

## Fix sketch

Two reasonable approaches:

1. **Two-stage on the client.** Have the repository emit a `Flow<SearchPage>`: first emission from DB (local Room or Supabase), second emission with merged DB+UG. UI shows DB rows immediately, then appends UG rows when ready.
2. **Two endpoints.** Split into `search-db` and `search-ug` edge functions; client calls both, renders DB rows on first, appends UG on second.

(1) is closer to the existing architecture and avoids a new function. The edge function would still hit the DB for cross-device users; (1) requires keeping a Room mirror in sync, which `seedSongsIfEmpty` already does.

## Notes

Aligned with user's stated intent: "first you show the results from the DB and under that you show the results from the API".

Will also expose [B14](b14-no-loading-affordance-for-ug-section.md) — once DB rows render fast, the user needs a "loading more from UG" affordance below.

## Resolution

Took approach (1) from the fix sketch.

- Edge function ([supabase/functions/search-songs/index.ts](../../supabase/functions/search-songs/index.ts)) gained a `mode` param (`db` | `ug` | `both`, defaults to `both` for backwards compat). `mode=db` returns just the DB rows; `mode=ug` returns just the UG rows; `both` keeps the old merged behavior.
- `SongRepository.searchSongs` now returns `Flow<SearchPage>` ([SongRepository.kt](../../app/src/main/java/com/raziber/chordsapp/domain/repository/SongRepository.kt)). On page 1 the repository fires the DB and UG calls in parallel, emits DB rows as soon as they arrive, then re-emits a merged page (with DB votes/rating enriched from UG and UG dups removed by `tab_url`) when UG returns. UG failures are caught — the DB-only emission stands.
- [HomeViewModel.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeViewModel.kt) collects the flow. The spinner clears on the first non-empty emission, or unconditionally on the final emission.

Commits: `680a79c` (edge function), `b6bc116` (Kotlin).

Note: B14 ("loading more from UG" affordance below the DB rows) is now visible — when the DB returns rows fast and UG is still pending, the user sees DB results with no indication more are coming.

### How to verify the fix

1. **DB hit shows before UG.**
   - Pick a query with a known DB row (e.g. one of the seeded songs — `wonderwall`, `everlong`).
   - Throttle the network or use a slow connection so the UG fetch takes a couple of seconds.
   - Type the query. The DB row should render within a few hundred ms — *before* UG returns.
   - The spinner should clear once the DB row appears, not wait for the UG leg.
   - A moment later, additional UG rows should append below the DB row(s).
2. **UG-only query (regression check).**
   - Pick a query the DB does not have (e.g. an obscure song).
   - Type it. The list should populate normally once UG returns.
   - The spinner should stay until the final emission for that query (no DB rows means the first emission is empty and the VM should not clear the spinner on it).
3. **UG failure tolerance.**
   - Force the device prefetch to fail (airplane mode after typing, or temporarily break the UG URL in `SupabaseSongRepository.fetchUGHtml`).
   - Search a query with DB rows. DB rows should still appear; the search should not error out.
   - The error banner should not replace the DB results.
4. **No stale results across query changes.**
   - Type a query, wait for partial results, then quickly type a different query.
   - Confirm the first query's results don't leak into the second's list (the VM's `collectLatest` should cancel the older flow).
5. **Edge-function smoke test for the new modes.**
   - `mode=db`: `curl -s -X POST <SUPABASE_URL>/functions/v1/search-songs -H 'Authorization: Bearer <ANON>' -d '{"query":"wonderwall","mode":"db"}' | jq` — should return only DB rows, no UG fetch latency.
   - `mode=ug`: same but `"mode":"ug"` — should return only UG rows.
   - `mode=both` (default): merged response, same shape as before.
