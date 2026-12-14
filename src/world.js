import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeFacadeTextures, setBoxUVs, mulberry32, clamp, pointInBox, segmentAABB } from './utils.js';

const CITY = 380;
const BLOCK = 110;
const CENTERS = [-275, -165, -55, 55, 165, 275];

function noiseTexture(size, base, spots, cracks = 0) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  const rng = mulberry32(9182);
  for (let i = 0; i < spots; i++) {
    const v = Math.floor(rng() * 40);
    g.fillStyle = `rgba(${v},${v + 2},${v + 1},${rng() * 0.16})`;
    g.fillRect(rng() * size, rng() * size, 1 + rng() * 10, 1 + rng() * 5);
  }
  for (let i = 0; i < cracks; i++) {
    let x = rng() * size, y = rng() * size;
    g.strokeStyle = `rgba(0,0,0,${0.15 + rng() * 0.3})`; g.lineWidth = 0.7 + rng();
    g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 5; j++) { x += (rng() - .5) * 34; y += rng() * 26; g.lineTo(x, y); }
    g.stroke();
  }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
}

function textTexture(text, color = '#d9fff7', bg = 'rgba(4,10,11,0.92)', w = 512, h = 128, font = 58) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg !== 'transparent') { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.strokeStyle = color; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = color; g.font = `700 ${font}px "Arial Narrow", Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + 3);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function glowTexture(hex = '#ff9a4d') {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, hex); gr.addColorStop(0.35, hex); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.rng = mulberry32(40421);
    this.colliders = [];
    this.roofs = [];
    this.holes = [];
    this.groundZones = [];
    this.ladders = [];
    this.loot = [];
    this.mapBuildings = [];
    this.flames = [];
    this.flickerLights = [];
    this.landmarks = {};
    this.playerStart = { x: 0, z: 26, y: 0, yaw: Math.PI };
    this.time = 0;
    this.buildMaterials();
    this.buildSky();
    this.buildGround();
    this.buildCity();
    this.buildTrench();
    this.buildProps();
    this.buildBounds();
    this.buildLoot();
  }

  buildMaterials() {
    const s1 = makeFacadeTextures(71), s2 = makeFacadeTextures(812), s3 = makeFacadeTextures(1933);
    this.facadeMats = [s1, s2, s3].map(t => new THREE.MeshStandardMaterial({
      map: t.map, emissiveMap: t.emissive, emissive: 0xffffff, emissiveIntensity: 0.65,
      color: 0xffffff, roughness: 0.92, metalness: 0.03
    }));
    this.concrete = new THREE.MeshStandardMaterial({ map: noiseTexture(256, '#555d5c', 900, 30), color: 0x8a9290, roughness: 0.98 });
    this.darkConcrete = new THREE.MeshStandardMaterial({ map: noiseTexture(256, '#2a3031', 600, 25), roughness: 0.96 });
    this.asphalt = new THREE.MeshStandardMaterial({ map: noiseTexture(512, '#343b3c', 1400, 110), roughness: 1, metalness: 0.02 });
    this.metal = new THREE.MeshStandardMaterial({ color: 0x3b4344, roughness: 0.55, metalness: 0.6 });
    this.rust = new THREE.MeshStandardMaterial({ color: 0x593b2d, roughness: 0.9 });
    this.white = new THREE.MeshStandardMaterial({ color: 0xaab6b2, roughness: 0.8 });
    this.glass = new THREE.MeshStandardMaterial({ color: 0x21403f, roughness: 0.25, metalness: 0.7, transparent: true, opacity: 0.72 });
    this.hospitalWall = new THREE.MeshStandardMaterial({ map: noiseTexture(256, '#596a68', 500, 20), color: 0xcfdcd8, roughness: 0.85 });
    this.policeWall = new THREE.MeshStandardMaterial({ map: noiseTexture(256, '#2e3b44', 500, 20), color: 0x7a95a4, roughness: 0.86 });
    this.mallWall = new THREE.MeshStandardMaterial({ map: noiseTexture(256, '#413c39', 500, 20), color: 0x9b8e83, roughness: 0.9 });
    this.wood = new THREE.MeshStandardMaterial({ color: 0x4b3524, roughness: 0.95 });
    this.foliage = new THREE.MeshStandardMaterial({ color: 0x2d422b, roughness: 1, flatShading: true });
    this.grass = new THREE.MeshStandardMaterial({ color: 0x293829, roughness: 1 });
    this.glowGreen = new THREE.MeshBasicMaterial({ color: 0x7ef0bf });
    this.glowOrange = new THREE.MeshBasicMaterial({ color: 0xff8a45 });
    this.glowRed = new THREE.MeshBasicMaterial({ color: 0xff3f36 });
    this.lineMat = new THREE.MeshBasicMaterial({ color: 0xb59a56 });
    this.lineWhite = new THREE.MeshBasicMaterial({ color: 0x8c9a93 });
    this.rubbleMat = new THREE.MeshStandardMaterial({ color: 0x3e4543, roughness: 1, flatShading: true });
  }

  buildSky() {
    const s = this.scene;
    s.background = new THREE.Color(0x0b1d21);
    s.fog = new THREE.FogExp2(0x0a1a1e, 0.0062);

    const hemi = new THREE.HemisphereLight(0x5a8a92, 0x0d1314, 1.35);
    s.add(hemi);
    const amb = new THREE.AmbientLight(0x3f585a, 0.95); s.add(amb);

    const moon = new THREE.DirectionalLight(0xbcdde3, 2.8);
    moon.position.set(-110, 180, -90);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    moon.shadow.camera.left = -55; moon.shadow.camera.right = 55;
    moon.shadow.camera.top = 55; moon.shadow.camera.bottom = -55;
    moon.shadow.camera.near = 1; moon.shadow.camera.far = 260;
    moon.shadow.bias = -0.0015;
    moon.shadow.normalBias = 0.03;
    s.add(moon, moon.target);
    this.moon = moon;

    const rim = new THREE.DirectionalLight(0xff8a4a, 0.7);
    rim.position.set(90, 40, 100); s.add(rim);
    const fill = new THREE.PointLight(0x9adfd8, 30, 40, 1.1);
    fill.position.set(0, 7, 0); s.add(fill);

    // stars
    const starGeo = new THREE.BufferGeometry();
    const sp = [];
    for (let i = 0; i < 380; i++) {
      const a = this.rng() * Math.PI * 2, r = 340 + this.rng() * 120;
      sp.push(Math.cos(a) * r, 100 + this.rng() * 220, Math.sin(a) * r);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    s.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x9fc4c6, size: 1.6, sizeAttenuation: true, transparent: true, opacity: 0.7, depthWrite: false })));

    // moon disc
    const moonTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 30, 64, 64, 64);
      gr.addColorStop(0, '#e9f4ef'); gr.addColorStop(.4, '#cfdfd6'); gr.addColorStop(.5, 'rgba(180,206,198,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, transparent: true, depthWrite: false, fog: false }));
    moonSprite.position.set(-240, 270, -350); moonSprite.scale.set(120, 120, 1); s.add(moonSprite);

    // low drifting cloud planes
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0x183237, transparent: true, opacity: 0.22, depthWrite: false, fog: false });
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(300, 90), cloudMat);
      m.position.set((this.rng() - .5) * 500, 70 + i * 25, -200 - i * 60);
      m.rotation.x = 0.1; s.add(m); this.clouds = this.clouds || []; this.clouds.push(m);
    }
  }

  buildGround() {
    const shape = new THREE.Shape();
    shape.moveTo(-450, -450); shape.lineTo(450, -450); shape.lineTo(450, 450); shape.lineTo(-450, 450); shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-240, -15); hole.lineTo(-140, -15); hole.lineTo(-140, 15); hole.lineTo(-240, 15); hole.closePath();
    shape.holes.push(hole);
    const geo = new THREE.ShapeGeometry(shape, 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 9, pos.getZ(i) / 9);
    uv.needsUpdate = true;
    const ground = new THREE.Mesh(geo, this.asphalt);
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.groundMesh = ground;
    this.holes.push({ minX: -240, maxX: -140, minZ: -15, maxZ: 15 });
    this.groundZones.push(
      { type: 'rampX', minX: -240, maxX: -220, minZ: -15, maxZ: 15, x1: -240, x2: -220, y1: 0, y2: -4.2 },
      { type: 'flat', minX: -220, maxX: -160, minZ: -15, maxZ: 15, y: -4.2 },
      { type: 'rampX', minX: -160, maxX: -140, minZ: -15, maxZ: 15, x1: -160, x2: -140, y1: -4.2, y2: 0 }
    );

    // sidewalks with curbs
    for (const cx of CENTERS) for (const cz of CENTERS) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(100, 0.14, 100), this.concrete);
      slab.position.set(cx, 0.03, cz); slab.receiveShadow = true; this.scene.add(slab);
      // curbs around each sidewalk block
      const curbMat = this.darkConcrete;
      const curbH = 0.32, curbT = 0.35;
      const curbN = new THREE.Mesh(new THREE.BoxGeometry(100 + curbT * 2, curbH, curbT), curbMat);
      curbN.position.set(cx, curbH / 2, cz - 50 - curbT / 2); this.scene.add(curbN);
      const curbS = curbN.clone(); curbS.position.z = cz + 50 + curbT / 2; this.scene.add(curbS);
      const curbE = new THREE.Mesh(new THREE.BoxGeometry(curbT, curbH, 100), curbMat);
      curbE.position.set(cx + 50 + curbT / 2, curbH / 2, cz); this.scene.add(curbE);
      const curbW = curbE.clone(); curbW.position.x = cx - 50 - curbT / 2; this.scene.add(curbW);
    }

    // lane dashes
    const dashGeo = new THREE.BoxGeometry(0.18, 0.02, 3.2);
    const dashes = [];
    for (const line of [-330, -220, -110, 0, 110, 220, 330]) {
      for (let v = -360; v <= 360; v += 9) {
        if (v > -245 && v < -135 && Math.abs(line) < 80) continue;
        for (const off of [-0.12, 5.6, -5.6]) {
          const g = dashGeo.clone();
          if (off === 0) { g.scale(1, 1, 1); g.rotateY(Math.PI / 2); g.translate(line + 0, 0.031, v); }
          else { g.rotateY(Math.PI / 2); g.translate(line + off, 0.031, v); }
          dashes.push(g);
        }
      }
    }
    for (const line of [-330, -220, -110, 0, 110, 220, 330]) {
      for (let v = -360; v <= 360; v += 9) {
        if (v > -245 && v < -135 && Math.abs(line) < 80) continue;
        for (const off of [5.6, -5.6]) {
          const g = new THREE.BoxGeometry(3.2, 0.02, 0.16);
          g.translate(v, 0.032, line + off);
          dashes.push(g);
        }
      }
    }
    const dashMesh = new THREE.Mesh(mergeGeometries(dashes), this.lineWhite);
    this.scene.add(dashMesh);
    // center lines
    const centersG = [];
    for (const line of [-330, -220, -110, 0, 110, 220, 330]) {
      for (let v = -365; v < 365; v += 2.2) {
        if (v > -246 && v < -134 && Math.abs(line) < 80) continue;
        const g1 = new THREE.BoxGeometry(0.12, 0.02, 1.6); g1.translate(line, 0.03, v); centersG.push(g1);
        const g2 = new THREE.BoxGeometry(1.6, 0.02, 0.12); g2.translate(v, 0.03, line); centersG.push(g2);
      }
    }
    this.scene.add(new THREE.Mesh(mergeGeometries(centersG), this.lineMat));

    // manhole covers scattered on roads
    for (let i = 0; i < 40; i++) {
      const x = (this.rng() - .5) * 700, z = (this.rng() - .5) * 700;
      if (Math.abs(x) < 60 && Math.abs(z) < 60) continue;
      if (Math.abs(x) % 110 < 8 || Math.abs(z) % 110 < 8) {
        const cover = new THREE.Mesh(new THREE.CircleGeometry(0.6, 16), this.metal);
        cover.rotation.x = -Math.PI / 2; cover.position.set(x, 0.04, z); this.scene.add(cover);
        const rim = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.72, 16), this.darkConcrete);
        rim.rotation.x = -Math.PI / 2; rim.position.set(x, 0.035, z); this.scene.add(rim);
      }
    }
    // puddles on roads
    const puddleMat = new THREE.MeshStandardMaterial({ color: 0x1a2a2c, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.7 });
    for (let i = 0; i < 18; i++) {
      const x = (this.rng() - .5) * 700, z = (this.rng() - .5) * 700;
      if (Math.abs(x) < 60 && Math.abs(z) < 60) continue;
      const a = this.rng() * Math.PI;
      const sx = 1.5 + this.rng() * 4, sz = 1.2 + this.rng() * 3;
      const p = new THREE.Mesh(new THREE.CircleGeometry(1, 16), puddleMat);
      p.rotation.x = -Math.PI / 2; p.scale.set(sx, sz, 1); p.position.set(x, 0.025, z); p.rotation.z = a; this.scene.add(p);
    }
    // crosswalks around core intersections
    const cw = [];
    for (const ix of [-110, 0, 110]) for (const iz of [-110, 0, 110]) {
      for (let i = -4; i <= 4; i++) {
        const g = new THREE.BoxGeometry(1.1, 0.02, 3.2); g.translate(ix + i * 2.2, 0.034, iz + 13.5); cw.push(g);
        const g2 = new THREE.BoxGeometry(1.1, 0.02, 3.2); g2.translate(ix + i * 2.2, 0.034, iz - 13.5); cw.push(g2);
        const g3 = new THREE.BoxGeometry(3.2, 0.02, 1.1); g3.translate(ix + 13.5, 0.034, iz + i * 2.2); cw.push(g3);
        const g4 = new THREE.BoxGeometry(3.2, 0.02, 1.1); g4.translate(ix - 13.5, 0.034, iz + i * 2.2); cw.push(g4);
      }
    }
    this.scene.add(new THREE.Mesh(mergeGeometries(cw), this.lineWhite));
  }

  addCollider(minX, maxX, minZ, maxZ, minY, maxY, tag = 'wall') {
    this.colliders.push({ minX, maxX, minZ, maxZ, minY, maxY, tag });
  }

  addBuilding(x, z, w, d, h, mat, opts = {}) {
    const geo = new THREE.BoxGeometry(w, h, d);
    setBoxUVs(geo, opts.tileW || 8.5, opts.tileH || 11);
    const mesh = new THREE.Mesh(geo, mat || this.facadeMats[Math.floor(this.rng() * this.facadeMats.length)]);
    mesh.position.set(x, h / 2, z);
    mesh.receiveShadow = true; mesh.castShadow = false;
    this.scene.add(mesh);
    this.addCollider(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, h, 'building');
    this.roofs.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y: h });
    this.mapBuildings.push({ x, z, w, d, h });
    if (opts.details !== false) this.addRoofDetails(x, z, w, d, h);
    return mesh;
  }

  addRoofDetails(x, z, w, d, h) {
    const n = Math.floor(clamp(w * d / 500, 1, 4));
    for (let i = 0; i < n; i++) {
      const ax = x + (this.rng() - .5) * w * 0.55, az = z + (this.rng() - .5) * d * 0.55;
      const bw = 2 + this.rng() * 4, bh = 1 + this.rng() * 2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bw * 0.8), this.metal);
      m.position.set(ax, h + bh / 2, az); m.castShadow = true; this.scene.add(m);
      // AC unit detail on top of the block
      const ac = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.6, 0.5, bw * 0.45), this.metal);
      ac.position.set(ax, h + bh + 0.3, az + (this.rng() - .5) * 0.6); this.scene.add(ac);
      const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.12, 8), this.darkConcrete);
      fan.rotation.x = Math.PI / 2; fan.position.set(ax, h + bh + 0.55, az); this.scene.add(fan);
    }
    // satellite dish occasionally
    if (this.rng() < 0.35) {
      const sx = x + (this.rng() - .5) * w * 0.4, sz = z + (this.rng() - .5) * d * 0.4;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 1.6, 6), this.metal);
      pole.position.set(sx, h + 0.8, sz); this.scene.add(pole);
      const dish = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), this.metal);
      dish.position.set(sx, h + 1.7, sz); dish.rotation.x = -0.6; this.scene.add(dish);
    }
    if (h > 38 && this.rng() < 0.8) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 10, 5), this.metal);
      mast.position.set(x, h + 5, z); this.scene.add(mast);
      const light = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 5), this.glowRed);
      light.position.set(x, h + 10, z); this.scene.add(light);
    }
  }

  buildCity() {
    const skip = new Set(['165,-165', '55,-275', '275,165', '-275,275', '165,275', '-165,165', '55,55', '-165,55', '-275,-275', '-275,-165', '-275,-55', '-165,-275', '-165,-55']);
    for (const cx of CENTERS) {
      for (const cz of CENTERS) {
        const key = `${cx},${cz}`;
        if (skip.has(key)) continue;
        const dist = Math.hypot(cx, cz);
        const n = this.rng();
        if (dist < 150) {
          // downtown towers
          const w = 30 + this.rng() * 12, d = 28 + this.rng() * 12, h = 36 + this.rng() * 52;
          this.addBuilding(cx + (this.rng() - .5) * 12, cz + (this.rng() - .5) * 12, w, d, h);
          if (this.rng() < 0.7) {
            const w2 = 16 + this.rng() * 12;
            this.addBuilding(cx + (this.rng() > .5 ? 1 : -1) * (w / 2 + 12), cz + (this.rng() - .5) * 32, w2, 18 + this.rng() * 10, 16 + this.rng() * 22);
          }
        } else if (dist < 290) {
          // midrise offices and apartments
          const count = n < 0.45 ? 1 : 2;
          for (let i = 0; i < count; i++) {
            const w = 24 + this.rng() * 16, d = 22 + this.rng() * 16, h = 10 + this.rng() * 28;
            this.addBuilding(cx + (i ? 1 : -1) * (14 + this.rng() * 10), cz + (this.rng() - .5) * 24, w, d, h, this.facadeMats[Math.floor(this.rng() * 3)], { details: true });
          }
        } else {
          // residential houses with yards
          for (let i = 0; i < 3; i++) {
            const hx = cx + (i - 1) * 27 + (this.rng() - .5) * 8;
            const hz = cz + (this.rng() - .5) * 54;
            const w = 13 + this.rng() * 6, d = 12 + this.rng() * 7, h = 5 + this.rng() * 3;
            const wall = new THREE.MeshStandardMaterial({ color: [0x6c6758, 0x5d6259, 0x726459, 0x59605d][Math.floor(this.rng() * 4)], roughness: .95 });
            this.addBuilding(hx, hz, w, d, h, wall, { details: false });
            const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.74, 3.2, 4), this.darkConcrete);
            roof.rotation.y = Math.PI / 4; roof.position.set(hx, h + 1.6, hz); this.scene.add(roof);
            // fence posts
            for (let f = 0; f < 6; f++) {
              const post = new THREE.Mesh(new THREE.BoxGeometry(.12, 1.2, .12), this.wood);
              post.position.set(hx - w / 2 + (f / 5) * w, .6, hz + d / 2 + 7); this.scene.add(post);
            }
          }
          if (this.rng() < .55) this.addCar(cx + (this.rng() - .5) * 60, cz + 38 + this.rng() * 8, this.rng() < .5 ? 0 : Math.PI, [0x4d5553, 0x5b4337, 0x34434b][Math.floor(this.rng() * 3)]);
        }
        // street trees near block corners
        if (this.rng() < 0.72) this.addTree(cx + 46, cz + 39 + this.rng() * 8, .8 + this.rng() * .5);
      }
    }

    this.buildHospital(165, -165);
    this.buildPolice(55, -275);
    this.buildMall(275, 165);
    this.buildPark(-275, 275);
    this.buildParking(165, 275);
    this.buildParking(-165, 165);
    this.buildResidential();
    this.buildLadderTower(55, 55, 34, 62, 'GREYSTONE TOWER');
    this.buildLadderTower(-165, 55, 26, 32, 'ANNEX 9');
    this.buildLandmarkSign(-110, 10, 'GREYSTONE DISTRICT', 0x69e0cf);
  }

  buildHospital(x, z) {
    this.landmarks.hospital = { x, z };
    this.addHollowBuilding(x, z, 46, 38, 20, this.hospitalWall, 'ST. MARY HOSPITAL', 'hospital', { cross: true });
  }

  buildPolice(x, z) {
    this.landmarks.police = { x, z };
    this.addHollowBuilding(x, z, 32, 28, 11, this.policeWall, '9TH PRECINCT', 'police');
    // barricade
    for (let i = -3; i <= 3; i++) {
      const bag = new THREE.Mesh(new THREE.CapsuleGeometry(.36, .8, 3, 6), new THREE.MeshStandardMaterial({ color: 0x5c5a43, roughness: 1 }));
      bag.rotation.z = Math.PI / 2; bag.position.set(x + i * 1.1, .4, z + 20); bag.castShadow = true; this.scene.add(bag);
    }
  }

  buildMall(x, z) {
    this.landmarks.mall = { x, z };
    this.addHollowBuilding(x, z, 50, 38, 15, this.mallWall, 'GREYSTONE MALL', 'mall', { interior: 'mall' });
    // glass canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(26, .3, 8), this.glass);
    canopy.position.set(x, 5.2, z + 22); this.scene.add(canopy);
    for (const sx of [-12, 0, 12]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(.5, 5.2, .5), this.metal);
      col.position.set(x + sx, 2.6, z + 25); this.scene.add(col);
    }
  }

  addHollowBuilding(x, z, w, d, h, wallMat, label, kind, opts = {}) {
    const door = 9;
    const t = 1;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w - 1, .25, d - 1), this.concrete);
    floor.position.set(x, .13, z); floor.receiveShadow = true; this.scene.add(floor);
    const mkWall = (wx, wz, ww, dd) => {
      const geo = new THREE.BoxGeometry(ww, h, dd); setBoxUVs(geo, 9, 12);
      const m = new THREE.Mesh(geo, wallMat); m.position.set(wx, h / 2, wz); m.receiveShadow = true; this.scene.add(m);
      this.addCollider(wx - ww / 2, wx + ww / 2, wz - dd / 2, wz + dd / 2, 0, h, 'wall');
    };
    mkWall(x, z - d / 2, w, t);
    mkWall(x - w / 2, z, t, d);
    mkWall(x + w / 2, z, t, d);
    const seg = (w - door) / 2;
    mkWall(x - (door / 2 + seg / 2), z + d / 2, seg, t);
    mkWall(x + (door / 2 + seg / 2), z + d / 2, seg, t);
    // header above door
    const head = new THREE.Mesh(new THREE.BoxGeometry(door, h - 4.6, t), wallMat);
    head.position.set(x, 4.6 + (h - 4.6) / 2, z + d / 2); this.scene.add(head);
    // door
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(door - 0.8, 4.0, 0.18), this.wood);
    doorMesh.position.set(x, 2.0, z + d / 2 + 0.05); this.scene.add(doorMesh);
    const doorFrameL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 4.4, t + 0.12), this.metal);
    doorFrameL.position.set(x - door / 2 + 0.12, 2.2, z + d / 2); this.scene.add(doorFrameL);
    const doorFrameR = doorFrameL.clone(); doorFrameR.position.x = x + door / 2 - 0.12; this.scene.add(doorFrameR);
    const doorFrameTop = new THREE.Mesh(new THREE.BoxGeometry(door + 0.36, 0.22, t + 0.12), this.metal);
    doorFrameTop.position.set(x, 4.4, z + d / 2); this.scene.add(doorFrameTop);
    // door handle
    const handle = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), this.metal);
    handle.position.set(x + door / 2 - 0.5, 2.0, z + d / 2 + 0.18); this.scene.add(handle);
    // organized windows on all walls
    const winMat = new THREE.MeshStandardMaterial({ color: 0x2a4a4a, roughness: 0.3, metalness: 0.5, transparent: true, opacity: 0.75 });
    const frameMat = this.metal;
    const addWindow = (wx, wy, wz, ry) => {
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.5, 0.12), winMat);
      wMesh.position.set(wx, wy, wz); wMesh.rotation.y = ry; this.scene.add(wMesh);
      // frame
      const fw = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.16), frameMat);
      fw.position.set(wx, wy + 0.8, wz); fw.rotation.y = ry; this.scene.add(fw);
      const fb = fw.clone(); fb.position.y = wy - 0.8; this.scene.add(fb);
      const fl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.7, 0.16), frameMat);
      fl.position.set(wx, wy, wz); fl.rotation.y = ry; 
      // offset left/right properly is complex; skip side frames for simplicity
    };
    // front wall windows (above door)
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 4; i++) {
        const wx = x - w / 2 + 4 + i * ((w - 8) / 3);
        if (Math.abs(wx - x) < door / 2 + 1) continue;
        const wy = 6 + row * 3.2;
        if (wy + 1 > h - 1) continue;
        addWindow(wx, wy, z + d / 2 + 0.06, 0);
      }
    }
    // back wall
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 4; i++) {
        const wx = x - w / 2 + 4 + i * ((w - 8) / 3);
        const wy = 5 + row * 3.2;
        if (wy + 1 > h - 1) continue;
        addWindow(wx, wy, z - d / 2 - 0.06, 0);
      }
    }
    // side walls
    for (const side of [-1, 1]) {
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < 3; i++) {
          const wz = z - d / 2 + 4 + i * ((d - 8) / 2);
          const wy = 5 + row * 3.2;
          if (wy + 1 > h - 1) continue;
          addWindow(x + side * (w / 2 + 0.06), wy, wz, Math.PI / 2);
        }
      }
    }
    // roof slab
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.5, .5, d + 1.5), this.darkConcrete);
    roof.position.set(x, h + .25, z); this.scene.add(roof);
    this.roofs.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y: h + .5 });
    // sign above door
    const signTex = textTexture(label, kind === 'hospital' ? '#9dfbe3' : kind === 'police' ? '#9dd8ff' : '#ffbd7d');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(24, w * .55), Math.min(4.4, h * .3)), new THREE.MeshBasicMaterial({ map: signTex, transparent: true }));
    sign.position.set(x, 5.8 + (kind === 'mall' ? 1.5 : 0), z + d / 2 + .62); this.scene.add(sign);
    this.mapBuildings.push({ x, z, w, d, h });

    // interior props and light
    const items = [];
    if (kind === 'hospital') {
      for (let i = 0; i < 5; i++) {
        const bx = x - w / 2 + 7 + (i % 3) * 7, bz = z + 4 + Math.floor(i / 3) * 7;
        items.push([bx, .65, bz, 3.4, 1.1, 1.2, 0xdde2da]);
      }
      items.push([x - w / 2 + 6, .55, z + d / 2 - 6, 6, 1.1, 1.6, 0xbbc6c1]);
      const crossMat = new THREE.MeshBasicMaterial({ color: 0x8dffdb });
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 5.4, .5), crossMat); c1.position.set(x, h + 3.4, z - d / 2 - 1); this.scene.add(c1);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.2, .5), crossMat); c2.position.set(x, h + 3.4, z - d / 2 - 1); this.scene.add(c2);
    } else if (kind === 'police') {
      for (let i = 0; i < 3; i++) items.push([x - 6 + i * 6, .6, z + 3, 4, 1.2, 2, 0x5b5b4e]);
      for (let i = 0; i < 4; i++) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 3, 5), this.metal);
        bar.position.set(x + w / 2 - 7 + i * .7, 1.5, z - 5); this.scene.add(bar);
      }
      items.push([x + 6, .55, z - 8, 5, 1.1, 1.6, 0x4e5a5c]);
    } else {
      for (let i = 0; i < 6; i++) {
        const kx = x - w / 2 + 8 + (i % 3) * 9, kz = z - 2 + Math.floor(i / 3) * 8;
        items.push([kx, .8, kz, 5, 1.6, 2.4, 0x6a5b4d]);
        const top = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 5), this.metal);
        top.position.set(kx + 4, 1.4, kz); this.scene.add(top);
      }
      items.push([x, .6, z, 8, .8, 2.2, 0x786b5e]);
    }
    for (const [ix, iy, iz, iw, ih, id, col] of items) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(iw, ih, id), new THREE.MeshStandardMaterial({ color: col, roughness: .8, metalness: .1 }));
      mesh.position.set(ix, iy, iz); mesh.castShadow = true; this.scene.add(mesh);
      this.addCollider(ix - iw / 2, ix + iw / 2, iz - id / 2, iz + id / 2, 0, iy + ih / 2, 'prop');
    }
    const light = new THREE.PointLight(kind === 'hospital' ? 0xa8ffe2 : kind === 'police' ? 0xaad4ff : 0xffc18c, 18, 34, 1.5);
    light.position.set(x, 4.2, z + 2); light.castShadow = false; this.scene.add(light);
    this.flickerLights.push({ light, base: light.intensity, speed: .8 + this.rng() * 3, phase: this.rng() * 9, broken: this.rng() < .7 });

    // loot inside
    this.addLoot(x + 3, .3, z + 3, 'mixed');
    if (opts.cross) this.landmarks.hospital.entrance = { x, z: z + d / 2 };
  }

  buildPark(x, z) {
    this.landmarks.park = { x, z };
    const grass = new THREE.Mesh(new THREE.CircleGeometry(52, 40), this.grass);
    grass.rotation.x = -Math.PI / 2; grass.position.set(x, .085, z); grass.receiveShadow = true; this.scene.add(grass);
    // paths
    const path = new THREE.Mesh(new THREE.PlaneGeometry(6, 104), this.concrete);
    path.rotation.x = -Math.PI / 2; path.position.set(x, .1, z); this.scene.add(path);
    const path2 = new THREE.Mesh(new THREE.PlaneGeometry(104, 6), this.concrete);
    path2.rotation.x = -Math.PI / 2; path2.position.set(x, .1, z); this.scene.add(path2);
    for (let i = 0; i < 18; i++) {
      const a = this.rng() * Math.PI * 2, r = 10 + this.rng() * 38;
      this.addTree(x + Math.cos(a) * r, z + Math.sin(a) * r, .85 + this.rng() * .8);
    }
    // benches
    for (let i = 0; i < 5; i++) {
      const a = i * 1.4;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.4, .15, .6), this.wood);
      mesh.position.set(x + Math.cos(a) * 22, .6, z + Math.sin(a) * 22); mesh.rotation.y = -a; this.scene.add(mesh);
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(.15, .6, .5), this.metal);
        leg.position.set(x + Math.cos(a) * 22 + Math.cos(a + Math.PI / 2) * s, .3, z + Math.sin(a) * 22 + Math.sin(a + Math.PI / 2) * s); this.scene.add(leg);
      }
    }
    // water tower
    const wx = x, wz = z - 28;
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 5, 12), this.rust);
    tank.position.set(wx, 12, wz); tank.castShadow = true; this.scene.add(tank);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(4.8, 2, 12), this.darkConcrete); cap.position.set(wx, 15.5, wz); this.scene.add(cap);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + .4;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(.35, 10, .35), this.rust);
      leg.position.set(wx + Math.cos(a) * 3.6, 5, wz + Math.sin(a) * 3.6); this.scene.add(leg);
    }
    this.landmarks.waterTower = { x: wx, z: wz };
    this.addCollider(wx - 5, wx + 5, wz - 5, wz + 5, 0, 15, 'prop');
    this.addLoot(wx + 7, .2, wz + 2, 'health');
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(13, 3), new THREE.MeshBasicMaterial({ map: textTexture('GREENWOOD PARK', '#c9ffb7', 'rgba(6,16,10,.9)', 512, 112, 44), transparent: true }));
    sign.position.set(x, 3.2, z + 50); this.scene.add(sign);
  }

  buildParking(x, z) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(88, .1, 84), this.asphalt);
    slab.position.set(x, .1, z); slab.receiveShadow = true; this.scene.add(slab);
    const lines = [];
    for (let i = -3; i <= 3; i++) {
      for (let j = -2; j <= 2; j++) {
        const g = new THREE.BoxGeometry(.15, .02, 5); g.translate(x + i * 11, .17, z + j * 16); lines.push(g);
      }
    }
    this.scene.add(new THREE.Mesh(mergeGeometries(lines), this.lineWhite));
    for (let i = 0; i < 5; i++) {
      this.addCar(x - 33 + i * 16, z + (i % 2 ? -10 : 12), Math.PI / 2 + (this.rng() - .5) * .12, [0x465052, 0x5a4c43, 0x3c4a50, 0x62584b][i % 4], this.rng() < .3);
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(11, 2.5), new THREE.MeshBasicMaterial({ map: textTexture('PARKING', '#ffd9a1', 'rgba(8,12,12,.92)', 512, 112, 52), transparent: true }));
    sign.position.set(x, 4, z + 42); this.scene.add(sign);
  }

  buildResidential() {
    // a recognizable neighborhood with fenced yards, parked cars and laundry lines
    for (const [cx, cz] of [[-275, -275], [-275, -165], [-275, -55], [-165, -275], [-165, -55]]) {
      for (let i = 0; i < 4; i++) {
        const hx = cx + (i % 2 ? 22 : -22) + (this.rng() - .5) * 4;
        const hz = cz + (i < 2 ? -22 : 22) + (this.rng() - .5) * 4;
        const w = 12 + this.rng() * 4, d = 11 + this.rng() * 4, h = 5 + this.rng() * 2;
        const wall = new THREE.MeshStandardMaterial({ color: [0x6d6a59, 0x5f665e, 0x71655c, 0x535c59][Math.floor(this.rng() * 4)], roughness: .96 });
        this.addBuilding(hx, hz, w, d, h, wall, { details: false });
        const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * .76, 2.8, 4), this.darkConcrete);
        roof.rotation.y = Math.PI / 4; roof.position.set(hx, h + 1.4, hz); this.scene.add(roof);
      }
      this.addCar(cx + 26, cz + 2, Math.PI / 2, 0x50605e, this.rng() < .3);
    }
  }

  buildLadderTower(x, z, w, h, label) {
    this.addBuilding(x, z, w, w, h, this.facadeMats[1]);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), new THREE.MeshBasicMaterial({ map: textTexture(label, '#9fe9dd', 'rgba(5,12,12,.9)', 512, 128, 52), transparent: true }));
    sign.position.set(x, 9, z + w / 2 + .58); this.scene.add(sign);
    // ladder
    const lx = x + w / 2 + .55, lz = z + w / 2 - 2;
    const parts = [];
    for (const dz of [-.45, .45]) {
      const rail = new THREE.BoxGeometry(.12, h, .12); rail.translate(lx, h / 2, lz + dz); parts.push(rail);
    }
    for (let yy = 1; yy < h; yy += 1.1) {
      const rung = new THREE.BoxGeometry(.14, .09, 1.0); rung.translate(lx, yy, lz); parts.push(rung);
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts), this.metal); this.scene.add(mesh);
    this.ladders.push({ x: lx, z: lz, roofY: h, topX: x + w / 2 - 3, topZ: z + w / 2 - 4, baseX: lx + 1.6, baseZ: lz, label: 'CLIMB TO ROOFTOP' });
    this.addLoot(x + w / 2 - 5, h + .3, z + w / 2 - 5, 'ammo');
    // rooftop crates and a rifle nest light
    const nest = new THREE.Mesh(new THREE.BoxGeometry(3, 1.4, 1.2), this.wood);
    nest.position.set(x + w / 2 - 6, h + .7, z - w / 2 + 5); this.scene.add(nest);
  }

  addTree(x, z, scale = 1) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.28 * scale, .42 * scale, 4.4 * scale, 6), this.wood);
    trunk.position.set(x, 2.2 * scale, z); trunk.castShadow = true; this.scene.add(trunk);
    for (let i = 0; i < 3; i++) {
      const fol = new THREE.Mesh(new THREE.IcosahedronGeometry((2.4 - i * .5) * scale, 0), this.foliage);
      fol.position.set(x + (this.rng() - .5) * 1.6 * scale, (5 + i * 1.4) * scale, z + (this.rng() - .5) * 1.6 * scale);
      fol.rotation.set(this.rng() * 2, this.rng() * 2, this.rng() * 2); this.scene.add(fol);
    }
  }

  addCar(x, z, ry, color, burnt = false) {
    if (x > -245 && x < -135 && Math.abs(z) < 20) return;
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: burnt ? 0x211f1d : color, roughness: .55, metalness: .4 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, .65, 4.2), bodyMat); body.position.y = .65; body.castShadow = true; g.add(body);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.7, .62, 2.0), this.glass); cabin.position.set(0, 1.2, -.25); cabin.castShadow = true; g.add(cabin);
    const wheels = new THREE.Mesh(new THREE.CylinderGeometry(.36, .36, .28, 8), new THREE.MeshStandardMaterial({ color: 0x141516, roughness: .9 }));
    for (const [wx, wz] of [[-.98, 1.35], [.98, 1.35], [-.98, -1.35], [.98, -1.35]]) {
      const w = wheels.clone(); w.rotation.z = Math.PI / 2; w.position.set(wx, .36, wz); g.add(w);
    }
    const lightMat = new THREE.MeshBasicMaterial({ color: burnt ? 0x2a1a14 : 0xb8b9a3 });
    for (const wx of [-.62, .62]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(.38, .16, .06), lightMat); l.position.set(wx, .72, 2.1); g.add(l);
    }
    if (burnt) {
      const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ff7a36'), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .7 }));
      flame.position.set(x, 1.5, z); flame.scale.set(2.5, 4, 1); this.scene.add(flame);
      const light = new THREE.PointLight(0xff6a2e, 22, 18, 1.3); light.position.set(x, 1.8, z); this.scene.add(light);
      this.flickerLights.push({ light, base: 22, speed: 9, phase: this.rng() * 8, broken: true });
      this.flames.push({ sprite: flame, base: 1 + this.rng() * .4 });
    }
    g.position.set(x, 0, z); g.rotation.y = ry; this.scene.add(g);
    const swap = Math.abs(Math.sin(ry)) > .7;
    const hw = (swap ? 2.3 : 1.2), hd = (swap ? 1.2 : 2.3);
    this.addCollider(x - hw, x + hw, z - hd, z + hd, 0, 1.6, 'car');
  }

  buildTrench() {
    // sunken underpass below the street, with a concrete bridge overhead
    const floor = new THREE.Mesh(new THREE.BoxGeometry(80, .35, 28), this.asphalt);
    floor.position.set(-190, -4.3, 0); floor.receiveShadow = true; this.scene.add(floor);
    for (const zz of [-15.2, 15.2]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(100, 4.5, 1), this.darkConcrete);
      wall.position.set(-190, -2.1, zz); wall.receiveShadow = true; this.scene.add(wall);
      this.addCollider(-240, -140, zz - .8, zz + .8, -5, .2, 'wall');
      // guard rails above
      for (const xx of [-238, -140]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2, 1.1, .2), this.metal);
        rail.position.set(xx, .55, zz); this.scene.add(rail);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(96, .15, .15), this.metal);
      rail.position.set(-190, 1.1, zz); this.scene.add(rail);
      for (let rx = -236; rx < -142; rx += 6) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(.15, 1.2, .15), this.metal);
        post.position.set(rx, .55, zz); this.scene.add(post);
      }
    }
    const ramp1 = new THREE.Mesh(new THREE.BoxGeometry(20.4, .35, 29.6), this.asphalt);
    ramp1.position.set(-230, -2.1, 0); ramp1.rotation.z = -Math.atan2(4.2, 20); this.scene.add(ramp1);
    const ramp2 = new THREE.Mesh(new THREE.BoxGeometry(20.4, .35, 29.6), this.asphalt);
    ramp2.position.set(-150, -2.1, 0); ramp2.rotation.z = Math.atan2(4.2, 20); this.scene.add(ramp2);

    // bridge
    const deck = new THREE.Mesh(new THREE.BoxGeometry(30, .55, 36), this.darkConcrete);
    deck.position.set(-190, 4.7, 0); deck.receiveShadow = true; this.scene.add(deck);
    for (const bz of [-17, 17]) {
      const girder = new THREE.Mesh(new THREE.BoxGeometry(30, 1.2, .6), this.metal);
      girder.position.set(-190, 4.1, bz); this.scene.add(girder);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(30, .9, .16), this.metal); rail.position.set(-190, 5.4, 17.4); this.scene.add(rail);
    const rail2 = rail.clone(); rail2.position.z = -17.4; this.scene.add(rail2);
    // fluorescent strips under bridge
    for (let i = 0; i < 4; i++) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(4, .12, .18), new THREE.MeshBasicMaterial({ color: 0xa8fff0 }));
      strip.position.set(-202 + i * 8, 4.0, -12); this.scene.add(strip);
      const l = new THREE.PointLight(0x7dffd9, 5, 13, 1.4); l.position.set(-202 + i * 8, 3.2, -10); this.scene.add(l);
      this.flickerLights.push({ light: l, base: 5, speed: 6 + this.rng() * 5, phase: this.rng() * 9, broken: true });
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.2), new THREE.MeshBasicMaterial({ map: textTexture('UNDERPASS 25', '#ffc56b', 'rgba(8,12,12,.95)', 512, 112, 47), transparent: true }));
    sign.position.set(-244, 2.8, 13); sign.rotation.y = .2; this.scene.add(sign);
    this.addLoot(-216, -3.9, 8, 'ammo');
    this.landmarks.underpass = { x: -190, z: 0 };
  }

  buildProps() {
    // street lights
    for (const x of [-330, -220, -110, 110, 220, 330]) {
      for (const z of [-250, -50, 50, 250]) {
        if (this.rng() < .55) this.addStreetLight(x + (this.rng() < .5 ? -13 : 13), z, this.rng() < .5 ? 0 : Math.PI);
      }
    }
    // abandoned cars on streets
    for (let i = 0; i < 22; i++) {
      const onX = this.rng() < .5;
      const line = [-330, -220, -110, 0, 110, 220, 330][Math.floor(this.rng() * 7)];
      const along = (this.rng() - .5) * 660;
      const off = (this.rng() < .5 ? -1 : 1) * (5.5 + this.rng() * 3);
      if (onX) this.addCar(line + off, along, this.rng() < .5 ? 0 : Math.PI, [0x4a5552, 0x5d4b3d, 0x3b4650, 0x6a6657][Math.floor(this.rng() * 4)], this.rng() < .18);
      else this.addCar(along, line + off, Math.PI / 2 + (this.rng() < .5 ? 0 : Math.PI), [0x4a5552, 0x5d4b3d, 0x3b4650, 0x6a6657][Math.floor(this.rng() * 4)], this.rng() < .18);
    }
    // dumpsters and alleys
    const dumpMat = new THREE.MeshStandardMaterial({ color: 0x2f4b3f, roughness: .8, metalness: .3 });
    for (let i = 0; i < 12; i++) {
      const x = (this.rng() - .5) * 680, z = (this.rng() - .5) * 680;
      if (Math.abs(x) < 40 && Math.abs(z) < 40) continue;
      const d = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.5, 1.3), dumpMat);
      d.position.set(x, .8, z); d.rotation.y = this.rng() * Math.PI; d.castShadow = true; this.scene.add(d);
      this.addCollider(x - 1.2, x + 1.2, z - .8, z + .8, 0, 1.5, 'prop');
    }
    // rubble debris
    const rubbleGeo = new THREE.DodecahedronGeometry(.5, 0);
    const rubble = new THREE.InstancedMesh(rubbleGeo, this.rubbleMat, 260);
    const m = new THREE.Matrix4(); const q = new THREE.Quaternion(); const e = new THREE.Euler(); const s = new THREE.Vector3();
    for (let i = 0; i < 260; i++) {
      const x = (this.rng() - .5) * 720, z = (this.rng() - .5) * 720;
      e.set(this.rng() * 3, this.rng() * 3, this.rng() * 3); q.setFromEuler(e);
      s.setScalar(.4 + this.rng() * 1.8); m.compose(new THREE.Vector3(x, .18 + this.rng() * .1, z), q, s);
      rubble.setMatrixAt(i, m);
    }
    rubble.receiveShadow = true; this.scene.add(rubble);
    // smoke / burning barrels
    for (const [x, z] of [[-22, -44], [122, -128], [244, 130], [60, 210], [-120, 22], [22, -236]]) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, 1.2, 8), this.rust);
      barrel.position.set(x, .6, z); barrel.castShadow = true; this.scene.add(barrel);
      const fire = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('#ff8745'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .85 }));
      fire.position.set(x, 1.8, z); fire.scale.set(3.2, 4.4, 1); this.scene.add(fire);
      const light = new THREE.PointLight(0xff7333, 24, 22, 1.3); light.position.set(x, 2, z); this.scene.add(light);
      this.flickerLights.push({ light, base: 24, speed: 10, phase: this.rng() * 8, broken: true });
      this.flames.push({ sprite: fire, base: .9 + this.rng() * .25 });
      this.addCollider(x - .7, x + .7, z - .7, z + .7, 0, 1.2, 'prop');
    }
    // bus wreck
    const bus = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.7, 2.7, 10), new THREE.MeshStandardMaterial({ color: 0x365052, roughness: .7, metalness: .3 }));
    body.position.y = 1.6; bus.add(body);
    for (let i = 0; i < 5; i++) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(2.75, .7, 1.1), this.glass);
      win.position.set(0, 2.2, -3.6 + i * 1.8); bus.add(win);
    }
    bus.position.set(85, 0, 25); bus.rotation.y = .3; bus.rotation.z = .04; this.scene.add(bus);
    this.addCollider(82, 88, 20, 30, 0, 2.8, 'car');
    // fences around small lots
    for (let i = 0; i < 13; i++) {
      const x = (this.rng() - .5) * 640, z = (this.rng() - .5) * 640;
      if (Math.hypot(x, z) < 40) continue;
      for (let j = 0; j < 4; j++) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(.12, 1.8, .12), this.metal);
        post.position.set(x + j * 2, .9, z); this.scene.add(post);
      }
    }
    this.buildNeon();
  }

  buildLandmarkSign(x, z, label, color = 0x69e0cf) {
    const hex = '#' + new THREE.Color(color).getHexString();
    for (const ox of [-4.5, 4.5]) {
      const pole = new THREE.Mesh(new THREE.BoxGeometry(.28, 7, .28), this.metal);
      pole.position.set(x + ox, 3.5, z); pole.castShadow = true; this.scene.add(pole);
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(11, 2.8), new THREE.MeshBasicMaterial({ map: textTexture(label, hex, 'rgba(5,12,13,.94)', 512, 128, 41), transparent: true, side: THREE.DoubleSide }));
    sign.position.set(x, 5.6, z + .2); this.scene.add(sign);
    const light = new THREE.PointLight(new THREE.Color(color), 12, 24, 1.4);
    light.position.set(x, 5, z + 1.2); this.scene.add(light);
    this.flickerLights.push({ light, base: 12, speed: 2.2, phase: this.rng() * 8, broken: this.rng() < .4 });
    this.addCollider(x - 5, x + 5, z - .4, z + .4, 0, 7, 'prop');
  }

  buildNeon() {
    const signs = [
      { x: 38, z: 78, t: 'NO VACANCY', c: '#ffb05d', ry: 0 },
      { x: 168, z: 20, t: 'PHARMACY', c: '#72ffcf', ry: -Math.PI / 2 },
      { x: -72, z: -108, t: 'MOTEL', c: '#ff6c7f', ry: 0 },
      { x: -180, z: 120, t: 'DINER', c: '#ffd47a', ry: Math.PI / 2 }
    ];
    for (const s of signs) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.2), new THREE.MeshBasicMaterial({ map: textTexture(s.t, s.c, 'rgba(4,8,9,.9)', 512, 112, 50), transparent: true }));
      sign.position.set(s.x, 7, s.z); sign.rotation.y = s.ry; this.scene.add(sign);
      const light = new THREE.PointLight(new THREE.Color(s.c), 7, 18, 1.5); light.position.set(s.x, 6.2, s.z + .8); this.scene.add(light);
      this.flickerLights.push({ light, base: 7, speed: 3, phase: this.rng() * 9, broken: this.rng() < .5 });
    }
  }

  addStreetLight(x, z, ry) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.12, .18, 7.5, 6), this.metal); pole.position.y = 3.75; g.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.6, .12, .12), this.metal); arm.position.set(.8, 7.4, 0); g.add(arm);
    const head = new THREE.Mesh(new THREE.BoxGeometry(.8, .18, .35), new THREE.MeshBasicMaterial({ color: 0xffd9a0 })); head.position.set(1.5, 7.28, 0); g.add(head);
    const lamp = new THREE.PointLight(0xffd9a0, 26, 34, 1.5);
    lamp.position.set(1.5, 7.0, 0); g.add(lamp);
    this.flickerLights.push({ light: lamp, base: 26, speed: 1.6 + this.rng() * 2, phase: this.rng() * 9, broken: this.rng() < 0.25 });
    g.position.set(x, 0, z); g.rotation.y = ry; this.scene.add(g);
  }

  buildBounds() {
    const rubbleGeo = new THREE.DodecahedronGeometry(2.2, 0);
    const count = 220;
    const mesh = new THREE.InstancedMesh(rubbleGeo, this.rubbleMat, count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
    let i = 0;
    for (let side = 0; side < 4 && i < count; side++) {
      for (let j = 0; j < 55 && i < count; j++, i++) {
        const along = -430 + j * 15.8;
        let x, z;
        if (side === 0) { x = along; z = -418; }
        else if (side === 1) { x = 418; z = along; }
        else if (side === 2) { x = along; z = 418; }
        else { x = -418; z = along; }
        e.set(this.rng() * 3, this.rng() * 3, this.rng() * 3); q.setFromEuler(e); s.setScalar(1 + this.rng() * 2.2);
        m.compose(new THREE.Vector3(x, 1.6 + this.rng() * 1.5, z), q, s); mesh.setMatrixAt(i, m);
      }
    }
    mesh.castShadow = true; this.scene.add(mesh);
    this.addCollider(-440, 440, -426, -410, 0, 8, 'bound');
    this.addCollider(-440, 440, 410, 426, 0, 8, 'bound');
    this.addCollider(-426, -410, -440, 440, 0, 8, 'bound');
    this.addCollider(410, 426, -440, 440, 0, 8, 'bound');
  }

  buildLoot() {
    this.addLoot(28, .15, 40, 'mixed');
    this.addLoot(-118, .15, 24, 'ammo');
    this.addLoot(138, .15, -32, 'health');
    this.addLoot(-265, .2, 258, 'ammo');
    this.addLoot(160, .2, 272, 'mixed');
    this.addLoot(12, .2, -198, 'health');
  }

  addLoot(x, y, z, type) {
    const group = new THREE.Group();
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, .75, .75), this.wood);
    crate.position.y = .4; crate.castShadow = true; group.add(crate);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.14, .12, .79), new THREE.MeshBasicMaterial({ color: type === 'health' ? 0xff6a6a : 0x6ff0c8 }));
    stripe.position.y = .66; group.add(stripe);
    const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(.22, 0), new THREE.MeshBasicMaterial({ color: type === 'health' ? 0xff8c8c : 0x8dffe0 }));
    diamond.position.y = 1.35; group.add(diamond);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(type === 'health' ? '#ff6c6c' : '#71ffe0'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: .55 }));
    glow.position.y = .8; glow.scale.set(2.7, 2.7, 1); group.add(glow);
    group.position.set(x, y, z); this.scene.add(group);
    this.loot.push({ x, y, z, type, group, diamond, taken: false });
  }

  takeLoot(spot) {
    if (spot.taken) return;
    spot.taken = true; spot.group.visible = false;
  }

  groundAt(x, z, currentY = 0) {
    let inHole = false;
    for (const h of this.holes) if (x > h.minX && x < h.maxX && z > h.minZ && z < h.maxZ) { inHole = true; break; }
    let best = inHole ? -999 : 0;
    for (const zn of this.groundZones) {
      if (x < zn.minX || x > zn.maxX || z < zn.minZ || z > zn.maxZ) continue;
      let y;
      if (zn.type === 'flat') y = zn.y;
      else { const t = clamp((x - zn.x1) / (zn.x2 - zn.x1), 0, 1); y = zn.y1 + (zn.y2 - zn.y1) * t; }
      if (y <= currentY + 0.9 && y > best) best = y;
    }
    for (const r of this.roofs) {
      if (x > r.minX + .3 && x < r.maxX - .3 && z > r.minZ + .3 && z < r.maxZ - .3) {
        if (currentY > r.y - .55 && r.y > best && r.y <= currentY + .9) best = r.y;
      }
    }
    if (best === -999) return -4.2;
    return best;
  }

  insideCollider(x, z, r, y, height) {
    for (const c of this.colliders) {
      if (y + height < c.minY + .05 || y > c.maxY - .05) continue;
      const cx = clamp(x, c.minX, c.maxX), cz = clamp(z, c.minZ, c.maxZ);
      const dx = x - cx, dz = z - cz;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return Math.abs(x) > 425 || Math.abs(z) > 425;
  }

  resolveCircle(pos, r, y, height) {
    let hits = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (const c of this.colliders) {
        if (y + height < c.minY + .05 || y > c.maxY - .05) continue;
        const cx = clamp(pos.x, c.minX, c.maxX), cz = clamp(pos.z, c.minZ, c.maxZ);
        let dx = pos.x - cx, dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 > r * r) continue;
        hits++;
        if (d2 < 1e-8) {
          // inside: push to nearest edge
          const dl = pos.x - c.minX, dr = c.maxX - pos.x, dn = pos.z - c.minZ, df = c.maxZ - pos.z;
          const m = Math.min(dl, dr, dn, df);
          if (m === dl) pos.x = c.minX - r; else if (m === dr) pos.x = c.maxX + r;
          else if (m === dn) pos.z = c.minZ - r; else pos.z = c.maxZ + r;
        } else {
          const d = Math.sqrt(d2);
          pos.x = cx + dx / d * r; pos.z = cz + dz / d * r;
        }
      }
    }
    pos.x = clamp(pos.x, -424, 424); pos.z = clamp(pos.z, -424, 424);
    return hits;
  }

  raycast(origin, dir, maxDist) {
    let best = maxDist, point = null;
    for (const c of this.colliders) {
      const t = segmentAABB(origin.x, origin.y, origin.z, dir.x * maxDist, dir.y * maxDist, dir.z * maxDist, c, 0.02);
      if (t >= 0 && t < best) { best = t; point = origin.clone().addScaledVector(dir, t); }
    }
    // base ground plus trench floor
    if (dir.y < -1e-5) {
      const g = origin.y > -3.5 ? 0 : -4.2;
      const t = (g - origin.y) / dir.y;
      if (t > 0 && t < best) { best = t; point = origin.clone().addScaledVector(dir, t); }
    }
    return point ? { dist: best, point } : null;
  }

  lineOfSight(a, b) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const d = dir.length(); if (d < .001) return true;
    dir.multiplyScalar(1 / d);
    const hit = this.raycast(a, dir, d);
    return !hit || hit.dist > d - .6;
  }

  spawnPoint(px, pz, minD = 26, maxD = 58) {
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * Math.PI * 2, d = minD + Math.random() * (maxD - minD);
      const x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
      if (Math.abs(x) > 400 || Math.abs(z) > 400) continue;
      const y = this.groundAt(x, z, 0);
      if (y < -1 || y > .4) continue;
      if (this.insideCollider(x, z, .6, 0, 1.7)) continue;
      return { x, z, y };
    }
    return null;
  }

  nearestLoot(pos, maxD = 2.6) {
    let best = null, bd = maxD;
    for (const l of this.loot) {
      if (l.taken) continue;
      const d = Math.hypot(pos.x - l.x, pos.z - l.z);
      if (d < bd && Math.abs(pos.y - l.y) < 2.5) { bd = d; best = l; }
    }
    return best;
  }

  nearestLadder(pos) {
    for (const l of this.ladders) {
      const atBase = Math.hypot(pos.x - (l.x + 1.2), pos.z - l.z) < 3.0 && pos.y < 3;
      const atTop = Math.hypot(pos.x - l.topX, pos.z - l.topZ) < 5 && pos.y > l.roofY - 3;
      if (atBase) return { ...l, mode: 'up' };
      if (atTop) return { ...l, mode: 'down' };
    }
    return null;
  }

  update(dt, playerPos) {
    this.time += dt;
    if (this.moon && playerPos) {
      this.moon.position.set(playerPos.x - 70, playerPos.y + 130, playerPos.z - 55);
      this.moon.target.position.set(playerPos.x, playerPos.y, playerPos.z);
      this.moon.target.updateMatrixWorld();
    }
    for (const l of this.flickerLights) {
      const t = this.time * l.speed + l.phase;
      if (l.broken) {
        const flick = Math.sin(t) > .55 ? .12 : (Math.sin(t * 3.7) > .8 ? .4 : 1);
        l.light.intensity = l.base * flick;
      } else l.light.intensity = l.base * (.85 + Math.sin(t) * .15);
    }
    for (const f of this.flames) {
      if (!f.sprite) continue;
      const s = f.base * (0.86 + Math.sin(this.time * 11 + f.base * 8) * .12 + Math.random() * .06);
      f.sprite.scale.set(3.2 * s, 4.4 * s, 1);
      f.sprite.material.opacity = .65 + Math.sin(this.time * 9 + f.base) * .15;
    }
    for (const l of this.loot) if (!l.taken) l.diamond.rotation.y += dt * 1.8;
    if (this.clouds) for (let i = 0; i < this.clouds.length; i++) this.clouds[i].position.x += dt * (1.2 + i * .4);
  }
}
