import {
  BuyItemSchema,
  CreateRoomSchema,
  EmptySchema,
  GEO_UPDATE_MIN_INTERVAL_MS,
  GeoPoseUpdateSchema,
  JoinRoomSchema,
  IDENTIFY_MIN_INTERVAL_MS,
  IdentifySchema,
  ProfileSubmittedSchema,
  isOutfit,
  lookAlike,
  ReloadSchema,
  ResumeSessionSchema,
  SetReadySchema,
  SetTeamSchema,
  ShotClaimSchema,
  TagScannedSchema,
  UpdateSettingsSchema,
  type Ack,
  type ClientToServerEvents,
  type AmmoState,
  type ErrorCode,
  type GeoPose,
  type RoomJoined,
  type ServerToClientEvents,
} from "@shot-me/shared";
import type { Server, Socket } from "socket.io";
import type { z } from "zod";
import * as combat from "../rules/combat.js";
import * as economy from "../rules/economy.js";
import * as rules from "../rules/engine.js";
import { normalizeEmbeddings, type AppearanceProfile } from "../rules/profile.js";
import { newPlayerId, newRoomCode, newToken } from "./ids.js";

type IO = Server<ClientToServerEvents, ServerToClientEvents>;
type ClientSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

interface Seat {
  roomCode: string;
  playerId: string;
}

