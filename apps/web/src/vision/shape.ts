import type { HitZone } from "@shot-me/shared";
import type { Person, Point, Rect } from "./types.js";

/**
 * The outline a bullet can hit (ADR 0009): head, torso and limbs as simple solids, not the box around them. With the
 * arms up to aim, most of that box is air. All sizes are in units of the frame's height, so that x and y mean the same
 * distance whatever the shape of the picture.
 */
interface Capsule {
  kind: "capsule";
  a: Point;
  b: Point;
  r: number;
}
interface Quad {
  kind: "quad";
  /** Corners in order. */
  c: readonly [Point, Point, Point, Point];
  pad: number;
}
/** `limb` says which one, for reading clothes off it (vision/bodyMask). */
export type Solid = (Capsule | Quad) & { zone: HitZone; limb?: "arm" | "thigh" | "shin" | "foot" };

/** Frame width / height when a person does not carry it: a portrait phone. */
export const PORTRAIT = 9 / 16;
/** Below this the pose model is guessing where a joint is. */
const SEEN = 0.3;

/** Body proportions as multiples of the torso (shoulder line to hip line, about 30 % of a standing person). */
const BODY = {
  headHalfHeight: 0.235,
  headHalfWidth: 0.18,
  /** Shoulder line up to the middle of the head. */
  headUp: 0.4,
  /** Face landmarks further than this from where the shoulders say the head is are wrong (a phone hides the face). */
  headDrift: 0.35,
  neck: 0.09,
  torsoPad: 0.1,
  upperArm: 0.1,
  forearm: 0.08,
  thigh: 0.16,
  shin: 0.11,
  /** Shoulder joints are this far apart seen from the front. */
  shoulders: 0.8,
};

const mid = (p: Point, q: Point): Point => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
const gap = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);

/** Share of a standing person's height between the shoulder line and the hip line. */
const TORSO_SHARE = 0.3;

/**
 * How tall the person would stand in the frame, in frame heights, measured on the torso: crouching, sitting or being cut
 * off by the edge of the picture does not change it. Null unless shoulders and hips are seen (then only the box is known).
 */
export function statureOf(p: Person): number | null {
  const k = p.aspect ?? PORTRAIT;
  const at = (i: number): Point | null => {
    const l = p.landmarks[i];
    return l && l.visibility >= SEEN ? { x: l.x * k, y: l.y } : null;
  };
  const [ls, rs, lh, rh] = [at(11), at(12), at(23), at(24)];
  // Shoulders alone will not do: seen from the side they all but coincide, and the person would seem very far away.
  if (!ls || !rs || !lh || !rh) return null;
  return Math.max(gap(mid(ls, rs), mid(lh, rh)), gap(ls, rs) / BODY.shoulders) / TORSO_SHARE;
}

const shapes = new WeakMap<Person, Solid[]>();

export function solidsOf(p: Person): Solid[] {
  let s = shapes.get(p);
  if (!s) shapes.set(p, (s = p.parts ? fromParts(p) : fromPose(p)));
  return s;
}

function fromPose(p: Person): Solid[] {
  const k = p.aspect ?? PORTRAIT;
  const at = (i: number): Point | null => {
    const l = p.landmarks[i];
    return l && l.visibility >= SEEN ? { x: l.x * k, y: l.y } : null;
  };
  const [ls, rs, lh, rh] = [at(11), at(12), at(23), at(24)];
  const out: Solid[] = [];
  if (!ls || !rs) return out; // no shoulders: nothing here can be placed
  const neck = mid(ls, rs);
  const hips = lh && rh ? mid(lh, rh) : null;
  // From the side the shoulders overlap, leaning forward shortens the torso: the longer of the two measures holds.
  const torso = Math.max(hips ? gap(neck, hips) : 0, gap(ls, rs) / BODY.shoulders);
  if (torso <= 0) return out;
  const up: Point = hips && gap(neck, hips) > torso * 0.4
    ? { x: (neck.x - hips.x) / gap(neck, hips), y: (neck.y - hips.y) / gap(neck, hips) }
    : { x: 0, y: -1 };

  const expected = { x: neck.x + up.x * torso * BODY.headUp, y: neck.y + up.y * torso * BODY.headUp };
  // Eyes and ears lie at half the height of the head.
  const face = [2, 5, 7, 8].map(at).filter((q): q is Point => q !== null);
  const seen = face.length >= 3 ? centroid(face) : null;
  const head = seen && gap(seen, expected) < torso * BODY.headDrift ? seen : expected;
  const bar = torso * (BODY.headHalfHeight - BODY.headHalfWidth);
  out.push({
    kind: "capsule",
    zone: "head",
    a: { x: head.x + up.x * bar, y: head.y + up.y * bar },
    b: { x: head.x - up.x * bar, y: head.y - up.y * bar },
    r: torso * BODY.headHalfWidth,
  });
  out.push({ kind: "capsule", zone: "torso", a: head, b: neck, r: torso * BODY.neck });

  const down = (q: Point): Point => ({ x: q.x - up.x * torso, y: q.y - up.y * torso });
  const [hl, hr] = lh && rh ? [lh, rh] : [down(ls), down(rs)];
  out.push({ kind: "quad", zone: "torso", c: [ls, rs, hr, hl], pad: torso * BODY.torsoPad });

  const limb = (i: number, j: number, r: number, name: Solid["limb"]) => {
    const [a, b] = [at(i), at(j)];
    if (a && b) out.push({ kind: "capsule", zone: "limb", limb: name, a, b, r: torso * r });
  };
  for (const s of [0, 1]) {
    limb(11 + s, 13 + s, BODY.upperArm, "arm");
    limb(13 + s, 15 + s, BODY.forearm, "arm");
    limb(15 + s, 19 + s, BODY.forearm, "arm"); // hand
    limb(23 + s, 25 + s, BODY.thigh, "thigh");
    limb(25 + s, 27 + s, BODY.shin, "shin");
    limb(27 + s, 31 + s, BODY.forearm, "foot");
  }
  return out;
}

