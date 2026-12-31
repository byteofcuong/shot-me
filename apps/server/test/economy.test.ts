import {
  BUY_SEC,
  ECONOMY,
  GEAR,
  MAX_HP,
  MEDKIT_HEAL,
  ROUND_OVER_SEC,
  WEAPONS,
  type ShopItemId,
  type TeamId,
} from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { buyItem, roundIncome, toLoadout, useMedkit } from "../src/rules/economy.js";
import {
  createRoom,
  endRound,
  joinRoom,
  setReady,
  startMatch,
  submitProfile,
  tick,
  type PlayerRecord,
  type Result,
  type Room,
} from "../src/rules/engine.js";

const T0 = 1_000_000;
const LIVE = T0 + BUY_SEC * 1000;
const ids = (n: number) => ({ playerId: `p${n}`, token: `token-${n}-xxxxxxxxxxxxxxxx` });

function ok(r: Result): Room {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r.room;
}
const player = (room: Room, id: string) => room.players.find((p) => p.playerId === id)!;
const patch = (room: Room, id: string, over: Partial<PlayerRecord>): Room => ({
  ...room,
  players: room.players.map((p) => (p.playerId === id ? { ...p, ...over } : p)),
});

/** Round 1, `buying`; p1 red, p2 blue. */
function shopRoom(settings: Partial<Room["settings"]> = {}): Room {
  let room = ok(joinRoom(createRoom("ABCD", "P1", ids(1), T0), "P2", ids(2), T0 + 1));
  room = { ...room, settings: { ...room.settings, ...settings } };
  for (const p of room.players) room = ok(setReady(room, p.playerId, true, T0));
  room = ok(startMatch(room, "p1"));
  for (const a of room.scanAssignments) room = ok(submitProfile(room, a.scannerId, a.subjectId, "v1", 16, T0));
  expect(room.state).toBe("buying");
  return room;
}

/** Finishes the live round with `winner` and moves on to whatever comes next. */
function playRound(room: Room, winner: TeamId | "draw", now: number): Room {
  const live = structuredClone(ok(tick(room, now)));
  expect(live.state).toBe("live");
  endRound(live, winner, "time", now);
  return ok(tick(live, now + ROUND_OVER_SEC * 1000));
}

describe("shop (I22, I23)", () => {
  const rich = () => patch(shopRoom(), "p1", { money: 9000 });
  const buy = (room: Room, item: ShopItemId) => buyItem(room, "p1", item);

  it("starts everyone with the free sidearm and the starting money", () => {
    expect(toLoadout(player(shopRoom(), "p1"))).toEqual({
      money: ECONOMY.start,
      primary: null,
      sidearm: "pistol",
      armor: { vest: 0, helmet: false },
      medkits: 0,
      ammo: [{ weaponId: "pistol", ammo: WEAPONS.pistol.magazine, reloadEndsAt: null }],
    });
  });

  it("sells one weapon per slot, replacing the old one", () => {
    let room = ok(buy(rich(), "smg"));
    room = ok(buy(room, "rifle"));
    room = ok(buy(room, "magnum"));
    const p = player(room, "p1");
    expect(p).toMatchObject({
      primary: "rifle",
      sidearm: "magnum",
      money: 9000 - WEAPONS.smg.price - WEAPONS.rifle.price - WEAPONS.magnum.price,
    });
    expect(Object.keys(p.magazines).sort()).toEqual(["magnum", "rifle"]);
  });

  it("refuses what the player cannot pay for, already has, or may not buy now", () => {
    expect(buy(shopRoom(), "rifle")).toEqual({ ok: false, error: "not-enough-money" });
    expect(buy(ok(buy(rich(), "rifle")), "rifle")).toEqual({ ok: false, error: "already-owned" });
    expect(buy(ok(buy(rich(), "helmet")), "helmet")).toEqual({ ok: false, error: "already-owned" });
    expect(buy(ok(buy(rich(), "vest-heavy")), "vest-light")).toEqual({ ok: false, error: "already-owned" });
    const two = ok(buy(ok(buy(rich(), "medkit")), "medkit"));
    expect(buy(two, "medkit")).toEqual({ ok: false, error: "already-owned" });
    expect(buy(ok(tick(rich(), LIVE)), "smg")).toEqual({ ok: false, error: "bad-state" });
  });

  it("a new vest replaces a worn one", () => {
    const room = ok(buy(patch(rich(), "p1", { vest: 12 }), "vest-light"));
    expect(player(room, "p1").vest).toBe(GEAR["vest-light"].vest);
  });
});

