/**
 * One chorded lyric line, in the catalog shape: each chord's `position`
 * is the chart column where its left edge starts.
 *
 * This is the verse from the song bundled in the app. The catalog database
 * was not readable from this environment.
 */
export const songLine = {
  title: "Get Lucky (feat. Pharrell Williams and Nile Rodgers)",
  artist: "Daft Punk",
  section: "Verse",
  lyrics: "Paper moons above the street",
  chords: [
    { chord: "Am7", position: 0 },
    { chord: "F", position: 12 },
  ],
}
