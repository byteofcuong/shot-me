import { PersonDetector } from "./detector.js";
import { createGameEmbedder } from "./embedders/combo.js";
import type { Embedder } from "./embedders/types.js";

export interface VisionKit {
  detector: PersonDetector;
  embedder: Embedder;
}

let kit: Promise<VisionKit> | null = null;

/**
 * Loads the person detector and the game embedder once per page and shares them (scanning now, shooting in
 * Phase 3). Safe to call early, without a user gesture: it only downloads and compiles models.
 * A failed load is forgotten so the next call retries.
 */
export function loadVision(): Promise<VisionKit> {
  if (!kit) {
    kit = (async () => {
      const detector = await PersonDetector.create("GPU", 4);
      const embedder = await createGameEmbedder(detector.delegate);
      return { detector, embedder };
    })();
    kit.catch(() => {
      kit = null;
    });
  }
  return kit;
}
