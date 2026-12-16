// The match: players, ball, computer players, rules, goals, celebrations, replays, penalties and training drills.
import { Camera, PW, PH, drawStadium, drawPitch, drawNearBoards, drawGoal, drawPlayer, drawMarker, drawBall, FX, roundRect, shade } from './render.js';
import * as RAW_SFX from './audio.js';
// network play: on the host every sound call is also sent to the guest through sfxTap (set from netplay.js)
let sfxTap = null; export const setSfxTap = (fn) => { sfxTap = fn; };
const SFX = {}; for (const k of Object.keys(RAW_SFX)) SFX[k] = typeof RAW_SFX[k] === 'function' ? (...a) => { if (sfxTap) sfxTap(k, a); return RAW_SFX[k](...a); } : RAW_SFX[k];

import { S, save } from './store.js';

const G = 9.81, GY = PH / 2, POST = 3.66, BAR = 2.44, SAVE_BASE = 0.37;
const SP_OUT = 0.6, SP_READY = 1.5; // ball-out show: rolls on until SP_OUT, taker walks until SP_READY (seconds)
// hold-to-power: a button held this long (s) = full power. input.js draws its ring with the same number (HOLD_FULL there)
const HOLD_FULL = 0.75;
const hold01 = (t) => Math.min(1, Math.max(0, (t || 0) / HOLD_FULL));
// 4-3-3, team frame (own goal at x = 0, attacking +x). y: 0 = right touchline when attacking +x
export const F433 = [[4, 34], [24, 58], [19, 42], [19, 26], [24, 10], [38, 50], [34, 34], [38, 18], [57, 56], [61, 34], [57, 12]];
const ROLE = ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'CDM', 'CM', 'LW', 'ST', 'RW'];
export const CELEBS = ['knee', 'siu', 'heart', 'shh', 'mbappe', 'L', 'monkey', 'unicorn'];
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hyp = Math.hypot;
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

export class Match {
  // cfg: {home, away, humans:[{side,pad}], difficulty:0|1|2, halfLen, mode:'match'|'pens'|'drill-shoot'|'drill-dribble', knockout, celeb, onEnd}
  constructor(cfg) {
    this.cfg = cfg; this.teams = [cfg.home, cfg.away]; this.diff = cfg.difficulty ?? 1;
    this.cam = new Camera(); this.fx = new FX(); this.t = 0; this.clock = 0; this.half = 1; this.score = [0, 0];
    this.scorers = []; this.msg = null; this.paused = false; this.excite = 0; this.hist = []; this.stats = { shots: [0, 0], poss: [0, 0] };
    this.humans = cfg.humans || []; this.ctrl = {}; // side -> player
    this.players = []; this.ball = { x: PW / 2, y: GY, z: 0, vx: 0, vy: 0, vz: 0, owner: null, last: null, lastTeam: 0, spinA: 0, curve: 0, trail: [] };
    this.cones = []; this.drill = null;
    // first-matches hints for the kids (counter S.hints); never in the simulator (no localStorage there)
    this.hint = null; this.hintDone = {};
    try { localStorage.getItem('x'); if (!this.cfg.noHints && (cfg.mode || 'match') === 'match' && (S.hints || 0) < 3) { this.hintsOn = true; S.hints = (S.hints || 0) + 1; save(); } } catch (e) { this.hintsOn = false; }
    const mode = cfg.mode || 'match';
    if (mode === 'match') { this.makeTeams(); this.kickoff(0); }
    else if (mode === 'pens') { this.makeTeams(); this.startPens(); }
    else this.setupDrill(mode);
  }

  // ---------- setup ----------
  makeTeams(only) {
    this.players = [];
    for (let side = 0; side < 2; side++) {
      const T = this.teams[side];
      T.players.forEach((d, i) => {
        if (only && !only(side, i)) return;
        const gk = i === 0;
        const kit = gk ? { shirt: T.gk || '#1BB34A', sleeve: T.gk || '#1BB34A', shorts: shade(T.gk || '#1BB34A', -0.4), socks: T.gk || '#1BB34A', pattern: 'plain', alt: shade(T.gk || '#1BB34A', -0.25), num: '#111' } : T.kit;
        const p = { side, i, role: ROLE[i], gk, d, name: d.name, short: d.name.split(' ').slice(-1)[0], num: d.num, skin: d.skin, hair: d.hair, look: d.look, kit, gloves: gk ? '#fff' : null,
          x: 0, y: 0, z: 0, vx: 0, vy: 0, dir: side ? Math.PI : 0, anim: 'run', at: 0, phase: rnd(6), spd: 0, cool: 0, stun: 0, think: rnd(0.3), n: side * 11 + i,
          max: (5.7 + (d.pac || 70) * 0.034) * (side === this.cpuSide() ? [0.88, 0.96, 1.02][this.diff] : 1), tx: 0, ty: 0, want: 0, evade: 0, slideT: 0, hold: 0 };
        this.players.push(p);
      });
    }
    for (const h of this.humans) this.ctrl[h.side] = this.players.find(p => p.side === h.side && p.role === 'ST') || this.players.find(p => p.side === h.side);
  }
  cpuSide() { if (this.humans.length === 1) return 1 - this.humans[0].side; if (this.humans.length === 0) return -1; return -2; }
  isHuman(side) { return this.humans.some(h => h.side === side); }
  pad(side) { const h = this.humans.find(h => h.side === side); return h && h.pad; }
  team(side) { return this.players.filter(p => p.side === side); }
  gk(side) { return this.players.find(p => p.side === side && p.gk); }
  // team frame <-> world
  wx(side, x) { return side ? PW - x : x; } wy(side, y) { return side ? PH - y : y; }
  goalX(side) { return side ? 0 : PW; } // goal this side attacks
  ownGoalX(side) { return side ? PW : 0; }

  kickoff(side) {
    this.state = 'kickoff'; this.stateT = 0; this.koSide = side; const b = this.ball;
    Object.assign(b, { x: PW / 2, y: GY, z: 0, vx: 0, vy: 0, vz: 0, owner: null, gkPlan: null, shot: null, trail: [], curve: 0 });
    for (const p of this.players) {
      const [fx, fy] = F433[p.i]; let x = Math.min(fx * 0.55 + 2, 47), y = fy;
      if (p.side === side && p.role === 'ST') { x = 52.2; y = 34.5; } if (p.side === side && p.i === 6) { x = 48; y = 30; }
      p.x = this.wx(p.side, x); p.y = this.wy(p.side, y); p.vx = p.vy = 0; p.dir = p.side ? Math.PI : 0; p.anim = 'run'; p.stun = 0; p.slideT = 0; p.z = 0;
    }
    for (const h of this.humans) { this.ctrl[h.side] = this.players.find(p => p.side === h.side && p.role === 'ST'); h.hb = {}; h.pad.pressed = {}; h.pad.released = {}; }
    this.msg = null;
  }

  // ---------- main update ----------
  update(dt) {
    if (this.paused) return;
    this.t += dt; this.stateT += dt;
    for (const h of this.humans) h.pad.tick(dt);
    this.fx.step(dt); this.cam.shake = Math.max(0, this.cam.shake - dt * 30);
    this.excite = Math.max(0, this.excite - dt * 0.25);
    if (this.msg) { this.msg.t -= dt; if (this.msg.t <= 0) this.msg = null; }
    switch (this.state) {
      case 'kickoff': this.aiAll(dt, true); this.movePlayers(dt); if (this.stateT > 1.4) { const st = this.players.find(p => p.side === this.koSide && p.role === 'ST'); this.give(st); this.state = 'play'; SFX.whistle(1); } break;
      case 'play': this.playTick(dt); break;
      case 'setpiece': this.setpieceTick(dt); break;
      case 'goal': this.goalTick(dt); break;
      case 'replay': this.replayTick(dt); return;
      case 'break': this.aiAll(dt, true); this.movePlayers(dt); if (this.stateT > 3) { this.half = 2; this.clock = 0; this.kickoff(1); } break;
      case 'pens': this.pensTick(dt); break;
      case 'drill': this.drillTick(dt); break;
      case 'end': this.movePlayers(dt); break;
    }
    if (this.state !== 'replay') this.record();
    this.updateCamera(dt);
  }

  playTick(dt) {
    this.clock += dt; const half = this.cfg.halfLen || 150;
    if (this.clock >= half && (this.ball.owner || this.ball.z < 0.5) && !this.ball.gkPlan) {
      if (this.half === 1) { this.state = 'break'; this.stateT = 0; SFX.whistle(2); this.flash('HALF TIME', 3); this.ball.owner = null; this.ball.vx = this.ball.vy = 0; return; }
      return this.finish();
    }
    this.humanInput(dt); this.aiAll(dt, false); this.movePlayers(dt); this.ballTick(dt); this.rules();
    const o = this.ball.owner; if (o) this.stats.poss[o.side] += dt;
    // crowd: louder near goals
    SFX.crowd(0.25 + 0.35 * clamp(1 - Math.min(this.ball.x, PW - this.ball.x) / 30, 0, 1));
  }

  finish() {
    if (this.cfg.knockout && this.score[0] === this.score[1]) { SFX.whistle(2); this.flash('PENALTIES!', 2.5); this.startPens(); return; }
    this.state = 'end'; this.stateT = 0; SFX.whistle(3); this.flash('FULL TIME', 99);
    setTimeout(() => this.cfg.onEnd && this.cfg.onEnd(this.result()), 2600);
  }
  result() { return { score: [...this.score], scorers: this.scorers, pens: this.pens ? this.pens.score : null, stats: this.stats, home: this.teams[0], away: this.teams[1] }; }

  // ---------- humans ----------
  humanInput(dt) {
    const df = this.diff;
    for (const h of this.humans) {
      const side = h.side, pad = h.pad; let me = this.ctrl[side]; const b = this.ball; h.hb = h.hb || {};
      const attack = b.owner ? b.owner.side === side : (b.lastTeam === side && !this.oppCloser(side));
      h.attack = attack;
      // auto switch to the ball carrier
      if (b.owner && b.owner.side === side && b.owner !== me) { me = this.ctrl[side] = b.owner; }
      if (!me) continue;
      // defending: the team-mate nearest the ball takes over by himself (Easy switches fastest)
      if (!attack) me = this.autoSwitch(h, me, pad);
      // loose ball coming to us: switch to the best receiver
      if (!b.owner && b.passTo && b.passTo.side === side && b.passTo !== me) me = this.ctrl[side] = b.passTo;
      me.human = true;
      if (me.stun > 0 || me.slideT > 0) { for (const k of 'abcd') { pad.take(k); pad.takeRelease(k); } h.hb = {}; continue; }
      const d = pad.dir(), dBall = hyp(me.x - b.x, me.y - b.y);
      // Easy and Normal sprint by themselves when chasing a loose ball or the carrier
      const chase = df <= 1 && !attack && d && (b.owner ? dBall < 12 : dBall < 22);
      const sprint = pad.isHeld('s') || chase;
      let spd = d ? me.max * (sprint ? 1 : [0.86, 0.8, 0.78][df]) * d.m : 0;
      if (b.owner === me) spd *= 0.93 + (me.d.dri || 70) * 0.0007;
      if (pad.isHeld('c') && !attack) { // PRESS: run at the ball carrier
        const tgt = b.owner ? { x: b.owner.x + b.owner.vx * 0.3, y: b.owner.y + b.owner.vy * 0.3 } : b; const dx = tgt.x - me.x, dy = tgt.y - me.y, l = hyp(dx, dy) || 1;
        me.want = { x: dx / l * me.max, y: dy / l * me.max };
      } else me.want = d ? { x: d.x * spd, y: d.y * spd } : { x: 0, y: 0 };
      const aim = d ? Math.atan2(d.y, d.x) : me.dir;
      if (attack) {
        if (b.owner === me) {
          // SHOOT / PASS / THROUGH: the press starts the hold, the release (with how long it was held) fires
          const pr = { a: pad.take('a'), b: pad.take('b'), c: pad.take('c') }, rl = { a: pad.takeRelease('a'), b: pad.takeRelease('b'), c: pad.takeRelease('c') };
          for (const k of 'abc') { if (pr[k]) h.hb[k] = true; }
          for (const k of 'abc') {
            if (rl[k] === undefined || !h.hb[k]) continue; h.hb[k] = false;
            if (k === 'a') this.shoot(me, 0.45 + 0.6 * hold01(rl.a), d);
            else if (b.owner === me) this.humanPass(me, d, k === 'c' ? 'through' : 'ground', rl[k]);
          }
          if (pad.take('d')) this.skill(me, d);
        } else {
          // first-time finish / pass queued while the ball comes in
          h.hb = {};
          if (pad.take('a')) me.queue = { k: 'shot', t: 0.9 }; if (pad.take('b')) me.queue = { k: 'pass', t: 0.9 };
          pad.takeRelease('a'); pad.takeRelease('b'); pad.takeRelease('c'); pad.take('c'); pad.take('d');
          if (b.passTo === me) { // the receiver moves to meet the pass by himself; the stick can still steer him (less help on Hard)
            const r = b.recv && b.recv.p === me ? b.recv : b, dx = r.x - me.x, dy = r.y - me.y, l = hyp(dx, dy), k = d ? [0.55, 0.3, 0][df] : 1;
            if (l > 0.4 && k > 0) { const s = Math.min(me.max, l * 2.5); me.want = { x: me.want.x * (1 - k) + dx / l * s * k, y: me.want.y * (1 - k) + dy / l * s * k }; }
            else if (l <= 0.4 && !d) { me.want = { x: 0, y: 0 }; me.faceTo = Math.atan2(b.y - me.y, b.x - me.x); }
          }
        }
      } else {
        h.hb = {};
        if (pad.take('b')) { const near = this.nearestTo(side, b.x, b.y, true, me); if (near) { this.ctrl[side] = near; me.human = false; } }
        if (pad.take('a')) this.tackle(me, false);
        if (pad.take('d')) this.slide(me, aim);
        pad.takeRelease('a'); pad.takeRelease('b'); pad.takeRelease('c'); pad.take('c');
        // auto-tackle when right on the carrier (helps young players; Easy tries most)
        if (b.owner && b.owner.side !== side && hyp(b.owner.x - me.x, b.owner.y - me.y) < [1.5, 1.2, 1.0][df] && rnd() < dt * [2.4, 1.6, 1.0][df]) this.tackle(me, true);
      }
      if (me.queue) { me.queue.t -= dt; if (me.queue.t <= 0) me.queue = null; }
    }
    for (const p of this.players) if (!Object.values(this.ctrl).includes(p)) p.human = false;
  }
  // defending: hand the stick to the team-mate who is nearest the ball (marker ring follows)
  autoSwitch(h, me, pad) {
    const b = this.ball, side = h.side, df = this.diff; if (b.owner && b.owner.side === side) return me;
    const near = this.nearestTo(side, b.x + b.vx * 0.15, b.y + b.vy * 0.15, true); if (!near || near === me || me.gk) return near && me.gk ? (this.ctrl[side] = near) : me;
    const dn = hyp(near.x - b.x, near.y - b.y), dm = hyp(me.x - b.x, me.y - b.y);
    if (dn + [1.2, 2.5, 5][df] < dm && (df < 2 || !pad.dir() || dm > 22) && (!h.swT || this.t - h.swT > [0.35, 0.7, 1.2][df])) { h.swT = this.t; this.ctrl[side] = near; me.human = false; return near; }
    return me;
  }
  oppCloser(side) { const b = this.ball; const a = this.nearestTo(side, b.x, b.y), o = this.nearestTo(1 - side, b.x, b.y); return o && a && hyp(o.x - b.x, o.y - b.y) < hyp(a.x - b.x, a.y - b.y) - 2; }
  nearestTo(side, x, y, noGK, not) { let best = null, bd = 1e9; for (const p of this.players) { if (p.side !== side || (noGK && p.gk) || p === not || p.stun > 0) continue; const d = hyp(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } } return best; }

