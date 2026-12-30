import { gpuLost } from "./assets.js";
import { cropPerson } from "./crop.js";
import { PersonDetector } from "./detector.js";
import { createGameEmbedder } from "./embedders/combo.js";
import type { Embedder } from "./embedders/types.js";
import { makeSurface, type Frame } from "./surface.js";
import type { Person } from "./types.js";
import { bodyPerson } from "./zones.js";

export interface CoreInfo {
  embedderVersion: string;
  delegate: string;
}

export interface LookResult {
  persons: Person[];
  /** Time the models took. */
  ms: number;
  model: "pose" | "body";
}

/** The game's models, wherever they run: in the vision worker, or on the page when that is not possible. */
export class VisionCore {
  private ts = 0;

  private constructor(
    private readonly detector: PersonDetector,
    private readonly embedder: Embedder,
  ) {}

  static async create(): Promise<VisionCore> {
    const detector = await PersonDetector.create("GPU", 4);
    const core = new VisionCore(detector, createGameEmbedder());
    await core.warmUp().catch((e: unknown) => console.warn("AI warm-up failed", e));
    return core;
  }

  /**
   * Every model compiles its GPU programs on first use, which takes seconds on some phones. Done here, while the
   * player still sees "loading", it cannot freeze the first scan or be mistaken for a dead worker.
   */
  private async warmUp(): Promise<void> {
    const { canvas, ctx } = makeSurface(180, 320);
    ctx.fillRect(0, 0, 180, 320);
    const blank = await createImageBitmap(canvas);
    // Two looks: the models take turns.
    this.look(blank, 0);
    this.look(blank, 0);
    this.embed(blank, bodyPerson({ x: 0.3, y: 0.1, w: 0.4, h: 0.8 }, 180 / 320));
    blank.close();
  }

  get info(): CoreInfo {
    return { embedderVersion: this.embedder.version, delegate: this.detector.delegate };
  }

  look(frame: Frame, at: number): LookResult {
    if (gpuLost()) throw new Error("GPU context lost");
    this.ts = Math.max(this.ts + 1, at); // the models need strictly growing timestamps
    return this.detector.detect(frame, this.ts);
  }

  embed(frame: Frame, person: Person): Float32Array {
    const v = this.embedder.embed(cropPerson(frame, person));
    if (v instanceof Promise) throw new Error("the game embedder must be synchronous");
    return v;
  }

  /** For a profile: the person as seen, then as other light would show them. */
  embedLights(frame: Frame, person: Person): Float32Array[] {
    const crop = cropPerson(frame, person);
    return this.embedder.lights?.(crop) ?? [this.embed(frame, person)];
  }

  close(): void {
    this.detector.close();
    this.embedder.close?.();
  }
}
