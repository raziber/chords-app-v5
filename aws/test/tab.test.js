import test from "node:test";
import assert from "node:assert/strict";
import { isTabStaffLine, parseTabBlock, structureTabLines } from "../src/domain/tab.js";
import { parseContent } from "../src/domain/ug.js";

const sweetChildIntro = [
  "eb|---------------15----14------|-----------------15----14-----|",
  "Bb|-----15---------------------|-----15-----------------------|",
  "Gb|---------14-12-----14----14-|---------14-12-----14----14---|",
  "Db|---12-----------------------|---12-------------------------|",
  "Ab|----------------------------|------------------------------|",
  "Eb|----------------------------|------------------------------|",
];

test("keeps a string that contains a technique word and records that word", () => {
  const lines = [
    "eb|------------------10--10b--(10)---------------|",
    "Bb|-10-b-(10)8--10-b--------------full-----------|",
    "Gb|--------------------------------9-b-----------|",
    "Db|----------------------------------------------|",
    "Ab|----------------------------------------------|",
    "Eb|----------------------------------------------|",
  ];
  const [staff] = parseTabBlock(lines);
  assert.deepEqual(staff.staff.labels, ["eb", "Bb", "Gb", "Db", "Ab", "Eb"]);
  const bend = staff.staff.strings[1].marks.map((mark) => mark.text);
  assert.ok(bend.includes("full"));
});

test("keeps slide marks on the columns the ASCII uses", () => {
  const [staff] = parseTabBlock([
    "eb|-------------------------------------------------------------|",
    "Bb|---10---8--7-----10--8--7----10---8------10---8-----10-\\-8---|",
    "Gb|-------------------------------------9------------9----------|",
    "Db|-------------------------------------------------------------|",
    "Ab|-------------------------------------------------------------|",
    "Eb|-------------------------------------------------------------|",
  ]);
  const marks = staff.staff.strings[1].marks;
  const slide = marks[marks.length - 3];
  const next = marks[marks.length - 1];
  const glyph = marks[marks.length - 2];
  assert.equal(slide.text, "10");
  assert.equal(glyph.text, "\\");
  assert.equal(next.text, "8");
  assert.equal(glyph.column - slide.column, 3);
  assert.equal(next.column - glyph.column, 2);
});

test("recognizes standard, bass, and alternate-tuning staff lines", () => {
  assert.equal(isTabStaffLine("e|---0---1---|"), true);
  assert.equal(isTabStaffLine("Eb|----------------|"), true);
  assert.equal(isTabStaffLine("Bb|-----15----------| (x2)"), true);
  assert.equal(isTabStaffLine("G|---------0---------|"), true);
  assert.equal(isTabStaffLine("Hello there"), false);
  assert.equal(isTabStaffLine("C       G"), false);
  assert.equal(isTabStaffLine("[Intro]"), false);
});

test("parses Sweet Child-style intro marks, bars, and half-step labels", () => {
  const [staff] = parseTabBlock(sweetChildIntro);
  assert.deepEqual(staff.staff.labels, ["eb", "Bb", "Gb", "Db", "Ab", "Eb"]);
  assert.equal(staff.staff.strings[0].marks[0].text, "15");
  assert.equal(staff.staff.strings[2].marks.map((mark) => mark.text).join(" "), "14 12 14 14 14 12 14 14");
  assert.ok(staff.staff.bars.length >= 2);
  assert.equal(staff.lines.length, 6);
});

test("splits repeated staves and keeps a trailing repeat marker", () => {
  const lines = [
    ...sweetChildIntro,
    ...sweetChildIntro.map((line, index) => (index === 5 ? `${line} x2` : line)),
  ];
  const staves = parseTabBlock(lines);
  assert.equal(staves.length, 2);
  assert.equal(staves[1].staff.repeat, "x2");
});

test("attaches chords above a staff and syncs spaced lyrics", () => {
  const lines = structureTabLines([
    { type: "chords", chords: [{ chord: "C", position: 4 }, { chord: "G", position: 16 }] },
    { type: "lyrics", text: "e|---0-------3-------|" },
    { type: "lyrics", text: "B|---1-------0-------|" },
    { type: "lyrics", text: "G|---0-------0-------|" },
    { type: "lyrics", text: "D|---2-------0-------|" },
    { type: "lyrics", text: "A|---3-------2-------|" },
    { type: "lyrics", text: "E|-----------3-------|" },
    { type: "lyrics", text: "Hold     on" },
    { type: "lyrics", text: "(x2)" },
  ]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].type, "tab");
  assert.deepEqual(lines[0].chords, [{ chord: "C", position: 4 }, { chord: "G", position: 16 }]);
  assert.equal(lines[0].lyrics.placement, "below");
  assert.equal(lines[0].lyrics.synced, true);
  assert.deepEqual(lines[0].lyrics.tokens.map((token) => token.text), ["Hold", "on"]);
  assert.equal(lines[0].repeat, "x2");
});

test("keeps unsynced neighboring lyrics as captions", () => {
  const lines = structureTabLines([
    { type: "lyrics", text: "Play the intro quietly" },
    ...sweetChildIntro.map((text) => ({ type: "lyrics", text })),
    { type: "lyrics", text: "(x2)" },
  ]);
  assert.equal(lines[0].lyrics.text, "Play the intro quietly");
  assert.equal(lines[0].lyrics.synced, false);
  assert.equal(lines[0].repeat, "x2");
});

test("parser stores structured tab blocks from UG content", () => {
  const section = parseContent(`[Intro]\n[tab]\n${sweetChildIntro.join("\n")}\n[/tab]`)[0];
  const tab = section.lines.find((line) => line.type === "tab");
  assert.equal(tab.staff.labels[0], "eb");
  assert.equal(tab.staff.strings.length, 6);
  assert.equal(tab.lines.length, 6);
});

test("chord-bearing tab blocks still keep chord lines and structure the staff", () => {
  const section = parseContent("[Verse]\n[tab][ch]C[/ch]     [ch]G[/ch]\ne|---0-------3-------|\nB|---1-------0-------|\nG|---0-------0-------|\nD|---2-------0-------|\nA|---3-------2-------|\nE|-----------3-------|[/tab]")[0];
  const tab = section.lines.find((line) => line.type === "tab");
  assert.deepEqual(tab.chords.map((chord) => chord.chord), ["C", "G"]);
  assert.equal(tab.staff.strings[0].marks[0].text, "0");
});

test("attaches plain-text half-diminished and variant chord lines above a staff", () => {
  const lines = structureTabLines([
    { type: "lyrics", text: "   F#m7-5    F#ø7    B7#5" },
    ...sweetChildIntro.map((text) => ({ type: "lyrics", text })),
  ]);
  assert.equal(lines.length, 1);
  assert.deepEqual(lines[0].chords, [
    { chord: "F#m7-5", position: 3 },
    { chord: "F#ø7", position: 13 },
    { chord: "B7#5", position: 21 },
  ]);
});
