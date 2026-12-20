import { describe, expect, it } from "vitest";
import { tagBits } from "../src/vision/tags/aruco.js";
import { detectTags } from "../src/vision/tags/detect.js";
import { tagModules } from "../src/vision/tags/modules.js";
import { insideQuad, pickTag } from "../src/vision/tags/pick.js";
import type { Tag } from "../src/vision/tags/types.js";
import type { Landmark, Person } from "../src/vision/types.js";

/**
 * Renders tag `id` as the print page does (tagModules: black border + 6×6 bits) inside a one-cell white quiet
 * zone, rotated by `angle` around (cx, cy) on a grey background.
 */
function render(id: number, opts: { w?: number; h?: number; cx: number; cy: number; cell: number; angle?: number }) {
  const { w = 640, h = 480, cx, cy, cell, angle = 0 } = opts;
  const modules = tagModules(id);
  const data = new Uint8ClampedArray(w * h * 4);
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Inverse-rotate the pixel into tag space; the tag (with its quiet zone) spans 10 cells, centred.
      const dx = x - cx;
      const dy = y - cy;
      const u = (dx * cos - dy * sin) / cell + 5;
      const v = (dx * sin + dy * cos) / cell + 5;
      let value = 128;
      if (u >= 0 && u < 10 && v >= 0 && v < 10) {
        const gx = Math.floor(u);
        const gy = Math.floor(v);
        if (gx === 0 || gy === 0 || gx === 9 || gy === 9) value = 255;
        else value = modules[gy - 1]![gx - 1] ? 0 : 255;
      }
      const i = (y * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  return { w, h, data };
}

describe("AprilTag 36h11 detection", () => {
  it("has 6×6 data bits per tag", () => {
    const bits = tagBits(0);
    expect(bits).toHaveLength(6);
    expect(bits.every((row) => row.length === 6)).toBe(true);
    expect(() => tagBits(587)).toThrow();
  });

  it("prints a black border around the inverted bits", () => {
    const grid = tagModules(42);
    const bits = tagBits(42);
    expect(grid).toHaveLength(8);
    for (let i = 0; i < 8; i++) {
      expect(grid[0]![i]).toBe(true);
      expect(grid[7]![i]).toBe(true);
      expect(grid[i]![0]).toBe(true);
      expect(grid[i]![7]).toBe(true);
    }
    expect(grid[3]![4]).toBe(!bits[2]![3]);
  });

  it.each([0, 7, 42, 586])("reads tag %i back", (id) => {
    const { w, h, data } = render(id, { cx: 320, cy: 240, cell: 14 });
    const tags = detectTags(w, h, data);
    expect(tags.map((t) => t.id)).toEqual([id]);
    expect(tags[0]!.center.x).toBeCloseTo(0.5, 1);
    expect(tags[0]!.center.y).toBeCloseTo(0.5, 1);
    expect(tags[0]!.size).toBeCloseTo((14 * 8) / w, 1);
  });

  it.each([
    [5, 0.5],
    [3, 0.78],
    [3, 0.2],
  ])("reads a small tilted tag (%f px per cell, %f rad)", (cell, angle) => {
    const { w, h, data } = render(13, { cx: 200, cy: 300, cell, angle });
    expect(detectTags(w, h, data).map((t) => t.id)).toEqual([13]);
  });

  it("reads two tags in one frame", () => {
    const a = render(21, { cx: 160, cy: 240, cell: 8 });
    const b = render(300, { cx: 480, cy: 240, cell: 8 });
    // Paste the right half of b over a.
    for (let i = 0; i < a.data.length; i += 4) if ((i / 4) % a.w >= 320) a.data.set(b.data.subarray(i, i + 4), i);
    expect(detectTags(a.w, a.h, a.data).map((t) => t.id).sort((x, y) => x - y)).toEqual([21, 300]);
  });

  it("finds nothing in a blank frame", () => {
    const w = 320;
    const h = 240;
    expect(detectTags(w, h, new Uint8ClampedArray(w * h * 4).fill(200))).toEqual([]);
  });
});

describe("pickTag", () => {
  const square = (id: number, cx: number, cy: number, s: number): Tag => ({
    id,
    corners: [
      { x: cx - s, y: cy - s },
      { x: cx + s, y: cy - s },
      { x: cx + s, y: cy + s },
      { x: cx - s, y: cy + s },
    ],
    center: { x: cx, y: cy },
    size: 2 * s,
  });
  /** A standing person centred at x, from y 0.1 to 0.9, with head/shoulders/hips landmarks. */
  const person = (x: number): Person => {
    const lms: Landmark[] = Array.from({ length: 33 }, () => ({ x, y: 0.5, visibility: 0 }));
    const set = (i: number, px: number, py: number) => (lms[i] = { x: px, y: py, visibility: 0.9 });
    for (let i = 0; i <= 10; i++) set(i, x + (i % 3) * 0.005, 0.15 + (i % 2) * 0.01);
    set(11, x - 0.06, 0.28);
    set(12, x + 0.06, 0.28);
    set(23, x - 0.05, 0.55);
    set(24, x + 0.05, 0.55);
    set(27, x - 0.05, 0.88);
    set(28, x + 0.05, 0.88);
    return { landmarks: lms, bbox: { x: x - 0.09, y: 0.08, w: 0.18, h: 0.84 } };
  };
  const aim = { x: 0.5, y: 0.5 };

  it("takes the tag worn by the person in the crosshair, with the pose zone", () => {
    const tags = [square(3, 0.5, 0.4, 0.03), square(9, 0.8, 0.4, 0.03)];
    expect(pickTag(tags, [person(0.5), person(0.8)], aim)).toMatchObject({ tag: { id: 3 }, hitZone: "torso" });
  });

  it("ignores a tag on someone else next to the crosshair", () => {
    expect(pickTag([square(9, 0.8, 0.4, 0.03)], [person(0.5), person(0.8)], aim)).toBeNull();
  });

  it("falls back to a tag covering the crosshair when no pose is found", () => {
    expect(pickTag([square(5, 0.52, 0.48, 0.1)], [], aim)).toMatchObject({ tag: { id: 5 }, hitZone: "torso" });
    expect(pickTag([square(5, 0.8, 0.8, 0.05)], [], aim)).toBeNull();
  });

  it("knows when a point is inside a quad", () => {
    const q = square(0, 0.5, 0.5, 0.1).corners;
    expect(insideQuad(q, { x: 0.5, y: 0.5 })).toBe(true);
    expect(insideQuad(q, { x: 0.7, y: 0.5 })).toBe(false);
    expect(insideQuad([...q].reverse(), { x: 0.45, y: 0.55 })).toBe(true);
  });
});
