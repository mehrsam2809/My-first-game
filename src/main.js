import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { makeFinalPass, tuneBloom } from './post.js';
import { Environment } from './environment.js';
import { City } from './city.js';
import { Stadium, STADIUMS } from './stadium.js';
import { Match, HL } from './match.js';
import { Footballer } from './player.js';
import { Director, orbit } from './cinematics.js';
import { Particles } from './effects.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { stadiumSites, height, places, westShore, eastShore } from './geo.js';
import { LEAGUES, makeRoster, resolveKits, loadSeason, saveSeason, clearSeason, newSeason, applyResult, simulateScore, sortedTable, newCup, CUP_STAGES } from './data.js';

const V3 = THREE.Vector3;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// ---------------- settings ----------------
const touchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
// tablets/phones start on medium quality (no extra shadow maps, lighter resolution); high stays one tap away in Settings
// one-time reset of saved settings after the graphics/controls update (the surprise name is kept)
if (localStorage.getItem('istanbul-gol-v') !== '2') {
  try { const o = JSON.parse(localStorage.getItem('istanbul-gol-settings') || '{}'); localStorage.setItem('istanbul-gol-settings', JSON.stringify(o.fan ? { fan: o.fan } : {})); } catch (_) { localStorage.removeItem('istanbul-gol-settings'); }
  localStorage.setItem('istanbul-gol-v', '2');
}
const settings = Object.assign({ quality: touchDevice ? 'medium' : 'high', voice: 'on', time: 'sunset', weather: 'clear', half: '180', difficulty: 'normal', stadium: 'kadikoy' }, JSON.parse(localStorage.getItem('istanbul-gol-settings') || '{}'));
if (params.get('q')) settings.quality = params.get('q');
const saveSettings = () => localStorage.setItem('istanbul-gol-settings', JSON.stringify(settings));
document.getElementById('resetSettings')?.addEventListener('click', () => {
  if (!confirm('Tüm ayarlar varsayılana dönsün mü? (Sürpriz isim kalır)')) return;
  localStorage.setItem('istanbul-gol-settings', JSON.stringify(settings.fan ? { fan: settings.fan } : {}));
  location.reload();
});
const Q = settings.quality;
if (params.get('isim')) { settings.fan = params.get('isim'); localStorage.setItem('istanbul-gol-settings', JSON.stringify(settings)); }
function applyFanBranding() {
  const f = fanName();
  document.querySelectorAll('.logo small').forEach(el => { el.textContent = f ? `${f} İÇİN ÖZEL` : "BOĞAZ'IN YILDIZLARI"; });
}
const fanName = () => (settings.fan || '').trim().toLocaleUpperCase('tr-TR').slice(0, 14);

// ---------------- renderer ----------------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
// render-resolution cap per tier (CSS px * this). adaptResolution() moves between PR_MIN and PR_MAX at run time.
const PR_MAX = Math.min(window.devicePixelRatio || 1, Q === 'high' ? 1.75 : Q === 'medium' ? 1.3 : 1);
const PR_MIN = Math.min(PR_MAX, Q === 'high' ? 1 : Q === 'medium' ? 0.9 : 0.75);
renderer.setPixelRatio(PR_MAX);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.3, 70000);
camera.position.set(0, 300, 3000);

const rtSize = new THREE.Vector2(); renderer.getDrawingBufferSize(rtSize);
// MSAA on every tier: on tablet (tile-based) GPUs 2-4x MSAA is resolved on-chip and costs little
const rt = new THREE.WebGLRenderTarget(rtSize.x, rtSize.y, { type: THREE.HalfFloatType, samples: Q === 'low' ? 2 : 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = tuneBloom(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.3, 0.35, 3), { clamp: 8, scale: Q === 'high' ? 1 : 0.5 });
composer.addPass(bloom);
const finalPass = makeFinalPass({ sharpen: Q === 'high' ? 0.3 : 0.45 });
composer.addPass(finalPass);

function onResize() {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(innerWidth, innerHeight);
}
addEventListener('resize', onResize);
addEventListener('orientationchange', () => setTimeout(onResize, 250));

// ---------------- UI helpers ----------------
const ui = {
  letterbox(on) { document.body.classList.toggle('cine', on); $('skip').classList.toggle('hidden', !on); },
  caption(t, p) {
    const c = $('caption');
    clearTimeout(this._ct);
    if (!t) { c.classList.remove('show'); return; }
    c.classList.remove('show');
    this._ct = setTimeout(() => { c.querySelector('h2').textContent = t; c.querySelector('p').textContent = p || ''; c.classList.add('show'); }, 250);
  },
  flash(d) { if (!d) return; const f = $('flash'); f.style.opacity = 1; setTimeout(() => f.style.opacity = 0, d * 1000); },
  fade(v) { $('fade').style.opacity = v; },
  show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.add('hidden'); if (id) $(id).classList.remove('hidden'); },
  toast(t) { const e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(this._tt); this._tt = setTimeout(() => e.style.display = 'none', 2500); },
};

const progress = (p, msg) => { $('loading').querySelector('.bar div').style.width = (p * 100) + '%'; if (msg) $('loading').querySelector('.msg').textContent = msg; };
const tick = () => new Promise(r => setTimeout(r, 30));

// ---------------- world ----------------
let env, city, particles;
const stadiums = {};
const audio = new Audio();
const input = new Input();
const director = new Director(camera, ui);
let app = { mode: 'loading', match: null, stadium: null, ctx: null, time: 0, timeScale: 1 };
window.__app = app;

async function build() {
  progress(0.05, 'Gökyüzü ve Boğaz hazırlanıyor…'); await tick();
  env = new Environment(renderer, scene, Q);
  env.setTime('sunset');
  progress(0.2, 'İstanbul inşa ediliyor… (binalar, camiler, köprü)'); await tick();
  city = new City(scene, env, Q);
  progress(0.65, 'Stadyumlar kuruluyor…'); await tick();
  for (const id in STADIUMS) {
    const site = stadiumSites[id];
    stadiums[id] = new Stadium(STADIUMS[id], scene, new V3(site.x, height(site.x, site.z), site.z), { detailed: false, quality: Q });
    stadiums[id].enableLights(false, env.nightFactor, Q);
    await tick();
  }
  particles = new Particles(scene);
  progress(0.9, 'Shader\'lar derleniyor…'); await tick();
  applyTime('sunset', false);
  camera.position.set(places.kizkulesi.x - 300, 60, places.kizkulesi.z + 500);
  camera.lookAt(places.galata.x, 40, places.galata.z);
  try { await renderer.compileAsync(scene, camera); } catch { renderer.compile(scene, camera); }
  progress(1, 'Hazır!');
}

function applyTime(name, rain) {
  env.setTime(name);
  env.setRain(!!rain);
  city.setNight(env.nightFactor + (rain ? 0.2 : 0));
  for (const id in stadiums) stadiums[id].enableLights(app.stadium && app.stadium === stadiums[id] && app.mode === 'match', env.nightFactor, Q);
  // bloom + grade follow the time of day; thresholds are in displayed (post-exposure) units so only real lights glow
  const p = env.preset, g = finalPass.uniforms;
  bloom.strength = p.bloom; bloom.radius = p.bloomR;
  bloom.threshold = p.bloomT / p.exp; bloom.highPassUniforms.uClamp.value = (p.bloomT + 1.5) / p.exp;
  g.uSat.value = p.sat * (rain ? 0.88 : 1); g.uContrast.value = p.contrast; g.uVignette.value = p.vignette; g.uTint.value.set(p.tint);
}

