import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/** Reflections and lights for the guns: the same for the game view and the shop pictures. */
export function lightScene(renderer: THREE.WebGLRenderer, scene: THREE.Scene): () => void {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.03);
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.75;
  const key = new THREE.DirectionalLight(0xffffff, 3.4);
  key.position.set(-0.6, 1.4, 0.7);
  const rim = new THREE.DirectionalLight(0xffffff, 2.6);
  rim.position.set(1.2, 0.5, -0.8);
  scene.add(key, rim);
  return () => env.dispose();
}

export function gunRenderer(canvas?: HTMLCanvasElement, preserve = false): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({
    ...(canvas && { canvas }),
    alpha: true,
    antialias: true,
    powerPreference: "high-performance",
    preserveDrawingBuffer: preserve,
  });
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1;
  r.setClearColor(0, 0);
  // Asking for shader errors makes the page wait for the graphics driver.
  r.debug.checkShaderErrors = import.meta.env.DEV;
  return r;
}
