import { describe, expect, it } from "vitest";
import { DEFAULT_FUSION_PARAMS, WEAPONS } from "../src/constants.js";
import { rangeLikelihood } from "../src/fusion.js";
import { damageFactor, visualRangeM } from "../src/range.js";
import type { GeoPose } from "../src/types.js";

describe("visualRangeM", () => {
  it("is farther for smaller people and unknown for a body cut by the frame", () => {
    expect(visualRangeM({ y: 0.3, h: 0.4 })).toBeCloseTo(3.3, 1);
    expect(visualRangeM({ y: 0.45, h: 0.1 })).toBeCloseTo(13.3, 1);
    expect(visualRangeM({ y: 0, h: 0.5 })).toBeNull();
    expect(visualRangeM({ y: 0.4, h: 0.6 })).toBeNull();
    expect(visualRangeM(null)).toBeNull();
  });

  it("goes by the stature when the phone knows it: crouching or cut off is not far away", () => {
    // Crouching: the box is half as tall as the person would stand.
    expect(visualRangeM({ y: 0.5, h: 0.2 }, 0.4)).toBeCloseTo(3.3, 1);
    expect(visualRangeM({ y: 0.4, h: 0.6 }, 0.9)).toBeCloseTo(1.5, 1);
    expect(visualRangeM({ y: 0.3, h: 0.4 }, null)).toBeCloseTo(3.3, 1);
    // Bent towards the camera: the torso looks short, the box still tells.
    expect(visualRangeM({ y: 0.3, h: 0.4 }, 0.2)).toBeCloseTo(3.3, 1);
    expect(visualRangeM(null, null)).toBeNull();
  });
});

describe("damageFactor", () => {
  it("is 1 up close, falls to the minimum at max range, and stays there", () => {
    const w = WEAPONS.rifle;
    expect(damageFactor(w, null)).toBe(1);
    expect(damageFactor(w, w.falloffStartM)).toBe(1);
    expect(damageFactor(w, (w.falloffStartM + w.maxRangeM) / 2)).toBeCloseTo((1 + w.minDamageFactor) / 2);
    expect(damageFactor(w, 500)).toBeCloseTo(w.minDamageFactor);
    expect(damageFactor(WEAPONS.sniper, 40)).toBe(1);
  });
});

describe("rangeLikelihood", () => {
  const pose = (lat: number, accuracyM = 3): GeoPose => ({ lat, lng: 106, accuracyM, headingDeg: 0, headingAccuracyDeg: 10, t: 0 });
  it("prefers the candidate whose GPS distance matches, never below the floor", () => {
    const me = pose(10);
    const near = rangeLikelihood(me, pose(10.000036), 4, 0); // ~4 m
    const far = rangeLikelihood(me, pose(10.0002), 4, 0); // ~22 m
    expect(near).toBeGreaterThan(0.95);
    expect(far).toBe(DEFAULT_FUSION_PARAMS.minRange);
  });
  it("is neutral without a visual estimate or usable GPS", () => {
    expect(rangeLikelihood(pose(10), pose(10.0002), null, 0)).toBe(1);
    expect(rangeLikelihood(pose(10, 80), pose(10.0002), 4, 0)).toBe(1);
    expect(rangeLikelihood(null, pose(10.0002), 4, 0)).toBe(1);
  });
});
