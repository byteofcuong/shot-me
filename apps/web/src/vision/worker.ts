/// <reference lib="webworker" />
import { VisionCore, type CoreInfo, type LookResult } from "./core.js";
import type { Person } from "./types.js";

/** Page → worker. Frames stay on the phone: this only moves pixels between threads of the same page (ontology I5). */
export type VisionRequest =
  | { kind: "load"; seq: number }
  | { kind: "look"; seq: number; frame: ImageBitmap; at: number }
  | { kind: "embed"; seq: number; person: Person; lights?: boolean };

export type VisionReply = { seq: number } & (
  | { kind: "loaded"; info: CoreInfo }
  | { kind: "looked"; result: LookResult }
  | { kind: "embedded"; vectors: Float32Array[] | null }
  | { kind: "failed"; error: string }
);

const scope = self as unknown as DedicatedWorkerGlobalScope;
let core: VisionCore | null = null;
/** The frame of the latest look, kept so that a person found on it can still be described. */
let frame: ImageBitmap | null = null;

async function answer(m: VisionRequest): Promise<VisionReply> {
  if (m.kind === "load") {
    core = await VisionCore.create();
    return { kind: "loaded", seq: m.seq, info: core.info };
  }
  if (!core) throw new Error("not loaded");
  if (m.kind === "look") {
    frame?.close();
    frame = m.frame;
    return { kind: "looked", seq: m.seq, result: core.look(frame, m.at) };
  }
  if (!frame) return { kind: "embedded", seq: m.seq, vectors: null };
  const vectors = m.lights ? core.embedLights(frame, m.person) : [core.embed(frame, m.person)];
  return { kind: "embedded", seq: m.seq, vectors };
}

scope.onmessage = (e: MessageEvent<VisionRequest>) => {
  const { seq } = e.data;
  answer(e.data).then(
    (reply) => scope.postMessage(reply),
    (err: unknown) => scope.postMessage({ kind: "failed", seq, error: String(err) } satisfies VisionReply),
  );
};
