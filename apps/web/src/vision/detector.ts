import { PoseLandmarker } from "@mediapipe/tasks-vision";
import { ASSETS, visionFileset, type Delegate } from "./assets.js";
import type { Person } from "./types.js";
import { toPerson } from "./zones.js";

export interface Detection {
  persons: Person[];
  ms: number;
}

/** Person detection + 33-point pose for up to `maxPersons` people (MediaPipe Pose Landmarker lite). */
export class PoseDetector {
  private constructor(
    private readonly landmarker: PoseLandmarker,
    readonly delegate: Delegate,
  ) {}

  /** Tries the requested delegate and falls back to CPU if the GPU path fails (some iOS versions). */
  static async create(delegate: Delegate, maxPersons = 4): Promise<PoseDetector> {
    const fs = await visionFileset();
    const make = (d: Delegate) =>
      PoseLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: ASSETS.poseModel, delegate: d },
        runningMode: "VIDEO",
        numPoses: maxPersons,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    try {
      return new PoseDetector(await make(delegate), delegate);
    } catch (e) {
      if (delegate === "CPU") throw e;
      console.warn("GPU delegate failed, falling back to CPU", e);
      return new PoseDetector(await make("CPU"), "CPU");
    }
  }

  detect(video: HTMLVideoElement, timestampMs: number): Detection {
    const t0 = performance.now();
    const res = this.landmarker.detectForVideo(video, timestampMs);
    const persons = res.landmarks
      .map((lms) => toPerson(lms.map((l) => ({ x: l.x, y: l.y, visibility: l.visibility ?? 0 }))))
      .filter((p): p is Person => p !== null);
    return { persons, ms: performance.now() - t0 };
  }

  close(): void {
    this.landmarker.close();
  }
}
