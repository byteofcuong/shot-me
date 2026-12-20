import { cosine, norm } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { concatWeighted } from "../src/vision/embedders/combo.js";

const f = (...xs: number[]) => Float32Array.from(xs);

describe("concatWeighted", () => {
  it("produces a unit vector whose cosine is the weighted mean of the parts' cosines", () => {
    const a1 = f(1, 0, 0);
    const a2 = f(3, 4);
    const b1 = f(0, 1, 0); // cosine 0 with a1
    const b2 = f(3, 4); // cosine 1 with a2
    const a = concatWeighted([
      { vector: a1, weight: 1 },
      { vector: a2, weight: 3 },
    ]);
    const b = concatWeighted([
      { vector: b1, weight: 1 },
      { vector: b2, weight: 3 },
    ]);
    expect(a).toHaveLength(5);
    expect(norm(a)).toBeCloseTo(1, 6);
    expect(cosine(a, b)).toBeCloseTo((1 * 0 + 3 * 1) / 4, 6);
  });

  it("is scale-invariant per part", () => {
    const x = concatWeighted([{ vector: f(2, 0), weight: 1 }, { vector: f(0, 5), weight: 1 }]);
    const y = concatWeighted([{ vector: f(9, 0), weight: 1 }, { vector: f(0, 0.1), weight: 1 }]);
    expect(cosine(x, y)).toBeCloseTo(1, 6);
  });
});
