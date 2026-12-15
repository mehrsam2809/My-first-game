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
    const zone = document.getElementById('stickZone');
    const stick = document.getElementById('stick'), knob = document.getElementById('knob');
    let id = null, cx = 0, cy = 0, R = 110;
    const place = (x, y) => {
      const r = stick.offsetWidth / 2;
      stick.style.left = (x - r) + 'px'; stick.style.top = (y - r) + 'px'; stick.style.bottom = 'auto';
    };
    // Pointer Events + pointer capture: the most reliable way on Android Chrome; the finger can't be "lost"
    const grab = (x, y, pid) => {
      id = pid; cx = x; cy = y;
      R = (stick.offsetWidth / 2) * 0.62;
      place(cx, cy); stick.classList.add('on');
      knob.style.transform = ''; this.stick.x = this.stick.y = 0;
    };
    const move = (x, y) => {
      let dx = (x - cx) / R, dy = (y - cy) / R;
      const l = Math.hypot(dx, dy);
      if (l > 1) {
        // the stick base follows the finger, so the white knob always stays under the thumb
        cx += (dx / l) * (l - 1) * R; cy += (dy / l) * (l - 1) * R; place(cx, cy);
        dx /= l; dy /= l;
      }
      const dz = Math.hypot(dx, dy) < 0.08 ? 0 : 1;
      this.stick.x = dx * dz; this.stick.y = -dy * dz;
      knob.style.transform = `translate(${dx * R}px, ${dy * R}px)`;
      this.stickSprint = l > 0.97;
    };
    const release = () => {
      id = null; this.stick.x = this.stick.y = 0; knob.style.transform = ''; this.stickSprint = false;
      stick.classList.remove('on');
    };
    zone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (id !== null && id !== e.pointerId) { try { zone.releasePointerCapture(id); } catch (_) {} }
      try { zone.setPointerCapture(e.pointerId); } catch (_) {}
      grab(e.clientX, e.clientY, e.pointerId);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      e.preventDefault();
      // use every coalesced sample so fast thumbs feel glued to the knob
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      const last = evs.length ? evs[evs.length - 1] : e;
      move(last.clientX, last.clientY);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) zone.addEventListener(ev, (e) => { if (e.pointerId === id) release(); });
    zone.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    zone.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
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
