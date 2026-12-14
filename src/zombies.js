import * as THREE from 'three';
;
import { createHumanoid, animateRig } from './rig.js';
import { ZOMBIE_TYPES } from './config.js';
import { zombieCap, spawnInterval, spawnBatch } from './balance.js';
import { clamp, damp, angleLerp, rand } from './utils.js';

const UP = new THREE.Vector3(0, 1, 0);
const ANGLES = [0, .55, -.55, 1.1, -1.1, 1.7, -1.7, 2.4, -2.4];
// Zombies closer than this to the player run their full update every frame.
const NEAR_DIST_SQ = 55 * 55;
// Far zombies update this often (seconds of game time).
const FAR_STEP = .1;
// Neighbour grid for crowd separation.
const CELL = 2;
const CELL_STRIDE = 4096;

// Scratch vectors. One zombie updates at a time, so these are reused.
const _eye = new THREE.Vector3();
const _targetEye = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _to = new THREE.Vector3();
const _desired = new THREE.Vector3();
const _cand = new THREE.Vector3();
const _chosen = new THREE.Vector3();
const _sep = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _back = new THREE.Vector3();

export class Zombie {
  constructor(game, typeKey, x, z, opts = {}) {
    this.game = game;
    this.typeKey = typeKey;
    this.cfg = ZOMBIE_TYPES[typeKey];
    this.scale = this.cfg.scale;
    this.rig = createHumanoid('zombie', this.cfg.variant);
    this.rig.group.scale.setScalar(this.scale);
    this.pos = new THREE.Vector3(x, game.world.groundAt(x, z, 0), z);
    this.spawnPos = this.pos.clone();
    this.yaw = Math.random() * Math.PI * 2;
    this.state = 'idle';
    this.hp = this.cfg.hp * (1 + Math.min(.8, game.kills * .0035));
    this.maxHp = this.hp;
    this.dead = false;
    this.deadT = 0;
    this.netId = null;
    this.netX = undefined;
    this.netZ = undefined;
    this.attackCd = .8 + Math.random();
    this.attackT = 0;
    this.stagger = 0;
    this.lastSeen = -99;
    this.lastKnown = this.pos.clone();
    this.wander = this.pos.clone();
    this.wanderTimer = rand(0, 4);
    this.growlTimer = rand(2, 9);
    this.speed = this.cfg.speed * rand(.88, 1.09);
    this.isBoss = typeKey === 'boss';
    this.pendingProjectile = false;
    this.stuck = 0;
    this.spotted = false;
    this.curSpeed = 0;
    this.surge = 0;
    this.strafe = (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.45);
    this.visual = null;
    this.visualMixer = null;
    this.visualActions = null;
    this.visualWalk = null;
    this.visualCurrent = null;
    this.visualSpeed = 0;
    this.farAcc = 0;
    const visual = game.zombieAssets ? game.zombieAssets.create(typeKey) : null;
    if (visual) {
      this.visual = visual;
      this.visualMixer = visual.mixer;
      this.visualActions = visual.actions;
      this.visualWalk = visual.walkClip;
      this.visualCurrent = visual.actions.idle ? 'idle' : visual.walkClip;
      this.rig.mesh.visible = false;
      if (this.rig.eyes) this.rig.eyes.visible = false;
      this.rig.group.add(visual.root);
    }
    this.rig.group.position.copy(this.pos);
    this.rig.group.rotation.y = this.yaw;
    game.scene.add(this.rig.group);
    if (this.isBoss) this.game.audio.roar();
  }

  get eyePos() { return new THREE.Vector3(this.pos.x, this.pos.y + 1.6 * this.scale, this.pos.z); }
  get chestY() { return 1.23 * this.scale; }
  get headY() { return 1.64 * this.scale; }

