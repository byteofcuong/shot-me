import { WEAPONS } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { AimModel, aimPoint } from "../src/game/aim.js";

/** Holds the trigger for `shots` rounds and returns the largest climb. */
function burst(weapon: keyof typeof WEAPONS, shots: number, aiming: boolean): number {
  const w = WEAPONS[weapon];
  const m = new AimModel();
  m.aiming = aiming;
  for (let i = 0; i < 20; i++) m.step(16);
  let peak = 0;
  for (let i = 0; i < shots; i++) {
    m.fire(w, () => 0.5);
    peak = Math.max(peak, -m.kick.y);
    for (let t = 0; t < w.fireRateMs; t += 16) m.step(16);
  }
  return peak;
}

describe("AimModel", () => {
  it("climbs with every shot of a burst and settles again", () => {
    expect(burst("rifle", 6, false)).toBeGreaterThan(burst("rifle", 1, false) * 1.5);
    const m = new AimModel();
    m.fire(WEAPONS.rifle);
    for (let i = 0; i < 100; i++) m.step(16);
    expect(Math.hypot(m.kick.x, m.kick.y)).toBeLessThan(0.05);
  });

  it("aiming tames both recoil and spread for every weapon", () => {
    for (const w of Object.values(WEAPONS)) {
      expect(burst(w.weaponId, 5, true)).toBeLessThan(burst(w.weaponId, 5, false));
      const m = new AimModel();
      const hip = m.spread(w);
      m.aiming = true;
      for (let i = 0; i < 20; i++) m.step(16);
      expect(m.spread(w)).toBeLessThan(hip);
    }
  });

  it("keeps bullets inside the spread circle", () => {
    for (let i = 0; i < 200; i++) {
      const m = new AimModel();
      const o = m.fire(WEAPONS.shotgun);
      expect(Math.hypot(o.x, o.y)).toBeLessThanOrEqual(WEAPONS.shotgun.spreadHip + 1e-9);
    }
  });
});

describe("aimPoint", () => {
  const v = { videoW: 720, videoH: 1280, viewW: 375, viewH: 812, zoom: 1 };
  it("is the middle at rest, up for a negative y, and finer when zoomed in", () => {
    expect(aimPoint({ x: 0, y: 0 }, v)).toEqual({ x: 0.5, y: 0.5 });
    const up = aimPoint({ x: 0, y: -5 }, v);
    expect(up.y).toBeCloseTo(0.45);
    expect(aimPoint({ x: 0, y: -5 }, { ...v, zoom: 2 }).y).toBeCloseTo(0.475);
  });
});
