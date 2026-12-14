// Gun sounds come from the CC0 military pack (see public/audio/README.txt).
// If a file is missing, the engine synthesizes that sound instead.
const SAMPLE_BASE = `${import.meta.env.BASE_URL}audio/`;
const SAMPLE_FILES = {
  pistol: 'pistols/pi_hand/pi_hand_single_near_01.wav',
  shotgun: 'shotguns/sg/sg_single_near_01.wav',
  smg: 'machine_guns/mg/mg_single_near_06.wav',
  rifle: 'assault_rifles/ar/ar_single_near_01.wav',
  sniper: 'sniper_rifles/sr/sr_single_near_03.wav',
  advrifle: 'assault_rifles/ar/ar_single_near_02.wav',
  lmg: 'machine_guns/mg/mg_single_near_07.wav',
  reload_pistol: 'pistols/pi_hand/pi_hand_reload_near_04.wav',
  reload_shotgun: 'shotguns/sg/sg_reload_near_02.wav',
  reload_smg: 'machine_guns/mg/mg_reload_near_02.wav',
  reload_rifle: 'assault_rifles/ar/ar_reload_near_02.wav',
  reload_advrifle: 'assault_rifles/ar/ar_reload_near_03.wav',
  reload_sniper: 'sniper_rifles/sr/sr_reload_near_01.wav',
  reload_lmg: 'machine_guns/mg/mg_reload_near_01.wav',
  empty: 'pistols/pi_rev/pi_rev_empty_near_01.wav',
  impact: 'impacts/fx_imp/fx_imp_single_near_02.wav',
  explosion: 'explosions/fx_exp/fx_exp_single_near_01.wav'
};

