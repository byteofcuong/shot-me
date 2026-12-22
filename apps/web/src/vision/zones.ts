import type { HitZone } from "@shot-me/shared";
import { PORTRAIT, headRect, strike } from "./shape.js";
import type { BodyParts, Landmark, Person, Point, Rect } from "./types.js";

/** BlazePose landmark indices used here. */
export const LM = {
  nose: 0,
  leftEar: 7,
  rightEar: 8,
  leftShoulder: 11,
  rightShoulder: 12,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
} as const;

const TORSO = [LM.leftShoulder, LM.rightShoulder, LM.leftHip, LM.rightHip];
const LEGS = [LM.leftHip, LM.rightHip, LM.leftKnee, LM.rightKnee, LM.leftAnkle, LM.rightAnkle];

export const MIN_VISIBILITY = 0.3;

export function boundsOf(lms: readonly Landmark[], indices?: readonly number[], minVis = MIN_VISIBILITY): Rect | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const pts = indices ? indices.map((i) => lms[i]) : lms;
  for (const p of pts) {
    if (!p || p.visibility < minVis) continue;
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function expand(r: Rect, left: number, top: number, right = left, bottom = top): Rect {
  return { x: r.x - left, y: r.y - top, w: r.w + left + right, h: r.h + top + bottom };
}

export function contains(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function clampRect(r: Rect): Rect {
  const x = Math.max(0, r.x);
  const y = Math.max(0, r.y);
  return { x, y, w: Math.max(0, Math.min(1, r.x + r.w) - x), h: Math.max(0, Math.min(1, r.y + r.h) - y) };
}

/** Whole-body box: landmarks hug joints, so pad sideways and above the head. */
export function personBox(lms: readonly Landmark[]): Rect | null {
  const b = boundsOf(lms);
  if (!b) return null;
  return clampRect(expand(b, b.w * 0.12, b.h * 0.1, b.w * 0.12, b.h * 0.04));
}

/** `aspect` is the frame's width / height. */
export function toPerson(lms: readonly Landmark[], aspect = PORTRAIT): Person | null {
  const bbox = personBox(lms);
  return bbox && bbox.w > 0 && bbox.h > 0 ? { landmarks: [...lms], bbox, aspect } : null;
}

/**
 * Head, torso and legs from a silhouette box, by standard body proportions. `aspect` is the frame's width / height.
 * A box that touches the bottom edge is a person cut off by the frame: their full height is then guessed from the
 * width (a standing adult is about 2.6 times as tall as wide), so the zones stay on the right body parts.
 * Widths follow the height, not the box: raised elbows make the box wider, not the body.
 */
export function partsOfBox(b: Rect, aspect: number): BodyParts {
  const cut = b.y + b.h > 0.985;
  const full = cut ? Math.max(b.h, b.w * aspect * 2.6) : b.h;
  const band = (from: number, to: number, share: number): Rect => {
    const w = Math.min(b.w * 0.9, (full * share) / aspect);
    return { x: b.x + (b.w - w) / 2, y: b.y + full * from, w, h: full * (to - from) };
  };
  return { head: band(0.01, 0.145, 0.105), torso: band(0.155, 0.53, 0.27), legs: band(0.53, 1, 0.27) };
}

export function bodyPerson(box: Rect, aspect: number): Person {
  return { landmarks: [], bbox: clampRect(box), parts: partsOfBox(box, aspect), aspect };
}

/**
 * The person whose box is at `at`: who the detectors should look at more closely. Not who a bullet hits, that is
 * `findAimed`. With overlapping boxes the largest wins (closest to the camera).
 */
export function findNear(persons: readonly Person[], at: Point, margin = 0.01): number {
  return largest(persons, (p) => contains(expand(p.bbox, margin, margin), at));
}

/**
 * The person a bullet at `aim` hits, or -1: it has to be on the body itself (vision/shape), not just in the box around
 * it. `tolerance` in frame heights. One body in front of another: the larger one, closer to the camera.
 */
export function findAimed(persons: readonly Person[], aim: Point, tolerance = 0): number {
  return largest(persons, (p) => strike(p, aim, tolerance) !== null);
}

function largest(persons: readonly Person[], test: (p: Person) => boolean): number {
  let best = -1;
  let bestArea = -1;
  persons.forEach((p, i) => {
    const area = p.bbox.w * p.bbox.h;
    if (area > bestArea && test(p)) {
      best = i;
      bestArea = area;
    }
  });
  return best;
}

export const headBox = headRect;

export function torsoBox(p: Person): Rect | null {
  if (p.parts) return p.parts.torso;
  const b = boundsOf(p.landmarks, TORSO);
  return b ? expand(b, b.w * 0.1, 0, b.w * 0.1, 0) : null;
}

export function legsBox(p: Person): Rect | null {
  if (p.parts) return p.parts.legs;
  const b = boundsOf(p.landmarks, LEGS);
  return b ? expand(b, b.w * 0.15, 0, b.w * 0.15, 0) : null;
}

/** Body part at `aim`, or null when the bullet passes by. */
export function hitZoneAt(p: Person, aim: Point, tolerance = 0): HitZone | null {
  return strike(p, aim, tolerance)?.zone ?? null;
}

/**
 * Usable for enrolment: tall enough in frame, shoulders and hips visible. Without landmarks (face covered in the aiming
 * pose) the whole silhouette must be inside the frame, or the clothing regions would be guesses.
 */
export function goodForEnrolment(p: Person, minHeight = 0.25): boolean {
  if (p.parts) return p.bbox.h >= minHeight && p.bbox.y + p.bbox.h < 0.985 && p.bbox.y > 0.005;
  const vis = TORSO.every((i) => (p.landmarks[i]?.visibility ?? 0) >= 0.5);
  return vis && p.bbox.h >= minHeight;
}

/**
 * Maps normalised video coordinates to element pixels for `object-fit: cover` (video centred and cropped).
 * The centre of the element is always the centre of the video, so the crosshair aims at (0.5, 0.5).
 */
export function coverTransform(videoW: number, videoH: number, viewW: number, viewH: number) {
  const scale = Math.max(viewW / videoW, viewH / videoH);
  const dx = (viewW - videoW * scale) / 2;
  const dy = (viewH - videoH * scale) / 2;
  return (p: Point): Point => ({ x: p.x * videoW * scale + dx, y: p.y * videoH * scale + dy });
}
