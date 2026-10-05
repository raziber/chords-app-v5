# Completed Work

## 2026-10-03 — F24.2 and F25 — Similar Songs and Discovery Preference

Implemented:
- Song pages show separate More from this artist and Similar songs sections. Similar songs discovers other artists through curated catalog collections, shared playlists, and listening history, with light musical/popularity signals.
- Settings now includes a Familiar-to-Discovery slider that changes recommendation ordering and syncs with account preferences.

Verification:
- Recommendation ranking and preference persistence tests pass; backend validation and frontend tests/build pass.
- Development preview v0.33.0 deployed on 2026-10-05 after updating `chords-app-dev`; the live frontend bundle matches the build and uses the dev API. The owner approved persisted preferences and list controls; playlist permissions were accepted.

Commit:
- `7a44dc1`

## 2026-10-03 — F28 — Ukulele Chords and Shapes

Implemented:
- Ukulele song metadata selects ukulele chord shapes and standard, D, or baritone tuning notes; four-string diagrams render correctly.

Verification:
- All 174 frontend tests pass; production build passes, including instrument, tuning, shape rendering, and API coverage.
- Included in the verified v0.33.0 development preview deployment on 2026-10-05.

Commit:
- `81b346f`

## 2026-10-03 — F21 — Playlist Editing Permissions

Implemented:
- Playlist owners can configure editing separately from visibility, including owner-only, selected accounts, link holders, and anyone with access.

Verification:
- Backend playlist-sharing tests pass for the visibility/edit permission combinations; frontend controls follow the API's `can_edit` result.

Commit:
- `9912ca0`, `6bddc98`

## 2026-10-03 — Q1 — Shared Song List Behavior Across Screens

Implemented:
- Song-page artist recommendations now expose the shared sort and filter controls, consistent with search, playlists, and artist pages.

Verification:
- Frontend test suite and production build passed; navigation and list behavior are covered by existing focused tests.
- Included in the verified v0.33.0 development preview deployment on 2026-10-05.

Commit:
- `304ea3a`

This file records product requirements that were completed and removed from `docs/BACKLOG.md`.

It exists so the backlog contains only pending work while completed product history remains easy to inspect.

This is **not** technical documentation.

Technical behavior belongs in the source code and its docstrings.

---

## Rules

When a backlog requirement is fully implemented and verified:

1. remove the full requirement from `docs/BACKLOG.md`
2. add an entry here
3. keep the original designator
4. never reuse that designator

Add newest completed work first.

## 2026-10-03 — B2 — Restore Screen State When Navigating Back

Implemented:
- Search, library, and artist lists stay mounted while opening nested screens, preserving their loaded songs, controls, and selections. Browser Back and Forward restore each visited screen’s scroll position and can return from one song to another.
- The home curated playlist grid stays mounted while a playlist is open, so returning can restore the scroll position before any refresh completes.

Verification:
- Frontend production builds passed through v0.31.1. The owner accepted the updated development preview after the curated Back scroll follow-up.

Commit:
- `a412d86`, `015bba2`

## 2026-10-03 — F27 — Load All Songs in “More from This Artist”

Implemented:
- The song page shows all loaded songs from the artist and requests subsequent pages as the reader scrolls, with a loading indicator. The three-song limit and “See all” action were removed.

Verification:
- Frontend production build passed and the owner approved the expanded artist list in the development preview.

Commit:
- `a412d86`

## 2026-09-30 — F20 — Playlist Visibility

Implemented:
- Private, public, and link visibility already existed; visibility now determines viewing independently from editor permissions.

Verification:
- Backend tests: 70 passed; `npm run check` passed.
- Development preview not deployed from this worktree.

Commit:
- `9912ca0`

## 2026-09-30 — F22 — Share Playlist

Original request:
- Allow sharing a URL pointing to the exact playlist.
- Access remains subject to the playlist's permissions.

Implemented:
- Playlist sharing produces a URL with the playlist's share identifier; resolving it loads the exact playlist and checks its current viewing permissions.

