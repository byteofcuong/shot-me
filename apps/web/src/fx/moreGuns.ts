import type { WeaponId } from "@shot-me/shared";
import * as THREE from "three";
import {
  Kit,
  cupHand,
  gripHand,
  pistolGrip,
  reflexSight,
  supportHand,
  triggerGroup,
  type Build,
  type GunMaterials,
} from "./gunKit.js";

/** The second half of the armoury (ADR 0010). Each one borrows a mark from the animal it is named after. */

type NewGun = Extract<
  WeaponId,
  "machine-pistol" | "pdw" | "auto-shotgun" | "burst-rifle" | "heavy-rifle" | "lmg" | "marksman"
>;

/** Short scope for the marksman rifle; returns the height of its axis. */
function shortScope(k: Kit, m: GunMaterials, u: number, v: number): number {
  const eye = v + 0.036;
  k.tube(u, u + 0.13, eye, 0.0135, m.metal);
  k.tube(u + 0.12, u + 0.15, eye, 0.0135, m.metal, 0, 0.022);
  k.tube(u + 0.148, u + 0.185, eye, 0.022, m.metal);
  k.tube(u - 0.035, u + 0.004, eye, 0.0185, m.metal);
  k.tube(u + 0.1855, u + 0.187, eye, 0.0198, m.glass);
  k.tube(u - 0.0365, u - 0.035, eye, 0.016, m.glass);
  k.tube(u + 0.05, u + 0.075, eye, 0.0165, m.accent);
  k.box(u + 0.012, u + 0.028, v, eye - 0.008, 0.019, m.metal);
  k.box(u + 0.095, u + 0.111, v, eye - 0.008, 0.019, m.metal);
  return eye;
}

