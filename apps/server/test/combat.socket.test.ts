import {
  BUY_SEC,
  ROUND_OVER_SEC,
  WEAPONS,
  type Loadout,
  type ClientToServerEvents,
  type Hit,
  type Kill,
  type RoomJoined,
  type RoomSnapshot,
  type ServerToClientEvents,
  type ShotClaimInput,
  type ShotRejected,
  OUTFIT_DIM,
} from "@shot-me/shared";
import { io as connect, type Socket } from "socket.io-client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp, type App } from "../src/app.js";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let app: App;
let url: string;
let clock = 5_000_000;
const clients: Client[] = [];

beforeAll(async () => {
  app = await buildApp({ corsOrigins: [], now: () => clock });
  await app.http.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.http.server.address();
  if (addr === null || typeof addr === "string") throw new Error("no port");
  url = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  clients.forEach((c) => c.close());
  await app.http.close();
});

async function client(): Promise<Client> {
  const c: Client = connect(url, { transports: ["websocket"], forceNew: true });
  clients.push(c);
  await new Promise<void>((resolve) => c.once("connect", () => resolve()));
  return c;
}

function joined(res: unknown): RoomJoined {
  const r = res as { ok: boolean } & RoomJoined;
  if (!r.ok) throw new Error(`expected ok: ${JSON.stringify(res)}`);
  return r;
}

function next<E extends keyof ServerToClientEvents>(
  c: Client,
  event: E,
): Promise<Parameters<ServerToClientEvents[E]>[0]> {
  return new Promise((resolve) => c.once(event, ((data: never) => resolve(data)) as never));
}

const DIM = 32;
const look = (k: number) =>
  Array.from({ length: DIM }, (_, i) => Math.cos(i * k * 0.7) + (i % k === 0 ? 3 : 0));
let seq = 0;
const claim = (target: number[] | null, over: Partial<ShotClaimInput> = {}): ShotClaimInput => ({
  shotId: `sock-shot-${++seq}`,
  weaponId: "magnum",
  t: clock,
  targetEmbedding: target,
  bbox: target ? { x: 0.3, y: 0.1, w: 0.4, h: 0.85 } : null,
  hitZone: target ? "head" : null,
  geoPose: null,
  tagId: null,
  ...over,
});

