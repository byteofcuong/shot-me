import type { WeaponId } from "@shot-me/shared";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * The guns, built from code: original designs, no downloaded models or real brands. Each one is drawn as side profiles
 * in metres, `u` forward along the barrel and `v` up, with (0, 0) just above the trigger; profiles are extruded across
 * `x` and turned so the barrel points down −z, where the camera looks.
 */

type Pt = readonly [u: number, v: number];

export interface GunModel {
  root: THREE.Group;
  /** Parts that move: slide, bolt handle, pump, magazine, revolver cylinder. */
  slide?: THREE.Group;
  bolt?: THREE.Group;
  pump?: THREE.Group;
  mag?: THREE.Group;
  cylinder?: THREE.Group;
  leftHand: THREE.Group;
  rightHand: THREE.Group;
  /** Where the flash appears. */
  muzzle: THREE.Vector3;
  /** Where empty cases fly out. */
  eject: THREE.Vector3;
  /** Height of the line of sight; aiming brings it to the middle of the screen. */
  sightV: number;
  /** Rear end of the sight, to choose how far away the gun is held while aiming. */
  sightU: number;
  length: number;
}

export interface GunMaterials {
  metal: THREE.Material;
  steel: THREE.Material;
  polymer: THREE.Material;
  accent: THREE.Material;
  grip: THREE.Material;
  glove: THREE.Material;
  sleeve: THREE.MeshStandardMaterial;
  glass: THREE.Material;
  dot: THREE.Material;
}

const ACCENT: Record<WeaponId, number> = {
  pistol: 0x5e6675,
  magnum: 0x7a3b22,
  smg: 0xf2b515,
  shotgun: 0xb3541e,
  rifle: 0xd8d2c0,
  sniper: 0x5c6b46,
};

/** Fine grain, so large flat faces do not look like plastic toys. */
function grain(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 150 + Math.random() * 105;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.globalAlpha = 0.35;
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = Math.random() > 0.5 ? "#fff" : "#444";
    g.beginPath();
    const [x, y] = [Math.random() * 128, Math.random() * 128];
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.3) * 50, y + (Math.random() - 0.5) * 8);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(14, 14);
  return t;
}

let grainMap: THREE.Texture | null = null;

export function gunMaterials(weaponId: WeaponId, team: number): GunMaterials {
  grainMap ??= grain();
  const std = (color: number, metalness: number, roughness: number) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, roughnessMap: grainMap });
  return {
    metal: std(0x3a404c, 0.85, 0.55),
    steel: std(0xaab3c2, 1, 0.38),
    polymer: std(0x20242d, 0.15, 0.85),
    accent: std(ACCENT[weaponId], weaponId === "pistol" ? 0.6 : 0.12, 0.7),
    grip: std(weaponId === "magnum" ? 0x5b2c17 : 0x17191f, 0.05, 0.95),
    glove: std(0x2b2e37, 0, 1),
    sleeve: std(team, 0, 0.95),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x9fd4ff,
      transparent: true,
      opacity: 0.16,
      roughness: 0.05,
      metalness: 0,
    }),
    dot: new THREE.MeshBasicMaterial({ color: 0xff2d1a, toneMapped: false }),
  };
}

/** Collects parts, then merges everything of one material into one mesh: a gun costs about ten draw calls. */
class Kit {
  private readonly byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();

  add(geometry: THREE.BufferGeometry, material: THREE.Material): this {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    for (const name of Object.keys(g.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "uv") g.deleteAttribute(name);
    }
    g.clearGroups();
    const list = this.byMaterial.get(material) ?? [];
    list.push(g);
    this.byMaterial.set(material, list);
    return this;
  }

