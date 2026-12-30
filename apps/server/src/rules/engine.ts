/**
 * Room and match rules as pure functions: (room, input, now) → new room or an error.
 * No sockets, timers or randomness here (ids are passed in), so every rule is unit-testable.
 * Names and transitions follow docs/ontology.md.
 */
import {
  ABANDONED_ROOM_SEC,
  BUY_SEC,
  COUNTDOWN_SEC,
  DEFAULT_MATCH_SETTINGS,
  DEFAULT_SIDEARM,
  ECONOMY,
  MASKS,
  MAX_HP,
  ROUND_OVER_SEC,
  SPAWN_PROTECT_MS,
  maxRounds,
  MAX_PLAYERS_PER_ROOM,
  MAX_PLAYERS_PER_TEAM,
  RECONNECT_GRACE_SEC,
  type AmmoState,
  type ErrorCode,
  type Hit,
  type Kill,
  type Mask,
  type MatchSettings,
  type MatchState,
  type MatchStateChanged,
  type PlayerStatus,
  type PublicPlayer,
  type Respawned,
  type RoomSnapshot,
  type RoundResult,
  type ScanAssignment,
  type ShotRejected,
  type TeamId,
  type WeaponId,
} from "@shot-me/shared";
import { payRound, refill } from "./economy.js";

export interface Magazine {
  ammo: number;
  reloadEndsAt: number | null;
  /** `t` of the last accepted shot, by the shooter's estimate of server time. */
  lastShotAt: number | null;
  /** Server time by which the shots so far would be used up at the weapon's fire rate. */
  paidUntil: number;
}

export interface PlayerRecord {
  playerId: string;
  /** Secret used by ResumeSession. Never leaves the server except in the owner's RoomJoined ack. */
  token: string;
  nickname: string;
  teamId: TeamId;
  mask: Mask;
  /** The mask asked for on the way in; tried again after a change of team. */
  wantedMask: Mask | null;
  status: PlayerStatus;
  ready: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  joinedAt: number;
  // ---- this round (reset when `buying` starts) ----
  hp: number;
  /** Lives left this round, the current one included. */
  lives: number;
  respawnAt: number | null;
  protectedUntil: number | null;
  /** Damage taken in the current life, by shooter: decides assists. */
  damageBy: Record<string, number>;
  /** Running multi-kill chain. */
  chain: { kills: number; lastAt: number };
  // ---- this match ----
  kills: number;
  deaths: number;
  assists: number;
  damage: number;
  money: number;
  primary: WeaponId | null;
  sidearm: WeaponId;
  vest: number;
  helmet: boolean;
  medkits: number;
  /** One per carried weapon. */
  magazines: Partial<Record<WeaponId, Magazine>>;
  /** Last shot ids, to drop duplicates (ontology I4). */
  recentShots: string[];
  /** `apriltag` mode: TagBinding, scanned during `scanning`, cleared in the lobby (I20). */
  tagId: number | null;
}

export interface Room {
  roomCode: string;
  hostId: string;
  state: MatchState;
  settings: MatchSettings;
  players: PlayerRecord[];
  /** 1-based; 0 before the first round. */
  round: number;
  /** End of the running timed state (`buying`, `live`, `round-over`). */
  phaseEndsAt: number | null;
  lastRound: RoundResult | null;
  /** Consecutive rounds each team has lost. */
  lossStreak: Record<TeamId, number>;
  /** Nobody has been killed yet this round. */
  noKillsYet: boolean;
  /** Who should scan whom; only meaningful during `scanning`. */
  scanAssignments: ScanAssignment[];
  /**
   * Locked by the first accepted AppearanceProfile of a match, so all profiles in the room are comparable
   * (ontology I9). The embeddings themselves live outside the room, in the server's profile store.
   */
  embedderVersion: string | null;
  embeddingDim: number | null;
  /** Pairs of players whose AppearanceProfiles are too alike to tell apart (LookAlike, I33). Set by the room manager, which holds the profiles (I8). */
  lookAlikes: [string, string][];
  /** Rounds won. */
  scores: Record<TeamId, number>;
  winner: TeamId | "draw" | null;
}

export interface Ids {
  playerId: string;
  token: string;
}

/** Combat events; `to` limits delivery to one player (ShotRejected goes to the shooter only). */
export type CombatEvent =
  | { name: "Hit"; data: Hit }
  | { name: "Kill"; data: Kill }
  | { name: "Respawned"; data: Respawned }
  | { name: "ShotRejected"; data: ShotRejected; to: string };