Verification:
- Frontend tests: 153 passed; production build passed.
- Backend tests: 69 passed; handler syntax check passed.
- Regression coverage verifies encoded share URLs, exact playlist resolution, non-editor viewing, mismatched-token denial, and access revocation after visibility changes.

Commit:
- `12b68eb`

## 2026-09-30 — F5 — Personal Song Editing

Original request:
- Let each user make and use a private song version while keeping the original available and allowing correction proposals.

Implemented:
- Users can save private song versions, switch to the original, restore it, and submit a version to the pending correction queue.
- Demo edits stay in browser storage; signed-in edits and correction ownership use validated account identity.

Verification:
- Frontend: 155 tests and production build passed.
- Backend: 71 tests, syntax check, and SAM lint passed.
- Development preview deployment deferred for coordinated sequencing.

Commit:
- `a3de986`


## 2026-09-30 — Q5 — Permission Changes Must Be Handled Gracefully

Original request:
- If playlist permissions change while another user has the playlist open, unauthorized actions should fail cleanly, the UI should eventually reflect the new permissions, and existing state should not corrupt or break the playlist view.

Implemented:
- Open shared playlists refresh their permission state every 30 seconds and stop displaying stale content after access is revoked.

Verification:
- Frontend tests: 147 passed; production build passed.
- Development preview deployment completed successfully.

Commit:
- `3403981`

Keep entries concise.

## 2026-09-30 — F23 — Save Shared Playlist to Library

Implemented:
- Added authenticated save and remove actions that store references to accessible shared playlists. Library reads resolve current source metadata and songs, so source edits remain visible; revoked links remain removable.

Verification:
- Backend: 73 tests passed, `npm run check`, and `sam validate --lint` passed.
- Frontend: 153 tests passed and production build passed.

Commit:
- `d5136de`

## 2026-09-30 — AF5 — Alternate Reference Tuning

Implemented:
- Added an A4 reference frequency control to the browser tuner, with a 400–480 Hz range, a 440 Hz default, and a saved per-browser preference. Changing it updates note and cents readings immediately.

Verification:
- Frontend tests: 146 passed; production build succeeded.
- Published to the development preview. The deployment commit is `2462e8b`.
- The preview initially served a cached app shell, then updated to the new bundle.

Commit:
- `3afdf9c`

## 2026-09-30 — AF4 — Capo Suggestions

Original request:
- Optionally suggest useful capo positions after transposition.

Implemented:
- After transposition, the reader offers a button to keep the song's original chord shapes and move the capo by the same number of semitones. The target key stays visible, and the button switches back to transposed chord names.

Verification:
- Focused reader tests: 13 passed; full frontend suite: 149 passed; production build succeeded.
- Published to the development preview (`a5cad85`).

Commit:
- `e3d458a`

Do not duplicate detailed implementation information that is already clear from the code.

---

## Entry Format

```md
## YYYY-MM-DD — F12 — Requirement Title

Original request:
- Copy the complete requirement from the backlog, preserving its wording and acceptance details.

Implemented:
- Concise description of the user-visible result.

Verification:
- Important automated tests/checks.
- Development-preview verification where applicable.

Commit:
- `<commit hash>`
```

For a bug:

```md
## YYYY-MM-DD — B2 — Logged-In User Asked to Log In Again

Implemented:
- Existing authenticated sessions are now preserved correctly and no longer trigger unnecessary login prompts.

Verification:
- Added authentication-state regression coverage.
- Frontend tests and build passed.
- Verified behavior in the development preview.

Commit:
- `<commit hash>`
```

---

## What Belongs Here

Include:

* original backlog designator
* original requirement title
* complete original feature request
* short user-visible description
* meaningful verification performed
* final commit hash when available

Do not include:

* long architectural explanations
* file-by-file implementation details
* debugging history
* discarded approaches
* large code snippets
* source-code documentation

Git already contains implementation history.

---

<!-- Add completed items below this line, newest first. -->

## 2026-10-02 — B3 — Wrap Long Chorded Song Lines

Original request:
- Song content must not create horizontal page scrolling on narrow screens. Wrap long lines while keeping each chord positioned above its corresponding lyric character, including when a line wraps across multiple visual rows.

