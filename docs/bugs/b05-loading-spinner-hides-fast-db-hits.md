# B05 — Page-1 response waits for slow UG fetch before showing fast DB hits

Status: OPEN · Reported: 2026-04-26 · Last updated: 2026-04-26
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

—