export type Result =
  | {
      ok: true;
      room: Room;
      events: MatchStateChanged[];
      combat: CombatEvent[];
      /** Only private state changed (ammo, shot ids): store it, but do not broadcast a snapshot. */
      quiet: boolean;
    }
  | { ok: false; error: ErrorCode };

export const fail = (error: ErrorCode): Result => ({ ok: false, error });
export const done = (room: Room, events: MatchStateChanged[] = [], combat: CombatEvent[] = [], quiet = false): Result => ({
  ok: true,
  room,
  events,
  combat,
  quiet,
});
const clone = (room: Room): Room => structuredClone(room);

/** Players still taking part (not `left`). */
export const active = (room: Room): PlayerRecord[] => room.players.filter((p) => p.status !== "left");
export const teamOf = (room: Room, teamId: TeamId): PlayerRecord[] => active(room).filter((p) => p.teamId === teamId);
export const isEmpty = (room: Room): boolean => active(room).length === 0;

export function stateChange(room: Room): MatchStateChanged {
  return { state: room.state, round: room.round, phaseEndsAt: room.phaseEndsAt };
}

function uniqueNickname(room: Room, wanted: string): string {
  const taken = new Set(active(room).map((p) => p.nickname.toLocaleLowerCase()));
  if (!taken.has(wanted.toLocaleLowerCase())) return wanted;
  for (let n = 2; ; n++) {
    const candidate = `${wanted.slice(0, 13)} ${n}`;
    if (!taken.has(candidate.toLocaleLowerCase())) return candidate;
  }
}

/** The mask asked for if no teammate wears it, else the first free one. */
function freeMask(room: Room | null, teamId: TeamId, wanted: Mask | null): Mask {
  const taken = new Set(room ? teamOf(room, teamId).map((p) => p.mask) : []);
  if (wanted && !taken.has(wanted)) return wanted;
  return MASKS.find((m) => !taken.has(m)) ?? MASKS[0];
}

function newPlayer(
  room: Room | null,
  nickname: string,
  ids: Ids,
  teamId: TeamId,
  now: number,
  wantedMask: Mask | null,
): PlayerRecord {
  return {
    playerId: ids.playerId,
    token: ids.token,
    nickname: room ? uniqueNickname(room, nickname) : nickname,
    teamId,
    mask: freeMask(room, teamId, wantedMask),
    wantedMask,
    status: "joined",
    ready: false,
    connected: true,
    disconnectedAt: null,
    joinedAt: now,
    tagId: null,
    ...freshVitals(),
  };
}

/** A player's match state before anyone has bought or shot anything. */
function freshVitals() {
  const p = {
    hp: MAX_HP,
    lives: DEFAULT_MATCH_SETTINGS.livesPerRound,
    respawnAt: null,
    protectedUntil: null,
    damageBy: {},
    chain: { kills: 0, lastAt: 0 },
    kills: 0,
    deaths: 0,
    assists: 0,
    damage: 0,
    money: ECONOMY.start,
    ...startingGear(),
    magazines: {},
    recentShots: [] as string[],
  };
  refill(p as unknown as PlayerRecord);
  return p;
}

const startingGear = () => ({
  primary: null as WeaponId | null,
  sidearm: DEFAULT_SIDEARM,
  vest: 0,
  helmet: false,
  medkits: 0,
});

/** AmmoState of a weapon the player carries. */
export function ammoState(p: PlayerRecord, weaponId: WeaponId): AmmoState {
  const mag = p.magazines[weaponId]!;
  return { weaponId, ammo: mag.ammo, reloadEndsAt: mag.reloadEndsAt };
}

/** Host goes to the earliest-joined connected player, else the earliest-joined active one. */
function migrateHost(room: Room): void {
  const candidates = active(room).sort((a, b) => a.joinedAt - b.joinedAt);
  if (candidates.some((p) => p.playerId === room.hostId)) return;
  const next = candidates.find((p) => p.connected) ?? candidates[0];
  if (next) room.hostId = next.playerId;
}

export function createRoom(roomCode: string, nickname: string, ids: Ids, now: number, mask: Mask | null = null): Room {
  return {
    roomCode,
    hostId: ids.playerId,
    state: "lobby",
    settings: { ...DEFAULT_MATCH_SETTINGS },
    players: [newPlayer(null, nickname, ids, "red", now, mask)],
    ...noRounds(),
    scanAssignments: [],
    embedderVersion: null,
    embeddingDim: null,
    lookAlikes: [],
  };
}

const noRounds = () => ({
  round: 0,
  phaseEndsAt: null,
  lastRound: null,
  lossStreak: { red: 0, blue: 0 },
  noKillsYet: true,
  scores: { red: 0, blue: 0 },
  winner: null,
});

