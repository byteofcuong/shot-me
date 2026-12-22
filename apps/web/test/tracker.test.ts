import { describe, expect, it } from "vitest";
import { AppearanceMemory } from "../src/vision/appearance.js";
import { pickModel } from "../src/vision/detector.js";
import { cutByRoi, fromRoi, nextRoi, squareRoi } from "../src/vision/roi.js";
import { PersonTracker, TRACKER, iou } from "../src/vision/tracker.js";
import type { Person, Rect } from "../src/vision/types.js";
import { bodyPerson, hitZoneAt } from "../src/vision/zones.js";

const box = (x: number, y = 0.2, w = 0.2, h = 0.6): Rect => ({ x, y, w, h });
const body = (b: Rect, score = 0.8) => ({ person: bodyPerson(b, 9 / 16), score });
const pose = (b: Rect) => ({
  person: { bbox: b, landmarks: Array.from({ length: 33 }, () => ({ x: b.x, y: b.y, visibility: 1 })) } as Person,
  score: 1,
});

describe("PersonTracker", () => {
  it("merges both detectors into one person and prefers the fresh pose", () => {
    const t = new PersonTracker();
    t.update("pose", [pose(box(0.4))], 0);
    t.update("body", [body(box(0.41, 0.17, 0.2, 0.66))], 60);
    const [p, ...rest] = t.persons(60);
    expect(rest).toEqual([]);
    expect(p!.landmarks).toHaveLength(33);
    // The pose is lost (phone in front of the face): its last shape follows the body box under the same id.
    t.update("body", [body(box(0.42, 0.17, 0.2, 0.66))], 400);
    const [q] = t.persons(400);
    expect(q!.trackId).toBe(p!.trackId);
    expect(q!.landmarks).toHaveLength(33);
    expect(q!.bbox.x - p!.bbox.x).toBeCloseTo(0.01, 1);
    // Much later that shape says nothing any more: the zones come from the box.
    for (let at = 700; at <= 2200; at += 300) t.update("body", [body(box(0.42, 0.17, 0.2, 0.66))], at);
    expect(t.persons(2200)[0]!.parts).toBeDefined();
  });

  it("moves the shape along when a runner's skeleton breaks", () => {
    const t = new PersonTracker();
    const at = (ms: number) => box(0.2 + (ms / 100) * 0.03);
    t.update("body", [body(at(0))], 0);
    for (let ms = 50; ms <= 450; ms += 50) t.update("pose", [pose(at(ms))], ms);
    // Only half a skeleton is found where the runner is now; the last body box is half a second old.
    const now = at(500);
    t.update("pose", [pose({ x: now.x + 0.045, y: 0.35, w: 0.11, h: 0.3 })], 500);
    const [p, ...rest] = t.persons(500);
    expect(rest).toEqual([]);
    expect(p!.parts).toBeDefined(); // the shape of the body box...
    expect(Math.abs(p!.bbox.x - now.x)).toBeLessThan(0.03); // ...where the runner is, not at 0.2 where it was seen
  });

  it("keeps a person through a short gap, moved along, then lets go", () => {
    const t = new PersonTracker();
    for (let i = 0; i <= 5; i++) t.update("body", [body(box(0.2 + i * 0.02))], i * 100);
    const [held] = t.persons(700);
    expect(held!.bbox.x).toBeGreaterThan(0.31);
    expect(t.persons(500 + TRACKER.holdMs + 1)).toEqual([]);
  });

  it("wants weak body detections twice", () => {
    const t = new PersonTracker();
    t.update("body", [body(box(0.4), 0.35)], 0);
    expect(t.persons(0)).toEqual([]);
    t.update("body", [body(box(0.4), 0.35)], 100);
    expect(t.persons(100)).toHaveLength(1);
  });

  it("throws away a squashed pose when the body box says otherwise", () => {
    const t = new PersonTracker();
    t.update("body", [body(box(0.3, 0.2, 0.3, 0.6))], 0);
    t.update("pose", [pose(box(0.35, 0.6, 0.2, 0.15))], 60);
    const [p, ...rest] = t.persons(60);
    expect(rest).toEqual([]);
    expect(p!.parts).toBeDefined();
    expect(p!.bbox.h).toBeCloseTo(0.6);
  });

  it("counts a person the pose model saw twice once, but never merges two confirmed bodies", () => {
    const t = new PersonTracker();
    t.update("pose", [pose(box(0.3)), pose(box(0.32, 0.3, 0.12, 0.3))], 0);
    expect(t.persons(0)).toHaveLength(1);
    const two = new PersonTracker();
    two.update("body", [body(box(0.2, 0.1, 0.5, 0.8)), body(box(0.4, 0.3, 0.1, 0.3))], 0);
    expect(two.persons(0)).toHaveLength(2);
  });

  it("keeps two people side by side apart", () => {
    const t = new PersonTracker();
    t.update("body", [body(box(0.1)), body(box(0.6))], 0);
    const ids = t.persons(0).map((p) => p.trackId);
    t.update("body", [body(box(0.58)), body(box(0.12))], 100);
    const after = t.persons(100);
    expect(after.map((p) => p.trackId)).toEqual(ids);
    expect(after[0]!.bbox.x).toBeCloseTo(0.12);
    expect(iou(box(0.1), box(0.6))).toBe(0);
  });
});

