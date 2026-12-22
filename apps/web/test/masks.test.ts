import { existsSync } from "node:fs";
import { MASKS, type Mask } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { vi } from "../src/i18n/vi.js";
import { facePicture, portrait } from "../src/ui/masks.js";

const exists = (path: string) => existsSync(new URL(path, import.meta.url));

describe("masks", () => {
  it.each(MASKS)("%s has a name, a model, and pictures in both team colours", (mask: Mask) => {
    expect(vi.masks[mask]).toBeTruthy();
    expect(exists(`../src/assets/players/${mask}.glb`)).toBe(true);
    for (const team of ["red", "blue"] as const) {
      expect(exists(`../public${portrait(mask, team)}`)).toBe(true);
      expect(exists(`../public${facePicture(mask, team)}`)).toBe(true);
    }
  });
});
