import * as THREE from 'three';

export function canvasTexture(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.userData.canvas = c;
  t.userData.ctx = g;
  return t;
}

// Deterministic pseudo random
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Tileable water normal map generated from summed waves
export function waterNormals(size = 256) {
  const R = rng(7);
  const waves = [];
  for (let i = 0; i < 28; i++) {
    const fx = Math.round((R() * 2 - 1) * (2 + i * 0.6));
    const fy = Math.round((R() * 2 - 1) * (2 + i * 0.6));
    if (fx === 0 && fy === 0) continue;
    waves.push({ fx, fy, a: 1 / (1 + Math.hypot(fx, fy) * 0.7), p: R() * Math.PI * 2 });
  }
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let h = 0;
    for (const w of waves) h += w.a * Math.sin(((w.fx * x + w.fy * y) / size) * Math.PI * 2 + w.p);
    H[y * size + x] = h;
  }
  const data = new Uint8Array(size * size * 4);
  const k = 2.2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const l = H[y * size + ((x - 1 + size) % size)], r = H[y * size + ((x + 1) % size)];
    const d = H[((y - 1 + size) % size) * size + x], u = H[((y + 1) % size) * size + x];
    let nx = (l - r) * k, ny = (d - u) * k, nz = 1;
    const len = Math.hypot(nx, ny, nz);
    nx /= len; ny /= len; nz /= len;
    const i = (y * size + x) * 4;
    data[i] = (nx * 0.5 + 0.5) * 255;
    data[i + 1] = (ny * 0.5 + 0.5) * 255;
    data[i + 2] = (nz * 0.5 + 0.5) * 255;
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// Classic football: black patches at icosahedron vertices, seams on Voronoi edges
export function ballTexture() {
  const W = 512, H = 256;
  const phi = (1 + Math.sqrt(5)) / 2;
  const verts = [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ].map(v => { const l = Math.hypot(...v); return v.map(c => c / l); });
  return canvasTexture(W, H, (g) => {
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      const th = (y + 0.5) / H * Math.PI;
      for (let x = 0; x < W; x++) {
        const ph = (x + 0.5) / W * Math.PI * 2;
        const d = [-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th)];
        let b1 = -2, b2 = -2;
        for (const v of verts) {
          const dot = v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
          if (dot > b1) { b2 = b1; b1 = dot; } else if (dot > b2) b2 = dot;
        }
        let c = 245;
        if (b1 > 0.93) c = 18;
        else if (b1 - b2 < 0.012) c = 150;
        const i = (y * W + x) * 4;
        img.data[i] = c; img.data[i + 1] = c; img.data[i + 2] = c + (c > 200 ? 6 : 0); img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
}

// Pitch: canvas covers 120m x 80m, field 105 x 68
export function pitchTexture(wet = false) {
  const W = 2048, H = 1366;
  return canvasTexture(W, H, (g) => {
    const sx = W / 120, sy = H / 80;
    const R = rng(3);
    // mowing stripes
    for (let i = 0; i < 24; i++) {
      const x0 = -60 + i * 5;
      g.fillStyle = i % 2 ? '#3f8a2e' : '#4a9a35';
      g.fillRect((x0 + 60) * sx, 0, 5 * sx + 1, H);
    }
    // grain
    for (let i = 0; i < 90000; i++) {
      const x = R() * W, y = R() * H;
      const v = R();
      g.fillStyle = v < 0.5 ? 'rgba(20,60,15,0.18)' : 'rgba(140,200,90,0.12)';
      g.fillRect(x, y, 1 + R() * 2, 1 + R() * 3);
    }
    // worn goal mouths
    for (const gx of [-52.5, 52.5]) {
      const grd = g.createRadialGradient((gx + 60) * sx, 40 * sy, 0, (gx + 60) * sx, 40 * sy, 6 * sx);
      grd.addColorStop(0, 'rgba(120,100,60,0.35)'); grd.addColorStop(1, 'rgba(120,100,60,0)');
      g.fillStyle = grd; g.fillRect((gx + 54) * sx, 30 * sy, 12 * sx, 20 * sy);
    }
    g.save();
    g.scale(sx, sy);
    g.translate(60, 40);
    g.strokeStyle = 'rgba(245,250,245,0.92)';
    g.lineWidth = 0.13;
    g.strokeRect(-52.5, -34, 105, 68);
    g.beginPath(); g.moveTo(0, -34); g.lineTo(0, 34); g.stroke();
    g.beginPath(); g.arc(0, 0, 9.15, 0, Math.PI * 2); g.stroke();
    g.fillStyle = g.strokeStyle;
    g.beginPath(); g.arc(0, 0, 0.25, 0, Math.PI * 2); g.fill();
    for (const s of [-1, 1]) {
      const gx = s * 52.5;
      g.strokeRect(Math.min(gx, gx - s * 16.5), -20.16, 16.5, 40.32);
      g.strokeRect(Math.min(gx, gx - s * 5.5), -9.16, 5.5, 18.32);
      g.beginPath(); g.arc(gx - s * 11, 0, 0.22, 0, Math.PI * 2); g.fill();
      g.beginPath();
      const a = Math.acos(5.5 / 9.15);
      if (s > 0) g.arc(gx - 11, 0, 9.15, Math.PI - a, Math.PI + a);
      else g.arc(gx + 11, 0, 9.15, -a, a);
      g.stroke();
      for (const cz of [-1, 1]) {
        g.beginPath();
        g.arc(gx, cz * 34, 1, s > 0 ? (cz > 0 ? Math.PI : Math.PI / 2) : (cz > 0 ? -Math.PI / 2 : 0), s > 0 ? (cz > 0 ? Math.PI * 1.5 : Math.PI) : (cz > 0 ? 0 : Math.PI / 2));
        g.stroke();
      }
    }
    g.restore();
    if (wet) { g.fillStyle = 'rgba(10,30,10,0.18)'; g.fillRect(0, 0, W, H); }
  });
}

export function netTexture() {
  const t = canvasTexture(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h);
    g.stroke();
  }, { repeat: [1, 1] });
  return t;
}

