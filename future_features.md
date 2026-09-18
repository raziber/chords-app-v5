# Chord App Requirements

This file is the source of truth for requested product behavior.

## Designators

* `F#` — Feature
* `B#` — Confirmed bug
* `S#` — Styling / UX requirement
* `Q#` — QA / robustness behavior to verify
* `AF#` — Advanced / long-term feature

When discussing or implementing something, refer to its designator.

---

# Features

## 1. Song Experience

### F1 — Song Font Size Controls

While viewing a song, allow the user to independently change:

* Lyrics/text font size.
* Chord font size.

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

* Automatically use the song BPM when available.
* Allow start/stop.
* Allow manually changing BPM.
* Keep it unobtrusive when not being used.

---

### F4 — Tap Tempo

Provide a **Tap Tempo** control.

Repeated taps should estimate BPM.

The detected BPM should be usable directly by the metronome.

---

### F5 — Personal Song Editing

Allow the user to edit their own version of a song.

Editable content may include:

* Chords.
* Lyrics.
* Formatting.
* Section labels.
* Other song-page content.

Requirements:

* The edited version becomes the default version shown to that user.
* The original version remains available.
* The user can switch back to or restore the original.
* Personal edits do not automatically affect other users.
* The user can submit their edit as a proposed correction to the canonical song.

---

## 2. Queue & Song Navigation

### F6 — Song Queue

Maintain an active song queue representing the context from which songs are being played.

Possible queue sources include:

* Playlist.
* Search results.
* Artist page.
* Recommendations.
* Manually constructed queue.

The queue must remain available while viewing songs.

Allow the user to:

* View upcoming songs.
* View recently played songs in the current queue.
* Reorder upcoming songs.
* Remove songs.
* Jump directly to a queued song.
* Clear or replace the queue.

---

### F7 — Next / Previous Song

Allow navigation between songs in the active queue.

Example:

If a song is opened from a playlist:

1. The playlist becomes the queue.
2. `Next` opens the next song in playlist order.
3. `Previous` opens the previous song.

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

* Viewing recent songs.
* Reopening previous songs.
* Clearing history.

History should persist between sessions unless cleared.

---

## 3. Playlists

### F11 — Playlist Cover Images

Allow authorized users to:

* Upload a playlist cover.
* Replace it.
* Remove it.

Display the cover wherever playlists are visually represented where appropriate.

---

### F12 — Playlist Management

Playlist management should include:

* Rename.
* Delete.
* Change cover.
* Edit description.
* Privacy settings.
* Editing permissions.

Only authorized users should see or use these controls.

---

### F13 — Playlist Song Ordering

Allow authorized users to manually reorder songs.

Requirements:

* Reordering persists.
* Playlist order is respected by the queue.
* Drag-and-drop is preferred where practical.

---

### F14 — Create Playlist From "Add to Playlist"

From **Add to Playlist**:

1. Show existing playlists.
2. Provide **Create New Playlist**.
3. Create the playlist without leaving the flow.
4. Automatically add the current song.

---

### F15 — Duplicate Playlist

Allow the user to create their own independent copy of an accessible playlist.

This differs from saving/following the original playlist.

---

### F16 — Bulk Playlist Editing

Allow multiple playlist songs to be selected.

Bulk actions should include where applicable:

* Remove.
* Move.
* Copy to another playlist.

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

* Artists.
* Musical/listening similarity.
* Relationships between songs.
* User listening behavior.
* Playlist content.
* Tempo/key/style where useful.

Each suggestion should provide:

**Add to this playlist**

Recommendations should include useful discovery rather than only songs the user already plays frequently.

---

## 4. Playlist Sharing & Permissions

### F20 — Playlist Visibility

Support:

* Private.
* Public.
* Anyone with the link.

The data model should allow additional modes later.

---

### F21 — Playlist Editing Permissions

Editing permissions must be independent from visibility.

Support:

* Owner only.
* Whitelisted users.
* Anyone with the link.
* Anyone.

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

## 5. Discovery & Recommendations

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

* Song recommendations.
* Playlist recommendations.
* Related-song discovery.

---

## 6. Artists

### F26 — Artist Pages

Create dedicated artist pages.

Reachable from:

* Search.
* Clicking the artist on a song.

Show at minimum:

* Artist name.
* Songs by that artist.

---

### F27 — Save / Follow Artist

Allow an artist to be saved to the user's library.

Purpose:

