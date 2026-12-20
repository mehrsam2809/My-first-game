import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { jerseyTexture } from './textures.js';

const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.0 });
const shinyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.75 });

function colored(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

// tapered limb hanging down from origin
function limb(rTop, rMid, rBot, len, seg = 10) {
  const pts = [];
  const N = 8;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = t < 0.5 ? THREE.MathUtils.lerp(rTop, rMid, t * 2) : THREE.MathUtils.lerp(rMid, rBot, (t - 0.5) * 2);
    pts.push(new THREE.Vector2(Math.max(0.001, r * (Math.sin(t * Math.PI) * 0.12 + 0.94)), -t * len));
  }
  // close caps
  pts.unshift(new THREE.Vector2(0.001, 0.01));
  pts.push(new THREE.Vector2(0.001, -len - 0.01));
  return new THREE.LatheGeometry(pts.reverse(), seg);
}


// soft contact shadow / ambient occlusion disc under the feet (grounds players even where the sun shadow is thin)
let blobGeo = null, blobMat = null;
function contactBlob() {
  if (!blobGeo) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,0.85)'); grd.addColorStop(0.45, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c);
    blobGeo = new THREE.PlaneGeometry(0.95, 0.95); blobGeo.rotateX(-Math.PI / 2);
    blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: t, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  }
  const m = new THREE.Mesh(blobGeo, blobMat);
  m.renderOrder = 1;
  return m;
}

const SKINS = ['#f1c7a5', '#e0ac85', '#c98e66', '#a86f4c', '#7d4e33', '#5a3825'];
const HAIRS = ['#1b120c', '#2c1d12', '#4a2f1b', '#6b4a2a', '#111111', '#8a6a3c'];

export class Footballer {
  constructor({ kit, number, name, gk = false, star = false, height = 1.8, skin, hair, seed = 1 }) {
    this.kit = kit; this.number = number; this.name = name; this.gk = gk; this.star = star;
    const rand = (k) => { const s = Math.sin(seed * 91.7 + k * 13.3) * 43758.5; return s - Math.floor(s); };
    this.skin = skin || SKINS[Math.floor(rand(1) * SKINS.length)];
    this.hair = hair || HAIRS[Math.floor(rand(2) * HAIRS.length)];
    this.hairStyle = star ? 'star' : ['short', 'buzz', 'long', 'short', 'bald'][Math.floor(rand(3) * 5)];
    this.beard = !star && rand(4) < 0.35;
    this.root = new THREE.Group();
    this.scale = height / 1.8;
    this.root.scale.setScalar(this.scale);
    this.anim = { phase: rand(5) * 6, speed: 0, action: null, actionT: 0, actionDir: 0, lean: 0, look: 0, y: 0 };
    this.build();
  }

