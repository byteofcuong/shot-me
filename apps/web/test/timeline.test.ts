import { describe, expect, it } from "vitest";
import { Timeline } from "../src/vision/timeline.js";
import type { Person } from "../src/vision/types.js";

const at = (x: number, trackId = 1): Person => ({ landmarks: [], bbox: { x, y: 0.2, w: 0.2, h: 0.6 }, trackId, solid: true });
const xs = (ps: Person[]) => ps.map((p) => Math.round(p.bbox.x * 1000) / 1000);

describe("Timeline", () => {
  it("places people at the moment of the shot, between two looks", () => {
    const t = new Timeline();
    t.add({ at: 1000, persons: [at(0.2)] });
    t.add({ at: 1100, persons: [at(0.4)] });
    expect(xs(t.at(1050))).toEqual([0.3]);
    expect(t.after(1050)!.at).toBe(1100);
    expect(t.after(1101)).toBeNull();
  });

  it("carries a movement on for a moment after the last look, not forever", () => {
    const t = new Timeline();
    t.add({ at: 1000, persons: [at(0.2)] });
    t.add({ at: 1100, persons: [at(0.3)] });
    expect(xs(t.at(1150))).toEqual([0.35]);
    expect(t.at(5000)[0]!.bbox.x).toBeLessThan(0.5);
  });

  it("does not keep somebody the later look no longer shows, or join looks far apart", () => {
    const t = new Timeline();
    expect(t.at(0)).toEqual([]);
    t.add({ at: 1000, persons: [at(0.2), at(0.6, 2)] });
    t.add({ at: 1100, persons: [at(0.2)] });
    expect(t.at(1050).map((p) => p.trackId)).toEqual([1]);
    t.add({ at: 3000, persons: [at(0.8)] });
    expect(xs(t.at(2000))).toEqual([0.8]);
  });
});
