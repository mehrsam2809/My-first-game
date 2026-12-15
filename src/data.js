// Leagues and teams. Club names are fictional, city-based tributes.
const K = (primary, secondary, pattern, extra = {}) => ({ primary, secondary, pattern, trim: secondary, number: '#ffffff', shorts: '#ffffff', socks: primary, gkShirt: '#2fbf4a', ...extra });

export const LEAGUES = {
  superlig: {
    name: 'Süper Lig', flag: '🇹🇷',
    teams: [
      { name: 'Boğaz Yıldızları', short: 'BYZ', kit: K('#00a7a7', '#ffffff', 'sash', { shorts: '#0b2a3a' }) },
      { name: 'Aslanlar', short: 'ASL', kit: K('#a8072f', '#f9b21a', 'halves', { socks: '#a8072f' }) },
      { name: 'Kanaryalar', short: 'KAN', kit: K('#ffe000', '#0a2a6e', 'stripes', { number: '#0a2a6e', socks: '#0a2a6e' }) },
      { name: 'Kartallar', short: 'KRT', kit: K('#111111', '#f4f4f4', 'stripes', { shorts: '#111111' }) },
      { name: 'Karadeniz Fırtınası', short: 'KDF', kit: K('#7a1530', '#5ab4e5', 'band') },
      { name: 'Bursa Timsahları', short: 'BRS', kit: K('#0f8a3a', '#ffffff', 'stripes') },
    ],
  },
  laliga: {
    name: 'La Liga', flag: '🇪🇸',
    teams: [
      { name: 'Madrid Blancos', short: 'MAD', kit: K('#f6f6f6', '#c9a227', 'solid', { number: '#c9a227', shorts: '#f6f6f6', socks: '#f6f6f6' }) },
      { name: 'Barcelona Azulgrana', short: 'BAR', kit: K('#a50044', '#004d98', 'stripes') },
      { name: 'Madrid Rojiblancos', short: 'ATM', kit: K('#cb3524', '#ffffff', 'stripes', { shorts: '#1c2c5b' }) },
      { name: 'Sevilla', short: 'SEV', kit: K('#ffffff', '#d7001e', 'band', { number: '#d7001e' }) },
      { name: 'Valencia', short: 'VAL', kit: K('#ffffff', '#111111', 'solid', { number: '#111', shorts: '#111111' }) },
      { name: 'Bilbao Leones', short: 'BIL', kit: K('#e30613', '#ffffff', 'stripes', { shorts: '#111111' }) },
    ],
  },
  saudi: {
    name: 'Suudi Pro Lig', flag: '🇸🇦',
    teams: [
      { name: 'Riyad Şövalyeleri', short: 'RYS', kit: K('#f7d117', '#1e3c8c', 'solid', { number: '#1e3c8c', shorts: '#1e3c8c' }) },
      { name: 'Riyad Mavileri', short: 'RYM', kit: K('#0f4bb4', '#ffffff', 'solid') },
      { name: 'Cidde Kaplanları', short: 'CDK', kit: K('#f2c300', '#111111', 'stripes', { number: '#111', shorts: '#111111' }) },
      { name: 'Cidde Yeşilleri', short: 'CDY', kit: K('#0a7a3a', '#ffffff', 'band') },
      { name: 'Dammam Körfez', short: 'DAM', kit: K('#1a8a5a', '#f2f2f2', 'hoops') },
      { name: 'Mekke Bordo', short: 'MEK', kit: K('#7a0f1e', '#f2d27a', 'solid') },
    ],
  },
  premier: {
    name: 'Premier Lig', flag: '🏴',
    teams: [
      { name: 'Manchester Kırmızıları', short: 'MNK', kit: K('#da020e', '#ffffff', 'solid', { shorts: '#ffffff', socks: '#111111' }) },
      { name: 'Manchester Mavileri', short: 'MNM', kit: K('#6cabdd', '#1c2c5b', 'solid', { shorts: '#ffffff' }) },
      { name: 'Liverpool Kızılları', short: 'LIV', kit: K('#c8102e', '#f6eb61', 'solid', { shorts: '#c8102e' }) },
      { name: 'Londra Topçuları', short: 'LON', kit: K('#ef0107', '#ffffff', 'band', { shorts: '#ffffff' }) },
      { name: 'Londra Mavileri', short: 'LMV', kit: K('#034694', '#ffffff', 'solid', { shorts: '#034694' }) },
      { name: 'Newcastle Saksağanları', short: 'NEW', kit: K('#111111', '#ffffff', 'stripes', { shorts: '#111111' }) },
    ],
  },
};

