// Network play, host-authoritative. The host runs the whole match. The guest sends its controller input
// and draws snapshots from the host with a "ghost" Match that never simulates.
//
// Link contract (js/net.js): link = { isHost, send(obj, fast=false), onMessage(fn), onClose(fn), close(), ready, rtt }
//   fast=true  -> unreliable, unordered (snapshots and stick)
//   fast=false -> reliable (start, buttons, sounds, flash, pause, end)
//
// Messages (all plain objects):
//   host  -> guest  reliable {t:'start', v:1, home, away, halfLen, difficulty, mode, knockout}   (resent every 600 ms until 'ready')
//   guest -> host   reliable {t:'ready'}
//   guest -> host   fast     {t:'s', x, y}              stick, about 30 Hz (resent every 100 ms when still); already turned into HOST coordinates
//   guest -> host   reliable {t:'b', k, d:1}            button down  (k = a b c d s)
//                   reliable {t:'b', k, d:0, h}         button up, h = seconds it was held (shot power)
//   guest -> host   reliable {t:'skip'}                 skip the goal replay
//   either          reliable {t:'pause', v:true|false}  pause / resume both
//   either          reliable {t:'quit'}                 leave the match
//   host  -> guest  fast     {t:'S', q, ts, s, c, h, g, e, b, p, hd?, hm?, ak?, gl?, pn?}  snapshot, about 30 Hz (see encodeSnap)
//   host  -> guest  reliable {t:'x', k, a}              sound call: SFX[k](...a)  (k = kick whistle roar post click fanfare say crowd)
//   host  -> guest  reliable {t:'f', s, d}              flash message (HALF TIME, SAVED! ...)
//   host  -> guest  reliable {t:'end', res}             full time; res = {score, scorers, pens, stats}
import { Match, CELEBS, setSfxTap } from './match.js';
import { PW, PH } from './render.js';
import { PLAYER_BY_ID } from './data.js';
import * as SFX from './audio.js';

const hyp = Math.hypot;
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const STATES = ['kickoff', 'play', 'setpiece', 'goal', 'replay', 'break', 'pens', 'drill', 'end'];
const PHASES = ['setup', 'aim', 'flight', 'result'];
const ANIMS = [...new Set(['run', 'kick', 'tackle', 'skill', 'stepover', 'throw', 'header', 'dive', 'gkhold', 'fall', 'cheer', 'sad', 'slide', 'gkready', ...CELEBS, 'trap', 'gkthrow'])]; // new names only at the end: older guests read unknown numbers as 'run'
const CELEB_STAND = new Set(CELEBS.filter(c => c !== 'knee')); // these face the camera: do not turn them with the pitch
const SOUNDS = new Set(['kick', 'whistle', 'roar', 'post', 'click', 'fanfare', 'say', 'crowd']);
const KEYS = ['a', 'b', 'c', 'd', 's'];
const DELAY = 100;        // ms of snapshot buffer on the guest
const SNAP_MS = 28;       // send a snapshot when this many ms passed (about 30 Hz)
const SILENCE_MS = 8000;  // nothing heard for this long = connection lost

// ---------- teams: send ids, not objects ----------
export function packTeam(T) {
  return { id: T.id, name: T.name, short: T.short, kit: T.kit, gk: T.gk, badge: T.badge,
    p: T.players.map(p => { const b = PLAYER_BY_ID[p.id]; return b && JSON.stringify(b) === JSON.stringify(p) ? p.id : p; }) };
}
export function unpackTeam(m) {
  const players = m.p.map(x => { if (typeof x !== 'string') return x; const b = PLAYER_BY_ID[x]; if (!b) throw new Error('unknown player ' + x); return { ...b }; });
  return { id: m.id, name: m.name, short: m.short, kit: m.kit, gk: m.gk, badge: m.badge, players };
}

