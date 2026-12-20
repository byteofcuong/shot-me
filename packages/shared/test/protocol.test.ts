import { describe, expect, it } from "vitest";
import { DEFAULT_MATCH_SETTINGS } from "../src/constants.js";
import {
  JoinRoomSchema,
  MatchSettingsSchema,
  PROFILE_MAX_EMBEDDINGS,
  PROFILE_MIN_EMBEDDINGS,
  ProfileSubmittedSchema,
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
    expect(UpdateSettingsSchema.safeParse({ killTarget: 0 }).success).toBe(false);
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
});
