/**
 * Phase 0 re-ID lab: export format shared by apps/web (/lab) and tools/analyze-lab.
 * Pure analysis so it can be unit-tested and reused.
 */
import type { FusionParams } from "./constants.js";
import { decideFromScores, fuseScores } from "./fusion.js";

export const EMBEDDER_IDS = ["color", "mobilenet", "osnet", "combo"] as const;
export type EmbedderId = (typeof EMBEDDER_IDS)[number];

export const LAB_DISTANCES = ["3m", "8m", "15m", "other"] as const;
export type LabDistance = (typeof LAB_DISTANCES)[number];
export const LAB_LIGHTS = ["sun", "shade", "indoor"] as const;
export type LabLight = (typeof LAB_LIGHTS)[number];

export interface LabPrediction {
  name: string;
  cos: number;
}

export interface LabSample {
  t: number;
  /** Profile name of the person really in the crosshair; null = someone not enrolled (bystander). */
  truth: string | null;
  distance: LabDistance;
  light: LabLight;
  device: string;
  /** Cosine against every enrolled profile, per embedder. */
  predictions: Partial<Record<EmbedderId, LabPrediction[]>>;
  detectMs: number;
  embedMs: Partial<Record<EmbedderId, number>>;
  fps: number;
}

export interface LabProfile {
  name: string;
  device: string;
  embeddings: Partial<Record<EmbedderId, number[][]>>;
}

export interface LabExport {
  kind: "shotme-lab";
  version: 1;
  embedderVersions: Partial<Record<EmbedderId, string>>;
  profiles: LabProfile[];
  samples: LabSample[];
}

export interface AccuracyCell {
  n: number;
  correct: number;
  accuracy: number;
}

export interface CalibrationResult {
  params: Pick<FusionParams, "temperature" | "minReid" | "minMargin" | "minFused">;
  /** Share of enrolled-person samples that became a correct hit. */
  hitRate: number;
  /** Share of all samples that became a hit on the wrong person (or on a bystander). */
  wrongRate: number;
  objective: number;
}

export interface EmbedderReport {
  embedder: EmbedderId;
  top1: AccuracyCell;
  byDistance: Partial<Record<LabDistance, AccuracyCell>>;
  byLight: Partial<Record<LabLight, AccuracyCell>>;
  meanEmbedMs: number;
  calibration: CalibrationResult | null;
}

export interface LabReport {
  samples: number;
  meanFps: number;
  meanDetectMs: number;
  embedders: EmbedderReport[];
  gate: { status: "pass" | "fail" | "insufficient-data"; pass: boolean; reasons: string[] };
}

/** A wrong hit costs this many correct hits in the calibration objective. */
export const WRONG_HIT_COST = 3;
export const GATE_MIN_ACCURACY = 0.9;
export const GATE_MIN_FPS = 10;
/** Below this the accuracy number is noise; the gate refuses to pass. */
export const GATE_MIN_NEAR_SAMPLES = 40;
export const GATE_MIN_PEOPLE = 3;

const mean = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function cell(samples: LabSample[], id: EmbedderId): AccuracyCell {
  const labelled = samples.filter((s) => s.truth !== null && s.predictions[id]?.length);
  const correct = labelled.filter((s) => top1(s.predictions[id]!) === s.truth).length;
  return { n: labelled.length, correct, accuracy: labelled.length ? correct / labelled.length : 0 };
}

function top1(preds: LabPrediction[]): string | undefined {
  let best: LabPrediction | undefined;
  for (const p of preds) if (!best || p.cos > best.cos) best = p;
  return best?.name;
}

function groupBy<K extends string>(samples: LabSample[], key: (s: LabSample) => K): Map<K, LabSample[]> {
  const m = new Map<K, LabSample[]>();
  for (const s of samples) m.set(key(s), [...(m.get(key(s)) ?? []), s]);
  return m;
}

export const CALIBRATION_GRID = {
  temperature: [0.02, 0.05, 0.1, 0.2],
  minReid: [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.85, 0.9],
  minMargin: [0, 0.1, 0.2, 0.3, 0.4],
  minFused: [0.4, 0.5, 0.6, 0.7, 0.8],
};

