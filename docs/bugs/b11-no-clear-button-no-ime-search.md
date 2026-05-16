# B11 — Search field has no IME `Search` action

Status: FIXED · Reported: 2026-04-26 · Last updated: 2026-05-17
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

The clear (X) button has been added. What's still missing: `imeAction = ImeAction.Search` and a matching `keyboardActions = KeyboardActions(onSearch = ...)`. The keyboard still shows a newline-style `Done` key, the user can't dismiss the keyboard with a "Search" gesture, and there's no way to force a re-run after a flake — which ties this to [B06](b06-distinctuntilchanged-blocks-retry.md).

## Reproduction

1. Tap the search field and look at the IME action key — it's `Done`, not `Search`.
2. Type a query that fails, want to retry — there's no gesture that re-submits.

## Suspected location

- [HomeScreen.kt:120-156](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt#L120-L156) — `TextField` has no `keyboardOptions` / `keyboardActions`.

## Hypotheses

- N/A.

## Fix sketch

- `keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search)`, `keyboardActions = KeyboardActions(onSearch = { keyboardController?.hide(); vm.forceSearch() })`.
- Combine with [B06](b06-distinctuntilchanged-blocks-retry.md) — IME Search should be the retry trigger.

## Notes

Pure UX. User explicitly invited UX issues into this list.

## Resolution

- 2026-05-16: Added trailing `Close` icon to clear the query when non-empty.
- 2026-05-17: Added `imeAction = ImeAction.Search` and a matching `keyboardActions.onSearch` in `SearchField` ([HomeScreen.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt)). Pressing the keyboard's Search key now calls `onRetry()` (which bypasses `distinctUntilChanged` — see [B06](b06-distinctuntilchanged-blocks-retry.md)) and hides the keyboard.