* Quick access to artists the user cares about.
* Show saved artists in the library.
* Optionally use this as a recommendation signal.

This does not imply notifications or social-network-style following.

---

## 7. Song Lists

These requirements apply generally to lists of songs, including playlists, artist pages, history, search results, and other applicable collections.

### F28 — Automatic Infinite Loading

Automatically load additional results when approaching the bottom of a list.

Requirements:

* No normal **Load More** button.
* Prevent duplicate loads.
* Prevent duplicate results.
* Show an appropriate loading state.

---

### F29 — Song List Sorting

Applicable song lists should support relevant sorting options.

Possible sorts:

* Manual/custom order, where applicable.
* Title.
* Artist.
* Recently added.
* Recently played.
* Most played.
* Key.
* BPM.

Not every sort needs to appear for every list.

Temporary sorting must not destroy manually saved playlist order.

---

### F30 — Song List Filtering

Applicable song lists should support filtering where useful.

Possible filters:

* Artist.
* Key.
* Language.
* Tuning.
* Other reliable song metadata.

Only expose filters when the underlying data is reliable enough to be useful.

---

## 8. Search

### F31 — Search History

Store recent searches.

Allow:

* Re-running previous searches.
* Removing individual entries.
* Clearing search history.

---

## 9. Tuner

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

## 10. Preferences

### F34 — Sync User Preferences

Synchronize user preferences through the user's account where practical.

Examples:

* Font.
* Lyrics font size.
* Chord size.
* Theme.
* Recommendation discovery level.
* Relevant metronome preferences.

Changing devices should not require reconfiguring basic app preferences.

---

# Bugs

## B1 — Song Opens at Previous Scroll Position

### Current behavior

After scrolling down a playlist and opening a song, the song can open at the playlist's previous vertical scroll position.

### Expected behavior

Opening a new song should start at the top.

Scroll position from a previous route must not leak into the song page.

---

## B2 — Logged-In User Asked to Log In Again

### Current behavior

The app occasionally asks the user to log in despite an existing valid authenticated session.

### Expected behavior

Authentication state should remain synchronized and persistent.

---

## B3 — "Add to Playlist" Menu Does Not Close

### Current behavior

The menu can remain active/open after interacting with it.

### Expected behavior

It should close appropriately after:

* Selecting a playlist.
* Creating a playlist.
* Clicking outside.
* Pressing Escape/back where appropriate.

---

# QA / Robustness Requirements

These are not confirmed bugs.

They are behaviors that should be tested and preserved.

### Q1 — Back Navigation Restores List Position

For:

`list → song → back`

returning to the list should restore approximately the previous scroll position.

This intentionally differs from B1:

* Opening a new page → start at the appropriate top position.
* Returning to an existing page → restore its previous state.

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

* Preserve the current page where possible.
* Preserve queue/context.
* Avoid losing user state unnecessarily.

---

### Q5 — Permission Changes Must Be Handled Gracefully

If playlist permissions change while another user has the playlist open:

* Unauthorized actions should fail cleanly.
* The UI should eventually reflect the new permissions.
* Existing state should not corrupt or break the playlist view.

---

# Styling / UX

## S1 — Overall Visual Theme

Use a warm, dark visual identity.

Primary direction:

* Dark backgrounds.
* Red.
* Orange.
* Warm accents.

Avoid a predominantly blue/cold appearance.

Use shared theme/design tokens rather than scattered hard-coded colors.

---

## S2 — Song Page Prioritizes the Song

The song itself is the primary content.

The design should maximize usable song space without requiring a separate playing mode.

---

### S2.1 — Minimize Vertical Chrome

Avoid permanently occupying substantial vertical space with:

* Headers.
* Footers.
* Navigation.
* Controls.
* Metadata.

Fixed elements should only remain visible when their usefulness justifies the space they consume.

---

### S2.2 — Compact Song Header

Opening a song should reveal playable content almost immediately.

Keep:

* Title.
* Artist.
* Key.
* BPM.
* Actions.
* Metadata.

as vertically compact as practical.

---

### S2.3 — Hide Secondary Controls When Appropriate

Secondary controls may hide while the user is actively scrolling or playing and return when the user interacts with the interface.

This should not make important controls difficult to discover.

---

### S2.4 — Mobile Controls Must Be Reachable

Frequently used controls should be easy to reach on a phone.

Examples:

* Next.
* Previous.
* Queue.
* Transpose.
* Metronome.

