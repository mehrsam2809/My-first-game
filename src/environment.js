import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

// Lighting presets. Sun is neutral white by day; sunset is a golden hour (warm sun, cool blue sky fill) instead of an
// all-orange sepia wash. env = sky reflection/ambient strength, hemi = extra bounce fill. bloomT is in displayed units.
const SUN_DIST = 900;
const PRESETS = {
  day:    { elev: 46, azim: -140, turb: 2.4, ray: 1.0, mie: 0.0035, g: 0.78, clouds: 0.32, sun: 0xfff5ea, sunI: 3.6, hemiSky: 0xa4c2ea, hemiGround: 0x4a4436, hemiI: 0.45, exp: 0.36, fog: 0xb3c7db, fogD: 0.00005, night: 0, envI: 0.35,
            bloom: 0.2, bloomR: 0.3, bloomT: 3.0, sat: 1.06, contrast: 0.22, vignette: 0.2, tint: 0xffffff },
  sunset: { elev: 9, azim: -100, turb: 2.6, ray: 1.6, mie: 0.0028, g: 0.72, clouds: 0.42, sun: 0xffcf9a, sunI: 2.9, hemiSky: 0x92a8cc, hemiGround: 0x3b3430, hemiI: 0.4, exp: 0.4, fog: 0xb8aca8, fogD: 0.00006, night: 0.22, envI: 0.42,
            bloom: 0.3, bloomR: 0.35, bloomT: 2.2, sat: 1.06, contrast: 0.2, vignette: 0.24, tint: 0xffffff },
  night:  { elev: -9, azim: -100, turb: 1.2, ray: 0.4, mie: 0.002, g: 0.7, clouds: 0.2, sun: 0x9fb8ff, sunI: 0.3, hemiSky: 0x283a66, hemiGround: 0x0b0b12, hemiI: 0.3, exp: 0.6, fog: 0x0b1424, fogD: 0.0001, night: 1, envI: 0.55,
            bloom: 0.6, bloomR: 0.4, bloomT: 0.9, sat: 1.02, contrast: 0.16, vignette: 0.3, tint: 0xffffff },
};


export class Environment {
  constructor(renderer, scene, quality = 'high') {
    this.quality = quality;
    this.renderer = renderer;
    this.scene = scene;
    this.sky = new Sky();
    this.sky.scale.setScalar(60000);
    scene.add(this.sky);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky();
    this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);
    this.pmrem = new THREE.PMREMGenerator(renderer);

    this.sunDir = new THREE.Vector3();
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sm = quality === 'high' ? 4096 : quality === 'medium' ? 2048 : 1024;
    this.sun.shadow.mapSize.set(sm, sm);
    // depth range kept tight (light sits SUN_DIST from the focus): bias is relative to it, and the old 3000 m range with
    // bias -0.0004 meant a 1.2 m offset, which erased every player / goal / roof shadow on the pitch
    this.sun.shadow.bias = -0.00006;
    this.sun.shadow.normalBias = 0.03;
    const sc = this.sun.shadow.camera;
    sc.near = 10; sc.far = SUN_DIST * 2;
    this.setShadowSize(150);
    scene.add(this.sun, this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.6);
    scene.add(this.hemi);

    scene.fog = new THREE.FogExp2(0x000000, 0.0001);

    // stars
    const N = 2500, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const v = new THREE.Vector3().randomDirection();
      v.y = Math.abs(v.y) * 0.95 + 0.05;
      v.normalize().multiplyScalar(30000);
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false;
    scene.add(this.stars);

