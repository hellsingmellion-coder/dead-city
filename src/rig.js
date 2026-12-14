import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, lerp } from './utils.js';

const BONE_DEFS = [
  ['hips', null, [0, 0.92, 0]],
  ['spine', 'hips', [0, 0.13, 0]],
  ['chest', 'spine', [0, 0.15, 0]],
  ['neck', 'chest', [0, 0.30, 0]],
  ['head', 'neck', [0, 0.09, 0]],
  ['shoulderL', 'chest', [0.25, 0.26, 0]],
  ['upperArmL', 'shoulderL', [0.02, -0.02, 0]],
  ['lowerArmL', 'upperArmL', [0, -0.27, 0]],
  ['handL', 'lowerArmL', [0, -0.26, 0]],
  ['shoulderR', 'chest', [-0.25, 0.26, 0]],
  ['upperArmR', 'shoulderR', [-0.02, -0.02, 0]],
  ['lowerArmR', 'upperArmR', [0, -0.27, 0]],
  ['handR', 'lowerArmR', [0, -0.26, 0]],
  ['thighL', 'hips', [0.115, -0.04, 0]],
  ['shinL', 'thighL', [0, -0.44, 0]],
  ['footL', 'shinL', [0, -0.43, 0]],
  ['thighR', 'hips', [-0.115, -0.04, 0]],
  ['shinR', 'thighR', [0, -0.44, 0]],
  ['footR', 'shinR', [0, -0.43, 0]]
];
const BONE_INDEX = Object.fromEntries(BONE_DEFS.map((b, i) => [b[0], i]));

function colorAttr(geo, hex) {
  const c = new THREE.Color(hex);
  const arr = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}
function skinAttr(geo, boneName) {
  const n = geo.attributes.position.count;
  const idx = new Uint16Array(n * 4); const w = new Float32Array(n * 4);
  const bi = BONE_INDEX[boneName];
  for (let i = 0; i < n; i++) { idx[i * 4] = bi; w[i * 4] = 1; }
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4));
}

function part(list, geo, boneName, hex, pos = [0, 0, 0], rot = [0, 0, 0]) {
  geo.translate(pos[0], pos[1], pos[2]);
  if (rot[0]) geo.rotateX(rot[0]);
  if (rot[1]) geo.rotateY(rot[1]);
  if (rot[2]) geo.rotateZ(rot[2]);
  colorAttr(geo, hex);
  skinAttr(geo, boneName);
  geo.clearGroups();
  list.push(geo);
}

function box(list, bone, hex, w, h, d, pos, rot) {
  part(list, new THREE.BoxGeometry(w, h, d), bone, hex, pos, rot);
}
function ball(list, bone, hex, r, pos, seg = 6) {
  part(list, new THREE.SphereGeometry(r, seg, Math.max(4, seg - 2)), bone, hex, pos);
}

const PLAYER_PALETTE = {
  skin: 0xc39a7c, skinDark: 0x9c745b, jacket: 0x2f4b46, jacketDark: 0x223833,
  pants: 0x252d33, boot: 0x16191b, shirt: 0x7d5f3b, hair: 0x211b16,
  pack: 0x40402f, accent: 0xd18445, metal: 0x3b4142, blood: 0x5a1a1a
};
const Z_PALETTES = [
  { skin: 0x7f8d66, skinDark: 0x5f6d4c, jacket: 0x4b4a3c, jacketDark: 0x34342b, pants: 0x303430, boot: 0x191b18, shirt: 0x6b5c49, hair: 0x2b251d, pack: 0x3a382c, accent: 0x761f21, metal: 0x343a36, blood: 0x641717 },
  { skin: 0x9a7a60, skinDark: 0x755844, jacket: 0x712e29, jacketDark: 0x4e211e, pants: 0x2d3032, boot: 0x181a1b, shirt: 0x8a3d2c, hair: 0x2a211b, pack: 0x3b3228, accent: 0x8b1e20, metal: 0x383c3d, blood: 0x5b1414 },
  { skin: 0x5d685e, skinDark: 0x454d46, jacket: 0x36413d, jacketDark: 0x222b28, pants: 0x2a2e2c, boot: 0x171a19, shirt: 0x4c5550, hair: 0x242a26, pack: 0x2f342f, accent: 0x51635b, metal: 0x5b6660, blood: 0x5f1717 },
  { skin: 0x8a5b4b, skinDark: 0x633f34, jacket: 0x43312a, jacketDark: 0x2c211d, pants: 0x2d2a26, boot: 0x161514, shirt: 0x593f31, hair: 0x241d18, pack: 0x3d2f26, accent: 0x77251f, metal: 0x3a3a35, blood: 0x651616 },
  { skin: 0x72805d, skinDark: 0x525e42, jacket: 0x474c3c, jacketDark: 0x30342a, pants: 0x353830, boot: 0x181a18, shirt: 0x5f6444, hair: 0x28271e, pack: 0x35362a, accent: 0x6d1e1e, metal: 0x343a36, blood: 0x641717 },
  { skin: 0x647b4c, skinDark: 0x455732, jacket: 0x3c4b2c, jacketDark: 0x29351f, pants: 0x2e3328, boot: 0x171a16, shirt: 0x4e5b33, hair: 0x272a1c, pack: 0x303626, accent: 0x79a52e, metal: 0x3b4535, blood: 0x4d6618 },
  { skin: 0x6c4c40, skinDark: 0x4a332a, jacket: 0x3d2a24, jacketDark: 0x271b18, pants: 0x2b2521, boot: 0x151312, shirt: 0x4d352b, hair: 0x1e1916, pack: 0x382a23, accent: 0x8a2b1e, metal: 0x46403a, blood: 0x5c1515 }
];

