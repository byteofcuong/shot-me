import {
  COUNTDOWN_SEC,
  WEAPONS,
  type ClientToServerEvents,
  type Hit,
  type Kill,
  type RoomJoined,
  type RoomSnapshot,
  type ServerToClientEvents,
  type ShotClaim,
  type ShotRejected,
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
const claim = (target: number[] | null, over: Partial<ShotClaim> = {}): ShotClaim => ({
  shotId: `sock-shot-${++seq}`,
  weaponId: "sniper",
  t: clock,
  targetEmbedding: target,
  bbox: target ? { x: 0.3, y: 0.1, w: 0.4, h: 0.85 } : null,
  hitZone: target ? "head" : null,
  geoPose: null,
  tagId: null,
  ...over,
});

describe("combat over sockets", () => {
  it("shoots, hits, kills, keeps misses private, and ends the match at killTarget (I1, I7, I19)", async () => {
    const a = await client();
    const room = joined(await a.emitWithAck("CreateRoom", { nickname: "A" }));
    const b = await client();
    const bj = joined(await b.emitWithAck("JoinRoom", { roomCode: room.roomCode, nickname: "B" }));
    expect(await a.emitWithAck("UpdateSettings", { killTarget: 2, respawnSec: 3 })).toEqual({ ok: true });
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

    const live = next(a, "MatchStateChanged");
    clock += COUNTDOWN_SEC * 1000;
    app.rooms.tickAll();
    expect(await live).toMatchObject({ state: "live" });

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

    // A head shot with the sniper kills B; both phones hear Hit and Kill, then a snapshot with the score.
    const hitB = next(b, "Hit");
    const killA = next(a, "Kill");
    const scored = new Promise<RoomSnapshot>((resolve) => {
      const h = (s: RoomSnapshot) =>
        s.scores.red + s.scores.blue === 1 && (b.off("RoomSnapshot", h), resolve(s));
      b.on("RoomSnapshot", h);
    });
    leaks.length = 0;
    const shot = claim(lookB);
    const ack = await a.emitWithAck("ShotClaim", shot);
    expect(ack).toMatchObject({ ok: true, ammo: { weaponId: "sniper", ammo: WEAPONS.sniper.magazine - 1 } });
    expect((await hitB) as Hit).toMatchObject({
      shotId: shot.shotId,
      targetId: bj.playerId,
      hitZone: "head",
      hp: 0,
    });
    expect((await killA) as Kill).toEqual({
      killerId: room.playerId,
      victimId: bj.playerId,
      weaponId: "sniper",
    });
    const snap = await scored;
    expect(snap.players.find((p) => p.playerId === bj.playerId)).toMatchObject({
      status: "dead",
      vitals: { deaths: 1 },
    });
    expect(leaks).not.toContain("ShotRejected");

    // Replaying the same shotId is refused.
    expect(await a.emitWithAck("ShotClaim", shot)).toEqual({ ok: false, error: "duplicate-shot" });

    // B respawns after respawnSec.
    const respawned = next(a, "Respawned");
    clock += 3000;
    app.rooms.tickAll();
    expect(await respawned).toEqual({ playerId: bj.playerId });

    // Second kill reaches killTarget: the match ends at once and poses are forgotten.
    const ended = next(b, "MatchStateChanged");
    const final = new Promise<RoomSnapshot>((resolve) => {
      const h = (s: RoomSnapshot) => s.state === "ended" && (b.off("RoomSnapshot", h), resolve(s));
      b.on("RoomSnapshot", h);
    });
    expect((await a.emitWithAck("ShotClaim", claim(lookB))).ok).toBe(true);
    expect(await ended).toMatchObject({ state: "ended" });
    expect(await final).toMatchObject({ winner: "red", scores: { red: 2, blue: 0 } });
    expect(app.rooms.getPoses(room.roomCode).size).toBe(0);
    expect(app.rooms.getProfiles(room.roomCode).size).toBe(0);
  });
});
