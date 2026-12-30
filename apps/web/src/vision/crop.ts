import { bodyMask } from "./bodyMask.js";
import { makeSurface, sizeOf, type Frame, type Surface } from "./surface.js";
import type { Person, Rect } from "./types.js";
import { legsBox, torsoBox } from "./zones.js";

/** Person crops use the common re-ID input shape: 128 wide x 256 tall. */
export const CROP_W = 128;
export const CROP_H = 256;

export interface Crop extends Surface {
  /** Clothing regions in crop pixel coordinates (upper torso, lower torso, legs). */
  regions: Rect[];
  /** Which body part each 2 × 2 block of the crop shows (vision/bodyMask). */
  mask: Uint8Array;
}

let shared: Surface | null = null;

/** Draws the person's box (stretched) into the shared crop canvas. Not re-entrant: use the result immediately. */
export function cropPerson(frame: Frame, person: Person): Crop {
  const { canvas, ctx } = (shared ??= makeSurface(CROP_W, CROP_H, { willReadFrequently: true }));
  const { w: vw, h: vh } = sizeOf(frame);
  const b = person.bbox;
  ctx.drawImage(frame, b.x * vw, b.y * vh, b.w * vw, b.h * vh, 0, 0, CROP_W, CROP_H);

  const toCrop = (r: Rect | null): Rect | null =>
    r && { x: ((r.x - b.x) / b.w) * CROP_W, y: ((r.y - b.y) / b.h) * CROP_H, w: (r.w / b.w) * CROP_W, h: (r.h / b.h) * CROP_H };
  const torso = toCrop(torsoBox(person));
  const legs = toCrop(legsBox(person));
  const regions: Rect[] = [];
  if (torso) {
    regions.push({ ...torso, h: torso.h / 2 }, { ...torso, y: torso.y + torso.h / 2, h: torso.h / 2 });
  } else {
    regions.push({ x: 0, y: CROP_H * 0.2, w: CROP_W, h: CROP_H * 0.15 }, { x: 0, y: CROP_H * 0.35, w: CROP_W, h: CROP_H * 0.15 });
  }
  regions.push(legs ?? { x: 0, y: CROP_H * 0.55, w: CROP_W, h: CROP_H * 0.4 });
  return { canvas, ctx, regions, mask: bodyMask(person) };
}