  rayHit(origin, dir, maxDist) {
    const spheres = [
      { y: this.chestY, r: .48 * this.scale, head: false },
      { y: this.headY, r: .245 * this.scale, head: true }
    ];
    let best = null;
    for (const s of spheres) {
      const cx = this.pos.x, cy = this.pos.y + s.y, cz = this.pos.z;
      const ox = origin.x - cx, oy = origin.y - cy, oz = origin.z - cz;
      const b = ox * dir.x + oy * dir.y + oz * dir.z;
      const c = ox * ox + oy * oy + oz * oz - s.r * s.r;
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t < .1 || t > maxDist) continue;
      if (!best || t < best.dist) best = { dist: t, head: s.head, point: origin.clone().addScaledVector(dir, t) };
    }
    return best;
  }

  takeDamage(amount, head, from) {
    if (this.dead) return false;
    const dmg = amount * (1 - this.cfg.armor);
    this.hp -= dmg;
    // Off-host players report damage so the host keeps one true zombie health.
    if (this.netId != null && this.game.coop?.isClient) this.game.coop.sendHit(this.netId, dmg, head);
    this.stagger = Math.max(this.stagger, head ? .45 : .18);
    this.alerted = true;
    this.lastKnown.copy(this.game.player.pos);
    this.state = 'chase';
    if (from) {
      const push = this.pos.clone().sub(from).setY(0).normalize().multiplyScalar(this.isBoss ? .03 : .16);
      this.pos.add(push);
    }
    if (this.hp <= 0) { this.die(head); return true; }
    return false;
  }

  // Client copy: follow the host snapshot instead of thinking for itself.
  netTick(dt) {
    if (this.dead) {
      this.deadT += dt;
      if (this.visualMixer) this.visualMixer.update(dt * .4);
      const fall = clamp(this.deadT * 2.2, 0, 1);
      this.rig.group.rotation.x = -1.45 * fall;
      this.rig.group.position.copy(this.pos);
      this.rig.group.position.y = this.pos.y + .12 * fall;
      return;
    }
    const k = 1 - Math.exp(-14 * dt);
    if (this.netX !== undefined) {
      this.pos.x += (this.netX - this.pos.x) * k;
      this.pos.z += (this.netZ - this.pos.z) * k;
      const g = this.game.world.groundAt(this.pos.x, this.pos.z, this.pos.y);
      this.pos.y = damp(this.pos.y, g, 14, dt);
      this.yaw = angleLerp(this.yaw, Math.atan2(this.netX - this.pos.x, this.netZ - this.pos.z), 1 - Math.exp(-8 * dt));
    }
    this.rig.group.position.copy(this.pos);
    this.rig.group.rotation.y = this.yaw;
    if (this.visualMixer) {
      this.visualSpeed = this.netX !== undefined ? 1.2 : 0;
      this.updateVisual(dt);
    }
  }

  // Nearest player to hunt: the local survivor or a friend's ghost position.
  pickTarget(game) {
    const local = game.player;
    let best = local;
    let bd = local.dead ? Infinity : local.pos.distanceToSquared(this.pos);
    const extras = game.zombies.extraPlayers;
    if (extras) {
      for (const e of extras) {
        const d = e.pos.distanceToSquared(this.pos);
        if (d < bd) { bd = d; best = e; }
      }
    }
    return best;
  }

  die(head) {
    this.dead = true;
    this.state = 'dead';
    this.deadT = 0;
    this.attackT = 0;
    if (this.rig.eyes) this.rig.eyes.visible = false;
    this.game.audio.zombie(this.cfg.variant, 0);
    this.game.audio.kill();
    const chest = this.pos.clone().setY(this.pos.y + this.chestY);
    this.game.effects.blood(chest, UP);
    this.game.zombies.aliveCount--;
    if (Math.random() < .28 && this.game.world.loot.length < 40) {
      this.game.world.addLoot(this.pos.x + rand(-.4, .4), this.pos.y + .15, this.pos.z + rand(-.4, .4), Math.random() < .45 ? 'health' : 'ammo');
    }
    if (this.isBoss) this.game.ui.hideBoss();
    if (this.cfg.explodes) this.explode();
  }

  // Bloaters burst on death and hurt anyone close to the blast.
  explode() {
    const game = this.game;
    const radius = 5.5;
    game.effects.spawn(this.pos.x, this.pos.y + 1.0, this.pos.z, 0x9ad63a, 26, 9, 2.4, 6, .8);
    game.effects.hitShake(.5);
    game.audio.burst(.35, .3, 220, 1.0);
    const p = game.player;
    if (!p.dead && p.pos.distanceTo(this.pos) < radius) {
      p.takeDamage(this.cfg.damage, 'blast');
      game.ui.notify('BLOATER BURST', 'Stay out of the green cloud', 'bad');
    }
    for (const z of game.zombies.list) {
      if (z === this || z.dead || z.pos.distanceTo(this.pos) > radius) continue;
      z.hp -= 40;
      z.stagger = Math.max(z.stagger, .5);
    }
  }

  update(dt) {
    if (this.dead) {
      this.deadT += dt;
      if (this.visualMixer) this.visualMixer.update(dt * .4);
      const fall = clamp(this.deadT * 2.2, 0, 1);
      this.rig.group.rotation.x = -1.45 * fall;
      this.rig.group.position.copy(this.pos);
      this.rig.group.position.y = this.pos.y + .12 * fall;
      return;
    }
    const game = this.game, player = this.pickTarget(game);
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.stagger = Math.max(0, this.stagger - dt);
    this.attackT = Math.max(0, this.attackT - dt);
    this.growlTimer -= dt;
    if (this.growlTimer <= 0) {
      this.growlTimer = rand(5, 13);
      const d = this.pos.distanceTo(player.pos);
      if (d < 30) this.game.audio.zombie(this.cfg.variant, clamp(d / 40, 0, .8));
    }

    const dx = player.pos.x - this.pos.x, dz = player.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const dy = Math.abs(player.pos.y - this.pos.y);
    _eye.set(this.pos.x, this.pos.y + 1.6 * this.scale, this.pos.z);
    _targetEye.set(player.pos.x, player.pos.y + 1.2, player.pos.z);

    let canSee = false;
    if (!player.dead && dist < (this.isBoss ? 55 : 40)) {
      _fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      _to.set(dx, 0, dz).normalize();
      const cone = _fwd.dot(_to) > (this.state === 'chase' ? -.2 : .25) || dist < 5;
      if (cone) canSee = game.world.lineOfSight(_eye, _targetEye);
    }
    if (canSee) {
      if (!this.spotted) {
        this.spotted = true;
        this.surge = 1.6;
        if (Math.random() < .3) this.game.audio.zombie(this.cfg.variant, 0);
      }
      this.state = 'chase';
      this.lastSeen = game.time;
      this.lastKnown.copy(player.pos);
    } else if (this.state === 'chase' && game.time - this.lastSeen > 4) {
      this.state = 'search';
      this.searchTimer = 6;
    }

    let speed = 0;
    let target = null;
    // Decay the spotting surge over time.
    this.surge = Math.max(0, this.surge - dt * 0.7);
    if (this.state === 'chase' && !player.dead) {
      target = player.pos;
      const surgeMul = 1 + this.surge * 0.55;
      speed = this.speed * surgeMul * (this.typeKey === 'runner' ? 1.05 : 1);
      if (this.cfg.ranged && dist > 5 && dist < 24 && this.attackCd <= 0 && dy < 3 && game.world.lineOfSight(_eye, _targetEye)) {
        this.spit(_targetEye);
      }
      if (dist < this.cfg.reach + .7 && dy < 2.1) {
        speed = 0;
        if (this.attackCd <= 0) this.attack(player);
      }
    } else if (this.state === 'search') {
      target = this.lastKnown; speed = this.speed * .8;
      this.searchTimer = (this.searchTimer || 0) - dt;
      if (Math.hypot(this.lastKnown.x - this.pos.x, this.lastKnown.z - this.pos.z) < 2.2) {
        this.wanderTimer -= dt;
        if (this.wanderTimer <= 0) {
          this.wanderTimer = rand(2, 5);
          this.wander.set(this.pos.x + rand(-10, 10), this.pos.y, this.pos.z + rand(-10, 10));
        }
        target = this.wander; speed = this.speed * .45;
      }
      if (this.searchTimer <= 0) this.state = 'idle';
    } else {
      this.wanderTimer -= dt;
      if (this.wanderTimer <= 0) {
        this.wanderTimer = rand(3, 8);
        const a = Math.random() * Math.PI * 2, r = rand(4, 16);
        this.wander.set(this.spawnPos.x + Math.cos(a) * r, this.pos.y, this.spawnPos.z + Math.sin(a) * r);
      }
      target = this.wander; speed = this.speed * .34;
    }

    let moved = 0;
    if (target && speed > 0 && this.stagger <= 0) {
      _desired.set(target.x - this.pos.x, 0, target.z - this.pos.z);
      if (_desired.lengthSq() > .01) {
        _desired.normalize();
        // Add a lateral bias so zombies approach from different angles.
        const dist = Math.hypot(target.x - this.pos.x, target.z - this.pos.z);
        if (dist > 2.5 && this.state === 'chase') {
          const sway = this.strafe * Math.min(0.35, 12 / (dist + 1));
          const ox = _desired.x, oz = _desired.z;
          _desired.x = ox + (-oz) * sway;
          _desired.z = oz + (ox) * sway;
          _desired.normalize();
        }
        _chosen.copy(_desired);
        for (const a of ANGLES) {
          _cand.copy(_desired).applyAxisAngle(UP, a);
          const nx = this.pos.x + _cand.x * 1.1, nz = this.pos.z + _cand.z * 1.1;
          if (game.world.insideCollider(nx, nz, .42 * this.scale, this.pos.y, 1.5 * this.scale)) continue;
          if (game.world.groundAt(nx, nz, this.pos.y) < this.pos.y - 1.3) continue;
          _chosen.copy(_cand); break;
        }
        game.zombies.separate(this, _sep);
        _dir.copy(_chosen).addScaledVector(_sep, .7).normalize();
        // Accelerate toward the desired speed instead of snapping.
        this.curSpeed = damp(this.curSpeed, speed, 7, dt);
        const step = this.curSpeed * dt;
        this.pos.x += _dir.x * step;
        this.pos.z += _dir.z * step;
        moved = step;
        game.world.resolveCircle(this.pos, .36 * this.scale, this.pos.y, 1.5 * this.scale);
        this.yaw = angleLerp(this.yaw, Math.atan2(_dir.x, _dir.z), 1 - Math.exp(-9 * dt));
      }
    } else if (this.state === 'chase') {
      this.yaw = angleLerp(this.yaw, Math.atan2(dx, dz), 1 - Math.exp(-10 * dt));
    }
    if (this.attackT > 0) this.yaw = angleLerp(this.yaw, Math.atan2(dx, dz), 1 - Math.exp(-12 * dt));

    // ground follow (stay on bridges / avoid holes)
    const g = game.world.groundAt(this.pos.x, this.pos.z, this.pos.y);
    if (g < this.pos.y - .9) {
      // back off from a ledge
      _back.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(-.4);
      this.pos.x += _back.x; this.pos.z += _back.z;
    } else this.pos.y = damp(this.pos.y, g, 18, dt);

    if (this.stagger > 0 || !target || speed <= 0) this.curSpeed = damp(this.curSpeed, 0, 6, dt);
    const visualSpeed = moved / Math.max(dt, .0001);
    this.visualSpeed = visualSpeed;
    this.rig.group.position.copy(this.pos);
    this.rig.group.rotation.y = this.yaw;
    this.rig.group.rotation.z = this.stagger > 0 ? Math.sin(this.stagger * 26) * .06 : 0;
    if (this.visualMixer) {
      this.updateVisual(dt);
    } else {
      animateRig(this.rig, dt, {
        moveSpeed: visualSpeed * (this.typeKey === 'crawler' ? 1.7 : 1),
        attack: this.attackT > 0 ? clamp(this.attackT / .45, 0, 1) : 0,
        hunch: this.typeKey === 'brute' || this.isBoss ? .15 : 0,
        hurt: this.stagger > 0
      });
    }

    if (this.isBoss) this.game.ui.setBoss(this);
  }

  playVisual(name) {
    const next = this.visualActions && this.visualActions[name];
    if (!next || this.visualCurrent === name) return;
    const prev = this.visualActions[this.visualCurrent];
    if (prev) prev.fadeOut(.18);
    next.reset().setEffectiveWeight(1).fadeIn(.18).play();
    this.visualCurrent = name;
  }

  updateVisual(dt) {
    this.visualMixer.update(dt);
    if (this.dead) return;
    let next = 'idle';
    if (this.attackT > .02) next = 'attack';
    else if (this.visualSpeed > .25) next = this.visualWalk;
    this.playVisual(next);
    const action = this.visualActions[this.visualCurrent];
    if (!action) return;
    let rate = 1;
    if (this.visualCurrent === 'attack') rate = 2.2;
    else if (this.visualCurrent === this.visualWalk) rate = clamp(.55 + this.visualSpeed / 6, .55, 1.7);
    action.setEffectiveTimeScale(rate);
  }

  attack(target = this.game.player) {
    this.attackCd = this.cfg.attackRate;
    this.attackT = .5;
    const dist = this.pos.distanceTo(target.pos);
    if (dist < this.cfg.reach + this.scale * .7 + 1.0 && Math.abs(this.pos.y - target.pos.y) < 2.2) {
      const dmg = this.cfg.damage * (1 + Math.min(.5, this.game.kills * .0015));
      if (target.remoteId !== undefined) this.game.coop?.hurt(target.remoteId, dmg);
      else target.takeDamage(dmg, this.typeKey);
      this.game.audio.attack();
      this.game.effects.hitShake(.28);
    }
  }

  spit(target) {
    target = target.clone();
    this.attackCd = 3.2;
    this.attackT = .5;
    const from = this.eyePos;
    const dir = target.clone().sub(from);
    this.game.effects.tracer(from, target, 0x9dff43);
    this.game.effects.spawn(from.x, from.y, from.z, 0x8fff34, 10, 5, 1, 2, .5);
    this.game.audio.burst(.15, .12, 900, .7);
    this.pendingProjectile = true;
    setTimeout(() => {
      if (this.dead || this.game.state !== 'playing') return;
      const d = this.game.player.pos.distanceTo(target);
      if (d < 2.4) this.game.player.takeDamage(this.cfg.damage, 'acid');
      this.game.effects.spawn(target.x, target.y, target.z, 0x8fff34, 8, 3, 1.2, 3, .5);
      this.pendingProjectile = false;
    }, 170);
  }
}

