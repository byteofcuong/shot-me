import { describe, expect, it } from "vitest";
import { FireClock } from "../src/game/fireClock.js";
import { ClockSync } from "../src/net/clock.js";

/** Holds the trigger for `ms` on a screen that draws every `frame` ms; returns the times of the rounds. */
function burst(frame: number, ms: number, interval = 100, auto = true): number[] {
  const c = new FireClock();
  const out: number[] = [];
  const due = (now: number) => {
    for (let at = c.next("g", interval, auto, now); at !== null; at = c.next("g", interval, auto, now)) out.push(at);
  };
  c.press(5);
  due(5);
  for (let now = 5 + frame; now <= 5 + ms; now += frame) due(now);
  return out;
}

describe("FireClock", () => {
  it("keeps the fire rate whatever the frame rate", () => {
    for (const frame of [16, 60, 140, 250]) {
      const shots = burst(frame, 2000);
      expect(shots.length, `${frame} ms frames`).toBeGreaterThanOrEqual(18);
      expect(shots.length).toBeLessThanOrEqual(21);
      for (let i = 1; i < shots.length; i++) expect(shots[i]! - shots[i - 1]!).toBeCloseTo(100);
    }
  });

  it("fires once per tap without auto, and remembers a tap that came a little early", () => {
    expect(burst(16, 1000, 100, false)).toEqual([5]);
    const c = new FireClock();
    c.press(0);
    expect(c.next("g", 300, false, 0)).toBe(0);
    c.release();
    c.press(200);
    c.release();
    expect(c.next("g", 300, false, 210)).toBeNull();
    expect(c.next("g", 300, false, 310)).toBe(310);
    c.press(320);
    expect(c.next("g", 300, false, 330)).toBeNull();
    expect(c.next("g", 300, false, 620)).toBeNull(); // that tap is too old by now
  });

  it("a burst gun fires its three rounds even after a quick tap, then pauses", () => {
    const spec = { rounds: 3, pauseMs: 260 };
    const c = new FireClock();
    const out: number[] = [];
    const run = (from: number, to: number) => {
      for (let now = from; now <= to; now += 16)
        for (let at = c.next("b", 65, true, now, spec); at !== null; at = c.next("b", 65, true, now, spec)) out.push(at);
    };
    c.press(0);
    c.next("b", 65, true, 0, spec);
    c.release();
    run(16, 800);
    expect(out).toEqual([65, 130]);
    out.length = 0;
    c.press(1000);
    run(1000, 1500); // held: the next burst follows by itself
    expect(out.map((t) => t - 1000)).toEqual([0, 65, 130, 390, 455]);
    expect(c.next("other", 100, true, 1500)).toBe(1500); // another gun does not finish the burst
    c.release();
    expect(c.next("b", 65, true, 3000, spec)).toBeNull();
  });

  it("drops the rounds of a long hang instead of firing them in one lump", () => {
    const c = new FireClock();
    c.press(0);
    c.next("g", 100, true, 0);
    expect(c.next("g", 100, true, 3000)).toBe(3000);
    expect(c.next("g", 100, true, 3000)).toBeNull();
  });
});

describe("ClockSync", () => {
  it("trusts the message that travelled fastest and ignores late ones", () => {
    const c = new ClockSync();
    expect(c.add(10_000, 9_800)).toBe(200); // really 250, 50 ms on the way
    expect(c.add(11_000, 10_770)).toBe(230);
    expect(c.add(12_000, 12_100)).toBe(230); // stuck for 330 ms
    expect(c.add(13_000, 12_765)).toBe(230); // 5 ms better: not worth a jump
  });
});
