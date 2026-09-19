# `docs/BACKLOG.md`

# Product Backlog

This file contains **only work that has not yet been completed**.

## Designators

* `F#` — Feature
* `B#` — Confirmed bug
* `S#` — Styling / UX requirement
* `Q#` — QA / robustness requirement
* `AF#` — Advanced / long-term feature

Designators are project-management identifiers only.

Do not add them to production-code comments or docstrings.

## Completion Rule

Once an item is fully implemented and verified:

1. remove the complete item from this file,
2. add it to `docs/COMPLETED.md`,
3. never reuse its designator.

The backlog is not strictly ordered by implementation priority.

When choosing work, consider:

* dependencies
* user impact
* risk
* existing partial implementation
* architectural prerequisites

---

# Features

## Song Experience

### F1 — Song Font Size Controls

While viewing a song, allow the user to independently change:

* lyrics/text font size
* chord font size

This should work alongside the existing font-selection functionality.

Preferences should persist between songs and sessions.

---

### F2 — Show Notes in Song Key

Clicking the song's key should show the notes belonging to that key.

Example:

`C Major` → `C D E F G A B`

---

### F3 — Metronome

Add an optional metronome to the song page.

Requirements:

* automatically use the song BPM when available
* allow start/stop
* allow manually changing BPM
* keep it unobtrusive when not being used

---

### F4 — Tap Tempo

Provide a **Tap Tempo** control.

Repeated taps should estimate BPM.

The detected BPM should be usable directly by the metronome.

---

### F5 — Personal Song Editing

Allow the user to edit their own version of a song.

Editable content may include:

* chords
* lyrics
* formatting
* section labels
* other song-page content

Requirements:

* the edited version becomes the default version shown to that user
* the original version remains available
* the user can switch back to or restore the original
* personal edits do not automatically affect other users
* the user can submit their edit as a proposed correction to the canonical song

---

## Queue & Song Navigation

### F6 — Song Queue

Maintain an active song queue representing the context from which songs are being played.

Possible queue sources include:

* playlist
* search results
* artist page
* recommendations
* manually constructed queue

The queue must remain available while viewing songs.

Allow the user to:

* view upcoming songs
* view recently played songs in the current queue
* reorder upcoming songs
* remove songs
* jump directly to a queued song
* clear or replace the queue

---

### F7 — Next / Previous Song

Allow navigation between songs in the active queue.

Example:

If a song is opened from a playlist:

1. the playlist becomes the queue
2. `Next` opens the next song in playlist order
3. `Previous` opens the previous song

---

### F8 — Play Next / Add to Queue

From song cards and song lists, allow:

* **Play Next**
* **Add to Queue**

without requiring the song to be opened first.

---

### F9 — Queue History

The queue should preserve recently played entries so the user can easily return to previous songs.

This is separate from global playback history.

---

### F10 — Playback / Song History

Maintain a persistent history of previously viewed or played songs.

Allow:

* viewing recent songs
* reopening previous songs
* clearing history

History should persist between sessions unless cleared.

---

## Playlists

### F11 — Playlist Cover Images

Allow authorized users to:

* upload a playlist cover
* replace it
* remove it

Display the cover wherever playlists are visually represented where appropriate.

---

### F12 — Playlist Management

Playlist management should include:

* rename
* delete
* change cover
* edit description
* privacy settings
* editing permissions

Only authorized users should see or use these controls.

---

### F13 — Playlist Song Ordering

Allow authorized users to manually reorder songs.

Requirements:

* reordering persists
* playlist order is respected by the queue
* drag-and-drop is preferred where practical

---

### F14 — Create Playlist From "Add to Playlist"

From **Add to Playlist**:

1. show existing playlists
2. provide **Create New Playlist**
3. create the playlist without leaving the flow
4. automatically add the current song

---

### F15 — Duplicate Playlist

Allow the user to create their own independent copy of an accessible playlist.

This differs from saving/following the original playlist.

---

### F16 — Bulk Playlist Editing

Allow multiple playlist songs to be selected.

Bulk actions should include where applicable:

* remove
* move
* copy to another playlist

---

### F17 — Playlist Description

Allow playlists to have a description.

---

### F18 — Search Within Playlist

Allow filtering/searching songs inside a playlist.

