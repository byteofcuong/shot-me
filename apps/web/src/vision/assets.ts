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

/**
 * The wasm loader, shared by every model. MediaPipe wants to load it again for each model and throws its copy away
 * after use, but a browser runs an ES module only once, so the second model would fail. It is therefore loaded here
 * and offered to MediaPipe for good. The module build is the only one a module worker can load; it works on the page too.
 */
async function loadFileset(): Promise<Fileset> {
  const files = await FilesetResolver.forVisionTasks(ASSETS.mediapipeWasm, true);
  const url = new URL(files.wasmLoaderPath, self.location.href).href;
  const loader = (await import(/* @vite-ignore */ url)) as { default: unknown };
  Object.defineProperty(self, "ModuleFactory", { configurable: true, get: () => loader.default, set: () => {} });
  return { ...files, wasmLoaderPath: "" };
}

export function visionFileset(): Promise<Fileset> {
  fileset ??= loadFileset().catch((e: unknown) => {
    fileset = null;
    throw e;
  });
  return fileset;
}

let lostGpu = false;
/** True once the phone took the GPU away from a model (iOS does that under memory pressure): it finds nobody any more. */
export const gpuLost = () => lostGpu;

/** The canvas a model computes on, watched for the loss of its GPU context. */
export function modelCanvas(): HTMLCanvasElement | OffscreenCanvas {
  const canvas = typeof document === "undefined" ? new OffscreenCanvas(1, 1) : document.createElement("canvas");
  lostGpu = false;
  canvas.addEventListener("webglcontextlost", () => (lostGpu = true));
  return canvas;
}

export type Delegate = "GPU" | "CPU";
