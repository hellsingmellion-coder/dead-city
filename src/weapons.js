import * as THREE from 'three';
import { WEAPONS } from './config.js';
import { clamp, damp } from './utils.js';

const MATS = {
  metal: new THREE.MeshStandardMaterial({ color: 0x3b4244, roughness: 0.4, metalness: 0.82 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x171b1c, roughness: 0.72, metalness: 0.25 }),
  polymer: new THREE.MeshStandardMaterial({ color: 0x2c3533, roughness: 0.82, metalness: 0.1 }),
  tan: new THREE.MeshStandardMaterial({ color: 0x6c5c43, roughness: 0.78, metalness: 0.15 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x4c3321, roughness: 0.85, metalness: 0.05 }),
  accent: new THREE.MeshStandardMaterial({ color: 0x5bc9b4, roughness: 0.5, metalness: 0.4, emissive: 0x1e6b60, emissiveIntensity: 0.7 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x86c6c0, roughness: 0.15, metalness: 0.6, transparent: true, opacity: 0.65 }),
  orange: new THREE.MeshBasicMaterial({ color: 0xff8a3c })
};

function box(g, w, h, d, x, y, z, mat = MATS.metal, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); if (ry) m.rotation.y = ry; m.castShadow = true; g.add(m); return m;
}
function cyl(g, r1, r2, h, x, y, z, mat = MATS.metal, rotX = Math.PI / 2) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 10), mat);
  m.position.set(x, y, z); m.rotation.x = rotX; m.castShadow = true; g.add(m); return m;
}

export function buildWeaponModel(id) {
  const g = new THREE.Group();
  let len = 0.6;
  switch (id) {
    case 'pistol':
      box(g, .10, .15, .46, 0, .02, .20, MATS.metal);
      box(g, .095, .055, .18, 0, .11, .33, MATS.dark);
      box(g, .085, .20, .13, 0, -.14, -.02, MATS.polymer, 0);
      box(g, .065, .07, .11, 0, -.03, -.02, MATS.metal);
      box(g, .02, .02, .03, 0, .09, .43, MATS.orange);
      len = .45;
      break;
    case 'shotgun':
      box(g, .12, .14, .44, 0, 0, .05, MATS.dark);
      cyl(g, .035, .035, .78, 0, .045, .48, MATS.metal);
      cyl(g, .045, .045, .55, 0, -.035, .35, MATS.dark);
      box(g, .10, .10, .28, 0, -.06, -.28, MATS.wood);
      box(g, .11, .14, .34, 0, -.02, -.46, MATS.wood);
      box(g, .06, .07, .12, 0, .09, .18, MATS.orange);
      len = .88;
      break;
    case 'smg':
      box(g, .13, .18, .48, 0, .02, .22, MATS.polymer);
      box(g, .08, .09, .30, 0, .06, .55, MATS.metal);
      box(g, .07, .26, .10, 0, -.18, .20, MATS.dark);
      box(g, .08, .16, .22, 0, -.10, -.02, MATS.dark);
      box(g, .10, .07, .30, 0, -.10, .48, MATS.dark);
      box(g, .16, .035, .2, 0, .18, .22, MATS.metal);
      box(g, .02, .03, .03, 0, .22, .33, MATS.accent);
      len = .72;
      break;
    case 'rifle':
      box(g, .12, .16, .60, 0, 0, .28, MATS.polymer);
      cyl(g, .026, .026, .58, 0, .045, .78, MATS.metal);
      box(g, .10, .08, .30, 0, -.03, .55, MATS.tan);
      box(g, .09, .22, .13, 0, -.14, .10, MATS.dark);
      box(g, .10, .15, .35, 0, -.02, -.28, MATS.polymer);
      box(g, .07, .10, .30, 0, -.03, -.48, MATS.dark);
      box(g, .055, .09, .16, 0, .15, .30, MATS.metal);
      box(g, .04, .03, .04, 0, .20, .32, MATS.orange);
      len = .99;
      break;
    case 'sniper':
      box(g, .10, .14, .70, 0, 0, .30, MATS.tan);
      cyl(g, .022, .022, .85, 0, .035, .92, MATS.metal);
      box(g, .055, .09, .40, 0, .22, .32, MATS.dark);
      cyl(g, .055, .06, .44, 0, .19, .32, MATS.dark);
      cyl(g, .045, .045, .05, 0, .19, .35, MATS.glass);
      box(g, .08, .20, .12, 0, -.16, .16, MATS.dark);
      box(g, .11, .16, .42, 0, -.02, -.30, MATS.tan);
      box(g, .09, .10, .18, 0, -.02, -.56, MATS.dark);
      len = 1.32;
      break;
    case 'advrifle':
      box(g, .13, .17, .62, 0, 0, .28, MATS.dark);
      box(g, .10, .10, .32, 0, .02, .68, MATS.tan);
      cyl(g, .026, .026, .45, 0, .045, .97, MATS.metal);
      box(g, .09, .23, .14, 0, -.16, .12, MATS.polymer);
      box(g, .11, .18, .34, 0, -.02, -.26, MATS.polymer);
      box(g, .06, .12, .22, 0, -.02, -.48, MATS.dark);
      box(g, .14, .02, .30, 0, .2, .30, MATS.metal);
      box(g, .035, .05, .035, 0, .235, .48, MATS.accent);
      box(g, .10, .055, .26, 0, -.06, .58, MATS.tan);
      len = 1.16;
      break;
    case 'lmg':
      box(g, .17, .21, .68, 0, 0, .32, MATS.dark);
      cyl(g, .034, .034, .70, 0, .04, 1.0, MATS.metal);
      box(g, .22, .30, .34, 0, -.22, .28, MATS.olive || MATS.tan);
      box(g, .13, .16, .34, 0, -.02, -.30, MATS.polymer);
      box(g, .09, .12, .22, 0, -.01, -.52, MATS.dark);
      box(g, .035, .03, .24, 0, .18, .25, MATS.metal);
      box(g, .24, .04, .08, 0, -.12, .72, MATS.metal);
      cyl(g, .012, .012, .36, -.12, -.16, .78, MATS.metal);
      cyl(g, .012, .012, .36, .12, -.16, .78, MATS.metal);
      len = 1.34;
      break;
    case 'rocket':
      cyl(g, .10, .10, 1.05, 0, .02, .48, MATS.oliveDark || MATS.dark);
      cyl(g, .13, .13, .1, 0, .02, .04, MATS.dark);
      box(g, .07, .19, .13, 0, -.15, .32, MATS.polymer);
      box(g, .20, .16, .08, 0, .02, -.07, MATS.metal);
      const war = new THREE.Mesh(new THREE.ConeGeometry(.105, .3, 10), MATS.rust || MATS.tan);
      war.rotation.x = Math.PI / 2; war.position.set(0, .02, 1.13); war.castShadow = true; g.add(war);
      box(g, .035, .10, .22, 0, .14, .46, MATS.dark);
      box(g, .03, .05, .20, 0, .22, 1.0, MATS.accent);
      len = 1.28;
      break;
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.05, len);
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  g.userData.length = len;
  return g;
}

