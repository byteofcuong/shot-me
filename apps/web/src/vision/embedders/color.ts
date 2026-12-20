import { CROP_H, CROP_W } from "../crop.js";
import type { Embedder } from "./types.js";
import { colorEmbedding } from "./colorHistogram.js";

export const colorEmbedder: Embedder = {
  id: "color",
  version: "color-hsv15x3-v1",
  embed(crop) {
    const img = crop.ctx.getImageData(0, 0, CROP_W, CROP_H);
    return colorEmbedding(img.data, CROP_W, CROP_H, crop.regions);
  },
};