---

### F19 — Playlist Song Suggestions

Show songs that are likely to fit the playlist.

Suggestions should consider the playlist as a whole.

Relevant signals may include:

* artists
* musical/listening similarity
* relationships between songs
* user listening behavior
* playlist content
* tempo/key/style where useful

Each suggestion should provide:

**Add to this playlist**

Recommendations should include useful discovery rather than only songs the user already plays frequently.

---

## Playlist Sharing & Permissions

### F20 — Playlist Visibility

Support:

* private
* public
* anyone with the link

The data model should allow additional modes later.

---

### F21 — Playlist Editing Permissions

Editing permissions must be independent from visibility.

Support:

* owner only
* whitelisted users
* anyone with the link
* anyone

Viewing a playlist does not automatically grant editing rights.

---

### F22 — Share Playlist

Allow sharing a URL pointing to the exact playlist.

Access remains subject to the playlist's permissions.

---

### F23 — Save Shared Playlist to Library

Allow a user to add someone else's accessible playlist to their library.

This should normally reference the original rather than duplicate it.

Changes to the original should remain visible.

---

## Discovery & Recommendations

### F24 — Song Suggestions on Song Pages

Show recommendations below songs.

#### F24.1 — More From This Artist

Show additional songs by the artist.

#### F24.2 — Similar Songs

Show songs that are relevant from a listening/music-discovery perspective.

Technical similarity such as matching key or chords may be one signal, but should not dominate recommendations.

The recommendation system should intentionally provide some discovery outside the user's usual loop.

---

### F25 — Recommendation Discovery Preference

Provide a preference, likely in Settings, controlling how adventurous recommendations should be.

Example:

`Familiar ←────────→ Discovery`

This may affect:

* song recommendations
* playlist recommendations
* related-song discovery

---

## Artists

### F26 — Artist Pages

Create dedicated artist pages.

Reachable from:

* search
* clicking the artist on a song

Show at minimum:

* artist name
* songs by that artist

---

### F27 — Save / Follow Artist

Allow an artist to be saved to the user's library.

Purpose:

* quick access to artists the user cares about
* show saved artists in the library
* optionally use this as a recommendation signal

This does not imply notifications or social-network-style following.

---

## Song Lists

These requirements apply generally to lists of songs, including playlists, artist pages, history, search results, and other applicable collections.

### F28 — Automatic Infinite Loading

Automatically load additional results when approaching the bottom of a list.

Requirements:

* no normal **Load More** button
* prevent duplicate loads
* prevent duplicate results
* show an appropriate loading state

---

### F29 — Song List Sorting

Applicable song lists should support relevant sorting options.

Possible sorts:

* manual/custom order, where applicable
* title
* artist
* recently added
* recently played
* most played
* key
* BPM

Not every sort needs to appear for every list.

Temporary sorting must not destroy manually saved playlist order.

---

### F30 — Song List Filtering

Applicable song lists should support filtering where useful.

Possible filters:

* artist
* key
* language
* tuning
* other reliable song metadata

Only expose filters when the underlying data is reliable enough to be useful.

---

## Search

### F31 — Search History

Store recent searches.

Allow:

* re-running previous searches
* removing individual entries
* clearing search history

---

## Tuner

### F32 — Automatically Start Tuner

Opening the tuner should automatically start it.

Do not require a **Start Tuner** action during normal use.

If microphone permission is required, use the normal permission flow.

---

### F33 — Show Tuning Notes

Show the notes belonging to a selected tuning.

Example:

`Standard` → `E A D G B E`

---

## Preferences

### F34 — Sync User Preferences

Synchronize user preferences through the user's account where practical.

Examples:

* font
* lyrics font size
* chord size
* theme
* recommendation discovery level
* relevant metronome preferences

Changing devices should not require reconfiguring basic app preferences.

---

# Bugs

### B1 — Song Opens at Previous Scroll Position

Current behavior:

After scrolling down a playlist and opening a song, the song can open at the playlist's previous vertical scroll position.

Expected behavior:

Opening a new song should start at the top.

Scroll position from a previous route must not leak into the song page.

---

### B2 — Logged-In User Asked to Log In Again

Current behavior:

The app occasionally asks the user to log in despite an existing valid authenticated session.

