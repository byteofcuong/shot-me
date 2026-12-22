import { PROFILE_TARGET_EMBEDDINGS } from "@shot-me/shared";
import type { Person } from "../vision/types.js";
import { goodForEnrolment } from "../vision/zones.js";

/** What the scanner should do next, shown as the big instruction line. */
export type ScanGuidance = "searching" | "crowded" | "closer" | "back-up" | "partial" | "hold";

export const SCAN_RULES = {
  /** Person box height as a fraction of the frame. Below: too far for clothing detail. */
  minHeight: 0.35,
  /** Above: head or feet are probably cut off, and the legs region is lost. */
  maxHeight: 0.96,
  /** A second person this tall relative to the subject could be the one cropped by mistake. */
  crowdRatio: 0.6,
  /** Spread samples over the subject's turn instead of 16 near-identical frames. */
  intervalMs: 280,
};

/** Samples taken while the subject turns around normally; the rest in the aiming pose, phone up in front of the face. */
export const TURN_SAMPLES = 12;
export type ScanPose = "turn" | "aim";
export const scanPose = (samples: number): ScanPose => (samples < TURN_SAMPLES ? "turn" : "aim");

export interface FrameAssessment {
  guidance: ScanGuidance;
  /** The largest person, also when the frame is not good enough to sample (to draw the box). */
  target: Person | null;
}

export function assessFrame(persons: readonly Person[]): FrameAssessment {
  const sorted = [...persons].sort((a, b) => b.bbox.h - a.bbox.h);
  const target = sorted[0] ?? null;
  if (!target) return { guidance: "searching", target: null };
  const second = sorted[1];
  if (second && second.bbox.h >= target.bbox.h * SCAN_RULES.crowdRatio) return { guidance: "crowded", target };
  if (target.bbox.h < SCAN_RULES.minHeight) return { guidance: "closer", target };
  if (target.bbox.h > SCAN_RULES.maxHeight) return { guidance: "back-up", target };
  if (!goodForEnrolment(target, SCAN_RULES.minHeight)) return { guidance: "partial", target };
  return { guidance: "hold", target };
}

/** Rounds to 4 decimals: plenty for cosine similarity, and a third of the JSON size. */
export const compactEmbedding = (v: Float32Array): number[] => Array.from(v, (x) => Math.round(x * 1e4) / 1e4);

/** Collects one AppearanceProfile: `goal` embeddings, at least `intervalMs` apart. */
export class ScanCollector {
  readonly samples: number[][] = [];
  private lastAt = Number.NEGATIVE_INFINITY;

  constructor(
    readonly goal = PROFILE_TARGET_EMBEDDINGS,
    readonly intervalMs = SCAN_RULES.intervalMs,
  ) {}

  get done(): boolean {
    return this.samples.length >= this.goal;
  }

  get progress(): number {
    return Math.min(1, this.samples.length / this.goal);
  }

  wants(now: number): boolean {
    return !this.done && now - this.lastAt >= this.intervalMs;
  }

  add(vector: Float32Array, now: number): void {
    if (this.done) return;
    this.samples.push(compactEmbedding(vector));
    this.lastAt = now;
  }
}
