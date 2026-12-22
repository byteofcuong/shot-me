import { WEAPON_IDS } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { SHOT_RECIPES, renderShot } from "../src/game/synth.js";

const rms = (a: Float32Array, from: number, to: number) => {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i]! ** 2;
  return Math.sqrt(s / (to - from));
};

describe("gunshot synthesis", () => {
  it.each(WEAPON_IDS)("%s starts hard, stays in range and dies away", (id) => {
    const rate = 24_000;
    const s = renderShot(SHOT_RECIPES[id], rate);
    let peak = 0;
    for (const v of s) {
      expect(Number.isFinite(v)).toBe(true);
      peak = Math.max(peak, Math.abs(v));
    }
    expect(peak).toBeGreaterThan(0.5);
    expect(peak).toBeLessThanOrEqual(1);
    const slice = Math.floor(rate * 0.02);
    expect(rms(s, 0, slice)).toBeGreaterThan(rms(s, s.length - slice * 2, s.length - slice) * 8);
    expect(Math.abs(s[s.length - 1]!)).toBeLessThan(0.01);
  });
});
