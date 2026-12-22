import { describe, expect, it } from "vitest";
import { ABANDONED_ROOM_SEC, BUY_SEC, COUNTDOWN_SEC, RECONNECT_GRACE_SEC } from "@shot-me/shared";
import {
  createRoom,
  disconnect,
  isEmpty,
  joinRoom,
  leaveRoom,
  assignScans,
  returnToLobby,
  submitProfile,
  resumeSession,
  setReady,
  setTeam,
  startMatch,
  tick,
  toSnapshot,
  updateSettings,
  type Result,
  type Room,
} from "../src/rules/engine.js";

const T0 = 1_000_000;
const ids = (n: number) => ({ playerId: `p${n}`, token: `token-${n}-xxxxxxxxxxxxxxxx` });

function ok(r: Result): Room {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r.room;
}

/** Room with `n` players (host p1). */
function roomWith(n: number): Room {
  let room = createRoom("ABCD", "Host", ids(1), T0);
  for (let i = 2; i <= n; i++) room = ok(joinRoom(room, `P${i}`, ids(i), T0 + i));
  return room;
}

function allReady(room: Room): Room {
  for (const p of room.players) room = ok(setReady(room, p.playerId, true, T0));
  return room;
}

describe("joining and teams", () => {
  it("balances teams and caps each team at 4 and the room at 8 (I10)", () => {
    const room = roomWith(8);
    expect(room.players.filter((p) => p.teamId === "red")).toHaveLength(4);
    expect(room.players.filter((p) => p.teamId === "blue")).toHaveLength(4);
    expect(joinRoom(room, "Late", ids(9), T0)).toEqual({ ok: false, error: "room-full" });
  });

  it("makes nicknames unique within the room", () => {
    let room = createRoom("ABCD", "An", ids(1), T0);
    room = ok(joinRoom(room, "an", ids(2), T0));
    room = ok(joinRoom(room, "An", ids(3), T0));
    expect(room.players.map((p) => p.nickname)).toEqual(["An", "an 2", "An 3"]);
  });

  it("refuses switching into a full team and resets ready on a switch", () => {
    let room = roomWith(7); // red 4, blue 3
    expect(setTeam(room, "p2", "red")).toEqual({ ok: false, error: "team-full" });
    room = ok(setReady(room, "p1", true, T0));
    room = ok(setTeam(room, "p1", "blue"));
    const p1 = room.players.find((p) => p.playerId === "p1")!;
    expect(p1).toMatchObject({ teamId: "blue", ready: false });
  });

  it("does not mutate the input room (pure)", () => {
    const room = roomWith(2);
    const before = structuredClone(room);
    setReady(room, "p1", true, T0);
    joinRoom(room, "X", ids(3), T0);
    expect(room).toEqual(before);
  });
});

describe("masks (I32)", () => {
  it("gives everyone the mask they asked for, or the first free one of their team", () => {
    let room = createRoom("ABCD", "Host", ids(1), T0, "lens");
    room = ok(joinRoom(room, "P2", ids(2), T0, "lens")); // other team: free there
    room = ok(joinRoom(room, "P3", ids(3), T0, "lens")); // red again: taken
    room = ok(joinRoom(room, "P4", ids(4), T0));
    expect(toSnapshot(room, T0).players.map((p) => p.mask)).toEqual(["lens", "lens", "cone", "cone"]);
  });

  it("never lets two teammates look the same, whatever they ask for", () => {
    let room = createRoom("ABCD", "Host", ids(1), T0, "slit");
    for (let i = 2; i <= 8; i++) room = ok(joinRoom(room, `P${i}`, ids(i), T0, "slit"));
    for (const team of ["red", "blue"])
      expect(new Set(room.players.filter((p) => p.teamId === team).map((p) => p.mask)).size).toBe(4);
  });

  it("looks for the wanted mask again after a change of team, and leaves the others alone", () => {
    let room = createRoom("ABCD", "Host", ids(1), T0, "lens");
    room = ok(joinRoom(room, "P2", ids(2), T0, "plain"));
    room = ok(joinRoom(room, "P3", ids(3), T0, "lens"));
    expect(room.players[2]!.mask).toBe("cone");
    room = ok(setTeam(room, "p3", "blue"));
    expect(room.players.map((p) => p.mask)).toEqual(["lens", "plain", "lens"]);
  });
});

