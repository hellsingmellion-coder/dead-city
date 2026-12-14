// Co-op glue: shared room, remote avatars, host world snapshots.
import * as THREE from 'three';
import { Net } from './net.js';
import { MISSIONS } from './config.js';

const SEND_PLAYER = 1 / 15;
const SEND_WORLD = 1 / 8;
const AVATAR_COLOR = 0x4f9ec4;

function nameTag(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const c = canvas.getContext('2d');
  c.fillStyle = 'rgba(8,14,16,.55)';
  c.fillRect(0, 8, 256, 44);
  c.font = 'bold 30px system-ui, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#bff3ff';
  c.fillText(text.slice(0, 12), 128, 31);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(1.5, .38, 1);
  sprite.position.y = 2.3;
  return sprite;
}

function buildAvatar(name) {
  const group = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: AVATAR_COLOR, roughness: .85 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9b48f, roughness: .8 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.3, .9, 3, 8), cloth);
  body.position.y = 1.0; body.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(.22, 10, 8), skin);
  head.position.y = 1.78; head.castShadow = true;
  const gun = new THREE.Mesh(new THREE.BoxGeometry(.08, .1, .62), new THREE.MeshStandardMaterial({ color: 0x2b3234, roughness: .5, metalness: .6 }));
  gun.position.set(.26, 1.3, .34);
  group.add(body, head, gun, nameTag(name));
  return group;
}

export class Coop {
  constructor(game) {
    this.game = game;
    this.net = new Net();
    this.active = false;
    this.isHost = false;
    this.room = '';
    this.name = 'SURVIVOR';
    this.remotePlayers = [];          // positions the host uses for zombie targets
    this.avatars = new Map();         // id -> { group, target, name }
    this.zmap = new Map();            // netId -> zombie (client side)
    this.playerAcc = 0;
    this.worldAcc = 0;
    this.failed = false;
    this.bindNet();
  }

  bindNet() {
    const net = this.net;
    net.on('join', (m) => this.onJoin(m));
    net.on('leave', (m) => this.onLeave(m));
    net.on('player', (m) => this.onPlayer(m));
    net.on('world', (m) => { if (!this.isHost) this.applyWorld(m); });
    net.on('hit', (m) => this.onHit(m));
    net.on('hurt', (m) => this.onHurt(m));
    net.on('hostmigrate', (m) => this.onHostMigrate(m));
    net.on('hostchanged', (m) => {
      this.game.ui.notify('NEW HOST', (m.name || 'SURVIVOR') + ' runs the world now', 'warn');
    });
    net.on('hostgone', () => {
      this.game.ui.notify('HOST LEFT', 'The world closed. Reload to join a new room.', 'bad');
      this.hostGone = true;
    });
    net.on('close', () => {
      if (this.hostGone) return;
      this.game.ui.notify('CONNECTION LOST', 'Room closed', 'bad');
      this.active = false;
    });
  }

  async join(room, name) {
    if (this.active || this.failed) return { ok: false };
    this.failed = true;
    this.name = (name || 'SURVIVOR').slice(0, 14);
    let info;
    try {
      info = await this.net.connect({ room, name: this.name });
    } catch (e) {
      this.failed = false;
      this.game.ui.notify('NO CO-OP SERVER', 'Start the co-op server, then try again', 'bad');
      return { ok: false, error: String(e.message || e) };
    }
    this.failed = false;
    this.active = true;
    this.isHost = info.role === 'host';
    this.room = info.room;
    const z = this.game.zombies;
    z.remote = !this.isHost;
    if (this.isHost) z.extraPlayers = this.remotePlayers;
    else this.clearLocalWorld();
    this.game.ui.setOnline(this.room, this.isHost, this.playerCount());
    this.game.ui.notify(this.isHost ? 'ROOM OPEN' : 'ROOM JOINED', `Code ${this.room} · share it with your friends`, 'good');
    for (const p of this.net.peers) this.onJoin({ id: p.id, name: p.name });
    return { ok: true, role: info.role, room: this.room };
  }

  get isClient() { return this.active && !this.isHost; }

  playerCount() { return this.avatars.size + 1; }

