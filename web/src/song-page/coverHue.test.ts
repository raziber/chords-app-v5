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
  it("combines similar hues across bins and around the red hue boundary", () => {
    const hue = dominantCoverHue(
      new Uint8ClampedArray([255, 8, 0, 255, 255, 0, 8, 255, 0, 180, 255, 255]),
    );
    expect(hue === 0 || (hue !== undefined && (hue < 10 || hue > 350))).toBe(true);
  });
  it("ignores a tiny colored detail on an otherwise neutral cover", () => {
    const pixels = new Uint8ClampedArray(400 * 4).fill(128);
    for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
    pixels.set([255, 0, 0, 255]);
    expect(dominantCoverHue(pixels)).toBeUndefined();
  });
});
