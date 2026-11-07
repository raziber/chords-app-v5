import { describe, expect, it } from "vitest";
import { averageCoverColor } from "./coverColor";

describe("average cover color", () => {
  it("averages actual artwork colors instead of mapping them to a fixed palette", () => {
    expect(averageCoverColor(new Uint8ClampedArray([100, 140, 170, 255, 120, 160, 190, 255]))).toBe(
      "rgb(110 150 180)",
    );
    expect(averageCoverColor(new Uint8ClampedArray([130, 145, 160, 255]))).toBe("rgb(130 145 160)");
  });
  it("weights transparency and keeps grayscale artwork neutral", () => {
    expect(
      averageCoverColor(new Uint8ClampedArray([0, 0, 0, 255, 200, 200, 200, 255, 255, 0, 0, 0])),
    ).toBe("rgb(100 100 100)");
    expect(averageCoverColor(new Uint8ClampedArray([255, 0, 0, 0]))).toBeUndefined();
  });
});
