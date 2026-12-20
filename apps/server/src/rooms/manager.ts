import {
  CreateRoomSchema,
  EmptySchema,
  JoinRoomSchema,
  ProfileSubmittedSchema,
  ResumeSessionSchema,
  SetReadySchema,
  SetTeamSchema,
  UpdateSettingsSchema,
  type Ack,
  type ClientToServerEvents,
  type ErrorCode,
  type RoomJoined,
  type ServerToClientEvents,
} from "@shot-me/shared";
import type { Server, Socket } from "socket.io";
import type { z } from "zod";
import * as rules from "../rules/engine.js";
import { normalizeEmbeddings, type AppearanceProfile } from "../rules/profile.js";
import { newPlayerId, newRoomCode, newToken } from "./ids.js";

type IO = Server<ClientToServerEvents, ServerToClientEvents>;
type ClientSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

interface Seat {
  roomCode: string;
  playerId: string;
}

const channel = (roomCode: string) => `room:${roomCode}`;

/**
 * Owns all rooms in memory and translates socket messages into rule calls.
 * Every message is validated with its zod schema first; the rules engine is the only place state changes.
 */
export class RoomManager {
  private readonly rooms = new Map<string, rules.Room>();
  /** socket.id → seat */
  private readonly seats = new Map<string, Seat>();
  /** `${roomCode}/${playerId}` → socket.id currently representing the player */
  private readonly sockets = new Map<string, string>();
  /** roomCode → playerId → AppearanceProfile. Server-only (I8); dropped on `ended`/`lobby` and room deletion (I13). */
  private readonly profiles = new Map<string, Map<string, AppearanceProfile>>();
  private readonly timer: NodeJS.Timeout;

  constructor(
    private readonly io: IO,
    private readonly now: () => number = Date.now,
  ) {
    io.on("connection", (socket) => this.attach(socket));
    this.timer = setInterval(() => this.tickAll(), 1000);
    this.timer.unref();
  }

  close(): void {
    clearInterval(this.timer);
  }

  get roomCount(): number {
    return this.rooms.size;
  }

  /** For tests and future phases (shooting). */
  getRoom(roomCode: string): rules.Room | undefined {
    return this.rooms.get(roomCode);
  }

  /** AppearanceProfiles of a room, for hit decisions (Phase 3) and tests. Never sent to clients. */
  getProfiles(roomCode: string): ReadonlyMap<string, AppearanceProfile> {
    return this.profiles.get(roomCode) ?? new Map();
  }

  tickAll(): void {
    for (const room of [...this.rooms.values()]) this.commit(room.roomCode, rules.tick(room, this.now()));
  }

  /** Applies a rule result: stores the room, broadcasts, deletes it when empty. Returns the ack payload. */
  commit(roomCode: string, result: rules.Result): Ack {
    if (!result.ok) return result;
    const before = this.rooms.get(roomCode);
    if (result.room === before) return { ok: true }; // tick with no change
    if (rules.isEmpty(result.room)) {
      this.rooms.delete(roomCode);
      this.profiles.delete(roomCode);
      return { ok: true };
    }
    this.rooms.set(roomCode, result.room);
    if (result.room.state === "lobby" || result.room.state === "ended") this.profiles.delete(roomCode);
    const room = this.io.to(channel(roomCode));
    for (const ev of result.events) room.emit("MatchStateChanged", ev);
    room.emit("RoomSnapshot", rules.toSnapshot(result.room, this.now()));
    return { ok: true };
  }

