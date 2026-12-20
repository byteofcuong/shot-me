import { describe, expect, it } from "vitest";
import { decideHit, geoLikelihood, type FusionCandidate } from "../src/fusion.js";
import type { GeoPose } from "../src/types.js";
import { l2normalize } from "../src/vector.js";

const DIM = 16;
/** Deterministic pseudo-random unit vector per seed. */
function vec(seed: number): Float32Array {
  const v = new Float32Array(DIM);
  let s = seed * 9301 + 49297;
  for (let i = 0; i < DIM; i++) {
    s = (s * 9301 + 49297) % 233280;
    v[i] = s / 233280 - 0.5;
  }
  return l2normalize(v);
}
function mix(a: Float32Array, b: Float32Array, wb: number): Float32Array {
  return l2normalize(a.map((x, i) => x * (1 - wb) + b[i]! * wb));
}

const NOW = 1_000_000;
const ORIGIN = { lat: 10, lng: 106 };
const M_PER_DEG_LAT = 111_195;
const mPerDegLng = M_PER_DEG_LAT * Math.cos((ORIGIN.lat * Math.PI) / 180);

function pose(eastM: number, northM: number, extra: Partial<GeoPose> = {}): GeoPose {
  return {
    lat: ORIGIN.lat + northM / M_PER_DEG_LAT,
    lng: ORIGIN.lng + eastM / mPerDegLng,
    accuracyM: 4,
    headingDeg: null,
    headingAccuracyDeg: null,
    t: NOW,
    ...extra,
  };
}
const shooterFacingEast = pose(0, 0, { headingDeg: 90, headingAccuracyDeg: 10 });

const alice = vec(1);
const bob = vec(2);
const carol = vec(3);
const dave = vec(4);

function cand(
  playerId: string,
  profile: Float32Array,
  isEnemy: boolean,
  geoPose: GeoPose | null = null,
): FusionCandidate {
  return { playerId, isEnemy, profile: [profile], geoPose };
}

describe("decideHit", () => {
  it("hits the enemy whose appearance matches", () => {
    const d = decideHit({
      shot: mix(alice, vec(99), 0.15),
      shooterPose: null,
      candidates: [cand("alice", alice, true), cand("bob", bob, true), cand("carol", carol, false)],
      maxRangeM: 25,
      now: NOW,
    });
    expect(d).toMatchObject({ kind: "hit", targetId: "alice" });
  });

  it("rejects as friendly when a teammate is in the crosshair", () => {
    const d = decideHit({
      shot: mix(carol, vec(99), 0.1),
      shooterPose: null,
      candidates: [cand("alice", alice, true), cand("carol", carol, false)],
      maxRangeM: 25,
      now: NOW,
    });
    expect(d).toMatchObject({ kind: "reject", reason: "friendly" });
  });

  it("rejects a bystander who resembles nobody, even with a single candidate left", () => {
    const d = decideHit({
      shot: vec(42),
      shooterPose: null,
      candidates: [cand("alice", alice, true)],
      maxRangeM: 25,
      now: NOW,
    });
    expect(d).toMatchObject({ kind: "reject", reason: "low-confidence" });
  });

  it("rejects as ambiguous when two enemies look alike and geo is unknown", () => {
    const twin = mix(dave, vec(77), 0.02);
    const d = decideHit({
      shot: mix(dave, twin, 0.5),
      shooterPose: null,
      candidates: [cand("dave", dave, true), cand("twin", twin, true)],
      maxRangeM: 25,
      now: NOW,
    });
    expect(d).toMatchObject({ kind: "reject", reason: "ambiguous" });
  });

  it("uses geo to break a tie between look-alikes", () => {
    const twin = mix(dave, vec(77), 0.02);
    const d = decideHit({
      shot: mix(dave, twin, 0.5),
      shooterPose: shooterFacingEast,
      candidates: [cand("dave", dave, true, pose(10, 0)), cand("twin", twin, true, pose(0, 10))],
      maxRangeM: 25,
      now: NOW,
    });
    expect(d).toMatchObject({ kind: "hit", targetId: "dave" });
  });

  it("rejects when every candidate is out of range", () => {
    const d = decideHit({
      shot: alice,
      shooterPose: shooterFacingEast,
      candidates: [cand("alice", alice, true, pose(200, 0))],
      maxRangeM: 25,
      now: NOW,
    });
    expect(d).toMatchObject({ kind: "reject", reason: "out-of-view" });
  });

  it("rejects a lone look-alike standing behind the shooter (hard geo gate)", () => {
    const d = decideHit({
      shot: alice,
      shooterPose: shooterFacingEast,
      candidates: [cand("alice", alice, true, pose(-10, 0))],
      maxRangeM: 25,
      now: NOW,
    });
    expect(d).toMatchObject({ kind: "reject", reason: "out-of-view" });
  });

  it("returns no-candidates for an empty list", () => {
    expect(
      decideHit({ shot: alice, shooterPose: null, candidates: [], maxRangeM: 25, now: NOW }),
    ).toMatchObject({
      kind: "reject",
      reason: "no-candidates",
    });
  });
});

describe("geoLikelihood", () => {
  it("is ~1 straight ahead and ~0 behind", () => {
    expect(geoLikelihood(shooterFacingEast, pose(10, 0), 25, NOW)).toBeGreaterThan(0.95);
    expect(geoLikelihood(shooterFacingEast, pose(-10, 0), 25, NOW)).toBe(0);
  });
  it("is neutral when GPS accuracy is poor (indoors)", () => {
    expect(geoLikelihood(shooterFacingEast, pose(-10, 0, { accuracyM: 60 }), 25, NOW)).toBe(1);
  });
  it("is neutral when the compass heading is unknown", () => {
    expect(geoLikelihood({ ...shooterFacingEast, headingDeg: null }, pose(-10, 0), 25, NOW)).toBe(1);
  });
  it("is neutral when a pose is stale", () => {
    expect(geoLikelihood(shooterFacingEast, pose(-10, 0, { t: NOW - 60_000 }), 25, NOW)).toBe(1);
  });
  it("is 0 beyond range plus GPS error", () => {
    expect(geoLikelihood(shooterFacingEast, pose(100, 0), 25, NOW)).toBe(0);
  });
});
