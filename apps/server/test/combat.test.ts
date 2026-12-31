import { BUY_SEC, MAX_HP, SHOT_BURST_MS, SPAWN_PROTECT_MS, VEST_ABSORB, WEAPONS, WEAPON_IDS, ZONE_MULTIPLIER, sustainedRateMs, type GeoPose, type ShotClaim, type WeaponId, OUTFIT_DIM,
} from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { damageTo, fireShot, identify, reload, type ShotContext } from "../src/rules/combat.js";
import { fullMagazine } from "../src/rules/economy.js";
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
const LIVE = T0 + BUY_SEC * 1000;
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
  for (const p of room.players) room = ok(setReady(room, p.playerId, true, T0));
  room = ok(startMatch(room, "p1"));
  for (const a of room.scanAssignments)
    room = ok(submitProfile(room, a.scannerId, a.subjectId, "v1", DIM, T0));
  room = ok(tick(room, LIVE));
  expect(room.state).toBe("live");
  const profiles = new Map(room.players.map((p, i) => [p.playerId, [look(i + 1)]]));
  return { room, ctx: { profiles, poses: new Map() } };
}

const patch = (room: Room, id: string, over: Partial<Room["players"][number]>): Room => ({
  ...room,
  players: room.players.map((p) => (p.playerId === id ? { ...p, ...over } : p)),
});
/** Hands a player a primary weapon without going through the shop. */
const arm = (room: Room, id: string, primary: WeaponId): Room =>
  patch(room, id, { primary, magazines: { pistol: fullMagazine("pistol"), [primary]: fullMagazine(primary) } });

