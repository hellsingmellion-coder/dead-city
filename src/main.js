import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { SAVE_KEY, WEAPONS, UPGRADES, SETTINGS, MISSIONS } from './config.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Weapons } from './weapons.js';
import { ZombieManager } from './zombies.js';
import { BotManager } from './bots.js';
import { ZombieAssets } from './zombieModels.js';
import { VinishSoldierAssets } from './vinishModel.js';
import { WeaponAssets } from './weaponModels.js';
import { Effects } from './effects.js';
import { AudioEngine } from './audio.js';
import { Missions } from './missions.js';
import { Coop } from './coop.js';
import { UI } from './ui.js';
import { GamepadInput } from './gamepad.js';
import { packSave, parseSave } from './save.js';
import { clamp } from './utils.js';
import { computeStats } from './config.js';

class Game {
  constructor() {
    const canvas = document.getElementById('game');
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 700);
    this.settings = { ...SETTINGS };
    this.loadSettings();
    this.input = { forward: false, back: false, left: false, right: false, sprint: false, aim: false };
    this.time = 0;
    this.state = 'menu';
    this.kills = 0;
    this.points = 0;
    this.levels = {};
    this.pointCounter = 0;
    this.saveTimer = 0;
    this.started = false;
    this.assetsReady = false;
    this.overlayReturn = 'playing';
    this.lastHudDistrict = 0;
    const params = new URLSearchParams(location.search);
    this.fresh = params.get('fresh') === '1';
    // A friend who opens an internet link gets the room code filled in.
    const roomParam = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const nameParam = (params.get('name') || '').slice(0, 14);
    if (this.fresh) { try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } }
    this.saveData = this.fresh ? null : this.loadSave();
    if (this.saveData) {
      this.kills = this.saveData.kills || 0;
      this.points = this.saveData.points || 0;
      this.levels = this.saveData.levels || {};
      this.pointCounter = this.saveData.pointCounter || 0;
    }

    this.world = new World(this.scene, this.renderer);
    this.effects = new Effects(this.scene, this.camera);
    this.audio = new AudioEngine();
    this.playerAssets = new VinishSoldierAssets();
    this.weaponAssets = new WeaponAssets();
    this.player = new Player(this);
    this.weapons = new Weapons(this);
    for (let i = 0; i < WEAPONS.length; i++) this.weapons.equipped[i] = this.weapons.isUnlocked(i);
    this.zombieAssets = new ZombieAssets();
    this.zombies = new ZombieManager(this);
    this.bots = new BotManager(this);
    this.missions = new Missions(this);
    this.ui = new UI(this);
    this.coop = new Coop(this);
    if (roomParam) {
      const roomEl = document.getElementById('netRoom');
      if (roomEl && !roomEl.value) roomEl.value = roomParam;
    }
    if (nameParam) {
      const nameEl = document.getElementById('netName');
      if (nameEl && nameEl.value === 'SURVIVOR') nameEl.value = nameParam;
    }
    this.ui.setProgress(this.kills, this.points);
    this.ui.updateMission(this.missions.mission, this.missions.progress, this.missions.timer, this.missions.mission?.duration);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.38, 0.55, 0.82);
    this.composer.addPass(this.bloom);
    this.ssao = new SSAOPass(this.scene, this.camera, window.innerWidth, window.innerHeight);
    this.ssao.kernelRadius = 5;
    this.ssao.minDistance = 0.005;
    this.ssao.maxDistance = 0.12;
    this.ssao.enabled = false;
    this.composer.addPass(this.ssao);
    this.composer.addPass(new OutputPass());

    this.clock = new THREE.Clock();
    this.gamepad = new GamepadInput();
    this.fps = 0;
    this.fpsFrames = 0;
    this.fpsTime = 0;
    this.slowSeconds = 0;
    this.bindInput();
    this.applyLoadedProgress();
    this.ui.setStartStats(this.saveData);
    window.addEventListener('resize', () => this.resize());
    window.__game = this;
    this.setupDebug();

    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);

    let zDone = 0, pDone = 0, wDone = 0;
    const TOTAL = 28;
    const reportLoad = () => this.ui.setLoading((zDone + pDone + wDone) / TOTAL, zDone + pDone + wDone, TOTAL);
    Promise.all([
      this.zombieAssets.preload((frac, done) => { zDone = done; reportLoad(); }),
      this.playerAssets.preload((frac, done) => { pDone = done; reportLoad(); }),
      this.weaponAssets.preload((frac, done) => { wDone = done; reportLoad(); })
    ]).then(([failed]) => {
      const playerLoaded = this.player.attachVisual(this.playerAssets);
      this.weapons.applyAssets(this.weaponAssets);
      this.bots.setAssets(this.playerAssets);
      this.assetsReady = true;
      this.ui.hideLoading();
      if (failed.length) this.ui.notify('SOME MODELS MISSING', `${failed.length} infected use fallback rigs`, 'warn');
      if (!playerLoaded) this.ui.notify('PLAYER MODEL MISSING', 'Using the fallback survivor', 'warn');
      const room = params.get('room');
      if (room) this.coop.join(room, params.get('name') || 'SURVIVOR').then((r) => { if (r.ok) this.startGame(); });
      else if (params.get('autostart') === '1') setTimeout(() => this.startGame(), 260);
    }).catch((err) => {
      console.error('[models] Asset preload failed', err);
      this.assetsReady = true;
      this.ui.hideLoading();
      if (params.get('autostart') === '1') setTimeout(() => this.startGame(), 260);
    });
  }

  loadSave() {
    try { return parseSave(localStorage.getItem(SAVE_KEY)); } catch (e) { return null; }
  }

  applyLoadedProgress() {
    if (!this.saveData) return;
    const s = this.saveData;
    if (Number.isFinite(s.health)) this.player.health = clamp(s.health, 1, this.player.stats.maxHealth);
    if (s.ammoStates) {
      s.ammoStates.forEach((st, i) => {
        if (!st || !this.weapons.states[i]) return;
        this.weapons.states[i].mag = clamp(st.mag || 0, 0, Math.ceil(WEAPONS[i].mag * this.player.stats.magMul));
        if (WEAPONS[i].reserve !== Infinity) this.weapons.states[i].reserve = Math.max(0, st.reserve || 0);
      });
    }
    if (Number.isFinite(s.weapon) && this.weapons.isUnlocked(s.weapon)) {
      this.weapons.equip(s.weapon, true);
    } else {
      this.weapons.models[this.weapons.current].visible = true;
    }
  }

  applySavedPosition() {
    if (!this.saveData || this._positionApplied) return;
    this._positionApplied = true;
    const s = this.saveData;
    if (Number.isFinite(s.x) && Number.isFinite(s.z) && !this.world.insideCollider(s.x, s.z, .5, 0, 1.8)) {
      const g = this.world.groundAt(s.x, s.z, Number.isFinite(s.y) ? s.y : 0);
      this.player.pos.set(s.x, g, s.z);
      if (Number.isFinite(s.yaw)) { this.player.yaw = s.yaw; this.player.camYaw = s.yaw; }
      this.player.snapCamera = true;
    }
  }

  async hostCoop() {
    const room = (document.getElementById('netRoom')?.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || Math.random().toString(36).slice(2, 7).toUpperCase();
    const name = document.getElementById('netName')?.value || 'SURVIVOR';
    const res = await this.coop.join(room, name);
    if (res.ok) this.startGame();
    return res;
  }

  async joinCoop(code) {
    const room = (code || document.getElementById('netRoom')?.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (room.length < 3) { this.ui.notify('ROOM CODE NEEDED', 'Ask your friend for the 4 letter code', 'warn'); return { ok: false }; }
    const name = document.getElementById('netName')?.value || 'SURVIVOR';
    const res = await this.coop.join(room, name);
    if (res.ok) this.startGame();
    return res;
  }

  // Turn the built-in co-op server to the local network, or back to this
  // computer only. The server listens on 127.0.0.1, so this call stays local.
  async shareLan() {
    if (location.protocol !== 'file:') {
      this.ui.notify('SHARED BY THIS PAGE', 'This address is already on the network', 'good');
      return;
    }
    const btn = document.getElementById('btnShare');
    if (btn) btn.disabled = true;
    try {
      const health = await (await fetch('http://127.0.0.1:3000/health')).json();
      const on = !health.sharing;
      const res = await (await fetch(`http://127.0.0.1:3000/${on ? 'share' : 'unshare'}`, { method: 'POST' })).json();
      this.ui.shareHealth = res;
      this.ui.renderNetStatus();
      if (on && !res.sharing) {
        this.ui.notify('NETWORK SHARING FAILED', 'No network address found on this computer', 'bad');
      } else if (on) {
        const ip = res.lan && res.lan[0];
        const link = ip ? `http://${ip}:${res.port}/?room=${this.coop.room || ''}` : '';
        this.ui.notify('LAN SHARING ON', ip ? 'Friends open ' + link : 'Friends on your network can join', 'good');
        if (link) { try { navigator.clipboard?.writeText(link); } catch (e) { /* clipboard is optional */ } }
      } else {
        this.ui.notify('LAN SHARING OFF', 'Only this computer can join', '');
      }
    } catch (e) {
      this.ui.notify('CO-OP SERVER OFFLINE', 'Restart the game to start it', 'bad');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // Share the room with friends on other networks: the desktop app opens a
  // free public link that serves this game and its co-op server.
  async playOnline() {
    const api = window.deadcity;
    if (!api || !api.internetStart) {
      this.ui.notify('DESKTOP APP ONLY', 'Install the game to make an internet link', 'warn');
      return;
    }
    if (!this.coop.room) {
      this.ui.notify('HOST A ROOM FIRST', 'Press HOST ROOM, then make the internet link', 'warn');
      return;
    }
    const btn = document.getElementById('btnOnline');
    if (btn) { btn.disabled = true; btn.textContent = 'STARTING LINK…'; }
    try {
      const state = await api.internetState();
      if (state && state.on) {
        await api.internetStop();
        this.ui.internetUrl = '';
        this.ui.notify('INTERNET LINK OFF', 'Friends outside your network cannot join', '');
      } else {
        this.ui.notify('MAKING THE LINK', 'First time downloads a helper. Wait about a minute.', 'warn');
        const res = await api.internetStart();
        if (res && res.ok) {
          this.ui.internetUrl = res.url;
          const link = `${res.url}/?room=${this.coop.room}`;
          this.ui.notify('INTERNET LINK READY', 'Send this link: ' + link, 'good');
          try { navigator.clipboard?.writeText(link); } catch (e) { /* clipboard is optional */ }
        } else {
          this.ui.notify('INTERNET LINK FAILED', (res && res.error) || 'Check your internet connection', 'bad');
        }
      }
    } catch (e) {
      this.ui.notify('INTERNET LINK FAILED', 'Check your internet connection', 'bad');
    } finally {
      if (btn) btn.disabled = false;
      this.ui.renderNetStatus();
    }
  }

  startGame() {
    if (!this.assetsReady || this.state === 'playing') return;
    this.applySavedPosition();
    this.state = 'playing';
    this.started = true;
    this.ui.hideStart();
    this.ui.hidePause(); this.ui.hideUpgrades(); this.ui.hideArmory(); this.ui.hideDeath(); this.ui.hideSettings();
    this.player.rig.group.visible = true;
    this.player.snapCamera = true;
    this.player.health = Math.max(this.player.health, this.player.stats.maxHealth * .55);
    this.player.invuln = Math.max(this.player.invuln, 3);
    this.zombies.start();
    this.bots.sync();
    this.ui.setProgress(this.kills, this.points);
    this.ui.updateMission(this.missions.mission, this.missions.progress, this.missions.timer, this.missions.mission?.duration);
    this.audio.ensure();
    this.audio.preload();
    this.applyAudioSettings();
    this.requestLock();
    this.clock.getDelta();
    this.ui.notify('SURVIVE THE NIGHT', 'Explore, loot, and keep moving', 'warn');
    this.save();
  }

  requestLock() {
    try {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* pointer lock is optional */ }
  }

  releaseLock() {
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ }
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.weapons.releaseTrigger();
    this.resetInput();
    this.releaseLock();
    this.ui.showPause();
    this.audio.click();
    this.save();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.hidePause();
    this.clock.getDelta();
    this.requestLock();
    this.audio.ensure();
  }

  openUpgrades() {
    if (this.state === 'dead' || this.state === 'menu') return;
    if (this.state === 'upgrades') return;
    this.overlayReturn = this.state === 'paused' ? 'paused' : 'playing';
    this.state = 'upgrades';
    this.weapons.releaseTrigger();
    this.resetInput();
    this.releaseLock();
    this.ui.hidePause();
    this.ui.showUpgrades();
    this.audio.click();
  }

  closeUpgrades() {
    if (this.state !== 'upgrades') return;
    this.ui.hideUpgrades();
    if (this.overlayReturn === 'paused') { this.state = 'paused'; this.ui.showPause(); }
    else { this.state = 'playing'; this.clock.getDelta(); this.requestLock(); }
  }

  openArmory() {
    if (this.state === 'dead' || this.state === 'menu') return;
    if (this.state === 'armory') return;
    this.overlayReturn = this.state === 'paused' ? 'paused' : 'playing';
    this.state = 'armory';
    this.weapons.releaseTrigger();
    this.resetInput();
    this.releaseLock();
    this.ui.hidePause();
    this.ui.showArmory();
    this.audio.click();
  }

  closeArmory() {
    if (this.state !== 'armory') return;
    this.ui.hideArmory();
    if (this.overlayReturn === 'paused') { this.state = 'paused'; this.ui.showPause(); }
    else { this.state = 'playing'; this.clock.getDelta(); this.requestLock(); }
  }

  openSettings() {
    if (this.state === 'dead' || this.state === 'menu') {
      // allow settings from menu too
    }
    if (this.state === 'settings') return;
    this.overlayReturn = (this.state === 'paused') ? 'paused' : (this.state === 'playing' ? 'playing' : 'menu');
    if (this.state === 'playing' || this.state === 'paused') {
      this.weapons.releaseTrigger();
      this.resetInput();
      this.releaseLock();
      this.ui.hidePause();
    }
    this.state = 'settings';
    this.ui.hideUpgrades(); this.ui.hideArmory();
    this.ui.showSettings();
    this.audio.click();
  }

  closeSettings() {
    if (this.state !== 'settings') return;
    this.ui.hideSettings();
    if (this.overlayReturn === 'paused') { this.state = 'paused'; this.ui.showPause(); }
    else if (this.overlayReturn === 'playing') { this.state = 'playing'; this.clock.getDelta(); this.requestLock(); }
    else { this.state = 'menu'; }
  }

  exitToMenu() {
    this.save();
    try { this.releaseLock(); } catch (e) {}
    this.state = 'menu';
    this.started = false;
    this.ui.hidePause(); this.ui.hideSettings(); this.ui.hideUpgrades(); this.ui.hideArmory(); this.ui.hideDeath();
    this.ui.showStart();
    this.ui.setStartStats(this.saveData || this.loadSave());
    this.audio.click();
  }

  quitGame() {
    this.save();
    try { this.releaseLock(); } catch (e) {}
    try { window.close(); } catch (e) {}
    setTimeout(() => { try { location.href = 'about:blank'; } catch (e) {} }, 120);
  }

  buyUpgrade(id) {
    const def = UPGRADES.find(u => u.id === id);
    if (!def) return;
    const lv = this.levels[id] || 0;
    if (lv >= def.max) return;
    const cost = def.cost[Math.min(lv, def.cost.length - 1)];
    if (this.points < cost) { this.audio.empty(); this.ui.notify('NOT ENOUGH POINTS', `Need ${cost} skill point${cost > 1 ? 's' : ''}`, 'warn'); return; }
    this.points -= cost;
    this.levels[id] = lv + 1;
    this.player.resetStats();
    this.bots.sync();
    this.audio.upgrade();
    const pips = '■'.repeat(lv + 1) + '□'.repeat(def.max - lv - 1);
    this.ui.notify(`${def.name} · RANK ${lv + 1}`, pips, 'good');
    this.ui.renderUpgrades();
    this.ui.updateWeapon(true);
    this.ui.setProgress(this.kills, this.points);
    this.save();
  }

  onKill(z) {
    this.kills++;
    this.pointCounter++;
    this.weapons.checkUnlocks();
    this.missions.onKill(z);
    if (this.pointCounter >= 2) {
      this.pointCounter -= 2;
      this.points++;
      this.ui.notify('+1 SKILL POINT', 'Open upgrades with TAB', 'good');
      this.audio.click();
    }
    const steal = this.player.stats.lifesteal;
    if (steal > 0 && !this.player.dead) this.player.health = Math.min(this.player.stats.maxHealth, this.player.health + steal);
    if (z.isBoss) this.ui.hideBoss();
    this.ui.setProgress(this.kills, this.points);
    if (this.kills % 10 === 0) this.save();
  }

  onPlayerDeath() {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.weapons.releaseTrigger();
    this.resetInput();
    this.releaseLock();
    this.save();
    setTimeout(() => {
      if (this.state === 'dead') this.ui.showDeath(`You survived ${Math.floor(this.time / 60)} minutes and killed ${this.kills} infected.`);
    }, 1200);
  }

  respawn() {
    this.ui.hideDeath();
    this.player.respawn();
    this.zombies.clearAggro();
    this.bots.sync();
    this.state = 'playing';
    this.clock.getDelta();
    this.requestLock();
    this.ui.notify('REDEPLOYED', 'Back on the street. Stay sharp.', 'warn');
    this.save();
  }

  newRun() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
    location.reload();
  }

  saveAndQuit() {
    this.save();
    try { location.reload(); } catch (e) { /* ignore */ }
  }

  saveSettings() {
    try { localStorage.setItem('deadcity.settings', JSON.stringify(this.settings)); } catch (e) { /* ignore */ }
  }

  loadSettings() {
    try {
      const raw = localStorage.getItem('deadcity.settings');
      if (!raw) return;
      const s = JSON.parse(raw);
      if (s && typeof s === 'object') {
        if (Number.isFinite(s.sensitivity)) this.settings.sensitivity = s.sensitivity;
        if (typeof s.invertY === 'boolean') this.settings.invertY = s.invertY;
        if (typeof s.quality === 'string') this.settings.quality = s.quality;
        if (typeof s.autoQuality === 'boolean') this.settings.autoQuality = s.autoQuality;
        if (Number.isFinite(s.volume)) this.settings.volume = s.volume;
      if (Number.isFinite(s.ambientVolume)) this.settings.ambientVolume = s.ambientVolume;
      if (typeof s.muted === 'boolean') this.settings.muted = s.muted;
      }
    } catch (e) { /* ignore */ }
    this.applyQuality();
  }

  applyQuality() {
    const q = this.settings.quality;
    const ratio = q === 'low' ? 1 : (q === 'medium' ? 1.5 : 2);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, ratio));
    if (this.ssao) this.ssao.enabled = (q === 'high');
    this.applyAudioSettings();
  }

  applyAudioSettings() {
    if (!this.audio) return;
    if (this.settings.volume != null) { this.audio.volume = this.settings.volume; if (!this.audio.muted) this.audio.setVolume(this.settings.volume); }
    if (this.settings.ambientVolume != null) { this.audio.ambientVolume = this.settings.ambientVolume; this.audio.setAmbientVolume(this.settings.ambientVolume); }
    if (typeof this.settings.muted === 'boolean') {
      this.audio.muted = this.settings.muted;
      if (this.audio.ctx) this.audio.master.gain.setTargetAtTime(this.audio.muted ? 0 : (this.audio.volume || 0.5), this.audio.ctx.currentTime, .05);
    }
  }

  save() {
    if (!this.player) return;
    const data = packSave(this);
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); this.saveData = data; } catch (e) { /* storage may be full */ }
  }

  // One-second frame average for the HUD and the quality guard.
  trackFps(dt) {
    this.fpsFrames++;
    this.fpsTime += dt;
    if (this.fpsTime < 1) return;
    this.fps = this.fpsFrames / this.fpsTime;
    this.fpsFrames = 0;
    this.fpsTime = 0;
    this.ui?.setFps(this.fps, this.zombies?.list ? this.zombies.list.reduce((n, z) => n + (z.dead ? 0 : 1), 0) : 0);
    this.autoQuality();
  }

  // Drop one quality step if the game stays slow. Never steps back up.
  autoQuality() {
    if (!this.settings.autoQuality || this.state !== 'playing') { this.slowSeconds = 0; return; }
    if (this.fps >= 42) { this.slowSeconds = 0; return; }
    this.slowSeconds++;
    if (this.slowSeconds < 4) return;
    this.slowSeconds = 0;
    const next = this.settings.quality === 'high' ? 'medium' : (this.settings.quality === 'medium' ? 'low' : null);
    if (!next) return;
    this.settings.quality = next;
    this.applyQuality();
    this.saveSettings();
    this.ui.renderSettings();
    this.ui.notify('QUALITY LOWERED', `Set to ${next.toUpperCase()} to keep the frame rate up`, 'warn');
  }

  autoSave(dt) {
    this.saveTimer += dt;
    if (this.saveTimer > 10) { this.saveTimer = 0; this.save(); }
  }

  resetInput() {
    for (const k of Object.keys(this.input)) this.input[k] = false;
  }

  bindInput() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (code === 'Tab' || code === 'Space') e.preventDefault();
      if (this.state === 'menu') {
        if (code === 'Enter') this.startGame();
        return;
      }
      if (this.state === 'upgrades') {
        if (code === 'Tab' || code === 'Escape') this.closeUpgrades();
        return;
      }
      if (this.state === 'armory') {
        if (code === 'KeyI' || code === 'Escape') this.closeArmory();
        return;
      }
      if (this.state === 'paused') {
        if (code === 'Escape') this.resume();
        if (code === 'Tab') this.openUpgrades();
        if (code === 'KeyI') this.openArmory();
        return;
      }
      if (this.state === 'dead') return;
      this.input.forward = code === 'KeyW' || code === 'ArrowUp' ? true : this.input.forward;
      this.input.back = code === 'KeyS' || code === 'ArrowDown' ? true : this.input.back;
      this.input.left = code === 'KeyA' || code === 'ArrowLeft' ? true : this.input.left;
      this.input.right = code === 'KeyD' || code === 'ArrowRight' ? true : this.input.right;
      if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = true;
      if (e.repeat) return;
      if (code === 'Escape') { this.pause(); return; }
      if (code === 'Tab') { this.openUpgrades(); return; }
      if (code === 'KeyI') { this.openArmory(); return; }
      if (code === 'Space') this.player.jump();
      if (code === 'KeyR') this.weapons.startReload();
      if (code === 'KeyF') this.player.melee();
      if (code === 'KeyV') this.player.dodge();
      if (code === 'KeyC' || code === 'ControlLeft') this.player.slide();
      if (code === 'KeyG') this.player.rage();
      if (code === 'KeyH') this.player.shock();
      if (code === 'KeyX') this.player.heal();
      if (code === 'KeyE') this.player.interact();
      if (code === 'KeyQ') { this.player.shoulder *= -1; }
      if (code === 'KeyM') this.audio.toggleMute();
      if (code.startsWith('Digit')) {
        const n = Number(code.slice(5));
        if (n >= 1 && n <= WEAPONS.length) this.weapons.equip(n - 1);
      }
    });
    window.addEventListener('keyup', (e) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') this.input.forward = false;
      if (code === 'KeyS' || code === 'ArrowDown') this.input.back = false;
      if (code === 'KeyA' || code === 'ArrowLeft') this.input.left = false;
      if (code === 'KeyD' || code === 'ArrowRight') this.input.right = false;
      if (code === 'ShiftLeft' || code === 'ShiftRight') this.input.sprint = false;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (this.state !== 'playing') return;
      if (document.pointerLockElement !== this.canvas) this.requestLock();
      if (e.button === 0) {
        this.audio.ensure();
        this.weapons.pullTrigger();
      }
      if (e.button === 2) this.input.aim = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.weapons.releaseTrigger();
      if (e.button === 2) this.input.aim = false;
    });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas) return;
      if (this.state !== 'playing') return;
      this.player.onMouseMove(e.movementX || 0, e.movementY || 0);
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('wheel', (e) => {
      if (this.state !== 'playing') return;
      e.preventDefault();
      this.weapons.cycle(e.deltaY > 0 ? 1 : -1);
    }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.canvas;
      if (!this.pointerLocked) this.input.aim = false;
    });
    window.addEventListener('blur', () => {
      if (this.state === 'playing') this.pause();
    });
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloom.setSize(w, h);
    if (this.ssao) this.ssao.setSize(w, h);
  }

  update(dt) {
    this.time += dt;
    if (this.state === 'playing') {
      this.player.update(dt);
      this.weapons.update(dt);
      this.zombies.update(dt);
      this.bots.update(dt);
      if (!this.coop.isClient) this.missions.update(dt);
      this.coop.update(dt);
      this.effects.update(dt);
      this.world.update(dt, this.player.pos);
      this.ui.update(dt);
      this.autoSave(dt);
      if (this.time - this.lastHudDistrict > 1) {
        this.lastHudDistrict = this.time;
        this.ui.el.locationName.textContent = this.getDistrict();
      }
    } else if (this.state === 'dead') {
      this.player.update(dt);
      this.weapons.update(dt);
      this.zombies.update(dt);
      this.coop.update(dt);
      this.effects.update(dt);
      this.world.update(dt, this.player.pos);
      this.ui.update(dt);
    } else {
      this.effects.update(dt);
      this.world.update(dt, this.player.pos);
      if (this.state === 'menu') {
        if (this.player.visualMixer) this.player.updateVisual(dt);
        this.camera.position.x += Math.sin(this.time * .1) * .001;
        this.camera.lookAt(this.player.pos.x, this.player.pos.y + 1.6, this.player.pos.z);
      }
    }
  }

  getDistrict() {
    const p = this.player.pos;
    const marks = [
      ['ST. MARY HOSPITAL', 165, -165, 65],
      ['9TH PRECINCT', 55, -275, 55],
      ['GREYSTONE MALL', 275, 165, 65],
      ['GREENWOOD PARK', -275, 275, 70],
      ['UNDERPASS 25', -190, 0, 55]
    ];
    for (const [name, x, z, r] of marks) if (Math.hypot(p.x - x, p.z - z) < r) return name;
    const d = Math.hypot(p.x, p.z);
    if (d < 145) return 'DOWNTOWN · GREYSTONE';
    if (d < 300) return 'MIDTOWN';
    return 'OUTER RESIDENTIAL';
  }

  loop() {
    requestAnimationFrame(this.loop);
    let dt = this.clock.getDelta();
    if (!Number.isFinite(dt)) dt = .016;
    dt = Math.min(dt, .05);
    if (this.assetsReady) this.gamepad.poll(this, dt);
    this.update(dt);
    this.trackFps(dt);
    this.composer.render();
  }

  setupDebug() {
    const g = this;
    window.__test = {
      start: () => g.startGame(),
      state: () => ({
        state: g.state,
        x: +g.player.pos.x.toFixed(2), y: +g.player.pos.y.toFixed(2), z: +g.player.pos.z.toFixed(2),
        hp: +g.player.health.toFixed(1), stamina: +g.player.stamina.toFixed(1),
        kills: g.kills, points: g.points, weapon: g.weapons.weapon.id,
        mag: g.weapons.state.mag, reserve: g.weapons.state.reserve,
        zombies: g.zombies.list.filter(z => !z.dead).length,
        unlocked: WEAPONS.filter((w, i) => g.weapons.isUnlocked(i)).map(w => w.id),
        mission: g.missions.mission?.id || 'done', missionProgress: g.missions.progress,
        loadedWeapon: g.weapons.current
      }),
      look: (dx, dy) => g.player.onMouseMove(dx, dy),
      key: (code, down = true) => {
        window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
      },
      teleport: (x, z, yaw = 0) => {
        g.player.pos.set(x, g.world.groundAt(x, z, 10), z);
        g.player.camYaw = g.player.yaw = yaw;
        g.player.snapCamera = true;
        g.player.updateCamera(.016, true);
      },
      spawnAt: (type, dx = 0, dz = 6) => {
        const z = g.zombies.add(type, g.player.pos.x + dx, g.player.pos.z + dz);
        if (z) z.pos.y = g.world.groundAt(z.pos.x, z.pos.z, 0);
        return z ? { hp: z.hp, x: z.pos.x, z: z.pos.z } : null;
      },
      shoot: (n = 1) => {
        for (let i = 0; i < n; i++) {
          g.weapons.state.cooldown = 0;
          g.weapons.state.mag = Math.max(g.weapons.state.mag, 1);
          g.weapons.tryFire();
        }
        return window.__test.state();
      },
      setKills: (n) => {
        g.kills = n; g.weapons.checkUnlocks(); g.ui.setProgress(n, g.points);
        return window.__test.state();
      },
      aimAt: (x, y, z) => {
        const dx = x - g.player.pos.x, dz = z - g.player.pos.z;
        let yaw = Math.atan2(dx, dz), pitch = Math.atan2(1.5 - y, Math.hypot(dx, dz));
        g.player.snapCamera = true;
        for (let i = 0; i < 5; i++) {
          g.player.camYaw = yaw; g.player.camPitch = clamp(pitch, -.65, .95);
          g.player.yaw = yaw; g.player.updateCamera(.016, true);
          const cam = g.camera.position;
          yaw = Math.atan2(x - cam.x, z - cam.z);
          const hd = Math.hypot(x - cam.x, z - cam.z);
          pitch = Math.atan2(cam.y - y, hd);
        }
        g.player.camYaw = yaw; g.player.camPitch = clamp(pitch, -.65, .95);
        g.player.yaw = yaw; g.player.snapCamera = true; g.player.updateCamera(.016, true);
        return { pitch: +g.player.camPitch.toFixed(3), dir: g.camera.getWorldDirection(new THREE.Vector3()).toArray().map(v => +v.toFixed(3)) };
      },
      killAll: () => {
        for (const z of g.zombies.list) {
          if (!z.dead) { z.hp = 0; z.die(false); }
        }
        return g.kills;
      }
    };
  }
}

const game = new Game();
export default game;
