/**
 * Room and match rules as pure functions: (room, input, now) → new room or an error.
 * No sockets, timers or randomness here (ids are passed in), so every rule is unit-testable.
 * Names and transitions follow docs/ontology.md.
 */
import {
  COUNTDOWN_SEC,
  DEFAULT_MATCH_SETTINGS,
  MAX_PLAYERS_PER_ROOM,
  MAX_PLAYERS_PER_TEAM,
  RECONNECT_GRACE_SEC,
  type ErrorCode,
  type MatchSettings,
  type MatchState,
  type MatchStateChanged,
  type PlayerStatus,
  type PublicPlayer,
  type RoomSnapshot,
  type TeamId,
} from "@shot-me/shared";

export interface PlayerRecord {
  playerId: string;
  /** Secret used by ResumeSession. Never leaves the server except in the owner's RoomJoined ack. */
  token: string;
  nickname: string;
  teamId: TeamId;
  status: PlayerStatus;
  ready: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  joinedAt: number;
}

export interface Room {
  roomCode: string;
  hostId: string;
  state: MatchState;
  settings: MatchSettings;
  players: PlayerRecord[];
  countdownEndsAt: number | null;
  endsAt: number | null;
}

export interface Ids {
  playerId: string;
  token: string;
}

export type Result = { ok: true; room: Room; events: MatchStateChanged[] } | { ok: false; error: ErrorCode };

const fail = (error: ErrorCode): Result => ({ ok: false, error });
const done = (room: Room, events: MatchStateChanged[] = []): Result => ({ ok: true, room, events });
const clone = (room: Room): Room => structuredClone(room);

/** Players still taking part (not `left`). */
export const active = (room: Room): PlayerRecord[] => room.players.filter((p) => p.status !== "left");
export const teamOf = (room: Room, teamId: TeamId): PlayerRecord[] => active(room).filter((p) => p.teamId === teamId);
export const isEmpty = (room: Room): boolean => active(room).length === 0;

function stateChange(room: Room): MatchStateChanged {
  return { state: room.state, countdownEndsAt: room.countdownEndsAt, endsAt: room.endsAt };
}

function uniqueNickname(room: Room, wanted: string): string {
  const taken = new Set(active(room).map((p) => p.nickname.toLocaleLowerCase()));
  if (!taken.has(wanted.toLocaleLowerCase())) return wanted;
  for (let n = 2; ; n++) {
    const candidate = `${wanted.slice(0, 13)} ${n}`;
    if (!taken.has(candidate.toLocaleLowerCase())) return candidate;
  }
}

function newPlayer(room: Room | null, nickname: string, ids: Ids, teamId: TeamId, now: number): PlayerRecord {
  return {
    playerId: ids.playerId,
    token: ids.token,
    nickname: room ? uniqueNickname(room, nickname) : nickname,
    teamId,
    status: "joined",
    ready: false,
    connected: true,
    disconnectedAt: null,
    joinedAt: now,
  };
}

/** Host goes to the earliest-joined connected player, else the earliest-joined active one. */
function migrateHost(room: Room): void {
  const candidates = active(room).sort((a, b) => a.joinedAt - b.joinedAt);
  if (candidates.some((p) => p.playerId === room.hostId)) return;
  const next = candidates.find((p) => p.connected) ?? candidates[0];
  if (next) room.hostId = next.playerId;
}

export function createRoom(roomCode: string, nickname: string, ids: Ids, now: number): Room {
  return {
    roomCode,
    hostId: ids.playerId,
    state: "lobby",
    settings: { ...DEFAULT_MATCH_SETTINGS },
    players: [newPlayer(null, nickname, ids, "red", now)],
    countdownEndsAt: null,
    endsAt: null,
  };
}

export function joinRoom(room: Room, nickname: string, ids: Ids, now: number): Result {
  if (room.state !== "lobby") return fail("bad-state");
  if (active(room).length >= MAX_PLAYERS_PER_ROOM) return fail("room-full");
  const next = clone(room);
  const red = teamOf(next, "red").length;
  const blue = teamOf(next, "blue").length;
  next.players.push(newPlayer(next, nickname, ids, blue < red ? "blue" : "red", now));
  return done(next);
}

export function resumeSession(room: Room, token: string): Result & { playerId?: string } {
  const p = room.players.find((x) => x.token === token && x.status !== "left");
  if (!p) return fail("bad-token");
  const next = clone(room);
  const q = next.players.find((x) => x.playerId === p.playerId)!;
  q.connected = true;
  q.disconnectedAt = null;
  migrateHost(next);
  return { ...done(next), playerId: p.playerId };
}

