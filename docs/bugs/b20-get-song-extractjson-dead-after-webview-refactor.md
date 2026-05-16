# B20 — Song load fails for every UG result: `get-song` parser still reads the dead `data-content=` blob

Status: FIXED · Reported: 2026-05-16 · Last updated: 2026-05-16
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

Tapping any Ultimate Guitar search result shows "Failed to load song". DB-only results work. The `get-song` edge function returns `422 { "error": "Could not extract page data" }` because its parser scrapes a `data-content="..."` JSON blob that UG no longer ships in static HTML.

## Reproduction

1. Open the app, search for any song (e.g. `Michelle`).
2. Tap a UG-only row (one that wasn't cached in the DB).
3. Expected: the song screen renders with chords/lyrics.
4. Actual: "Failed to load song" toast; `E/SongViewModel: loadSong failed: UnauthorizedRestException: {"error":"Could not extract page data"}` in logcat.

## Suspected location (now confirmed)

- [supabase/functions/_shared/ug.ts:112-114](../../supabase/functions/_shared/ug.ts#L112-L114) — `extractJson` matched `data-content="..."` which UG removed.
- [supabase/functions/get-song/index.ts:121-126](../../supabase/functions/get-song/index.ts#L121-L126) (pre-fix) — called `extractJson` on either the app-supplied HTML or a server-side fetch.

## Root cause

Commit `a488aa8` ("Fix UG search: route through hidden WebView, scrape rendered DOM") explicitly documented that UG dropped the `data-content=` JSON store. It updated the **search** path to DOM-scrape via WebView but never updated `get-song`. The song path kept calling the dead regex. Every UG-side fetch failed; only cached DB rows survived.

A diagnostic probe on the rendered HTML of a tab page confirmed:
- `data-content=` — not found
- `__NEXT_DATA__` — not found
- `window.UGAPP` — present (at index 34090, in inline JS source)
- `tab_view` / `wiki_tab` — present in inline JS referencing `window.UGAPP.store.page.data.tab_view.wiki_tab.content`

So the data exists at runtime in `window.UGAPP.store.page.data` but is populated by hydration JS, not embedded in the HTML. A server-side regex cannot reach it.

## Resolution

Mirrored the fix that `a488aa8` applied to search: the WebView extracts the structured data and the edge function consumes pre-parsed JSON instead of HTML.

- `UgWebViewFetcher.fetchTabPageData(url)` polls `JSON.stringify(window.UGAPP?.store?.page?.data)` until populated (or 6 s after the page loads), returns the JSON string.
- `SupabaseSongRepository.getTabSong` sends `page_data` to the edge function instead of `html`. Old `fetchUGHtml` removed.
- `get-song/index.ts` accepts `page_data` (required when no cache hit), `JSON.parse`s it, and feeds the existing parser code below the entry point. The dead `extractJson` / `UG_HEADERS` server-side fetch path is removed.

### How to verify the fix

Positive case:
1. Open the app, search `Michelle` (or any common UG query).
2. Tap one of the UG-only rows (e.g. "Michelle (ver 6)" by The Beatles).
3. Expected: song screen renders with chords, lyrics, and metadata. Logcat shows no `SongViewModel` errors and no `Could not extract page data`.

Negative case (cached DB path still works):
1. Tap a song that was previously loaded (cached in `songs` table).
2. Expected: renders instantly. Logcat shows `source: cache` was used (no WebView fetch).

If the WebView never sees `window.UGAPP.store.page.data` populated within 6 s, logcat will show `fetchTabPageData: window.UGAPP.store.page.data never populated for <url>` and the song screen will still show "Failed to load song" — that's the next thing to investigate if it ever recurs.