    // moon
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff6e0, fog: false }));
    this.moon.material.color.multiplyScalar(2.2);
    scene.add(this.moon);

    this.rain = this.makeRain();
    scene.add(this.rain);
    this.rain.visible = false;
    this.preset = null;
    this.nightFactor = 0;
  }

  setShadowSize(s) {
    const sc = this.sun.shadow.camera;
    sc.left = -s; sc.right = s; sc.top = s; sc.bottom = -s;
    sc.updateProjectionMatrix();
    this.shadowSize = s;
    // normal offset ~1 shadow texel: no acne on wide cinematic frusta, still tight contact on the pitch
    this.sun.shadow.normalBias = Math.max(0.02, (2 * s / this.sun.shadow.mapSize.x) * 0.9);
  }

  makeRain() {
    const N = 9000;
    const pos = new Float32Array(N * 2 * 3);
    const seed = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 140, y = Math.random() * 70, z = (Math.random() - 0.5) * 140;
      pos.set([x, y, z, x + 0.05, y + 0.9, z + 0.03], i * 6);
      seed[i * 2] = seed[i * 2 + 1] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color(0xaabbdd) } },
      vertexShader: `attribute float seed; uniform float uTime; uniform vec3 uCam; varying float vA;
        void main(){ vec3 p = position; p.y = mod(p.y - uTime*(26.0+seed*8.0), 70.0) - 20.0;
        p.x = mod(p.x - uCam.x + 70.0, 140.0) - 70.0 + uCam.x; p.z = mod(p.z - uCam.z + 70.0, 140.0) - 70.0 + uCam.z; p.y += uCam.y;
        vA = 0.25 + seed*0.35; gl_Position = projectionMatrix * viewMatrix * vec4(p,1.0); }`,
      fragmentShader: `uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor, vA); }`,
    });
    const l = new THREE.LineSegments(g, m);
    l.frustumCulled = false;
    return l;
  }

  setTime(name) {
    const p = PRESETS[name] || PRESETS.sunset;
    this.preset = p; this.timeName = name;
    const phi = THREE.MathUtils.degToRad(90 - p.elev);
    const theta = THREE.MathUtils.degToRad(p.azim);
    this.sunDir.setFromSphericalCoords(1, phi, theta);
    for (const s of [this.sky, this.envSky]) {
      const u = s.material.uniforms;
      u.turbidity.value = p.turb; u.rayleigh.value = p.ray;
      u.mieCoefficient.value = p.mie; u.mieDirectionalG.value = p.g;
      u.sunPosition.value.copy(this.sunDir);
      if (u.cloudCoverage) u.cloudCoverage.value = p.clouds;
    }
    this.sun.color.set(p.sun);
    this.sun.intensity = p.sunI;
    this.hemi.color.set(p.hemiSky); this.hemi.groundColor.set(p.hemiGround); this.hemi.intensity = p.hemiI;
    this.renderer.toneMappingExposure = p.exp;
    this.scene.fog.color.set(p.fog); this.scene.fog.density = p.fogD;
    this.nightFactor = p.night;
    this.stars.material.opacity = name === 'night' ? 0.9 : 0;
    this.moon.visible = name === 'night';
    // light direction: at night use moon direction
    this.lightDir = name === 'night' ? new THREE.Vector3(0.35, 0.75, 0.4).normalize() : this.sunDir.clone();
    if (this.lightDir.y < 0.08) this.lightDir.y = 0.08, this.lightDir.normalize();
    this.moon.position.copy(new THREE.Vector3(0.35, 0.45, -0.8).normalize().multiplyScalar(28000));
    if (this.envRT) this.envRT.dispose();
    if (name === 'night') {
      // a darker envmap with a little city glow
      const u = this.envSky.material.uniforms;
      u.sunPosition.value.set(0.1, -0.08, -1).normalize();
    }
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 2000);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = p.envI;
  }

  setRain(on) {
    this.rain.visible = on;
    const p = this.preset;
    if (!p) return;
    // overcast: diffuse sky, weak sun, denser grey haze (not just "the same sun plus fog")
    this.scene.fog.density = p.fogD * (on ? 2.4 : 1);
    this.scene.fog.color.set(p.fog); if (on) this.scene.fog.color.lerp(new THREE.Color(0x8a939c), p.night ? 0.2 : 0.6);
    this.hemi.intensity = p.hemiI * (on ? 1.5 : 1);
    this.sun.intensity = p.sunI * (on ? 0.4 : 1);
    for (const s of [this.sky, this.envSky]) if (s.material.uniforms.cloudCoverage) s.material.uniforms.cloudCoverage.value = on ? 0.85 : p.clouds;
  }

  update(dt, time, camera, focus) {
    this.sun.position.copy(focus).addScaledVector(this.lightDir, SUN_DIST);
    this.sun.target.position.copy(focus);
    this.stars.position.copy(camera.position);
    this.rain.material.uniforms.uTime.value = time;
    this.rain.material.uniforms.uCam.value.copy(camera.position);
  }
}
