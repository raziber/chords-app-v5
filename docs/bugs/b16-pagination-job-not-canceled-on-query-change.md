# B16 — In-flight `loadNextPage` keeps running after the query changes

Status: OPEN · Reported: 2026-04-26 · Last updated: 2026-04-26
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

`loadNextPage()` does its own `viewModelScope.launch { ... }` — independent from the `_query.collectLatest` job that handles new queries. When the user types a new query while a paginate request is in flight, the old request keeps running. We *do* check `if (_uiState.value.query == query)` before merging the result, so we don't append stale results, but:

- We waste the network call.
- `isLoadingMore` may flicker on — off as the stale call resolves while a fresh search is loading.
- On a slow connection, two paginate calls can stack up.

## Reproduction

1. Search a query with multiple pages.
2. Scroll near the bottom to trigger `loadNextPage`.
3. Immediately type a new query.
4. Observe (in network logs) the old paginate request still completing.

## Suspected location

- [HomeViewModel.kt:70-95](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeViewModel.kt#L70-L95)

## Hypotheses

- N/A — verified.

## Fix sketch

- Track the paginate `Job` and cancel it inside `onSearchChanged` when the query value changes.
- Or, route both the initial search and pagination through a single flow (`channelFlow` / `Channel<SearchIntent>`) so that `collectLatest` cancels both consistently.

## Notes

Mostly cosmetic today, but compounds with [B12](b12-generic-error-no-retry.md) — stale errors leaking into the new query state are confusing.

## Resolution

—
