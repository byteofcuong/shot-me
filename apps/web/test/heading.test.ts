import { describe, expect, it } from "vitest";
import { cameraHeading, compassPoint, smoothHeading } from "../src/sensors/heading.js";

describe("cameraHeading", () => {
  it("points the upright camera north when alpha is 0", () => {
    expect(cameraHeading(0, 90, 0)).toBeCloseTo(0, 5);
  });
  it("follows alpha counter-clockwise: alpha 90 faces west", () => {
    expect(cameraHeading(90, 90, 0)).toBeCloseTo(270, 5);
    expect(cameraHeading(270, 90, 0)).toBeCloseTo(90, 5);
    expect(cameraHeading(180, 90, 0)).toBeCloseTo(180, 5);
  });
  it("keeps the heading when the phone is tilted back a little", () => {
    expect(cameraHeading(270, 70, 0)).toBeCloseTo(90, 5);
  });
  it("has no heading when the phone lies flat", () => {
    expect(cameraHeading(0, 2, 1)).toBeNull();
  });
});

describe("smoothHeading", () => {
  it("blends along the shorter arc across north", () => {
    expect(smoothHeading(350, 10, 0.5)).toBeCloseTo(0, 5);
    expect(smoothHeading(10, 350, 0.5)).toBeCloseTo(0, 5);
  });
  it("starts from the first reading", () => {
    expect(smoothHeading(null, 370)).toBe(10);
  });
});

it("names compass points", () => {
  expect(compassPoint(0)).toBe("N");
  expect(compassPoint(44)).toBe("NE");
  expect(compassPoint(359)).toBe("N");
  expect(compassPoint(225)).toBe("SW");
});
