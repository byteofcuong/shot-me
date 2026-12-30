import { CROP_H, CROP_W, type Crop } from "../crop.js";
import { layoutEmbedding, relight } from "./colorLayout.js";
import type { Embedder } from "./types.js";

/**
 * Other light a profile is also stored in: open shade (darker, bluer) and low sun (brighter, warmer). The camera evens
 * out the picture as a whole, but not a person standing in the shade of a tree in front of a sunlit wall.
 */
export const LIGHTS: readonly (readonly [number, number, number])[] = [
  [0.55, 0.6, 0.72],
  [1.32, 1.26, 1.12],
];

export const pixelsOf = (crop: Crop): Uint8ClampedArray => crop.ctx.getImageData(0, 0, CROP_W, CROP_H).data;

/** Clothing colours per body part (embedders/colorLayout). */
export const layoutEmbedder: Embedder = {
  id: "color",
  version: "layout-6x19-v1",
  embed: (crop) => layoutEmbedding(pixelsOf(crop), CROP_W, CROP_H, crop.mask),
  lights(crop) {
    const data = pixelsOf(crop);
    return [data, ...LIGHTS.map((g) => relight(data, g))].map((d) => layoutEmbedding(d, CROP_W, CROP_H, crop.mask));
  },
};
