import { l2normalize } from "@shot-me/shared";
import type { Delegate } from "../assets.js";
import { colorEmbedder } from "./color.js";
import { createMobilenetEmbedder } from "./mobilenet.js";
import type { Embedder } from "./types.js";

export interface WeightedPart {
  vector: Float32Array;
  weight: number;
}

/**
 * Concatenates unit-normalised parts, each scaled by sqrt(weight / Σweights). The result has unit norm and
 * cosine(a, b) = Σ wᵢ·cosine(aᵢ, bᵢ) / Σ wᵢ: a weighted vote of the parts in one vector, which is what the
 * server compares (it only sees one Embedding per sample).
 */
export function concatWeighted(parts: readonly WeightedPart[]): Float32Array {
  const total = parts.reduce((s, p) => s + p.weight, 0);
  const out = new Float32Array(parts.reduce((n, p) => n + p.vector.length, 0));
  let offset = 0;
  for (const p of parts) {
    const unit = l2normalize(p.vector);
    const k = Math.sqrt(p.weight / total);
    for (let i = 0; i < unit.length; i++) out[offset + i] = unit[i]! * k;
    offset += unit.length;
  }
  return out;
}

/**
 * The embedder used in matches: clothing colour + MobileNet, equal weights (the Phase 0 lab default).
 * Falls back to colour only if MobileNet cannot load; the version string says which, and the server refuses
 * to mix versions in one room (ontology I9).
 */
export async function createGameEmbedder(delegate: Delegate): Promise<Embedder> {
  const mobilenet = await createMobilenetEmbedder(delegate).catch((e: unknown) => {
    console.warn("MobileNet unavailable, using colour only", e);
    return null;
  });
  const parts = mobilenet ? [colorEmbedder, mobilenet] : [colorEmbedder];
  return {
    id: "combo",
    version: `game-v2:${parts.map((p) => p.version).join("+")}`,
    embed(crop) {
      // Both parts read the shared crop synchronously.
      const vectors = parts.map((p) => p.embed(crop));
      if (vectors.some((v) => v instanceof Promise)) throw new Error("game embedder parts must be synchronous");
      return concatWeighted((vectors as Float32Array[]).map((vector) => ({ vector, weight: 1 })));
    },
    close: () => mobilenet?.close?.(),
  };
}
