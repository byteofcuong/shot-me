import { FilesetResolver } from "@mediapipe/tasks-vision";

const base = import.meta.env.BASE_URL;

export const ASSETS = {
  mediapipeWasm: `${base}mediapipe/wasm`,
  poseModel: `${base}models/pose_landmarker_lite.task`,
  bodyModel: `${base}models/efficientdet_lite0.tflite`,
  mobilenetModel: `${base}models/mobilenet_v3_small.tflite`,
  osnetModel: `${base}models/osnet_x0_25.onnx`,
};

type Fileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
let fileset: Promise<Fileset> | null = null;

export function visionFileset(): Promise<Fileset> {
  fileset ??= FilesetResolver.forVisionTasks(ASSETS.mediapipeWasm);
  return fileset;
}

export type Delegate = "GPU" | "CPU";
