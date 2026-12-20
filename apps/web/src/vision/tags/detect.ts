import type { Point } from "../types.js";
import { findQuads, matchBits } from "./aruco.js";
import { decodeQuad } from "./decode.js";
import type { Tag } from "./types.js";

/** Border cells (of 28) allowed to read light: blur and glare at the edges. */
const MAX_BORDER_ERRORS = 3;

export function toTag(id: number, quad: readonly Point[], width: number, height: number): Tag {
  const corners = quad.map((c) => ({ x: c.x / width, y: c.y / height }));
  const center = {
    x: corners.reduce((s, c) => s + c.x, 0) / corners.length,
    y: corners.reduce((s, c) => s + c.y, 0) / corners.length,
  };
  let perimeter = 0;
  for (let i = 0; i < quad.length; i++) {
    const a = quad[i]!;
    const b = quad[(i + 1) % quad.length]!;
    perimeter += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return { id, corners, center, size: perimeter / quad.length / width };
}

/**
 * Finds AprilTags (36h11) in an RGBA image. Pure CPU work: runs in the tag worker, not on the main thread.
 * A tag seen twice (two candidate quads for one marker) is reported once, the larger quad winning.
 */
export function detectTags(width: number, height: number, data: Uint8ClampedArray): Tag[] {
  const { grey, quads } = findQuads(width, height, data);
  const byId = new Map<number, Tag>();
  for (const quad of quads) {
    const decoded = decodeQuad(grey, quad);
    if (!decoded || decoded.borderErrors > MAX_BORDER_ERRORS) continue;
    const match = matchBits(decoded.bits);
    if (!match) continue;
    const tag = toTag(match.id, quad, width, height);
    const seen = byId.get(match.id);
    if (!seen || seen.size < tag.size) byId.set(match.id, tag);
  }
  return [...byId.values()];
}
