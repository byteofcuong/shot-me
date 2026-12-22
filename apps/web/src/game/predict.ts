import { VISUAL_RANGE_SLACK, bulletDamage, type HitZone, type Weapon } from "@shot-me/shared";

/** Somebody the shot may have hit, as far as the phone knows. */
export interface Prey {
  helmet: boolean;
}

/**
 * What a shot that struck a body will do, shown before the server answers (ADR 0010). Null = show nothing yet: out of
 * range, or nobody can be hit. `damage` is null when it depends on which of them it was.
 */
export function predictHit(
  weapon: Weapon,
  zone: HitZone,
  distanceM: number | null,
  prey: readonly Prey[],
): { damage: number | null } | null {
  if (prey.length === 0) return null;
  if (distanceM !== null && distanceM > weapon.maxRangeM * VISUAL_RANGE_SLACK) return null;
  const damages = prey.map((p) => bulletDamage(weapon, zone, p.helmet, distanceM));
  return { damage: damages.every((d) => d === damages[0]) ? damages[0]! : null };
}
