import { BUY_SEC, MAX_HP, WEAPONS, type GeoPose, type ShotClaim, type WeaponId } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { fullMagazine } from "../src/rules/economy.js";
import { fireShot } from "../src/rules/combat.js";
import {
  createRoom,
  joinRoom,
  returnToLobby,
  scanTag,
  setReady,
  startMatch,
  submitProfile,
  tick,
  toSnapshot,
  type Result,
  type Room,
} from "../src/rules/engine.js";

const T0 = 2_000_000;
const LIVE = T0 + BUY_SEC * 1000;
const ids = (n: number) => ({ playerId: `p${n}`, token: `token-${n}-xxxxxxxxxxxxxxxx` });
const ctx = { profiles: new Map(), poses: new Map<string, GeoPose>() };

function ok(r: Result): Room {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r.room;
}

/** 4 players (p1, p3 red; p2, p4 blue) in `apriltag` mode, in `scanning`. */
function scanningRoom(): Room {
  let room = createRoom("TAGS", "P1", ids(1), T0);
  for (let i = 2; i <= 4; i++) room = ok(joinRoom(room, `P${i}`, ids(i), T0 + i));
  room = { ...room, settings: { ...room.settings, detectionMode: "apriltag" } };
  for (const p of room.players) room = ok(setReady(room, p.playerId, true, T0));
  return ok(startMatch(room, "p1"));
}

/** Everyone wears tag 10 + n; the match is live. */
function liveRoom(): Room {
  let room = scanningRoom();
  for (let n = 1; n <= 4; n++) room = ok(scanTag(room, `p${(n % 4) + 1}`, `p${n}`, 10 + n, T0));
  expect(room.state).toBe("buying");
  room = ok(tick(room, LIVE));
  expect(room.state).toBe("live");
  return arm(room, "p1", "sniper");
}

const arm = (room: Room, id: string, primary: WeaponId): Room => ({
  ...room,
  players: room.players.map((p) =>
    p.playerId === id ? { ...p, primary, magazines: { ...p.magazines, [primary]: fullMagazine(primary) } } : p,
  ),
});

let seq = 0;
const shot = (tagId: number | null, over: Partial<ShotClaim> = {}): ShotClaim => ({
  shotId: `tag-shot-${String(++seq).padStart(4, "0")}`,
  weaponId: "pistol",
  t: LIVE,
  targetEmbedding: null,
  bbox: null,
  stature: null,
  hitZone: tagId === null ? null : "torso",
  geoPose: null,
  tagId,
  ...over,
});

describe("TagBinding during scanning (I20, I21)", () => {
  it("binds a tag to the person scanned and shows it publicly", () => {
    const room = ok(scanTag(scanningRoom(), "p1", "p2", 7, T0));
    expect(room.players.find((p) => p.playerId === "p2")).toMatchObject({ tagId: 7, status: "profiled" });
    expect(toSnapshot(room, T0).players.find((p) => p.playerId === "p2")!.tagId).toBe(7);
  });

  it("refuses self-scans, tags already worn by someone else, and the wrong mode", () => {
    const room = ok(scanTag(scanningRoom(), "p1", "p2", 7, T0));
    expect(scanTag(room, "p1", "p1", 8, T0)).toEqual({ ok: false, error: "invalid" });
    expect(scanTag(room, "p1", "p3", 7, T0)).toEqual({ ok: false, error: "tag-taken" });
    // Re-scanning the same person overwrites.
    expect(ok(scanTag(room, "p3", "p2", 9, T0)).players.find((p) => p.playerId === "p2")!.tagId).toBe(9);
    expect(submitProfile(room, "p1", "p3", "v1", 16, T0)).toEqual({ ok: false, error: "bad-state" });
  });

  it("refuses tags in fusion mode", () => {
    let room = createRoom("FUSE", "P1", ids(1), T0);
    room = ok(joinRoom(room, "P2", ids(2), T0 + 1));
    for (const p of room.players) room = ok(setReady(room, p.playerId, true, T0));
    room = ok(startMatch(room, "p1"));
    expect(scanTag(room, "p1", "p2", 3, T0)).toEqual({ ok: false, error: "bad-state" });
  });

  it("counts down once everyone has a tag, and forgets tags back in the lobby", () => {
    const room = liveRoom();
    const ended = { ...room, state: "ended" as const };
    const lobby = ok(returnToLobby(ended, "p1"));
    expect(lobby.players.every((p) => p.tagId === null)).toBe(true);
  });
});

describe("shooting by tag (I21)", () => {
  it("hits the enemy wearing the tag, with the zone multiplier", () => {
    const r = fireShot(liveRoom(), "p1", shot(12, { hitZone: "head" }), ctx, LIVE);
    expect(r.ok && r.combat).toEqual([
      { name: "Hit", data: expect.objectContaining({ targetId: "p2", damage: WEAPONS.pistol.damage * 2, hp: MAX_HP - WEAPONS.pistol.damage * 2 }) },
    ]);
  });

  it("misses without a tag, with an unknown tag, on its own tag and on a teammate", () => {
    const room = liveRoom();
    const reason = (claim: ShotClaim, shooter = "p1") => {
      const r = fireShot(room, shooter, claim, ctx, LIVE);
      return r.ok && r.combat[0]?.name === "ShotRejected" ? r.combat[0].data.reason : r;
    };
    expect(reason(shot(null))).toBe("no-target");
    expect(reason(shot(99))).toBe("no-candidates");
    expect(reason(shot(11))).toBe("no-candidates"); // p1's own tag, seen in a mirror
    expect(reason(shot(13))).toBe("friendly"); // p3 is red like p1
  });

  it("does not hit the dead", () => {
    let room = liveRoom();
    room = ok(fireShot(room, "p1", shot(12, { weaponId: "sniper", hitZone: "head" }), ctx, LIVE));
    expect(room.players.find((p) => p.playerId === "p2")!.status).toBe("dead");
    const r = fireShot(room, "p3", shot(12, { t: LIVE + 10 }), ctx, LIVE + 10);
    expect(r.ok && r.combat[0]).toMatchObject({ name: "ShotRejected", data: { reason: "no-candidates" } });
  });

  it("still applies the geo gate: a tag behind the shooter is out of view", () => {
    const pose = (lat: number, headingDeg: number | null = null): GeoPose => ({
      lat,
      lng: 106,
      accuracyM: 4,
      headingDeg,
      headingAccuracyDeg: 10,
      t: LIVE,
    });
    const poses = new Map([["p2", pose(10.0001)]]); // p2 ~11 m north of p1
    const room = liveRoom();
    const south = fireShot(room, "p1", shot(12, { geoPose: pose(10, 180) }), { ...ctx, poses }, LIVE);
    expect(south.ok && south.combat[0]).toMatchObject({ name: "ShotRejected", data: { reason: "out-of-view" } });
    const north = fireShot(room, "p1", shot(12, { geoPose: pose(10, 0) }), { ...ctx, poses }, LIVE);
    expect(north.ok && north.combat[0]).toMatchObject({ name: "Hit" });
  });
});