// ---------------- shots ----------------
const L = () => city.landmarks;
function stadiumShot(id, dur = 4.2, text) {
  const st = stadiums[id], c = st.root.position, def = STADIUMS[id];
  return {
    path: orbit(c, 330, 150, 0.4, 1.4, 6), look: [c.clone().setY(c.y + 10)], dur, fov: 40,
    title: def.name, text: text || `${def.district} · ${def.capacity} seyirci`,
  };
}

function introShots() {
  const lm = L();
  const br = lm.bridge;
  const gal = lm.galata.pos, aya = lm.ayasofya.pos, sul = lm.sultanahmet.pos, kiz = lm.kizkulesi.pos, cam = lm.camlica.pos, ort = lm.ortakoy.pos;
  const shots = [
    { path: [new V3(-200, 900, 4200), new V3(-300, 520, 2600)], look: [new V3(-500, 0, 900), new V3(-300, 30, 0)], dur: 7, fov: 45, title: 'İSTANBUL', text: 'İki kıta. Bir şehir. Tek tutku.', ease: 'out' },
    { path: [new V3(br.xw + 160, 18, br.z + 1500), new V3((br.xw + br.xe) / 2 - 40, 24, br.z + 350), new V3((br.xw + br.xe) / 2 + 20, 34, br.z - 500)], look: (e) => e < 0.62 ? new V3((br.xw + br.xe) / 2, 80, br.z) : new V3((br.xw + br.xe) / 2, 80 - (e - 0.62) * 80, br.z - 1500 * (e - 0.62) / 0.38), dur: 8, fov: 55, roll: 0.05, title: '15 Temmuz Şehitler Köprüsü', text: '1973\'te açıldı · Avrupa ile Asya\'yı birbirine bağlar · Şimdi altından geçiyoruz!' },
    { path: [new V3(ort.x + 220, 14, ort.z + 160), new V3(ort.x + 120, 18, ort.z + 40)], look: [ort.clone(), ort.clone().add(new V3(0, 20, -80))], dur: 5.5, fov: 40, title: 'Ortaköy Camii', text: 'Boğaz\'ın kıyısında, köprünün gölgesinde bir kartpostal.' },
    { path: orbit(gal, 150, 25, 2.3, 3.9, 8), look: [gal], dur: 7, fov: 42, title: 'Galata Kulesi · 1348', text: 'Efsaneye göre Hezarfen Ahmed Çelebi kanatlarını takıp buradan Üsküdar\'a uçtu. Bak, işte uçuyor!', onStart: () => { city.startHezarfen(); city.gullCenter.copy(gal).add(new V3(0, 10, 0)); } },
    { path: [city.landmarks.galata.top.clone().add(new V3(-30, 15, -40)), city.landmarks.galata.top.clone().add(new V3(400, 30, -260))], look: () => city.hezarfen.position.clone(), dur: 6, fov: 38, title: 'Hezarfen\'in Uçuşu', text: '17. yüzyıl · Galata\'dan Asya yakasına süzülen ilk "insan kuş".' },
    { path: [aya.clone().add(new V3(-420, 160, 380)), aya.clone().add(new V3(160, 70, 220))], look: [sul, aya], dur: 7, fov: 40, title: 'Ayasofya & Sultanahmet', text: 'Ayasofya 537\'de tamamlandı. Sultanahmet Camii\'nin altı minaresi gökyüzüne uzanır.', onStart: () => city.gullCenter.copy(aya).add(new V3(80, 30, 100)) },
    { path: [kiz.clone().add(new V3(-240, 3, 200)), kiz.clone().add(new V3(-90, 6, 60))], look: [kiz.clone().add(new V3(0, 10, 0))], dur: 6, fov: 45, title: 'Kız Kulesi', text: 'Üsküdar açıklarında, efsanelerle dolu küçük bir ada. Sudaki yansımasına dikkat!', onStart: () => city.gullCenter.copy(kiz).add(new V3(-50, 15, 40)) },
    { path: [cam.clone().add(new V3(-500, -120, 300)), cam.clone().add(new V3(-260, 60, 160))], look: [cam.clone().add(new V3(0, -60, 0)), cam.clone().add(new V3(0, 150, 0))], dur: 5.5, fov: 45, title: 'Çamlıca Kulesi', text: 'Asya yakasının tepesinde, şehrin en yüksek noktası.' },
    stadiumShot('seyrantepe', 3.6), stadiumShot('kadikoy', 3.6), stadiumShot('dolmabahce', 3.6, 'Beşiktaş · Boğaz\'a sıfır'), stadiumShot('olimpiyat', 3.6, 'Başakşehir · 75.000 seyirci · Hilal çatı'),
  ];
  return shots;
}

// Ronaldo reveal: spawn a showcase player in the Olympic stadium
let showcase = null;
function revealShot() {
  const st = stadiums.olimpiyat;
  const c = st.root.position;
  if (!showcase) {
    const team = LEAGUES.saudi.teams[0];
    showcase = new Footballer({ kit: team.kit, number: 7, name: 'RONALDO', star: true, height: 1.87, skin: '#d2a07a', hair: '#1a120c', seed: 7 });
    showcase.holder = new THREE.Group();
    showcase.holder.add(showcase.root);
    scene.add(showcase.holder);
    const spot = new THREE.SpotLight(0xfff4e0, 2.2, 0, 0.3, 0.5, 0);
    spot.position.set(c.x + 6, c.y + 30, c.z + 14);
    spot.target = showcase.root;
    spot.castShadow = true;
    showcase.spot = spot; scene.add(spot);
  }
  showcase.root.visible = true; showcase.spot.visible = true;
  showcase.holder.position.copy(c);
  showcase.root.position.set(0, 0, 0);
  showcase.root.rotation.y = 0;
  showcase.anim.speed = 0;
  const target = c.clone().add(new V3(0, 1.3, 0));
  return {
    path: [c.clone().add(new V3(-6, 1.0, 14)), c.clone().add(new V3(-1, 1.4, 5)), c.clone().add(new V3(2, 1.6, 4.2))], look: (e) => target.clone().add(new V3(0, -0.2 + e * 0.3, 0)), dur: 6.5, fov: 35, fov2: 30,
    title: 'CRISTIANO RONALDO', text: 'Boğaz\'ın yeni yıldızı İstanbul\'da! #7',
    onStart: () => { showcase.setAction('siu'); showcase.anim.actionT = -2.2; },
    onUpdate: (e, dt) => { showcase.update(dt); },
  };
}
function hideShowcase() { if (showcase) { showcase.root.visible = false; showcase.spot.visible = false; } }