export class Weapons {
  constructor(game) {
    this.game = game;
    this.models = WEAPONS.map(w => buildWeaponModel(w.id));
    for (const m of this.models) { m.visible = false; game.player.rig.socket.add(m); }
    this.current = 0;
    this.states = WEAPONS.map(w => ({
      mag: w.mag,
      reserve: w.reserve,
      reloading: 0,
      reloadDur: 0,
      cooldown: 0
    }));
    this.trigger = false;
    this.kick = 0;
    this.bob = 0;
    this.projectiles = [];
    this.equipped = [true, ...WEAPONS.slice(1).map(() => false)];
    this.models[0].visible = true;
    this.lastShot = -10;
    this.lastShotDebug = null;
  }

  applyAssets(assets) {
    if (!assets || !assets.ready) return;
    const socket = this.game.player?.rig?.socket;
    for (let i = 0; i < WEAPONS.length; i++) {
      if (!assets.has(WEAPONS[i].id)) continue;
      const model = assets.create(WEAPONS[i].id);
      if (!model) continue;
      const old = this.models[i];
      if (old && old.parent) old.parent.remove(old);
      model.visible = (i === this.current);
      if (socket) socket.add(model);
      this.models[i] = model;
    }
    if (this.models[this.current]) this.models[this.current].visible = true;
    this.game.ui?.updateWeapon(true);
  }

  get weapon() { return WEAPONS[this.current]; }
  get state() { return this.states[this.current]; }
  get capacity() { return Math.ceil(this.weapon.mag * this.game.player.stats.magMul); }
  get reserveInf() { return this.weapon.reserve === Infinity; }

