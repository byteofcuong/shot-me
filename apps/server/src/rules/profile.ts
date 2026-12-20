/**
 * AppearanceProfile intake: pure checks on submitted embeddings. Profiles are server-only (ontology I8)
 * and are never logged.
 */
import { l2normalize, norm } from "@shot-me/shared";

export interface AppearanceProfile {
  playerId: string;
  embeddings: Float32Array[];
  embedderVersion: string;
  scannedBy: string;
}

const MIN_NORM = 1e-6;

/**
 * Returns L2-normalised copies, or null when the vectors disagree on dimension or one is (near) zero:
 * a blank vector would match everything equally badly and poison the fusion ranking (ontology I15).
 */
export function normalizeEmbeddings(raw: readonly (readonly number[])[]): Float32Array[] | null {
  const dim = raw[0]?.length ?? 0;
  if (dim === 0) return null;
  const out: Float32Array[] = [];
  for (const v of raw) {
    if (v.length !== dim) return null;
    const n = norm(v);
    if (!Number.isFinite(n) || n < MIN_NORM) return null;
    out.push(l2normalize(v));
  }
  return out;
}
