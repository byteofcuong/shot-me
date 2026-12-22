import { ObjectDetector } from "@mediapipe/tasks-vision";
import { ASSETS, visionFileset, type Delegate } from "./assets.js";
import { cutByRoi, fromRoi, type Roi } from "./roi.js";
import type { Detected } from "./tracker.js";
import { bodyPerson } from "./zones.js";

const INPUT = 320; // EfficientDet-Lite0
const MIN_SCORE = 0.32;

/**
 * Whole-body person detector (EfficientDet-Lite0, COCO "person"). It knows people by their silhouette, so it finds
 * those the pose model cannot start on: that one looks for a face first (ADR 0007).
 */
export class BodyDetector {
  private readonly canvas = document.createElement("canvas");
  private readonly ctx: CanvasRenderingContext2D;

  private constructor(private readonly task: ObjectDetector) {
    this.canvas.width = INPUT;
    this.canvas.height = INPUT;
    this.ctx = this.canvas.getContext("2d")!;
  }

  static async create(delegate: Delegate): Promise<BodyDetector> {
    const fs = await visionFileset();
    const make = (d: Delegate) =>
      ObjectDetector.createFromOptions(fs, {
        baseOptions: { modelAssetPath: ASSETS.bodyModel, delegate: d },
        runningMode: "IMAGE",
        categoryAllowlist: ["person"],
        scoreThreshold: MIN_SCORE,
        maxResults: 6,
      });
    try {
      return new BodyDetector(await make(delegate));
    } catch (e) {
      if (delegate === "CPU") throw e;
      return new BodyDetector(await make("CPU"));
    }
  }

  detect(video: HTMLVideoElement, roi: Roi): Detected[] {
    const [vw, vh] = [video.videoWidth, video.videoHeight];
    const [rw, rh] = [roi.w * vw, roi.h * vh];
    // Letterbox: people keep their proportions.
    const k = INPUT / Math.max(rw, rh);
    const [w, h] = [rw * k, rh * k];
    this.ctx.fillStyle = "#808080";
    this.ctx.fillRect(0, 0, INPUT, INPUT);
    this.ctx.drawImage(video, roi.x * vw, roi.y * vh, rw, rh, 0, 0, w, h);
    const out: Detected[] = [];
    for (const d of this.task.detect(this.canvas).detections) {
      const b = d.boundingBox;
      if (!b) continue;
      const inRoi = { x: b.originX / w, y: b.originY / h, w: b.width / w, h: b.height / h };
      const cut = cutByRoi(inRoi, roi);
      const box = fromRoi(inRoi, roi);
      if (box.w <= 0 || box.h <= 0) continue;
      out.push({
        person: bodyPerson(box, vw / vh),
        // Only part of the person was visible to this pass: let a better pass confirm it.
        score: (d.categories[0]?.score ?? 0) * (cut ? 0.75 : 1),
      });
    }
    return out;
  }

  close(): void {
    this.task.close();
  }
}
