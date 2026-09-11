# AGENTS.md

`chords-app-v5` — native Android app for browsing, searching, saving, and managing song chords. It should feel like a polished consumer music app, not a technical utility.

When this file is silent, follow the existing code, then framework defaults. This file only covers what's specific to this project or easy to get wrong. **Where this file and the README / docs disagree, this file wins** — see "Stale docs" below.

## Stack

Kotlin · Jetpack Compose · MVVM · Navigation Compose · Hilt · Room · DataStore · Coroutines/Flow.

Networking is **Supabase** (Auth / PostgREST / Edge Functions) over the **Ktor** Android engine — _not_ Retrofit, despite README references. Don't add Retrofit or a competing UI/DI/database/networking/state-management approach without a strong, stated reason.

## Codebase orientation

### Entry points

- `app/.../ChordsApplication.kt` — Hilt `Application`.
- `app/.../MainActivity.kt` — launcher; installs Compose theme, calls `ChordsNavGraph()`.
- `app/.../ui/navigation/ChordsNavGraph.kt` — `NavHost`, destinations, auth redirects, bars, route-scoped effects.
- `app/.../ui/navigation/Routes.kt` — central route + argument-name constants.

### Chord & lyric pipeline (core product concern)

The pipeline spans the Android app **and** the Supabase edge functions in `supabase/functions/` (backend source lives in this repo but is not in the APK).

- **Raw acquisition:** `data/remote/UgWebViewFetcher.kt` — loads UG in a hidden WebView, extracts runtime `window.UGAPP.store.page.data`.
- **Parsing:** `supabase/functions/_shared/ug.ts` — `parseContent` splits raw markup into sections, chord/lyric/tab lines; `parseChordLine` records each chord's visual character index.
- **Caching boundary:** `supabase/functions/get-song/index.ts` — turns the page snapshot into a `ParsedSong`, caches it, returns cached rows when `CONTENT_VERSION` matches.
- **Serialization:** `data/remote/ParsedSongDto.kt` (+ `ParsedSongDtoMappers.kt`) — DTO contract and Room (de)serialization.
- **Transposition:** `domain/music/ChordTransposer.kt` — roots, suffix-preserving chords, slash bass, keys, raw `[ch]` tags.
- **Layout + rendering:** `ui/screen/song/SongScreen.kt` — pairs adjacent chord/lyric rows, resolves post-transpose collisions, maps char positions to canvas coords, draws chords/tabs/hit-targets and chord-shape diagrams.
- **Content selection:** `ui/screen/song/SongViewModel.kt` — URL arg ⇒ UG hydration; non-URL arg ⇒ treated as Room song ID, tries cached parsed content first.

### Data layer

- Room DB: `data/local/AppDatabase.kt` (songs, playlists, playlist-items) with DAOs `SongDao` / `PlaylistDao` / `PlaylistItemDao`.
- Repo coordinator: `data/repository/SupabaseSongRepository.kt` — orchestrates Room, Supabase, edge functions, UG WebView, hydration, search merging, chord-shape lookup.
- DI: `di/RepositoryModule.kt` binds interfaces to the three production Supabase impls; `di/DatabaseModule.kt` builds Room. **No mock/fake repo, build flavor, or runtime data-source swap exists.**
- Supabase creds read from `local.properties` in `app/build.gradle.kts`.
- Schema: `supabase/migrations/` (global song catalog, playlists + RLS, chord-shape catalog, and the `treble_to_bass` shape-order invariant).

### Fragile areas — read before touching

- **Chord layout assumes monospace.** `SongScreen.kt` uses one fixed character width for layout, drawing, _and_ tap targets, and assumes adjacent `ChordLineDto`/`LyricsLineDto` pairs. This is intentional; don't "fix" it without reworking all three together.
- **UG string order is treble-to-bass.** Chord-shape arrays and `listCapos` (`SongScreen.kt`) deliberately reverse frets and barre indices for display. Covered by `ChordShapeDisplayTest.kt`.
- **`CONTENT_VERSION` gating** (`get-song/index.ts`): bump it whenever parser behavior changes, or stale `parsed_content` keeps bypassing the new parser.
- **Parser quirks** (`_shared/ug.ts`): discards content before the first exact `[Intro]`; treats chord-bearing `[tab]` blocks as normal lines; stores markup-free visual positions.
- **Hidden WebView fetch** (`UgWebViewFetcher.kt`): mutex-serialized, main-thread, by necessity — plain HTTP can't pass UG's Cloudflare challenge or reach hydrated state.
- **Upserts are deliberate**: `SongDao`/`PlaylistDao` use true `@Upsert`; REPLACE-style writes would cascade-delete playlist membership. `SongUpsertDto` omits the song ID so conflict updates can't rewrite the PK.
- **Dedup identity** (`domain/model/SearchResultDedup.kt`): normalized UG slug + transcription type — not tab ID or URL.
- **Search pagination** (`SupabaseSongRepository.kt`): page 1 emits fast DB results, then a merged DB/UG result; later pages are UG-only. This is the documented historical bug cluster — see `docs/bugs/SEARCH_BUGS.md`.
- **Variant switching** (`SongVersions.kt`, `ChordsNavGraph.kt`): cross-instrument choices are JSON-encoded into navigation because UG's next page may drop the type list; the switch replaces the current destination. Careless changes silently grow the back stack or collapse the switcher.
- **Destructive migration is ON.** `DatabaseModule.kt` uses `fallbackToDestructiveMigration` — a DB version bump without a migration deletes all local user data. Add a real migration when changing schema.

