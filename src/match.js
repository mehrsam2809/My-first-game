import * as THREE from 'three';
import { Footballer } from './player.js';
import { ballTexture } from './textures.js';

export const HL = 52.5, HW = 34, GW = 3.66, GH = 2.44, BR = 0.11, G = 9.81;
const V3 = THREE.Vector3;
const tmp = new V3(), tmp2 = new V3(), tmp3 = new V3();

const FORMATION = [
  ['GK', -50, 0],
  ['DEF', -36, -22], ['DEF', -38, -8], ['DEF', -38, 8], ['DEF', -36, 22],
  ['MID', -20, -14], ['MID', -22, 0], ['MID', -20, 14],
  ['FWD', -6, -20], ['FWD', -3, 0], ['FWD', -6, 20],
];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const clamp = THREE.MathUtils.clamp;
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
function d2(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

export class Match {
  constructor(stadium, cfg, hooks) {
    this.st = stadium;
    this.cfg = cfg;
    this.hooks = hooks; // {event(name, data), input, camera}
    this.root = new THREE.Group();
    stadium.root.add(this.root);
    this.diff = { kolay: 0.65, normal: 1.0, zor: 1.35 }[cfg.difficulty] || 1;
    this.teams = cfg.teams.map((t, ti) => ({ ...t, idx: ti, dir: ti === 0 ? 1 : -1, score: 0, players: [] }));
    this.players = [];
    this.buildPlayers();
    this.buildBall();
    this.buildReferee();
    this.buildMarkers();
    this.state = 'pre';
    this.stateT = 0;
    this.half = 1;
    this.clock = 0;
    this.halfSeconds = cfg.halfSeconds || 180;
    this.ctrl = this.teams[0].players.find(p => p.star) || this.teams[0].players[9];
    this.charge = 0; this.charging = false;
    this.camMode = 'tv';
    this.camPos = new V3(0, 30, 70); this.camLook = new V3();
    this.replay = []; this.recT = 0;
    this.replayMode = false;
    this.slowmo = 0;
    this.stats = [{ shots: 0, onTarget: 0, poss: 0 }, { shots: 0, onTarget: 0, poss: 0 }];
    this.scorers = [];
    this.kickTeam = 0;
    this.lastCommentT = -10;
  }

  // ---------- setup ----------
  buildPlayers() {
    this.teams.forEach((team, ti) => {
      FORMATION.forEach(([role, fx, fz], i) => {
        const info = team.roster[i];
        const fb = new Footballer({ kit: team.kit, number: info.num, name: info.name, gk: role === 'GK', star: !!info.star, height: info.height || (1.74 + Math.random() * 0.14), seed: ti * 100 + i + 1, skin: info.skin, hair: info.hair });
        this.root.add(fb.root);
        const p = {
          fb, team: ti, idx: i, role, isGK: role === 'GK', name: info.name, num: info.num, star: !!info.star, fan: !!info.fan,
          fx, fz, pos: new V3(), vel: new V3(), yaw: 0, cd: 0, stun: 0, think: Math.random() * 0.3,
          dribbleDir: new V3(), lunge: 0, skillT: 0, hold: 0,
          stats: info.stats || { speed: 8, shot: 0.7, pass: 0.75, dribble: 0.6, tackle: 0.7 },
        };
        if (ti === 1) { p.stats = { ...p.stats, speed: p.stats.speed * (0.94 + 0.06 * this.diff), tackle: p.stats.tackle * this.diff }; }
        team.players.push(p);
        this.players.push(p);
      });
    });
  }

  buildBall() {
    const m = new THREE.Mesh(new THREE.SphereGeometry(BR, 32, 20), new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.35, metalness: 0.0 }));
    m.castShadow = true;
    this.root.add(m);
    this.ball = { mesh: m, pos: new V3(0, BR, 0), vel: new V3(), owner: null, lastTouch: 0, lastPlayer: null, shot: null, knuckle: 0, spin: 0, height: 0 };
    // trail for shots
    const N = 24;
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.trail = new THREE.Line(tg, new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.0 }));
    this.trail.frustumCulled = false;
    this.trailPts = [];
    this.root.add(this.trail);
  }

  buildReferee() {
    const kit = { primary: '#111111', secondary: '#111111', pattern: 'solid', trim: '#f7d000', number: '#f7d000', shorts: '#111111', socks: '#111111' };
    this.ref = new Footballer({ kit, number: '', name: 'Hakem', height: 1.8, seed: 999 });
    this.ref.root.position.set(0, 0, 10);
    this.root.add(this.ref.root);
    this.refPos = new V3(-5, 0, 12); this.refVel = new V3();
  }

  buildMarkers() {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 32), new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.85, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04;
    this.ring = ring; this.root.add(ring);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.35, 4), new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
    arrow.rotation.x = Math.PI;
    this.arrow = arrow; this.root.add(arrow);
    const target = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 24), new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, opacity: 0.8, depthWrite: false }));
    target.rotation.x = -Math.PI / 2; target.visible = false;
    this.passMark = target; this.root.add(target);
  }

  formationPos(p, out) {
    const team = this.teams[p.team];
    const dir = team.dir;
    const ball = this.ball.pos;
    const bT = ball.x * dir; // ball x in team coords
    const atk = this.possTeam() === p.team;
    let tx = p.fx + bT * 0.5 + (atk ? 9 : -3);
    if (p.role === 'DEF') tx = Math.min(tx, bT - 6 + (atk ? 14 : 0));
    if (p.role === 'FWD' && atk) tx = Math.max(tx, Math.min(bT + 6, HL - 12));
    if (p.role === 'GK') tx = p.fx;
    tx = clamp(tx, -HL + 4, HL - 8);
    let tz = p.fz * (atk ? 1.05 : 0.8) + ball.z * (p.role === 'DEF' ? 0.25 : 0.35);
    tz += Math.sin(this.clock * 0.3 + p.idx) * 1.5;
    tz = clamp(tz, -HW + 2, HW - 2);
    return out.set(tx * dir, 0, tz);
  }

  possTeam() {
    if (this.ball.owner) return this.ball.owner.team;
    return this.ball.lastTouch;
  }

  resetPositions(kickTeam) {
    for (const p of this.players) {
      const dir = this.teams[p.team].dir;
      let x = p.fx * dir, z = p.fz;
      // keep everyone in own half
      if (p.role === 'FWD') x = (p.team === kickTeam ? -1.5 : -10) * dir + (p.idx === 9 ? 0 : -2 * dir);
      if (p.role === 'FWD' && p.idx !== 9) { x = -8 * dir; }
      p.pos.set(x, 0, z);
      p.vel.set(0, 0, 0);
      p.yaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      p.cd = 0; p.stun = 0; p.lunge = 0;
      p.fb.anim.action = null;
    }
    const taker = this.teams[kickTeam].players[9];
    const dir = this.teams[kickTeam].dir;
    taker.pos.set(-0.6 * dir, 0, 0);
    const mate = this.teams[kickTeam].players[6];
    mate.pos.set(-6 * dir, 0, 3);
    this.ball.pos.set(0, BR, 0); this.ball.vel.set(0, 0, 0);
    this.ball.owner = taker; this.ball.lastTouch = kickTeam; this.ball.shot = null;
    if (kickTeam === 0) this.ctrl = taker;
    this.refPos.set(-6, 0, 14);
  }

  start() {
    this.kickTeam = 0;
    this.resetPositions(0);
    this.setState('kickoff');
  }

  setState(s) { if (s === 'goal' || (s === 'kickoff' && this.state === 'goal')) this.camCut = true; this.state = s; this.stateT = 0; }

  comment(text, force = false) {
    if (!force && this.clock - this.lastCommentT < 2.5) return;
    this.lastCommentT = this.clock;
    this.hooks.event('comment', text);
  }

  // ---------- main step ----------
  step(dt) {
    this.stateT += dt;
    if (this.replayMode) return;
    const st = this.state;
    if (st === 'kickoff') {
      this.aiAll(dt, true);
      if (this.stateT > 1.4) { this.setState('play'); this.hooks.event('whistle', 1); }
    } else if (st === 'play') {
      this.clock += dt;
      this.stats[this.possTeam()].poss += dt;
      this.human(dt);
      this.aiAll(dt, false);
      this.ballPhysics(dt);
      this.possession(dt);
      this.checkHalf();
    } else if (st === 'out') {
      this.clock += dt;
      this.aiAll(dt, true, true);
      this.ballPhysics(dt);
      if (this.stateT > 1.1) this.setupSetPiece();
    } else if (st === 'setpiece') {
      this.clock += dt;
      this.setPieceUpdate(dt);
      this.aiAll(dt, true);
      this.ballPhysics(dt);
    } else if (st === 'goal') {
      this.celebrate(dt);
      this.ballPhysics(dt);
      if (this.stateT > 6.5) this.hooks.event('goalDone');
    } else if (st === 'halftime' || st === 'fulltime') {
      this.aiAll(dt, true, true);
    }
    this.integrate(dt);
    this.record(dt);
    this.slowmo = Math.max(0, this.slowmo - dt);
  }

  checkHalf() {
    if (this.clock >= this.halfSeconds) {
      if (this.ball.pos.x * this.teams[0].dir > 30 && this.clock < this.halfSeconds + 6 && !this.ball.owner) return; // let attack finish
      this.hooks.event('whistle', 3);
      if (this.half === 1) { this.setState('halftime'); this.hooks.event('halftime'); }
      else { this.setState('fulltime'); this.hooks.event('fulltime'); }
    }
  }

  secondHalf() {
    this.half = 2; this.clock = 0;
    for (const t of this.teams) t.dir *= -1;
    this.kickTeam = 1;
    this.resetPositions(1);
    this.setState('kickoff');
  }

  gameClock() {
    const m = (this.clock / this.halfSeconds) * 45 + (this.half === 2 ? 45 : 0);
    const mm = Math.floor(m), ss = Math.floor((m - mm) * 60);
    const cap = this.half === 1 ? 45 : 90;
    if (mm >= cap) return `${cap}+${mm - cap + 1}'`;
    return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }

  // ---------- human control ----------
  inputDir(out) {
    const inp = this.hooks.input;
    const ax = inp.axes();
    const cam = this.hooks.camera;
    const f = tmp.set(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize();
    const r = tmp2.set(-f.z, 0, f.x);
    out.set(0, 0, 0).addScaledVector(f, ax.y).addScaledVector(r, ax.x);
    if (out.lengthSq() > 1) out.normalize();
    return out;
  }

  human(dt) {
    let p = this.ctrl;
    if (!p) return;
    // auto switch to the closest team-mate when defending and our man is far away
    const bo = this.ball.owner;
    this.autoSwT = (this.autoSwT || 0) - dt;
    if (bo && bo.team === 1 && this.autoSwT <= 0) {
      this.autoSwT = 0.6;
      let best = null, bd = 1e9;
      for (const q of this.teams[0].players) { if (q.isGK) continue; const d = d2(q.pos, this.ball.pos); if (d < bd) { bd = d; best = q; } }
      if (best && best !== p && d2(p.pos, this.ball.pos) > bd + 7) { this.ctrl = best; p = best; }
    }
    const inp = this.hooks.input;
    const dir = this.inputDir(new V3());
    const ball = this.ball;
    const owner = ball.owner === p;
    // pass reception assist: the receiver runs onto the ball by himself, the stick is ignored until he has it
    const receiving = ball.receiver === p && !ball.owner && this.state === 'play';
    if (inp.pressed('switch')) this.switchPlayer();
    if (p !== this.ctrl) return;
    if (inp.pressed('camera')) this.camMode = this.camMode === 'tv' ? 'close' : this.camMode === 'close' ? 'high' : 'tv';

    // movement
    if (p.stun <= 0 && p.lunge <= 0 && !(p.fb.anim.action === 'bicycle' || p.fb.anim.action === 'header')) {
      const sprint = inp.held('sprint');
      let max = p.stats.speed * (sprint ? 1 : 0.8) * (owner ? 0.94 : 1);
      if (p.skillT > 0) max *= 1.12;
      if (receiving) {
        const ip = this.interceptPoint(p, tmp3), v = tmp.copy(ip).sub(p.pos); v.y = 0;
        const d = v.length();
        this.steer(p, d < 0.3 ? v.set(0, 0, 0) : v.multiplyScalar(Math.min(p.stats.speed, d * 3) / d), 26, dt);
        p.wantYaw = Math.atan2(ball.pos.x - p.pos.x, ball.pos.z - p.pos.z);
      } else {
        this.steer(p, tmp.copy(dir).multiplyScalar(max), owner ? 32 : 38, dt);
        p.wantYaw = dir.lengthSq() > 0.04 ? Math.atan2(dir.x, dir.z) : null;
      }
    }
    // skill move
    if (inp.pressed('skill') && owner && p.skillT <= 0) {
      p.fb.setAction('stepover'); p.skillT = 0.9;
      if (p.star) this.comment(pick(['Ronaldo\'dan çalım şov!', 'Ayak sıyırma! Rakip yerinde kaldı!', 'Ronaldo topu konuşturuyor!']), true);
    }
    // shooting / aerial play
    const attackDir = this.teams[0].dir;
    if (inp.pressed('shoot')) {
      if (!owner && !ball.owner && this.tryAirShot(p, dir)) { /* done */ }
      else if (owner) { this.charging = true; this.charge = 0; }
      else if (ball.owner && ball.owner.team !== 0) this.slide(p, dir);
    }
    if (this.charging) {
      this.charge = Math.min(1, this.charge + dt * 1.15);
      if (!owner) { this.charging = false; this.charge = 0; }
      else if (!inp.held('shoot')) { this.shoot(p, this.charge, dir, attackDir); this.charging = false; }
    }
    if (inp.pressed('pass')) {
      if (owner) this.humanPass(p, dir, false);
      else if (ball.owner && ball.owner.team !== 0) this.standTackle(p);
      else if (!ball.owner) this.tryAirShot(p, dir, true);
    }
    if (inp.pressed('lob') && owner) this.humanPass(p, dir, true);
  }

  switchPlayer() {
    let best = null, bd = 1e9;
    const target = this.ball.pos;
    for (const p of this.teams[0].players) {
      if (p.isGK || p === this.ctrl) continue;
      const d = d2(p.pos, target);
      if (d < bd) { bd = d; best = p; }
    }
    if (best) this.ctrl = best;
  }

  tryAirShot(p, dir, passKey = false) {
    const b = this.ball;
    const dd = d2(p.pos, b.pos);
    if (dd > 2.0 || b.pos.y > 3.0) return false;
    const attackDir = this.teams[p.team].dir;
    const goal = new V3(HL * attackDir, 0, 0);
    const distGoal = d2(p.pos, goal);
    if (b.pos.y > 1.3) {
      const fwd = Math.sin(p.yaw) * attackDir;
      if (p.star && (fwd < 0.2 || b.pos.y > 1.6) && distGoal < 30 && !passKey) {
        p.fb.setAction('bicycle');
        p.vel.multiplyScalar(0.2);
        this.kickToGoal(p, 0.98, dir, attackDir, { h: () => 0.6 + Math.random() * 1.5, err: 0.035, speed: 27 });
        this.hooks.event('bicycle', p);
        this.comment('RÖVAŞATAAA! İnanılmaz bir deneme!', true);
      } else {
        p.fb.setAction('header');
        if (passKey) this.humanPass(p, dir, false, true);
        else this.kickToGoal(p, 0.6, dir, attackDir, { h: () => 0.3 + Math.random() * 1.6, err: 0.06, speed: 17 });
        this.comment('Kafa vuruşu!', true);
      }
      return true;
    } else if (b.pos.y > 0.35) {
      p.fb.setAction('kick');
      if (passKey) this.humanPass(p, dir, false, true);
      else { this.kickToGoal(p, 0.85, dir, attackDir, { h: () => 0.3 + Math.random() * 1.7, err: 0.05 }); this.comment('Gelişine vurdu!', true); }
      return true;
    }
    return false;
  }

  slide(p, dir) {
    if (p.lunge > 0 || p.stun > 0) return;
    const f = dir.lengthSq() > 0.04 ? dir.clone().normalize() : new V3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    p.vel.copy(f).multiplyScalar(9.5);
    p.yaw = Math.atan2(f.x, f.z);
    p.lunge = 0.55;
    p.fb.setAction('tackle');
  }

  standTackle(p) {
    if (p.stun > 0) return;
    const o = this.ball.owner;
    if (!o) return;
    const d = d2(p.pos, this.ball.pos);
    p.fb.setAction('pass');
    if (d < 1.7 && Math.random() < 0.6 * (1 - o.stats.dribble * 0.35) * (o.skillT > 0 ? 0.2 : 1)) this.steal(p, o);
    else p.stun = 0.35;
  }

  humanPass(p, dir, lofted, oneTouch = false) {
    const aim = dir.lengthSq() > 0.04 ? dir.clone().normalize() : new V3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    let best = null, bs = -1e9;
    for (const m of this.teams[p.team].players) {
      if (m === p) continue;
      const v = tmp.copy(m.pos).sub(p.pos); v.y = 0;
      const d = v.length();
      if (d < 3.5 || d > (lofted ? 60 : 42)) continue;
      v.divideScalar(d);
      const ang = Math.acos(clamp(v.dot(aim), -1, 1));
      if (ang > 0.9) continue;
      const open = Math.min(6, this.nearestOpp(m).d);
      const lane = lofted ? 3 : this.laneOpen(p.pos, m.pos, m.team);
      const prog = (m.pos.x - p.pos.x) * this.teams[p.team].dir;
      let s = -ang * 2.6 - Math.abs(d - 16) * 0.025 + open * 0.15 + lane * 0.2 + prog * 0.015 + (m.star ? 0.25 : 0) - (m.isGK ? 1.5 : 0);
      if (s > bs) { bs = s; best = m; }
    }
    if (best) {
      this.passTo(p, best, lofted);
      if (!best.isGK) this.ctrl = best;
    } else {
      const d = lofted ? 26 : 14;
      const target = p.pos.clone().addScaledVector(aim, d);
      this.kickToPoint(p, target, lofted);
    }
    if (!oneTouch) p.fb.setAction(lofted ? 'kick' : 'pass');
  }

  // ---------- ball actions ----------
  release(p) {
    const b = this.ball;
    b.owner = null;
    b.lastTouch = p.team;
    b.lastPlayer = p;
    p.cd = 0.35;
    b.knuckle = 0;
    b.shot = null;
    b.noPick = 0.16;
    if (b.pos.y < BR) b.pos.y = BR;
  }

  passTo(p, m, lofted) {
    const b = this.ball;
    const d = d2(p.pos, m.pos);
    const lead = tmp.copy(m.vel).multiplyScalar(lofted ? 0.9 + d * 0.035 : d / 16);
    const target = m.pos.clone().add(lead);
    target.x += this.teams[p.team].dir * 0.8;
    target.x = clamp(target.x, -HL + 1, HL - 1); target.z = clamp(target.z, -HW + 1, HW - 1);
    this.kickToPoint(p, target, lofted, m);
    this.hooks.event('kick', 0.4);
  }

  kickToPoint(p, target, lofted, receiver = null) {
    const b = this.ball;
    this.release(p);
    const v = tmp.copy(target).sub(b.pos); v.y = 0;
    const d = v.length(); v.normalize();
    const acc = p.stats.pass ?? 0.75;
    const err = (1 - acc) * 0.12 * (Math.random() - 0.5);
    v.applyAxisAngle(new V3(0, 1, 0), err);
    if (lofted) {
      const T = 0.9 + d * 0.035;
      b.vel.copy(v).multiplyScalar(d / T * 1.04);
      b.vel.y = 0.5 * G * T;
    } else {
      const sp = clamp(Math.sqrt(2 * 2.9 * d) + 5, 9, 26);
      b.vel.copy(v).multiplyScalar(sp);
      b.vel.y = 0.4;
    }
    b.receiver = receiver; b.recvT = 3.5;
    if (receiver && receiver.team === 0) this.passMark.visible = true, this.passMark.position.set(target.x, 0.05, target.z);
  }

  kickToGoal(p, power, dir, attackDir, o = {}) {
    const b = this.ball;
    const goalX = HL * attackDir;
    const gk = this.teams[1 - p.team].players[0];
    // aim
    let aimZ;
    const lateral = dir ? dir.z : 0;
    if (Math.abs(lateral) > 0.25) aimZ = Math.sign(lateral) * (2.1 + Math.random() * 1.0);
    else aimZ = (gk.pos.z > 0 ? -1 : 1) * (1.4 + Math.random() * 1.5);
    const shotSkill = p.stats.shot;
    const h = o.h != null ? o.h() : clamp(0.3 + power * 1.5 + (o.lift || 0) + Math.random() * 0.5 + (power > 0.94 ? Math.random() * 1.4 : 0), 0.15, 3.6);
    const start = b.pos.clone();
    if (start.y < BR) start.y = BR;
    const dx = goalX - start.x, dz = aimZ - start.z;
    const dist = Math.hypot(dx, dz);
    let speed = o.speed || (15 + power * (13 + shotSkill * 6));
    if (p.team === 1) speed *= 0.92 + 0.08 * this.diff;
    const T = dist / (speed * 0.93);
    const vy = (h - start.y + 0.5 * G * T * T) / T;
    const v = new V3(dx, 0, dz).normalize();
    let errA = (o.err ?? 0.025) + (1 - shotSkill) * 0.08 + dist * 0.001 + (p.team === 1 ? 0.03 / this.diff : 0);
    v.applyAxisAngle(new V3(0, 1, 0), (Math.random() - 0.5) * 2 * errA);
    this.release(p);
    b.vel.copy(v).multiplyScalar(speed);
    b.vel.y = vy * (1 + (Math.random() - 0.5) * errA);
    b.spin = (Math.random() - 0.5) * 3;
    b.shot = { team: p.team, by: p, t: 0, rolled: false, speed };
    if (p.star && power > 0.85 && dist > 20) { b.knuckle = 1.3; this.hooks.event('knuckle', p); }
    this.stats[p.team].shots++;
    const onT = Math.abs(aimZ) < GW && h < GH;
    if (onT) this.stats[p.team].onTarget++;
    this.hooks.event('kick', 0.6 + power * 0.4);
    this.trailOn = 1.2;
  }

  shoot(p, power, dir, attackDir) {
    if (this.ball.owner !== p) return;
    p.fb.setAction('kick');
    this.kickToGoal(p, power, dir, attackDir);
    const d = d2(p.pos, new V3(HL * attackDir, 0, 0));
    if (p.star) this.comment(d > 25 ? pick(['Ronaldo uzaktan deniyor!', 'Füze gibi bir şut!']) : pick(['Ronaldo vurdu!', 'Ronaldo şut!']), true);
    else this.comment(`${p.name} şutunu çekti!`, true);
  }

  steal(p, o) {
    const b = this.ball;
    b.owner = p; b.lastTouch = p.team; b.lastPlayer = p;
    o.stun = 0.5; o.cd = 0.7;
    p.cd = 0;
    this.hooks.event('steal', p);
    if (p.team === 0 && !p.isGK) this.ctrl = p;
    if (Math.random() < 0.5) this.comment(p.team === 0 ? `${p.name} topu kaptı!` : `${p.name} araya girdi.`);
  }

  nearestOpp(p) {
    let best = null, bd = 1e9;
    for (const q of this.teams[1 - p.team].players) { const d = d2(p.pos, q.pos); if (d < bd) { bd = d; best = q; } }
    return { p: best, d: bd };
  }

  laneOpen(a, b, team) {
    let minD = 10;
    const ab = tmp2.copy(b).sub(a); ab.y = 0;
    const L2 = ab.lengthSq();
    for (const q of this.teams[1 - team].players) {
      const ap = new V3(q.pos.x - a.x, 0, q.pos.z - a.z);
      const t = clamp(ap.dot(ab) / L2, 0, 1);
      const cx = a.x + ab.x * t - q.pos.x, cz = a.z + ab.z * t - q.pos.z;
      minD = Math.min(minD, Math.hypot(cx, cz));
    }
    return Math.min(minD, 5);
  }

  // where can p meet the ball? (cheap forward sim of the ball incl. gravity + rolling friction)
  interceptPoint(p, out) {
    const b = this.ball;
    let x = b.pos.x, y = b.pos.y, z = b.pos.z, vx = b.vel.x, vy = b.vel.y, vz = b.vel.z;
    const sp = p.stats.speed * 0.95, h = 0.05;
    for (let t = h; t < 3.5; t += h) {
      vy -= G * h; x += vx * h; y += vy * h; z += vz * h;
      if (y <= BR) { y = BR; vy = Math.abs(vy) > 1.2 ? -vy * 0.5 : 0; }
      if (y <= BR + 0.01) { const hv = Math.hypot(vx, vz); if (hv > 0) { const nh = Math.max(0, hv - (2.6 + hv * 0.08) * h); vx *= nh / hv; vz *= nh / hv; } }
      if (y < 0.95 && Math.hypot(x - p.pos.x, z - p.pos.z) - 0.6 <= sp * t) return out.set(x, 0, z);
    }
    return out.set(x, 0, z);
  }

  // ---------- AI ----------
  aiAll(dt, frozen, idle = false) {
    const b = this.ball;
    // determine chasers for each team
    const chasers = [null, null], second = [null, null];
    if (!frozen) {
      const pred = tmp.copy(b.pos).addScaledVector(b.vel, 0.35);
      for (let ti = 0; ti < 2; ti++) {
        if (b.owner && b.owner.team === ti) continue;
        let arr = this.teams[ti].players.filter(p => !p.isGK && p !== this.ctrl).map(p => ({ p, d: d2(p.pos, pred) / p.stats.speed }));
        arr.sort((a, c) => a.d - c.d);
        chasers[ti] = arr[0]?.p; second[ti] = arr[1]?.p;
      }
    }
    for (const p of this.players) {
      p.cd = Math.max(0, p.cd - dt); p.stun = Math.max(0, p.stun - dt); p.skillT = Math.max(0, p.skillT - dt);
      if (p.lunge > 0) { p.lunge -= dt; this.checkLungeSteal(p); if (p.lunge <= 0) p.stun = 0.5; continue; }
      if (p === this.ctrl && this.state === 'play') continue;
      if (p.stun > 0) { this.steer(p, tmp.set(0, 0, 0), 10, dt); continue; }
      if (idle) { this.steer(p, tmp.set(0, 0, 0), 6, dt); continue; }
      if (frozen) {
        if (b.owner === p) { this.steer(p, tmp.set(0, 0, 0), 20, dt); if (!p.setpiece) p.wantYaw = this.teams[p.team].dir > 0 ? Math.PI / 2 : -Math.PI / 2; continue; }
        const fp = this.formationPos(p, tmp2);
        if (this.state === 'kickoff' || (this.state === 'setpiece' && this.outInfo && this.outInfo.kind === 'korner')) fp.copy(p.pos);
        // keep restart distance
        if (b.owner && b.owner.team !== p.team && d2(fp, b.pos) < 9) fp.add(tmp.copy(fp).sub(b.pos).setY(0).normalize().multiplyScalar(9 - d2(fp, b.pos)));
        this.moveTo(p, fp, p.stats.speed * 0.8, dt);
        continue;
      }
      if (p.isGK) { this.gkAI(p, dt); continue; }
      if (b.owner === p) { this.ownerAI(p, dt); continue; }
      if (b.receiver === p && !b.owner) { this.moveTo(p, this.interceptPoint(p, tmp3), p.stats.speed, dt); continue; }
      const teamHas = b.owner && b.owner.team === p.team;
      if (chasers[p.team] === p) {
        const target = b.owner ? tmp.copy(b.pos).addScaledVector(b.owner.vel, 0.25) : tmp.copy(b.pos).addScaledVector(b.vel, clamp(d2(p.pos, b.pos) / 14, 0, 0.8));
        this.moveTo(p, target, p.stats.speed, dt);
        // AI tackle
        if (b.owner && b.owner.team !== p.team && d2(p.pos, b.pos) < 1.15) {
          const o = b.owner;
          const base = p.team === 1 ? 1.0 * this.diff : 0.85;
          const rate = base * p.stats.tackle * (1 - o.stats.dribble * 0.55) * (o.skillT > 0 ? 0.06 : 1) * (o === this.ctrl ? 0.75 : 1);
          if (Math.random() < rate * dt) { p.fb.setAction('pass'); this.steal(p, o); }
        }
      } else if (second[p.team] === p && !teamHas) {
        const ownGoal = new V3(-HL * this.teams[p.team].dir, 0, 0);
        const t = b.pos.clone().lerp(ownGoal, 0.12);
        this.moveTo(p, t, p.stats.speed * 0.85, dt);
      } else {
        const fp = this.formationPos(p, tmp2);
        if (teamHas && (p.role === 'FWD' || p.role === 'MID')) {
          // make runs, offer angles
          const dir = this.teams[p.team].dir;
          const run = Math.sin(this.clock * 0.5 + p.idx * 1.7) > 0.3 ? 6 : 0;
          fp.x += run * dir;
        }
        const far = d2(p.pos, fp) > 7;
        this.moveTo(p, fp, p.stats.speed * (far ? 0.85 : 0.6), dt);
      }
    }
  }

  checkLungeSteal(p) {
    const o = this.ball.owner;
    if (o && o.team !== p.team && d2(p.pos, this.ball.pos) < 1.4) {
      if (Math.random() < 0.72 * (o.skillT > 0 ? 0.2 : 1)) {
        this.steal(p, o);
        // knock ball forward
        this.release(p);
        this.ball.vel.set(Math.sin(p.yaw) * 6, 0.5, Math.cos(p.yaw) * 6);
        p.cd = 0.1;
      }
      p.lunge = 0;
    } else if (!o && d2(p.pos, this.ball.pos) < 1.3 && this.ball.pos.y < 0.6) {
      this.release(p);
      this.ball.vel.set(Math.sin(p.yaw) * 8, 0.6, Math.cos(p.yaw) * 8);
      p.lunge = 0;
    }
  }

  ownerAI(p, dt) {
    const team = this.teams[p.team];
    const dir = team.dir;
    const goal = new V3(HL * dir, 0, 0);
    const distG = d2(p.pos, goal);
    p.think -= dt;
    if (p.think <= 0) {
      p.think = 0.22 + Math.random() * 0.25;
      const press = this.nearestOpp(p).d;
      const angleOK = Math.abs(p.pos.z) < 22;
      if (distG < 27 && angleOK && (distG < 16 ? Math.random() < 0.75 : Math.random() < 0.3 * (p.team === 1 ? this.diff : 1))) {
        p.fb.setAction('kick');
        this.kickToGoal(p, 0.55 + Math.random() * 0.4, null, dir);
        this.comment(`${p.name} vurdu!`);
        return;
      }
      // evaluate passes
      let best = null, bs = -1e9;
      for (const m of team.players) {
        if (m === p) continue;
        const d = d2(p.pos, m.pos);
        if (d < 5 || d > 40) continue;
        const prog = (m.pos.x - p.pos.x) * dir;
        const open = Math.min(6, this.nearestOpp(m).d);
        const lane = this.laneOpen(p.pos, m.pos, m.team);
        const s = prog * 0.1 + open * 0.25 + lane * 0.35 - d * 0.015 - (m.isGK ? 3 : 0) + (m.star ? 0.4 : 0) - (prog < -5 ? 0.6 : 0);
        if (s > bs) { bs = s; best = m; }
      }
      const shouldPass = best && ((press < 2.6 && bs > 1.2) || (bs > 2.6 && Math.random() < 0.35) || (p.isGK));
      if (shouldPass) {
        const lofted = this.laneOpen(p.pos, best.pos, p.team) < 1.5 && d2(p.pos, best.pos) > 18;
        p.fb.setAction(lofted ? 'kick' : 'pass');
        this.passTo(p, best, lofted);
        if (best.team === 0 && !best.isGK && this.state === 'play') this.ctrl = best;
        return;
      }
      // dribble direction with avoidance
      const dd = goal.clone().sub(p.pos).setY(0).normalize();
      for (const q of this.teams[1 - p.team].players) {
        const v = tmp.copy(p.pos).sub(q.pos).setY(0);
        const l = v.length();
        if (l < 7 && l > 0.01) dd.addScaledVector(v.normalize(), (7 - l) / 7 * 1.2);
      }
      if (Math.abs(p.pos.z) > HW - 4) dd.z -= Math.sign(p.pos.z) * 0.8;
      p.dribbleDir.copy(dd.normalize());
    }
    this.steer(p, tmp.copy(p.dribbleDir).multiplyScalar(p.stats.speed * 0.82), 14, dt);
  }

  gkAI(p, dt) {
    const team = this.teams[p.team];
    const dir = team.dir;
    const goalX = -HL * dir;
    const b = this.ball;
    if (b.owner === p) {
      p.hold += dt;
      this.steer(p, tmp.set(0, 0, 0), 10, dt);
      if (p.hold > 1.4) {
        p.hold = 0;
        // distribute
        let best = null, bs = -1e9;
        for (const m of team.players) {
          if (m === p) continue;
          const open = this.nearestOpp(m).d;
          const d = d2(p.pos, m.pos);
          const s = open * 0.4 - Math.abs(d - 25) * 0.05 + (m.star ? 1 : 0) + Math.random();
          if (s > bs) { bs = s; best = m; }
        }
        p.fb.setAction(d2(p.pos, best.pos) < 22 ? 'throw' : 'kick');
        this.passTo(p, best, d2(p.pos, best.pos) > 18);
        if (best.team === 0) this.ctrl = best;
      }
      return;
    }
    p.hold = 0;
    const inBox = Math.abs(b.pos.x - goalX) < 16.5 && Math.abs(b.pos.z) < 20;
    const shotIn = !b.owner && b.vel.x * dir < -6;
    if (shotIn && p.fb.anim.action !== 'dive') {
      const t = (goalX + dir * 0.6 - b.pos.x) / b.vel.x;
      if (t > 0 && t < 2) {
        const zHit = b.pos.z + b.vel.z * t;
        const tz = clamp(zHit, -GW - 0.5, GW + 0.5);
        const target = new V3(goalX + dir * 0.8, 0, tz);
        this.moveTo(p, target, 7.5, dt);
        const yHit = b.pos.y + b.vel.y * t - 0.5 * G * t * t;
        if (t < 0.42 && Math.abs(zHit - p.pos.z) > 0.9 && Math.abs(zHit) < GW + 1.5 && yHit < GH + 0.6) {
          const ddir = Math.sign(zHit - p.pos.z);
          // dive direction in local terms: positive actionDir means toward body-right
          const facing = Math.sin(p.yaw) >= 0 ? 1 : -1; // faces +x if 1
          p.fb.setAction('dive', ddir * -facing);
          p.vel.set(0, 0, ddir * 5.5);
          p.diveT = 0.7;
        }
        return;
      }
    }
    if (p.diveT > 0) { p.diveT -= dt; p.vel.multiplyScalar(1 - dt * 1.5); return; }
    if (inBox && !b.owner && b.vel.length() < 9) {
      const nearest = this.players.reduce((a, q) => (d2(q.pos, b.pos) < d2(a.pos, b.pos) ? q : a), p);
      if (nearest === p || d2(p.pos, b.pos) < 6) { this.moveTo(p, b.pos, 7.5, dt); return; }
    }
    // positioning on the arc
    const toBall = tmp.set(b.pos.x - goalX, 0, b.pos.z).normalize();
    const dBall = Math.hypot(b.pos.x - goalX, b.pos.z);
    const off = clamp(dBall * 0.12, 0.8, 4.5);
    const target = tmp2.set(goalX + toBall.x * off, 0, clamp(toBall.z * off * 1.4, -GW + 0.4, GW - 0.4));
    this.moveTo(p, target, 6, dt);
  }

  moveTo(p, target, speed, dt) {
    const v = tmp.copy(target).sub(p.pos); v.y = 0;
    const d = v.length();
    if (d < 0.25) { this.steer(p, v.set(0, 0, 0), 12, dt); return; }
    v.multiplyScalar(Math.min(speed, d * 2.2) / d);
    this.steer(p, v, 14, dt);
  }

  steer(p, desired, accel, dt) {
    const dv = tmp2.copy(desired).sub(p.vel); dv.y = 0;
    const l = dv.length();
    const maxDv = accel * dt;
    if (l > maxDv) dv.multiplyScalar(maxDv / l);
    p.vel.add(dv);
  }

  // ---------- physics ----------
  integrate(dt) {
    for (const p of this.players) {
      p.pos.addScaledVector(p.vel, dt);
      p.pos.x = clamp(p.pos.x, -HL - 4, HL + 4);
      p.pos.z = clamp(p.pos.z, -HW - 3, HW + 3);
    }
    // separation
    const P = this.players;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], c = P[j];
      const dx = c.pos.x - a.pos.x, dz = c.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.75 && d > 0.0001) {
        const push = (0.75 - d) / 2;
        const nx = dx / d, nz = dz / d;
        a.pos.x -= nx * push; a.pos.z -= nz * push;
        c.pos.x += nx * push; c.pos.z += nz * push;
      }
    }
    for (const p of P) {
      const sp = Math.hypot(p.vel.x, p.vel.z);
      let want;
      if (p.wantYaw != null && p === this.ctrl) want = p.wantYaw;
      else if (sp > 0.9) want = Math.atan2(p.vel.x, p.vel.z);
      else want = Math.atan2(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
      if (!p.setpiece && p.fb.anim.action !== 'dive' && p.fb.anim.action !== 'siu' && p.lunge <= 0) p.yaw += angDiff(want, p.yaw) * Math.min(1, dt * (p === this.ctrl ? (p.ball ? 16 : 20) : (p.ball ? 8 : 11)));
      p.fb.anim.speed = sp;
      p.fb.anim.look = clamp(angDiff(Math.atan2(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z), p.yaw) * 0.5, -0.8, 0.8);
      p.fb.update(dt);
      p.fb.root.position.x = p.pos.x; p.fb.root.position.z = p.pos.z;
      p.fb.root.rotation.y = p.yaw;
    }
    // referee
    const b = this.ball.pos;
    const rt = tmp.set(b.x - 12 * Math.sign(b.x || 1) * 0.5, 0, clamp(b.z + 14, -20, 20));
    const rv = rt.sub(this.refPos); rv.y = 0;
    const rl = rv.length();
    const rdes = rl > 1 ? rv.multiplyScalar(Math.min(6, rl) / rl) : rv.set(0, 0, 0);
    this.refVel.lerp(rdes, Math.min(1, dt * 3));
    this.refPos.addScaledVector(this.refVel, dt);
    const rs = this.refVel.length();
    this.ref.anim.speed = rs;
    this.ref.root.position.set(this.refPos.x, 0, this.refPos.z);
    this.ref.root.rotation.y = Math.atan2(b.x - this.refPos.x, b.z - this.refPos.z);
    this.ref.update(dt);
    // markers
    const showMk = this.ctrl && this.state !== 'goal' && this.state !== 'halftime' && this.state !== 'fulltime';
    this.ring.visible = this.arrow.visible = !!showMk;
    if (showMk) {
      this.ring.position.set(this.ctrl.pos.x, 0.04, this.ctrl.pos.z);
      this.arrow.position.set(this.ctrl.pos.x, 2.35 * this.ctrl.fb.scale + 0.1 * Math.sin(this.clock * 6) + (this.ctrl.fb.root.position.y || 0), this.ctrl.pos.z);
      this.arrow.rotation.y += dt * 3;
      this.ring.material.color.set(this.ctrl.star ? 0xffd400 : 0x00e5ff);
      this.arrow.material.color.copy(this.ring.material.color);
    }
    // ball visual
    const bm = this.ball.mesh;
    const prev = bm.position.clone();
    bm.position.copy(this.ball.pos);
    const mv = bm.position.clone().sub(prev); mv.y = 0;
    const ml = mv.length();
    if (ml > 0.0001 && ml < 3) {
      const axis = new V3(mv.z, 0, -mv.x).normalize();
      bm.rotateOnWorldAxis(axis, ml / BR);
    }
    // trail
    if (this.trailOn > 0) {
      this.trailOn -= dt;
      this.trailPts.push(bm.position.clone());
      if (this.trailPts.length > 24) this.trailPts.shift();
      const arr = this.trail.geometry.attributes.position.array;
      for (let i = 0; i < 24; i++) { const pt = this.trailPts[Math.min(i, this.trailPts.length - 1)]; arr[i * 3] = pt.x; arr[i * 3 + 1] = pt.y; arr[i * 3 + 2] = pt.z; }
      this.trail.geometry.attributes.position.needsUpdate = true;
      this.trail.material.opacity = Math.min(0.7, this.trailOn);
    } else { this.trailPts.length = 0; this.trail.material.opacity = 0; }
    if (this.passMark.visible && (!this.ball.receiver || this.ball.owner)) this.passMark.visible = false;
  }

  ballPhysics(dt) {
    const b = this.ball;
    if (b.owner) {
      const o = b.owner;
      if (o.setpiece === 'taç') {
        const f = tmp.set(Math.sin(o.yaw), 0, Math.cos(o.yaw));
        b.pos.set(o.pos.x - f.x * 0.05, 2.15 * o.fb.scale, o.pos.z - f.z * 0.05);
        b.vel.set(0, 0, 0);
        return;
      }
      if (o.setpiece) {
        const f = tmp.set(Math.sin(o.yaw), 0, Math.cos(o.yaw));
        b.pos.set(o.pos.x + f.x * 0.5, BR, o.pos.z + f.z * 0.5);
        b.vel.set(0, 0, 0);
        return;
      }
      if (o.isGK) {
        const f = tmp.set(Math.sin(o.yaw), 0, Math.cos(o.yaw));
        b.pos.set(o.pos.x + f.x * 0.35, 1.05, o.pos.z + f.z * 0.35);
        b.vel.copy(o.vel);
        return;
      }
      const sp = Math.hypot(o.vel.x, o.vel.z);
      const f = tmp.set(Math.sin(o.yaw), 0, Math.cos(o.yaw));
      const touch = Math.max(0, Math.sin(o.fb.anim.phase * 0.5)) * 0.25 * Math.min(1, sp / 6);
      const ahead = 0.42 + sp * 0.05 + touch;
      const target = tmp2.set(o.pos.x + f.x * ahead, BR, o.pos.z + f.z * ahead);
      const k = 1 - Math.exp(-dt * 18);
      b.vel.copy(target).sub(b.pos).multiplyScalar(k / dt);
      b.pos.lerp(target, k);
      b.pos.y = BR;
      return;
    }
    b.vel.y -= G * dt;
    // knuckle wobble
    if (b.knuckle > 0) {
      b.knuckle -= dt;
      b.vel.x += (Math.random() - 0.5) * 30 * dt * 2;
      b.vel.z += (Math.random() - 0.5) * 60 * dt;
      b.vel.y += (Math.random() - 0.5) * 30 * dt;
    }
    // curl
    if (Math.abs(b.spin) > 0.01 && b.pos.y > BR + 0.05) {
      const s = b.spin * 0.12;
      b.vel.x += -b.vel.z * s * dt; b.vel.z += b.vel.x * s * dt;
      b.spin *= 1 - dt * 0.8;
    }
    const sp = b.vel.length();
    b.vel.multiplyScalar(1 - 0.0055 * sp * dt);
    const prev = b.pos.clone();
    b.pos.addScaledVector(b.vel, dt);
    if (b.pos.y < BR) {
      b.pos.y = BR;
      if (b.vel.y < -1.2) { b.vel.y = -b.vel.y * 0.52; b.vel.x *= 0.88; b.vel.z *= 0.88; this.hooks.event('bounce', Math.min(1, -b.vel.y / 8)); }
      else b.vel.y = 0;
    }
    if (b.pos.y <= BR + 0.01 && Math.abs(b.vel.y) < 0.1) {
      const h = Math.hypot(b.vel.x, b.vel.z);
      if (h > 0) {
        const nh = Math.max(0, h - (2.6 + h * 0.08) * dt);
        b.vel.x *= nh / h; b.vel.z *= nh / h;
      }
    }
    if (b.shot) b.shot.t += dt;
    this.goalFrame(prev, dt);
    if (this.state !== 'play') return;
    this.gkSave();
    this.checkOut(prev);
  }

  goalFrame(prev) {
    const b = this.ball;
    for (const s of [-1, 1]) {
      const gx = s * HL;
      // posts
      for (const pz of [-GW, GW]) {
        const dx = b.pos.x - gx, dz = b.pos.z - pz;
        const d = Math.hypot(dx, dz);
        if (d < BR + 0.06 && b.pos.y < GH) {
          const nx = dx / d, nz = dz / d;
          const vn = b.vel.x * nx + b.vel.z * nz;
          if (vn < 0) { b.vel.x -= 1.7 * vn * nx; b.vel.z -= 1.7 * vn * nz; b.pos.x = gx + nx * (BR + 0.07); b.pos.z = pz + nz * (BR + 0.07); this.hooks.event('post'); if (this.state === 'play') this.comment('Direkten döndü!', true); }
        }
      }
      // crossbar
      if (Math.abs(b.pos.z) < GW) {
        const dx = b.pos.x - gx, dy = b.pos.y - GH;
        const d = Math.hypot(dx, dy);
        if (d < BR + 0.06) {
          const nx = dx / d, ny = dy / d;
          const vn = b.vel.x * nx + b.vel.y * ny;
          if (vn < 0) { b.vel.x -= 1.7 * vn * nx; b.vel.y -= 1.7 * vn * ny; b.pos.x = gx + nx * (BR + 0.07); b.pos.y = GH + ny * (BR + 0.07); this.hooks.event('post'); if (this.state === 'play') this.comment('Üst direk!', true); }
        }
      }
      // goal line crossing
      const crossed = (prev.x - gx) * s < 0 && (b.pos.x - gx) * s >= 0;
      if (crossed && Math.abs(b.pos.z) < GW - BR && b.pos.y < GH - BR && this.state === 'play') {
        this.scoreGoal(s);
      }
      // inside net
      if ((b.pos.x - gx) * s > 0 && Math.abs(b.pos.z) < GW && b.pos.y < GH && (prev.x - gx) * s > -0.5) {
        if ((b.pos.x - gx) * s > 1.9) {
          b.pos.x = gx + s * 1.9;
          if (Math.abs(b.vel.x) > 1) this.st.rippleNet(s, b.pos.z, b.pos.y);
          b.vel.x *= -0.15; b.vel.z *= 0.5; b.vel.y *= 0.5;
        }
        if (Math.abs(b.pos.z) > GW - BR - 0.02) { b.vel.z *= -0.2; b.pos.z = Math.sign(b.pos.z) * (GW - BR - 0.03); }
        if (b.pos.y > GH - BR) { b.vel.y *= -0.2; b.pos.y = GH - BR - 0.01; }
      }
    }
  }

  gkSave() {
    const b = this.ball;
    if (!b.shot || b.shot.rolled) return;
    const defTeam = 1 - b.shot.team;
    const gk = this.teams[defTeam].players[0];
    const diving = gk.fb.anim.action === 'dive';
    const hands = tmp.set(gk.pos.x, diving ? 0.9 : 1.2, gk.pos.z);
    const reach = diving ? 1.75 : 1.05;
    const dx = b.pos.x - hands.x, dz = b.pos.z - hands.z, dy = Math.max(0, b.pos.y - (diving ? 1.9 : 2.5));
    const lat = Math.hypot(dz, dy);
    if (Math.abs(dx) < 0.6 && lat < reach) {
      b.shot.rolled = true;
      const speed = b.vel.length();
      let p = 0.88 - Math.max(0, speed - 18) * 0.028 - lat * 0.28 - (b.knuckle > 0 ? 0.2 : 0);
      if (defTeam === 1) p *= 0.62 + 0.25 * this.diff; else p *= 0.95;
      p = clamp(p, 0.1, 0.95);
      if (Math.random() < p) {
        if (speed < 24 && lat < 0.7 && Math.random() < 0.65) {
          b.owner = gk; b.lastTouch = defTeam; b.lastPlayer = gk; b.shot = null; b.vel.set(0, 0, 0);
          gk.fb.setAction('catch'); gk.hold = 0;
          this.comment(pick([`${gk.name} topu kucakladı!`, 'Kaleci güvenli yakaladı.']), true);
        } else {
          const dir = this.teams[defTeam].dir;
          b.vel.x = Math.abs(b.vel.x) * 0.35 * dir;
          b.vel.z += (Math.random() - 0.5) * 10 + Math.sign(b.pos.z || 1) * 4;
          b.vel.y = 2 + Math.random() * 3;
          b.lastTouch = defTeam; b.shot = null;
          this.comment(pick(['Müthiş kurtarış!', 'Kaleci uzandı, çeldi!', 'Ne kurtarış ama!']), true);
        }
        this.hooks.event('save', gk);
      }
    }
  }

  checkOut(prev) {
    const b = this.ball;
    if (Math.abs(b.pos.z) > HW + BR) {
      const team = 1 - b.lastTouch;
      const x = clamp(b.pos.x, -HL + 1, HL - 1), z = Math.sign(b.pos.z) * (HW - 0.3);
      this.restartAt(team, new V3(x, BR, z), 'taç');
      return;
    }
    if (Math.abs(b.pos.x) > HL + BR && !(Math.abs(b.pos.z) < GW && b.pos.y < GH)) {
      const s = Math.sign(b.pos.x);
      // which team defends this end?
      const defTeam = this.teams[0].dir * s < 0 ? 0 : 1;
      if (b.lastTouch === defTeam) {
        this.restartAt(1 - defTeam, new V3(s * (HL - 0.5), BR, Math.sign(b.pos.z || 1) * (HW - 0.5)), 'korner');
      } else {
        this.restartAt(defTeam, new V3(s * (HL - 5.5), BR, Math.sign(b.pos.z || 1) * 5), 'aut');
      }
    }
  }

  restartAt(team, pos, kind) {
    // ball went out: let it roll out for a moment, whistle, then set up the restart
    this.outInfo = { team, pos: pos.clone(), kind };
    this.ball.shot = null; this.ball.knuckle = 0;
    this.charging = false; this.charge = 0;
    this.hooks.event('whistle', 0);
    this.hooks.event('out', { kind, team });
    this.setState('out');
  }

  setupSetPiece() {
    const { team, pos, kind } = this.outInfo;
    const b = this.ball;
    let taker;
    if (kind === 'aut') taker = this.teams[team].players[0];
    else {
      let bd = 1e9;
      for (const p of this.teams[team].players) { if (p.isGK) continue; const d = d2(p.pos, pos); if (d < bd) { bd = d; taker = p; } }
    }
    const dir = this.teams[team].dir;
    for (const p of this.players) { p.vel.set(0, 0, 0); p.fb.anim.action = null; p.lunge = 0; p.stun = 0; }
    // taker stands just outside the line facing the pitch
    const inward = new V3(0, 0, 0);
    if (kind === 'taç') inward.set(dir * 0.35, 0, -Math.sign(pos.z)).normalize();
    else if (kind === 'korner') inward.set(-Math.sign(pos.x), 0, -Math.sign(pos.z) * 0.6).normalize();
    else inward.set(dir, 0, 0);
    const stand = kind === 'aut' ? pos.clone().addScaledVector(inward, -0.6) : pos.clone().addScaledVector(inward, kind === 'taç' ? -0.4 : -0.7);
    taker.pos.set(stand.x, 0, stand.z);
    taker.yaw = Math.atan2(inward.x, inward.z);
    taker.setpiece = kind;
    b.pos.copy(pos); b.vel.set(0, 0, 0);
    b.owner = taker; b.lastTouch = team; b.lastPlayer = taker;
    this.setTaker = taker;
    if (team === 0 && !taker.isGK) this.ctrl = taker;
    // opponents keep their distance
    for (const p of this.teams[1 - team].players) {
      const d = d2(p.pos, pos);
      if (d < 9 && !p.isGK) p.pos.add(tmp.copy(p.pos).sub(pos).setY(0).normalize().multiplyScalar(9.5 - d));
    }
    if (kind === 'korner') {
      const atk = this.teams[team], def = this.teams[1 - team];
      const gx = Math.sign(pos.x) * HL;
      const box = atk.players.filter(p => !p.isGK && p !== taker && (p.role !== 'DEF' || p.idx === 2));
      box.slice(0, 6).forEach((p, i) => p.pos.set(gx - Math.sign(pos.x) * (6 + (i % 3) * 3.5), 0, (i - 2.5) * 2.6));
      const star = atk.players.find(p => p.star);
      if (star && star !== taker) star.pos.set(gx - Math.sign(pos.x) * 8, 0, -Math.sign(pos.z) * 0.8);
      def.players.filter(p => !p.isGK).slice(0, 7).forEach((p, i) => p.pos.set(gx - Math.sign(pos.x) * (4 + (i % 3) * 3.5), 0, (i - 3) * 2.4 + 0.8));
      def.players[0].pos.set(gx - Math.sign(pos.x) * 0.8, 0, 0);
      this.comment(team === 0 ? 'Korner! UZUN (R) ile ceza sahasına gönder — Ronaldo bekliyor!' : 'Rakip korner kullanıyor…', true);
    } else if (kind === 'taç') {
      this.comment(team === 0 ? 'Taç atışı! KISA (E) ya da UZUN (R).' : 'Rakip taç atışı kullanıyor.', true);
    } else {
      this.comment('Kale vuruşu.', true);
    }
    this.camCut = true;
    this.setState('setpiece');
  }

  setPieceUpdate(dt) {
    const p = this.setTaker;
    if (!p || this.ball.owner !== p) { this.setState('play'); return; }
    const human = p === this.ctrl && p.team === 0;
    if (human) {
      const inp = this.hooks.input;
      const dir = this.inputDir(new V3());
      if (dir.lengthSq() > 0.04) p.yaw += angDiff(Math.atan2(dir.x, dir.z), p.yaw) * Math.min(1, dt * 6);
      p.wantYaw = p.yaw;
      if (inp.pressed('switch')) { /* stay on the taker */ }
      if (inp.pressed('pass')) return this.takeSetPiece(p, false, dir);
      if (inp.pressed('lob') || inp.pressed('shoot')) return this.takeSetPiece(p, true, dir);
      if (this.stateT > 7) return this.takeSetPiece(p, p.setpiece === 'korner', dir);
    } else if (this.stateT > 1.7) {
      return this.takeSetPiece(p, p.setpiece !== 'taç' || Math.random() < 0.4, null);
    }
  }

  takeSetPiece(p, long, dir) {
    const kind = p.setpiece;
    p.setpiece = null;
    this.setTaker = null;
    const team = this.teams[p.team];
    const aim = dir && dir.lengthSq() > 0.04 ? dir.clone().normalize() : new V3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    let best = null, bs = -1e9;
    for (const m of team.players) {
      if (m === p || m.isGK) continue;
      const v = tmp.copy(m.pos).sub(p.pos); v.y = 0;
      const d = v.length();
      const maxD = kind === 'taç' ? (long ? 30 : 18) : kind === 'korner' ? 40 : 60;
      if (d < 4 || d > maxD) continue;
      v.divideScalar(d);
      const ang = Math.acos(clamp(v.dot(aim), -1, 1));
      const open = Math.min(6, this.nearestOpp(m).d);
      let sc = open * 0.3 - ang * (p.team === 0 ? 1.6 : 0.4) + (m.star ? (kind === 'korner' ? 3 : 0.6) : 0) - Math.abs(d - (long ? 22 : 10)) * 0.03 + Math.random() * 0.3;
      if (sc > bs) { bs = sc; best = m; }
    }
    p.fb.setAction(kind === 'taç' ? 'throw' : 'kick');
    if (kind === 'taç') this.ball.pos.y = 2.0;
    if (best) {
      if (kind === 'korner' || long) this.passTo(p, best, true);
      else this.passTo(p, best, false);
      if (best.team === 0) this.ctrl = best;
    } else {
      this.kickToPoint(p, p.pos.clone().addScaledVector(aim, long ? 22 : 12), long);
    }
    if (kind === 'taç' && !long) this.ball.vel.multiplyScalar(0.8);
    this.hooks.event('kick', 0.5);
    this.setState('play');
  }

  possession(dt) {
    const b = this.ball;
    if (b.owner) return;
    if (b.receiver && (b.recvT -= dt) <= 0) b.receiver = null;
    if (b.noPick > 0) { b.noPick -= dt; return; }
    let best = null, bd = 1e9;
    for (const p of this.players) {
      if (p.cd > 0 || p.stun > 0 || p.lunge > 0) continue;
      const d = d2(p.pos, b.pos);
      const isGKBox = p.isGK && Math.abs(b.pos.x - (-HL * this.teams[p.team].dir)) < 16.5 && Math.abs(b.pos.z) < 20.2;
      const reach = isGKBox ? 1.25 : 0.95;
      const hmax = isGKBox ? 2.5 : (p.fb.anim.action === 'header' ? 2.6 : 0.95);
      if (d < reach && b.pos.y < hmax && d < bd) {
        if (b.shot && b.shot.team !== p.team && p.isGK) continue; // handled by gkSave
        bd = d; best = p;
      }
    }
    if (!best) return;
    const rel = b.vel.length();
    if (rel > 21 && b.shot && !best.isGK && Math.random() < 0.7) {
      // deflection / block
      b.vel.multiplyScalar(-0.25).add(new V3((Math.random() - 0.5) * 6, 1.5, (Math.random() - 0.5) * 6));
      b.lastTouch = best.team; b.shot = null; best.cd = 0.3;
      this.comment('Top savunmadan sekti!');
      return;
    }
    b.owner = best; b.lastTouch = best.team; b.lastPlayer = best; b.shot = null; b.knuckle = 0; b.receiver = null;
    if (best.isGK) { best.fb.setAction('catch'); best.hold = 0; }
    if (best.team === 0 && !best.isGK) this.ctrl = best;
    if (best.star && Math.random() < 0.4) this.comment(pick(['Top Ronaldo\'da!', 'Ronaldo topla buluştu...', 'Ronaldo hızlanıyor!']));
    // bullet time hint check done elsewhere
  }

  scoreGoal(side) {
    const b = this.ball;
    const scoringTeam = this.teams[0].dir === side ? 0 : 1;
    const scorer = b.lastPlayer;
    const own = scorer && scorer.team !== scoringTeam;
    this.teams[scoringTeam].score++;
    this.scorers.push({ team: scoringTeam, name: scorer ? scorer.name : '?', min: this.gameClock(), own });
    this.goalInfo = { team: scoringTeam, scorer, own, side };
    this.st.rippleNet(side, b.pos.z, b.pos.y);
    this.setState('goal');
    this.goalReplayEnd = this.replay.length;
    this.kickTeam = 1 - scoringTeam;
    // celebration targets
    const cs = Math.sign(b.pos.z || 1);
    this.celebSpot = new V3(side * 44, 0, cs * 30);
    if (scorer) scorer.celebState = 0;
    this.hooks.event('goal', this.goalInfo);
  }

  celebrate(dt) {
    const gi = this.goalInfo;
    const sc = gi.scorer;
    for (const p of this.players) {
      p.cd = 1;
      if (p === sc && !gi.own) {
        if (this.stateT < 1.9) this.moveTo(p, this.celebSpot, p.stats.speed * 0.95, dt);
        else {
          this.steer(p, tmp.set(0, 0, 0), 12, dt);
          if (!p.celebStarted) {
            p.celebStarted = true;
            p.fb.setAction(p.star ? 'siu' : 'celebrate');
            // face the camera / pitch centre
            p.yaw = Math.atan2(-p.pos.x, -p.pos.z) + Math.PI;
            this.hooks.event('celebrate', p);
          }
        }
      } else if (p.team === gi.team && !p.isGK) {
        if (sc && !gi.own) this.moveTo(p, sc.pos.clone().add(new V3(Math.sin(p.idx) * 2.5, 0, Math.cos(p.idx) * 2.5)), p.stats.speed * 0.8, dt);
        if (this.stateT > 2.5 && !p.fb.anim.action) p.fb.setAction('cheer');
      } else {
        this.steer(p, tmp.set(0, 0, 0), 6, dt);
        if (this.stateT > 1 && !p.fb.anim.action && Math.random() < 0.02) p.fb.setAction('sad');
      }
    }
  }

  kickoffAfterGoal() {
    this.camCut = true;
    for (const p of this.players) { p.celebStarted = false; p.fb.anim.action = null; p.fb.anim.y = 0; }
    this.resetPositions(this.kickTeam);
    this.setState('kickoff');
  }

  // ---------- replay ----------
  record(dt) {
    if (this.state !== 'play' && this.state !== 'goal') return;
    this.recT += dt;
    if (this.recT < 1 / 30) return;
    this.recT = 0;
    const b = this.ball;
    const fr = { b: [b.pos.x, b.pos.y, b.pos.z], q: b.mesh.quaternion.toArray(), p: [] };
    for (const p of this.players) {
      const a = p.fb.anim;
      fr.p.push([p.pos.x, p.pos.z, p.yaw, a.phase, a.speed, a.action, a.actionT, a.actionDir, a.look]);
    }
    this.replay.push(fr);
    if (this.replay.length > 360) this.replay.shift();
  }

  startReplay() {
    const end = this.replay.length;
    const goalIdx = Math.min(this.goalReplayEnd ?? end, end);
    const start = Math.max(0, goalIdx - 150);
    this.replayFrames = this.replay.slice(start, Math.min(end, goalIdx + 45));
    if (this.replayFrames.length < 20) return false;
    this.replayMode = true;
    this.replayT = 0;
    this.camCut = true;
    this.goalFrameIdx = goalIdx - start;
    return true;
  }

  updateReplay(dt) {
    const F = this.replayFrames;
    this.replayT += dt * 30 * 0.5;
    const i = Math.floor(this.replayT);
    if (i >= F.length - 1) { this.replayMode = false; return false; }
    const u = this.replayT - i;
    const A = F[i], B = F[i + 1];
    this.ball.mesh.position.set(A.b[0] + (B.b[0] - A.b[0]) * u, A.b[1] + (B.b[1] - A.b[1]) * u, A.b[2] + (B.b[2] - A.b[2]) * u);
    this.ball.mesh.quaternion.fromArray(A.q).slerp(new THREE.Quaternion().fromArray(B.q), u);
    this.players.forEach((p, k) => {
      const a = A.p[k], c = B.p[k];
      p.fb.root.position.set(a[0] + (c[0] - a[0]) * u, 0, a[1] + (c[1] - a[1]) * u);
      p.fb.root.rotation.y = a[2] + angDiff(c[2], a[2]) * u;
      const an = p.fb.anim;
      an.phase = a[3] + (c[3] - a[3]) * u; an.speed = a[4]; an.action = a[5]; an.actionT = a[6] + (c[6] - a[6]) * u; an.actionDir = a[7]; an.look = a[8];
      p.fb.pose();
    });
    this.ring.visible = false; this.arrow.visible = false; this.trail.material.opacity = 0;
    return true;
  }

  endReplay() {
    this.replayMode = false;
    // restore live state visuals
    for (const p of this.players) { p.fb.anim.action = null; }
  }

  // ---------- camera ----------
  focusPoint(out) {
    const b = this.ball;
    if (this.replayMode) return out.copy(this.ball.mesh.position);
    if (b.owner) return out.copy(b.owner.pos).add(tmp.set(Math.sin(b.owner.yaw), 0, Math.cos(b.owner.yaw)).multiplyScalar(2));
    return out.copy(b.pos).setY(0);
  }

  updateCamera(cam, dt, world) {
    const f = this.focusPoint(new V3());
    let pos, look, fov = 38;
    if (this.replayMode) {
      const F = this.replayFrames;
      const prog = this.replayT / F.length;
      const side = this.goalInfo ? this.goalInfo.side : 1;
      if (prog < 0.55) {
        pos = new V3(f.x - side * 9, 3.2, f.z + 11);
        look = f.clone().setY(0.8); fov = 45;
      } else {
        pos = new V3(side * (HL + 6), 2.2, Math.sign(f.z || 1) * 2.5);
        look = f.clone().setY(1); fov = 40;
      }
      this.camPos.lerp(pos, 1 - Math.exp(-dt * 4));
      this.camLook.lerp(look, 1 - Math.exp(-dt * 8));
    } else if (this.state === 'goal') {
      const sc = this.goalInfo.scorer && !this.goalInfo.own ? this.goalInfo.scorer : null;
      const t = sc ? sc.pos : f;
      const ang = this.stateT * 0.25 + 0.3;
      const r = this.stateT < 1.9 ? 12 : 5.5;
      // look at the scorer from pitch side
      const toC = new V3(-t.x, 0, -t.z).normalize();
      pos = new V3(t.x + toC.x * r + Math.sin(ang) * 2, this.stateT < 1.9 ? 4 : 1.7, t.z + toC.z * r + Math.cos(ang) * 2);
      look = new V3(t.x, 1.3, t.z);
      fov = 40;
      this.camPos.lerp(pos, 1 - Math.exp(-dt * 2.5));
      this.camLook.lerp(look, 1 - Math.exp(-dt * 5));
    } else if (this.camMode === 'close' && this.ctrl) {
      const dir = this.teams[0].dir;
      const c = this.ctrl.pos;
      pos = new V3(c.x - dir * 13, 6.5, c.z * 0.9 + 3);
      look = new V3(c.x + dir * 10, 0.5, c.z * 0.8);
      fov = 50;
      this.camPos.lerp(pos, 1 - Math.exp(-dt * 4));
      this.camLook.lerp(look, 1 - Math.exp(-dt * 6));
    } else {
      const high = this.camMode === 'high';
      pos = new V3(clamp(f.x * 0.82, -42, 42), high ? 48 : 22, f.z * 0.25 + (high ? 50 : 56));
      look = new V3(f.x, 0, f.z * 0.72);
      fov = high ? 42 : 34;
      this.camPos.lerp(pos, 1 - Math.exp(-dt * 3));
      this.camLook.lerp(look, 1 - Math.exp(-dt * 4.5));
    }
    if (this.camCut) { this.camCut = false; this.camPos.copy(pos); this.camLook.copy(look); cam.fov = fov; }
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
    cam.updateProjectionMatrix();
    cam.position.copy(this.camPos).add(world);
    cam.lookAt(tmp.copy(this.camLook).add(world));
  }

  // aerial chance near controlled star -> bullet time
  aerialChance() {
    const b = this.ball, p = this.ctrl;
    if (!p || b.owner || this.state !== 'play') return null;
    const d = d2(p.pos, b.pos);
    if (d < 4.5 && b.pos.y > 1.0 && b.pos.y < 3.2 && b.vel.y < 2) return p.star ? 'RÖVAŞATA! [Boşluk]' : 'KAFA! [Boşluk]';
    if (d < 3 && b.pos.y > 0.35 && b.pos.y <= 1.0) return 'VOLE! [Boşluk]';
    return null;
  }

  dispose() {
    this.st.root.remove(this.root);
  }
}
