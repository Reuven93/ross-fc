// Start-up, game loop, touch routing and screen size.
import { Match, setSfxTap } from './match.js';
import { Pad, bindTouches } from './input.js';
import { initUI, hideUI, home, pauseMenu, dreamXI } from './ui.js';
import { club, bestXI, makeTeam, pickKits } from './data.js';
import { S } from './store.js';
import { Net, RemotePad, packTeam, unpackTeam, makeGhost } from './netplay.js';
import * as SFX from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, match = null, pads = [], last = 0, onEnd = null, net = null;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize); resize();
SFX.settings.sound = S.sound; SFX.settings.voice = S.voice;

function start(opts, done) {
  SFX.unlockAudio(); hideUI(); stopNet(); note(''); onEnd = done;
  let cfg;
  if (opts.drill) {
    const fav = club(S.favClub); const xi = dreamXI(); const opp = club(fav.id === 'MCI' ? 'LIV' : 'MCI');
    const [k1, k2] = pickKits(fav, opp);
    cfg = { home: makeTeam(fav, xi, k1, 'Dream Team'), away: makeTeam(opp, bestXI(opp.players), k2), mode: opts.drill };
    pads = [new Pad({ x0: 0, x1: 1 })];
    cfg.humans = [{ side: 0, pad: pads[0] }];
  } else {
    cfg = { home: opts.home, away: opts.away, mode: opts.mode, knockout: opts.knockout };
    pads = opts.humans === 2 ? [new Pad({ x0: 0, x1: 0.5 }), new Pad({ x0: 0.5, x1: 1 })] : [new Pad({ x0: 0, x1: 1 })];
    cfg.humans = pads.map((pad, i) => ({ side: i, pad }));
  }
  Object.assign(cfg, { difficulty: S.difficulty, halfLen: S.halfLen, celeb: S.celeb, voice: S.voice,
    onEnd: (res) => { const m = match; match = null; pads = []; if (m) SFX.crowd(0); onEnd && onEnd(res); } });
  match = new Match(cfg);
  last = performance.now();
}

function quit() {
  if (net) { const l = net.link; net.sendQuit(); stopNet(); setTimeout(() => { try { l.close(); } catch (e) { /* already closed */ } }, 500); }
  match = null; pads = []; SFX.crowd(0);
}

// ---------- network play (host runs the match, guest draws snapshots; see netplay.js) ----------
function note(text) {
  let n = document.getElementById('netnote');
  if (!n) { n = document.createElement('div'); n.id = 'netnote'; n.style.cssText = 'position:fixed;left:0;right:0;top:40%;text-align:center;font:900 italic 34px system-ui;color:#fff;text-shadow:0 2px 8px #000;z-index:50;pointer-events:none'; document.body.appendChild(n); }
  n.textContent = text; n.style.display = text ? 'block' : 'none';
}
function stopNet() { if (net) { net.destroy(); net = null; } setSfxTap(null); }
// opponent left or the link dropped: say so and go home
function netGone(text) { stopNet(); match = null; pads = []; SFX.crowd(0); hideUI(); note(text); setTimeout(() => { note(''); home(); }, 2200); }

// link: Link from net.js. opts: {home, away, mode?:'match'|'pens', knockout?} (the guest may pass {}: it gets the teams from the host). done(result) gets the host's result on both iPads.
export function startNet(link, opts, done) {
  SFX.unlockAudio(); hideUI(); stopNet(); match = null; pads = []; opts = opts || {};
  const finish = (res) => { stopNet(); match = null; pads = []; SFX.crowd(0); note(''); done && done(res); };
  net = new Net(link, {
    onLost: netGone, onQuit: () => netGone('Opponent left the match'), onPause: (v) => setPaused(v, true), onEnd: finish,
    onStart: (m) => { // guest: build the ghost from the host's ids
      try {
        const pad = new Pad({ x0: 0, x1: 1 }); pads = [pad];
        match = makeGhost({ home: unpackTeam(m.home), away: unpackTeam(m.away), mode: m.mode, knockout: m.knockout, halfLen: m.halfLen, difficulty: m.difficulty, onSkip: () => net && net.sendSkip() }, pad);
        net.attachGuest(match, pad); note(''); last = performance.now();
      } catch (e) { console.error(e); net.sendQuit(); netGone('Different game version'); }
    },
  });
  if (!link.isHost) return note('Waiting for the host...');
  const mode = opts.mode === 'pens' ? 'pens' : 'match', halfLen = S.halfLen, difficulty = S.difficulty;
  note('Waiting for the other iPad...');
  net.hooks.onReady = () => {
    note('');
    const local = new Pad({ x0: 0, x1: 1 }), remote = new RemotePad(); pads = [local];
    match = new Match({ home: opts.home, away: opts.away, mode, knockout: !!opts.knockout, difficulty, halfLen, celeb: S.celeb, voice: S.voice,
      humans: [{ side: 0, pad: local }, { side: 1, pad: remote }],
      onEnd: (res) => { if (net) net.sendEnd(res); finish(res); } });
    net.attachHost(match, remote); last = performance.now();
  };
  net.hostStart({ t: 'start', v: 1, home: packTeam(opts.home), away: packTeam(opts.away), halfLen, difficulty, mode, knockout: !!opts.knockout });
}