let seq = 0;
function shot(target: number | null, over: Partial<ShotClaim> = {}): ShotClaim {
  return {
    shotId: `shot-${String(++seq).padStart(6, "0")}`,
    weaponId: "pistol",
    t: over.t ?? LIVE,
    targetEmbedding: target === null ? null : look(target),
    bbox: target === null ? null : { x: 0.4, y: 0.1, w: 0.2, h: 0.8 }, // ~1.7 m away: no falloff
    stature: null,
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
          damage: WEAPONS.pistol.damage * 2,
          absorbed: 0,
          hitZone: "head",
          hp: MAX_HP - WEAPONS.pistol.damage * 2,
        }),
      },
    ]);
    expect(r.ammo).toEqual({ weaponId: "pistol", ammo: WEAPONS.pistol.magazine - 1, reloadEndsAt: null });
    expect(toSnapshot(next, LIVE).players.find((p) => p.playerId === "p2")!.vitals.hp).toBe(MAX_HP - WEAPONS.pistol.damage * 2);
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

  it("does not count an appearance without a body part: the bullet passed beside them (I19)", () => {
    const { room, ctx } = liveRoom();
    const r = fireShot(room, "p1", shot(2, { hitZone: null }), ctx, LIVE);
    expect(r.ok && r.combat[0]).toMatchObject({ name: "ShotRejected", data: { reason: "no-target" } });
    expect(player(ok(r), "p2").hp).toBe(MAX_HP);
  });

  it("refuses to damage a teammate (I3)", () => {
    const { room, ctx } = liveRoom();
    const r = fireShot(room, "p1", shot(3), ctx, LIVE); // p3 is red like p1
    expect(r.ok && r.combat[0]).toMatchObject({ name: "ShotRejected", data: { reason: "friendly" } });
    expect(player(ok(r), "p3").hp).toBe(MAX_HP);
  });

  it("drops duplicates, stale claims and shots faster than the fire rate (I4, I17)", () => {
    const { room: base, ctx } = liveRoom();
    const room = arm(base, "p1", "rifle");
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

  it("accepts a bunch of delayed shots, but not a forged stream above the fire rate (I17)", () => {
    const { room: base, ctx } = liveRoom(2);
    const step = WEAPONS.smg.fireRateMs;
    const volley = (count: number) => {
      let room = arm(base, "p1", "smg");
      let accepted = 0;
      for (let i = 0; i < count; i++) {
        // Fired on time, all arriving in the same millisecond.
        const r = fireShot(room, "p1", shot(null, { weaponId: "smg", t: LIVE - 1000 + i * step }), ctx, LIVE);
        if (r.ok) {
          room = r.room;
          accepted++;
        }
      }
      return accepted;
    };
    expect(volley(5)).toBe(5);
    expect(volley(32)).toBeLessThanOrEqual(Math.floor(SHOT_BURST_MS / step) + 1);
  });

  it("accepts two shots of a slow gun that a stall delivered together (I17)", () => {
    for (const weaponId of ["shotgun", "sniper"] as const) {
      const { room: base, ctx } = liveRoom(2);
      const first = fireShot(arm(base, "p1", weaponId), "p1", shot(null, { weaponId, t: LIVE - WEAPONS[weaponId].fireRateMs }), ctx, LIVE);
      expect(fireShot(ok(first), "p1", shot(null, { weaponId, t: LIVE }), ctx, LIVE).ok, weaponId).toBe(true);
    }
  });

  it("nobody sustains more than the fire rate, however the claims are timed (I17)", () => {
    const { room: base, ctx } = liveRoom(2);
    const rate = WEAPONS.pistol.fireRateMs;
    const seconds = 60;
    let room = base;
    let accepted = 0;
    for (let now = LIVE; now < LIVE + seconds * 1000; now += rate * 0.8) {
      room = patch(room, "p1", { magazines: { pistol: { ...player(room, "p1").magazines.pistol!, ammo: 12, reloadEndsAt: null } } });
      const r = fireShot(room, "p1", shot(null, { t: now }), ctx, now);
      if (r.ok) {
        room = r.room;
        accepted++;
      }
    }
    expect(accepted).toBeLessThanOrEqual((seconds * 1000 + SHOT_BURST_MS) / rate + 1);
  });

  it("refuses a target that looks far beyond the weapon's range, even without GPS", () => {
    const { room, ctx } = liveRoom(2);
    const far = fireShot(room, "p1", shot(2, { bbox: { x: 0.5, y: 0.5, w: 0.01, h: 0.02 } }), ctx, LIVE); // ~66 m
    expect(far.ok && far.combat[0]).toMatchObject({ name: "ShotRejected", data: { reason: "out-of-view" } });
  });

  it("refuses shots after the deadline, before the tick that ends the round", () => {
    const { room, ctx } = liveRoom(2);
    const end = room.phaseEndsAt!;
    expect(fireShot(room, "p1", shot(2, { t: end - 1 }), ctx, end - 1).ok).toBe(true);
    expect(fireShot(room, "p1", shot(2, { t: end }), ctx, end)).toEqual({ ok: false, error: "bad-state" });
  });

  it("reloads by itself when empty and refuses shots until it is done (I18)", () => {
    const { room: start, ctx } = liveRoom(2);
    let room = arm(start, "p1", "sniper");
    let t = LIVE;
    for (let i = 0; i < WEAPONS.sniper.magazine; i++) {
      const r = fireShot(room, "p1", shot(null, { weaponId: "sniper", t }), ctx, t);
      room = ok(r);
      t += WEAPONS.sniper.fireRateMs;
    }
    const empty = player(room, "p1").magazines.sniper!;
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
    const { room: base, ctx } = liveRoom(2);
    const room = arm(base, "p1", "rifle");
    expect(reload(base, "p1", "rifle", LIVE)).toEqual({ ok: false, error: "not-owned" });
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
    for (const state of ["buying", "round-over", "ended"] as const)
      expect(fireShot({ ...room, state }, "p1", shot(2), ctx, LIVE)).toEqual({ ok: false, error: "bad-state" });
  });

  it("refuses a weapon the player does not carry (I23)", () => {
    const { room, ctx } = liveRoom(2);
    expect(fireShot(room, "p1", shot(2, { weaponId: "sniper" }), ctx, LIVE)).toEqual({ ok: false, error: "not-owned" });
  });
});

