import type { Embedding } from "./types.js";

export function dot(a: Embedding, b: Embedding): number {
  if (a.length !== b.length) throw new Error(`dimension mismatch: ${a.length} vs ${b.length}`);
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

export function norm(a: Embedding): number {
  return Math.sqrt(dot(a, a));
}

export function l2normalize(a: Embedding): Float32Array {
  const n = norm(a);
  const out = new Float32Array(a.length);
  if (n === 0) return out;
  for (let i = 0; i < a.length; i++) out[i] = a[i]! / n;
  return out;
}

/** Cosine similarity in [-1, 1]. Zero vectors give 0. */
export function cosine(a: Embedding, b: Embedding): number {
  const na = norm(a);
  const nb = norm(b);
  if (na === 0 || nb === 0) return 0;
  return dot(a, b) / (na * nb);
}

/** Best cosine similarity between `query` and any embedding of a profile. */
export function maxCosine(query: Embedding, profile: readonly Embedding[]): number {
  let best = -1;
  for (const e of profile) best = Math.max(best, cosine(query, e));
  return profile.length === 0 ? 0 : best;
}