export function joinRoom(room: Room, nickname: string, ids: Ids, now: number, mask: Mask | null = null): Result {
  if (room.state !== "lobby") return fail("bad-state");
  if (active(room).length >= MAX_PLAYERS_PER_ROOM) return fail("room-full");
  const next = clone(room);
  const red = teamOf(next, "red").length;
  const blue = teamOf(next, "blue").length;
  next.players.push(newPlayer(next, nickname, ids, blue < red ? "blue" : "red", now, mask));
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

export function withPlayer(room: Room, playerId: string, fn: (room: Room, p: PlayerRecord) => Result): Result {
  const next = clone(room);
  const p = next.players.find((x) => x.playerId === playerId && x.status !== "left");
  if (!p) return fail("not-in-room");
  return fn(next, p);
}

export function leaveRoom(room: Room, playerId: string, now: number): Result {
  return withPlayer(room, playerId, (next, p) => {
    if (next.state === "lobby") next.players = next.players.filter((x) => x.playerId !== playerId);
    else {
      p.status = "left";
      p.connected = false;
    }
    if (next.hostId === playerId) next.hostId = "";
    migrateHost(next);
    if (next.state === "scanning") return done(next, settleScanning(next, now));
    if (next.state === "buying" || next.state === "live" || next.state === "round-over") {
      const [red, blue] = [teamOf(next, "red").length, teamOf(next, "blue").length];
      if (red === 0 || blue === 0) {
        // A match already won stays won, even if the winners are the ones who walk off.
        const decided = Math.max(next.scores.red, next.scores.blue) >= next.settings.roundsToWin;
        endMatch(next, decided ? undefined : red > 0 ? "red" : "blue");
        return done(next, [stateChange(next)]);
      }
      if (settleRound(next, now) || settleShopping(next, now)) return done(next, [stateChange(next)]);
    }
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
    p.mask = freeMask(next, teamId, p.wantedMask);
    p.teamId = teamId;
    p.ready = false;
    return done(next);
  });
}

/** In the lobby: ready for the match. While `buying`: done shopping; once everyone is, only the countdown is left. */
export function setReady(room: Room, playerId: string, ready: boolean, now: number): Result {
  return withPlayer(room, playerId, (next, p) => {
    if (next.state !== "lobby" && next.state !== "buying") return fail("bad-state");
    p.ready = ready;
    return done(next, settleShopping(next, now) ? [stateChange(next)] : []);
  });
}

/** Everyone online is done shopping: only the countdown is left. Returns whether that shortened the wait. */
function settleShopping(room: Room, now: number): boolean {
  const soon = now + COUNTDOWN_SEC * 1000;
  if (room.state !== "buying" || room.phaseEndsAt === null || room.phaseEndsAt <= soon) return false;
  if (!active(room).every((p) => p.ready || !p.connected)) return false;
  room.phaseEndsAt = soon;
  return true;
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
    next.scanAssignments = assignScans(active(next));
    next.embedderVersion = null;
    next.embeddingDim = null;
    next.lookAlikes = [];
    return done(next, [stateChange(next)]);
  });
}

/**
 * A ring over the players in join order: each one scans the next, so everyone scans exactly one other
 * person and is scanned by exactly one. Needs at least two players (both teams are non-empty).
 */
export function assignScans(players: readonly PlayerRecord[]): ScanAssignment[] {
  const ring = [...players].sort((a, b) => a.joinedAt - b.joinedAt);
  if (ring.length < 2) return [];
  return ring.map((p, i) => ({ scannerId: p.playerId, subjectId: ring[(i + 1) % ring.length]!.playerId }));
}

/**
 * Accepts the AppearanceProfile that `scannerId` made of `subjectId` (embeddings already validated and
 * normalised by the caller). Re-scanning overwrites. Opens the first `buying` once everyone is profiled.
 */
export function submitProfile(
  room: Room,
  scannerId: string,
  subjectId: string,
  embedderVersion: string,
  embeddingDim: number,
  now: number,
): Result {
  return withPlayer(room, scannerId, (next) => {
    if (next.state !== "scanning" || next.settings.detectionMode !== "fusion") return fail("bad-state"); // I21
    if (subjectId === scannerId) return fail("invalid"); // I14: nobody profiles themselves
    const subject = active(next).find((p) => p.playerId === subjectId);
    if (!subject) return fail("not-in-room");
    if (next.embedderVersion !== null && (next.embedderVersion !== embedderVersion || next.embeddingDim !== embeddingDim)) {
      return fail("bad-profile"); // I9
    }
    next.embedderVersion = embedderVersion;
    next.embeddingDim = embeddingDim;
    subject.status = "profiled";
    return done(next, settleScanning(next, now));
  });
}