  // ---------- computer players ----------
  aiAll(dt, idle) {
    const b = this.ball, own = b.owner, sp = this.state === 'setpiece' ? this.sp : null;
    // who chases a loose ball / presses the carrier, who jockeys, who supports
    const chasers = new Set(), jock = new Set(), help = new Set(); this._marked = new Set();
    if (!sp && !idle) for (let side = 0; side < 2; side++) {
      const humanP = this.ctrl[side], f = side ? -1 : 1;
      const mates = this.players.filter(p => p.side === side && !p.gk && p.stun <= 0 && p !== own);
      if (own && own.side === side) { // two team-mates offer a short pass
        const far = (own.x - this.ownGoalX(side)) * f > 50;
        mates.sort((a, c) => hyp(a.x - own.x, a.y - own.y) - hyp(c.x - own.x, c.y - own.y));
        let n = 0; for (const p of mates) { if (n >= 2) break; if (p === humanP || (far && p.i <= 4)) continue; help.add(p); p.sup = n++; }
        this.planRun(side, own, mates, humanP, help);
        continue;
      }
      if (!own && b.passTo && b.passTo.side === side) continue; // the receiver collects it
      const tgt = own ? { x: own.x, y: own.y } : this.ballFuture(0.5);
      mates.sort((a, c) => hyp(a.x - tgt.x, a.y - tgt.y) - hyp(c.x - tgt.x, c.y - tgt.y));
      let n = own ? (this.diff === 2 && side === this.cpuSide() ? 2 : 1) : 1;
      for (const p of mates) { if (n <= 0) break; if (p === humanP) { if (!own) n--; continue; } chasers.add(p); n--; }
      if (own) for (const p of mates) { if (chasers.has(p) || p === humanP) continue; if (hyp(p.x - own.x, p.y - own.y) < 20) jock.add(p); break; } // next-nearest cuts off the route to goal
    }
    for (const p of this.players) {
      if (p.human && (this.state === 'play' || this.state === 'drill')) continue;
      p.think -= dt;
      if (p.stun > 0 || p.slideT > 0) continue;
      if (p.gk) { this.aiKeeper(p, dt); continue; }
      if (idle) { const [hx, hy] = this.homeSpot(p, true); this.goTo(p, hx, hy, 0.5); continue; }
      if (sp) { this.spAI(p, sp); continue; }
      if (own === p) { this.aiCarrier(p, dt); continue; }
      if (!own && b.passTo === p) { // receiver moves to meet the pass (the point on the ball's path he can reach first), then faces the ball
        const r = b.recv && b.recv.p === p ? b.recv : null, t = r || p.runTo || this.ballFuture(clamp(hyp(p.x - b.x, p.y - b.y) / (p.max + 1), 0, 1));
        this.goTo(p, t.x, t.y, 1); if (hyp(t.x - p.x, t.y - p.y) < 1) p.faceTo = Math.atan2(b.y - p.y, b.x - p.x); continue;
      }
      if (!own && b.cut && b.cut.p === p) { this.goTo(p, b.cut.x, b.cut.y, 1); continue; } // defender steps into the passing lane
      const run = own && own.side === p.side && this.runs && this.runs[p.side];
      if (run && run.p === p && !help.has(p)) { this.goTo(p, run.x, run.y, 0.95); continue; } // run in behind / overlap
      if (chasers.has(p)) {
        let tgt = own ? { x: own.x + own.vx * 0.35, y: own.y + own.vy * 0.35 } : this.ballFuture(clamp(hyp(p.x - b.x, p.y - b.y) / 9, 0, 1.2));
        if (own && own.side !== p.side) { // contain: come in goal-side of the carrier, then close him down
          const og = this.ownGoalX(p.side), dx = og - own.x, dy = GY - own.y, l = hyp(dx, dy) || 1, dd = hyp(own.x - p.x, own.y - p.y), gs = dd > 4 ? 1.2 : 0;
          tgt = { x: tgt.x + dx / l * gs, y: tgt.y + dy / l * gs };
        }
        this.goTo(p, tgt.x, tgt.y, 1);
        if (own && own.side !== p.side && hyp(own.x - p.x, own.y - p.y) < 1.5 && p.think <= 0) {
          p.think = [0.55, 0.38, 0.26][this.diff];
          if (rnd() < (p.side === this.cpuSide() ? [0.35, 0.5, 0.65][this.diff] : 0.5)) this.tackle(p, true);
        }
        continue;
      }
      if (jock.has(p)) { const og = this.ownGoalX(p.side), dx = og - own.x, dy = GY - own.y, l = hyp(dx, dy) || 1; this.goTo(p, own.x + dx / l * 4.5, own.y + dy / l * 4.5, 0.9); continue; }
      if (help.has(p)) {
        const f = p.side ? -1 : 1;
        if ((p.x - own.x) * f < 8) { this.goTo(p, clamp(own.x + f * 8, 3, PW - 3), clamp(own.y + (p.sup ? -1 : 1) * (own.y < GY ? 1 : -1) * 10, 4, PH - 4), 0.85); continue; }
      }
      let [hx, hy] = this.homeSpot(p, false), u = 0.75;
      if (!(own && own.side === p.side) && p.i >= 1 && p.i <= 7) { const m = this.markTarget(p, hx, hy, own); if (m) { hx = m[0]; hy = m[1]; u = 0.9; } }
      this.goTo(p, hx, hy, u);
    }
  }
  // defender picks an attacker near his zone and stands goal-side of him
  markTarget(p, hx, hy, own) {
    let best = null, bd = p.i <= 4 ? 13 : 9;
    for (const o of this.players) { if (o.side === p.side || o.gk || o === own || this._marked.has(o)) continue; const d = hyp(o.x - hx, o.y - hy); if (d < bd) { bd = d; best = o; } }
    if (!best) return null; this._marked.add(best);
    const dx = this.ownGoalX(p.side) - best.x, dy = GY - best.y, l = hyp(dx, dy) || 1;
    return [best.x * 0.65 + hx * 0.35 + dx / l * 2.2, best.y * 0.65 + hy * 0.35 + dy / l * 2.2];
  }
  // support runs: one forward runs in behind the last defender, or the full-back overlaps the winger on the ball
  planRun(side, own, mates, humanP, help) {
    this.runs = this.runs || [null, null]; this._runT = this._runT || [0, 0];
    const f = side ? -1 : 1, og = this.ownGoalX(side), depth = (own.x - og) * f; let r = this.runs[side];
    if (r && (this.t > r.until || r.p === own || r.p.stun > 0 || r.p === humanP)) r = this.runs[side] = null;
    if (r || depth < 30 || this.t < this._runT[side]) return;
    this._runT[side] = this.t + 1.5;
    let last = 0; for (const o of this.players) if (o.side !== side && !o.gk) last = Math.max(last, (o.x - og) * f); // the last defender, in our attacking frame
    const wing = own.i === 8 || own.i === 10, fb = wing ? mates.find(q => q.i === (own.i === 8 ? 1 : 4)) : null;
    if (fb && fb !== humanP && !help.has(fb) && rnd() < 0.5) { const sy = Math.sign(own.y - GY) || 1; r = { p: fb, kind: 'overlap', x: clamp(own.x + f * 10, 3, PW - 3), y: clamp(own.y + sy * 5, 3, PH - 3), until: this.t + 3 }; }
    else { const fw = mates.filter(q => q.i >= 8 && q !== humanP && !help.has(q)); if (fw.length) { const q = fw[(rnd() * fw.length) | 0]; r = { p: q, kind: 'behind', x: this.wx(side, clamp(last + 3, depth, 92)), y: clamp(q.y + (GY - q.y) * 0.3, 4, PH - 4), until: this.t + 3.2 }; } }
    this.runs[side] = r || null;
  }
  isRunner(q) { const r = this.runs && this.runs[q.side]; return !!(r && r.p === q && this.t < r.until); }

