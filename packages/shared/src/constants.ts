import type { HitZone } from "./types.js";

export interface Weapon {
  weaponId: WeaponId;
  damage: number;
  fireRateMs: number;
  magazine: number;
  reloadMs: number;
  maxRangeM: number;
  zoom: number;
}

export type WeaponId = "pistol" | "rifle" | "sniper";

/** Starting values from docs/plan.md, to be tuned after field tests. */
export const WEAPONS: Readonly<Record<WeaponId, Weapon>> = {
  pistol: {
    weaponId: "pistol",
    damage: 25,
    fireRateMs: 400,
    magazine: 12,
    reloadMs: 1200,
    maxRangeM: 15,
    zoom: 1,
  },
  rifle: {
    weaponId: "rifle",
    damage: 20,
    fireRateMs: 150,
    magazine: 30,
    reloadMs: 2000,
    maxRangeM: 25,
    zoom: 1,
  },
  sniper: {
    weaponId: "sniper",
    damage: 80,
    fireRateMs: 1500,
    magazine: 5,
    reloadMs: 2500,
    maxRangeM: 40,
    zoom: 2,
  },
};

export const ZONE_MULTIPLIER: Readonly<Record<HitZone, number>> = { head: 2, torso: 1, limb: 0.75 };

export const MAX_HP = 100;
export const MAX_PLAYERS_PER_TEAM = 4;

export interface MatchSettings {
  killTarget: number;
  durationSec: number;
  respawnSec: number;
  detectionMode: "fusion" | "apriltag";
}

export const DEFAULT_MATCH_SETTINGS: Readonly<MatchSettings> = {
  killTarget: 20,
  durationSec: 7 * 60,
  respawnSec: 8,
  detectionMode: "fusion",
};

/** Fusion parameters. Calibrate with Phase 0 lab data (tools/analyze-lab). */
export interface FusionParams {
  /** Softmax temperature applied to re-ID cosine scores. */
  temperature: number;
  /** Minimum fused probability for the top candidate. */
  minFused: number;
  /** Minimum gap between top-1 and top-2 fused probability. */
  minMargin: number;
  /** Minimum raw cosine for the top candidate; guards against bystanders when few players are left. */
  minReid: number;
  /** GPS readings worse than this (metres) make the geo layer neutral. */
  gpsMaxAccuracyM: number;
  /** Heading error assumed when the device does not report one, degrees. */
  defaultHeadingAccuracyDeg: number;
  /** GeoPose older than this (ms) is treated as unknown. */
  maxPoseAgeMs: number;
  /**
   * Hard geo gate: a candidate whose geo likelihood is below this is dropped (geo = 0), so a lone
   * look-alike standing behind the shooter cannot win after normalisation. 0.02 ≈ 2σ off the heading.
   */
  minGeo: number;
}

export const DEFAULT_FUSION_PARAMS: Readonly<FusionParams> = {
  temperature: 0.05,
  minFused: 0.6,
  minMargin: 0.2,
  minReid: 0.5,
  gpsMaxAccuracyM: 25,
  defaultHeadingAccuracyDeg: 20,
  maxPoseAgeMs: 5000,
  minGeo: 0.02,
};
