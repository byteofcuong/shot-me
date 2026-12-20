/**
 * Socket.IO protocol: message names and zod schemas. Names follow docs/ontology.md (section 4).
 * Every client → server message is validated with these schemas before the server acts on it.
 */
import { z } from "zod";
import { MAX_PLAYERS_PER_TEAM, type MatchSettings } from "./constants.js";

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I/O: easy to read aloud
export const ROOM_CODE_LENGTH = 4;
export const MAX_PLAYERS_PER_ROOM = MAX_PLAYERS_PER_TEAM * 2;
export const NICKNAME_MAX = 16;
/** Seconds a disconnected player keeps their seat in the lobby. During a match the seat is kept. */
export const RECONNECT_GRACE_SEC = 30;
export const COUNTDOWN_SEC = 5;
/** AppearanceProfile size bounds (ontology I15). The scanner collects PROFILE_TARGET_EMBEDDINGS. */
export const PROFILE_MIN_EMBEDDINGS = 8;
export const PROFILE_TARGET_EMBEDDINGS = 16;
export const PROFILE_MAX_EMBEDDINGS = 24;
export const EMBEDDING_MIN_DIM = 8;
export const EMBEDDING_MAX_DIM = 2048;

export const TeamIdSchema = z.enum(["red", "blue"]);
export const MatchStateSchema = z.enum(["lobby", "scanning", "countdown", "live", "ended"]);
export type MatchState = z.infer<typeof MatchStateSchema>;
export const PlayerStatusSchema = z.enum(["joined", "profiled", "alive", "dead", "left"]);
export type PlayerStatus = z.infer<typeof PlayerStatusSchema>;

export const RoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .length(ROOM_CODE_LENGTH)
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]+$`));

export const NicknameSchema = z
  .string()
  .trim()
  .min(1)
  .max(NICKNAME_MAX)
  .regex(/^[^<>]+$/);

export const MatchSettingsSchema = z.object({
  killTarget: z.number().int().min(1).max(100),
  durationSec: z.number().int().min(60).max(30 * 60),
  respawnSec: z.number().int().min(3).max(30),
  detectionMode: z.enum(["fusion", "apriltag"]),
}) satisfies z.ZodType<MatchSettings>;

// ---- client → server commands -------------------------------------------------------------------------

export const CreateRoomSchema = z.object({ nickname: NicknameSchema });
export const JoinRoomSchema = z.object({ roomCode: RoomCodeSchema, nickname: NicknameSchema });
export const ResumeSessionSchema = z.object({ roomCode: RoomCodeSchema, playerToken: z.string().min(16).max(64) });
export const SetTeamSchema = z.object({ teamId: TeamIdSchema });
export const SetReadySchema = z.object({ ready: z.boolean() });
export const UpdateSettingsSchema = MatchSettingsSchema.partial();
export const EmptySchema = z.object({}).strict();
export const PlayerIdSchema = z.string().min(1).max(64);
/**
 * The sender is the scanner; `subjectId` is the person scanned. Only numbers leave the phone, never pixels
 * (ontology I5). Dimension and version checks happen in the server rules, which answer `bad-profile`.
 */
export const ProfileSubmittedSchema = z.object({
  subjectId: PlayerIdSchema,
  embedderVersion: z.string().min(1).max(120),
  embeddings: z
    .array(z.array(z.number()).min(EMBEDDING_MIN_DIM).max(EMBEDDING_MAX_DIM))
    .min(PROFILE_MIN_EMBEDDINGS)
    .max(PROFILE_MAX_EMBEDDINGS),
});

export type CreateRoom = z.infer<typeof CreateRoomSchema>;
export type JoinRoom = z.infer<typeof JoinRoomSchema>;
export type ResumeSession = z.infer<typeof ResumeSessionSchema>;
export type SetTeam = z.infer<typeof SetTeamSchema>;
export type SetReady = z.infer<typeof SetReadySchema>;
export type UpdateSettings = z.infer<typeof UpdateSettingsSchema>;
export type ProfileSubmitted = z.infer<typeof ProfileSubmittedSchema>;

// ---- server → client ----------------------------------------------------------------------------------

/** Public view of a player. Never contains the token or the AppearanceProfile (ontology I8). */
export interface PublicPlayer {
  playerId: string;
  nickname: string;
  teamId: z.infer<typeof TeamIdSchema>;
  status: PlayerStatus;
  ready: boolean;
  connected: boolean;
  isHost: boolean;
}

/** Who should scan whom during `scanning`. A suggestion: anyone may scan anyone else (ontology I14). */
export interface ScanAssignment {
  scannerId: string;
  subjectId: string;
}

export interface RoomSnapshot {
  roomCode: string;
  state: MatchState;
  settings: MatchSettings;
  players: PublicPlayer[];
  /** ms since epoch, server clock. */
  countdownEndsAt: number | null;
  endsAt: number | null;
  /** Empty outside `scanning`. */
  scanAssignments: ScanAssignment[];
  serverTime: number;
}

export interface MatchStateChanged {
  state: MatchState;
  countdownEndsAt: number | null;
  endsAt: number | null;
}

/** Ack payload of CreateRoom / JoinRoom / ResumeSession. */
export interface RoomJoined {
  roomCode: string;
  playerId: string;
  playerToken: string;
}

export const ERROR_CODES = [
  "invalid",
  "room-not-found",
  "room-full",
  "team-full",
  "not-in-room",
  "not-host",
  "bad-state",
  "not-ready",
  "teams-unbalanced",
  "bad-token",
  "bad-profile",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: ErrorCode };

export interface ClientToServerEvents {
  CreateRoom: (msg: CreateRoom, ack: (res: Ack<RoomJoined>) => void) => void;
  JoinRoom: (msg: JoinRoom, ack: (res: Ack<RoomJoined>) => void) => void;
  ResumeSession: (msg: ResumeSession, ack: (res: Ack<RoomJoined>) => void) => void;
  LeaveRoom: (msg: Record<string, never>, ack: (res: Ack) => void) => void;
  SetTeam: (msg: SetTeam, ack: (res: Ack) => void) => void;
  SetReady: (msg: SetReady, ack: (res: Ack) => void) => void;
  UpdateSettings: (msg: UpdateSettings, ack: (res: Ack) => void) => void;
  StartMatch: (msg: Record<string, never>, ack: (res: Ack) => void) => void;
  ProfileSubmitted: (msg: ProfileSubmitted, ack: (res: Ack) => void) => void;
  ReturnToLobby: (msg: Record<string, never>, ack: (res: Ack) => void) => void;
}

export interface ServerToClientEvents {
  RoomSnapshot: (snap: RoomSnapshot) => void;
  MatchStateChanged: (msg: MatchStateChanged) => void;
}