function fromParts(p: Person): Solid[] {
  const k = p.aspect ?? PORTRAIT;
  const { head, torso, legs } = p.parts!;
  const quad = (r: Rect): Quad["c"] => [
    { x: r.x * k, y: r.y },
    { x: (r.x + r.w) * k, y: r.y },
    { x: (r.x + r.w) * k, y: r.y + r.h },
    { x: r.x * k, y: r.y + r.h },
  ];
  const r = Math.min((head.w * k) / 2, head.h / 2);
  const x = (head.x + head.w / 2) * k;
  return [
    { kind: "capsule", zone: "head", a: { x, y: head.y + r }, b: { x, y: head.y + head.h - r }, r },
    { kind: "quad", zone: "torso", c: quad(torso), pad: 0 },
    { kind: "quad", zone: "limb", c: quad(legs), pad: 0 },
  ];
}

function centroid(pts: readonly Point[]): Point {
  return { x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length };
}

function toSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Even-odd rule: also right for the twisted quad of a body seen from the side. */
function inside(c: Quad["c"], p: Point): boolean {
  let hit = false;
  for (let i = 0, j = 3; i < 4; j = i++) {
    const [a, b] = [c[i]!, c[j]!];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** Distance from `q` to the solid, 0 inside it. */
function distance(s: Solid, q: Point): number {
  if (s.kind === "capsule") return Math.max(0, toSegment(q, s.a, s.b) - s.r);
  if (inside(s.c, q)) return 0;
  const edge = Math.min(...s.c.map((a, i) => toSegment(q, a, s.c[(i + 1) % 4]!)));
  return Math.max(0, edge - s.pad);
}

/**
 * The solids shrunk to their inner part: `share` of a limb's thickness around its bone, a torso shrunk to `share`
 * around its middle. Pixels there show the person and not the wall behind them, even when the pose is a little off.
 */
export function coresOf(p: Person, share: number): Solid[] {
  return solidsOf(p).map((s) => {
    if (s.kind === "capsule") return { ...s, r: s.r * share };
    const m = centroid(s.c);
    const c = s.c.map((q) => ({ x: m.x + (q.x - m.x) * share, y: m.y + (q.y - m.y) * share })) as unknown as Quad["c"];
    return { ...s, c, pad: 0 };
  });
}

/** The first of `solids` that holds the point (x already multiplied by the frame's aspect), or null. */
export function solidAt(solids: readonly Solid[], x: number, y: number): Solid | null {
  const q = { x, y };
  for (const s of solids) if (s.kind === "capsule" ? toSegment(q, s.a, s.b) <= s.r : inside(s.c, q)) return s;
  return null;
}

export interface Struck {
  zone: HitZone;
  /** How far outside the body the point is, in frame heights (0 = on it). */
  off: number;
}

/** What a bullet at `aim` strikes, or null when it passes by. `tolerance` in frame heights. */
export function strike(p: Person, aim: Point, tolerance = 0): Struck | null {
  const q = { x: aim.x * (p.aspect ?? PORTRAIT), y: aim.y };
  let best: Struck | null = null;
  // Head first: a forearm held in front of the face does not save it.
  for (const s of solidsOf(p)) {
    const off = distance(s, q);
    if (off <= tolerance && (best === null || off < best.off)) best = { zone: s.zone, off };
  }
  return best;
}

/** The head as a box in frame fractions, or null when it cannot be placed. */
export function headRect(p: Person): Rect | null {
  const h = solidsOf(p).find((s) => s.zone === "head");
  if (h?.kind !== "capsule") return null;
  const k = p.aspect ?? PORTRAIT;
  const [x0, x1] = [Math.min(h.a.x, h.b.x) - h.r, Math.max(h.a.x, h.b.x) + h.r];
  const [y0, y1] = [Math.min(h.a.y, h.b.y) - h.r, Math.max(h.a.y, h.b.y) + h.r];
  return { x: x0 / k, y: y0, w: (x1 - x0) / k, h: y1 - y0 };
}
