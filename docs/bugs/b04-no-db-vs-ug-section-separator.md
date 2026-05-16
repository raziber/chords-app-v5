# B04 — DB results and UG results are not visually distinguished

Status: WONTFIX · Reported: 2026-04-26 · Last updated: 2026-05-17
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

DB results and UG results are concatenated into a single `LazyColumn` with no separator, label, or icon to indicate which is "already in the app" vs. "fetched from UG". Users can't tell whether tapping a row will load instantly or require a UG fetch.

## Reproduction

1. Search a query that has both DB and UG matches.
2. Observe that all rows look identical.

## Suspected location

- [HomeScreen.kt:82-98](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt#L82-L98) — single `items(state.results)` block, no section grouping.
- The data model also doesn't carry a `source` field — [SearchResult.kt](../../app/src/main/java/com/raziber/chordsapp/domain/model/SearchResult.kt) — so the UI can't distinguish even if it wanted to.

## Hypotheses

- N/A (UX gap, not a defect).

## Checked / ruled out

- Edge function does return DB rows with `type: "Chords"` and a non-null `content_version`, while fresh UG rows have `content_version: null`. So the UI *could* distinguish on `contentVersion != null`, but doesn't.

## Not yet checked

- Confirm with user whether they want a header row ("Saved" / "Ultimate Guitar"), a per-row badge, or both.

## Fix sketch

- Add `source: "db" | "ug"` to `SearchResult` (or compute from `contentVersion != null`).
- Render two sections with sticky headers, or a small label/icon on each row.

## Notes

Tied to user's description of the desired behaviour: "first you show the results from the DB and **under that** you show the results from the API". The current code does order them DB-then-UG; only the visual cue is missing.

## Resolution

- 2026-05-17: WONTFIX. The home screen design landed on uniform song-row cards with a "versions" chip ([HomeScreen.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt), [SearchResultGroup.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/SearchResultGroup.kt)) — one row per song regardless of source. Surfacing "saved locally vs. fetched from UG" no longer matches the product direction; the user shouldn't have to think about where a row came from. Tap behavior is the same either way (DB rows shortcut the network, UG rows fetch — but that's a load-time difference, not a UX one).
