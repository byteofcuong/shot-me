/**
 * Shooting rules as pure functions (ontology I1–I4, I17–I19). The fusion decision itself is in
 * @shot-me/shared (decideHit); this file decides whether a shot may be fired, what it costs and what it does.
 */
import {
  DEFAULT_FUSION_PARAMS,
  FIRE_RATE_TOLERANCE,
  SHOT_MAX_SKEW_MS,
  WEAPONS,
  ZONE_MULTIPLIER,
  decideHit,
  geoLikelihood,
  type AmmoState,
  type Embedding,
  type FusionCandidate,
  type FusionParams,
  type GeoPose,
  type RejectReason,
  type ShotClaim,
  type WeaponId,
} from "@shot-me/shared";
import {
  active,
  done,
  endMatch,
  fail,
  stateChange,
  type CombatEvent,
  type Magazine,
  type PlayerRecord,
  type Result,
  type Room,
} from "./engine.js";

/** Shot ids remembered per player to refuse replays. */
const RECENT_SHOTS = 64;

export interface ShotContext {
  /** AppearanceProfiles by playerId (server-only store). */
  profiles: ReadonlyMap<string, readonly Embedding[]>;
  /** Latest GeoPose by playerId, already stamped with server time (I16). */
  poses: ReadonlyMap<string, GeoPose>;
  params?: Partial<FusionParams>;
}

export type ShotResult = Result & { ammo?: AmmoState };

/** Finishes a reload whose time has come. Mutates. */
function settleMagazine(mag: Magazine, weaponId: WeaponId, now: number): void {
  if (mag.reloadEndsAt !== null && now >= mag.reloadEndsAt) {
    mag.ammo = WEAPONS[weaponId].magazine;
    mag.reloadEndsAt = null;
  }
}

export const ammoState = (p: PlayerRecord, weaponId: WeaponId): AmmoState => ({
  weaponId,
  ammo: p.magazines[weaponId].ammo,
  reloadEndsAt: p.magazines[weaponId].reloadEndsAt,
});

function live(room: Room, playerId: string): { next: Room; me: PlayerRecord } | { error: Result } {
  if (room.state !== "live") return { error: fail("bad-state") };
  const next = structuredClone(room);
  const me = active(next).find((p) => p.playerId === playerId);
  if (!me) return { error: fail("not-in-room") };
  if (me.status !== "alive") return { error: fail("not-alive") };
  return { next, me };
}

export function reload(room: Room, playerId: string, weaponId: WeaponId, now: number): ShotResult {
  const r = live(room, playerId);
  if ("error" in r) return r.error;
  const mag = r.me.magazines[weaponId];
  settleMagazine(mag, weaponId, now);
  if (mag.reloadEndsAt === null && mag.ammo < WEAPONS[weaponId].magazine) {
    mag.reloadEndsAt = now + WEAPONS[weaponId].reloadMs;
  }
  return { ...done(r.next, [], [], true), ammo: ammoState(r.me, weaponId) };
}

/**
 * Validates and resolves one ShotClaim. A valid claim always costs one round, hit or miss.
 * Misses are `quiet` (nothing public changed); hits and kills broadcast.
 */
