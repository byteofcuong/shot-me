import { WEAPONS, bulletDamage } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { predictHit } from "../src/game/predict.js";

const [bare, helmet] = [{ helmet: false }, { helmet: true }];

describe("predictHit", () => {
  it("shows the number the server will compute", () => {
    for (const w of Object.values(WEAPONS))
      for (const zone of ["head", "torso", "limb"] as const)
        expect(predictHit(w, zone, 9, [helmet, helmet])).toEqual({ damage: bulletDamage(w, zone, true, 9) });
  });

  it("holds the number back only when a helmet would change it", () => {
    expect(predictHit(WEAPONS.rifle, "head", null, [bare, helmet])).toEqual({ damage: null });
    expect(predictHit(WEAPONS.rifle, "torso", null, [bare, helmet])).toEqual({ damage: WEAPONS.rifle.damage });
  });

  it("shows nothing when nobody can be hit, or from too far away", () => {
    expect(predictHit(WEAPONS.rifle, "torso", 5, [])).toBeNull();
    expect(predictHit(WEAPONS.shotgun, "torso", 60, [bare])).toBeNull();
  });
});
