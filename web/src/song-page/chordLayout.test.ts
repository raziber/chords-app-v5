import { describe, expect, it } from "vitest";
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from "node:fs";
import { characterStops, lyricAnchorX, measureText, parseFont } from "@chords/font-width";
import { layoutChordRows, saveChordAnchors } from "./chordLayout";

const roboto = parseFont(readFileSync(new URL("../../../font-width/fixtures/RobotoMono-Regular.ttf", import.meta.url)));
const inter = parseFont(readFileSync(new URL("../../../font-width/fixtures/Inter-Regular-latin.ttf", import.meta.url)));
const cousine = parseFont(readFileSync(new URL("../../../font-width/fixtures/Cousine-Hebrew.ttf", import.meta.url)));
const openSans = parseFont(readFileSync(new URL("../../../font-width/fixtures/OpenSans-Regular.ttf", import.meta.url)));
const assistant = parseFont(readFileSync(new URL("../../../font-width/fixtures/Assistant-Regular.ttf", import.meta.url)));

const lyrics = "Paper moons above the street";

describe("saved chord anchors", () => {
  it("records the start and center from the default font", () => {
    const saved = saveChordAnchors(roboto, lyrics, [
      { chord: "Am7", position: 0 },
      { chord: "F", position: 12 },
    ]);

    expect(saved[0].start).toEqual({ index: 0, offset: 0 });
    expect(saved[0].center.index).toBeGreaterThan(0);
    expect(saved[1].start.index).toBe(12);
    expect(saved[1].start.offset).toBe(0);
  });

  it("keeps the saved center on the same character when the font and chord size change", () => {
    const saved = saveChordAnchors(roboto, lyrics, [{ chord: "Am7", position: 0 }]);
    const fitted = layoutChordRows(inter, lyrics, saved, ["Am7"], 22, 22, false, 800, true);
    const larger = layoutChordRows(inter, lyrics, saved, ["Am7"], 22, 40, false, 800, true);
    const fittedChord = fitted[0].chords[0];
    const largerChord = larger[0].chords[0];

    expect(fittedChord.center).toEqual(saved[0].center);
    expect(largerChord.left + largerChord.width / 2).toBeCloseTo(fittedChord.left + fittedChord.width / 2, 5);
    const stops = characterStops(inter, lyrics);
    expect(lyricAnchorX(stops, saved[0].center) * (22 / inter.unitsPerEm)).toBeCloseTo(fittedChord.left + fittedChord.width / 2, 5);
  });

  it("measures Hebrew lyrics in Assistant Regular", () => {
    expect(measureText(assistant, "שלום")).toBe(1910);
    expect(measureText(assistant, "Am")).toBeGreaterThan(0);
  });

  it("keeps a Hebrew chord on the reader's column and on that character in another font", () => {
    const text = "מילים לשיר";
    const saved = saveChordAnchors(cousine, text, [
      { chord: "D", position: 1 },
      { chord: "Cm", position: 4 },
    ], true);
    const cell = 1229 * (20 / cousine.unitsPerEm);
    const row = layoutChordRows(cousine, text, saved, ["D", "Cm"], 20, 20, true, 400, true);
    const chord = row[0].chords[0];

    expect(chord.left + chord.width).toBeCloseTo(row[0].box - 8 * cell, 4);
    const projected = layoutChordRows(openSans, text, saved, ["D", "Cm"], 20, 28, true, 400, true);
    const distance = lyricAnchorX(characterStops(openSans, text), saved[0].center) * (20 / openSans.unitsPerEm);
    const moved = projected[0].chords[0];
    const inserted = projected[0].gaps.filter(gap => gap.index <= saved[0].center.index).reduce((sum, gap) => sum + gap.width, 0);
    expect(moved.center).toEqual(saved[0].center);
    expect(moved.left + moved.width / 2).toBeCloseTo(projected[0].box - distance - inserted, 4);
  });

  it("opens the lyric between two chords that would overlap", () => {
    const word = "disproportionatelylongword";
    const saved = saveChordAnchors(roboto, word, [
      { chord: "Am7", position: 1 },
      { chord: "Fmaj7", position: 3 },
    ]);
    const row = layoutChordRows(roboto, word, saved, ["Am7", "Fmaj7"], 22, 22, false, 800, true)[0];
    const [first, second] = [...row.chords].sort((left, right) => left.left - right.left);

    expect(row.gaps.length).toBeGreaterThan(0);
    expect(second.left).toBeGreaterThanOrEqual(first.left + first.width + 4 - 0.01);
    const inserted = row.gaps.filter((gap) => gap.index <= second.center.index).reduce((sum, gap) => sum + gap.width, 0);
    const stops = characterStops(roboto, word);
    const center = lyricAnchorX(stops, second.center) * (22 / roboto.unitsPerEm);
    expect(second.left + second.width / 2).toBeCloseTo(center + inserted, 4);
  });

  it("leaves a line unchanged when the chords already clear each other", () => {
    const saved = saveChordAnchors(roboto, lyrics, [
      { chord: "Am7", position: 0 },
      { chord: "F", position: 12 },
    ]);
    const row = layoutChordRows(roboto, lyrics, saved, ["Am7", "F"], 22, 22, false, 800, true)[0];
    expect(row.gaps).toEqual([]);
  });

  it("separates Hebrew chords that would stack on the right", () => {
    const names = ["Gm", "F", "Eb", "Gm/C#"];
    const saved = saveChordAnchors(cousine, "", [
      { chord: "Gm", position: 0 },
      { chord: "F", position: 3 },
      { chord: "Eb", position: 6 },
      { chord: "Gm/C#", position: 10 },
    ], true);
    const row = layoutChordRows(assistant, "", saved, names, 20, 20, true, 320, false, cousine)[0];
    const chords = [...row.chords].sort((left, right) => left.left - right.left);

    expect(chords).toHaveLength(4);
    expect(chords[chords.length - 1].left - chords[0].left).toBeGreaterThan(80);
    for (let index = 1; index < chords.length; index += 1) {
      expect(chords[index].left).toBeGreaterThanOrEqual(chords[index - 1].left + chords[index - 1].width + 4 - 0.01);
    }
    expect(Math.max(...chords.map(chord => chord.left + chord.width))).toBeLessThanOrEqual(row.box + 0.01);
  });

  it("opens a Hebrew lyric when two chords would overlap", () => {
    const text = "תשכבי על הרצפה";
    const saved = saveChordAnchors(cousine, text, [
      { chord: "Gm/C#", position: 0 },
      { chord: "Fmaj7", position: 2 },
    ], true);
    const row = layoutChordRows(assistant, text, saved, ["Gm/C#", "Fmaj7"], 20, 20, true, 420, true)[0];
    const [first, second] = [...row.chords].sort((left, right) => left.left - right.left);

    expect(row.gaps.length).toBeGreaterThan(0);
    expect(second.left).toBeGreaterThanOrEqual(first.left + first.width + 4 - 0.01);
  });

  it("keeps a Latin word inside a Hebrew line reading left to right", () => {
    const text = "שלום AB";
    const place = (index: number) => layoutChordRows(cousine, text, [{
      chord: "D",
      position: 0,
      start: { index, offset: 0 },
      center: { index, offset: 0.5 },
    }], ["D"], 20, 20, true, 800, true)[0].chords[0];
    const hebrew = place(0);
    const alef = place(5);
    const bet = place(6);

    expect(alef.left + alef.width / 2).toBeLessThan(bet.left + bet.width / 2);
    expect(bet.left + bet.width / 2).toBeLessThan(hebrew.left + hebrew.width / 2);
  });
});