Expected behavior:

Authentication state should remain synchronized and persistent.

---

### B3 — "Add to Playlist" Menu Does Not Close

Current behavior:

The menu can remain active/open after interacting with it.

Expected behavior:

It should close appropriately after:

* selecting a playlist
* creating a playlist
* clicking outside
* pressing Escape/back where appropriate

---

# QA / Robustness Requirements

These are not confirmed bugs.

### Q1 — Back Navigation Restores List Position

For:

`list → song → back`

returning to the list should restore approximately the previous scroll position.

This intentionally differs from B1:

* opening a new page → start at the appropriate top position
* returning to an existing page → restore its previous state

---

### Q2 — Infinite Loading Must Not Duplicate Results

Overlapping or repeated load requests must not create duplicate songs.

---

### Q3 — Queue Handles Missing Songs

If a queued song becomes unavailable, the queue should fail gracefully.

It should not break navigation for the rest of the queue.

---

### Q4 — Authentication Refresh Must Preserve Context

If authentication needs to refresh during use:

* preserve the current page where possible
* preserve queue/context
* avoid losing user state unnecessarily

---

### Q5 — Permission Changes Must Be Handled Gracefully

If playlist permissions change while another user has the playlist open:

* unauthorized actions should fail cleanly
* the UI should eventually reflect the new permissions
* existing state should not corrupt or break the playlist view

---

# Styling / UX

### S1 — Overall Visual Theme

Use a warm, dark visual identity.

Primary direction:

* dark backgrounds
* red
* orange
* warm accents

Avoid a predominantly blue/cold appearance.

Use shared theme/design tokens rather than scattered hard-coded colors.

---

### S2 — Song Page Prioritizes the Song

The song itself is the primary content.

The design should maximize usable song space without requiring a separate playing mode.

---

#### S2.1 — Minimize Vertical Chrome

Avoid permanently occupying substantial vertical space with:

* headers
* footers
* navigation
* controls
* metadata

Fixed elements should only remain visible when their usefulness justifies the space they consume.

---

#### S2.2 — Compact Song Header

Opening a song should reveal playable content almost immediately.

Keep:

* title
* artist
* key
* BPM
* actions
* metadata

as vertically compact as practical.

---

#### S2.3 — Hide Secondary Controls When Appropriate

Secondary controls may hide while the user is actively scrolling or playing and return when the user interacts with the interface.

This should not make important controls difficult to discover.

---

#### S2.4 — Mobile Controls Must Be Reachable

Frequently used controls should be easy to reach on a phone.

Examples:

* next
* previous
* queue
* transpose
* metronome

Do not permanently display every possible control.

---

#### S2.5 — Scrolling Is the Primary Song Interaction

On the song page, scrolling is the most important touch interaction.

Avoid:

* gestures that compete with scrolling
* overlays that block scroll gestures
* small scrollable subregions
* edge interactions that interfere with vertical scrolling

Touch targets for song controls should still be large enough to use while holding or playing an instrument.

---

#### S2.6 — Consistent Secondary Action Menus

Use a consistent interaction pattern for secondary actions on:

* songs
* playlists
* artists

---

#### S2.7 — Smooth Loading

Use loading states that avoid significant layout shifting.

Skeletons or similar lightweight placeholders are appropriate where useful.

---

#### S2.8 — Preserve Position During Display Changes

Changing visual settings such as:

* font
* font size
* chord size
* theme

should preserve the user's approximate location in the song whenever possible.

---

### S3 — Tuner Icon

Use a **tuning fork** icon for the tuner.

---

# Advanced / Long-Term Features

## External Displays

### AF1 — Chromecast / External Display

Display the active song on a Chromecast-compatible TV or external display.

Do not mirror the entire application.

The controlling phone should remain usable for:

* searching
* browsing
* queue editing
* selecting songs

Changing the current song should update the external display.

---

### AF1.1 — Shared Device / Display Architecture

Where practical, structure external displays and group-session clients around a shared session concept.

Example roles:

* phone — controller
* TV — display
* tablet — display/controller
* other phones — participants

This may allow external-display and group-session functionality to share infrastructure.

---

## Group Sessions

### AF2 — Play With Friends

Allow multiple devices to join the same session.

Share:

