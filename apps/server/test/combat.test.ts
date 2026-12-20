import { COUNTDOWN_SEC, MAX_HP, WEAPONS, type GeoPose, type ShotClaim } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { fireShot, reload, type ShotContext } from "../src/rules/combat.js";
import {
  createRoom,
  joinRoom,
  leaveRoom,
  setReady,
  startMatch,
  submitProfile,
  tick,
  toSnapshot,
  type Result,
  type Room,
} from "../src/rules/engine.js";

const T0 = 1_000_000;
const LIVE = T0 + COUNTDOWN_SEC * 1000;
const DIM = 16;
const ids = (n: number) => ({ playerId: `p${n}`, token: `token-${n}-xxxxxxxxxxxxxxxx` });

function ok(r: Result): Room {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r.room;
}

/** Distinct, orthogonal appearance per player: p1 → e0, p2 → e1, … */
const look = (n: number): number[] => Array.from({ length: DIM }, (_, i) => (i === n - 1 ? 1 : 0));

/** A live room with `n` players: p1, p3 red; p2, p4 blue. Everyone profiled with `look(i)`. */
function liveRoom(n = 4, settings: Partial<Room["settings"]> = {}): { room: Room; ctx: ShotContext } {
  let room = createRoom("ABCD", "P1", ids(1), T0);
  for (let i = 2; i <= n; i++) room = ok(joinRoom(room, `P${i}`, ids(i), T0 + i));
  room = { ...room, settings: { ...room.settings, ...settings } };
  for (const p of room.players) room = ok(setReady(room, p.playerId, true));
  room = ok(startMatch(room, "p1"));
  for (const a of room.scanAssignments)
    room = ok(submitProfile(room, a.scannerId, a.subjectId, "v1", DIM, T0));
  room = ok(tick(room, LIVE));
  expect(room.state).toBe("live");
  const profiles = new Map(room.players.map((p, i) => [p.playerId, [look(i + 1)]]));
  return { room, ctx: { profiles, poses: new Map() } };
}

let seq = 0;
function shot(target: number | null, over: Partial<ShotClaim> = {}): ShotClaim {
  return {
    shotId: `shot-${String(++seq).padStart(6, "0")}`,
    weaponId: "pistol",
    t: over.t ?? LIVE,
    targetEmbedding: target === null ? null : look(target),
    bbox: target === null ? null : { x: 0.4, y: 0.1, w: 0.2, h: 0.8 },
    hitZone: target === null ? null : "torso",
    geoPose: null,
    tagId: null,
    ...over,
  };
}

const player = (room: Room, id: string) => room.players.find((p) => p.playerId === id)!;

