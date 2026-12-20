import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { waterNormals, rng } from './textures.js';
import { cx, hw, westShore, eastShore, landDist, height, isReserved, places, fbm } from './geo.js';

const V3 = THREE.Vector3;

// Shared uniform for night lighting of windows etc.
export const nightUniform = { value: 0 };

// AI-generated, tileable surface photos (plaster detail for walls, terracotta tiles for roofs)
const texLoader = new THREE.TextureLoader();
let wallTex = null, roofTex = null;
function surfaceTextures() {
  if (!wallTex) {
    wallTex = texLoader.load('assets/wall_detail.jpg'); wallTex.colorSpace = THREE.NoColorSpace;
    roofTex = texLoader.load('assets/roof_tiles.jpg'); roofTex.colorSpace = THREE.SRGBColorSpace;
    for (const t of [wallTex, roofTex]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  }
}

function addWindowShader(mat, litFrac = 0.4, cell = [3.4, 3.2], detail = false) {
  if (detail) surfaceTextures();
  // each variant needs its own compiled program (the closure source is identical, so three.js would share it)
  mat.customProgramCacheKey = () => `win-${litFrac}-${cell[0]}-${cell[1]}-${detail}`;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = nightUniform;
    if (detail) { sh.uniforms.uWall = { value: wallTex }; sh.uniforms.uRoof = { value: roofTex }; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying float vIH;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 wp_ = vec4(transformed, 1.0);
        vec3 wn_ = objectNormal;
        vIH = 0.0;
        #ifdef USE_INSTANCING
          vIH = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
          wp_ = instanceMatrix * wp_;
          wn_ = mat3(instanceMatrix) * wn_;
        #endif
        wp_ = modelMatrix * wp_;
        vWP = wp_.xyz; vWN = normalize(mat3(modelMatrix) * wn_);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying float vIH; uniform float uNight;' + (detail ? '\nuniform sampler2D uWall; uniform sampler2D uRoof;' : ''))
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float isWall_ = 1.0 - step(0.5, abs(vWN.y));
        float hz_ = abs(vWN.x) > 0.5 ? vWP.z : vWP.x;
        vec2 cell_ = vec2(hz_ / ${cell[0].toFixed(2)}, vWP.y / ${cell[1].toFixed(2)});
        vec2 f_ = fract(cell_); vec2 id_ = floor(cell_);
        ${detail ? `
        float wd_ = texture2D(uWall, vec2(hz_, vWP.y) / 7.0).r * 2.0;
        diffuseColor.rgb *= mix(1.0, wd_, 0.6 * isWall_);
        float top_ = step(0.5, vWN.y);
        vec3 tile_ = texture2D(uRoof, vWP.xz / 3.5).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, tile_ * 0.9, top_ * step(0.4, vIH));
        roughnessFactor = mix(roughnessFactor, 0.95, isWall_);` : ''}
        float win_ = step(0.22, f_.x) * step(f_.x, 0.78) * step(0.28, f_.y) * step(f_.y, 0.82) * isWall_;
        float h_ = fract(sin(dot(id_ + floor(vWP.xz / 40.0), vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.25 + vec3(0.03, 0.045, 0.06), win_ * 0.8);
        roughnessFactor = mix(roughnessFactor, 0.12, win_);
        float lit_ = step(1.0 - ${litFrac.toFixed(2)}, h_);
        totalEmissiveRadiance += win_ * lit_ * uNight * uNight * mix(vec3(1.0, 0.68, 0.35), vec3(0.75, 0.88, 1.0), step(0.86, h_)) * 1.6;`);
  };
  return mat;
}

// Split an InstancedMesh into spatial grid chunks. One InstancedMesh spanning the whole city has one huge bounding
// sphere, so every building/tree was drawn in every pass (also the sun shadow pass of a match, whose frustum is just
// the stadium). Chunks let three's frustum culling skip what is off screen or outside the shadow frustum.
const CHUNK = 2400;
function chunkInstances(im, cell) {
  const groups = new Map();
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < im.count; i++) {
    im.getMatrixAt(i, m4);
    const k = Math.floor(m4.elements[12] / cell) + ',' + Math.floor(m4.elements[14] / cell);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  }
  const out = [];
  for (const ids of groups.values()) {
    const ch = new THREE.InstancedMesh(im.geometry, im.material, ids.length);
    ids.forEach((id, j) => {
      im.getMatrixAt(id, m4); ch.setMatrixAt(j, m4);
      if (im.instanceColor) { im.getColorAt(id, c); ch.setColorAt(j, c); }
    });
    ch.castShadow = im.castShadow; ch.receiveShadow = im.receiveShadow;
    ch.computeBoundingSphere();
    out.push(ch);
  }
  return out;
}

function colorGeo(geo, color) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  return geo;
}

export class City {
  constructor(scene, env, quality) {
    this.scene = scene;
    this.env = env;
    this.quality = quality;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.litMats = [];
    this.landmarks = {};
    this.time = 0;
    this.buildTerrain();
    this.buildWater();
    this.buildBuildings();
    this.buildLandmarks();
    this.buildBridge();
    this.buildFerries();
    this.buildGulls();
    this.buildHezarfen();
  }

  litMat(color, emissive, strength, opts = {}) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: opts.roughness ?? 0.75, metalness: opts.metalness ?? 0, ...opts.extra });
    m.emissive = new THREE.Color(emissive);
    m.emissiveIntensity = 0;
    this.litMats.push({ m, s: strength });
    return m;
  }

  setNight(f) {
    nightUniform.value = f;
    for (const { m, s } of this.litMats) m.emissiveIntensity = f * s;
    if (this.bridgeLights) this.bridgeLights.visible = f > 0.3;
    if (this.carMesh) this.carMesh.material.emissiveIntensity = 0.4 + f * 4;
  }

  buildTerrain() {
    const S = 17000, N = this.quality === 'low' ? 260 : this.quality === 'medium' ? 360 : 460;
    const geo = new THREE.PlaneGeometry(S, S, N, N);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const sand = new THREE.Color(0xa99b82), green = new THREE.Color(0x56733c), dark = new THREE.Color(0x35512a), urban = new THREE.Color(0x8b8780), roof = new THREE.Color(0x857062), seabed = new THREE.Color(0x1c3a3a);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = height(x, z);
      pos.setY(i, h);
      const d = landDist(x, z);
      if (h < 0) c.copy(seabed);
      else if (d < 25) c.copy(sand);
      else {
        const n = fbm(x * 0.004, z * 0.004);
        const urb = Math.exp(-Math.max(0, d) / 2200) * 1.3 - (h > 120 ? 0.5 : 0);
        c.copy(n > 0.55 ? dark : green).lerp(n > 0.66 ? roof : urban, THREE.MathUtils.clamp(urb + (n - 0.5), 0, 0.85));
        c.multiplyScalar(0.92 + fbm(x * 0.008 + 7.1, z * 0.008) * 0.16); // street-scale mottling so the ground is not one flat tint
      }
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true;
    this.root.add(mesh);
    this.terrain = mesh;
  }

  buildWater() {
    this.waterNormals = waterNormals(256);
    const geo = new THREE.PlaneGeometry(60000, 60000);
    this.water = new Water(geo, {
      textureWidth: this.quality === 'low' ? 256 : 512,
      textureHeight: this.quality === 'low' ? 256 : 512,
      waterNormals: this.waterNormals,
      sunDirection: new V3(0, 1, 0),
      sunColor: 0xffffff,
      waterColor: 0x0a3442,
      distortionScale: 4.5,
      fog: true,
    });
    this.water.material.uniforms.size.value = 2.2;
    // choppy strait, not a mirror: two jittered taps (softer, broken-up reflection) and a little less reflected energy,
    // so far-shore buildings don't read as a crisp upside-down copy floating on the water
    this.water.material.fragmentShader = this.water.material.fragmentShader.replace(
      'vec3 reflectionSample = vec3( texture2D( mirrorSampler, mirrorCoord.xy / mirrorCoord.w + distortion ) );',
      `vec2 mUv_ = mirrorCoord.xy / mirrorCoord.w;
       vec3 reflectionSample = 0.5 * ( texture2D( mirrorSampler, mUv_ + distortion ).rgb + texture2D( mirrorSampler, mUv_ + distortion * 2.6 + vec2( 0.0, 0.004 ) ).rgb ) * 0.82;`);
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = 0;
    this.root.add(this.water);

    const simple = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.MeshStandardMaterial({ color: 0x0b3a48, roughness: 0.12, metalness: 0.0, normalMap: this.waterNormals, normalScale: new THREE.Vector2(0.25, 0.25) }));
    simple.material.normalMap.repeat.set(300, 300);
    simple.rotation.x = -Math.PI / 2;
    simple.visible = false;
    this.root.add(simple);
    this.simpleWater = simple;
  }

  setWaterMode(mode) {
    this.water.visible = mode === 'reflect';
    this.simpleWater.visible = mode !== 'reflect';
  }

  buildBuildings() {
    const R = rng(11);
    const count = this.quality === 'low' ? 5000 : 10000;
    const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
    const bodyMat = addWindowShader(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), 0.4, [3.4, 3.2], true);
    const bodies = new THREE.InstancedMesh(box, bodyMat, count);
    const roofGeo = new THREE.ConeGeometry(0.75, 1, 4, 1); roofGeo.rotateY(Math.PI / 4); roofGeo.translate(0, 0.5, 0);
    const roofs = new THREE.InstancedMesh(roofGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), count);
    const glassMat = addWindowShader(new THREE.MeshStandardMaterial({ color: 0x9fb8c8, roughness: 0.08, metalness: 0.85 }), 0.7, [2.2, 4]);
    const glass = new THREE.InstancedMesh(box, glassMat, 160);
    const palette = [0xe8dcc8, 0xd9c7a8, 0xf2eee5, 0xcfb59a, 0xe6d2b5, 0xbfae99, 0xd8a98a, 0xece4d4, 0xc4c1b8, 0xe0c9a6];
    const roofPal = [0xa4553a, 0x9a4b33, 0xb56545, 0x8c4a35];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new V3(), p = new V3(), up = new V3(0, 1, 0);
    const col = new THREE.Color();
    let bi = 0, ri = 0, gi = 0, tries = 0;
    const lev = places.levent;
    while (gi < 160 && tries < 20000) {
      tries++;
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 520;
      const x = lev.x + Math.cos(a) * r, z = lev.z + Math.sin(a) * r;
      if (landDist(x, z) < 40 || isReserved(x, z)) continue;
      const h = height(x, z);
      const w = 22 + R() * 22, hh = 70 + R() * 150 * (1 - r / 600);
      q.setFromAxisAngle(up, R() * 0.4);
      m4.compose(p.set(x, h - 2, z), q, s.set(w, hh, w * (0.7 + R() * 0.5)));
      glass.setMatrixAt(gi, m4);
      col.setHSL(0.55 + R() * 0.08, 0.2, 0.55 + R() * 0.2);
      glass.setColorAt(gi, col);
      gi++;
    }
    glass.count = gi;
    tries = 0;
    while (bi < count && tries < count * 12) {
      tries++;
      const x = (R() - 0.5) * 14000, z = (R() - 0.5) * 14000;
      const d = landDist(x, z);
      if (d < 18) continue;
      const density = Math.exp(-d / 1800) * 0.9 + 0.1 - Math.max(0, Math.hypot(x, z) - 5500) / 3000;
      if (R() > density) continue;
      if (isReserved(x, z)) continue;
      const h = height(x, z);
      if (h > 200) continue;
      const nearWater = d < 400;
      const w = 9 + R() * 16, dd = 9 + R() * 16;
      const tall = R() < (nearWater ? 0.05 : 0.12);
      const bh = tall ? 30 + R() * 40 : 7 + R() * 16;
      const yaw = Math.round(R() * 4) * Math.PI / 2 + (R() - 0.5) * 0.3 + Math.atan2(x, z) * 0.15;
      q.setFromAxisAngle(up, yaw);
      m4.compose(p.set(x, h - 1.5, z), q, s.set(w, bh + 1.5, dd));
      bodies.setMatrixAt(bi, m4);
      col.set(palette[Math.floor(R() * palette.length)]);
      bodies.setColorAt(bi, col);
      bi++;
      if (!tall && ri < count) {
        m4.compose(p.set(x, h + bh, z), q, s.set(w * 1.05, 2.5 + R() * 2.5, dd * 1.05));
        roofs.setMatrixAt(ri, m4);
        col.set(roofPal[Math.floor(R() * roofPal.length)]);
        roofs.setColorAt(ri, col);
        ri++;
      }
    }
    bodies.count = bi; roofs.count = ri;
    for (const im of [bodies, roofs, glass]) {
      im.castShadow = true; im.receiveShadow = true;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
    }
    for (const ch of [...chunkInstances(bodies, CHUNK), ...chunkInstances(roofs, CHUNK)]) this.root.add(ch);
    this.root.add(glass);
    // trees
    // indexed + smooth: 42 shared vertices instead of 240 per tree (5000 trees were ~1.2M vertices per pass)
    let tg = new THREE.IcosahedronGeometry(1, 1); tg.deleteAttribute('uv'); tg.deleteAttribute('normal');
    tg = mergeVertices(tg); tg.computeVertexNormals();
    const trees = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ color: 0x2f5a2a, roughness: 1 }), 5000);
    let ti = 0; tries = 0;
    while (ti < 5000 && tries < 60000) {
      tries++;
      const x = (R() - 0.5) * 13000, z = (R() - 0.5) * 13000;
      const d = landDist(x, z);
      if (d < 30 || isReserved(x, z)) continue;
      const h = height(x, z);
      const n = fbm(x * 0.004, z * 0.004);
      if (n < 0.52 && h < 80) continue;
      const r = 4 + R() * 5;
      m4.compose(p.set(x, h + r * 0.8, z), q.identity(), s.set(r, r * 1.2, r));
      trees.setMatrixAt(ti, m4);
      col.setHSL(0.25 + R() * 0.08, 0.38, 0.26 + R() * 0.12);
      trees.setColorAt(ti++, col);
    }
    trees.count = ti;
    trees.castShadow = true;
    for (const ch of chunkInstances(trees, CHUNK)) this.root.add(ch);
  }

  // ---------- Landmarks ----------
  minaret(h, mat, capMat, r = 1.5) {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.85, r, h, 14), mat);
    shaft.position.y = h / 2; g.add(shaft);
    for (const k of [0.55, 0.78]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.45, r * 1.1, 0.9, 14), mat);
      b.position.y = h * k; g.add(b);
    }
    const top = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 0.85, h * 0.1, 14), mat);
    top.position.y = h + h * 0.05; g.add(top);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.95, h * 0.22, 14), capMat);
    cap.position.y = h * 1.1 + h * 0.11; g.add(cap);
    const fin = new THREE.Mesh(new THREE.SphereGeometry(r * 0.25, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd9b45a, metalness: 1, roughness: 0.25 }));
    fin.position.y = h * 1.1 + h * 0.23; g.add(fin);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    return g;
  }

  dome(r, mat, flat = 1) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    m.scale.y = flat;
    m.castShadow = true;
    return m;
  }

  mosque({ w, d, h, domeR, minarets, minaretH, wall, domeColor, halfDomes = 2, smallDomes = 4, flat = 0.85, courtyard = true, buttress = false }) {
    const g = new THREE.Group();
    const wallM = this.litMat(wall, 0xffc78a, 0.55, { roughness: 0.8 });
    const domeM = this.litMat(domeColor, 0x88aacc, 0.25, { roughness: 0.45, metalness: 0.55 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallM);
    base.position.y = h / 2; base.castShadow = base.receiveShadow = true; g.add(base);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(domeR * 1.02, domeR * 1.06, domeR * 0.35, 32), wallM);
    drum.position.y = h + domeR * 0.17; drum.castShadow = true; g.add(drum);
    const dm = this.dome(domeR, domeM, flat); dm.position.y = h + domeR * 0.34; g.add(dm);
    const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, domeR * 0.35, 6), new THREE.MeshStandardMaterial({ color: 0xd9b45a, metalness: 1, roughness: 0.3 }));
    fin.position.y = h + domeR * 0.34 + domeR * flat + domeR * 0.15; g.add(fin);
    // half domes
    for (let i = 0; i < halfDomes; i++) {
      const a = i * Math.PI * 2 / halfDomes;
      const hd = new THREE.Mesh(new THREE.SphereGeometry(domeR * 0.72, 24, 10, 0, Math.PI, 0, Math.PI / 2), domeM);
      hd.rotation.y = a + Math.PI / 2;
      hd.position.set(Math.sin(a) * domeR * 0.95, h, Math.cos(a) * domeR * 0.95);
      hd.scale.y = flat;
      hd.castShadow = true;
      g.add(hd);
    }
    for (let i = 0; i < smallDomes; i++) {
      const a = Math.PI / 4 + i * Math.PI * 2 / smallDomes;
      const sd = this.dome(domeR * 0.38, domeM, 0.9);
      sd.position.set(Math.sin(a) * w * 0.38, h, Math.cos(a) * d * 0.38);
      g.add(sd);
    }
    if (buttress) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(w * 0.18, h * 1.25, d * 0.18), wallM);
        b.position.set(sx * w * 0.42, h * 0.62, sz * d * 0.42); b.castShadow = true; g.add(b);
      }
    }
    if (courtyard) {
      const cy = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.32, d * 0.9), wallM);
      cy.position.set(0, h * 0.16, -d * 0.95); cy.castShadow = true; g.add(cy);
      for (let i = 0; i < 8; i++) {
        const sd = this.dome(w * 0.07, domeM, 0.9);
        const t = i / 7;
        sd.position.set((t - 0.5) * w * 0.85, h * 0.32, -d * 0.95 - d * 0.38);
        g.add(sd);
        const sd2 = sd.clone(); sd2.position.z = -d * 0.95 + d * 0.38 - d * 0.05; g.add(sd2);
      }
    }
    const capM = this.litMat(domeColor, 0x88aacc, 0.2, { roughness: 0.45, metalness: 0.55 });
    const mPos = minarets === 6
      ? [[-1, 1], [1, 1], [-1, -1], [1, -1], [-1, -2.1], [1, -2.1]]
      : minarets === 4 ? [[-1, 1], [1, 1], [-1, -1], [1, -1]] : [[-1, 1], [1, 1]];
    for (const [sx, sz] of mPos) {
      const mn = this.minaret(minaretH, wallM, capM);
      mn.position.set(sx * w * 0.56, 0, sz * d * 0.56);
      g.add(mn);
    }
    // floodlight glow ring for night
    return g;
  }

  place(obj, p, yaw = 0, lift = 0) {
    obj.position.set(p.x, height(p.x, p.z) + lift, p.z);
    obj.rotation.y = yaw;
    this.root.add(obj);
    return obj;
  }

  buildLandmarks() {
    const L = this.landmarks;
    // Hagia Sophia
    const ayasofya = this.mosque({ w: 72, d: 76, h: 30, domeR: 17, minarets: 4, minaretH: 52, wall: 0xc88a6c, domeColor: 0x7d8790, halfDomes: 2, smallDomes: 4, flat: 0.72, courtyard: false, buttress: true });
    this.place(ayasofya, places.ayasofya, 0.2);
    L.ayasofya = { pos: ayasofya.position.clone().add(new V3(0, 30, 0)), name: 'Ayasofya' };
    // Blue Mosque
    const sultan = this.mosque({ w: 64, d: 64, h: 24, domeR: 17, minarets: 6, minaretH: 58, wall: 0xd8d0c4, domeColor: 0x6d7d8c, halfDomes: 4, smallDomes: 4, flat: 0.95 });
    this.place(sultan, places.sultanahmet, 0.2);
    L.sultanahmet = { pos: sultan.position.clone().add(new V3(0, 25, 0)), name: 'Sultanahmet Camii' };
    // Süleymaniye
    const sul = this.mosque({ w: 60, d: 62, h: 25, domeR: 16, minarets: 4, minaretH: 64, wall: 0xe0d6c4, domeColor: 0x6d7d8c, halfDomes: 2, smallDomes: 4, flat: 0.92 });
    this.place(sul, places.suleymaniye, 0.1);
    L.suleymaniye = { pos: sul.position.clone().add(new V3(0, 25, 0)), name: 'Süleymaniye Camii' };
    // Ortaköy mosque by the bridge
    const ort = this.mosque({ w: 20, d: 20, h: 14, domeR: 7.5, minarets: 2, minaretH: 26, wall: 0xf2ece0, domeColor: 0x707d88, halfDomes: 0, smallDomes: 0, flat: 0.95, courtyard: false });
    this.place(ort, places.ortakoy, Math.PI / 2);
    L.ortakoy = { pos: ort.position.clone().add(new V3(0, 12, 0)), name: 'Ortaköy Camii' };

    // Galata Tower
    const galata = new THREE.Group();
    const stone = this.litMat(0xcdbba0, 0xffc68a, 0.7, { roughness: 0.85 });
    const lead = this.litMat(0x5d6a72, 0x445566, 0.2, { roughness: 0.4, metalness: 0.6 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(8, 9, 48, 32), stone);
    shaft.position.y = 24; galata.add(shaft);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(8.3, 8.3, 5, 32), new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.4, emissive: 0xffb870, emissiveIntensity: 0 }));
    this.litMats.push({ m: band.material, s: 1.6 });
    band.position.y = 50.5; galata.add(band);
    const balc = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 0.8, 32), stone);
    balc.position.y = 48; galata.add(balc);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(9.2, 17, 32), lead);
    roof.position.y = 61.5; galata.add(roof);
    galata.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    this.place(galata, places.galata);
    L.galata = { pos: galata.position.clone().add(new V3(0, 40, 0)), top: galata.position.clone().add(new V3(0, 52, 0)), name: 'Galata Kulesi' };

    // Maiden's Tower
    const kiz = new THREE.Group();
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(26, 32, 6, 20), new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 1 }));
    rock.position.y = 1; kiz.add(rock);
    const white = this.litMat(0xf0ece2, 0xffd7a0, 0.9);
    const kb = new THREE.Mesh(new THREE.BoxGeometry(30, 9, 18), white); kb.position.y = 8; kiz.add(kb);
    const kt = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.6, 20, 16), white); kt.position.set(6, 14, 0); kiz.add(kt);
    const kr = new THREE.Mesh(new THREE.ConeGeometry(4.8, 9, 16), lead); kr.position.set(6, 28.5, 0); kiz.add(kr);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffeecc, emissive: 0xffdd88, emissiveIntensity: 0 }));
    this.litMats.push({ m: lamp.material, s: 8 });
    lamp.position.set(6, 25, 0); kiz.add(lamp);
    kiz.traverse(o => { if (o.isMesh) o.castShadow = true; });
    kiz.position.set(places.kizkulesi.x, 0, places.kizkulesi.z);
    this.root.add(kiz);
    L.kizkulesi = { pos: kiz.position.clone().add(new V3(0, 12, 0)), name: 'Kız Kulesi' };

    // Çamlıca TV tower
    const cam = new THREE.Group();
    const conc = this.litMat(0xdedcd6, 0x9fc4ff, 0.5, { roughness: 0.6 });
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(6, 16, 220, 20), conc); sh.position.y = 110; cam.add(sh);
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(15, 10, 34, 24), new THREE.MeshStandardMaterial({ color: 0x9fb3c4, roughness: 0.1, metalness: 0.9, emissive: 0x7fb0ff, emissiveIntensity: 0 }));
    this.litMats.push({ m: pod.material, s: 2.5 });
    pod.position.y = 235; cam.add(pod);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 4, 115, 10), conc); ant.position.y = 310; cam.add(ant);
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(2.4, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
    this.beacon.position.y = 369; cam.add(this.beacon);
    cam.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.place(cam, places.camlica);
    L.camlica = { pos: cam.position.clone().add(new V3(0, 200, 0)), name: 'Çamlıca Kulesi' };

    // Dolmabahçe Palace
    const pal = new THREE.Group();
    const marble = addWindowShader(new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.5, emissive: 0xffe2b8, emissiveIntensity: 0 }), 0.9, [4, 5]);
    this.litMats.push({ m: marble, s: 0.35 });
    const pb = new THREE.Mesh(new THREE.BoxGeometry(40, 18, 420), marble); pb.position.y = 9; pal.add(pb);
    const pc = new THREE.Mesh(new THREE.BoxGeometry(50, 26, 60), marble); pc.position.y = 13; pal.add(pc);
    const pd = this.dome(14, lead, 0.8); pd.position.y = 26; pal.add(pd);
    pal.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    this.place(pal, places.dolmabahce, 0.05);
    L.dolmabahce = { pos: pal.position.clone().add(new V3(0, 15, 0)), name: 'Dolmabahçe Sarayı' };
  }

  buildBridge() {
    const z = places.bridgeZ;
    const xw = westShore(z) - 30, xe = eastShore(z) + 30;
    const g = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0xc9cdd0, roughness: 0.45, metalness: 0.6 });
    const towerH = 165, deckY = 64, deckW = 33;
    for (const x of [xw, xe]) {
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(6, towerH, 5), steel);
        leg.position.set(x, towerH / 2, z + s * deckW / 2); g.add(leg);
      }
      for (const y of [deckY - 6, 115, towerH - 3]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(5, 5, deckW), steel);
        beam.position.set(x, y, z); g.add(beam);
      }
    }
    const span = xe - xw;
    const deckLen = span + 1400;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(deckLen, 3.5, deckW), new THREE.MeshStandardMaterial({ color: 0x8b9095, roughness: 0.6, metalness: 0.4 }));
    deck.position.set((xw + xe) / 2, deckY, z); g.add(deck);
    // approach piers
    for (let x = xw - 700; x <= xe + 700; x += 70) {
      if (x > xw && x < xe) continue;
      const gh = Math.max(0, height(x, z));
      const ph = deckY - gh;
      if (ph < 2) continue;
      const p = new THREE.Mesh(new THREE.BoxGeometry(4, ph, 12), steel); p.position.set(x, gh + ph / 2, z); g.add(p);
    }
    // cables
    const cableMat = new THREE.MeshStandardMaterial({ color: 0xdadde0, roughness: 0.35, metalness: 0.8, emissive: 0xffffff, emissiveIntensity: 0 });
    this.cableMat = cableMat;
    const hangerPts = [];
    for (const s of [-1, 1]) {
      const pts = [];
      const zz = z + s * deckW / 2;
      const ax0 = xw - 350, ax1 = xe + 350;
      const ay0 = Math.max(0, height(ax0, z)) + 8, ay1 = Math.max(0, height(ax1, z)) + 8;
      pts.push(new V3(ax0, ay0, zz));
      pts.push(new V3(xw, towerH, zz));
      const N = 24;
      for (let i = 1; i < N; i++) {
        const t = i / N; const x = xw + span * t;
        const y = deckY + 6 + (towerH - deckY - 6) * Math.pow(2 * t - 1, 2);
        pts.push(new V3(x, y, zz));
        if (i % 1 === 0) hangerPts.push(x, y, zz, x, deckY, zz);
      }
      pts.push(new V3(xe, towerH, zz));
      pts.push(new V3(ax1, ay1, zz));
      // polyline tube
      const curve = new THREE.CurvePath();
      for (let i = 0; i < pts.length - 1; i++) curve.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
      const fine = [];
      // smooth main span
      const mainCurve = new THREE.CatmullRomCurve3(pts.slice(1, pts.length - 1));
      const tube = new THREE.Mesh(new THREE.TubeGeometry(mainCurve, 120, 0.9, 6), cableMat); g.add(tube);
      for (const [a, b] of [[pts[0], pts[1]], [pts[pts.length - 2], pts[pts.length - 1]]]) {
        const t2 = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 4, 0.9, 6), cableMat); g.add(t2);
      }
      fine.length = 0;
    }
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(hangerPts, 3));
    g.add(new THREE.LineSegments(hg, new THREE.LineBasicMaterial({ color: 0xbfc4c8 })));
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // LED light strip under deck (colour cycling at night)
    const ledG = new THREE.BoxGeometry(span, 0.6, deckW + 1.5);
    const led = new THREE.Mesh(ledG, new THREE.MeshBasicMaterial({ color: 0xff3366 }));
    led.position.set((xw + xe) / 2, deckY - 2, z);
    this.bridgeLights = new THREE.Group();
    this.bridgeLights.add(led);
    this.bridgeLed = led;
    g.add(this.bridgeLights);
    // cars
    const carN = 140;
    const car = new THREE.InstancedMesh(new THREE.BoxGeometry(4.2, 1.4, 1.9), new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xffffff, emissiveIntensity: 1 }), carN);
    this.cars = [];
    for (let i = 0; i < carN; i++) {
      const dir = i % 2 ? 1 : -1;
      this.cars.push({ x: xw - 600 + Math.random() * (span + 1200), lane: dir * (3 + (i % 3) * 3.2), dir, v: 18 + Math.random() * 10 });
      car.setColorAt(i, new THREE.Color(dir > 0 ? 0xff2a20 : 0xfff0d0));
    }
    car.instanceColor.needsUpdate = true;
    car.frustumCulled = false;
    this.carMesh = car;
    this.carRange = [xw - 650, xe + 650];
    g.add(car);
    this.root.add(g);
    this.landmarks.bridge = { pos: new V3((xw + xe) / 2, deckY, z), xw, xe, deckY, towerH, z, name: '15 Temmuz Şehitler Köprüsü' };
  }

  makeFerry(scale = 1, big = false) {
    const g = new THREE.Group();
    const white = this.litMat(0xf4f4f0, 0xffe0a8, 0.25, { roughness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1f2a30, roughness: 0.5 });
    const L = big ? 160 : 60, W = big ? 24 : 12;
    const hull = new THREE.Mesh(new THREE.BoxGeometry(W, 4, L), big ? new THREE.MeshStandardMaterial({ color: 0x8a2a20, roughness: 0.6 }) : white);
    hull.position.y = 1.5; g.add(hull);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 0.8, L + 0.2), dark); stripe.position.y = 0.2; g.add(stripe);
    const bow = new THREE.Mesh(new THREE.CylinderGeometry(W / 2, W / 2, 4, 16, 1, false, 0, Math.PI), hull.material);
    bow.position.set(0, 1.5, L / 2); bow.rotation.y = -Math.PI / 2; g.add(bow);
    const bow2 = bow.clone(); bow2.position.z = -L / 2; bow2.rotation.y = Math.PI / 2; g.add(bow2);
    if (big) {
      for (let i = 0; i < 6; i++) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(W - 4, 8, 16), new THREE.MeshStandardMaterial({ color: [0x2a6ab0, 0xc04030, 0xd0a020, 0x3a9050][i % 4], roughness: 0.7 }));
        c.position.set(0, 7, -55 + i * 19); g.add(c);
      }
      const br = new THREE.Mesh(new THREE.BoxGeometry(W - 2, 14, 12), white); br.position.set(0, 10, -70); g.add(br);
    } else {
      const deck1 = new THREE.Mesh(new THREE.BoxGeometry(W - 1.5, 3, L * 0.8), addWindowShader(new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5 }), 0.95, [1.8, 3])); deck1.position.y = 5; g.add(deck1);
      const deck2 = new THREE.Mesh(new THREE.BoxGeometry(W - 3, 2.6, L * 0.5), deck1.material); deck2.position.y = 7.8; g.add(deck2);
      const fun = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.7, 5, 12), dark); fun.position.y = 11; g.add(fun);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.8, 12), white); ring.position.y = 11.5; g.add(ring);
    }
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    // wake
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(W * 2.5, L * 3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }));
    wake.rotation.x = -Math.PI / 2; wake.position.set(0, 0.15, -L * 1.6);
    g.add(wake);
    g.scale.setScalar(scale);
    return g;
  }

  buildFerries() {
    const routes = [
      [new V3(westShore(880) + 90, 0, 880), new V3(eastShore(1450) - 90, 0, 1450)],
      [new V3(westShore(1250) + 70, 0, 1250), new V3(eastShore(820) - 80, 0, 820)],
      [new V3(westShore(120) + 80, 0, 120), new V3(eastShore(620) - 80, 0, 620)],
      [new V3(westShore(-700) + 90, 0, -700), new V3(eastShore(-900) - 90, 0, -900)],
    ];
    this.ferries = routes.map((r, i) => ({ obj: this.makeFerry(1), a: r[0], b: r[1], t: i * 0.27, speed: 0.012 + i * 0.002 }));
    for (const f of this.ferries) this.root.add(f.obj);
    this.ship = { obj: this.makeFerry(1, true), z: -3000, speed: 9 };
    this.root.add(this.ship.obj);
  }

  buildGulls() {
    this.gulls = [];
    const wingG = new THREE.BufferGeometry();
    wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, 0, 0, -0.3, 1.1, 0.05, -0.1], 3));
    wingG.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, side: THREE.DoubleSide, roughness: 0.8 });
    const bodyG = new THREE.CapsuleGeometry(0.12, 0.5, 4, 6); bodyG.rotateX(Math.PI / 2);
    this.gullGroup = new THREE.Group();
    for (let i = 0; i < 26; i++) {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(bodyG, mat));
      const l = new THREE.Mesh(wingG, mat), r = new THREE.Mesh(wingG, mat);
      r.scale.x = -1; g.add(l, r);
      g.userData = { l, r, a: Math.random() * 6.28, rad: 20 + Math.random() * 60, h: (Math.random() - 0.5) * 20, sp: 0.2 + Math.random() * 0.25, ph: Math.random() * 6 };
      g.scale.setScalar(1.6);
      this.gullGroup.add(g);
      this.gulls.push(g);
    }
    this.gullCenter = new V3(0, 40, 600);
    this.root.add(this.gullGroup);
  }

  buildHezarfen() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 1.2, 4, 8), new THREE.MeshStandardMaterial({ color: 0x7a2e1e }));
    body.rotation.x = Math.PI / 2; g.add(body);
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0); wingShape.quadraticCurveTo(2.5, 1.2, 5.2, 0.2); wingShape.lineTo(4.5, -0.6); wingShape.quadraticCurveTo(2, -0.2, 0, -0.8);
    const wg = new THREE.ShapeGeometry(wingShape); wg.rotateX(-Math.PI / 2);
    const wm = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, side: THREE.DoubleSide, roughness: 0.9 });
    const l = new THREE.Mesh(wg, wm), r = new THREE.Mesh(wg, wm); r.scale.x = -1;
    g.add(l, r);
    g.userData = { l, r };
    g.visible = false;
    g.scale.setScalar(1.5);
    this.hezarfen = g;
    this.root.add(g);
    const from = this.landmarks.galata.top.clone();
    const to = new V3(eastShore(500) + 250, height(eastShore(500) + 250, 500) + 10, 500);
    const mid = from.clone().lerp(to, 0.5); mid.y += 30;
    this.hezarfenCurve = new THREE.QuadraticBezierCurve3(from, mid, to);
    this.hezarfenT = -1;
  }

  startHezarfen() { this.hezarfenT = 0; this.hezarfen.visible = true; }

  update(dt, camera) {
    this.time += dt;
    const t = this.time;
    if (this.water.visible) {
      this.water.material.uniforms.time.value += dt * 0.6;
      this.water.material.uniforms.sunDirection.value.copy(this.env.lightDir);
      this.water.material.uniforms.sunColor.value.copy(this.env.sun.color).multiplyScalar(this.env.timeName === 'night' ? 0.3 : 0.45); // softer glitter, no white-out when facing the sun
    } else {
      this.simpleWater.material.normalMap.offset.set(t * 0.004, t * 0.002);
    }
    // ferries
    for (const f of this.ferries) {
      f.t += dt * f.speed;
      const u = (Math.sin(f.t * Math.PI * 2 - Math.PI / 2) + 1) / 2;
      const p = f.a.clone().lerp(f.b, u);
      const dir = Math.cos(f.t * Math.PI * 2 - Math.PI / 2) >= 0 ? 1 : -1;
      f.obj.position.set(p.x, Math.sin(t * 1.3 + f.t) * 0.15, p.z);
      const v = f.b.clone().sub(f.a).multiplyScalar(dir);
      f.obj.rotation.y = Math.atan2(v.x, v.z);
      f.obj.rotation.z = Math.sin(t * 0.9 + f.t * 3) * 0.015;
    }
    const s = this.ship;
    s.z += s.speed * dt; if (s.z > 1500) s.z = -6000;
    const x = cx(s.z) + hw(s.z) * 0.15;
    const x2 = cx(s.z + 5) + hw(s.z + 5) * 0.15;
    s.obj.position.set(x, 0, s.z);
    s.obj.rotation.y = Math.atan2(x2 - x, 5);
    // gulls
    const gc = this.gullCenter;
    for (const g of this.gulls) {
      const u = g.userData;
      u.a += dt * u.sp;
      const px = gc.x + Math.cos(u.a) * u.rad, pz = gc.z + Math.sin(u.a) * u.rad;
      g.position.set(px, gc.y + u.h + Math.sin(t + u.ph) * 3, pz);
      g.rotation.y = -u.a;
      g.rotation.z = 0.35;
      const flap = Math.sin(t * 7 + u.ph) * 0.5;
      u.l.rotation.z = flap; u.r.rotation.z = -flap;
    }
    // Hezarfen glide
    if (this.hezarfenT >= 0) {
      this.hezarfenT += dt / 24;
      if (this.hezarfenT > 1) { this.hezarfenT = -1; this.hezarfen.visible = false; }
      else {
        const tt = this.hezarfenT;
        const p = this.hezarfenCurve.getPoint(tt), p2 = this.hezarfenCurve.getPoint(Math.min(1, tt + 0.01));
        this.hezarfen.position.copy(p);
        this.hezarfen.lookAt(p2);
        const fl = Math.sin(t * 3) * 0.25;
        this.hezarfen.userData.l.rotation.z = fl; this.hezarfen.userData.r.rotation.z = -fl;
      }
    }
    // bridge LED colours + cars
    if (this.bridgeLed && this.bridgeLights.visible) this.bridgeLed.material.color.setHSL((t * 0.05) % 1, 0.9, 0.55);
    if (this.cableMat) this.cableMat.emissiveIntensity = nightUniform.value * 0.6;
    if (this.cableMat) this.cableMat.emissive.setHSL((t * 0.05 + 0.5) % 1, 0.8, 0.5);
    this.beacon.visible = Math.sin(t * 4) > 0;
    const m4 = new THREE.Matrix4();
    const bz = this.landmarks.bridge.z, by = this.landmarks.bridge.deckY + 2.5;
    const [r0, r1] = this.carRange;
    this.cars.forEach((c, i) => {
      c.x += c.dir * c.v * dt;
      if (c.x > r1) c.x = r0; if (c.x < r0) c.x = r1;
      m4.makeTranslation(c.x, by, bz + c.lane);
      this.carMesh.setMatrixAt(i, m4);
    });
    this.carMesh.instanceMatrix.needsUpdate = true;
  }
}
