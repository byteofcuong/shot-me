import type { HitZone } from "@shot-me/shared";
import type { Person, Point } from "../types.js";
import { contains, expand, findAimed, hitZoneAt } from "../zones.js";
import type { Tag } from "./types.js";

export interface AimedTag {
  tag: Tag;
  hitZone: HitZone;
}

/** Point-in-convex-quad test (corners in order, either winding). */
export function insideQuad(corners: readonly Point[], p: Point): boolean {
  let sign = 0;
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % corners.length]!;
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (cross === 0) continue;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Which tag is "in the crosshair" (ADR 0005, point 6):
 * 1. the person under the crosshair (pose) wears it: a tag whose centre is inside that person's box, the one
 *    nearest the crosshair if several; the zone comes from the pose;
 * 2. no person found (too close, half out of frame): a tag whose square covers the crosshair, zone torso.
 */
export function pickTag(tags: readonly Tag[], persons: readonly Person[], aim: Point): AimedTag | null {
  if (tags.length === 0) return null;
  const i = findAimed(persons, aim);
  if (i >= 0) {
    const person = persons[i]!;
    const box = expand(person.bbox, 0.02, 0.02);
    const worn = tags.filter((t) => contains(box, t.center)).sort((a, b) => dist(a.center, aim) - dist(b.center, aim));
    if (worn[0]) return { tag: worn[0], hitZone: hitZoneAt(person, aim) };
  }
  const under = tags.find((t) => insideQuad(t.corners, aim));
  return under ? { tag: under, hitZone: "torso" } : null;
}
