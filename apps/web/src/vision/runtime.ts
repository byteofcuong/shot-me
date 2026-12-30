import type { CoreInfo, LookResult } from "./core.js";
import type { Look } from "./timeline.js";
import type { Person } from "./types.js";
import type { VisionReply, VisionRequest } from "./worker.js";

export type Sighting = Look & Omit<LookResult, "persons">;

/** What the screens see of the AI. Calls are answered in order; `embed` describes a person found by the last `look`. */
export interface VisionKit extends CoreInfo {
  /** Where the models run. On the page they hold up everything else, so callers should ask less often. */
  readonly threaded: boolean;
  look(video: HTMLVideoElement): Promise<Sighting>;
  embed(person: Person): Promise<Float32Array | null>;
  /** For a profile: the person as seen, then as other light would show them. */
  embedLights(person: Person): Promise<Float32Array[] | null>;
}

/** One place where the models run. `KitFailure` from it means the AI itself is in trouble, not the camera. */
export interface Engine extends VisionKit {
  close(): void;
}

export class KitFailure extends Error {
  constructor(
    message: string,
    readonly dead: boolean,
  ) {
    super(message);
  }
}

const LOAD_MS = 60_000;
/** Loading runs every model once, so a look is quick; a hot, busy phone still gets plenty of time. */
const REPLY_MS = 8_000;
/** Failed looks in a row before the AI is started again. */
const MAX_FAILURES = 3;
/** Workers lost before the models move to the page for good. */
const MAX_WORKERS = 3;

type Request = VisionRequest extends infer R ? (R extends unknown ? Omit<R, "seq"> : never) : never;

/** Talks to vision/worker. */
class WorkerKit implements Engine {
  readonly threaded = true;
  embedderVersion = "";
  delegate = "";
  private readonly worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  private seq = 0;
  private readonly waiting = new Map<number, { resolve(r: VisionReply): void; reject(e: Error): void }>();

  static async create(): Promise<WorkerKit> {
    const kit = new WorkerKit();
    try {
      const r = await kit.ask({ kind: "load" }, [], LOAD_MS);
      if (r.kind === "loaded") Object.assign(kit, r.info);
      return kit;
    } catch (e) {
      kit.worker.terminate();
      throw e;
    }
  }

  private constructor() {
    this.worker.onmessage = (e: MessageEvent<VisionReply>) => {
      const w = this.waiting.get(e.data.seq);
      this.waiting.delete(e.data.seq);
      if (e.data.kind === "failed") w?.reject(new KitFailure(e.data.error, false));
      else w?.resolve(e.data);
    };
    this.worker.onerror = (e) => {
      for (const w of this.waiting.values()) w.reject(new KitFailure(e.message || "vision worker failed", true));
      this.waiting.clear();
    };
  }

  close(): void {
    this.worker.terminate();
    for (const w of this.waiting.values()) w.reject(new KitFailure("vision worker closed", true));
    this.waiting.clear();
  }

  private ask(request: Request, transfer: Transferable[], ms = REPLY_MS): Promise<VisionReply> {
    const seq = ++this.seq;
    return new Promise((resolve, reject) => {
      let start = performance.now();
      const expire = () => {
        // The phone was asleep or the app in the background, and the worker with it: it gets its time again.
        if (performance.now() - start > ms + 1000) {
          start = performance.now();
          timer = setTimeout(expire, ms);
          return;
        }
        this.waiting.delete(seq);
        reject(new KitFailure("vision worker does not answer", true));
      };
      let timer = setTimeout(expire, ms);
      const settle = <T>(f: (v: T) => void) => (v: T) => {
        clearTimeout(timer);
        f(v);
      };
      this.waiting.set(seq, { resolve: settle(resolve), reject: settle(reject) });
      this.worker.postMessage({ ...request, seq }, transfer);
    });
  }

  async look(video: HTMLVideoElement): Promise<Sighting> {
    const at = performance.now();
    const frame = await createImageBitmap(video);
    const r = await this.ask({ kind: "look", frame, at }, [frame]);
    if (r.kind !== "looked") throw new Error("unexpected reply");
    return { ...r.result, at };
  }

