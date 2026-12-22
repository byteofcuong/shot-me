import { distanceM } from "@shot-me/shared";
import { describe, expect, it } from "vitest";
import { FIX_MAX_AGE_MS, GpsFilter } from "../src/sensors/gpsFilter.js";

const home = { lat: 10, lng: 106 };
const off = (m: number) => ({ lat: 10 + m / 111_195, lng: 106 });

describe("GpsFilter", () => {
  it("calms the jumps of a player standing still", () => {
    const f = new GpsFilter();
    const jumps = [6, -5, 7, -6, 5, -7, 6, -5];
    jumps.forEach((m, i) => f.add({ ...off(m), accuracyM: 8, t: i * 1000 }));
    expect(distanceM(f.current(7000)!, home)).toBeLessThan(3);
  });
  it("trusts a good fix over a poor one, and does not overstate its accuracy", () => {
    const f = new GpsFilter();
    f.add({ ...off(0), accuracyM: 30, t: 0 });
    f.add({ ...off(20), accuracyM: 4, t: 1000 });
    const now = f.current(1000)!;
    expect(distanceM(now, off(20))).toBeLessThan(1);
    expect(now.accuracyM).toBeGreaterThanOrEqual(2.4);
  });
  it("forgets old fixes", () => {
    const f = new GpsFilter();
    f.add({ ...home, accuracyM: 5, t: 0 });
    expect(f.current(FIX_MAX_AGE_MS + 1)).toBeNull();
  });
});