### Stale docs — do not trust

- `README.md` — Retrofit placeholder and "not implemented" list don't match the codebase.
- `docs/ug-integration.md` — describes old static `data-content` extraction; current path is hydrated WebView state.
- `tuner_references/claude/` — uncompiled prototype outside `app/src`; its activities/tuner classes are not app entry points.

## Architecture

Dependencies point inward: `UI → Domain ← Data`. Domain stays free of Compose, Room, Android UI, and concrete data classes.

| Belongs in | What                                                         |
| ---------- | ------------------------------------------------------------ |
| domain     | repository **interfaces**, use cases, domain models          |
| data       | repository **implementations**, Room entities, Supabase DTOs |
| ui         | Composables, ViewModels, navigation                          |

- Convert entities/DTOs to domain models at the data boundary; never let a Room entity or a Supabase DTO escape the data layer.
- No DB/network from Composables; no business logic in Composables.
- Add an interface or use case only when it draws a real boundary or holds domain behavior.

## ViewModels & state

One ViewModel per screen unless the existing design needs otherwise. Expose immutable state, keep mutable flows private, use `viewModelScope`, hold no UI/Context refs, never `GlobalScope`. Use explicit screen-state models and separate persistent state from one-time effects (navigation, transient messages):

```kotlin
data class ExampleUiState(
    val isLoading: Boolean = false,
    val items: List<Item> = emptyList(),
    val errorMessage: String? = null,
)
```

## Search

Debounce expensive work; cancel obsolete searches when newer input supersedes them; don't fire a request per keystroke; keep input responsive. Don't clear useful results just because a load started. Mind the merge/pagination quirks noted above.

## UI direction

Optimize for readability and one-handed use; preserve vertical space for lyrics/chords; keep primary actions obvious; support dark theme. Account for long titles/artist names, missing artwork, narrow screens, slow loading, non-English text, and RTL. Don't add complexity just to make a screen look complete.

## Security

Never commit or log secrets: API keys, tokens, passwords, signing keys, service-account files, Supabase creds, private backend config, or user data. Use `local.properties` for sensitive values. Treat licensing, attribution, and provider ToS for song/chord data as hard constraints.

## Validation

Use the Gradle wrapper, not a global Gradle. Run the narrowest relevant check first.

```powershell
.\gradlew.bat assembleDebug        # build
.\gradlew.bat testDebugUnitTest    # unit tests
.\gradlew.bat lintDebug            # lint
```

Prioritize unit tests for: use cases, repositories, data mappings, the UG parser, chord positioning/transposition, search ranking/dedup, ViewModel state. Key existing tests: `ChordTransposerTest.kt`, `ChordShapeDisplayTest.kt`. Use instrumented/Compose tests for Room, navigation, and rendered UI.

### Regression-test rule

When fixing a user-reported defect or changing an established behavior, add the narrowest useful regression test in the same change whenever the behavior can be tested deterministically. Prefer a unit test for pure logic or a ViewModel/repository boundary; use an instrumented or Compose test when UI interaction is the behavior under test. If an automated test is genuinely impractical (for example, a third-party WebView lifecycle), document why and still test the closest deterministic boundary. Running the existing suite alone is not a substitute for new coverage.

Don't weaken or delete tests to get a pass. Never claim a check ran when it didn't — state explicitly when something couldn't run (missing SDK, device, credential, etc.).

## Device run

Required **only after changes affecting runtime behavior or the build** (not comment/doc/test-only edits).

```powershell
adb devices                  # need an entry in state `device`
.\scripts\run-debug.ps1      # deploy + launch
```

If a usable device is connected, run the script and confirm launch. If none is connected, skip it (not a failure). In your final response state exactly one: script succeeded / script failed (with the failure) / skipped, no device connected. Never claim the app was installed or launched unless the script actually succeeded.

## Working norms

Make the smallest coherent change that fully solves the task. Don't refactor unrelated code, reformat unrelated files, upgrade unrelated dependencies, or change public interfaces / stored-data formats silently. Before adding a dependency, check whether existing ones cover it. When requirements are incomplete, infer intent from existing code and product direction, prefer reversible decisions, and disclose important assumptions in your final response.
