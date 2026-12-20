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
    // while a match is on screen the whole page refuses browser gestures (scroll, pull-to-refresh, overscroll),
    // so Chrome never cancels the thumb's touch to start one of its own
    const syncPlaying = () => document.documentElement.classList.toggle('playing', !pad.classList.contains('hidden'));
    new MutationObserver(syncPlaying).observe(pad, { attributes: true, attributeFilter: ['class'] });
    syncPlaying();
    const zone = document.getElementById('stickZone');
    const stick = document.getElementById('stick'), knob = document.getElementById('knob');
    const buzz = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (_) {} };
    // Joystick like standard mobile football games:
    //  - thumb inside the ring: the knob jumps straight under the thumb (instant response)
    //  - thumb anywhere else in the left zone: the ring jumps under the thumb once (no dragging around),
    //    and goes back home when the thumb is lifted
    //  - short thumb travel for full speed, analog speed for small pushes, pushing past the edge = sprint
    let id = null, cx = 0, cy = 0, R = 80, home = null, ring = null;
    const measure = () => {
      stick.style.transform = '';
      const r = stick.getBoundingClientRect();
      home = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 };
      ring = { ...home };
      cx = ring.x; cy = ring.y; R = ring.r * 0.5;
    };
    const move = (x, y) => {
      let dx = (x - cx) / R, dy = (y - cy) / R;
      const l = Math.hypot(dx, dy);
      const k = l > 1 ? 1 / l : 1;
      const kx = dx * k, ky = dy * k;
      // dead zone 0.08, then a response curve that reaches 100% already at 85% travel
      const m = l < 0.08 ? 0 : Math.min(1, (Math.min(l, 1) - 0.08) / 0.77);
      const sc = l > 0 ? (0.35 + 0.65 * m) * (m > 0 ? 1 : 0) / Math.min(l, 1) : 0;
      this.stick.x = kx * sc; this.stick.y = -ky * sc;
      knob.style.transform = `translate(${kx * R}px, ${ky * R}px)`;
      const sp = l > 1.45;
      if (sp && !this.stickSprint) buzz(8);
      this.stickSprint = sp;
      stick.classList.toggle('sprint', sp);
    };
    const release = () => {
      id = null; this.stick.x = this.stick.y = 0; knob.style.transform = ''; this.stickSprint = false;
      stick.style.transform = '';
      stick.classList.remove('on', 'sprint');
    };
    // is this touch plausibly a thumb (and not the palm resting on the screen edge)?
    const aimed = (t) => {
      const d = Math.hypot(t.clientX - home.x, t.clientY - home.y);
      if (d <= home.r * 1.1) return true;
      return !(t.clientX < 22 || t.clientY > innerHeight - 22);
    };
    const find = (list) => { for (const t of list) if (t.identifier === id) return t; return null; };
    zone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (id !== null && find(e.touches)) return; // keep the thumb that already holds the stick
      measure();
      let best = null, bd = 1e9;
      for (const t of e.changedTouches) {
        if (!aimed(t)) continue;
        const d = Math.hypot(t.clientX - home.x, t.clientY - home.y);
        if (d < bd) { bd = d; best = t; }
      }
      if (!best) return;
      id = best.identifier;
      if (bd > home.r) {
        // outside the ring: bring the ring under the thumb (kept fully on screen)
        const nx = Math.max(home.r + 6, Math.min(innerWidth * 0.5, best.clientX));
        const ny = Math.max(home.r + 80, Math.min(innerHeight - home.r - 6, best.clientY));
        stick.style.transform = `translate(${nx - home.x}px, ${ny - home.y}px)`;
        cx = nx; cy = ny;
      }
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

    // Action buttons: one touch layer for the whole right side. A press goes to the nearest button within
    // a generous radius (a thumb that lands slightly off a button still hits it), with a short vibration.
    const btns = [...document.querySelectorAll('#touch [data-a]')];
    const bzone = document.getElementById('btnZone');
    const owned = new Map(); // touch id -> button
    const nearest = (x, y) => {
      let best = null, bd = 1e9;
      for (const b of btns) {
        if (b.offsetParent === null) continue;
        const r = b.getBoundingClientRect();
        const rad = r.width / 2;
        const d = Math.hypot(x - (r.left + rad), y - (r.top + rad)) / Math.max(rad, 44);
        if (d < bd) { bd = d; best = b; }
      }
      return bd <= 1.45 ? best : null;
    };
    const press = (b) => { const a = b.dataset.a; this.hit.add(a); this.down.add(a); b.classList.add('down'); buzz(14); };
    const unpress = (b) => {
      const a = b.dataset.a; b.classList.remove('down');
      for (const v of owned.values()) if (v === b) return; // still held by another finger
      this.down.delete(a);
    };
    const bStart = (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        const b = nearest(t.clientX, t.clientY);
        if (!b) continue;
        owned.set(t.identifier, b); press(b);
      }
    };
    const bEnd = (e) => {
      for (const t of e.changedTouches) {
        const b = owned.get(t.identifier);
        if (!b) continue;
        owned.delete(t.identifier); unpress(b);
      }
    };
    for (const el of [bzone, ...btns]) {
      if (!el) continue;
      el.addEventListener('touchstart', (e) => { e.stopPropagation(); bStart(e); }, { passive: false });
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    window.addEventListener('touchend', bEnd);
    window.addEventListener('touchcancel', bEnd);
    // mouse / pen fallback (desktop testing)
    for (const b of btns) {
      b.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') return; e.preventDefault(); press(b); });
      b.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') { b.classList.remove('down'); this.down.delete(b.dataset.a); } });
    }
  }
}
