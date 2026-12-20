/// <reference lib="webworker" />
import { detectTags } from "./detect.js";
import type { Tag } from "./types.js";

export interface TagRequest {
  seq: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
}
export type TagResponse = { seq: number; tags: Tag[]; ms: number } | { seq: number; error: string };

self.onmessage = (e: MessageEvent<TagRequest>) => {
  const { seq, width, height, buffer } = e.data;
  const t0 = performance.now();
  try {
    const tags = detectTags(width, height, new Uint8ClampedArray(buffer));
    (self as unknown as Worker).postMessage({ seq, tags, ms: performance.now() - t0 } satisfies TagResponse);
  } catch (err) {
    (self as unknown as Worker).postMessage({ seq, error: String(err) } satisfies TagResponse);
  }
};