export class ZombieManager {
  constructor(game) {
    this.game = game;
    this.list = [];
    // The horde starts small and grows with play time until it reaches the cap.
    this.max = 100;
    this.capMax = 1000;
    this.playTime = 0;
    this.spawnTimer = .6;
    this.boss = null;
    this.wave = 0;
    this.initial = false;
    this.aliveCount = 0;
    this.grid = new Map();
    // Co-op: clients draw the host's zombies and never spawn or think locally.
    this.remote = false;
    this.extraPlayers = null;
    this.byNet = new Map();
    this._net = 1;
  }

  start() {
    if (this.initial || this.remote) return;
    this.initial = true;
    for (let i = 0; i < this.max; i++) this.spawnNear(this.game.player.pos, 45, 125);
  }

  chooseType() {
    const kills = this.game.kills;
    const table = [['normal', .62]];
    if (kills >= 4) table.push(['runner', .16]);
    if (kills >= 10) table.push(['crawler', .10]);
    if (kills >= 18) table.push(['armored', .08]);
    if (kills >= 28) table.push(['spitter', .07]);
    if (kills >= 24) table.push(['bloater', .05]);
    if (kills >= 40) table.push(['brute', .06]);
    let r = Math.random() * table.reduce((s, t) => s + t[1], 0);
    for (const [k, w] of table) { if ((r -= w) <= 0) return k; }
    return 'normal';
  }

