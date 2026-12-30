import { DEFAULT_FUSION_PARAMS, type FusionParams } from "./constants.js";
import { angleDiffDeg, bearingDeg, distanceM, toDeg } from "./geo.js";
import type { Embedding, GeoPose } from "./types.js";
import { maxCosine } from "./vector.js";

/**
 * Hit attribution (ADR 0001). Pure: the server calls it to decide, the client may call it for debugging.
 *
 * Candidates should include every living player except the shooter, teammates too: a teammate in the
 * crosshair must win the ranking and cause a "friendly" rejection instead of being mistaken for an enemy.
 */
export interface FusionCandidate {
  playerId: string;
  isEnemy: boolean;
  profile: readonly Embedding[];
  geoPose: GeoPose | null;
}

export interface FusionInput {
  shot: Embedding;
  shooterPose: GeoPose | null;
  candidates: readonly FusionCandidate[];
  maxRangeM: number;
  now: number;
  /** Distance judged from the target's size in the picture (range.ts); null or omitted when unknown. */
  visualRangeM?: number | null;
  /** How alike the shot and a profile are, in [0, 1]. Default: best cosine. Outfits compare part by part (outfit.ts). */
  alike?: (shot: Embedding, profile: readonly Embedding[]) => number;
  params?: Partial<FusionParams>;
}

export interface FusionScore {
  playerId: string;
  isEnemy: boolean;
  /** How alike the shot and the candidate's profile are: best cosine, or the outfit match. */
  reid: number;
  /** Geo likelihood in [0, 1]; 1 means neutral (no usable geo data). */
  geo: number;
  /** Posterior after softmax(reid) x geo, normalised over candidates. */
  fused: number;
}

/**
 * `no-target` is decided before fusion (the shooter's phone saw nobody in the crosshair), `protected` after it (the
 * target has just respawned).
 */
export type RejectReason =
  | "no-target"
  | "protected"
  | "no-candidates"
  | "out-of-view"
  | "low-confidence"
  | "ambiguous"
  | "friendly";

export type FusionDecision =
  | { kind: "hit"; targetId: string; scores: FusionScore[] }
  | { kind: "reject"; reason: RejectReason; scores: FusionScore[] };

function usablePose(p: GeoPose | null, now: number, params: FusionParams): p is GeoPose {
  return p !== null && p.accuracyM <= params.gpsMaxAccuracyM && now - p.t <= params.maxPoseAgeMs;
}

/** Likelihood that `target` is in the shooter's line of fire. Returns 1 (neutral) when geo data is unusable. */
export function geoLikelihood(
  shooter: GeoPose | null,
  target: GeoPose | null,
  maxRangeM: number,
  now: number,
  params: FusionParams = DEFAULT_FUSION_PARAMS,
): number {
  if (!usablePose(shooter, now, params) || !usablePose(target, now, params)) return 1;
  if (shooter.headingDeg === null) return 1;
  const gpsErr = Math.hypot(shooter.accuracyM, target.accuracyM);
  const d = distanceM(shooter, target);
  if (d - gpsErr > maxRangeM) return 0;
  const headingErr = shooter.headingAccuracyDeg ?? params.defaultHeadingAccuracyDeg;
  const sigma = headingErr + toDeg(Math.atan(gpsErr / Math.max(d, 1)));
  const delta = angleDiffDeg(shooter.headingDeg, bearingDeg(shooter, target));
  const geo = Math.exp(-((delta / sigma) ** 2));
  return geo < params.minGeo ? 0 : geo;
}

/**
 * How well the GPS distance agrees with the distance judged from the picture, in [minRange, 1]. Neutral (1) when either
 * is unknown. GPS error and the ±40 % of the visual estimate both widen the tolerance.
 */
export function rangeLikelihood(
  shooter: GeoPose | null,
  target: GeoPose | null,
  visualM: number | null | undefined,
  now: number,
  params: FusionParams = DEFAULT_FUSION_PARAMS,
): number {
  if (visualM === null || visualM === undefined) return 1;
  if (!usablePose(shooter, now, params) || !usablePose(target, now, params)) return 1;
  const sigma = Math.hypot(shooter.accuracyM, target.accuracyM) + 0.4 * visualM;
  const delta = distanceM(shooter, target) - visualM;
  return Math.max(params.minRange, Math.exp(-((delta / sigma) ** 2)));
}

/** Per-candidate inputs once re-ID and geo have been computed. */
export type RawScore = Omit<FusionScore, "fused">;

/** Softmax over re-ID, weighted by geo, normalised. Sorted best first. */
export function fuseScores(raw: readonly RawScore[], params: Partial<FusionParams> = {}): FusionScore[] {
  const p = { ...DEFAULT_FUSION_PARAMS, ...params };
  if (raw.length === 0) return [];
  const maxLogit = Math.max(...raw.map((r) => r.reid / p.temperature));
  const unnorm = raw.map((r) => Math.exp(r.reid / p.temperature - maxLogit) * r.geo);
  const total = unnorm.reduce((a, b) => a + b, 0);
  return raw
    .map((r, i) => ({ ...r, fused: total > 0 ? unnorm[i]! / total : 0 }))
    .sort((a, b) => b.fused - a.fused || b.reid - a.reid);
}

/** Decision rule on already-fused scores (sorted best first). See ADR 0003 for the order of checks. */
export function decideFromScores(scores: FusionScore[], params: Partial<FusionParams> = {}): FusionDecision {
  const p = { ...DEFAULT_FUSION_PARAMS, ...params };
  const [top, second] = scores;
  if (!top) return { kind: "reject", reason: "no-candidates", scores };
  if (top.fused === 0) return { kind: "reject", reason: "out-of-view", scores };
  if (top.reid < p.minReid) return { kind: "reject", reason: "low-confidence", scores };
  // Strong appearance match but split between look-alikes: ambiguous, not low confidence.
  if (second && top.fused - second.fused < p.minMargin) return { kind: "reject", reason: "ambiguous", scores };
  if (top.fused < p.minFused) return { kind: "reject", reason: "low-confidence", scores };
  if (!top.isEnemy) return { kind: "reject", reason: "friendly", scores };
  return { kind: "hit", targetId: top.playerId, scores };
}

export function scoreCandidates(input: FusionInput): FusionScore[] {
  const params = { ...DEFAULT_FUSION_PARAMS, ...input.params };
  const raw = input.candidates.map((c) => ({
    playerId: c.playerId,
    isEnemy: c.isEnemy,
    reid: (input.alike ?? maxCosine)(input.shot, c.profile),
    geo:
      geoLikelihood(input.shooterPose, c.geoPose, input.maxRangeM, input.now, params) *
      rangeLikelihood(input.shooterPose, c.geoPose, input.visualRangeM, input.now, params),
  }));
  return fuseScores(raw, params);
}

export function decideHit(input: FusionInput): FusionDecision {
  return decideFromScores(scoreCandidates(input), input.params);
}
