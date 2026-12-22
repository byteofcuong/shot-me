import { existsSync } from "node:fs";
import { MASKS, WEAPON_IDS, type Mask } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { vi } from "../src/i18n/vi.js";
import { weaponPicture } from "../src/ui/format.js";
import { bust, facePicture, homeLayer, portrait, towering } from "../src/ui/masks.js";

const served = (path: string) => existsSync(new URL(`../public${path}`, import.meta.url));

describe("pictures", () => {
  it.each(MASKS)("%s has a name, a head for the home screen, and pictures in both team colours", (mask: Mask) => {
    expect(vi.masks[mask]).toBeTruthy();
    expect(served(homeLayer(mask))).toBe(true);
    for (const team of ["red", "blue"] as const)
      for (const picture of [portrait, bust, towering, facePicture]) expect(served(picture(mask, team))).toBe(true);
  });

  it("the home screen has its body and gun", () => {
    expect(served(homeLayer("body"))).toBe(true);
    expect(served(homeLayer("gun"))).toBe(true);
  });

  it.each(WEAPON_IDS)("%s has a picture", (id) => {
    expect(served(weaponPicture(id))).toBe(true);
  });
});
