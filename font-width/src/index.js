/**
 * Width of a character sequence from a font file.
 *
 * The measurement is the unhinted layout advance in the font's design units.
 * It includes glyph advances, GPOS pair kerning and spacing, the legacy kern
 * table when the font has no GPOS kern feature, and the default Latin
 * substitutions that change which glyphs are used (including ligatures and
 * contextual alternates). Nothing is drawn.
 *
 * Scale to CSS pixels with `measureText(font, text) * fontSize / font.unitsPerEm`.
 * That matches a browser's layout width when kerning and common ligatures are
 * left at their defaults, letter-spacing is zero, and the element does not
 * request a special OpenType language.
 */

import { FontWidthError } from "./errors.js"
import { parseFontBytes } from "./parse.js"
import { measureGlyphs } from "./shape.js"

export { FontWidthError }

const cache = new WeakMap()

/**
 * @param {Uint8Array | ArrayBuffer} bytes TrueType or OpenType font bytes.
 * @returns {{ unitsPerEm: number }}
 */
export function parseFont(bytes) {
  return cachedParse(asBytes(bytes))
}

/**
 * @param {{ unitsPerEm: number } | Uint8Array | ArrayBuffer} font Parsed font or font bytes.
 * @param {string | Array<string | number>} text String, or a sequence of characters or code points.
 * @returns {number} Layout width in font design units.
 */
export function measureText(font, text) {
  return layout(font, text).width
}

/**
 * Per-glyph layout advances in design units, after substitution and kerning.
 * Their sum is `measureText`.
 *
 * @param {{ unitsPerEm: number } | Uint8Array | ArrayBuffer} font
 * @param {string | Array<string | number>} text
 * @returns {number[]}
 */
export function glyphAdvances(font, text) {
  return layout(font, text).advances
}

/**
 * Pen position of each input code point after shaping the whole string.
 * `start` and `end` are design units. A ligature is shared across the base
 * characters it replaced, and a combining mark occupies a zero-width slot.
 *
 * @param {{ unitsPerEm: number } | Uint8Array | ArrayBuffer} font
 * @param {string | Array<string | number>} text
 * @returns {{ index: number, character: string, start: number, end: number }[]}
 */
export function characterStops(font, text) {
  return layout(font, text).characters
}

/**
 * String index of the lyric character under the center of a chord.
 *
 * `left` is the chord's left edge in the lyric line's design units. The
 * center is half the chord's advance to the right of that edge, with the
 * chord advance scaled by `chordSize / lyricSize`. A center that lands on a
 * boundary belongs to the character that starts there. Past the end of the
 * line, the result is `lyrics.length`.
 *
 * @param {{ unitsPerEm: number } | Uint8Array | ArrayBuffer} font
 * @param {string | Array<string | number>} lyrics
 * @param {string | Array<string | number>} chord
 * @param {number} [left]
 * @param {{ lyricSize?: number, chordSize?: number }} [options]
 * @returns {number}
 */
export function chordCenterIndex(font, lyrics, chord, left = 0, options = {}) {
  const { lyricText, chordWidth, line } = chordLayout(font, lyrics, chord, options)
  const edge = Number.isFinite(left) ? left : 0
  return indexAt(line.characters, lyricText, edge + chordWidth / 2)
}

/**
 * Place a chord so its center lies on one lyric character.
 *
 * `centerIndex` is the character the center must sit on. The center is the
 * middle of that character's advance, and `left` is the chord's left edge
 * in the same design units. Changing the chord name or the size ratio moves
 * `left` and leaves the center on that character. A zero-width mark cannot
 * hold the center, so it stays on the nearest character that has width.
 *
 * @param {{ unitsPerEm: number } | Uint8Array | ArrayBuffer} font
 * @param {string | Array<string | number>} lyrics
 * @param {string | Array<string | number>} chord
 * @param {number} [centerIndex]
 * @param {{ lyricSize?: number, chordSize?: number }} [options]
 * @returns {{ left: number, center: number, index: number }}
 */
export function placeChordCenter(font, lyrics, chord, centerIndex = 0, options = {}) {
  const { lyricText, chordWidth, line } = chordLayout(font, lyrics, chord, options)
  const center = centerOf(line.characters, centerIndex)
  const left = center - chordWidth / 2
  return { left, center, index: indexAt(line.characters, lyricText, center) }
}

function chordLayout(font, lyrics, chord, options) {
  const lyricText = asString(lyrics)
  const chordText = asString(chord)
  const lyricSize = options.lyricSize ?? 1
  const chordSize = options.chordSize ?? lyricSize
  if (!(lyricSize > 0) || !(chordSize > 0)) {
    throw new FontWidthError("Lyric and chord sizes must be positive")
  }
  const parsed = unwrap(font)
  return {
    lyricText,
    line: measureGlyphs(parsed, lyricText),
    chordWidth: measureGlyphs(parsed, chordText).width * (chordSize / lyricSize),
  }
}

function centerOf(stops, centerIndex) {
  if (!stops.length) return 0
  const index = Number.isFinite(centerIndex) ? centerIndex : 0
  let chosen = stops[0]
  for (const stop of stops) {
    if (stop.index <= index) chosen = stop
    else break
  }
  const withWidth = stops.filter((stop) => stop.end > stop.start)
  if (chosen.end > chosen.start) return (chosen.start + chosen.end) / 2
  const before = withWidth.filter((stop) => stop.index <= chosen.index).at(-1)
  const after = withWidth.find((stop) => stop.index >= chosen.index)
  const target = before ?? after ?? chosen
  return (target.start + target.end) / 2
}

function indexAt(stops, lyrics, center) {
  for (const stop of stops) {
    if (center < stop.end) return stop.index
  }
  return lyrics.length
}

function layout(font, text) {
  const parsed = unwrap(font)
  return measureGlyphs(parsed, asString(text))
}

function unwrap(font) {
  if (isParsed(font)) return font._data
  if (font instanceof Uint8Array || font instanceof ArrayBuffer) return cachedParse(asBytes(font))._data
  throw new FontWidthError("Expected a parsed font or font bytes")
}

function cachedParse(bytes) {
  const existing = cache.get(bytes)
  if (existing) return existing
  const parsed = {
    unitsPerEm: 0,
    _data: parseFontBytes(bytes),
  }
  parsed.unitsPerEm = parsed._data.unitsPerEm
  cache.set(bytes, parsed)
  return parsed
}

function isParsed(font) {
  return Boolean(font && font._data && Number.isInteger(font.unitsPerEm))
}

function asBytes(input) {
  if (input instanceof Uint8Array) return input
  if (input instanceof ArrayBuffer) return new Uint8Array(input)
  throw new FontWidthError("Font data must be a Uint8Array or ArrayBuffer")
}

function asString(text) {
  if (typeof text === "string") return text
  if (!Array.isArray(text)) {
    throw new FontWidthError("Text must be a string or a sequence of characters")
  }
  let sequence = ""
  for (const item of text) {
    if (typeof item === "string") sequence += item
    else if (typeof item === "number" && Number.isInteger(item) && item >= 0 && item <= 0x10ffff) {
      sequence += String.fromCodePoint(item)
    } else {
      throw new FontWidthError("Each character must be a string or a Unicode code point")
    }
  }
  return sequence
}