  private attach(socket: ClientSocket): void {
    const on = <S extends z.ZodType, A extends Ack<object>>(
      event: keyof ClientToServerEvents,
      schema: S,
      handler: (msg: z.infer<S>) => A,
    ) => {
      socket.on(event, ((raw: unknown, ack: unknown) => {
        const reply = typeof ack === "function" ? (ack as (a: Ack<object>) => void) : () => {};
        const parsed = schema.safeParse(raw ?? {});
        if (!parsed.success) return reply({ ok: false, error: "invalid" });
        try {
          reply(handler(parsed.data));
        } catch (e) {
          console.error(`handler ${event} failed`, e);
          reply({ ok: false, error: "invalid" });
        }
      }) as never);
    };

    const seated = <T extends object>(fn: (seat: Seat, room: rules.Room) => Ack<T>): Ack<T> => {
      const seat = this.seats.get(socket.id);
      const room = seat && this.rooms.get(seat.roomCode);
      if (!seat || !room) return { ok: false, error: "not-in-room" };
      return fn(seat, room);
    };

    const sit = (roomCode: string, playerId: string): void => {
      this.unseat(socket, false);
      const key = `${roomCode}/${playerId}`;
      const previous = this.sockets.get(key);
      if (previous && previous !== socket.id) this.seats.delete(previous); // older tab loses the seat
      this.seats.set(socket.id, { roomCode, playerId });
      this.sockets.set(key, socket.id);
      void socket.join(channel(roomCode));
    };

    on("CreateRoom", CreateRoomSchema, ({ nickname }): Ack<RoomJoined> => {
      const ids = { playerId: newPlayerId(), token: newToken() };
      const roomCode = newRoomCode((c) => this.rooms.has(c));
      const room = rules.createRoom(roomCode, nickname, ids, this.now());
      sit(roomCode, ids.playerId);
      this.commit(roomCode, { ok: true, room, events: [] });
      return { ok: true, roomCode, playerId: ids.playerId, playerToken: ids.token };
    });

    on("JoinRoom", JoinRoomSchema, ({ roomCode, nickname }): Ack<RoomJoined> => {
      const room = this.rooms.get(roomCode);
      if (!room) return { ok: false, error: "room-not-found" };
      const ids = { playerId: newPlayerId(), token: newToken() };
      const result = rules.joinRoom(room, nickname, ids, this.now());
      if (!result.ok) return result;
      sit(roomCode, ids.playerId);
      this.commit(roomCode, result);
      return { ok: true, roomCode, playerId: ids.playerId, playerToken: ids.token };
    });

    on("ResumeSession", ResumeSessionSchema, ({ roomCode, playerToken }): Ack<RoomJoined> => {
      const room = this.rooms.get(roomCode);
      if (!room) return { ok: false, error: "room-not-found" };
      const result = rules.resumeSession(room, playerToken);
      if (!result.ok || !result.playerId) return { ok: false, error: result.ok ? "bad-token" : result.error };
      sit(roomCode, result.playerId);
      this.commit(roomCode, result);
      return { ok: true, roomCode, playerId: result.playerId, playerToken };
    });

    on("LeaveRoom", EmptySchema, () =>
      seated(({ roomCode, playerId }, room) => {
        const ack = this.commit(roomCode, rules.leaveRoom(room, playerId, this.now()));
        this.unseat(socket, false);
        return ack;
      }),
    );

    const simple = <S extends z.ZodType>(
      event: keyof ClientToServerEvents,
      schema: S,
      rule: (room: rules.Room, playerId: string, msg: z.infer<S>) => rules.Result,
    ) => on(event, schema, (msg) => seated(({ roomCode, playerId }, room) => this.commit(roomCode, rule(room, playerId, msg))));

    simple("SetTeam", SetTeamSchema, (room, pid, { teamId }) => rules.setTeam(room, pid, teamId));
    simple("SetReady", SetReadySchema, (room, pid, { ready }) => rules.setReady(room, pid, ready));
    simple("UpdateSettings", UpdateSettingsSchema, (room, pid, patch) =>
      rules.updateSettings(room, pid, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))),
    );
    simple("StartMatch", EmptySchema, (room, pid) => rules.startMatch(room, pid));
    simple("ReturnToLobby", EmptySchema, (room, pid) => rules.returnToLobby(room, pid));

    on("ProfileSubmitted", ProfileSubmittedSchema, ({ subjectId, embedderVersion, embeddings }) =>
      seated(({ roomCode, playerId }, room) => {
        const normalized = normalizeEmbeddings(embeddings);
        if (!normalized) return { ok: false, error: "bad-profile" };
        const result = rules.submitProfile(room, playerId, subjectId, embedderVersion, normalized[0]!.length, this.now());
        if (!result.ok) return result;
        let store = this.profiles.get(roomCode);
        if (!store) this.profiles.set(roomCode, (store = new Map()));
        store.set(subjectId, { playerId: subjectId, embeddings: normalized, embedderVersion, scannedBy: playerId });
        return this.commit(roomCode, result);
      }),
    );

    socket.on("disconnect", () => this.unseat(socket, true));
  }

  private unseat(socket: ClientSocket, markDisconnected: boolean): void {
    const seat = this.seats.get(socket.id);
    if (!seat) return;
    this.seats.delete(socket.id);
    void socket.leave(channel(seat.roomCode));
    const key = `${seat.roomCode}/${seat.playerId}`;
    if (this.sockets.get(key) !== socket.id) return; // a newer socket took over this player
    this.sockets.delete(key);
    const room = this.rooms.get(seat.roomCode);
    if (markDisconnected && room) this.commit(seat.roomCode, rules.disconnect(room, seat.playerId, this.now()));
  }
}

export type { ErrorCode };