describe("medkit", () => {
  it("heals during a round, up to full, and is used up", () => {
    const live = ok(tick(shopRoom(), LIVE));
    expect(useMedkit(live, "p1")).toEqual({ ok: false, error: "not-owned" });
    expect(useMedkit(patch(live, "p1", { medkits: 1 }), "p1")).toEqual({ ok: false, error: "no-effect" });
    const healed = ok(useMedkit(patch(live, "p1", { medkits: 1, hp: 20 }), "p1"));
    expect(player(healed, "p1")).toMatchObject({ hp: 20 + MEDKIT_HEAL, medkits: 0 });
    expect(player(ok(useMedkit(patch(live, "p1", { medkits: 1, hp: MAX_HP - 10 }), "p1")), "p1").hp).toBe(MAX_HP);
    expect(useMedkit(patch(live, "p1", { medkits: 1, status: "dead" }), "p1")).toEqual({ ok: false, error: "not-alive" });
  });
});

describe("rounds (I19, I25, I26)", () => {
  it("pays winners and losers, more for a losing streak, and never above the cap", () => {
    expect(roundIncome("loss", 0)).toBe(ECONOMY.roundLoss);
    expect(roundIncome("loss", 9)).toBe(ECONOMY.roundLoss + ECONOMY.lossStreakBonus * ECONOMY.lossStreakMax);
    let room = playRound(shopRoom(), "red", LIVE);
    expect(room).toMatchObject({ state: "buying", round: 2, scores: { red: 1, blue: 0 }, lossStreak: { red: 0, blue: 1 } });
    expect(player(room, "p1").money).toBe(ECONOMY.start + ECONOMY.roundWin);
    expect(player(room, "p2").money).toBe(ECONOMY.start + ECONOMY.roundLoss);
    room = playRound(patch(room, "p1", { money: 8900 }), "red", LIVE + 100_000);
    expect(player(room, "p1").money).toBe(ECONOMY.max);
    expect(player(room, "p2").money).toBe(ECONOMY.start + 2 * ECONOMY.roundLoss + ECONOMY.lossStreakBonus);
  });

  it("survivors keep their gear; the eliminated start over with the free sidearm", () => {
    const gear = { primary: "rifle" as const, sidearm: "magnum" as const, vest: 40, helmet: true, medkits: 1 };
    let room = patch(patch(shopRoom({ livesPerRound: 3 }), "p1", gear), "p2", { ...gear, lives: 0 });
    room = playRound(room, "red", LIVE);
    expect(player(room, "p1")).toMatchObject({ ...gear, lives: 3, hp: MAX_HP, status: "alive" });
    expect(player(room, "p2")).toMatchObject({ primary: null, sidearm: "pistol", vest: 0, helmet: false, medkits: 0, lives: 3 });
    expect(Object.keys(player(room, "p2").magazines)).toEqual(["pistol"]);
  });

  it("time up: more lives win, then more hp, else nobody", () => {
    const live = ok(tick(shopRoom({ livesPerRound: 3 }), LIVE));
    const end = live.phaseEndsAt!;
    const winner = (room: Room) => ok(tick(room, end)).lastRound;
    expect(winner(live)).toEqual({ round: 1, winner: "draw", reason: "time" });
    expect(winner(patch(live, "p1", { hp: 40 }))).toMatchObject({ winner: "blue" });
    expect(winner(patch(patch(live, "p1", { hp: 40 }), "p2", { lives: 2 }))).toMatchObject({ winner: "red" });
  });

  it("ends at roundsToWin, or after the last possible round", () => {
    let room = shopRoom({ roundsToWin: 2 });
    room = playRound(room, "blue", LIVE);
    const won = playRound(room, "blue", LIVE + 100_000);
    expect(won).toMatchObject({ state: "ended", winner: "blue", scores: { red: 0, blue: 2 } });
    room = playRound(room, "draw", LIVE + 100_000);
    room = playRound(room, "draw", LIVE + 200_000);
    expect(room).toMatchObject({ state: "ended", round: 3, winner: "blue" });
  });
});