* current song
* queue
* session state

---

### AF2.1 — Shared Queue

Session participants share one queue.

Permissions may include:

* owner only
* whitelisted users
* everyone

---

### AF2.2 — Shared Current Song

Changing the song updates connected devices.

---

### AF2.3 — Synchronized Scrolling

Optionally allow one device to control the scroll position shown on other devices.

Users should also be able to scroll independently when synchronization is disabled.

---

### AF2.4 — Session Permissions

Control permissions separately for:

* add song
* remove song
* reorder queue
* change current song
* control synchronized scrolling

---

### AF2.5 — Join Session by Link or QR Code

Every shareable session should have:

* a join link
* a QR code representing that link

Scanning or opening it should join the session subject to its permissions.

---

## Offline Use

### AF3 — Offline Songs and Playlists

Allow:

* download song
* download playlist
* view downloaded content offline
* remove downloads
* clearly identify downloaded content
* synchronize appropriately when connectivity returns

Offline behavior should be reliable, but the implementation architecture is not prescribed here.

---

## Music Tools

### AF4 — Capo Suggestions

Optionally suggest useful capo positions after transposition.

Example:

`Display in Bb using G shapes — Capo 3`

---

### AF5 — Alternate Reference Tuning

Allow advanced users to change the tuner's reference frequency.

Default:

`A4 = 440 Hz`

---

## Search

### AF6 — Personalized Search Ranking

Search ranking may eventually use personalization signals such as:

* user history
* frequently played songs
* saved artists
* playlist membership
* popularity

Exact title and artist relevance must remain strong enough that personalization does not make search unpredictable.

---

## Community Song Editing

### AF7 — Community Song Versions

Extend personal song editing so user-submitted corrections can be evaluated by other users.

Possible flow:

1. a user edits a song
2. they submit the edit publicly
3. the submission becomes an alternate community version
4. other users may choose to view that version
5. users indicate whether it is better or worse than the current canonical version
6. sufficiently well-supported versions may become candidates to replace the default version

The trust, ranking, abuse-prevention, and moderation systems should be designed before implementation.

---

### AF7.1 — Developer Approval of Song Corrections

Personal edits submitted as corrections can enter a developer/admin review queue.

An approved correction may become the canonical version for all users.

This can exist before the community system.

---

## External Controls

### AF8 — MIDI / Bluetooth Pedal Controls

Support external controllers for common actions.

Possible mappings:

* next song
* previous song
* scroll up/down
* page up/down
* other song-navigation actions

Primary use case: hands-free operation while playing an instrument.

---

## Playlist Information

### AF9 — Playlist Duration Estimate

Show the estimated total duration of a playlist when enough song-duration data is available.

---

# `docs/COMPLETED.md`

# Completed Work

This file records requirements that were completed and removed from `BACKLOG.md`.

It is product/work history, not technical documentation.

Technical behavior belongs in the relevant source code and docstrings.

## Entry Format

```md
## YYYY-MM-DD — F12 — Requirement title

Implemented:
- Short description of the user-visible behavior.

Verification:
- Relevant automated tests/checks.
- Development-preview verification where applicable.

Commit:
- `<commit hash>`
```

Keep entries concise.

Do not duplicate implementation details already clear from the code.

Newest entries should appear first.

---

# `docs/architecture.md`

# Architecture

## Overview

Chords consists of two supported source trees:

* `web/` — static React/Vite PWA
* `aws/` — Node 22 AWS SAM backend

There is no traditional application server.

The browser calls API Gateway directly.

---

## Frontend

The frontend is deployed as static files.

Authenticated browser requests use Google ID tokens.

Important frontend responsibilities include:

* search
* chord/song reader
* transposition
* tuner
* library/playlists
* queue/navigation
* demo mode
* service-worker/PWA behavior

Demo-mode data remains browser-local.

The tuner uses browser microphone APIs and does not send audio to the backend.

Authenticated API responses must not be cached by the service worker.

---

## Backend

The backend uses:

* API Gateway
* Lambda
* DynamoDB
* private S3

The backend provides:

* catalog/search data
* user library data
* playlists
* chord-related data
* Ultimate Guitar collection/parsing

Identity comes from validated API Gateway authentication claims.

Caller-supplied user IDs are never trusted as proof of identity.