describe("combat over sockets", () => {
  it("shoots, hits, kills, keeps misses private, and ends the match at roundsToWin (I1, I7, I19)", async () => {
    const a = await client();
    const room = joined(await a.emitWithAck("CreateRoom", { nickname: "A" }));
    const b = await client();
    const bj = joined(await b.emitWithAck("JoinRoom", { roomCode: room.roomCode, nickname: "B" }));
    expect(await a.emitWithAck("UpdateSettings", { roundsToWin: 1, livesPerRound: 2, respawnSec: 3 })).toEqual({ ok: true });
    await a.emitWithAck("SetReady", { ready: true });
    await b.emitWithAck("SetReady", { ready: true });
    await a.emitWithAck("StartMatch", {});

    const lookA = look(2);
    const lookB = look(3);
    const profile = (subjectId: string, v: number[]) => ({
      subjectId,
      embedderVersion: "test-v1",
      embeddings: Array.from({ length: 8 }, (_, i) => v.map((x, j) => x + (j === i ? 0.01 : 0))),
    });
    expect(await a.emitWithAck("ProfileSubmitted", profile(bj.playerId, lookB))).toEqual({ ok: true });
    expect(await b.emitWithAck("ProfileSubmitted", profile(room.playerId, lookA))).toEqual({ ok: true });

    // Shots before the match is live are refused.
    expect(await a.emitWithAck("ShotClaim", claim(lookB))).toEqual({ ok: false, error: "bad-state" });

    // The shop: money is checked by the server and told to the buyer only.
    expect(await a.emitWithAck("BuyItem", { itemId: "sniper" })).toEqual({ ok: false, error: "not-enough-money" });
    const loadoutsB: Loadout[] = [];
    b.on("LoadoutChanged", (l) => loadoutsB.push(l));
    const loadoutA = next(a, "LoadoutChanged");
    expect(await a.emitWithAck("BuyItem", { itemId: "magnum" })).toEqual({ ok: true });
    expect(await loadoutA).toMatchObject({ money: 200, sidearm: "magnum", primary: null, ammo: [{ weaponId: "magnum", ammo: 6 }] });
    expect(loadoutsB).toEqual([]);

    const live = next(a, "MatchStateChanged");
    clock += BUY_SEC * 1000;
    app.rooms.tickAll();
    expect(await live).toMatchObject({ state: "live" });

    // "Who is that?" names the enemy without a shot, and not more often than the limit allows.
    const who = { targetEmbedding: lookB, bbox: null };
    expect(await a.emitWithAck("Identify", who)).toEqual({ ok: true, playerId: bj.playerId });
    expect(await a.emitWithAck("Identify", who)).toEqual({ ok: false, error: "too-fast" });

    expect(
      await a.emitWithAck("GeoPoseUpdate", {
        lat: 10,
        lng: 106,
        accuracyM: 5,
        headingDeg: 0,
        headingAccuracyDeg: 15,
        t: 1,
      }),
    ).toEqual({ ok: true });
    expect(app.rooms.getPoses(room.roomCode).get(room.playerId)?.t).toBe(clock); // I16

    // A miss: only the shooter hears about it, and nobody gets a snapshot.
    const leaks: string[] = [];
    a.on("ShotRejected", () => leaks.push("ShotRejected"));
    a.on("RoomSnapshot", () => leaks.push("RoomSnapshot"));
    const rejected = next(b, "ShotRejected");
    const miss = await b.emitWithAck("ShotClaim", claim(null, { weaponId: "pistol" }));
    expect(miss).toEqual({
      ok: true,
      ammo: { weaponId: "pistol", ammo: WEAPONS.pistol.magazine - 1, reloadEndsAt: null },
    });
    expect(((await rejected) as ShotRejected).reason).toBe("no-target");

    // Two head shots kill B. Both phones hear Hit and Kill, then a snapshot.
    const hitB = new Promise<Hit>((resolve) => b.on("Hit", (h) => h.hp === 0 && resolve(h)));
    const killA = next(a, "Kill");
    const scored = new Promise<RoomSnapshot>((resolve) => {
      const h = (s: RoomSnapshot) =>
        s.players.some((p) => p.status === "dead") && (b.off("RoomSnapshot", h), resolve(s));
      b.on("RoomSnapshot", h);
    });
    expect(await a.emitWithAck("ShotClaim", claim(lookB))).toMatchObject({ ok: true });
    clock += 1000;
    leaks.length = 0;
    const shot = claim(lookB);
    const ack = await a.emitWithAck("ShotClaim", shot);
    expect(ack).toMatchObject({ ok: true, ammo: { weaponId: "magnum", ammo: WEAPONS.magnum.magazine - 2 } });
    expect((await hitB) as Hit).toMatchObject({
      shotId: shot.shotId,
      targetId: bj.playerId,
      hitZone: "head",
      hp: 0,
    });
    expect((await killA) as Kill).toMatchObject({
      killerId: room.playerId,
      victimId: bj.playerId,
      weaponId: "magnum",
      eliminated: false,
    });
    const snap = await scored;
    expect(snap.players.find((p) => p.playerId === bj.playerId)).toMatchObject({
      status: "dead",
      vitals: { deaths: 1, lives: 1 },
    });
    expect(leaks).not.toContain("ShotRejected");

    // Replaying the same shotId is refused.
    expect(await a.emitWithAck("ShotClaim", shot)).toEqual({ ok: false, error: "duplicate-shot" });

    // B respawns after respawnSec.
    const respawned = next(a, "Respawned");
    clock += 3000;
    app.rooms.tickAll();
    expect(await respawned).toEqual({ playerId: bj.playerId });

    // B's last life ends the round, and the round decides the match: poses and profiles are forgotten.
    clock += 3000; // spawn protection
    app.rooms.tickAll();
    const roundOver = next(b, "MatchStateChanged");
    for (let i = 0; i < 2; i++) {
      expect((await a.emitWithAck("ShotClaim", claim(lookB))).ok).toBe(true);
      clock += 1000;
    }
    expect(await roundOver).toMatchObject({ state: "round-over", round: 1 });
    const final = new Promise<RoomSnapshot>((resolve) => {
      const h = (s: RoomSnapshot) => s.state === "ended" && (b.off("RoomSnapshot", h), resolve(s));
      b.on("RoomSnapshot", h);
    });
    clock += ROUND_OVER_SEC * 1000;
    app.rooms.tickAll();
    expect(await final).toMatchObject({ winner: "red", scores: { red: 1, blue: 0 } });
    expect(app.rooms.getPoses(room.roomCode).size).toBe(0);
    expect(app.rooms.getProfiles(room.roomCode).size).toBe(0);
  });

  it("tells the room who is dressed alike once they are scanned, and forgets it in the lobby (I33)", async () => {
    const a = await client();
    const room = joined(await a.emitWithAck("CreateRoom", { nickname: "A" }));
    const b = await client();
    const bj = joined(await b.emitWithAck("JoinRoom", { roomCode: room.roomCode, nickname: "B" }));
    await a.emitWithAck("SetReady", { ready: true });
    await b.emitWithAck("SetReady", { ready: true });
    await a.emitWithAck("StartMatch", {});
    // Both in a red shirt (bin 0) and black trousers (bin 12): six parts of 19 numbers, three lights each.
    const outfit = Array.from({ length: OUTFIT_DIM }, (_, i) => ([12, 0, 0, 12, 2, 2][Math.floor(i / 19)] === i % 19 ? 1 : 0));
    const profile = (subjectId: string) => ({ subjectId, embedderVersion: "game-v3:layout-6x19-v1", embeddings: Array.from({ length: 60 }, () => outfit) });
    const snaps: RoomSnapshot[] = [];
    b.on("RoomSnapshot", (s) => snaps.push(s));

    // Not the scanner of that subject's state: a profile nobody asked for costs nothing and tells nothing.
    expect(await a.emitWithAck("ProfileSubmitted", profile(room.playerId))).toEqual({ ok: false, error: "invalid" });
    expect(await a.emitWithAck("ProfileSubmitted", profile(bj.playerId))).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 30));
    expect(snaps.at(-1)!.lookAlikes).toEqual([]);
    expect(await b.emitWithAck("ProfileSubmitted", profile(room.playerId))).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 30));
    expect(snaps.at(-1)).toMatchObject({ state: "buying", lookAlikes: [[bj.playerId, room.playerId]] });
    // 73 samples are one too many.
    expect(await a.emitWithAck("ProfileSubmitted", { ...profile(bj.playerId), embeddings: Array.from({ length: 73 }, () => outfit) })).toMatchObject({ ok: false });

    expect(await a.emitWithAck("ReturnToLobby", {})).toEqual({ ok: true });
    await new Promise((r) => setTimeout(r, 30));
    expect(snaps.at(-1)).toMatchObject({ state: "lobby", lookAlikes: [] });
  });
});
