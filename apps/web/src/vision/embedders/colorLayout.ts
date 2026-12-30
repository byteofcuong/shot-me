import { MASK_H, MASK_W, PART } from "../bodyMask.js";
import { rgbToHsv } from "./colorHistogram.js";

/**
 * What somebody wears, as colours per body part: head (hair or hat), chest, waist, thigh, shin, arm. Only pixels on the body count
 * (vision/bodyMask). Every pixel votes softly: between two neighbouring hues, and between "a colour" and "black, grey
 * or white" by how vivid it is. A shirt in the shade therefore moves a little, where hard bins made it jump.
 */
export const HUES = 12;
export const GREYS = 3;
/** Lightness against the rest of the outfit, darker to lighter. */
export const TONES = 4;
export const PART_BINS = HUES + GREYS + TONES;
/** In the order of `OUTFIT_PARTS` (shared/outfit): the server compares part by part. */
export const CLOTHES = [PART.head, PART.chest, PART.waist, PART.thigh, PART.shin, PART.arm] as const;
/** A part seen in fewer samples than this says nothing. */
const MIN_SAMPLES = 10;
/** Lightness of black, grey and white. */
const GREY_AT = [0.07, 0.42, 0.88];
/** Where the tone bins sit, in doublings of the outfit's own lightness. */
const TONE_AT = [-1.35, -0.45, 0.45, 1.35];
/** How much of a part's description is tone; the rest is colour. */
const TONE_SHARE = 0.3;

const ramp = (x: number, from: number, to: number): number => Math.min(1, Math.max(0, (x - from) / (to - from)));

/** Spreads a vote of `w` over the two bins around `x`; `at` holds the bins' places, in rising order. */
function spread(hist: Float32Array, base: number, at: readonly number[], x: number, w: number): void {
  const last = at.length - 1;
  if (x <= at[0]!) hist[base]! += w;
  else if (x >= at[last]!) hist[base + last]! += w;
  else {
    let i = 0;
    while (x > at[i + 1]!) i++;
    const k = (x - at[i]!) / (at[i + 1]! - at[i]!);
    hist[base + i]! += w * (1 - k);
    hist[base + i + 1]! += w * k;
  }
}

/** Adds one pixel's colour votes to `hist` from index `base`. */
export function vote(hist: Float32Array, base: number, r: number, g: number, b: number): void {
  const [h, s, v] = rgbToHsv(r, g, b);
  // Hue means little in the dark and in pale colours.
  const vivid = ramp(s, 0.12, 0.34) * ramp(v, 0.14, 0.32);
  if (vivid > 0) {
    const at = h / (360 / HUES);
    const lo = Math.floor(at) % HUES;
    const k = at - Math.floor(at);
    hist[base + lo]! += vivid * (1 - k);
    hist[base + ((lo + 1) % HUES)]! += vivid * k;
  }
  if (vivid < 1) spread(hist, base + HUES, GREY_AT, v, 1 - vivid);
}

/**
 * `data` is the RGBA crop, `mask` says which body part each 2 × 2 block shows. A part is described twice: by its
 * colours (hues, and black / grey / white), and by how light it is next to the rest of the outfit. The second half does
 * not change when the whole person steps into the shade: a white shirt over black trousers stays "much lighter above".
 * Each part has unit length (Hellinger: cosine then compares like the Bhattacharyya coefficient) or is all zero when
 * hidden; the whole has unit length.
 */
export function layoutEmbedding(data: Uint8ClampedArray, width: number, height: number, mask: Uint8Array): Float32Array {
  const out = new Float32Array(CLOTHES.length * PART_BINS);
  const seen = new Array<number>(CLOTHES.length).fill(0);
  const partAt = (x: number, y: number): number =>
    CLOTHES.indexOf(
      mask[Math.min(MASK_H - 1, Math.floor((y * MASK_H) / height)) * MASK_W + Math.min(MASK_W - 1, Math.floor((x * MASK_W) / width))]! as never,
    );
  const light = (i: number): number => Math.log2(Math.max(data[i]!, data[i + 1]!, data[i + 2]!) / 255 + 0.02);
  let own = 0;
  let count = 0;
  for (let y = 1; y < height; y += 2) {
    for (let x = 1; x < width; x += 2) {
      if (partAt(x, y) < 0) continue;
      own += light((y * width + x) * 4);
      count += 1;
    }
  }
  if (count === 0) return out;
  own /= count;
  for (let y = 1; y < height; y += 2) {
    for (let x = 1; x < width; x += 2) {
      const part = partAt(x, y);
      if (part < 0) continue;
      const i = (y * width + x) * 4;
      vote(out, part * PART_BINS, data[i]!, data[i + 1]!, data[i + 2]!);
      spread(out, part * PART_BINS + HUES + GREYS, TONE_AT, light(i) - own, 1);
      seen[part]! += 1;
    }
  }
  let parts = 0;
  for (let p = 0; p < CLOTHES.length; p++) {
    const base = p * PART_BINS;
    const ok = seen[p]! >= MIN_SAMPLES;
    for (let k = 0; k < PART_BINS; k++) {
      const share = k < HUES + GREYS ? 1 - TONE_SHARE : TONE_SHARE;
      out[base + k] = ok ? Math.sqrt((out[base + k]! / seen[p]!) * share) : 0;
    }
    if (ok) parts += 1;
  }
  if (parts > 0) for (let i = 0; i < out.length; i++) out[i]! /= Math.sqrt(parts);
  return out;
}

/** The same crop in other light: `gain` per channel. For profiles, so a person scanned in the sun is known in the shade. */
export function relight(data: Uint8ClampedArray, gain: readonly [number, number, number]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = data[i]! * gain[0];
    out[i + 1] = data[i + 1]! * gain[1];
    out[i + 2] = data[i + 2]! * gain[2];
    out[i + 3] = 255;
  }
  return out;
}