Implemented:
- Paired chord and lyric lines now split into width-based visual rows while retaining chord positions, including RTL rows.

Verification:
- Added focused LTR and RTL wrapping tests; all frontend tests and the production build passed.
- Published version 0.30.2 to the development preview and confirmed the fresh page references the new bundle. A browser binary was unavailable for live narrow-screen visual review.

Commit:
- `4850e85`

## 2026-10-02 — B4 — Keep Chord Shape Navigation Available

Original request:
- Chord diagrams should show previous and next controls for available positions of the same chord, including when a song supplies one embedded shape.

Implemented:
- The diagram shows position controls and combines a song's embedded fingering with distinct catalog positions. Controls become active when another position is available.

Verification:
- Reader coverage checks previous/next controls and the current shape number. Frontend builds passed through v0.31.1.

Commit:
- `2b651ff`, `7cedbf3`

## 2026-10-02 — B1 — Keep Repeated Plays in History

Original request:
- Every successful song open, including from Recently played and browser Back/Forward, should create a new play event. Repeated plays remain separate history entries.

Implemented:
- Recorded every successful open as a separate history event, including a song reopened from Settings. Duplicate rows keep distinct render keys.

Verification:
- History coverage checks repeated entries. Frontend builds passed through v0.31.1.

Commit:
- `2b651ff`, `7cedbf3`

## 2026-10-02 — F26 — Shared Song List Controls

Original request:
- Provide the same sort and filter controls wherever the app displays a list of songs, including artist pages and playlists/search results. Keep the controls reusable as part of the shared song-list experience so lists behave consistently.

Implemented:
- Reused song-list sorting and metadata filters across search results, curated playlists, artist pages, and library playlists.

Verification:
- Shared control tests pass; confirmed all four screens render the shared controls for their song collections.

Commit:
- `7b9b5ba`

## 2026-09-30 — F27 — Save / Follow Artist

Original request:
- Allow an artist to be saved to the user's library.
- Purpose: quick access to artists the user cares about; show saved artists in the library; optionally use this as a recommendation signal.
- This does not imply notifications or social-network-style following.

Implemented:
- Artist pages can save or remove artists. Saved artists appear in the library and can be opened from there.
- Demo saves remain browser-local; signed-in saves use the authenticated user's existing library partition.

Verification:
- Frontend tests (154) and production build passed; focused API coverage includes authenticated saves and browser-local demo persistence.
- Backend tests (70), syntax check, and `sam validate --lint` passed.
- Preview deployment is pending integration; deploy the backend routes first, then publish frontend version 0.30.0 to `/dev/` configured with the dev stack's `ApiUrl`.

Commit:
- `bc16248`

## 2026-09-30 — F34 — Sync User Preferences

Implemented:
- Connected accounts now load and save Hebrew/Latin fonts and lyric/chord sizes through authenticated account preferences. Existing local preferences seed a new account record; demo mode stays browser-local.
- Preferences use the existing per-user library partition and validate every stored value.

Verification:
- Added backend coverage for account scoped reads, supported values, and invalid preferences.
- Frontend tests (151), production build, backend tests (69), syntax check, and `sam validate --lint` passed.
- Development deployment is pending sequential integration by the owner.

Commit:
- `9de54a6`

## 2026-09-30 — F35 — Provider Artist Pages

Original request:
- Show songs from the catalog, Ultimate Guitar, and Tab4U on artist pages.
- Model canonical artists separately from songs, with normalized name aliases and zero or more provider artist IDs/URLs. The current `ArtistIndex` is only an index over catalog songs, not an artist database.
- Discover and associate provider artist records from search results and song pages when a provider exposes an artist URL. Do not assume search result order or artist spelling alone proves identity.
- Add backend-owned, paginated provider artist retrieval for Ultimate Guitar and Tab4U. Validate provider URLs, fetch only permitted static pages, enforce response limits/timeouts, and return the provider's unavailable error for challenged, blocked, malformed, or unavailable pages.
- Resolve an artist page from its canonical artist key and return catalog songs plus available provider songs. One unavailable provider must not hide results from the other sources.
- Prefer Tab4U for Hebrew-script artist names and Ultimate Guitar for Latin-script names, but query/fall back to either source when the preferred source has no usable artist page or songs.
- Merge exact duplicate source entries while preserving distinct versions and source attribution; avoid collapsing songs based only on similar titles.
- Keep the existing artist page entry points from search results and song pages, and show loading, partial-source errors, empty results, and pagination clearly.
- Keep demo-mode artist data browser-local and never imply provider data is synced there.

