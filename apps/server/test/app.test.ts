import type { ClientToServerEvents, RoomJoined, RoomSnapshot, ServerToClientEvents } from "@shot-me/shared";
import { io as connect, type Socket } from "socket.io-client";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { buildApp, type App } from "../src/app.js";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let app: App;
let url: string;
const clients: Client[] = [];

beforeAll(async () => {
  app = await buildApp({ corsOrigins: [] });
  await app.http.listen({ port: 0, host: "127.0.0.1" });
  const addr = app.http.server.address();
  if (addr === null || typeof addr === "string") throw new Error("no port");
  url = `http://127.0.0.1:${addr.port}`;
});

afterEach(() => {
  clients.splice(0).forEach((c) => c.close());
});

afterAll(async () => {
  await app.http.close();
});

async function client(): Promise<Client> {
  const c: Client = connect(url, { transports: ["websocket"], forceNew: true });
  clients.push(c);
  await new Promise<void>((resolve) => c.once("connect", () => resolve()));
  return c;
}

/** Resolves with the next snapshot that satisfies `pred`. */
function snapshot(c: Client, pred: (s: RoomSnapshot) => boolean = () => true): Promise<RoomSnapshot> {
  return new Promise((resolve) => {
    const h = (s: RoomSnapshot) => {
      if (!pred(s)) return;
      c.off("RoomSnapshot", h);
      resolve(s);
    };
    c.on("RoomSnapshot", h);
  });
}

function joined(res: unknown): RoomJoined {
  const r = res as { ok: boolean } & RoomJoined;
  if (!r.ok) throw new Error(`expected ok: ${JSON.stringify(res)}`);
  return r;
}

describe("http", () => {
  it("answers /health", async () => {
    const res = await app.http.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ ok: true });
  });
});