  onStatsChanged() {
    for (let i = 0; i < this.states.length; i++) {
      const cap = Math.ceil(WEAPONS[i].mag * this.game.player.stats.magMul);
      this.states[i].mag = Math.min(this.states[i].mag, cap);
    }
    this.game.ui?.updateWeapon(true);
  }

  isUnlocked(i) { return this.game.kills >= WEAPONS[i].unlock; }

  checkUnlocks() {
    let changed = false;
    for (let i = 0; i < WEAPONS.length; i++) {
      if (!this.equipped[i] && this.isUnlocked(i)) {
        this.equipped[i] = true; changed = true;
        this.game.ui.notify(`WEAPON UNLOCKED — ${WEAPONS[i].name}`, `${WEAPONS[i].unlock} kills reached`, 'good');
        this.game.audio.unlock();
        this.game.ui.renderArmory();
      }
    }
    if (changed) this.game.ui.refreshWeaponSlots();
    return changed;
  }

  nextLocked() {
    for (let i = 0; i < WEAPONS.length; i++) if (!this.isUnlocked(i)) return { i, w: WEAPONS[i], prev: WEAPONS[i - 1] };
    return null;
  }

  equip(i, silent = false) {
    if (i < 0 || i >= WEAPONS.length) return false;
    if (!this.isUnlocked(i)) {
      if (!silent) { this.game.audio.empty(); this.game.ui.notify(`LOCKED — ${WEAPONS[i].name}`, `Requires ${WEAPONS[i].unlock} kills`, 'warn'); }
      return false;
    }
    if (i === this.current && this.models[i].visible) return true;
    this.models[this.current].visible = false;
    this.current = i;
    this.models[i].visible = true;
    this.state.reloading = 0; this.state.reloadDur = 0;
    this.trigger = false;
    this.kick = 0;
    this.game.audio.click();
    this.game.ui.updateWeapon(true);
    this.game.save?.();
    return true;
  }

  cycle(dir = 1) {
    for (let n = 1; n < WEAPONS.length; n++) {
      const i = (this.current + dir * n + WEAPONS.length) % WEAPONS.length;
      if (this.isUnlocked(i)) { this.equip(i); return; }
    }
  }

  pullTrigger() {
    if (this.game.state !== 'playing') return;
    this.trigger = true;
    if (!this.weapon.auto) this.tryFire();
  }
  releaseTrigger() { this.trigger = false; }

