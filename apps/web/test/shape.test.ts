import { describe, expect, it } from "vitest";
import type { Landmark, Person } from "../src/vision/types.js";
import { statureOf } from "../src/vision/shape.js";
import { bodyPerson, findAimed, findNear, headBox, hitZoneAt, toPerson } from "../src/vision/zones.js";

const [W, H] = [720, 1280];
const px = (x: number, y: number) => ({ x: x / W, y: y / H });

/** A person 1000 px tall (head 150–280, feet 1110) in a 720 × 1280 frame; `arms` bends elbows and wrists. */
function figure(arms: "down" | "wide" | "aiming", face: "seen" | "hidden" | "wrong" = "seen"): Person {
  const [top, cx] = [150, 360];
  const L = (x: number, y: number, visibility = 0.95): Landmark => ({ ...px(x, y), visibility });
  const l = Array.from({ length: 33 }, () => L(cx, top + 75));
  l[0] = L(cx, top + 80);
  for (const i of [1, 2, 3]) l[i] = L(cx + 15, top + 62);
  for (const i of [4, 5, 6]) l[i] = L(cx - 15, top + 62);
  l[7] = L(cx + 45, top + 70);
  l[8] = L(cx - 45, top + 70);
  const pose = { down: [120, 320, 130, 440], wide: [190, 200, 300, 190], aiming: [130, 270, 30, 110] }[arms] as [number, number, number, number];
  for (const [s, k] of [[1, 0], [-1, 1]] as const) {
    l[11 + k] = L(cx + s * 95, top + 190);
    l[13 + k] = L(cx + s * pose[0], top + pose[1]);
    l[15 + k] = l[19 + k] = L(cx + s * pose[2], top + pose[3]);
    l[23 + k] = L(cx + s * 60, top + 500);
    l[25 + k] = L(cx + s * 60, top + 740);
    l[27 + k] = L(cx + s * 60, top + 960);
    l[31 + k] = L(cx + s * 70, top + 985);
  }
  if (face !== "seen") for (let i = 0; i <= 10; i++) l[i] = face === "hidden" ? L(cx, top + 75, 0.05) : L(cx + 40, top + 420);
  return toPerson(l, W / H)!;
}

describe("a bullet has to be on the body", () => {
  it("passes through the air inside the box around a person", () => {
    const p = figure("wide");
    // Under a stretched arm: well inside the box, but nobody is there.
    const air = px(360 + 230, 150 + 420);
    expect(findNear([p], air)).toBe(0);
    expect(findAimed([p], air)).toBe(-1);
    expect(hitZoneAt(p, air)).toBeNull();
    expect(hitZoneAt(p, px(360 + 230, 150 + 195))).toBe("limb"); // the arm itself
  });

  it("hits from a silhouette box only where the body is, however wide the elbows make it", () => {
    const wide = bodyPerson({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, W / H);
    expect(hitZoneAt(wide, { x: 0.5, y: 0.4 })).toBe("torso");
    expect(hitZoneAt(wide, { x: 0.18, y: 0.4 })).toBeNull();
    expect(hitZoneAt(wide, { x: 0.2, y: 0.12 })).toBeNull();
  });
});

describe("the head", () => {
  const zoneAt = (p: Person, dx: number, y: number) => hitZoneAt(p, px(360 + dx, 150 + y));

  it("covers the head and stops at the neck", () => {
    const p = figure("down");
    for (const y of [15, 65, 115]) expect(zoneAt(p, 0, y)).toBe("head");
    for (const y of [190, 260, 400]) expect(zoneAt(p, 0, y)).toBe("torso");
    expect(zoneAt(p, 0, -40)).toBeNull(); // over the head
    expect(zoneAt(p, 95, 60)).toBeNull(); // beside it, above the shoulder
    const h = headBox(p)!;
    expect(h.h * H).toBeGreaterThan(115);
    expect(h.h * H).toBeLessThan(170);
  });

  it("stays in place when a phone hides the face or the face landmarks are wrong", () => {
    for (const face of ["hidden", "wrong"] as const) {
      const p = figure("aiming", face);
      expect(zoneAt(p, 0, 65), face).toBe("head");
      expect(zoneAt(p, 0, 420), face).toBe("torso");
    }
  });
});

describe("how tall somebody would stand", () => {
  it("matches the box of a standing person", () => {
    const p = figure("down");
    expect(statureOf(p)! / p.bbox.h).toBeGreaterThan(0.9);
    expect(statureOf(p)! / p.bbox.h).toBeLessThan(1.1);
  });

  it("stays the same when they crouch, while the box shrinks", () => {
    const standing = figure("down");
    const l = standing.landmarks.map((q) => ({ ...q }));
    // Knees up beside the hips, feet under them: the body is now little more than head and torso.
    for (const i of [25, 26]) l[i]!.y = l[23]!.y + 0.02;
    for (const i of [27, 28, 31, 32]) l[i]!.y = l[23]!.y + 0.12;
    const crouching = toPerson(l, W / H)!;
    expect(crouching.bbox.h).toBeLessThan(standing.bbox.h * 0.75);
    expect(statureOf(crouching)).toBeCloseTo(statureOf(standing)!, 5);
  });

  it("is unknown without hips: shoulders seen from the side would make anybody look far away", () => {
    const l = figure("down").landmarks.map((q) => ({ ...q }));
    for (const i of [23, 24]) l[i]!.visibility = 0.05;
    expect(statureOf(toPerson(l, W / H)!)).toBeNull();
  });

  it("is unknown for a person seen only as a box", () => {
    expect(statureOf(bodyPerson({ x: 0.3, y: 0.2, w: 0.3, h: 0.6 }, W / H))).toBeNull();
  });
});