  // ---------- pass reception: predict the ball, meet it, control it ----------
  predictPath(T = 3) {
    const b = this.ball, s = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, curve: b.curve || 0 }, out = [], h = 1 / 30;
    for (let t = h; t <= T; t += h) { this.stepBall(s, h); out.push({ t, x: s.x, y: s.y, z: s.z }); if (s.x < -0.5 || s.x > PW + 0.5 || s.y < -0.5 || s.y > PH + 0.5 || (s.z === 0 && s.vz === 0 && hyp(s.vx, s.vy) < 0.3)) break; }
    return out;
  }
  // first point on the path (ball low enough) that p can reach in time; lag = reaction time
  meetPoint(p, path, zMax, lag = 0) {
    const sp = p.max * 0.92;
    for (const s of path) { if (s.z > zMax || s.x < 0.3 || s.x > PW - 0.3 || s.y < 0.3 || s.y > PH - 0.3) continue; if (Math.max(0, hyp(s.x - p.x, s.y - p.y) - 0.9) / sp + 0.1 + lag <= s.t) return s; }
    const L = path[path.length - 1]; return L ? { t: L.t, x: clamp(L.x, 0.5, PW - 0.5), y: clamp(L.y, 0.5, PH - 0.5), z: L.z, late: true } : null;
  }
  planRecv(q) {
    const b = this.ball, zMax = b.lofty === 'cross' ? 2.5 : b.lofty ? 1.9 : 1.0; b.path = this.predictPath(); b.pathT = this.t;
    const s = this.meetPoint(q, b.path, zMax);
    b.recv = s ? { p: q, x: s.x, y: s.y, t: this.t + s.t } : null;
    // an opponent who can get to the line first goes for the interception (slower to react against a kid's pass on Easy)
    b.cut = null; if (!b.recv) return;
    const side = q.side, df = this.diff, hp = this.isHuman(side), lag = hp ? [0.3, 0.18, 0.1][df] : 0.15, margin = hp ? [0.35, 0.15, 0.03][df] : 0.08;
    for (const o of this.players) {
      if (o.side === side || o.gk || o.stun > 0 || o.human) continue;
      const m = this.meetPoint(o, b.path, 1.0, lag); if (!m || m.late || this.t + m.t > b.recv.t - margin) continue;
      if (!b.cut || m.t < b.cut.t) b.cut = { p: o, x: m.x, y: m.y, t: m.t };
    }
  }
  // first touch: the receiver turns with the ball (to the stick, or open to the goal) and slows for a moment
  firstTouch(p) {
    const b = this.ball, pad = p.human && this.pad(p.side), d = pad && pad.dir(), gx = this.goalX(p.side);
    let ang = d ? Math.atan2(d.y, d.x) : Math.atan2(GY - p.y, gx - p.x);
    if (!d && this.pressure(p) < 3) { const o = this.nearestTo(1 - p.side, p.x, p.y); if (o) { const away = Math.atan2(p.y - o.y, p.x - o.x); ang = Math.atan2(Math.sin(ang) + Math.sin(away) * 0.7, Math.cos(ang) + Math.cos(away) * 0.7); } } // under pressure: take it away from the defender
    p.turnTo = ang; p.turnT = 0.3; p.ctrlT = 0.22; p.anim = 'trap'; p.at = 0;
  }
  // set pieces: the other team keeps its distance, the taker's team offers a target
  spAI(p, sp) {
    if (p === sp.taker) return;
    let [hx, hy] = this.homeSpot(p, false);
    const mine = p.side === sp.side;
    if (sp.type === 'throw' && mine) { if (p === sp.recv) { hx = sp.x + (p.side ? -1 : 1) * 5; hy = sp.y < 1 ? 9 : PH - 9; } }
    if (!mine) {
      const R = sp.type === 'corner' ? 9.5 : sp.type === 'throw' ? 6 : 0;
      if (R) { const dx = hx - sp.x, dy = hy - sp.y, d = hyp(dx, dy); if (d < R) { const l = d || 1; hx = sp.x + dx / l * R; hy = sp.y + dy / l * R; } }
      if (sp.type === 'goalkick') { if (sp.side === 0 && hx < 21) hx = 21; else if (sp.side === 1 && hx > PW - 21) hx = PW - 21; } // outside the box
    }
    this.goTo(p, clamp(hx, 1, PW - 1), clamp(hy, 1, PH - 1), 0.8);
  }
  ballFuture(t) { const b = this.ball; const k = b.z > 0.3 ? 1 : 0.75; return { x: clamp(b.x + b.vx * t * k, 0, PW), y: clamp(b.y + b.vy * t * k, 0, PH) }; }
  homeSpot(p, kickoffShape) {
    const b = this.ball, side = p.side; const [bx0, by0] = [this.wx(side, b.x), this.wy(side, b.y)];
    let [hx, hy] = F433[p.i];
    if (kickoffShape) return [this.wx(side, Math.min(hx * 0.55 + 2, 47)), this.wy(side, hy)];
    const att = b.owner ? b.owner.side === side : b.lastTeam === side;
    let x = hx + (bx0 - 45) * 0.55 + (att ? 9 : -3);
    if (p.i <= 4) x = Math.min(x, att ? 70 : bx0 - 4); // defenders stay goal-side
    if (p.i >= 8 && att && bx0 > 55) { x = Math.max(x, 80 + (p.i === 9 ? 10 : 2)); } // forwards attack the box
    x = clamp(x, 6, 98);
    let y = hy + (by0 - 34) * (att ? 0.25 : 0.4);
    if (p.i >= 8 && att && bx0 > 70) y = 34 + (hy - 34) * 0.45;
    // set piece: crowd the box
    if (this.state === 'setpiece' && this.sp.type === 'corner') { const ta = this.sp.side === side; if (p.i >= 2) { x = ta ? 92 - (p.i % 3) * 2.5 : 96 - (p.i % 3) * 2; y = 26 + (p.i * 5.3) % 16; } }
    return [this.wx(side, x), this.wy(side, clamp(y, 2, 66))];
  }
  goTo(p, x, y, urgency) {
    const dx = x - p.x, dy = y - p.y, l = hyp(dx, dy);
    if (l < 0.4) { p.want = { x: 0, y: 0 }; return; }
    const s = Math.min(p.max * urgency, l * 2.2);
    p.want = { x: dx / l * s, y: dy / l * s };
  }
  aiCarrier(p, dt) {
    const side = p.side, gx = this.goalX(side), b = this.ball, f = side ? -1 : 1;
    const dg = hyp(gx - p.x, GY - p.y), press = this.pressure(p), own3 = (p.x - this.ownGoalX(side)) * f;
    if (p.think <= 0) {
      p.think = [0.42, 0.3, 0.22][this.diff] + rnd(0.15);
      const angOK = Math.abs(p.y - GY) < (dg < 16 ? 22 : 17);
      let shootP = dg < 16 ? 1 : dg < 24 ? 0.85 : dg < 30 ? 0.62 * (p.d.sho || 60) / 80 : dg < 40 ? 0.3 : 0;
      if (this.lineOpen(p.x, p.y, gx, GY, side) < 1.5) shootP *= 0.45;
      if (angOK && rnd() < shootP) return this.shoot(p, clamp(rnd(0.5, 0.95) + (dg > 18 ? 0.1 : 0), 0.4, 1.0), null);
      // wingers and full-backs in the final third: cross it in from the wide area
      const wide = Math.abs(p.y - GY) > 15 && (gx - p.x) * f < 32 && dg > 14;
      if (wide && rnd() < 0.7) { const tgt = this.bestInBox(side); if (tgt) return this.passTo(p, tgt, 'cross'); }
      const pass = this.bestPass(p);
      if (pass) {
        const ahead = (pass.p.x - p.x) * f, blocked = this.lineOpen(p.x, p.y, p.x + f * 10, p.y + (GY - p.y) * 0.3, side) < 3.2;
        // build-up: back players move it on quickly, midfielders look for the forward ball, a blocked run means a pass, nobody holds it for ever
        const want = press < 2.4 ? 0.6 : (p.i <= 4 && own3 < 30 && press < 6) ? 0.45 : ahead > 6 && pass.score > 0.9 ? 0.3 : blocked ? 0.35 : 0.04;
        if (rnd() < want) return this.passTo(p, pass.p, pass.through ? 'through' : pass.open < 1.6 && pass.dist > 16 && pass.dist < 34 && rnd() < 0.5 ? 'lob' : 'ground');
      }
      if (this.diff >= 1 && press < 2.4 && rnd() < 0.12 * this.diff) this.skill(p, null);
      else if (press > 3 && press < 7 && (p.d.pac || 70) > 75 && this.lineOpen(p.x, p.y, p.x + f * 12, p.y, side) > 4 && rnd() < 0.35) p.boost = 0.7; // knock it into space and sprint
    }
    // dribble toward goal avoiding defenders; wingers hug the touchline until they are close to goal
    const winger = (p.i === 8 || p.i === 10 || p.i === 1 || p.i === 4) && dg > 30;
    let dx = gx - p.x, dy = (GY - p.y) * (winger ? 0.12 : 0.6); const l = hyp(dx, dy) || 1; dx /= l; dy /= l;
    for (const o of this.players) { if (o.side === side) continue; const ox = p.x - o.x, oy = p.y - o.y, d = hyp(ox, oy); if (d < 7 && d > 0.01) { const w = (7 - d) / 7 * 1.4; dx += ox / d * w * 0.6; dy += oy / d * w; } }
    if (p.y < 4) dy += 0.6; if (p.y > PH - 4) dy -= 0.6;
    const m = hyp(dx, dy) || 1; const sp = p.max * (press < 4 ? 0.95 : 0.8);
    p.want = { x: dx / m * sp, y: dy / m * sp };
  }
  pressure(p) { let m = 99; for (const o of this.players) if (o.side !== p.side) m = Math.min(m, hyp(o.x - p.x, o.y - p.y)); return m; }
  lineOpen(x0, y0, x1, y1, side) {
    let m = 99; const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
    for (const o of this.players) { if (o.side === side) continue; const t = clamp(((o.x - x0) * dx + (o.y - y0) * dy) / L2, 0, 1); m = Math.min(m, hyp(x0 + dx * t - o.x, y0 + dy * t - o.y)); }
    return m;
  }
  bestPass(p, dirAng) {
    let best = null; const side = p.side, fwd = side ? -1 : 1, gx = this.goalX(side);
    for (const q of this.players) {
      if (q.side !== side || q === p || q.stun > 0) continue;
      const dx = q.x - p.x, dy = q.y - p.y, dist = hyp(dx, dy); if (dist < 4 || dist > (dirAng !== undefined ? 45 : 36)) continue;
      let score; const open = this.lineOpen(p.x, p.y, q.x, q.y, side);
      if (dirAng !== undefined) { const c = (dx * Math.cos(dirAng) + dy * Math.sin(dirAng)) / dist; if (c < 0.45) continue; score = c * 3 - dist * 0.02 + open * 0.08; }
      else {
        if (open < 1.8 && dist < 14) continue; // lane blocked and too close to lob over
        const mark = Math.min(this.pressure(q), 8), prog = dx * fwd;
        score = prog * 0.05 + Math.min(open, 6) * 0.2 + mark * 0.18 - dist * 0.045 - (q.gk ? 3 : 0) - (open < 1.8 ? 0.7 : 0) + (hyp(gx - q.x, GY - q.y) < 26 ? 0.4 : 0) + rnd(0.3);
        if (mark < 1.8) continue; // team-mate is being closed down
      }
      const through = dirAng === undefined && q.i >= 5 && this.lineOpen(q.x, q.y, q.x + fwd * 10, q.y, side) > 3 && (this.isRunner(q) ? rnd() < 0.85 : q.i >= 8 && rnd() < 0.4);
      if (dirAng === undefined && this.isRunner(q)) score += 0.5;
      if (!best || score > best.score) best = { p: q, score, dist, through, open };
    }
    return best;
  }
  bestInBox(side) { const gx = this.goalX(side); let best = null, bs = -1e9; for (const q of this.players) { if (q.side !== side || q.gk || q === this.ball.owner) continue; const d = Math.abs(q.x - gx); if (d > 20) continue; const s = -Math.abs(q.y - GY) * 0.2 + Math.min(this.pressure(q), 4) + (q.i >= 8 ? 1 : 0) + rnd(1); if (s > bs) { bs = s; best = q; } } return best; }

  aiKeeper(p, dt) {
    const side = p.side, ogx = this.ownGoalX(side), b = this.ball, sgn = side ? -1 : 1;
    if (b.owner === p) { // hold, then distribute
      p.hold += dt; p.anim = 'gkhold'; p.want = { x: 0, y: 0 };
      const human = this.ctrl[side] === p;
      if (p.hold > 0.9 && (!human || p.hold > 3)) { p.hold = 0; const t = this.bestPass(p);
        if (t && t.dist < 32 && t.open > 1.5) { this.passTo(p, t.p, 'ground'); p.anim = 'gkthrow'; p.at = 0; b.z = 1.6; b.vz = 1.5; this.planRecv(t.p); } // quick throw out to a free team-mate
        else if (t) this.passTo(p, t.p, t.dist > 28 ? 'lob' : 'ground'); else this.passFrom(p, side ? Math.PI : 0, 'lob'); }
      return;
    }
    p.hold = 0;
    if (p.anim === 'dive' && p.at < 1.0) { p.want = { x: 0, y: 0 }; return; }
    // rush out for loose balls in the box
    const inBox = Math.abs(b.x - ogx) < 16 && Math.abs(b.y - GY) < 20;
    if (!b.owner && inBox && !b.gkPlan) { const myT = hyp(p.x - b.x, p.y - b.y); const opp = this.nearestTo(1 - side, b.x, b.y); if (!opp || myT < hyp(opp.x - b.x, opp.y - b.y) + 1.5) { this.goTo(p, b.x, b.y, 1); p.anim = 'run'; return; } }
    const db = hyp(b.x - ogx, b.y - GY); const out = clamp(db * 0.1, 0.8, 5);
    const ang = Math.atan2(b.y - GY, (b.x - ogx) * sgn);
    const tx = ogx + sgn * Math.cos(ang) * out, ty = clamp(GY + Math.sin(ang) * out * 1.2 + (db < 30 ? Math.sign(b.y - GY) * 0.5 : 0), GY - 3.2, GY + 3.2); // slightly to the near-post side
    this.goTo(p, tx, ty, 0.9); p.anim = db < 30 ? 'gkready' : 'run';
    p.faceTo = Math.atan2(b.y - p.y, b.x - p.x);
  }

  // ---------- actions ----------
  give(p) { const b = this.ball; b.owner = p; b.lastTeam = p.side; b.last = p; b.passTo = null; b.gkPlan = null; b.shot = null; b.curve = 0; p.hold = 0; b.recv = null; b.cut = null; b.lofty = null;
    if (this.isHuman(p.side)) this.ctrl[p.side] = p; }
  release(p) { this.ball.owner = null; p.cool = 0.3; this.ball.last = p; this.ball.lastTeam = p.side; }
  passFrom(p, ang, type, pw) {
    const best = this.assistPass(p, ang, type, pw === undefined ? 0.4 : pw);
    if (best) return this.passTo(p, best.p, type === 'through' ? 'through' : best.dist > 30 ? 'lob' : type, pw);
    // nobody there: kick into space
    const b = this.ball; this.release(p); const v = type === 'lob' ? 16 : 13; if (ang === null) ang = p.dir;
    b.vx = Math.cos(ang) * v; b.vy = Math.sin(ang) * v; b.vz = type === 'lob' ? 7 : 0; this.kickAnim(p, 0.4);
  }
  // a kid's pass: tap = short ground pass, hold = longer and harder; a long hold from the wing is a cross
  humanPass(p, d, type, ht) {
    const pw = hold01(ht), side = p.side, f = side ? -1 : 1, aim = d ? Math.atan2(d.y, d.x) : null;
    if (type === 'ground' && pw > 0.6 && Math.abs(p.y - GY) > 16 && (this.goalX(side) - p.x) * f < 36) { const t = this.bestInBox(side); if (t) return this.passTo(p, t, 'cross', pw); }
    const best = this.assistPass(p, aim, type, pw);
    if (best) return this.passTo(p, best.p, type === 'through' ? 'through' : (best.dist > 30 || (pw > 0.7 && best.dist > 22)) ? 'lob' : 'ground', pw);
    this.passFrom(p, aim === null ? p.dir : aim, type === 'through' ? 'ground' : type, pw);
  }
  // pass assist: best team-mate in the stick direction (cone), or ahead when the stick is still. Scores angle, distance for this hold, openness.
  assistPass(p, ang, type, pw) {
    const side = p.side, f = side ? -1 : 1; let best = null;
    const ideal = type === 'through' ? 14 + 26 * pw : 8 + 28 * pw;
    for (const wide of [0.3, -0.3]) { // first the normal cone, then a wider one if nobody is in it
      for (const q of this.players) {
        if (q.side !== side || q === p || q.stun > 0) continue;
        const dx = q.x - p.x, dy = q.y - p.y, dist = hyp(dx, dy); if (dist < 3.5 || dist > 50) continue;
        let a;
        if (ang !== null) { const c = (dx * Math.cos(ang) + dy * Math.sin(ang)) / dist; if (c < wide) continue; a = c * 3.2; }
        else { const c = dx * f / dist; if (c < wide - 0.1) continue; a = c * 1.6; }
        const open = this.lineOpen(p.x, p.y, q.x, q.y, side), mark = Math.min(this.pressure(q), 6);
        let s = a - Math.abs(dist - ideal) * 0.045 + Math.min(open, 5) * 0.25 + mark * 0.12 - (q.gk ? 2.5 : 0) - (open < 1.2 ? 1.2 : 0) + (type === 'through' && q.i >= 5 ? 0.5 : 0) + (type === 'through' && this.isRunner(q) ? 0.8 : 0);
        if (!best || s > best.score) best = { p: q, score: s, dist, open };
      }
      if (best) break;
    }
    return best;
  }
  passTo(p, q, type, pw) {
    const b = this.ball; this.release(p);
    const human = this.isHuman(p.side), lofty = type === 'lob' || type === 'cross', f = p.side ? -1 : 1;
    // accuracy: ratings matter; kids get help on Easy and Normal
    const acc = (100 - (p.d.pas || 70)) / 100 * (human ? 0.09 * [0.3, 0.55, 1][this.diff] : 0.12) * (lofty ? 1.5 : 1);
    let tx = q.x + q.vx * 0.5, ty = q.y + q.vy * 0.5;
    if (type === 'through') { // into the runner's path: ahead of where he is running (or toward goal), timed so he gets there with the ball
      const lead = pw === undefined ? 9 : 5 + 9 * pw, qs = hyp(q.vx, q.vy), fwdRun = qs > 3 && q.vx * f > 0;
      tx = q.x + (fwdRun ? q.vx / qs : f) * lead; ty = q.y + (fwdRun ? q.vy / qs * lead : (GY - q.y) * 0.15);
    }
    tx = clamp(tx, 1, PW - 1); ty = clamp(ty, 1, PH - 1);
    let dx = tx - b.x, dy = ty - b.y; const d = hyp(dx, dy) || 1; let ang = Math.atan2(dy, dx) + gauss() * 3 * acc;
    if (lofty) { const T = 0.55 + d / 30; const vh = d / T * 1.04; b.vx = Math.cos(ang) * vh; b.vy = Math.sin(ang) * vh; b.vz = (type === 'cross' ? (1.75 + G * T * T / 2) / T : G * T / 2); } // a cross arrives at head height
    else {
      let v = Math.sqrt(64 + 2 * 4.5 * d) * (pw === undefined ? 1 : 0.9 + 0.2 * pw); // pace grows with distance: arrives firm, not dead, not too hot to control
      if (type === 'through') { const T = hyp(tx - q.x, ty - q.y) / (q.max * 0.9) + 0.25; v = clamp(d / T + 2.3 * T, 10, 23); } // weighted for the runner
      b.vx = Math.cos(ang) * v; b.vy = Math.sin(ang) * v; b.vz = d > 22 ? 1.2 : 0;
    }
    b.passTo = q; q.runTo = type === 'through' || lofty ? { x: tx, y: ty } : null; this.kickAnim(p, 0.4);
    b.lofty = lofty ? type : null; this.planRecv(q);
  }
  shoot(p, power, d) {
    const b = this.ball, side = p.side, gx = this.goalX(side); this.release(p); this.stats.shots[side]++;
    const human = this.isHuman(side), k = this.gk(1 - side), sho = p.d.sho || 65, press = this.pressure(p), df = this.diff;
    const ast = human ? [0.35, 0.65, 1][df] : 1; // shooting help for kids: smaller errors, Easy and Normal keep it under the bar
    let aimY;
    if (d && human && Math.abs(d.y) > 0.25) aimY = GY + clamp(d.y, -1, 1) * 3.0;
    else aimY = GY + (k && k.y > GY ? -1 : 1) * (rnd() < 0.7 ? 1 : -1) * rnd(1.5, 3.2); // no stick (or the computer): usually the corner away from the keeper
    const dist = hyp(gx - b.x, aimY - b.y);
    // aim error in radians (about 1 sd): rushed, long, powerful or pressured shots go wide
    let err = ((0.03 + (100 - sho) / 100 * 0.11) * (human ? 0.7 : [0.85, 0.7, 0.6][df]) + Math.max(0, power - 0.9) * 0.25 + (press < 1.5 ? 0.03 : press < 3 ? 0.012 : 0)) * ast;
    const ang = Math.atan2(aimY - b.y, gx - b.x) + gauss() * 3 * err;
    const vh = 15 + power * 15 + sho * 0.04;
    const T = dist / vh * 1.06; let zt; // 1.06: air drag slows the ball a little on the way
    if (human) { zt = clamp(0.25 + power * 1.5 + gauss() * 0.35 * ast + Math.max(0, power - 0.95) * 4 * ast, 0.1, [2.1, 2.45, 5][df]); if (dist > 28) zt += 0.6 * (df === 0 ? 0.5 : 1); }
    else { zt = (rnd() < 0.5 ? rnd(0.25, 0.8) : rnd(1.2, 2.1)) + gauss() * 0.5; if (rnd() < 0.03 + (100 - sho) * 0.002 + dist * 0.002 + (press < 1.5 ? 0.08 : 0)) zt += rnd(0.9, 2.2); zt = clamp(zt, 0.1, 5); } // some skied over the bar
    b.vx = Math.cos(ang) * vh; b.vy = Math.sin(ang) * vh; b.vz = (zt + G * T * T / 2) / T; b.z = Math.max(b.z, 0.1);
    b.curve = (d && human && Math.abs(d.y) > 0.5) ? 0 : (rnd() - 0.5) * 3; b.shot = { side, by: p, t: this.t }; b.passTo = null; b.recv = null; b.cut = null; b.lofty = null;
    this.kickAnim(p, power); SFX.kick(power); this.excite = 0.6; if (power > 0.8) this.cam.shake = 6;
    this.planSave();
  }
  kickAnim(p, power) { p.anim = 'kick'; p.at = 0; SFX.kick(power * 0.6); }
  skill(p, d) {
    if (p.anim === 'skill' || p.anim === 'stepover') return;
    const b = this.ball;
    if (!d || hyp(d.x, d.y) < 0.3) { // rainbow flick over the defender
      const f = p.side ? -1 : 1; this.release(p); p.cool = 0.15; b.vx = Math.cos(p.dir) * 7.5; b.vy = Math.sin(p.dir) * 7.5; b.vz = 6.5; b.passTo = p; p.evade = 0.9; p.anim = 'stepover'; p.at = 0; this.flash('RAINBOW FLICK!', 1);
    } else if (Math.abs(d.x) > Math.abs(d.y) && Math.sign(d.x) === Math.sign(Math.cos(p.dir))) { p.anim = 'stepover'; p.at = 0; p.evade = 0.7; p.boost = 0.7; this.flash('STEPOVER!', 0.8); }
    else { p.anim = 'skill'; p.at = 0; p.evade = 0.6; p.boost = 0.5; this.flash('ROULETTE!', 0.8); }
  }
  tackle(p, auto) {
    const b = this.ball, o = b.owner; if (p.cool > 0) return; p.cool = 0.7;
    p.anim = 'tackle'; p.at = 0;
    if (!o || o.side === p.side) return;
    const d = hyp(o.x - p.x, o.y - p.y); if (d > 1.9) return;
    if (o.evade > 0) { p.stun = 0.45; this.flash('SKILLED!', 0.7); return; }
    let ch = 0.45 + ((p.d.def || 50) - (o.d.dri || 70)) / 100 * 0.8;
    if (this.isHuman(p.side) && !this.isHuman(o.side)) ch += [0.25, 0.12, 0.02][this.diff]; // kids win the ball more on easy
    if (!this.isHuman(p.side) && this.isHuman(o.side)) ch -= [0.2, 0.08, 0][this.diff];
    if (rnd() < ch) { this.release(o); o.cool = 0.5; o.stun = 0.25; b.vx = Math.cos(p.dir) * 4 + (p.x - o.x); b.vy = Math.sin(p.dir) * 4 + (p.y - o.y); b.vz = 0.5; b.passTo = p; }
    else p.stun = 0.35;
  }
  slide(p, ang) { if (p.cool > 0) return; p.cool = 1.2; p.slideT = 0.6; p.dir = ang; p.vx = Math.cos(ang) * 9; p.vy = Math.sin(ang) * 9; p.anim = 'slide'; p.at = 0; }

  // keeper decides if he saves a shot
  planSave() {
    const b = this.ball, side = 1 - b.shot.side, k = this.gk(side); if (!k) return;
    // fly a copy of the ball to the goal line with the same physics (drag, curve, bounce)
    const gx = this.ownGoalX(side), s = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, curve: b.curve || 0 }; let t = 0;
    while (t < 2.5 && (gx ? s.x < gx : s.x > 0)) { this.stepBall(s, 1 / 60); t += 1 / 60; }
    if (t >= 2.5 || s.vx * (gx ? 1 : -1) <= 0) { b.gkPlan = null; return; }
    const yc = s.y, zc = s.z;
    const onT = Math.abs(yc - GY) < POST + 0.1 && zc < BAR + 0.1;
    if (!onT) { b.gkPlan = null; return; }
    // reach: arms + a dive that starts after the keeper reacts; ratings change reaction and dive speed
    const ovr = k.d.ovr || 75, react = 0.1 + (100 - ovr) * 0.003, lat = Math.abs(yc - k.y), sp = hyp(s.vx, s.vy);
    const cover = 1.0 + (4.5 + ovr * 0.045) * Math.max(0, t - react) * 0.75 - Math.max(0, zc - 1.7) * 1.3, margin = cover - lat;
    // good keepers save more; hard shots and top corners are harder; shots at the keeper are easy
    let pS = SAVE_BASE + clamp(margin, -2, 1.6) * 0.2 + (ovr - 78) / 100 - clamp((sp - 24) * 0.012, -0.05, 0.14) - (Math.abs(yc - GY) > 2.7 ? 0.05 : 0) - (zc > 2.0 ? 0.05 : 0);
    if (lat > cover + 0.6) pS = Math.min(pS, 0.08);
    if (this.isHuman(b.shot.side) && !this.isHuman(side)) pS -= [0.06, 0.0, -0.06][this.diff];
    if (!this.isHuman(b.shot.side) && this.isHuman(side)) pS += [0.15, 0.06, 0][this.diff];
    pS = clamp(pS, 0.04, 0.93);
    const save = rnd() < pS;
    // easy, central, low shots are caught; the rest are parried (sometimes tipped over)
    const hold = save && sp < 27 && margin > 0.5 && zc < 1.9 && rnd() < clamp(0.9 - (sp - 18) * 0.03, 0.3, 0.9);
    b.gkPlan = { k, save, catch: hold, tip: save && !hold && zc > 1.2 && lat > 1.2 && rnd() < 0.4, yc, zc, t, lat, react };
  }

  // ---------- movement ----------
  movePlayers(dt) {
    const b = this.ball;
    for (const p of this.players) {
      p.at += dt; p.cool = Math.max(0, p.cool - dt); p.evade = Math.max(0, p.evade - dt); p.boost = Math.max(0, (p.boost || 0) - dt);
      if (p.stun > 0) { p.stun -= dt; p.vx *= 0.85; p.vy *= 0.85; if (p.anim !== 'fall') { p.anim = p.stun > 0.4 ? 'fall' : 'run'; p.at = 0; } }
      else if (p.slideT > 0) { p.slideT -= dt; p.vx *= 0.94; p.vy *= 0.94;
        if (b.owner && b.owner.side !== p.side && hyp(b.x - p.x, b.y - p.y) < 1.4) { const o = b.owner; if (o.evade > 0 && rnd() < 0.6) { this.flash('JUMPED IT!', 0.7); } else { this.release(o); o.stun = 0.9; o.anim = 'fall'; o.at = 0; b.vx = p.vx * 0.6 + rnd(-2, 2); b.vy = p.vy * 0.6 + rnd(-2, 2); b.vz = 0.3; } }
        else if (!b.owner && hyp(b.x - p.x, b.y - p.y) < 1.3 && b.z < 0.6) { b.vx = p.vx * 0.9; b.vy = p.vy * 0.9; b.last = p; b.lastTeam = p.side; }
        if (p.slideT <= 0) { p.stun = 0.5; } }
      else if (p.gk && p.anim === 'dive' && p.at < 1.0) { p.vx *= 0.9; p.vy *= 0.9; }
      else {
        const w = p.want || { x: 0, y: 0 }; let wx = w.x, wy = w.y;
        if (p.ctrlT > 0) { p.ctrlT -= dt; wx *= 0.55; wy *= 0.55; } // first touch: a moment to control it
        if (p.boost > 0) { const l = hyp(wx, wy) || 1; wx += wx / l * 2.5; wy += wy / l * 2.5; }
        const acc = 16 * dt, dx = wx - p.vx, dy = wy - p.vy, l = hyp(dx, dy);
        if (l > acc) { p.vx += dx / l * acc; p.vy += dy / l * acc; } else { p.vx = wx; p.vy = wy; }
        const busy = ['kick', 'tackle', 'skill', 'stepover', 'throw', 'header', 'dive', 'gkhold', 'trap', 'volley', 'gkthrow'];
        if (busy.includes(p.anim) && p.at > (p.anim === 'stepover' ? 0.7 : p.anim === 'skill' ? 0.5 : p.anim === 'dive' ? 1.2 : p.anim === 'trap' ? 0.3 : p.anim === 'gkthrow' ? 0.5 : 0.4) && p.anim !== 'gkhold') p.anim = 'run';
        if (p.anim === 'fall' || (p.anim === 'gkhold' && b.owner !== p)) p.anim = 'run';
      }
      p.x += p.vx * dt; p.y += p.vy * dt; p.x = clamp(p.x, -1.2, PW + 1.2); p.y = clamp(p.y, -1.2, PH + 1.2);
      p.spd = hyp(p.vx, p.vy); p.phase += dt * (4 + p.spd * 1.25);
      let face = p.spd > 0.6 ? Math.atan2(p.vy, p.vx) : (p.faceTo !== undefined ? p.faceTo : Math.atan2(b.y - p.y, b.x - p.x));
      if (b.owner === p && p.spd < 0.6) face = p.dir;
      if (p.turnT > 0) { p.turnT -= dt; if (b.owner === p) face = p.turnTo; } // first touch: open the body and turn with the ball
      if (p.slideT <= 0 && p.anim !== 'dive') { let da = face - p.dir; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; p.dir += da * Math.min(1, dt * (p.turnT > 0 ? 14 : 9)); }
      p.faceTo = undefined;
    }
    // soft body collisions
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const a = ps[i], c = ps[j], dx = c.x - a.x, dy = c.y - a.y, d = hyp(dx, dy);
      if (d < 0.75 && d > 0.001) { const push = (0.75 - d) / 2; a.x -= dx / d * push; a.y -= dy / d * push; c.x += dx / d * push; c.y += dy / d * push; }
    }
  }

  // ---------- ball ----------
  ballTick(dt) {
    const b = this.ball, o = b.owner;
    if (o) {
      const dist = 0.55 + (o.spd > 3 ? 0.25 * Math.abs(Math.sin(o.phase * 0.5)) : 0);
      const tx = o.x + Math.cos(o.dir) * dist, ty = o.y + Math.sin(o.dir) * dist;
      b.vx = (tx - b.x) / dt * 0.35; b.vy = (ty - b.y) / dt * 0.35; b.x += (tx - b.x) * 0.35; b.y += (ty - b.y) * 0.35; b.z = 0; b.vz = 0;
      b.spinA += o.spd * dt * 2; b.trail = []; return;
    }
    // flight
    const sp0 = hyp(b.vx, b.vy);
    this.stepBall(b, dt);
    b.spinA += sp0 * dt * 1.5;
    if (b.shot && sp0 > 14) { b.trail.push([b.x, b.y, b.z]); if (b.trail.length > 8) b.trail.shift(); } else if (b.trail.length) b.trail.shift();
    // keeper plan
    const gp = b.gkPlan;
    if (gp) {
      const k = gp.k, el = this.t - b.shot.t;
      if (el > gp.react && k.anim !== 'dive' && Math.abs(gp.yc - k.y) > 0.9) { k.anim = 'dive'; k.at = 0; k.diveDir = (gp.yc > k.y ? 1 : -1) * (k.side ? 1 : -1); k.diveH = gp.zc < 0.8 ? 0 : gp.zc < 1.6 ? 1 : 2; const tl = Math.max(0.15, gp.t - el); const want = gp.save ? (gp.yc - k.y) : (gp.yc - k.y) * 0.6; k.vy = clamp(want / tl, -9, 9); k.vx = 0; k.z = 0; }
      if (Math.abs(b.x - k.x) < 0.9 || (k.side ? b.x > k.x : b.x < k.x)) {
        if (gp.save && b.z < 2.7) {
          b.gkPlan = null; b.shot = null; k.y = clamp(b.y, GY - 4, GY + 4);
          if (gp.catch) { this.give(k); k.anim = 'gkhold'; this.flash('SAVED!', 1.2); }
          else if (gp.tip && Math.abs(gp.yc - GY) > 1.8) { // tipped round the post: a corner
            const sg = gp.yc > GY ? 1 : -1; b.y = GY + sg * (POST + 0.6); b.vx = b.vx * 0.2; b.vy = sg * rnd(4, 7); b.vz = rnd(2, 4); b.last = k; b.lastTeam = k.side; b.curve = 0; this.flash('TIPPED OVER!', 1.4);
          }
          else { b.vx = -b.vx * 0.3; b.vy = (rnd() < 0.5 ? -1 : 1) * rnd(5, 11); b.vz = rnd(2, 5); b.last = k; b.lastTeam = k.side; this.flash('WHAT A SAVE!', 1.4); }
          SFX.kick(0.3); this.excite = 0.8; this.say(rnd() < 0.5 ? `Great save by ${k.short}!` : 'Denied!');
        } else b.gkPlan = null;
      }
    }
    // goal frame: posts and bar
    for (const gx of [0, PW]) {
      if (Math.abs(b.x - gx) < 0.35 && b.z < BAR + 0.12) for (const py of [GY - POST, GY + POST]) if (Math.abs(b.y - py) < 0.25) { b.vx = -b.vx * 0.6; b.vy += (b.y - py) * 10; SFX.post(); this.flash('OFF THE POST!', 1.2); b.gkPlan = null; }
      if (Math.abs(b.x - gx) < 0.35 && Math.abs(b.y - GY) < POST && Math.abs(b.z - BAR) < 0.15 && b.vz !== 0) { b.vz = -Math.abs(b.vz) * 0.5 - 1; b.vx *= 0.6; SFX.post(); this.flash('OFF THE BAR!', 1.2); b.gkPlan = null; }
    }
    // pick-ups and headers
    if (b.passTo && (!b.recv || b.recv.p !== b.passTo || this.t - b.pathT > 0.25)) this.planRecv(b.passTo); // keep the meeting point fresh (bounces, deflections)
    let best = null, bd = 1e9; const passing = !b.shot && b.lastTeam !== undefined, df = this.diff;
    for (const p of this.players) {
      if (p.cool > 0 || p.stun > 0 || (p.gk && p.anim === 'dive' && b.gkPlan)) continue;
      const d = hyp(b.x - p.x, b.y - p.y);
      // auto-block: the kid's defender gets a wider reach against an opponent's shot on Easy and Normal
      const blk = p.human && b.shot && b.shot.side !== p.side && this.diff <= 1;
      // the pass receiver traps the ball (wider reach; a lofted pass is chested down); team-mates stop a pass rolling past them
      const rcv = b.passTo === p && !b.shot, mate = passing && p.side === b.lastTeam && !p.gk;
      const reach = p.gk && this.inOwnBox(p, b) ? 1.4 : blk ? 1.5 : rcv ? (p.human ? [2.0, 1.7, 1.4][df] : 1.4) : mate ? 1.2 : 0.95;
      const high = p.gk && this.inOwnBox(p, b) ? 2.6 : blk ? 1.6 : rcv && b.lofty && b.lofty !== 'cross' ? 1.9 : rcv || mate ? 1.0 : 0.95;
      if (d < reach && b.z < high && d < bd) { bd = d; best = p; }
      else if (!p.gk && d < (rcv ? 1.5 : 1.1) && b.z > 1.1 && b.z < 2.7 && b.vz < 2 && p.anim !== 'header' && hyp(b.vx, b.vy) > 4) return this.header(p);
    }
    if (best) {
      const sp = hyp(b.vx, b.vy), rcv = b.passTo === best;
      if (!best.gk && !rcv && sp > 21 && rnd() < (best.human && b.shot && b.shot.side !== best.side ? [0.95, 0.8, 0.6][this.diff] : 0.6)) { b.vx *= -0.3; b.vy = b.vy * 0.3 + rnd(-3, 3); best.cool = 0.25; b.last = best; b.lastTeam = best.side; b.gkPlan = null; b.shot = null; return; } // deflection / block
      const q = best.human && best.queue, cross = b.lofty === 'cross', z0 = b.z;
      this.give(best); if (b.passTo) b.passTo = null;
      if (best.gk) { best.anim = 'gkhold'; best.at = 0; }
      if (q) { best.queue = null; const pad = this.pad(best.side); const d = pad && pad.dir();
        if (q.k === 'shot') this.shoot(best, 0.85, d); else this.passFrom(best, d ? Math.atan2(d.y, d.x) : null, 'ground'); }
      else if (!best.gk && cross && !best.human && z0 > 0.3 && hyp(this.goalX(best.side) - best.x, GY - best.y) < 20 && rnd() < 0.6) { this.shoot(best, 0.8, null); this.flash('VOLLEY!', 0.8); } // first-time volley from a cross
      else if (!best.gk && sp > 2.5) this.firstTouch(best);
    }
  }
  // ball physics (also used to predict shots): air drag grows with speed, curve fades, bounce loses energy, roll friction
  stepBall(b, dt) {
    if (b.z > 0 || b.vz > 0) {
      const sp = hyp(b.vx, b.vy), kd = 0.0042 * hyp(sp, b.vz) * dt;
      if (b.curve) { const nx = -b.vy / (sp || 1), ny = b.vx / (sp || 1); b.vx += nx * b.curve * dt; b.vy += ny * b.curve * dt; b.curve *= 1 - 0.9 * dt; }
      b.vx -= b.vx * kd; b.vy -= b.vy * kd; b.vz -= b.vz * kd + G * dt;
    }
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    if (b.z <= 0) { b.z = 0; if (b.vz < -1.6) { b.vz = -b.vz * 0.62; b.vx *= 0.86; b.vy *= 0.86; b.curve = (b.curve || 0) * 0.4; } else b.vz = 0; }
    if (b.z === 0 && b.vz === 0) { const sp = hyp(b.vx, b.vy); if (sp > 0) { const ns = Math.max(0, sp - (sp > 3 ? 3.4 : 2.2) * dt - sp * 0.12 * dt); b.vx *= ns / sp; b.vy *= ns / sp; } }
  }
  inOwnBox(p, b) { const ogx = this.ownGoalX(p.side); return Math.abs(b.x - ogx) < 16.5 && Math.abs(b.y - GY) < 20.2; }
  header(p) {
    const b = this.ball, gx = this.goalX(p.side), dg = hyp(gx - p.x, GY - p.y);
    p.anim = 'header'; p.at = 0; b.last = p; b.lastTeam = p.side; p.cool = 0.4; b.passTo = null;
    if (dg < 18) { // header at goal
      const aim = GY + rnd(-3, 3), ang = Math.atan2(aim - b.y, gx - b.x) + gauss() * 0.06, v = 15 + (p.d.phy || 70) * 0.05;
      b.vx = Math.cos(ang) * v; b.vy = Math.sin(ang) * v; b.vz = -1.5; b.shot = { side: p.side, by: p, t: this.t }; this.stats.shots[p.side]++; this.planSave(); this.flash('HEADER!', 0.8);
    } else { const f = p.side ? -1 : 1; b.vx = f * 11 + rnd(-3, 3); b.vy = rnd(-5, 5); b.vz = 4; }
    SFX.kick(0.4);
  }

  // ---------- rules ----------
  rules() {
    const b = this.ball; if (b.owner) return;
    for (const side of [0, 1]) { // side = team attacking that goal
      const gx = this.goalX(side);
      const crossed = side ? b.x < -0.05 : b.x > PW + 0.05;
      if (crossed && Math.abs(b.y - GY) < POST && b.z < BAR) return this.goal(side);
    }
    if (b.y < -0.3 || b.y > PH + 0.3) return this.setPiece('throw', 1 - b.lastTeam, clamp(b.x, 1, PW - 1), b.y < 0 ? 0 : PH);
    if (b.x < -0.3 || b.x > PW + 0.3) {
      const rightEnd = b.x > PW; const defSide = rightEnd ? 1 : 0; // team defending that end
      if (b.lastTeam === defSide) return this.setPiece('corner', 1 - defSide, rightEnd ? PW - 0.5 : 0.5, b.y < GY ? 0.5 : PH - 0.5);
      return this.setPiece('goalkick', defSide, rightEnd ? PW - 5.5 : 5.5, GY + (b.y < GY ? -6 : 6));
    }
  }
  // ball out of play (FC Mobile style, about 2 s, tap skips): 'out' whistle + banner while the ball rolls on and the camera follows it,
  // 'walk' the camera moves to the spot, the taker runs to the ball (picks it up for a throw-in), team-mates take positions, then 'ready'
  setPiece(type, side, x, y) {
    const b = this.ball; this.state = 'setpiece'; this.stateT = 0; b.gkPlan = null; b.shot = null; b.owner = null; b.passTo = null;
    let taker = type === 'goalkick' ? this.gk(side) : this.nearestTo(side, x, y, true);
    const tx = x + (type === 'throw' ? 0 : (x < PW / 2 ? -0.6 : 0.6)), ty = y + (type === 'throw' ? (y < 1 ? -0.5 : 0.5) : 0);
    let dir = Math.atan2(GY - y, (PW / 2 - x) * (type === 'throw' ? 0.3 : 1) + (type === 'corner' ? 0 : 0.001));
    if (type === 'corner') dir = Math.atan2(GY - y, (side ? 6 : PW - 6) - x);
    this.sp = { type, side, taker, x, y, tx, ty, dir, phase: 'out', sx: taker.x, sy: taker.y };
    if (this.isHuman(side)) this.ctrl[side] = taker;
    this.flash(type === 'throw' ? 'THROW-IN' : type === 'corner' ? 'CORNER!' : 'GOAL KICK', 1.6); SFX.whistle(1);
    for (const h of this.humans) { h.pad.pressed = {}; h.pad.released = {}; } // old presses must not skip the show
  }
  skipIntro() { if (this.state === 'setpiece' && this.stateT < SP_READY) this.stateT = SP_READY; }
  setpieceTick(dt) {
    const sp = this.sp, t = sp.taker, b = this.ball, st = this.stateT;
    const human = this.isHuman(sp.side), pad = this.pad(sp.side);
    if (st < SP_READY && st > 0.3 && human && (pad.pressed.a || pad.pressed.b || pad.pressed.c)) this.stateT = SP_READY; // a button skips the show (and then takes)
    if (st < SP_OUT) { // the ball rolls on out of play
      this.aiAll(dt, false); { const dx = sp.tx - t.x, dy = sp.ty - t.y, d = hyp(dx, dy) || 1; t.want = { x: dx / d * t.max, y: dy / d * t.max }; } this.movePlayers(dt); // the taker already sets off for the ball
      b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= Math.pow(0.15, dt); b.vy *= Math.pow(0.15, dt); b.z = Math.max(0, b.z + b.vz * dt); b.vz -= G * dt; if (b.z === 0) b.vz = 0;
      sp.sx = t.x; sp.sy = t.y; return;
    }
    if (st < SP_READY) { // the taker runs to the ball; others take positions
      if (sp.phase === 'out') { sp.phase = 'walk'; const d = hyp(sp.tx - sp.sx, sp.ty - sp.sy); if (d > 18) { sp.sx = sp.tx + (sp.sx - sp.tx) / d * 18; sp.sy = sp.ty + (sp.sy - sp.ty) / d * 18; } Object.assign(b, { x: sp.x, y: sp.y, z: 0, vx: 0, vy: 0, vz: 0, trail: [] }); }
      this.aiAll(dt, false); t.want = { x: 0, y: 0 }; this.movePlayers(dt);
      const u = clamp((st - SP_OUT) / (SP_READY - SP_OUT - 0.15), 0, 1), e = u * u * (3 - 2 * u);
      t.x = sp.sx + (sp.tx - sp.sx) * e; t.y = sp.sy + (sp.ty - sp.sy) * e; t.vx = t.vy = 0;
      if (u < 1) { t.anim = 'run'; t.spd = 6; t.phase = (t.phase || 0) + dt * 9; t.dir = Math.atan2(sp.ty - sp.sy, sp.tx - sp.sx); } else { t.dir = sp.dir; t.spd = 0; }
      b.x = sp.x; b.y = sp.y; b.z = 0;
      if (sp.type === 'throw' && u > 0.8) { b.z = 2.1; t.anim = 'throw'; t.at = 0; }
      return;
    }
    sp.phase = 'ready';
    this.aiAll(dt, false); t.want = { x: 0, y: 0 }; this.movePlayers(dt); t.x = sp.tx; t.y = sp.ty; t.vx = t.vy = 0; t.dir = sp.dir;
    b.x = sp.x; b.y = sp.y; b.z = sp.type === 'throw' ? 2.1 : 0;
    if (sp.type === 'throw') { t.anim = 'throw'; t.at = Math.min((st - SP_READY) * 0.3, 0.1); }
    const rt = st - SP_READY;
    let go = !human && rt > 0.45;
    if (human) { if (pad.take('b') || pad.take('a') || pad.take('c') || pad.takeRelease('a') !== undefined) go = true; if (rt > 4) go = true; }
    if (!go) return;
    this.state = 'play';
    if (sp.type === 'corner') { const tgt = this.bestInBox(sp.side); if (tgt) this.passTo(t, tgt, 'lob'); else this.passFrom(t, t.dir, 'lob'); }
    else if (sp.type === 'goalkick') { const pass = this.bestPass(t); if (pass) this.passTo(t, pass.p, pass.dist > 28 ? 'lob' : 'ground'); else this.passFrom(t, sp.side ? Math.PI : 0, 'lob'); }
    else { b.z = 2.0; let best = null, bd = 1e9; for (const q of this.players) if (q.side === sp.side && q !== t && !q.gk) { const d = hyp(q.x - t.x, q.y - t.y); if (d < bd && d > 3) { bd = d; best = q; } }
      if (best) { this.release(t); const dx = best.x - b.x, dy = best.y - b.y, d = hyp(dx, dy); const T = 0.4 + d / 20; b.vx = dx / T; b.vy = dy / T; b.vz = (0 - 2.0 + G * T * T / 2) / T; b.passTo = best; t.anim = 'throw'; t.at = 0.3; } }
  }

  // ---------- goals, celebrations, replays ----------
  goal(side) {
    const b = this.ball; this.score[side]++; const by = b.shot && b.shot.side === side ? b.shot.by : (b.last && b.last.side === side ? b.last : this.team(side).find(p => p.role === 'ST'));
    const own = b.last && b.last.side !== side && !(b.shot && b.shot.side === side);
    this.scorers.push({ side, name: by.name + (own ? ' (OG)' : ''), min: this.minute() });
    this.state = 'goal'; this.stateT = 0; this.scorer = own ? this.team(side).find(p => p.role === 'ST') : by;
    b.gkPlan = null; b.vx *= 0.2; b.vy *= 0.2; b.vz = 0;
    const humanScored = this.isHuman(side);
    const celeb = humanScored && this.cfg.celeb && this.cfg.celeb !== 'random' ? this.cfg.celeb : CELEBS[(Math.random() * CELEBS.length) | 0];
    this.celeb = { name: celeb, side, cx: this.goalX(side) + (side ? 6 : -6), cy: 5 };
    this.replayEnd = this.hist.length;
    SFX.roar(); this.excite = 2; this.cam.shake = 12;
    const T = this.teams[side];
    this.fx.confetti(this.cam.W, this.cam.H, [T.kit.shirt, T.kit.alt || '#fff', '#ffd700', '#ffffff']);
    for (let i = 0; i < 5; i++) setTimeout(() => this.fx.firework(rnd(this.cam.W * 0.1, this.cam.W * 0.9), rnd(this.cam.H * 0.1, this.cam.H * 0.4), ['#ffd700', '#ff3d7f', '#3dd6ff', T.kit.shirt][i % 4]), i * 350);
    this.say(`Goal! ${this.scorer.name} scores for ${T.name}!`);
  }
  say(s) { if (this.cfg.voice !== false) SFX.say(s); }
  minute() { return Math.min(90, Math.floor((this.half - 1) * 45 + this.clock / (this.cfg.halfLen || 150) * 45)) + 1; }
  goalTick(dt) {
    const s = this.scorer, c = this.celeb, b = this.ball;
    b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 0.9; b.vy *= 0.9; b.x = clamp(b.x, -2, PW + 2);
    const st = this.stateT;
    for (const p of this.players) {
      if (p === s) continue;
      p.stun = 0; p.slideT = 0;
      if (p.side === c.side && !p.gk) { const dx = s.x - p.x, dy = s.y - p.y, d = hyp(dx, dy); if (d > 2.2) { p.want = { x: dx / d * p.max * 0.8, y: dy / d * p.max * 0.8 }; p.anim = 'run'; } else { p.want = { x: 0, y: 0 }; p.anim = 'cheer'; } }
      else { p.want = { x: 0, y: 0 }; p.anim = p.gk ? 'run' : 'sad'; }
    }
    s.stun = 0; s.slideT = 0; s.human = false;
    const dx = c.cx - s.x, dy = c.cy - s.y, d = hyp(dx, dy);
    if (c.name === 'knee') {
      if (st < 1.6 && d > 7) { s.want = { x: dx / d * s.max, y: dy / d * s.max }; s.anim = 'run'; }
      else { if (s.anim !== 'knee') { s.anim = 'knee'; s.at = 0; s.celebText = s.short.toUpperCase() + '!'; } s.want = { x: 0, y: 0 }; s.vx *= 0.97; s.vy *= 0.97; s.dir = Math.atan2(s.vy, s.vx) || s.dir; }
    } else {
      if (st < 1.5 && d > 3) { s.want = { x: dx / d * s.max, y: dy / d * s.max }; s.anim = 'run'; }
      else { s.want = { x: 0, y: 0 }; s.vx *= 0.8; s.vy *= 0.8; if (s.anim !== c.name) { s.anim = c.name; s.at = 0; } s.faceTo = -Math.PI / 2; s.dir = -Math.PI / 2; }
    }
    this.movePlayers(dt);
    if (s.anim !== 'run') s.dir = c.name === 'knee' ? s.dir : -Math.PI / 2;
    if (st > 5.2) this.startReplay();
  }
  record() {
    if ((this._rt = (this._rt || 0) + 1) % 2) return;
    const snap = { b: [this.ball.x, this.ball.y, this.ball.z, this.ball.spinA], p: this.players.map(p => [p.x, p.y, p.z, p.dir, p.anim, p.at, p.phase, p.spd, p.diveDir || 0, p.diveH || 0]) };
    this.hist.push(snap); if (this.hist.length > 300) { this.hist.shift(); if (this.replayEnd) this.replayEnd--; }
  }
  startReplay() {
    if (this.cfg.mode !== 'match' || this.replayEnd < 40) return this.afterGoal();
    this.state = 'replay'; this.stateT = 0; this.rIdx = Math.max(0, this.replayEnd - 150); this.rEnd = Math.min(this.hist.length - 1, this.replayEnd + 25); this.rPos = this.rIdx;
    this.saved = this.players.map(p => ({ ...p })); this.savedBall = { ...this.ball };
  }
  skipReplay() { if (this.state === 'replay') this.afterGoal(); else this.skipIntro(); } // a tap skips the replay or the ball-out show
  replayTick(dt) {
    this.rPos += dt * 30 * 0.6;
    if (this.rPos >= this.rEnd) return this.afterGoal();
    const s = this.hist[Math.floor(this.rPos)];
    this.players.forEach((p, i) => { const q = s.p[i]; if (!q) return; p.x = q[0]; p.y = q[1]; p.z = q[2]; p.dir = q[3]; p.anim = q[4]; p.at = q[5]; p.phase = q[6]; p.spd = q[7]; p.diveDir = q[8]; p.diveH = q[9] || 0; });
    Object.assign(this.ball, { x: s.b[0], y: s.b[1], z: s.b[2], spinA: s.b[3], trail: [] });
    this.updateCamera(dt, true);
  }
  afterGoal() {
    if (this.saved) { this.players.forEach((p, i) => Object.assign(p, this.saved[i])); this.saved = null; }
    if (this.cfg.mode === 'match') { const half = this.cfg.halfLen || 150; if (this.clock >= half) { if (this.half === 1) { this.state = 'break'; this.stateT = 0; this.flash('HALF TIME', 3); return; } return this.finish(); } this.kickoff(1 - this.celeb.side); }
  }

  // ---------- penalties ----------
  startPens() {
    this.state = 'pens'; this.stateT = 0; this.pens = { score: [0, 0], taken: [0, 0], kicks: [[], []], turn: 0, phase: 'setup', t: 0 };
    this.pensOrder = [0, 1].map(s => this.team(s).filter(p => !p.gk).sort((a, b) => (b.d.sho || 0) - (a.d.sho || 0)));
    this.penSetup();
  }
  penSetup() {
    const P = this.pens, side = P.turn, k = this.gk(1 - side), sh = this.pensOrder[side][P.taken[side] % this.pensOrder[side].length];
    for (const p of this.players) { p.hidden = true; p.vx = p.vy = 0; p.anim = 'run'; p.stun = 0; }
    sh.hidden = false; k.hidden = false; sh.x = 93.2; sh.y = GY; sh.dir = 0; k.x = PW - 0.4; k.y = GY; k.dir = Math.PI; k.anim = 'gkready';
    Object.assign(this.ball, { x: 94, y: GY, z: 0, vx: 0, vy: 0, vz: 0, owner: null, gkPlan: null, shot: null, trail: [] });
    P.sh = sh; P.k = k; P.phase = 'aim'; P.t = 0; P.aim = { y: GY, z: 0.6 }; P.dive = null;
    for (const h of this.humans) h.pad.clear();
  }
  pensTick(dt) {
    const P = this.pens, b = this.ball; P.t += dt;
    const shSide = P.sh.side, kSide = P.k.side, hs = this.pad(shSide), hk = this.pad(kSide);
    if (P.phase === 'aim') {
      // keeper human picks a side by holding the stick before the kick
      if (hk) { const d = hk.dir(); P.dive = d ? (d.x > 0.35 ? -1 : d.x < -0.35 ? 1 : 0) : P.dive; }
      let fire = false, power = 0.7;
      if (hs) { const d = hs.dir(); if (d) { P.aim.y = clamp(GY - d.x * 3.4, GY - 3.9, GY + 3.9); P.aim.z = clamp(0.2 + d.y * 2.2, 0.1, 2.6); }
        const rel = hs.takeRelease('a'); if (rel !== undefined) { fire = true; power = clamp(0.4 + rel * 0.9, 0.4, 1.15); } }
      else if (P.t > 1.8) { fire = true; P.aim.y = GY + (rnd() < 0.5 ? -1 : 1) * rnd(1.2, 3.4); P.aim.z = rnd(0.2, 2.1); power = rnd(0.6, 1.0); }
      if (fire) {
        P.phase = 'flight'; P.t = 0; P.sh.anim = 'kick'; P.sh.at = 0; SFX.kick(power);
        const err = (0.25 + (100 - (P.sh.d.sho || 70)) * 0.012) * (power > 0.95 ? 2 : 1) * (hs ? 0.6 : 1);
        const ty = P.aim.y + gauss() * err, tz = clamp(P.aim.z + gauss() * err * 0.6 + Math.max(0, power - 0.95) * 2, 0.05, 4);
        const T = 0.75 - power * 0.35; b.vx = (PW - b.x) / T; b.vy = (ty - b.y) / T; b.vz = (tz + G * T * T / 2) / T; b.z = 0.05;
        if (P.dive === null) P.dive = hk ? 0 : [-1, 0, 1][(Math.random() * 3) | 0];
        const kTarget = GY + (P.dive === 0 ? 0 : -P.dive * 2.6); // dive = screen side; screen right is -y
        P.k.anim = P.dive === 0 ? 'gkready' : 'dive'; P.k.at = 0; P.k.diveDir = P.dive; P.k.diveH = tz < 0.8 ? 0 : tz < 1.6 ? 1 : 2; P.k.vy = (kTarget - P.k.y) / 0.45;
        const onT = Math.abs(ty - GY) < POST && tz < BAR;
        const reach = 1.4 + (P.k.d.ovr || 75) / 100;
        const saved = onT && Math.abs(ty - kTarget) < reach && rnd() < 0.85 - (power - 0.6) * 0.6 - (Math.abs(ty - GY) > 2.8 ? 0.25 : 0);
        P.res = !onT ? 'miss' : saved ? 'save' : 'goal';
      }
    } else if (P.phase === 'flight') {
      if (P.k.anim === 'dive') { P.k.y += P.k.vy * dt; P.k.vy *= 0.93; }
      P.k.at += 0; this.movePlayersLite(dt);
      b.vz -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.z < 0) { b.z = 0; b.vz = 0; }
      if (P.res === 'save' && b.x > PW - 1.0) { b.vx = -6; b.vy = rnd(-6, 6); b.vz = 3; }
      if (b.x >= PW - 0.6 || P.t > 0.9) {
        if (P.res === 'goal') { b.vx *= 0.15; b.vy *= 0.15; }
        P.phase = 'result'; P.t = 0; P.kicks[shSide].push(P.res === 'goal');
        if (P.res === 'goal') { P.score[shSide]++; SFX.roar(); this.flash('GOAL!', 1.5); this.excite = 1.5; this.fx.confetti(this.cam.W, this.cam.H, [this.teams[shSide].kit.shirt, '#ffd700', '#fff']); }
        else { this.flash(P.res === 'save' ? 'SAVED!' : 'MISSED!', 1.5); SFX.crowd(0.6); }
        P.taken[shSide]++;
      }
    } else if (P.phase === 'result') {
      b.vz -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z = Math.max(0, b.z + b.vz * dt); b.x = Math.min(b.x, PW + 1.8); b.vx *= 0.96; b.vy *= 0.96;
      this.movePlayersLite(dt);
      if (P.t > 1.8) {
        const [a, c] = P.taken, [sa, sc] = P.score; let done = false;
        if (a <= 5 && c <= 5) { if (sa + (5 - a) < sc || sc + (5 - c) < sa) done = true; }
        else if (a === c && sa !== sc) done = true;
        if (a === c && a >= 5 && sa !== sc) done = true;
        if (done) { this.state = 'end'; for (const p of this.players) p.hidden = false; const w = sa > sc ? 0 : 1; this.flash(`${this.teams[w].short} WIN ${Math.max(sa, sc)}-${Math.min(sa, sc)} ON PENS!`, 99); SFX.whistle(3); setTimeout(() => this.cfg.onEnd && this.cfg.onEnd(this.result()), 2800); return; }
        P.turn = 1 - P.turn; this.penSetup();
      }
    }
  }
  movePlayersLite(dt) { for (const p of this.players) { p.at += dt; p.phase += dt * 4; } }

  // ---------- training drills ----------
  setupDrill(mode) {
    const T0 = this.teams[0];
    this.makeTeams((side, i) => side === 0 ? i === 9 : (mode === 'drill-shoot' ? i === 0 : false));
    const me = this.players[0]; this.ctrl[0] = me; this.state = 'drill'; this.stateT = 0;
    this.drill = { mode, time: 60, score: 0, best: 0, step: 0, done: false };
    if (mode === 'drill-dribble') {
      this.cones = []; for (let i = 0; i < 8; i++) this.cones.push({ x: 40 + i * 6, y: 34 + (i % 2 ? 4 : -4), hit: false });
      this.drill.time = 45;
    }
    this.drillReset();
  }
  drillReset() {
    const me = this.players[0], d = this.drill;
    if (d.mode === 'drill-shoot') { const spots = [[80, 34], [84, 22], [84, 46], [88, 28], [77, 40]]; const s = spots[d.step++ % spots.length]; me.x = s[0]; me.y = s[1]; this.targets = [{ y: GY - 2.9, z: 0.4 }, { y: GY + 2.9, z: 0.4 }, { y: GY - 2.9, z: 2.0 }, { y: GY + 2.9, z: 2.0 }]; }
    else if (d.mode === 'drill-dribble' && d.step === 0) { me.x = 34; me.y = 34; d.step = 1; }
    me.vx = me.vy = 0; me.dir = 0; this.give(me);
    const k = this.gk(1); if (k) { k.x = PW - 1; k.y = GY; }
  }
  drillTick(dt) {
    const d = this.drill; if (d.done) { this.movePlayers(dt); return; }
    d.time -= dt;
    this.humanInput(dt); this.aiAll(dt, false); this.movePlayers(dt); this.ballTick(dt);
    const b = this.ball;
    if (d.mode === 'drill-shoot') {
      if (b.x > PW + 0.05 && Math.abs(b.y - GY) < POST && b.z < BAR) {
        let pts = 1; for (const t of this.targets) if (hyp(b.y - t.y, b.z - t.z) < 0.9) { pts = 3; this.flash('TOP BINS! +3', 1); }
        if (pts === 1) this.flash('GOAL! +1', 0.8);
        d.score += pts; SFX.roar(); this.drillReset();
      } else if (!b.owner && (b.x > PW + 0.3 || b.y < -0.3 || b.y > PH + 0.3 || (hyp(b.vx, b.vy) < 0.5 && b.x > 60)) || (b.owner && b.owner.side === 1 && b.owner.hold > 0.6)) this.drillReset();
    } else {
      const cone = this.cones.find(c => !c.hit);
      if (cone && b.owner && Math.abs(b.x - cone.x) < 0.6) { if (Math.abs(b.y - cone.y) < 3.6 && Math.sign(b.y - 34) !== Math.sign(cone.y - 34)) { cone.hit = true; d.score++; SFX.click(); } else if (Math.abs(b.y - cone.y) < 3.6) { cone.hit = true; d.score++; SFX.click(); } }
      if (!cone) { d.score += Math.ceil(d.time); this.flash('COURSE DONE!', 2); this.cones.forEach(c => c.hit = false); this.players[0].x = 34; this.players[0].y = 34; this.give(this.players[0]); d.laps = (d.laps || 0) + 1; }
      if (!b.owner && hyp(b.vx, b.vy) < 0.3) this.give(this.players[0]);
    }
    if (d.time <= 0) { d.done = true; this.state = 'end'; SFX.whistle(3); this.flash(`SCORE: ${d.score}`, 99); setTimeout(() => this.cfg.onEnd && this.cfg.onEnd({ drill: d.mode, score: d.score }), 2200); }
  }

  // ---------- camera + drawing ----------
  // a shot on its way to a goal (also seen on a Wi-Fi guest and in the replay: worked out from how the ball moves) -> that goal's x, else null; held 1.2 s so a save stays in view
  shotWatch(dt) {
    const b = this.ball, lb = this._cb, vx = lb && dt > 0 ? (b.x - lb[0]) / dt : 0, vy = lb && dt > 0 ? (b.y - lb[1]) / dt : 0; this._cb = [b.x, b.y];
    let gx = b.shot ? this.goalX(b.shot.side) : null;
    if (gx === null && (this.cfg.ghost || this.state === 'replay') && !b.owner && Math.abs(vx) > 8 && Math.abs(vx) < 60) { const g = vx > 0 ? PW : 0, d = Math.abs(g - b.x), t = d / Math.abs(vx); if (d < 40 && t < 2.2 && Math.abs(b.y + vy * t - GY) < 12) gx = g; }
    if (this.state === 'pens' || this.state === 'kickoff' || this.state === 'setpiece' || this.state === 'break') gx = null;
    if (gx !== null) this._shotCam = { gx, until: this.t + 1.2 };
    const s = this._shotCam; if (!s) return null;
    if (this.t > s.until || this.state === 'kickoff' || this.state === 'setpiece' || (this.state === 'replay' && gx === null && this.stateT < 0.2)) { this._shotCam = null; return null; }
    return s.gx;
  }
  updateCamera(dt, replay) {
    const c = this.cam, b = this.ball; let fx = b.x, fy = b.y, dist = 23, hgt = 9.5, fz = 1.12;
    if (this.state === 'pens') { const tp = [83.5, GY, 3.4], tt = [PW, GY, 1.3]; c.pos = tp; c.tgt = tt; c.f = c.H * 1.35; return; }
    const shotGx = this.shotWatch(dt), framing = shotGx !== null && (this.state !== 'goal' || this.stateT < 0.9);
    const sp = this.state === 'setpiece' && this.sp;
    if (this.state === 'goal' && this.scorer && !framing) { fx = this.scorer.x; fy = this.scorer.y + 3.5; dist = 11; hgt = 4.2; fz = 1.25; if (this.overlay) { fy = (this.scorer.y + 1 - 3.4) / 0.9; dist = 9; hgt = 3.2; } }
    if (replay && !framing) { dist = 16; hgt = 6.5; fz = 1.15; }
    // broadcast cam: look a little ahead of a moving ball
    else if (this.state !== 'goal' && !framing && !(sp && sp.phase !== 'out')) { fx += clamp(b.vx || 0, -14, 14) * 0.35; fy += clamp(b.vy || 0, -10, 10) * 0.12; }
    if (this.overlay && this.state !== 'goal') fz *= 1.28; // 3D view: closer, players read better (FC Mobile style)
    if (this.state !== 'goal' && this.state !== 'replay' && (this.cfg.camera || S.camera) === 'close') fz *= 1.22; // Settings: closer camera (faces and numbers show)
    if (sp && sp.phase !== 'out') { const f = sp.x > PW / 2 ? -1 : 1; if (sp.type === 'corner') { fx = sp.x + f * 11; fy = sp.y * 0.4 + GY * 0.6; fz *= 0.85; } else if (sp.type === 'goalkick') { fx = sp.x + f * 12; fy = sp.y * 0.5 + GY * 0.5; fz *= 0.85; } else { fx = sp.x * 0.85 + PW / 2 * 0.15; fy = sp.y * 0.7 + GY * 0.3; } } // restart: the camera moves to the spot (corner: spot and box)
    let edge = this.state === 'goal' ? 5 : sp && sp.phase !== 'out' ? 8 : 16, tx, ty; // goal close-up: follow the scorer to the corner flag
    if (framing) {
      // shot camera (FIFA style): ball, keeper and the whole goal in one picture; a margin on the goal side keeps it clear of the HUD and buttons
      const gN = shotGx + (shotGx > 50 ? 2.5 : -2.5), lo = Math.min(b.x, gN) - (shotGx < 50 ? 9 : 4), hi = Math.max(b.x, gN) + (shotGx > 50 ? 9 : 4);
      fx = (lo + hi) / 2; dist = 23; hgt = 9.5; edge = -6;
      const D = hyp(dist, hgt), fNeed = (c.W / 2) * D / ((hi - lo) / 2);
      fz = clamp(Math.min(fz, fNeed / c.H), 0.55, 2);
      tx = clamp(fx, edge, PW - edge); ty = clamp((b.y + GY) / 2 + 2.5, 9, 58);
    } else { tx = clamp(fx, edge, PW - edge); ty = clamp(fy * 0.9 + 3.4, 9, 58); }
    const k = Math.min(1, dt * (framing ? 8 : replay ? 6 : 3.2));
    c.tgt[0] += (tx - c.tgt[0]) * k; c.tgt[1] += (ty - c.tgt[1]) * k; c.tgt[2] = 0;
    const want = [c.tgt[0], c.tgt[1] - dist, hgt]; if (replay && !framing) { want[0] = c.tgt[0] + (b.x > PW / 2 ? -9 : 9); }
    for (let i = 0; i < 3; i++) c.pos[i] += (want[i] - c.pos[i]) * k;
    c.f += (c.H * fz - c.f) * k; if (!(c.f > 100)) c.f = c.H * fz;
  }

  draw(ctx, W, H) {
    const c = this.cam; c.setup(W, H);
    if (this.overlay) return this.drawOverlay(ctx, W, H);
    drawStadium(ctx, c, this.t, this.excite, this.teams[0].kit.shirt, this.teams[1].kit.shirt);
    drawPitch(ctx, c, this.t); drawNearBoards(ctx, c, this.t);
    drawGoal(ctx, c, 0, 'back', this.t, this.ball); drawGoal(ctx, c, 1, 'back', this.t, this.ball);
    // cones and targets
    for (const k of this.cones) { const p = c.p(k.x, k.y); ctx.fillStyle = k.hit ? '#7dff6a' : '#ff7a00'; ctx.beginPath(); ctx.moveTo(p[0], p[1] - p[2] * 0.7); ctx.lineTo(p[0] - p[2] * 0.25, p[1]); ctx.lineTo(p[0] + p[2] * 0.25, p[1]); ctx.fill(); }
    if (this.drill && this.drill.mode === 'drill-shoot') for (const t of this.targets) { const p = c.p(PW, t.y, t.z); ctx.strokeStyle = '#ffd23d'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(p[0], p[1], p[2] * 0.8, 0, 7); ctx.stroke(); }
    // players + ball by depth (far first)
    const items = this.players.filter(p => !p.hidden).map(p => ({ y: p.y, f: () => {
      const lbl = (p.human && this.state !== 'goal') || (this.state === 'goal' && p === this.scorer) ? p.short : null;
      if (p.human && this.state !== 'goal' && this.state !== 'replay') drawMarker(ctx, c, p.x, p.y, p.side === 0 ? '#3dd6ff' : '#ff9d3d', this.t);
      drawPlayer(ctx, c, p, this.t, { label: lbl });
    } }));
    items.push({ y: this.ball.y - 0.3, f: () => drawBall(ctx, c, this.ball, this.t) });
    items.sort((a, b) => b.y - a.y); for (const it of items) it.f();
    this.drawPower(ctx, c);
    drawGoal(ctx, c, 0, 'front'); drawGoal(ctx, c, 1, 'front');
    if (this.state === 'pens') this.drawPensHud(ctx, W, H);
    this.fx.draw(ctx);
    this.drawHud(ctx, W, H);
  }
  // 3D mode: the world is drawn by view3d.js under this canvas; here only names, cones, power bar and the HUD
  drawOverlay(ctx, W, H) {
    const c = this.cam; ctx.clearRect(0, 0, W, H);
    for (const k of this.cones) { const p = c.p(k.x, k.y); ctx.fillStyle = k.hit ? '#7dff6a' : '#ff7a00'; ctx.beginPath(); ctx.moveTo(p[0], p[1] - p[2] * 0.7); ctx.lineTo(p[0] - p[2] * 0.25, p[1]); ctx.lineTo(p[0] + p[2] * 0.25, p[1]); ctx.fill(); }
    if (this.drill && this.drill.mode === 'drill-shoot') for (const t of this.targets) { const p = c.p(PW, t.y, t.z); ctx.strokeStyle = '#ffd23d'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(p[0], p[1], p[2] * 0.8, 0, 7); ctx.stroke(); }
    for (const p of this.players) {
      if (p.hidden) continue;
      const lbl = (p.human && this.state !== 'goal' && this.state !== 'replay') || (this.state === 'goal' && p === this.scorer) ? p.short : null; if (!lbl) continue;
      const q = c.p(p.x, p.y, 2.25 + (p.z || 0)); const fs = Math.max(13, Math.min(22, q[2] * 0.3)); ctx.font = `800 ${fs}px system-ui, Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(lbl).width + fs * 0.9; ctx.fillStyle = 'rgba(8,10,34,0.82)'; roundRect(ctx, q[0] - tw / 2, q[1] - fs * 0.62, tw, fs * 1.24, fs * 0.62); ctx.fill();
      ctx.strokeStyle = p.human ? (p.side === 0 ? '#3dd6ff' : '#ff9d3d') : 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillText(lbl, q[0], q[1] + 1);
    }
    this.drawPower(ctx, c);
    if (this.state === 'pens') this.drawPensHud(ctx, W, H);
    this.fx.draw(ctx);
    this.drawHud(ctx, W, H);
  }
  drawHud(ctx, W, H) {
    const T = this.teams; ctx.save(); ctx.textBaseline = 'middle';
    if (this.state !== 'drill' && !(this.state === 'end' && this.drill)) {
      // FC Mobile style scoreboard: crest | SHORT | score | SHORT | crest, clock under
      const x = 16, y = 12, h = 54, w = 372, bdg = (s, cx, cy, r) => { const B = T[s].badge || {}, col = T[s].kit.shirt; ctx.fillStyle = B.ring || '#fff'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill(); ctx.fillStyle = B.bg || col; ctx.beginPath(); ctx.arc(cx, cy, r - 3, 0, 7); ctx.fill(); ctx.fillStyle = B.fg || T[s].kit.alt || '#fff'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.42, 0, 7); ctx.fill(); };
      const bg = ctx.createLinearGradient(0, y, 0, y + h); bg.addColorStop(0, 'rgba(18,24,62,0.94)'); bg.addColorStop(1, 'rgba(6,9,30,0.94)'); ctx.fillStyle = bg; roundRect(ctx, x, y, w, h, 14); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 1.5; ctx.stroke();
      for (let s = 0; s < 2; s++) { const cx = s ? x + w - 66 : x + 30; bdg(s, s ? x + w - 28 : x + 28, y + h / 2, 19); ctx.fillStyle = '#fff'; ctx.font = '900 24px system-ui'; ctx.textAlign = s ? 'right' : 'left'; ctx.fillText(T[s].short, s ? x + w - 54 : x + 54, y + h / 2 + 1); }
      ctx.fillStyle = '#fff'; roundRect(ctx, x + w / 2 - 54 + 0, y + 7, 108, h - 14, 10); ctx.fill();
      ctx.fillStyle = '#0a1240'; ctx.textAlign = 'center'; ctx.font = '900 34px system-ui'; ctx.fillText(`${this.score[0]} - ${this.score[1]}`, x + w / 2, y + h / 2 + 2);
      ctx.fillStyle = 'rgba(8,10,30,0.88)'; roundRect(ctx, x + w / 2 - 42, y + h - 4, 84, 26, 9); ctx.fill();
      ctx.fillStyle = '#7dff6a'; ctx.font = '900 18px system-ui'; ctx.fillText(this.state === 'pens' ? 'PENS' : `${this.minute()}'`, x + w / 2, y + h + 10);
      // name of the player you control
      for (const hh of this.humans) { const cp = this.ctrl && this.ctrl[hh.side]; if (!cp || this.state === 'goal' || this.state === 'replay') continue; const yy = y + h + 22 + hh.side * 0; ctx.font = '800 17px system-ui'; const nm = `${cp.num != null ? '#' + cp.num + '  ' : ''}${(cp.name || cp.short || '').toUpperCase()}`; const tw = ctx.measureText(nm).width + 28; const px = hh.side === 0 ? x : x + w - tw; if (this.humans.length === 2 && hh.side === 1) { ctx.fillStyle = 'rgba(255,157,61,0.92)'; } else ctx.fillStyle = hh.side === 0 ? 'rgba(61,214,255,0.92)' : 'rgba(255,157,61,0.92)'; roundRect(ctx, px, yy + (hh.side ? 30 : 0), tw, 28, 14); ctx.fill(); ctx.fillStyle = '#06103a'; ctx.textAlign = 'left'; ctx.fillText(nm, px + 14, yy + (hh.side ? 30 : 0) + 15); }
      // minimap (radar)
      const mw = 232, mh = 150, mx = W / 2 - mw / 2, my = H - mh - 10; ctx.globalAlpha = 0.92; const mg = ctx.createLinearGradient(0, my, 0, my + mh); mg.addColorStop(0, '#2fa14a'); mg.addColorStop(1, '#1d7a38'); ctx.fillStyle = 'rgba(5,8,26,0.8)'; roundRect(ctx, mx - 6, my - 6, mw + 12, mh + 12, 14); ctx.fill(); ctx.fillStyle = mg; roundRect(ctx, mx, my, mw, mh, 8); ctx.fill();
      for (let i = 0; i < 8; i += 2) { ctx.fillStyle = 'rgba(0,0,0,0.07)'; ctx.fillRect(mx + 5 + (mw - 10) / 8 * i, my + 5, (mw - 10) / 8, mh - 10); }
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.6; ctx.strokeRect(mx + 5, my + 5, mw - 10, mh - 10); ctx.beginPath(); ctx.moveTo(mx + mw / 2, my + 5); ctx.lineTo(mx + mw / 2, my + mh - 5); ctx.stroke(); ctx.beginPath(); ctx.arc(mx + mw / 2, my + mh / 2, 17, 0, 7); ctx.stroke();
      for (const sd of [0, 1]) { const bx = sd ? mx + mw - 5 - 28 : mx + 5; ctx.strokeRect(bx, my + mh / 2 - 34, 28, 68); ctx.strokeRect(sd ? mx + mw - 5 - 11 : mx + 5, my + mh / 2 - 16, 11, 32); }
      const M = (x, y) => [mx + 5 + x / PW * (mw - 10), my + mh - 5 - y / PH * (mh - 10)];
      for (const p of this.players) { if (p.hidden) continue; const [a, b] = M(p.x, p.y); ctx.fillStyle = T[p.side].kit.shirt; ctx.beginPath(); ctx.arc(a, b, p.human ? 5.5 : 4.2, 0, 7); ctx.fill(); ctx.strokeStyle = p.human ? '#ffd23d' : 'rgba(255,255,255,0.9)'; ctx.lineWidth = p.human ? 2.4 : 1.4; ctx.stroke(); }
      const [ba, bb] = M(this.ball.x, this.ball.y); ctx.fillStyle = '#2f6bff'; ctx.beginPath(); ctx.arc(ba, bb, 4.6, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1;
    } else if (this.drill) {
      ctx.fillStyle = 'rgba(8,10,30,0.85)'; roundRect(ctx, 16, 14, 260, 40, 8); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = '900 20px system-ui'; ctx.textAlign = 'left';
      ctx.fillText(`SCORE ${this.drill.score}   ⏱ ${Math.max(0, Math.ceil(this.drill.time))}`, 28, 34);
    }
    if (this.state === 'replay') { ctx.fillStyle = 'rgba(200,0,40,0.9)'; roundRect(ctx, W - 170, 16, 150, 36, 6); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = '900 italic 20px system-ui'; ctx.textAlign = 'center'; ctx.fillText('▶ REPLAY', W - 95, 34); ctx.font = '700 13px system-ui'; ctx.fillText('tap to skip', W - 95, 64); }
    if (this.state === 'goal') this.banner(ctx, W, H, 'GOAL!', this.scorer.name.toUpperCase(), this.teams[this.celeb.side].kit.shirt);
    if (this.state === 'kickoff' && this.stateT < 1.4) this.banner(ctx, W, H, 'KICK OFF', `${T[0].name}  v  ${T[1].name}`, '#1a2a6a', 0.7);
    if (this.msg) { const a = Math.min(1, this.msg.t * 3); ctx.globalAlpha = a; ctx.font = '900 italic 40px system-ui'; ctx.textAlign = 'center'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(this.msg.s, W / 2, H * 0.24); ctx.fillStyle = '#fff'; ctx.fillText(this.msg.s, W / 2, H * 0.24); ctx.globalAlpha = 1; }
    this.drawHint(ctx, W, H);
    // pause button
    if (this.state !== 'end') { ctx.fillStyle = 'rgba(8,10,30,0.7)'; ctx.beginPath(); ctx.arc(W - 36, this.state === 'replay' ? 100 : 36, 22, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; const py = this.state === 'replay' ? 100 : 36; ctx.fillRect(W - 43, py - 9, 5, 18); ctx.fillRect(W - 34, py - 9, 5, 18); }
    ctx.restore();
  }
  // power bar under the player who is holding SHOOT / PASS / THROUGH (reads the pad's hold time, so it also works for a Wi-Fi guest)
  drawPower(ctx, c) {
    if (this.state !== 'play' && this.state !== 'drill') return;
    for (const h of this.humans) {
      const pad = h.pad; if (!pad || !pad.isHeld) continue;
      const k = ['a', 'b', 'c'].find(k => pad.isHeld(k)); if (!k || h.attack === false) continue;
      const me = this.players.find(p => p.human && p.side === h.side && !p.hidden); if (!me || this.ball.owner !== me) continue;
      const pw = hold01(pad.holdT[k]), pt = c.p(me.x, me.y, 0), w = Math.max(54, Math.min(96, pt[2] * 2.4)), x = pt[0] - w / 2, y = pt[1] + Math.max(10, pt[2] * 0.32), hh = Math.max(9, w * 0.14);
      const col = pw > 0.9 ? (Math.floor(this.t * 12) % 2 ? '#fff35c' : '#ff9d2e') : pw > 0.5 ? '#ffd23d' : '#5bf06a';
      ctx.save(); ctx.fillStyle = 'rgba(6,10,30,0.82)'; roundRect(ctx, x - 3, y - 3, w + 6, hh + 6, hh / 2 + 3); ctx.fill();
      ctx.fillStyle = col; if (pw > 0.02) { roundRect(ctx, x, y, Math.max(hh, w * pw), hh, hh / 2); ctx.fill(); }
      ctx.font = '900 italic 13px system-ui'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; const lb = k === 'a' ? 'SHOOT' : k === 'b' ? 'PASS' : 'THROUGH'; ctx.strokeText(lb, pt[0], y + hh + 14); ctx.fillStyle = '#fff'; ctx.fillText(lb, pt[0], y + hh + 14); ctx.restore();
    }
  }
  // short tips for the first 3 matches, one at a time, each once per match
  drawHint(ctx, W, H) {
    if (!this.hintsOn || this.state !== 'play') return;
    const hd = this.cfg.ghost ? this.humans[1] : this.humans[0]; if (!hd) return;
    const me = this.players.find(p => p.human && p.side === hd.side), b = this.ball; if (!me) return;
    const f = me.side ? -1 : 1;
    if (!this.hint || this.t - this.hint.t0 > 5) {
      this.hint = null; let k = null;
      if (b.owner === me) { const dg = hyp(this.goalX(me.side) - me.x, GY - me.y); this.own0 = this.own0 || this.t; if (dg < 28 && !this.hintDone.shoot) k = 'shoot'; else if (this.t - this.own0 > 1.5 && !this.hintDone.pass) k = 'pass'; }
      else { this.own0 = 0; if (b.owner && b.owner.side !== me.side && hyp(b.owner.x - me.x, b.owner.y - me.y) < 5 && !this.hintDone.tackle) k = 'tackle'; }
      if (k) { this.hint = { k, t0: this.t }; this.hintDone[k] = true; }
    }
    if (!this.hint) return;
    const txt = { shoot: 'Hold SHOOT for a harder shot!', pass: 'Tap PASS to pass. Hold it for a longer pass!', tackle: 'Tap TACKLE to win the ball!' }[this.hint.k], a = Math.min(1, (5 - (this.t - this.hint.t0)) * 2, (this.t - this.hint.t0) * 4);
    ctx.save(); ctx.globalAlpha = Math.max(0, a); ctx.font = '900 22px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = Math.min(W - 40, ctx.measureText(txt).width + 44), cx = W / 2 + 60;
    ctx.fillStyle = 'rgba(255,210,61,0.96)'; roundRect(ctx, cx - w / 2, 92, w, 42, 21); ctx.fill(); ctx.fillStyle = '#10163a'; ctx.fillText(txt, cx, 114); ctx.restore();
  }
  banner(ctx, W, H, big, small, col, alpha = 1) {
    const st = this.stateT, k = Math.min(1, st * 4); ctx.save(); ctx.globalAlpha = alpha;
    // slim banner high on the screen so it never covers the scorer
    const cx = W * 0.62, hw = W * 0.34, y = 118; ctx.globalAlpha = 0.92 * alpha;
    const g = ctx.createLinearGradient(0, y - 46, 0, y + 40); g.addColorStop(0, col); g.addColorStop(1, 'rgba(8,10,30,0.92)'); ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(cx - hw * k, y - 46); ctx.lineTo(cx + hw * k + 26, y - 46); ctx.lineTo(cx + hw * k, y + 40); ctx.lineTo(cx - hw * k - 26, y + 40); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.globalAlpha = alpha; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = `900 italic ${Math.round(56 + Math.sin(this.t * 8) * 3)}px system-ui`; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.strokeText(big, cx, y + 2); ctx.fillText(big, cx, y + 2);
    ctx.font = '800 20px system-ui'; ctx.fillText(small, cx, y + 30); ctx.restore();
  }
  drawPensHud(ctx, W, H) {
    const P = this.pens, c = this.cam; if (!P) return;
    if (P.phase === 'aim' && this.pad(P.sh.side)) { const p = c.p(PW, P.aim.y, P.aim.z); ctx.strokeStyle = '#ffd23d'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(p[0], p[1], 16, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(p[0] - 22, p[1]); ctx.lineTo(p[0] + 22, p[1]); ctx.moveTo(p[0], p[1] - 22); ctx.lineTo(p[0], p[1] + 22); ctx.stroke(); }
    ctx.save(); ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '800 18px system-ui';
    const who = this.pad(P.sh.side) ? 'Move the stick to aim, hold SHOOT and let go' : this.pad(P.k.side) ? 'Hold the stick left or right to dive!' : '';
    if (P.phase === 'aim') ctx.fillText(who, W / 2, 80);
    for (let s = 0; s < 2; s++) { const y = 110 + s * 30; ctx.textAlign = 'right'; ctx.fillText(this.teams[s].short, W / 2 - 80, y);
      for (let i = 0; i < Math.max(5, P.kicks[s].length); i++) { const k = P.kicks[s][i]; ctx.fillStyle = k === undefined ? 'rgba(255,255,255,0.3)' : k ? '#3dff6a' : '#ff3d3d'; ctx.beginPath(); ctx.arc(W / 2 - 60 + i * 26, y, 9, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#fff'; }
    ctx.restore();
  }
  flash(s, t) { this.msg = { s, t }; }
  // which side's controls show attack buttons
  attacking(side) { const h = this.humans.find(h => h.side === side); if (this.state === 'pens' || this.state === 'drill') return true; return h ? h.attack !== false : true; }
}