function playIntro(after) {
  app.mode = 'cine';
  ui.show(null);
  applyTime('sunset', false);
  city.setWaterMode('reflect');
  const shots = introShots();
  shots.push(revealShot());
  shots.push({ path: [stadiums.olimpiyat.root.position.clone().add(new V3(0, 30, 120)), new V3(0, 1400, 3500)], look: [stadiums.olimpiyat.root.position, new V3(-400, 0, 600)], dur: 6, fov: 50, title: 'İSTANBUL GOL', text: 'Boğaz\'ın Yıldızları · Maç başlıyor!', onStart: () => audio.boom() });
  director.play(shots, () => { hideShowcase(); after && after(); });
}

function interludeShots() {
  const lm = L();
  const pool = [
    { path: orbit(lm.sultanahmet.pos, 260, 120, 2.2, 3.2), look: [lm.sultanahmet.pos], dur: 6, fov: 40, title: 'Sultanahmet Camii', text: '1616\'da tamamlandı · Mavi İznik çinileriyle ünlü.' },
    { path: [lm.dolmabahce.pos.clone().add(new V3(300, 20, 250)), lm.dolmabahce.pos.clone().add(new V3(200, 25, -120))], look: [lm.dolmabahce.pos], dur: 6, fov: 40, title: 'Dolmabahçe Sarayı', text: '1856 · Boğaz kıyısında beyaz bir mermer rüyası.' },
    { path: orbit(lm.suleymaniye.pos, 240, 90, 0.5, 1.6), look: [lm.suleymaniye.pos], dur: 6, fov: 40, title: 'Süleymaniye Camii', text: 'Mimar Sinan\'ın şaheseri, Haliç\'e bakan tepede.' },
    { path: [lm.kizkulesi.pos.clone().add(new V3(200, 40, -200)), lm.kizkulesi.pos.clone().add(new V3(-150, 15, -60))], look: [lm.kizkulesi.pos], dur: 6, fov: 45, title: 'Üsküdar & Kız Kulesi', text: 'Vapurlar iki kıta arasında mekik dokuyor.' },
    { path: [new V3(lm.bridge.xe + 300, 200, lm.bridge.z - 700), new V3(lm.bridge.xw - 200, 120, lm.bridge.z + 400)], look: [lm.bridge.pos], dur: 6, fov: 45, title: 'Boğaziçi', text: 'Karadeniz\'i Marmara\'ya bağlayan yaklaşık 30 km\'lik su yolu.' },
    { path: orbit(lm.galata.pos, 200, 60, 2, 3.2), look: [lm.galata.pos], dur: 6, fov: 40, title: 'Galata', text: 'Karaköy\'ün yokuşlarında simit kokusu.' },
  ];
  pool.sort(() => Math.random() - 0.5);
  return pool.slice(0, 3);
}

function flyToStadiumShots(id) {
  const st = stadiums[id], c = st.root.position, def = STADIUMS[id];
  return [
    { path: [c.clone().add(new V3(-900, 420, 900)), c.clone().add(new V3(-260, 160, 260)), c.clone().add(new V3(0, 70, 120)), c.clone().add(new V3(20, 28, 70))], look: (e) => c.clone().add(new V3(0, 20 - e * 20, 0)), dur: 7, fov: 45, title: def.name, text: `${def.district} · ${def.capacity} seyirci · Ev sahibi: ${app.ctx.teams[1].name}`, ease: 'linear' },
    { path: orbit(c.clone(), 46, 6, Math.PI * 0.6, Math.PI * 1.4, 10).map(p => p.setY(c.y + 3 + Math.random() * 0.01)), look: (e) => c.clone().add(new V3(0, 1, 0)), dur: 6, fov: 50, title: 'Tribünler hazır!', text: 'Koreografi: ' + (fanName() ? `★ ${fanName()} ★` : def.crowdMosaic), onStart: () => { st.crowdUniforms && (st.mosaicTarget = 1); audio.roar(); } },
  ];
}

// ---------------- menus ----------------
let menuStack = [];
function goScreen(id) { menuStack.push(id); ui.show(id); }
function back() { menuStack.pop(); ui.show(menuStack[menuStack.length - 1] || 'mainMenu'); }

function bindChips() {
  for (const row of document.querySelectorAll('[data-opt]')) {
    const k = row.dataset.opt;
    const sync = () => row.querySelectorAll('.chip').forEach(c => c.classList.toggle('sel', c.dataset.v === settings[k]));
    row.querySelectorAll('.chip').forEach(c => c.addEventListener('click', () => {
      settings[k] = c.dataset.v; saveSettings(); sync();
      if (k === 'quality') { location.reload(); }
      if (k === 'voice') audio.voice = settings.voice === 'on';
      if (k === 'time' || k === 'weather') applyTime(settings.time, settings.weather === 'rain');
    }));
    sync();
  }
}

function renderStadiumCards(container, sel, onPick) {
  container.innerHTML = '';
  for (const id in STADIUMS) {
    const d = STADIUMS[id];
    const el = document.createElement('div');
    el.className = 'card' + (id === sel ? ' sel' : '');
    el.innerHTML = `<i style="background:linear-gradient(${d.colors[0]},${d.colors[1]})"></i><b>${d.name}</b><span>${d.district} · ${d.capacity}</span>`;
    el.onclick = () => { onPick(id); renderStadiumCards(container, id, onPick); };
    container.appendChild(el);
  }
}

let menuCamT = 0;
function menuCamera(dt) {
  menuCamT += dt * 0.03;
  const lm = L();
  const c = new V3((westShore(600) + eastShore(600)) / 2, 0, 700);
  camera.position.set(c.x + Math.cos(menuCamT) * 1300, 260 + Math.sin(menuCamT * 0.7) * 60, c.z + Math.sin(menuCamT) * 1300);
  camera.lookAt(lm.galata.pos.clone().lerp(c, 0.5));
  if (camera.fov !== 50) { camera.fov = 50; camera.updateProjectionMatrix(); }
}

function setupMenus() {
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
    audio.init();
    const g = b.dataset.go;
    if (g === 'back') return back();
    if (g === 'mainMenu') { menuStack = ['mainMenu']; return ui.show('mainMenu'); }
    if (g === 'quick') { app.modeKind = 'quick'; renderStadiumCards($('stadiumCards'), settings.stadium, (id) => { settings.stadium = id; saveSettings(); renderQuickTeams(); }); renderQuickTeams(); return goScreen('quickMenu'); }
    if (g === 'league' || g === 'cup') {
      app.modeKind = g;
      if (g === 'league') { const s = loadSeason(); if (s && !s.done) { app.season = s; return openHub(); } }
      if (g === 'cup' && app.cup && !app.cup.done) return openHub();
      $('leagueTitle').textContent = g === 'league' ? 'Lig Modu — Lig ve takım seç' : 'İstanbul Kupası — Takımını seç';
      renderLeaguePick();
      return goScreen('leagueMenu');
    }
    if (g === 'intro') { playIntro(() => { menuStack = ['mainMenu']; ui.show('mainMenu'); app.mode = 'menu'; }); return; }
    if (g === 'settings') { $('fanName').value = settings.fan || ''; return goScreen('settingsMenu'); }
  }));
  $('startMatch').onclick = () => {
    audio.init();
    const home = STADIUMS[settings.stadium].home;
    const o = quickRef(settings.qOurs) || teamRef('saudi', 0);
    const t = quickRef(settings.qThem);
    let them = t || { name: home.name, short: home.short, kit: home.kit };
    if (them.name === o.name) them = o.name === home.name ? teamRef('saudi', 1) : { name: home.name, short: home.short, kit: home.kit };
    startMatch({ stadium: settings.stadium, ours: o, them: { ...them, kit: { ...them.kit, gkShirt: '#f28c00' } } });
  };
  $('skip').onclick = () => director.skip();
  $('resume').onclick = () => togglePause(false);
  $('quit').onclick = () => { togglePause(false); endMatchToMenu(); };
  $('pausebtn').onclick = () => togglePause(true);
  $('fsbtn').onclick = () => toggleFullscreen();
  $('startSeason').onclick = () => {
    if (app.modeKind === 'league') { app.season = newSeason(app.pick.league, app.pick.team); saveSeason(app.season); }
    else { app.cup = newCup(); app.cup.my = { leagueId: app.pick.league, i: app.pick.team }; app.cup.done = false; }
    openHub();
  };
  $('hubPlay').onclick = () => playHubMatch();
  $('hubReset').onclick = () => { if (app.modeKind === 'league') { clearSeason(); app.season = null; } else app.cup = null; renderLeaguePick(); goScreen('leagueMenu'); };
  bindChips();
}

