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
  type GunModel,
} from "./gunKit.js";
import { MORE_GUNS } from "./moreGuns.js";

export { gunMaterials, type GunMaterials, type GunModel } from "./gunKit.js";

const BUILD: Record<WeaponId, Build> = {
  ...MORE_GUNS,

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
