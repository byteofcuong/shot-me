import { describe, expect, it } from "vitest";
import { cosine } from "@shot-me/shared";
import { binOf, colorEmbedding, HUE_BINS } from "../src/vision/embedders/colorHistogram.js";

function image(w: number, h: number, top: [number, number, number], bottom: [number, number, number]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [r, g, b] = y < h / 2 ? top : bottom;
      data.set([r, g, b, 255], (y * w + x) * 4);
    }
  return data;
}

describe("binOf", () => {
  it("separates hues and achromatic colours", () => {
    expect(binOf(255, 0, 0)).toBe(0);
    expect(binOf(0, 0, 255)).toBe(8);
    expect(binOf(10, 10, 10)).toBe(HUE_BINS);
    expect(binOf(128, 128, 128)).toBe(HUE_BINS + 1);
    expect(binOf(250, 250, 250)).toBe(HUE_BINS + 2);
  });
});

describe("colorEmbedding", () => {
  const W = 32;
  const H = 64;
  const regions = [
    { x: 0, y: 0, w: W, h: H / 2 },
    { x: 0, y: H / 2, w: W, h: H / 2 },
  ];
  const redShirtBlueJeans = colorEmbedding(image(W, H, [200, 30, 30], [30, 40, 160]), W, H, regions);
  const sameSlightlyDarker = colorEmbedding(image(W, H, [170, 25, 25], [25, 35, 140]), W, H, regions);
  const greenShirtBlueJeans = colorEmbedding(image(W, H, [30, 160, 40], [30, 40, 160]), W, H, regions);
  const blueShirtRedPants = colorEmbedding(image(W, H, [30, 40, 160], [200, 30, 30]), W, H, regions);

  it("is unit length", () => {
    expect(Math.hypot(...redShirtBlueJeans)).toBeCloseTo(1, 5);
  });
  it("is robust to a small brightness change", () => {
    expect(cosine(redShirtBlueJeans, sameSlightlyDarker)).toBeGreaterThan(0.99);
  });
  it("tells different outfits apart, including swapped colours", () => {
    expect(cosine(redShirtBlueJeans, greenShirtBlueJeans)).toBeLessThan(0.6);
    expect(cosine(redShirtBlueJeans, blueShirtRedPants)).toBeLessThan(0.1);
  });
});