function renderLeaguePick() {
  app.pick = app.pick || { league: 'superlig', team: 0 };
  const tabs = $('leagueTabs'); tabs.innerHTML = '';
  for (const id in LEAGUES) {
    const c = document.createElement('span');
    c.className = 'chip' + (id === app.pick.league ? ' sel' : '');
    c.textContent = `${LEAGUES[id].flag} ${LEAGUES[id].name}`;
    c.onclick = () => { app.pick.league = id; app.pick.team = 0; renderLeaguePick(); };
    tabs.appendChild(c);
  }
  const tc = $('teamCards'); tc.innerHTML = '';
  LEAGUES[app.pick.league].teams.forEach((t, i) => {
    const el = document.createElement('div');
    el.className = 'card' + (i === app.pick.team ? ' sel' : '');
    el.innerHTML = `<i style="background:linear-gradient(${t.kit.primary},${t.kit.secondary})"></i><b>${t.name}</b><span>${t.short} · ${t.kit.pattern === 'stripes' ? 'çubuklu' : t.kit.pattern === 'halves' ? 'yarım' : 'forma'}</span>`;
    el.onclick = () => { app.pick.team = i; renderLeaguePick(); };
    tc.appendChild(el);
  });
}

// quick match team pickers: 'leagueId:index', or '' for the stadium's home team (opponent only)
function quickRef(v) { if (!v) return null; const [l, i] = v.split(':'); return LEAGUES[l] && LEAGUES[l].teams[+i] ? teamRef(l, +i) : null; }
function renderQuickTeams() {
  const draw = (box, key, allowHome) => {
    const cur = settings[key] || (allowHome ? '' : 'saudi:0');
    const lg = box.dataset.league || (cur ? cur.split(':')[0] : 'superlig');
    box.className = 'qpick'; box.innerHTML = '';
    const tabs = document.createElement('div'); tabs.className = 'row';
    if (allowHome) {
      const h = STADIUMS[settings.stadium].home;
      const c = document.createElement('span'); c.className = 'chip' + (cur === '' ? ' sel' : ''); c.textContent = `🏟 Ev sahibi (${h.name})`;
      c.onclick = () => { settings[key] = ''; saveSettings(); draw(box, key, allowHome); }; tabs.appendChild(c);
    }
    for (const id in LEAGUES) {
      const c = document.createElement('span'); c.className = 'chip' + (id === lg ? ' sel' : ''); c.textContent = `${LEAGUES[id].flag} ${LEAGUES[id].name}`;
      c.onclick = () => { box.dataset.league = id; draw(box, key, allowHome); }; tabs.appendChild(c);
    }
    const teams = document.createElement('div'); teams.className = 'row';
    LEAGUES[lg].teams.forEach((t, i) => {
      const v = `${lg}:${i}`;
      const c = document.createElement('span'); c.className = 'chip' + (v === cur ? ' sel' : '');
      c.innerHTML = `<i style="background:linear-gradient(90deg,${t.kit.primary} 50%,${t.kit.secondary} 50%)"></i>${t.name}`;
      c.onclick = () => { settings[key] = v; saveSettings(); draw(box, key, allowHome); }; teams.appendChild(c);
    });
    box.append(tabs, teams);
  };
  draw($('qOurs'), 'qOurs', false);
  draw($('qThem'), 'qThem', true);
}

function teamRef(leagueId, i) { const t = LEAGUES[leagueId].teams[i]; return { name: t.name, short: t.short, kit: t.kit }; }

function openHub() {
  const body = $('hubBody');
  app.hubStadium = app.hubStadium || 'kadikoy';
  renderStadiumCards($('hubStadiums'), app.hubStadium, (id) => app.hubStadium = id);
  if (app.modeKind === 'league') {
    const s = app.season; const Lg = LEAGUES[s.leagueId];
    $('hubTitle').textContent = `${Lg.flag} ${Lg.name} — ${s.done ? 'Sezon bitti!' : (s.round + 1) + '. hafta'}`;
    const rows = sortedTable(s).map((r, k) => `<tr class="${r.i === s.teamIdx ? 'me' : ''}"><td>${k + 1}</td><td><i class="kit" style="background:${Lg.teams[r.i].kit.primary}"></i>${r.name}${r.i === s.teamIdx ? ' ⭐ (Ronaldo)' : ''}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf}:${r.ga}</td><td><b>${r.pts}</b></td></tr>`).join('');
    let next = '';
    if (!s.done) {
      const pair = s.rounds[s.round].find(p => p.includes(s.teamIdx));
      const opp = pair[0] === s.teamIdx ? pair[1] : pair[0];
      next = `<p style="font-size:18px">Sıradaki maç: <b>${Lg.teams[s.teamIdx].name}</b> vs <b>${Lg.teams[opp].name}</b></p>`;
    } else {
      const pos = sortedTable(s).findIndex(r => r.i === s.teamIdx) + 1;
      next = `<p style="font-size:22px">${pos === 1 ? '🏆 ŞAMPİYON OLDUN! Ronaldo kupayı Boğaz\'da kaldırdı!' : `Sezonu ${pos}. sırada bitirdin.`}</p>`;
    }
    body.innerHTML = `${next}<table class="tbl"><tr><th>#</th><th>Takım</th><th>O</th><th>G</th><th>B</th><th>M</th><th>A</th><th>P</th></tr>${rows}</table>`;
    $('hubPlay').classList.toggle('hidden', s.done);
  } else {
    const c = app.cup;
    const me = teamRef(c.my.leagueId, c.my.i);
    $('hubTitle').textContent = `🏆 İstanbul Kupası — ${c.done ? (c.won ? 'ŞAMPİYON!' : 'Elendin') : CUP_STAGES[c.stage]}`;
    const opp = c.teams[c.stage];
    const oppT = opp ? teamRef(opp.leagueId, opp.i) : null;
    body.innerHTML = c.done ? `<p style="font-size:22px">${c.won ? '🏆 İstanbul Kupası senin! Final Olimpiyat\'ta oynandı ve Ronaldo yine sahnedeydi!' : 'Bu sefer olmadı. Tekrar dene!'}</p>`
      : `<p style="font-size:18px">${CUP_STAGES[c.stage]}: <b>${me.name}</b> vs <b>${oppT.name}</b> <span style="opacity:.7">(${LEAGUES[opp.leagueId].flag} ${LEAGUES[opp.leagueId].name})</span></p><p style="opacity:.7">Beraberlikte kazanan penaltılarla belirlenir.${c.stage === 2 ? ' Final Atatürk Olimpiyat Stadyumu\'nda!' : ''}</p>`;
    if (c.stage === 2) app.hubStadium = 'olimpiyat';
    $('hubPlay').classList.toggle('hidden', !!c.done);
  }
  menuStack = ['mainMenu', 'hubMenu'];
  ui.show('hubMenu');
}

