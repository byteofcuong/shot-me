import { PORTRAIT, coresOf, solidAt } from "./shape.js";
import type { Person } from "./types.js";
import { LM } from "./zones.js";

/** A picture of where the body is inside its box: one cell per 2 × 2 pixels of the crop. */
export const MASK_W = 64;
export const MASK_H = 128;

/** What a cell of the mask shows. */
export const PART = { none: 0, head: 1, chest: 2, waist: 3, thigh: 4, shin: 5, arm: 6, neck: 7 } as const;

/** Only the inner part of every limb counts: the edge of a body is half wall. */
const CORE = 0.62;
const SEEN = 0.3;

/** Mean height of two landmarks in the frame, of the ones the pose model can see. */
function level(p: Person, a: number, b: number): number | null {
  const ys = [p.landmarks[a], p.landmarks[b]].filter((l) => l && l.visibility >= SEEN).map((l) => l!.y);
  return ys.length ? ys.reduce((s, y) => s + y, 0) / ys.length : null;
}

/**
 * Which part of the body each cell of the person's box shows (`PART`), from the same solids a bullet is tested against
 * (vision/shape). The background between the legs and beside the waist is left out, so the wall behind somebody is
 * not taken for the colour of their clothes.
 */
export function bodyMask(p: Person): Uint8Array {
  const out = new Uint8Array(MASK_W * MASK_H);
  const b = p.bbox;
  const shoulders = level(p, LM.leftShoulder, LM.rightShoulder);
  const hips = level(p, LM.leftHip, LM.rightHip);
  const chestEnd = p.parts
    ? p.parts.torso.y + p.parts.torso.h / 2
    : ((shoulders ?? b.y + b.h * 0.18) + (hips ?? b.y + b.h * 0.53)) / 2;
  const knees = p.parts ? p.parts.legs.y + p.parts.legs.h / 2 : 0;
  const cores = coresOf(p, CORE);
  const k = p.aspect ?? PORTRAIT;
  for (let j = 0; j < MASK_H; j++) {
    const y = b.y + ((j + 0.5) / MASK_H) * b.h;
    for (let i = 0; i < MASK_W; i++) {
      const s = solidAt(cores, (b.x + ((i + 0.5) / MASK_W) * b.w) * k, y);
      if (!s) continue;
      let part: number = PART.arm;
      if (s.zone === "head") part = PART.head;
      else if (s.zone === "torso") part = s.kind === "capsule" ? PART.neck : y < chestEnd ? PART.chest : PART.waist;
      else if (s.limb === "thigh") part = PART.thigh;
      else if (s.limb === "shin") part = PART.shin;
      else if (s.limb === undefined) part = y < knees ? PART.thigh : PART.shin; // legs known only as a box
      out[j * MASK_W + i] = part;
    }
  }
  return out;
}
