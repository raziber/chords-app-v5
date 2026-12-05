# Font width

Measures the layout width of a Latin character sequence from a `.ttf` or `.otf` file.

`measureText(font, text)` returns that width in the font's design units. The font is either the file bytes or the object returned by `parseFont`. `text` is a string, or a sequence of characters or Unicode code points.

The width is the sum of glyph advances after OpenType substitution and positioning. That includes:

- advance widths from `hmtx` (side bearings are already inside those advances)
- default Latin substitutions that change the glyphs, including ligatures and contextual alternates (`ccmp`, `locl`, `liga`, `clig`, `rlig`, `calt`, `rclt`)
- GPOS kerning and single-glyph spacing (`kern`, `dist`)
- the legacy `kern` table when the font has no GPOS `kern` feature

Nothing is drawn. Outlines, hinting, and pixel device deltas are not used. A variable font is measured at its default instance. The whole sequence is one left-to-right Latin run, using the font's `latn` default language (or `DFLT` when there is no Latin script).

```js
import { measureText, parseFont } from "./src/index.js"

const font = parseFont(bytes)
const units = measureText(font, "Hello")
const pixels = (units * fontSize) / font.unitsPerEm
```

`pixels` is the layout width a browser uses for line breaking when kerning and common ligatures stay at their defaults and letter-spacing is zero. Set a box to that width and the text occupies it. Glyphs can still paint slightly outside the box when their outlines overhang the advance, which is the same thing a browser does. Browsers may then round the used width by a fraction of a device pixel.

Open the live check with `npm run demo` and visit `http://localhost:5174/demo/`. The box width comes only from `measureText`, and it updates as you type.

`glyphAdvances(font, text)` returns each shaped glyph's advance. The text width is their sum.

`characterStops(font, text)` returns the pen position of every input character in that shaped line. A ligature's advance is shared by the base characters it replaced. A combining mark keeps a zero-width slot, so the accent does not move the next letter.

`placeChordCenter(font, lyrics, chord, centerIndex, { lyricSize, chordSize })` places a chord so its center lies on one lyric character. The center is the middle of that character's advance. The result is `{ left, center, index }`: `left` is the chord's left edge in the lyric line's design units, and `index` is the character under the center. A wider chord, or a larger chord size, moves `left` and leaves the center on the same character. A zero-width mark cannot hold the center, so it stays on the nearest character that has width.

`chordCenterIndex(font, lyrics, chord, left, options)` answers the other direction. `left` is the chord's left edge in those same units, and the result is the lyric character under the center.

The demo page draws that, then lays out the bundled demo song. Choose Inter, Roboto Mono, or Open Sans, and separate lyric and chord sizes. Keep the start or keep the center when those sizes differ.

`chordLyricAnchors(font, lyrics, chords, options)` records a chart line against the lyrics. Each chord keeps its column, plus `start` and `center`. Both are `{ index, offset }`: a lyric character, and how far through that character's advance the point sits. `lyricAnchorX(stops, anchor)` turns a saved point back into design units for whatever font is current, so the chord stays over the same part of the same character.

If a used layout lookup is not implemented, including cursive attachment, measurement throws `FontWidthError` instead of returning a short width. WOFF, WOFF2, and font collections are not accepted.