describe("host and leaving (I11)", () => {
  it("passes host to the earliest-joined remaining player and deletes empty rooms", () => {
    let room = roomWith(3);
    room = ok(leaveRoom(room, "p1", T0));
    expect(room.hostId).toBe("p2");
    room = ok(leaveRoom(room, "p2", T0));
    room = ok(leaveRoom(room, "p3", T0));
    expect(isEmpty(room)).toBe(true);
  });

  it("prefers a connected player as the new host", () => {
    let room = roomWith(3);
    room = ok(disconnect(room, "p2", T0));
    room = ok(leaveRoom(room, "p1", T0));
    expect(room.hostId).toBe("p3");
  });

  it("drops lobby players after the reconnect grace period, but keeps them if they resume", () => {
    let room = roomWith(3);
    room = ok(disconnect(room, "p2", T0));
    room = ok(disconnect(room, "p3", T0));
    room = ok(resumeSession(room, ids(3).token));
    room = ok(tick(room, T0 + RECONNECT_GRACE_SEC * 1000));
    expect(room.players.map((p) => p.playerId)).toEqual(["p1", "p3"]);
  });

  it("rejects unknown tokens", () => {
    expect(resumeSession(roomWith(2), "nope-nope-nope-nope")).toEqual({ ok: false, error: "bad-token" });
  });

  it("keeps a leaver's seat as `left` during a match", () => {
    let room = allReady(roomWith(4));
    room = ok(startMatch(room, "p1"));
    room = ok(leaveRoom(room, "p2", T0));
    expect(room.players.find((p) => p.playerId === "p2")!.status).toBe("left");
  });
});

describe("players who vanish during a match", () => {
  const scanning = (n: number) => ok(startMatch(allReady(roomWith(n)), "p1"));
  const shop = (n: number) => {
    let room = scanning(n);
    for (const a of room.scanAssignments) room = ok(submitProfile(room, a.scannerId, a.subjectId, "v1", 8, T0));
    expect(room.state).toBe("buying");
    return room;
  };

  it("hands the host role on after the grace period, in any state (I11)", () => {
    const room = ok(disconnect(scanning(2), "p1", T0));
    expect(ok(tick(room, T0 + RECONNECT_GRACE_SEC * 1000 - 1)).hostId).toBe("p1");
    const moved = ok(tick(room, T0 + RECONNECT_GRACE_SEC * 1000));
    expect(moved.hostId).toBe("p2");
    expect(moved.players).toHaveLength(2); // the seat stays
    expect(ok(returnToLobby(moved, "p2")).state).toBe("lobby");
  });

  it("empties a room everyone has left behind, but not while someone is still there", () => {
    const late = T0 + ABANDONED_ROOM_SEC * 1000;
    const one = ok(disconnect(scanning(2), "p1", T0));
    expect(isEmpty(ok(tick(one, late)))).toBe(false);
    expect(isEmpty(ok(tick(ok(disconnect(one, "p2", T0)), late)))).toBe(true);
    expect(isEmpty(ok(tick(ok(disconnect(one, "p2", T0 + 5000)), late)))).toBe(false);
  });

  it("starts the countdown when the last one still shopping leaves", () => {
    let room = shop(4);
    for (const id of ["p1", "p2", "p3"]) room = ok(setReady(room, id, true, T0));
    expect(room.phaseEndsAt).toBe(T0 + BUY_SEC * 1000);
    expect(ok(leaveRoom(room, "p4", T0)).phaseEndsAt).toBe(T0 + COUNTDOWN_SEC * 1000);
  });

  it("a match already won stays won when the winners leave during the last result", () => {
    const won: Room = { ...shop(2), state: "round-over", scores: { red: 3, blue: 0 } };
    expect(ok(leaveRoom(won, "p1", T0))).toMatchObject({ state: "ended", winner: "red" });
    expect(ok(leaveRoom({ ...won, scores: { red: 2, blue: 0 } }, "p1", T0)).winner).toBe("blue");
  });
});