  spawnNear(pos, minD = 24, maxD = 58, type = null) {
    const p = this.game.world.spawnPoint(pos.x, pos.z, minD, maxD);
    if (!p) return null;
    return this.add(type || this.chooseType(), p.x, p.z);
  }

  add(typeKey, x, z) {
    if (!this.remote && typeKey !== 'boss' && this.aliveCount >= this.max) return null;
    const zombie = new Zombie(this.game, typeKey, x, z);
    if (!this.remote) {
      zombie.netId = this._net++;
      this.byNet.set(zombie.netId, zombie);
    }
    this.list.push(zombie);
    this.aliveCount++;
    if (typeKey === 'boss') this.boss = zombie;
    return zombie;
  }

  // Fill the map towards the cap, a few zombies at a time.
  spawnWave(pos, count) {
    let spawned = 0;
    for (let i = 0; i < count * 3 && spawned < count && this.aliveCount < this.max; i++) {
      if (this.spawnNear(pos, 45, 125)) spawned++;
    }
    return spawned;
  }

  // Bucket live zombies by position, so crowd separation looks at neighbours
  // only instead of every zombie on the map.
  buildGrid() {
    const grid = this.grid;
    grid.clear();
    for (const z of this.list) {
      if (z.dead) continue;
      const key = Math.floor(z.pos.x / CELL) * CELL_STRIDE + Math.floor(z.pos.z / CELL);
      let cell = grid.get(key);
      if (!cell) { cell = []; grid.set(key, cell); }
      cell.push(z);
    }
  }

