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
    const R = 80; // joystick travel in px
    let id = null, cx = 0, cy = 0;
    const place = (x, y) => {
      const r = stick.offsetWidth / 2;
      stick.style.left = (x - r) + 'px'; stick.style.top = (y - r) + 'px'; stick.style.bottom = 'auto';
    };
    zone.addEventListener('touchstart', (e) => {
      if (id !== null) return;
      const t = e.changedTouches[0];
      id = t.identifier; cx = t.clientX; cy = t.clientY;
      place(cx, cy); stick.classList.add('on');
      e.preventDefault();
    }, { passive: false });
    window.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) if (t.identifier === id) {
        let dx = (t.clientX - cx) / R, dy = (t.clientY - cy) / R;
        const l = Math.hypot(dx, dy);
        if (l > 1) {
          // let the stick follow the finger so it never "runs out"
          cx += (dx / l) * (l - 1) * R; cy += (dy / l) * (l - 1) * R; place(cx, cy);
          dx /= l; dy /= l;
        }
        const dz = Math.hypot(dx, dy) < 0.12 ? 0 : 1; // small dead zone
        this.stick.x = dx * dz; this.stick.y = -dy * dz;
        knob.style.transform = `translate(${dx * 60}px, ${dy * 60}px)`;
        this.stickSprint = l > 1.15;
      }
    }, { passive: true });
    const end = (e) => {
      for (const t of e.changedTouches) if (t.identifier === id) {
        id = null; this.stick.x = this.stick.y = 0; knob.style.transform = ''; this.stickSprint = false;
        stick.classList.remove('on');
      }
    };
    window.addEventListener('touchend', end); window.addEventListener('touchcancel', end);
    for (const b of document.querySelectorAll('#touch [data-a]')) {
      const a = b.dataset.a;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); this.hit.add(a); this.down.add(a); b.classList.add('down'); }, { passive: false });
      const up = (e) => { e.preventDefault(); this.down.delete(a); b.classList.remove('down'); };
      b.addEventListener('touchend', up, { passive: false });
      b.addEventListener('touchcancel', up, { passive: false });
    }
  }
}
