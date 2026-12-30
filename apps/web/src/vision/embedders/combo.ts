import { OUTFIT_DIM, OUTFIT_VERSION, l2normalize } from "@shot-me/shared";
import { layoutEmbedder } from "./layout.js";
import type { Embedder } from "./types.js";

export interface WeightedPart {
  vector: Float32Array;
  weight: number;
}

/**
 * Concatenates unit-normalised parts, each scaled by sqrt(weight / Σweights). The result has unit norm and
 * cosine(a, b) = Σ wᵢ·cosine(aᵢ, bᵢ) / Σ wᵢ: a weighted vote of the parts in one vector. Used by the lab to try
 * embedders together.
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
 * The embedder used in matches (ADR 0013): what the person wears, part by part, read only from pixels on their body.
 * No neural network: it costs a fraction of a millisecond, a shot carries 150 bytes of it, and the server can say
 * before the match which two players it will mix up. The version string names the layout; the server refuses to mix
 * versions in one room (ontology I9).
 */
export function createGameEmbedder(): Embedder {
  const version = `${OUTFIT_VERSION}${layoutEmbedder.version}`;
  return {
    ...layoutEmbedder,
    id: "combo",
    version,
    embed(crop) {
      const v = layoutEmbedder.embed(crop) as Float32Array;
      if (v.length !== OUTFIT_DIM) throw new Error(`outfit layout is ${v.length} numbers, the server expects ${OUTFIT_DIM}`);
      return v;
    },
  };
}