// ---------- the remote controller: same face as Pad for Match ----------
export class RemotePad {
  constructor() { this.zone = { x0: 0, x1: 0 }; this.noDraw = true; this.stick = { id: null, x: 0, y: 0 }; this.pressed = {}; this.held = {}; this.holdT = {}; this.released = {}; }
  tick(dt) { for (const k in this.held) this.holdT[k] += dt; }
  take(k) { const v = this.pressed[k]; this.pressed[k] = false; return v; }
  takeRelease(k) { const v = this.released[k]; delete this.released[k]; return v; }
  isHeld(k) { return this.held[k] !== undefined; }
  dir() { const m = hyp(this.stick.x, this.stick.y); if (m < 0.18) return null; const mm = Math.min(1, m); return { x: this.stick.x / m * mm, y: -this.stick.y / m * mm, m: mm }; }
  clear() { this.pressed = {}; this.released = {}; this.held = {}; this.stick = { id: null, x: 0, y: 0 }; }
  draw() {}
  // fed from guest messages
  setStick(x, y) { x = +x || 0; y = +y || 0; this.stick = { id: (x || y) ? 'net' : null, x, y }; }
  button(k, down, ht) {
    if (!KEYS.includes(k)) return;
    if (down) { this.pressed[k] = true; this.held[k] = 'net'; this.holdT[k] = 0; }
    else { if (this.held[k] === undefined && !this.pressed[k]) return; this.released[k] = +ht || this.holdT[k] || 0; delete this.held[k]; }
  }
}

// ---------- snapshot: host side ----------
// {t:'S', q:seq, ts:hostMs, s:stateIdx, c:clock, h:half, g:[score], e:excite,
//  b:[ballX, ballY, ballZ, ownerIdx|-1],
//  p:[[x,y,z,dir,animIdx,at,phase,spd,diveDir?,diveH?(0 low,1 mid,2 high)] x22],            player i = side*11 + i
//  hd:hiddenBits?, hm:humanBits, ak:attackBits (1 = side 0, 2 = side 1),
//  gl:[scorerIdx, celebSide, celebIdx, celebText]  (goal state only),
//  pn:[phase, aimY, aimZ, turn, shooterIdx, keeperIdx, s0, s1, taken0, taken1, kicks0, kicks1]  (penalties only)}
export function encodeSnap(m, q) {
  const b = m.ball;
  const o = { t: 'S', q, ts: Math.round(performance.now()), s: STATES.indexOf(m.state), c: r1(m.clock), h: m.half, g: [m.score[0], m.score[1]], e: r1(m.excite),
    b: [r2(b.x), r2(b.y), r2(b.z), b.owner ? b.owner.n : -1] };
  let hd = 0, hm = 0;
  o.p = m.players.map((p, i) => {
    if (p.hidden) hd |= 1 << i; if (p.human) hm |= 1 << i;
    const ai = ANIMS.indexOf(p.anim), a = [r2(p.x), r2(p.y), r2(p.z || 0), r2(p.dir), ai < 0 ? p.anim : ai, r2(p.at || 0), r1(p.phase), r1(p.spd)];
    if (p.diveDir) a.push(p.diveDir, p.diveH || 0);
    return a;
  });
  if (hd) o.hd = hd; if (hm) o.hm = hm;
  o.ak = (m.humans[0] && m.humans[0].attack !== false ? 1 : 0) | (m.humans[1] && m.humans[1].attack !== false ? 2 : 0);
  if (m.state === 'goal' && m.scorer && m.celeb) o.gl = [m.scorer.n, m.celeb.side, CELEBS.indexOf(m.celeb.name), m.scorer.celebText || ''];
  const P = m.pens;
  if (P && (m.state === 'pens' || m.state === 'end')) o.pn = [PHASES.indexOf(P.phase), r2(P.aim.y), r2(P.aim.z), P.turn, P.sh ? P.sh.n : -1, P.k ? P.k.n : -1, P.score[0], P.score[1], P.taken[0], P.taken[1],
    P.kicks[0].map(k => k ? 1 : 0).join(''), P.kicks[1].map(k => k ? 1 : 0).join('')];
  return o;
}