Implemented:
- Artist pages now aggregate catalog, Ultimate Guitar, and Tab4U results with source labels, pagination, and partial-source retry handling.
- Provider artist identities are discovered and stored by the backend. Alias matching links normalized equivalent names; distinct transliterations or alternate stage names require an explicit association.
- Follow-up refinements filter Ultimate Guitar album entries, open provider results through source-aware retrieval, group same-title songs using the shared search grouping, and preserve alternate tabs under “Other versions.” Artist pages use the shared relevance default.

Verification:
- Frontend tests (146) and production build passed.
- Backend tests (67), syntax check, and `sam validate --lint` passed.
- Deployed the album-filtering backend to `chords-app-dev` and version 0.25.2 to the development preview.
- Confirmed the preview returns HTTP 200 and the new artist API route is protected by authentication (HTTP 401 without a token).
- Invoked the dev artist API for Taylor Swift and confirmed known album entries are absent.
- Confirmed the dev backend collects and returns a UG artist song by source URL.

Commit:
- `22802ca`, `69a3782`, `8a1b688`, `f7c5e13`, `717e68d`, `88e57e5`, `6108aae`, `25d9bb9`

---

## 2026-09-30 — F13 — Playlist Song Ordering

Implemented:
- Authorized playlist collaborators can reorder songs; changes preview live, save as one operation, persist, and are reflected in the queue.

Verification:
- Frontend suite (137 tests) and production build passed.
- Development preview deployed at version 0.24.4.

Commits:
- `dda9a0c`, `96ecd8a`, `be62ed8`, `ae0393c`, `e3bcbfd`, `2559599`

## 2026-09-30 — F17 — Playlist Description

Implemented:
- Playlist descriptions can be created, edited, and displayed for personal and shared playlists; edits follow playlist permissions.

Verification:
- Frontend and backend validation passed for the feature and shared-playlist changes.

Commits:
- `09a4d47`, `a1dea1a`

## 2026-09-30 — F11 — Playlist Cover Images

Implemented:
- Authorized users can upload, replace, and remove JPEG, PNG, or WebP covers, which appear on personal and shared playlists.

Verification:
- Frontend and backend validation passed for cover storage, validation, cleanup, and shared-playlist access.
- Development preview deployed at version 0.24.4.

Commits:
- `33a191a`, `09c8544`, `a1dea1a`

## 2026-09-22 — F16 — Bulk Playlist Editing

Original request:
- Allow multiple playlist songs to be selected.
- Bulk actions should include remove, move, and copy to another playlist where applicable.

Implemented:
- Personal and liked playlists now offer a selection mode with individual and select-all-shown controls.
- Selected songs can be copied or moved to another owned playlist, or removed together; move operations copy every song before removing any source song.

Verification:
- Frontend test suite (126 tests) and production build passed.
- Regression coverage verifies copy-before-remove ordering, source preservation after target failures, and the presence of bulk-selection controls.
- Development preview deployed and its version 0.23.0 bulk-action assets verified over HTTPS; interactive browser automation was unavailable.

Commit:
- `a23b3b2`

---

## 2026-09-22 — F15 — Duplicate Playlist

Original request:
- Allow the user to create their own independent copy of an accessible playlist.
- This differs from saving/following the original playlist.

Implemented:
- Personal, liked, and curated playlist pages can create a separately owned copy containing every song.
- Curated duplication loads all remaining pages before copying, and incomplete new playlists are removed if song copying fails.

Verification:
- Frontend test suite (126 tests) and production build passed.
- Regression coverage verifies independent playlist creation, complete song copying, bounded copy names, and cleanup after failure.
- Development preview deployed and its version 0.23.0 duplication assets verified over HTTPS; interactive browser automation was unavailable.

