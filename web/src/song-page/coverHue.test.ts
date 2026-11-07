import { describe, expect, it } from "vitest";
import { dominantCoverHue } from "./coverHue";

describe("cover hue", () => {
  it("selects the prominent saturated color instead of gray or transparent pixels", () => {
    const pixels = new Uint8ClampedArray([
      128, 128, 128, 255, 255, 0, 0, 0, 0, 180, 255, 255, 0, 175, 255, 255, 255, 0, 0, 255,
    ]);
    expect(dominantCoverHue(pixels)).toBeGreaterThanOrEqual(190);
    expect(dominantCoverHue(pixels)).toBeLessThan(220);
  });
  it("returns no hue for neutral or transparent artwork", () => {
    expect(
      dominantCoverHue(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 0])),
    ).toBeUndefined();
  });
});
