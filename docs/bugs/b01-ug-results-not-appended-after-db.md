# B01 — UG results don't appear when DB has matches

Status: FIXED · Reported: 2026-04-26 · Last updated: 2026-04-29
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

User-reported: when a search hits the DB, the result list seems to contain only DB rows; UG results either do not appear at all or appear inconsistently. Expected behaviour (per user): DB rows first, then UG rows below, with UG rows that already exist in the DB filtered out.

## Reproduction

1. Search a query the DB has a row for (e.g. a previously-saved song or one of the seeded ones).
2. Observe the result list — only the DB hit(s) seem to be shown.
3. Same query in a browser against UG (`ultimate-guitar.com/search.php?value=<q>`) returns many results.

## Suspected location

- [supabase/functions/search-songs/index.ts:95-132](../../supabase/functions/search-songs/index.ts#L95-L132) — page-1 merge logic. Code path looks correct on paper (DB first, UG appended, dedup by `source_url`), so the issue is likely upstream — UG fetch returning `[]`.
- [SupabaseSongRepository.kt:107-123](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt#L107-L123) — device-side UG prefetch. Failure swallowed and logged at WARN; falls back to edge-function fetch which is known to be Cloudflare-blocked from Supabase datacenter IPs.

## Hypotheses

- [ ] H1 — Device prefetch sometimes fails (slow network, redirect, UA challenge) and the edge-function fallback is blocked by Cloudflare → UG list is empty → user sees only DB rows.
- [ ] H2 — UG returns results but they are all `Official`/`Pro` and get filtered out at [search-songs/index.ts:42-47](../../supabase/functions/search-songs/index.ts#L42-L47) (related: B15).
- [ ] H3 — DB row's `source_url` is empty/null but happens to match the empty-string key when UG `tab_url` is also empty, dropping UG entries (low likelihood — `Boolean` filter at line 128 rejects falsy URLs).
- [ ] H4 — UG returns the same songs the DB already has, just keyed by a different `tab_url` (different version), so the "new UG" filter at line 130 keeps them but the user perceives them as duplicates rather than new (related: B10).

## Checked / ruled out

- Page-1 path does call both DB and UG in parallel with `Promise.all`. So the *intent* is DB+UG.

## Not yet checked

- Add logging in the edge function for `ugResults.length` and `cached.length` per query and inspect on a real device.
- Inspect prefetch HTML response from device — is it the real UG page or a Cloudflare interstitial?
- Try a query that has no DB hits but should hit UG — if UG also empty, this is really B03/H1 (UG fetch broken), not a merge bug.

## Notes

Per user spec: DB results show first, UG results below, dedup UG against DB. This is what the code attempts. The failure mode is almost certainly "UG returns 0", not "merge logic wrong". Triage by separating: log UG count independent of DB count.

Likely overlaps with [B03](b03-common-queries-return-nothing.md), [B05](b05-loading-spinner-hides-fast-db-hits.md), [B14](b14-no-loading-affordance-for-ug-section.md), [B15](b15-pro-official-filtered-may-leave-empty.md).

## Resolution

H1 was the cause. Cloudflare 403'd both the device prefetch (TLS fingerprint, not just headers)
and the edge-function fallback (datacenter IP), so the UG leg always returned `[]` while the
DB leg surfaced any cached rows on its own.

Routed UG through a hidden WebView (commit `a488aa8`) that runs the JS challenge and persists
`cf_clearance`. Search results now come from a JS scrape of the rendered DOM rather than the
old `data-content` regex.

### How to verify the fix

1. Search a query with a known DB match (e.g. `wonderwall`). DB row appears first; UG rows
   append below within a couple of seconds.
2. Search a non-DB query (e.g. `bohemian rhapsody`). UG rows fill the screen without any DB
   rows.