  build() {
    this._parts = [];
    const k = this.kit;
    const shirt = this.gk ? k.gkShirt : k.primary;
    const sleeve = this.gk ? k.gkShirt : (k.pattern === 'halves' ? k.secondary : k.primary);
    const shorts = this.gk ? '#1a1a1a' : (k.shorts || '#ffffff');
    const socks = this.gk ? k.gkShirt : (k.socks || k.primary);
    const boots = this.star ? '#d9b44a' : ['#111111', '#f2f2f2', '#e6332a', '#2a7de1', '#f5d000'][this.number % 5];
    const skin = this.skin;

    this.body = new THREE.Bone();
    this.body.position.y = 0.95;
    this.root.add(this.body);
    this.blob = contactBlob();
    this.root.add(this.blob);

    // pelvis / shorts
    const pel = new THREE.SphereGeometry(0.16, 14, 10); pel.scale(1.12, 0.8, 0.78);
    this._part(this.body, [colored(pel, shorts)]);

    // torso with jersey texture
    this.spine = new THREE.Bone();
    this.spine.position.y = 0.04;
    this.body.add(this.spine);
    const w = this.star ? 1.06 : 1;
    const prof = [
      [0.001, -0.02], [0.145, 0.0], [0.15, 0.08], [0.148, 0.16], [0.162, 0.26], [0.178, 0.34], [0.19 * w, 0.4], [0.17 * w, 0.45], [0.09, 0.49], [0.001, 0.5]
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const torsoG = new THREE.LatheGeometry(prof, 24);
    torsoG.scale(1.05, 1, 0.66);
    // polyester kit: cloth sheen lobe gives the soft bright rim that reads as fabric under floodlights
    const torsoMat = new THREE.MeshPhysicalMaterial({ map: jerseyTexture(this.gk ? { ...k, primary: k.gkShirt, secondary: k.gkShirt, pattern: 'solid', trim: '#222', number: '#111' } : k, this.number, this.star ? this.name : null), roughness: 0.72, sheen: 0.7, sheenRoughness: 0.45, sheenColor: new THREE.Color(0.75, 0.75, 0.75) });
    torsoMat.map.anisotropy = 4;
    this._part(this.spine, [torsoG], 'torso');

    // neck + head
    this.neck = new THREE.Bone(); this.neck.position.y = 0.47; this.spine.add(this.neck);
    const neckG = new THREE.CylinderGeometry(0.05, 0.06, 0.12, 10); neckG.translate(0, 0.05, 0);
    this._part(this.neck, [colored(neckG, skin)]);
    this.head = new THREE.Bone(); this.head.position.y = 0.2; this.neck.add(this.head);
    const headParts = [];
    const hd = new THREE.SphereGeometry(0.105, 20, 16); hd.scale(0.88, 1.08, 1.0); headParts.push(colored(hd, skin));
    const jaw = new THREE.SphereGeometry(0.08, 14, 10); jaw.scale(0.95, 0.8, 1); jaw.translate(0, -0.055, 0.025); headParts.push(colored(jaw, skin));
    const nose = new THREE.ConeGeometry(0.017, 0.045, 6); nose.rotateX(Math.PI / 2 + 0.3); nose.translate(0, -0.005, 0.105); headParts.push(colored(nose, skin));
    for (const sx of [-1, 1]) {
      const ear = new THREE.SphereGeometry(0.025, 8, 6); ear.scale(0.5, 1.1, 0.8); ear.translate(sx * 0.093, 0, 0); headParts.push(colored(ear, skin));
      const eye = new THREE.SphereGeometry(0.012, 8, 6); eye.translate(sx * 0.035, 0.018, 0.094); headParts.push(colored(eye, '#1a1410'));
      const brow = new THREE.BoxGeometry(0.035, 0.008, 0.01); brow.translate(sx * 0.036, 0.04, 0.1); headParts.push(colored(brow, this.hair));
    }
    const mouth = new THREE.BoxGeometry(0.035, 0.006, 0.01); mouth.translate(0, -0.05, 0.1); headParts.push(colored(mouth, '#7a3a30'));
    // hair
    if (this.hairStyle !== 'bald') {
      let hg;
      if (this.hairStyle === 'star') {
        hg = new THREE.SphereGeometry(0.112, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42); hg.scale(0.92, 1.25, 1.02); hg.translate(0, 0.012, -0.004);
        const quiff = new THREE.SphereGeometry(0.07, 12, 8); quiff.scale(1.1, 0.55, 1.1); quiff.translate(0, 0.105, 0.03); headParts.push(colored(quiff, this.hair));
        const sides = new THREE.SphereGeometry(0.108, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.6); sides.scale(0.9, 1.08, 1.0); sides.translate(0, 0.004, -0.01); headParts.push(colored(sides, '#3a2a20'));
      } else if (this.hairStyle === 'long') {
        hg = new THREE.SphereGeometry(0.115, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62); hg.scale(0.95, 1.12, 1.05); hg.translate(0, 0.0, -0.01);
      } else if (this.hairStyle === 'buzz') {
        hg = new THREE.SphereGeometry(0.108, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45); hg.scale(0.9, 1.1, 1.02);
      } else {
        hg = new THREE.SphereGeometry(0.112, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48); hg.scale(0.92, 1.14, 1.04); hg.translate(0, 0.006, -0.004);
      }
      headParts.push(colored(hg, this.hair));
    }
    if (this.beard) {
      const bd = new THREE.SphereGeometry(0.083, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5); bd.scale(0.97, 0.85, 1.02); bd.translate(0, -0.045, 0.026); headParts.push(colored(bd, this.hair));
    }
    this._part(this.head, headParts);

    // arms
    const armSkin = this.gk ? k.gkShirt : skin;
    this.arms = [];
    for (const sx of [-1, 1]) {
      const sh = new THREE.Bone(); sh.position.set(sx * 0.2 * w, 0.41, 0); this.spine.add(sh);
      const upper = [colored(limb(0.05, 0.047, 0.04, 0.29), armSkin)];
      const sl = limb(0.062, 0.058, 0.054, 0.15); upper.push(colored(sl, sleeve));
      const delt = new THREE.SphereGeometry(0.062, 10, 8); upper.push(colored(delt, sleeve));
      if (this.star && sx < 0) { const band = new THREE.CylinderGeometry(0.058, 0.058, 0.05, 12); band.translate(0, -0.12, 0); upper.push(colored(band, '#ffd400')); }
      this._part(sh, upper);
      const el = new THREE.Bone(); el.position.y = -0.29; sh.add(el);
      const fore = [colored(limb(0.04, 0.037, 0.028, 0.26), this.gk ? k.gkShirt : skin)];
      const hand = new THREE.SphereGeometry(this.gk ? 0.058 : 0.042, 10, 8); hand.scale(0.8, 1.2, 0.55); hand.translate(0, -0.3, 0);
      fore.push(colored(hand, this.gk ? '#e8e8e8' : skin));
      this._part(el, fore);
      this.arms.push({ sh, el });
    }

    // legs
    this.legs = [];
    for (const sx of [-1, 1]) {
      const hip = new THREE.Bone(); hip.position.set(sx * 0.095, -0.02, 0); this.body.add(hip);
      const thigh = [colored(limb(0.085, 0.078, 0.052, 0.44), skin)];
      const sh = limb(0.1, 0.095, 0.09, 0.2); thigh.push(colored(sh, shorts));
      this._part(hip, thigh);
      const knee = new THREE.Bone(); knee.position.y = -0.44; hip.add(knee);
      const shin = [colored(limb(0.053, 0.058, 0.036, 0.42), socks)];
      const kneeCap = new THREE.SphereGeometry(0.05, 10, 8); kneeCap.translate(0, -0.01, 0.01); shin.push(colored(kneeCap, skin));
      const tape = new THREE.CylinderGeometry(0.056, 0.056, 0.03, 12); tape.translate(0, -0.06, 0); shin.push(colored(tape, k.trim || '#fff'));
      this._part(knee, shin);
      const ankle = new THREE.Bone(); ankle.position.y = -0.42; knee.add(ankle);
      const boot = new THREE.CapsuleGeometry(0.042, 0.15, 4, 10); boot.rotateX(Math.PI / 2); boot.scale(1, 0.75, 1); boot.translate(0, -0.035, 0.05);
      const sole = new THREE.BoxGeometry(0.08, 0.015, 0.24); sole.translate(0, -0.068, 0.05);
      this._part(ankle, [colored(boot, boots), colored(sole, this.star ? '#f3e2a0' : '#dddddd')], this.star ? 'shiny' : 'body');
      this.legs.push({ hip, knee, ankle });
    }
    this._skin(torsoMat);
  }

  // Every body part rides one bone rigidly. Instead of ~15 separate meshes per player (x2-4 with shadow passes: ~1000 draw
  // calls for 23 players) the parts are merged into 2-3 SkinnedMeshes sharing one skeleton: same look and animation.
  _part(bone, geos, kind = 'body') {
    this._parts.push({ bone, geo: geos.length > 1 ? mergeGeometries(geos, false) : geos[0], kind });
  }

  _skin(torsoMat) {
    this.root.updateMatrixWorld(true);
    const inv = this.root.matrixWorld.clone().invert();
    const bones = [];
    this.root.traverse(o => { if (o.isBone) bones.push(o); });
    const byKind = {};
    const m4 = new THREE.Matrix4();
    for (const p of this._parts) {
      const bi = bones.indexOf(p.bone);
      const g = p.geo.index && p.kind !== 'torso' ? p.geo.toNonIndexed() : p.geo;
      g.applyMatrix4(m4.multiplyMatrices(inv, p.bone.matrixWorld));
      const n = g.attributes.position.count;
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      (byKind[p.kind] ||= []).push(g);
    }
    this._parts = null;
    const skeleton = new THREE.Skeleton(bones);
    for (const kind in byKind) {
      const geo = byKind[kind].length > 1 ? mergeGeometries(byKind[kind], false) : byKind[kind][0];
      const m = new THREE.SkinnedMesh(geo, kind === 'torso' ? torsoMat : kind === 'shiny' ? shinyMat : bodyMat);
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false; // bounds would be stale while animating; 23 players are always near the camera anyway
      this.root.add(m);
      m.bind(skeleton);
    }
  }

  // ------------- Animation -------------
  update(dt) {
    const a = this.anim;
    const sp = a.speed;
    a.phase += dt * Math.PI * (1.1 + Math.min(sp, 9) * 0.27) * (sp > 0.3 ? 1 : 0.35);
    if (a.action) a.actionT += dt;
    this.pose();
  }

  pose() {
    const a = this.anim;
    const sp = a.speed;
    const run = THREE.MathUtils.clamp(sp / 7.5, 0, 1);
    const walk = THREE.MathUtils.clamp(sp / 2, 0, 1);
    const ph = a.phase;
    const L = this.legs, A = this.arms;
    const s = Math.sin(ph), c = Math.cos(ph);
    const amp = 0.25 * walk + 0.6 * run;
    // reset
    this.body.rotation.set(0, 0, 0);
    this.body.position.set(0, 0.95, 0);
    this.spine.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    this.root.position.y = a.y || 0;
    for (const l of [...L]) { l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); l.ankle.rotation.set(0, 0, 0); }
    for (const ar of A) { ar.sh.rotation.set(0, 0, 0); ar.el.rotation.set(0, 0, 0); }

    // locomotion
    L[0].hip.rotation.x = -s * amp;
    L[1].hip.rotation.x = s * amp;
    L[0].knee.rotation.x = Math.max(0, -c) * (0.3 * walk + 1.3 * run) + 0.05;
    L[1].knee.rotation.x = Math.max(0, c) * (0.3 * walk + 1.3 * run) + 0.05;
    L[0].ankle.rotation.x = -0.15 * walk * s;
    L[1].ankle.rotation.x = 0.15 * walk * s;
    A[0].sh.rotation.x = s * (0.25 * walk + 0.6 * run);
    A[1].sh.rotation.x = -s * (0.25 * walk + 0.6 * run);
    A[0].sh.rotation.z = -0.12; A[1].sh.rotation.z = 0.12;
    A[0].el.rotation.x = -0.25 - 1.1 * run; A[1].el.rotation.x = -0.25 - 1.1 * run;
    this.spine.rotation.x = 0.06 + 0.22 * run + (a.lean || 0);
    this.spine.rotation.y = s * 0.12 * run;
    this.body.position.y = 0.95 - 0.04 * run + Math.abs(s) * 0.05 * run;
    // idle breathing / ready stance
    if (sp < 0.3) {
      const b = Math.sin(ph * 2) * 0.015;
      this.spine.rotation.x = 0.08 + b;
      L[0].knee.rotation.x = L[1].knee.rotation.x = 0.12;
      L[0].hip.rotation.x = L[1].hip.rotation.x = -0.06;
      L[0].hip.rotation.z = 0.06; L[1].hip.rotation.z = -0.06;
      A[0].sh.rotation.z = -0.15; A[1].sh.rotation.z = 0.15;
    }
    this.head.rotation.y = a.look || 0;
    this.head.rotation.x = -this.spine.rotation.x * 0.6;
    if (a.action) this.poseAction(a);
    // keep the contact shadow on the ground while jumping, shrinking it with height
    const ry = this.root.position.y;
    this.blob.position.y = (0.012 - ry) / this.scale;
    this.blob.scale.setScalar(Math.max(0.35, 1 - ry * 0.6));
  }

