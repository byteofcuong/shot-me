/**
 * Money, the shop and what players carry between rounds, as pure functions (ontology I22–I26). The functions named
 * after a command return a Result; the helpers mutate the already-cloned room they are given.
 */
import {
  ECONOMY,
  GEAR,
  MAX_HP,
  MAX_MEDKITS,
  MEDKIT_HEAL,
  WEAPONS,
  isGear,
  priceOf,
  type Loadout,
  type ShopItemId,
  type TeamId,
  type WeaponId,
} from "@shot-me/shared";
import { ammoState, done, fail, withPlayer, type Magazine, type PlayerRecord, type Result, type Room } from "./engine.js";

export const fullMagazine = (weaponId: WeaponId): Magazine => ({
  ammo: WEAPONS[weaponId].magazine,
  reloadEndsAt: null,
  lastShotAt: null,
  paidUntil: 0,
});

export const carried = (p: Pick<PlayerRecord, "primary" | "sidearm">): WeaponId[] =>
  p.primary ? [p.primary, p.sidearm] : [p.sidearm];

/** Every carried weapon gets a full magazine; weapons no longer carried lose theirs. */
export function refill(p: PlayerRecord): void {
  p.magazines = Object.fromEntries(carried(p).map((w) => [w, fullMagazine(w)]));
}

export function pay(p: PlayerRecord, amount: number): void {
  p.money = Math.min(ECONOMY.max, p.money + amount);
}

/** Round income. A team's `lossStreak` counts the losses before this one. */
export function roundIncome(outcome: "win" | "loss" | "draw", lossStreak: number): number {
  if (outcome === "win") return ECONOMY.roundWin;
  if (outcome === "draw") return ECONOMY.roundDraw;
  return ECONOMY.roundLoss + ECONOMY.lossStreakBonus * Math.min(lossStreak, ECONOMY.lossStreakMax);
}

export function payRound(room: Room, winner: TeamId | "draw"): void {
  for (const p of room.players) {
    if (p.status === "left") continue;
    const outcome = winner === "draw" ? "draw" : winner === p.teamId ? "win" : "loss";
    pay(p, roundIncome(outcome, room.lossStreak[p.teamId]));
  }
  for (const team of ["red", "blue"] as const) {
    if (winner !== "draw") room.lossStreak[team] = winner === team ? 0 : room.lossStreak[team] + 1;
  }
}

export function buyItem(room: Room, playerId: string, itemId: ShopItemId): Result {
  return withPlayer(room, playerId, (next, p) => {
    if (next.state !== "buying") return fail("bad-state");
    const refused = purchaseError(p, itemId);
    if (refused) return fail(refused);
    if (p.money < priceOf(itemId)) return fail("not-enough-money");
    p.money -= priceOf(itemId);
    if (!isGear(itemId)) {
      if (WEAPONS[itemId].slot === "primary") p.primary = itemId;
      else p.sidearm = itemId;
      refill(p);
    } else if (itemId === "helmet") p.helmet = true;
    else if (itemId === "medkit") p.medkits += 1;
    else p.vest = GEAR[itemId].vest!;
    return done(next);
  });
}

function purchaseError(p: PlayerRecord, itemId: ShopItemId): "already-owned" | null {
  if (!isGear(itemId)) return carried(p).includes(itemId) ? "already-owned" : null;
  if (itemId === "helmet") return p.helmet ? "already-owned" : null;
  if (itemId === "medkit") return p.medkits >= MAX_MEDKITS ? "already-owned" : null;
  return p.vest >= GEAR[itemId].vest! ? "already-owned" : null;
}

export function useMedkit(room: Room, playerId: string): Result {
  return withPlayer(room, playerId, (next, p) => {
    if (next.state !== "live") return fail("bad-state");
    if (p.status !== "alive") return fail("not-alive");
    if (p.medkits <= 0) return fail("not-owned");
    if (p.hp >= MAX_HP) return fail("no-effect");
    p.medkits -= 1;
    p.hp = Math.min(MAX_HP, p.hp + MEDKIT_HEAL);
    return done(next);
  });
}

export const toLoadout = (p: PlayerRecord): Loadout => ({
  money: p.money,
  primary: p.primary,
  sidearm: p.sidearm,
  armor: { vest: p.vest, helmet: p.helmet },
  medkits: p.medkits,
  ammo: carried(p).map((w) => ammoState(p, w)),
});
