import type { HitZone } from "./types.js";

export type WeaponId = "pistol" | "magnum" | "smg" | "shotgun" | "rifle" | "sniper";
/** A player carries one weapon per slot. The sidearm slot is never empty (ontology I23). */
export type WeaponSlot = "primary" | "sidearm";

export interface Weapon {
  weaponId: WeaponId;
  slot: WeaponSlot;
  price: number;
  damage: number;
  fireRateMs: number;
  /** Keeps firing while the trigger is held. */
  auto: boolean;
  magazine: number;
  reloadMs: number;
  maxRangeM: number;
  /** Full damage up to this distance, then falling linearly to `minDamageFactor` at `maxRangeM`. */
  falloffStartM: number;
  minDamageFactor: number;
  /** View magnification while aiming down sights. */
  zoom: number;
  /** View kick per shot from the hip, in view-height percent. Aiming multiplies it by `adsRecoil`. */
  recoil: number;
  adsRecoil: number;
  /** Bullet spread radius in view-height percent: resting from the hip, resting while aiming, added per shot. */
  spreadHip: number;
  spreadAds: number;
  spreadPerShot: number;
}

/**
 * Balance table, to be tuned after field tests. Rates of fire are close to the real guns' (rifle 600, SMG 800 rounds a
 * minute). The first bullet goes almost exactly where the crosshair points; it is the burst that opens the spread.
 */
export const WEAPONS: Readonly<Record<WeaponId, Weapon>> = {
  pistol: {
    weaponId: "pistol",
    slot: "sidearm",
    price: 0,
    damage: 20,
    fireRateMs: 170,
    auto: false,
    magazine: 12,
    reloadMs: 1300,
    maxRangeM: 18,
    falloffStartM: 7,
    minDamageFactor: 0.55,
    zoom: 1.2,
    recoil: 1.5,
    adsRecoil: 0.6,
    spreadHip: 0.35,
    spreadAds: 0.05,
    spreadPerShot: 0.4,
  },
  magnum: {
    weaponId: "magnum",
    slot: "sidearm",
    price: 600,
    damage: 48,
    fireRateMs: 480,
    auto: false,
    magazine: 6,
    reloadMs: 2100,
    maxRangeM: 24,
    falloffStartM: 9,
    minDamageFactor: 0.6,
    zoom: 1.25,
    recoil: 4.2,
    adsRecoil: 0.65,
    spreadHip: 0.4,
    spreadAds: 0.05,
    spreadPerShot: 1.4,
  },
  smg: {
    weaponId: "smg",
    slot: "primary",
    price: 1200,
    damage: 13,
    fireRateMs: 75,
    auto: true,
    magazine: 32,
    reloadMs: 1700,
    maxRangeM: 18,
    falloffStartM: 6,
    minDamageFactor: 0.5,
    zoom: 1.2,
    recoil: 0.75,
    adsRecoil: 0.6,
    spreadHip: 0.6,
    spreadAds: 0.25,
    spreadPerShot: 0.17,
  },
  shotgun: {
    weaponId: "shotgun",
    slot: "primary",
    price: 1400,
    damage: 92,
    fireRateMs: 800,
    auto: false,
    magazine: 6,
    reloadMs: 2600,
    maxRangeM: 13,
    falloffStartM: 3,
    minDamageFactor: 0.15,
    zoom: 1.15,
    recoil: 5,
    adsRecoil: 0.75,
    spreadHip: 1.2,
    spreadAds: 0.9,
    spreadPerShot: 1,
  },
  rifle: {
    weaponId: "rifle",
    slot: "primary",
    price: 2600,
    damage: 22,
    fireRateMs: 100,
    auto: true,
    magazine: 30,
    reloadMs: 2200,
    maxRangeM: 30,
    falloffStartM: 14,
    minDamageFactor: 0.7,
    zoom: 1.5,
    recoil: 1.05,
    adsRecoil: 0.5,
    spreadHip: 0.45,
    spreadAds: 0.06,
    spreadPerShot: 0.22,
  },
  sniper: {
    weaponId: "sniper",
    slot: "primary",
    price: 3200,
    damage: 95,
    fireRateMs: 1300,
    auto: false,
    magazine: 5,
    reloadMs: 2900,
    maxRangeM: 45,
    falloffStartM: 45,
    minDamageFactor: 1,
    zoom: 3,
    recoil: 6,
    adsRecoil: 0.7,
    spreadHip: 5,
    spreadAds: 0.02,
    spreadPerShot: 2,
  },
};
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];
export const DEFAULT_SIDEARM: WeaponId = "pistol";

