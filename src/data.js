// Leagues and teams (real club names, unofficial fan game; player names are fictional except Ronaldo).
const K = (primary, secondary, pattern, extra = {}) => ({ primary, secondary, pattern, trim: secondary, number: '#ffffff', shorts: '#ffffff', socks: primary, gkShirt: '#2fbf4a', ...extra });

export const LEAGUES = {
  superlig: {
    name: 'Süper Lig', flag: '🇹🇷',
    teams: [
      { name: 'Galatasaray', short: 'GS', kit: K('#a90432', '#fdb912', 'halves', { socks: '#a90432' }) },
      { name: 'Fenerbahçe', short: 'FB', kit: K('#ffed00', '#002d72', 'stripes', { number: '#002d72', socks: '#002d72' }) },
      { name: 'Beşiktaş', short: 'BJK', kit: K('#111111', '#f4f4f4', 'stripes', { shorts: '#111111' }) },
      { name: 'Trabzonspor', short: 'TS', kit: K('#7a1530', '#5ab4e5', 'band') },
      { name: 'Başakşehir', short: 'İBFK', kit: K('#f26522', '#19284b', 'solid', { shorts: '#19284b' }) },
      { name: 'Göztepe', short: 'GÖZ', kit: K('#ffd200', '#d71920', 'halves', { number: '#d71920', shorts: '#d71920' }) },
      { name: 'Samsunspor', short: 'SAM', kit: K('#d71920', '#ffffff', 'solid', { shorts: '#ffffff', socks: '#d71920' }) },
      { name: 'Kasımpaşa', short: 'KAS', kit: K('#14213d', '#ffffff', 'band', { shorts: '#14213d' }) },
      { name: 'Konyaspor', short: 'KON', kit: K('#00843d', '#ffffff', 'hoops', { shorts: '#ffffff' }) },
      { name: 'Eyüpspor', short: 'EYP', kit: K('#5b2a86', '#ffd200', 'solid', { number: '#ffd200', shorts: '#5b2a86' }) },
    ],
  },
  laliga: {
    name: 'La Liga', flag: '🇪🇸',
    teams: [
      { name: 'Real Madrid', short: 'RMA', kit: K('#f6f6f6', '#c9a227', 'solid', { number: '#c9a227', shorts: '#f6f6f6', socks: '#f6f6f6' }) },
      { name: 'Barcelona', short: 'BAR', kit: K('#a50044', '#004d98', 'stripes') },
      { name: 'Atlético Madrid', short: 'ATM', kit: K('#cb3524', '#ffffff', 'stripes', { shorts: '#1c2c5b' }) },
      { name: 'Sevilla', short: 'SEV', kit: K('#ffffff', '#d7001e', 'band', { number: '#d7001e' }) },
      { name: 'Real Betis', short: 'BET', kit: K('#00954c', '#ffffff', 'stripes', { shorts: '#00954c' }) },
      { name: 'Athletic Bilbao', short: 'ATH', kit: K('#e30613', '#ffffff', 'stripes', { shorts: '#111111' }) },
    ],
  },
  saudi: {
    name: 'Suudi Pro Lig', flag: '🇸🇦',
    teams: [
      { name: 'Al Nassr', short: 'NAS', kit: K('#fcd116', '#1b3c8c', 'solid', { number: '#1b3c8c', shorts: '#1b3c8c', socks: '#fcd116' }) },
      { name: 'Al Hilal', short: 'HIL', kit: K('#1f4aa8', '#ffffff', 'solid') },
      { name: 'Al Ittihad', short: 'ITT', kit: K('#f2c300', '#111111', 'stripes', { number: '#111', shorts: '#111111' }) },
      { name: 'Al Ahli', short: 'AHL', kit: K('#00843d', '#ffffff', 'band') },
      { name: 'Al Ettifaq', short: 'ETT', kit: K('#0a7a3a', '#d71920', 'hoops') },
      { name: 'Al Shabab', short: 'SHA', kit: K('#ffffff', '#111111', 'band', { number: '#111111' }) },
      { name: 'Al Qadsiah', short: 'QAD', kit: K('#c8102e', '#f2c300', 'solid', { number: '#f2c300', shorts: '#c8102e' }) },
      { name: 'Al Taawoun', short: 'TAA', kit: K('#ffd200', '#003a70', 'band', { number: '#003a70', shorts: '#003a70' }) },
      { name: 'Al Fateh', short: 'FAT', kit: K('#0057b8', '#ffffff', 'stripes', { shorts: '#ffffff' }) },
      { name: 'Al Khaleej', short: 'KHL', kit: K('#1f9a4a', '#f2c300', 'halves', { number: '#ffffff', shorts: '#1f9a4a' }) },
    ],
  },
  premier: {
    name: 'Premier Lig', flag: '🏴',
    teams: [
      { name: 'Manchester United', short: 'MUN', kit: K('#da020e', '#ffffff', 'solid', { shorts: '#ffffff', socks: '#111111' }) },
      { name: 'Manchester City', short: 'MCI', kit: K('#6cabdd', '#1c2c5b', 'solid', { shorts: '#ffffff' }) },
      { name: 'Liverpool', short: 'LIV', kit: K('#c8102e', '#f6eb61', 'solid', { shorts: '#c8102e' }) },
      { name: 'Arsenal', short: 'ARS', kit: K('#ef0107', '#ffffff', 'band', { shorts: '#ffffff' }) },
      { name: 'Chelsea', short: 'CHE', kit: K('#034694', '#ffffff', 'solid', { shorts: '#034694' }) },
      { name: 'Newcastle United', short: 'NEW', kit: K('#111111', '#ffffff', 'stripes', { shorts: '#111111' }) },
    ],
  },
};

const FIRST = ['Emre', 'Burak', 'Arda', 'Kerem', 'Cengiz', 'Hakan', 'Mert', 'Ozan', 'Yusuf', 'Kaan', 'Barış', 'Can', 'Efe', 'Oğuz', 'Serkan', 'Tolga', 'Umut', 'Volkan', 'Deniz', 'Alper', 'Carlos', 'Diego', 'Luis', 'Pablo', 'Marco', 'Salem', 'Fahad', 'Nasser', 'Harry', 'Jack', 'Mason', 'Omar', 'Karim', 'Iker', 'Raúl', 'Sergio'];
const LAST = ['Yılmaz', 'Kaya', 'Demir', 'Şahin', 'Çelik', 'Aydın', 'Öztürk', 'Arslan', 'Doğan', 'Koç', 'García', 'López', 'Torres', 'Ruiz', 'Al-Harbi', 'Al-Dosari', 'Smith', 'Walker', 'Kane', 'Moreno', 'Navarro', 'Polat', 'Erdem', 'Tekin'];

function hashStr(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

export function makeRoster(teamName, { withRonaldo = false, strength = 1, fan = '' } = {}) {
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
  if (fan) {
    roster[7] = { name: fan, num: 10, fan: true, stats: { speed: 9.0, shot: 0.9, pass: 0.9, dribble: 0.9, tackle: 0.6 } };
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
