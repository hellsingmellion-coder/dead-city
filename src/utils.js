import * as THREE from 'three';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const TAU = Math.PI * 2;

export function angleLerp(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * t;
}

export function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function segmentAABB(ox, oy, oz, dx, dy, dz, box, pad = 0) {
  let tmin = 0, tmax = 1;
  const mins = [box.minX - pad, box.minY - pad, box.minZ - pad];
  const maxs = [box.maxX + pad, box.maxY + pad, box.maxZ + pad];
  const o = [ox, oy, oz], d = [dx, dy, dz];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) {
      if (o[i] < mins[i] || o[i] > maxs[i]) return -1;
    } else {
      let t1 = (mins[i] - o[i]) / d[i];
      let t2 = (maxs[i] - o[i]) / d[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}

export function pointInBox(x, z, box, pad = 0) {
  return x > box.minX - pad && x < box.maxX + pad && z > box.minZ - pad && z < box.maxZ + pad;
}

// Distant directional light shadow-friendly sun/moon colours.
export function makeWindowTexture(seed = 1, litRatio = 0.22) {
  const rng = mulberry32(seed);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#1b2325'; g.fillRect(0, 0, 256, 512);
  // concrete grime
  for (let i = 0; i < 900; i++) {
    const v = 20 + rng() * 30;
    g.fillStyle = `rgba(${v},${v + 4},${v + 5},${rng() * .35})`;
    g.fillRect(rng() * 256, rng() * 512, 1 + rng() * 7, 1 + rng() * 18);
  }
  const cols = 4, rows = 12;
  const cw = 256 / cols, ch = 512 / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const px = x * cw + 10, py = y * ch + 10;
      const w = cw - 20, h = ch - 20;
      const lit = rng() < litRatio;
      g.fillStyle = lit ? (rng() < .5 ? '#ffb15a' : '#69d8c4') : `rgba(${8 + rng() * 12},${14 + rng() * 16},${17 + rng() * 18},1)`;
      g.fillRect(px, py, w, h);
      if (lit) {
        const grad = g.createLinearGradient(px, py, px + w, py + h);
        grad.addColorStop(0, rng() < .5 ? 'rgba(255,145,60,.75)' : 'rgba(70,220,200,.65)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad; g.fillRect(px, py, w, h);
      } else {
        g.fillStyle = 'rgba(120,155,160,.06)'; g.fillRect(px, py, w, 2);
      }
      // window frame
      g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2; g.strokeRect(px, py, w, h);
      g.beginPath(); g.moveTo(px, py + h / 2); g.lineTo(px + w, py + h / 2); g.stroke();
      if (rng() < .12) { // broken glass
        g.fillStyle = 'rgba(0,0,0,.65)';
        g.beginPath(); g.moveTo(px + w * .2, py); g.lineTo(px + w * .55, py + h); g.lineTo(px, py + h); g.closePath(); g.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeFacadeTextures(seed) {
  const rng = mulberry32(seed);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#2b3334'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 700; i++) {
    const v = 25 + rng() * 35;
    g.fillStyle = `rgba(${v},${v + 3},${v},${rng() * .35})`;
    g.fillRect(rng() * 256, rng() * 512, 1 + rng() * 6, 1 + rng() * 30);
  }
  const e = document.createElement('canvas');
  e.width = 256; e.height = 512;
  const ge = e.getContext('2d');
  ge.fillStyle = '#000'; ge.fillRect(0, 0, 256, 512);
  const cols = 4, rows = 12, cw = 256 / cols, ch = 512 / rows;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const px = x * cw + 11, py = y * ch + 10, w = cw - 22, h = ch - 19;
    const lit = rng() < .18;
    g.fillStyle = lit ? '#8a6a42' : '#0e1517';
    g.fillRect(px, py, w, h);
    g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2; g.strokeRect(px, py, w, h);
    g.fillStyle = 'rgba(120,150,155,.07)'; g.fillRect(px, py, w, 2);
    if (lit) {
      ge.fillStyle = rng() < .55 ? '#ff9f4d' : '#58d8c2';
      ge.fillRect(px, py, w, h);
      ge.fillStyle = 'rgba(0,0,0,.35)'; ge.fillRect(px, py + h * .55, w, 2);
    }
    if (rng() < .13) { g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(px, py, w * .5, h); }
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  const emissive = new THREE.CanvasTexture(e); emissive.colorSpace = THREE.SRGBColorSpace; emissive.wrapS = emissive.wrapT = THREE.RepeatWrapping; emissive.anisotropy = 8;
  return { map, emissive, rng };
}

export function setBoxUVs(geo, tileW = 3.4, tileH = 6.5) {
  // Map world-ish UV scale onto box side faces. Assumes box sized 1 in each axis before scaling.
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const nor = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
    let u, v;
    if (ny > 0.5) { u = pos.getX(i); v = pos.getZ(i); }
    else if (nx > 0.5) { u = pos.getZ(i); v = pos.getY(i); }
    else { u = pos.getX(i); v = pos.getY(i); }
    uv.setXY(i, u / tileW, v / tileH);
  }
  uv.needsUpdate = true;
  return geo;
}

export function formatTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export function uid(){ return Math.random().toString(36).slice(2,9); }
