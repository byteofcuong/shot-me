import { describe, expect, it } from "vitest";
import { DEFAULT_MATCH_SETTINGS } from "../src/constants.js";
import {
  JoinRoomSchema,
  MatchSettingsSchema,
  PROFILE_MAX_EMBEDDINGS,
  PROFILE_MIN_EMBEDDINGS,
  ProfileSubmittedSchema,
  ShotClaimSchema,
  TAG_ID_MAX,
  TagScannedSchema,
  UpdateSettingsSchema,
} from "../src/protocol.js";

describe("protocol schemas", () => {
  it("normalises room codes and nicknames", () => {
    expect(JoinRoomSchema.parse({ roomCode: " abcd ", nickname: "  An " })).toEqual({ roomCode: "ABCD", nickname: "An" });
  });
  it("rejects ambiguous letters, bad lengths and markup", () => {
    expect(JoinRoomSchema.safeParse({ roomCode: "ABIO", nickname: "An" }).success).toBe(false);
    expect(JoinRoomSchema.safeParse({ roomCode: "ABC", nickname: "An" }).success).toBe(false);
    expect(JoinRoomSchema.safeParse({ roomCode: "ABCD", nickname: "<b>x</b>" }).success).toBe(false);
    expect(JoinRoomSchema.safeParse({ roomCode: "ABCD", nickname: "x".repeat(17) }).success).toBe(false);
  });
  it("accepts the default settings and bounds edits", () => {
    expect(MatchSettingsSchema.parse(DEFAULT_MATCH_SETTINGS)).toEqual(DEFAULT_MATCH_SETTINGS);
    expect(UpdateSettingsSchema.safeParse({ roundsToWin: 0 }).success).toBe(false);
    expect(UpdateSettingsSchema.safeParse({ respawnSec: 10 }).success).toBe(true);
  });
  it("bounds profile submissions by count and size, and rejects non-numbers", () => {
    const vec = Array.from({ length: 32 }, (_, i) => i / 32);
    const ok = (n: number) => ({ subjectId: "abc", embedderVersion: "v1", embeddings: Array.from({ length: n }, () => vec) });
    expect(ProfileSubmittedSchema.safeParse(ok(PROFILE_MIN_EMBEDDINGS)).success).toBe(true);
    expect(ProfileSubmittedSchema.safeParse(ok(PROFILE_MIN_EMBEDDINGS - 1)).success).toBe(false);
    expect(ProfileSubmittedSchema.safeParse(ok(PROFILE_MAX_EMBEDDINGS + 1)).success).toBe(false);
    const bad = ok(PROFILE_MIN_EMBEDDINGS);
    bad.embeddings[0] = [...vec.slice(1), "x" as unknown as number];
    expect(ProfileSubmittedSchema.safeParse(bad).success).toBe(false);
    const huge = ok(PROFILE_MIN_EMBEDDINGS);
    huge.embeddings[0] = new Array(5000).fill(0.1);
    expect(ProfileSubmittedSchema.safeParse(huge).success).toBe(false);
  });
  it("accepts a miss (no target) and a full shot claim, and bounds coordinates", () => {
    const base = { shotId: "shot-0001", weaponId: "rifle", t: 1, targetEmbedding: null, bbox: null, hitZone: null, geoPose: null };
    expect(ShotClaimSchema.safeParse(base).success).toBe(true);
    const full = {
      ...base,
      targetEmbedding: new Array(64).fill(0.1),
      bbox: { x: 0.4, y: 0.1, w: 0.2, h: 0.8 },
      hitZone: "head",
      geoPose: { lat: 10.77, lng: 106.7, accuracyM: 6, headingDeg: 12, headingAccuracyDeg: null, t: 1 },
    };
    expect(ShotClaimSchema.safeParse(full).success).toBe(true);
    expect(ShotClaimSchema.safeParse({ ...full, bbox: { x: 2, y: 0, w: 0, h: 0 } }).success).toBe(false);
    expect(ShotClaimSchema.safeParse({ ...full, weaponId: "bazooka" }).success).toBe(false);
    expect(ShotClaimSchema.safeParse({ ...full, geoPose: { ...full.geoPose, lat: 91 } }).success).toBe(false);
  });

  it("defaults ShotClaim.tagId to null and bounds it to the tag family", () => {
    const base = { shotId: "abcdefgh1", weaponId: "rifle", t: 1, targetEmbedding: null, bbox: null, hitZone: null, geoPose: null };
    expect(ShotClaimSchema.parse(base).tagId).toBeNull();
    expect(ShotClaimSchema.parse({ ...base, tagId: 12 }).tagId).toBe(12);
    expect(ShotClaimSchema.safeParse({ ...base, tagId: TAG_ID_MAX + 1 }).success).toBe(false);
    expect(ShotClaimSchema.safeParse({ ...base, tagId: 1.5 }).success).toBe(false);
  });

  it("validates TagScanned", () => {
    expect(TagScannedSchema.safeParse({ subjectId: "abcdefgh", tagId: 0 }).success).toBe(true);
    expect(TagScannedSchema.safeParse({ subjectId: "abcdefgh", tagId: -1 }).success).toBe(false);
  });
});
