import { describe, expect, it } from "vitest";
import { angleDiffDeg, bearingDeg, distanceM } from "../src/geo.js";

describe("distanceM", () => {
  it("one degree of longitude on the equator is ~111.2 km", () => {
    expect(distanceM({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111_195, -1);
  });
  it("is zero for the same point", () => {
    expect(distanceM({ lat: 10, lng: 106 }, { lat: 10, lng: 106 })).toBe(0);
  });
  it("measures short field distances to within centimetres", () => {
    const a = { lat: 10.0, lng: 106.0 };
    const b = { lat: 10.0 + 10 / 111_195, lng: 106.0 };
    expect(distanceM(a, b)).toBeCloseTo(10, 1);
  });
});

describe("bearingDeg", () => {
  const o = { lat: 10, lng: 106 };
  it.each([
    [{ lat: 10.001, lng: 106 }, 0],
    [{ lat: 10, lng: 106.001 }, 90],
    [{ lat: 9.999, lng: 106 }, 180],
    [{ lat: 10, lng: 105.999 }, 270],
  ])("bearing to %o is %d", (p, expected) => {
    expect(bearingDeg(o, p)).toBeCloseTo(expected, 1);
  });
});

describe("angleDiffDeg", () => {
  it.each([
    [10, 20, 10],
    [350, 10, 20],
    [10, 350, -20],
    [0, 180, 180],
    [180, 0, 180],
  ])("diff(%d, %d) = %d", (a, b, d) => {
    expect(angleDiffDeg(a, b)).toBeCloseTo(d, 9);
  });
});