  tryFire() {
    if (this.game.state !== 'playing' || this.game.player.dead) return;
    const w = this.weapon, s = this.state;
    if (s.cooldown > 0 || s.reloading > 0) return;
    if (s.mag <= 0) {
      this.game.audio.empty();
      if (!this.reserveInf && s.reserve <= 0) {
        this.game.ui.notify('OUT OF AMMO', 'Find a supply crate', 'bad');
        s.cooldown = .5;
      } else this.startReload();
      return;
    }
    s.mag--;
    s.cooldown = 60 / (w.rpm * this.game.player.stats.fireRateMul);
    this.game.player.lastShot = this.game.time;
    this.game.player.addRecoil(w.recoil * this.game.player.stats.recoilMul);
    this.kick = Math.min(0.22, w.recoil * 0.055 + .03);
    this.game.audio.shot(w.sound);
    this.game.effects.hitShake(w.recoil * .035);
    this.game.zombies.alert(this.game.player.pos, (w.sound === 'sniper' ? 70 : 42) * this.game.player.stats.noiseMul);
    this.game.missions.onShot();

    const muzzle = new THREE.Vector3();
    const muzzleObj = this.models[this.current].userData.muzzle;
    if (muzzleObj) muzzleObj.updateMatrixWorld(true);
    if (muzzleObj) muzzleObj.getWorldPosition(muzzle);
    else this.models[this.current].getWorldPosition(muzzle);
    const cam = this.game.camera;
    const camDir = new THREE.Vector3(); cam.getWorldDirection(camDir);
    // The muzzle sits below and ahead of the camera. Find the actual target
    // under the reticle, then fire from the gun toward that point. This removes
    // the parallax offset that otherwise makes third-person shots miss low.
    const aimPoint = this.getAimPoint(cam.position, camDir, Math.max(70, w.range * 1.4));
    const shotDir = aimPoint.clone().sub(muzzle).normalize();
    const spreadBase = w.spread * this.game.player.stats.spreadMul * (this.game.player.aimT > .6 ? 1 : 1.6);
    const right = new THREE.Vector3().crossVectors(shotDir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, shotDir).normalize();

    const debug = { muzzle: muzzle.toArray(), aimPoint: aimPoint.toArray(), shotDir: shotDir.toArray(), spread: spreadBase, pellets: [], camDir: camDir.toArray() };
    this.lastShotDebug = debug;
    if (w.explosive) {
      this.spawnRocket(muzzle, shotDir);
    } else {
      let anyHead = false;
      for (let p = 0; p < w.pellets; p++) {
        const dir = shotDir.clone()
          .addScaledVector(right, (Math.random() - .5) * spreadBase * 2)
          .addScaledVector(up, (Math.random() - .5) * spreadBase * 2)
          .normalize();
        const res = this.hitscan(muzzle, dir, w.range);
        debug.pellets.push({ dir: dir.toArray().map(v => +v.toFixed(4)), zombie: !!res.zombie, head: res.head, dist: +res.dist.toFixed(2), hitPoint: res.point ? res.point.toArray() : null });
        if (res.zombie) {
          if (res.head) anyHead = true;
          const fall = clamp(1.25 - (res.dist / w.range) * .45, .55, 1);
          let dmg = w.damage * this.game.player.stats.damageMul * fall * (this.game.player.rageT > 0 ? 1.18 : 1);
          dmg *= (1 + this.game.player.stats.critBonus);
          if (res.head) dmg *= 1.85 * this.game.player.stats.headMul;
          const killed = res.zombie.takeDamage(dmg, res.head, this.game.player.pos);
          this.game.ui.damageNumber(res.point, dmg, res.head);
          this.game.effects.blood(res.point, dir);
          this.game.audio.hit(res.head);
          this.game.ui.hitMarker(res.head);
          if (killed) {
            this.game.onKill(res.zombie);
          } else if (Math.random() < this.game.player.stats.staggerChance) {
            // Cancel the swing and freeze the walk for a moment.
            res.zombie.stagger = .7;
            res.zombie.attackT = 0;
          }
          this.game.effects.tracer(muzzle, res.point, 0xffdcaa);
        } else {
          const end = res.point || muzzle.clone().addScaledVector(dir, w.range);
          this.game.effects.impact(end, res.normal, 0xffc874);
          this.game.audio.impact();
          this.game.effects.tracer(muzzle, end, 0xffdcaa);
        }
      }
      if (anyHead) this.game.effects.hitShake(.12);
    }
    this.game.effects.muzzle(muzzle, shotDir, w.id === 'shotgun' ? 1.4 : w.id === 'rocket' ? 2 : 1);
    this.game.ui.updateWeapon(true);
    if (s.mag === 0) this.startReload();
  }

  getAimPoint(origin, dir, maxRange) {
    let point = null;
    let best = maxRange;
    for (const z of this.game.zombies.list) {
      if (z.dead) continue;
      const h = z.rayHit(origin, dir, best);
      if (h && h.dist < best) { best = h.dist; point = h.point; }
    }
    const wall = this.game.world.raycast(origin, dir, best);
    if (wall) { best = wall.dist; point = wall.point; }
    if (!point) point = origin.clone().addScaledVector(dir, maxRange);
    return point;
  }

  hitscan(origin, dir, maxRange) {
    let bestZ = null, bestD = maxRange, head = false, bestPoint = null;
    for (const z of this.game.zombies.list) {
      if (z.dead) continue;
      const hit = z.rayHit(origin, dir, maxRange);
      if (hit && hit.dist < bestD) { bestD = hit.dist; bestZ = z; head = hit.head; bestPoint = hit.point; }
    }
    const wall = this.game.world.raycast(origin, dir, bestD);
    if (wall && wall.dist < bestD - .02) return { zombie: null, dist: wall.dist, point: wall.point, normal: dir.clone().negate() };
    if (bestZ) return { zombie: bestZ, dist: bestD, point: bestPoint, head };
    return { zombie: null, dist: maxRange, point: null, normal: null };
  }