// ---------- snapshot: guest side ----------
// The guest sees the pitch turned 180 degrees (x -> PW-x, y -> PH-y) so its team attacks to the right, like the host's.
// Penalties are not turned: that camera always looks at the right-hand goal.
function decodeSnap(o) {
  const st = STATES[o.s] || 'play', flip = st !== 'pens';
  const fx = flip ? (x) => PW - x : (x) => x, fy = flip ? (y) => PH - y : (y) => y;
  const P = o.p.map(a => {
    const anim = typeof a[4] === 'number' ? (ANIMS[a[4]] || 'run') : a[4];
    const turn = flip && !(st === 'goal' && CELEB_STAND.has(anim)) ? Math.PI : 0;
    return { x: fx(a[0]), y: fy(a[1]), z: a[2], dir: a[3] + turn, anim, at: a[5], phase: a[6], spd: a[7], dd: a[8] || 0, dh: a[9] || 0 };
  });
  return { q: o.q, ts: o.ts, state: st, clock: o.c, half: o.h, score: o.g, excite: o.e, bx: fx(o.b[0]), by: fy(o.b[1]), bz: o.b[2], bo: o.b[3], P,
    hd: o.hd || 0, hm: o.hm || 0, ak: o.ak === undefined ? 3 : o.ak, gl: o.gl || null, pn: o.pn || null };
}

class SnapBuf {
  constructor() { this.a = []; this.lastQ = -1; this.off = null; this.n = 0; }
  push(s, now) {
    if (s.q <= this.lastQ) return; this.lastQ = s.q; this.n++;
    // clock offset: the fastest packet shows the true offset; follow slowly upwards so drift does not matter
    const d = now - s.ts; if (this.off === null || d < this.off) this.off = d; else this.off += (d - this.off) * 0.02;
    this.a.push(s); if (this.a.length > 40) this.a.shift();
  }
  sample(now) {
    const a = this.a; if (!a.length) return null;
    const t = now - this.off - DELAY; let i = -1;
    for (let k = a.length - 1; k >= 0; k--) if (a[k].ts <= t) { i = k; break; }
    if (i < 0) return { a: a[0], b: a[0], f: 0 };
    const A = a[i], B = a[i + 1];
    if (!B) return { a: A, b: A, f: 0 };
    return { a: A, b: B, f: Math.max(0, Math.min(1, (t - A.ts) / Math.max(1, B.ts - A.ts))) };
  }
}
const lerp = (a, b, f) => a + (b - a) * f;
const lerpAng = (a, b, f) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * f; };

// the ghost: a Match that never simulates. Same teams, so kits and names exist. It applies snapshots and draws.
export function makeGhost(cfg, guestPad) {
  const dummy = new RemotePad();
  const g = new Match({ home: cfg.home, away: cfg.away, mode: cfg.mode === 'pens' ? 'pens' : 'match', knockout: cfg.knockout, halfLen: cfg.halfLen, difficulty: cfg.difficulty, voice: false,
    humans: [{ side: 0, pad: dummy }, { side: 1, pad: guestPad }], ghost: true });
  g.netBuf = new SnapBuf(); g.paused = false;
  g.update = function (dt) {
    if (this.paused) return;
    this.t += dt; this.stateT += dt;
    for (const h of this.humans) h.pad.tick(dt);
    this.fx.step(dt); this.cam.shake = Math.max(0, this.cam.shake - dt * 30);
    if (this.msg) { this.msg.t -= dt; if (this.msg.t <= 0) this.msg = null; }
    const s = this.netBuf.sample(performance.now());
    if (s) applySnap(this, s, dt);
    this.updateCamera(dt, this.state === 'replay');
  };
  g.skipReplay = function () { if (this.cfg.onSkip) this.cfg.onSkip(); };
  return g;
}

