import { describe, expect, it } from "vitest";
import { ShotClaimSchema, cosine, l2normalize, packEmbedding, unpackEmbedding } from "../src/index.js";

const vector = l2normalize(Float32Array.from({ length: 1072 }, (_, i) => Math.sin(i * 1.7) + (i % 9 === 0 ? 2 : 0)));

describe("packed embeddings", () => {
  it("survive the trip almost unchanged and are far smaller than JSON", () => {
    const s = packEmbedding(vector);
    expect(cosine(unpackEmbedding(s)!, vector)).toBeGreaterThan(0.999);
    expect(s.length * 5).toBeLessThan(JSON.stringify([...vector].map((x) => Math.round(x * 1e5) / 1e5)).length);
  });

  it("are unpacked by the ShotClaim schema, which still reads number lists and refuses junk", () => {
    const claim = { shotId: "shot-0001", weaponId: "rifle", t: 1, bbox: null, hitZone: null, geoPose: null };
    const parse = (targetEmbedding: unknown) => ShotClaimSchema.safeParse({ ...claim, targetEmbedding });
    expect(parse(packEmbedding(vector)).data?.targetEmbedding).toHaveLength(vector.length);
    expect(parse([...vector]).success).toBe(true);
    expect(parse(null).success).toBe(true);
    for (const junk of ["", "%%%", "AAAA", "A".repeat(100_000)]) expect(parse(junk).success).toBe(false);
  });
});
