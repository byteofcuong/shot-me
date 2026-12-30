/**
 * Socket.IO protocol: message names and zod schemas. Names follow docs/ontology.md (section 4).
 * Every client → server message is validated with these schemas before the server acts on it.
 */
import { z } from "zod";
import {
  MAX_PLAYERS_PER_TEAM,
  SHOP_ITEM_IDS,
  WEAPON_IDS,
  type MatchSettings,
  type ShopItemId,
  type WeaponId,
} from "./constants.js";
import type { RejectReason } from "./fusion.js";
import type { Embedding, GeoPose, HitZone, TeamId } from "./types.js";
import { unpackEmbedding } from "./vector.js";

export const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I/O: easy to read aloud
export const ROOM_CODE_LENGTH = 4;
export const MAX_PLAYERS_PER_ROOM = MAX_PLAYERS_PER_TEAM * 2;
export const NICKNAME_MAX = 16;
/** Seconds a disconnected player keeps their seat in the lobby. During a match only the host role moves on. */
export const RECONNECT_GRACE_SEC = 30;
/** A room whose players have all been disconnected for this long is deleted, whatever its state. */
export const ABANDONED_ROOM_SEC = 180;
/** Shopping time before every round. Everyone `ready` cuts it down to COUNTDOWN_SEC. */
export const BUY_SEC = 30;
/** The last seconds of `buying`, shown as a big countdown. */
export const COUNTDOWN_SEC = 5;
/** How long the round result stays up before the next `buying` (or `ended`). */
export const ROUND_OVER_SEC = 6;
/** AppearanceProfile size bounds (ontology I15). The scanner collects PROFILE_TARGET_EMBEDDINGS samples. */
export const PROFILE_MIN_EMBEDDINGS = 8;
export const PROFILE_TARGET_EMBEDDINGS = 20;
/** Every sample comes in three lights (as seen, shade, low sun). */
export const PROFILE_MAX_EMBEDDINGS = 72;
export const EMBEDDING_MIN_DIM = 8;
export const EMBEDDING_MAX_DIM = 2048;
/** A ShotClaim whose `t` is further than this from server time is refused (ontology I17). */
export const SHOT_MAX_SKEW_MS = 2500;
/** Shots of one weapon must be fired (by their `t`) at least this share of its fire interval apart. */
export const FIRE_RATE_TOLERANCE = 0.75;
/**
 * Mobile networks deliver shots in bunches: a weapon may be this far ahead of its fire rate on arrival. At least one
 * interval of the slowest gun, or its second shot after a network stall would be refused.
 */
export const SHOT_BURST_MS = 1500;
/** GeoPoseUpdate faster than this is ignored. */
export const GEO_UPDATE_MIN_INTERVAL_MS = 400;
/** AprilTag family printed for `apriltag` mode, and its id range (587 codes in 36h11). */
export const TAG_FAMILY = "APRILTAG_36h11";
export const TAG_ID_MAX = 586;

export const TeamIdSchema = z.enum(["red", "blue"]);
export const WeaponIdSchema = z.enum(WEAPON_IDS as [WeaponId, ...WeaponId[]]);
export const ShopItemIdSchema = z.enum(SHOP_ITEM_IDS as unknown as [ShopItemId, ...ShopItemId[]]);
export const HitZoneSchema = z.enum(["head", "torso", "limb"]) satisfies z.ZodType<HitZone>;
export const MatchStateSchema = z.enum(["lobby", "scanning", "buying", "live", "round-over", "ended"]);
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
  roundsToWin: z.number().int().min(1).max(7),
  livesPerRound: z.number().int().min(1).max(5),
  roundSec: z.number().int().min(60).max(10 * 60),
  respawnSec: z.number().int().min(3).max(30),
  detectionMode: z.enum(["fusion", "apriltag"]),
}) satisfies z.ZodType<MatchSettings>;

/** What a player looks like for the match. No two players of a team wear the same one (ontology I32). */
export const MASKS = ["cone", "plain", "slit", "lens"] as const;
export const MaskSchema = z.enum(MASKS);
export type Mask = z.infer<typeof MaskSchema>;

// ---- client → server commands -------------------------------------------------------------------------

export const CreateRoomSchema = z.object({ nickname: NicknameSchema, mask: MaskSchema.optional() });
export const JoinRoomSchema = z.object({
  roomCode: RoomCodeSchema,
  nickname: NicknameSchema,
  mask: MaskSchema.optional(),
});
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

export const TagIdSchema = z.number().int().min(0).max(TAG_ID_MAX);

/** `apriltag` mode: the sender read `tagId` on `subjectId`'s shirt (ontology TagBinding, I20). */
export const TagScannedSchema = z.object({ subjectId: PlayerIdSchema, tagId: TagIdSchema });

