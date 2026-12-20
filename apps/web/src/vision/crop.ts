import type { Person, Rect } from "./types.js";
import { legsBox, torsoBox } from "./zones.js";

/** Person crops use the common re-ID input shape: 128 wide x 256 tall. */
export const CROP_W = 128;
export const CROP_H = 256;

export interface Crop {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** Clothing regions in crop pixel coordinates (upper torso, lower torso, legs). */
  regions: Rect[];
}

let shared: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;

function surface() {
  if (!shared) {
    const canvas = document.createElement("canvas");
    canvas.width = CROP_W;
    canvas.height = CROP_H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("2d canvas unavailable");
    shared = { canvas, ctx };
  }
  return shared;
}

/** Draws the person's box (stretched) into the shared crop canvas. Not re-entrant: use the result immediately. */
export function cropPerson(video: HTMLVideoElement, person: Person): Crop {
  const { canvas, ctx } = surface();
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const b = person.bbox;
  ctx.drawImage(video, b.x * vw, b.y * vh, b.w * vw, b.h * vh, 0, 0, CROP_W, CROP_H);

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
  return { canvas, ctx, regions };
}
