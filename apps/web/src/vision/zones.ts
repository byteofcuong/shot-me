import type { HitZone } from "@shot-me/shared";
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
 * Head, torso and legs from a silhouette box, by standard body proportions. `aspect` is the frame's width / height.
 * A box that touches the bottom edge is a person cut off by the frame: their full height is then guessed from the
 * width (a standing adult is about 2.6 times as tall as wide), so the zones stay on the right body parts.
 */
export function partsOfBox(b: Rect, aspect: number): BodyParts {
  const cut = b.y + b.h > 0.985;
  const full = cut ? Math.max(b.h, b.w * aspect * 2.6) : b.h;
  const band = (from: number, to: number, width: number): Rect => ({
    x: b.x + (b.w * (1 - width)) / 2,
    y: b.y + full * from,
    w: b.w * width,
    h: full * (to - from),
  });
  return { head: band(0, 0.155, 0.5), torso: band(0.155, 0.53, 0.75), legs: band(0.53, 1, 0.85) };
}

export function bodyPerson(box: Rect, aspect: number): Person {
  return { landmarks: [], bbox: clampRect(box), parts: partsOfBox(box, aspect) };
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
  if (p.parts) return p.parts.head;
  const b = boundsOf(p.landmarks, HEAD);
  // A phone held up to aim hides the face: place the head on the shoulders instead of losing head shots.
  if (!b || b.w === 0 || b.h === 0) return headOnShoulders(p);
  // Face landmarks cover eyes-to-mouth; grow to the whole head.
  const s = Math.max(b.w, b.h);
  return expand(b, s * 0.35, s * 0.9, s * 0.35, s * 0.45);
}

function headOnShoulders(p: Person): Rect | null {
  const [ls, rs, lh, rh] = TORSO.map((i) => p.landmarks[i]);
  if (!ls || !rs || !lh || !rh) return null;
  if ([ls, rs, lh, rh].some((l) => l.visibility < MIN_VISIBILITY)) return null;
  const cx = (ls.x + rs.x) / 2;
  const top = (ls.y + rs.y) / 2;
  const torso = (lh.y + rh.y) / 2 - top;
  if (torso <= 0) return null;
  // Head and neck are about 60 % of the shoulder-to-hip length. In profile the shoulders overlap: keep a minimum.
  const h = torso * 0.6;
  const w = Math.max(Math.abs(ls.x - rs.x) * 0.7, p.bbox.w * 0.25);
  return { x: cx - w / 2, y: top - h, w, h };
}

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

export function hitZoneAt(p: Person, aim: Point): HitZone {
  const head = headBox(p);
  if (head && contains(head, aim)) return "head";
  const torso = torsoBox(p);
  if (torso && contains(torso, aim)) return "torso";
  return "limb";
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