export type CreateRoom = z.infer<typeof CreateRoomSchema>;
export type JoinRoom = z.infer<typeof JoinRoomSchema>;
export type ResumeSession = z.infer<typeof ResumeSessionSchema>;
export type SetTeam = z.infer<typeof SetTeamSchema>;
export type SetReady = z.infer<typeof SetReadySchema>;
export type UpdateSettings = z.infer<typeof UpdateSettingsSchema>;
export type ProfileSubmitted = z.infer<typeof ProfileSubmittedSchema>;
export type TagScanned = z.infer<typeof TagScannedSchema>;

export const GeoPoseSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(100_000),
  headingDeg: z.number().min(0).max(360).nullable(),
  headingAccuracyDeg: z.number().min(0).max(180).nullable(),
  t: z.number(),
}) satisfies z.ZodType<GeoPose>;
export const GeoPoseUpdateSchema = GeoPoseSchema;

const Unit = z.number().min(0).max(1);
export const BBoxSchema = z.object({ x: Unit, y: Unit, w: Unit, h: Unit });

/** `packEmbedding` text. Number lists are still read: a phone with the previous version of the app sends those. */
const ShotEmbeddingSchema = z.union([
  z.array(z.number()).min(EMBEDDING_MIN_DIM).max(EMBEDDING_MAX_DIM),
  z
    .string()
    .max(Math.ceil(EMBEDDING_MAX_DIM / 3) * 4)
    .transform((s, ctx): Embedding => {
      const v = unpackEmbedding(s);
      if (v && v.length >= EMBEDDING_MIN_DIM && v.length <= EMBEDDING_MAX_DIM) return v;
      ctx.addIssue({ code: "custom", message: "not a packed embedding" });
      return z.NEVER;
    }),
]);

/**
 * One trigger pull. `targetEmbedding`, `bbox`, `stature` and `hitZone` describe the person in the crosshair and are all
 * null when there was nobody: the shot still costs ammo. `t` is the shooter's estimate of server time.
 * In `apriltag` mode `tagId` names the tag in the crosshair and replaces re-ID (ontology I21).
 */
export const ShotClaimSchema = z.object({
  shotId: z.string().min(8).max(40),
  weaponId: WeaponIdSchema,
  t: z.number(),
  targetEmbedding: ShotEmbeddingSchema.nullable(),
  bbox: BBoxSchema.nullable(),
  /** How tall the target would stand in the frame, in frame heights (`visualRangeM`). Null when the phone cannot tell. */
  stature: z.number().min(0.02).max(4).nullable().default(null),
  hitZone: HitZoneSchema.nullable(),
  geoPose: GeoPoseSchema.nullable(),
  tagId: TagIdSchema.nullable().default(null),
});
export type ShotClaim = z.infer<typeof ShotClaimSchema>;
/** As the phone sends it, before validation. */
export type ShotClaimInput = z.input<typeof ShotClaimSchema>;

/**
 * "Who is that?" The person near the crosshair, described as in a ShotClaim, without firing: the phone can then show a
 * name over them, and tell a teammate from an enemy before the trigger is pulled. Costs nothing and changes nothing.
 * It carries no position and the answer uses none: asking must not tell where anybody is (I34).
 */
export const IdentifySchema = z.object({
  targetEmbedding: ShotEmbeddingSchema,
  bbox: BBoxSchema.nullable(),
  stature: z.number().min(0.02).max(4).nullable().default(null),
});
export type Identify = z.infer<typeof IdentifySchema>;
export type IdentifyInput = z.input<typeof IdentifySchema>;
/** Answers come no faster than this per player; a question asked sooner gets `too-fast`. */
export const IDENTIFY_MIN_INTERVAL_MS = 300;
/** People are named this far away, whatever the gun in hand reaches. */
export const IDENTIFY_RANGE_M = 45;

export const ReloadSchema = z.object({ weaponId: WeaponIdSchema });
export type Reload = z.infer<typeof ReloadSchema>;

/** Only during `buying`. */
export const BuyItemSchema = z.object({ itemId: ShopItemIdSchema });
export type BuyItem = z.infer<typeof BuyItemSchema>;

// ---- server → client ----------------------------------------------------------------------------------

/** Public part of a player's state during a match. */
export interface PlayerVitals {
  hp: number;
  /** Lives left this round, the current one included. `dead` with 0 lives = out until the next round. */
  lives: number;
  kills: number;
  deaths: number;
  assists: number;
  /** Damage dealt in the match, vest included. */
  damage: number;
  /** Server time of the respawn while `dead` with lives left, else null. */
  respawnAt: number | null;
  /** Server time until which the player cannot be hit after a respawn, else null. */
  protectedUntil: number | null;
  /** Visible equipment. */
  vest: number;
  helmet: boolean;
  primary: WeaponId | null;
}

/** Worn protection. `vest` points are used up by damage (ontology I24). */
export interface Armor {
  vest: number;
  helmet: boolean;
}

