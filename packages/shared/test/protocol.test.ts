import { describe, expect, it } from "vitest";
import { DEFAULT_MATCH_SETTINGS } from "../src/constants.js";
import { JoinRoomSchema, MatchSettingsSchema, UpdateSettingsSchema } from "../src/protocol.js";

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
});