  /** Side profile, extruded to width `w` around `x`. */
  plate(points: readonly Pt[], w: number, m: THREE.Material, x = 0, bevel = 0.002): this {
    const shape = new THREE.Shape(points.map(([u, v]) => new THREE.Vector2(u, v)));
    const b = Math.min(bevel, w / 3);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: w - 2 * b,
      bevelEnabled: b > 0,
      bevelSize: b,
      bevelOffset: -b,
      bevelThickness: b,
      bevelSegments: 2,
      curveSegments: 6,
    });
    g.translate(0, 0, -(w - 2 * b) / 2);
    g.rotateY(Math.PI / 2);
    g.translate(x, 0, 0);
    return this.add(g, m);
  }

  box(u0: number, u1: number, v0: number, v1: number, w: number, m: THREE.Material, x = 0, bevel = 0.0015): this {
    return this.plate(
      [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ],
      w,
      m,
      x,
      bevel,
    );
  }

  /** Round bar along the barrel axis. */
  tube(u0: number, u1: number, v: number, r: number, m: THREE.Material, x = 0, r1 = r, sides = 20): this {
    const g = new THREE.CylinderGeometry(r1, r, u1 - u0, sides);
    g.rotateX(-Math.PI / 2);
    g.translate(x, v, -(u0 + u1) / 2);
    return this.add(g, m);
  }

  /** Toothed mounting rail. */
  rail(u0: number, u1: number, v: number, m: THREE.Material, w = 0.021): this {
    this.box(u0, u1, v, v + 0.004, w * 0.7, m, 0, 0.0005);
    for (let u = u0; u + 0.006 <= u1; u += 0.0105) this.box(u, u + 0.006, v + 0.003, v + 0.009, w, m, 0, 0.0008);
    return this;
  }

  /** Upright window seen along the barrel: the housing of a reflex sight. */
  window(u: number, v: number, w: number, h: number, t: number, depth: number, m: THREE.Material): this {
    const outer = roundRect(w + 2 * t, h + 2 * t, t * 1.8);
    outer.holes.push(roundRect(w, h, t));
    const g = new THREE.ExtrudeGeometry(outer, { depth, bevelEnabled: false, curveSegments: 4 });
    g.translate(0, v, -u - depth);
    return this.add(g, m);
  }

  /** Capsule from a to b in (x, v, u) metres. */
  limb(a: readonly [number, number, number], b: readonly [number, number, number], r: number, m: THREE.Material): this {
    const [p, q] = [new THREE.Vector3(a[0], a[1], -a[2]), new THREE.Vector3(b[0], b[1], -b[2])];
    const d = q.clone().sub(p);
    const g = new THREE.CapsuleGeometry(r, d.length(), 4, 10);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
    return this.add(g, m);
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    for (const [m, list] of this.byMaterial) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      group.add(new THREE.Mesh(merged, m));
    }
    return group;
  }
}

function roundRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const [x, y] = [-w / 2, -h / 2];
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// ---- hands -------------------------------------------------------------------------------------------------

/** Right hand around a pistol grip whose top is at (u, v), leaning back by `lean` per metre. */
function gripHand(m: GunMaterials, u: number, v: number, lean = 0.3): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < 4; i++) {
    const fv = v - 0.024 - i * 0.0185;
    const fu = u - (v - fv) * lean;
    const r = 0.0098 - i * 0.0004;
    // Around the front of the grip: right side → front → left side.
    k.limb([0.024, fv, fu - 0.012], [0.024, fv - 0.001, fu + 0.018], r, m.glove);
    k.limb([0.022, fv - 0.001, fu + 0.022], [-0.018, fv - 0.002, fu + 0.024], r, m.glove);
    k.limb([-0.023, fv - 0.002, fu + 0.02], [-0.024, fv - 0.001, fu - 0.004], r * 0.95, m.glove);
  }
  k.limb([0.016, v - 0.018, u - 0.038], [0.014, v - 0.078, u - 0.052], 0.021, m.glove); // palm
  k.limb([0.006, v - 0.012, u - 0.044], [-0.022, v - 0.004, u - 0.018], 0.0115, m.glove); // thumb
  k.limb([-0.023, v - 0.004, u - 0.016], [-0.024, v - 0.006, u + 0.012], 0.0105, m.glove);
  k.limb([0.016, v - 0.066, u - 0.06], [0.034, v - 0.115, u - 0.125], 0.026, m.glove); // wrist
  k.limb([0.036, v - 0.12, u - 0.135], [0.1, v - 0.27, u - 0.34], 0.037, m.sleeve);
  return k.build();
}

