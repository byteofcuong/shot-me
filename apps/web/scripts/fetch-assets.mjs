// Copies runtime wasm from node_modules and downloads ML models into public/ so the game is self-hosted
// (no CDN needed while playing). Idempotent: skips files already present.
import { copyFile, mkdir, stat, writeFile, readdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = join(root, "public");

const MODELS = [
  {
    file: "pose_landmarker_lite.task",
    url: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
    license: "Apache-2.0 (Google MediaPipe)",
  },
  {
    file: "efficientdet_lite0.tflite",
    url: "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/latest/efficientdet_lite0.tflite",
    license: "Apache-2.0 (Google MediaPipe)",
  },
  {
    file: "mobilenet_v3_small.tflite",
    url: "https://storage.googleapis.com/mediapipe-models/image_embedder/mobilenet_v3_small/float32/latest/mobilenet_v3_small.tflite",
    license: "Apache-2.0 (Google MediaPipe)",
  },
];

const exists = (p) => stat(p).then(() => true, () => false);

async function copyDir(src, dst, filter) {
  await mkdir(dst, { recursive: true });
  for (const f of await readdir(src)) {
    if (!filter(f)) continue;
    const to = join(dst, f);
    if (!(await exists(to))) await copyFile(join(src, f), to);
  }
}

// Workspace packages are symlinked under node_modules; their package.json may not be in "exports".
const pkgDir = (name) => join(root, "node_modules", name);
const mpWasm = join(pkgDir("@mediapipe/tasks-vision"), "wasm");
await copyDir(mpWasm, join(pub, "mediapipe", "wasm"), (f) => f.startsWith("vision_wasm_module_internal."));

// onnxruntime-web wasm is emitted by Vite from the package itself (lazy-loaded only when OSNet is deployed).

await mkdir(join(pub, "models"), { recursive: true });
for (const m of MODELS) {
  const to = join(pub, "models", m.file);
  if (await exists(to)) continue;
  process.stdout.write(`downloading ${m.file} ... `);
  const res = await fetch(m.url);
  if (!res.ok) throw new Error(`${m.url}: HTTP ${res.status}`);
  await writeFile(to, Buffer.from(await res.arrayBuffer()));
  console.log("ok");
}
await writeFile(
  join(pub, "models", "LICENSES.txt"),
  MODELS.map((m) => `${m.file}: ${m.license} — ${m.url}`).join("\n") +
    "\nosnet_x0_25.onnx (optional, not downloaded): MIT (Torchreid / KaiyangZhou) — export yourself, see docs/field-test.md\n",
);
