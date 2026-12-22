import { l2normalize } from "@shot-me/shared";

/**
 * Appearance of the people being aimed at, averaged over the last moments. One frame can be blurred or half hidden by
 * the phone in the target's hands; the average of several is steadier, and it is ready before the trigger is pulled.
 * Kept in memory only (ontology I5), one entry per track.
 */
export const APPEARANCE = { intervalMs: 350, blend: 0.4, maxAgeMs: 1500 };

interface Entry {
  vector: Float32Array;
  at: number;
}

export class AppearanceMemory {
  private readonly entries = new Map<number, Entry>();

  wants(trackId: number, now: number): boolean {
    const e = this.entries.get(trackId);
    return !e || now - e.at >= APPEARANCE.intervalMs;
  }

  add(trackId: number, vector: Float32Array, now: number): void {
    const e = this.entries.get(trackId);
    const stale = !e || e.vector.length !== vector.length || now - e.at > APPEARANCE.maxAgeMs;
    this.entries.set(trackId, { vector: stale ? vector : mix(e.vector, vector, APPEARANCE.blend), at: now });
    for (const [id, x] of this.entries) if (now - x.at > APPEARANCE.maxAgeMs) this.entries.delete(id);
  }

  /** The averaged embedding, or null when this person has not been looked at recently. */
  get(trackId: number | undefined, now: number): Float32Array | null {
    const e = trackId === undefined ? undefined : this.entries.get(trackId);
    return e && now - e.at <= APPEARANCE.maxAgeMs ? e.vector : null;
  }
}

function mix(a: Float32Array, b: Float32Array, k: number): Float32Array {
  return l2normalize(a.map((x, i) => x * (1 - k) + b[i]! * k));
}
