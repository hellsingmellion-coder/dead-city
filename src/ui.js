import * as THREE from 'three';
import { WEAPONS, UPGRADES } from './config.js';
import { formatTime, clamp } from './utils.js';

const $ = id => document.getElementById(id);

function gunSvg(id) {
  const shapes = {
    pistol: '<path d="M34 20h44v12H58v6H45l-5 12H28l8-18H34z"/><path d="M78 22h8v7h-8z"/><path d="M44 34l6 4"/>',
    shotgun: '<path d="M14 20h88v8H48v8H28l-8 10H8l10-16H14z"/><path d="M75 28h10v5H75z"/><path d="M48 28h20v6H48z"/>',
    smg: '<path d="M30 18h56v12h-11v7H54l-6 13H36l7-20H30z"/><path d="M76 30h14v6H76z"/><path d="M52 30h12v14H52z"/>',
    rifle: '<path d="M10 20h98v8H56v7H39l-7 15H20l10-22H10z"/><path d="M66 17h12v5H66z"/><path d="M55 28h18v7H55z"/>',
    sniper: '<path d="M4 20h104v7H60v7H38l-8 15H18l10-22H4z"/><path d="M38 12h20v7H38z"/><path d="M34 12v7M62 12v7"/><path d="M62 27h22v5H62z"/>',
    advrifle: '<path d="M12 19h92v9H58v6H39l-9 15H17l10-21H12z"/><path d="M64 15h16v5H64z"/><path d="M56 28h22v6H56z"/><path d="M86 28h14v4H86z"/>',
    lmg: '<path d="M8 18h96v14H62v8H40l-9 14H18l10-22H8z"/><path d="M55 32h16v14H55z"/><path d="M82 32h18v6H82z"/><path d="M28 46v8M92 46v8"/>',
    rocket: '<path d="M8 22h82v10H46l-8 14H24l7-20H8z"/><path d="M90 19l22 8-22 8z"/><path d="M44 32h12"/><path d="M52 16h20v4H52z"/>'
  };
  return `<svg class="arm-svg" viewBox="0 0 120 60">${shapes[id] || shapes.pistol}</svg>`;
}

export class UI {
  constructor(game) {
    this.game = game;
    this.el = {};
    for (const id of ['netName','netRoom','netStatus','btnHost','btnJoin','btnShare','btnOnline','hud','locationName','missionName','missionDesc','missionBar','killCount','unlockLabel','unlockProgress','unlockBar','skillPoints','bossBar','bossName','bossFill','marker','markerText','crosshair','hitMarker','damageVignette','lowHealth','healthText','healthFill','staminaFill','abilityBar','weaponClass','ammoReserve','weaponName','ammoMag','ammoReserveBig','reloadHint','reloadBarWrap','reloadBar','weaponSlots','minimap','compass','notifications','interactPrompt','interactText','damageNumbers','startScreen','btnStart','btnHow','btnSettings','controlsCard','btnCloseHow','startStats','upgradeScreen','upPoints','btnCloseUpgrades','upgradeTabs','upgradeGrid','weaponScreen','btnCloseWeapons','armoryGrid','pauseScreen','btnResume','btnSettingsPause','btnUpgradesPause','btnArmoryPause','btnSaveQuit','btnExitGame','btnExitGameSettings','btnQuitGame','btnQuitGameSettings','pauseStats','deathScreen','deathSummary','btnRespawn','btnNewRun','settingsScreen','btnCloseSettings','setSens','setSensVal','setInvertY','setMute','setVol','setVolVal','setAmbient','setAmbientVal','setAutoQ','fpsCounter','loading','loadText']) {
      this.el[id] = $(id);
    }
    this.activeTab = 'MOVEMENT';
    this.minimapTimer = 0;
    this.markerTimer = 0;
    this.markerPos = null;
    this.markerLabel = '';
    this.weaponIdx = -1;
    this.pointsCache = -1;
    this.abilityCache = '';
    this.tmpV = new THREE.Vector3();
    this.bind();
    this.buildTabs();
    this.renderUpgrades();
    this.renderArmory();
    this.refreshWeaponSlots();
    this.setStartStats(game.saveData);
    this.updateWeapon(true);
    this.setProgress(0, 0);
    this.internetUrl = '';
    if (location.protocol === 'file:') this.refreshShare();
    else if (this.el.btnShare) this.el.btnShare.classList.add('hidden');
    if (location.protocol !== 'file:' || !window.deadcity) {
      if (this.el.btnShare) this.el.btnShare.classList.add('hidden');
      if (this.el.btnOnline) this.el.btnOnline.classList.add('hidden');
    }
  }

