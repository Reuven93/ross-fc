// Start-up, game loop, touch routing and screen size.
import { Match } from './match.js';
import { Pad, bindTouches } from './input.js';
import { initUI, hideUI, home, pauseMenu, dreamXI } from './ui.js';
import { club, bestXI, makeTeam, pickKits } from './data.js';
import { S } from './store.js';
import * as SFX from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, match = null, pads = [], last = 0, onEnd = null;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize); resize();
SFX.settings.sound = S.sound; SFX.settings.voice = S.voice;

function start(opts, done) {
  SFX.unlockAudio(); hideUI(); onEnd = done;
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

function quit() { match = null; pads = []; SFX.crowd(0); }

bindTouches(canvas, () => pads, (x, y) => {
  if (!match) return;
  if (match.state === 'replay') { if (Math.hypot(x - (W - 36), y - 100) < 34) return pause(); return match.skipReplay(); }
  if (Math.hypot(x - (W - 36), y - 36) < 34) pause();
});
// keyboard: P / Escape pauses (for testing on a computer)
window.addEventListener('keydown', (e) => { if (match && (e.key === 'p' || e.key === 'Escape')) pause(); });
function pause() { if (!match || match.paused || match.state === 'end') return; match.paused = true; for (const p of pads) p.clear(); SFX.crowd(0); pauseMenu(() => { match.paused = false; last = performance.now(); }, quit); }
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

function frame(now) {
  requestAnimationFrame(frame);
  if (!match) { ctx.clearRect(0, 0, W, H); return; }
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  // fixed small steps keep the ball physics steady
  while (dt > 0) { const s = Math.min(dt, 1 / 60); match.update(s); dt -= s; if (!match) return; }
  match.draw(ctx, W, H);
  const showPads = ['play', 'setpiece', 'kickoff', 'pens', 'drill'].includes(match.state) && !match.paused;
  if (showPads) match.humans.forEach(h => h.pad.draw(ctx, match.attacking(h.side), W, H));
}
requestAnimationFrame(frame);

initUI({ start, home });
// offline support
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