describe("firing", () => {
  it("hits the enemy in the crosshair, by zone, and reports ammo (I1)", () => {
    const { room, ctx } = liveRoom();
    const r = fireShot(room, "p1", shot(2, { hitZone: "head" }), ctx, LIVE);
    expect(r.ok && r.quiet).toBe(false);
    const next = ok(r);
    expect(player(next, "p2").hp).toBe(MAX_HP - WEAPONS.pistol.damage * 2);
    expect(r.ok && r.combat).toEqual([
      {
        name: "Hit",
        data: expect.objectContaining({
          shooterId: "p1",
          targetId: "p2",
          damage: 50,
          hitZone: "head",
          hp: 50,
        }),
      },
    ]);
    expect(r.ammo).toEqual({ weaponId: "pistol", ammo: WEAPONS.pistol.magazine - 1, reloadEndsAt: null });
    expect(toSnapshot(next, LIVE).players.find((p) => p.playerId === "p2")!.vitals.hp).toBe(50);
  });

  it("a miss costs a round, tells only the shooter, and is not broadcast", () => {
    const { room, ctx } = liveRoom();
    const r = fireShot(room, "p1", shot(null), ctx, LIVE);
    expect(r.ok && r.quiet).toBe(true);
    expect(r.ok && r.combat).toEqual([
      { name: "ShotRejected", data: expect.objectContaining({ reason: "no-target" }), to: "p1" },
    ]);
    expect(r.ammo!.ammo).toBe(WEAPONS.pistol.magazine - 1);
  });

  it("refuses to damage a teammate (I3)", () => {
    const { room, ctx } = liveRoom();
    const r = fireShot(room, "p1", shot(3), ctx, LIVE); // p3 is red like p1
    expect(r.ok && r.combat[0]).toMatchObject({ name: "ShotRejected", data: { reason: "friendly" } });
    expect(player(ok(r), "p3").hp).toBe(MAX_HP);
  });

  it("drops duplicates, stale claims and shots faster than the fire rate (I4, I17)", () => {
    const { room, ctx } = liveRoom();
    const first = shot(2, { weaponId: "rifle" });
    const after = ok(fireShot(room, "p1", first, ctx, LIVE));
    expect(fireShot(after, "p1", { ...first }, ctx, LIVE + 1000)).toEqual({
      ok: false,
      error: "duplicate-shot",
    });
    expect(fireShot(after, "p1", shot(2, { weaponId: "rifle", t: LIVE - 10_000 }), ctx, LIVE + 1000)).toEqual(
      {
        ok: false,
        error: "stale-shot",
      },
    );
    expect(fireShot(after, "p1", shot(2, { weaponId: "rifle", t: LIVE + 50 }), ctx, LIVE + 50)).toEqual({
      ok: false,
      error: "fire-rate",
    });
    // Another weapon has its own timer.
    expect(fireShot(after, "p1", shot(2, { weaponId: "pistol", t: LIVE + 50 }), ctx, LIVE + 50).ok).toBe(
      true,
    );
  });

  it("reloads by itself when empty and refuses shots until it is done (I18)", () => {
    const { room: start, ctx } = liveRoom(2);
    let room = start;
    let t = LIVE;
    for (let i = 0; i < WEAPONS.sniper.magazine; i++) {
      const r = fireShot(room, "p1", shot(null, { weaponId: "sniper", t }), ctx, t);
      room = ok(r);
      t += WEAPONS.sniper.fireRateMs;
    }
    const empty = player(room, "p1").magazines.sniper;
    expect(empty.ammo).toBe(0);
    expect(empty.reloadEndsAt).not.toBeNull();
    expect(fireShot(room, "p1", shot(null, { weaponId: "sniper", t }), ctx, t)).toEqual({
      ok: false,
      error: "reloading",
    });
    const later = empty.reloadEndsAt!;
    const r = fireShot(room, "p1", shot(null, { weaponId: "sniper", t: later }), ctx, later);
    expect(r.ammo).toEqual({ weaponId: "sniper", ammo: WEAPONS.sniper.magazine - 1, reloadEndsAt: null });
  });

  it("starts a manual reload only when the magazine is not full", () => {
    const { room, ctx } = liveRoom(2);
    expect(reload(room, "p1", "rifle", LIVE).ammo).toEqual({
      weaponId: "rifle",
      ammo: 30,
      reloadEndsAt: null,
    });
    const fired = ok(fireShot(room, "p1", shot(null, { weaponId: "rifle" }), ctx, LIVE));
    const r = reload(fired, "p1", "rifle", LIVE + 10);
    expect(r.ammo).toEqual({ weaponId: "rifle", ammo: 29, reloadEndsAt: LIVE + 10 + WEAPONS.rifle.reloadMs });
    expect(r.ok && r.quiet).toBe(true);
  });

  it("refuses shots outside a live match", () => {
    const { room, ctx } = liveRoom(2);
    expect(fireShot({ ...room, state: "countdown" }, "p1", shot(2), ctx, LIVE)).toEqual({
      ok: false,
      error: "bad-state",
    });
  });
});