  spawnRocket(pos, dir) {
    const geo = new THREE.SphereGeometry(.12, 8, 6);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffca7a });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos); this.game.scene.add(mesh);
    const glow = new THREE.PointLight(0xff9a45, 12, 8, 1.5); mesh.add(glow);
    this.projectiles.push({ mesh, dir: dir.clone(), life: 4, pos: pos.clone() });
    this.game.audio.shot('rocket');
  }

  explode(pos) {
    this.game.effects.explosion(pos);
    this.game.audio.explosion();
    this.game.effects.hitShake(1.2);
    this.game.zombies.alert(this.game.player.pos, 80 * this.game.player.stats.noiseMul);
    for (const z of this.game.zombies.list) {
      if (z.dead) continue;
      const d = z.pos.distanceTo(pos);
      if (d < 8.5) {
        const dmg = 220 * (1 - d / 9) * this.game.player.stats.damageMul;
        const killed = z.takeDamage(dmg, false, pos);
        this.game.ui.damageNumber(z.pos.clone().setY(z.pos.y + 1.4), dmg, false);
        if (killed) this.game.onKill(z);
      }
    }
    const pd = this.game.player.pos.distanceTo(pos);
    if (pd < 5) this.game.player.takeDamage(22 * (1 - pd / 5), 'blast');
  }

  startReload() {
    const s = this.state, w = this.weapon;
    if (s.reloading > 0) return;
    const cap = this.capacity;
    if (s.mag >= cap) return;
    if (!this.reserveInf && s.reserve <= 0) { this.game.audio.empty(); return; }
    s.reloadDur = w.reload * this.game.player.stats.reloadMul;
    s.reloading = s.reloadDur;
    this.game.audio.reload(0, w.id);
    this.game.ui.updateWeapon(true);
    setTimeout(() => { if (this.state.reloading > 0) this.game.audio.reload(1); }, s.reloadDur * 450);
  }

  finishReload() {
    const s = this.state, w = this.weapon;
    const cap = this.capacity;
    const need = cap - s.mag;
    if (this.reserveInf) s.mag = cap;
    else {
      const take = Math.min(need, s.reserve);
      s.mag += take; s.reserve -= take;
    }
    this.game.audio.reload(2);
    this.game.ui.updateWeapon(true);
    this.game.save?.();
  }

  addAmmo(frac = .4) {
    const w = this.weapon;
    if (w.reserve === Infinity) return false;
    const amount = Math.ceil(w.reserve * frac);
    this.states[this.current].reserve = Math.min(w.reserve * 1.5, this.states[this.current].reserve + amount);
    // also top up other owned weapons slightly
    return true;
  }

  addAmmoAll(frac = .35) {
    WEAPONS.forEach((w, i) => {
      if (w.reserve === Infinity || !this.equipped[i]) return;
      this.states[i].reserve = Math.min(Math.ceil(w.reserve * 1.5), this.states[i].reserve + Math.ceil(w.reserve * frac));
    });
  }

  reloadProgress() {
    const s = this.state;
    if (s.reloading <= 0) return 0;
    return 1 - s.reloading / s.reloadDur;
  }

  update(dt) {
    const s = this.state, w = this.weapon, p = this.game.player;
    if (s.cooldown > 0) s.cooldown -= dt;
    if (s.reloading > 0) {
      s.reloading -= dt;
      if (s.reloading <= 0) { s.reloading = 0; this.finishReload(); }
    }
    if (this.trigger && w.auto && s.cooldown <= 0 && this.game.state === 'playing') this.tryFire();
    this.kick = damp(this.kick, 0, 12, dt);
    const sway = p.moveSpeed > .3 ? Math.sin(p.animTime * (p.sprint ? 11 : 7)) * .006 : 0;
    const m = this.models[this.current];
    m.position.set(sway, -this.kick * .35, -this.kick);
    m.rotation.set(this.kick * .9, 0, sway, 'YXZ');
    if (p.aimT > .5) { m.position.x *= .35; m.position.y += .02; }

    // projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const r = this.projectiles[i];
      r.life -= dt;
      const step = 50 * dt;
      const prev = r.pos.clone();
      r.pos.addScaledVector(r.dir, step);
      r.mesh.position.copy(r.pos);
      const wall = this.game.world.raycast(prev, r.dir, step + .2);
      let hit = false;
      for (const z of this.game.zombies.list) {
        if (z.dead) continue;
        if (z.pos.distanceTo(r.pos) < 1.5 * z.scale) { hit = true; break; }
      }
      if (wall || hit || r.life <= 0 || r.pos.y < 0) {
        this.explode(r.pos.clone());
        this.game.scene.remove(r.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }
}
