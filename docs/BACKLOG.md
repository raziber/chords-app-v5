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

## Playlists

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

### F27 — Save / Follow Artist

Allow an artist to be saved to the user's library.

Purpose:

* quick access to artists the user cares about
* show saved artists in the library
* optionally use this as a recommendation signal

This does not imply notifications or social-network-style following.

### F35 — Provider Artist Pages

Show songs from the catalog, Ultimate Guitar, and Tab4U on artist pages.

Requirements:

* Model canonical artists separately from songs, with normalized name aliases and zero or more provider artist IDs/URLs. The current `ArtistIndex` is only an index over catalog songs, not an artist database.
* Discover and associate provider artist records from search results and song pages when a provider exposes an artist URL. Do not assume search result order or artist spelling alone proves identity.
* Add backend-owned, paginated provider artist retrieval for Ultimate Guitar and Tab4U. Validate provider URLs, fetch only permitted static pages, enforce response limits/timeouts, and return the provider's unavailable error for challenged, blocked, malformed, or unavailable pages.
* Resolve an artist page from its canonical artist key and return catalog songs plus available provider songs. One unavailable provider must not hide results from the other sources.
* Prefer Tab4U for Hebrew-script artist names and Ultimate Guitar for Latin-script names, but query/fall back to either source when the preferred source has no usable artist page or songs.
* Merge exact duplicate source entries while preserving distinct versions and source attribution; avoid collapsing songs based only on similar titles.
* Keep the existing artist page entry points from search results and song pages, and show loading, partial-source errors, empty results, and pagination clearly.
* Keep demo-mode artist data browser-local and never imply provider data is synced there.

Implementation sequence:

1. Define the canonical artist record, alias matching rules, provider identity shape, API response, and duplicate-song identity rules.
2. Add provider artist URL extraction and validation, plus bounded artist-page/list parsing for both providers with fixtures for success and provider failures.
3. Persist/discover artist identities and implement authenticated backend aggregation and pagination across catalog and provider results.
4. Update artist-page loading to consume the aggregate API, retain useful results during pagination, label sources, and handle partial provider failures.
5. Add regression coverage for alias matching, duplicate/version preservation, provider fallback/partial failure, pagination, and existing reader/search artist entry points.

Acceptance:

* Opening an artist from search or a song shows matching songs available in the catalog and on both providers, with source attribution and useful results when one provider is unavailable.
* Hebrew-script and Latin-script names use the preferred provider first while still allowing the other source to contribute.
* Provider pages are fetched only by the backend under the existing provider constraints; demo mode stays local.
* Artist and song pagination is stable, and same-title distinct versions remain visible.

Current provider search integrations return song results; they do not yet resolve provider artist pages. Existing catalog artist matching is not sufficient to enumerate songs outside the database.

---

## Search

## Tuner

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

# QA / Robustness Requirements

These are not confirmed bugs.

### Q5 — Permission Changes Must Be Handled Gracefully

If playlist permissions change while another user has the playlist open:

* unauthorized actions should fail cleanly
* the UI should eventually reflect the new permissions
* existing state should not corrupt or break the playlist view

---

# Styling / UX

> **Paused:** Do not select or implement Styling / UX items for now. Resume this section only when the owner explicitly asks to work on styling again.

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
