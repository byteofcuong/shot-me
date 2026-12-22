import { WEAPONS, type WeaponId } from "@shot-me/shared";
import * as THREE from "three";
import { gunRenderer, lightScene } from "./gunLight.js";
import { buildGun, gunMaterials, type GunModel } from "./weaponModels.js";

/** Damped spring: snaps away on `kick`, returns to 0 with a little overshoot. */
class Spring {
  x = 0;
  private v = 0;
  constructor(
    private readonly stiffness: number,
    private readonly damping: number,
  ) {}
  kick(v: number): void {
    this.v += v;
  }
  step(dt: number): void {
    // Small sub-steps: detection can hold up a frame for 40 ms and a stiff spring would explode.
    for (let left = dt; left > 0; left -= 0.008) {
      const h = Math.min(left, 0.008);
      this.v += (-this.stiffness * this.x - this.damping * this.v) * h;
      this.x += this.v * h;
    }
  }
}

interface Handling {
  /** Resting place of the gun from the hip: right, down, forward (metres). */
  hip: readonly [number, number, number];
  /** Backwards push and muzzle climb of one shot. */
  push: number;
  climb: number;
  /** Case size, 0 = none flies out with the shot. */
  shell: number;
  /** What moves after a shot. */
  action: "slide" | "bolt" | "pump" | "bolt-action" | "cylinder";
  /** How it is loaded; default: a magazine. */
  loads?: "shells" | "cylinder";
  /** Size of the muzzle flash. */
  flash: number;
  /** Held in front of the chest with both hands on one grip. */
  handgun?: boolean;
}

const HANDLING: Record<WeaponId, Handling> = {
  pistol: { hip: [0.04, -0.1, 0.42], push: 1.5, climb: 13, shell: 0.6, action: "slide", flash: 0.2, handgun: true },
  "machine-pistol": { hip: [0.04, -0.1, 0.42], push: 1.1, climb: 7, shell: 0.6, action: "slide", flash: 0.12, handgun: true },
  magnum: { hip: [0.04, -0.105, 0.42], push: 2.8, climb: 27, shell: 0, action: "cylinder", loads: "cylinder", flash: 0.3, handgun: true },
  smg: { hip: [0.044, -0.115, 0.4], push: 1.3, climb: 4, shell: 0.6, action: "bolt", flash: 0.1 },
  pdw: { hip: [0.046, -0.125, 0.4], push: 1.2, climb: 3.6, shell: 0.6, action: "bolt", flash: 0.1 },
  shotgun: { hip: [0.048, -0.12, 0.4], push: 3.6, climb: 15, shell: 0, action: "pump", loads: "shells", flash: 0.3 },
  "auto-shotgun": { hip: [0.052, -0.13, 0.41], push: 2.8, climb: 10, shell: 1.5, action: "bolt", flash: 0.28 },
  "burst-rifle": { hip: [0.048, -0.126, 0.4], push: 1.5, climb: 4.5, shell: 1, action: "bolt", flash: 0.18 },
  rifle: { hip: [0.048, -0.122, 0.4], push: 1.8, climb: 5.5, shell: 1, action: "bolt", flash: 0.2 },
  "heavy-rifle": { hip: [0.05, -0.124, 0.4], push: 2.5, climb: 8, shell: 1.2, action: "bolt", flash: 0.25 },
  lmg: { hip: [0.056, -0.145, 0.42], push: 1.7, climb: 4.5, shell: 1, action: "bolt", flash: 0.24 },
  marksman: { hip: [0.048, -0.125, 0.4], push: 2.7, climb: 9.5, shell: 1.2, action: "bolt", flash: 0.2 },
  sniper: { hip: [0.048, -0.125, 0.4], push: 4, climb: 16, shell: 0, action: "bolt-action", flash: 0.2 },
};

const DRAW_MS = 380;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
/** 0 → 1 → 0 over [a, d], flat between b and c. */
const bump = (t: number, a: number, b: number, c: number, d: number) =>
  smooth(clamp01((t - a) / (b - a))) * (1 - smooth(clamp01((t - c) / (d - c))));

interface Particle {
  mesh: THREE.Object3D;
  v: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  max: number;
}

export interface ViewState {
  /** 0 = hip, 1 = aiming. */
  ads: number;
  /** Reload progress in [0, 1], or null. */
  reload: number | null;
}

/**
 * The gun in the player's hands, drawn over the camera picture. It only shows what happened; hits, ammo and recoil of
 * the aim are decided elsewhere (game/aim, game/arsenal). The owner calls `frame` on every animation frame.
 */
