import * as THREE from 'three';

const V3 = THREE.Vector3;
const ease = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOut = (t) => 1 - Math.pow(1 - t, 2.2);

// A shot = { path: Vector3[] (camera), look: Vector3[] | fn, dur, fov, title, text, onStart }
export class Director {
  constructor(camera, ui) {
    this.camera = camera; this.ui = ui;
    this.shots = null; this.i = 0; this.t = 0; this.onDone = null;
  }
  get active() { return !!this.shots; }
  play(shots, onDone) {
    this.shots = shots; this.i = -1; this.onDone = onDone;
    this.ui.letterbox(true);
    this.next();
  }
  next() {
    this.i++;
    if (this.i >= this.shots.length) { this.finish(); return; }
    const s = this.shots[this.i];
    this.t = 0;
    s._path = s.path.length > 1 ? new THREE.CatmullRomCurve3(s.path, false, 'centripetal') : null;
    s._look = Array.isArray(s.look) && s.look.length > 1 ? new THREE.CatmullRomCurve3(s.look, false, 'centripetal') : null;
    if (s.onStart) s.onStart();
    this.ui.caption(s.title || '', s.text || '');
    this.ui.flash(this.i === 0 ? 0 : 0.35);
  }
  skip() { if (this.shots) this.finish(); }
  finish() {
    const cb = this.onDone;
    this.shots = null;
    this.ui.caption('', '');
    this.ui.letterbox(false);
    if (cb) cb();
  }
  update(dt) {
    if (!this.shots) return;
    const s = this.shots[this.i];
    this.t += dt;
    const u = Math.min(1, this.t / s.dur);
    const e = s.ease === 'out' ? easeOut(u) : s.ease === 'linear' ? u : ease(u);
    const cam = this.camera;
    if (s._path) cam.position.copy(s._path.getPoint(e)); else cam.position.copy(s.path[0]);
    let look;
    if (typeof s.look === 'function') look = s.look(e);
    else if (s._look) look = s._look.getPoint(e);
    else look = s.look[0] || s.look;
    cam.lookAt(look);
    if (s.roll) cam.rotateZ(s.roll * Math.sin(e * Math.PI));
    const fov = s.fov2 != null ? THREE.MathUtils.lerp(s.fov || 50, s.fov2, e) : (s.fov || 50);
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    if (s.onUpdate) s.onUpdate(e, dt);
    if (this.t >= s.dur) this.next();
  }
}

// helpers to author shots
export function orbit(center, r, h, a0, a1, n = 8) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * i / n;
    pts.push(new V3(center.x + Math.cos(a) * r, center.y + h, center.z + Math.sin(a) * r));
  }
  return pts;
}
