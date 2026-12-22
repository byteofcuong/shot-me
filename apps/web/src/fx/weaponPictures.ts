import { WEAPON_IDS, type WeaponId } from "@shot-me/shared";
import * as THREE from "three";
import { gunRenderer, lightScene } from "./gunLight.js";
import { buildGun, gunMaterials } from "./weaponModels.js";

/**
 * Still pictures of the 3D guns for the shop, HUD and home screen. Runs only in scripts/make-weapon-images.py, never
 * in the game: the finished files are in public/weapons.
 */
function shoot(id: WeaponId, w: number, h: number, yaw: number, pitch: number, roll: number, perspective: boolean): string {
  const renderer = gunRenderer(undefined, true);
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  const scene = new THREE.Scene();
  const dispose = lightScene(renderer, scene);
  const gun = buildGun(id, gunMaterials(id, 0xffffff));
  gun.root.remove(gun.leftHand, gun.rightHand);
  const pivot = new THREE.Group();
  pivot.add(gun.root);
  scene.add(pivot);
  pivot.rotation.set(pitch, yaw, roll, "ZXY");
  pivot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pivot);
  const [size, mid] = [box.getSize(new THREE.Vector3()), box.getCenter(new THREE.Vector3())];
  const halfW = Math.max(size.x, (size.y * w) / h) * 0.515;
  const halfH = (halfW * h) / w;
  let cam: THREE.Camera;
  if (perspective) {
    const c = new THREE.PerspectiveCamera(38, w / h, 0.01, 20);
    const dist = halfH / Math.tan(THREE.MathUtils.degToRad(19)) + size.z * 0.55;
    c.position.set(mid.x, mid.y, mid.z + dist);
    c.lookAt(mid);
    cam = c;
  } else {
    cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.01, 10);
    cam.position.set(mid.x, mid.y, 3);
    cam.lookAt(mid.x, mid.y, 0);
  }
  renderer.render(scene, cam);
  const out = renderer.domElement.toDataURL("image/webp", 0.9);
  dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}

/** File name → data URL. */
export function renderPictures(): Record<string, string> {
  const side = (id: WeaponId) => shoot(id, 640, 288, -Math.PI / 2 + 0.16, 0.1, 0, false);
  return {
    ...Object.fromEntries(WEAPON_IDS.map((id) => [id, side(id)])),
    hero: shoot("rifle", 1200, 640, -Math.PI / 2 + 0.62, 0.2, 0.2, true),
  };
}