export function fireShot(
  room: Room,
  shooterId: string,
  claim: ShotClaim,
  ctx: ShotContext,
  now: number,
): ShotResult {
  const r = live(room, shooterId);
  if ("error" in r) return r.error;
  const { next, me } = r;
  const weapon = WEAPONS[claim.weaponId];
  const mag = me.magazines[claim.weaponId];

  if (me.recentShots.includes(claim.shotId)) return fail("duplicate-shot");
  if (Math.abs(now - claim.t) > SHOT_MAX_SKEW_MS) return fail("stale-shot");
  settleMagazine(mag, claim.weaponId, now);
  if (mag.reloadEndsAt !== null || mag.ammo <= 0) return fail("reloading");
  if (mag.lastShotAt !== null && now - mag.lastShotAt < weapon.fireRateMs * FIRE_RATE_TOLERANCE)
    return fail("fire-rate");

  // The round is spent.
  mag.ammo -= 1;
  mag.lastShotAt = now;
  if (mag.ammo === 0) mag.reloadEndsAt = now + weapon.reloadMs;
  me.recentShots = [...me.recentShots.slice(-(RECENT_SHOTS - 1)), claim.shotId];
  const ammo = ammoState(me, claim.weaponId);

  const reject = (reason: RejectReason): ShotResult => ({
    ...rejected(next, claim.shotId, reason, shooterId),
    ammo,
  });
  // The shooter's own pose rides with the shot; restamp it with server time (I16).
  const shooterPose = claim.geoPose ? { ...claim.geoPose, t: now } : (ctx.poses.get(shooterId) ?? null);
  const decision =
    next.settings.detectionMode === "apriltag"
      ? decideTag(next, me, claim, shooterPose, ctx, weapon.maxRangeM, now)
      : decideAppearance(next, me, claim, shooterPose, ctx, weapon.maxRangeM, now);
  if (decision.kind === "reject") return reject(decision.reason);

  const target = next.players.find((p) => p.playerId === decision.targetId)!;
  const zone = claim.hitZone ?? "torso";
  const damage = Math.round(weapon.damage * ZONE_MULTIPLIER[zone]);
  target.hp = Math.max(0, target.hp - damage);
  const combat: CombatEvent[] = [
    {
      name: "Hit",
      data: {
        shotId: claim.shotId,
        shooterId,
        targetId: target.playerId,
        damage,
        hitZone: zone,
        hp: target.hp,
      },
    },
  ];
  if (target.hp > 0) return { ...done(next, [], combat), ammo };

  // Kill (I6: exactly once, because a dead target is no longer a candidate).
  target.status = "dead";
  target.deaths += 1;
  target.respawnAt = now + next.settings.respawnSec * 1000;
  me.kills += 1;
  next.scores[me.teamId] += 1;
  combat.push({
    name: "Kill",
    data: { killerId: shooterId, victimId: target.playerId, weaponId: claim.weaponId },
  });
  if (next.scores[me.teamId] >= next.settings.killTarget) {
    endMatch(next, me.teamId);
    return { ...done(next, [stateChange(next)], combat), ammo };
  }
  return { ...done(next, [], combat), ammo };
}

type Decision = { kind: "hit"; targetId: string } | { kind: "reject"; reason: RejectReason };

/** `fusion` mode: re-ID against AppearanceProfiles + geo gate (shared decideHit, ADR 0003). */
function decideAppearance(
  room: Room,
  me: PlayerRecord,
  claim: ShotClaim,
  shooterPose: GeoPose | null,
  ctx: ShotContext,
  maxRangeM: number,
  now: number,
): Decision {
  if (claim.targetEmbedding === null) return { kind: "reject", reason: "no-target" };
  if (room.embeddingDim !== null && claim.targetEmbedding.length !== room.embeddingDim)
    return { kind: "reject", reason: "low-confidence" };
  const candidates: FusionCandidate[] = active(room)
    .filter((p) => p.playerId !== me.playerId && p.status === "alive" && ctx.profiles.has(p.playerId))
    .map((p) => ({
      playerId: p.playerId,
      isEnemy: p.teamId !== me.teamId,
      profile: ctx.profiles.get(p.playerId)!,
      geoPose: ctx.poses.get(p.playerId) ?? null,
    }));
  return decideHit({ shot: claim.targetEmbedding, shooterPose, candidates, maxRangeM, now, params: ctx.params });
}

/**
 * `apriltag` mode (I21): the tag names the target exactly; the geo gate and the team rule still apply, in the same
 * order as fusion (out-of-view before friendly).
 */
function decideTag(
  room: Room,
  me: PlayerRecord,
  claim: ShotClaim,
  shooterPose: GeoPose | null,
  ctx: ShotContext,
  maxRangeM: number,
  now: number,
): Decision {
  if (claim.tagId === null) return { kind: "reject", reason: "no-target" };
  const target = active(room).find((p) => p.tagId === claim.tagId && p.playerId !== me.playerId);
  if (!target || target.status !== "alive") return { kind: "reject", reason: "no-candidates" };
  const params = { ...DEFAULT_FUSION_PARAMS, ...ctx.params };
  const geo = geoLikelihood(shooterPose, ctx.poses.get(target.playerId) ?? null, maxRangeM, now, params);
  if (geo === 0) return { kind: "reject", reason: "out-of-view" };
  if (target.teamId === me.teamId) return { kind: "reject", reason: "friendly" };
  return { kind: "hit", targetId: target.playerId };
}

function rejected(room: Room, shotId: string, reason: RejectReason, to: string): Result {
  return done(room, [], [{ name: "ShotRejected", data: { shotId, reason }, to }], true);
}