export class Viewmodel {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(48, 1, 0.01, 10);
  private readonly rig = new THREE.Group();
  private readonly guns = new Map<WeaponId, GunModel>();
  private readonly heights = new Map<GunModel, { height: number; middle: number }>();
  private readonly flash: THREE.Mesh;
  private readonly flashLight = new THREE.PointLight(0xffb45a, 0, 3, 1.6);
  private readonly cases: THREE.Mesh[] = [];
  private readonly puffs: THREE.Sprite[] = [];
  private readonly particles: Particle[] = [];
  private readonly disposeLight: () => void;
  /** Set when the canvas may have a new size: asking every frame would force the page to lay itself out again. */
  private resized = true;
  private size = { w: 0, h: 0 };
  private readonly watchSize = new ResizeObserver(() => (this.resized = true));

  private weapon: WeaponId | null = null;
  private showcase: WeaponId | null = null;
  private drawAt = -Infinity;
  private shotAt = -Infinity;
  private flashUntil = 0;
  private skipped = false;
  private spinAt = 0;
  private readonly push = new Spring(260, 24);
  private readonly climb = new Spring(210, 20);
  private readonly roll = new Spring(180, 16);
  private sway = { x: 0, y: 0 };
  private swayTo = { x: 0, y: 0 };

  /** Read every frame. */
  state: ViewState = { ads: 0, reload: null };
  hidden = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly team: number,
  ) {
    this.renderer = gunRenderer(canvas);
    this.setRatio(1.5);
    this.watchSize.observe(canvas);
    this.disposeLight = lightScene(this.renderer, this.scene);
    this.scene.add(this.rig, this.flashLight);

    this.flash = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: flashTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.flash.visible = false;
    this.scene.add(this.flash);

    const brass = new THREE.MeshStandardMaterial({ color: 0xe0a83a, metalness: 1, roughness: 0.3 });
    const caseShape = new THREE.CylinderGeometry(0.0042, 0.0048, 0.024, 8);
    for (let i = 0; i < 10; i++) this.cases.push(this.pooled(new THREE.Mesh(caseShape, brass)));
    const smoke = new THREE.SpriteMaterial({ map: puffTexture(), transparent: true, depthWrite: false, opacity: 0 });
    for (let i = 0; i < 8; i++) this.puffs.push(this.pooled(new THREE.Sprite(smoke.clone())));
  }

  /** Sharpness of the picture: at most `max` device pixels per CSS pixel. */
  setRatio(max: number): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, max));
  }

  private pooled<T extends THREE.Object3D>(o: T): T {
    o.visible = false;
    this.scene.add(o);
    return o;
  }

  dispose(): void {
    this.watchSize.disconnect();
    for (const g of this.guns.values()) g.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.disposeLight();
    this.renderer.dispose();
  }

  private gun(id: WeaponId): GunModel {
    let g = this.guns.get(id);
    if (!g) {
      g = buildGun(id, gunMaterials(id, this.team));
      g.root.visible = false;
      this.rig.add(g.root);
      this.guns.set(id, g);
    }
    return g;
  }

  equip(id: WeaponId): void {
    if (this.weapon === id) return;
    this.weapon = id;
    this.gun(id);
    this.drawAt = performance.now();
    this.shotAt = -Infinity;
  }

  /** Shop: turns one gun slowly in the upper part of the screen instead of holding it. Null = back in the hands. */
  show(id: WeaponId | null): void {
    if (this.showcase === id) return;
    if (this.showcase && !id) this.drawAt = performance.now();
    this.showcase = id;
    this.spinAt = performance.now();
    if (id) this.gun(id);
  }

  /** Phone rotation rate in degrees per second: the gun lags a little behind quick turns. */
  turn(yawRate: number, pitchRate: number): void {
    const c = (v: number) => Math.max(-1, Math.min(1, v / 160));
    this.swayTo = { x: c(yawRate), y: c(pitchRate) };
  }

  shoot(): void {
    if (!this.weapon) return;
    const now = performance.now();
    const h = HANDLING[this.weapon];
    const calm = 1 - this.state.ads * 0.55;
    this.shotAt = now;
    this.push.kick(h.push * calm);
    this.climb.kick(h.climb * calm * 0.6);
    this.roll.kick((Math.random() - 0.5) * h.climb * 0.5 * calm);
    this.flashUntil = now + 42;
    this.flash.rotation.z = Math.random() * Math.PI;
    if (h.shell > 0) this.ejectCase(h.shell);
    this.puff();
  }

  /** Muzzle position on screen in CSS pixels, for tracers. */
  muzzleOnScreen(): { x: number; y: number } | null {
    if (!this.weapon) return null;
    const g = this.gun(this.weapon);
    const p = g.root.localToWorld(g.muzzle.clone()).project(this.camera);
    return { x: ((p.x + 1) / 2) * this.size.w, y: ((1 - p.y) / 2) * this.size.h };
  }

  private ejectCase(scale: number): void {
    const mesh = this.cases.find((c) => !c.visible);
    if (!mesh || !this.weapon) return;
    const g = this.gun(this.weapon);
    mesh.position.copy(g.root.localToWorld(g.eject.clone()));
    mesh.scale.setScalar(scale);
    mesh.rotation.set(Math.PI / 2, 0, Math.random());
    this.spawn(
      mesh,
      new THREE.Vector3(0.75 + Math.random() * 0.4, 0.75 + Math.random() * 0.35, 0.15 + Math.random() * 0.25),
      0.55,
    );
  }

  private puff(): void {
    const s = this.puffs.find((p) => !p.visible);
    if (!s || !this.weapon) return;
    const g = this.gun(this.weapon);
    s.position.copy(g.root.localToWorld(g.muzzle.clone()));
    s.scale.setScalar(0.05);
    this.spawn(s, new THREE.Vector3((Math.random() - 0.5) * 0.06, 0.12, -0.12), 0.5);
  }

  private spawn(mesh: THREE.Object3D, v: THREE.Vector3, life: number): void {
    mesh.visible = true;
    this.particles.push({
      mesh,
      v,
      spin: new THREE.Vector3(Math.random() * 18, Math.random() * 18, Math.random() * 18),
      life,
      max: life,
    });
  }

  private resize(): void {
    if (!this.resized) return;
    this.resized = false;
    const [w, h] = [this.canvas.clientWidth, this.canvas.clientHeight];
    if (w === 0 || h === 0) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  frame(dtMs: number, now: number): void {
    const dt = Math.min(dtMs, 100) / 1000;
    this.push.step(dt);
    this.climb.step(dt);
    this.roll.step(dt);
    const k = 1 - Math.exp(-dt * 9);
    this.sway.x += (this.swayTo.x - this.sway.x) * k;
    this.sway.y += (this.swayTo.y - this.sway.y) * k;

    // Nothing happening: half the frames are enough for the idle sway, and the phone stays cooler.
    const busy = now - this.shotAt < 1500 || this.particles.length > 0 || this.state.reload !== null || now - this.drawAt < DRAW_MS * 2;
    this.skipped = !busy && !this.skipped;
    if (this.skipped) return;

    this.resize();
    const shown = this.showcase ?? (this.hidden ? null : this.weapon);
    for (const [id, g] of this.guns) g.root.visible = id === shown;
    if (this.showcase) this.poseShowcase(this.gun(this.showcase), now);
    else if (shown) this.poseHeld(shown, this.gun(shown), now);
    this.stepParticles(busy ? dt : dt * 2);
    this.renderer.render(this.scene, this.camera);
  }

  /** Height of the gun without the hands, and how high its middle is. */
  private uprightOf(g: GunModel): { height: number; middle: number } {
    const known = this.heights.get(g);
    if (known !== undefined) return known;
    const box = new THREE.Box3();
    g.root.updateMatrixWorld(true);
    const inverse = g.root.matrixWorld.clone().invert();
    g.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === g.leftHand || p === g.rightHand) return;
      box.union(new THREE.Box3().setFromObject(o).applyMatrix4(inverse));
    });
    const upright = { height: box.max.y - box.min.y, middle: (box.max.y + box.min.y) / 2 };
    this.heights.set(g, upright);
    return upright;
  }

  private poseShowcase(g: GunModel, now: number): void {
    g.leftHand.visible = g.rightHand.visible = false;
    this.flash.visible = false;
    this.flashLight.intensity = 0;
    const t = (now - this.spinAt) / 1000;
    const enter = smooth(clamp01(t / 0.45));
    const root = g.root;
    if (!this.heights.has(g)) root.rotation.set(0, 0, 0);
    // Fill about 86 % of the width with the gun side-on, in the upper third.
    const halfW = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.aspect;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    // Short guns are tall for their length: they may take up to 11 % of the height.
    const { height, middle } = this.uprightOf(g);
    const dist = Math.max(g.length / (2 * halfW * 0.86), height / (2 * tan * 0.11));
    const halfH = tan * dist;
    const yaw = -Math.PI / 2 + 0.22 + Math.sin(t * 0.7) * 0.28 + (1 - enter) * 1.4;
    root.rotation.set(0.1 + Math.sin(t * 0.9) * 0.04, yaw, 0, "XYZ");
    // Turn around the middle of the gun, not around the trigger.
    const mid = new THREE.Vector3(0, middle, g.length / 2 + g.muzzle.z).applyEuler(root.rotation);
    root.position.set(-mid.x + (1 - enter) * 0.3, -mid.y + halfH * 0.655, -dist - mid.z);
    for (const p of [g.slide, g.bolt, g.pump, g.mag, g.cylinder]) p?.position.copy(p.userData.home as THREE.Vector3);
  }

  private poseHeld(id: WeaponId, g: GunModel, now: number): void {
    const h = HANDLING[id];
    const { reload } = this.state;
    const ads = smooth(this.state.ads) * (reload === null ? 1 : 0);
    g.leftHand.visible = g.rightHand.visible = true;
    // A scope fills the screen on its own: the gun steps aside.
    if (WEAPONS[id].zoom >= 2 && ads > 0.92) g.root.visible = false;

    const t = now / 1000;
    const idle = 1 - ads * 0.85;
    const bx = Math.sin(t * 1.1) * 0.0022 * idle;
    const by = Math.sin(t * 2.2) * 0.0018 * idle;
    const draw = 1 - smooth(clamp01((now - this.drawAt) / DRAW_MS));

    const root = g.root;
    const eyeDist = h.handgun ? 0.6 : 0.3;
    const x = h.hip[0] * (1 - ads) + bx - this.sway.x * 0.02 * idle;
    const y = h.hip[1] * (1 - ads) - g.sightV * ads + by + this.sway.y * 0.016 * idle - draw * 0.22;
    const z = -h.hip[2] * (1 - ads) - (eyeDist - g.sightU) * ads;
    root.position.set(x, y, z + this.push.x * 0.045);
    root.rotation.set(
      this.climb.x * 0.02 * (1 - ads * 0.4) - draw * 0.9 + this.sway.y * 0.05,
      0.13 * (1 - ads) + this.sway.x * 0.09 * idle,
      -0.06 * (1 - ads) + this.roll.x * 0.012 + this.sway.x * 0.06 * idle + draw * 0.25,
      "XYZ",
    );

    this.poseParts(id, g, now, reload);
    if (reload !== null) this.poseReload(id, g, reload);
    root.updateMatrixWorld(true);

    const flashing = now < this.flashUntil && root.visible;
    this.flash.visible = flashing;
    this.flashLight.intensity = flashing ? 5 : 0;
    if (flashing) {
      const at = root.localToWorld(g.muzzle.clone());
      this.flash.position.copy(at);
      this.flash.scale.setScalar(h.flash * (0.8 + Math.random() * 0.4));
      this.flashLight.position.copy(at);
    }
  }

  /** What the action does after a shot: slide, bolt, pump, revolver cylinder. */
  private poseParts(id: WeaponId, g: GunModel, now: number, reload: number | null): void {
    const boltAction = HANDLING[id].action === "bolt-action";
    const since = now - this.shotAt;
    const home = (o: THREE.Object3D) => o.position.copy(o.userData.home as THREE.Vector3);
    for (const p of [g.slide, g.bolt, g.pump, g.mag, g.cylinder, g.leftHand, g.rightHand]) {
      if (!p) continue;
      home(p);
      p.rotation.set(0, 0, 0);
    }
    if (g.mag) g.mag.visible = true;
    if (g.slide) g.slide.position.z += bump(since, 0, 22, 34, 95) * 0.036;
    if (g.bolt && !boltAction) g.bolt.position.z += bump(since, 0, 18, 28, 70) * 0.03;
    if (reload !== null) return;
    if (g.pump) {
      const rack = bump(since, 260, 420, 470, 640) * 0.095;
      g.pump.position.z += rack;
      g.leftHand.position.z += rack;
      g.root.rotation.z += bump(since, 230, 380, 520, 680) * -0.12;
    }
    if (g.bolt && boltAction) {
      const work = bump(since, 330, 480, 900, 1080);
      g.bolt.position.z += bump(since, 460, 620, 740, 920) * 0.075;
      g.bolt.position.y += work * 0.006;
      g.root.rotation.z += work * -0.2;
      g.root.position.y -= work * 0.015;
    }
    if (g.cylinder) g.cylinder.rotation.z = -(Math.PI / 3) * smooth(clamp01(since / 160));
  }

  private poseReload(id: WeaponId, g: GunModel, p: number): void {
    const { handgun, loads, action } = HANDLING[id];
    const root = g.root;
    const tilt = bump(p, 0, 0.14, 0.84, 1);
    root.rotation.z += tilt * (handgun ? 0.55 : 0.42);
    root.rotation.x += tilt * 0.22;
    root.position.x -= tilt * 0.035;
    root.position.y += tilt * 0.05;

    if (loads === "shells") {
      // Shells go in one by one.
      const n = WEAPONS[id].magazine;
      const q = clamp01((p - 0.14) / 0.68) * n;
      const beat = Math.sin((q % 1) * Math.PI) * (p > 0.14 && p < 0.82 ? 1 : 0);
      g.leftHand.position.add(new THREE.Vector3(-0.012, -0.03 - 0.05 * (1 - beat), 0.2 + 0.05 * (1 - beat)).multiplyScalar(tilt));
      const rack = bump(p, 0.84, 0.9, 0.92, 0.98) * 0.095;
      if (g.pump) g.pump.position.z += rack;
      g.leftHand.position.z += rack;
      root.position.y += beat * 0.004;
      return;
    }
    if (g.cylinder) {
      const open = bump(p, 0.12, 0.24, 0.74, 0.84);
      g.cylinder.position.x -= open * 0.036;
      g.cylinder.position.y -= open * 0.012;
      g.cylinder.rotation.z = p * 24 * bump(p, 0.74, 0.8, 0.84, 0.95);
      g.leftHand.position.y -= bump(p, 0.2, 0.32, 0.42, 0.56) * 0.12;
      root.rotation.x += bump(p, 0.24, 0.32, 0.36, 0.44) * 0.5; // tip the cases out
      return;
    }
    // Magazine out, new one in, then the bolt / slide.
    const out = smooth(clamp01((p - 0.14) / 0.16)) * (1 - smooth(clamp01((p - 0.46) / 0.2)));
    if (g.mag) {
      g.mag.position.y -= out * 0.24;
      g.mag.position.z += out * 0.05;
      g.mag.rotation.x = out * 0.3;
      g.mag.visible = out < 0.97;
    }
    const reach = bump(p, 0.06, 0.2, 0.62, 0.78);
    const magHome = handgun ? new THREE.Vector3(0.012, -0.05, 0) : new THREE.Vector3(0.008, -0.1, 0.16);
    g.leftHand.position.addScaledVector(magHome, reach);
    g.leftHand.position.y -= out * 0.2;
    const rack = bump(p, 0.78, 0.84, 0.86, 0.92);
    if (g.slide) g.slide.position.z += rack * 0.036;
    if (g.bolt) g.bolt.position.z += rack * (action === "bolt-action" ? 0.075 : 0.045);
    root.rotation.x -= bump(p, 0.6, 0.65, 0.66, 0.74) * 0.09; // the slap that seats the magazine
  }

  private stepParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.v, dt);
      if (p.mesh instanceof THREE.Sprite) {
        const age = 1 - p.life / p.max;
        p.mesh.scale.setScalar(0.05 + age * 0.16);
        p.mesh.material.opacity = 0.22 * (1 - age);
      } else {
        p.v.y -= 4.5 * dt;
        p.mesh.rotation.x += p.spin.x * dt;
        p.mesh.rotation.y += p.spin.y * dt;
      }
    }
  }
}

function flashTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.translate(64, 64);
  const core = g.createRadialGradient(0, 0, 0, 0, 0, 60);
  core.addColorStop(0, "rgba(255,255,240,1)");
  core.addColorStop(0.22, "rgba(255,214,120,.95)");
  core.addColorStop(0.55, "rgba(255,130,30,.35)");
  core.addColorStop(1, "rgba(255,80,0,0)");
  g.fillStyle = core;
  const spikes = 7;
  g.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 ? 16 : 40 + ((i * 37) % 22);
    const a = (i / (spikes * 2)) * Math.PI * 2;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.fill();
  g.globalAlpha = 0.7;
  g.beginPath();
  g.arc(0, 0, 40, 0, Math.PI * 2);
  g.fill();
  return new THREE.CanvasTexture(c);
}

function puffTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(230,230,235,.9)");
  r.addColorStop(1, "rgba(230,230,235,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