  async embed(person: Person): Promise<Float32Array | null> {
    const r = await this.ask({ kind: "embed", person }, []);
    return r.kind === "embedded" ? (r.vectors?.[0] ?? null) : null;
  }

  async embedLights(person: Person): Promise<Float32Array[] | null> {
    const r = await this.ask({ kind: "embed", person, lights: true }, []);
    return r.kind === "embedded" ? r.vectors : null;
  }
}

async function pageKit(): Promise<Engine> {
  const { VisionCore } = await import("./core.js");
  const core = await VisionCore.create();
  let video: HTMLVideoElement | null = null;
  return {
    ...core.info,
    threaded: false,
    look: async (v) => {
      video = v;
      const at = performance.now();
      try {
        return { ...core.look(v, at), at };
      } catch (e) {
        throw new KitFailure(String(e), false);
      }
    },
    embed: async (person) => video && core.embed(video, person),
    embedLights: async (person) => video && core.embedLights(video, person),
    close: () => core.close(),
  };
}

/** WebGL in a worker needs OffscreenCanvas: Chrome, and Safari from iOS 17. Older phones run the models on the page. */
function canUseWorker(): boolean {
  try {
    if (typeof Worker === "undefined" || typeof createImageBitmap === "undefined") return false;
    return new OffscreenCanvas(1, 1).getContext("webgl2") !== null;
  } catch {
    return false;
  }
}

async function start(worker: boolean): Promise<Engine> {
  if (worker && canUseWorker()) {
    try {
      return await WorkerKit.create();
    } catch (e) {
      console.warn("vision worker unavailable, running the AI on the page", e);
    }
  }
  return pageKit();
}

/**
 * Starts the AI again when it stops working: a phone may take the worker or its GPU away in the middle of a match.
 * `begin` is a parameter for the tests.
 */
export class LastingKit implements VisionKit {
  private failures = 0;
  private starts = 1;
  private restart: Promise<void> | null = null;

  private constructor(
    private engine: Engine,
    private readonly begin: (worker: boolean) => Promise<Engine>,
  ) {}

  static async create(begin = start): Promise<LastingKit> {
    return new LastingKit(await begin(true), begin);
  }

  get threaded(): boolean {
    return this.engine.threaded;
  }
  get embedderVersion(): string {
    return this.engine.embedderVersion;
  }
  get delegate(): string {
    return this.engine.delegate;
  }

  async look(video: HTMLVideoElement): Promise<Sighting> {
    await this.restart;
    try {
      const look = await this.engine.look(video);
      this.failures = 0;
      // Every start counts people from 1 again; a stranger must not inherit the looks remembered under an old number.
      const base = this.starts * 1e6;
      return { ...look, persons: look.persons.map((p) => (p.trackId === undefined ? p : { ...p, trackId: base + p.trackId })) };
    } catch (e) {
      if (e instanceof KitFailure && (e.dead || ++this.failures >= MAX_FAILURES)) this.renew(e);
      throw e;
    }
  }

  async embed(person: Person): Promise<Float32Array | null> {
    await this.restart;
    return this.engine.embed(person);
  }

  async embedLights(person: Person): Promise<Float32Array[] | null> {
    await this.restart;
    return this.engine.embedLights(person);
  }

  private renew(why: Error): void {
    if (this.restart) return;
    console.warn("starting the AI again", why);
    this.failures = 0;
    this.engine.close();
    this.restart = this.begin(this.starts < MAX_WORKERS)
      .then(
        (engine) => {
          this.engine = engine;
          this.starts++;
        },
        // The closed engine fails the next looks, which tries again.
        (e: unknown) => console.error("the AI did not start again", e),
      )
      .finally(() => (this.restart = null));
  }
}

let kit: Promise<VisionKit> | null = null;

/**
 * Loads the person detector and the game embedder once per page and shares them (scanning now, shooting later). Safe
 * to call early, without a user gesture: it only downloads and compiles models.
 * A failed load is forgotten so the next call retries.
 */
export function loadVision(): Promise<VisionKit> {
  if (!kit) {
    kit = LastingKit.create();
    kit.catch(() => {
      kit = null;
    });
  }
  return kit;
}
