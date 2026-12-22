import { describe, expect, it } from "vitest";
import { coverTransform, findAimed, goodForEnrolment, hitZoneAt, toPerson } from "../src/vision/zones.js";
import type { Landmark, Person } from "../src/vision/types.js";

/** A standing person centred at cx, spanning y from top to top + height (normalised). */
function standing(cx: number, top: number, height: number, vis = 0.9): Landmark[] {
  const lms: Landmark[] = Array.from({ length: 33 }, () => ({ x: cx, y: top + height * 0.08, visibility: vis }));
  const at = (i: number, dx: number, fy: number) => (lms[i] = { x: cx + dx * height, y: top + fy * height, visibility: vis });
  for (let i = 0; i <= 10; i++) at(i, ((i % 3) - 1) * 0.02, 0.06 + (i % 2) * 0.02);
  at(11, 0.1, 0.18);
  at(12, -0.1, 0.18);
  at(13, 0.14, 0.33);
  at(14, -0.14, 0.33);
  at(15, 0.15, 0.47);
  at(16, -0.15, 0.47);
  at(23, 0.07, 0.52);
  at(24, -0.07, 0.52);
  at(25, 0.07, 0.75);
  at(26, -0.07, 0.75);
  at(27, 0.07, 0.97);
  at(28, -0.07, 0.97);
  return lms;
}

const near = toPerson(standing(0.5, 0.1, 0.8))!;
const far = toPerson(standing(0.52, 0.35, 0.3))!;

describe("toPerson / findAimed", () => {
  it("builds a box around all landmarks", () => {
    expect(near.bbox.y).toBeLessThan(0.15);
    expect(near.bbox.y + near.bbox.h).toBeGreaterThan(0.85);
  });
  it("prefers the larger (closer) person when boxes overlap", () => {
    expect(findAimed([far, near], { x: 0.5, y: 0.5 })).toBe(1);
  });
  it("returns -1 when nobody is under the crosshair", () => {
    expect(findAimed([far], { x: 0.1, y: 0.1 })).toBe(-1);
  });
});

describe("hitZoneAt", () => {
  const p: Person = near;
  it("head, torso and limb", () => {
    expect(hitZoneAt(p, { x: 0.5, y: 0.1 + 0.8 * 0.07 })).toBe("head");
    expect(hitZoneAt(p, { x: 0.5, y: 0.1 + 0.8 * 0.35 })).toBe("torso");
    expect(hitZoneAt(p, { x: 0.57, y: 0.1 + 0.8 * 0.85 })).toBe("limb");
    expect(hitZoneAt(p, { x: 0.5, y: 0.1 + 0.8 * 0.9 })).toBeNull(); // between the legs
  });
});

describe("goodForEnrolment", () => {
  it("needs a tall, clearly visible person", () => {
    expect(goodForEnrolment(near)).toBe(true);
    expect(goodForEnrolment(far)).toBe(true);
    expect(goodForEnrolment(toPerson(standing(0.5, 0.4, 0.15))!)).toBe(false);
    expect(goodForEnrolment(toPerson(standing(0.5, 0.1, 0.8, 0.4))!)).toBe(false);
  });
});

describe("coverTransform", () => {
  it("maps the video centre to the view centre", () => {
    const t = coverTransform(1280, 720, 390, 844);
    const c = t({ x: 0.5, y: 0.5 });
    expect(c.x).toBeCloseTo(195);
    expect(c.y).toBeCloseTo(422);
  });
});
