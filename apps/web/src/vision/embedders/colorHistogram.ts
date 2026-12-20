import type { Rect } from "../types.js";

/**
 * Hand-crafted appearance descriptor: hue histograms of clothing regions.
 * 12 hue bins for coloured pixels + 3 brightness bins (black / grey / white) for achromatic ones,
 * per region, Hellinger-normalised so cosine similarity behaves like the Bhattacharyya coefficient.
 */
export const HUE_BINS = 12;
export const ACHROMATIC_BINS = 3;
export const BINS_PER_REGION = HUE_BINS + ACHROMATIC_BINS;

/** RGB in [0, 255] → [h in [0, 360), s in [0, 1], v in [0, 1]]. */
export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  return [(h + 360) % 360, max === 0 ? 0 : d / max, max];
}

export function binOf(r: number, g: number, b: number): number {
  const [h, s, v] = rgbToHsv(r, g, b);
  if (v < 0.2) return HUE_BINS; // black
  if (s < 0.18) return v > 0.75 ? HUE_BINS + 2 : HUE_BINS + 1; // white : grey
  return Math.min(HUE_BINS - 1, Math.floor(h / (360 / HUE_BINS)));
}

/** Histogram of one pixel-space rect of an RGBA buffer, L1-normalised then square-rooted. */
export function regionHistogram(data: Uint8ClampedArray, width: number, height: number, rect: Rect, step = 2): number[] {
  const hist = new Array<number>(BINS_PER_REGION).fill(0);
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(width, Math.ceil(rect.x + rect.w));
  const y1 = Math.min(height, Math.ceil(rect.y + rect.h));
  let n = 0;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * width + x) * 4;
      hist[binOf(data[i]!, data[i + 1]!, data[i + 2]!)]! += 1;
      n++;
    }
  }
  return hist.map((c) => (n ? Math.sqrt(c / n) : 0));
}

/** Concatenates region histograms (each already unit-norm or zero) and L2-normalises the result. */
export function colorEmbedding(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  regions: readonly Rect[],
): Float32Array {
  const parts = regions.flatMap((r) => regionHistogram(data, width, height, r));
  const out = Float32Array.from(parts);
  let norm = 0;
  for (const v of out) norm += v * v;
  norm = Math.sqrt(norm);
  if (norm > 0) for (let i = 0; i < out.length; i++) out[i]! /= norm;
  return out;
}