export function calibrate(samples: LabSample[], id: EmbedderId): CalibrationResult | null {
  const usable = samples.filter((s) => s.predictions[id]?.length);
  if (usable.length === 0) return null;
  const enrolled = usable.filter((s) => s.truth !== null).length;
  let best: CalibrationResult | null = null;
  for (const temperature of CALIBRATION_GRID.temperature)
    for (const minReid of CALIBRATION_GRID.minReid)
      for (const minMargin of CALIBRATION_GRID.minMargin)
        for (const minFused of CALIBRATION_GRID.minFused) {
          const params = { temperature, minReid, minMargin, minFused };
          let correct = 0;
          let wrong = 0;
          for (const s of usable) {
            const raw = s.predictions[id]!.map((p) => ({ playerId: p.name, isEnemy: true, reid: p.cos, geo: 1 }));
            const d = decideFromScores(fuseScores(raw, params), params);
            if (d.kind !== "hit") continue;
            if (d.targetId === s.truth) correct++;
            else wrong++;
          }
          const objective = correct - WRONG_HIT_COST * wrong;
          if (!best || objective > best.objective) {
            best = {
              params,
              hitRate: enrolled ? correct / enrolled : 0,
              wrongRate: wrong / usable.length,
              objective,
            };
          }
        }
  return best;
}

export function analyzeLab(data: Pick<LabExport, "samples">): LabReport {
  const { samples } = data;
  const ids = EMBEDDER_IDS.filter((id) => samples.some((s) => s.predictions[id]?.length));
  const embedders = ids.map((id): EmbedderReport => {
    const byDistance: EmbedderReport["byDistance"] = {};
    for (const [k, g] of groupBy(samples, (s) => s.distance)) byDistance[k] = cell(g, id);
    const byLight: EmbedderReport["byLight"] = {};
    for (const [k, g] of groupBy(samples, (s) => s.light)) byLight[k] = cell(g, id);
    return {
      embedder: id,
      top1: cell(samples, id),
      byDistance,
      byLight,
      meanEmbedMs: mean(samples.flatMap((s) => (s.embedMs[id] !== undefined ? [s.embedMs[id]!] : []))),
      calibration: calibrate(samples, id),
    };
  });

  const meanFps = mean(samples.map((s) => s.fps));
  const near = samples.filter((s) => s.distance === "3m" || s.distance === "8m");
  const bestNear = Math.max(0, ...ids.map((id) => cell(near, id).accuracy));
  const dataReasons: string[] = [];
  const reasons: string[] = [];
  const nearLabelled = near.filter((s) => s.truth !== null);
  const people = new Set(nearLabelled.map((s) => s.truth)).size;
  if (nearLabelled.length < GATE_MIN_NEAR_SAMPLES)
    dataReasons.push(`only ${nearLabelled.length} labelled samples at 3m/8m (need ${GATE_MIN_NEAR_SAMPLES})`);
  if (people < GATE_MIN_PEOPLE) dataReasons.push(`only ${people} different people labelled (need ${GATE_MIN_PEOPLE})`);
  if (nearLabelled.length === 0) {
    // nothing to measure
  } else if (bestNear < GATE_MIN_ACCURACY)
    reasons.push(`best top-1 accuracy at <=8m is ${(bestNear * 100).toFixed(1)}% (< ${GATE_MIN_ACCURACY * 100}%)`);
  if (meanFps < GATE_MIN_FPS) reasons.push(`mean FPS ${meanFps.toFixed(1)} (< ${GATE_MIN_FPS})`);

  return {
    samples: samples.length,
    meanFps,
    meanDetectMs: mean(samples.map((s) => s.detectMs)),
    embedders,
    gate: {
      status: dataReasons.length ? "insufficient-data" : reasons.length ? "fail" : "pass",
      pass: dataReasons.length === 0 && reasons.length === 0,
      reasons: [...dataReasons, ...reasons],
    },
  };
}