describe("damage (I24)", () => {
  const bare = { vest: 0, helmet: false };

  it("falls off with distance, and treats a body cut by the frame as close", () => {
    const at = (m: number | null) => damageTo(bare, WEAPONS.shotgun, "torso", m).damage;
    expect(at(null)).toBe(WEAPONS.shotgun.damage);
    expect(at(2)).toBe(WEAPONS.shotgun.damage);
    expect(at(8)).toBeLessThan(at(5));
    expect(at(100)).toBe(Math.round(WEAPONS.shotgun.damage * WEAPONS.shotgun.minDamageFactor));
  });

  it("a vest takes its share of body damage until it breaks, and nothing of head damage", () => {
    const gun = { ...WEAPONS.rifle, damage: 26 };
    expect(damageTo({ vest: 50, helmet: false }, gun, "torso", null)).toEqual({ damage: 26, absorbed: Math.round(26 * VEST_ABSORB) });
    expect(damageTo({ vest: 5, helmet: false }, gun, "torso", null)).toEqual({ damage: 26, absorbed: 5 });
    expect(damageTo({ vest: 50, helmet: false }, gun, "head", null)).toEqual({ damage: 52, absorbed: 0 });
    expect(damageTo({ vest: 50, helmet: true }, gun, "head", null)).toEqual({ damage: 34, absorbed: 0 });
  });

  it("wears the vest down and reports when it breaks", () => {
    const { room: base, ctx } = liveRoom(2);
    const room = arm(patch(base, "p2", { vest: 10 }), "p1", "rifle");
    const { damage } = WEAPONS.rifle;
    const r = fireShot(room, "p1", shot(2, { weaponId: "rifle" }), ctx, LIVE);
    expect(r.ok && r.combat[0]).toMatchObject({ data: { damage, absorbed: 10, vestBroken: true, hp: MAX_HP - damage + 10 } });
    expect(player(ok(r), "p2")).toMatchObject({ vest: 0, hp: MAX_HP - damage + 10 });
    expect(player(ok(r), "p1").damage).toBe(damage);
  });
});

describe("balance (ADR 0010)", () => {
  /** Milliseconds from the first round to the one that empties 200 HP, nothing missing. */
  const ttk = (id: WeaponId, zone: "head" | "torso") => {
    const w = WEAPONS[id];
    const rounds = Math.ceil(MAX_HP / Math.round(w.damage * ZONE_MULTIPLIER[zone]));
    expect(rounds, `${id} needs a reload`).toBeLessThanOrEqual(w.magazine);
    const size = w.burst?.rounds ?? rounds + 1;
    const pauses = Math.floor((rounds - 1) / size);
    return (rounds - 1 - pauses) * w.fireRateMs + pauses * (w.burst?.pauseMs ?? 0);
  };

  it("no gun kills an unprotected body faster than half a second, and none takes longer than two", () => {
    for (const id of WEAPON_IDS) {
      expect(ttk(id, "torso"), id).toBeGreaterThan(500);
      expect(ttk(id, "torso"), id).toBeLessThan(2000);
    }
  });

  it("only the sniper and the shotgun kill with one head shot, and a helmet stops all but the sniper", () => {
    const one = (helmet: boolean) =>
      WEAPON_IDS.filter((id) => damageTo({ vest: 0, helmet }, WEAPONS[id], "head", null).damage >= MAX_HP);
    expect(one(false)).toEqual(["shotgun", "sniper"]);
    expect(one(true)).toEqual(["sniper"]);
  });

  it("a burst gun cannot be fired like an automatic one (I17)", () => {
    const { room: base, ctx } = liveRoom(2);
    const w = WEAPONS["burst-rifle"];
    let room = arm(base, "p1", "burst-rifle");
    let accepted = 0;
    const seconds = 20;
    for (let now = LIVE; now < LIVE + seconds * 1000; now += w.fireRateMs) {
      const gun = { ...player(room, "p1").magazines["burst-rifle"]!, ammo: 24, reloadEndsAt: null };
      room = patch(room, "p1", { magazines: { "burst-rifle": gun } });
      const r = fireShot(room, "p1", shot(null, { weaponId: "burst-rifle", t: now }), ctx, now);
      if (r.ok) {
        room = r.room;
        accepted++;
      }
    }
    expect(accepted).toBeLessThanOrEqual((seconds * 1000 + SHOT_BURST_MS) / sustainedRateMs(w) + 1);
  });
});

