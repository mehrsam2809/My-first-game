// Keyboard + touch input
const MAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', Space: 'shoot', KeyE: 'pass', KeyR: 'lob', KeyQ: 'switch', KeyT: 'skill', KeyC: 'camera',
  KeyP: 'pause', Escape: 'skip', Enter: 'skip', KeyM: 'mute', KeyJ: 'pass', KeyK: 'shoot', KeyL: 'lob',
};

export class Input {
  constructor() {
    this.down = new Set();
    this.hit = new Set();
    this.stick = { x: 0, y: 0 };
    window.addEventListener('keydown', (e) => {
      const a = MAP[e.code];
      if (!a) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.down.has(a)) this.hit.add(a);
      this.down.add(a);
    });
    window.addEventListener('keyup', (e) => { const a = MAP[e.code]; if (a) this.down.delete(a); });
    window.addEventListener('blur', () => this.down.clear());
    this.setupTouch();
  }
  held(a) { return this.down.has(a) || (a === 'sprint' && !!this.stickSprint); }
  pressed(a) { if (this.hit.has(a)) { this.hit.delete(a); return true; } return false; }
  peek(a) { return this.hit.has(a); }
  endFrame() { this.hit.clear(); }
  axes() {
    let x = 0, y = 0;
    if (this.down.has('left')) x -= 1; if (this.down.has('right')) x += 1;
    if (this.down.has('up')) y += 1; if (this.down.has('down')) y -= 1;
    x += this.stick.x; y += this.stick.y;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    return { x, y };
  }
  setupTouch() {
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const pad = document.getElementById('touch');
    if (!pad) return;
    if (!isTouch) { pad.style.display = 'none'; return; }
    document.body.classList.add('touch');
    this.isTouch = true;
    // outside menus and buttons, no touch may start a browser scroll/zoom gesture (it would swallow the joystick's moves)
    document.addEventListener('touchstart', (e) => {
      if (!e.cancelable || !(e.target instanceof Element)) return;
      if (e.target.closest('.screen, button, input, a, #skip')) return;
      e.preventDefault();
    }, { passive: false });
    const zone = document.getElementById('stickZone');
    const stick = document.getElementById('stick'), knob = document.getElementById('knob');
    let id = null, cx = 0, cy = 0, R = 110;
    // Fixed joystick: the ring stays where it is, only the white knob follows the thumb (clamped to the ring).
    // Touch events (not pointer events) are used here: on Android Chrome they are the most reliable for games.
    let ring = null;
    const measure = () => {
      const r = stick.getBoundingClientRect();
      ring = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 };
      cx = ring.x; cy = ring.y; R = ring.r * 0.62;
    };
    const move = (x, y) => {
      let dx = (x - cx) / R, dy = (y - cy) / R;
      const l = Math.hypot(dx, dy);
      if (l > 1) { dx /= l; dy /= l; }
      const dz = l < 0.12 ? 0 : 1;
      this.stick.x = dx * dz; this.stick.y = -dy * dz;
      knob.style.transform = `translate(${dx * R}px, ${dy * R}px)`;
      this.stickSprint = l > 1.05;
    };
    const release = () => {
      id = null; this.stick.x = this.stick.y = 0; knob.style.transform = ''; this.stickSprint = false;
      stick.classList.remove('on');
    };
    // is this touch plausibly a thumb aimed at the stick (and not the palm resting on the screen edge)?
    const aimed = (t) => {
      const d = Math.hypot(t.clientX - ring.x, t.clientY - ring.y);
      if (d <= ring.r * 1.25) return true;
      const nearEdge = t.clientX < 24 || t.clientY > innerHeight - 24;
      return !nearEdge;
    };
    const find = (list) => { for (const t of list) if (t.identifier === id) return t; return null; };
    zone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      measure();
      // keep the thumb that already holds the stick; a palm or second finger must not steal it
      if (id !== null && find(e.touches)) return;
      let best = null, bd = 1e9;
      for (const t of e.changedTouches) {
        if (!aimed(t)) continue;
        const d = Math.hypot(t.clientX - ring.x, t.clientY - ring.y);
        if (d < bd) { bd = d; best = t; }
      }
      if (!best) return;
      id = best.identifier;
      stick.classList.add('on');
      move(best.clientX, best.clientY);
    }, { passive: false });
    const onMove = (e) => {
      if (id === null) return;
      const t = find(e.changedTouches) || find(e.touches);
      if (!t) return;
      if (e.cancelable) e.preventDefault();
      move(t.clientX, t.clientY);
    };
    zone.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchmove', onMove, { passive: false });
    const onEnd = (e) => { if (id !== null && !find(e.touches)) release(); };
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    addEventListener('resize', () => { if (id === null) measure(); });
    zone.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const b of document.querySelectorAll('#touch [data-a]')) {
      const a = b.dataset.a;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_) {} this.hit.add(a); this.down.add(a); b.classList.add('down'); });
      const up = () => { this.down.delete(a); b.classList.remove('down'); };
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, up);
      b.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }
}