describe("settings and start", () => {
  it("only the host edits settings, and edits clear ready flags", () => {
    let room = allReady(roomWith(2));
    expect(updateSettings(room, "p2", { roundsToWin: 5 })).toEqual({ ok: false, error: "not-host" });
    room = ok(updateSettings(room, "p1", { roundsToWin: 5 }));
    expect(room.settings.roundsToWin).toBe(5);
    expect(room.players.every((p) => !p.ready)).toBe(true);
  });

  it("needs both teams, everyone ready and connected, and the host", () => {
    expect(startMatch(allReady(roomWith(1)), "p1")).toEqual({ ok: false, error: "teams-unbalanced" });
    expect(startMatch(roomWith(2), "p1")).toEqual({ ok: false, error: "not-ready" });
    expect(startMatch(allReady(roomWith(2)), "p2")).toEqual({ ok: false, error: "not-host" });
    const r = startMatch(allReady(roomWith(2)), "p1");
    expect(r.ok && r.room.state).toBe("scanning");
    expect(r.ok && r.events).toEqual([{ state: "scanning", round: 0, phaseEndsAt: null }]);
  });

  it("refuses lobby actions once the match started", () => {
    const room = ok(startMatch(allReady(roomWith(2)), "p1"));
    expect(setReady(room, "p1", false, T0)).toEqual({ ok: false, error: "bad-state" });
    expect(joinRoom(room, "Late", ids(9), T0)).toEqual({ ok: false, error: "bad-state" });
  });
});

describe("match state machine", () => {
  const buying = (n = 2) => {
    let room = ok(startMatch(allReady(roomWith(n)), "p1"));
    for (const a of room.scanAssignments) room = ok(submitProfile(room, a.scannerId, a.subjectId, "v1", 64, T0));
    return room;
  };

  it("scanning → buying → live", () => {
    let room = buying();
    expect(room).toMatchObject({ state: "buying", round: 1, phaseEndsAt: T0 + BUY_SEC * 1000 });
    expect(room.players.every((p) => p.status === "alive" && !p.ready)).toBe(true);
    room = ok(tick(room, T0 + BUY_SEC * 1000 - 1));
    expect(room.state).toBe("buying");
    room = ok(tick(room, T0 + BUY_SEC * 1000));
    expect(room.state).toBe("live");
    expect(room.phaseEndsAt).toBe(T0 + (BUY_SEC + room.settings.roundSec) * 1000);
  });

  it("everyone ready while buying cuts the wait down to the countdown, ignoring who is offline", () => {
    let room = ok(disconnect(buying(3), "p3", T0));
    room = ok(setReady(room, "p1", true, T0 + 1000));
    expect(room.phaseEndsAt).toBe(T0 + BUY_SEC * 1000);
    const r = setReady(room, "p2", true, T0 + 2000);
    expect(ok(r).phaseEndsAt).toBe(T0 + 2000 + COUNTDOWN_SEC * 1000);
    expect(r.ok && r.events).toHaveLength(1);
    // Never extends a wait that is already shorter.
    const late = T0 + BUY_SEC * 1000 - 1000;
    expect(ok(setReady(room, "p2", true, late)).phaseEndsAt).toBe(T0 + BUY_SEC * 1000);
  });
});

