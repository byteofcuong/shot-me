import { HELMET_HEAD_MULTIPLIER, ZONE_MULTIPLIER, type Weapon } from "./constants.js";
import type { HitZone } from "./types.js";

export interface BoxExtent {
  y: number;
  h: number;
}

/**
 * Metres × fraction-of-frame-height: a 1.7 m person seen by a portrait phone camera (vertical field of view about
 * 65°) fills 1.33 / d of the frame at d metres. Phones differ by roughly ±25 %, so treat the result as rough.
 */
const RANGE_K = 1.33;
const EDGE = 0.012;
/** The estimate is rough and children look further away than they are: only a target clearly past the range is refused. */
export const VISUAL_RANGE_SLACK = 1.8;

/**
 * Distance from how tall the person looks: the taller of two measures. `stature` is how tall they would stand in the
 * frame, which the phone knows when it sees their shoulders and hips: somebody crouching, or cut off at the knees, is
 * then not taken to be far away. The box is the other measure, good for a person bent towards the camera (a short
 * torso in the picture), and worth nothing when the frame cuts it. Null when neither says anything.
 */
export function visualRangeM(box: BoxExtent | null, stature?: number | null): number | null {
  const cut = !box || box.h <= 0.01 || box.y <= EDGE || box.y + box.h >= 1 - EDGE;
  const tall = Math.max(cut ? 0 : box.h, stature !== null && stature !== undefined && Number.isFinite(stature) ? stature : 0);
  return tall > 0.01 ? RANGE_K / tall : null;
}

/** Damage factor for a target `distanceM` away. An unknown distance (body cut by the frame) counts as close. */
export function damageFactor(
  weapon: Pick<Weapon, "falloffStartM" | "maxRangeM" | "minDamageFactor">,
  distanceM: number | null,
): number {
  if (distanceM === null || distanceM <= weapon.falloffStartM) return 1;
  const span = weapon.maxRangeM - weapon.falloffStartM;
  const k = span <= 0 ? 1 : Math.min(1, (distanceM - weapon.falloffStartM) / span);
  return 1 - k * (1 - weapon.minDamageFactor);
}

/**
 * Damage of one bullet before a vest takes its share (I24). Shared, so the phone can show the number at the trigger and
 * the server still decides it.
 */
export function bulletDamage(weapon: Weapon, zone: HitZone, helmet: boolean, distanceM: number | null): number {
  const zoneFactor = zone === "head" && helmet ? HELMET_HEAD_MULTIPLIER : ZONE_MULTIPLIER[zone];
  return Math.max(1, Math.round(weapon.damage * zoneFactor * damageFactor(weapon, distanceM)));
}
