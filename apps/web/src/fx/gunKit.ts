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
  white: THREE.Material;
  brass: THREE.Material;
}

const ACCENT: Record<WeaponId, number> = {
  pistol: 0x5e6675,
  "machine-pistol": 0xc22a16,
  magnum: 0x7a3b22,
  smg: 0xf2b515,
  pdw: 0x3f9a3a,
  shotgun: 0xb3541e,
  "auto-shotgun": 0xe8e2d2,
  "burst-rifle": 0xd99a2b,
  rifle: 0xd8d2c0,
  "heavy-rifle": 0xe06a14,
  lmg: 0x6d4a2c,
  marksman: 0x4f7f9c,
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
    white: std(0xe9e6dc, 0, 0.8),
    brass: std(0xe0a83a, 1, 0.35),
    dot: new THREE.MeshBasicMaterial({ color: 0xff2d1a, toneMapped: false }),
  };
}

/** Collects parts, then merges everything of one material into one mesh: a gun costs about ten draw calls. */
export class Kit {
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
export function gripHand(m: GunMaterials, u: number, v: number, lean = 0.3): THREE.Group {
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
export function supportHand(m: GunMaterials, u: number, v: number, r: number): THREE.Group {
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
export function cupHand(m: GunMaterials, u: number, v: number): THREE.Group {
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

export function triggerGroup(k: Kit, m: GunMaterials, u = 0.012, v = -0.016): void {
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

export const pistolGrip = (k: Kit, m: GunMaterials, u: number, v: number, w = 0.032) =>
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
export function reflexSight(k: Kit, m: GunMaterials, u: number, v: number): number {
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

export type Build = (m: GunMaterials) => Omit<GunModel, "root"> & { body: Kit };
