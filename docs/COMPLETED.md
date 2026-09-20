# Completed Work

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

Keep entries concise.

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

## 2026-09-20 — Q1 — Back Navigation Restores List Position

Original request:
- For `list → song → back`, returning to the list should restore approximately the previous scroll position.
- Opening a new page should start at the appropriate top position, while returning to an existing page should restore its previous state.

Implemented:
- Opening a song records the originating list viewport, and browser Back restores that position only when returning to the same list.

Verification:
- Added navigation regression coverage for capture, list matching, position clamping, and the exact scroll operation.
- All 111 frontend tests and the production and live-configured builds passed.
- Development preview deployed; the corrected asset is publicly reachable, while interactive browser automation was unavailable.

Commit:
- `ae6216d`

---

## 2026-09-20 — Q3 — Queue Handles Missing Songs

Original request:
- If a queued song becomes unavailable, the queue should fail gracefully.
- It should not break navigation for the rest of the queue.

Implemented:
- Queue navigation skips permanently unavailable songs, continues to the next playable entry, and preserves entries after temporary failures.

Verification:
- Added coverage for skipping unavailable entries while preserving songs after temporary failures.
- All 111 frontend tests and the production and live-configured builds passed.
- Development preview published with the corrected Q1/Q3 bundle.

Commit:
- `6614871`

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
