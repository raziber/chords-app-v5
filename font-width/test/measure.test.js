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
  chordLyricAnchors,
  lyricAnchorX,
  placeChordCenter,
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
  const onHyphen = placeChordCenter(font, "->x", "AVATAR", 0)
  const onGreater = placeChordCenter(font, "->x", "AVATAR", 1)
  assert.equal(onHyphen.index, 0)
  assert.equal(onGreater.index, 1)
  assert.equal(chordCenterIndex(font, "->x", "AVATAR", onHyphen.left), 0)
  assert.equal(chordCenterIndex(font, "->x", "AVATAR", onGreater.left), 1)
  assert.equal(placeChordCenter(font, "e\u0301x", "A", 1).index, 0)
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
  const onThird = placeChordCenter(font, "AAAA", "AAAA", 2)
  assert.equal(onThird.index, 2)
  assert.equal(onThird.center, 1250)
  assert.equal(onThird.left, 250)
  assert.equal(chordCenterIndex(font, "AAAA", "AAAA", onThird.left), 2)
  const wider = placeChordCenter(font, "AAAA", "A", 2, { lyricSize: 10, chordSize: 20 })
  assert.equal(wider.index, 2)
  assert.equal(wider.center, 1250)
  assert.equal(wider.left, 750)
  const onFirst = placeChordCenter(font, "AAAA", "AAAA", 0)
  assert.equal(onFirst.index, 0)
  assert.equal(onFirst.left, -750)
  assert.equal(placeChordCenter(font, "AAAA", "", 2).left, 1250)
  assert.equal(placeChordCenter(font, "", "A", 0).index, 0)
  const onV = placeChordCenter(font, "AV", "AAAA", 1)
  assert.equal(onV.index, 1)
  assert.equal(onV.center, 650)
  assert.equal(chordCenterIndex(font, "AV", "AAAA", onV.left), 1)
  assert.throws(() => placeChordCenter(font, "A", "A", 0, { lyricSize: 0 }), FontWidthError)
})

test("saves a chord start and center as points on the lyrics", () => {
  const bytes = buildFont({
    advances: [100, 500, 400],
    characters: [
      { code: 65, glyph: 1 },
      { code: 66, glyph: 2 },
    ],
  })
  const font = parseFont(bytes)
  const placed = chordLyricAnchors(font, "AAAA", [
    { chord: "B", position: 0 },
    { chord: "B", position: 2 },
  ])
  assert.deepEqual(placed.chords[0], {
    chord: "B",
    column: 0,
    start: { index: 0, offset: 0 },
    center: { index: 0, offset: 0.4 },
  })
  assert.deepEqual(placed.chords[1].start, { index: 2, offset: 0 })
  assert.deepEqual(placed.chords[1].center, { index: 2, offset: 0.4 })
  const stops = characterStops(font, "AAAA")
  assert.equal(lyricAnchorX(stops, placed.chords[1].center), 1200)
  const wider = chordLyricAnchors(font, "AAAA", [{ chord: "B", position: 0 }], { lyricSize: 10, chordSize: 20 })
  assert.deepEqual(wider.chords[0].center, { index: 0, offset: 0.8 })
  assert.deepEqual(wider.chords[0].start, { index: 0, offset: 0 })
  const marked = parseFont(buildFont({
    advances: [100, 500, 0],
    characters: [
      { code: 65, glyph: 1 },
      { code: 0x0301, glyph: 2 },
    ],
  }))
  const withMark = chordLyricAnchors(marked, "A\u0301A", [{ chord: "A", position: 1 }])
  assert.deepEqual(withMark.chords[0].start, { index: 2, offset: 0 })
})
