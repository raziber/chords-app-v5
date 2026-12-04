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
