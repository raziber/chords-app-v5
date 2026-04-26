# B14 — When UG is slow/failing, user has no signal that UG was even tried

Status: OPEN · Reported: 2026-04-26 · Last updated: 2026-04-26
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

If [B05](b05-loading-spinner-hides-fast-db-hits.md) is fixed (DB rows render fast, UG appended later), the user needs to know UG is still being fetched — otherwise the screen just looks "done" with two DB rows. Today the issue is dual: with B05 the user has no rows at all; once B05 is fixed, the user has DB rows but no signal about UG.

## Reproduction

(Conditional on B05 fix.) Search a query with a few DB hits and a slow UG path; observe that the user can't tell more results are coming.

## Suspected location

- [HomeScreen.kt:48-111](../../app/src/main/java/com/raziber/chordsapp/ui/screen/home/HomeScreen.kt#L48-L111) — single `isLoading` flag, no per-section state.

## Fix sketch

- Surface separate flags: `isLoadingDb`, `isLoadingUg`, `ugError`.
- Render a small "Searching Ultimate Guitar…" footer with a spinner below the DB rows.
- On UG failure, render a quiet inline note ("Couldn't reach Ultimate Guitar — tap to retry") instead of failing the whole search.

## Notes

Pair with B05.

## Resolution

—