// How much of each shot file to play. The pack clips hold several shots, so a
// short cut keeps one shot per trigger pull. Volume trims the pack level.
// cut = seconds played; vol = buffer gain, set from the measured peak of each
// file so the seven weapons sound about equally loud.
const SHOT_CUT = {
  pistol: { cut: .35, vol: 1.0 },
  shotgun: { cut: .55, vol: .8 },
  smg: { cut: .09, vol: .6 },
  rifle: { cut: .3, vol: 1.0 },
  sniper: { cut: 1.0, vol: .85 },
  advrifle: { cut: .25, vol: .8 },
  lmg: { cut: .08, vol: 1.2 }
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ready = false;
    this.muted = false;
    this.volume = 0.5;
    this.ambientVolume = 1.0;
    this.noise = null;
    this.ambient = null;
    this.samples = null;
    this.preloadStarted = false;
    this.lastWeapon = 'pistol';
  }

  async preload() {
    if (!this.ensure() || this.preloadStarted) return;
    this.preloadStarted = true;
    this.samples = {};
    const entries = Object.entries(SAMPLE_FILES);
    let ok = 0;
    await Promise.all(entries.map(async ([key, file]) => {
      try {
        const res = await fetch(SAMPLE_BASE + file);
        if (!res.ok) return;
        const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
        this.samples[key] = buf;
        ok++;
      } catch (e) { /* keep the synthesized fallback */ }
    }));
    this.sampleCount = ok;
    console.info(`[audio] ${ok}/${entries.length} pack sounds loaded from ${SAMPLE_BASE}`);
  }

  playSample(key, volume = 1, rate = 1, maxDur = 0) {
    const buf = this.samples && this.samples[key];
    if (!buf || !this.ready) return false;
    const t = this.ctx.currentTime;
    const full = buf.duration / rate;
    const dur = maxDur > 0 ? Math.min(full, maxDur) : full;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    if (dur < full) {
      g.gain.setValueAtTime(volume, t + Math.max(.01, dur - .05));
      g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    }
    src.connect(g); g.connect(this.master);
    src.start(t, 0, dur);
    return true;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 22; comp.ratio.value = 8; comp.attack.value = .003; comp.release.value = .22;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      this.ready = true;
      this.startAmbient();
      return true;
    } catch (e) { console.warn('Audio unavailable', e); return false; }
  }

  toggleMute() {
    if (!this.ctx) { this.muted = !this.muted; return; }
    this.muted = !this.muted;
    this.master.gain.setTargetAtTime(this.muted ? 0 : (this.volume || 0.5), this.ctx.currentTime, .05);
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (!this.ctx) return;
    if (this.muted) return;
    this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, .05);
  }

  setAmbientVolume(v) {
    this.ambientVolume = Math.max(0, Math.min(1, v));
    if (!this.ctx || !this.ambient) return;
    const gain = 0.16 * this.ambientVolume;
    this.ambient.g.gain.setTargetAtTime(gain, this.ctx.currentTime, .05);
  }

  noiseSource(dur, rate = 1) {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate; s.loop = false;
    s.start(0, Math.random() * 1.5, dur);
    return s;
  }

  tone(freq, dur, type = 'sine', gain = .2, slideTo = null, delay = 0) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + .006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + .03);
  }

  burst(dur = .12, gain = .4, lowpass = 3000, rate = 1, delay = 0) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise; src.playbackRate.value = rate;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(lowpass, t); f.frequency.exponentialRampToValueAtTime(Math.max(120, lowpass * .25), t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 1.5, dur); src.stop(t + dur + .02);
  }

  shot(type) {
    if (!this.ready) return;
    this.lastWeapon = type;
    const pack = SHOT_CUT[type] && this.samples && this.samples[type];
    if (pack) {
      this.playSample(type, pack.vol, .94 + Math.random() * .12, pack.cut);
      return;
    }
    switch (type) {
      case 'shotgun':
        this.burst(.32, .75, 2600, .7);
        this.tone(85, .26, 'sine', .55, 34);
        this.burst(.5, .2, 700, .4, .02);
        break;
      case 'sniper':
        this.burst(.45, .7, 4200, .65);
        this.tone(120, .35, 'sawtooth', .22, 35);
        this.burst(.8, .12, 350, .35, .03);
        break;
      case 'smg':
        this.burst(.07, .32, 3600, 1.35);
        this.tone(190, .05, 'square', .12, 80);
        break;
      case 'rifle':
        this.burst(.14, .5, 3200, 1.1);
        this.tone(135, .09, 'square', .16, 55);
        break;
      case 'advrifle':
        this.burst(.12, .45, 3900, 1.25);
        this.tone(155, .08, 'sawtooth', .14, 60);
        break;
      case 'lmg':
        this.burst(.1, .48, 2800, .95);
        this.tone(105, .09, 'square', .17, 48);
        break;
      case 'rocket':
        this.burst(.5, .6, 1400, .5); this.tone(60, .7, 'sawtooth', .4, 28);
        break;
      default:
        this.burst(.13, .5, 3600, 1.2);
        this.tone(160, .09, 'square', .18, 54);
        this.burst(.3, .1, 500, .5, .02);
    }
  }

  reload(stage = 0, weaponId = this.lastWeapon) {
    if (!this.ready) return;
    if (stage === 0) {
      const key = 'reload_' + (weaponId || 'rifle');
      if (this.playSample(key, .55, 1, 1.3)) return;
    }
    if (stage === 0) { this.burst(.045, .13, 2400, 1.6); this.tone(620, .03, 'square', .04); }
    else if (stage === 1) { this.tone(300, .04, 'square', .06); this.burst(.05, .15, 1600, 1.4); }
    else { this.tone(900, .035, 'square', .045); this.burst(.06, .18, 1800, 1.2); }
  }

  empty() {
    if (this.playSample('empty', .5, 1, .3)) return;
    this.tone(1150, .035, 'square', .1, 800);
  }

  // Bullet hitting a wall or the ground.
  impact() {
    if (this.playSample('impact', .35, .95 + Math.random() * .2, .35)) return;
    this.burst(.05, .05, 2000, 1.4);
  }

  hit(head = false) {
    if (!this.ready) return;
    this.tone(head ? 2100 : 1500, .035, 'sine', .08, head ? 1300 : 1000);
    this.burst(.04, .12, 5000, 1.8);
  }

  kill() {
    this.tone(160, .18, 'sawtooth', .1, 60);
    this.burst(.15, .2, 900, .7);
  }

  hurt() {
    if (!this.ready) return;
    this.tone(90, .22, 'sawtooth', .25, 44);
    this.burst(.12, .25, 700, .6);
  }

  zombie(kind = 0, distant = 0) {
    if (!this.ready) return;
    const base = kind === 6 ? 52 : 95 + Math.random() * 70;
    const dur = .32 + Math.random() * .4;
    this.tone(base, dur, 'sawtooth', .055 * (1 - distant * .5), base * .55);
    this.burst(dur * .7, .04 * (1 - distant * .6), 900, .5);
  }

  attack() { this.burst(.18, .18, 1400, .8); this.tone(150, .2, 'sawtooth', .1, 60); }

  explosion() {
    if (!this.ready) return;
    if (this.playSample('explosion', .9, .95, 2.2)) return;
    this.burst(1.1, .9, 1800, .35); this.tone(55, .9, 'sine', .55, 22);
    this.burst(.4, .35, 600, .45);
  }

  pickup() { this.tone(660, .1, 'sine', .1); this.tone(990, .16, 'sine', .1, null, .08); }
  upgrade() { this.tone(440, .12, 'triangle', .1); this.tone(660, .12, 'triangle', .1, null, .08); this.tone(880, .2, 'triangle', .1, null, .16); }
  unlock() { this.tone(320, .18, 'triangle', .13); this.tone(480, .18, 'triangle', .12, null, .1); this.tone(720, .3, 'triangle', .14, null, .2); }
  click() { this.tone(820, .03, 'square', .04); }
  footstep(run = false) { this.burst(run ? .055 : .04, run ? .08 : .05, run ? 900 : 650, run ? .9 : .7); }
  levelUp() { this.tone(320, .2, 'triangle', .1); this.tone(640, .3, 'triangle', .09, null, .12); }
  roar() {
    if (!this.ready) return;
    this.tone(48, 1.1, 'sawtooth', .4, 28); this.burst(.9, .3, 500, .4);
    this.tone(72, .8, 'square', .15, 40);
  }

  startAmbient() {
    if (!this.ready || this.ambient) return;
    try {
      const len = this.ctx.sampleRate * 4;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = last * .985 + (Math.random() * 2 - 1) * .015; d[i] = last * 4; }
      const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
      const g = this.ctx.createGain(); g.gain.value = .16 * this.ambientVolume;
      src.connect(f); f.connect(g); g.connect(this.master); src.start();
      this.ambient = { src, g };
      // distant groans
      const loop = () => {
        if (!this.ctx) return;
        if (Math.random() < .55) this.zombie(Math.random() > .8 ? 6 : 0, 1);
        this.ambientTimer = setTimeout(loop, 5000 + Math.random() * 12000);
      };
      this.ambientTimer = setTimeout(loop, 6000);
    } catch (e) { /* ambient is optional */ }
  }
}
