import * as THREE from 'three';
import { glowSprite } from './textures.js';

// GPU-light particle system for fireworks, pyro flares and confetti
export class Particles {
  constructor(scene, max = 6000) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.baseSize = new Float32Array(max);
    this.n = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: glowSprite() }, scale: { value: 600 } },
      vertexShader: `attribute float size; varying vec3 vC; uniform float scale;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.a * 3.0, t.a); }`,
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.flareLights = [];
  }
  emit(p, v, color, life, size, grav = -9.8, drag = 0.4) {
    let i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.col.set([color.r, color.g, color.b], i * 3);
    this.life[i] = life; this.maxLife[i] = life; this.baseSize[i] = size; this.grav[i] = grav; this.drag[i] = drag;
  }
  firework(center, scale = 1) {
    const c = new THREE.Color().setHSL(Math.random(), 1, 0.6);
    const c2 = new THREE.Color().setHSL(Math.random(), 1, 0.7);
    const n = 160;
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.randomDirection().multiplyScalar((18 + Math.random() * 6) * scale);
      this.emit(center, v, i % 3 ? c : c2, 1.6 + Math.random() * 0.8, 2.6 * scale, -4 * scale, 1.1);
    }
  }
  flare(p, dt) {
    const v = new THREE.Vector3((Math.random() - 0.5) * 0.8, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 0.8);
    this.emit(p, v, new THREE.Color(1, 0.18 + Math.random() * 0.1, 0.05), 0.5 + Math.random() * 0.4, 0.9, 0.6, 0.6);
    if (Math.random() < 0.35) this.emit(p.clone().add(new THREE.Vector3(0, 1, 0)), new THREE.Vector3((Math.random() - 0.5) * 2, 2 + Math.random() * 2, (Math.random() - 0.5) * 2), new THREE.Color(0.25, 0.08, 0.06), 3, 3.5, 0.3, 0.3);
    void dt;
  }
  confetti(center, colors) {
    for (let i = 0; i < 300; i++) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 14, 6 + Math.random() * 10, (Math.random() - 0.5) * 14);
      this.emit(center, v, new THREE.Color(colors[i % colors.length]).multiplyScalar(0.35), 3 + Math.random() * 2, 0.35, -3, 1.5);
    }
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.size[i] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3;
      const d = 1 - this.drag[i] * dt;
      this.vel[k] *= d; this.vel[k + 1] = this.vel[k + 1] * d + this.grav[i] * dt; this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      const u = this.life[i] / this.maxLife[i];
      this.size[i] = this.baseSize[i] * Math.min(1, u * 2) * (0.8 + Math.random() * 0.4);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true; g.attributes.size.needsUpdate = true; g.attributes.color.needsUpdate = true;
    g.setDrawRange(0, this.n);
  }
}
