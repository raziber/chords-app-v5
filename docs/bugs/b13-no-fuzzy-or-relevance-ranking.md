# B13 — DB search has no fuzzy match and no relevance ranking

Status: OPEN · Reported: 2026-04-26 · Last updated: 2026-04-26
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

DB search is `title.ilike.%q%, artist.ilike.%q%` ordered alphabetically by title. Effects:

- Typo-prone: `wonderwal`, `wonderwall ` (trailing space gets trimmed by VM but anything internal kills the match), `oasis wonder` (multiple words) all miss.
- No ranking: an exact-title match for `Yellow` ranks the same as a song whose artist name is `Mellow Yellow`, ordered alphabetically rather than by relevance.
- UG results below are sorted however UG ranks them; merged together this looks arbitrary.

## Reproduction

1. Search `wnoderwall` — no DB hits even if Wonderwall is saved.
2. Search `oasis wonderwall` — no DB hits because no row has the literal substring.

## Suspected location

- [supabase/functions/search-songs/index.ts:97-101](../../supabase/functions/search-songs/index.ts#L97-L101)

## Hypotheses

- N/A.

## Fix sketch

- Add a Postgres `tsvector` column over `title || ' ' || artist`, full-text-search with `plainto_tsquery`. Order by `ts_rank` desc.
- Cheap interim: split the query on whitespace and AND each token across `title || ' ' || artist`.
- For typos: `pg_trgm` similarity, or a simple `levenshtein` cutoff.

## Notes

Low priority while the DB has only a handful of rows; becomes meaningful once seeded songs grow.

## Resolution

—
