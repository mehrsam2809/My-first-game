// Synthesised crowd/whistle/kicks + a recorded (AI-voiced) Turkish commentator
const VO = { kickoff: 3, goal_star: 3, goal: 3, goal_against: 2, shot_star: 3, shot: 3, save: 3, catch: 2, post: 2, bicycle: 2, header: 2,
  volley: 1, skill: 2, steal: 2, corner: 2, throwin: 1, goalkick: 1, halftime: 2, fulltime: 2, siu: 1 };
export class Audio {
  constructor() {
    this.ctx = null; this.muted = false; this.voice = true; this.excite = 0.3;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.8; this.master.connect(ctx.destination);
    // crowd noise
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c); let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11; }
    }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    this.crowdFilter = ctx.createBiquadFilter(); this.crowdFilter.type = 'bandpass'; this.crowdFilter.frequency.value = 700; this.crowdFilter.Q.value = 0.6;
    this.crowdGain = ctx.createGain(); this.crowdGain.gain.value = 0;
    src.connect(this.crowdFilter).connect(this.crowdGain).connect(this.master);
    src.start();
    // "chant" voices: formant-ish detuned saws gated by rhythm
    this.chantGain = ctx.createGain(); this.chantGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    for (const f of [196, 197.5, 246.9, 293.7, 294.5]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start();
      this.chantOsc = (this.chantOsc || []).concat(o);
    }
    lp.connect(this.chantGain).connect(this.master);
    this.beat = 0;
    this.loadVoice();
  }
  // ---- commentator ----
  loadVoice() {
    this.vo = {}; this.voLast = {};
    this.voGain = this.ctx.createGain(); this.voGain.gain.value = 1.15; this.voGain.connect(this.master);
    for (const [k, n] of Object.entries(VO)) {
      this.vo[k] = [];
      for (let i = 0; i < n; i++) {
        fetch(`assets/vo/${k}_${i}.mp3`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))
          .then(ab => new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej)))
          .then(buf => this.vo[k].push(buf)).catch(() => { /* fall back to speech synthesis */ });
      }
    }
  }
  // play a commentator line; higher priority interrupts lower. Returns false if no clip is available.
  commentate(key, priority = 1) {
    if (!this.ctx || !this.vo || !this.vo[key] || !this.vo[key].length) return false;
    if (this.muted || !this.voice) return true;
    const now = this.ctx.currentTime;
    if (this.voSrc && now < this.voEnd) {
      if (priority <= this.voPri) return true; // someone is already talking
      try { this.voSrc.stop(); } catch { /* ignore */ }
    }
    const arr = this.vo[key];
    let i = Math.floor(Math.random() * arr.length);
    if (arr.length > 1 && i === this.voLast[key]) i = (i + 1) % arr.length;
    this.voLast[key] = i;
    const src = this.ctx.createBufferSource(); src.buffer = arr[i];
    src.connect(this.voGain); src.start();
    this.voSrc = src; this.voPri = priority; this.voEnd = now + arr[i].duration;
    try { window.speechSynthesis && speechSynthesis.cancel(); } catch { /* ignore */ }
    return true;
  }
  setCrowd(level) { this.crowdLevel = level; }
  update(dt, excite, active) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const lvl = this.muted || !active ? 0 : 0.25 + excite * 0.75;
    this.crowdGain.gain.setTargetAtTime(lvl, t, 0.3);
    this.crowdFilter.frequency.setTargetAtTime(600 + excite * 900, t, 0.3);
    // davul (drum) + chant rhythm
    if (active && !this.muted) {
      this.beat += dt;
      const period = 0.42;
      if (this.beat > period) {
        this.beat -= period;
        this.step = (this.step || 0) + 1;
        const pat = [1, 0, 1, 0, 1, 1, 1, 0];
        if (pat[this.step % 8]) this.drum(0.5 + excite * 0.4);
        const chantOn = (this.step % 16) < 8 && excite > 0.25;
        this.chantGain.gain.setTargetAtTime(chantOn ? 0.018 + excite * 0.02 : 0, t, 0.08);
        if (this.chantOsc) {
          const notes = [[196, 246.9, 293.7], [220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6]];
          const n = notes[Math.floor(this.step / 2) % 4];
          this.chantOsc.forEach((o, i) => o.frequency.setTargetAtTime(n[i % 3] * (i > 2 ? 1.004 : 1), t, 0.05));
        }
      }
    } else if (this.chantGain) this.chantGain.gain.setTargetAtTime(0, t, 0.2);
  }
  env(node, t, a, d, peak) { node.gain.setValueAtTime(0, t); node.gain.linearRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  drum(v = 0.7) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.25);
    const g = ctx.createGain(); this.env(g, t, 0.005, 0.3, 0.35 * v);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.4);
  }
  kick(power = 0.5) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = ctx.createBufferSource();
    const b = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate);
    const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 300);
    n.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900 + power * 900;
    const g = ctx.createGain(); g.gain.value = 0.4 + power * 0.6;
    n.connect(f).connect(g).connect(this.master); n.start(t);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.08);
    const og = ctx.createGain(); this.env(og, t, 0.002, 0.1, 0.5 * power);
    o.connect(og).connect(this.master); o.start(t); o.stop(t + 0.15);
  }
  post() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    for (const f of [880, 1320, 2093]) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = ctx.createGain(); this.env(g, t, 0.002, 0.6, 0.12);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.7);
    }
  }
  whistle(n = 1) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    for (let k = 0; k < n; k++) {
      const t = ctx.currentTime + k * 0.45;
      const dur = n === 3 && k === 2 ? 0.9 : 0.32;
      const o = ctx.createOscillator(); o.frequency.value = 2900;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 28; const lg = ctx.createGain(); lg.gain.value = 120;
      lfo.connect(lg).connect(o.frequency);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.02); g.gain.setValueAtTime(0.12, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
      o.connect(g).connect(this.master); o.start(t); lfo.start(t); o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
    }
  }
  roar() {
    if (!this.ctx) return;
    this.crowdGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.crowdGain.gain.setTargetAtTime(this.muted ? 0 : 1.6, this.ctx.currentTime, 0.05);
  }
  boom() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const n = ctx.createBufferSource();
    const b = ctx.createBuffer(1, ctx.sampleRate * 1.2, ctx.sampleRate);
    const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 9000);
    n.buffer = b;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
    const g = ctx.createGain(); g.gain.value = 0.5;
    n.connect(f).connect(g).connect(this.master); n.start(t);
  }
  say(text, { rate = 1.05, pitch = 1, lang = 'tr-TR' } = {}) {
    if (this.muted || !this.voice || !window.speechSynthesis) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang; u.rate = rate; u.pitch = pitch; u.volume = 1;
      const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.startsWith(lang.slice(0, 2)));
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch { /* ignore */ }
  }
  hush() { try { window.speechSynthesis && speechSynthesis.cancel(); } catch { /* ignore */ } }
}
