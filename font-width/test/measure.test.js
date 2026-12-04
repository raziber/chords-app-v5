import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import {
  FontWidthError,
  characterStops,
  chordCenterIndex,
  glyphAdvances,
  measureText,
  parseFont,
} from "../src/index.js"
import { buildFont } from "./sfnt.js"

const here = dirname(fileURLToPath(import.meta.url))

test("sums advances and adds legacy kerning once", () => {
  const bytes = buildFont({
    unitsPerEm: 1000,
    advances: [500, 600, 700],
    characters: [
      { code: 65, glyph: 1 },
      { code: 86, glyph: 2 },
    ],
    kern: [{ left: 1, right: 2, value: -40 }],
  })
  const font = parseFont(bytes)
  assert.equal(font.unitsPerEm, 1000)
  assert.equal(measureText(font, ""), 0)
  assert.equal(measureText(font, "A"), 600)
  assert.equal(measureText(font, "V"), 700)
  assert.equal(measureText(font, "AV"), 1260)
  assert.equal(measureText(font, "VA"), 1300)
  assert.equal(measureText(font, "B"), 500)
  assert.equal(measureText(bytes, ["A", "V"]), 1260)
  assert.equal(measureText(font, [65, 86]), 1260)
  assert.deepEqual(glyphAdvances(font, "AV"), [560, 700])
})

test("rejects fonts that are not a single sfnt", () => {
  assert.throws(() => parseFont(new Uint8Array(16)), FontWidthError)
  const woff = new Uint8Array(16)
  woff.set([0x77, 0x4f, 0x46, 0x46])
  assert.throws(() => parseFont(woff), /WOFF/)
  const collection = new Uint8Array(16)
  collection.set([0x74, 0x74, 0x63, 0x66])
  assert.throws(() => parseFont(collection), /collections/)
})

test("matches HarfBuzz advances for Latin Inter text", () => {
  const bytes = readFileSync(join(here, "../fixtures/Inter-Regular-latin.ttf"))
  const font = parseFont(bytes)
  assert.equal(font.unitsPerEm, 2048)
  const cases = {
    "": 0,
    A: 1413,
    AV: 2686,
    To: 2390,
    fi: 1254,
    ffi: 1932,
    "Hello, world!": 12111,
    "(A)": 2907,
    "(AA)": 4350,
    "->": 1954,
    "->->": 3908,
    "---": 2826,
    "f.": 1232,
    "A.": 2003,
    "T.": 1843,
    AVATAR: 7664,
    "The quick brown fox jumps over the lazy dog.": 44087,
    "e\u0301": 1194,
    é: 1194,
    café: 4232,
    "a\u0308o": 2378,
    "i\u0307": 496,
  }
  for (const [text, width] of Object.entries(cases)) {
    assert.equal(measureText(font, text), width, text)
    assert.equal(measureText(bytes, text), width, text)
  }
  assert.deepEqual(glyphAdvances(font, "AV"), [1273, 1413])
  const arrow = characterStops(font, "->")
  assert.deepEqual(
    arrow.map((stop) => [stop.character, stop.start, stop.end]),
    [
      ["-", 0, 977],
      [">", 977, 1954],
    ],
  )
  const accented = characterStops(font, "e\u0301")
  assert.equal(accented[0].end, 1194)
  assert.equal(accented[1].start, 1194)
  assert.equal(accented[1].end, 1194)
  assert.equal(chordCenterIndex(font, "->x", "A", 0), 0)
  assert.equal(chordCenterIndex(font, "->x", "AV", 0), 1)
  assert.deepEqual(glyphAdvances(font, "->"), [1954])
  assert.deepEqual(glyphAdvances(font, "(A)"), [747, 1413, 747])
  assert.deepEqual(glyphAdvances(font, "i\u0307"), [496, 0])
})

test("finds the lyric character under the chord center", () => {
  const bytes = buildFont({
    advances: [100, 500, 500],
    characters: [
      { code: 65, glyph: 1 },
      { code: 86, glyph: 2 },
    ],
    kern: [{ left: 1, right: 2, value: -100 }],
  })
  const font = parseFont(bytes)
  assert.deepEqual(
    characterStops(font, "AV").map((stop) => [stop.index, stop.start, stop.end]),
    [
      [0, 0, 400],
      [1, 400, 900],
    ],
  )
  assert.equal(chordCenterIndex(font, "AAAA", "A", 0), 0)
  assert.equal(chordCenterIndex(font, "AAAA", "AA", 0), 1)
  assert.equal(chordCenterIndex(font, "AAAA", "A", 2), 2)
  assert.equal(chordCenterIndex(font, "AAAA", "AA", 2), 3)
  assert.equal(chordCenterIndex(font, "AAAA", "AAAA", 2), 4)
  assert.equal(chordCenterIndex(font, "AAAA", "", 2), 2)
  assert.equal(chordCenterIndex(font, "", "A", 0), 0)
  assert.equal(chordCenterIndex(font, "AV", "AV", 0), 1)
  assert.equal(chordCenterIndex(font, "AAAA", "A", 0, { lyricSize: 10, chordSize: 20 }), 1)
  assert.throws(() => chordCenterIndex(font, "A", "A", 0, { lyricSize: 0 }), FontWidthError)
})
