import type { PublicPlayer } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { MASKS, maskOf } from "../src/ui/masks.js";

const player = (playerId: string, teamId: "red" | "blue") => ({ playerId, teamId }) as PublicPlayer;

describe("maskOf", () => {
  const room = [player("a", "red"), player("b", "blue"), player("c", "red"), player("d", "red"), player("e", "blue"), player("f", "red")];

  it("gives everyone in a full team a different mask", () => {
    const red = room.filter((p) => p.teamId === "red");
    expect(new Set(red.map((p) => maskOf(room, p))).size).toBe(MASKS.length);
  });

  it("counts each team on its own, so the first of both teams is the tiger", () => {
    expect(maskOf(room, room[0]!)).toBe("tiger");
    expect(maskOf(room, room[1]!)).toBe("tiger");
    expect(maskOf(room, room[4]!)).toBe("buffalo");
  });
});
