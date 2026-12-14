import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';

const BASE = `${import.meta.env.BASE_URL}models/zombies/`;
const TARGET_HEIGHT = 1.8;

// The pack ships 16 rigged zombies. Each file contains the same five clips.
const FILES = {
  cop: 'zombie_cop.glb',
  overalls: 'zombie_overalls.glb',
  rotten_suit: 'zombie_rotten_suit.glb',
  ragged: 'zombie_ragged.glb',
  bloater: 'zombie_bloater.glb',
  yellow_hoodie: 'zombie_yellow_hoodie.glb',
  green_sweater: 'zombie_green_sweater.glb',
  brute: 'zombie_brute.glb',
  bathrobe: 'zombie_bathrobe.glb',
  office_clerk: 'zombie_office_clerk.glb',
  runner: 'zombie_runner.glb',
  grocer: 'zombie_grocer.glb',
  chef: 'zombie_chef.glb',
  red_dress: 'zombie_red_dress.glb',
  butcher: 'zombie_butcher.glb',
  red_hoodie: 'zombie_red_hoodie.glb'
};

const POOLS = {
  normal: ['cop', 'overalls', 'rotten_suit', 'ragged', 'yellow_hoodie', 'green_sweater', 'office_clerk', 'grocer', 'chef', 'red_dress', 'red_hoodie', 'bathrobe'],
  runner: ['runner', 'red_hoodie', 'yellow_hoodie'],
  armored: ['cop', 'butcher', 'brute'],
  brute: ['brute', 'butcher'],
  crawler: ['overalls', 'bathrobe', 'red_hoodie'],
  spitter: ['bloater', 'green_sweater', 'chef'],
  boss: ['brute']
};

const WALK_CLIP = {
  normal: 'shamble',
  runner: 'reach',
  armored: 'shamble',
  brute: 'shamble',
  crawler: 'drag',
  spitter: 'reach',
  boss: 'reach'
};

function findClip(animations, part) {
  return animations.find(clip => clip.name.toLowerCase().includes(part));
}

export class ZombieAssets {
  constructor() {
    this.loader = new GLTFLoader();
    this.models = new Map();
    this.ready = false;
  }

  async preload(onProgress) {
    const entries = Object.entries(FILES);
    let done = 0;
    const failed = [];

    await Promise.all(entries.map(async ([key, file]) => {
      try {
        const gltf = await this.loader.loadAsync(BASE + file);
        gltf.scene.traverse(obj => {
          if (!obj.isMesh) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.isSkinnedMesh) obj.frustumCulled = false;
        });
        this.models.set(key, {
          scene: gltf.scene,
          animations: gltf.animations,
          file
        });
      } catch (err) {
        failed.push(key);
        console.error(`[zombies] Could not load ${file}`, err);
      } finally {
        done++;
        if (onProgress) onProgress(done / entries.length, done, entries.length);
      }
    }));

    this.ready = true;
    return failed;
  }

  pick(typeKey) {
    const pool = POOLS[typeKey] || POOLS.normal;
    const available = pool.filter(key => this.models.has(key));
    if (!available.length) return null;
    return available[Math.floor(Math.random() * available.length)];
  }

  create(typeKey) {
    const key = this.pick(typeKey);
    if (!key) return null;
    const asset = this.models.get(key);
    const root = cloneSkeleton(asset.scene);

    const bounds = new THREE.Box3().setFromObject(root);
    const height = Math.max(0.1, bounds.max.y - bounds.min.y);
    const scale = TARGET_HEIGHT / height;
    root.scale.setScalar(scale);
    root.position.y = -bounds.min.y * scale;

    const mixer = new THREE.AnimationMixer(root);
    const actions = {};
    const clips = {
      idle: findClip(asset.animations, 'idle'),
      shamble: findClip(asset.animations, 'shamble'),
      drag: findClip(asset.animations, 'drag'),
      reach: findClip(asset.animations, 'reach'),
      attack: findClip(asset.animations, 'attack')
    };
    for (const [name, clip] of Object.entries(clips)) {
      if (!clip) continue;
      const action = mixer.clipAction(clip);
      if (name === 'attack') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      action.setEffectiveWeight(0);
      actions[name] = action;
    }

    const walkClip = actions[WALK_CLIP[typeKey]] ? WALK_CLIP[typeKey] : (actions.shamble ? 'shamble' : 'reach');
    const first = actions.idle || actions[walkClip] || actions.attack;
    if (first) {
      first.reset().setEffectiveWeight(1).play();
    }

    return { root, mixer, actions, key, walkClip };
  }
}
