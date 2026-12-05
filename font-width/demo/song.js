/**
 * The whole song bundled with the app, in the catalog shape.
 * Each chord `position` is the chart column where its left edge starts.
 *
 * The catalog database is not reachable from this environment.
 */
export const song = {
  id: "demo-midnight",
  title: "Get Lucky (feat. Pharrell Williams and Nile Rodgers)",
  artist: "Daft Punk",
  tonality: "Am",
  capo: 0,
  sections: [
    {
      name: "Intro",
      lines: [
        { type: "chords", chords: [{ chord: "Am7", position: 0 }, { chord: "F", position: 7 }, { chord: "C", position: 13 }, { chord: "G", position: 20 }] },
        { type: "empty" },
      ],
    },
    {
      name: "Verse",
      lines: [
        { type: "chords", chords: [{ chord: "Am7", position: 0 }, { chord: "F", position: 12 }] },
        { type: "lyrics", text: "Paper moons above the street" },
        { type: "empty" },
        { type: "chords", chords: [{ chord: "C", position: 0 }, { chord: "G", position: 15 }] },
        { type: "lyrics", text: "A quiet rhythm finds its feet" },
      ],
    },
    {
      name: "Chorus",
      lines: [
        { type: "chords", chords: [{ chord: "F", position: 0 }, { chord: "C", position: 9 }, { chord: "G", position: 16 }, { chord: "Am7", position: 24 }] },
        { type: "lyrics", text: "We turn the room into a song" },
      ],
    },
  ],
}
