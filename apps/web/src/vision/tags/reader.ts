import type { Tag } from "./types.js";
import type { TagRequest, TagResponse } from "./worker.js";

/** Long side of the frame sent to the worker: the camera's own 1280, never upscaled. */
const MAX_SIDE = 1280;

/**
 * Reads AprilTags from the video in a Web Worker (ontology: frames never leave the phone; this only moves
 * pixels between threads of the same page). One request at a time: callers during a read share its result.
 */
export class TagReader {
  private readonly worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  private readonly canvas = document.createElement("canvas");
  private readonly ctx = this.canvas.getContext("2d", { willReadFrequently: true })!;
  private seq = 0;
  private pending: Promise<Tag[]> | null = null;
  private readonly waiting = new Map<number, { resolve: (t: Tag[]) => void; reject: (e: Error) => void }>();
  /** Last detection time in the worker, ms (for the debug overlay and FPS budgeting). */
  lastMs = 0;

  constructor() {
    this.worker.onmessage = (e: MessageEvent<TagResponse>) => {
      const w = this.waiting.get(e.data.seq);
      if (!w) return;
      this.waiting.delete(e.data.seq);
      if ("error" in e.data) w.reject(new Error(e.data.error));
      else {
        this.lastMs = e.data.ms;
        w.resolve(e.data.tags);
      }
    };
  }

  read(video: HTMLVideoElement): Promise<Tag[]> {
    if (this.pending) return this.pending;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return Promise.resolve([]);
    const scale = Math.min(1, MAX_SIDE / Math.max(vw, vh));
    const w = Math.round(vw * scale);
    const h = Math.round(vh * scale);
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.ctx.drawImage(video, 0, 0, w, h);
    const { data } = this.ctx.getImageData(0, 0, w, h);
    const seq = ++this.seq;
    const request: TagRequest = { seq, width: w, height: h, buffer: data.buffer };
    this.pending = new Promise<Tag[]>((resolve, reject) => {
      this.waiting.set(seq, { resolve, reject });
      this.worker.postMessage(request, [data.buffer]);
    }).finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  close(): void {
    this.worker.terminate();
    for (const w of this.waiting.values()) w.reject(new Error("closed"));
    this.waiting.clear();
  }
}
