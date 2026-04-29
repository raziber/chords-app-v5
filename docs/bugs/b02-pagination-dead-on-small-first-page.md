# B02 — Pagination never triggers when page 1 returns very few results

Status: FIXED · Reported: 2026-04-26 · Last updated: 2026-04-29
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

User-reported: when the first page comes back with only one or two rows, scrolling never loads more — pagination feels dead. Expected: even on a tiny first page, the user should be able to fetch additional pages (or be told there are no more).

## Reproduction

1. Search a query that returns 1–2 rows on page 1.
2. Scroll, swipe, fling — observe nothing else loads.
3. Search a query that returns ~20 rows — observe pagination works fine.

## Suspected location

- [HomeScreen.kt:71-80](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt#L71-L80) — `nearBottom` derivedStateOf and the `LaunchedEffect` that calls `onLoadMore`.
- [supabase/functions/search-songs/index.ts:91, 132](../../supabase/functions/search-songs/index.ts#L91) — `hasMore` heuristic that drives `canLoadMore` (related: [B08](b08-hasmore-is-broken-heuristic.md)).

## Hypotheses

- [ ] H1 — On a small page, `hasMore` from the edge function comes back `false` (UG returned 0 because Cloudflare-blocked, or filtered to 0), so `canLoadMore = false` and `onLoadMore` is never invoked. *Most likely cause.*
- [ ] H2 — `nearBottom` becomes `true` on first composition (because total items < 3) and fires `onLoadMore` once, but the next change requires the value to flip — and with such a short list it never flips back to `false`, so subsequent triggers are missed. (Less likely; only matters if the first call somehow no-ops.)
- [ ] H3 — `LaunchedEffect(nearBottom.value)` keys on the boolean only. If it stays `true`, the effect doesn't re-run when new pages append. Combined with H1 this would mask any later `canLoadMore` flip-back.

## Checked / ruled out

- The threshold `lastVisible >= totalItemsCount - 3` is correct for small lists — with 1 item it evaluates to `0 >= -2` = true, which should trigger.

## Not yet checked

- Log `state.canLoadMore` and `nearBottom.value` to confirm whether `canLoadMore` is `false` (H1) or the trigger fires but the next call no-ops (H2/H3).
- Test the edge case where UG returns >0 results but DB returns 1–2: does pagination then work? If yes → confirms H1.

## Not yet checked — fix sketch

- Drive `canLoadMore` off something more honest: e.g. always allow load-more until UG returns an empty page, or expose a separate "UG exhausted" flag.
- Make the `LaunchedEffect` key on `nearBottom.value && state.canLoadMore && !state.isLoadingMore` so it re-fires correctly.

## Notes

Strongly related to [B08](b08-hasmore-is-broken-heuristic.md) — the pagination trigger is only as good as the `hasMore` signal it depends on.

## Resolution

H1 confirmed once UG started returning real results again (see B01/B03). The remaining
"pagination feels dead on a tiny page" symptom is gone because [HomeScreen.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt)
now triggers `onLoadMore` when the list isn't yet scrollable (auto-fill) in addition to the
near-bottom check, and `hasMore` is no longer a "got any results" heuristic ([B08](b08-hasmore-is-broken-heuristic.md)).
Commit `a488aa8`.

### How to verify the fix

1. Search a query whose page 1 returns a handful of rows. The list keeps fetching pages until
   the viewport is full or UG runs out — you should not be stuck staring at 2 rows.
2. Scroll down once the list IS scrollable; pagination still fires near the bottom (3 items
   before the end).
