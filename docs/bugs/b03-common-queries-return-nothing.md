# B03 — Obvious queries (e.g. `how`) return zero results

Status: OPEN · Reported: 2026-04-26 · Last updated: 2026-04-26
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

User-reported: queries that should clearly match many songs (e.g. `how`) come back empty.

## Reproduction

1. Type `how` in the search bar.
2. Observe empty state ("No results for ...").
3. Same query on UG website returns many tabs.

## Suspected location

- [SupabaseSongRepository.kt:107-123](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt#L107-L123) — device prefetch.
- [supabase/functions/search-songs/index.ts:36-65](../../supabase/functions/search-songs/index.ts#L36-L65) — UG fetch + dedup + filter pipeline.
- [supabase/functions/search-songs/index.ts:97-101](../../supabase/functions/search-songs/index.ts#L97-L101) — DB ilike query.

## Hypotheses

- [ ] H1 — Device prefetch fails or returns a Cloudflare challenge page; edge-function fallback also blocked → both UG calls yield `[]`. DB has no rows matching `how` (small seed). User sees "no results".
- [ ] H2 — UG returns results but every result is `Official`/`Pro`, all filtered out at line 42-47.
- [ ] H3 — `extractJson` parses a JSON shape that no longer matches `data.store.page.data.results` (UG site format change).
- [ ] H4 — UG returns an HTML page redirecting/expecting JS execution (mobile interstitial); the parsed JSON has `results: []`.

## Checked / ruled out

- Query is URL-encoded before being sent to UG.

## Not yet checked

- Capture the prefetched HTML for `how` from the device and inspect what `extractJson` returns. Is `results` empty, missing, or non-existent?
- Log the count of raw vs. filtered results in the edge function — distinguishes H2 from H1/H3/H4.
- Check if a longer query (`hotel`, `wonder`) also fails or only short queries — would point at a min-length / popularity gate on UG's side.

## Notes

Likely the same root cause as [B01](b01-ug-results-not-appended-after-db.md) (UG returns 0). Worth resolving them together: instrument `searchUG` with structured logs.

## Resolution

—
