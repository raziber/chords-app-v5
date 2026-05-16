# B21 — Search shows Video / Drums / Guitar Pro / Power rows the user doesn't want

Status: FIXED · Reported: 2026-05-17 · Last updated: 2026-05-17
Index: [SEARCH_BUGS.md](SEARCH_BUGS.md)

## Summary

UG search returns transcription types the user has no use for in this app
(Video, Drums, Guitar Pro, Power). Only Chords, Tab, Bass, and Ukulele are
playable in the way this app is meant to support, so the others just add noise
to the results list.

## Reproduction

1. Search for a popular song with many transcription types (e.g. `wonderwall`).
2. Observe rows tagged Video / Drums / Guitar Pro alongside Chords/Tab/Ukulele.
3. Expected: only Chords, Tab, Bass, Ukulele rows.
4. Actual: all of UG's types showed (except Pro/Official, which were already
   filtered).

## Suspected location

- [SupabaseSongRepository.kt:172-175](../../app/src/main/java/com/raziber/chordsapp/data/repository/SupabaseSongRepository.kt#L172-L175) —
  `keepableUgResult` only blocked Pro/Official.

## Resolution

- 2026-05-17: Switched `keepableUgResult` from a Pro/Official blocklist to an
  allowlist (`Chords`, `Tab`, `Bass`, `Ukulele`) via `isAllowedSearchType`. The
  allowlist lives at file scope so it's directly unit-testable; the URL-based
  Pro check is preserved as defense in depth in case a Pro row leaks through
  with an unexpected type label.

### How to verify the fix

- Positive: search `wonderwall`. The dropdown for each grouped song should only
  contain Chords / Tab / Ukulele variants — no Video row, no Guitar Pro row.
- Positive: search `enter sandman`. No Drums row should appear even though UG
  surfaces one. Bass should still show.
- Negative: searches that returned Chords/Tab/Ukulele/Bass before still return
  them. Saved-in-DB rows (always typed "Chords") still appear.
- Pagination still self-heals on Pro-heavy queries ([B15](b15-pro-official-filtered-may-leave-empty.md))
  because the allowlist drops Pro just like the old blocklist did.
