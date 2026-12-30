/**
 * Shooting rules as pure functions (ontology I1–I4, I17–I19, I24). The fusion decision itself is in
 * @shot-me/shared (decideHit); this file decides whether a shot may be fired, what it costs and what it does.
 */
import {
  ASSIST_MIN_DAMAGE,
  DEFAULT_FUSION_PARAMS,
  ECONOMY,
  FIRE_RATE_TOLERANCE,
  IDENTIFY_RANGE_M,
  MULTI_KILL_WINDOW_MS,
  OUTFIT_FUSION_PARAMS,
  SHOT_BURST_MS,
  SHOT_MAX_SKEW_MS,
  WEAPONS,
  VEST_ABSORB,
  VISUAL_RANGE_SLACK,
  bulletDamage,
  decideHit,
  geoLikelihood,
  isOutfit,
  outfitReid,
  sustainedRateMs,
  visualRangeM,
  type AmmoState,
  type Embedding,
  type FusionCandidate,
  type FusionDecision,
  type FusionParams,
  type GeoPose,
  type HitZone,
  type Kill,
  type RejectReason,
  type ShotClaim,
  type Weapon,
  type WeaponId,
} from "@shot-me/shared";
import { pay } from "./economy.js";
import {
  active,
  ammoState,
  done,
  fail,
  settleRound,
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

/** `now` past the deadline: the round is over even if the tick that says so has not run yet. */
function live(room: Room, playerId: string, now: number): { next: Room; me: PlayerRecord } | { error: Result } {
  if (room.state !== "live" || (room.phaseEndsAt !== null && now >= room.phaseEndsAt)) return { error: fail("bad-state") };
  const next = structuredClone(room);
  const me = active(next).find((p) => p.playerId === playerId);
  if (!me) return { error: fail("not-in-room") };
  if (me.status !== "alive") return { error: fail("not-alive") };
  return { next, me };
}

export function reload(room: Room, playerId: string, weaponId: WeaponId, now: number): ShotResult {
  const r = live(room, playerId, now);
  if ("error" in r) return r.error;
  const mag = r.me.magazines[weaponId];
  if (!mag) return fail("not-owned");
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
  const r = live(room, shooterId, now);
  if ("error" in r) return r.error;
  const { next, me } = r;
  const weapon = WEAPONS[claim.weaponId];
  const mag = me.magazines[claim.weaponId];
  if (!mag) return fail("not-owned");

  if (me.recentShots.includes(claim.shotId)) return fail("duplicate-shot");
  if (Math.abs(now - claim.t) > SHOT_MAX_SKEW_MS) return fail("stale-shot");
  settleMagazine(mag, claim.weaponId, now);
  if (mag.reloadEndsAt !== null || mag.ammo <= 0) return fail("reloading");
  // Two limits (I4, I17): the shooter's own timestamps must respect the fire rate, and because those can be forged, the
  // average rate on arrival must too, with room for a short burst after a network stall.
  if (mag.lastShotAt !== null && claim.t - mag.lastShotAt < weapon.fireRateMs * FIRE_RATE_TOLERANCE)
    return fail("fire-rate");
  if (mag.paidUntil - now > SHOT_BURST_MS) return fail("fire-rate");

  // The round is spent.
  mag.ammo -= 1;
  mag.lastShotAt = claim.t;
  mag.paidUntil = Math.max(mag.paidUntil, now) + sustainedRateMs(weapon);
  if (mag.ammo === 0) mag.reloadEndsAt = now + weapon.reloadMs;
  me.recentShots = [...me.recentShots.slice(-(RECENT_SHOTS - 1)), claim.shotId];
  const ammo = ammoState(me, claim.weaponId);
  // Shooting gives up spawn protection; everyone sees the shield go.
  const wasProtected = me.protectedUntil !== null;
  me.protectedUntil = null;

  const reject = (reason: RejectReason): ShotResult => ({
    ...done(next, [], [{ name: "ShotRejected", data: { shotId: claim.shotId, reason }, to: shooterId }], !wasProtected),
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
  if (target.protectedUntil !== null && now < target.protectedUntil) return reject("protected");

  const zone = claim.hitZone ?? "torso";
  const { damage, absorbed } = damageTo(target, weapon, zone, visualRangeM(claim.bbox, claim.stature));
  const vestBroken = absorbed > 0 && absorbed === target.vest;
  const hpLoss = Math.min(target.hp, damage - absorbed);
  target.vest -= absorbed;
  target.hp -= hpLoss;
  target.damageBy[shooterId] = (target.damageBy[shooterId] ?? 0) + hpLoss + absorbed;
  me.damage += hpLoss + absorbed;
  const combat: CombatEvent[] = [
    {
      name: "Hit",
      data: {
        shotId: claim.shotId,
        shooterId,
        targetId: target.playerId,
        damage,
        absorbed,
        vestBroken,
        hitZone: zone,
        hp: target.hp,
      },
    },
  ];
  if (target.hp > 0) return { ...done(next, [], combat), ammo };

  combat.push({ name: "Kill", data: kill(next, me, target, claim.weaponId, zone, now) });
  const events = settleRound(next, now) ? [stateChange(next)] : [];
  return { ...done(next, events, combat), ammo };
}

/** Damage of one bullet: distance, zone and helmet first, then the vest takes its share of body hits (I24). */
export function damageTo(
  target: Pick<PlayerRecord, "vest" | "helmet">,
  weapon: Weapon,
  zone: HitZone,
  distanceM: number | null,
): { damage: number; absorbed: number } {
  const damage = bulletDamage(weapon, zone, target.helmet, distanceM);
  const absorbed = zone === "head" ? 0 : Math.min(target.vest, Math.round(damage * VEST_ABSORB));
  return { damage, absorbed };
}

/** Takes a life, pays the killer and the assists. Runs once per life: a dead target is no candidate (I6). */
function kill(room: Room, me: PlayerRecord, victim: PlayerRecord, weaponId: WeaponId, zone: HitZone, now: number): Kill {
  victim.status = "dead";
  victim.deaths += 1;
  victim.lives -= 1;
  victim.respawnAt = victim.lives > 0 ? now + room.settings.respawnSec * 1000 : null;
  victim.chain = { kills: 0, lastAt: 0 };

  const chained = me.chain.kills > 0 && now - me.chain.lastAt <= MULTI_KILL_WINDOW_MS;
  me.chain = { kills: chained ? me.chain.kills + 1 : 1, lastAt: now };
  me.kills += 1;
  const headshot = zone === "head";
  const reward = ECONOMY.kill + (headshot ? ECONOMY.headshotBonus : 0);
  pay(me, reward);

  const assists = active(room).filter(
    (p) => p !== me && p.teamId === me.teamId && (victim.damageBy[p.playerId] ?? 0) >= ASSIST_MIN_DAMAGE,
  );
  for (const p of assists) {
    p.assists += 1;
    pay(p, ECONOMY.assist);
  }
  victim.damageBy = {};
  const firstBlood = room.noKillsYet;
  room.noKillsYet = false;
  return {
    killerId: me.playerId,
    victimId: victim.playerId,
    weaponId,
    headshot,
    firstBlood,
    multiKill: me.chain.kills,
    eliminated: victim.lives === 0,
    reward,
    assistIds: assists.map((p) => p.playerId),
  };
}

type Decision = { kind: "hit"; targetId: string } | { kind: "reject"; reason: RejectReason };

/** A person as a phone describes them: in a ShotClaim, or in an Identify. */
type Seen = Pick<ShotClaim, "bbox" | "stature"> & { targetEmbedding: Embedding };

/**
 * `Identify`: who `shooterId` has in front of the camera, without a shot. An enemy the fusion would hit by looks, or
 * the teammate it would refuse to; null when it cannot tell, in `apriltag` mode, and outside a live round.
 */
export function identify(room: Room, shooterId: string, seen: Seen, ctx: ShotContext, now: number): string | null {
  if (room.state !== "live" || room.settings.detectionMode !== "fusion") return null;
  if (room.phaseEndsAt !== null && now >= room.phaseEndsAt) return null;
  const me = active(room).find((p) => p.playerId === shooterId);
  if (!me || me.status !== "alive") return null;
  // By looks alone. With positions in it, a forged compass swept around would find out where an enemy stands, at no
  // cost; a shot that does the same costs a round and is held to the fire rate.
  const d = judge(room, me, seen, null, { ...ctx, poses: new Map() }, IDENTIFY_RANGE_M, now);
  if (d.kind === "hit") return d.targetId;
  return d.reason === "friendly" ? (d.scores[0]?.playerId ?? null) : null;
}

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
  // No body part means the bullet passed beside the person: an appearance alone is not a hit.
  if (claim.targetEmbedding === null || claim.hitZone === null) return { kind: "reject", reason: "no-target" };
  return judge(room, me, { ...claim, targetEmbedding: claim.targetEmbedding }, shooterPose, ctx, maxRangeM, now);
}

function judge(
  room: Room,
  me: PlayerRecord,
  claim: Seen,
  shooterPose: GeoPose | null,
  ctx: ShotContext,
  maxRangeM: number,
  now: number,
): FusionDecision {
  if (room.embeddingDim !== null && claim.targetEmbedding.length !== room.embeddingDim)
    return { kind: "reject", reason: "low-confidence", scores: [] };
  // The only range check left when GPS is unusable.
  const seenAtM = visualRangeM(claim.bbox, claim.stature);
  if (seenAtM !== null && seenAtM > maxRangeM * VISUAL_RANGE_SLACK) return { kind: "reject", reason: "out-of-view", scores: [] };
  const candidates: FusionCandidate[] = active(room)
    .filter((p) => p.playerId !== me.playerId && p.status === "alive" && ctx.profiles.has(p.playerId))
    .map((p) => ({
      playerId: p.playerId,
      isEnemy: p.teamId !== me.teamId,
      profile: ctx.profiles.get(p.playerId)!,
      geoPose: ctx.poses.get(p.playerId) ?? null,
    }));
  // Outfits are compared part by part; anything older as one vector.
  const outfit = isOutfit(room.embedderVersion, room.embeddingDim);
  return decideHit({
    shot: claim.targetEmbedding,
    shooterPose,
    candidates,
    maxRangeM,
    now,
    visualRangeM: seenAtM,
    alike: outfit ? outfitReid : undefined,
    params: outfit ? { ...OUTFIT_FUSION_PARAMS, ...ctx.params } : ctx.params,
  });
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