function applySnap(m, s, dt) {
  const { a, b, f } = s, same = a === b;
  if (a.state !== m.state) onGhostState(m, a);
  m.score = a.score; m.clock = a.clock; m.half = a.half; m.excite = a.excite;
  if (m.humans[0]) m.humans[0].attack = !!(a.ak & 1); if (m.humans[1]) m.humans[1].attack = !!(a.ak & 2);
  const ps = m.players;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], A = a.P[i], B = b.P[i]; if (!A) continue;
    const near = hyp(B.x - A.x, B.y - A.y) < 8, k = near ? f : (f < 0.5 ? 0 : 1), src = f < 0.5 ? A : B;
    p.x = lerp(A.x, B.x, k); p.y = lerp(A.y, B.y, k); p.z = lerp(A.z, B.z, k);
    p.dir = near ? lerpAng(A.dir, B.dir, f) : src.dir;
    p.anim = src.anim; p.at = A.anim === B.anim ? lerp(A.at, B.at, f) : src.at; p.diveDir = src.dd; p.diveH = src.dh;
    p.phase = lerp(A.phase, B.phase, k); p.spd = lerp(A.spd, B.spd, f);
    p.hidden = !!(a.hd & (1 << i)); p.human = !!(a.hm & (1 << i));
  }
  // ball: owner and spin/trail are worked out here
  const ba = m.ball, nearB = hyp(b.bx - a.bx, b.by - a.by) < 8, kb = nearB ? f : (f < 0.5 ? 0 : 1);
  ba.x = lerp(a.bx, b.bx, kb); ba.y = lerp(a.by, b.by, kb); ba.z = lerp(a.bz, b.bz, kb);
  ba.owner = a.bo >= 0 ? ps[a.bo] : null;
  const dtS = Math.max(1, b.ts - a.ts) / 1000, sp = !same && nearB ? hyp(b.bx - a.bx, b.by - a.by) / dtS : 0;
  ba.spinA = (ba.spinA || 0) + (ba.owner ? ba.owner.spd * 2 : sp * 1.5) * dt;
  if (!ba.owner && sp > 18) { ba.trail.push([ba.x, ba.y, ba.z]); if (ba.trail.length > 8) ba.trail.shift(); } else if (ba.trail.length) ba.trail.shift();
  // goal banner, penalties
  if (a.state === 'goal') {
    const gl = a.gl, sc = (gl && ps[gl[0]]) || ps.find(p => p.role === 'ST');
    if (gl && gl[3]) sc.celebText = gl[3]; m.scorer = sc; m.celeb = { name: (gl && CELEBS[gl[2]]) || 'siu', side: gl ? gl[1] : sc.side, cx: 0, cy: 0 };
  }
  const n = a.pn;
  if (n) {
    let P = m.pens; if (!P) P = m.pens = { score: [0, 0], taken: [0, 0], kicks: [[], []], turn: 0, phase: 'aim', t: 0, aim: { y: 34, z: 0.6 }, dive: null };
    P.phase = PHASES[n[0]] || 'aim'; P.aim = { y: n[1], z: n[2] }; P.turn = n[3]; P.sh = ps[n[4]] || P.sh; P.k = ps[n[5]] || P.k;
    P.score = [n[6], n[7]]; P.taken = [n[8], n[9]]; P.kicks = [[...n[10]].map(c => c === '1'), [...n[11]].map(c => c === '1')];
  }
  // the flash text (msg) comes on the reliable channel
}
function onGhostState(m, a) {
  m.state = a.state; m.stateT = 0;
  if (a.state === 'goal') {
    const side = a.gl ? a.gl[1] : 0, T = m.teams[side];
    m.cam.shake = 12; m.excite = 2;
    if (m.cam.W) m.fx.confetti(m.cam.W, m.cam.H, [T.kit.shirt, T.kit.alt || '#fff', '#ffd700', '#ffffff']);
    for (let i = 0; i < 5; i++) setTimeout(() => { if (m.cam.W) m.fx.firework(m.cam.W * (0.1 + Math.random() * 0.8), m.cam.H * (0.1 + Math.random() * 0.3), ['#ffd700', '#ff3d7f', '#3dd6ff', T.kit.shirt][i % 4]); }, i * 350);
  }
}

