import { describe, expect, it } from "vitest";
import { ScanCollector, assessFrame, compactEmbedding } from "../src/game/scanSession.js";
import type { Landmark, Person } from "../src/vision/types.js";
import { toPerson } from "../src/vision/zones.js";

/** A standing person centred at cx, spanning y from top to top + height (normalised). */
function standing(cx: number, top: number, height: number, vis = 0.9): Person {
  const lms: Landmark[] = Array.from({ length: 33 }, () => ({ x: cx, y: top + height * 0.08, visibility: vis }));
  const at = (i: number, dx: number, fy: number) => (lms[i] = { x: cx + dx * height, y: top + fy * height, visibility: vis });
  for (let i = 0; i <= 10; i++) at(i, ((i % 3) - 1) * 0.02, 0.02 + (i % 2) * 0.02);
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
  at(27, 0.07, 1);
  at(28, -0.07, 1);
  return toPerson(lms)!;
}

describe("assessFrame", () => {
  it("guides the scanner through the usual problems", () => {
    expect(assessFrame([]).guidance).toBe("searching");
    expect(assessFrame([standing(0.5, 0.4, 0.2)]).guidance).toBe("closer");
    expect(assessFrame([standing(0.5, 0.0, 1)]).guidance).toBe("back-up");
    expect(assessFrame([standing(0.5, 0.1, 0.7, 0.4)]).guidance).toBe("partial");
    expect(assessFrame([standing(0.3, 0.1, 0.7), standing(0.7, 0.15, 0.6)]).guidance).toBe("crowded");
  });

  it("accepts one clear, full-height person and ignores small people far behind", () => {
    const subject = standing(0.5, 0.1, 0.7);
    const res = assessFrame([standing(0.85, 0.5, 0.2), subject]);
    expect(res.guidance).toBe("hold");
    expect(res.target).toBe(subject);
  });
});

describe("ScanCollector", () => {
  it("spaces samples in time and stops at the goal", () => {
    const c = new ScanCollector(3, 100);
    const v = Float32Array.from([0.123456, -0.5]);
    expect(c.wants(0)).toBe(true);
    c.add([v], 0);
    expect(c.wants(50)).toBe(false);
    expect(c.wants(100)).toBe(true);
    c.add([v], 100);
    c.add([v], 200);
    expect(c.done).toBe(true);
    expect(c.wants(1000)).toBe(false);
    c.add([v], 1000);
    expect(c.samples).toHaveLength(3);
    expect(c.progress).toBe(1);
    expect(c.samples[0]).toEqual([0.1235, -0.5]);
  });

  it("compacts to 4 decimals", () => {
    expect(compactEmbedding(Float32Array.from([1 / 3, -2 / 3]))).toEqual([0.3333, -0.6667]);
  });

  it("keeps every light of a look and counts the look once", () => {
    const c = new ScanCollector(2, 100);
    const v = new Float32Array([1, 0]);
    c.add([v, v, v], 0);
    expect(c.taken).toBe(1);
    expect(c.samples).toHaveLength(3);
    expect(c.done).toBe(false);
    c.add([v, v, v], 100);
    expect(c.done).toBe(true);
    expect(c.samples).toHaveLength(6);
  });

  it("leaves out a look in which no clothes were found", () => {
    const c = new ScanCollector(2, 100);
    c.add([new Float32Array([1, 0]), new Float32Array(2)], 0);
    c.add([], 100);
    expect(c.taken).toBe(0);
    expect(c.samples).toHaveLength(0);
  });
});
