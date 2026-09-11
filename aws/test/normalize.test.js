import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSearchSuffixes,
  canonicalSourceUrl,
  deterministicSongId,
  normalizeText,
  sourceAliasKey,
} from "../src/domain/normalize.js";

test("normalization is stable across punctuation, accents, and whitespace", () => {
  assert.equal(normalizeText("  Déjà-Vu (Live)! "), "deja vu live");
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
