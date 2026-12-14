import * as THREE from 'three';
import { rand } from './utils.js';

function glowTexture(hex = '#ffffff') {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(.25, hex); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Effects {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.max = 1000;
    this.pos = new Float32Array(this.max * 3);
    this.col = new Float32Array(this.max * 3);
    this.vel = new Float32Array(this.max * 3);
    this.life = new Float32Array(this.max);
    this.maxLife = new Float32Array(this.max);
    this.grav = new Float32Array(this.max);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    geo.setDrawRange(0, this.max);
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: .16, vertexColors: true, transparent: true, opacity: .95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    for (let i = 0; i < this.max; i++) this.pos[i * 3 + 1] = -1000;

    this.tracers = [];
    const tgeo = new THREE.BufferGeometry();
    tgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    for (let i = 0; i < 18; i++) {
      const m = new THREE.LineBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const line = new THREE.Line(tgeo.clone(), m); line.frustumCulled = false; scene.add(line);
      this.tracers.push({ line, life: 0 });
    }
    this.tIndex = 0;

    this.flashes = [];
    this.flashTex = glowTexture('#ffb35d');
    const flashLight = new THREE.PointLight(0xffa350, 0, 18, 1.7); scene.add(flashLight);
    this.flashLight = flashLight; this.flashTimer = 0;

    this.decals = [];
    const dgeo = new THREE.CircleGeometry(.14, 7);
    const dmat = new THREE.MeshBasicMaterial({ color: 0x141414, transparent: true, opacity: .7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(dgeo, dmat.clone()); m.visible = false; scene.add(m);
      this.decals.push({ mesh: m, life: 0 });
    }
    this.dIndex = 0;

    this.shake = 0;
  }

  spawn(x, y, z, color, count, speed, spread = 3, gravity = 9, life = .6, size = 1) {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const idx = this.cursor = (this.cursor + 1) % this.max;
      this.pos[idx * 3] = x; this.pos[idx * 3 + 1] = y; this.pos[idx * 3 + 2] = z;
      this.vel[idx * 3] = rand(-1, 1) * spread * speed;
      this.vel[idx * 3 + 1] = rand(.05, 1) * speed;
      this.vel[idx * 3 + 2] = rand(-1, 1) * spread * speed;
      this.col[idx * 3] = c.r; this.col[idx * 3 + 1] = c.g; this.col[idx * 3 + 2] = c.b;
      this.life[idx] = this.maxLife[idx] = life * rand(.6, 1.2);
      this.grav[idx] = gravity;
    }
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  impact(pos, normal, color = 0xffc06a) {
    this.spawn(pos.x, pos.y, pos.z, color, 8, 5, 4, 15, .5);
    this.spawn(pos.x, pos.y, pos.z, 0x6e6a5f, 5, 1.5, 1.2, 1.2, .7);
    this.decal(pos, normal);
  }

  blood(pos, dir) {
    this.spawn(pos.x, pos.y, pos.z, 0x8e1c1c, 12, 4, 4, 12, .8);
    this.spawn(pos.x, pos.y, pos.z, 0x3b0a0a, 6, 2, 3, 9, .9);
  }

  muzzle(pos, dir, scale = 1, color = 0xffc77a) {
    const mat = new THREE.SpriteMaterial({ map: this.flashTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .95 });
    const s = new THREE.Sprite(mat); s.position.copy(pos); s.scale.setScalar(1.1 * scale);
    this.scene.add(s); this.flashes.push({ s, life: .07 });
    this.flashLight.position.copy(pos); this.flashLight.intensity = 30 * scale; this.flashTimer = .06;
    this.spawn(pos.x, pos.y, pos.z, 0xffc06a, 5, 4, 4, 0, .12);
  }

  tracer(from, to, color = 0xffd7a0) {
    const t = this.tracers[this.tIndex = (this.tIndex + 1) % this.tracers.length];
    const p = t.line.geometry.attributes.position;
    p.setXYZ(0, from.x, from.y, from.z); p.setXYZ(1, to.x, to.y, to.z); p.needsUpdate = true;
    t.line.material.color.set(color); t.line.material.opacity = .75; t.life = .09;
    t.line.visible = true;
  }

  decal(pos, normal) {
    if (!normal) return;
    const d = this.decals[this.dIndex = (this.dIndex + 1) % this.decals.length];
    d.mesh.position.copy(pos).addScaledVector(normal, .015);
    d.mesh.lookAt(pos.clone().add(normal));
    d.mesh.visible = true; d.mesh.material.opacity = .65; d.life = 14;
  }

  explosion(pos) {
    this.spawn(pos.x, pos.y, pos.z, 0xff8b3a, 45, 9, 1.4, 18, 1.1);
    this.spawn(pos.x, pos.y, pos.z, 0xfff0b0, 18, 5, 1, 10, .5);
    this.spawn(pos.x, pos.y, pos.z, 0x5b4b3d, 24, 3, 1.2, 3, 1.8);
    this.flashLight.position.copy(pos); this.flashLight.intensity = 200; this.flashTimer = .17;
    this.shake = Math.max(this.shake, 1.6);
  }

  hitShake(a = .18) { this.shake = Math.max(this.shake, a); }

  update(dt) {
    const pa = this.points.geometry.attributes.position;
    const ca = this.points.geometry.attributes.color;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -1000; continue; }
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const f = Math.max(0, this.life[i] / this.maxLife[i]);
      ca.array[i * 3] *= .999;
    }
    pa.needsUpdate = true; ca.needsUpdate = true;

    for (const t of this.tracers) {
      if (!t.line.visible) continue;
      t.life -= dt;
      t.line.material.opacity = Math.max(0, t.life / .09) * .8;
      if (t.life <= 0) t.line.visible = false;
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]; f.life -= dt;
      f.s.material.opacity = Math.max(0, f.life / .07);
      f.s.scale.multiplyScalar(1 + dt * 6);
      if (f.life <= 0) { this.scene.remove(f.s); f.s.material.dispose(); this.flashes.splice(i, 1); }
    }
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      this.flashLight.intensity *= Math.max(0, 1 - dt * 18);
      if (this.flashTimer <= 0) this.flashLight.intensity = 0;
    }
    for (const d of this.decals) {
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life < 3) d.mesh.material.opacity = Math.max(0, d.life / 3) * .65;
      if (d.life <= 0) d.mesh.visible = false;
    }
    this.shake = Math.max(0, this.shake - dt * 4);
  }
}