function withPlayer(room: Room, playerId: string, fn: (room: Room, p: PlayerRecord) => Result): Result {
  const next = clone(room);
  const p = next.players.find((x) => x.playerId === playerId && x.status !== "left");
  if (!p) return fail("not-in-room");
  return fn(next, p);
}

export function leaveRoom(room: Room, playerId: string): Result {
  return withPlayer(room, playerId, (next, p) => {
    if (next.state === "lobby") next.players = next.players.filter((x) => x.playerId !== playerId);
    else {
      p.status = "left";
      p.connected = false;
    }
    if (next.hostId === playerId) next.hostId = "";
    migrateHost(next);
    return done(next);
  });
}

export function disconnect(room: Room, playerId: string, now: number): Result {
  return withPlayer(room, playerId, (next, p) => {
    p.connected = false;
    p.disconnectedAt = now;
    return done(next);
  });
}

export function setTeam(room: Room, playerId: string, teamId: TeamId): Result {
  return withPlayer(room, playerId, (next, p) => {
    if (next.state !== "lobby") return fail("bad-state");
    if (p.teamId === teamId) return done(next);
    if (teamOf(next, teamId).length >= MAX_PLAYERS_PER_TEAM) return fail("team-full");
    p.teamId = teamId;
    p.ready = false;
    return done(next);
  });
}

export function setReady(room: Room, playerId: string, ready: boolean): Result {
  return withPlayer(room, playerId, (next, p) => {
    if (next.state !== "lobby") return fail("bad-state");
    p.ready = ready;
    return done(next);
  });
}

export function updateSettings(room: Room, playerId: string, patch: Partial<MatchSettings>): Result {
  return withPlayer(room, playerId, (next) => {
    if (next.hostId !== playerId) return fail("not-host");
    if (next.state !== "lobby") return fail("bad-state");
    next.settings = { ...next.settings, ...patch };
    // Changing the rules invalidates everyone's "ready".
    for (const p of next.players) p.ready = false;
    return done(next);
  });
}

export function startMatch(room: Room, playerId: string): Result {
  return withPlayer(room, playerId, (next) => {
    if (next.hostId !== playerId) return fail("not-host");
    if (next.state !== "lobby") return fail("bad-state");
    if (teamOf(next, "red").length === 0 || teamOf(next, "blue").length === 0) return fail("teams-unbalanced");
    if (active(next).some((p) => !p.ready || !p.connected)) return fail("not-ready");
    next.state = "scanning";
    for (const p of active(next)) p.status = "joined";
    return done(next, [stateChange(next)]);
  });
}

/** Phase 2 calls this when a player's AppearanceProfile is accepted. Starts the countdown once all are profiled. */
export function markProfiled(room: Room, subjectId: string, now: number): Result {
  return withPlayer(room, subjectId, (next, p) => {
    if (next.state !== "scanning") return fail("bad-state");
    p.status = "profiled";
    if (active(next).every((x) => x.status === "profiled")) {
      next.state = "countdown";
      next.countdownEndsAt = now + COUNTDOWN_SEC * 1000;
      return done(next, [stateChange(next)]);
    }
    return done(next);
  });
}

/** Time-driven transitions. Call about once a second and after every change. */
export function tick(room: Room, now: number): Result {
  const next = clone(room);
  const events: MatchStateChanged[] = [];
  let changed = false;

  if (next.state === "lobby") {
    const expired = next.players.filter(
      (p) => !p.connected && p.disconnectedAt !== null && now - p.disconnectedAt >= RECONNECT_GRACE_SEC * 1000,
    );
    if (expired.length) {
      next.players = next.players.filter((p) => !expired.includes(p));
      migrateHost(next);
      changed = true;
    }
  }
  if (next.state === "countdown" && next.countdownEndsAt !== null && now >= next.countdownEndsAt) {
    next.state = "live";
    next.countdownEndsAt = null;
    next.endsAt = now + next.settings.durationSec * 1000;
    for (const p of active(next)) p.status = "alive";
    events.push(stateChange(next));
  }
  if (next.state === "live" && next.endsAt !== null && now >= next.endsAt) {
    next.state = "ended";
    events.push(stateChange(next));
  }
  return changed || events.length ? done(next, events) : done(room);
}

export function toSnapshot(room: Room, now: number): RoomSnapshot {
  const players: PublicPlayer[] = room.players.map((p) => ({
    playerId: p.playerId,
    nickname: p.nickname,
    teamId: p.teamId,
    status: p.status,
    ready: p.ready,
    connected: p.connected,
    isHost: p.playerId === room.hostId,
  }));
  return {
    roomCode: room.roomCode,
    state: room.state,
    settings: room.settings,
    players,
    countdownEndsAt: room.countdownEndsAt,
    endsAt: room.endsAt,
    serverTime: now,
  };
}
