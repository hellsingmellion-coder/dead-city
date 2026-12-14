import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
// FBXLoader patch (node_modules/three/examples/jsm/loaders/FBXLoader.js): in
// parseAnimationLayers, `connections.get(child.ID).parents.filter(...)[0].ID`
// crashed on FBXs with curve nodes that have no relationship parent. Patched
// to skip those curves with a console.warn. Required for the Kevin Iglesias
// FBX pack; harmless for other FBXs.

const BASE = `${import.meta.env.BASE_URL}models/weapons/`;
const TEX = `${import.meta.env.BASE_URL}models/weapons/textures/`;

// Map each game weapon id to an FBX file, a target length in world units,
// and grip fractions (where the hand holds the weapon).
// gripZ/gripY are fractions of the bounding box measured from min (0..1).
const FILES = {
  pistol:   { file: 'M9.fbx',       len: 0.45, gripZ: 0.20, gripY: 0.35 },
  shotgun:  { file: 'R870.fbx',     len: 0.88, gripZ: 0.35, gripY: 0.40 },
  smg:      { file: 'MP5SD.fbx',   len: 0.72, gripZ: 0.35, gripY: 0.40 },
  rifle:    { file: 'M16.fbx',     len: 0.99, gripZ: 0.35, gripY: 0.40 },
  sniper:   { file: 'L96.fbx',     len: 1.32, gripZ: 0.30, gripY: 0.45 },
  advrifle: { file: 'Scar.fbx',    len: 1.16, gripZ: 0.30, gripY: 0.40 },
  lmg:      { file: 'M249.fbx',    len: 1.34, gripZ: 0.30, gripY: 0.45 }
};

export class WeaponAssets {
  constructor() {
    this.loader = new FBXLoader();
    this.loader.setResourcePath(TEX);
    this.assets = new Map();
    this.ready = false;
  }

  async preload(onProgress) {
    const entries = Object.entries(FILES);
    let done = 0;
    await Promise.all(entries.map(async ([id, info]) => {
      try {
        const obj = await this.loader.loadAsync(BASE + info.file);
        const box = new THREE.Box3().setFromObject(obj);
        const size = box.getSize(new THREE.Vector3());
        const s = info.len / Math.max(0.001, size.z);
        // Approximate grip location: rear-lower part of the weapon.
        const gripX = (box.min.x + box.max.x) / 2;
        const gripY = box.min.y + size.y * info.gripY;
        const gripZ = box.min.z + size.z * info.gripZ;
        const offset = new THREE.Vector3(-gripX * s, -gripY * s, -gripZ * s);
        const muzzle = new THREE.Vector3(
          0,
          ((box.min.y + box.max.y) / 2 - gripY) * s,
          (box.max.z - gripZ) * s
        );
        obj.traverse(o => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.receiveShadow = true;
          if (o.material) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) { m.needsUpdate = false; }
          }
        });
        this.assets.set(id, { source: obj, scale: s, offset, muzzle, len: info.len });
      } catch (err) {
        console.error(`[weapons] Could not load ${info.file}`, err);
      } finally {
        done++;
        if (onProgress) onProgress(done / entries.length, done, entries.length);
      }
    }));
    this.ready = true;
    return this;
  }

  has(id) { return this.assets.has(id); }

  create(id) {
    const asset = this.assets.get(id);
    if (!asset) return null;
    const group = new THREE.Group();
    const clone = asset.source.clone();
    clone.scale.setScalar(asset.scale);
    clone.position.copy(asset.offset);
    group.add(clone);
    const muzzle = new THREE.Object3D();
    muzzle.position.copy(asset.muzzle);
    group.add(muzzle);
    group.userData.muzzle = muzzle;
    group.userData.length = asset.len;
    return group;
  }
}