export const MORE_GUNS: Record<NewGun, Build> = {
  // Kiến Lửa: small, red, and it bites fast. Long magazine, ported muzzle, stub grip in front.
  "machine-pistol": (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.06, 0.0],
        [0.135, 0.004],
        [0.14, -0.012],
        [0.052, -0.016],
        [0.03, -0.022],
        [-0.05, -0.018],
      ],
      0.028,
      m.polymer,
    );
    body.plate(
      [
        [0.086, -0.01],
        [0.122, -0.01],
        [0.112, -0.07],
        [0.088, -0.07],
      ],
      0.024,
      m.polymer,
      0,
      0.005,
    );
    pistolGrip(body, m, -0.012, -0.012, 0.03);
    triggerGroup(body, m, 0.012, -0.018);
    body.tube(0.13, 0.186, 0.019, 0.0125, m.steel);
    for (let i = 0; i < 3; i++) body.box(0.146 + i * 0.012, 0.152 + i * 0.012, 0.014, 0.024, 0.0265, m.polymer, 0, 0.0004);
    const slide = new Kit()
      .plate(
        [
          [-0.07, 0.004],
          [0.13, 0.006],
          [0.136, 0.014],
          [0.126, 0.038],
          [-0.05, 0.038],
          [-0.072, 0.026],
        ],
        0.029,
        m.metal,
      )
      .box(0.01, 0.046, 0.021, 0.036, 0.012, m.steel, 0.0098)
      .box(-0.052, -0.044, 0.038, 0.0455, 0.006, m.metal, -0.0075, 0.0008)
      .box(-0.052, -0.044, 0.038, 0.0455, 0.006, m.metal, 0.0075, 0.0008)
      .box(0.112, 0.12, 0.038, 0.0455, 0.004, m.dot, 0, 0.0008);
    for (let i = 0; i < 3; i++) {
      slide.plate(
        [
          [0.054 + i * 0.022, 0.009],
          [0.064 + i * 0.022, 0.009],
          [0.074 + i * 0.022, 0.034],
          [0.064 + i * 0.022, 0.034],
        ],
        0.0302,
        m.accent,
        0,
        0.0005,
      );
    }
    const mag = new Kit()
      .plate(
        [
          [-0.034, -0.03],
          [0.002, -0.03],
          [-0.026, -0.166],
          [-0.072, -0.164],
        ],
        0.023,
        m.metal,
      )
      .plate(
        [
          [-0.024, -0.166],
          [-0.074, -0.163],
          [-0.076, -0.174],
          [-0.024, -0.177],
        ],
        0.028,
        m.accent,
      );
    return {
      body,
      slide: slide.build(),
      mag: mag.build(),
      rightHand: gripHand(m, -0.012, -0.012),
      leftHand: cupHand(m, -0.012, -0.012),
      muzzle: new THREE.Vector3(0, 0.019, -0.195),
      eject: new THREE.Vector3(0.016, 0.03, -0.03),
      sightV: 0.0445,
      sightU: -0.052,
      length: 0.26,
    };
  },

  // Rắn Lục: one smooth green-backed curve with the magazine lying along its back.
  pdw: (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.23, 0.03],
        [-0.2, 0.048],
        [0.11, 0.048],
        [0.17, 0.034],
        [0.172, 0.006],
        [0.128, -0.012],
        [0.112, -0.058],
        [0.082, -0.062],
        [0.07, -0.022],
        [0.02, -0.02],
        [-0.034, -0.02],
        [-0.12, -0.03],
        [-0.2, -0.074],
        [-0.236, -0.07],
      ],
      0.044,
      m.polymer,
      0,
      0.008,
    );
    body.plate(
      [
        [-0.226, 0.024],
        [-0.196, 0.036],
        [0.1, 0.036],
        [0.15, 0.024],
        [0.09, 0.02],
        [-0.12, 0.012],
        [-0.216, -0.02],
      ],
      0.0462,
      m.accent,
      0,
      0.001,
    );
    for (let i = 0; i < 9; i++)
      body.plate(
        [
          [-0.18 + i * 0.03, 0.026],
          [-0.17 + i * 0.03, 0.032],
          [-0.16 + i * 0.03, 0.026],
          [-0.17 + i * 0.03, 0.02],
        ],
        0.0474,
        m.polymer,
        0,
        0.0004,
      );
    body.box(-0.03, 0.02, -0.006, 0.008, 0.008, m.steel, 0.0195);
    body.tube(0.165, 0.2, 0.02, 0.012, m.metal);
    body.tube(0.198, 0.268, 0.02, 0.0165, m.steel);
    for (let i = 0; i < 4; i++) body.tube(0.208 + i * 0.014, 0.212 + i * 0.014, 0.02, 0.0171, m.polymer);
    pistolGrip(body, m, -0.022, -0.014, 0.03);
    triggerGroup(body, m, 0.012, -0.016);
    body.box(-0.06, 0.09, 0.072, 0.08, 0.02, m.metal);
    body.box(-0.055, -0.035, 0.046, 0.074, 0.018, m.metal);
    body.box(0.068, 0.088, 0.046, 0.074, 0.018, m.metal);
    const mag = new Kit()
      .box(-0.19, 0.06, 0.05, 0.066, 0.026, m.glass, 0, 0.003)
      .box(-0.186, 0.05, 0.052, 0.058, 0.02, m.steel, 0, 0.002)
      .box(-0.196, -0.178, 0.049, 0.068, 0.03, m.accent);
    const bolt = new Kit().box(0.07, 0.084, 0.026, 0.034, 0.026, m.steel, 0.028).build();
    const sightV = reflexSight(body, m, 0.0, 0.08);
    return {
      body,
      bolt,
      mag: mag.build(),
      rightHand: gripHand(m, -0.022, -0.014),
      leftHand: supportHand(m, 0.13, 0.0, 0.026),
      muzzle: new THREE.Vector3(0, 0.02, -0.278),
      eject: new THREE.Vector3(0.024, 0.0, 0.0),
      sightV,
      sightU: -0.01,
      length: 0.51,
    };
  },

  // Gấu Ngựa: a black block of a gun with the moon bear's pale V, fed from a drum.
  "auto-shotgun": (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.12, -0.012],
        [-0.12, 0.044],
        [-0.09, 0.056],
        [0.2, 0.056],
        [0.226, 0.04],
        [0.226, -0.016],
        [0.12, -0.024],
        [-0.03, -0.024],
      ],
      0.05,
      m.polymer,
      0,
      0.004,
    );
    // The V.
    body.plate(
      [
        [0.02, 0.05],
        [0.044, 0.05],
        [0.078, 0.004],
        [0.112, 0.05],
        [0.136, 0.05],
        [0.09, -0.016],
        [0.066, -0.016],
      ],
      0.0522,
      m.accent,
      0,
      0.0008,
    );
    body.box(-0.05, 0.008, 0.016, 0.04, 0.008, m.steel, 0.0225);
    body.tube(0.22, 0.5, 0.032, 0.015, m.metal);
    body.plate(
      [
        [0.222, 0.058],
        [0.42, 0.054],
        [0.436, 0.04],
        [0.43, -0.004],
        [0.4, -0.014],
        [0.222, -0.014],
      ],
      0.046,
      m.metal,
      0,
      0.004,
    );
    for (let i = 0; i < 6; i++) body.box(0.244 + i * 0.028, 0.258 + i * 0.028, 0.012, 0.042, 0.0474, m.polymer, 0, 0.0005);
    body.tube(0.49, 0.545, 0.032, 0.021, m.steel);
    for (let i = 0; i < 3; i++) body.box(0.502 + i * 0.013, 0.508 + i * 0.013, 0.024, 0.04, 0.0432, m.polymer, 0, 0.0004);
    body.rail(-0.1, 0.2, 0.056, m.metal);
    body.plate(
      [
        [-0.115, 0.046],
        [-0.29, 0.046],
        [-0.306, 0.034],
        [-0.306, -0.086],
        [-0.276, -0.094],
        [-0.248, -0.03],
        [-0.13, -0.012],
      ],
      0.04,
      m.polymer,
      0,
      0.005,
    );
    body.box(-0.322, -0.304, -0.092, 0.044, 0.042, m.grip);
    pistolGrip(body, m, -0.046, -0.016, 0.034);
    triggerGroup(body, m, -0.01, -0.018);
    const mag = new Kit();
    const drum = new THREE.CylinderGeometry(0.056, 0.056, 0.05, 28);
    drum.rotateZ(Math.PI / 2);
    drum.translate(0, -0.088, -0.086);
    mag.add(drum, m.metal);
    const hub = new THREE.CylinderGeometry(0.024, 0.024, 0.056, 20);
    hub.rotateZ(Math.PI / 2);
    hub.translate(0, -0.088, -0.086);
    mag.add(hub, m.accent);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const g = new THREE.CylinderGeometry(0.0065, 0.0065, 0.053, 10);
      g.rotateZ(Math.PI / 2);
      g.translate(0, -0.088 + Math.sin(a) * 0.041, -0.086 - Math.cos(a) * 0.041);
      mag.add(g, m.polymer);
    }
    mag.box(0.056, 0.116, -0.05, -0.016, 0.038, m.metal);
    const bolt = new Kit().box(-0.012, 0.004, 0.026, 0.036, 0.028, m.steel, 0.034).build();
    const sightV = reflexSight(body, m, 0.02, 0.065);
    return {
      body,
      bolt,
      mag: mag.build(),
      rightHand: gripHand(m, -0.046, -0.016),
      leftHand: supportHand(m, 0.33, 0.012, 0.026),
      muzzle: new THREE.Vector3(0, 0.032, -0.556),
      eject: new THREE.Vector3(0.028, 0.028, -0.0),
      sightV,
      sightU: 0.01,
      length: 0.88,
    };
  },

  // Báo Gấm: a compact bullpup in clouded-leopard yellow with dark clouds.
  "burst-rifle": (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.3, 0.046],
        [0.11, 0.05],
        [0.2, 0.042],
        [0.33, 0.034],
        [0.336, 0.004],
        [0.3, -0.012],
        [0.08, -0.016],
        [0.02, -0.022],
        [-0.03, -0.022],
        [-0.17, -0.036],
        [-0.28, -0.082],
        [-0.312, -0.078],
      ],
      0.044,
      m.accent,
      0,
      0.005,
    );
    const cloud = (u: number, v: number, s: number) =>
      body.plate(
        [
          [u - 0.02 * s, v - 0.004 * s],
          [u - 0.008 * s, v + 0.012 * s],
          [u + 0.013 * s, v + 0.013 * s],
          [u + 0.023 * s, v],
          [u + 0.01 * s, v - 0.013 * s],
          [u - 0.01 * s, v - 0.014 * s],
        ],
        0.0458,
        m.polymer,
        0,
        0.0006,
      );
    for (const [u, v, s] of [[-0.262, 0.012, 1.1], [-0.262, -0.044, 0.9], [-0.214, 0.026, 0.9], [-0.206, -0.02, 1], [0.14, 0.024, 1], [0.19, 0.008, 0.9], [0.236, 0.022, 0.85], [0.28, 0.008, 0.75]] as const) cloud(u, v, s);
    body.box(-0.15, 0.1, 0.014, 0.034, 0.0466, m.metal, 0, 0.001);
    body.box(-0.12, -0.066, 0.016, 0.032, 0.008, m.steel, 0.0215);
    body.tube(0.33, 0.44, 0.018, 0.0092, m.metal);
    body.tube(0.436, 0.5, 0.018, 0.0145, m.steel);
    body.box(0.45, 0.486, 0.014, 0.022, 0.0302, m.polymer, 0, 0.0005);
    body.box(-0.325, -0.306, -0.08, 0.044, 0.04, m.grip);
    body.box(-0.08, 0.17, 0.05, 0.058, 0.018, m.metal);
    body.rail(-0.07, 0.16, 0.056, m.metal);
    pistolGrip(body, m, -0.006, -0.014);
    triggerGroup(body, m, 0.03, -0.016);
    const mag = new Kit()
      .plate(
        [
          [-0.15, -0.026],
          [-0.096, -0.026],
          [-0.082, -0.1],
          [-0.066, -0.15],
          [-0.112, -0.164],
          [-0.136, -0.1],
        ],
        0.026,
        m.metal,
        0,
        0.003,
      )
      .plate(
        [
          [-0.066, -0.15],
          [-0.112, -0.164],
          [-0.11, -0.174],
          [-0.062, -0.16],
        ],
        0.031,
        m.accent,
      );
    const bolt = new Kit().box(0.06, 0.072, 0.024, 0.032, 0.026, m.steel, 0.03).build();
    const sightV = reflexSight(body, m, 0.03, 0.065);
    return {
      body,
      bolt,
      mag: mag.build(),
      rightHand: gripHand(m, -0.006, -0.014),
      leftHand: supportHand(m, 0.23, 0.01, 0.024),
      muzzle: new THREE.Vector3(0, 0.018, -0.512),
      eject: new THREE.Vector3(0.024, 0.026, 0.09),
      sightV,
      sightU: 0.02,
      length: 0.83,
    };
  },

  // Hổ Xám: long, heavy, tiger stripes burnt across the furniture.
  "heavy-rifle": (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.11, -0.01],
        [-0.11, 0.034],
        [-0.08, 0.05],
        [0.13, 0.05],
        [0.16, 0.036],
        [0.16, -0.012],
        [0.12, -0.022],
        [-0.03, -0.022],
      ],
      0.042,
      m.metal,
    );
    body.box(-0.01, 0.054, 0.02, 0.038, 0.008, m.steel, 0.0185);
    const stripes = (u0: number, u1: number, v0: number, v1: number, w: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const u = u0 + ((u1 - u0) * i) / n;
        const mid = (v0 + v1) / 2;
        body.plate(
          i % 2
            ? [[u, v1], [u + 0.013, v1], [u + 0.017, mid - 0.004]]
            : [[u + 0.004, v0], [u + 0.017, v0], [u + 0.012, mid + 0.006]],
          w,
          m.polymer,
          0,
          0.0005,
        );
      }
    };
    body.plate(
      [
        [0.156, 0.03],
        [0.4, 0.026],
        [0.414, 0.012],
        [0.4, -0.016],
        [0.156, -0.02],
      ],
      0.046,
      m.accent,
      0,
      0.006,
    );
    stripes(0.172, 0.39, -0.0165, 0.0265, 0.0474, 11);
    body.tube(0.156, 0.4, 0.042, 0.0105, m.metal);
    body.tube(0.4, 0.62, 0.018, 0.0098, m.metal);
    body.box(0.51, 0.53, 0.012, 0.062, 0.012, m.metal);
    body.tube(0.616, 0.7, 0.018, 0.0155, m.steel);
    for (let i = 0; i < 4; i++) body.box(0.63 + i * 0.016, 0.638 + i * 0.016, 0.014, 0.022, 0.0322, m.polymer, 0, 0.0005);
    body.plate(
      [
        [-0.105, 0.036],
        [-0.2, 0.034],
        [-0.36, 0.028],
        [-0.37, -0.088],
        [-0.34, -0.096],
        [-0.2, -0.04],
        [-0.105, -0.014],
      ],
      0.038,
      m.accent,
      0,
      0.006,
    );
    stripes(-0.345, -0.17, -0.036, 0.024, 0.0394, 8);
    body.box(-0.386, -0.366, -0.094, 0.028, 0.04, m.grip);
    pistolGrip(body, m, -0.05, -0.014, 0.033);
    triggerGroup(body, m, -0.012, -0.016);
    body.rail(-0.07, 0.12, 0.05, m.metal);
    const mag = new Kit()
      .plate(
        [
          [0.05, -0.02],
          [0.12, -0.02],
          [0.132, -0.128],
          [0.066, -0.138],
        ],
        0.03,
        m.metal,
        0,
        0.003,
      )
      .plate(
        [
          [0.132, -0.128],
          [0.066, -0.138],
          [0.066, -0.147],
          [0.135, -0.137],
        ],
        0.034,
        m.polymer,
      );
    const bolt = new Kit().limb([0.024, 0.03, 0.03], [0.05, 0.034, 0.03], 0.0052, m.steel).build();
    const sightV = reflexSight(body, m, 0.02, 0.059);
    return {
      body,
      bolt,
      mag: mag.build(),
      rightHand: gripHand(m, -0.05, -0.014),
      leftHand: supportHand(m, 0.29, 0.006, 0.022),
      muzzle: new THREE.Vector3(0, 0.018, -0.71),
      eject: new THREE.Vector3(0.024, 0.03, -0.02),
      sightV,
      sightU: 0.01,
      length: 1.08,
    };
  },

  // Bò Tót: the gaur, dark brown and huge, white from the knees down.
  lmg: (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.13, -0.014],
        [-0.13, 0.05],
        [-0.1, 0.066],
        [0.15, 0.066],
        [0.19, 0.05],
        [0.19, -0.02],
        [0.13, -0.028],
        [-0.04, -0.028],
      ],
      0.052,
      m.metal,
      0,
      0.004,
    );
    body.plate(
      [
        [-0.09, 0.064],
        [0.13, 0.064],
        [0.12, 0.08],
        [-0.08, 0.08],
      ],
      0.046,
      m.accent,
    );
    body.box(-0.03, 0.045, 0.024, 0.046, 0.008, m.steel, 0.0235);
    body.plate(
      [
        [0.186, 0.05],
        [0.36, 0.044],
        [0.37, 0.03],
        [0.36, -0.018],
        [0.186, -0.024],
      ],
      0.054,
      m.accent,
      0,
      0.005,
    );
    for (let i = 0; i < 5; i++) body.box(0.204 + i * 0.031, 0.222 + i * 0.031, 0.004, 0.03, 0.0556, m.polymer, 0, 0.0008);
    body.tube(0.36, 0.7, 0.024, 0.0125, m.metal);
    for (let i = 0; i < 9; i++) body.tube(0.384 + i * 0.024, 0.392 + i * 0.024, 0.024, 0.0185, m.metal);
    body.tube(0.69, 0.752, 0.024, 0.018, m.steel, 0, 0.022);
    body.box(0.62, 0.634, 0.03, 0.082, 0.008, m.metal);
    // Carrying handle.
    body.limb([0, 0.078, 0.2], [0, 0.124, 0.23], 0.0062, m.metal);
    body.limb([0, 0.124, 0.23], [0, 0.124, 0.33], 0.0098, m.grip);
    body.limb([0, 0.124, 0.33], [0, 0.05, 0.35], 0.0062, m.metal);
    // Folded-out legs, white at the bottom.
    for (const s of [-1, 1]) {
      body.limb([0.014 * s, 0.006, 0.56], [0.055 * s, -0.1, 0.6], 0.0062, m.metal);
      body.limb([0.055 * s, -0.1, 0.6], [0.076 * s, -0.152, 0.62], 0.0074, m.white);
    }
    body.plate(
      [
        [-0.125, 0.052],
        [-0.31, 0.05],
        [-0.34, 0.036],
        [-0.344, -0.08],
        [-0.306, -0.092],
        [-0.26, -0.036],
        [-0.13, -0.014],
      ],
      0.044,
      m.polymer,
      0,
      0.006,
    );
    body.plate(
      [
        [-0.17, 0.04],
        [-0.3, 0.04],
        [-0.314, -0.03],
        [-0.27, -0.022],
        [-0.17, 0.0],
      ],
      0.0456,
      m.accent,
      0,
      0.001,
    );
    pistolGrip(body, m, -0.06, -0.018, 0.034);
    triggerGroup(body, m, -0.022, -0.02);
    const mag = new Kit()
      .box(0.03, 0.156, -0.15, -0.034, 0.078, m.polymer, -0.006, 0.006)
      .box(0.044, 0.142, -0.13, -0.052, 0.0815, m.accent, -0.006, 0.002)
      .box(0.03, 0.156, -0.15, -0.138, 0.0835, m.white, -0.006, 0.003);
    for (let i = 0; i < 6; i++) {
      const g = new THREE.CylinderGeometry(0.0052, 0.0052, 0.046, 8);
      g.rotateX(Math.PI / 2);
      g.translate(-0.036, -0.03 + i * 0.0115, -0.09 + (i % 2) * 0.004);
      mag.add(g, m.brass);
    }
    const bolt = new Kit().box(0.06, 0.078, 0.028, 0.038, 0.03, m.steel, 0.036).build();
    const sightV = reflexSight(body, m, 0.02, 0.08);
    return {
      body,
      bolt,
      mag: mag.build(),
      rightHand: gripHand(m, -0.06, -0.018),
      leftHand: supportHand(m, 0.28, 0.008, 0.032),
      muzzle: new THREE.Vector3(0, 0.024, -0.765),
      eject: new THREE.Vector3(0.03, 0.02, -0.02),
      sightV,
      sightU: 0.01,
      length: 1.1,
    };
  },

  // Chim Cắt: the falcon, slim and slate blue, with a feathered handguard and an open stock.
  marksman: (m) => {
    const body = new Kit();
    body.plate(
      [
        [-0.1, -0.008],
        [-0.1, 0.032],
        [-0.08, 0.042],
        [0.15, 0.042],
        [0.17, 0.032],
        [0.17, -0.01],
        [0.11, -0.02],
        [-0.03, -0.02],
      ],
      0.036,
      m.metal,
    );
    body.box(0.0, 0.058, 0.016, 0.034, 0.008, m.steel, 0.0158);
    body.plate(
      [
        [0.166, 0.04],
        [0.46, 0.034],
        [0.478, 0.022],
        [0.45, -0.004],
        [0.166, -0.012],
      ],
      0.04,
      m.accent,
      0,
      0.004,
    );
    // Feathers: slanted cuts that shorten towards the muzzle.
    for (let i = 0; i < 8; i++) {
      const u = 0.19 + i * 0.032;
      body.plate(
        [
          [u, 0.002],
          [u + 0.007, 0.0],
          [u + 0.03 - i * 0.0015, 0.028 - i * 0.001],
          [u + 0.02 - i * 0.0015, 0.029 - i * 0.001],
        ],
        0.0414,
        m.polymer,
        0,
        0.0005,
      );
    }
    body.tube(0.47, 0.66, 0.018, 0.0088, m.metal, 0, 0.0078);
    body.tube(0.655, 0.725, 0.018, 0.013, m.steel);
    for (let i = 0; i < 3; i++) body.box(0.67 + i * 0.016, 0.678 + i * 0.016, 0.014, 0.022, 0.0272, m.polymer, 0, 0.0005);
    body.rail(-0.08, 0.44, 0.042, m.metal, 0.019);
    // Open stock.
    body.plate(
      [
        [-0.096, 0.036],
        [-0.32, 0.036],
        [-0.336, 0.02],
        [-0.096, 0.016],
      ],
      0.028,
      m.accent,
      0,
      0.003,
    );
    body.plate(
      [
        [-0.306, 0.03],
        [-0.34, 0.03],
        [-0.346, -0.086],
        [-0.322, -0.092],
      ],
      0.032,
      m.polymer,
      0,
      0.003,
    );
    body.plate(
      [
        [-0.324, -0.09],
        [-0.33, -0.066],
        [-0.13, 0.004],
        [-0.1, -0.01],
      ],
      0.024,
      m.accent,
      0,
      0.003,
    );
    body.plate(
      [
        [-0.17, 0.036],
        [-0.28, 0.036],
        [-0.27, 0.058],
        [-0.18, 0.058],
      ],
      0.03,
      m.polymer,
      0,
      0.004,
    );
    pistolGrip(body, m, -0.036, -0.014, 0.03);
    triggerGroup(body, m, -0.002, -0.016);
    const mag = new Kit()
      .plate(
        [
          [0.056, -0.018],
          [0.116, -0.018],
          [0.122, -0.092],
          [0.066, -0.1],
        ],
        0.025,
        m.polymer,
        0,
        0.003,
      )
      .box(0.064, 0.124, -0.107, -0.097, 0.029, m.accent);
    const bolt = new Kit().box(0.03, 0.044, 0.02, 0.028, 0.024, m.steel, 0.026).build();
    const sightV = shortScope(body, m, 0.0, 0.051);
    return {
      body,
      bolt,
      mag: mag.build(),
      rightHand: gripHand(m, -0.036, -0.014),
      leftHand: supportHand(m, 0.31, 0.012, 0.022),
      muzzle: new THREE.Vector3(0, 0.018, -0.735),
      eject: new THREE.Vector3(0.022, 0.026, -0.03),
      sightV,
      sightU: -0.036,
      length: 1.07,
    };
  },
};