Commit:
- `a23b3b2`

---

## 2026-09-22 — F30 — Song List Filtering

Original request:
- Applicable song lists should support filtering where useful.
- Possible filters included artist, key, language, tuning, and other reliable song metadata.
- Only expose filters when the underlying data is reliable enough to be useful.

Implemented:
- Search results, personal and curated playlists, and full artist pages can be filtered by the artist, key, and tuning values actually present in each list.
- Filters combine, can be cleared together, reset when the containing list changes, and provide a useful empty state.

Verification:
- Frontend test suite (121 tests) and production build passed.
- Focused coverage verifies combined case-insensitive metadata filters and conditional filter availability.
- Development preview deployed and its version 0.22.0 sort/filter assets verified over HTTPS; interactive browser automation was unavailable.

Commit:
- `7b9b5ba`

---

## 2026-09-22 — F29 — Song List Sorting

Original request:
- Applicable song lists should support relevant sorting options.
- Possible sorts included manual/custom order, title, artist, recently added, recently played, most played, key, and BPM.
- Not every sort needs to appear for every list.
- Temporary sorting must not destroy manually saved playlist order.

Implemented:
- Search results, personal and curated playlists, and full artist pages now offer relevant title, artist, key, and BPM sorting when supported by their data.
- Each list retains its relevance, catalog, or saved playlist order by default; temporary display sorting never mutates the source playlist or queue order.

Verification:
- Frontend test suite (121 tests) and production build passed.
- Focused coverage verifies default-order identity, stable metadata sorting, missing-metadata placement, and source-list immutability.
- Development preview deployed and its version 0.22.0 sort/filter assets verified over HTTPS; interactive browser automation was unavailable.

Commit:
- `7b9b5ba`

---


## 2026-09-21 — F26 — Artist Pages

Original request:
- Create dedicated artist pages.
- Reachable from search and clicking the artist on a song.
- Show at minimum the artist name and songs by that artist.

Implemented:
- Added dedicated, paginated artist pages with song actions, queue integration, and browser back navigation.
- Artist searches show distinct artist cards, and artist names are directly clickable on song cards throughout the app.

Verification:
- Frontend test suite (117 tests) and production build passed.
- Focused coverage verifies artist matching and direct artist controls on song cards; browser automation was unavailable for local visual verification.

Commit:
- `2bf8b7b`
- `d09dd90`
- `dd1fe07`

---

## 2026-09-21 — F24.1 — More From This Artist

Original request:
- Show additional songs by the artist.

Implemented:
- Added an exact-artist “More from” section below songs that excludes the open song by song ID.

Verification:
- Frontend test suite (117 tests) and production build passed.
- Regression coverage verifies normalization, exact matching, ID-based exclusion, and highest-voted version selection per song ID.

Commit:
- `2bf8b7b`
- `d09dd90`
- `dd1fe07`

---

## 2026-09-21 — Q2 — Infinite Loading Must Not Duplicate Results

Original request:
- Overlapping or repeated load requests must not create duplicate songs.

Implemented:
- Search and curated-playlist pagination now block overlapping requests and preserve only the first occurrence of each song across pages.

Verification:
- Added observer single-trigger, page deduplication, and cancellable curated-playlist request coverage.
- All 113 frontend tests and the production and live-configured builds passed.
- Development preview deployed and its version 0.20.0 assets verified over HTTPS; interactive browser automation was unavailable.

Commit:
- `e78f3c8`

---

## 2026-09-21 — F28 — Automatic Infinite Loading

Original request:
- Automatically load additional results when approaching the bottom of a list.
- Requirements:
  - no normal **Load More** button
  - prevent duplicate loads
  - prevent duplicate results
  - show an appropriate loading state

Implemented:
- Search results and curated playlists now load the next page automatically near the list end, with an accessible loading state and explicit retry after failures.

Verification:
- Added observer single-trigger, page deduplication, and cancellable curated-playlist request coverage.
- All 113 frontend tests and the production and live-configured builds passed.
- Development preview deployed and its version 0.20.0 assets verified over HTTPS; interactive browser automation was unavailable.