export const ZONE_MULTIPLIER: Readonly<Record<HitZone, number>> = { head: 2, torso: 1, limb: 0.75 };
/** Head multiplier against a player wearing a helmet. */
export const HELMET_HEAD_MULTIPLIER = 1.3;
/** Share of body damage a vest takes while it has points left. */
export const VEST_ABSORB = 0.5;

export const MAX_HP = 100;
export const MAX_PLAYERS_PER_TEAM = 4;

// ---- shop (ontology ShopItem) ----------------------------------------------------------------------------

export type GearId = "vest-light" | "vest-heavy" | "helmet" | "medkit";
export type ShopItemId = Exclude<WeaponId, "pistol"> | GearId;

export interface Gear {
  gearId: GearId;
  price: number;
  /** Vest points. */
  vest?: number;
}
export const GEAR: Readonly<Record<GearId, Gear>> = {
  "vest-light": { gearId: "vest-light", price: 400, vest: 50 },
  "vest-heavy": { gearId: "vest-heavy", price: 900, vest: 100 },
  helmet: { gearId: "helmet", price: 350 },
  medkit: { gearId: "medkit", price: 250 },
};
export const GEAR_IDS = Object.keys(GEAR) as GearId[];
export const SHOP_ITEM_IDS: readonly ShopItemId[] = ["magnum", "smg", "shotgun", "rifle", "sniper", ...GEAR_IDS];

export const isGear = (id: ShopItemId): id is GearId => id in GEAR;
export const priceOf = (id: ShopItemId): number => (isGear(id) ? GEAR[id].price : WEAPONS[id].price);

export const MAX_MEDKITS = 2;
export const MEDKIT_HEAL = 50;

/** Money rules. Everyone starts equal; losing streaks pay more so a team can come back. */
export const ECONOMY = {
  start: 800,
  max: 9000,
  roundWin: 2400,
  roundDraw: 1800,
  roundLoss: 1500,
  /** Added per earlier consecutive loss, up to `lossStreakMax` times. */
  lossStreakBonus: 400,
  lossStreakMax: 3,
  kill: 250,
  headshotBonus: 100,
  assist: 100,
} as const;

/** Damage to one victim life that earns an assist. */
export const ASSIST_MIN_DAMAGE = 35;
/** Kills closer together than this chain into a multi-kill. */
export const MULTI_KILL_WINDOW_MS = 15_000;
/** After a respawn a player cannot be hit for this long, or until their first shot. */
export const SPAWN_PROTECT_MS = 3000;

// ---- match settings ------------------------------------------------------------------------------------------

export interface MatchSettings {
  /** Round wins needed to take the match. At most 2 × roundsToWin − 1 rounds are played. */
  roundsToWin: number;
  livesPerRound: number;
  roundSec: number;
  respawnSec: number;
  detectionMode: "fusion" | "apriltag";
}

export const DEFAULT_MATCH_SETTINGS: Readonly<MatchSettings> = {
  roundsToWin: 3,
  livesPerRound: 3,
  roundSec: 180,
  respawnSec: 6,
  detectionMode: "fusion",
};

export const maxRounds = (s: Pick<MatchSettings, "roundsToWin">): number => s.roundsToWin * 2 - 1;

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
  /**
   * Floor of the visual-range factor (ADR 0007): how tall the target looks says how far they are, which separates
   * look-alikes at different distances. It only re-weights candidates, it never drops one.
   */
  minRange: number;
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
  minRange: 0.35,
};