describe("scanning (Phase 2)", () => {
  const started = (n: number) => ok(startMatch(allReady(roomWith(n)), "p1"));
  const profileAll = (room: Room) => {
    for (const a of room.scanAssignments) room = ok(submitProfile(room, a.scannerId, a.subjectId, "v1", 64, T0));
    return room;
  };

  it("assigns a ring: everyone scans one other player and is scanned once", () => {
    const room = started(5);
    const ring = room.scanAssignments;
    expect(ring).toHaveLength(5);
    expect(new Set(ring.map((a) => a.scannerId)).size).toBe(5);
    expect(new Set(ring.map((a) => a.subjectId)).size).toBe(5);
    expect(ring.every((a) => a.scannerId !== a.subjectId)).toBe(true);
    expect(assignScans([])).toEqual([]);
    expect(toSnapshot(room, T0).scanAssignments).toEqual(ring);
  });

  it("refuses self-scans and strangers (I14), and profiles only during scanning", () => {
    const room = started(2);
    expect(submitProfile(room, "p1", "p1", "v1", 64, T0)).toEqual({ ok: false, error: "invalid" });
    expect(submitProfile(room, "p1", "nobody", "v1", 64, T0)).toEqual({ ok: false, error: "not-in-room" });
    expect(submitProfile(allReady(roomWith(2)), "p1", "p2", "v1", 64, T0)).toEqual({ ok: false, error: "bad-state" });
  });

  it("lets anyone scan anyone, and re-scans overwrite without changing state", () => {
    let room = started(4);
    room = ok(submitProfile(room, "p3", "p2", "v1", 64, T0)); // p3 was not assigned to p2
    room = ok(submitProfile(room, "p4", "p2", "v1", 64, T0));
    expect(room.players.find((p) => p.playerId === "p2")!.status).toBe("profiled");
    expect(room.state).toBe("scanning");
  });

  it("locks the embedder version and dimension at the first profile (I9)", () => {
    let room = started(3);
    room = ok(submitProfile(room, "p1", "p2", "v1", 64, T0));
    expect(submitProfile(room, "p2", "p3", "v2", 64, T0)).toEqual({ ok: false, error: "bad-profile" });
    expect(submitProfile(room, "p2", "p3", "v1", 32, T0)).toEqual({ ok: false, error: "bad-profile" });
  });

  it("opens the shop once everyone is profiled and clears the assignments", () => {
    const room = profileAll(started(4));
    expect(room.state).toBe("buying");
    expect(room.scanAssignments).toEqual([]);
  });

  it("a leaver no longer blocks the start, and the ring is rebuilt", () => {
    let room = started(4);
    room = ok(submitProfile(room, "p1", "p2", "v1", 64, T0));
    room = ok(submitProfile(room, "p1", "p3", "v1", 64, T0));
    room = ok(submitProfile(room, "p1", "p4", "v1", 64, T0));
    room = ok(leaveRoom(room, "p4", T0)); // blue still has p2
    expect(room.scanAssignments).toHaveLength(3);
    expect(room.scanAssignments.some((a) => a.scannerId === "p4" || a.subjectId === "p4")).toBe(false);
    const r = leaveRoom(room, "p1", T0); // p1 was the last one without a profile; red still has p3
    expect(r.ok && r.room.state).toBe("buying");
  });

  it("goes back to the lobby when a whole team leaves during scanning", () => {
    let room = started(2);
    const r = leaveRoom(room, "p2", T0);
    room = ok(r);
    expect(room.state).toBe("lobby");
    expect(r.ok && r.events[0]!.state).toBe("lobby");
    expect(room.players.map((p) => p.playerId)).toEqual(["p1"]);
  });

  it("host returns everyone to the lobby from scanning, buying or ended, resetting ready and profiles", () => {
    let room = profileAll(started(2));
    expect(returnToLobby(room, "p2")).toEqual({ ok: false, error: "not-host" });
    room = ok(returnToLobby(room, "p1"));
    expect(room.state).toBe("lobby");
    expect(room.embedderVersion).toBeNull();
    expect(room.players.every((p) => p.status === "joined" && !p.ready)).toBe(true);
    expect(returnToLobby(room, "p1")).toEqual({ ok: false, error: "bad-state" });
  });
});

describe("toSnapshot (I12)", () => {
  it("never exposes tokens", () => {
    const snap = toSnapshot(roomWith(3), T0);
    expect(JSON.stringify(snap)).not.toContain("token-");
    expect(snap.players.find((p) => p.isHost)!.playerId).toBe("p1");
  });
});