Commit:
- `e78f3c8`

---

## 2026-09-20 — F31 — Search History

Original request:
- Store recent searches.
- Allow re-running previous searches, removing individual entries, and clearing search history.

Implemented:
- Search now keeps a browser-local, deduplicated recent-search list with rerun, remove, and clear-all controls.

Verification:
- Added normalization, deduplication, persistence, malformed-data, individual-removal, and clearing coverage.
- All 111 frontend tests and the production and live-configured builds passed.
- Development preview deployed; interactive browser automation was unavailable.

Commit:
- `531095a`

---

## 2026-09-20 — F18 — Search Within Playlist

Original request:
- Allow filtering/searching songs inside a playlist.

Implemented:
- Playlist pages now filter songs immediately by title or artist while preserving saved order and full-playlist queue context.

Verification:
- Added title, artist, case-insensitive matching, whitespace, empty-query, and order-preservation coverage.
- All 111 frontend tests and the production and live-configured builds passed.
- Development preview deployed; interactive browser automation was unavailable.

Commit:
- `531095a`

---

## 2026-09-20 — Q1 — Back Navigation Restores List Position

Original request:
- For `list → song → back`, returning to the list should restore approximately the previous scroll position.
- Opening a new page should start at the appropriate top position, while returning to an existing page should restore its previous state.

Implemented:
- Search and library lists remain mounted while reading a song, so browser Back returns to the existing list state and position.

Verification:
- Existing navigation coverage confirms search and library state remain mounted through reader navigation.
- Frontend tests and the production build passed.

Commit:
- `3a6c5bd`, `8f47c23`, `aa453cb`

---

## 2026-09-20 — Q3 — Queue Handles Missing Songs

Original request:
- If a queued song becomes unavailable, the queue should fail gracefully.
- It should not break navigation for the rest of the queue.

Implemented:
- Song loading failures remain contained to the selected entry, while the persistent queue and its remaining navigation state stay intact.

Verification:
- Existing queue coverage confirms neighboring and fallback songs remain navigable when an entry is removed or unavailable.
- Frontend tests and the production build passed.

Commit:
- `41b57e2`, `3a53521`

---

## 2026-09-20 — F8 — Play Next / Add to Queue

Original request:
- From song cards and song lists, allow:
  - **Play Next**
  - **Add to Queue**
- without requiring the song to be opened first.

Implemented:
- Song-card menus in search results and playlists add songs to the queue without opening them.
- The song page provides the intended **Next** control for advancing to the next queued song.

Verification:
- Confirmed the existing queue insertion and next-song navigation coverage.
- Frontend tests and the production build passed.

Commit:
- `41b57e2`

---

## 2026-09-20 — F10 — Playback / Song History

Original request:
- Maintain a persistent history of previously viewed or played songs.
- Allow viewing recent songs, reopening previous songs, and clearing history.
- History should persist between sessions unless cleared.

Implemented:
- Settings now shows device-persistent recent songs in newest-first order, with reopen and clear controls.

Verification:
- Added storage, deduplication, malformed-data, and clear-history regression coverage.
- All 107 frontend tests and the production build passed.
- Development preview deployed and verified to serve the 0.18.0 bundle; interactive browser automation was unavailable.

Commit:
- `1cfc382`; preview `c00b47c`

## 2026-09-20 — F9 — Queue History

Original request:
- The queue should preserve recently played entries so the user can easily return to previous songs.
- This is separate from global playback history.

Implemented:
- Recently played queue entries are visible in the queue and restorable through the queue or reader Previous control without losing the current song.

Verification:
- Added backward/forward queue restoration and reader-control regression coverage.
- All 107 frontend tests and the production build passed.
- Development preview deployed and verified to serve the 0.18.0 bundle; interactive browser automation was unavailable.

Commit:
- `1cfc382`; preview `c00b47c`

## 2026-09-20 — S2.8 — Preserve Position During Display Changes

Original request:
- Changing visual settings such as font, font size, chord size, and theme should preserve the user's approximate location in the song whenever possible.