/**
 * `apriltag` mode: `scannerId` read `tagId` on `subjectId`'s shirt. One tag per person in the room, nobody scans
 * their own tag, re-scanning overwrites (I20). Opens the first `buying` once everyone has a TagBinding.
 */
export function scanTag(room: Room, scannerId: string, subjectId: string, tagId: number, now: number): Result {
  return withPlayer(room, scannerId, (next) => {
    if (next.state !== "scanning" || next.settings.detectionMode !== "apriltag") return fail("bad-state"); // I21
    if (subjectId === scannerId) return fail("invalid");
    const subject = active(next).find((p) => p.playerId === subjectId);
    if (!subject) return fail("not-in-room");
    if (active(next).some((p) => p.tagId === tagId && p.playerId !== subjectId)) return fail("tag-taken");
    subject.tagId = tagId;
    subject.status = "profiled";
    return done(next, settleScanning(next, now));
  });
}

/** After the roster or a profile changed during `scanning`: back to the lobby, on to round 1, or stay. */
function settleScanning(room: Room, now: number): MatchStateChanged[] {
  if (teamOf(room, "red").length === 0 || teamOf(room, "blue").length === 0) {
    resetToLobby(room);
    return [stateChange(room)];
  }
  if (active(room).every((p) => p.status === "profiled")) {
    Object.assign(room, noRounds());
    room.scanAssignments = [];
    for (const p of active(room)) Object.assign(p, freshVitals());
    startBuying(room, now);
    return [stateChange(room)];
  }
  // Someone left: rebuild the ring so nobody waits for a scanner who is gone.
  const ring = assignScans(active(room));
  if (ring.length !== room.scanAssignments.length) room.scanAssignments = ring;
  return [];
}

/** Next round: shopping first. Players eliminated in the last round come back with the starting gear (I25). */
function startBuying(room: Room, now: number): void {
  room.state = "buying";
  room.round += 1;
  room.noKillsYet = true;
  room.phaseEndsAt = now + BUY_SEC * 1000;
  for (const p of active(room)) {
    if (p.lives <= 0) Object.assign(p, startingGear());
    Object.assign(p, {
      status: "alive",
      ready: false,
      hp: MAX_HP,
      lives: room.settings.livesPerRound,
      respawnAt: null,
      protectedUntil: null,
      damageBy: {},
      chain: { kills: 0, lastAt: 0 },
    } satisfies Partial<PlayerRecord>);
    refill(p);
  }
}

/** live → round-over: score, money and loss streaks. */
export function endRound(room: Room, winner: TeamId | "draw", reason: RoundResult["reason"], now: number): void {
  room.state = "round-over";
  room.phaseEndsAt = now + ROUND_OVER_SEC * 1000;
  room.lastRound = { round: room.round, winner, reason };
  if (winner !== "draw") room.scores[winner] += 1;
  payRound(room, winner);
  for (const p of active(room)) {
    p.respawnAt = null;
    p.protectedUntil = null;
  }
}

const canFight = (room: Room, teamId: TeamId): boolean => teamOf(room, teamId).some((p) => p.lives > 0);

/** Ends a live round once a team has no lives left. Returns whether it did. */
export function settleRound(room: Room, now: number): boolean {
  if (room.state !== "live") return false;
  const [red, blue] = [canFight(room, "red"), canFight(room, "blue")];
  if (red && blue) return false;
  endRound(room, red ? "red" : blue ? "blue" : "draw", "eliminated", now);
  return true;
}

/** Time is up: more lives left wins, then more hp (I19). */
function timeWinner(room: Room): TeamId | "draw" {
  const sum = (teamId: TeamId, of: (p: PlayerRecord) => number) =>
    teamOf(room, teamId).reduce((n, p) => n + of(p), 0);
  const lead =
    sum("red", (p) => p.lives) - sum("blue", (p) => p.lives) ||
    sum("red", (p) => (p.lives > 0 ? p.hp : 0)) - sum("blue", (p) => (p.lives > 0 ? p.hp : 0));
  return lead === 0 ? "draw" : lead > 0 ? "red" : "blue";
}

/** → ended. `winner` defaults to the team with more rounds won (I19). */
export function endMatch(room: Room, winner?: TeamId): void {
  room.state = "ended";
  room.phaseEndsAt = null;
  const { red, blue } = room.scores;
  room.winner = winner ?? (red === blue ? "draw" : red > blue ? "red" : "blue");
  for (const p of active(room)) p.respawnAt = null;
}

