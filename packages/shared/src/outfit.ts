import type { Embedding } from "./types.js";

/**
 * The game embedding since `game-v3` (ADR 0013): what somebody wears, part by part. Each part is a block of
 * `OUTFIT_PART_BINS` numbers of unit length, or all zero when the camera did not see that part.
 */
export const OUTFIT_PARTS = ["head", "chest", "waist", "thigh", "shin", "arm"] as const;
export const OUTFIT_PART_BINS = 19;
export const OUTFIT_DIM = OUTFIT_PARTS.length * OUTFIT_PART_BINS;
/** How much each part counts. Shirts and trousers tell people apart; shins are often shoes and grass, arms often bare. */
const PART_WEIGHT = [0.6, 1.2, 1, 1, 0.7, 0.5];
/** The garments: chest, waist, thigh. One of them plainly different means a different person, whatever else agrees. */
const GARMENTS = [1, 2, 3];
/** A comparison needs this share of the weights to be seen on both sides. */
const MIN_SEEN = 0.3;
const TOTAL_WEIGHT = PART_WEIGHT.reduce((a, b) => a + b, 0);

export interface OutfitMatch {
  /** Weighted mean of the parts' similarities, over the parts both pictures show; 0 when they share too little. */
  reid: number;
  /** The least similar garment: low when, say, the trousers agree and the shirt does not. */
  weakest: number;
}

/** `embedderVersion` of profiles that are outfits; anything else is compared as one vector (cosine). */
export const OUTFIT_VERSION = "game-v3:";
/** A garment less alike than this rules the candidate out. */
export const MIN_GARMENT = 0.6;
/** Two players whose outfits match this well will be taken for each other. */
export const LOOK_ALIKE = 0.9;

export const isOutfit = (version: string | null, dim: number | null): boolean =>
  version !== null && version.startsWith(OUTFIT_VERSION) && dim === OUTFIT_DIM;

/** Squared length of every part of `v`. */
function partNorms(v: Embedding): number[] {
  return OUTFIT_PARTS.map((_, p) => {
    let n = 0;
    for (let i = p * OUTFIT_PART_BINS; i < (p + 1) * OUTFIT_PART_BINS; i++) n += v[i]! * v[i]!;
    return n;
  });
}

function matchOne(shot: Embedding, shotNorms: readonly number[], sample: Embedding): OutfitMatch {
  const norms = partNorms(sample);
  let sum = 0;
  let seen = 0;
  let weakest = 1;
  let garments = 0;
  for (let p = 0; p < OUTFIT_PARTS.length; p++) {
    if (shotNorms[p]! < 1e-9 || norms[p]! < 1e-9) continue;
    let dot = 0;
    for (let i = p * OUTFIT_PART_BINS; i < (p + 1) * OUTFIT_PART_BINS; i++) dot += shot[i]! * sample[i]!;
    const s = dot / Math.sqrt(shotNorms[p]! * norms[p]!);
    sum += PART_WEIGHT[p]! * s;
    seen += PART_WEIGHT[p]!;
    if (GARMENTS.includes(p)) {
      weakest = Math.min(weakest, s);
      garments += 1;
    }
  }
  // Hair and shoes alone name nobody: at least one garment has to be in both pictures.
  return garments === 0 || seen < MIN_SEEN * TOTAL_WEIGHT ? { reid: 0, weakest: 0 } : { reid: sum / seen, weakest };
}

/** The match as one number: halved when a garment plainly differs. */
const judged = (m: OutfitMatch): number => (m.weakest < MIN_GARMENT ? m.reid / 2 : m.reid);

/**
 * The sample of `profile` that `shot` resembles most, garments considered: a sample whose shirt differs loses to one
 * that agrees all over, even if the rest of it fits a little better.
 */
export function matchOutfit(shot: Embedding, profile: readonly Embedding[]): OutfitMatch {
  const norms = partNorms(shot);
  let best: OutfitMatch = { reid: 0, weakest: 0 };
  for (const sample of profile) {
    const m = matchOne(shot, norms, sample);
    if (judged(m) > judged(best)) best = m;
  }
  return best;
}

/**
 * How alike the server takes `shot` and a profile to be, as one number for the fusion: the outfit match, halved when a
 * garment plainly differs. Red shirt against black shirt is then no match, however alike the jeans below are.
 */
export function outfitReid(shot: Embedding, profile: readonly Embedding[]): number {
  return judged(matchOutfit(shot, profile));
}

/** Whether two profiles will be mixed up: the typical sample of one fits the other as well as `LOOK_ALIKE`. */
export function lookAlike(a: readonly Embedding[], b: readonly Embedding[]): boolean {
  const typical = (from: readonly Embedding[], to: readonly Embedding[]): number => {
    const scores = from.map((s) => outfitReid(s, to)).sort((x, y) => x - y);
    return scores[Math.floor(scores.length / 2)] ?? 0;
  };
  return Math.max(typical(a, b), typical(b, a)) >= LOOK_ALIKE;
}

/** Pairs of profiles that will be mixed up, as index pairs (a < b). Told to the room, so somebody can put on a cap. */
export function lookAlikes(profiles: readonly (readonly Embedding[])[]): [number, number][] {
  const out: [number, number][] = [];
  for (let a = 0; a < profiles.length; a++) {
    for (let b = a + 1; b < profiles.length; b++) if (lookAlike(profiles[a]!, profiles[b]!)) out.push([a, b]);
  }
  return out;
}
