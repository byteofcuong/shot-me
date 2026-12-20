import { describe, expect, it } from "vitest";
import { analyzeLab, calibrate, type LabSample } from "../src/lab.js";

function sample(truth: string | null, cos: Record<string, number>, extra: Partial<LabSample> = {}): LabSample {
  return {
    t: 0,
    truth,
    distance: "3m",
    light: "sun",
    device: "test",
    predictions: { color: Object.entries(cos).map(([name, c]) => ({ name, cos: c })) },
    detectMs: 20,
    embedMs: { color: 2 },
    fps: 15,
    ...extra,
  };
}

const clean: LabSample[] = [
  sample("an", { an: 0.95, binh: 0.4, chi: 0.3 }),
  sample("binh", { an: 0.35, binh: 0.92, chi: 0.4 }),
  sample("chi", { an: 0.3, binh: 0.45, chi: 0.9 }),
  sample("an", { an: 0.88, binh: 0.5, chi: 0.2 }, { distance: "8m" }),
  sample(null, { an: 0.45, binh: 0.42, chi: 0.4 }),
];

describe("analyzeLab", () => {
  it("computes top-1 accuracy and passes the gate on enough clean data", () => {
    const many = Array.from({ length: 10 }, () => clean).flat();
    const r = analyzeLab({ samples: many });
    expect(r.embedders).toHaveLength(1);
    expect(r.embedders[0]!.top1).toEqual({ n: 40, correct: 40, accuracy: 1 });
    expect(r.embedders[0]!.byDistance["8m"]).toMatchObject({ n: 10, correct: 10 });
    expect(r.gate.pass).toBe(true);
  });

  it("refuses to pass on too few samples", () => {
    const r = analyzeLab({ samples: clean });
    expect(r.gate).toMatchObject({ pass: false, status: "insufficient-data" });
    expect(r.gate.reasons.join(" ")).toMatch(/need 40/);
  });

  it("fails the gate when accuracy or FPS is too low", () => {
    const bad = Array.from({ length: 10 }, () => [
      ...clean,
      sample("chi", { an: 0.9, chi: 0.5 }),
      sample("binh", { an: 0.9, binh: 0.6 }),
    ])
      .flat()
      .map((s) => ({ ...s, fps: 6 }));
    const r = analyzeLab({ samples: bad });
    expect(r.gate).toMatchObject({ pass: false, status: "fail" });
    expect(r.gate.reasons.join(" ")).toMatch(/accuracy/);
    expect(r.gate.reasons.join(" ")).toMatch(/FPS/);
  });
});

describe("calibrate", () => {
  it("finds thresholds that hit enrolled people and reject the bystander", () => {
    const c = calibrate(clean, "color")!;
    expect(c.hitRate).toBe(1);
    expect(c.wrongRate).toBe(0);
  });
});