function playHubMatch() {
  audio.init();
  if (app.modeKind === 'league') {
    const s = app.season;
    const pair = s.rounds[s.round].find(p => p.includes(s.teamIdx));
    const opp = pair[0] === s.teamIdx ? pair[1] : pair[0];
    startMatch({ stadium: app.hubStadium, ours: teamRef(s.leagueId, s.teamIdx), them: teamRef(s.leagueId, opp), oppIdx: opp, strength: 1 });
  } else {
    const c = app.cup; const opp = c.teams[c.stage];
    startMatch({ stadium: app.hubStadium, ours: teamRef(c.my.leagueId, c.my.i), them: teamRef(opp.leagueId, opp.i), strength: 1 + c.stage * 0.08 });
  }
}

// ---------------- match lifecycle ----------------
function startMatch(o) {
  ui.show(null);
  const def = STADIUMS[o.stadium];
  const ours = { ...o.ours, kit: { gkShirt: '#2fbf4a', ...o.ours.kit } };
  let them = { ...o.them, kit: { gkShirt: '#f28c00', ...o.them.kit } };
  them = resolveKits(them, ours);
  const teams = [
    { ...ours, roster: makeRoster(ours.name, { withRonaldo: true, fan: fanName() }) },
    { ...them, roster: makeRoster(them.name, { strength: o.strength || 1 }) },
  ];
  app.ctx = { ...o, teams, def };
  applyTime(settings.time, settings.weather === 'rain');
  // swap low-detail stadium for detailed one
  if (app.stadium) disposeDetailed();
  const low = stadiums[o.stadium];
  low.root.visible = false;
  const st = new Stadium(def, scene, low.root.position.clone(), { detailed: true, quality: Q, wet: settings.weather === 'rain', fan: fanName() });
  st.low = low;
  app.stadium = st;
  st.enableLights(true, env.nightFactor, Q);
  st.mosaicTarget = 1;
  city.setWaterMode(o.stadium === 'dolmabahce' && Q === 'high' ? 'reflect' : 'simple'); // a mirror pass re-renders the whole scene: desktop only
  const match = new Match(st, { teams, halfSeconds: +settings.half, difficulty: settings.difficulty }, { event: onMatchEvent, input, camera });
  app.match = match;
  match.start();
  // compile the new stadium / player shaders in the background now (parallel compile on Android) instead of mid-flight
  renderer.compileAsync(st.root, camera, scene).catch(() => {});
  // HUD
  $('tA').querySelector('span').textContent = teams[0].short; $('tA').querySelector('i').style.background = teams[0].kit.primary;
  $('tB').querySelector('span').textContent = teams[1].short; $('tB').querySelector('i').style.background = teams[1].kit.primary;
  updateScore();
  app.mode = 'cine';
  ui.fade(0);
  director.play(flyToStadiumShots(o.stadium), () => {
    app.mode = 'match';
    st.mosaicTarget = 0;
    $('hud').classList.remove('hidden');
    if (document.body.classList.contains('touch')) $('touch').classList.remove('hidden');
    audio.whistle(1);
    match.camCut = true;
    commentary(`${teams[0].name} - ${teams[1].name} maçı başlıyor! Ronaldo sahada!`, true);
    if (fanName()) setTimeout(() => { commentary(`Ve bugün sahada Ronaldo'nun yanında ${fanName()} var! Tribünler onun adını haykırıyor!`); audio.say(`Bugün Ronaldo'nun yanında ${settings.fan.trim()} oynuyor!`); }, 3500);
  });
}

function disposeDetailed() {
  const st = app.stadium;
  if (!st) return;
  if (app.match) { app.match.dispose(); app.match = null; }
  st.enableLights(false, 0, Q);
  scene.remove(st.root);
  st.root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } });
  st.low.root.visible = true;
  app.stadium = null;
}

function endMatchToMenu() {
  disposeDetailed();
  $('hud').classList.add('hidden'); $('touch').classList.add('hidden');
  $('replayTag').classList.add('hidden');
  applyTime('sunset', false);
  city.setWaterMode('reflect');
  app.mode = 'menu';
  if (app.modeKind === 'league' || app.modeKind === 'cup') openHub();
  else { menuStack = ['mainMenu']; ui.show('mainMenu'); }
}

let paused = false;
function togglePause(on) {
  if (app.mode !== 'match') return;
  paused = on;
  $('pauseMenu').classList.toggle('hidden', !on);
}
// leaving the app on a tablet (home button, notification, lock) pauses the match instead of letting the clock run
document.addEventListener('visibilitychange', () => { if (document.hidden && app.mode === 'match' && !paused) togglePause(true); });

// ---------------- full screen (tablets) ----------------
const fsEl = document.documentElement;
const fsOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const fsAvail = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
function enterFullscreen() {
  if (!fsAvail || fsOn()) return;
  try {
    const r = fsEl.requestFullscreen ? fsEl.requestFullscreen({ navigationUI: 'hide' }) : fsEl.webkitRequestFullscreen && fsEl.webkitRequestFullscreen();
    if (r && r.then) r.then(() => { try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch (_) {} }).catch(() => {});
  } catch (_) {}
}
function toggleFullscreen() {
  if (fsOn()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (_) {} }
  else enterFullscreen();
}
if (fsAvail) document.body.classList.add('canfs');
for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => setTimeout(onResize, 50));

function updateScore() {
  const m = app.match; if (!m) return;
  $('scoreTxt').textContent = `${m.teams[0].score} - ${m.teams[1].score}`;
}

let commentT = 0;
// which recorded commentator line fits a commentary text
const VO_MATCH = [
  [/RÖVAŞATA|röveşata/i, 'bicycle', 3], [/Kafa vuruşu/, 'header', 2], [/Gelişine/, 'volley', 2],
  [/Ronaldo vurdu|Ronaldo şut|uzaktan deniyor|Füze/, 'shot_star', 2], [/şutunu çekti/, 'shot', 2],
  [/Direk|direk/, 'post', 3], [/kucakladı|güvenli yakaladı/, 'catch', 1], [/kurtarış|çeldi/, 'save', 3],
  [/çalım şov|Ayak sıyırma|konuşturuyor/, 'skill', 1], [/^Korner|Rakip korner/, 'corner', 1], [/Taç atışı|taç atışı/, 'throwin', 1],
  [/Kale vuruşu/, 'goalkick', 1], [/başlıyor|başladı/, 'kickoff', 2], [/Topu kaptı|müdahale/, 'steal', 1],
];
function commentary(text, speak = false) {
  const c = $('comment'); c.textContent = text; c.style.opacity = 1; commentT = 3.2;
  const hit = VO_MATCH.find(([re]) => re.test(text));
  if (hit && audio.commentate(hit[1], hit[2])) return;
  if (speak) audio.say(text);
}

