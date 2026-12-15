// Stylised geography of Istanbul (metres). North = -z, East = +x.
// The Bosphorus runs north-south, the Golden Horn branches west, the Sea of Marmara is south.

export const cx = (z) => 160 * Math.sin((z + 1000) / 1300);
export const hw = (z) => 560 + 140 * Math.sin(z / 700);
export const westShore = (z) => cx(z) - hw(z);
export const eastShore = (z) => cx(z) + hw(z);
export const marmaraZ = (x) => 1750 + 160 * Math.sin(x / 900);

const GH_Z0 = 1180;
const ghStartX = () => westShore(GH_Z0) + 80;
export const goldenHornZ = (x) => GH_Z0 - (ghStartX() - x) * 0.3;
export const goldenHornHW = (x) => Math.max(70, 210 * (1 - ((ghStartX() - x) / 3600) * 0.65));

// Signed distance-ish to water: >0 land, <0 water
export function landDist(x, z) {
  let d = Math.abs(x - cx(z)) - hw(z);
  d = Math.min(d, marmaraZ(x) - z);
  if (x < ghStartX() && x > -4200) {
    d = Math.min(d, Math.abs(z - goldenHornZ(x)) - goldenHornHW(x));
  }
  return d;
}

function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; }
  return s;
}

const smooth = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

// Named places (computed so they always sit on land / water as intended)
export const places = {
  bridgeZ: -1300,
  galata: { x: westShore(700) - 330, z: 700 },
  ayasofya: { x: westShore(1400) - 330, z: 1390 },
  sultanahmet: { x: westShore(1400) - 560, z: 1440 },
  suleymaniye: { x: -1650, z: 1130 },
  kizkulesi: { x: eastShore(1050) - 230, z: 1050 },
  camlica: { x: eastShore(-300) + 1400, z: -300 },
  dolmabahce: { x: westShore(420) - 60, z: 420 },
  levent: { x: westShore(-2400) - 1000, z: -2400 },
  ortakoy: { x: westShore(-1250) - 90, z: -1250 },
};

export const stadiumSites = {
  seyrantepe: { x: westShore(-3600) - 1500, z: -3600 },
  kadikoy: { x: eastShore(1250) + 520, z: 1250 },
  dolmabahce: { x: westShore(60) - 170, z: 60 },
  olimpiyat: { x: -5200, z: -500 },
};

const flats = [];
for (const k in stadiumSites) flats.push({ ...stadiumSites[k], r0: 175, r1: 330 });
for (const k of ['galata', 'ayasofya', 'sultanahmet', 'suleymaniye', 'camlica', 'dolmabahce', 'ortakoy']) flats.push({ ...places[k], r0: 55, r1: 120 });

function rawHeight(x, z) {
  const d = landDist(x, z);
  if (d < 0) return Math.max(-35, d * 0.15) - 1.5;
  let h = 1.2 + smooth(0, 500, d) * (18 + fbm(x * 0.0012, z * 0.0012) * 70);
  // Çamlıca hill
  const cd = Math.hypot(x - places.camlica.x, z - places.camlica.z);
  h += 190 * Math.exp(-(cd * cd) / (2 * 520 * 520)) * smooth(0, 300, d);
  // historic peninsula seven hills
  h += 22 * Math.exp(-(((x - places.suleymaniye.x) ** 2 + (z - places.suleymaniye.z) ** 2) / (2 * 300 * 300)));
  return h;
}

const flatH = flats.map(f => Math.max(6, rawHeight(f.x, f.z)));

export function height(x, z) {
  let h = rawHeight(x, z);
  if (h < 0) return h;
  for (let i = 0; i < flats.length; i++) {
    const f = flats[i];
    const dd = Math.hypot(x - f.x, z - f.z);
    if (dd < f.r1) h = h + (flatH[i] - h) * smooth(f.r1, f.r0, dd);
  }
  return h;
}

export function siteHeight(site) { return height(site.x, site.z); }

// Exclusion for generic buildings
export function isReserved(x, z) {
  for (const f of flats) if (Math.hypot(x - f.x, z - f.z) < f.r0 + 15) return true;
  if (Math.abs(z - places.bridgeZ) < 60) return true;
  return false;
}