describe("kills, respawn and the end of a match", () => {
  /** Sniper head shot = 160 damage: one-shot kill. */
  const headshot = (target: number, t = LIVE) => shot(target, { weaponId: "sniper", hitZone: "head", t });

  it("kills once at 0 hp, scores for the team, and the dead can neither shoot nor be hit (I2, I6)", () => {
    const { room, ctx } = liveRoom();
    const r = fireShot(room, "p1", headshot(2), ctx, LIVE);
    const next = ok(r);
    const victim = player(next, "p2");
    expect(victim).toMatchObject({
      status: "dead",
      hp: 0,
      deaths: 1,
      respawnAt: LIVE + next.settings.respawnSec * 1000,
    });
    expect(player(next, "p1").kills).toBe(1);
    expect(next.scores).toEqual({ red: 1, blue: 0 });
    expect(r.ok && r.combat.map((e) => e.name)).toEqual(["Hit", "Kill"]);

    expect(fireShot(next, "p2", shot(1, { t: LIVE + 100 }), ctx, LIVE + 100)).toEqual({
      ok: false,
      error: "not-alive",
    });
    const again = fireShot(next, "p3", shot(2, { t: LIVE + 100 }), ctx, LIVE + 100);
    expect(again.ok && again.combat.some((e) => e.name === "Kill")).toBe(false);
  });

  it("respawns after respawnSec with full hp and ammo", () => {
    const { room, ctx } = liveRoom();
    const dead = ok(fireShot(room, "p1", headshot(2), ctx, LIVE));
    const at = player(dead, "p2").respawnAt!;
    expect(ok(tick(dead, at - 1)).players.find((p) => p.playerId === "p2")!.status).toBe("dead");
    const r = tick(dead, at);
    const back = player(ok(r), "p2");
    expect(back).toMatchObject({ status: "alive", hp: MAX_HP, respawnAt: null });
    expect(back.magazines.sniper.ammo).toBe(WEAPONS.sniper.magazine);
    expect(r.ok && r.combat).toEqual([{ name: "Respawned", data: { playerId: "p2" } }]);
  });

  it("ends the match at killTarget in the same step, with the winner (I19)", () => {
    const { room, ctx } = liveRoom(2, { killTarget: 1 });
    const r = fireShot(room, "p1", headshot(2), ctx, LIVE);
    const next = ok(r);
    expect(next.state).toBe("ended");
    expect(next.winner).toBe("red");
    expect(r.ok && r.events.map((e) => e.state)).toEqual(["ended"]);
  });

  it("ends on time: more kills wins, equal is a draw", () => {
    const { room, ctx } = liveRoom();
    const end = room.endsAt!;
    expect(ok(tick(room, end)).winner).toBe("draw");
    const scored = ok(fireShot(room, "p2", headshot(1), ctx, LIVE));
    expect(ok(tick(scored, end))).toMatchObject({ state: "ended", winner: "blue" });
  });

  it("ends when a whole team leaves during the match", () => {
    const { room } = liveRoom(2);
    const next = ok(leaveRoom(room, "p2", LIVE + 1000));
    expect(next).toMatchObject({ state: "ended", winner: "red" });
  });
});

describe("geo gate", () => {
  const pose = (lat: number, lng: number, headingDeg: number | null = null): GeoPose => ({
    lat,
    lng,
    accuracyM: 4,
    headingDeg,
    headingAccuracyDeg: 10,
    t: LIVE,
  });

  it("rejects an appearance match standing behind the shooter, and accepts it in front", () => {
    const { room, ctx } = liveRoom(2);
    // p2 stands ~11 m north of p1.
    const poses = new Map([["p2", pose(10.0001, 106.0)]]);
    const facingSouth = fireShot(
      room,
      "p1",
      shot(2, { geoPose: pose(10.0, 106.0, 180) }),
      { ...ctx, poses },
      LIVE,
    );
    expect(facingSouth.ok && facingSouth.combat[0]).toMatchObject({
      name: "ShotRejected",
      data: { reason: "out-of-view" },
    });
    const facingNorth = fireShot(
      room,
      "p1",
      shot(2, { geoPose: pose(10.0, 106.0, 0) }),
      { ...ctx, poses },
      LIVE,
    );
    expect(facingNorth.ok && facingNorth.combat[0]).toMatchObject({ name: "Hit" });
  });
});
