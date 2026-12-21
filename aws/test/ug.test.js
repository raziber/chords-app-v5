import test from "node:test";
import assert from "node:assert/strict";
import { parseContent, parsePageData, parseStrummings } from "../src/domain/ug.js";

test("parser preserves leading info before Intro and keeps markup-free chord positions", () => {
  const sections = parseContent("Capo 5\r\n[ch]Cadd9[/ch] = x32033\r\n\r\n[Intro]\r\n  [ch]Am[/ch] [ch]G[/ch]\r\n[Verse 1]\r\nHello");
  assert.deepEqual(sections[0], {
    name: "",
    kind: "info",
    lines: [
      { type: "lyrics", text: "Capo 5" },
      { type: "lyrics", text: "Cadd9 = x32033" },
    ],
  });
  assert.equal(sections[1].name, "Intro");
  assert.deepEqual(sections[1].lines[0], {
    type: "chords",
    chords: [{ chord: "Am", position: 2 }, { chord: "G", position: 5 }],
  });
  assert.equal(sections[2].name, "Verse 1");
  assert.equal(sections[2].lines.at(-1).text, "Hello");

  const blankPreamble = parseContent("\r\n\r\n[Intro]\r\n[ch]C[/ch]");
  assert.equal(blankPreamble.length, 1);
  assert.equal(blankPreamble[0].name, "Intro");
});

test("chord-bearing tab blocks are parsed as normal song lines", () => {
  const section = parseContent("[Verse]\n[tab][ch]C[/ch]\nhello[/tab]")[0];
  assert.deepEqual(section.lines.filter((line) => line.type !== "empty"), [
    { type: "chords", chords: [{ chord: "C", position: 0 }] },
    { type: "lyrics", text: "hello" },
  ]);
});

test("page snapshot keeps the UG denuminator compatibility quirk", () => {
  assert.deepEqual(parseStrummings([{ part: "Verse", denuminator: 8, bpm: 92, measures: [{ measure: 4 }] }]), [
    { part: "Verse", denominator: 8, bpm: 92, is_triplet: false, measures: [4] },
  ]);
  const song = parsePageData({
    sourceUrl: "https://tabs.ultimate-guitar.com/tab/a/b-chords-1",
    pageData: { tab: { id: 1, song_name: "B", artist_name: "A" }, tab_view: { wiki_tab: { content: "[Intro]" } } },
  });
  assert.equal(song.id, "1");
  assert.equal(song.title, "B");
});
