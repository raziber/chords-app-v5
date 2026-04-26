# B07 — User query is injected raw into PostgREST `.or(...)` filter

Status: OPEN · Reported: 2026-04-26 · Last updated: 2026-04-26
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

The edge function builds the DB filter as:

```ts
.or(`title.ilike.%${query}%,artist.ilike.%${query}%`)
```

PostgREST's `or()` argument uses commas, dots, and parentheses as syntax. A query containing `,` `.` `(` `)` `*` will at best break the search and at worst inject extra filter clauses. This is both a correctness bug (queries like `who, what` mis-parse) and a low-severity injection concern (user controls the filter expression).

## Reproduction

1. Search `a,b` — expect rows with `a,b` in title or artist; instead the filter parses as a malformed clause.
2. Search `a)` — observe error or weird results.

## Suspected location

- [supabase/functions/search-songs/index.ts:99](../../supabase/functions/search-songs/index.ts#L99)

## Hypotheses

- N/A — verified by reading the PostgREST docs.

## Fix sketch

- Escape the user input for the `ilike` value: replace `%`, `_`, `,`, `(`, `)`, `*`, `\` with safe equivalents, or use the JS-builder API: `.or([{title: {ilike: ...}}, {artist: {ilike: ...}}])` if the SDK supports it.
- Or call an RPC function with the query as a typed text parameter and let SQL handle the `ILIKE` safely.
- For UX: also collapse runs of whitespace, strip leading/trailing wildcards from the user.

## Notes

Service-role key is used here, so RLS will not save us. This is a real injection vector even if the blast radius is limited to the `songs` table. Worth fixing soon.

## Resolution

—