/** What a player owns. Sent only to that player: money and ammo are nobody else's business. */
export interface Loadout {
  money: number;
  primary: WeaponId | null;
  sidearm: WeaponId;
  armor: Armor;
  medkits: number;
  /** One entry per carried weapon. */
  ammo: AmmoState[];
}

/** Outcome of the last finished round. */
export interface RoundResult {
  round: number;
  winner: TeamId | "draw";
  reason: "eliminated" | "time";
}

/** One weapon's magazine, sent only to its owner (ack of ShotClaim / Reload). */
export interface AmmoState {
  weaponId: WeaponId;
  ammo: number;
  /** Server time when the running reload finishes, else null. */
  reloadEndsAt: number | null;
}

/** Public view of a player. Never contains the token, the AppearanceProfile (ontology I8) or ammo. */
export interface PublicPlayer {
  playerId: string;
  nickname: string;
  teamId: z.infer<typeof TeamIdSchema>;
  mask: Mask;
  status: PlayerStatus;
  ready: boolean;
  connected: boolean;
  isHost: boolean;
  vitals: PlayerVitals;
  /** `apriltag` mode: the tag this player wears (TagBinding), once scanned. */
  tagId: number | null;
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
  /** 1-based; 0 before the first round. */
  round: number;
  /** When the running timed state (`buying`, `live`, `round-over`) ends: ms since epoch, server clock. */
  phaseEndsAt: number | null;
  lastRound: RoundResult | null;
  /** Empty outside `scanning`. */
  scanAssignments: ScanAssignment[];
  /** Pairs of playerIds the game will mix up because they are dressed alike (LookAlike). Empty in the lobby. */
  lookAlikes: [string, string][];
  /** Rounds won per team in the current match. */
  scores: Record<TeamId, number>;
  /** Set when the match is `ended`. */
  winner: TeamId | "draw" | null;
  serverTime: number;
}

export interface Hit {
  shotId: string;
  shooterId: string;
  targetId: string;
  /** Damage of the bullet. A killing shot may carry more than the target had left; `PlayerVitals.damage` counts only what was lost. */
  damage: number;
  /** The part of `damage` the vest took. */
  absorbed: number;
  vestBroken: boolean;
  hitZone: HitZone;
  /** Target's hp after the hit. */
  hp: number;
}

export interface Kill {
  killerId: string;
  victimId: string;
  weaponId: WeaponId;
  headshot: boolean;
  /** First kill of the round. */
  firstBlood: boolean;
  /** Kills chained within MULTI_KILL_WINDOW_MS, this one included. */
  multiKill: number;
  /** The victim has no lives left this round. */
  eliminated: boolean;
  /** Money the killer earned. */
  reward: number;
  assistIds: string[];
}

export interface Respawned {
  playerId: string;
}

export interface ShotRejected {
  shotId: string;
  reason: RejectReason;
}

export interface MatchStateChanged {
  state: MatchState;
  round: number;
  phaseEndsAt: number | null;
}

/** Ack payload of CreateRoom / JoinRoom / ResumeSession. */
export interface RoomJoined {
  roomCode: string;
  playerId: string;
  playerToken: string;
}

export const ERROR_CODES = [
  "invalid",
  "too-fast",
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
  "not-alive",
  "duplicate-shot",
  "stale-shot",
  "fire-rate",
  "reloading",
  "tag-taken",
  "not-owned",
  "already-owned",
  "not-enough-money",
  "no-effect",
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
  TagScanned: (msg: TagScanned, ack: (res: Ack) => void) => void;
  ReturnToLobby: (msg: Record<string, never>, ack: (res: Ack) => void) => void;
  GeoPoseUpdate: (msg: GeoPose, ack?: (res: Ack) => void) => void;
  ShotClaim: (msg: ShotClaimInput, ack: (res: Ack<{ ammo: AmmoState }>) => void) => void;
  Reload: (msg: Reload, ack: (res: Ack<{ ammo: AmmoState }>) => void) => void;
  /** `playerId` null: nobody the server knows, or it cannot tell who. */
  Identify: (msg: IdentifyInput, ack: (res: Ack<{ playerId: string | null }>) => void) => void;
  BuyItem: (msg: BuyItem, ack: (res: Ack) => void) => void;
  UseMedkit: (msg: Record<string, never>, ack: (res: Ack) => void) => void;
  /**
   * Carries nothing and is ignored. Sent just after a lone shot: when the packet of the shot is lost, TCP notices only
   * once a later one arrives, and would otherwise sit still for 200 ms or more (ADR 0010).
   */
  Nudge: () => void;
}

export interface ServerToClientEvents {
  RoomSnapshot: (snap: RoomSnapshot) => void;
  MatchStateChanged: (msg: MatchStateChanged) => void;
  Hit: (msg: Hit) => void;
  Kill: (msg: Kill) => void;
  Respawned: (msg: Respawned) => void;
  ShotRejected: (msg: ShotRejected) => void;
  /** To its owner only, whenever something other than spent ammo changed. */
  LoadoutChanged: (msg: Loadout) => void;
}
