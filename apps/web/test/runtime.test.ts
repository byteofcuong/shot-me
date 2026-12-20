import { describe, expect, it } from "vitest";
import { SAFETY_TTL_MS, loadSafetyAck, safetyFresh, saveSafetyAck } from "../src/game/safety.js";
import { FrameMeter, VISION_FPS, visionFps, type VisionBudgetInput } from "../src/game/visionBudget.js";
import { isIos } from "../src/pwa/platform.js";
import { batterySaver } from "../src/sensors/battery.js";

const base: VisionBudgetInput = { live: true, dead: false, sincePersonMs: 0, batterySaver: false, detectMs: 20 };

describe("visionFps", () => {
  it("runs at full rate while someone is in view", () => {
    expect(visionFps(base)).toBe(VISION_FPS.aiming);
  });
  it("slows down when nobody has been seen for a while", () => {
    expect(visionFps({ ...base, sincePersonMs: 5000 })).toBe(VISION_FPS.scanning);
    expect(visionFps({ ...base, sincePersonMs: Infinity })).toBe(VISION_FPS.scanning);
  });
  it("idles during the countdown and while dead", () => {
    expect(visionFps({ ...base, live: false })).toBe(VISION_FPS.waiting);
    expect(visionFps({ ...base, dead: true })).toBe(VISION_FPS.dead);
  });
  it("caps the rate on low battery", () => {
    expect(visionFps({ ...base, batterySaver: true })).toBe(VISION_FPS.scanning);
  });
  it("follows a slow or hot phone down, but not below the floor", () => {
    expect(visionFps({ ...base, detectMs: 70 })).toBe(10); // 700 / 70
    expect(visionFps({ ...base, detectMs: 400 })).toBe(VISION_FPS.floor);
    expect(visionFps({ ...base, detectMs: null })).toBe(VISION_FPS.aiming);
  });
});

describe("FrameMeter", () => {
  it("smooths detection times and ignores junk", () => {
    const m = new FrameMeter(0.5);
    expect(m.ms).toBeNull();
    m.add(20);
    m.add(40);
    m.add(Number.NaN);
    m.add(-5);
    expect(m.ms).toBe(30);
  });
});

describe("safety check", () => {
  const now = 1_800_000_000_000;
  it("is fresh for one play session only", () => {
    expect(safetyFresh(null, now)).toBe(false);
    expect(safetyFresh(now - 1000, now)).toBe(true);
    expect(safetyFresh(now - SAFETY_TTL_MS, now)).toBe(false);
    expect(safetyFresh(now + 60_000, now)).toBe(false); // clock moved back: ask again
    expect(safetyFresh(Number.NaN, now)).toBe(false);
  });
  it("survives broken storage", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadSafetyAck(broken)).toBeNull();
    expect(() => saveSafetyAck(now, broken)).not.toThrow();
    const map = new Map<string, string>();
    const store = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
    saveSafetyAck(now, store);
    expect(loadSafetyAck(store)).toBe(now);
  });
});

describe("platform", () => {
  it("detects iPhone and iPadOS, not Android or desktop Mac", () => {
    expect(isIos("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)", 5)).toBe(true);
    expect(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe(true); // iPad, desktop mode
    expect(isIos("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe(false);
    expect(isIos("Mozilla/5.0 (Linux; Android 14; Pixel 7)", 5)).toBe(false);
  });
  it("saves battery only when low and unplugged", () => {
    expect(batterySaver(null)).toBe(false);
    expect(batterySaver({ level: 0.15, charging: false })).toBe(true);
    expect(batterySaver({ level: 0.15, charging: true })).toBe(false);
    expect(batterySaver({ level: 0.6, charging: false })).toBe(false);
  });
});
