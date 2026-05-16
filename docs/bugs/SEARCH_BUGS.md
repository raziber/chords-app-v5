# Search bugs & UX issues

Living index of known problems in the search flow. Update whenever a bug is found, fixed, or invalidated by the user.

Status legend: `OPEN` · `IN-PROGRESS` · `FIXED` · `WONTFIX` (user overrode — bad UX is intentional) · `INVALID` (turned out not to be a bug).

Each entry links to a per-bug file with reproduction, hypotheses, evidence, and what's been ruled out. Keep the per-bug files updated as investigation progresses.

## Files involved

- [HomeViewModel.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeViewModel.kt) — search state machine, debounce, pagination trigger
- [HomeScreen.kt](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt) — search UI, list, near-bottom detection
- [SupabaseSongRepository.kt](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt) — UG HTML prefetch + edge-function call
- [supabase/functions/search-songs/index.ts](../../supabase/functions/search-songs/index.ts) — DB lookup + UG parse + merge

## Bugs

### Reported by user

| ID  | Status | Title |
| --- | ------ | ----- |
| [B01](b01-ug-results-not-appended-after-db.md) | FIXED | UG results don't appear when DB has matches (or appear inconsistently) |
| [B02](b02-pagination-dead-on-small-first-page.md) | FIXED | Pagination never triggers when page 1 returns very few results |
| [B03](b03-common-queries-return-nothing.md) | FIXED | Obvious queries like `how` come back empty |
| [B17](b17-pagination-duplicates-same-song-id.md) | FIXED | Same song appears twice when results span multiple pages |
| [B18](b18-db-and-ug-duplicate-same-song.md) | FIXED | Same song appears twice when present in both DB and UG |
| [B19](b19-persist-multiple-versions-and-vote-sync.md) | OPEN | DB cannot hold multiple versions per song; vote counts are not synced back from UG |
| [B20](b20-get-song-extractjson-dead-after-webview-refactor.md) | FIXED | Tapping any UG search result fails with "Failed to load song" — `get-song` parser still reads dead `data-content=` blob |
| [B21](b21-search-shows-unwanted-types.md) | FIXED | Search shows Video / Drums / Guitar Pro / Power rows — user only wants Chords, Tab, Bass, Ukulele |

### Found by inspection

| ID  | Status | Title |
| --- | ------ | ----- |
| [B04](b04-no-db-vs-ug-section-separator.md) | WONTFIX | DB results and UG results are not visually distinguished |
| [B05](b05-loading-spinner-hides-fast-db-hits.md) | FIXED | Page-1 response waits for slow UG fetch before showing fast DB hits |
| [B06](b06-distinctuntilchanged-blocks-retry.md) | FIXED | Re-typing the same query (or hitting Enter) cannot retry a failed search |
| [B07](b07-postgrest-or-filter-injection.md) | OPEN | User query is injected raw into PostgREST `.or(...)` filter |
| [B08](b08-hasmore-is-broken-heuristic.md) | FIXED | `hasMore = ugResults.length > 0` over-promises and under-promises |
| [B09](b09-page2-loses-db-overflow.md) | OPEN | Page 2+ comes only from UG — DB rows past the page-1 limit are unreachable |
| [B10](b10-dedup-by-tab-url-not-song-id.md) | FIXED | DB↔UG dedup keyed on `tab_url`, so same song with different tab URL duplicates |
| [B11](b11-no-clear-button-no-ime-search.md) | FIXED | Search field has no IME `Search` action (clear button done) |
| [B12](b12-generic-error-no-retry.md) | FIXED | Errors collapse to "Search failed. Try again." with no retry affordance |
| [B14](b14-no-loading-affordance-for-ug-section.md) | FIXED | When UG is slow/failing, user sees only DB results with no hint that UG was tried |
| [B15](b15-pro-official-filtered-may-leave-empty.md) | FIXED | UG `Official`/`Pro` filtering can leave a page with 0 results that still claims `hasMore` |
| [B16](b16-pagination-job-not-canceled-on-query-change.md) | OPEN | In-flight `loadNextPage` keeps running after the query changes |

## How to use this file

1. New bug → add a row above and create `bXX-<slug>.md` from the [template](_TEMPLATE.md).
2. Status changes → update the table here AND the per-bug file's frontmatter line.
3. Fixed → keep the row, change status to `FIXED`, link the commit/PR in the per-bug file.
4. User said "this UX is fine, leave it" → mark `WONTFIX` with the reason.