function worldOf(local) { return local.clone().add(app.stadium.root.position); }

let flareT = 0, flareSpots = [], excite = 0.3;
function startFlares(side) {
  const st = app.stadium; const def = st.def;
  flareSpots = [];
  for (let i = 0; i < 8; i++) {
    const t = (side > 0 ? 0 : 0.5) + (Math.random() - 0.5) * 0.18;
    const a = t * Math.PI * 2;
    const d = def.tiers[0][0] + 6 + Math.random() * 12;
    const e = 2 / def.shape;
    const x = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), e) * (def.A + d);
    const z = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), e) * (def.B + d);
    const y = def.tiers[0][2] + (d - def.tiers[0][0]) / (def.tiers[0][1] - def.tiers[0][0]) * (def.tiers[0][3] - def.tiers[0][2]) + 1.2;
    flareSpots.push(worldOf(new V3(x, y, z)));
  }
  flareT = 7;
  if (!app.flareLights) {
    app.flareLights = [new THREE.PointLight(0xff3010, 0, 60, 1.5), new THREE.PointLight(0xff3010, 0, 60, 1.5)];
    for (const l of app.flareLights) scene.add(l);
  }
  app.flareLights[0].position.copy(flareSpots[0]); app.flareLights[1].position.copy(flareSpots[4]);
}

function onMatchEvent(name, data) {
  const m = app.match;
  switch (name) {
    case 'comment': commentary(data); break;
    case 'kick': audio.kick(data); break;
    case 'bounce': if (data > 0.3) audio.kick(data * 0.3); break;
    case 'post': audio.post(); excite = 1; break;
    case 'whistle': audio.whistle(data === 0 ? 1 : data); break;
    case 'out': {
      const t = { 'taç': 'TAÇ', 'korner': 'KORNER', 'aut': 'AUT' }[data.kind] || '';
      const el = $('setLabel'); el.textContent = t; el.style.opacity = 1;
      clearTimeout(app._lt); app._lt = setTimeout(() => el.style.opacity = 0, 2200);
      const vk = { 'korner': 'corner', 'taç': 'throwin', 'aut': 'goalkick' }[data.kind];
      if (!audio.commentate(vk, 1)) { if (data.kind === 'korner') audio.say('Korner!', { rate: 1.1 }); else if (data.kind === 'taç') audio.say('Taç.', { rate: 1.1 }); }
      break;
    }
    case 'save': excite = 0.9; audio.roar(); break;
    case 'steal': excite = Math.min(1, excite + 0.15); break;
    case 'knuckle': commentary('Knuckleball! Top havada dans ediyor!'); break;
    case 'bicycle': app.slowmoT = 1.3; break;
    case 'goal': {
      updateScore();
      excite = 1;
      audio.roar();
      audio.boom();
      const sc = data.scorer;
      const scorerName = data.own ? `${sc ? sc.name : ''} (kendi kalesine)` : (sc ? sc.name : '');
      const b = $('banner'); b.querySelector('p').textContent = `${scorerName} · ${m.gameClock()}`;
      b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
      const isStar = sc && sc.star && !data.own;
      if (sc && sc.fan && !data.own) {
        audio.commentate('goal', 9);
        setTimeout(() => audio.say(`${settings.fan.trim()}! ${settings.fan.trim()}! Muhteşem bir gol!`, { rate: 1.1, pitch: 1.1 }), 1600);
        app.stadium.mosaicTarget = 1;
        setTimeout(() => commentary(`GOOOL! ${fanName()} attı! Ronaldo bile alkışlıyor!`), 300);
      } else
      if (!audio.commentate(isStar ? 'goal_star' : data.team === 0 ? 'goal' : 'goal_against', 9))
        audio.say(isStar ? 'Gooool! Ronaldo! Ronaldo! İnanılmaz bir gol!' : `Gooool! ${data.team === 0 ? m.teams[0].name : m.teams[1].name} golü buldu!`, { rate: 1.15, pitch: 1.1 });
      startFlares(data.side);
      const top = worldOf(new V3(0, app.stadium.def.roofH + 30, 0));
      for (let i = 0; i < 6; i++) setTimeout(() => { particles.firework(top.clone().add(new V3((Math.random() - 0.5) * 120, Math.random() * 40, (Math.random() - 0.5) * 80))); audio.boom(); }, i * 350);
      particles.confetti(worldOf(new V3(data.side * 46, 12, 0)), app.stadium.def.colors.concat(['#ffffff']));
      if (data.team === 1) app.stadium.mosaicTarget = 1;
      app.stadium.drawScreen(m.teams[0].short, m.teams[1].short, m.teams[0].score, m.teams[1].score, '', sc && sc.fan && !data.own ? `GOL ${fanName()}!` : 'GOOOL!');
      break;
    }
    case 'celebrate':
      if (data.star) setTimeout(() => { if (!audio.commentate('siu', 8)) audio.say('Siiiiuuuu!', { rate: 0.6, pitch: 0.7, lang: 'pt-PT' }); }, 2600);
      break;
    case 'goalDone':
      if (m.startReplay()) { $('replayTag').classList.remove('hidden'); app.replaying = true; }
      else afterReplay();
      break;
    case 'halftime':
      setTimeout(() => startInterlude(), 2200);
      commentary('İlk yarı sona erdi!', !audio.commentate('halftime', 5));
      break;
    case 'fulltime':
      commentary('Maç sona erdi!', !audio.commentate('fulltime', 5));
      setTimeout(() => finale(), 2500);
      break;
  }
}

function afterReplay() {
  $('replayTag').classList.add('hidden');
  app.replaying = false;
  app.stadium.mosaicTarget = 0;
  app.match.endReplay();
  app.match.kickoffAfterGoal();
}

function startInterlude() {
  const m = app.match;
  if (!m || m.state !== 'halftime') return;
  app.mode = 'cine';
  $('hud').classList.add('hidden'); $('touch').classList.add('hidden');
  const s = m.stats;
  const total = s[0].poss + s[1].poss || 1;
  $('halfBody').innerHTML = `<h3>DEVRE ARASI · ${m.teams[0].short} ${m.teams[0].score} - ${m.teams[1].score} ${m.teams[1].short}</h3>
    <table class="tbl"><tr><td>${Math.round(s[0].poss / total * 100)}%</td><td style="text-align:center">Topla oynama</td><td>${Math.round(s[1].poss / total * 100)}%</td></tr>
    <tr><td>${s[0].shots}</td><td style="text-align:center">Şut</td><td>${s[1].shots}</td></tr>
    <tr><td>${s[0].onTarget}</td><td style="text-align:center">İsabetli şut</td><td>${s[1].onTarget}</td></tr></table>
    <p style="opacity:.75">${m.scorers.map(g => `⚽ ${g.name} ${g.min}`).join('<br>') || 'Henüz gol yok'}</p>`;
  $('halfCard').classList.remove('hidden');
  city.setWaterMode('reflect');
  const shots = interludeShots();
  shots.push({ ...flyToStadiumShots(app.ctx.stadium)[0], title: 'İkinci yarı', text: 'Takımlar sahaya dönüyor…' });
  director.play(shots, () => {
    $('halfCard').classList.add('hidden');
    city.setWaterMode(app.ctx.stadium === 'dolmabahce' && Q !== 'low' ? 'reflect' : 'simple');
    m.secondHalf();
    m.camCut = true;
    app.mode = 'match';
    $('hud').classList.remove('hidden');
    if (document.body.classList.contains('touch')) $('touch').classList.remove('hidden');
    audio.whistle(1);
  });
}

