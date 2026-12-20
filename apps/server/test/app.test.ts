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
    expect(await c.emitWithAck("UpdateSettings", { killTarget: 999 })).toEqual({ ok: false, error: "invalid" });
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

  it("deletes a room when its last player leaves", async () => {
    const before = app.rooms.roomCount;
    const c = await client();
    joined(await c.emitWithAck("CreateRoom", { nickname: "Solo" }));
    expect(app.rooms.roomCount).toBe(before + 1);
    await c.emitWithAck("LeaveRoom", {});
    expect(app.rooms.roomCount).toBe(before);
  });
});
