import type { EmbedderId } from "@shot-me/shared";
import type { Crop } from "../crop.js";

export interface Embedder {
  id: EmbedderId;
  /** Bump when preprocessing or model changes: embeddings from different versions must not be compared. */
  version: string;
  /**
   * Must read everything it needs from `crop` synchronously, before its first `await`:
   * the crop canvas is shared and is overwritten by the next frame.
   */
  embed(crop: Crop): Float32Array | Promise<Float32Array>;
  close?(): void;
}