  clearLocalWorld() {
    const g = this.game;
    for (const z of g.zombies.list) g.scene.remove(z.rig.group);
    g.zombies.list.length = 0;
    g.zombies.aliveCount = 0;
    g.zombies.boss = null;
    g.zombies.initial = true;   // no local spawning on a client
  }

  onJoin(m) {
    if (m.id === this.net.id) return;
    if (!this.avatars.has(m.id)) {
      const group = buildAvatar(m.name || 'SURVIVOR');
      group.position.copy(this.game.player.pos);
      this.game.scene.add(group);
      this.avatars.set(m.id, { group, target: new THREE.Vector3().copy(this.game.player.pos), name: m.name });
      this.game.ui.notify('FRIEND JOINED', m.name || 'SURVIVOR', 'good');
      this.game.ui.setOnline(this.room, this.isHost, this.playerCount());
    }
    this.syncTargets();
  }

  onLeave(m) {
    const a = this.avatars.get(m.id);
    if (a) { this.game.scene.remove(a.group); this.avatars.delete(m.id); }
    this.syncTargets();
    this.game.ui.setOnline(this.room, this.isHost, this.playerCount());
  }

  syncTargets() {
    this.remotePlayers.length = 0;
    for (const [id, a] of this.avatars) {
      this.remotePlayers.push({ remoteId: id, pos: a.target, dead: false, name: a.name });
    }
  }

  onPlayer(m) {
    if (m.from === this.net.id) return;
    let a = this.avatars.get(m.from);
    if (!a) {
      this.onJoin({ id: m.from, name: m.name || 'SURVIVOR' });
      a = this.avatars.get(m.from);
      if (!a) return;
    }
    a.target.set(m.x, m.y, m.z);
    a.yaw = m.yaw || 0;
    a.health = m.hp;
  }

  sendHit(netId, dmg, head) {
    if (!this.active || this.isHost || netId == null) return;
    this.net.send({ t: 'hit', i: netId, d: Math.round(dmg * 10) / 10, h: !!head });
  }

  hurt(id, dmg) {
    if (!this.active || !this.isHost) return;
    this.net.send({ t: 'hurt', to: id, d: Math.round(dmg * 10) / 10 });
  }

  onHit(m) {
    if (!this.isHost) return;
    const g = this.game;
    const z = g.zombies.byNet.get(m.i);
    if (!z || z.dead) return;
    const killed = z.takeDamage(m.d, m.h, null);
    if (killed) g.onKill(z);
  }

  onHurt(m) {
    if (m.to !== this.net.id) return;
    this.game.player.takeDamage(m.d, 'zombie');
    this.game.effects.hitShake(.3);
  }

  onHostMigrate(m) {
    this.promoteToHost(m && m.lastWorld);
  }

  promoteToHost(lastWorld) {
    const g = this.game;
    const z = g.zombies;
    z.remote = false;
    z.extraPlayers = this.remotePlayers;
    z.initial = true;
    z.byNet.clear();
    for (const zz of z.list) if (zz.netId != null) z.byNet.set(zz.netId, zz);
    z.playTime = Math.max(0, (z.aliveCount - 100) * 0.25);
    this.isHost = true;
    this.net.role = 'host';
    // Reconcile zombies with the last world snapshot, snapping to its positions.
    if (lastWorld && Array.isArray(lastWorld.pz)) {
      const seen = new Set();
      for (const row of lastWorld.pz) {
        const [netId, x, zx, hp, type] = row;
        let zz = z.byNet.get(netId);
        if (!zz) {
          const wasRemote = z.remote; z.remote = true;
          zz = z.add(type, x, zx);
          z.remote = wasRemote;
          if (!zz) continue;
          zz.netId = netId;
          z.byNet.set(netId, zz);
        }
        seen.add(netId);
        zz.pos.x = x; zz.pos.z = zx;
        const ground = g.world.groundAt(x, zx, zz.pos.y);
        zz.pos.y = ground;
        zz.rig.group.position.copy(zz.pos);
        if (hp <= 0) { if (!zz.dead) zz.die(false); }
        else zz.hp = hp;
      }
      for (let i = z.list.length - 1; i >= 0; i--) {
        const zz = z.list[i];
        if (zz.netId != null && !seen.has(zz.netId)) {
          g.scene.remove(zz.rig.group);
          z.byNet.delete(zz.netId);
          z.list.splice(i, 1);
          if (!zz.dead) z.aliveCount = Math.max(0, z.aliveCount - 1);
        }
      }
      if (z.list.length === 0) z.initial = false;
    } else {
      // No snapshot: start a fresh horde.
      z.initial = false;
      z.playTime = 0;
      z.max = 30;
    }
    if (lastWorld) {
      g.kills = (typeof lastWorld.ki === 'number') ? lastWorld.ki : g.kills;
      if (typeof lastWorld.mi === 'number' && g.missions.index !== lastWorld.mi) {
        g.missions.index = lastWorld.mi;
        g.missions.progress = 0;
        g.missions.start();
      }
      if (typeof lastWorld.mp === 'number') g.missions.progress = lastWorld.mp;
      g.ui.setProgress(g.kills, g.points);
    }
    this.game.ui.setOnline(this.room, true, this.playerCount());
    this.game.ui.notify('YOU ARE NOW HOST', 'The world is yours. Keep them alive.', 'good');
  }