function finale() {
  const m = app.match;
  if (!m) return;
  const [a, b] = [m.teams[0].score, m.teams[1].score];
  let extra = '';
  // record results
  if (app.modeKind === 'league' && app.season) {
    const s = app.season;
    const pair = s.rounds[s.round].find(p => p.includes(s.teamIdx));
    const opp = pair[0] === s.teamIdx ? pair[1] : pair[0];
    applyResult(s, s.teamIdx, opp, a, b);
    const others = [];
    for (const [x, y] of s.rounds[s.round]) {
      if (x === s.teamIdx || y === s.teamIdx) continue;
      const [gx, gy] = simulateScore(); applyResult(s, x, y, gx, gy);
      others.push(`${LEAGUES[s.leagueId].teams[x].name} ${gx}-${gy} ${LEAGUES[s.leagueId].teams[y].name}`);
    }
    s.round++; if (s.round >= s.rounds.length) s.done = true;
    saveSeason(s);
    extra = `<div class="label">Haftanın diğer sonuçları</div><p style="opacity:.8">${others.join('<br>')}</p>`;
  } else if (app.modeKind === 'cup' && app.cup) {
    const c = app.cup;
    let win = a > b;
    if (a === b) { win = Math.random() < 0.55; extra = `<p>Penaltılar: ${win ? '5-4 kazandın!' : '3-4 kaybettin.'}</p>`; }
    if (!win) { c.done = true; c.won = false; }
    else { c.stage++; if (c.stage >= 3) { c.done = true; c.won = true; } }
  }
  const won = a > b;
  $('hud').classList.add('hidden'); $('touch').classList.add('hidden');
  // fireworks finale over the stadium and the Bosphorus
  app.mode = 'cine';
  const c = app.stadium.root.position;
  let fwT = 0;
  app.finaleFx = (dt) => { fwT -= dt; if (fwT < 0) { fwT = 0.25; particles.firework(c.clone().add(new V3((Math.random() - 0.5) * 300, 120 + Math.random() * 120, (Math.random() - 0.5) * 300)), 2.2); if (Math.random() < 0.5) audio.boom(); } };
  director.play([
    { path: [c.clone().add(new V3(30, 25, 60)), c.clone().add(new V3(-200, 180, 400)), c.clone().add(new V3(-500, 350, 700))], look: (e) => c.clone().add(new V3(0, 60 + e * 120, 0)), dur: 9, fov: 50, title: won ? 'ZAFER!' : a === b ? 'BERABERLİK' : 'MAĞLUBİYET', text: `${m.teams[0].name} ${a} - ${b} ${m.teams[1].name}` },
  ], () => {
    app.finaleFx = null;
    const goals = m.scorers.map(g => `⚽ ${g.name}${g.own ? ' (k.k.)' : ''} ${g.min} <span style="opacity:.6">(${m.teams[g.team].short})</span>`).join('<br>');
    $('resultBody').innerHTML = `<h3>MAÇ SONUCU</h3><p style="font-size:34px;font-weight:900;margin:6px 0">${m.teams[0].name} ${a} - ${b} ${m.teams[1].name}</p><p>${goals || 'Golsüz bir maç.'}</p>${extra}<div class="actions"><button class="big" id="resCont">DEVAM ▶</button></div>`;
    ui.show('resultMenu');
    $('resCont').onclick = () => endMatchToMenu();
  });
}

// ---------------- HUD per frame ----------------
const mini = $('mini').getContext('2d');
function drawMini(m) {
  const W = 420, H = 272;
  mini.clearRect(0, 0, W, H);
  mini.fillStyle = 'rgba(20,70,30,0.8)'; mini.fillRect(0, 0, W, H);
  mini.strokeStyle = 'rgba(255,255,255,0.6)'; mini.lineWidth = 2;
  mini.strokeRect(6, 6, W - 12, H - 12);
  mini.beginPath(); mini.moveTo(W / 2, 6); mini.lineTo(W / 2, H - 6); mini.stroke();
  mini.beginPath(); mini.arc(W / 2, H / 2, 30, 0, 7); mini.stroke();
  const sx = (W - 12) / 105, sz = (H - 12) / 68;
  const P = (x, z) => [6 + (x + 52.5) * sx, 6 + (z + 34) * sz];
  for (const p of m.players) {
    const [x, y] = P(p.pos.x, p.pos.z);
    mini.fillStyle = p.team === 0 ? m.teams[0].kit.primary : m.teams[1].kit.primary;
    mini.strokeStyle = p === m.ctrl ? '#ffd400' : '#000';
    mini.lineWidth = p === m.ctrl ? 4 : 1.5;
    mini.beginPath(); mini.arc(x, y, p.star ? 8 : 6, 0, 7); mini.fill(); mini.stroke();
  }
  const [bx, by] = P(m.ball.pos.x, m.ball.pos.z);
  mini.fillStyle = '#fff'; mini.beginPath(); mini.arc(bx, by, 4.5, 0, 7); mini.fill();
}

let fpsAcc = 0, fpsN = 0, fpsHigh = 0, prCeil = PR_MAX + 0.01;
// keep the frame rate up by trading resolution, but never drop below PR_MIN (blurry) and climb back when there is headroom
function adaptResolution(dt) {
  fpsAcc += dt; fpsN++;
  if (fpsAcc < 1.5) return;
  const fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0;
  const pr = renderer.getPixelRatio();
  // every change reallocates the render targets (a small hitch), so never climb back to a level that was already too slow
  if (fps < 45 && pr > PR_MIN + 0.01) { fpsHigh = 0; prCeil = pr * 0.97; renderer.setPixelRatio(Math.max(PR_MIN, pr * 0.85)); onResize(); }
  else if (fps > 57 && pr * 1.1 < prCeil) { if (++fpsHigh >= 3) { fpsHigh = 0; renderer.setPixelRatio(pr * 1.1); onResize(); } }
  else fpsHigh = 0;
}