const FIRST = ['Emre', 'Burak', 'Arda', 'Kerem', 'Cengiz', 'Hakan', 'Mert', 'Ozan', 'Yusuf', 'Kaan', 'Barış', 'Can', 'Efe', 'Oğuz', 'Serkan', 'Tolga', 'Umut', 'Volkan', 'Deniz', 'Alper', 'Carlos', 'Diego', 'Luis', 'Pablo', 'Marco', 'Salem', 'Fahad', 'Nasser', 'Harry', 'Jack', 'Mason', 'Omar', 'Karim', 'Iker', 'Raúl', 'Sergio'];
const LAST = ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Aydın', 'Öztürk', 'Arslan', 'Doğan', 'Koç', 'García', 'López', 'Torres', 'Ruiz', 'Al-Harbi', 'Al-Dosari', 'Smith', 'Walker', 'Kane', 'Moreno', 'Navarro', 'Polat', 'Erdem', 'Tekin'];

function hashStr(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

export function makeRoster(teamName, { withRonaldo = false, strength = 1 } = {}) {
  let s = hashStr(teamName);
  const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const nums = [1, 2, 4, 5, 3, 8, 6, 10, 11, 9, 7];
  const roster = nums.map((num, i) => {
    const name = LAST[Math.floor(r() * LAST.length)];
    const role = i === 0 ? 'GK' : i < 5 ? 'DEF' : i < 8 ? 'MID' : 'FWD';
    const base = { GK: [6.6, 0.4, 0.6, 0.3, 0.5], DEF: [7.7, 0.5, 0.7, 0.5, 0.85], MID: [8.0, 0.7, 0.85, 0.7, 0.7], FWD: [8.4, 0.8, 0.75, 0.75, 0.5] }[role];
    const v = () => 0.92 + r() * 0.16;
    return {
      name: FIRST[Math.floor(r() * FIRST.length)][0] + '. ' + name, num,
      stats: { speed: base[0] * v() * (0.96 + strength * 0.04), shot: Math.min(0.95, base[1] * v() * strength), pass: Math.min(0.95, base[2] * v()), dribble: Math.min(0.95, base[3] * v()), tackle: base[4] * v() },
    };
  });
  if (withRonaldo) {
    roster[9] = {
      name: 'RONALDO', num: 7, star: true, height: 1.87, skin: '#d2a07a', hair: '#1a120c',
      stats: { speed: 9.4, shot: 0.97, pass: 0.86, dribble: 0.93, tackle: 0.45 },
    };
  }
  return roster;
}

function colorDist(a, b) {
  const p = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const x = p(a), y = p(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

export function resolveKits(home, away) {
  // away = our team kit stays; change opponent if clash
  if (colorDist(home.kit.primary, away.kit.primary) < 120) {
    const alt = colorDist(home.kit.primary, '#f4f4f4') > 150 ? '#f4f4f4' : '#1d2433';
    return { ...home, kit: { ...home.kit, primary: alt, secondary: home.kit.primary, pattern: 'solid', number: alt === '#f4f4f4' ? '#222222' : '#ffffff', shorts: alt, socks: alt } };
  }
  return home;
}

// ---- season (league) storage ----
const KEY = 'istanbul-gol-season-v1';
export function loadSeason() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
export function saveSeason(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }
export function clearSeason() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }

export function newSeason(leagueId, teamIdx) {
  const L = LEAGUES[leagueId];
  const n = L.teams.length;
  const table = L.teams.map((t, i) => ({ i, name: t.name, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }));
  // round robin (circle method)
  const ids = [...Array(n).keys()];
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let k = 0; k < n / 2; k++) pairs.push([ids[k], ids[n - 1 - k]]);
    rounds.push(pairs);
    ids.splice(1, 0, ids.pop());
  }
  return { leagueId, teamIdx, round: 0, rounds, table, done: false };
}

export function applyResult(season, a, b, ga, gb) {
  const A = season.table[a], B = season.table[b];
  A.p++; B.p++; A.gf += ga; A.ga += gb; B.gf += gb; B.ga += ga;
  if (ga > gb) { A.w++; B.l++; A.pts += 3; } else if (ga < gb) { B.w++; A.l++; B.pts += 3; } else { A.d++; B.d++; A.pts++; B.pts++; }
}

export function simulateScore() {
  const g = () => { const r = Math.random(); return r < 0.3 ? 0 : r < 0.62 ? 1 : r < 0.84 ? 2 : r < 0.95 ? 3 : 4; };
  return [g(), g()];
}

export function sortedTable(season) {
  return [...season.table].sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf);
}

// ---- cup (knockout tournament) ----
export function newCup() {
  const pool = [];
  for (const id in LEAGUES) LEAGUES[id].teams.forEach((t, i) => pool.push({ leagueId: id, i }));
  pool.sort(() => Math.random() - 0.5);
  return { teams: pool.slice(0, 7), stage: 0 };
}
export const CUP_STAGES = ['Çeyrek Final', 'Yarı Final', 'Final'];
