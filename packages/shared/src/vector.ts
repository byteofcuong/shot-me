import type { Embedding } from "./types.js";

// In every browser and in Node; this package is compiled without the types of either.
declare function btoa(bytes: string): string;
declare function atob(base64: string): string;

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

/**
 * An Embedding as text for a ShotClaim: one signed byte per number, base64. A tenth of the size of a JSON number list,
 * which matters when a gun fires ten times a second over a phone network; cosines change by less than 0.01.
 */
export function packEmbedding(v: Embedding): string {
  let peak = 0;
  for (let i = 0; i < v.length; i++) peak = Math.max(peak, Math.abs(v[i]!));
  let bytes = "";
  for (let i = 0; i < v.length; i++) bytes += String.fromCharCode(peak === 0 ? 0 : Math.round((v[i]! / peak) * 127) & 255);
  return btoa(bytes);
}

/** Back to a unit vector: the scale is lost on the way, cosine similarity does not need it. Null for bad base64. */
export function unpackEmbedding(s: string): Float32Array | null {
  let bytes: string;
  try {
    bytes = atob(s);
  } catch {
    return null;
  }
  const out = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = (bytes.charCodeAt(i) << 24) >> 24;
  return l2normalize(out);
}