Do not permanently display every possible control.

---

### S2.5 — Scrolling Is the Primary Song Interaction

On the song page, scrolling is the most important touch interaction.

Avoid:

* Gestures that compete with scrolling.
* Overlays that block scroll gestures.
* Small scrollable subregions.
* Edge interactions that interfere with vertical scrolling.

Touch targets for song controls should still be large enough to use while holding or playing an instrument.

---

### S2.6 — Consistent Secondary Action Menus

Use a consistent interaction pattern for secondary actions on:

* Songs.
* Playlists.
* Artists.

---

### S2.7 — Smooth Loading

Use loading states that avoid significant layout shifting.

Skeletons or similar lightweight placeholders are appropriate where useful.

---

### S2.8 — Preserve Position During Display Changes

Changing visual settings such as:

* Font.
* Font size.
* Chord size.
* Theme.

should preserve the user's approximate location in the song whenever possible.

---

## S3 — Tuner Icon

Use a **tuning fork** icon for the tuner.

---

# Advanced / Long-Term Features

## 1. External Displays

### AF1 — Chromecast / External Display

Display the active song on a Chromecast-compatible TV or external display.

Do not mirror the entire application.

The controlling phone should remain usable for:

* Searching.
* Browsing.
* Queue editing.
* Selecting songs.

Changing the current song should update the external display.

---

### AF1.1 — Shared Device / Display Architecture

Where practical, structure external displays and group-session clients around a shared session concept.

Example roles:

* Phone — controller.
* TV — display.
* Tablet — display/controller.
* Other phones — participants.

This may allow external-display and group-session functionality to share infrastructure.

---

## 2. Group Sessions

### AF2 — Play With Friends

Allow multiple devices to join the same session.

Share:

* Current song.
* Queue.
* Session state.

---

### AF2.1 — Shared Queue

Session participants share one queue.

Permissions may include:

* Owner only.
* Whitelisted users.
* Everyone.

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

* Add song.
* Remove song.
* Reorder queue.
* Change current song.
* Control synchronized scrolling.

---

### AF2.5 — Join Session by Link or QR Code

Every shareable session should have:

* A join link.
* A QR code representing that link.

Scanning or opening it should join the session subject to its permissions.

---

## 3. Offline Use

### AF3 — Offline Songs and Playlists

Allow:

* Download song.
* Download playlist.
* View downloaded content offline.
* Remove downloads.
* Clearly identify downloaded content.
* Synchronize appropriately when connectivity returns.

Offline behavior should be reliable, but the implementation architecture is not prescribed here.

---

## 4. Music Tools

### AF4 — Capo Suggestions

Optionally suggest useful capo positions after transposition.

Example:

`Display in Bb using G shapes — Capo 3`

The user should remain free to ignore the suggestion.

---

### AF5 — Alternate Reference Tuning

Allow advanced users to change the tuner's reference frequency.

Default:

`A4 = 440 Hz`

---

## 5. Search

### AF6 — Personalized Search Ranking

Search ranking may eventually use personalization signals such as:

* User history.
* Frequently played songs.
* Saved artists.
* Playlist membership.
* Popularity.

Exact title and artist relevance must remain strong enough that personalization does not make search unpredictable.

---

## 6. Community Song Editing

### AF7 — Community Song Versions

Extend F5 so user-submitted song corrections can be evaluated by other users.

Possible flow:

1. A user edits a song.
2. They choose to submit the edit publicly.
3. The submission becomes an alternate community version.
4. Other users may choose to view that version.
5. Users can indicate whether it is better or worse than the current canonical version.
6. Sufficiently well-supported versions may become candidates to replace the default version.

The trust, ranking, abuse-prevention, and moderation systems should be designed before implementation.

---

### AF7.1 — Developer Approval of Song Corrections

Personal edits submitted as corrections can enter a developer/admin review queue.

An approved correction may become the canonical version for all users.

This can exist before the community system in AF7.

---

## 7. External Controls

### AF8 — MIDI / Bluetooth Pedal Controls

Support external controllers for common actions.

Possible mappings:

* Next song.
* Previous song.
* Scroll up/down.
* Page up/down.
* Other song-navigation actions.

Primary use case: hands-free operation while playing an instrument.

---

## 8. Playlist Information

### AF9 — Playlist Duration Estimate

Show the estimated total duration of a playlist when enough song-duration data is available.