/** Left hand under a fore-end centred on (u, v) with half-height `r`. */
function supportHand(m: GunMaterials, u: number, v: number, r: number): THREE.Group {
  const k = new Kit();
  const w = 0.028;
  k.limb([-0.012, v - r - 0.014, u - 0.03], [-0.006, v - r - 0.013, u + 0.026], 0.018, m.glove); // palm
  for (let i = 0; i < 4; i++) {
    const fu = u - 0.028 + i * 0.0195;
    k.limb([0.006, v - r - 0.01, fu], [w, v - r * 0.5, fu + 0.003], 0.0098, m.glove);
    k.limb([w + 0.001, v - r * 0.4, fu + 0.003], [w - 0.002, v + r * 0.55, fu + 0.005], 0.0094, m.glove);
  }
  k.limb([-0.022, v - r - 0.008, u - 0.014], [-w - 0.002, v + r * 0.35, u + 0.012], 0.0115, m.glove); // thumb
  k.limb([-0.016, v - r - 0.022, u - 0.036], [-0.05, v - r - 0.06, u - 0.1], 0.026, m.glove);
  k.limb([-0.054, v - r - 0.066, u - 0.11], [-0.14, v - r - 0.2, u - 0.32], 0.037, m.sleeve);
  return k.build();
}

/** Left hand cupped around the right one (sidearms). */
function cupHand(m: GunMaterials, u: number, v: number): THREE.Group {
  const k = new Kit();
  for (let i = 0; i < 4; i++) {
    const fv = v - 0.03 - i * 0.0185;
    const fu = u - (v - fv) * 0.3;
    k.limb([-0.03, fv, fu + 0.026], [0.02, fv + 0.002, fu + 0.042], 0.0095, m.glove);
    k.limb([0.025, fv + 0.002, fu + 0.038], [0.037, fv + 0.002, fu + 0.016], 0.009, m.glove);
  }
  k.limb([-0.036, v - 0.03, u - 0.012], [-0.036, v - 0.082, u - 0.024], 0.019, m.glove);
  k.limb([-0.036, v - 0.016, u - 0.004], [-0.03, v - 0.006, u + 0.034], 0.0108, m.glove);
  k.limb([-0.04, v - 0.08, u - 0.03], [-0.07, v - 0.125, u - 0.1], 0.026, m.glove);
  k.limb([-0.074, v - 0.13, u - 0.11], [-0.15, v - 0.27, u - 0.32], 0.037, m.sleeve);
  return k.build();
}

// ---- shared furniture ----------------------------------------------------------------------------------------

function triggerGroup(k: Kit, m: GunMaterials, u = 0.012, v = -0.016): void {
  k.box(u - 0.018, u + 0.036, v - 0.034, v - 0.03, 0.01, m.metal, 0, 0.001);
  k.box(u + 0.033, u + 0.037, v - 0.033, v + 0.002, 0.01, m.metal, 0, 0.001);
  k.plate(
    [
      [u + 0.004, v + 0.004],
      [u + 0.011, v + 0.004],
      [u + 0.014, v - 0.022],
      [u + 0.009, v - 0.024],
    ],
    0.006,
    m.steel,
    0,
    0.001,
  );
}

const pistolGrip = (k: Kit, m: GunMaterials, u: number, v: number, w = 0.032) =>
  k
    .plate(
      [
        [u - 0.03, v],
        [u + 0.02, v],
        [u + 0.012, v - 0.03],
        [u - 0.004, v - 0.1],
        [u - 0.05, v - 0.096],
        [u - 0.044, v - 0.05],
      ],
      w,
      m.grip,
      0,
      0.005,
    );

