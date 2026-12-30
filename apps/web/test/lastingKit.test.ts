import { afterEach, describe, expect, it, vi } from "vitest";
import { KitFailure, LastingKit, type Engine } from "../src/vision/runtime.js";
import type { Person } from "../src/vision/types.js";

const person = { bbox: { x: 0, y: 0, w: 1, h: 1 }, landmarks: [], trackId: 1 } as unknown as Person;
const video = {} as HTMLVideoElement;

/** An engine that sees one person until `broken` is set. */
function engine(threaded = true) {
  const e = {
    threaded,
    embedderVersion: "v",
    delegate: "GPU",
    broken: null as Error | null,
    closed: false,
    look: async () => {
      if (e.broken) throw e.broken;
      return { persons: [person], ms: 1, model: "pose" as const, at: 0 };
    },
    embed: async () => null,
    embedLights: async () => null,
    close: () => void (e.closed = true),
  };
  return e satisfies Engine;
}

describe("LastingKit", () => {
  afterEach(() => vi.restoreAllMocks());

  async function setup() {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const made: ReturnType<typeof engine>[] = [];
    const kit = await LastingKit.create(async (worker) => {
      made.push(engine(worker));
      return made.at(-1)!;
    });
    return { kit, made };
  }

  it("replaces a dead worker, and the people it finds get new numbers", async () => {
    const { kit, made } = await setup();
    const before = (await kit.look(video)).persons[0]!.trackId;
    made[0]!.broken = new KitFailure("no answer", true);
    await expect(kit.look(video)).rejects.toThrow("no answer");
    const after = (await kit.look(video)).persons[0]!.trackId;
    expect(made).toHaveLength(2);
    expect(made[0]!.closed).toBe(true);
    expect(after).not.toBe(before);
  });

  it("forgives a single failed look, but not three in a row", async () => {
    const { kit, made } = await setup();
    made[0]!.broken = new KitFailure("hiccup", false);
    await expect(kit.look(video)).rejects.toThrow();
    made[0]!.broken = null;
    await kit.look(video);
    made[0]!.broken = new KitFailure("GPU context lost", false);
    for (let i = 0; i < 2; i++) await expect(kit.look(video)).rejects.toThrow();
    expect(made).toHaveLength(1);
    await expect(kit.look(video)).rejects.toThrow();
    await kit.look(video);
    expect(made).toHaveLength(2);
  });

  it("does not blame the AI for a camera that gives no picture", async () => {
    const { kit, made } = await setup();
    made[0]!.broken = new Error("no frame");
    for (let i = 0; i < 5; i++) await expect(kit.look(video)).rejects.toThrow("no frame");
    expect(made).toHaveLength(1);
  });

  it("moves to the page after losing several workers", async () => {
    const { kit, made } = await setup();
    for (let i = 0; i < 3; i++) {
      made.at(-1)!.broken = new KitFailure("gone", true);
      await expect(kit.look(video)).rejects.toThrow();
      await kit.look(video);
    }
    expect(made.map((e) => e.threaded)).toEqual([true, true, true, false]);
  });
});
