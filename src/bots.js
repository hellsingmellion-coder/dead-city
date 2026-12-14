import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { buildWeaponModel } from './weapons.js';
import { angleLerp } from './utils.js';
import { aimBone, alignSocket, createHandSocket } from './rigUtils.js';
import { BOT_MAX, WEAPONS } from './config.js';
import { BOT_WEAPONS, botWeaponForIndex } from './balance.js';

const UP = new THREE.Vector3(0, 1, 0);
// Varied formation slots behind/around the player: different side and back distances.
const FORMATION = [
  [-1.6, -2.0], [1.6, -2.0],
  [-3.2, -3.6], [3.2, -3.6],
  [0, -5.0],
  [-2.0, -6.4], [2.0, -6.4],
  [0, -8.0]
];
const SHOTS_PER_SEC = 2;
const AIM_INTERVAL = .22;
const WALK_SPEED = 5.6;
const CATCH_UP_SPEED = 8.4;
const TELEPORT_DISTANCE = 45;
const WEAPON_PITCH = .06;

// Scratch objects; one bot updates at a time.
const _move = new THREE.Vector3();
const _alt = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _frameQ = new THREE.Quaternion();

export class Bot {
  constructor(game, index, assets, weaponId) {
    this.game = game;
    this.index = index;
    this.weaponId = weaponId || botWeaponForIndex(index);
    this.weaponCfg = WEAPONS.find(w => w.id === this.weaponId) || WEAPONS[0];
    this.pos = new THREE.Vector3();
    this.slot = new THREE.Vector3();
    this.yaw = 0;
    this.cooldown = .5 + index * .25;
    this.think = 0;
    this.target = null;

    this.group = new THREE.Group();
    this.root = cloneSkeleton(assets.scene);
    this.group.add(this.root);
    game.scene.add(this.group);

    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = {};
    for (const [name, clip] of Object.entries(assets.clips)) {
      const action = this.mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.setEffectiveWeight(0);
      this.actions[name] = action;
    }
    if (this.actions.walk) this.actions.walk.timeScale = 1.35;
    this.current = null;
    this.play('idle');

    this.hand = this.root.getObjectByName('Hand_R') || this.root.getObjectByName('RightHand') || null;
    this.bones = {
      upperR: this.root.getObjectByName('UpperArm_R') || null,
      lowerR: this.root.getObjectByName('LowerArm_R') || null
    };
    this.socket = createHandSocket(this.hand, this.group);
    const wa = game.weaponAssets;
    this.weapon = (wa && wa.has && wa.has(this.weaponId)) ? wa.create(this.weaponId) : buildWeaponModel(this.weaponId);
    if (!this.weapon) this.weapon = buildWeaponModel('rifle');
    this.socket.add(this.weapon);

    this.teleportNearPlayer();
  }

  get stats() { return this.game.player.stats; }

  // Formation slot with varied side/back distances.
  slotPos() {
    const p = this.game.player;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const [side, back] = FORMATION[this.index % FORMATION.length];
    return this.slot.set(p.pos.x - fz * side + fx * back, p.pos.y, p.pos.z + fx * side + fz * back);
  }

  teleportNearPlayer() {
    const s = this.slotPos();
    this.pos.set(s.x, this.game.world.groundAt(s.x, s.z, this.game.player.pos.y), s.z);
    this.yaw = this.game.player.yaw;
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
  }

  play(name) {
    if (this.current === name) return;
    const next = this.actions[name];
    if (!next) return;
    const prev = this.actions[this.current];
    if (prev) prev.fadeOut(.18);
    next.reset().setEffectiveWeight(1).fadeIn(.18).play();
    this.current = name;
  }

  // Keep the rifle in both hands while the walk or idle clip plays.
  holdArms() {
    const b = this.bones;
    if (!b.upperR || !b.lowerR) return;
    this.group.getWorldQuaternion(_frameQ);
    aimBone(b.upperR, b.lowerR, _move.set(.30, -.94, .12).normalize().applyQuaternion(_frameQ));
    aimBone(b.lowerR, this.hand, _alt.set(.20, 0, .98).normalize().applyQuaternion(_frameQ));
  }

  pickTarget() {
    let best = null, bestD = this.stats.botRange;
    for (const z of this.game.zombies.list) {
      if (z.dead) continue;
      const d = this.pos.distanceTo(z.pos);
      if (d < bestD) { bestD = d; best = z; }
    }
    this.target = best;
  }