const geoCache = new Map();

function buildGeometry(kind, variant) {
  const key = `${kind}_${variant}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const z = kind !== 'player';
  const p = kind === 'player' ? PLAYER_PALETTE : Z_PALETTES[variant] || Z_PALETTES[0];
  const bulky = z && variant === 2 ? 1.22 : z && variant === 3 ? 1.34 : 1;
  const boss = z && variant === 6;
  const g = [];
  const torsoW = 0.44 * bulky * (boss ? 1.25 : 1);

  // pelvis + torso
  box(g, 'hips', p.pants, 0.36 * bulky, 0.24, 0.25 * bulky, [0, 0.93, 0]);
  box(g, 'spine', p.jacketDark, 0.39 * bulky, 0.28, 0.23, [0, 1.06, 0]);
  box(g, 'chest', p.jacket, torsoW, 0.36, 0.26 * bulky, [0, 1.28, 0]);
  box(g, 'chest', p.shirt, torsoW * 0.45, 0.30, 0.265 * bulky, [0, 1.27, 0.006]);
  box(g, 'chest', p.metal, torsoW * 0.72, 0.055, 0.27, [0, 1.14, 0.01]); // belt
  // shoulders
  ball(g, 'shoulderL', p.jacket, 0.105 * bulky, [0.25, 1.44, 0]);
  ball(g, 'shoulderR', p.jacket, 0.105 * bulky, [-0.25, 1.44, 0]);
  // head
  box(g, 'neck', p.skin, 0.13, 0.12, 0.13, [0, 1.49, 0]);
  box(g, 'head', p.skin, 0.235, 0.255, 0.235, [0, 1.66, 0]);
  box(g, 'head', p.skinDark, 0.20, 0.07, 0.02, [0, 1.605, 0.125]); // jaw shadow
  box(g, 'head', p.hair, 0.245, 0.11, 0.245, [0, 1.755, -0.008]);
  box(g, 'head', p.hair, 0.245, 0.16, 0.05, [0, 1.69, -0.12]);
  if (z) {
    box(g, 'head', p.blood, 0.05, 0.14, 0.02, [0.065, 1.64, 0.122], [0, 0, 0.25]);
    box(g, 'chest', p.blood, 0.08, 0.20, 0.02, [-0.10, 1.28, 0.136]);
  }
  // arms
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    box(g, `upperArm${side}`, p.jacket, 0.12 * bulky, 0.29, 0.125, [0, 1.30, 0]);
    box(g, `lowerArm${side}`, p.skin, 0.10, 0.27, 0.105, [0, 1.03, 0]);
    box(g, `hand${side}`, p.skinDark, 0.095, 0.12, 0.10, [0, 0.865, 0]);
    if (z) box(g, `upperArm${side}`, p.blood, 0.06, 0.10, 0.02, [s * 0.035, 1.26, 0.07]);
  }
  // legs
  for (const side of ['L', 'R']) {
    box(g, `thigh${side}`, p.pants, 0.15 * bulky, 0.44, 0.17, [0, 0.70, 0]);
    box(g, `shin${side}`, p.pants, 0.135, 0.41, 0.15, [0, 0.255, 0]);
    box(g, `foot${side}`, p.boot, 0.15, 0.115, 0.27, [0, 0.06, 0.055]);
  }
  if (z) {
    // exposed ribs / wounds
    box(g, 'chest', p.blood, 0.16, 0.13, 0.02, [0.12, 1.20, 0.132]);
    box(g, 'spine', p.blood, 0.09, 0.16, 0.02, [-0.1, 1.08, 0.12]);
    box(g, 'head', p.blood, 0.02, 0.09, 0.16, [-0.12, 1.68, 0]);
  }
  if (variant === 2 && z) {
    // armored plates + helmet
    box(g, 'chest', p.metal, 0.50, 0.32, 0.10, [0, 1.28, 0.19]);
    box(g, 'chest', p.metal, 0.44, 0.16, 0.10, [0, 1.08, -0.19]);
    box(g, 'head', p.metal, 0.27, 0.20, 0.28, [0, 1.69, 0]);
    box(g, 'shoulderL', p.metal, 0.20, 0.12, 0.22, [0.27, 1.45, 0]);
    box(g, 'shoulderR', p.metal, 0.20, 0.12, 0.22, [-0.27, 1.45, 0]);
    box(g, 'thighL', p.metal, 0.18, 0.20, 0.20, [0.115, 0.72, 0.02]);
    box(g, 'thighR', p.metal, 0.18, 0.20, 0.20, [-0.115, 0.72, 0.02]);
  }
  if (variant === 3 && z) {
    // brute hump + spikes
    box(g, 'chest', p.skinDark, 0.46, 0.28, 0.26, [0, 1.47, -0.10], [0.12, 0, 0]);
    box(g, 'chest', p.blood, 0.30, 0.10, 0.03, [0, 1.25, 0.16]);
    box(g, 'upperArmL', p.skinDark, 0.16, 0.34, 0.16, [0, 1.29, 0]);
    box(g, 'upperArmR', p.skinDark, 0.16, 0.34, 0.16, [0, 1.29, 0]);
    box(g, 'head', p.skinDark, 0.28, 0.24, 0.28, [0, 1.67, 0.02]);
  }
  if (boss) {
    box(g, 'chest', p.skinDark, 0.62, 0.40, 0.34, [0, 1.30, 0]);
    box(g, 'chest', p.accent, 0.24, 0.24, 0.05, [0, 1.26, 0.18]);
    for (let i = 0; i < 5; i++) {
      const a = -0.5 + i * 0.25;
      box(g, 'chest', 0x2a201b, 0.06, 0.22, 0.06, [Math.sin(a) * 0.22, 1.53, -0.13 - Math.cos(a) * 0.08], [0.4, 0, a * 0.4]);
    }
    box(g, 'head', 0x2a201b, 0.30, 0.10, 0.30, [0, 1.80, 0]);
  }
  if (kind === 'player') {
    // survivor loadout: scarf, pack, holster, strap
    box(g, 'neck', p.accent, 0.26, 0.10, 0.24, [0, 1.50, 0.015]);
    box(g, 'chest', p.pack, 0.34, 0.42, 0.17, [0, 1.24, -0.21]);
    box(g, 'chest', p.pack, 0.28, 0.10, 0.22, [0, 1.46, -0.20]);
    box(g, 'chest', p.metal, 0.05, 0.38, 0.03, [0.14, 1.26, 0.14], [0, 0, 0.42]);
    box(g, 'hips', p.pack, 0.13, 0.18, 0.10, [0.22, 0.92, 0.03]);
    box(g, 'thighR', p.pack, 0.12, 0.18, 0.13, [-0.16, 0.70, 0.05]);
    box(g, 'chest', p.accent, 0.10, 0.04, 0.03, [0.11, 1.36, 0.145]);
  }

  const merged = mergeGeometries(g, false);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.06 });
  mat.flatShading = true;
  merged.computeBoundingSphere();
  if (merged.boundingSphere) merged.boundingSphere.radius = boss ? 4 : 2.6;
  const result = { geometry: merged, material: mat };
  geoCache.set(key, result);
  return result;
}

export function createHumanoid(kind = 'player', variant = 0) {
  const { geometry, material } = buildGeometry(kind, variant);
  const bones = [];
  const byName = {};
  for (const [name, parent, pos] of BONE_DEFS) {
    const b = new THREE.Bone();
    b.name = name;
    b.position.set(pos[0], pos[1], pos[2]);
    const p = parent ? byName[parent] : null;
    if (p) p.add(b);
    byName[name] = b;
    bones.push(b);
  }
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.add(byName.hips);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  mesh.bind(skeleton);
  byName.hips.position.set(0, 0.92, 0);

  const group = new THREE.Group();
  group.add(mesh);

  // glowing eyes for infected
  let eyes = null;
  if (kind !== 'player') {
    const eyeMat = new THREE.MeshBasicMaterial({ color: variant === 5 ? 0x9cff4a : variant === 6 ? 0xff3a24 : variant === 1 ? 0xffb347 : 0xd6e37a });
    const eg = new THREE.SphereGeometry(0.018, 5, 4);
    const eL = new THREE.Mesh(eg, eyeMat); eL.position.set(0.052, 1.675, 0.121);
    const eR = new THREE.Mesh(eg, eyeMat); eR.position.set(-0.052, 1.675, 0.121);
    eyes = new THREE.Group(); eyes.add(eL, eR);
    eyes.name = 'eyes';
    byName.head.add(eyes);
    eyes.position.set(0, 0, 0);
    // bone-local position: head box offset relative to head bone pivot
    eL.position.set(0.052, 0.105, 0.121);
    eR.position.set(-0.052, 0.105, 0.121);
  }

  const socket = new THREE.Object3D();
  socket.name = 'weaponSocket';
  socket.position.set(0.15, 0.12, 0.23);
  byName.chest.add(socket);

  // Star badge / player flashlight
  if (kind === 'player') {
    const light = new THREE.SpotLight(0xffe2b0, 26, 38, 0.56, 0.5, 1.15);
    light.position.set(0.12, 1.3, 0.22);
    light.target.position.set(0.12, 0.7, 8);
    group.add(light, light.target);
    const flash = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.09, 8), new THREE.MeshStandardMaterial({ color: 0x303432, metalness: 0.6, roughness: 0.4 }));
    flash.rotation.x = Math.PI / 2; flash.position.set(0.11, 1.35, 0.16);
    byName.chest.add(flash);
  }

  const rig = {
    kind, variant, group, mesh, skeleton, bones, byName, socket, eyes,
    root: group, time: Math.random() * 10, phase: Math.random() * 6,
    hipsBaseY: 0.92, crawl: variant === 4, restChestX: 0
  };
  // rest defaults held for animation blending
  animateRig(rig, 0.016, { moveSpeed: 0, aim: 0 });
  return rig;
}

function dEuler(bone, x, y, z, rate, dt) {
  bone.rotation.x = damp(bone.rotation.x, x, rate, dt);
  bone.rotation.y = damp(bone.rotation.y, y, rate, dt);
  bone.rotation.z = damp(bone.rotation.z, z, rate, dt);
}

// params: {moveSpeed, aim, attack, reload, melee, hurt, rage, slide, actionT, dead, idle}
export function animateRig(rig, dt, p) {
  const B = rig.byName;
  const time = (rig.time += dt);
  const moving = clamp(p.moveSpeed || 0, 0, 10);
  const walkN = clamp(moving / 5, 0, 1.4);
  const runN = clamp(moving / 8.5, 0, 1.2);
  const aim = clamp(p.aim || 0, 0, 1);
  const attack = clamp(p.attack || 0, 0, 1);
  const crawl = rig.crawl && !p.dead;
  const rate = p.dead ? 18 : 11;
  const phase = (rig.phase += dt * (1.4 + moving * 1.75));
  const sw = Math.sin(phase) * (0.18 + 0.55 * (moving / 7));
  const sw2 = Math.cos(phase) * (0.10 + 0.25 * (moving / 7));

  let hipsX = 0, hipsY = rig.hipsBaseY, hipsZ = 0, hipsRotX = 0, hipsRotZ = 0;
  let spineX = 0.04 + runN * 0.12, chestX = 0.02 + runN * 0.08;
  let headX = -0.03;

  if (rig.kind !== 'player') {
    // shambling infected
    hipsRotZ = Math.sin(time * 1.7) * 0.06;
    spineX += 0.10;
    chestX += 0.10 + (p.hunch || 0);
    headX = -0.18 + Math.sin(time * 2.2) * 0.05;
  }
  if (crawl) {
    hipsY = 0.31; hipsRotX = 1.25; spineX = -0.18; chestX = -0.18; headX = -0.42;
    hipsRotZ = Math.sin(time * 4.2) * 0.08;
  }
  if (p.slide) { hipsY = 0.5; hipsRotX = 0.35; spineX = 0.3; }
  if (attack > 0.01) {
    // lunge with both arms forward, jaw high
    const a = attack;
    B.upperArmL.rotation.x = damp(B.upperArmL.rotation.x, -1.15 - a * 0.55, 14, dt);
    B.upperArmR.rotation.x = damp(B.upperArmR.rotation.x, -1.15 - a * 0.55, 14, dt);
    B.upperArmL.rotation.z = damp(B.upperArmL.rotation.z, 0.35, 14, dt);
    B.upperArmR.rotation.z = damp(B.upperArmR.rotation.z, -0.35, 14, dt);
    B.lowerArmL.rotation.x = damp(B.lowerArmL.rotation.x, -0.45 - a * 0.3, 14, dt);
    B.lowerArmR.rotation.x = damp(B.lowerArmR.rotation.x, -0.45 - a * 0.3, 14, dt);
    chestX += 0.2 * a;
    hipsY -= 0.04 * a;
    hipsRotX = 0.05 * a;
  }

  // Legs
  const legAmp = crawl ? 0.24 : 0.16 + 0.52 * walkN;
  B.thighL.rotation.x = damp(B.thighL.rotation.x, crawl ? -0.9 + Math.sin(phase) * 0.2 : sw * 1.02, rate, dt);
  B.thighR.rotation.x = damp(B.thighR.rotation.x, crawl ? -0.7 - Math.sin(phase) * 0.2 : -sw * 1.02, rate, dt);
  B.thighL.rotation.z = damp(B.thighL.rotation.z, crawl ? -0.25 : 0.03, rate, dt);
  B.thighR.rotation.z = damp(B.thighR.rotation.z, crawl ? 0.25 : -0.03, rate, dt);
  B.shinL.rotation.x = damp(B.shinL.rotation.x, crawl ? -0.2 : Math.max(0, -sw * 1.7) + 0.06, rate, dt);
  B.shinR.rotation.x = damp(B.shinR.rotation.x, crawl ? -0.2 : Math.max(0, sw * 1.7) + 0.06, rate, dt);
  B.footL.rotation.x = damp(B.footL.rotation.x, crawl ? 0.3 : -sw * 0.35, rate, dt);
  B.footR.rotation.x = damp(B.footR.rotation.x, crawl ? 0.3 : sw * 0.35, rate, dt);
  B.hips.rotation.y = damp(B.hips.rotation.y, sw * 0.07, rate, dt);

  // torso
  B.hips.position.y = damp(B.hips.position.y, hipsY, 9, dt);
  B.hips.rotation.x = damp(B.hips.rotation.x, hipsRotX, rate, dt);
  B.hips.rotation.z = damp(B.hips.rotation.z, hipsRotZ + (p.hurt ? 0.18 : 0), rate, dt);
  B.spine.rotation.x = damp(B.spine.rotation.x, spineX, 9, dt);
  B.spine.rotation.z = damp(B.spine.rotation.z, crawl ? 0 : -sw2 * 0.05, 9, dt);
  B.chest.rotation.x = damp(B.chest.rotation.x, chestX + (p.recoil || 0) * 0.05, 12, dt);
  B.chest.rotation.z = damp(B.chest.rotation.z, aim * 0.05, 10, dt);
  B.neck.rotation.x = damp(B.neck.rotation.x, -chestX * 0.4, 9, dt);
  B.head.rotation.x = damp(B.head.rotation.x, headX - aim * 0.10 + (attack > 0 ? -0.3 : 0), rate, dt);
  B.head.rotation.y = damp(B.head.rotation.y, (p.look || 0) + Math.sin(time * 1.3) * 0.04, 6, dt);
  B.head.rotation.z = damp(B.head.rotation.z, p.dead ? 0.4 : Math.sin(time * 0.9 + 2) * 0.02, 6, dt);

  // arms (skip if attacking; already posed above)
  if (attack <= 0.01) {
    if (crawl) {
      B.upperArmL.rotation.x = damp(B.upperArmL.rotation.x, -1.9 + Math.sin(time * 4.5) * 0.45, 12, dt);
      B.upperArmR.rotation.x = damp(B.upperArmR.rotation.x, -1.9 - Math.sin(time * 4.5) * 0.45, 12, dt);
      B.upperArmL.rotation.z = damp(B.upperArmL.rotation.z, 0.6, 10, dt);
      B.upperArmR.rotation.z = damp(B.upperArmR.rotation.z, -0.6, 10, dt);
      B.lowerArmL.rotation.x = damp(B.lowerArmL.rotation.x, -0.9, 10, dt);
      B.lowerArmR.rotation.x = damp(B.lowerArmR.rotation.x, -0.9, 10, dt);
    } else {
      // base pose + locomotion swing
      let aLx = sw * 0.85, aRx = -sw * 0.85;
      let aLz = 0.10, aRz = -0.10;
      let lLx = -0.25, lRx = -0.25;
      // aim down sights
      if (aim > 0) {
        aLx = lerp(aLx, -1.50, aim); aRx = lerp(aRx, -1.34, aim);
        aLz = lerp(aLz, 0.62, aim); aRz = lerp(aRz, -0.20, aim);
        lLx = lerp(lLx, -0.20, aim); lRx = lerp(lRx, -0.30, aim);
      }
      // reloading motion: support hand to chest, weapon tips down
      if (p.reload > 0) {
        const r = Math.sin(clamp(p.reload, 0, 1) * Math.PI);
        aLx = lerp(aLx, -0.45, r); aRx = lerp(aRx, 0.35, r);
        aLz = lerp(aLz, 0.40, r); aRz = lerp(aRz, -0.25, r);
        lLx = lerp(lLx, -1.6, r); lRx = lerp(lRx, -0.45, r);
        chestX += r * 0.1;
      }
      // rage shaking
      if (p.rage > 0) { aLx += Math.sin(time * 22) * 0.05; aRx += Math.cos(time * 22) * 0.05; }
      B.upperArmL.rotation.x = damp(B.upperArmL.rotation.x, aLx, rate, dt);
      B.upperArmR.rotation.x = damp(B.upperArmR.rotation.x, aRx, rate, dt);
      B.upperArmL.rotation.z = damp(B.upperArmL.rotation.z, aLz, rate, dt);
      B.upperArmR.rotation.z = damp(B.upperArmR.rotation.z, aRz, rate, dt);
      B.lowerArmL.rotation.x = damp(B.lowerArmL.rotation.x, lLx, rate, dt);
      B.lowerArmR.rotation.x = damp(B.lowerArmR.rotation.x, lRx, rate, dt);
      B.handL.rotation.x = damp(B.handL.rotation.x, 0, rate, dt);
      B.handR.rotation.x = damp(B.handR.rotation.x, p.melee ? -0.6 : 0, rate, dt);
    }
  }

  // melee swing overrides right arm briefly
  if (p.melee > 0) {
    const m = p.melee;
    const swing = Math.sin((1 - m) * Math.PI);
    B.upperArmR.rotation.x = damp(B.upperArmR.rotation.x, -1.2 - swing * 1.5, 22, dt);
    B.upperArmR.rotation.z = damp(B.upperArmR.rotation.z, -0.5 + swing * 0.9, 22, dt);
    B.lowerArmR.rotation.x = damp(B.lowerArmR.rotation.x, -0.7 + swing * 0.6, 22, dt);
    B.chest.rotation.y = damp(B.chest.rotation.y, -swing * 0.5, 18, dt);
  } else {
    B.chest.rotation.y = damp(B.chest.rotation.y, 0, 12, dt);
  }

  // death pose
  if (p.dead) {
    B.hips.position.y = damp(B.hips.position.y, 0.25, 6, dt);
    B.hips.rotation.z = damp(B.hips.rotation.z, 1.3, 5, dt);
    B.chest.rotation.x = damp(B.chest.rotation.x, 0.4, 5, dt);
    B.head.rotation.x = damp(B.head.rotation.x, 0.7, 5, dt);
  }

  // neck scarf inherited; spine breathing
  if (!p.dead) B.chest.position.y = 0.15 + Math.sin(time * 2) * 0.003;
}