---

## Ultimate Guitar

Ultimate Guitar retrieval is backend-owned.

The browser must never retrieve Ultimate Guitar pages directly.

The backend:

* validates source URLs
* fetches permitted static pages
* respects limits/timeouts
* returns `UG_UNAVAILABLE` for unavailable/challenged/malformed content

Parser behavior is versioned with `CONTENT_VERSION`.

---

## Environments

Frontend preview:

`/dev/`

Frontend production:

root GitHub Pages path.

Both currently use the live AWS backend.

Therefore the frontend preview is not a fully isolated data environment.

---

## Documentation Principle

Detailed behavior should normally be documented in source-code docstrings.

This file should remain high-level and should not duplicate module-level implementation details.

---

# `docs/testing.md`

# Testing

## Goal

Tests should protect user-visible behavior and important invariants without tightly coupling to implementation details.

Use the smallest relevant test surface first.

Broaden testing when shared infrastructure is affected.

---

## Frontend

Standard validation:

```powershell
cd web
npm test
npm run build
```

When relevant, also perform targeted manual verification in the deployed development preview.

---

## Backend

Standard validation:

```powershell
cd aws
npm ci
npm test
npm run check
sam validate --lint
```

Backend tests should not depend on deployed AWS infrastructure.

---

## Bug Fixes

For a confirmed bug, prefer:

1. reproduce the failure where practical,
2. add a regression test that captures the desired behavior,
3. implement the fix,
4. verify the regression test passes.

Tests should describe desired current behavior.

Do not encode bug-history language into test names unless it improves clarity.

---

## Features

For new features, test:

* primary happy path
* important state transitions
* meaningful edge cases
* nearby behavior likely to regress

Do not add excessive tests for trivial implementation details.

---

## High-Risk Frontend Areas

Reader changes involving:

* chord alignment
* chord parsing
* transposition
* rendering transformations

require focused regression coverage.

Search changes should preserve:

* debounce behavior
* cancellation of stale requests
* useful visible results while replacement results load

Queue/navigation changes should check:

* next/previous behavior
* queue preservation
* route changes
* back navigation where relevant

---

## Manual Verification

For UI work, verify the real app when practical.

Check relevant:

* desktop layout
* narrow/mobile layout
* scrolling
* navigation
* loading states
* empty states
* authentication
* permissions
* persistence

For song pages:

* song content remains visually dominant
* scrolling remains reliable
* controls do not interfere with normal touch interaction

---

## Regression Scope

Run targeted tests first.

Run broader tests when changing:

* shared state
* routing
* authentication
* reusable list components
* shared API clients
* service-worker behavior
* backend domain logic

Avoid expensive unrelated full-suite work when targeted verification provides sufficient confidence.

---

# `docs/deployment.md`

# Deployment

## Frontend Preview

Development preview:

`https://raziber.github.io/chords-app-v5/dev/`

After successful validation, PWA changes should normally be deployed here for owner review.

The preview uses the live AWS backend.

It is therefore a frontend-release preview, not a fully isolated environment.

Follow `web/README.md` for exact build/publishing commands.

---

## Frontend Production

Production:

`https://raziber.github.io/chords-app-v5/`

Do not publish production unless the owner explicitly approves it.

Preview approval does not automatically imply production approval unless the owner clearly requests both.

---

## Backend

Before AWS work, run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1
```

If AWS work is required and access is expired:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\ensure-aws-access.ps1 -Ensure
```

Do not trigger sign-in for unrelated frontend work.

Backend validation:

```powershell
cd aws
npm ci
npm test
npm run check
sam validate --lint
```

Backend deployment:

```powershell
sam build
sam deploy
```

Review AWS change sets before applying them.

Avoid unnecessary backend deployments for frontend-only changes.

---

## Production Safety

Do not:

* deploy production without approval
* mutate production data unnecessarily
* expose credentials
* bypass review
* manually patch production when a migration or reproducible mechanism should be used

Schema/data changes should follow the project's normal migration/update mechanism and be tested first where practical.

---

## Versioning

`web/package.json` is the frontend version source of truth.

Keep the lockfile synchronized.

Use:

* major — standout/substantial releases
* minor — ordinary improvements
* patch — fixes and small corrections
