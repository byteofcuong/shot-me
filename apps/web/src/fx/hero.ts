import type { Mask, TeamId } from "@shot-me/shared";
import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import cone from "../assets/players/cone.glb?url";
import lens from "../assets/players/lens.glb?url";
import plain from "../assets/players/plain.glb?url";
import slit from "../assets/players/slit.glb?url";

const MODELS: Record<Mask, string> = { cone, plain, slit, lens };
const TEAM_PAINT: Record<TeamId, string> = { red: "#ff2408", blue: "#0f5cff" };
/** Grey level, roughness, metalness of each material in the models (tools/key-art/member.py). */
const FINISH: Record<string, [number, number, number]> = {
  suit: [0.034, 0.74, 0],
  glove: [0.034, 0.8, 0],
  ink: [0.018, 0.3, 0],
  gun: [0.06, 0.34, 0.55],
  sole: [0.012, 0.8, 0],
  glass: [0.004, 0.04, 0],
};
const REST_YAW = 0.35;
const TURN_PER_PX = 0.011;
const FOV = 16;

/** A dark room with a few soft boxes: all that a glossy helmet shows. */
function studio(renderer: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0.05, 0.052, 0.06);
  const box = (x: number, y: number, z: number, w: number, h: number, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    m.material.color.setScalar(power);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  box(-4, 4, 5, 3.2, 3.2, 9);
  box(5.5, 2, -1.5, 1.6, 5, 12);
  box(-5.5, 1.5, -2.5, 1.4, 5, 8);
  box(0, 7, 0, 4, 4, 2.5);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(room, 0.015);
  pmrem.dispose();
  room.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      (o.geometry as THREE.BufferGeometry).dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  return texture;
}

/** The player on the home screen: drag sideways to turn. Draws only when something moved. */
export class Hero {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 30);
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly loaded = new Map<Mask, Promise<THREE.Object3D>>();
  private readonly paint: THREE.MeshPhysicalMaterial;
  private readonly calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly resize: ResizeObserver;
  private readonly off = new AbortController();
  private shown: THREE.Object3D | null = null;
  private wanted: Mask | null = null;
  private yaw = REST_YAW;
  private speed = 0;
  private spin = 0;
  private dragX: number | null = null;
  private frame = 0;

  /** Throws where there is no WebGL. */
  constructor(private readonly stage: HTMLElement, canvas: HTMLCanvasElement, team: TeamId) {
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.scene.environment = studio(this.renderer);
    const key = new THREE.DirectionalLight(0xffffff, 2.8);
    key.position.set(-3.4, 3.2, 1.6);
    const rim = new THREE.DirectionalLight(0xffffff, 4.2);
    rim.position.set(3.4, 2.2, -1.2);
    this.scene.add(key, rim);
    this.paint = new THREE.MeshPhysicalMaterial({
      color: TEAM_PAINT[team],
      vertexColors: true,
      roughness: 0.34,
      clearcoat: 0.8,
      clearcoatRoughness: 0.08,
      side: THREE.DoubleSide,
    });
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(stage);
    this.listen();
  }

  /** Swaps the player. Resolves once this one is on screen, or at once if another was asked for meanwhile. */
  async show(mask: Mask): Promise<void> {
    this.wanted = mask;
    const model = await this.load(mask);
    if (this.wanted !== mask || this.off.signal.aborted) return;
    const first = this.shown === null;
    if (this.shown) this.scene.remove(this.shown);
    this.shown = model;
    this.scene.add(model);
    this.yaw = REST_YAW;
    this.speed = 0;
    this.spin = this.calm ? 0 : first ? REST_YAW : 1.4;
    this.draw();
  }

  dispose(): void {
    this.off.abort();
    this.resize.disconnect();
    cancelAnimationFrame(this.frame);
    for (const p of this.loaded.values())
      void p.then(
        (o) =>
          o.traverse((m) => {
            if (!(m instanceof THREE.Mesh)) return;
            (m.geometry as THREE.BufferGeometry).dispose();
            (m.material as THREE.Material).dispose();
          }),
        () => undefined,
      );
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private load(mask: Mask): Promise<THREE.Object3D> {
    let model = this.loaded.get(mask);
    if (!model) {
      model = this.loader.loadAsync(MODELS[mask]).then(({ scene }) => {
        const root = new THREE.Group();
        root.add(scene);
        scene.traverse((o) => {
          if (o instanceof THREE.Mesh) o.material = this.finish(o.material as THREE.MeshStandardMaterial);
        });
        return root;
      });
      this.loaded.set(mask, model);
      model.catch(() => this.loaded.delete(mask)); // offline now is not offline for ever
    }
    return model;
  }

  private finish(m: THREE.MeshStandardMaterial): THREE.Material {
    if (m.name === "paint") return this.paint;
    const [grey, roughness, metalness] = FINISH[m.name] ?? FINISH.ink!;
    m.color.setScalar(grey);
    m.roughness = roughness;
    m.metalness = metalness;
    if (m.name === "suit") m.envMapIntensity = 0.55;
    return m;
  }

  private listen(): void {
    const { stage } = this;
    const { signal } = this.off;
    stage.addEventListener(
      "pointerdown",
      (e) => {
        this.dragX = e.clientX;
        this.speed = 0;
        stage.setPointerCapture(e.pointerId);
      },
      { signal },
    );
    stage.addEventListener(
      "pointermove",
      (e) => {
        if (this.dragX === null) return;
        const turn = (e.clientX - this.dragX) * TURN_PER_PX;
        this.dragX = e.clientX;
        this.yaw += turn;
        this.speed = Math.max(-0.09, Math.min(0.09, turn));
        this.draw();
      },
      { signal },
    );
    const drop = () => {
      this.dragX = null;
      this.draw();
    };
    for (const type of ["pointerup", "pointercancel"] as const) stage.addEventListener(type, drop, { signal });
    stage.addEventListener(
      "keydown",
      (e) => {
        const turn = e.key === "ArrowLeft" ? -0.25 : e.key === "ArrowRight" ? 0.25 : 0;
        if (!turn) return;
        e.preventDefault();
        this.yaw += turn;
        this.draw();
      },
      { signal },
    );
  }

  /** The figure is 1.62 m tall in the frame, cut at the thighs; on a narrow stage it shrinks to keep the elbows in. */
  private fit(): void {
    const [w, h] = [this.stage.clientWidth, this.stage.clientHeight];
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const tall = Math.max(1.62, 1.02 / this.camera.aspect);
    const middle = 2.12 - tall / 2;
    this.camera.position.set(0, middle + 0.05, tall / 2 / Math.tan((FOV * Math.PI) / 360));
    this.camera.lookAt(0, middle, 0);
    this.camera.updateProjectionMatrix();
    this.draw(true);
  }

  private draw(now = false): void {
    if (now) this.render();
    else if (!this.frame) this.frame = requestAnimationFrame(this.step);
  }

  private readonly step = (): void => {
    this.frame = 0;
    if (this.dragX === null && Math.abs(this.speed) > 1e-4) {
      this.yaw += this.speed;
      this.speed *= 0.94;
    }
    this.spin = this.spin > 1e-3 ? this.spin * 0.88 : 0;
    this.render();
    if (this.spin || (this.dragX === null && Math.abs(this.speed) > 1e-4)) this.draw();
  };

  private render(): void {
    if (this.shown) this.shown.rotation.y = this.yaw - this.spin;
    this.renderer.render(this.scene, this.camera);
  }
}
