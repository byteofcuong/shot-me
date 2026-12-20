import { describe, expect, it } from "vitest";
import { l2normalize } from "@shot-me/shared";
import { mergeImport, predict } from "../src/lab/store.js";

const v = (...xs: number[]) => l2normalize(xs);

describe("predict", () => {
  const profiles = [
    { name: "an", device: "x", embeddings: { color: [[1, 0, 0]], osnet: [[1, 0]] } },
    { name: "binh", device: "x", embeddings: { color: [[0, 1, 0]], osnet: [[0, 1]] } },
  ];
  it("ranks profiles per embedder and adds a weighted combo", () => {
    const p = predict({ color: v(1, 0.1, 0), osnet: v(0.2, 1) }, profiles);
    expect(p.color![0]!.name).toBe("an");
    expect(p.osnet![0]!.name).toBe("binh");
    // combo weights osnet 2 vs color 1 → osnet dominates
    expect(p.combo![0]!.name).toBe("binh");
  });
  it("skips profiles with a different embedding size", () => {
    const p = predict({ color: v(1, 0) }, profiles);
    expect(p.color).toBeUndefined();
  });
});

describe("mergeImport", () => {
  it("replaces same-name profiles and drops embeddings from other model versions", () => {
    const file = {
      kind: "shotme-lab",
      version: 1,
      embedderVersions: { color: "c1", osnet: "o-old" },
      profiles: [{ name: "an", device: "y", embeddings: { color: [[0, 0, 1]], osnet: [[1, 0]] } }],
      samples: [],
    };
    const current = [{ name: "an", device: "x", embeddings: {} }, { name: "chi", device: "x", embeddings: {} }];
    const r = mergeImport(current, file, { color: "c1", osnet: "o-new" });
    expect(r.profiles.map((p) => p.name).sort()).toEqual(["an", "chi"]);
    const an = r.profiles.find((p) => p.name === "an")!;
    expect(an.device).toBe("y");
    expect(Object.keys(an.embeddings)).toEqual(["color"]);
  });
  it("rejects foreign files", () => {
    expect(() => mergeImport([], { hello: 1 }, {})).toThrow();
  });
});