describe("kills and lives", () => {
  /** A sniper head shot kills at once, helmet or not. */
  const headshot = (target: number, t = LIVE) => shot(target, { weaponId: "sniper", hitZone: "head", t });
  const withSnipers = (n: number, settings: Partial<Room["settings"]> = {}) => {
    const { room, ctx } = liveRoom(n, settings);
    return { room: arm(arm(room, "p1", "sniper"), "p2", "sniper"), ctx };
  };

  it("by default a round gives one life: whoever falls is out until the next round", () => {
    const { room, ctx } = withSnipers(4);
    expect(room.settings.livesPerRound).toBe(1);
    const next = ok(fireShot(room, "p1", headshot(2), ctx, LIVE));
    expect(player(next, "p2")).toMatchObject({ status: "dead", lives: 0, respawnAt: null });
    expect(next.state).toBe("live"); // p4 still stands for blue
    // No tick brings them back.
    expect(player(ok(tick(next, LIVE + 60_000)), "p2").status).toBe("dead");
  });

  it("takes one life, pays the killer, and the dead can neither shoot nor be hit (I2, I6)", () => {
    const { room, ctx } = withSnipers(4, { livesPerRound: 3 });
    const r = fireShot(room, "p1", headshot(2), ctx, LIVE);
    const next = ok(r);
    expect(player(next, "p2")).toMatchObject({
      status: "dead",
      hp: 0,
      lives: 2,
      deaths: 1,
      respawnAt: LIVE + next.settings.respawnSec * 1000,
    });
    expect(player(next, "p1")).toMatchObject({ kills: 1, damage: MAX_HP, money: 800 + 250 + 100 });
    expect(next.scores).toEqual({ red: 0, blue: 0 }); // rounds, not kills
    expect(r.ok && r.combat[1]).toEqual({
      name: "Kill",
      data: {
        killerId: "p1",
        victimId: "p2",
        weaponId: "sniper",
        headshot: true,
        firstBlood: true,
        multiKill: 1,
        eliminated: false,
        reward: 350,
        assistIds: [],
      },
    });
    expect(fireShot(next, "p2", shot(1, { t: LIVE + 100 }), ctx, LIVE + 100)).toEqual({ ok: false, error: "not-alive" });
    const again = fireShot(next, "p3", shot(2, { t: LIVE + 100 }), ctx, LIVE + 100);
    expect(again.ok && again.combat.some((e) => e.name === "Kill")).toBe(false);
  });

  it("chains multi-kills inside the window, and pays assists", () => {
    const { room: base, ctx } = withSnipers(4, { livesPerRound: 3 });
    let room = arm(base, "p3", "shotgun");
    room = ok(fireShot(room, "p3", shot(4, { weaponId: "shotgun" }), ctx, LIVE)); // p3 softens p4
    room = ok(fireShot(room, "p1", headshot(2), ctx, LIVE));
    const t = LIVE + 2000;
    const r = fireShot(room, "p1", headshot(4, t), ctx, t);
    expect(r.ok && r.combat[1]).toMatchObject({ data: { multiKill: 2, firstBlood: false, assistIds: ["p3"] } });
    expect(player(ok(r), "p3")).toMatchObject({ assists: 1, money: 900 });
    const slow = LIVE + 60_000;
    const alone = fireShot(room, "p1", headshot(4, slow), ctx, slow);
    expect(alone.ok && alone.combat[1]).toMatchObject({ data: { multiKill: 1 } });
  });

  it("respawns with full hp and ammo, protected until the time is up or the first shot", () => {
    const { room, ctx } = withSnipers(2, { livesPerRound: 3 });
    const dead = ok(fireShot(room, "p1", headshot(2), ctx, LIVE));
    const at = player(dead, "p2").respawnAt!;
    expect(player(ok(tick(dead, at - 1)), "p2").status).toBe("dead");
    const r = tick(dead, at);
    const back = ok(r);
    expect(player(back, "p2")).toMatchObject({ status: "alive", hp: MAX_HP, respawnAt: null, protectedUntil: at + SPAWN_PROTECT_MS });
    expect(player(back, "p2").magazines.sniper!.ammo).toBe(WEAPONS.sniper.magazine);
    expect(r.ok && r.combat).toEqual([{ name: "Respawned", data: { playerId: "p2" } }]);

    const early = fireShot(back, "p1", headshot(2, at + 100), ctx, at + 100);
    expect(early.ok && early.combat[0]).toMatchObject({ name: "ShotRejected", data: { reason: "protected" } });
    const shotBack = fireShot(back, "p2", shot(null, { t: at + 100 }), ctx, at + 100);
    expect(shotBack.ok && shotBack.quiet).toBe(false); // the shield visibly drops
    expect(player(ok(shotBack), "p2").protectedUntil).toBeNull();
    expect(player(ok(tick(back, at + SPAWN_PROTECT_MS)), "p2").protectedUntil).toBeNull();
  });

  it("ends the round when a team is out of lives, in the same step as the kill", () => {
    const { room, ctx } = withSnipers(2, { livesPerRound: 1 });
    const r = fireShot(room, "p1", headshot(2), ctx, LIVE);
    expect(ok(r)).toMatchObject({
      state: "round-over",
      scores: { red: 1, blue: 0 },
      lastRound: { round: 1, winner: "red", reason: "eliminated" },
    });
    expect(player(ok(r), "p2").respawnAt).toBeNull();
    expect(r.ok && r.combat[1]).toMatchObject({ data: { eliminated: true } });
    expect(r.ok && r.events.map((e) => e.state)).toEqual(["round-over"]);
  });

  it("ends the match when a whole team leaves, and the round when only eliminated players remain", () => {
    const { room, ctx } = withSnipers(4, { livesPerRound: 1 });
    const gone = ok(leaveRoom(ok(leaveRoom(room, "p2", LIVE)), "p4", LIVE));
    expect(gone).toMatchObject({ state: "ended", winner: "red" });
    const down = ok(fireShot(room, "p1", headshot(2), ctx, LIVE));
    expect(down.state).toBe("live");
    expect(ok(leaveRoom(down, "p4", LIVE + 10))).toMatchObject({ state: "round-over", scores: { red: 1, blue: 0 } });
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

  it("the size of the target settles look-alikes at different distances", () => {
    const { room, ctx } = liveRoom(4);
    // p2 and p4 dress the same; p2 is ~4 m north, p4 ~22 m north. GPS is exact enough to tell them apart.
    const profiles = new Map(ctx.profiles).set("p4", [look(2)]);
    const near = { ...pose(10.000036, 106.0), accuracyM: 3 };
    const far = { ...pose(10.0002, 106.0), accuracyM: 3 };
    const poses = new Map([["p2", near], ["p4", far]]);
    const geoPose = { ...pose(10.0, 106.0, 0), accuracyM: 3 };
    const fire = (h: number) => {
      const r = fireShot(room, "p1", shot(2, { geoPose, bbox: { x: 0.4, y: 0.3, w: 0.1, h } }), { profiles, poses }, LIVE);
      return r.ok && r.combat[0]!.name === "Hit" ? r.combat[0]!.data.targetId : r;
    };
    expect(fire(0.33)).toBe("p2");
  });
});

describe("outfits (game-v3)", () => {
  /** One colour bin per body part; six parts of 19 numbers each. */
  const outfit = (chest: number, thigh: number): number[] => {
    const v = new Array<number>(OUTFIT_DIM).fill(0);
    [12, chest, chest, thigh, 2, 2].forEach((bin, part) => (v[part * 19 + bin] = 1));
    return v;
  };
  /** p1 red shirt, p2 blue shirt, p3 white shirt, p4 red shirt like p1; all in black trousers. */
  const SHIRT = [0, 8, 14, 0];
  function outfitRoom(): { room: Room; ctx: ShotContext } {
    const { room } = liveRoom();
    const profiles = new Map(room.players.map((p, i) => [p.playerId, [outfit(SHIRT[i]!, 12)]]));
    return { room: { ...room, embedderVersion: "game-v3:layout-6x19-v1", embeddingDim: OUTFIT_DIM }, ctx: { profiles, poses: new Map() } };
  }

  it("hits the enemy whose shirt is in the crosshair", () => {
    const { room, ctx } = outfitRoom();
    const r = fireShot(room, "p1", shot(null, { targetEmbedding: outfit(8, 12), hitZone: "torso", bbox: { x: 0.4, y: 0.1, w: 0.2, h: 0.8 } }), ctx, LIVE);
    expect(r.ok && r.combat[0]).toMatchObject({ name: "Hit", data: { targetId: "p2" } });
  });

  it("refuses somebody in a shirt nobody in the room wears, whatever the trousers", () => {
    const { room, ctx } = outfitRoom();
    const r = fireShot(room, "p1", shot(null, { targetEmbedding: outfit(4, 12), hitZone: "torso", bbox: { x: 0.4, y: 0.1, w: 0.2, h: 0.8 } }), ctx, LIVE);
    expect(r.ok && r.combat).toEqual([{ name: "ShotRejected", data: expect.objectContaining({ reason: "low-confidence" }), to: "p1" }]);
  });

  it("does not guess between an enemy and a teammate dressed alike", () => {
    const { room, ctx } = outfitRoom();
    // p2 (blue team) shoots at a red shirt: p1 is an enemy, p4 a teammate, and they look the same.
    const r = fireShot(room, "p2", shot(null, { targetEmbedding: outfit(0, 12), hitZone: "torso", bbox: { x: 0.4, y: 0.1, w: 0.2, h: 0.8 } }), ctx, LIVE);
    expect(r.ok && r.combat[0]).toMatchObject({ name: "ShotRejected", data: { reason: "ambiguous" } });
  });

  it("names who is in front of the camera without a shot: enemy or teammate, never a guess (Identify)", () => {
    const { room, ctx } = outfitRoom();
    const seen = (chest: number) => ({ targetEmbedding: outfit(chest, 12), bbox: { x: 0.4, y: 0.1, w: 0.2, h: 0.8 }, stature: null });
    const before = structuredClone(room);
    expect(identify(room, "p1", seen(8), ctx, LIVE)).toBe("p2"); // an enemy
    expect(identify(room, "p1", seen(14), ctx, LIVE)).toBe("p3"); // a teammate
    expect(identify(room, "p1", seen(4), ctx, LIVE)).toBeNull(); // a passer-by
    expect(identify(room, "p2", seen(0), ctx, LIVE)).toBeNull(); // p1 or p4: dressed alike
    expect(identify(patch(room, "p1", { status: "dead" }), "p1", seen(8), ctx, LIVE)).toBeNull();
    expect(identify({ ...room, state: "buying" }, "p1", seen(8), ctx, LIVE)).toBeNull();
    expect(identify({ ...room, phaseEndsAt: LIVE }, "p1", seen(8), ctx, LIVE)).toBeNull(); // the round is over
    expect(identify({ ...room, settings: { ...room.settings, detectionMode: "apriltag" } }, "p1", seen(8), ctx, LIVE)).toBeNull();
    // Asking changes nothing: no ammo, health, money, protection.
    expect(room).toEqual(before);
  });

  it("names by looks alone: where the phones say they are does not come into it (I34)", () => {
    const { room, ctx } = outfitRoom();
    const at = (east: number): GeoPose => ({ lat: 10, lng: 106 + east / 109_500, accuracyM: 3, headingDeg: 90, headingAccuracyDeg: 5, t: LIVE });
    // p2 stands behind p1, who faces east: a shot is refused, the name is still given.
    const poses = new Map([["p1", at(0)], ["p2", at(-10)]]);
    const blue = { targetEmbedding: outfit(8, 12), bbox: { x: 0.4, y: 0.1, w: 0.2, h: 0.8 }, stature: null };
    const r = fireShot(room, "p1", shot(null, { ...blue, hitZone: "torso", geoPose: at(0) }), { ...ctx, poses }, LIVE);
    expect(r.ok && r.combat[0]).toMatchObject({ name: "ShotRejected" });
    expect(identify(room, "p1", blue, { ...ctx, poses }, LIVE)).toBe("p2");
  });
});