/** Open reflex sight with a glowing dot; returns the height of the dot. */
function reflexSight(k: Kit, m: GunMaterials, u: number, v: number): number {
  const eye = v + 0.032;
  k.box(u - 0.012, u + 0.036, v, v + 0.011, 0.03, m.metal, 0, 0.002);
  k.window(u + 0.012, eye, 0.032, 0.029, 0.0032, 0.014, m.metal);
  const glass = new THREE.PlaneGeometry(0.032, 0.029);
  glass.translate(0, eye, -(u + 0.02));
  k.add(glass, m.glass);
  const dot = new THREE.CircleGeometry(0.0011, 14);
  dot.translate(0, eye, -(u + 0.018));
  k.add(dot, m.dot);
  return eye;
}

type Build = (m: GunMaterials) => Omit<GunModel, "root"> & { body: Kit };

const BUILD: Record<WeaponId, Build> = {
  pistol: (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.052, 0.002],
        [0.118, 0.006],
        [0.122, -0.008],
        [0.052, -0.014],
        [0.03, -0.02],
        [-0.046, -0.018],
      ],
      0.026,
      m.polymer,
    );
    body.box(0.06, 0.116, -0.014, -0.006, 0.02, m.polymer);
    pistolGrip(body, m, -0.012, -0.012, 0.03);
    triggerGroup(body, m, 0.014, -0.016);
    body.tube(0.1, 0.139, 0.018, 0.0075, m.steel);
    const slide = new Kit()
      .plate(
        [
          [-0.062, 0.004],
          [0.128, 0.007],
          [0.132, 0.012],
          [0.132, 0.03],
          [0.124, 0.036],
          [-0.056, 0.036],
          [-0.064, 0.028],
        ],
        0.028,
        m.metal,
      )
      .box(0.02, 0.055, 0.02, 0.034, 0.012, m.steel, 0.0095)
      .box(-0.05, -0.042, 0.036, 0.0435, 0.006, m.metal, -0.0075, 0.0008)
      .box(-0.05, -0.042, 0.036, 0.0435, 0.006, m.metal, 0.0075, 0.0008)
      .box(0.112, 0.12, 0.036, 0.0435, 0.004, m.metal, 0, 0.0008);
    for (let i = 0; i < 6; i++) slide.box(-0.052 + i * 0.0062, -0.0492 + i * 0.0062, 0.009, 0.031, 0.0295, m.polymer, 0, 0.0004);
    slide.box(0.06, 0.1, 0.012, 0.024, 0.0288, m.accent, 0, 0.0005);
    const dots = new THREE.CircleGeometry(0.0014, 10);
    dots.translate(0, 0.0415, -0.1115);
    slide.add(dots, m.dot);
    const mag = new Kit().plate(
      [
        [-0.034, -0.03],
        [0.002, -0.03],
        [-0.016, -0.114],
        [-0.062, -0.112],
      ],
      0.024,
      m.metal,
    );
    return {
      body,
      slide: slide.build(),
      mag: mag.build(),
      rightHand: gripHand(m, -0.012, -0.012),
      leftHand: cupHand(m, -0.012, -0.012),
      muzzle: new THREE.Vector3(0, 0.018, -0.145),
      eject: new THREE.Vector3(0.016, 0.03, -0.04),
      sightV: 0.0425,
      sightU: -0.05,
      length: 0.2,
    };
  },

  magnum: (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.05, 0.03],
        [-0.02, 0.046],
        [0.065, 0.046],
        [0.07, -0.01],
        [0.02, -0.018],
        [-0.03, -0.012],
      ],
      0.018,
      m.metal,
    );
    body.plate(
      [
        [0.066, 0.05],
        [0.235, 0.05],
        [0.242, 0.044],
        [0.242, 0.008],
        [0.23, 0.002],
        [0.066, -0.004],
      ],
      0.022,
      m.metal,
    );
    body.tube(0.07, 0.25, 0.033, 0.0125, m.steel);
    for (let i = 0; i < 4; i++) body.box(0.09 + i * 0.034, 0.112 + i * 0.034, 0.045, 0.0515, 0.0235, m.polymer, 0, 0.001);
    body.box(0.228, 0.236, 0.05, 0.0585, 0.0035, m.dot, 0, 0.0006);
    body.box(-0.022, -0.014, 0.046, 0.0545, 0.006, m.metal, -0.007);
    body.box(-0.022, -0.014, 0.046, 0.0545, 0.006, m.metal, 0.007);
    body.plate(
      [
        [-0.05, 0.02],
        [-0.036, 0.032],
        [-0.058, 0.054],
        [-0.068, 0.05],
      ],
      0.008,
      m.steel,
    );
    pistolGrip(body, m, -0.022, -0.004, 0.034);
    body.tube(-0.05, -0.044, -0.05, 0.006, m.steel, 0.0165);
    triggerGroup(body, m, 0.012, -0.012);
    const cylinder = new Kit().tube(-0.026, 0.026, 0, 0.0225, m.steel, 0, 0.0225, 24);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const g = new THREE.CylinderGeometry(0.0052, 0.0052, 0.04, 10);
      g.rotateX(Math.PI / 2);
      g.translate(Math.cos(a) * 0.0215, Math.sin(a) * 0.0215, -0.012);
      cylinder.add(g, m.metal);
    }
    const drum = cylinder.build();
    drum.position.set(0, 0.018, -0.034);
    return {
      body,
      cylinder: drum,
      rightHand: gripHand(m, -0.022, -0.004),
      leftHand: cupHand(m, -0.022, -0.004),
      muzzle: new THREE.Vector3(0, 0.033, -0.256),
      eject: new THREE.Vector3(0.02, 0.02, -0.03),
      sightV: 0.0575,
      sightU: -0.02,
      length: 0.32,
    };
  },

  smg: (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.095, -0.006],
        [-0.095, 0.034],
        [-0.07, 0.044],
        [0.19, 0.044],
        [0.205, 0.034],
        [0.205, -0.004],
        [0.13, -0.014],
        [-0.04, -0.018],
      ],
      0.04,
      m.polymer,
    );
    // Hornet stripes.
    for (let i = 0; i < 3; i++) {
      body.plate(
        [
          [0.092 + i * 0.034, -0.008],
          [0.108 + i * 0.034, -0.008],
          [0.122 + i * 0.034, 0.038],
          [0.106 + i * 0.034, 0.038],
        ],
        0.0418,
        m.accent,
        0,
        0.0008,
      );
    }
    body.box(-0.085, 0.06, 0.012, 0.018, 0.0415, m.metal, 0, 0.0006);
    body.box(0.0, 0.045, 0.02, 0.036, 0.008, m.steel, 0.0175);
    body.tube(0.2, 0.225, 0.02, 0.0125, m.metal);
    body.tube(0.222, 0.335, 0.02, 0.0185, m.metal);
    for (let i = 0; i < 5; i++) body.tube(0.238 + i * 0.018, 0.242 + i * 0.018, 0.02, 0.0192, m.polymer);
    body.rail(-0.085, 0.19, 0.044, m.metal);
    // Wire stock.
    body.box(-0.24, -0.09, 0.026, 0.033, 0.006, m.metal, -0.014);
    body.box(-0.24, -0.09, 0.026, 0.033, 0.006, m.metal, 0.014);
    body.plate(
      [
        [-0.25, 0.04],
        [-0.236, 0.04],
        [-0.23, -0.05],
        [-0.246, -0.054],
      ],
      0.036,
      m.polymer,
    );
    pistolGrip(body, m, -0.028, -0.012);
    triggerGroup(body, m, 0.004, -0.014);
    body.box(0.054, 0.094, -0.03, -0.006, 0.032, m.metal);
    const mag = new Kit();
    mag.plate(
      [
        [0.058, -0.02],
        [0.09, -0.02],
        [0.096, -0.1],
        [0.106, -0.168],
        [0.074, -0.172],
        [0.064, -0.1],
      ],
      0.022,
      m.metal,
    );
    mag.box(0.07, 0.11, -0.178, -0.168, 0.027, m.accent);
    const bolt = new Kit().box(0.016, 0.03, 0.022, 0.03, 0.022, m.steel, 0.028).build();
    const sightV = reflexSight(body, m, 0.01, 0.053);
    return {
      body,
      bolt,
      mag: mag.build(),
      rightHand: gripHand(m, -0.028, -0.012),
      leftHand: supportHand(m, 0.158, 0.014, 0.024),
      muzzle: new THREE.Vector3(0, 0.02, -0.345),
      eject: new THREE.Vector3(0.024, 0.028, -0.03),
      sightV,
      sightU: 0.0,
      length: 0.6,
    };
  },

  shotgun: (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.075, -0.008],
        [-0.08, 0.034],
        [-0.05, 0.048],
        [0.12, 0.048],
        [0.14, 0.036],
        [0.14, -0.014],
        [-0.02, -0.02],
      ],
      0.042,
      m.metal,
    );
    body.box(0.03, 0.09, 0.014, 0.034, 0.01, m.steel, 0.018);
    body.tube(0.13, 0.56, 0.034, 0.0135, m.metal);
    body.tube(0.13, 0.5, 0.004, 0.0125, m.metal);
    body.tube(0.495, 0.512, 0.004, 0.0142, m.steel);
    body.box(0.47, 0.486, -0.01, 0.048, 0.03, m.metal);
    body.tube(0.54, 0.575, 0.034, 0.0165, m.steel);
    body.box(0.1, 0.55, 0.0485, 0.052, 0.008, m.metal, 0, 0.0008);
    body.box(0.545, 0.55, 0.05, 0.0605, 0.004, m.dot);
    body.plate(
      [
        [-0.07, 0.036],
        [-0.13, 0.03],
        [-0.31, 0.022],
        [-0.318, -0.09],
        [-0.29, -0.096],
        [-0.14, -0.04],
        [-0.07, -0.018],
      ],
      0.036,
      m.accent,
      0,
      0.006,
    );
    body.plate(
      [
        [-0.31, 0.024],
        [-0.33, 0.022],
        [-0.336, -0.092],
        [-0.316, -0.094],
      ],
      0.038,
      m.grip,
    );
    pistolGrip(body, m, -0.05, -0.012, 0.03);
    triggerGroup(body, m, -0.012, -0.014);
    for (let i = 0; i < 4; i++) {
      // Spare shells on the side.
      const g = new THREE.CylinderGeometry(0.0085, 0.0085, 0.046, 12);
      g.translate(-0.029, 0.014, -(0.0 + i * 0.021));
      body.add(g, m.accent);
    }
    const pump = new Kit();
    pump.plate(
      [
        [0.22, 0.02],
        [0.38, 0.02],
        [0.386, 0.006],
        [0.376, -0.022],
        [0.226, -0.022],
        [0.216, -0.002],
      ],
      0.042,
      m.accent,
      0,
      0.007,
    );
    for (let i = 0; i < 7; i++) pump.box(0.236 + i * 0.02, 0.244 + i * 0.02, -0.021, 0.014, 0.0435, m.grip, 0, 0.0006);
    return {
      body,
      pump: pump.build(),
      rightHand: gripHand(m, -0.05, -0.012),
      leftHand: supportHand(m, 0.3, 0.0, 0.022),
      muzzle: new THREE.Vector3(0, 0.034, -0.585),
      eject: new THREE.Vector3(0.025, 0.025, -0.06),
      sightV: 0.059,
      sightU: 0.08,
      length: 0.92,
    };
  },

  rifle: (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.105, -0.008],
        [-0.105, 0.036],
        [-0.09, 0.046],
        [0.14, 0.046],
        [0.155, 0.036],
        [0.155, -0.01],
        [0.11, -0.02],
        [-0.03, -0.02],
      ],
      0.04,
      m.metal,
    );
    body.box(0.0, 0.056, 0.018, 0.036, 0.008, m.steel, 0.018);
    body.plate(
      [
        [0.15, 0.044],
        [0.42, 0.04],
        [0.432, 0.03],
        [0.424, -0.008],
        [0.39, -0.015],
        [0.15, -0.014],
      ],
      0.046,
      m.accent,
      0,
      0.004,
    );
    for (let i = 0; i < 5; i++) {
      body.plate(
        [
          [0.182 + i * 0.045, 0.006],
          [0.21 + i * 0.045, 0.006],
          [0.218 + i * 0.045, 0.026],
          [0.19 + i * 0.045, 0.026],
        ],
        0.0475,
        m.polymer,
        0,
        0.0006,
      );
    }
    body.tube(0.42, 0.535, 0.016, 0.0092, m.metal);
    body.tube(0.53, 0.598, 0.016, 0.0145, m.steel);
    for (let i = 0; i < 3; i++) body.box(0.543 + i * 0.016, 0.551 + i * 0.016, 0.012, 0.02, 0.0302, m.polymer, 0, 0.0005);
    body.rail(-0.085, 0.41, 0.046, m.metal);
    body.tube(-0.2, -0.1, 0.022, 0.014, m.metal);
    body.plate(
      [
        [-0.145, 0.044],
        [-0.3, 0.044],
        [-0.318, 0.034],
        [-0.312, -0.076],
        [-0.288, -0.084],
        [-0.236, -0.018],
        [-0.15, -0.004],
      ],
      0.034,
      m.polymer,
      0,
      0.004,
    );
    body.plate(
      [
        [-0.17, 0.034],
        [-0.29, 0.034],
        [-0.286, -0.01],
        [-0.236, 0.006],
        [-0.176, 0.012],
      ],
      0.0355,
      m.accent,
      0,
      0.0008,
    );
    pistolGrip(body, m, -0.034, -0.014);
    triggerGroup(body, m, 0.0, -0.016);
    body.box(0.048, 0.11, -0.036, -0.012, 0.034, m.metal);
    const mag = new Kit();
    mag.plate(
      [
        [0.052, -0.024],
        [0.104, -0.024],
        [0.114, -0.092],
        [0.136, -0.162],
        [0.09, -0.176],
        [0.066, -0.1],
      ],
      0.026,
      m.polymer,
      0,
      0.003,
    );
    mag.plate(
      [
        [0.078, -0.04],
        [0.09, -0.04],
        [0.1, -0.096],
        [0.12, -0.158],
        [0.108, -0.162],
        [0.088, -0.1],
      ],
      0.0275,
      m.accent,
      0,
      0.0006,
    );
    const bolt = new Kit().box(0.03, 0.042, 0.022, 0.03, 0.024, m.steel, 0.028).build();
    const sightV = reflexSight(body, m, 0.03, 0.055);
    return {
      body,
      bolt,
      mag: mag.build(),
      rightHand: gripHand(m, -0.034, -0.014),
      leftHand: supportHand(m, 0.3, 0.012, 0.026),
      muzzle: new THREE.Vector3(0, 0.016, -0.61),
      eject: new THREE.Vector3(0.024, 0.028, -0.03),
      sightV,
      sightU: 0.02,
      length: 0.92,
    };
  },

  sniper: (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.09, -0.012],
        [-0.1, 0.03],
        [-0.06, 0.044],
        [0.18, 0.044],
        [0.2, 0.034],
        [0.2, 0.0],
        [0.16, -0.016],
        [-0.02, -0.022],
      ],
      0.038,
      m.metal,
    );
    body.plate(
      [
        [-0.08, 0.03],
        [-0.12, 0.022],
        [-0.17, 0.046],
        [-0.33, 0.044],
        [-0.345, 0.03],
        [-0.345, -0.08],
        [-0.32, -0.088],
        [-0.22, -0.05],
        [-0.13, -0.03],
        [-0.08, -0.016],
      ],
      0.036,
      m.accent,
      0,
      0.005,
    );
    body.plate(
      [
        [0.16, 0.02],
        [0.42, 0.016],
        [0.43, 0.004],
        [0.41, -0.014],
        [0.16, -0.016],
      ],
      0.044,
      m.accent,
      0,
      0.005,
    );
    body.tube(0.19, 0.72, 0.026, 0.0125, m.metal, 0, 0.0095);
    body.box(0.715, 0.775, 0.014, 0.038, 0.034, m.steel);
    for (let i = 0; i < 2; i++) body.box(0.727 + i * 0.022, 0.738 + i * 0.022, 0.017, 0.035, 0.036, m.polymer, 0, 0.0006);
    body.limb([-0.016, -0.02, 0.39], [-0.022, -0.026, 0.24], 0.0055, m.metal);
    body.limb([0.016, -0.02, 0.39], [0.022, -0.026, 0.24], 0.0055, m.metal);
    // Scope.
    body.tube(-0.05, 0.14, 0.084, 0.0145, m.metal);
    body.tube(0.13, 0.175, 0.084, 0.0145, m.metal, 0, 0.026);
    body.tube(0.17, 0.225, 0.084, 0.026, m.metal);
    body.tube(-0.095, -0.045, 0.084, 0.021, m.metal);
    body.tube(0.226, 0.2275, 0.084, 0.0235, m.glass);
    body.tube(-0.0965, -0.095, 0.084, 0.018, m.glass);
    body.tube(0.02, 0.05, 0.084, 0.0175, m.accent);
    body.box(-0.03, -0.012, 0.044, 0.074, 0.02, m.metal);
    body.box(0.098, 0.116, 0.044, 0.074, 0.02, m.metal);
    pistolGrip(body, m, -0.04, -0.014, 0.03);
    triggerGroup(body, m, -0.004, -0.016);
    const mag = new Kit().plate(
      [
        [0.05, -0.012],
        [0.12, -0.012],
        [0.124, -0.066],
        [0.056, -0.07],
      ],
      0.026,
      m.polymer,
    );
    const bolt = new Kit()
      .tube(-0.07, 0.0, 0.024, 0.008, m.steel, 0.012)
      .limb([0.018, 0.024, -0.02], [0.05, 0.004, -0.03], 0.0048, m.steel)
      .limb([0.053, 0.002, -0.03], [0.055, 0.0, -0.03], 0.0105, m.steel);
    return {
      body,
      bolt: bolt.build(),
      mag: mag.build(),
      rightHand: gripHand(m, -0.04, -0.014),
      leftHand: supportHand(m, 0.3, 0.0, 0.02),
      muzzle: new THREE.Vector3(0, 0.026, -0.785),
      eject: new THREE.Vector3(0.024, 0.03, -0.03),
      sightV: 0.084,
      sightU: -0.095,
      length: 1.12,
    };
  },
};

export function buildGun(weaponId: WeaponId, materials: GunMaterials): GunModel {
  const { body, ...rest } = BUILD[weaponId](materials);
  const root = new THREE.Group();
  root.add(body.build());
  for (const part of [rest.slide, rest.bolt, rest.pump, rest.mag, rest.cylinder, rest.leftHand, rest.rightHand]) {
    if (part) root.add(part);
  }
  // Moving parts are animated as offsets from here.
  root.traverse((o) => (o.userData.home = o.position.clone()));
  return { root, ...rest };
}
