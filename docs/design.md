# Design language

A short note. The code is the source of truth — this file captures *intent* so future changes stay coherent.

## Mood

Songs around the campfire. Dark warm browns for the night sky, ember/amber for firelight, soft cream for text. Quiet, polished, low-friction — never sterile, never neon.

## Source of truth

Do not duplicate values here. Read them in source:

- Palette: `app/src/main/java/com/raziber/chordsapp/ui/theme/Color.kt`
- Typography: `app/src/main/java/com/raziber/chordsapp/ui/theme/Type.kt`
- Scheme + system bars: `app/src/main/java/com/raziber/chordsapp/ui/theme/Theme.kt`
- System window/status bar fallback: `app/src/main/res/values/themes.xml`, `app/src/main/res/values/colors.xml`

## Color recipes

Reach for the `MaterialTheme.colorScheme` role, never the underlying `Color`.

- `background` — the night beyond the fire. Scaffold backdrop only.
- `surface` — the main panel. Top app bar, bottom nav, plain screens.
- `surfaceVariant` — gently lifted tile. Search field, list-row cards, song header card.
- `primary` (Ember) — focal accent. Wordmark, selected nav label, chord lines, section labels, key icons.
- `primaryContainer` / `onPrimaryContainer` — the small "glow" pills (votes count, meta chips, selected nav indicator).
- `onSurface` — body text on dark.
- `onSurfaceVariant` — secondary text, hints, placeholders, icon tints in resting state.
- `outlineVariant` — thin section rules inside the song.
- `error` — themed, never hardcoded.

If a screen feels flat, lift one layer to `surfaceVariant` rather than introducing a new color.

## Typography recipes

- Serif (set on display/headline/title in `Type.kt`) — anything that should feel like a songbook: wordmarks, song titles, section labels, screen headings.
- Sans (body/label) — running text, search input, list subtitles, chips, buttons.
- Monospace — chord lines, lyrics, tab blocks. Required for column alignment of chords above lyrics.

Use `MaterialTheme.typography.*` styles. Don't set `FontFamily` inline except for monospace (chord/lyric/tab rendering).

## Patterns

- **Pill search field** — filled `TextField` with `CircleShape`, transparent indicators, `surfaceVariant` container, leading magnifier in `onSurfaceVariant`. See `HomeScreen.SearchField`.
- **Row card** — `Surface` with `RoundedCornerShape(16.dp)`, `surfaceVariant` color, `tonalElevation = 0.dp`, content row with `weight(1f)` title column + trailing chip. See `HomeScreen.SongRow`.
- **Meta chip** — `Surface(shape = CircleShape, color = primaryContainer)` with `labelMedium` `onPrimaryContainer` text, 12.dp × 6.dp padding. Used for vote counts and song metadata. See `SongScreen.MetaChip`.
- **Section rule** — thin `HorizontalDivider` in `outlineVariant` followed by an ember `labelLarge` SemiBold label. See `SongScreen.SectionLabel`.
- **Empty state** — centered 56.dp ember outlined icon, `headlineSmall` title, `bodyMedium` `onSurfaceVariant` hint, all `TextAlign.Center`. See `LibraryScreen` and `SettingsScreen`.

When a new screen needs one of these, copy the pattern — do not invent a new shape, radius, or container color without a reason.

## Don'ts

- No hardcoded color literals in screen code. Add a semantic name to `Color.kt` and a role in `Theme.kt` if you need a shade that doesn't exist.
- No `FontFamily.Serif`/`SansSerif` set inline. Pick a typography style; the family is part of the style.
- No light-mode override. The app is intentionally dark — `Theme.kt` always returns the campfire scheme.
- No high-elevation shadows. Lift contrast with `surfaceVariant`, not shadow.
- No new corner radii without a reason. Tiles use 16.dp, header cards 20.dp, pills `CircleShape`.
- No saturated reds/blues/greens. Errors use the theme's warm-red.
