import { WEAPONS, type AmmoState, type Loadout, type WeaponId } from "@shot-me/shared";

/**
 * Client-side mirror of the magazines so the trigger feels instant. The server stays authoritative
 * (ontology I17, I18): every ShotClaim / Reload ack corrects the local AmmoState of that weapon.
 * All times are server time (Date.now() + clockOffset).
 */
export type Arsenal = Partial<Record<WeaponId, AmmoState>>;

export const full = (weaponId: WeaponId): AmmoState => ({
  weaponId,
  ammo: WEAPONS[weaponId].magazine,
  reloadEndsAt: null,
});

/** Carried weapons, primary first. */
export const carried = (l: Pick<Loadout, "primary" | "sidearm">): WeaponId[] =>
  l.primary ? [l.primary, l.sidearm] : [l.sidearm];

export const arsenalOf = (l: Loadout): Arsenal => Object.fromEntries(l.ammo.map((a) => [a.weaponId, a]));

export const fullArsenal = (l: Pick<Loadout, "primary" | "sidearm">): Arsenal =>
  Object.fromEntries(carried(l).map((w) => [w, full(w)]));

/** Applies a finished reload. */
export function settle(a: AmmoState, now: number): AmmoState {
  return a.reloadEndsAt !== null && now >= a.reloadEndsAt ? full(a.weaponId) : a;
}

/**
 * The server's answer to one shot, seen while `inFlight` later shots are still on their way: it has not counted those
 * yet, so its number would make the ammo counter jump back up.
 */
export function reconcile(local: AmmoState, server: AmmoState, inFlight: number): AmmoState {
  if (server.reloadEndsAt !== null) return server;
  if (local.reloadEndsAt !== null && inFlight > 0) return local;
  return { ...server, ammo: Math.max(0, server.ammo - inFlight) };
}

export type Trigger = "fire" | "empty" | "reloading" | "cooldown";

/**
 * May the trigger fire now? The local cooldown is the full fire rate; the server tolerates a bit faster
 * (FIRE_RATE_TOLERANCE) to absorb clock noise, so a shot allowed here is never refused for rate.
 */
export function trigger(a: AmmoState, lastShotAt: number | undefined, now: number): Trigger {
  const s = settle(a, now);
  if (s.reloadEndsAt !== null) return "reloading";
  if (s.ammo <= 0) return "empty";
  if (lastShotAt !== undefined && now - lastShotAt < WEAPONS[a.weaponId].fireRateMs) return "cooldown";
  return "fire";
}

/** One round spent; the last one starts the automatic reload (I18). */
export function spend(a: AmmoState, now: number): AmmoState {
  const s = settle(a, now);
  const ammo = Math.max(0, s.ammo - 1);
  return { ...s, ammo, reloadEndsAt: ammo === 0 ? now + WEAPONS[a.weaponId].reloadMs : null };
}

export function startReload(a: AmmoState, now: number): AmmoState {
  const s = settle(a, now);
  if (s.reloadEndsAt !== null || s.ammo >= WEAPONS[a.weaponId].magazine) return s;
  return { ...s, reloadEndsAt: now + WEAPONS[a.weaponId].reloadMs };
}

/** Reload progress in [0, 1], or null when not reloading. */
export function reloadProgress(a: AmmoState, now: number): number | null {
  if (a.reloadEndsAt === null || now >= a.reloadEndsAt) return null;
  const total = WEAPONS[a.weaponId].reloadMs;
  return Math.min(1, Math.max(0, 1 - (a.reloadEndsAt - now) / total));
}

/** Unique enough per phone and shot; the server de-duplicates by it (I4). 8–40 characters. */
export function newShotId(): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : Math.random().toString(36).slice(2, 14).padEnd(12, "0");
  return `s${Date.now().toString(36)}${rand}`.slice(0, 40);
}
