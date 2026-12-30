import { describe, expect, it } from "vitest";
import { OUTFIT_FUSION_PARAMS } from "../src/constants.js";
import { decideHit, type FusionCandidate } from "../src/fusion.js";
import {
  OUTFIT_DIM,
  OUTFIT_PARTS,
  OUTFIT_PART_BINS,
  isOutfit,
  lookAlike,
  lookAlikes,
  matchOutfit,
  outfitReid,
} from "../src/outfit.js";

type Part = (typeof OUTFIT_PARTS)[number];
/** Bins of a part: twelve hues, then black, grey, white, then four tones. */
const BIN = { red: 0, yellow: 2, green: 4, blue: 8, black: 12, grey: 13, white: 14 } as const;
type Colour = keyof typeof BIN;

/** An outfit with one colour per part; parts left out were not seen. `blur` spreads a little into the next bin. */
function outfit(parts: Partial<Record<Part, Colour>>, blur = 0): Float32Array {
  const v = new Float32Array(OUTFIT_DIM);
  OUTFIT_PARTS.forEach((name, p) => {
    const colour = parts[name];
    if (!colour) return;
    v[p * OUTFIT_PART_BINS + BIN[colour]] = Math.sqrt(1 - blur);
    v[p * OUTFIT_PART_BINS + ((BIN[colour] + 1) % 15)] = Math.sqrt(blur);
  });
  return v;
}

const skin = { head: "black", arm: "yellow", shin: "yellow" } as const;
const redTop = outfit({ ...skin, chest: "red", waist: "red", thigh: "black" });
const blueTop = outfit({ ...skin, chest: "blue", waist: "blue", thigh: "black" });
const whiteTop = outfit({ ...skin, chest: "white", waist: "white", thigh: "blue" });

describe("matchOutfit", () => {
  it("is 1 for the same outfit and takes the best sample of a profile", () => {
    expect(matchOutfit(redTop, [blueTop, redTop])).toEqual({ reid: 1, weakest: 1 });
    expect(matchOutfit(outfit({ ...skin, chest: "red", waist: "red", thigh: "black" }, 0.1), [redTop]).reid).toBeCloseTo(0.95, 1);
  });

  it("finds the garment that differs, although most of the outfit agrees", () => {
    const m = matchOutfit(redTop, [blueTop]);
    expect(m.weakest).toBe(0);
    expect(m.reid).toBeGreaterThan(0.5); // head, legs and arms are alike
    expect(outfitReid(redTop, [blueTop])).toBe(m.reid / 2);
    expect(outfitReid(redTop, [redTop])).toBe(1);
  });

  it("compares only what both pictures show", () => {
    const waistUp = outfit({ head: "black", chest: "red", waist: "red", arm: "yellow" });
    expect(matchOutfit(waistUp, [redTop]).reid).toBeCloseTo(1, 5);
    expect(matchOutfit(waistUp, [whiteTop]).weakest).toBe(0);
  });

  it("judges every sample by its garments before choosing the best", () => {
    // One sample fits a little better overall but has another shirt; the other agrees all over.
    const shot = outfit({ ...skin, chest: "red", waist: "red", thigh: "black" });
    const otherShirt = outfit({ ...skin, chest: "blue", waist: "red", thigh: "black" });
    const sameAllOver = outfit({ head: "grey", arm: "yellow", shin: "yellow", chest: "red", waist: "red", thigh: "black" }, 0.3);
    expect(matchOutfit(shot, [otherShirt]).reid).toBeGreaterThan(matchOutfit(shot, [sameAllOver]).reid);
    expect(matchOutfit(shot, [otherShirt, sameAllOver])).toEqual(matchOutfit(shot, [sameAllOver]));
    expect(outfitReid(shot, [otherShirt, sameAllOver])).toBeGreaterThan(outfitReid(shot, [otherShirt]) * 1.5);
  });

  it("needs a garment in both pictures: hair and shoes alone name nobody", () => {
    const noGarment = outfit({ head: "black", shin: "yellow", arm: "yellow" });
    expect(matchOutfit(noGarment, [redTop])).toEqual({ reid: 0, weakest: 0 });
  });

  it("says nothing when the pictures share too little", () => {
    expect(matchOutfit(outfit({ arm: "yellow" }), [redTop])).toEqual({ reid: 0, weakest: 0 });
    expect(matchOutfit(redTop, [])).toEqual({ reid: 0, weakest: 0 });
  });
});

describe("lookAlikes", () => {
  it("names the pairs dressed alike and nobody else", () => {
    const twin = outfit({ ...skin, chest: "red", waist: "red", thigh: "black" }, 0.05);
    expect(lookAlikes([[redTop], [blueTop], [twin, twin], [whiteTop]])).toEqual([[0, 2]]);
    expect(lookAlikes([[redTop]])).toEqual([]);
    expect(lookAlike([redTop], [twin])).toBe(true);
    expect(lookAlike([redTop], [blueTop])).toBe(false);
    expect(lookAlike([redTop], [])).toBe(false);
  });
});

describe("outfits in the fusion", () => {
  const cand = (playerId: string, v: Float32Array, isEnemy: boolean): FusionCandidate => ({ playerId, isEnemy, profile: [v], geoPose: null });
  const decide = (shot: Float32Array, candidates: FusionCandidate[]) =>
    decideHit({ shot, shooterPose: null, candidates, maxRangeM: 25, now: 0, alike: outfitReid, params: OUTFIT_FUSION_PARAMS });
  const seen = (v: Float32Array) => v.map((x, i) => x * 0.94 + (i % OUTFIT_PART_BINS === 13 ? 0.08 : 0)); // a little grey haze

  it("tells two enemies with the same trousers apart by their shirts", () => {
    const d = decide(seen(redTop), [cand("red", redTop, true), cand("blue", blueTop, true), cand("mate", whiteTop, false)]);
    expect(d).toMatchObject({ kind: "hit", targetId: "red" });
  });

  it("does not take a passer-by in another shirt for the only enemy left", () => {
    expect(decide(seen(blueTop), [cand("red", redTop, true)])).toMatchObject({ kind: "reject", reason: "low-confidence" });
  });

  it("is ambiguous between two players dressed alike", () => {
    const twin = outfit({ ...skin, chest: "red", waist: "red", thigh: "black" }, 0.03);
    expect(decide(seen(redTop), [cand("a", redTop, true), cand("b", twin, false)])).toMatchObject({ kind: "reject", reason: "ambiguous" });
  });
});

describe("isOutfit", () => {
  it("needs the version and the size", () => {
    expect(isOutfit("game-v3:layout-6x19-v1", OUTFIT_DIM)).toBe(true);
    expect(isOutfit("game-v2:color+mnv3", 1069)).toBe(false);
    expect(isOutfit("game-v3:x", 16)).toBe(false);
    expect(isOutfit(null, null)).toBe(false);
  });
});