describe("rooms over sockets", () => {
  it("runs a full lobby: 8 players, teams 4v4, ready, start → scanning", async () => {
    const host = await client();
    const created = joined(await host.emitWithAck("CreateRoom", { nickname: "Host" }));
    expect(created.roomCode).toMatch(/^[A-Z]{4}$/);

    const others = await Promise.all(Array.from({ length: 7 }, () => client()));
    for (const [i, c] of others.entries()) joined(await c.emitWithAck("JoinRoom", { roomCode: created.roomCode.toLowerCase(), nickname: `P${i}` }));

    const late = await client();
    expect(await late.emitWithAck("JoinRoom", { roomCode: created.roomCode, nickname: "Late" })).toEqual({ ok: false, error: "room-full" });

    const full = snapshot(host, (s) => s.players.length === 8 && s.players.every((p) => p.ready));
    const readyAll = Promise.all([host, ...others].map((c) => c.emitWithAck("SetReady", { ready: true })));
    await readyAll;
    const snap = await full;
    expect(snap.players.filter((p) => p.teamId === "red")).toHaveLength(4);
    expect(JSON.stringify(snap)).not.toMatch(/playerToken|token/);

    expect(await others[0]!.emitWithAck("StartMatch", {})).toEqual({ ok: false, error: "not-host" });
    const changed = new Promise((r) => others[3]!.once("MatchStateChanged", r));
    expect(await host.emitWithAck("StartMatch", {})).toEqual({ ok: true });
    expect(await changed).toMatchObject({ state: "scanning" });
  });

  it("validates input and rejects actions outside a room", async () => {
    const c = await client();
    expect(await c.emitWithAck("CreateRoom", { nickname: "" })).toEqual({ ok: false, error: "invalid" });
    expect(await c.emitWithAck("JoinRoom", { roomCode: "ZZZZ", nickname: "A" })).toEqual({ ok: false, error: "room-not-found" });
    expect(await c.emitWithAck("SetReady", { ready: true })).toEqual({ ok: false, error: "not-in-room" });
    expect(await c.emitWithAck("UpdateSettings", { roundsToWin: 999 })).toEqual({ ok: false, error: "invalid" });
  });

  it("resumes a session with the token after a reconnect, and moves the host when the host leaves", async () => {
    const a = await client();
    const room = joined(await a.emitWithAck("CreateRoom", { nickname: "A" }));
    const b = await client();
    joined(await b.emitWithAck("JoinRoom", { roomCode: room.roomCode, nickname: "B" }));

    const offline = snapshot(b, (s) => s.players.some((p) => p.nickname === "A" && !p.connected));
    a.close();
    await offline;

    const a2 = await client();
    const online = snapshot(b, (s) => s.players.some((p) => p.nickname === "A" && p.connected));
    const resumed = joined(await a2.emitWithAck("ResumeSession", { roomCode: room.roomCode, playerToken: room.playerToken }));
    expect(resumed.playerId).toBe(room.playerId);
    await online;
    expect(await a2.emitWithAck("ResumeSession", { roomCode: room.roomCode, playerToken: "x".repeat(24) })).toEqual({
      ok: false,
      error: "bad-token",
    });

    const hostMoved = snapshot(b, (s) => s.players.length === 1 && s.players[0]!.isHost);
    expect(await a2.emitWithAck("LeaveRoom", {})).toEqual({ ok: true });
    await hostMoved;
  });

  it("scans profiles over sockets: server keeps them private, opens the shop, and drops them on lobby (I8, I13)", async () => {
    const a = await client();
    const room = joined(await a.emitWithAck("CreateRoom", { nickname: "A" }));
    const b = await client();
    const bj = joined(await b.emitWithAck("JoinRoom", { roomCode: room.roomCode, nickname: "B" }));
    await a.emitWithAck("SetReady", { ready: true });
    await b.emitWithAck("SetReady", { ready: true });

    const scanning = snapshot(a, (s) => s.state === "scanning");
    expect(await a.emitWithAck("StartMatch", {})).toEqual({ ok: true });
    const snap = await scanning;
    expect(snap.scanAssignments).toEqual([
      { scannerId: room.playerId, subjectId: bj.playerId },
      { scannerId: bj.playerId, subjectId: room.playerId },
    ]);

    const vec = (k: number) => Array.from({ length: 64 }, (_, i) => Math.cos(i * k) + 2);
    const embeddings = Array.from({ length: 10 }, (_, k) => vec(k + 1));
    const profile = { subjectId: bj.playerId, embedderVersion: "test-v1", embeddings };

    expect(await a.emitWithAck("ProfileSubmitted", { ...profile, embeddings: embeddings.slice(0, 3) })).toEqual({
      ok: false,
      error: "invalid",
    });
    const zero = embeddings.map((e, i) => (i === 0 ? e.map(() => 0) : e));
    expect(await a.emitWithAck("ProfileSubmitted", { ...profile, embeddings: zero })).toEqual({ ok: false, error: "bad-profile" });
    expect(await a.emitWithAck("ProfileSubmitted", { ...profile, subjectId: room.playerId })).toEqual({
      ok: false,
      error: "invalid",
    });

    const seen: string[] = [];
    b.onAny((_event, payload) => seen.push(JSON.stringify(payload)));
    expect(await a.emitWithAck("ProfileSubmitted", profile)).toEqual({ ok: true });
    const stored = app.rooms.getProfiles(room.roomCode).get(bj.playerId)!;
    expect(stored.scannedBy).toBe(room.playerId);
    expect(stored.embeddings).toHaveLength(10);
    expect(Math.hypot(...stored.embeddings[0]!)).toBeCloseTo(1, 5);

    expect(await b.emitWithAck("ProfileSubmitted", { ...profile, subjectId: room.playerId, embedderVersion: "other" })).toEqual({
      ok: false,
      error: "bad-profile",
    });
    const buying = snapshot(a, (s) => s.state === "buying");
    expect(await b.emitWithAck("ProfileSubmitted", { ...profile, subjectId: room.playerId })).toEqual({ ok: true });
    await buying;
    expect(seen.join()).not.toContain(String(embeddings[0]![1]).slice(0, 8)); // no embedding ever broadcast

    const lobby = snapshot(a, (s) => s.state === "lobby");
    expect(await b.emitWithAck("ReturnToLobby", {})).toEqual({ ok: false, error: "not-host" });
    expect(await a.emitWithAck("ReturnToLobby", {})).toEqual({ ok: true });
    await lobby;
    expect(app.rooms.getProfiles(room.roomCode).size).toBe(0);
  });

  it("deletes a room when its last player leaves", async () => {
    const before = app.rooms.roomCount;
    const c = await client();
    joined(await c.emitWithAck("CreateRoom", { nickname: "Solo" }));
    expect(app.rooms.roomCount).toBe(before + 1);
    await c.emitWithAck("LeaveRoom", {});
    expect(app.rooms.roomCount).toBe(before);
  });

  it("one phone holds one seat: joining again leaves the old seat, a failed join keeps it", async () => {
    const before = app.rooms.roomCount;
    const [a, b] = [await client(), await client()];
    const first = joined(await a.emitWithAck("CreateRoom", { nickname: "A" }));
    const other = joined(await b.emitWithAck("CreateRoom", { nickname: "B" }));
    expect(await b.emitWithAck("JoinRoom", { roomCode: first.roomCode === "ZZZZ" ? "YYYY" : "ZZZZ", nickname: "B" })).toEqual({
      ok: false,
      error: "room-not-found",
    });
    expect(app.rooms.getRoom(other.roomCode)?.players).toHaveLength(1);
    joined(await b.emitWithAck("JoinRoom", { roomCode: first.roomCode, nickname: "B" }));
    const again = joined(await b.emitWithAck("JoinRoom", { roomCode: first.roomCode, nickname: "B" }));
    expect(app.rooms.getRoom(first.roomCode)?.players.map((p) => p.playerId)).toEqual([first.playerId, again.playerId]);
    expect(app.rooms.roomCount).toBe(before + 1);
    // Resuming the seat this socket already holds must not leave it.
    joined(await b.emitWithAck("ResumeSession", { roomCode: first.roomCode, playerToken: again.playerToken }));
    expect(app.rooms.getRoom(first.roomCode)?.players).toHaveLength(2);
  });

  it("tells players their Loadout again in the next match, even if nothing about it changed", async () => {
    const [a, b] = [await client(), await client()];
    const ra = joined(await a.emitWithAck("CreateRoom", { nickname: "A" }));
    const rb = joined(await b.emitWithAck("JoinRoom", { roomCode: ra.roomCode, nickname: "B" }));
    let told = 0;
    b.on("LoadoutChanged", () => told++);
    const embeddings = Array.from({ length: 8 }, (_, i) => Array.from({ length: 8 }, (_, j) => (i === j ? 1 : 0.1)));
    for (const match of [1, 2]) {
      await a.emitWithAck("SetReady", { ready: true });
      await b.emitWithAck("SetReady", { ready: true });
      await a.emitWithAck("StartMatch", {});
      await a.emitWithAck("ProfileSubmitted", { subjectId: rb.playerId, embedderVersion: "v", embeddings });
      await b.emitWithAck("ProfileSubmitted", { subjectId: ra.playerId, embedderVersion: "v", embeddings });
      expect(told).toBe(match);
      await a.emitWithAck("ReturnToLobby", {});
    }
  });
});
