import { describe, expect, it } from "vitest";
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from "node:fs";
import { characterStops, lyricAnchorX, parseFont } from "@chords/font-width";
import { layoutChordRows, saveChordAnchors } from "./chordLayout";

const roboto = parseFont(readFileSync(new URL("../../../font-width/fixtures/RobotoMono-Regular.ttf", import.meta.url)));
const inter = parseFont(readFileSync(new URL("../../../font-width/fixtures/Inter-Regular-latin.ttf", import.meta.url)));
const cousine = parseFont(readFileSync(new URL("../../../font-width/fixtures/Cousine-Hebrew.ttf", import.meta.url)));
const openSans = parseFont(readFileSync(new URL("../../../font-width/fixtures/OpenSans-Regular.ttf", import.meta.url)));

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

  it("projects a Hebrew line from Cousine onto Open Sans", () => {
    const text = "שלום עליכם";
    const saved = saveChordAnchors(cousine, text, [{ chord: "Am", position: 0 }]);
    const row = layoutChordRows(openSans, text, saved, ["Am"], 20, 28, true, 360, true);

    expect(saved[0].start).toEqual({ index: 0, offset: 0 });
    expect(row[0].chords[0].left + row[0].chords[0].width / 2).toBeGreaterThan(180);
    expect(row[0].lyrics).toBe(text);
  });
});
