import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
// photo-real grass blade detail (AI generated, tileable), multiplied over the painted stripes + lines
let grassDetailTex = null;
function addGrassDetail(mat) {
  if (!grassDetailTex) {
    grassDetailTex = new THREE.TextureLoader().load('assets/grass_detail.jpg');
    grassDetailTex.wrapS = grassDetailTex.wrapT = THREE.RepeatWrapping;
    grassDetailTex.colorSpace = THREE.NoColorSpace;
    grassDetailTex.anisotropy = 16; // clamped to the GPU max by three; keeps the grass crisp at broadcast-camera grazing angles
  }
  if (mat.map) mat.map.anisotropy = 16;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGrass = { value: grassDetailTex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform sampler2D uGrass;\nvarying vec3 vPW;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float gd1 = texture2D(uGrass, vMapUv * vec2(60.0, 40.0)).r;
      float gd2 = texture2D(uGrass, vMapUv * vec2(13.0, 8.7) + 0.37).r;
      float gd = (gd1 * 0.7 + gd2 * 0.3) * 2.0;
      diffuseColor.rgb *= mix(1.0, gd, 0.6);
      // mowing stripes: blades in neighbouring 5 m strips lean opposite ways, so their brightness flips with the view direction
      vec3 gV = normalize(cameraPosition - vPW);
      float gStripe = mod(floor(vMapUv.x * 24.0), 2.0) * 2.0 - 1.0;
      diffuseColor.rgb *= 1.0 + 0.12 * gStripe * clamp(gV.x * 1.5, -1.0, 1.0);
      // at grazing angles you see blade sides: lighter, slightly yellower, less saturated
      float gGraze = pow(1.0 - clamp(gV.y, 0.0, 1.0), 3.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(0.95, 1.08, 0.7), gGraze * 0.3);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + (1.0 - gd) * 0.18, 0.3, 1.0);`);
  };
}
import { pitchTexture, netTexture, ledTexture, seatTexture, canvasTexture, rng } from './textures.js';

export const STADIUMS = {
  seyrantepe: {
    id: 'seyrantepe', name: 'RAMS Park', district: 'Seyrantepe, Sarıyer', capacity: '52.000',
    home: { name: 'Galatasaray', short: 'GS', kit: { primary: '#a8072f', secondary: '#f9b21a', pattern: 'halves', trim: '#f9b21a', number: '#ffffff', shorts: '#ffffff', socks: '#a8072f' } },
    colors: ['#a8072f', '#f9b21a'], seat: ['#9a1530', '#f3b11c'], shape: 7, A: 60, B: 41, tiers: [[3, 30, 1.2, 13], [34, 56, 17, 37]], roofH: 46, roofIn: 12, roof: 0xf2f2f2, facade: 0xb81c33, crowdMosaic: 'GALATASARAY',
  },
  kadikoy: {
    id: 'kadikoy', name: 'Şükrü Saracoğlu Stadyumu', district: 'Kadıköy', capacity: '47.000',
    home: { name: 'Fenerbahçe', short: 'FB', kit: { primary: '#ffe000', secondary: '#0a2a6e', pattern: 'stripes', trim: '#0a2a6e', number: '#0a2a6e', shorts: '#ffffff', socks: '#0a2a6e' } },
    colors: ['#ffe000', '#0a2a6e'], seat: ['#e9cf10', '#123a8a'], shape: 9, A: 58, B: 40, tiers: [[3, 27, 1.2, 15], [30, 50, 19, 40]], roofH: 47, roofIn: 8, roof: 0x24324a, facade: 0x173a7a, crowdMosaic: 'FENERBAHÇE',
  },
  dolmabahce: {
    id: 'dolmabahce', name: 'Tüpraş Stadyumu', district: 'Beşiktaş', capacity: '42.000',
    home: { name: 'Beşiktaş', short: 'BJK', kit: { primary: '#111111', secondary: '#f4f4f4', pattern: 'stripes', trim: '#f4f4f4', number: '#ffffff', shorts: '#111111', socks: '#111111' } },
    colors: ['#111111', '#f4f4f4'], seat: ['#1b1b1b', '#efefef'], shape: 8, A: 58, B: 40, tiers: [[3, 26, 1.2, 14], [29, 46, 17, 34]], roofH: 42, roofIn: 10, roof: 0xd0d4d8, facade: 0x222222, openEnd: true, crowdMosaic: 'BEŞİKTAŞ',
  },
  olimpiyat: {
    id: 'olimpiyat', name: 'Atatürk Olimpiyat Stadyumu', district: 'Başakşehir', capacity: '75.000',
    home: { name: 'Türkiye', short: 'TÜR', kit: { primary: '#d60a1a', secondary: '#ffffff', pattern: 'band', trim: '#ffffff', number: '#ffffff', shorts: '#ffffff', socks: '#d60a1a' } },
    colors: ['#d60a1a', '#ffffff'], seat: ['#c82030', '#e8e8e8'], shape: 2.4, A: 78, B: 56, tiers: [[3, 32, 1.5, 15], [36, 66, 18, 46]], roofH: 60, roofIn: 16, roof: 0xeeeeee, facade: 0x9aa4ac, track: true, crescent: true, crowdMosaic: 'İSTANBUL',
  },
};

// superellipse ring point for param t (0..1) at outward offset d
function ringPoint(st, t, d, out) {
  const a = t * Math.PI * 2;
  const c = Math.cos(a), s = Math.sin(a);
  const n = st.shape;
  const e = 2 / n;
  out.x = Math.sign(c) * Math.pow(Math.abs(c), e) * (st.A + d);
  out.z = Math.sign(s) * Math.pow(Math.abs(s), e) * (st.B + d);
  return out;
}

export class Stadium {
  constructor(def, scene, worldPos, { detailed = false, quality = 'high', wet = false, fan = '' } = {}) {
    this.def = def;
    this.fan = fan;
    this.root = new THREE.Group();
    this.root.position.copy(worldPos);
    scene.add(this.root);
    this.detailed = detailed;
    this.quality = quality;
    this.time = 0;
    this.lights = [];
    this.build(wet);
  }

  include(t, tierIdx) {
    if (!this.def.openEnd || tierIdx === 0) return true;
    const a = t * Math.PI * 2;
    return !(Math.cos(a) > 0.82); // open toward +x (Bosphorus)
  }

  build(wet) {
    const st = this.def;
    const R = this.root;
    // ground plate
    const groundW = (st.A + 80) * 2, groundD = (st.B + 80) * 2;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(groundW, groundD), new THREE.MeshStandardMaterial({ color: 0x5f625e, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true;
    R.add(ground);
    // pitch surround
    if (st.track) {
      const track = new THREE.Mesh(new THREE.PlaneGeometry(st.A * 2 + 4, st.B * 2 + 4), new THREE.MeshStandardMaterial({ color: 0xa8402c, roughness: 0.85 }));
      track.rotation.x = -Math.PI / 2; track.position.y = 0.0; track.receiveShadow = true; R.add(track);
    }
    this.pitchMat = new THREE.MeshStandardMaterial({ map: pitchTexture(wet), roughness: wet ? 0.35 : 0.82, metalness: 0 });
    addGrassDetail(this.pitchMat);
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(120, 80), this.pitchMat);
    pitch.rotation.x = -Math.PI / 2; pitch.position.y = 0.02; pitch.receiveShadow = true;
    R.add(pitch);

    this.buildStands();
    this.buildRoof();
    this.buildFloodlights();
    if (this.detailed) {
      this.buildGoals();
      this.buildBoards();
      this.buildScreen();
      this.buildCrowd();
      this.buildBenches();
      this.buildFlags();
    }
  }

  buildStands() {
    const st = this.def;
    const segs = 180;
    const seatMats = [seatTexture(st.seat[0], st.seat[1]), seatTexture(st.seat[1], st.seat[0])];
    const concrete = new THREE.MeshStandardMaterial({ color: 0x8d8f91, roughness: 0.9 });
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    this.tierInfo = [];
    st.tiers.forEach(([d0, d1, h0, h1], ti) => {
      const rows = Math.round((d1 - d0) / 0.85);
      const pos = [], uv = [], idx = [];
      const rowH = (h1 - h0) / rows, rowD = (d1 - d0) / rows;
      let vi = 0;
      for (let r = 0; r < rows; r++) {
        const dA = d0 + r * rowD, dB = dA + rowD;
        const yA = h0 + r * rowH, yB = yA + rowH;
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          ringPoint(st, t, dA, p);
          ringPoint(st, t, dB, q);
          // riser: (dA,yA)->(dA,yB); tread: (dA,yB)->(dB,yB)
          pos.push(p.x, yA, p.z, p.x, yB, p.z, q.x, yB, q.z);
          uv.push(t * 40, r / rows, t * 40, r / rows + 0.3 / rows, t * 40, (r + 1) / rows);
        }
        for (let i = 0; i < segs; i++) {
          if (!this.include((i + 0.5) / segs, ti)) continue;
          const a = vi + i * 3, b = vi + (i + 1) * 3;
          // riser quad (a0,a1,b1,b0)
          idx.push(a, b, a + 1, b, b + 1, a + 1);
          idx.push(a + 1, b + 1, a + 2, b + 1, b + 2, a + 2);
        }
        vi += (segs + 1) * 3;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.MeshStandardMaterial({ map: seatMats[ti % 2], roughness: 0.7, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(g, m);
      mesh.receiveShadow = true; mesh.castShadow = true;
      this.root.add(mesh);
      this.tierInfo.push({ d0, d1, h0, h1, rows });
      // back/under structure: wall from top back edge to ground
      const wpos = [], widx = [];
      for (let i = 0; i <= segs; i++) {
        ringPoint(st, i / segs, d1, p);
        wpos.push(p.x, 0, p.z, p.x, h1 + 1.2, p.z);
      }
      for (let i = 0; i < segs; i++) {
        if (!this.include((i + 0.5) / segs, ti)) continue;
        const a = i * 2, b = (i + 1) * 2;
        widx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(wpos, 3));
      wg.setIndex(widx); wg.computeVertexNormals();
      const facadeMat = new THREE.MeshStandardMaterial({ color: ti === st.tiers.length - 1 ? st.facade : 0x6f7377, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide, emissive: new THREE.Color(st.facade), emissiveIntensity: 0 });
      if (ti === st.tiers.length - 1) this.facadeMat = facadeMat;
      const wall = new THREE.Mesh(wg, facadeMat); wall.castShadow = true; wall.receiveShadow = true;
      this.root.add(wall);
      // front wall of tier (pitch side)
      const fpos = [], fidx = [];
      const fy0 = ti === 0 ? 0 : h0 - 4;
      for (let i = 0; i <= segs; i++) {
        ringPoint(st, i / segs, d0, p);
        fpos.push(p.x, fy0, p.z, p.x, h0, p.z);
      }
      for (let i = 0; i < segs; i++) {
        if (!this.include((i + 0.5) / segs, ti)) continue;
        const a = i * 2, b = (i + 1) * 2; fidx.push(a, b, a + 1, b, b + 1, a + 1);
      }
      const fg = new THREE.BufferGeometry();
      fg.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3)); fg.setIndex(fidx); fg.computeVertexNormals();
      const fm = ti === 0 ? concrete : new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.15, metalness: 0.6, emissive: 0xffd9a0, emissiveIntensity: 0, side: THREE.DoubleSide });
      if (ti > 0) this.vipMat = fm;
      const front = new THREE.Mesh(fg, fm); front.receiveShadow = true;
      this.root.add(front);
    });
  }

  buildRoof() {
    const st = this.def;
    const last = st.tiers[st.tiers.length - 1];
    const dIn = st.roofIn, dOut = last[1] + 3, H = st.roofH;
    const segs = 180;
    const p = new THREE.Vector3();
    const pos = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      ringPoint(st, t, dIn, p); pos.push(p.x, H, p.z);
      ringPoint(st, t, dOut, p); pos.push(p.x, H - 3, p.z);
    }
    const incl = (t) => {
      if (st.crescent) { const a = t * Math.PI * 2; return Math.sin(a) < -0.35; } // crescent roof over main (−z) stand only
      return this.include(t, 1);
    };
    for (let i = 0; i < segs; i++) {
      if (!incl((i + 0.5) / segs)) continue;
      const a = i * 2, b = (i + 1) * 2;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    const roof = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: st.roof, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide, transparent: true, opacity: 0.93 }));
    roof.castShadow = true; roof.receiveShadow = true;
    this.root.add(roof);
    // trusses
    const truss = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 1.6, 1), new THREE.MeshStandardMaterial({ color: 0xbfc3c7, metalness: 0.7, roughness: 0.35 }), 120);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), mid = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < 120; i++) {
      const t = i / 120;
      if (!incl(t)) continue;
      ringPoint(st, t, dIn, a); a.y = H - 0.8;
      ringPoint(st, t, dOut, b); b.y = H - 3.8;
      mid.copy(a).add(b).multiplyScalar(0.5);
      const len = a.distanceTo(b);
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize());
      m4.compose(mid, q, s.set(1, 1, len));
      truss.setMatrixAt(n++, m4);
    }
    truss.count = n;
    truss.castShadow = true;
    this.root.add(truss);
    // inner light strip (bloom)
    const lpos = [];
    for (let i = 0; i <= segs; i++) { ringPoint(st, i / segs, dIn + 0.5, p); lpos.push(p.x, H - 0.6, p.z); }
    this.roofEdge = { H, dIn };
    if (st.crescent) {
      // crescent arch
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-st.A - 30, 0, -st.B - 20), new THREE.Vector3(-st.A * 0.5, H + 25, -st.B - 28),
        new THREE.Vector3(0, H + 38, -st.B - 30), new THREE.Vector3(st.A * 0.5, H + 25, -st.B - 28), new THREE.Vector3(st.A + 30, 0, -st.B - 20)]);
      const arch = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 2.2, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.25, emissive: 0xffffff, emissiveIntensity: 0 }));
      arch.castShadow = true;
      this.archMat = arch.material;
      this.root.add(arch);
    }
  }

  buildFloodlights() {
    const st = this.def;
    const H = st.roofH;
    this.floodPanels = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f8ff, emissiveIntensity: 0 });
    const panelG = new THREE.BoxGeometry(14, 1.2, 0.6);
    const corners = [];
    for (const t of [0.07, 0.43, 0.57, 0.93, 0.25, 0.75]) {
      const p = ringPoint(st, t, st.roofIn + 1.5, new THREE.Vector3());
      corners.push(p);
    }
    for (const p of corners) {
      for (let k = 0; k < 3; k++) {
        const m = new THREE.Mesh(panelG, this.floodPanels);
        m.position.set(p.x, H - 1.2 - k * 1.4, p.z);
        m.lookAt(0, 0, 0);
        this.root.add(m);
      }
    }
    this.floodCorners = corners;
  }

  enableLights(on, nightFactor, quality) {
    // spot lights only for the active stadium
    for (const l of this.lights) { this.root.remove(l); this.root.remove(l.target); l.dispose?.(); }
    this.lights = [];
    const glow = on ? (0.6 + nightFactor * 2.4) : nightFactor * 2;
    this.floodPanels.emissiveIntensity = glow * 1.6;
    if (this.facadeMat) this.facadeMat.emissiveIntensity = nightFactor * 0.5;
    if (this.vipMat) this.vipMat.emissiveIntensity = nightFactor * 0.8;
    if (this.archMat) this.archMat.emissiveIntensity = nightFactor * 0.6;
    if (!on) return;
    const pts = this.floodCorners.slice(0, 4);
    const shadowCount = quality === 'high' ? 2 : 0;
    pts.forEach((p, i) => {
      const sl = new THREE.SpotLight(0xf2f6ff, 0.3 + nightFactor * 1.9, 0, Math.PI / 4.2, 0.6, 0); // floodlit night match: pitch must read bright, not murky
      sl.position.set(p.x, this.def.roofH - 1, p.z);
      sl.target.position.set(p.x * 0.25, 0, p.z * 0.1);
      if (i < shadowCount) {
        sl.castShadow = true;
        sl.shadow.mapSize.set(2048, 2048);
        sl.shadow.bias = -0.0003;
        sl.shadow.normalBias = 0.03;
        sl.shadow.camera.near = 20; sl.shadow.camera.far = 220;
      }
      this.root.add(sl, sl.target);
      this.lights.push(sl);
    });
  }

  buildGoals() {
    this.nets = [];
    const postMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.1 });
    const netTex = netTexture();
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      const x = s * 52.5;
      for (const z of [-3.66, 3.66]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.44, 12), postMat);
        post.position.set(x, 1.22, z); post.castShadow = true; g.add(post);
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 7.32, 12), postMat);
      bar.rotation.x = Math.PI / 2; bar.position.set(x, 2.44, 0); bar.castShadow = true; g.add(bar);
      // net back (subdivided for ripple)
      const nm = new THREE.MeshStandardMaterial({ map: netTex, alphaMap: null, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.9 });
      const backG = new THREE.PlaneGeometry(7.32, 2.44, 24, 10);
      const tex = netTex.clone(); tex.repeat.set(30, 10); tex.needsUpdate = true;
      nm.map = tex;
      const back = new THREE.Mesh(backG, nm);
      back.rotation.y = s * Math.PI / 2;
      back.position.set(x + s * 2.0, 1.22, 0);
      back.castShadow = true;
      g.add(back);
      const topG = new THREE.PlaneGeometry(2.0, 7.32);
      const tex2 = netTex.clone(); tex2.repeat.set(8, 30); tex2.needsUpdate = true;
      const top = new THREE.Mesh(topG, nm.clone()); top.material.map = tex2;
      top.rotation.x = -Math.PI / 2; top.rotation.z = Math.PI / 2;
      top.position.set(x + s * 1.0, 2.44, 0); g.add(top);
      for (const z of [-3.66, 3.66]) {
        const sideG = new THREE.PlaneGeometry(2.0, 2.44);
        const tex3 = netTex.clone(); tex3.repeat.set(8, 10); tex3.needsUpdate = true;
        const side = new THREE.Mesh(sideG, nm.clone()); side.material.map = tex3;
        side.position.set(x + s * 1.0, 1.22, z); g.add(side);
      }
      // back supports
      for (const z of [-3.66, 3.66]) {
        const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.9, 6), postMat);
        sp.position.set(x + s * 1.0, 1.4, z); sp.rotation.z = s * 0.75; g.add(sp);
      }
      this.root.add(g);
      const base = backG.attributes.position.array.slice();
      this.nets.push({ side: s, back, base, ripple: 0, hit: new THREE.Vector2() });
    }
  }

  rippleNet(side, z, y) {
    const n = this.nets.find(n => n.side === side);
    if (!n) return;
    n.ripple = 1;
    n.hit.set(z, y - 1.22);
  }

  buildBoards() {
    const lines = ['İSTANBUL 2026', 'BOĞAZ KUPASI', 'GOL!', 'SİMİT & ÇAY', 'VAPUR HATTI', 'İKİ KITA TEK ŞEHİR', 'TAKSİM', 'GALATA'];
    if (this.fan) { lines[2] = `★ ${this.fan} ★`; lines[6] = `HOŞ GELDİN ${this.fan}`; }
    const tex = ledTexture(lines, ['#c8102e', '#0b5ed7', '#111', '#f59f00', '#008b8b', '#6f2dbd', '#c8102e', '#1f7a3a']);
    tex.repeat.set(3, 1);
    this.ledTex = tex;
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.7, roughness: 0.4 });
    const boards = [
      [0, -37.5, 110, 0], [0, 37.5, 110, Math.PI], [-57, 0, 70, Math.PI / 2], [57, 0, 70, -Math.PI / 2],
    ];
    for (const [x, z, len, ry] of boards) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.95, 0.25), mat);
      m.position.set(x, 0.48, z); m.rotation.y = ry; m.castShadow = true;
      if (Math.abs(x) > 50) { // leave gap for goals
        m.scale.x = 1;
      }
      this.root.add(m);
    }
  }

  buildScreen() {
    const st = this.def;
    this.screenTex = canvasTexture(512, 192, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 512, 192); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(20, 7.5), new THREE.MeshStandardMaterial({ map: this.screenTex, emissive: 0xffffff, emissiveMap: this.screenTex, emissiveIntensity: 1.4 }));
    const x = -(st.A + (st.tiers[1][0] + st.tiers[1][1]) / 2 * 0.0) - st.tiers[1][0] + 4;
    m.position.set(-st.A - st.tiers[0][1] + 6, st.tiers[0][3] + 6, 0);
    m.rotation.y = Math.PI / 2;
    this.root.add(m);
    void x;
  }

  drawScreen(home, away, sh, sa, clock, msg) {
    if (!this.screenTex) return;
    const g = this.screenTex.userData.ctx;
    g.fillStyle = '#04060a'; g.fillRect(0, 0, 512, 192);
    g.fillStyle = '#ffffff'; g.font = 'bold 56px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (msg) {
      g.fillStyle = '#ffd400'; g.font = 'bold 80px Arial Black, Arial';
      const mw = g.measureText(msg).width; if (mw > 480) g.font = `bold ${Math.floor(80 * 480 / mw)}px Arial Black, Arial`;
      g.fillText(msg, 256, 96);
    } else {
      g.fillText(`${home} ${sh} - ${sa} ${away}`, 256, 80);
      g.font = 'bold 40px Arial'; g.fillStyle = '#7cf'; g.fillText(clock, 256, 150);
    }
    this.screenTex.needsUpdate = true;
  }

  buildBenches() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x9fb4c8, transparent: true, opacity: 0.45, roughness: 0.05, metalness: 0.3 });
    const seat = new THREE.MeshStandardMaterial({ color: 0x223, roughness: 0.6 });
    for (const x of [-12, 12]) {
      const g = new THREE.Group();
      const roof = new THREE.Mesh(new THREE.BoxGeometry(10, 0.1, 2.4), mat); roof.position.y = 2.2; g.add(roof);
      const back = new THREE.Mesh(new THREE.BoxGeometry(10, 2.2, 0.1), mat); back.position.set(0, 1.1, 1.2); g.add(back);
      const b = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.5, 0.7), seat); b.position.set(0, 0.45, 0.6); g.add(b);
      g.position.set(x, 0, 39.5);
      g.traverse(o => { if (o.isMesh) o.castShadow = true; });
      this.root.add(g);
    }
  }

  buildFlags() {
    this.flags = [];
    const poleM = new THREE.MeshStandardMaterial({ color: 0xffffff });
    const flagM = new THREE.MeshStandardMaterial({ color: this.def.colors[0], side: THREE.DoubleSide, roughness: 0.8 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.6, 6), poleM);
      pole.position.set(sx * 52.5, 0.8, sz * 34); pole.castShadow = true;
      this.root.add(pole);
      const fg = new THREE.PlaneGeometry(0.45, 0.32, 6, 1);
      const f = new THREE.Mesh(fg, flagM);
      f.position.set(sx * 52.5 + 0.23, 1.45, sz * 34);
      this.root.add(f);
      this.flags.push({ f, base: fg.attributes.position.array.slice() });
    }
  }

  buildCrowd() {
    const st = this.def;
    const R = rng(5);
    const maxN = this.quality === 'low' ? 7000 : this.quality === 'medium' ? 12000 : 16000;
    // person: tapered torso + low-poly head, INDEXED (the old non-indexed box+sphere was 180 vertices per fan:
    // ~3M vertex-shader runs per frame for the crowd alone, the biggest GPU cost on tablets). Now 18 + 25 vertices.
    const body = new THREE.CylinderGeometry(0.17, 0.2, 0.62, 4, 1, true); body.rotateY(Math.PI / 4); body.scale(1, 1, 0.7); body.translate(0, 0.31, 0);
    const head = new THREE.SphereGeometry(0.12, 5, 4); head.translate(0, 0.76, 0);
    const parts = [body, head];
    parts.forEach((gg, k) => { gg.deleteAttribute('uv'); gg.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(gg.attributes.position.count).fill(k), 1)); });
    const geo = mergeGeometries(parts, false);
    const mosaic = new Float32Array(maxN * 3);
    const phase = new Float32Array(maxN);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    this.crowdUniforms = { uTime: { value: 0 }, uExcite: { value: 0.2 }, uMosaic: { value: 0 } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.crowdUniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float part; attribute vec3 mosaicCol; attribute float phase;
          uniform float uTime; uniform float uExcite; uniform float uMosaic; varying vec3 vMos; varying float vPart;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float j = max(0.0, sin(uTime * (5.0 + phase * 3.0) + phase * 40.0));
          transformed.y += j * j * 0.35 * uExcite;
          vMos = mosaicCol; vPart = part;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uMosaic; varying vec3 vMos; varying float vPart;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 skin = vec3(0.75, 0.55, 0.42);
          diffuseColor.rgb = mix(diffuseColor.rgb, skin, step(0.5, vPart));
          diffuseColor.rgb = mix(diffuseColor.rgb, vMos, uMosaic * (1.0 - step(0.5, vPart)) );
          diffuseColor.rgb = mix(diffuseColor.rgb, vMos, uMosaic * step(0.5, vPart));`);
    };
    const im = new THREE.InstancedMesh(geo, mat, maxN);
    // mosaic canvas: text across the far (−z) side
    const mc = document.createElement('canvas'); mc.width = 400; mc.height = 40;
    const g = mc.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 400, 0);
    g.fillStyle = st.colors[0]; g.fillRect(0, 0, 400, 40);
    for (let i = 0; i < 20; i++) { if (i % 2) { g.fillStyle = st.colors[1]; g.fillRect(i * 20, 0, 20, 40); } }
    void gr;
    g.fillStyle = st.colors[0]; g.fillRect(50, 0, 300, 40);
    g.font = 'bold 34px Arial Black, Arial';
    const mosText = this.fan ? `★ ${this.fan} ★` : st.crowdMosaic;
    const tw = g.measureText(mosText).width;
    if (tw > 280) g.font = `bold ${Math.floor(34 * 280 / tw)}px Arial Black, Arial`;
    g.fillStyle = st.colors[1]; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(mosText, 200, 22);
    const md = g.getImageData(0, 0, 400, 40).data;
    const homeC = [new THREE.Color(st.colors[0]), new THREE.Color(st.colors[1])];
    const awayC = new THREE.Color('#00a7a7');
    const misc = [0x222222, 0x3b4a6b, 0xdddddd, 0x6b3b3b, 0x445544].map(c => new THREE.Color(c));
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
    const p = new THREE.Vector3(), p2 = new THREE.Vector3();
    const c = new THREE.Color();
    let n = 0;
    const segsT = 900;
    this.tierInfo.forEach((ti, tIdx) => {
      for (let r = 0; r < ti.rows; r += 1) {
        const d = ti.d0 + (r + 0.6) * (ti.d1 - ti.d0) / ti.rows;
        const y = ti.h0 + (r + 1) * (ti.h1 - ti.h0) / ti.rows;
        for (let i = 0; i < segsT; i++) {
          if (n >= maxN) return;
          if (R() > 0.58) continue;
          const t = (i + R() * 0.5) / segsT;
          if (!this.include(t, tIdx)) continue;
          ringPoint(st, t, d, p);
          ringPoint(st, t + 0.001, d, p2);
          const yaw = Math.atan2(-p.x, -p.z);
          q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
          s.setScalar(0.9 + R() * 0.2);
          m4.compose(p.setY(y), q, s);
          im.setMatrixAt(n, m4);
          // away fans in a corner block
          const a = t * Math.PI * 2;
          const isAway = Math.cos(a) > 0.92 && tIdx === 0;
          if (isAway) c.copy(awayC);
          else if (R() < 0.75) c.copy(homeC[R() < 0.6 ? 0 : 1]);
          else c.copy(misc[Math.floor(R() * misc.length)]);
          im.setColorAt(n, c);
          // mosaic sample
          let mcol = homeC[(Math.floor(t * 60) % 2)];
          if (Math.sin(a) < -0.5) {
            const u = THREE.MathUtils.clamp((p.x / (st.A + d) + 1) / 2, 0, 0.999);
            const v = THREE.MathUtils.clamp(1 - (y - st.tiers[0][2]) / (st.tiers[st.tiers.length - 1][3] - st.tiers[0][2]), 0, 0.999);
            const k = (Math.floor(v * 40) * 400 + Math.floor(u * 400)) * 4;
            mcol = new THREE.Color(md[k] / 255, md[k + 1] / 255, md[k + 2] / 255).convertSRGBToLinear();
          }
          if (isAway) mcol = awayC;
          mosaic.set([mcol.r, mcol.g, mcol.b], n * 3);
          phase[n] = R();
          n++;
        }
      }
    });
    im.count = n;
    geo.setAttribute('mosaicCol', new THREE.InstancedBufferAttribute(mosaic, 3));
    geo.setAttribute('phase', new THREE.InstancedBufferAttribute(phase, 1));
    im.instanceMatrix.needsUpdate = true;
    im.instanceColor.needsUpdate = true;
    im.castShadow = false; im.receiveShadow = true;
    im.frustumCulled = false;
    this.crowd = im;
    this.root.add(im);
    this.crowdCount = n;
  }

  update(dt) {
    this.time += dt;
    if (this.crowdUniforms) this.crowdUniforms.uTime.value = this.time;
    if (this.ledTex) this.ledTex.offset.x = (this.time * 0.03) % 1;
    if (this.nets) {
      for (const n of this.nets) {
        if (n.ripple <= 0.001) continue;
        n.ripple *= Math.exp(-dt * 2.2);
        const pa = n.back.geometry.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          const x = n.base[i * 3], y = n.base[i * 3 + 1];
          const dd = Math.hypot(x - n.hit.x * (-n.side), y - n.hit.y);
          const w = Math.sin(dd * 3 - this.time * 18) * Math.exp(-dd * 0.6) * n.ripple * 0.45 + n.ripple * Math.exp(-dd * dd * 0.6) * 0.6;
          pa.setZ(i, n.base[i * 3 + 2] + w);
        }
        pa.needsUpdate = true;
      }
    }
    if (this.flags) {
      for (const fl of this.flags) {
        const pa = fl.f.geometry.attributes.position;
        for (let i = 0; i < pa.count; i++) {
          const x = fl.base[i * 3];
          pa.setZ(i, Math.sin(this.time * 6 + x * 12) * 0.04 * (x + 0.225) * 2);
        }
        pa.needsUpdate = true;
      }
    }
  }
}
