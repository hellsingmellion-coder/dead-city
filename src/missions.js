import { MISSIONS } from './config.js';
import { formatTime } from './utils.js';

export class Missions {
  constructor(game) {
    this.game = game;
    this.index = game.saveData?.missionIndex || 0;
    this.progress = game.saveData?.missionProgress || 0;
    this.timer = 0;
    this.bossSpawned = false;
    this.done = false;
    this.marker = null;
    this.spawnTimer = 0;
    this.start();
  }

  get mission() { return MISSIONS[this.index] || null; }

  start() {
    this.timer = 0; this.spawnTimer = 0;
    this.bossSpawned = false;
    const m = this.mission;
    if (!m) { this.done = true; this.game.ui?.updateMission(null, 0); return; }
    if (m.type === 'kill') this.progress = Math.min(this.progress, m.target);
    else this.progress = 0;
    if (m.loc) this.marker = m.loc;
    else this.marker = null;
    this.game.ui?.updateMission(m, this.progress, this.timer);
  }

  onShot() {
    if (this.mission?.type === 'survive') this.game.zombies.alert(this.game.player.pos, 36);
  }

  onKill(z) {
    const m = this.mission;
    if (!m) return;
    if (m.type === 'kill') {
      this.progress++;
      this.game.ui?.updateMission(m, this.progress, this.timer);
      if (this.progress >= m.target) this.complete();
    } else if (m.type === 'boss' && z.isBoss) {
      this.progress = 1;
      this.complete();
    }
  }

  complete() {
    const m = this.mission;
    if (!m) return;
    const r = m.reward || {};
    this.game.points += r.points || 0;
    if (r.health) this.game.player.health = Math.min(this.game.player.stats.maxHealth, this.game.player.health + r.health);
    if (r.ammo) this.game.weapons.addAmmoAll(r.ammo);
    this.game.ui?.notify('MISSION COMPLETE — ' + m.name, `+${r.points || 0} skill points${r.health ? `, +${r.health} health` : ''}`, 'good');
    this.game.zombies?.onMissionComplete?.();
    this.game.audio.unlock();
    this.index++;
    this.progress = 0;
    this.timer = 0;
    this.game.save?.();
    if (this.index >= MISSIONS.length) {
      // Every full run restarts as a new hunt and calls in a Goliath.
      this.cycle = (this.cycle || 0) + 1;
      this.index = 0;
      this.progress = 0;
      const z = this.game.zombies;
      if (z) {
        z.playTime = Math.min(225, z.playTime + 60);
        const p = this.game.player.pos;
        z.spawnBoss(p.x + 12, p.z + 12);
      }
      this.game.ui?.notify('NEW HUNT · CYCLE ' + this.cycle, 'The Goliath walks again. Missions reset.', 'bad');
      this.start();
      return;
    }
    if (this.index % 5 === 4) {
      // Every fifth mission brings a boss hunt.
      const p = this.game.player.pos;
      this.game.zombies?.spawnBoss?.(p.x + 14, p.z + 14);
    }
    this.start();
  }

  update(dt) {
    const m = this.mission;
    if (!m) { this.game.ui?.showMarker(null); return; }
    this.game.ui?.showMarker(this.marker, this.marker?.label || m.name);
    const p = this.game.player;
    if (m.type === 'reach') {
      const d = Math.hypot(p.pos.x - m.loc.x, p.pos.z - m.loc.z);
      if (d < m.loc.r) this.complete();
      return;
    }
    if (m.type === 'survive') {
      const d = Math.hypot(p.pos.x - m.loc.x, p.pos.z - m.loc.z);
      const inside = d < m.loc.r && Math.abs(p.pos.y - 0) < 4;
      if (inside) this.timer += dt;
      this.progress = this.timer;
      this.spawnTimer -= dt;
      if (inside && this.spawnTimer <= 0) {
        this.spawnTimer = 3;
        for (let i = 0; i < 10; i++) this.game.zombies.spawnNear(p.pos, 12, 32);
        this.game.ui?.notify('HORDE INCOMING', 'Hold your ground', 'warn');
      }
      this.game.ui?.updateMission(m, this.timer, this.timer, m.duration);
      if (this.timer >= m.duration) this.complete();
      return;
    }
    if (m.type === 'boss') {
      this.game.ui?.updateMission(m, this.progress, 0);
      if (!this.bossSpawned) {
        const d = Math.hypot(p.pos.x - m.loc.x, p.pos.z - m.loc.z);
        if (d < 48) {
          this.bossSpawned = true;
          this.game.zombies.spawnBoss(m.loc.x + 7, m.loc.z + 7);
        }
      }
      return;
    }
    this.game.ui?.updateMission(m, this.progress, 0);
  }
}