// ---------- the session: one per match, one message handler per link ----------
// hooks: onReady() host: guest answered; onStart(msg) guest: start message came (build the ghost, then call net.attachGuest);
//        onPause(v), onSkip(), onQuit(), onEnd(res) guest only, onLost(text)
export class Net {
  constructor(link, hooks = {}) {
    this.link = link; this.host = !!link.isHost; this.hooks = hooks; this.alive = true; this.active = false; this.q = 0; this.lastRx = performance.now();
    this.lastSnap = 0; this.lastStick = 0; this.lastStickSent = 0; this.sx = 0; this.sy = 0; this.crowdLast = -1; this.bytes = 0; this.snaps = 0;
    this.bytesMax = 0; this.timers = [];
    link.onMessage((m) => this.rx(m)); link.onClose(() => this.lost('Connection lost'));
  }
  send(o, fast = false) { if (!this.alive) return; try { this.link.send(o, fast); } catch (e) { /* link closing */ } }
  lost(text) { if (!this.alive) return; this.destroy(); this.hooks.onLost && this.hooks.onLost(text); }
  destroy() { this.alive = false; this.timers.forEach(clearInterval); this.timers = []; if (this.host) setSfxTap(null); }

  // ----- host -----
  hostStart(startMsg, timeoutMs = 15000) {
    this.startMsg = startMsg; this.ready = false;
    const go = () => { if (!this.ready) this.send(startMsg); };
    Promise.resolve(this.link.ready).then(go, () => this.lost('Connection lost'));
    this.timers.push(setInterval(go, 600));
    const t0 = performance.now(); this.timers.push(setInterval(() => { if (!this.ready && performance.now() - t0 > timeoutMs) this.lost('No answer from opponent'); }, 500));
  }
  attachHost(match, remote) {
    this.match = match; this.remote = remote; this.active = true; this.lastRx = performance.now();
    const flash = match.flash.bind(match); match.flash = (s, d) => { flash(s, d); this.send({ t: 'f', s, d }); };
    setSfxTap((k, a) => {
      if (!SOUNDS.has(k)) return;
      if (k === 'crowd') { if (Math.abs(a[0] - this.crowdLast) < 0.08 && a[0] !== 0) return; this.crowdLast = a[0]; }
      this.send({ t: 'x', k, a });
    });
  }
  sendEnd(res) { this.send({ t: 'end', res: { score: res.score, scorers: res.scorers, pens: res.pens, stats: res.stats } }); }

  // ----- guest -----
  attachGuest(ghost, pad) { this.ghost = ghost; this.pad = pad; this.active = true; this.lastRx = performance.now(); this.send({ t: 'ready' }); }

  sendPause(v) { this.send({ t: 'pause', v: !!v }); }
  sendQuit() { this.send({ t: 'quit' }); }
  sendSkip() { this.send({ t: 'skip' }); }

