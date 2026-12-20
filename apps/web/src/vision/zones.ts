import type { HitZone } from "@shot-me/shared";
import type { Landmark, Person, Point, Rect } from "./types.js";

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

const HEAD = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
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

export function toPerson(lms: readonly Landmark[]): Person | null {
  const bbox = personBox(lms);
  return bbox && bbox.w > 0 && bbox.h > 0 ? { landmarks: [...lms], bbox } : null;
}

/**
 * The person under the crosshair. With overlapping boxes the largest box wins (closest to the camera).
 * `tolerance` widens boxes slightly so near-misses on thin limbs still count as aiming at the person.
 */
export function findAimed(persons: readonly Person[], aim: Point, tolerance = 0.01): number {
  let best = -1;
  let bestArea = -1;
  persons.forEach((p, i) => {
    if (!contains(expand(p.bbox, tolerance, tolerance), aim)) return;
    const area = p.bbox.w * p.bbox.h;
    if (area > bestArea) {
      best = i;
      bestArea = area;
    }
  });
  return best;
}

export function headBox(p: Person): Rect | null {
  const b = boundsOf(p.landmarks, HEAD);
  if (!b) return null;
  // Face landmarks cover eyes-to-mouth; grow to the whole head.
  const s = Math.max(b.w, b.h);
  return expand(b, s * 0.35, s * 0.9, s * 0.35, s * 0.45);
}

export function torsoBox(p: Person): Rect | null {
  const b = boundsOf(p.landmarks, TORSO);
  return b ? expand(b, b.w * 0.1, 0, b.w * 0.1, 0) : null;
}

export function legsBox(p: Person): Rect | null {
  const b = boundsOf(p.landmarks, LEGS);
  return b ? expand(b, b.w * 0.15, 0, b.w * 0.15, 0) : null;
}

export function hitZoneAt(p: Person, aim: Point): HitZone {
  const head = headBox(p);
  if (head && contains(head, aim)) return "head";
  const torso = torsoBox(p);
  if (torso && contains(torso, aim)) return "torso";
  return "limb";
}

/** Usable for enrolment: tall enough in frame, shoulders and hips visible. */
export function goodForEnrolment(p: Person, minHeight = 0.25): boolean {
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
