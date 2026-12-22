import type { Person, Rect } from "./types.js";
import { findAimed } from "./zones.js";

/** A square (in pixels) of the video handed to the body detector, as frame fractions. */
export type Roi = Rect;

/** Square of `side` pixels centred on (cx, cy), kept inside the frame where it fits. */
export function squareRoi(cx: number, cy: number, side: number, vw: number, vh: number): Roi {
  const w = Math.min(side, vw);
  const h = Math.min(side, vh);
  const x = Math.min(vw - w, Math.max(0, cx * vw - w / 2));
  const y = Math.min(vh - h, Math.max(0, cy * vh - h / 2));
  return { x: x / vw, y: y / vh, w: w / vw, h: h / vh };
}

/**
 * Where the body detector looks next. Its input is only 320 × 320, so a whole portrait frame leaves a person 15 m away
 * a few dozen pixels tall. Around a person already in the crosshair it looks at just them; otherwise it cycles through
 * the middle of the frame, a tight centre crop (far targets) and the whole frame (everyone else).
 */
export function nextRoi(turn: number, persons: readonly Person[], vw: number, vh: number): Roi {
  const i = findAimed(persons, { x: 0.5, y: 0.5 });
  if (i >= 0 && turn % 4 !== 3) {
    const b = persons[i]!.bbox;
    const side = Math.max(b.w * vw, b.h * vh) * 1.35;
    return squareRoi(b.x + b.w / 2, b.y + b.h / 2, Math.max(side, Math.min(vw, vh) * 0.35), vw, vh);
  }
  const short = Math.min(vw, vh);
  switch (turn % 3) {
    case 0:
      return squareRoi(0.5, 0.5, short, vw, vh);
    case 1:
      return squareRoi(0.5, 0.5, short * 0.5, vw, vh);
    default:
      return { x: 0, y: 0, w: 1, h: 1 };
  }
}

/** Box found inside `roi` (as fractions of it) → frame fractions. */
export const fromRoi = (b: Rect, roi: Roi): Rect => ({
  x: roi.x + b.x * roi.w,
  y: roi.y + b.y * roi.h,
  w: b.w * roi.w,
  h: b.h * roi.h,
});

/** A box that stops at an inner edge of the crop is a person cut by the crop, not by the camera: unusable size. */
export function cutByRoi(b: Rect, roi: Roi): boolean {
  const e = 0.012;
  return (
    (b.y <= e && roi.y > 0.001) ||
    (b.y + b.h >= 1 - e && roi.y + roi.h < 0.999) ||
    (b.x <= e && roi.x > 0.001) ||
    (b.x + b.w >= 1 - e && roi.x + roi.w < 0.999)
  );
}