Implemented:
- Reader font-family, lyrics/text-size, and chord-size changes retain the same approximate point in the song instead of jumping after content reflows.

Verification:
- Added proportional reader-position capture and restoration regression coverage.
- All 101 frontend tests and the production build passed.
- Development preview deployed and verified to serve the corrected 0.17.1 reader-settings bundle; interactive browser automation was unavailable.

Commit:
- `7e7d403`, regression fix `6a0da7a`; preview `73663e8`

## 2026-09-20 — F1 — Song Font Size Controls

Original request:
- While viewing a song, allow the user to independently change lyrics/text font size and chord font size.
- This should work alongside the existing font-selection functionality.
- Preferences should persist between songs and sessions.

Implemented:
- Song settings now provide independent 12–24 px sliders for lyrics/text and chords alongside the existing font selector, with device-local persistence across songs and sessions.
- The same controls are also available on the main Settings page, and the visible app version is now 0.17.1.

Verification:
- Added preference loading, validation, persistence, and independent rendered-size regression coverage.
- All 101 frontend tests and the production build passed.
- Development preview deployed and verified to serve the corrected 0.17.1 reader-settings bundle; interactive browser automation was unavailable.

Commit:
- `7e7d403`, regression fix `6a0da7a`; preview `73663e8`

## 2026-09-20 — B3 — "Add to Playlist" Menu Does Not Close

Original request:
- The menu can remain active/open after interacting with it.
- It should close appropriately after selecting a playlist, creating a playlist, clicking outside, and pressing Escape/back where appropriate.

Implemented:
- Song-card action menus in search, curated playlists, and the library now share one component that closes after an action, on outside click, and on Escape.
- The reader uses the same shared playlist picker, which also closes after a playlist selection or successful creation.

Verification:
- Added picker-state and song-action dismissal regression coverage.
- All 94 frontend tests and the production build passed.
- Development preview deployed and verified to serve the 0.16.0 shared-actions bundle; interactive browser automation was unavailable.

Commit:
- `694a220`, `659e1d2`

## 2026-09-20 — F14 — Create Playlist From "Add to Playlist"

Original request:
- From **Add to Playlist**, show existing playlists and provide **Create New Playlist**.
- Create the playlist without leaving the flow and automatically add the current song.

Implemented:
- The reader and every song-card action menu now offer the same playlist picker, including inline playlist creation that adds the selected song before closing.

Verification:
- Added regression coverage for the ordered create-then-add operation, playlist-picker state transitions, and shared song-action dismissal.
- All 94 frontend tests and the production build passed.
- Development preview deployed and verified to serve the 0.16.0 shared create-and-add bundle; interactive browser automation was unavailable.

Commit:
- `694a220`, `659e1d2`

## 2026-09-20 — F32 — Automatically Start Tuner

Original request:
- Opening the tuner should automatically start it.
- Do not require a **Start Tuner** action during normal use.
- If microphone permission is required, use the normal permission flow.

Implemented:
- Opening the tuner now immediately requests microphone access and starts listening, with a retry action if permission is denied or unavailable.
- Leaving the tuner stops active and still-pending microphone capture safely.

Verification:
- Added tuner entry-flow regression coverage.
- All 89 frontend tests and the production build passed.
- Development preview deployed and verified to serve the 0.15.0 automatic-start build.

Commit:
- `e27a354`

## 2026-09-20 — S3 — Tuner Icon

Original request:
- Use a **tuning fork** icon for the tuner.

Implemented:
- The tuner navigation entry and retry control now use a shared tuning-fork icon.

Verification:
- Added shared-icon regression coverage.
- All 89 frontend tests and the production build passed.
- Development preview deployed and verified to serve the 0.15.0 tuning-fork build.

Commit:
- `e27a354`

## 2026-09-19 — F6 / F7 — Song Queue and Next / Previous Song

Original request:
- Maintain an active song queue representing the source from which songs are played, including playlists and search results.
- Keep the queue available in the reader with upcoming and recently played songs, reordering, removal, direct jumping, clearing, and replacement.
- Provide next and previous navigation in queue order.