describe("zones without landmarks", () => {
  it("reads head, torso and legs from the silhouette", () => {
    const p = bodyPerson(box(0.4, 0.1, 0.2, 0.8), 9 / 16);
    expect(hitZoneAt(p, { x: 0.5, y: 0.15 })).toBe("head");
    expect(hitZoneAt(p, { x: 0.5, y: 0.35 })).toBe("torso");
    expect(hitZoneAt(p, { x: 0.5, y: 0.8 })).toBe("limb");
  });
  it("does not stretch the zones over a person cut off at the waist", () => {
    // Close up: only head and chest in the picture. The middle of the box is chest, not legs.
    const p = bodyPerson({ x: 0.1, y: 0.3, w: 0.8, h: 0.7 }, 9 / 16);
    expect(hitZoneAt(p, { x: 0.5, y: 0.75 })).toBe("torso");
  });
});

describe("where the body detector looks", () => {
  it("maps crop boxes back to the frame and spots people cut by the crop", () => {
    const roi = squareRoi(0.5, 0.5, 720, 720, 1280);
    expect(roi).toEqual({ x: 0, y: 280 / 1280, w: 1, h: 720 / 1280 });
    expect(fromRoi({ x: 0.5, y: 0, w: 0.1, h: 1 }, roi)).toEqual({ x: 0.5, y: roi.y, w: 0.1, h: roi.h });
    expect(cutByRoi({ x: 0.4, y: 0.2, w: 0.2, h: 0.8 }, roi)).toBe(true);
    expect(cutByRoi({ x: 0.4, y: 0.2, w: 0.2, h: 0.5 }, roi)).toBe(false);
  });
  it("covers the whole frame within one cycle when nobody is aimed at, and zooms on a locked person", () => {
    const rois = [0, 1, 2].map((n) => nextRoi(n, [], 720, 1280));
    expect(rois).toContainEqual({ x: 0, y: 0, w: 1, h: 1 });
    const locked = nextRoi(0, [bodyPerson({ x: 0.45, y: 0.4, w: 0.1, h: 0.2 }, 9 / 16)], 720, 1280);
    expect(locked.h).toBeLessThan(0.3);
    expect(locked.y).toBeLessThan(0.4);
  });
  it("shares frames between the models", () => {
    const share = (locked: boolean) => Array.from({ length: 20 }, (_, i) => pickModel(i, locked)).filter((m) => m === "body").length;
    expect(share(true)).toBe(4);
    expect(share(false)).toBe(10);
  });
});

describe("AppearanceMemory", () => {
  it("averages recent looks per person and forgets old ones", () => {
    const m = new AppearanceMemory();
    m.add(1, new Float32Array([1, 0]), 0);
    expect(m.wants(1, 100)).toBe(false);
    expect(m.wants(1, 400)).toBe(true);
    m.add(1, new Float32Array([0, 1]), 400);
    const v = m.get(1, 400)!;
    expect(v[0]!).toBeGreaterThan(v[1]!);
    expect(Math.hypot(...v)).toBeCloseTo(1);
    expect(m.get(2, 400)).toBeNull();
    expect(m.get(1, 5000)).toBeNull();
  });
});
