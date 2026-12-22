import { PoseLandmarker } from "@mediapipe/tasks-vision";
import { ASSETS, modelCanvas, visionFileset, type Delegate } from "./assets.js";
import { BodyDetector } from "./body.js";
import { nextRoi } from "./roi.js";
import { sizeOf, type Frame } from "./surface.js";
import { PersonTracker, type Detected } from "./tracker.js";
import type { Person, Point } from "./types.js";
import { findNear, toPerson } from "./zones.js";

export interface Detection {
  persons: Person[];
  ms: number;
  /** Which model ran on this frame. */
  model: "pose" | "body";
}

const CENTER: Point = { x: 0.5, y: 0.5 };

/**
 * Which model gets this frame: never both, so a frame costs about what it did with one model. While the pose model
 * holds the person in the crosshair it keeps most frames, and the body detector checks in now and then; when it holds
 * nobody there, the two take turns.
 */
export function pickModel(frame: number, poseHoldsAim: boolean): "pose" | "body" {
  return frame % (poseHoldsAim ? 5 : 2) === 1 ? "body" : "pose";
}

/**
 * Finds people with two models that fail in different places (ADR 0007) and tracks them over time:
 * MediaPipe Pose Landmarker lite gives exact head / torso / limb zones but starts from a visible face; the body
 * detector finds people behind their phones, from the back and far away, with estimated zones.
 */
export class PersonDetector {
  private readonly tracker: PersonTracker;
  private frame = 0;
  private bodyTurn = 0;

  private constructor(
    private readonly landmarker: PoseLandmarker,
    private readonly body: BodyDetector | null,
    readonly delegate: Delegate,
  ) {
    this.tracker = new PersonTracker(body !== null);
  }

  /** Tries the requested delegate and falls back to CPU if the GPU path fails (some iOS versions). */
  static async create(delegate: Delegate, maxPersons = 4): Promise<PersonDetector> {
    const fs = await visionFileset();
    const make = (d: Delegate) =>
      PoseLandmarker.createFromOptions(fs, {
        canvas: modelCanvas(),
        baseOptions: { modelAssetPath: ASSETS.poseModel, delegate: d },
        runningMode: "VIDEO",
        numPoses: maxPersons,
        // Below the 0.5 defaults: a half-hidden face scores low, and the tracker and re-ID filter false alarms.
        minPoseDetectionConfidence: 0.35,
        minPosePresenceConfidence: 0.4,
        minTrackingConfidence: 0.4,
      });
    let used = delegate;
    let landmarker: PoseLandmarker;
    try {
      landmarker = await make(delegate);
    } catch (e) {
      if (delegate === "CPU") throw e;
      console.warn("GPU delegate failed, falling back to CPU", e);
      used = "CPU";
      landmarker = await make("CPU");
    }
    // The game still works on the pose model alone, only with more missed people.
    const body = await BodyDetector.create(used).catch((e: unknown) => {
      console.warn("body detector unavailable, using pose only", e);
      return null;
    });
    return new PersonDetector(landmarker, body, used);
  }

  /** `timestampMs` must grow from call to call. */
  detect(frame: Frame, timestampMs: number): Detection {
    const t0 = performance.now();
    const { w, h } = sizeOf(frame);
    const known = this.tracker.persons(timestampMs);
    const aimed = known[findNear(known, CENTER)];
    const model = this.body ? pickModel(this.frame++, this.tracker.poseHolds(aimed?.trackId)) : "pose";
    if (model === "body") {
      const roi = nextRoi(this.bodyTurn++, known, w, h);
      this.tracker.update("body", this.body!.detect(frame, roi), timestampMs, roi);
    } else {
      this.tracker.update("pose", this.poses(frame, w / h, timestampMs), timestampMs);
    }
    return { persons: this.tracker.persons(timestampMs), ms: performance.now() - t0, model };
  }

  private poses(frame: Frame, aspect: number, timestampMs: number): Detected[] {
    const res = this.landmarker.detectForVideo(frame, timestampMs);
    return res.landmarks
      .map((lms) => toPerson(lms.map((l) => ({ x: l.x, y: l.y, visibility: l.visibility ?? 0 })), aspect))
      .filter((p): p is Person => p !== null)
      .map((person) => ({ person, score: 1 }));
  }

  close(): void {
    this.landmarker.close();
    this.body?.close();
  }
}