/** Phase changes and respawns land within this of their deadline. */
const TICK_MS = 250;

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
  /** roomCode → playerId → latest GeoPose (server-stamped, I16). Dropped on `ended`/`lobby` (I7). */
  private readonly poses = new Map<string, Map<string, GeoPose>>();
  /** roomCode → playerId → when their last `Identify` was answered. */
  private readonly identified = new Map<string, Map<string, number>>();
  /** `${roomCode}/${playerId}` → what LoadoutChanged last told them, to send only real changes. */
  private readonly toldLoadout = new Map<string, string>();
  private readonly timer: NodeJS.Timeout;

  constructor(
    private readonly io: IO,
    private readonly now: () => number = Date.now,
  ) {
    io.on("connection", (socket) => this.attach(socket));
    this.timer = setInterval(() => this.tickAll(), TICK_MS);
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

  /** AppearanceProfiles of a room, for hit decisions and tests. Never sent to clients. */
  getProfiles(roomCode: string): ReadonlyMap<string, AppearanceProfile> {
    return this.profiles.get(roomCode) ?? new Map();
  }

  getPoses(roomCode: string): ReadonlyMap<string, GeoPose> {
    return this.poses.get(roomCode) ?? new Map();
  }

  private forget(roomCode: string): void {
    this.profiles.delete(roomCode);
    this.poses.delete(roomCode);
    this.identified.delete(roomCode);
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
      this.forget(roomCode);
      return { ok: true };
    }
    this.rooms.set(roomCode, result.room);
    if (result.room.state === "lobby" || result.room.state === "ended") this.forget(roomCode);
    // Phones drop their Loadout in the lobby, so the next match must send it even when it looks the same.
    if (result.room.state === "lobby") for (const p of result.room.players) this.toldLoadout.delete(`${roomCode}/${p.playerId}`);
    const room = this.io.to(channel(roomCode));
    for (const ev of result.events) room.emit("MatchStateChanged", ev);
    for (const ev of result.combat) {
      if (ev.name === "ShotRejected") {
        const sid = this.sockets.get(`${roomCode}/${ev.to}`);
        if (sid) this.io.to(sid).emit("ShotRejected", ev.data);
      } else if (ev.name === "Hit") room.emit("Hit", ev.data);
      else if (ev.name === "Kill") room.emit("Kill", ev.data);
      else room.emit("Respawned", ev.data);
    }
    if (!result.quiet) {
      room.emit("RoomSnapshot", rules.toSnapshot(result.room, this.now()));
      for (const p of rules.active(result.room)) this.sendLoadout(result.room, p);
    }
    return { ok: true };
  }

  /**
   * Tells a player what they own when it changed. Spent ammo alone does not count (the shot's ack carries it, and a
   * late copy here would overwrite newer local shots); a new life or round does, because it refills magazines.
   */
  private sendLoadout(room: rules.Room, p: rules.PlayerRecord): void {
    if (room.round === 0) return;
    const key = `${room.roomCode}/${p.playerId}`;
    const sid = this.sockets.get(key);
    if (!sid) return;
    const { ammo: _ammo, ...owned } = economy.toLoadout(p);
    const signature = JSON.stringify([owned, room.round, p.lives, p.status]);
    if (this.toldLoadout.get(key) === signature) return;
    this.toldLoadout.set(key, signature);
    this.io.to(sid).emit("LoadoutChanged", economy.toLoadout(p));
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
      this.toldLoadout.delete(key); // a new connection knows nothing yet
      void socket.join(channel(roomCode));
    };

    /** One phone, one seat: taking another leaves the old one, or it would sit in its room as a ghost. */
    const vacate = (except?: Seat): void => {
      const seat = this.seats.get(socket.id);
      if (!seat || (seat.roomCode === except?.roomCode && seat.playerId === except.playerId)) return;
      const room = this.rooms.get(seat.roomCode);
      this.unseat(socket, false);
      if (room) this.commit(seat.roomCode, rules.leaveRoom(room, seat.playerId, this.now()));
    };

    on("CreateRoom", CreateRoomSchema, ({ nickname, mask }): Ack<RoomJoined> => {
      vacate();
      const ids = { playerId: newPlayerId(), token: newToken() };
      const roomCode = newRoomCode((c) => this.rooms.has(c));
      const room = rules.createRoom(roomCode, nickname, ids, this.now(), mask);
      sit(roomCode, ids.playerId);
      this.commit(roomCode, rules.done(room));
      return { ok: true, roomCode, playerId: ids.playerId, playerToken: ids.token };
    });

    on("JoinRoom", JoinRoomSchema, ({ roomCode, nickname, mask }): Ack<RoomJoined> => {
      const ids = { playerId: newPlayerId(), token: newToken() };
      const join = (): rules.Result => {
        const room = this.rooms.get(roomCode);
        return room ? rules.joinRoom(room, nickname, ids, this.now(), mask) : rules.fail("room-not-found");
      };
      let result = join();
      if (result.ok) {
        vacate(); // may change or delete this very room: join what is left
        result = join();
      }
      if (!result.ok) return result;
      sit(roomCode, ids.playerId);
      this.commit(roomCode, result);
      return { ok: true, roomCode, playerId: ids.playerId, playerToken: ids.token };
    });

    on("ResumeSession", ResumeSessionSchema, ({ roomCode, playerToken }): Ack<RoomJoined> => {
      const resume = (): ReturnType<typeof rules.resumeSession> => {
        const room = this.rooms.get(roomCode);
        return room ? rules.resumeSession(room, playerToken) : rules.fail("room-not-found");
      };
      let result = resume();
      if (result.ok && result.playerId) {
        vacate({ roomCode, playerId: result.playerId });
        result = resume();
      }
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
    simple("SetReady", SetReadySchema, (room, pid, { ready }) => rules.setReady(room, pid, ready, this.now()));
    simple("UpdateSettings", UpdateSettingsSchema, (room, pid, patch) =>
      rules.updateSettings(room, pid, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))),
    );
    simple("StartMatch", EmptySchema, (room, pid) => rules.startMatch(room, pid));
    simple("BuyItem", BuyItemSchema, (room, pid, { itemId }) => economy.buyItem(room, pid, itemId));
    simple("UseMedkit", EmptySchema, (room, pid) => economy.useMedkit(room, pid));
    simple("ReturnToLobby", EmptySchema, (room, pid) => rules.returnToLobby(room, pid));

    on("ProfileSubmitted", ProfileSubmittedSchema, ({ subjectId, embedderVersion, embeddings }) =>
      seated(({ roomCode, playerId }, room) => {
        const normalized = normalizeEmbeddings(embeddings);
        if (!normalized) return { ok: false, error: "bad-profile" };
        const dim = normalized[0]!.length;
        const profile = { playerId: subjectId, embeddings: normalized, embedderVersion, scannedBy: playerId };
        // The rules decide first whether this profile is wanted at all; comparing outfits is the costly part.
        const result = rules.submitProfile(room, playerId, subjectId, embedderVersion, dim, this.now());
        if (!result.ok) return result;
        let store = this.profiles.get(roomCode);
        if (!store) this.profiles.set(roomCode, (store = new Map()));
        // Only the pairs of the person just scanned can have changed.
        const others = [...store.values()].filter((p) => p.playerId !== subjectId);
        result.room.lookAlikes = room.lookAlikes
          .filter((pair) => !pair.includes(subjectId))
          .concat(
            isOutfit(embedderVersion, dim)
              ? others.filter((p) => lookAlike(p.embeddings, normalized)).map((p): [string, string] => [p.playerId, subjectId])
              : [],
          );
        store.set(subjectId, profile);
        return this.commit(roomCode, result);
      }),
    );

    on("TagScanned", TagScannedSchema, ({ subjectId, tagId }) =>
      seated(({ roomCode, playerId }, room) => this.commit(roomCode, rules.scanTag(room, playerId, subjectId, tagId, this.now()))),
    );

    on("GeoPoseUpdate", GeoPoseUpdateSchema, (pose) =>
      seated(({ roomCode, playerId }, room): Ack => {
        if (room.state !== "buying" && room.state !== "live" && room.state !== "round-over") return { ok: false, error: "bad-state" };
        let store = this.poses.get(roomCode);
        if (!store) this.poses.set(roomCode, (store = new Map()));
        const now = this.now();
        const last = store.get(playerId);
        if (last && now - last.t < GEO_UPDATE_MIN_INTERVAL_MS) return { ok: true };
        store.set(playerId, { ...pose, t: now }); // I16: server time
        return { ok: true };
      }),
    );

    const withAmmo = (roomCode: string, result: combat.ShotResult): Ack<{ ammo: AmmoState }> => {
      const ack = this.commit(roomCode, result);
      if (!ack.ok || !result.ok || !result.ammo) return ack.ok ? { ok: false, error: "invalid" } : ack;
      return { ok: true, ammo: result.ammo };
    };

    on("ShotClaim", ShotClaimSchema, (claim) =>
      seated(({ roomCode, playerId }, room) => {
        const profiles = new Map([...this.getProfiles(roomCode)].map(([id, p]) => [id, p.embeddings]));
        const ctx = { profiles, poses: this.getPoses(roomCode) };
        return withAmmo(roomCode, combat.fireShot(room, playerId, claim, ctx, this.now()));
      }),
    );

    on("Identify", IdentifySchema, (seen) =>
      seated(({ roomCode, playerId }, room): Ack<{ playerId: string | null }> => {
        const now = this.now();
        const asked = this.identified.get(roomCode) ?? new Map<string, number>();
        this.identified.set(roomCode, asked);
        if (now - (asked.get(playerId) ?? 0) < IDENTIFY_MIN_INTERVAL_MS) return { ok: false, error: "too-fast" };
        asked.set(playerId, now);
        const profiles = new Map([...this.getProfiles(roomCode)].map(([id, p]) => [id, p.embeddings]));
        return { ok: true, playerId: combat.identify(room, playerId, seen, { profiles, poses: this.getPoses(roomCode) }, now) };
      }),
    );

    on("Reload", ReloadSchema, ({ weaponId }) =>
      seated(({ roomCode, playerId }, room) => withAmmo(roomCode, combat.reload(room, playerId, weaponId, this.now()))),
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
    this.toldLoadout.delete(key);
    const room = this.rooms.get(seat.roomCode);
    if (markDisconnected && room) this.commit(seat.roomCode, rules.disconnect(room, seat.playerId, this.now()));
  }
}

export type { ErrorCode };
