# B12 — Errors collapse to "Search failed. Try again." with no retry affordance

Status: FIXED (retry button) · Reported: 2026-04-26 · Last updated: 2026-05-17
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

Any exception in the search flow produces the same generic string. There is no retry button and no way to differentiate "no network" from "UG blocked" from "edge function 500". The error replaces the result list, so the user can't even see the previous results while we recover.

## Reproduction

1. Turn off networking; search anything.
2. Observe `Search failed. Try again.` message replacing all content.
3. Re-enable networking; observe nothing happens until the user types again — and even then is blocked by [B06](b06-distinctuntilchanged-blocks-retry.md) for the same query.

## Suspected location

- [HomeViewModel.kt:57-58](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeViewModel.kt#L57-L58)
- [HomeScreen.kt:56-61](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt#L56-L61)

## Hypotheses

- N/A.

## Fix sketch

- Differentiate at least: network-out, server-5xx, parser-mismatch.
- Show error as a non-blocking banner above existing results rather than replacing them.
- Add a `Retry` button on the error banner that calls a new `vm.retry()` (see [B06](b06-distinctuntilchanged-blocks-retry.md)).

## Notes

Low priority compared to the search-correctness bugs (B01/B02/B03), but high leverage for trust once those are fixed.

## Resolution

- 2026-05-17: Error state now renders as a Warning icon + message + "Retry" button (`ErrorState` in [HomeScreen.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt)) wired to `HomeViewModel.onRetry()`. The "differentiate error kinds" and "non-blocking banner over results" parts of the fix sketch are not done — the failure-mode taxonomy is out of scope here and the user can always tap Retry from the full-screen error. Open a follow-up if those become visible problems.