Implemented:
- The queue persists while browsing the app and can collect songs from search results and playlists through each song card's action menu.
- A playlist supplies fallback playback order only when the queue is empty or has reached its end; opening a search result does not enqueue all results.
- Queue access remains visible when empty, the queue shows the current and upcoming songs, and recently played songs appear in Settings.
- Every open song is represented as the current queue entry; selecting a queued song consumes entries above it and preserves entries below it.
- Playlist continuation is stored as a hidden fallback and does not inflate the visible queue or its count.

Verification:
- Frontend test suite and production build passed.
- Interactive browser verification was unavailable because no browser automation surface was connected.

Commit:
- `41b57e2`

## 2026-09-19 — B2 — Logged-In User Asked to Log In Again

Original request:
- Current behavior: The app occasionally asks the user to log in despite an existing valid authenticated session.
- Expected behavior: Authentication state should remain synchronized and persistent.

Implemented:
- Unauthorized API requests now attempt a coordinated Google credential refresh and retry before asking the user to sign in again.

Verification:
- Added regression coverage for successful refresh-and-retry and unrecoverable session expiry.
- All 77 frontend tests and the production build passed.

Commit:
- `56b6447`

---

## 2026-09-19 — Q4 — Authentication Refresh Must Preserve Context

Original request:
- If authentication needs to refresh during use, preserve the current page where possible, preserve queue/context, and avoid losing user state unnecessarily.

Implemented:
- Authentication recovery no longer resets the active view or clears the open song; the sign-in gate overlays retained app state only if silent recovery fails.

Verification:
- Added authentication recovery regression coverage.
- All 77 frontend tests and the production build passed.

Commit:
- `56b6447`

---

## 2026-09-19 — F3 / F4 — Metronome and Tap Tempo

Original request:
- Add an optional, unobtrusive metronome to the song page that automatically uses song BPM when available and supports start/stop and manual BPM changes.
- Provide a Tap Tempo control whose repeated taps estimate a BPM that is used directly by the metronome.

Implemented:
- Added a compact expandable song-page metronome with song tempo initialization, start/stop, manual tempo entry, and tap-based tempo estimation.

Verification:
- Frontend test suite (74 tests) and production build passed.
- Browser automation was unavailable for local visual/audio verification.

Commit:
- `3e2e8d3`

---

## 2026-09-19 — F33 — Show Tuning Notes

Original request:

Show the notes belonging to a selected tuning.

Example:

`Standard` → `E A D G B E`

Implemented:
- Made the tuning pill on a song page clickable so it reveals that song tuning's notes from low to high.

Verification:
- Frontend test suite (71 tests) and production build passed.

Commit:
- `d5f2b0b`, corrected by `c60a71f`

## 2026-09-19 — F2 — Show Notes in Song Key

Original request:

Clicking the song's key should show the notes belonging to that key.

Example:

`C Major` → `C D E F G A B`

Implemented:
- Made the reader key clickable so major or minor scale notes can be shown without leaving the song.

Verification:
- Frontend test suite (69 tests) and production build passed.

Commit:
- `d5f2b0b`

## 2026-09-19 — B1 — Song Opens at Previous Scroll Position

Implemented:
- Newly opened songs now start at the top instead of inheriting the previous list's scroll position.

Verification:
- Added navigation scroll regression coverage.
- Frontend test suite and production build passed.
- Published and verified the development preview.

Commit:
- `9fed831`

## 2026-09-30 — F12 — Playlist Management

Original request:
- Playlist management should include rename, delete, change cover, edit description, privacy settings, and editing permissions.
- Only authorized users should see or use these controls.

Implemented:
- Verified playlist metadata, cover, privacy, and editing-permission controls in the library. Shared-playlist edits follow `can_edit`; deletion and sharing controls require ownership.

Verification:
- Frontend tests: 153 passed; production build succeeded.
- Backend tests: 70 passed; `npm run check` and `sam validate --lint` passed.
- Added regression coverage for control visibility and independent playlist visibility/edit permissions.

Commit:
- `bf95dc9`