  // Sum of push-away directions from nearby zombies, written into out.
  separate(z, out) {
    out.set(0, 0, 0);
    const cx = Math.floor(z.pos.x / CELL), cz = Math.floor(z.pos.z / CELL);
    for (let ix = -1; ix <= 1; ix++) {
      for (let iz = -1; iz <= 1; iz++) {
        const cell = this.grid.get((cx + ix) * CELL_STRIDE + cz + iz);
        if (!cell) continue;
        for (const o of cell) {
          if (o === z) continue;
          const ox = z.pos.x - o.pos.x, oz = z.pos.z - o.pos.z;
          const d2 = ox * ox + oz * oz;
          if (d2 < 2.2 && d2 > .001) {
            const d = Math.sqrt(d2);
            out.x += ox / d;
            out.z += oz / d;
          }
        }
      }
    }
    return out;
  }

  // Called when a mission is completed: a big horde surge.
  onMissionComplete() {
    if (this.remote) return;
    this.playTime = Math.min(225, this.playTime + 100);
    this.max = zombieCap(this.playTime, this.capMax);
    this.spawnTimer = 0;
    const p = this.game.player.pos;
    this.spawnWave(p, 80);
    this.alert(p, 80);
    this.game.ui?.notify('HORDE SURGE', 'The dead are pouring in', 'bad');
  }

