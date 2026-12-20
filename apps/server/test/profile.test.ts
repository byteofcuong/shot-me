import { norm } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { normalizeEmbeddings } from "../src/rules/profile.js";

describe("normalizeEmbeddings (I15)", () => {
  it("returns unit vectors", () => {
    const out = normalizeEmbeddings([
      [3, 4],
      [0, 2],
    ])!;
    expect(out.map((v) => Array.from(v))).toEqual([
      [0.6000000238418579, 0.800000011920929],
      [0, 1],
    ]);
    expect(out.every((v) => Math.abs(norm(v) - 1) < 1e-6)).toBe(true);
  });

  it("rejects mixed dimensions, zero vectors and empty input", () => {
    expect(normalizeEmbeddings([[1, 0], [1, 0, 0]])).toBeNull();
    expect(normalizeEmbeddings([[1, 0], [0, 0]])).toBeNull();
    expect(normalizeEmbeddings([])).toBeNull();
  });
});