  // Move one step along a flat direction unless a wall blocks it.
  tryStep(dx, dz, step) {
    const nx = this.pos.x + dx * step, nz = this.pos.z + dz * step;
    if (this.game.world.insideCollider(nx, nz, .4, this.pos.y, 1.6)) return false;
    this.pos.x = nx;
    this.pos.z = nz;
    return true;
  }

  update(dt) {
    const g = this.game, p = g.player;
    this.mixer.update(dt);
    this.think -= dt;
    if (this.think <= 0) { this.think = AIM_INTERVAL; this.pickTarget(); }
    if (this.target && this.target.dead) this.target = null;

    const slot = this.slotPos();
    const dx = slot.x - this.pos.x, dz = slot.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    let moving = false;
    if (dist > 1.5) {
      const step = Math.min(dist, (dist > 12 ? CATCH_UP_SPEED : WALK_SPEED) * dt);
      _move.set(dx / dist, 0, dz / dist);
      if (this.tryStep(_move.x, _move.z, step)) moving = true;
      else {
        // Sidestep a wall instead of pushing into it.
        _alt.copy(_move).applyAxisAngle(UP, .9);
        moving = this.tryStep(_alt.x, _alt.z, step);
      }
      this.pos.y = g.world.groundAt(this.pos.x, this.pos.z, this.pos.y);
    }
    if (this.pos.distanceTo(p.pos) > TELEPORT_DISTANCE) {
      this.teleportNearPlayer();
      moving = false;
    }

    const face = this.target ? this.target.pos : (moving ? slot : p.pos);
    const wantYaw = Math.atan2(face.x - this.pos.x, face.z - this.pos.z);
    this.yaw = angleLerp(this.yaw, wantYaw, 1 - Math.exp(-9 * dt));
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
    this.group.updateMatrixWorld(true);
    this.holdArms();
    alignSocket(this.socket, this.hand, this.group, WEAPON_PITCH);
    this.play(moving ? 'walk' : 'idle');

    this.cooldown = Math.max(0, this.cooldown - dt);
    if (this.target && this.cooldown <= 0) this.fire();
  }

  fire() {
    const g = this.game, z = this.target;
    if (!z || z.dead) return;
    _eye.set(this.pos.x, this.pos.y + 1.55, this.pos.z);
    _aim.copy(z.pos).setY(z.pos.y + z.chestY);
    if (!g.world.lineOfSight(_eye, _aim)) {
      // Wait a moment before trying again, so a blocked bot does not raycast
      // on every frame.
      this.cooldown = .2;
      return;
    }

    this.weapon.userData.muzzle.getWorldPosition(_muzzle);
    _dir.copy(_aim).sub(_muzzle).normalize();
    const dmg = this.weaponCfg.damage * this.stats.botDamageMul * (.9 + Math.random() * .2);
    const killed = z.takeDamage(dmg, false, this.pos);
    g.effects.tracer(_muzzle, _aim, 0x9fe8ff);
    g.effects.muzzle(_muzzle, _dir, .7);
    g.effects.blood(_aim, _dir);
    if (!g.audio.playSample(this.weaponId, .3, 1.12, .3)) g.audio.shot(this.weaponId);
    if (killed) g.onKill(z);
    const shotsPerSec = Math.min(SHOTS_PER_SEC, this.weaponCfg.rpm / 60);
    this.cooldown = 1 / (Math.max(.4, shotsPerSec) * this.stats.botRateMul);
  }

  // Geometry and materials come from the shared soldier model, so only the
  // scene graph is dropped here.
  remove() {
    this.mixer.stopAllAction();
    this.game.scene.remove(this.group);
  }
}

export class BotManager {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.assets = null;
  }

  setAssets(assets) { this.assets = assets; }

  // Match the live bot count to the bought squad ranks.
  sync() {
    if (!this.assets || !this.assets.ready) return;
    const want = Math.min(BOT_MAX, this.game.player.stats.botCount || 0);
    while (this.list.length < want) {
      const idx = this.list.length;
      const weaponId = botWeaponForIndex(idx);
      this.list.push(new Bot(this.game, idx, this.assets, weaponId));
    }
    while (this.list.length > want) this.list.pop().remove();
  }

  update(dt) {
    for (const bot of this.list) bot.update(dt);
  }
}