  applyWorld(m) {
    const g = this.game;
    g.kills = m.ki;
    if (g.missions.index !== m.mi) {
      // A mission was completed on the host: grant its reward here too.
      const completed = MISSIONS[g.missions.index];
      const r = completed?.reward || {};
      g.points += r.points || 0;
      if (r.health) g.player.health = Math.min(g.player.stats.maxHealth, g.player.health + r.health);
      if (r.ammo) g.weapons.addAmmoAll(r.ammo);
      if (completed) g.ui?.notify('MISSION COMPLETE — ' + completed.name, `+${r.points || 0} skill points${r.health ? `, +${r.health} health` : ''}`, 'good');
      g.missions.index = m.mi;
      g.missions.progress = 0;
      g.missions.start();
    }
    g.missions.progress = m.mp;
    g.ui.setProgress(g.kills, g.points);
    const seen = new Set();
    for (const row of m.pz) {
      const [netId, x, zx, hp, type] = row;
      let z = this.zmap.get(netId);
      if (!z) {
        z = g.zombies.add(type, x, zx);
        if (!z) continue;
        z.netId = netId;
        this.zmap.set(netId, z);
      }
      seen.add(netId);
      z.netX = x; z.netZ = zx;
      if (hp <= 0) { if (!z.dead) z.die(false); }
      else z.hp = hp;
    }
    for (const [netId, z] of this.zmap) {
      if (seen.has(netId)) continue;
      g.scene.remove(z.rig.group);
      const i = g.zombies.list.indexOf(z);
      if (i >= 0) g.zombies.list.splice(i, 1);
      if (!z.dead) g.zombies.aliveCount = Math.max(0, g.zombies.aliveCount - 1);
      this.zmap.delete(netId);
    }
  }

  buildWorld() {
    const g = this.game;
    const rows = [];
    for (const z of g.zombies.list) {
      if (z.dead || z.netId == null) continue;
      rows.push([z.netId, Math.round(z.pos.x * 10) / 10, Math.round(z.pos.z * 10) / 10, Math.round(z.hp), z.typeKey]);
    }
    return {
      t: 'world',
      ki: g.kills,
      mi: g.missions.index,
      mp: Math.round(g.missions.progress),
      pz: rows
    };
  }

  update(dt) {
    if (!this.active) return;
    const p = this.game.player;
    this.playerAcc += dt;
    if (this.playerAcc >= SEND_PLAYER) {
      this.playerAcc = 0;
      this.net.send({
        t: 'player',
        x: Math.round(p.pos.x * 10) / 10,
        y: Math.round(p.pos.y * 10) / 10,
        z: Math.round(p.pos.z * 10) / 10,
        yaw: Math.round(p.camYaw * 100) / 100,
        hp: Math.round(p.health)
      });
    }
    if (this.isHost) {
      this.worldAcc += dt;
      if (this.worldAcc >= SEND_WORLD) {
        this.worldAcc = 0;
        this.net.send(this.buildWorld());
      }
    }
    // Smooth the friends towards their last known position.
    const k = 1 - Math.exp(-12 * dt);
    for (const a of this.avatars.values()) {
      a.group.position.lerp(a.target, k);
      if (a.yaw !== undefined) a.group.rotation.y += (((a.yaw - a.group.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k;
    }
  }
}
