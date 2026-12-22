import { WEAPON_IDS, type WeaponId } from "@shot-me/shared";
import * as THREE from "three";
import { gunRenderer, lightScene } from "./gunLight.js";
import { buildGun, gunMaterials } from "./weaponModels.js";

/**
 * Still pictures of the 3D guns for the shop and the HUD. Runs only in scripts/make-weapon-images.py, never
 * in the game: the finished files are in public/weapons.
 */
function shoot(id: WeaponId, w: number, h: number, yaw: number, pitch: number, roll: number): string {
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
  const cam = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.01, 10);
  cam.position.set(mid.x, mid.y, 3);
  cam.lookAt(mid.x, mid.y, 0);
  renderer.render(scene, cam);
  const out = renderer.domElement.toDataURL("image/webp", 0.9);
  dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  return out;
}

/** File name → data URL. */
export function renderPictures(): Record<string, string> {
  const side = (id: WeaponId) => shoot(id, 640, 288, -Math.PI / 2 + 0.16, 0.1, 0);
  return {
    ...Object.fromEntries(WEAPON_IDS.map((id) => [id, side(id)])),
  };
}
