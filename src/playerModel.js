import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = `${import.meta.env.BASE_URL}models/player/`;
const FILES = {
  idle: 'jake-idle.glb',
  walk: 'jake-walk.glb',
  run: 'jake-run.glb',
  jump: 'jake-jump.glb',
  death: 'jake-death.glb'
};

// Survivor Jake ships one animation per GLB. All files share the same skeleton.
export class PlayerAssets {
  constructor() {
    this.loader = new GLTFLoader();
    this.scene = null;
    this.clips = {};
    this.height = 1.78;
    this.scale = 1;
    this.minY = 0;
    this.ready = false;
  }

  async preload(onProgress) {
    const entries = Object.entries(FILES);
    let done = 0;
    const loaded = {};

    await Promise.all(entries.map(async ([key, file]) => {
      try {
        loaded[key] = await this.loader.loadAsync(BASE + file);
      } catch (err) {
        console.error(`[player] Could not load ${file}`, err);
      } finally {
        done++;
        if (onProgress) onProgress(done / entries.length, done, entries.length);
      }
    }));

    if (!loaded.idle) return this;

    this.scene = loaded.idle.scene;
    for (const [key, gltf] of Object.entries(loaded)) {
      if (gltf.animations && gltf.animations[0]) this.clips[key] = gltf.animations[0];
    }
    this.prepare();
    this.ready = true;
    return this;
  }

  prepare() {
    this.scene.traverse(obj => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj.isSkinnedMesh) obj.frustumCulled = false;
    });
    this.scene.updateMatrixWorld(true);

    const bounds = new THREE.Box3().setFromObject(this.scene);
    const height = Math.max(0.001, bounds.max.y - bounds.min.y);
    this.height = 1.78;
    this.scale = this.height / height;
    this.minY = bounds.min.y;
    this.scene.scale.setScalar(this.scale);
    this.scene.position.y = -this.minY * this.scale;
  }
}
