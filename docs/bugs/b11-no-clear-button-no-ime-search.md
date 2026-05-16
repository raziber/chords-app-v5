# B11 — Search field has no clear button and no IME `Search` action

Status: OPEN (clear button fixed; IME Search action still pending) · Reported: 2026-04-26 · Last updated: 2026-05-16
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

The search `OutlinedTextField` has neither a trailing icon to clear the query nor an `imeAction = ImeAction.Search` configuration. To clear the field the user must hold backspace. To dismiss the keyboard there is no obvious way other than a back gesture. There is also no way to "submit" / force a re-run after a flake.

## Reproduction

1. Type a query, watch results, look for a clear (X) button — there is none.
2. Open the keyboard, look for a "Search"/"Done" action key — it's a default newline-style `Done`.

## Suspected location

- [HomeScreen.kt:40-46](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt#L40-L46)

## Hypotheses

- N/A.

## Fix sketch

- Add `trailingIcon = { if (query.isNotEmpty()) IconButton(onClick = { onSearchChanged("") }) { Icon(Icons.Default.Close, ...) } }`.
- `keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search)`, `keyboardActions = KeyboardActions(onSearch = { keyboardController?.hide(); vm.forceSearch() })`.
- Combine with [B06](b06-distinctuntilchanged-blocks-retry.md) — IME Search should be the retry trigger.

## Notes

Pure UX. User explicitly invited UX issues into this list.

## Resolution

- 2026-05-16: Added trailing `Close` icon to clear the query when non-empty in [HomeScreen.kt:40-58](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt#L40-L58). IME `Search` action still TODO.
