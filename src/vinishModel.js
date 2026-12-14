import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = `${import.meta.env.BASE_URL}models/vinish/`;
const FILES = {
  idle: 'infantry-soldier.glb',
  walk: null,
  run: null,
  jump: null,
  death: null
};
// The infantry soldier GLB ships Idle/Walk/Run clips inside itself.
const SINGLE = 'infantry-soldier.glb';

export class VinishSoldierAssets {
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
    try {
      const gltf = await this.loader.loadAsync(BASE + SINGLE);
      this.scene = gltf.scene;
      // collect clips by name (Idle, Walk, Run)
      for (const clip of gltf.animations) {
        const key = clip.name.toLowerCase().replace(/\s+/g, '');
        if (key.includes('idle')) this.clips.idle = clip;
        else if (key.includes('walk')) this.clips.walk = clip;
        else if (key.includes('run')) this.clips.run = clip;
      }
      if (!this.clips.idle && gltf.animations[0]) this.clips.idle = gltf.animations[0];
      if (!this.clips.walk) this.clips.walk = this.clips.idle;
      if (!this.clips.run) this.clips.run = this.clips.walk;
      // jump/death fall back to idle
      this.clips.jump = this.clips.idle;
      this.clips.death = this.clips.idle;
      this.prepare();
      this.ready = true;
      if (onProgress) onProgress(1, 1, 1);
      return this;
    } catch (err) {
      console.error('[vinish] Could not load soldier', err);
      if (onProgress) onProgress(1, 1, 1);
      return this;
    }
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