export function jerseyTexture(kit, number, name) {
  return canvasTexture(512, 512, (g, W, H) => {
    const { primary, secondary, pattern } = kit;
    g.fillStyle = primary; g.fillRect(0, 0, W, H);
    g.fillStyle = secondary;
    if (pattern === 'stripes') {
      const n = 10;
      for (let i = 0; i < n; i++) if (i % 2) g.fillRect(i * W / n, 0, W / n, H);
    } else if (pattern === 'halves') {
      g.fillRect(W / 2, 0, W / 2, H);
    } else if (pattern === 'hoops') {
      for (let i = 0; i < 8; i++) if (i % 2) g.fillRect(0, i * H / 8, W, H / 8);
    } else if (pattern === 'sash') {
      for (const off of [0, W]) {
        g.beginPath();
        g.moveTo(off - 0.16 * W, 0); g.lineTo(off - 0.06 * W, 0);
        g.lineTo(off + 0.16 * W, H); g.lineTo(off + 0.06 * W, H); g.closePath(); g.fill();
      }
    } else if (pattern === 'band') {
      g.fillRect(0, H * 0.38, W, H * 0.16);
    }
    // collar / shoulder trim
    g.fillStyle = kit.trim || secondary;
    g.fillRect(0, 0, W, H * 0.06);
    // subtle fabric shading
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, 'rgba(255,255,255,0.08)'); grd.addColorStop(1, 'rgba(0,0,0,0.18)');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},0.04)`;
      g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
    }
    const numColor = kit.number || '#ffffff';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // back number at u = 0.5
    g.font = 'bold 150px Arial Black, Arial, sans-serif';
    g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.strokeText(String(number), W * 0.5, H * 0.5);
    g.fillStyle = numColor; g.fillText(String(number), W * 0.5, H * 0.5);
    if (name) {
      g.font = 'bold 40px Arial, sans-serif';
      g.lineWidth = 5; g.strokeText(name.toUpperCase(), W * 0.5, H * 0.24);
      g.fillText(name.toUpperCase(), W * 0.5, H * 0.24);
    }
    // front small number & crest
    g.font = 'bold 60px Arial Black, Arial, sans-serif';
    g.strokeText(String(number), W * 0.0 + 1, H * 0.55);
    g.fillText(String(number), 1, H * 0.55);
    g.strokeText(String(number), W - 1, H * 0.55);
    g.fillText(String(number), W - 1, H * 0.55);
    g.beginPath(); g.arc(W * 0.93, H * 0.3, 22, 0, Math.PI * 2);
    g.fillStyle = kit.trim || secondary; g.fill();
    g.lineWidth = 4; g.strokeStyle = numColor; g.stroke();
  });
}

export function ledTexture(lines, colors) {
  const t = canvasTexture(2048, 64, (g, W, H) => {
    g.fillStyle = '#050608'; g.fillRect(0, 0, W, H);
    const seg = W / lines.length;
    lines.forEach((txt, i) => {
      g.fillStyle = colors[i % colors.length];
      g.fillRect(i * seg, 0, seg, H);
      g.fillStyle = '#ffffff';
      g.font = 'bold 40px Arial, sans-serif';
      const tw = g.measureText(txt).width;
      if (tw > seg - 16) g.font = `bold ${Math.floor(40 * (seg - 16) / tw)}px Arial, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(txt, i * seg + seg / 2, H / 2 + 2);
    });
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1, H);
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  }, { repeat: [1, 1] });
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export function seatTexture(colA, colB) {
  return canvasTexture(256, 256, (g, W, H) => {
    g.fillStyle = colA; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 16) {
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y + 12, W, 4);
      for (let x = 0; x < W; x += 12) {
        g.fillStyle = Math.random() < 0.12 ? colB : 'rgba(255,255,255,0.06)';
        g.fillRect(x + 1, y + 2, 9, 9);
      }
    }
  }, { repeat: [40, 1] });
}

export function glowSprite() {
  return canvasTexture(64, 64, (g, W, H) => {
    const grd = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.7)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
  });
}

export function textSprite(text, { color = '#fff', bg = 'rgba(0,0,0,0.5)', font = 'bold 44px Arial', w = 512, h = 96 } = {}) {
  const t = canvasTexture(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = color; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
  });
  return t;
}
