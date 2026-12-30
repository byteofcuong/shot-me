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
  /**
   * The same person as other light would show them, the plain view first. For AppearanceProfiles: somebody scanned in
   * the sun has to be known again in the shade. Same rule about reading `crop` at once.
   */
  lights?(crop: Crop): Float32Array[];
  close?(): void;
}