  rx(m) {
    if (!this.alive || !m) return; const now = performance.now(); this.lastRx = now;
    const h = this.hooks;
    switch (m.t) {
      case 's': if (this.host && this.remote) this.remote.setStick(m.x, m.y); break;
      case 'b': if (this.host && this.remote) this.remote.button(m.k, !!m.d, m.h); break;
      case 'skip': if (this.host && this.match) this.match.skipReplay(); break;
      case 'ready': if (this.host && !this.ready) { this.ready = true; h.onReady && h.onReady(); } break;
      case 'start': if (!this.host) { if (this.ghost) this.send({ t: 'ready' }); else h.onStart && h.onStart(m); } break;
      case 'S': if (this.ghost) this.ghost.netBuf.push(decodeSnap(m), now); break;
      case 'x': if (!this.host && SOUNDS.has(m.k)) { try { SFX[m.k](...(m.a || [])); } catch (e) { /* audio not ready */ } } break;
      case 'f': if (this.ghost) this.ghost.flash(m.s, m.d); break;
      case 'pause': h.onPause && h.onPause(!!m.v); break;
      case 'quit': this.destroy(); h.onQuit && h.onQuit(); break;
      case 'end': if (!this.host) { const res = { ...m.res, home: this.ghost.teams[0], away: this.ghost.teams[1] }; this.destroy(); h.onEnd && h.onEnd(res); } break;
    }
  }

  // called every frame with performance.now()
  tick(now) {
    if (!this.alive || !this.active) return;
    if (now - this.lastRx > SILENCE_MS) return this.lost('Connection lost');
    if (this.host) {
      if (this.match && now - this.lastSnap >= SNAP_MS) {
        this.lastSnap = now; const o = encodeSnap(this.match, this.q++); this.send(o, true);
        const n = JSON.stringify(o).length; this.bytes += n; this.snaps++; if (n > this.bytesMax) this.bytesMax = n;
      }
    } else if (this.pad && this.ghost) this.guestInput(now);
  }
  guestInput(now) {
    const pad = this.pad;
    for (const k of KEYS) { // edges: reliable, never lost, press always before release
      if (pad.pressed[k]) { pad.pressed[k] = false; this.send({ t: 'b', k, d: 1 }); }
      const r = pad.released[k]; if (r !== undefined) { delete pad.released[k]; this.send({ t: 'b', k, d: 0, h: r2(r) }); }
    }
    if (now - this.lastStick < SNAP_MS) return; this.lastStick = now;
    const turn = this.ghost.state !== 'pens' ? -1 : 1; // the guest sees the pitch turned round (see decodeSnap)
    const x = r2((pad.stick.x || 0) * turn) + 0, y = r2((pad.stick.y || 0) * turn) + 0;
    if (x !== this.sx || y !== this.sy || now - this.lastStickSent >= 100) { this.sx = x; this.sy = y; this.lastStickSent = now; this.send({ t: 's', x, y }, true); }
  }
}

// ---------- test helper: two linked fake links with delay and loss ----------
export function loopbackPair({ minMs = 30, maxMs = 60, loss = 0.02 } = {}) {
  const mk = (isHost) => ({ isHost, rtt: 0, fns: [], closeFns: [], closed: false, ready: Promise.resolve(), peer: null, sent: { fast: 0, reliable: 0 },
    send(o, fast = false) {
      if (this.closed) return; fast ? this.sent.fast++ : this.sent.reliable++;
      if (fast && Math.random() < loss) return;
      const txt = JSON.stringify(o), d = minMs + Math.random() * (maxMs - minMs);
      // reliable messages keep their order (as a real reliable channel does)
      const at = performance.now() + d, when = fast ? at : Math.max(at, (this.lastRel || 0) + 0.01); if (!fast) this.lastRel = when;
      setTimeout(() => { if (!this.peer.closed) this.peer.fns.forEach(f => f(JSON.parse(txt))); }, when - performance.now());
    },
    onMessage(fn) { this.fns.push(fn); }, onClose(fn) { this.closeFns.push(fn); },
    close() { if (this.closed) return; this.closed = true; this.closeFns.forEach(f => f()); setTimeout(() => { if (!this.peer.closed) { this.peer.closed = true; this.peer.closeFns.forEach(f => f()); } }, minMs); } });
  const h = mk(true), g = mk(false); h.peer = g; g.peer = h; return [h, g];
}
