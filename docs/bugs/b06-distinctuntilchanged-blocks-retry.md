# B06 — Re-typing the same query cannot retry a failed search

Status: FIXED · Reported: 2026-04-26 · Last updated: 2026-05-17
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

The query flow has `.distinctUntilChanged()`. If a search errors (or returns 0 due to a flaky UG fetch), there is no way to re-run it. Clearing and retyping the same string does nothing because the stream sees the same value. There is also no IME `Search` action and no retry button.

## Reproduction

1. Search a query.
2. Observe error or empty results due to UG flake.
3. Delete + retype identical query — observe nothing happens.

## Suspected location

- [HomeViewModel.kt:42-60](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeViewModel.kt#L42-L60) — debounce + distinctUntilChanged + collectLatest pipeline.

## Hypotheses

- N/A — verified by reading the code.

## Fix sketch

- Add an explicit `retry()` method on the VM that re-emits the current query (e.g. via a `_retryTick: MutableStateFlow<Int>`) and combine with `_query` so the same string can fire a new search.
- Surface as: a "Retry" action on the error banner, and IME `Search` action on the text field.

## Notes

Combine with [B11](b11-no-clear-button-no-ime-search.md) and [B12](b12-generic-error-no-retry.md) — they all need the same retry primitive.

## Resolution

- 2026-05-17: Added a retry channel (`_retryTrigger: MutableSharedFlow<Unit>`) merged with the debounced+deduped query flow in [HomeViewModel.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeViewModel.kt). Calling `onRetry()` re-runs the search with the current query, bypassing `distinctUntilChanged`. Triggered by the IME `Search` action ([B11](b11-no-clear-button-no-ime-search.md)) and the error-state Retry button ([B12](b12-generic-error-no-retry.md)).
