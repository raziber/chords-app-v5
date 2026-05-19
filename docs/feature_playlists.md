Data model (Supabase)
songs (global, no ownership)

id uuid pk, title text not null, artist text not null, source_url text unique not null, ug_tab_id text
raw_content text NULL ← null = stub, set = hydrated
All other current columns (parsed_content, tonality, capo, chord_shapes, other_versions, etc.) become nullable
Drop user_id column and the "Users can manage their own songs" policy
RLS: select to authenticated, insert/update to authenticated (anyone can hydrate; no per-row ownership)
playlists

id uuid pk, user_id uuid not null references auth.users on delete cascade
name text not null, kind text not null default 'user' (values: 'user' | 'liked')
created_at, updated_at timestamptz default now()
Partial unique index: unique (user_id) where kind = 'liked' — one Liked per user
RLS: all ops gated by auth.uid() = user_id
playlist_items

playlist_id uuid references playlists on delete cascade
song_id uuid references songs on delete cascade
added_at timestamptz default now()
pk: (playlist_id, song_id) — no duplicates
RLS: gate via exists (select 1 from playlists where id = playlist_id and user_id = auth.uid())
Triggers: bump playlists.updated_at on rename and on playlist_items insert/delete.

Migration: new file 20260520000001_playlists_and_global_songs.sql, wipe-and-recreate pattern matching 20260425000001. Comment: "Safe to run during testing (all data is discarded)."

Local (Room)
Bump DB version (destructive migration acceptable in dev). Add:

PlaylistEntity (id, userId, name, kind, createdAt, updatedAt)
PlaylistItemEntity (playlistId, songId, addedAt)
SongEntity: make rawContent nullable, add sourceUrl, ugTabId, albumCoverUrl, etc.
DAOs expose Flows for: playlists list (sorted updated_at desc), items of a playlist (added_at desc), set of liked source_urls, song by id.
On sign-out: clear all three tables.
Repository surface
PlaylistRepository:

observePlaylists(): Flow<List<Playlist>> — Liked always first (synthesized if not in DB yet)
observePlaylistItems(playlistId): Flow<List<Song>>
observeLikedSourceUrls(): Flow<Set<String>>
createPlaylist(name): Playlist
renamePlaylist(id, name), deletePlaylist(id) (no-op if Liked)
addSongToPlaylist(playlistId, sourceUrl, title, artist) — write-through: stub upsert songs → insert playlist_items → enqueue background hydration
removeSongFromPlaylist(playlistId, songId)
toggleLike(sourceUrl, title, artist) — convenience wrapping Liked
syncFromRemote() — pull on app start + on Library focus
SongRepository change: getTabSong keeps its current contract, but on success the caller (or a wrapper) upserts the hydrated row into the global songs table.

Hydration queue
A SongHydrationQueue (singleton, app-scoped SupervisorJob + Dispatchers.IO):

Semaphore-bounded parallelism (start at 4) so rapid likes don't hammer UG
Dedupes by sourceUrl (in-flight set)
Fire-and-forget; failures logged, no UI surface
UI
Bottom nav: unchanged (Home, Library).

Library screen — single uniform list:

Liked Songs row (pinned, no overflow menu) — auto-cover from first 4 liked songs' album_cover_url, "N songs"
User playlists, sorted updated_at desc — same row style with trailing ⋮ (Rename / Delete)
FAB: "+ New playlist" → tiny dialog with name field
Playlist detail screen:

Collapsing header: 2×2 auto-cover, name, "N songs", overflow (⋮) → Rename / Delete (hidden for Liked)
LazyColumn of song rows; tap → song screen; swipe-left to remove with 5s snackbar undo
Empty state: "No songs yet — like a song or add from any song page."
Song screen header: heart + + icons next to title. Heart toggles Liked (instant, no spinner). + opens the Add-to-playlist sheet.

Search result row: trailing heart (instant toggle). Long-press → Add-to-playlist sheet.

Add-to-playlist bottom sheet: top row "+ New playlist" (opens same name dialog, auto-checks the new one), then checkboxes per playlist. Instant per-checkbox write. Dismiss on backdrop or "Done".

Behavior rules
Heart-filled ⇔ song's source_url ∈ user's Liked items. Single Flow drives every heart in the app.
Liked playlist is synthesized in UI when no DB row exists; first like lazily creates the row.
Stub song open: SongScreen detects rawContent == null → runs existing getTabSong path → upserts hydration on success.
Sign-out: wipe Room, clear in-memory state.
Sync: pull on app start + on Library tab focus (compare updated_at); writes are write-through (Supabase first, then Room).
Out of scope for v1 (explicit no's)
Reorder, description, manual cover upload, sharing/public links, smart playlists (Recently Played, etc.), offline writes, realtime cross-device, edge function for save, name uniqueness, item count caps, follow/clone other users.
