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
  held(a) { return this.down.has(a); }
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
    const stick = document.getElementById('stick'), knob = document.getElementById('knob');
    let id = null, cx = 0, cy = 0;
    stick.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; id = t.identifier; const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; e.preventDefault(); }, { passive: false });
    window.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) if (t.identifier === id) {
        let dx = (t.clientX - cx) / 50, dy = (t.clientY - cy) / 50;
        const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
        this.stick.x = dx; this.stick.y = -dy;
        knob.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`;
        if (l > 0.95) this.down.add('sprint'); else this.down.delete('sprint');
      }
    }, { passive: true });
    const end = (e) => { for (const t of e.changedTouches) if (t.identifier === id) { id = null; this.stick.x = this.stick.y = 0; knob.style.transform = ''; this.down.delete('sprint'); } };
    window.addEventListener('touchend', end); window.addEventListener('touchcancel', end);
    for (const b of document.querySelectorAll('#touch [data-a]')) {
      const a = b.dataset.a;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); this.hit.add(a); this.down.add(a); }, { passive: false });
      b.addEventListener('touchend', (e) => { e.preventDefault(); this.down.delete(a); }, { passive: false });
    }
  }
}