bindTouches(canvas, () => pads, (x, y) => {
  if (!match) return;
  if (match.state === 'replay' || match.state === 'setpiece') { if (Math.hypot(x - (W - 36), y - 100) < 34 || Math.hypot(x - (W - 36), y - 36) < 34) return pause(); return match.skipReplay(); }
  if (Math.hypot(x - (W - 36), y - 36) < 34) pause();
});
// keyboard: P / Escape pauses (for testing on a computer)
window.addEventListener('keydown', (e) => { if (match && (e.key === 'p' || e.key === 'Escape')) pause(); });
function pause() { setPaused(true, false); }
// remote = the other iPad asked for it (it already shows its own menu / sent its own message)
function setPaused(v, remote) {
  if (!match) return;
  if (v) {
    if (match.paused || match.state === 'end') return;
    match.paused = true; for (const p of pads) p.clear(); if (net && net.remote) net.remote.clear(); SFX.crowd(0);
    if (net && !remote) net.sendPause(true);
    pauseMenu(() => setPaused(false, false), quit);
  } else {
    if (!match.paused) return;
    match.paused = false; last = performance.now();
    if (remote) hideUI(); else if (net) net.sendPause(false);
  }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

function frame(now) {
  requestAnimationFrame(frame);
  const use3d = !!(match && view3d && S.gfx !== '2d');
  if (view3d) view3d.show(use3d);
  if (!match) { ctx.clearRect(0, 0, W, H); return; }
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  // fixed small steps keep the ball physics steady
  while (dt > 0) { const s = Math.min(dt, 1 / 60); match.update(s); dt -= s; if (!match) return; }
  match.overlay = use3d; // 3D: the 2D canvas only draws the HUD, names and power bar on top
  if (use3d) { match.cam.setup(W, H); try { view3d.render(match, W, H, now); } catch (e) { console.error(e); view3d.show(false); view3d = null; match.overlay = false; } }
  match.draw(ctx, W, H);
  const showPads = ['play', 'setpiece', 'kickoff', 'pens', 'drill'].includes(match.state) && !match.paused;
  if (showPads) match.humans.forEach(h => h.pad.draw(ctx, match.attacking(h.side), W, H));
  if (net) net.tick(now);
}
requestAnimationFrame(frame);
// 3D stadium (three.js, in the repo). Loaded in the background; until it is ready, or if it fails, the 2D view draws the match.
let view3d = null;
function load3d() {
  if (view3d || load3d.busy || S.gfx === '2d') return; load3d.busy = true;
  import('./view3d.js').then(m => m.createView3D()).then(v => { view3d = v; canvas.parentNode.insertBefore(v.canvas, canvas); v.show(false); })
    .catch(e => console.error('3D view off:', e)).finally(() => { load3d.busy = false; });
}
load3d(); setInterval(load3d, 3000); // also picks it up when 3D is turned on again in Settings

initUI({ start, home, startNet });
window.__rossOK = true; try { sessionStorage.removeItem('rfcHeal'); } catch (e) { /* private mode */ }
// offline support
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
// read-only peek for tests (CDP): window.__rossfc.match / .net
Object.defineProperty(window, '__rossfc', { value: { get match() { return match; }, get net() { return net; }, get view3d() { return view3d; } } });