function hud(dt) {
  const m = app.match;
  if (!m) return;
  adaptResolution(dt);
  if (input.isTouch) {
    const sp = m.state === 'setpiece' && m.setTaker === m.ctrl;
    const def = m.ball.owner && m.ball.owner.team === 1;
    const air = !!m.aerialChance();
    $('tbShoot').textContent = sp ? 'AT' : def ? 'KAYARAK' : air ? (m.ctrl && m.ctrl.star ? 'RÖVAŞATA' : 'KAFA') : 'ŞUT';
    $('tbPass').textContent = sp ? 'KISA' : def ? 'TOP KAP' : 'PAS';
    $('tbLob').textContent = sp ? 'UZUN' : 'ORTA';
  }
  $('clock').textContent = m.gameClock();
  const pw = $('power');
  pw.style.opacity = m.charging ? 1 : 0;
  pw.firstElementChild.style.width = (m.charge * 100) + '%';
  const hint = m.aerialChance();
  $('hint').style.opacity = hint ? 1 : 0; if (hint) $('hint').textContent = hint;
  commentT -= dt; if (commentT < 0) $('comment').style.opacity = 0;
  drawMini(m);
  const pn = $('pname');
  if (m.ctrl && !m.replayMode && m.state !== 'goal') {
    const p = worldOf(m.ctrl.pos).add(new V3(0, 2.6, 0)).project(camera);
    pn.style.display = p.z < 1 ? 'block' : 'none';
    const hr = $('hud').getBoundingClientRect(); // HUD sits inside the safe area on notched/rounded screens
    pn.style.left = ((p.x + 1) / 2 * innerWidth - hr.left) + 'px'; pn.style.top = ((1 - p.y) / 2 * innerHeight - hr.top) + 'px';
    pn.textContent = `${m.ctrl.num} ${m.ctrl.name}`;
    pn.className = m.ctrl.star ? 'star' : '';
  } else pn.style.display = 'none';
  if ((app.screenT = (app.screenT || 0) - dt) < 0 && m.state !== 'goal') {
    app.screenT = 1;
    const fan = fanName(), welcome = fan && (m.clock < 10 || (m.clock % 60) < 6);
    app.stadium.drawScreen(m.teams[0].short, m.teams[1].short, m.teams[0].score, m.teams[1].score, m.gameClock(), welcome ? `HOŞ GELDİN ${fan}!` : undefined);
  }
}

// ---------------- main loop ----------------
let lastT = performance.now();
let acc = 0;
const focus = new V3();
function loop() {
  requestAnimationFrame(loop);
  const nowT = performance.now(); let dt = Math.min(0.1, (nowT - lastT) / 1000); lastT = nowT;
  app.time += dt;
  if (input.pressed('mute')) { audio.muted = !audio.muted; if (audio.muted) audio.hush(); ui.toast(audio.muted ? 'Ses kapalı' : 'Ses açık'); }
  if (input.pressed('pause')) togglePause(!paused);
  if (director.active && input.pressed('skip')) director.skip();

  const m = app.match;
  let simDt = dt;
  if (app.mode === 'match' && m && !paused) {
    // bullet time near aerial chances / bicycle
    let ts = 1;
    if (app.slowmoT > 0) { app.slowmoT -= dt; ts = 0.35; }
    else if (m.aerialChance() && m.ctrl && m.ctrl.star) ts = 0.5;
    simDt = dt * ts;
    if (app.replaying) {
      if (!m.updateReplay(dt) || input.pressed('skip') || input.pressed('shoot')) { input.pressed('shoot'); afterReplay(); }
    } else {
      // variable sub-stepping: smooth at any refresh rate, no slow motion on slower tablets
      const n = Math.max(1, Math.ceil(simDt / (1 / 90)));
      const h = simDt / n;
      for (let k = 0; k < n; k++) { m.step(h); if (k === 0) input.endFrame(); }
    }
    m.updateCamera(camera, dt, app.stadium.root.position);
    hud(dt);
    if (m.state === 'goal' || app.replaying) excite = Math.max(excite, 0.8);
    else excite += ((m.ball.pos.x * m.teams[0].dir > 30 || m.ball.pos.x * m.teams[0].dir < -30 ? 0.6 : 0.3) - excite) * dt * 0.5;
  }
  if (app.mode === 'cine') director.update(dt);
  if (app.mode === 'menu') menuCamera(dt);
  if (app.finaleFx) app.finaleFx(dt);
  if (app.mode !== 'match') input.endFrame();

  // stadium crowd & flares
  const st = app.stadium;
  if (st) {
    st.update(dt);
    if (st.crowdUniforms) {
      st.crowdUniforms.uExcite.value += (excite - st.crowdUniforms.uExcite.value) * Math.min(1, dt * 3);
      st.crowdUniforms.uMosaic.value += ((st.mosaicTarget || 0) - st.crowdUniforms.uMosaic.value) * Math.min(1, dt * 2);
    }
    if (flareT > 0) {
      flareT -= dt;
      for (const p of flareSpots) for (let k = 0; k < 2; k++) particles.flare(p, dt);
      for (const l of app.flareLights) l.intensity = (80 + Math.random() * 60) * Math.min(1, flareT);
    } else if (app.flareLights) for (const l of app.flareLights) l.intensity = 0;
  }
  if (showcase && showcase.root.visible && app.mode !== 'cine') hideShowcase();

  // shadow focus
  if (app.mode === 'match' && st) { focus.copy(st.root.position); if (env.shadowSize !== 95) env.setShadowSize(95); }
  else {
    const f = new V3(0, 0, -1).applyQuaternion(camera.quaternion);
    focus.copy(camera.position).addScaledVector(f, Math.min(400, Math.max(60, camera.position.y * 1.5))); focus.y = Math.max(0, focus.y);
    const want = Math.min(450, Math.max(80, camera.position.y * 1.6));
    if (Math.abs(env.shadowSize - want) > 30) env.setShadowSize(want);
  }
  env.update(dt, app.time, camera, focus);
  // inside a closed bowl the city is hidden by the stands but still cost ~600k triangles per frame: skip it during play
  // (Dolmabahçe is open towards the Bosphorus, so the city stays there)
  city.root.visible = !(app.mode === 'match' && st && st.def.id !== 'dolmabahce');
  city.update(dt, camera);
  particles.update(dt);
  audio.update(dt, excite, app.mode === 'match' || (app.mode === 'cine' && !!app.stadium));
  composer.render();
}

// ---------------- boot ----------------
(async function boot() {
  try {
    await build();
  } catch (e) {
    console.error(e);
    $('loading').querySelector('.msg').textContent = 'Hata: ' + e.message;
    return;
  }
  setupMenus();
  audio.voice = settings.voice === 'on';
  applyFanBranding();
  $('fanName').addEventListener('input', (e) => { settings.fan = e.target.value; saveSettings(); applyFanBranding(); });
  $('fanName').addEventListener('keydown', (e) => e.stopPropagation());
  ui.show('clickStart');
  ui.fade(0);
  app.mode = 'menu';
  loop();
  const begin = () => {
    $('clickStart').removeEventListener('click', begin);
    if (touchDevice) enterFullscreen();
    removeEventListener('keydown', begin);
    audio.init();
    if (params.has('nointro')) { menuStack = ['mainMenu']; ui.show('mainMenu'); return; }
    playIntro(() => { menuStack = ['mainMenu']; ui.show('mainMenu'); app.mode = 'menu'; });
  };
  $('clickStart').addEventListener('click', begin);
  addEventListener('keydown', begin);
  // debug / screenshot hooks
  window.__debug = { renderer, composer, app, input, audio, camera, scene, director, stadiums, city, env, startMatch, STADIUMS, LEAGUES, settings, playIntro, applyTime, introShots, revealShot };
})();