  poseAction(a) {
    const t = a.actionT;
    const L = this.legs, A = this.arms;
    const ease = (x) => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
    switch (a.action) {
      case 'kick': case 'pass': {
        const dur = a.action === 'kick' ? 0.5 : 0.4;
        const k = L[1];
        const wind = a.action === 'kick' ? 0.9 : 0.55;
        if (t < 0.18) { k.hip.rotation.x = wind * ease(t / 0.18); k.knee.rotation.x = 1.4 * ease(t / 0.18); }
        else if (t < 0.3) { const u = ease((t - 0.18) / 0.12); k.hip.rotation.x = wind - (wind + 1.1) * u; k.knee.rotation.x = 1.4 - 1.35 * u; }
        else { const u = ease((t - 0.3) / (dur - 0.3)); k.hip.rotation.x = -1.1 + 1.1 * u; k.knee.rotation.x = 0.05 + 0.2 * u; }
        L[0].knee.rotation.x = 0.25;
        A[0].sh.rotation.z = -0.8; A[1].sh.rotation.z = 0.5; A[0].sh.rotation.x = -0.3;
        this.spine.rotation.x = t < 0.3 ? -0.05 : 0.15;
        this.spine.rotation.y = -0.25;
        if (t > dur) a.action = null;
        break;
      }
      case 'tackle': {
        const u = ease(t / 0.15), out = t > 0.55 ? ease((t - 0.55) / 0.3) : 0;
        this.body.rotation.x = (-1.15 * u) * (1 - out);
        this.body.position.y = 0.95 - 0.62 * u * (1 - out);
        L[1].hip.rotation.x = -1.2 * u * (1 - out); L[0].knee.rotation.x = 1.3 * u * (1 - out);
        A[0].sh.rotation.z = -1.2 * u; A[1].sh.rotation.z = 0.9 * u;
        if (t > 0.85) a.action = null;
        break;
      }
      case 'dive': {
        const u = ease(t / 0.25), out = t > 0.9 ? ease((t - 0.9) / 0.4) : 0;
        const d = a.actionDir;
        this.body.rotation.z = -d * 1.35 * u * (1 - out);
        this.body.position.y = 0.95 + (Math.sin(Math.min(1, t / 0.6) * Math.PI) * 0.55 - 0.45 * u) * (1 - out);
        A[0].sh.rotation.z = -2.8 * u; A[1].sh.rotation.z = 2.8 * u;
        L[0].hip.rotation.z = 0.3 * u; L[1].hip.rotation.z = -0.3 * u;
        if (t > 1.3) a.action = null;
        break;
      }
      case 'catch': {
        A[0].sh.rotation.x = -1.2; A[1].sh.rotation.x = -1.2; A[0].el.rotation.x = -0.9; A[1].el.rotation.x = -0.9;
        A[0].sh.rotation.z = 0.15; A[1].sh.rotation.z = -0.15;
        if (t > 0.6 && !a.hold) a.action = null;
        break;
      }
      case 'header': {
        const u = Math.sin(Math.min(1, t / 0.6) * Math.PI);
        this.root.position.y = u * 0.55;
        this.spine.rotation.x = t < 0.3 ? -0.3 : 0.45;
        A[0].sh.rotation.z = -0.9; A[1].sh.rotation.z = 0.9;
        L[0].knee.rotation.x = 0.8; L[1].knee.rotation.x = 0.6;
        if (t > 0.6) a.action = null;
        break;
      }
      case 'bicycle': {
        const T = 1.1;
        const u = Math.min(1, t / T);
        this.root.position.y = Math.sin(u * Math.PI) * 1.15;
        this.body.rotation.x = -u * Math.PI * 1.05 * (u < 0.75 ? 1 : 1 - (u - 0.75) * 1.4);
        const scis = Math.sin(u * Math.PI * 2.2);
        L[0].hip.rotation.x = -1.2 + scis * 0.9; L[1].hip.rotation.x = -1.6 - scis * 0.9;
        L[0].knee.rotation.x = 0.4; L[1].knee.rotation.x = 0.1;
        A[0].sh.rotation.z = -1.4; A[1].sh.rotation.z = 1.4;
        if (t > T + 0.5) a.action = null;
        break;
      }
      case 'stepover': {
        const u = t / 0.6;
        const k = Math.floor(u * 2) % 2;
        const leg = L[k];
        leg.hip.rotation.z = (k ? -1 : 1) * Math.sin((u * 2 % 1) * Math.PI) * 0.6;
        leg.hip.rotation.x = -0.4;
        this.spine.rotation.z = (k ? 1 : -1) * 0.2;
        A[0].sh.rotation.z = -0.6; A[1].sh.rotation.z = 0.6;
        if (t > 0.6) a.action = null;
        break;
      }
      case 'siu': {
        // run-up crouch, jump with half spin, legendary landing
        if (t < 0.3) {
          const u = ease(t / 0.3);
          this.body.position.y = 0.95 - 0.2 * u;
          L[0].knee.rotation.x = L[1].knee.rotation.x = 0.8 * u;
          L[0].hip.rotation.x = L[1].hip.rotation.x = -0.5 * u;
          A[0].sh.rotation.x = A[1].sh.rotation.x = 0.6 * u;
        } else if (t < 0.95) {
          const u = (t - 0.3) / 0.65;
          this.root.position.y = Math.sin(u * Math.PI) * 0.85;
          this.body.rotation.y = ease(u) * Math.PI;
          L[0].knee.rotation.x = 0.5; L[1].knee.rotation.x = 0.7;
          L[0].hip.rotation.z = 0.15; L[1].hip.rotation.z = -0.15;
          A[0].sh.rotation.x = -2.6 * Math.sin(u * Math.PI); A[1].sh.rotation.x = -2.6 * Math.sin(u * Math.PI);
        } else {
          const u = ease((t - 0.95) / 0.15);
          this.body.rotation.y = Math.PI;
          this.body.position.y = 0.95 - 0.12 * u;
          L[0].hip.rotation.z = 0.42 * u; L[1].hip.rotation.z = -0.42 * u;
          L[0].knee.rotation.x = L[1].knee.rotation.x = 0.25 * u;
          A[0].sh.rotation.z = -0.75 * u; A[1].sh.rotation.z = 0.75 * u;
          A[0].sh.rotation.x = A[1].sh.rotation.x = 0.35 * u;
          A[0].el.rotation.x = A[1].el.rotation.x = -0.1;
          this.spine.rotation.x = -0.32 * u;
          this.head.rotation.x = -0.35 * u;
        }
        if (t > 4) a.action = null;
        break;
      }
      case 'celebrate': {
        A[0].sh.rotation.z = -1.45; A[1].sh.rotation.z = 1.45;
        this.spine.rotation.z = Math.sin(t * 3) * 0.25;
        this.body.rotation.z = Math.sin(t * 3) * 0.15;
        if (t > 4) a.action = null;
        break;
      }
      case 'cheer': {
        const j = Math.abs(Math.sin(t * 6));
        this.root.position.y = j * 0.25;
        A[0].sh.rotation.z = -2.6; A[1].sh.rotation.z = 2.6;
        A[0].el.rotation.x = A[1].el.rotation.x = -0.2;
        if (t > 4) a.action = null;
        break;
      }
      case 'sad': {
        this.spine.rotation.x = 0.35; this.head.rotation.x = 0.5;
        A[0].sh.rotation.z = -0.5; A[1].sh.rotation.z = 0.5; A[0].el.rotation.x = A[1].el.rotation.x = -1.4;
        A[0].sh.rotation.x = A[1].sh.rotation.x = 0.4;
        if (t > 4) a.action = null;
        break;
      }
      case 'throw': {
        const u = ease(t / 0.4);
        A[0].sh.rotation.x = A[1].sh.rotation.x = -2.8 + u * 1.6;
        A[0].el.rotation.x = A[1].el.rotation.x = -0.6 * (1 - u);
        this.spine.rotation.x = -0.2 + 0.4 * u;
        if (t > 0.6) a.action = null;
        break;
      }
    }
  }

  setAction(name, dir = 0) {
    this.anim.action = name; this.anim.actionT = 0; this.anim.actionDir = dir;
  }
}
