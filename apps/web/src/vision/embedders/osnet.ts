import { l2normalize } from "@shot-me/shared";
import { ASSETS } from "../assets.js";
import { CROP_H, CROP_W } from "../crop.js";
import type { Embedder } from "./types.js";

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/**
 * OSNet person re-ID (Torchreid), ONNX, input 1x3x256x128 with ImageNet normalisation, output 512-d.
 * The model file is optional (see docs/field-test.md): returns null when it is not deployed.
 */
export async function createOsnetEmbedder(): Promise<Embedder | null> {
  const head = await fetch(ASSETS.osnetModel, { method: "HEAD" }).catch(() => null);
  // Dev servers answer unknown paths with index.html, so check the content type too.
  if (!head?.ok || head.headers.get("content-type")?.includes("text/html")) return null;
  const ort = await import("onnxruntime-web/wasm");
  ort.env.wasm.numThreads = 1; // threads need cross-origin isolation, which iOS PWAs rarely get
  const session = await ort.InferenceSession.create(ASSETS.osnetModel, { executionProviders: ["wasm"] });
  const inputName = session.inputNames[0]!;
  const outputName = session.outputNames[0]!;

  return {
    id: "osnet",
    version: "osnet-x0_25-v1",
    async embed(crop) {
      const px = crop.ctx.getImageData(0, 0, CROP_W, CROP_H).data; // synchronous read, see Embedder
      const plane = CROP_W * CROP_H;
      const input = new Float32Array(3 * plane);
      for (let i = 0; i < plane; i++) {
        for (let c = 0; c < 3; c++) input[c * plane + i] = (px[i * 4 + c]! / 255 - MEAN[c]!) / STD[c]!;
      }
      const out = await session.run({ [inputName]: new ort.Tensor("float32", input, [1, 3, CROP_H, CROP_W]) });
      return l2normalize(out[outputName]!.data as Float32Array);
    },
    close: () => void session.release(),
  };
}
