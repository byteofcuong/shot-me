import { WEAPONS } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { arsenalOf, full, fullArsenal, newShotId, reconcile, reloadProgress, settle, spend, startReload, trigger } from "../src/game/arsenal.js";

describe("arsenal", () => {
  it("fires, then waits for the fire rate", () => {
    const a = full("pistol");
    expect(trigger(a, undefined, 1000)).toBe("fire");
    const b = spend(a, 1000);
    expect(b.ammo).toBe(WEAPONS.pistol.magazine - 1);
    expect(trigger(b, 1000, 1000 + WEAPONS.pistol.fireRateMs - 1)).toBe("cooldown");
    expect(trigger(b, 1000, 1000 + WEAPONS.pistol.fireRateMs)).toBe("fire");
  });

  it("starts reloading on the last round and refills when it ends", () => {
    const last = { ...full("sniper"), ammo: 1 };
    const empty = spend(last, 5000);
    expect(empty).toMatchObject({ ammo: 0, reloadEndsAt: 5000 + WEAPONS.sniper.reloadMs });
    expect(trigger(empty, 5000, 6000)).toBe("reloading");
    expect(reloadProgress(empty, 5000 + WEAPONS.sniper.reloadMs / 2)).toBeCloseTo(0.5);
    expect(settle(empty, 5000 + WEAPONS.sniper.reloadMs)).toEqual(full("sniper"));
  });

  it("reloads by hand only when not full", () => {
    expect(startReload(full("rifle"), 0)).toEqual(full("rifle"));
    const r = startReload({ ...full("rifle"), ammo: 3 }, 100);
    expect(r.reloadEndsAt).toBe(100 + WEAPONS.rifle.reloadMs);
  });

  it("does not let a late ack undo shots still on their way", () => {
    const local = { ...full("smg"), ammo: 27 };
    expect(reconcile(local, { ...full("smg"), ammo: 30 }, 3).ammo).toBe(27);
    expect(reconcile(local, { ...full("smg"), ammo: 28 }, 0).ammo).toBe(28);
    const reloading = { ...full("smg"), ammo: 0, reloadEndsAt: 9000 };
    expect(reconcile(reloading, { ...full("smg"), ammo: 2 }, 2)).toBe(reloading);
    expect(reconcile(local, reloading, 2)).toBe(reloading);
  });

  it("mirrors the loadout: one magazine per carried weapon", () => {
    expect(Object.keys(fullArsenal({ primary: null, sidearm: "pistol" }))).toEqual(["pistol"]);
    const ammo = [full("rifle"), { ...full("magnum"), ammo: 2 }];
    const l = { money: 0, primary: "rifle" as const, sidearm: "magnum" as const, armor: { vest: 0, helmet: false }, medkits: 0, ammo };
    expect(arsenalOf(l).magnum?.ammo).toBe(2);
  });

  it("makes shot ids the server accepts", () => {
    const ids = new Set(Array.from({ length: 200 }, newShotId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^.{8,40}$/);
  });
});