  bind() {
    const click = (id, fn) => { const e = this.el[id]; if (e) e.addEventListener('click', (ev) => { ev.stopPropagation(); fn(); }); };
    click('btnStart', () => this.game.startGame());
    click('btnHost', () => this.game.hostCoop());
    click('btnJoin', () => this.game.joinCoop());
    click('btnShare', () => this.game.shareLan());
    click('btnOnline', () => this.game.playOnline());
    click('btnHow', () => this.el.controlsCard.classList.remove('hidden'));
    click('btnCloseHow', () => this.el.controlsCard.classList.add('hidden'));
    click('btnSettings', () => this.game.openSettings());
    click('btnSettingsPause', () => this.game.openSettings());
    click('btnCloseUpgrades', () => this.game.closeUpgrades());
    click('btnCloseWeapons', () => this.game.closeArmory());
    click('btnCloseSettings', () => this.game.closeSettings());
    click('btnExitGame', () => this.game.exitToMenu());
    click('btnExitGameSettings', () => this.game.exitToMenu());
    click('btnQuitGame', () => this.game.quitGame());
    click('btnQuitGameSettings', () => this.game.quitGame());
    click('btnResume', () => this.game.resume());
    click('btnUpgradesPause', () => this.game.openUpgrades());
    click('btnArmoryPause', () => this.game.openArmory());
    click('btnSaveQuit', () => this.game.saveAndQuit());
    click('btnRespawn', () => this.game.respawn());
    click('btnNewRun', () => this.game.newRun());
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !this.el.controlsCard.classList.contains('hidden')) this.el.controlsCard.classList.add('hidden');
      if (e.code === 'Escape' && this.game.state === 'settings') this.game.closeSettings();
    });

    // settings controls
    const sens = this.el.setSens;
    if (sens) sens.addEventListener('input', () => { this.game.settings.sensitivity = parseFloat(sens.value); this.el.setSensVal.textContent = sens.value; this.game.saveSettings(); });
    const inv = this.el.setInvertY;
    if (inv) inv.addEventListener('click', () => { this.game.settings.invertY = !this.game.settings.invertY; inv.textContent = this.game.settings.invertY ? 'ON' : 'OFF'; this.game.saveSettings(); });
    document.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => { this.game.settings.quality = b.dataset.q; this.game.applyQuality(); this.game.saveSettings(); this.renderSettings(); }));
    const mute = this.el.setMute;
    if (mute) mute.addEventListener('click', () => { this.game.audio.toggleMute(); this.game.settings.muted = this.game.audio.muted; this.game.saveSettings(); mute.textContent = this.game.audio.muted ? 'MUTED' : 'SOUND ON'; });
    const vol = this.el.setVol;
    if (vol) vol.addEventListener('input', () => { const v = parseFloat(vol.value); this.game.audio.setVolume ? this.game.audio.setVolume(v) : null; this.game.settings.volume = v; this.game.saveSettings(); this.el.setVolVal.textContent = Math.round(v * 100) + '%'; });
    const amb = this.el.setAmbient;
    if (amb) amb.addEventListener('input', () => { const v = parseFloat(amb.value); this.game.audio.setAmbientVolume ? this.game.audio.setAmbientVolume(v) : null; this.game.settings.ambientVolume = v; this.game.saveSettings(); this.el.setAmbientVal.textContent = Math.round(v * 100) + '%'; });
    const auto = this.el.setAutoQ;
    if (auto) auto.addEventListener('click', () => {
      this.game.settings.autoQuality = !this.game.settings.autoQuality;
      this.game.slowSeconds = 0;
      this.game.saveSettings();
      this.game.ui.renderSettings();
    });
  }

  buildTabs() {
    const cats = ['MOVEMENT', 'COMBAT', 'SURVIVAL', 'SPECIAL', 'SQUAD'];
    this.el.upgradeTabs.innerHTML = cats.map(c => `<button class="utab ${c === this.activeTab ? 'active' : ''}" data-cat="${c}">${c}</button>`).join('');
    this.el.upgradeTabs.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { this.activeTab = b.dataset.cat; this.buildTabs(); this.renderUpgrades(); this.game.audio.click(); }));
  }

  setOnline(room, isHost, count) {
    this.netRoomCode = room;
    this.netIsHost = !!isHost;
    this.netCount = count;
    if (this.el.netRoom && !this.el.netRoom.value) this.el.netRoom.value = room;
    this.renderNetStatus();
    if (location.protocol === 'file:') this.refreshShare();
  }

  // The desktop build keeps its server on this computer until the player asks
  // for network sharing. The browser build is shared already.
  renderNetStatus() {
    if (!this.el.netStatus) return;
    const btn = this.el.btnShare;
    const h = this.shareHealth;
    const sharing = !!(h && h.sharing);
    const desktop = location.protocol === 'file:';
    if (btn) {
      btn.classList.toggle('hidden', !desktop);
      btn.classList.toggle('on', sharing);
      btn.textContent = sharing ? 'LAN SHARING ON' : 'SHARE ON LAN';
    }
    const online = this.el.btnOnline;
    if (online) {
      online.classList.toggle('hidden', !desktop || !window.deadcity);
      online.classList.toggle('on', !!this.internetUrl);
      online.textContent = this.internetUrl ? 'INTERNET LINK ON' : 'PLAY OVER INTERNET';
    }
    const room = this.netRoomCode;
    if (!room) return;
    const line = `ROOM <b>${room}</b> · ${this.netCount} survivor${this.netCount === 1 ? '' : 's'} · ${this.netIsHost ? 'you host' : 'host is a friend'}`;
    if (location.protocol !== 'file:') {
      this.el.netStatus.innerHTML = `${line}<br><span class="online-link">${location.origin}${location.pathname}?room=${room}</span>`;
      return;
    }
    if (this.internetUrl) {
      this.el.netStatus.innerHTML = `${line}<br><span class="online-link">Internet link: ${this.internetUrl}/?room=${room}</span>`;
      return;
    }
    const ip = sharing && h.lan && h.lan[0];
    const hint = !h
      ? 'Co-op server is not running'
      : ip
        ? `LAN link: http://${ip}:${h.port}/?room=${room}`
        : 'This computer only. Press SHARE ON LAN or PLAY OVER INTERNET to add friends.';
    this.el.netStatus.innerHTML = `${line}<br><span class="online-link">${hint}</span>`;
  }

  async refreshShare() {
    if (location.protocol !== 'file:') return null;
    try {
      const r = await fetch('http://127.0.0.1:3000/health');
      this.shareHealth = await r.json();
    } catch (e) {
      this.shareHealth = null;
    }
    this.renderNetStatus();
    return this.shareHealth;
  }

  renderUpgrades() {
    const game = this.game;
    this.el.upPoints.textContent = game.points;
    this.pointsCache = game.points;
    const list = UPGRADES.filter(u => u.cat === this.activeTab);
    this.el.upgradeGrid.innerHTML = list.map(u => {
      const lv = game.levels[u.id] || 0;
      const maxed = lv >= u.max;
      const cost = maxed ? 0 : u.cost[Math.min(lv, u.cost.length - 1)];
      const can = !maxed && game.points >= cost;
      const pips = Array.from({ length: u.max }, (_, i) => `<span class="pip ${i < lv ? 'on' : ''}"></span>`).join('');
      return `<div class="up-card ${maxed ? 'maxed' : ''}">
        <span class="up-icon">${u.icon}</span>
        <div class="up-name">${u.name}</div>
        <div class="up-desc">${u.desc}</div>
        <div class="up-pips">${pips}</div>
        <div class="up-buy"><span>RANK ${lv}/${u.max}</span><button data-id="${u.id}" ${can ? '' : 'disabled'}>${maxed ? 'MAXED' : 'BUY · ' + cost + ' PT'}</button></div>
      </div>`;
    }).join('');
    this.el.upgradeGrid.querySelectorAll('button[data-id]').forEach(b => b.addEventListener('click', () => this.game.buyUpgrade(b.dataset.id)));
  }

  renderArmory() {
    const game = this.game;
    this.el.armoryGrid.innerHTML = WEAPONS.map((w, i) => {
      const unlocked = game.weapons.isUnlocked(i);
      const active = game.weapons.current === i;
      return `<div class="arm-card ${unlocked ? '' : 'locked'} ${active ? 'active' : ''}">
        <div class="arm-kills">${w.unlock === 0 ? 'STARTING WEAPON' : 'UNLOCK · ' + w.unlock + ' KILLS'}</div>
        ${gunSvg(w.id)}
        <h4>${w.name}</h4>
        <div class="arm-stats">
          <span>DMG <b>${w.damage}${w.pellets > 1 ? '×' + w.pellets : ''}</b></span>
          <span>MAG <b>${w.mag}</b></span>
          <span>RPM <b>${w.rpm}</b></span>
          <span>RELOAD <b>${w.reload.toFixed(1)}s</b></span>
        </div>
        <button data-i="${i}" ${unlocked ? '' : 'disabled'}>${active ? 'EQUIPPED' : unlocked ? 'EQUIP' : 'LOCKED'}</button>
      </div>`;
    }).join('');
    this.el.armoryGrid.querySelectorAll('button[data-i]').forEach(b => b.addEventListener('click', () => {
      const i = Number(b.dataset.i);
      if (this.game.weapons.equip(i)) {
        this.renderArmory();
        this.game.closeArmory();
      }
    }));
  }

  refreshWeaponSlots() {
    const w = this.game.weapons;
    this.el.weaponSlots.innerHTML = WEAPONS.map((weapon, i) => `<div class="wslot ${w.isUnlocked(i) ? 'unlocked' : ''} ${w.current === i ? 'active' : ''}">${i + 1}</div>`).join('');
    this.el.weaponSlots.querySelectorAll('.wslot').forEach((el, i) => el.addEventListener('click', () => w.equip(i)));
  }

  setProgress(kills, points, force = false) {
    this.el.killCount.textContent = kills;
    this.el.skillPoints.textContent = points;
    if (this.pointsCache !== points && !this.el.upgradeScreen.classList.contains('hidden')) this.renderUpgrades();
    this.pointsCache = points;
    const next = this.game.weapons.nextLocked();
    if (!next) {
      this.el.unlockLabel.textContent = 'ARSENAL COMPLETE';
      this.el.unlockProgress.textContent = 'ALL WEAPONS';
      this.el.unlockBar.style.width = '100%';
    } else {
      this.el.unlockLabel.textContent = 'NEXT · ' + next.w.short;
      this.el.unlockProgress.textContent = `${kills} / ${next.w.unlock}`;
      const start = next.prev ? next.prev.unlock : 0;
      const frac = clamp((kills - start) / Math.max(1, next.w.unlock - start), 0, 1);
      this.el.unlockBar.style.width = (frac * 100) + '%';
    }
  }

  setHealth(h, max) {
    this.el.healthFill.style.width = clamp(h / max, 0, 1) * 100 + '%';
    this.el.healthText.textContent = Math.ceil(h);
  }
  setStamina(s, max) { this.el.staminaFill.style.width = clamp(s / max, 0, 1) * 100 + '%'; }
  setLowHealth(on) { this.el.lowHealth.style.display = on ? 'block' : 'none'; }
  setFps(fps, zombies) {
    if (!this.el.fpsCounter) return;
    this.el.fpsCounter.textContent = `${Math.round(fps)} FPS · ${zombies} DEAD`;
    this.el.fpsCounter.classList.toggle('slow', fps < 42);
  }
  setAim(on) { this.el.crosshair.classList.toggle('aim', on); }
  damageFlash() {
    this.el.damageVignette.style.opacity = '.9';
    clearTimeout(this._dmgT);
    this._dmgT = setTimeout(() => { this.el.damageVignette.style.opacity = '0'; }, 130);
  }
  hitMarker(head) {
    const el = this.el.hitMarker;
    el.style.borderColor = head ? '#ffb05d' : '#ffffff';
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    clearTimeout(this._hmT);
    this._hmT = setTimeout(() => el.classList.remove('show'), 230);
  }

  setAbilities(stats, cooldowns, unlocked) {
    this.el.abilityBar.querySelectorAll('.ability').forEach(el => {
      const key = el.dataset.ability;
      let ok = key === 'melee' ? true : !!unlocked[key];
      el.classList.toggle('locked', !ok);
      const cd = cooldowns[key] || 0;
      const max = key === 'dodge' ? stats.dodgeCooldown : key === 'rage' ? stats.rageCooldown : key === 'shock' ? stats.shockCooldown : key === 'heal' ? stats.healCooldown : .55;
      el.classList.toggle('cooling', cd > 0.05);
      el.style.setProperty('--cool', cd > 0 ? Math.min(100, cd / max * 100) + '%' : '0%');
      el.classList.toggle('active', cd <= 0 && ok && key !== 'melee');
    });
  }

  updateWeapon(force = false) {
    const game = this.game, w = game.weapons.weapon, s = game.weapons.state;
    if (force || this.weaponIdx !== game.weapons.current) {
      this.weaponIdx = game.weapons.current;
      this.el.weaponName.textContent = w.name;
      this.el.weaponClass.textContent = w.cls;
      this.el.weaponSlots.querySelectorAll('.wslot').forEach((el, i) => el.classList.toggle('active', i === game.weapons.current));
      this.renderArmory();
    }
    this.el.ammoMag.textContent = s.mag;
    const reserve = game.weapons.reserveInf ? '∞' : Math.floor(s.reserve);
    this.el.ammoReserve.textContent = reserve;
    this.el.ammoReserveBig.textContent = reserve;
    const reloading = s.reloading > 0;
    this.el.reloadBarWrap.style.opacity = reloading ? '1' : '0';
    this.el.reloadBar.style.width = reloading ? (game.weapons.reloadProgress() * 100) + '%' : '0';
    this.el.reloadHint.textContent = reloading ? 'RELOADING' : (s.mag === 0 ? (game.weapons.reserveInf || s.reserve > 0 ? 'PRESS R TO RELOAD' : 'OUT OF AMMO') : (game.player.aimT > .5 ? 'ADS' : ''));
  }

  setBoss(z) {
    if (!z || z.dead) { this.hideBoss(); return; }
    this.el.bossBar.classList.remove('hidden');
    this.el.bossName.textContent = z.cfg.name;
    this.el.bossFill.style.width = clamp(z.hp / z.maxHp, 0, 1) * 100 + '%';
  }
  showBoss(z) { this.setBoss(z); }
  hideBoss() { this.el.bossBar.classList.add('hidden'); }

  notify(title, sub = '', type = '') {
    const d = document.createElement('div');
    d.className = 'note ' + type;
    d.innerHTML = `${title}${sub ? `<small>${sub}</small>` : ''}`;
    this.el.notifications.appendChild(d);
    while (this.el.notifications.children.length > 4) this.el.notifications.firstChild.remove();
    setTimeout(() => { d.style.transition = 'opacity .4s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 420); }, 4200);
  }

  showInteract(text) {
    if (!text) { this.el.interactPrompt.classList.add('hidden'); return; }
    this.el.interactPrompt.classList.remove('hidden');
    this.el.interactText.textContent = text;
  }

  damageNumber(pos, amount, head) {
    if (!pos) return;
    const v = this.tmpV.copy(pos).project(this.game.camera);
    if (v.z > 1) return;
    const x = (v.x * .5 + .5) * window.innerWidth;
    const y = (-v.y * .5 + .5) * window.innerHeight;
    const d = document.createElement('div');
    d.className = 'dmg ' + (head ? 'crit' : '');
    d.textContent = head ? Math.round(amount) + '!' : Math.round(amount);
    d.style.left = x + 'px'; d.style.top = y + 'px';
    this.el.damageNumbers.appendChild(d);
    setTimeout(() => d.remove(), 760);
  }

  updateMission(m, progress, timer = 0, duration = 0) {
    if (!m) {
      this.el.missionName.textContent = 'SURVIVE';
      this.el.missionDesc.textContent = 'All missions complete. The dead keep coming.';
      this.el.missionBar.style.width = '100%';
      return;
    }
    this.el.missionName.textContent = m.name;
    let frac = 0, extra = '';
    if (m.type === 'kill') { frac = progress / m.target; extra = ` (${Math.min(progress, m.target)}/${m.target})`; }
    else if (m.type === 'survive') { frac = timer / m.duration; extra = ` — HOLD ${formatTime(m.duration - timer)}`; }
    else if (m.type === 'boss') { frac = progress; extra = ''; }
    else { frac = 0; }
    this.el.missionDesc.textContent = m.desc + extra;
    this.el.missionBar.style.width = clamp(frac, 0, 1) * 100 + '%';
  }

  showMarker(loc, label) {
    this.markerPos = loc ? { x: loc.x, z: loc.z } : null;
    this.markerLabel = label || 'OBJECTIVE';
    if (!loc) this.el.marker.classList.add('hidden');
  }

  update(dt) {
    this.updateWeapon(false);
    this.minimapTimer -= dt;
    if (this.minimapTimer <= 0) { this.minimapTimer = .1; this.drawMinimap(); }
    this.markerTimer -= dt;
    if (this.markerTimer <= 0) { this.markerTimer = .06; this.drawMarker(); }
    const yaw = this.game.player.camYaw;
    const dirs = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'];
    let idx = Math.round(((yaw / Math.PI) * 180 + 180) / 45) % 8;
    if (idx < 0) idx += 8;
    this.el.compass.textContent = dirs[idx];
    this.setProgress(this.game.kills, this.game.points);
    this.el.upPoints.textContent = this.game.points;
  }

  drawMarker() {
    if (!this.markerPos) { this.el.marker.classList.add('hidden'); return; }
    const p = this.markerPos;
    const pos = new THREE.Vector3(p.x, 3.2, p.z);
    const cam = this.game.camera;
    const toCam = pos.clone().sub(cam.position);
    const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
    if (toCam.dot(fwd) < 0) { this.el.marker.classList.add('hidden'); return; }
    const v = pos.project(cam);
    if (v.z > 1) { this.el.marker.classList.add('hidden'); return; }
    const x = clamp((v.x * .5 + .5) * window.innerWidth, 80, window.innerWidth - 80);
    const y = clamp((-v.y * .5 + .5) * window.innerHeight, 80, window.innerHeight - 120);
    this.el.marker.classList.remove('hidden');
    this.el.marker.style.left = x + 'px'; this.el.marker.style.top = y + 'px';
    const d = Math.round(this.game.player.pos.distanceTo(pos));
    this.el.markerText.textContent = `${this.markerLabel.toUpperCase()} · ${d}M`;
  }

  drawMinimap() {
    const c = this.el.minimap, g = c.getContext('2d');
    const W = c.width, H = c.height, cx = W / 2, cy = H / 2;
    const scale = .82;
    const p = this.game.player.pos;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#061012'; g.fillRect(0, 0, W, H);
    g.save();
    g.beginPath(); g.arc(cx, cy, W / 2 - 3, 0, Math.PI * 2); g.clip();
    // grid / scan lines
    g.strokeStyle = 'rgba(105,224,207,.07)'; g.lineWidth = 1;
    for (let i = -4; i <= 4; i++) {
      g.beginPath(); g.moveTo(cx + i * 24, 0); g.lineTo(cx + i * 24, H); g.stroke();
      g.beginPath(); g.moveTo(0, cy + i * 24); g.lineTo(W, cy + i * 24); g.stroke();
    }
    // roads
    g.strokeStyle = 'rgba(143,167,163,.30)'; g.lineWidth = 7;
    for (const line of [-330, -220, -110, 0, 110, 220, 330]) {
      const sx = cx + (line - p.x) * scale;
      g.beginPath(); g.moveTo(sx, 0); g.lineTo(sx, H); g.stroke();
      const sy = cy + (line - p.z) * scale;
      g.beginPath(); g.moveTo(0, sy); g.lineTo(W, sy); g.stroke();
    }
    // buildings
    g.fillStyle = 'rgba(127,157,152,.42)';
    for (const b of this.game.world.mapBuildings) {
      const x = cx + (b.x - p.x) * scale - b.w * scale / 2;
      const y = cy + (b.z - p.z) * scale - b.d * scale / 2;
      const w = b.w * scale, h = b.d * scale;
      if (x > W + w || x + w < 0 || y > H + h || y + h < 0) continue;
      g.fillRect(x, y, w, h);
    }
    // loot
    for (const l of this.game.world.loot) {
      if (l.taken) continue;
      const x = cx + (l.x - p.x) * scale, y = cy + (l.z - p.z) * scale;
      if (Math.hypot(x - cx, y - cy) > W / 2 - 5) continue;
      g.fillStyle = l.type === 'health' ? '#ff7a7a' : '#6ff0c8';
      g.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    // zombies: one path holds the whole horde, so a big crowd stays cheap
    g.fillStyle = '#ff5a5a';
    g.beginPath();
    for (const z of this.game.zombies.list) {
      if (z.dead || z.isBoss) continue;
      const x = cx + (z.pos.x - p.x) * scale, y = cy + (z.pos.z - p.z) * scale;
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > (W / 2 - 6) * (W / 2 - 6)) continue;
      g.moveTo(x + 2.6, y);
      g.arc(x, y, 2.6, 0, Math.PI * 2);
    }
    g.fill();
    const boss = this.game.zombies.boss;
    if (boss && !boss.dead) {
      const x = cx + (boss.pos.x - p.x) * scale, y = cy + (boss.pos.z - p.z) * scale;
      g.save();
      g.shadowColor = '#ffad4d'; g.shadowBlur = 10;
      g.fillStyle = '#ffad4d';
      g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // squad bots
    for (const b of this.game.bots.list) {
      const x = cx + (b.pos.x - p.x) * scale, y = cy + (b.pos.z - p.z) * scale;
      if (Math.hypot(x - cx, y - cy) > W / 2 - 6) continue;
      g.save();
      g.shadowColor = '#69e0cf'; g.shadowBlur = 6;
      g.fillStyle = '#69e0cf';
      g.beginPath(); g.arc(x, y, 2.4, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    // objective
    if (this.markerPos) {
      let x = cx + (this.markerPos.x - p.x) * scale, y = cy + (this.markerPos.z - p.z) * scale;
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
      if (d > W / 2 - 14) { x = cx + dx / d * (W / 2 - 14); y = cy + dy / d * (H / 2 - 14); }
      g.save(); g.translate(x, y); g.rotate(Math.PI / 4);
      g.fillStyle = '#ff9d4d'; g.fillRect(-4, -4, 8, 8); g.restore();
    }
    // player arrow (larger, with glow)
    g.save(); g.translate(cx, cy); g.rotate(-this.game.player.yaw + Math.PI);
    g.shadowColor = '#69e0cf'; g.shadowBlur = 8;
    g.fillStyle = '#69e0cf';
    g.beginPath(); g.moveTo(0, -11); g.lineTo(7, 8); g.lineTo(0, 4); g.lineTo(-7, 8); g.closePath(); g.fill();
    g.shadowBlur = 0;
    g.restore();
    // north tick
    g.fillStyle = '#9fb3ae'; g.font = '10px monospace'; g.textAlign = 'center'; g.fillText('N', cx, 14);
    g.restore();
    // border ring (glowing)
    g.save();
    g.shadowColor = 'rgba(105,224,207,.6)'; g.shadowBlur = 8;
    g.strokeStyle = 'rgba(105,224,207,.55)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, W / 2 - 3, 0, Math.PI * 2); g.stroke();
    g.shadowBlur = 0;
    g.restore();
  }

  setStartStats(saveData) {
    if (saveData && saveData.kills > 0) {
      this.el.startStats.innerHTML = `SURVIVOR RECORD <b>${saveData.kills} KILLS</b> · <b>${saveData.points || 0} PT</b>`;
      this.el.btnStart.textContent = 'CONTINUE SURVIVAL';
    } else {
      this.el.startStats.innerHTML = 'NEW SURVIVOR · NO SAVE DATA';
      this.el.btnStart.textContent = 'ENTER THE CITY';
    }
  }

  showStart() { this.el.startScreen.classList.remove('hidden'); this.el.hud.classList.add('hidden'); }
  hideStart() { this.el.startScreen.classList.add('hidden'); this.el.hud.classList.remove('hidden'); }
  setLoading(frac, done, total) {
    const pct = Math.round(Math.max(0, Math.min(1, frac)) * 100);
    this.el.loadText.textContent = done != null
      ? `LOADING INFECTED · ${done} / ${total}`
      : `LOADING THE DEAD CITY · ${pct}%`;
  }
  hideLoading() { this.el.loading.classList.add('hidden'); }
  showPause() { this.el.pauseScreen.classList.remove('hidden'); this.renderPauseStats(); }
  hidePause() { this.el.pauseScreen.classList.add('hidden'); }
  showUpgrades() { this.el.upgradeScreen.classList.remove('hidden'); this.renderUpgrades(); this.el.upPoints.textContent = this.game.points; }
  hideUpgrades() { this.el.upgradeScreen.classList.add('hidden'); }
  showArmory() { this.el.weaponScreen.classList.remove('hidden'); this.renderArmory(); }
  hideArmory() { this.el.weaponScreen.classList.add('hidden'); }
  showSettings() { this.el.settingsScreen.classList.remove('hidden'); this.renderSettings(); }
  hideSettings() { this.el.settingsScreen.classList.add('hidden'); }
  showDeath(summary) { this.el.deathSummary.textContent = summary; this.el.deathScreen.classList.remove('hidden'); }
  hideDeath() { this.el.deathScreen.classList.add('hidden'); }

  renderSettings() {
    const g = this.game;
    const sens = this.el.setSens;
    if (sens) { sens.value = g.settings.sensitivity; this.el.setSensVal.textContent = Number(g.settings.sensitivity).toFixed(4); }
    if (this.el.setInvertY) this.el.setInvertY.textContent = g.settings.invertY ? 'ON' : 'OFF';
    document.querySelectorAll('[data-q]').forEach(b => { b.classList.toggle('active', b.dataset.q === g.settings.quality); });
    if (this.el.setAutoQ) this.el.setAutoQ.textContent = g.settings.autoQuality ? 'ON' : 'OFF';
    if (this.el.setMute) this.el.setMute.textContent = g.audio.muted ? 'MUTED' : 'SOUND ON';
    const vol = this.el.setVol;
    if (vol) { vol.value = g.settings.volume != null ? g.settings.volume : (g.audio.volume || 0.5); this.el.setVolVal.textContent = Math.round(parseFloat(vol.value) * 100) + '%'; }
    const amb = this.el.setAmbient;
    if (amb) { amb.value = g.settings.ambientVolume != null ? g.settings.ambientVolume : (g.audio.ambientVolume || 1); this.el.setAmbientVal.textContent = Math.round(parseFloat(amb.value) * 100) + '%'; }
  }

  renderPauseStats() {
    const g = this.game;
    this.el.pauseStats.innerHTML = `<span>KILLS <b>${g.kills}</b></span><span>POINTS <b>${g.points}</b></span><span>WEAPON <b>${g.weapons.weapon.short}</b></span><span>MISSION <b>${g.missions.index + 1}/${6}</b></span>`;
  }
}
