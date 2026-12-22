import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSearchSuffixes,
  canonicalChordName,
  canonicalSourceUrl,
  deterministicSongId,
  isChordToken,
  normalizeChordName,
  normalizeText,
  sourceAliasKey,
} from "../src/domain/normalize.js";

test("normalization is stable across punctuation, accents, and whitespace", () => {
  assert.equal(normalizeText("  Déjà-Vu (Live)! "), "deja vu live");
});

test("chord name normalization maps half-diminished and common variants to canonical shape keys", () => {
  for (const variant of [
    "F#m7-5", "F#m7b5", "F#m7♭5", "F♯m7♭5", "F#ø7", "F#ø",
    "F#m7(b5)", "F#m7(-5)", "F#min7-5",
  ]) {
    assert.equal(canonicalChordName(variant), "F#m7b5");
    assert.equal(normalizeChordName(variant), "f#m7b5");
  }
  assert.equal(normalizeChordName("F#m7-5/C"), "f#m7b5/c");
  assert.equal(normalizeChordName("C°7"), "cdim7");
  assert.equal(normalizeChordName("Co7"), "cdim7");
  assert.equal(normalizeChordName("C°"), "cdim");
  assert.equal(normalizeChordName("C+"), "caug");
  assert.equal(normalizeChordName("G7+5"), "g7#5");
  assert.equal(normalizeChordName("CmM7"), "cmmaj7");
  assert.equal(normalizeChordName("CM7"), "cmaj7");
  assert.equal(normalizeChordName("C(add9)"), "cadd9");
  assert.equal(normalizeChordName("C6/9"), "c6/9");
});

test("chord token recognition accepts half-diminished and common variants while rejecting lyrics", () => {
  for (const chord of ["F#m7-5", "F#m7b5", "F#m7♭5", "F#ø7", "F#ø", "Cdim7", "Co7", "C°7", "Caug", "C+", "Dsus4", "Cadd9", "G7#5", "CmMaj7"]) {
    assert.equal(isChordToken(chord), true, chord);
  }
  for (const word of ["Do", "Go", "Co", "AM", "FM", "Amen", "Dad", "A-5", "Verse"]) {
    assert.equal(isChordToken(word), false, word);
  }
});

test("source identity ignores tracking parameters and fragments", () => {
  const first = "https://tabs.ultimate-guitar.com/tab/artist/song-chords-123?utm_source=x#video";
  const second = "https://tabs.ultimate-guitar.com/tab/artist/song-chords-123";
  assert.equal(canonicalSourceUrl(first), canonicalSourceUrl(second));
  assert.equal(deterministicSongId(first), deterministicSongId(second));
  assert.equal(sourceAliasKey(first), sourceAliasKey(second));
});

test("search records include word-boundary suffixes", () => {
  assert.deepEqual(buildSearchSuffixes("Hotel California Live"), ["hotel california live", "california live", "live"]);
});