  spawnBoss(x, z) {
    if (this.boss && !this.boss.dead) return this.boss;
    const b = this.add('boss', x, z);
    if (b) {
      this.game.ui.showBoss(b);
      this.game.audio.roar();
      this.game.ui.notify('MASSIVE INFECTED DETECTED', 'The Goliath is hunting you', 'bad');
    }
    return b;
  }

  alert(pos, radius = 40) {
    for (const z of this.list) {
      if (z.dead) continue;
      const d = z.pos.distanceTo(pos);
      if (d < radius) {
        z.lastKnown.copy(pos);
        z.alerted = true;
        if (z.state !== 'chase') z.state = 'search';
        z.searchTimer = 7;
        z.wanderTimer = 3;
      }
    }
  }

  update(dt) {
    const game = this.game;
    if (this.remote) {
      for (const z of this.list) z.netTick(dt);
      this.cleanupCorpses();
      return;
    }
    const player = game.player;
    if (!this.initial && game.state === 'playing') this.start();
    if (game.state === 'playing') {
      this.playTime += dt;
      this.max = zombieCap(this.playTime, this.capMax);
    }
    this.buildGrid();
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.aliveCount < this.max && game.state === 'playing') {
      this.spawnTimer = spawnInterval(this.playTime);
      const batch = spawnBatch(this.playTime, this.aliveCount, this.max);
      this.spawnWave(player.pos, batch);
    }
    // Far zombies need less precision, so they update less often, but every
    // zombie keeps its full model so the whole horde stays visible.
    const px = player.pos.x, pz = player.pos.z;
    for (const z of this.list) {
      const dx = z.pos.x - px, dz = z.pos.z - pz;
      const d2 = dx * dx + dz * dz;
      const near = d2 < NEAR_DIST_SQ;
      if (!near) {
        z.farAcc += dt;
        if (z.farAcc >= FAR_STEP) { z.update(z.farAcc); z.farAcc = 0; }
      } else {
        z.update(dt);
        z.farAcc = 0;
      }
    }
    this.cleanupCorpses();
  }

  cleanupCorpses() {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const z = this.list[i];
      if (z.dead && z.deadT > 14) {
        this.game.scene.remove(z.rig.group);
        if (z.netId != null) this.byNet.delete(z.netId);
        this.list.splice(i, 1);
      }
    }
  }

  clearAggro() {
    for (const z of this.list) { if (!z.dead) { z.state = 'idle'; z.spotted = false; } }
  }
}