function resetToLobby(room: Room): void {
  room.state = "lobby";
  Object.assign(room, noRounds());
  room.scanAssignments = [];
  room.embedderVersion = null;
  room.embeddingDim = null;
  room.lookAlikes = [];
  room.players = room.players.filter((p) => p.status !== "left");
  for (const p of room.players) {
    p.status = "joined";
    p.ready = false;
    p.tagId = null;
    Object.assign(p, freshVitals());
  }
  migrateHost(room);
}

/** Host sends everyone back to the lobby from `scanning`, `buying` or `ended` (a new match). */
export function returnToLobby(room: Room, playerId: string): Result {
  return withPlayer(room, playerId, (next) => {
    if (next.hostId !== playerId) return fail("not-host");
    if (next.state !== "scanning" && next.state !== "buying" && next.state !== "ended") return fail("bad-state");
    resetToLobby(next);
    return done(next, [stateChange(next)]);
  });
}

/** Time-driven transitions. Call a few times a second and after every change. */
export function tick(room: Room, now: number): Result {
  const next = clone(room);
  const events: MatchStateChanged[] = [];
  const combat: CombatEvent[] = [];
  let changed = false;

  const goneFor = (p: PlayerRecord, sec: number) =>
    !p.connected && p.disconnectedAt !== null && now - p.disconnectedAt >= sec * 1000;
  if (active(next).every((p) => goneFor(p, ABANDONED_ROOM_SEC))) {
    for (const p of next.players) p.status = "left"; // an empty room is deleted, with everything kept for it (I11, I13)
    return done(next);
  }
  // A host who is gone would leave nobody able to go back to the lobby.
  const host = next.players.find((p) => p.playerId === next.hostId);
  if (host && goneFor(host, RECONNECT_GRACE_SEC) && active(next).some((p) => p.connected)) {
    next.hostId = "";
    migrateHost(next);
    changed = true;
  }
  if (next.state === "lobby") {
    const expired = next.players.filter((p) => goneFor(p, RECONNECT_GRACE_SEC));
    if (expired.length) {
      next.players = next.players.filter((p) => !expired.includes(p));
      migrateHost(next);
      changed = true;
    }
  }
  const timeUp = next.phaseEndsAt !== null && now >= next.phaseEndsAt;
  if (next.state === "buying" && timeUp) {
    next.state = "live";
    next.phaseEndsAt = now + next.settings.roundSec * 1000;
    events.push(stateChange(next));
  } else if (next.state === "live" && timeUp) {
    endRound(next, timeWinner(next), "time", now);
    events.push(stateChange(next));
  } else if (next.state === "round-over" && timeUp) {
    const decided = Math.max(next.scores.red, next.scores.blue) >= next.settings.roundsToWin;
    if (decided || next.round >= maxRounds(next.settings)) endMatch(next);
    else startBuying(next, now);
    events.push(stateChange(next));
  }
  if (next.state === "live") {
    for (const p of active(next)) {
      if (p.status === "dead" && p.respawnAt !== null && now >= p.respawnAt) {
        p.status = "alive";
        p.hp = MAX_HP;
        p.respawnAt = null;
        p.protectedUntil = now + SPAWN_PROTECT_MS;
        refill(p);
        combat.push({ name: "Respawned", data: { playerId: p.playerId } });
      } else if (p.protectedUntil !== null && now >= p.protectedUntil) {
        p.protectedUntil = null;
        changed = true;
      }
    }
  }
  return changed || events.length || combat.length ? done(next, events, combat) : done(room);
}

export function toSnapshot(room: Room, now: number): RoomSnapshot {
  const players: PublicPlayer[] = room.players.map((p) => ({
    playerId: p.playerId,
    nickname: p.nickname,
    teamId: p.teamId,
    mask: p.mask,
    status: p.status,
    ready: p.ready,
    connected: p.connected,
    isHost: p.playerId === room.hostId,
    vitals: {
      hp: p.hp,
      lives: p.lives,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      damage: p.damage,
      respawnAt: p.respawnAt,
      protectedUntil: p.protectedUntil,
      vest: p.vest,
      helmet: p.helmet,
      primary: p.primary,
    },
    tagId: p.tagId,
  }));
  return {
    roomCode: room.roomCode,
    state: room.state,
    settings: room.settings,
    players,
    round: room.round,
    phaseEndsAt: room.phaseEndsAt,
    lastRound: room.lastRound,
    scanAssignments: room.state === "scanning" ? room.scanAssignments : [],
    lookAlikes: room.lookAlikes.filter((pair) => pair.every((id) => room.players.some((p) => p.playerId === id && p.status !== "left"))),
    scores: room.scores,
    winner: room.winner,
    serverTime: now,
  };
}
