import { ImageEmbedder } from "@mediapipe/tasks-vision";
import { l2normalize } from "@shot-me/shared";
import { ASSETS, modelCanvas, visionFileset, type Delegate } from "../assets.js";
import type { Embedder } from "./types.js";

/** Generic image embedding (MobileNetV3 small, ImageNet). Not trained for re-ID; a baseline. */
export async function createMobilenetEmbedder(delegate: Delegate): Promise<Embedder> {
  const fs = await visionFileset();
  const make = (d: Delegate) =>
    ImageEmbedder.createFromOptions(fs, {
      canvas: modelCanvas(),
      baseOptions: { modelAssetPath: ASSETS.mobilenetModel, delegate: d },
      runningMode: "IMAGE",
      l2Normalize: true,
    });
  let task: ImageEmbedder;
  try {
    task = await make(delegate);
  } catch (e) {
    if (delegate === "CPU") throw e;
    task = await make("CPU");
  }
  return {
    id: "mobilenet",
    version: "mnv3s-imagenet-v1",
    embed(crop) {
      const v = task.embed(crop.canvas).embeddings[0]?.floatEmbedding ?? [];
      return l2normalize(v);
    },
    close: () => task.close(),
  };
}
