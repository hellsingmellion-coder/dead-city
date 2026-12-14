import * as THREE from 'three';
import { createHumanoid, animateRig } from './rig.js';
import { computeStats } from './config.js';
import { clamp, damp, angleLerp } from './utils.js';
import { aimBone, alignSocket, createHandSocket } from './rigUtils.js';

// Where the left hand holds each weapon, as a fraction of its length from the
// grip. Kept within arm reach so the support hand stays on the weapon.
const SUPPORT_FRAC = { pistol: 0.08, shotgun: 0.19, smg: 0.17, rifle: 0.19, sniper: 0.15, advrifle: 0.17, lmg: 0.15 };

export class Player {
  constructor(game) {
    this.game = game;
    this.stats = computeStats(game.levels);
    this.rig = createHumanoid('player');
    game.scene.add(this.rig.group);
    const s = game.world.playerStart;
    this.pos = new THREE.Vector3(s.x, s.y + .05, s.z);
    this.vel = new THREE.Vector3();
    this.vy = 0;
    this.grounded = true;
    this.yaw = s.yaw;
    this.camYaw = s.yaw;
    this.camPitch = .10;
    this.shoulder = 1;
    this.shoulderOffset = 0;
    this.health = this.stats.maxHealth;
    this.stamina = this.stats.maxStamina;
    this.dead = false;
    this.aimT = 0;
    this.sprint = false;
    this.moveSpeed = 0;
    this.animTime = 0;
    this.lastDamage = -10;
    this.lastShot = -10;
    this.hurtT = 0;
    this.meleeT = 0;
    this.dodgeT = 0;
    this.slideT = 0;
    this.rageT = 0;
    this.invuln = 0;
    this.footTimer = 0;
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.camAimDir = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw));
    this.recoilPitch = 0;
    this.shake = 0;
    this.staminaDelay = 0;
    this.cooldowns = { melee: 0, dodge: 0, rage: 0, shock: 0, heal: 0 };
    this.interactTarget = null;
    this.snapCamera = true;
    this.weaponSwayVel = new THREE.Vector2();
    this.fov = 72;
    this.visualMixer = null;
    this.visualActions = null;
    this.visualCurrent = null;
    this.visualBones = null;
    this.holdPose = 0;
    game.player = this;
    this.rig.group.position.copy(this.pos);
    this.rig.group.rotation.y = this.yaw;
    this.updateCamera(1, true);
  }

  attachVisual(assets) {
    if (!assets || !assets.ready || this.visualMixer) return false;
    const root = assets.scene;
    const hand = root.getObjectByName('Hand_R') || root.getObjectByName('RightHand');
    const other = root.getObjectByName('Hand_L') || root.getObjectByName('LeftHand');
    root.updateMatrixWorld(true);
    if (hand && other) {
      const hp = new THREE.Vector3(), op = new THREE.Vector3();
      hand.getWorldPosition(hp);
      other.getWorldPosition(op);
      // Character faces +Z when the left hand is on the +X side.
      if (op.x < hp.x) root.rotation.y = Math.PI;
    }

    this.rig.mesh.visible = false;
    if (this.rig.eyes) this.rig.eyes.visible = false;
    this.rig.group.add(root);
    this.rig.group.updateMatrixWorld(true);

    this.visualMixer = new THREE.AnimationMixer(root);
    this.visualActions = {};
    for (const [name, clip] of Object.entries(assets.clips)) {
      const action = this.visualMixer.clipAction(clip);
      if (name === 'jump' || name === 'death') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      action.setEffectiveWeight(0);
      this.visualActions[name] = action;
    }
    const idle = this.visualActions.idle;
    if (idle) { idle.reset().setEffectiveWeight(1).play(); this.visualCurrent = 'idle'; }

    // The infantry pack has no gun-aim clip. Save the arm bones so updateVisual()
    // can put the arms in a holding pose after the mixer writes each frame.
    this.visualBones = {
      upperR: root.getObjectByName('UpperArm_R') || null,
      lowerR: root.getObjectByName('LowerArm_R') || null,
      upperL: root.getObjectByName('UpperArm_L') || null,
      lowerL: root.getObjectByName('LowerArm_L') || null,
      handR: hand || null,
      handL: other || null
    };
    this.holdPose = 0;

    const socket = createHandSocket(hand, this.rig.group);
    socket.name = 'jakeWeaponSocket';
    this.rig.socket = socket;
    this.weaponHand = hand || null;
    if (this.game.weapons) {
      for (const model of this.game.weapons.models) socket.add(model);
    }
    return true;
  }

  playVisual(name) {
    const next = this.visualActions && this.visualActions[name];
    if (!next || this.visualCurrent === name) return;
    const prev = this.visualActions[this.visualCurrent];
    if (prev) prev.fadeOut(.15);
    next.reset().setEffectiveWeight(1).fadeIn(.15).play();
    this.visualCurrent = name;
  }

  alignWeapon() {
    const pitch = this.aimT > .3 ? this.camPitch : .08;
    alignSocket(this.rig.socket, this.weaponHand, this.rig.group, pitch);
  }

  // Arms-forward holding pose. Directions are in the rig frame: +Z forward,
  // +Y up, +X is the character's left. Blend in only while a weapon is held.
  applyHoldPose(dt) {
    const b = this.visualBones;
    if (!b || !b.upperR || !b.lowerR || !b.upperL || !b.lowerL) return;
    const want = this.game.weapons && this.game.weapons.weapon ? 1 : 0;
    this.holdPose = damp(this.holdPose, want, 8, dt);
    if (this.holdPose < .02) return;
    const qRig = new THREE.Quaternion();
    this.rig.group.getWorldQuaternion(qRig);
    const dir = (x, y, z) => new THREE.Vector3(x, y, z).normalize().applyQuaternion(qRig);
    const blend = this.holdPose;
    // Right arm: elbow down and inward, forearm forward. This puts the weapon
    // near the body centre so the left hand can reach the handguard.
    aimBone(b.upperR, b.lowerR, dir(0.30, -0.94, 0.12), blend);
    aimBone(b.lowerR, b.handR, dir(0.20, 0.0, 0.98), blend);
  }

  // Two-bone solve so the left hand lands on a target point. The pole vector
  // keeps the elbow down and slightly out.
  solveTwoBone(upper, lower, hand, target, pole, blend) {
    const S = new THREE.Vector3(); upper.getWorldPosition(S);
    const E = new THREE.Vector3(); lower.getWorldPosition(E);
    const W = new THREE.Vector3(); hand.getWorldPosition(W);
    const a = Math.max(1e-4, S.distanceTo(E));
    const bLen = Math.max(1e-4, E.distanceTo(W));
    const toT = target.clone().sub(S);
    let d = toT.length();
    if (d < 1e-5) return;
    d = clamp(d, Math.abs(a - bLen) + .02, (a + bLen) * .995);
    const dir = toT.normalize();
    const T = S.clone().addScaledVector(dir, d);
    const cosA = clamp((a * a + d * d - bLen * bLen) / (2 * a * d), -1, 1);
    const angle = Math.acos(cosA);
    const axis = new THREE.Vector3().crossVectors(dir, pole);
    if (axis.lengthSq() < 1e-6) axis.set(0, 0, 1);
    axis.normalize();
    const eDir = dir.clone().applyQuaternion(new THREE.Quaternion().setFromAxisAngle(axis, angle));
    const elbow = S.clone().addScaledVector(eDir, a);
    const upDir = elbow.clone().sub(S);
    if (upDir.lengthSq() > 1e-8) aimBone(upper, lower, upDir.normalize(), blend);
    const E2 = new THREE.Vector3(); lower.getWorldPosition(E2);
    const foreDir = T.clone().sub(E2);
    if (foreDir.lengthSq() > 1e-8) aimBone(lower, hand, foreDir.normalize(), blend);
  }

  // Put the left hand on the equipped weapon (support hand) instead of using a
  // fixed direction, so it does not float away from long guns.
  holdLeftArm() {
    const b = this.visualBones;
    const w = this.game.weapons;
    if (!b || !b.upperL || !b.lowerL || !b.handL || !w) return;
    if (this.holdPose < .02) return;
    const model = w.models[w.current];
    if (!model) return;
    const len = model.userData.length || .6;
    const frac = SUPPORT_FRAC[w.weapon.id] ?? .3;
    const target = model.localToWorld(new THREE.Vector3(0, -0.02, len * frac));
    const qRig = new THREE.Quaternion();
    this.rig.group.getWorldQuaternion(qRig);
    const pole = new THREE.Vector3(0.45, -0.88, -0.20).normalize().applyQuaternion(qRig);
    this.solveTwoBone(b.upperL, b.lowerL, b.handL, target, pole, this.holdPose);
  }

  updateVisual(dt) {
    this.visualMixer.update(dt);
    if (this.dead) {
      this.holdPose = Math.max(0, this.holdPose - dt * 4);
      this.playVisual('death');
      this.alignWeapon();
      return;
    }
    this.applyHoldPose(dt);
    this.alignWeapon();
    this.holdLeftArm();
    let next = 'idle';
    if (!this.grounded) next = 'jump';
    else if (this.moveSpeed > 5.6) next = 'run';
    else if (this.moveSpeed > .3) next = 'walk';
    this.playVisual(next);
    const action = this.visualActions[this.visualCurrent];
    if (!action) return;
    let rate = 1;
    if (this.visualCurrent === 'walk') rate = clamp(.65 + this.moveSpeed / 4, .65, 1.45);
    else if (this.visualCurrent === 'run') rate = clamp(.8 + this.moveSpeed / 10, .8, 1.35);
    action.setEffectiveTimeScale(rate);
  }

  resetStats() {
    const oldMax = this.stats.maxHealth;
    this.stats = computeStats(this.game.levels);
    this.health = Math.min(this.stats.maxHealth, this.health + (this.stats.maxHealth - oldMax));
    this.stamina = Math.min(this.stats.maxStamina, this.stamina + (this.stats.maxStamina - this.stats.maxStamina));
    if (this.health <= 0) this.health = this.stats.maxHealth;
    this.game.weapons.onStatsChanged();
  }

  addRecoil(amount) {
    this.recoilPitch += amount * 0.005;
    this.shake = Math.min(1, this.shake + amount * .02);
  }

  onMouseMove(dx, dy) {
    if (this.dead) return;
    const sens = this.game.settings.sensitivity;
    this.camYaw -= dx * sens;
    const inv = this.game.settings.invertY ? -1 : 1;
    this.camPitch += dy * sens * inv;
    this.camPitch = clamp(this.camPitch, -0.28, 1.02);
  }

  jump() {
    if (this.dead || !this.grounded || this.slideT > 0) return;
    if (this.stamina < 8) return;
    this.vy = this.stats.jump;
    this.grounded = false;
    this.stamina -= 6; this.staminaDelay = .7;
    this.game.audio.burst(.04, .03, 500, .6);
  }

  reload() { this.game.weapons.startReload(); }

  melee() {
    if (this.dead || this.cooldowns.melee > 0) return;
    this.cooldowns.melee = .55;
    this.meleeT = .35;
    this.game.audio.burst(.12, .18, 1200, .8);
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let hitAny = false;
    for (const z of this.game.zombies.list) {
      if (z.dead) continue;
      const d = z.pos.distanceTo(this.pos);
      if (d > 2.6 + z.scale * .4) continue;
      const to = z.pos.clone().sub(this.pos).setY(0).normalize();
      if (to.dot(fwd) < .25) continue;
      const dmg = 55 * this.stats.meleeMul;
      const killed = z.takeDamage(dmg, false, this.pos);
      this.game.effects.blood(z.pos.clone().setY(z.pos.y + 1.1), fwd);
      this.game.ui.damageNumber(z.pos.clone().setY(z.pos.y + 1.6), dmg, true);
      this.game.effects.hitShake(.22);
      hitAny = true;
      z.stagger = Math.max(z.stagger, .55);
      if (killed) this.game.onKill(z);
    }
    if (hitAny) this.game.audio.hit(true);
  }

  dodge() {
    if (this.dead || !this.stats.dodgeUnlocked || this.cooldowns.dodge > 0) return;
    if (this.stamina < 12) return;
    const dir = this.getWishDir();
    if (dir.lengthSq() < .1) dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.dodgeT = .32; this.invuln = .42;
    this.vel.copy(dir).multiplyScalar(16);
    this.stamina -= 16; this.staminaDelay = .8;
    this.cooldowns.dodge = this.stats.dodgeCooldown;
    this.game.audio.burst(.1, .15, 1600, 1.2);
  }

  slide() {
    if (this.dead || !this.stats.slideUnlocked || this.slideT > 0 || !this.sprint) return;
    if (this.stamina < 10 || !this.grounded) return;
    this.slideT = this.stats.slideTime || .75;
    const dir = this.getWishDir();
    if (dir.lengthSq() < .1) dir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.vel.copy(dir).multiplyScalar(13.5 * (this.stats.slideBoost || 1));
    this.stamina -= 12; this.staminaDelay = .7;
    this.game.audio.burst(.18, .12, 900, .7);
  }

  rage() {
    if (this.dead || !this.stats.rageUnlocked || this.cooldowns.rage > 0) return;
    this.rageT = this.stats.rageDuration;
    this.cooldowns.rage = this.stats.rageCooldown;
    this.game.audio.roar();
    this.game.ui.notify('ADRENALINE RUSH', 'Speed and damage boosted', 'good');
  }

  shock() {
    if (this.dead || !this.stats.shockUnlocked || this.cooldowns.shock > 0) return;
    this.cooldowns.shock = this.stats.shockCooldown;
    this.game.effects.hitShake(.9);
    this.game.effects.spawn(this.pos.x, this.pos.y + 1, this.pos.z, 0x7fffe0, 55, 11, 1.5, 2, .7);
    this.game.audio.explosion();
    for (const z of this.game.zombies.list) {
      if (z.dead) continue;
      const d = z.pos.distanceTo(this.pos);
      if (d < this.stats.shockRadius) {
        const killed = z.takeDamage(this.stats.shockDamage * this.game.player.stats.damageMul, false, this.pos);
        z.stagger = 1.2;
        if (killed) this.game.onKill(z);
      }
    }
    this.game.ui.notify('SHOCKWAVE', 'Nearby infected staggered', 'good');
  }

  heal() {
    if (this.dead || !this.stats.healUnlocked || this.cooldowns.heal > 0) return;
    if (this.health >= this.stats.maxHealth) return;
    this.health = Math.min(this.stats.maxHealth, this.health + this.stats.healAmount);
    this.cooldowns.heal = this.stats.healCooldown;
    this.game.audio.pickup();
    this.game.ui.notify('MEDKIT USED', `+${this.stats.healAmount} health`, 'good');
  }

  interact() {
    const t = this.interactTarget;
    if (!t) return;
    if (t.kind === 'loot') {
      const l = t.obj;
      this.game.world.takeLoot(l);
      if (l.type === 'health') {
        this.health = Math.min(this.stats.maxHealth, this.health + 45);
        this.game.ui.notify('HEALTH CACHE', '+45 health', 'good');
      } else if (l.type === 'ammo') {
        this.game.weapons.addAmmoAll(.4);
        this.game.ui.notify('AMMO CACHE', 'Ammunition resupplied', 'good');
      } else {
        this.health = Math.min(this.stats.maxHealth, this.health + 28);
        this.game.weapons.addAmmoAll(.25);
        this.game.ui.notify('SUPPLY CACHE', '+28 health, ammo resupplied', 'good');
      }
      this.game.audio.pickup();
      this.interactTarget = null;
      this.game.ui.showInteract(null);
      this.game.save?.();
    } else if (t.kind === 'ladder') {
      const l = t.obj;
      const target = t.mode === 'up' ? new THREE.Vector3(l.topX, l.roofY + .1, l.topZ) : new THREE.Vector3(l.baseX, 0.06, l.baseZ);
      this.pos.copy(target); this.snapCamera = true;
      this.vy = 0;
      this.game.audio.burst(.35, .18, 600, .7);
      this.game.ui.notify(t.mode === 'up' ? 'ROOFTOP REACHED' : 'STREET LEVEL', l.label, 'good');
      this.interactTarget = null;
      this.game.ui.showInteract(null);
    }
  }

  getWishDir() {
    const k = this.game.input;
    const fwd = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
    // With the camera behind the player looking along +forward, screen-right is
    // the opposite of the world +X axis. Using the wrong sign mirrors A/D.
    const right = new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
    const dir = new THREE.Vector3();
    if (k.forward) dir.add(fwd);
    if (k.back) dir.sub(fwd);
    if (k.right) dir.add(right);
    if (k.left) dir.sub(right);
    if (dir.lengthSq() > 0) dir.normalize();
    return dir;
  }

  takeDamage(amount, source = 'zombie') {
    if (this.dead || this.invuln > 0) return;
    const dmg = amount * (1 - this.stats.armor);
    this.health -= dmg;
    // Big crowds surround the player. A gap between hits keeps a wall of
    // zombies from dealing damage every frame.
    this.invuln = Math.max(this.invuln, this.stats.hitGap);
    this.lastDamage = this.game.time;
    this.hurtT = .3;
    this.shake = Math.min(1.2, this.shake + .35);
    this.game.effects.hitShake(.5);
    this.game.audio.hurt();
    this.game.ui.damageFlash();
    if (this.health <= 0) {
      this.health = 0; this.dead = true;
      this.game.onPlayerDeath(source);
    }
  }

  respawn() {
    const s = this.game.world.playerStart;
    this.pos.set(s.x, .05, s.z); this.camYaw = this.yaw = s.yaw;
    this.vel.set(0, 0, 0); this.vy = 0;
    this.health = this.stats.maxHealth; this.stamina = this.stats.maxStamina;
    this.dead = false; this.invuln = 2;
    this.rig.group.rotation.set(0, this.yaw, 0);
    this.rig.group.position.copy(this.pos);
    this.visualCurrent = null;
    this.playVisual('idle');
    this.snapCamera = true;
    this.game.player.dead = false;
  }

  update(dt) {
    const game = this.game;
    const t = (this.animTime += dt);
    for (const k in this.cooldowns) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    this.cooldowns.melee = Math.max(0, this.meleeT > 0 ? this.cooldowns.melee : 0);
    this.meleeT = Math.max(0, this.meleeT - dt);
    this.dodgeT = Math.max(0, this.dodgeT - dt);
    this.slideT = Math.max(0, this.slideT - dt);
    this.rageT = Math.max(0, this.rageT - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.shake = Math.max(0, this.shake - dt * 3.2);
    this.recoilPitch = damp(this.recoilPitch, 0, 7, dt);

    if (this.dead) {
      if (this.visualMixer) this.updateVisual(dt);
      else animateRig(this.rig, dt, { moveSpeed: 0, dead: true });
      this.updateCamera(dt);
      return;
    }

    const aiming = game.input.aim && !this.sprint && this.dodgeT <= 0;
    this.aimT = damp(this.aimT, aiming ? 1 : 0, 12, dt);
    const k = game.input;
    const wish = this.getWishDir();
    const wantsMove = wish.lengthSq() > .01;
    const canSprint = k.sprint && wantsMove && this.stamina > 1 && !k.aim && this.slideT <= 0 && this.dodgeT <= 0;
    this.sprint = canSprint;

    let targetSpeed = this.stats.moveSpeed;
    if (this.sprint) targetSpeed = this.stats.sprintSpeed;
    if (this.aimT > .4) targetSpeed *= this.stats.aimMoveMul;
    if (this.rageT > 0) targetSpeed *= 1.18;
    if (this.slideT > 0) targetSpeed = 0;
    if (this.dodgeT > 0) targetSpeed = 0;

    if (this.dodgeT <= 0 && this.slideT <= 0) {
      const accel = this.grounded ? 11 : 4.5;
      const targetVel = wish.clone().multiplyScalar(targetSpeed);
      this.vel.x = damp(this.vel.x, targetVel.x, accel, dt);
      this.vel.z = damp(this.vel.z, targetVel.z, accel, dt);
      if (!wantsMove) { this.vel.x = damp(this.vel.x, 0, 9, dt); this.vel.z = damp(this.vel.z, 0, 9, dt); }
    } else if (this.slideT > 0) {
      this.vel.multiplyScalar(1 - dt * 1.7);
    } else if (this.dodgeT > 0) {
      this.vel.multiplyScalar(1 - dt * 4.2);
    }

    // stamina
    if (this.sprint && this.vel.lengthSq() > .5) {
      this.stamina -= this.stats.staminaDrain * dt;
      this.staminaDelay = .7;
    } else {
      this.staminaDelay = Math.max(0, this.staminaDelay - dt);
      if (this.staminaDelay <= 0) this.stamina += this.stats.staminaRegen * dt;
    }
    if (this.rageT > 0) this.stamina = Math.min(this.stats.maxStamina, this.stamina + 18 * dt);
    this.stamina = clamp(this.stamina, 0, this.stats.maxStamina);

    // horizontal movement + collisions
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    game.world.resolveCircle(this.pos, .38, this.pos.y, 1.72);

    // vertical
    const ground = game.world.groundAt(this.pos.x, this.pos.z, this.pos.y);
    this.vy -= this.stats.gravity * dt;
    this.pos.y += this.vy * dt;
    if (this.pos.y <= ground + .001) {
      if (!this.grounded && this.vy < -9) {
        this.game.audio.burst(.08, .1, 500, .5);
        this.shake = Math.min(1, this.shake + .2);
      }
      this.pos.y = ground; this.vy = 0; this.grounded = true;
    } else this.grounded = false;
    if (this.pos.y < -20) { this.pos.copy(game.world.playerStart); this.pos.y = 0; }

    this.moveSpeed = Math.hypot(this.vel.x, this.vel.z);
    const movingSpeed = this.moveSpeed;
    if (this.grounded && movingSpeed > .4) {
      this.footTimer -= dt * (this.sprint ? 2.1 : 1.35);
      if (this.footTimer <= 0) { this.footTimer = .48; this.game.audio.footstep(this.sprint); }
    }

    // facing
    if (this.aimT > .35 || this.slideT > 0 || game.time - this.lastShot < .7) {
      this.yaw = angleLerp(this.yaw, this.camYaw, 1 - Math.exp(-16 * dt));
    } else if (wantsMove && movingSpeed > .3) {
      const heading = Math.atan2(this.vel.x, this.vel.z);
      this.yaw = angleLerp(this.yaw, heading, 1 - Math.exp(-12 * dt));
    }

    // health regen
    if (game.time - this.lastDamage > 5 && this.health < this.stats.maxHealth) {
      this.health = Math.min(this.stats.maxHealth, this.health + this.stats.regen * dt);
    }
    if (game.time - this.lastShot > 3.5 && this.health < this.stats.maxHealth) {
      this.health = Math.min(this.stats.maxHealth, this.health + this.stats.regen * .4 * dt);
    }

    // update rig transform
    this.rig.group.position.copy(this.pos);
    this.rig.group.rotation.set(0, this.yaw, this.dodgeT > 0 ? -this.dodgeT * 1.1 : 0);
    if (this.dodgeT > 0) this.rig.group.position.y += .32 * Math.sin((1 - this.dodgeT / .32) * Math.PI);
    const w = game.weapons;
    if (this.visualMixer) {
      this.updateVisual(dt);
    } else {
      animateRig(this.rig, dt, {
        moveSpeed: this.dodgeT > 0 ? 0 : movingSpeed,
        aim: this.aimT,
        reload: w.reloadProgress() * .95,
        recoil: this.shake + this.recoilPitch * 6,
        melee: this.meleeT > 0 ? (1 - this.meleeT / .35) : 0,
        slide: this.slideT > 0,
        rage: this.rageT > 0,
        hurt: this.hurtT > 0,
        dead: false
      });
    }

    // interaction target
    const loot = game.world.nearestLoot(this.pos, 2.9);
    const ladder = game.world.nearestLadder(this.pos);
    if (loot) {
      this.interactTarget = { kind: 'loot', obj: loot };
      game.ui.showInteract(loot.type === 'health' ? 'TAKE MEDICAL CACHE' : loot.type === 'ammo' ? 'TAKE AMMO CACHE' : 'TAKE SUPPLY CACHE');
    } else if (ladder) {
      this.interactTarget = { kind: 'ladder', obj: ladder, mode: ladder.mode };
      game.ui.showInteract(ladder.mode === 'up' ? 'CLIMB TO ROOFTOP' : 'CLIMB DOWN');
    } else {
      this.interactTarget = null; game.ui.showInteract(null);
    }

    this.updateCamera(dt);
    this.updateHud(dt);
  }

  updateCamera(dt, instant = false) {
    const cam = this.game.camera;
    const aim = this.aimT;
    const shoulderTarget = this.shoulder * (aim > .2 ? 0.72 : 0.3);
    this.shoulderOffset = damp(this.shoulderOffset, shoulderTarget, 10, dt);
    const fwd = new THREE.Vector3(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
    const right = new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
    const dist = (this.weaponDistTarget || 4.35) * (1 - aim * .47);
    const pitch = clamp(this.camPitch, -.65, .95);
    // Orbit around the character, but aim past the character along the camera's
    // view direction so the reticle, not the player's head, is the aim point.
    const target = this.pos.clone().add(new THREE.Vector3(0, 1.5, 0)).addScaledVector(right, this.shoulderOffset * .55);
    const desired = target.clone()
      .addScaledVector(fwd, -dist)
      .addScaledVector(right, this.shoulderOffset)
      .add(new THREE.Vector3(0, 1.15 + dist * Math.sin(pitch), 0));
    const dir = desired.clone().sub(target);
    const len = dir.length();
    dir.normalize();
    const hit = this.game.world.raycast(target, dir, len + .25);
    if (hit) desired.copy(target).addScaledVector(dir, Math.max(.55, hit.dist - .3));
    const gy = this.game.world.groundAt(desired.x, desired.z, desired.y);
    if (desired.y < gy + .35) desired.y = gy + .35;
    const lerpK = instant || this.snapCamera ? 1 : 1 - Math.exp(-17 * dt);
    this.camPos.lerp(desired, lerpK);
    this.camLook.lerp(target, instant || this.snapCamera ? 1 : 1 - Math.exp(-22 * dt));
    if (this.snapCamera) this.snapCamera = false;

    cam.position.copy(this.camPos);
    const shake = Math.min(1, this.shake + this.game.effects.shake * .4);
    if (shake > .001) {
      cam.position.x += (Math.random() - .5) * .04 * shake;
      cam.position.y += (Math.random() - .5) * .04 * shake;
      cam.position.z += (Math.random() - .5) * .04 * shake;
    }
    const aimPitch = pitch;
    const lookDir = new THREE.Vector3(
      Math.sin(this.camYaw) * Math.cos(aimPitch),
      -Math.sin(aimPitch),
      Math.cos(this.camYaw) * Math.cos(aimPitch)
    ).addScaledVector(right, this.shoulderOffset * .002).normalize();
    this.camAimDir.lerp(lookDir, instant || this.snapCamera ? 1 : 1 - Math.exp(-28 * dt)).normalize();
    const look = cam.position.clone().addScaledVector(this.camAimDir, 60);
    look.x += (Math.random() - .5) * .03 * shake;
    look.y += (Math.random() - .5) * .03 * shake;
    cam.lookAt(look);

    const targetFov = aim > .5 ? (this.game.weapons.weapon.scope ? 42 : 58) : 72;
    this.fov = damp(this.fov, targetFov, 10, dt);
    if (Math.abs(cam.fov - this.fov) > .01) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    this.game.ui?.setAim(this.aimT > .5);
  }

  updateHud(dt) {
    const ui = this.game.ui;
    ui.setHealth(this.health, this.stats.maxHealth);
    ui.setStamina(this.stamina, this.stats.maxStamina);
    ui.setLowHealth(this.health / this.stats.maxHealth < .28);
    ui.setAbilities(this.stats, this.cooldowns, {
      dodge: this.stats.dodgeUnlocked,
      slide: this.stats.slideUnlocked,
      rage: this.stats.rageUnlocked,
      shock: this.stats.shockUnlocked,
      heal: this.stats.healUnlocked
    });
  }
}
