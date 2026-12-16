// Camera, pitch, stadium, player puppets, ball and effects. World units are metres.
// Pitch: x 0..105 (left goal to right goal), y 0..68 (near touchline to far touchline), z up.
// Everything is drawn in code (no images). Static art is cached in small offscreen canvases.
export const PW = 105, PH = 68;
const GY = PH / 2, TAU = Math.PI * 2;
const clampv = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, k) => a + (b - a) * k;

export class Camera {
  constructor() { this.pos = [52, -30, 17]; this.tgt = [52, 30, 0]; this.f = 900; this.W = 1; this.H = 1; this.shake = 0; this.tilt = 0.3; this.sinP = 0.3; }
  setup(W, H) {
    this.W = W; this.H = H;
    const [cx, cy, cz] = this.pos, [tx, ty, tz] = this.tgt;
    let fx = tx - cx, fy = ty - cy, fz = tz - cz; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
    // right = fwd x up(0,0,1)
    let rx = fy, ry = -fx, rz = 0; const rl = Math.hypot(rx, ry) || 1; rx /= rl; ry /= rl;
    // up = right x fwd
    const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    this.F = [fx, fy, fz]; this.R = [rx, ry, rz]; this.U = [ux, uy, uz];
    const hl = Math.hypot(fx, fy) || 1; this.tilt = Math.abs(fz) / hl; this.sinP = clampv(-fz, 0.04, 0.9); // how much depth shows as height on screen
    this.ox = (Math.random() - 0.5) * this.shake; this.oy = (Math.random() - 0.5) * this.shake;
  }
  // returns [sx, sy, scale(px per metre), depth]
  p(x, y, z = 0) {
    const dx = x - this.pos[0], dy = y - this.pos[1], dz = z - this.pos[2];
    let zc = dx * this.F[0] + dy * this.F[1] + dz * this.F[2]; if (zc < 0.5) zc = 0.5;
    const xc = dx * this.R[0] + dy * this.R[1] + dz * this.R[2];
    const yc = dx * this.U[0] + dy * this.U[1] + dz * this.U[2];
    const s = this.f / zc;
    return [this.W / 2 + xc * s + this.ox, this.H / 2 - yc * s + this.oy, s, zc];
  }
  // camera-space depth of a world point (no clamping)
  depth(x, y, z = 0) { return (x - this.pos[0]) * this.F[0] + (y - this.pos[1]) * this.F[1] + (z - this.pos[2]) * this.F[2]; }
}

// ---------- colour helpers ----------
const _pc = new Map();
function parseCol(c) {
  let r = _pc.get(c); if (r) return r;
  if (c[0] === '#') { let h = c.slice(1); if (h.length === 3) h = h.split('').map(ch => ch + ch).join(''); const n = parseInt(h, 16); r = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  else { const m = c.match(/[\d.]+/g) || [128, 128, 128]; r = [+m[0], +m[1], +m[2]]; }
  _pc.set(c, r); return r;
}
const _sc = new Map();
export function shade(hex, amt) {
  const key = hex + '|' + amt; let v = _sc.get(key); if (v) return v;
  let [r, g, b] = parseCol(hex);
  if (amt < 0) { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; } else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  v = `rgb(${r | 0},${g | 0},${b | 0})`; if (_sc.size > 3000) _sc.clear(); _sc.set(key, v); return v;
}
const SKIN = ['#f3d2b8', '#e0b08a', '#c68d62', '#8d5a3b', '#5b3a26'];
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// polygon path with near-plane clipping (so big ground quads never explode when the camera is close)
function polyPath(ctx, cam, pts) {
  const NEAR = 1.2, out = []; const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], da = cam.depth(a[0], a[1], a[2] || 0) - NEAR, db = cam.depth(b[0], b[1], b[2] || 0) - NEAR;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const k = da / (da - db); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * k]); }
  }
  if (out.length < 3) return false;
  ctx.beginPath(); for (let i = 0; i < out.length; i++) { const q = out[i], s = cam.p(q[0], q[1], q[2] || 0); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }
  ctx.closePath(); return true;
}
function quad(ctx, cam, pts) { return polyPath(ctx, cam, pts); }

// ---------- glow sprite ----------
let glowSpr = null;
function glow() {
  if (glowSpr) return glowSpr; const c = mk(128, 128), g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.15, 'rgba(255,250,220,0.65)'); gr.addColorStop(0.5, 'rgba(255,245,200,0.16)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return glowSpr = c;
}
function drawGlow(ctx, x, y, r, a) { ctx.globalAlpha = a; ctx.drawImage(glow(), x - r, y - r, r * 2, r * 2); }

// ---------- crowd tiles (pre-rendered, team colours, 3 animation frames) ----------
const TL = 16, TW = 384, TH = 40; // tile: 16 m long (24 px/m), 40 px (1.67 m) tall
let crowdKey = '', crowdSets = null;
function makeCrowd(homeCol, awayCol) {
  const key = homeCol + '|' + awayCol; if (key === crowdKey) return crowdSets;
  const hc = homeCol, ac = awayCol, neutral = ['#e8e8f0', '#6b7cff', '#ffcf3d', '#333a55', '#ff5a7a', '#3dd6a0', '#c9ccd8'];
  const mixes = [[0.55, 0.2], [0.2, 0.55], [0.36, 0.36]];
  crowdSets = mixes.map((mix, mi) => [0, 1, 2, 3].map(v => {
    const rnd = mulberry(mi * 977 + v * 131 + 7), fans = [];
    for (let x = 4; x < TW; x += 12.5) {
      const r = rnd(); const col = r < mix[0] ? hc : r < mix[0] + mix[1] ? ac : neutral[(rnd() * neutral.length) | 0];
      fans.push({ x: x + (rnd() - 0.5) * 3, col, skin: SKIN[(rnd() * 5) | 0], hair: ['#1a1109', '#3b2314', '#6b4a2a', '#d8b25a', '#111', '#8a3a1a'][(rnd() * 6) | 0], arms: rnd() < 0.35, scarf: rnd() < 0.08, empty: rnd() < 0.1, ph: rnd() * 3 | 0, hy: 8 + rnd() * 3 });
    }
    return [0, 1, 2].map(f => {
      const c = mk(TW, TH), g = c.getContext('2d');
      const bg = g.createLinearGradient(0, 0, 0, TH); bg.addColorStop(0, '#222a5e'); bg.addColorStop(1, '#0d1130'); g.fillStyle = bg; g.fillRect(0, 0, TW, TH);
      for (const fan of fans) {
        const bob = Math.round(Math.sin((f + fan.ph) * 2.1) * 1.5), arm = fan.arms && ((f + fan.ph) % 3 !== 0);
        if (fan.empty) { g.fillStyle = '#2d3a8f'; g.fillRect(fan.x - 5, 14, 10, 24); continue; }
        const hy = fan.hy + bob;
        g.fillStyle = shade(fan.col, -0.25); g.beginPath(); g.moveTo(fan.x - 7, TH); g.lineTo(fan.x - 6.5, hy + 8); g.quadraticCurveTo(fan.x, hy + 4, fan.x + 6.5, hy + 8); g.lineTo(fan.x + 7, TH); g.fill();
        g.fillStyle = fan.col; g.beginPath(); g.moveTo(fan.x - 6.5, TH); g.lineTo(fan.x - 6, hy + 8.5); g.quadraticCurveTo(fan.x - 1, hy + 5, fan.x + 2, hy + 8); g.lineTo(fan.x + 2, TH); g.fill();
        if (arm) { g.strokeStyle = fan.col; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(fan.x - 6, hy + 10); g.lineTo(fan.x - 9, hy - 3); g.moveTo(fan.x + 6, hy + 10); g.lineTo(fan.x + 9, hy - 3); g.stroke(); g.fillStyle = fan.skin; g.beginPath(); g.arc(fan.x - 9, hy - 4, 2, 0, TAU); g.arc(fan.x + 9, hy - 4, 2, 0, TAU); g.fill(); }
        if (fan.scarf) { g.fillStyle = '#fff'; g.fillRect(fan.x - 11, hy - 6, 22, 3); g.fillStyle = fan.col; g.fillRect(fan.x - 7, hy - 6, 4, 3); g.fillRect(fan.x + 1, hy - 6, 4, 3); }
        g.fillStyle = fan.skin; g.beginPath(); g.arc(fan.x, hy, 4.6, 0, TAU); g.fill();
        g.fillStyle = fan.hair; g.beginPath(); g.arc(fan.x, hy - 0.8, 4.7, Math.PI * 1.0, Math.PI * 2.0); g.fill();
      }
      const sh = g.createLinearGradient(0, TH - 10, 0, TH); sh.addColorStop(0, 'rgba(0,0,10,0)'); sh.addColorStop(1, 'rgba(0,0,10,0.55)'); g.fillStyle = sh; g.fillRect(0, TH - 10, TW, 10);
      g.fillStyle = 'rgba(120,130,200,0.35)'; g.fillRect(0, TH - 2, TW, 1.5);
      return c;
    });
  }));
  crowdKey = key; return crowdSets;
}

// one bank of seats. o=[x,y] start on the ground line, u=unit along the stand, n=unit away from the pitch
function drawStand(ctx, cam, st, t, excite, sets) {
  const { o, u, n, len, d0, rows, rowD, rowH, z0, mix } = st;
  const fh = TH / 24; const P = (s, r, z) => cam.p(o[0] + u[0] * s + n[0] * (d0 + r * rowD), o[1] + u[1] * s + n[1] * (d0 + r * rowD), z);
  const H = cam.H, W = cam.W;
  // front wall
  const wall = [[0, d0, 0], [len, d0, 0], [len, d0, z0], [0, d0, z0]].map(q => [o[0] + u[0] * q[0] + n[0] * q[1], o[1] + u[1] * q[0] + n[1] * q[1], q[2]]);
  if (quad(ctx, cam, wall)) { ctx.fillStyle = '#1b2036'; ctx.fill(); }
  const nt = Math.ceil(len / TL);
  for (let r = rows - 1; r >= 0; r--) {
    const z = z0 + r * rowH; const jump = excite > 0 ? Math.abs(Math.sin(t * 9 + r * 1.7)) * 0.28 * Math.min(1, excite) : 0;
    const frame = excite > 0.2 ? ((t * 7 + r) | 0) % 3 : ((t * 1.6 + r * 0.9) | 0) % 3;
    const sway = Math.sin(t * 0.8 + r * 0.7) * 0.12;
    // cull rows off screen
    const a = P(len / 2, r, z + fh), b = P(len / 2, r, z);
    if (a[3] < 2 || (b[1] < -60) || (a[1] > H + 60)) continue;
    for (let k = 0; k < nt; k++) {
      const s0 = k * TL + sway, s1 = s0 + TL;
      const p0 = P(s0, r, z + fh + jump), p1 = P(s1, r, z + fh + jump), p2 = P(s0, r, z + jump);
      if (p0[3] < 2 || p1[3] < 2) continue;
      if (Math.max(p0[0], p1[0]) < -4 || Math.min(p0[0], p1[0]) > W + 4) continue;
      const tile = sets[mix][(k * 3 + r) & 3][frame];
      ctx.save(); ctx.transform((p1[0] - p0[0]) / TW, (p1[1] - p0[1]) / TW, (p2[0] - p0[0]) / TH, (p2[1] - p0[1]) / TH, p0[0], p0[1]); ctx.drawImage(tile, 0, 0); ctx.restore();
    }
  }
  // depth shading over the whole bank (darker higher up)
  const top = P(len / 2, rows, z0 + rows * rowH + fh), bot = P(len / 2, 0, z0);
  const poly = [[0, 0, z0], [len, 0, z0], [len, rows, z0 + rows * rowH + fh], [0, rows, z0 + rows * rowH + fh]].map(q => [o[0] + u[0] * q[0] + n[0] * (d0 + q[1] * rowD), o[1] + u[1] * q[0] + n[1] * (d0 + q[1] * rowD), q[2]]);
  if (quad(ctx, cam, poly)) { const g = ctx.createLinearGradient(0, bot[1], 0, top[1]); g.addColorStop(0, 'rgba(0,0,20,0)'); g.addColorStop(1, 'rgba(0,0,20,0.5)'); ctx.fillStyle = g; ctx.fill(); }
  // roof (top face is lit, front lip is a bright band, soft shadow under it)
  const ry = d0 + rows * rowD + 0.4, rz = z0 + rows * rowH + 0.55;
  const W3 = (s, dd, z) => [o[0] + u[0] * s + n[0] * dd, o[1] + u[1] * s + n[1] * dd, z];
  if (quad(ctx, cam, [W3(-4, ry - 0.2, rz - 1.2), W3(len + 4, ry - 0.2, rz - 1.2), W3(len + 4, ry - 0.2, rz + 0.1), W3(-4, ry - 0.2, rz + 0.1)])) { ctx.fillStyle = '#d5dcee'; ctx.fill(); }
  if (quad(ctx, cam, [W3(-4, ry - 0.2, rz + 0.1), W3(len + 4, ry - 0.2, rz + 0.1), W3(len + 4, ry + 9, rz + 2.6), W3(-4, ry + 9, rz + 2.6)])) { ctx.fillStyle = '#7c87a6'; ctx.fill(); }
  const sh = P(len / 2, rows - 0.2, rz - 1.2), sh2 = P(len / 2, rows - 3.5, rz - 3.6);
  if (quad(ctx, cam, [W3(-4, ry - 0.3, rz - 1.2), W3(len + 4, ry - 0.3, rz - 1.2), W3(len + 4, ry - 3.4, rz - 4.4), W3(-4, ry - 3.4, rz - 4.4)])) { const g = ctx.createLinearGradient(0, sh[1], 0, sh2[1] + 1); g.addColorStop(0, 'rgba(2,4,18,0.8)'); g.addColorStop(1, 'rgba(2,4,18,0)'); ctx.fillStyle = g; ctx.fill(); }
  // floodlights along the lip
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let s = 6; s < len; s += 12) { const q = P(s, rows + 0.15, rz - 0.55); if (q[3] < 3 || q[0] < -80 || q[0] > W + 80 || q[1] < -80 || q[1] > H + 80) continue; drawGlow(ctx, q[0], q[1], Math.max(18, q[2] * 2.2), 0.55); }
  ctx.restore(); ctx.globalAlpha = 1;
}

// ---------- LED advertising boards ----------
const ADS = [
  ['ROSS FC', '#0a2a9a', '#2f7bff', '#ffd23d'], ['SUNRISE', '#ff6a00', '#ffc83d', '#ffffff'], ['UNICORN', '#a21cff', '#ff6ad5', '#ffffff'], ['FC 27', '#0b6b3a', '#2ee07a', '#ffffff'],
  ['SUPER STRIKE', '#b0102a', '#ff4d5e', '#ffffff'], ['GOAL RUSH', '#0a5d8a', '#3dd6ff', '#fff6a0'], ['KICK IT!', '#f2c200', '#ffec7a', '#10204f'], ['PLAY ON', '#2a2f4a', '#5a6aa8', '#7fe8ff']];
const AD_W = 12, AD_PX = 40, AD_H = 44, AD_PIECE = 6, AD_LEN = AD_W * ADS.length;
let adStrip = null;
function adCanvas() {
  if (adStrip) return adStrip; const c = mk(AD_W * AD_PX * ADS.length, AD_H), g = c.getContext('2d');
  ADS.forEach((a, i) => {
    const x = i * AD_W * AD_PX, w = AD_W * AD_PX; const gr = g.createLinearGradient(0, 0, 0, AD_H); gr.addColorStop(0, a[2]); gr.addColorStop(1, a[1]); g.fillStyle = gr; g.fillRect(x, 0, w, AD_H);
    g.fillStyle = 'rgba(255,255,255,0.09)'; for (let k = -2; k < 10; k++) { g.beginPath(); g.moveTo(x + k * 60, 0); g.lineTo(x + k * 60 + 30, 0); g.lineTo(x + k * 60 - 10, AD_H); g.lineTo(x + k * 60 - 40, AD_H); g.fill(); }
    g.font = `900 italic ${AD_H * 0.66}px system-ui, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.strokeText(a[0], x + w / 2, AD_H * 0.54); g.fillStyle = a[3]; g.fillText(a[0], x + w / 2, AD_H * 0.54);
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x, 0, 3, AD_H); // gap between ads
  });
  g.fillStyle = 'rgba(0,0,0,0.22)'; for (let y = 0; y < AD_H; y += 3) g.fillRect(0, y, c.width, 1); // LED rows
  return adStrip = c;
}
// board along the ground segment A->B, height h, scrolling with the time t
function drawBoard(ctx, cam, A, B, t, h = 1.05, rev = 1) {
  const dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L; const strip = adCanvas();
  const ph = (((t * 1.4 * rev) % AD_LEN) + AD_LEN) % AD_LEN; const P = (s, z) => cam.p(A[0] + ux * s, A[1] + uy * s, z);
  const k0 = 0, k1 = Math.ceil((L + ph) / AD_PIECE);
  for (let k = k0; k <= k1; k++) {
    const sa = k * AD_PIECE - ph, sb = sa + AD_PIECE; const a = Math.max(sa, 0), b = Math.min(sb, L); if (b <= a) continue;
    const src = ((k * AD_PIECE) % AD_LEN) * AD_PX; const sx = src + (a - sa) * AD_PX, sw = (b - a) * AD_PX;
    const p0 = P(a, h), p1 = P(b, h), p2 = P(a, 0);
    if (p0[3] < 2.5 || p1[3] < 2.5 || Math.max(p0[0], p1[0]) < -4 || Math.min(p0[0], p1[0]) > cam.W + 4) continue;
    ctx.save(); ctx.transform((p1[0] - p0[0]) / sw, (p1[1] - p0[1]) / sw, (p2[0] - p0[0]) / AD_H, (p2[1] - p0[1]) / AD_H, p0[0], p0[1]); ctx.drawImage(strip, sx, 0, sw, AD_H, 0, 0, sw, AD_H); ctx.restore();
  }
  // top lip + base
  const e0 = P(0, h), e1 = P(L, h), f0 = P(0, 0), f1 = P(L, 0); const lw = Math.max(1, e0[2] * 0.05);
  if (e0[3] > 2.5 && e1[3] > 2.5) { ctx.strokeStyle = 'rgba(235,240,255,0.85)'; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(e0[0], e0[1]); ctx.lineTo(e1[0], e1[1]); ctx.stroke(); ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.moveTo(f0[0], f0[1]); ctx.lineTo(f1[0], f1[1]); ctx.stroke(); }
}
const BD_N = 5.5, BD_E = 7; // boards: metres beyond the touchline / goal line (this is the run-off)
function boardDepthIsFar(cam, yb) { return cam.depth(cam.tgt[0], yb, 0) >= cam.depth(cam.tgt[0], cam.tgt[1], 0) - 1; }

// ---------- stadium ----------
export function drawStadium(ctx, cam, t, excite, homeCol, awayCol) {
  const W = cam.W, H = cam.H, sets = makeCrowd(homeCol, awayCol);
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.55); sky.addColorStop(0, '#03051a'); sky.addColorStop(1, '#17214e');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // concrete apron under everything
  if (quad(ctx, cam, [[-60, -40, 0], [165, -40, 0], [165, PH + 9, 0], [-60, PH + 9, 0]])) { ctx.fillStyle = '#20263d'; ctx.fill(); }
  // stands
  const D0 = 9, ROWS = 11, RD = 0.92, RH = 0.5, Z0 = 0.9;
  drawStand(ctx, cam, { o: [-10, PH], u: [1, 0], n: [0, 1], len: 128, d0: D0, rows: ROWS, rowD: RD, rowH: RH, z0: Z0, mix: 2 }, t, excite, sets);
  drawStand(ctx, cam, { o: [0, -16], u: [0, 1], n: [-1, 0], len: 112, d0: D0 - 1.5, rows: ROWS, rowD: RD, rowH: RH, z0: Z0, mix: 0 }, t, excite, sets);
  drawStand(ctx, cam, { o: [PW, -16], u: [0, 1], n: [1, 0], len: 112, d0: D0 - 1.5, rows: ROWS, rowD: RD, rowH: RH, z0: Z0, mix: 1 }, t, excite, sets);
  if (cam.F[1] < -0.25 || (cam.pos[1] > -2 && Math.abs(cam.F[0]) > 0.6)) drawStand(ctx, cam, { o: [-10, 0], u: [1, 0], n: [0, -1], len: 128, d0: D0, rows: ROWS, rowD: RD, rowH: RH, z0: Z0, mix: 2 }, t, excite, sets);
  // floodlight towers glow (high above the far corners)
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const [x, y] of [[-14, PH + 22], [PW + 14, PH + 22], [-14, -22], [PW + 14, -22]]) { const q = cam.p(x, y, 28); if (q[3] < 4 || q[0] < -300 || q[0] > W + 300 || q[1] < -300 || q[1] > H + 100) continue; drawGlow(ctx, q[0], q[1], Math.max(60, q[2] * 14), 0.8); }
  ctx.restore(); ctx.globalAlpha = 1;
  // boards behind the action
  if (boardDepthIsFar(cam, PH + BD_N)) drawBoard(ctx, cam, [-BD_E, PH + BD_N], [PW + BD_E, PH + BD_N], t, 1.05, 1);
  if (boardDepthIsFar(cam, -BD_N)) drawBoard(ctx, cam, [-BD_E, -BD_N], [PW + BD_E, -BD_N], t, 1.05, -1);
  drawBoard(ctx, cam, [-BD_E, -BD_N], [-BD_E, PH + BD_N], t, 1.05, 1);
  drawBoard(ctx, cam, [PW + BD_E, -BD_N], [PW + BD_E, PH + BD_N], t, 1.05, -1);
}

// ---------- pitch ----------
const STRIP = 8.75; // 105 / 12 : the halfway line is a stripe edge
export function drawPitch(ctx, cam, t = 0) {
  const x0 = -BD_E, x1 = PW + BD_E, y0 = -BD_N, y1 = PH + BD_N;
  if (quad(ctx, cam, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]])) { ctx.fillStyle = '#2b8a38'; ctx.fill(); }
  // mowing stripes: aligned to the halfway line, consistent perspective
  for (let i = -7; i < 7; i++) {
    const a = PW / 2 + i * STRIP, b = a + STRIP, xa = Math.max(a, x0), xb = Math.min(b, x1); if (xb <= xa) continue;
    if (quad(ctx, cam, [[xa, y0], [xb + 0.02, y0], [xb + 0.02, y1], [xa, y1]])) { ctx.fillStyle = (i & 1) ? '#2e9a3d' : '#3aab49'; ctx.fill(); }
  }
  // darker run-off ring outside the touchlines
  if (polyPath(ctx, cam, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]])) {
    const inner = [[0, 0], [0, PH], [PW, PH], [PW, 0]].map(q => cam.p(q[0], q[1])); ctx.moveTo(inner[0][0], inner[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(inner[i][0], inner[i][1]); ctx.closePath();
    ctx.fillStyle = 'rgba(2,28,10,0.30)'; ctx.fill('evenodd');
  }
  // lines: thick polygons in world space (perspective-correct width, crisp, smooth arcs)
  const hw = 0.065; ctx.beginPath();
  const seg = (ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, ex = dx / L * hw, ey = dy / L * hw, nx = -ey, ny = ex;
    const p = [[ax - ex + nx, ay - ey + ny], [bx + ex + nx, by + ey + ny], [bx + ex - nx, by + ey - ny], [ax - ex - nx, ay - ey - ny]].map(q => cam.p(q[0], q[1]));
    if (p[0][3] < 2 || p[1][3] < 2 || p[2][3] < 2) return; ctx.moveTo(p[0][0], p[0][1]); ctx.lineTo(p[1][0], p[1][1]); ctx.lineTo(p[2][0], p[2][1]); ctx.lineTo(p[3][0], p[3][1]); ctx.closePath();
  };
  const poly = (pts) => { for (let i = 0; i < pts.length - 1; i++) seg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]); };
  const arc = (cx, cy, r, a0, a1) => { const n = Math.max(12, Math.ceil(Math.abs(a1 - a0) * r * 2.2)); let px = cx + Math.cos(a0) * r, py = cy + Math.sin(a0) * r; for (let i = 1; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, qx = cx + Math.cos(a) * r, qy = cy + Math.sin(a) * r; seg(px, py, qx, qy); px = qx; py = qy; } };
  poly([[0, 0], [PW, 0], [PW, PH], [0, PH], [0, 0]]);
  poly([[PW / 2, 0], [PW / 2, PH]]);
  arc(PW / 2, GY, 9.15, 0, TAU);
  for (const side of [0, 1]) {
    const gx = side ? PW : 0, d = side ? -1 : 1;
    poly([[gx, GY - 20.16], [gx + d * 16.5, GY - 20.16], [gx + d * 16.5, GY + 20.16], [gx, GY + 20.16]]);
    poly([[gx, GY - 9.16], [gx + d * 5.5, GY - 9.16], [gx + d * 5.5, GY + 9.16], [gx, GY + 9.16]]);
    const a = Math.acos(5.5 / 9.15);
    if (side) arc(PW - 11, GY, 9.15, Math.PI - a, Math.PI + a); else arc(11, GY, 9.15, -a, a);
  }
  arc(0, 0, 1, 0, Math.PI / 2); arc(PW, 0, 1, Math.PI / 2, Math.PI); arc(0, PH, 1, -Math.PI / 2, 0); arc(PW, PH, 1, Math.PI, Math.PI * 1.5);
  ctx.fillStyle = 'rgba(255,255,255,0.93)'; ctx.fill();
  // spots
  ctx.beginPath(); const spot = (x, y) => { for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, q = cam.p(x + Math.cos(a) * 0.22, y + Math.sin(a) * 0.22); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); } ctx.closePath(); };
  spot(PW / 2, GY); spot(11, GY); spot(PW - 11, GY); ctx.fill();
  // corner flags
  for (const [x, y] of [[0, PH], [PW, PH], [0, 0], [PW, 0]]) {
    const b = cam.p(x, y, 0), tp = cam.p(x, y, 1.6); if (b[3] < 4) continue;
    ctx.strokeStyle = '#f4f4f4'; ctx.lineWidth = Math.max(1.5, b[2] * 0.045); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(tp[0], tp[1]); ctx.stroke();
    const wv = Math.sin(t * 5 + x) * 0.05, fl = cam.p(x + (x ? -0.5 : 0.5), y, 1.45 + wv), fl2 = cam.p(x, y, 1.25);
    ctx.fillStyle = '#ffd23d'; ctx.beginPath(); ctx.moveTo(tp[0], tp[1]); ctx.lineTo(fl[0], fl[1]); ctx.lineTo(fl2[0], fl2[1]); ctx.closePath(); ctx.fill();
  }
}

// near-side boards (between the camera and the pitch) are drawn after the players so they hide nothing wrongly
export function drawNearBoards(ctx, cam, t) {
  if (!boardDepthIsFar(cam, PH + BD_N)) drawBoard(ctx, cam, [-BD_E, PH + BD_N], [PW + BD_E, PH + BD_N], t, 1.05, 1);
  if (!boardDepthIsFar(cam, -BD_N)) drawBoard(ctx, cam, [-BD_E, -BD_N], [PW + BD_E, -BD_N], t, 1.05, -1);
}

// ---------- goals with 3D nets that ripple ----------
const netState = [{ in: false, t0: -9, y: GY, z: 1 }, { in: false, t0: -9, y: GY, z: 1 }];
// part: 'back' = nets + back frame (before players), 'front' = posts + crossbar. ball is optional (used to trigger the ripple)
export function drawGoal(ctx, cam, side, part, t = 0, ball = null) {
  const gx = side ? PW : 0, d = side ? 1 : -1, y0 = GY - 3.66, y1 = GY + 3.66, h = 2.44, dep = 2.3, hb = 2.0;
  const ns = netState[side];
  if (part === 'back' && ball) {
    const inside = (side ? ball.x > PW + 0.05 : ball.x < -0.05) && Math.abs(ball.y - GY) < 3.9 && ball.z < h + 0.4;
    if (inside && !ns.in) { ns.t0 = t; ns.y = clampv(ball.y, y0, y1); ns.z = clampv(ball.z, 0.1, h); }
    ns.in = inside;
  }
  const c0 = cam.p(gx, GY, 0); if (c0[3] < 3 || c0[0] < -260 || c0[0] > cam.W + 260) return;
  const age = t - ns.t0, rip = age >= 0 && age < 2.2 ? Math.exp(-age * 2.4) : 0;
  const disp = (y, z) => { if (!rip) return 0; const r = Math.hypot(y - ns.y, (z - ns.z) * 1.2); return rip * 0.8 * Math.cos(age * 17 - r * 2.6) * Math.exp(-r * r / 7); };
  const Lw = (a, b) => { const p = cam.p(a[0], a[1], a[2]), q = cam.p(b[0], b[1], b[2]); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
  if (part === 'back') {
    const s = c0[2]; const nY = 14, nZ = 6, nX = 6;
    // node helpers: net surfaces as grids
    const surf = (fn, nu, nv) => { const g = []; for (let i = 0; i <= nu; i++) { const col = []; for (let j = 0; j <= nv; j++) { const q = fn(i / nu, j / nv); const dd = disp(q[1], q[2]); col.push(cam.p(q[0] + d * dd, q[1], q[2] + dd * 0.35)); } g.push(col); } return g; };
    const back = surf((u, v) => [gx + d * dep + d * 0, y0 + (y1 - y0) * u, hb * v], nY, nZ);
    const top = surf((u, v) => [gx + d * dep * v, y0 + (y1 - y0) * u, h + (hb - h) * v], nY, nX);
    const sideA = surf((u, v) => [gx + d * dep * u, y0, (h + (hb - h) * u) * v], nX, nZ);
    const sideB = surf((u, v) => [gx + d * dep * u, y1, (h + (hb - h) * u) * v], nX, nZ);
    // dark backing so the net has depth
    ctx.fillStyle = 'rgba(0,0,10,0.22)'; ctx.beginPath(); for (const g of [back, sideA, sideB, top]) { const nu = g.length - 1, nv = g[0].length - 1; ctx.moveTo(g[0][0][0], g[0][0][1]); ctx.lineTo(g[nu][0][0], g[nu][0][1]); ctx.lineTo(g[nu][nv][0], g[nu][nv][1]); ctx.lineTo(g[0][nv][0], g[0][nv][1]); ctx.closePath(); } ctx.fill();
    ctx.strokeStyle = 'rgba(245,248,255,0.55)'; ctx.lineWidth = Math.max(0.8, s * 0.018); ctx.beginPath();
    for (const g of [back, sideA, sideB, top]) { const nu = g.length - 1, nv = g[0].length - 1; for (let i = 0; i <= nu; i++) { ctx.moveTo(g[i][0][0], g[i][0][1]); for (let j = 1; j <= nv; j++) ctx.lineTo(g[i][j][0], g[i][j][1]); } for (let j = 0; j <= nv; j++) { ctx.moveTo(g[0][j][0], g[0][j][1]); for (let i = 1; i <= nu; i++) ctx.lineTo(g[i][j][0], g[i][j][1]); } }
    ctx.stroke();
    // rear frame
    ctx.strokeStyle = 'rgba(210,216,232,0.9)'; ctx.lineWidth = Math.max(1.5, s * 0.055); ctx.lineCap = 'round'; ctx.beginPath();
    Lw([gx + d * dep, y0, 0], [gx + d * dep, y0, hb]); Lw([gx + d * dep, y1, 0], [gx + d * dep, y1, hb]); Lw([gx + d * dep, y0, hb], [gx + d * dep, y1, hb]);
    Lw([gx, y0, h], [gx + d * dep, y0, hb]); Lw([gx, y1, h], [gx + d * dep, y1, hb]); Lw([gx, y0, 0], [gx + d * dep, y0, 0]); Lw([gx, y1, 0], [gx + d * dep, y1, 0]); ctx.stroke();
  } else {
    const s = c0[2], pw = Math.max(3, s * 0.15); ctx.lineCap = 'round';
    for (const [col, w, off] of [['#9aa3bb', pw + 1.5, 0], ['#ffffff', pw, 0], ['rgba(190,198,220,0.9)', pw * 0.35, pw * 0.22]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath();
      const o = off; const A = (y, z) => { const q = cam.p(gx, y, z); return [q[0] + o, q[1]]; };
      let p = A(y0, 0), q = A(y0, h); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); q = A(y1, h); ctx.lineTo(q[0], q[1]); p = A(y1, 0); ctx.lineTo(p[0], p[1]); ctx.stroke();
    }
  }
}

// ---------- player puppet ----------
// pose: {lean, hipY, spin, roll, sway, legL:[a,b,bend,b2], legR, armL:[a,b,bend,b2], armR}  (a swing forward, b out sideways, bend = knee/elbow, b2 = lower segment sideways)
function poseFor(pl, t) {
  const P = { lean: 0, hipY: 0, spin: 0, roll: 0, sway: 0, head: 0, legL: [0, 0.07, 0, 0.07], legR: [0, 0.07, 0, 0.07], armL: [0, 0.16, 0.25, 0.16], armR: [0, 0.16, 0.25, 0.16], text: null, heart: false, shades: false, horn: false, rainbow: false, Lsign: false };
  const ph = pl.phase || 0, sp = Math.min(1, (pl.spd || 0) / 8);
  const at = pl.at || 0; // time in current anim
  switch (pl.anim) {
    case 'run': default: {
      if (sp < 0.05) { const b = Math.sin(t * 2 + pl.n) * 0.035; P.armL = [b, 0.17, 0.25, 0.17]; P.armR = [-b, 0.17, 0.25, 0.17]; P.hipY = Math.sin(t * 2 + pl.n) * 0.008 - 0.01; P.legL[2] = -0.06; P.legR[2] = -0.06; break; }
      const sw = Math.sin(ph) * (0.28 + 0.7 * sp), kn = 0.25 + 1.25 * sp;
      P.legL = [sw, 0.05, -Math.max(0, Math.sin(ph + 1.2)) * kn - 0.1, 0.05]; P.legR = [-sw, 0.05, -Math.max(0, Math.sin(ph + 1.2 + Math.PI)) * kn - 0.1, 0.05];
      P.armL = [-sw * 1.0, 0.14, 1.0 + sp * 0.5, 0.0]; P.armR = [sw * 1.0, 0.14, 1.0 + sp * 0.5, 0.0];
      P.lean = 0.08 + sp * 0.22; P.hipY = -Math.abs(Math.cos(ph)) * 0.06 * sp - 0.03 * sp; P.sway = Math.sin(ph) * 0.025 * sp; break;
    }
    case 'kick': { const k = Math.min(1, at / 0.35); const s = k < 0.4 ? -1.0 * (k / 0.4) : -1.0 + 2.6 * ((k - 0.4) / 0.6);
      P.legR = [s, 0.05, k < 0.5 ? -1.4 * k * 2 : -0.2, 0.05]; P.legL = [0.05, 0.1, -0.15, 0.1]; P.armL = [0.8, 0.8, 0.4, 0.8]; P.armR = [-0.6, 0.6, 0.3, 0.6]; P.lean = -0.05 + 0.18 * k; P.hipY = -0.04; break; }
    case 'throw': { const k = Math.min(1, at / 0.6); const a = Math.PI - 0.3 - k * 1.8; P.armL = [a, 0.15, 0.8 * (1 - k), 0.15]; P.armR = [a, 0.15, 0.8 * (1 - k), 0.15]; P.lean = -0.2 + k * 0.35; P.legL = [0.25, 0.1, -0.2, 0.1]; P.legR = [-0.25, 0.1, -0.1, 0.1]; break; }
    case 'tackle': { P.legR = [1.15, 0.1, 0, 0.1]; P.legL = [-0.35, 0.06, -0.8, 0.06]; P.lean = 0.3; P.hipY = -0.16; P.armL = [0.6, 0.7, 0.4, 0.7]; P.armR = [-0.5, 0.7, 0.4, 0.7]; break; }
    case 'slide': { P.roll = -1.15; P.hipY = -0.65; P.legR = [1.4, 0.05, 0, 0.05]; P.legL = [1.0, 0.05, -1.2, 0.05]; P.armL = [-1.5, 0.6, 0.2, 0.6]; P.armR = [2.4, 0.3, 0.2, 0.3]; break; }
    case 'fall': { const k = Math.min(1, at / 0.3); P.roll = 1.4 * k; P.hipY = -0.75 * k; P.armL = [1.5, 0.4, 0, 0.4]; P.armR = [1.3, 0.5, 0, 0.5]; P.legL = [0.2, 0.1, -0.4, 0.1]; P.legR = [-0.1, 0.1, 0, 0.1]; break; }
    case 'header': { const k = Math.min(1, at / 0.5); const j = Math.sin(k * Math.PI); P.hipY = j * 0.45; P.lean = -0.3 + 0.7 * k; P.legL = [-0.35, 0.12, -1.3, 0.12]; P.legR = [0.25, 0.12, -0.9, 0.12]; P.armL = [1.3, 0.9, 0.4, 0.9]; P.armR = [1.1, 0.9, 0.4, 0.9]; break; }
    case 'dive': { const k = Math.min(1, at / 0.4); const dd = pl.diveDir || 1; P.roll = dd * 1.3 * k; P.hipY = 0.4 * Math.sin(k * 2.2) - 0.5 * k; P.armL = [Math.PI * 0.95, dd > 0 ? 0.5 : 0.2, 0.1, dd > 0 ? 0.5 : 0.2]; P.armR = [Math.PI * 0.95, 0.3, 0.1, 0.3]; P.legL = [0.1, 0.25, -0.2, 0.25]; P.legR = [-0.1, 0.25, 0, 0.25]; break; }
    case 'gkhold': { P.armL = [1.25, -0.15, 1.0, -0.5]; P.armR = [1.25, -0.15, 1.0, -0.5]; P.lean = 0.05; break; }
    case 'gkready': { const b = Math.sin(t * 5 + pl.n) * 0.04; P.armL = [0.5 + b, 0.7, 0.7, 0.7]; P.armR = [0.5 - b, 0.7, 0.7, 0.7]; P.legL = [0.3, 0.22, -0.55, 0.22]; P.legR = [0.3, 0.22, -0.55, 0.22]; P.hipY = -0.14; P.lean = 0.24; break; }
    case 'cheer': { const b = Math.abs(Math.sin(t * 8 + pl.n)); P.hipY = b * 0.28; P.armL = [Math.PI * 0.88, 0.4, 0.15, 0.4]; P.armR = [Math.PI * 0.88, 0.4, 0.15, 0.4]; P.legL = [0.1, 0.1, -0.25 * (1 - b), 0.1]; P.legR = [-0.1, 0.1, -0.25 * (1 - b), 0.1]; P.lean = -0.08; break; }
    case 'sad': { P.armL = [2.5, 0.35, 2.4, -0.3]; P.armR = [2.5, 0.35, 2.4, -0.3]; P.lean = 0.28; P.head = 0.4; P.hipY = -0.03; break; }
    case 'skill': { const k = at / 0.5; P.spin = k * Math.PI * 2; P.legR = [0.7 * Math.sin(k * 6), 0.3, -0.35, 0.3]; P.armL = [0.5, 1.0, 0.3, 1.0]; P.armR = [0.5, 1.0, 0.3, 1.0]; P.hipY = -0.05; break; }
    case 'stepover': { const k = at * 10; P.legR = [0.35, 0.3 + 0.45 * Math.sin(k), -0.45, 0.3]; P.legL = [0.25, 0.3 + 0.45 * Math.sin(k + 3), -0.45, 0.3]; P.armL = [0.4, 0.9, 0.3, 0.9]; P.armR = [0.4, 0.9, 0.3, 0.9]; P.lean = 0.18; P.hipY = -0.06; break; }
    // ---------- celebrations (the kids chose these) ----------
    case 'knee': { P.hipY = -0.45; P.legL = [0.02, 0.2, -1.55, 0.2]; P.legR = [0.02, 0.2, -1.55, 0.2]; P.lean = -0.4; const pump = Math.sin(t * 8) * 0.12; P.armL = [2.4 + pump, 1.0, 0.2, 1.0]; P.armR = [2.4 - pump, 1.0, 0.2, 1.0]; P.head = -0.25; P.text = pl.celebText; break; }
    case 'siu': {
      if (at < 0.6) { const j = Math.sin(at / 0.6 * Math.PI); P.hipY = j * 0.8; P.spin = (at / 0.6) * Math.PI; P.legL = [0.4, 0.1, -1.5, 0.1]; P.legR = [0.1, 0.12, -1.1, 0.12]; P.armL = [1.2, 1.0, 0.2, 1.0]; P.armR = [1.2, 1.0, 0.2, 1.0]; P.lean = -0.1; }
      else { P.spin = Math.PI; const k = Math.min(1, (at - 0.6) / 0.12); P.hipY = -0.18 * k * (1 - Math.min(1, (at - 0.6) / 0.5)); P.legL = [0, 0.34, 0, 0.34]; P.legR = [0, 0.34, 0, 0.34]; P.armL = [0.08, 0.62, 0, 0.62]; P.armR = [0.08, 0.62, 0, 0.62]; P.lean = -0.3; P.head = -0.3; P.text = 'SIUUUU!'; }
      break; }
    case 'heart': { const b = Math.sin(t * 6) * 0.05; P.armL = [2.45 + b, 0.25, 1.9, -1.0]; P.armR = [2.45 + b, 0.25, 1.9, -1.0]; P.heart = true; P.lean = -0.06; P.hipY = Math.abs(Math.sin(t * 6)) * 0.03; break; }
    case 'shh': { P.armR = [2.15, -0.2, 2.5, -0.35]; P.armL = [1.0, 0.45, 2.0, -1.3]; P.text = 'Shhh...'; P.lean = 0.05; P.head = 0.2; P.legL = [0.0, 0.1, 0, 0.1]; break; }
    case 'mbappe': { P.armL = [0.45, 0.18, 1.2, -1.35]; P.armR = [0.5, 0.18, 1.1, -1.35]; P.lean = -0.18; P.head = -0.35; P.legL = [0, 0.16, 0, 0.16]; P.legR = [0, 0.16, 0, 0.16]; P.shades = true; P.text = '😎'; break; }
    case 'L': { const k = Math.sin(t * 9); P.armL = [2.75, 0.05, 1.5, -0.4]; P.armR = [0.4, 0.55, 0.3, 0.55]; P.legL = [0.1, 0.12 + Math.max(0, k) * 0.7, -0.1, 0.1]; P.legR = [0.1, 0.12 + Math.max(0, -k) * 0.7, -0.1, 0.1]; P.hipY = Math.abs(k) * 0.07 - 0.05; P.sway = k * 0.07; P.lean = k * 0.06; P.Lsign = true; P.text = 'L'; break; }
    case 'monkey': { const k = Math.sin(t * 10); P.hipY = -0.28 + Math.abs(k) * 0.12; P.legL = [0.7, 0.45, -1.2, 0.45]; P.legR = [0.7, 0.45, -1.2, 0.45]; P.armL = k > 0 ? [2.9, 0.35, 2.2, 0.0] : [0.5, 0.7, 0.35, 0.7]; P.armR = k > 0 ? [0.5, 0.7, 0.35, 0.7] : [2.9, 0.35, 2.2, 0.0]; P.lean = 0.42; P.head = 0.3; P.sway = k * 0.06; P.text = 'OOH OOH AAH!'; break; }
    case 'unicorn': { const k = Math.sin(t * 7); P.hipY = Math.abs(k) * 0.3 - 0.04; P.armL = [3.05, 0.08, 0.2, 0.08]; P.armR = [0.8 + k * 0.4, 0.5, 1.1, 0.5]; P.legL = [0.55 * k, 0.1, -0.9 - 0.4 * Math.max(0, k), 0.1]; P.legR = [-0.55 * k, 0.1, -0.9 - 0.4 * Math.max(0, -k), 0.1]; P.lean = 0.15; P.horn = true; P.rainbow = true; P.text = '🦄'; break; }
  }
  return P;
}
const NUMF = ['lean', 'hipY', 'spin', 'roll', 'sway', 'head'];
function blendPose(pl, P, t) {
  const old = pl._pp, dt = t - (pl._pt ?? -9); pl._pt = t;
  if (!old || dt <= 0 || dt > 0.2) { pl._pp = P; return P; }
  const k = 1 - Math.exp(-dt * (pl.anim === 'run' ? 24 : 15));
  for (const f of NUMF) P[f] = lerp(old[f], P[f], k);
  for (const f of ['legL', 'legR', 'armL', 'armR']) { const a = P[f], b = old[f]; for (let i = 0; i < 4; i++) a[i] = lerp(b[i], a[i], k); }
  pl._pp = P; return P;
}

let shadowSpr = null;
function shadowSprite() {
  if (shadowSpr) return shadowSpr; const c = mk(96, 48), g = c.getContext('2d'); g.translate(48, 24); g.scale(1, 0.5);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 46); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 46, 0, TAU); g.fill(); return shadowSpr = c;
}
const BOOTS = ['#141414', '#f5f5f5', '#ffd23d', '#ff4d6d', '#3dd6ff', '#7dff6a'];
// tapered capsule path from a (radius ra) to b (radius rb)
function capsule(ctx, ax, ay, bx, by, ra, rb) {
  const ang = Math.atan2(by - ay, bx - ax); ctx.beginPath(); ctx.arc(ax, ay, ra, ang + Math.PI / 2, ang + Math.PI * 1.5, false); ctx.arc(bx, by, rb, ang - Math.PI / 2, ang + Math.PI / 2, false); ctx.closePath();
}
function limbDraw(ctx, a, b, ra, rb, col, dark, hi) {
  capsule(ctx, a[0], a[1], b[0], b[1], ra, rb); ctx.fillStyle = dark ? shade(col, -0.22) : col; ctx.fill();
  if (hi && !dark) { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; let nx = -dy / L, ny = dx / L; if (nx * -0.6 + ny * -0.8 < 0) { nx = -nx; ny = -ny; } const o = ra * 0.38;
    capsule(ctx, a[0] + nx * o, a[1] + ny * o, b[0] + nx * o * (rb / ra), b[1] + ny * o * (rb / ra), ra * 0.42, rb * 0.42); ctx.fillStyle = shade(col, 0.2); ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1; }
}

// draws one player. kit: {shirt, sleeve, shorts, socks, pattern, alt, num}
export function drawPlayer(ctx, cam, pl, t, opts = {}) {
  const base = cam.p(pl.x, pl.y, 0); const s = base[2];
  if (base[3] < 3 || base[0] < -s * 2.5 || base[0] > cam.W + s * 2.5 || base[1] < -s * 0.6 || base[1] > cam.H + s * 1.2) return;
  const P = blendPose(pl, poseFor(pl, t), t);
  const kit = pl.kit, skin = SKIN[pl.skin ?? 1], skinD = shade(skin, -0.2), hiq = s > 20;
  const th = (pl.dir || 0) + P.spin;
  const Fl = Math.hypot(cam.F[0], cam.F[1]) || 1, Fx = cam.F[0] / Fl, Fy = cam.F[1] / Fl, Rx = cam.R[0], Ry = cam.R[1];
  const wfx = Math.cos(th), wfy = Math.sin(th), wlx = -Math.sin(th), wly = Math.cos(th);
  const fx = wfx * Rx + wfy * Ry, fyw = wfx * Fx + wfy * Fy; // forward: screen-right part, away-from-camera part
  const lxs = wlx * Rx + wly * Ry, lyw = wlx * Fx + wly * Fy; // left: same
  const tilt = clampv(cam.tilt, 0.1, 0.7), vs = Math.cos(Math.atan(tilt));
  const B = (f, l, u) => { l += P.sway; return [f * fx + l * lxs, u * vs + (f * fyw + l * lyw) * tilt, f * fyw + l * lyw]; };
  // soft shadow on the grass (smaller and fainter when jumping)
  const air = Math.max(0, (pl.z || 0) + Math.max(0, P.hipY) * 0.6); const sw = s * 0.62 / (1 + air * 0.5), sratio = Math.max(0.3, cam.sinP * 1.15);
  ctx.globalAlpha = 0.9 / (1 + air * 0.6); ctx.drawImage(shadowSprite(), base[0] - sw * 1.05 + s * 0.12, base[1] - sw * sratio * 1.0 + s * 0.02, sw * 2.1, sw * 2.1 * sratio); ctx.globalAlpha = 1;
  const hip = 0.98 + P.hipY + (pl.z || 0), lean = P.lean;
  const shU = hip + 0.55 * Math.cos(lean), shF = 0.55 * Math.sin(lean);
  const limb = (root, a, b, bend, b2, side, L1, L2) => {
    const dir = (aa, bb) => [Math.sin(aa) * Math.cos(bb), side * Math.sin(bb), -Math.cos(aa) * Math.cos(bb)];
    const d1 = dir(a, b), k = [root[0] + d1[0] * L1, root[1] + d1[1] * L1, root[2] + d1[2] * L1];
    const d2 = dir(a + bend, b2), e = [k[0] + d2[0] * L2, k[1] + d2[1] * L2, k[2] + d2[2] * L2];
    return [root, k, e, a + bend];
  };
  const roll = P.roll * (fx >= 0 ? 1 : -1), cr = Math.cos(roll), sr = Math.sin(roll);
  const toS = (q) => { const b = B(q[0], q[1], q[2]); const rx = b[0], ry = b[1] - 0.6; const X = rx * cr - ry * sr, Y = rx * sr + ry * cr + 0.6; return [base[0] + X * s, base[1] - Y * s, b[2]]; };
  const parts = [], hands = [];
  const boot = pl.boot || BOOTS[Math.abs(pl.n | 0) % BOOTS.length];
  // legs
  for (const [sd, L] of [[1, P.legL], [-1, P.legR]]) {
    const j = limb([0, sd * 0.12, hip], L[0], L[1], L[2], L[3], sd, 0.47, 0.47); const [h, k, e] = j.map(toS);
    const A = j[3]; const toeW = toS([j[2][0] + Math.cos(A) * 0.24, j[2][1], j[2][2] + Math.sin(A) * 0.24 - 0.02]), heelW = toS([j[2][0] - Math.cos(A) * 0.07, j[2][1], j[2][2] - Math.sin(A) * 0.07 - 0.02]);
    const dep = (h[2] + e[2]) / 2 + 0.01;
    parts.push({ d: dep, f: () => {
      const dark = dep > 0.04; const m1 = [lerp(h[0], k[0], 0.6), lerp(h[1], k[1], 0.6)], m2 = [lerp(k[0], e[0], 0.18), lerp(k[1], e[1], 0.18)];
      limbDraw(ctx, h, k, s * 0.118, s * 0.088, skin, dark, hiq);             // thigh skin
      limbDraw(ctx, k, e, s * 0.082, s * 0.058, skin, dark, false);           // shin skin
      limbDraw(ctx, m2, e, s * 0.084, s * 0.06, kit.socks, dark, hiq);        // sock
      limbDraw(ctx, h, m1, s * 0.14, s * 0.122, kit.shorts, dark, hiq);       // shorts leg
      if (hiq) { ctx.strokeStyle = dark ? shade(kit.socks, -0.3) : kit.alt || '#fff'; ctx.globalAlpha = 0.7; ctx.lineWidth = s * 0.02; ctx.beginPath(); const sa = [lerp(k[0], e[0], 0.3), lerp(k[1], e[1], 0.3)]; ctx.moveTo(sa[0] - s * 0.07, sa[1]); ctx.lineTo(sa[0] + s * 0.07, sa[1]); ctx.stroke(); ctx.globalAlpha = 1; }
      // boot
      capsule(ctx, heelW[0], heelW[1], toeW[0], toeW[1], s * 0.058, s * 0.05); ctx.fillStyle = dark ? shade(boot, -0.3) : boot; ctx.fill();
      if (hiq && !dark) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(lerp(heelW[0], toeW[0], 0.62), lerp(heelW[1], toeW[1], 0.62) - s * 0.02, s * 0.016, 0, TAU); ctx.fill(); }
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = Math.max(1, s * 0.016); ctx.beginPath(); ctx.moveTo(heelW[0], heelW[1] + s * 0.04); ctx.lineTo(toeW[0], toeW[1] + s * 0.04); ctx.stroke();
    } });
  }
  // arms
  for (const [sd, Aa] of [[1, P.armL], [-1, P.armR]]) {
    const j = limb([shF, sd * 0.235, shU - 0.07], Aa[0], Aa[1], Aa[2], Aa[3], sd, 0.31, 0.29); const [h, k, e] = j.map(toS); const dep = (h[2] + k[2] + e[2]) / 3 - (sd * 0) + 0.005;
    parts.push({ d: dep, f: () => {
      const dark = dep > 0.04;
      limbDraw(ctx, k, e, s * 0.066, s * 0.052, skin, dark, false);
      limbDraw(ctx, h, k, s * 0.088, s * 0.07, kit.sleeve || kit.shirt, dark, hiq);
      ctx.fillStyle = dark ? shade(pl.gloves || skin, -0.25) : (pl.gloves || skin); ctx.beginPath(); ctx.arc(e[0], e[1], s * (pl.gloves ? 0.075 : 0.058), 0, TAU); ctx.fill();
      if (pl.gloves) { ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.stroke(); }
    }, hand: e });
    hands.push(e);
  }
  let head = null;
  const torso = () => {
    // vectors: horizontal "width" axis on screen, rotated with the roll
    const wxv = cr * s, wyv = -sr * s;
    const c0 = toS([0, 0, hip + 0.05]), c1 = toS([shF, 0, shU - 0.03]), cm = [(c0[0] + c1[0]) / 2, (c0[1] + c1[1]) / 2];
    const w1 = Math.max(Math.hypot(0.25 * lxs, 0.15 * fx), 0.14), w0 = Math.max(Math.hypot(0.17 * lxs, 0.12 * fx), 0.115), wm = (w0 + w1) / 2 * 1.04;
    const sL = [c1[0] - w1 * wxv, c1[1] - w1 * wyv], sR = [c1[0] + w1 * wxv, c1[1] + w1 * wyv], hL = [c0[0] - w0 * wxv, c0[1] - w0 * wyv], hR = [c0[0] + w0 * wxv, c0[1] + w0 * wyv];
    ctx.save();
    ctx.beginPath(); ctx.moveTo(hL[0], hL[1]); ctx.quadraticCurveTo(cm[0] - wm * wxv, cm[1] - wm * wyv, sL[0], sL[1]);
    ctx.quadraticCurveTo(c1[0] - w1 * wxv * 0.6 + wyv * 0.35, c1[1] - w1 * wyv * 0.6 - wxv * 0.2 - s * 0.07, c1[0], c1[1] - s * 0.05); ctx.quadraticCurveTo(c1[0] + w1 * wxv * 0.6 + wyv * 0.35, c1[1] + w1 * wyv * 0.6 - wxv * 0.2 - s * 0.07, sR[0], sR[1]);
    ctx.quadraticCurveTo(cm[0] + wm * wxv, cm[1] + wm * wyv, hR[0], hR[1]); ctx.closePath();
    ctx.fillStyle = kit.shirt; ctx.fill(); ctx.clip();
    const top = Math.min(sL[1], sR[1]) - s * 0.12, bot = Math.max(hL[1], hR[1]) + 3, cx = cm[0], halfW = Math.max(w1, w0) * s, left = cx - halfW - 4, ww = halfW * 2 + 8;
    ctx.fillStyle = kit.alt;
    if (kit.pattern === 'stripes') for (let i = -3; i <= 3; i += 2) ctx.fillRect(cx + i * halfW / 3.5 - halfW / 7, top, halfW / 3.5, bot - top);
    else if (kit.pattern === 'pinstripe') for (let i = -6; i <= 6; i += 2) ctx.fillRect(cx + i * halfW / 7, top, Math.max(1, halfW / 14), bot - top);
    else if (kit.pattern === 'hoops') for (let i = 0; i < 4; i++) ctx.fillRect(left, top + (bot - top) * (i * 2 + 1) / 8, ww, (bot - top) / 8);
    else if (kit.pattern === 'halves') ctx.fillRect(cx, top, ww, bot - top);
    else if (kit.pattern === 'sash') { ctx.beginPath(); ctx.moveTo(left, top); ctx.lineTo(left + ww * 0.35, top); ctx.lineTo(left + ww, bot); ctx.lineTo(left + ww * 0.65, bot); ctx.fill(); }
    else { ctx.fillRect(left, top, ww, (bot - top) * 0.13); }
    // shading: lit from the upper left
    ctx.fillStyle = 'rgba(0,0,0,0.17)'; ctx.fillRect(cx + halfW * 0.25, top, halfW * 1.2, bot - top);
    ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fillRect(left, top, halfW * 0.55 + 4, bot - top);
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(left, bot - (bot - top) * 0.2, ww, (bot - top) * 0.2);
    const away = fyw > 0.25, front = fyw < -0.25;
    if (s > 16) {
      if (away && pl.num != null) { const fs = s * 0.36, wsc = clampv(Math.abs(lxs) * 1.25 + 0.2, 0.3, 1); ctx.save(); ctx.translate(cx, (top + bot) / 2 + s * 0.02); ctx.scale(wsc, 1); ctx.font = `900 ${fs}px system-ui, Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = fs * 0.12; ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.strokeText(pl.num, 0, 0); ctx.fillStyle = kit.num; ctx.fillText(pl.num, 0, 0); ctx.restore(); }
      else if (front) { ctx.fillStyle = kit.num; ctx.beginPath(); ctx.arc(cx + halfW * 0.42, top + (bot - top) * 0.42, s * 0.034, 0, TAU); ctx.fill(); ctx.fillStyle = kit.alt; ctx.globalAlpha = 0.7; ctx.fillRect(cx - s * 0.012, top + s * 0.08, s * 0.024, (bot - top) * 0.35); ctx.globalAlpha = 1; }
    }
    ctx.restore();
    // collar / neck
    const nk = toS([shF * 1.1, 0, shU + 0.06]);
    // shorts block
    const sh0 = toS([0, 0, hip - 0.05]), sh1 = toS([0, 0, hip - 0.3]); const ws = Math.max(Math.hypot(0.185 * lxs, 0.14 * fx), 0.14) * s;
    ctx.beginPath(); ctx.moveTo(sh0[0] - w0 * wxv, sh0[1] - w0 * wyv); ctx.lineTo(sh0[0] + w0 * wxv, sh0[1] + w0 * wyv); ctx.lineTo(sh1[0] + ws * cr * 1.0, sh1[1] - ws * sr); ctx.lineTo(sh1[0] - ws * cr, sh1[1] + ws * sr); ctx.closePath();
    ctx.fillStyle = kit.shorts; ctx.fill();
    ctx.save(); ctx.clip(); const sg2 = ctx.createLinearGradient(sh0[0] - ws, 0, sh0[0] + ws, 0); sg2.addColorStop(0, 'rgba(255,255,255,0.14)'); sg2.addColorStop(0.5, 'rgba(0,0,0,0)'); sg2.addColorStop(1, 'rgba(0,0,0,0.22)'); ctx.fillStyle = sg2; ctx.fillRect(sh0[0] - ws - 4, sh0[1] - s * 0.02, ws * 2 + 8, s * 0.34); ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = Math.max(1, s * 0.015); ctx.beginPath(); ctx.moveTo(sh0[0] - w0 * wxv, sh0[1] - w0 * wyv); ctx.lineTo(sh0[0] + w0 * wxv, sh0[1] + w0 * wyv); ctx.stroke();
    // head
    const hr = s * 0.15, hd = toS([shF * 1.2 + 0.02, 0, shU + 0.28 + (P.head > 0 ? -0.03 * P.head : 0)]);
    limbDraw(ctx, nk, hd, s * 0.065, s * 0.06, skin, false, false);
    // collar band
    if (hiq) { ctx.strokeStyle = kit.alt || '#fff'; ctx.lineWidth = s * 0.035; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(nk[0] - w1 * wxv * 0.28, nk[1] - w1 * wyv * 0.28 + s * 0.04); ctx.quadraticCurveTo(nk[0], nk[1] + s * (front ? 0.1 : 0.05), nk[0] + w1 * wxv * 0.28, nk[1] + w1 * wyv * 0.28 + s * 0.04); ctx.stroke(); }
    // ears (visible from the side / back)
    const hx = hd[0], hy = hd[1];
    const Hh = (f, l, u) => { const b = B(f, l, u); return [hx + (b[0]) * s, hy - (b[1]) * s, b[2]]; };
    const hairCol = pl.hair || '#2a1a10', curly = (pl.skin >= 3) || (pl.n % 5 === 0);
    // hair back layer (whole head)
    ctx.fillStyle = hairCol; ctx.beginPath(); ctx.arc(hx, hy, hr * 1.02, 0, TAU); ctx.fill();
    if (curly) { ctx.beginPath(); ctx.arc(hx, hy - hr * 0.28, hr * 1.1, Math.PI * 1.02, Math.PI * 1.98); ctx.fill(); }
    // face disc, slid toward the facing direction
    const vis = clampv((-fyw + 0.6) / 0.9, 0, 1); // 0 = seen from behind, 1 = facing camera
    const fo = B(0.07, 0, 0), fcx = hx + fo[0] * s * 0.9, fcy = hy + hr * 0.12 - fo[1] * s * 0.4;
    if (vis > 0.02) {
      const fr = hr * (0.72 + 0.18 * vis);
      ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, hr * 1.0, 0, TAU); ctx.clip();
      ctx.fillStyle = skinD; ctx.beginPath(); ctx.arc(fcx, fcy, fr, 0, TAU); ctx.fill();
      ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(fcx - fr * 0.14, fcy - fr * 0.14, fr * 0.9, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // ears
    if (vis < 0.97) { const e1 = Hh(0, 0.15, 0), e2 = Hh(0, -0.15, 0); ctx.fillStyle = skinD; for (const e of [e1, e2]) if (e[2] > -0.05 || vis < 0.6) { ctx.beginPath(); ctx.arc(e[0], e[1] + hr * 0.12, hr * 0.17, 0, TAU); ctx.fill(); } }
    // face details
    if (vis > 0.35 && s > 16) {
      const eyeY = fcy - hr * 0.02;
      for (const sd of [1, -1]) {
        const eb = B(0.1, sd * 0.052, 0); const ex = hx + eb[0] * s, ey = eyeY; if (eb[2] > 0.06 && vis < 0.6) continue;
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(ex, ey, s * 0.027, s * 0.03, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#1b1208'; ctx.beginPath(); ctx.arc(ex + fx * s * 0.007, ey + s * 0.003, s * 0.017, 0, TAU); ctx.fill();
        ctx.strokeStyle = hairCol; ctx.lineWidth = Math.max(1, s * 0.016); ctx.beginPath(); ctx.moveTo(ex - s * 0.03, ey - s * 0.045); ctx.lineTo(ex + s * 0.03, ey - s * 0.04); ctx.stroke();
      }
      const mb = B(0.1, 0, 0); ctx.strokeStyle = 'rgba(120,40,30,0.8)'; ctx.lineWidth = Math.max(1, s * 0.014); ctx.beginPath(); ctx.arc(hx + mb[0] * s * 0.8, eyeY + s * 0.075, s * 0.03, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      if (P.shades) { ctx.fillStyle = '#0b0b12'; const sx = hx + fo[0] * s * 0.5, sy = eyeY; roundRect(ctx, sx - s * 0.115, sy - s * 0.038, s * 0.23, s * 0.07, s * 0.03); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(sx - s * 0.09, sy - s * 0.028, s * 0.05, s * 0.012); ctx.fillRect(sx + s * 0.025, sy - s * 0.028, s * 0.05, s * 0.012); }
    } else if (vis > 0.02 && s > 16) { // profile: a nose bump on the facing side
      const sgn = fx >= 0 ? 1 : -1, ex = hx + sgn * hr * 0.52; ctx.fillStyle = '#1b1208'; ctx.beginPath(); ctx.arc(ex, fcy - hr * 0.02, s * 0.017, 0, TAU); ctx.fill();
      ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(hx + sgn * hr * 0.98, fcy + hr * 0.12, hr * 0.14, 0, TAU); ctx.fill();
    }
    // hair fringe on top
    ctx.fillStyle = hairCol; ctx.beginPath(); ctx.arc(hx, hy - hr * 0.1, hr * 1.04, Math.PI * (1.06 - 0.06 * vis), Math.PI * (1.94 + 0.06 * vis)); ctx.quadraticCurveTo(hx + (fx >= 0 ? 1 : -1) * hr * 0.2 * vis, hy - hr * 0.45 - hr * 0.2, hx - hr * 0.95, hy - hr * 0.06); ctx.fill();
    // hair highlight
    if (hiq) { ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.beginPath(); ctx.ellipse(hx - hr * 0.28, hy - hr * 0.62, hr * 0.32, hr * 0.14, -0.4, 0, TAU); ctx.fill(); }
    if (P.horn) { // unicorn horn
      const hb = [hx + hr * 0.1, hy - hr * 0.85]; const hg = ctx.createLinearGradient(hb[0], hb[1] - hr * 1.4, hb[0], hb[1]); hg.addColorStop(0, '#fff3a0'); hg.addColorStop(1, '#ff9ad8');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.moveTo(hb[0] - hr * 0.3, hb[1] + hr * 0.1); ctx.lineTo(hb[0] + hr * 0.02, hb[1] - hr * 1.5); ctx.lineTo(hb[0] + hr * 0.38, hb[1] + hr * 0.1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1, hr * 0.1); ctx.beginPath(); for (let i = 1; i < 4; i++) { const yy = hb[1] - hr * 0.35 * i + hr * 0.1, ww2 = hr * 0.34 * (1 - i * 0.22); ctx.moveTo(hb[0] + hr * 0.04 - ww2, yy + hr * 0.1); ctx.lineTo(hb[0] + hr * 0.04 + ww2, yy - hr * 0.1); } ctx.stroke();
    }
    return hd;
  };
  parts.push({ d: 0, f: torso, torso: true });
  parts.sort((a, b) => b.d - a.d);
  for (const p of parts) { const r = p.f(); if (p.torso) head = r; }
  // celebration overlays
  if (P.rainbow && s > 10) {
    ctx.save(); ctx.lineCap = 'round'; ctx.globalAlpha = 0.8; const cols = ['#ff4d5e', '#ff9d3d', '#ffe03d', '#4cd964', '#3dc2ff', '#8a5cff'];
    const rc = [head[0], head[1] + s * 0.9]; cols.forEach((c, i) => { ctx.strokeStyle = c; ctx.lineWidth = s * 0.09; ctx.beginPath(); ctx.arc(rc[0], rc[1], s * (1.45 - i * 0.085), Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }); ctx.restore();
    for (let i = 0; i < 5; i++) { const a = t * 3 + i * 1.3, rr = s * (0.9 + (i % 3) * 0.25); sparkle(ctx, head[0] + Math.cos(a) * rr, head[1] + s * 0.3 + Math.sin(a * 1.2) * rr * 0.8, s * 0.07 * (0.6 + 0.4 * Math.sin(t * 9 + i)), ['#fff6a0', '#ff9ad8', '#9ad8ff'][i % 3]); }
  }
  if (P.heart) { // finger heart between the hands + little hearts floating up
    const mx = (hands[0][0] + hands[1][0]) / 2, my = (hands[0][1] + hands[1][1]) / 2, pul = 1 + Math.sin(t * 8) * 0.12;
    heartAt(ctx, mx, my - s * 0.05, s * 0.2 * pul, '#ff3d7f', true);
    for (let i = 0; i < 4; i++) { const k = ((t * 0.7 + i * 0.25) % 1); ctx.globalAlpha = 1 - k; heartAt(ctx, head[0] + Math.sin(i * 2.4 + t * 2) * s * 0.5, head[1] - s * (0.3 + k * 1.3), s * 0.11, i % 2 ? '#ff7aa8' : '#ff3d7f', false); } ctx.globalAlpha = 1;
  }
  if (P.Lsign && s > 10) { // "L" shape on the forehead hand
    const e = hands[0]; ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'; ctx.lineWidth = s * 0.075; ctx.beginPath(); ctx.moveTo(e[0] - s * 0.06, e[1] - s * 0.3); ctx.lineTo(e[0] - s * 0.06, e[1] + s * 0.02); ctx.lineTo(e[0] + s * 0.22, e[1] + s * 0.02); ctx.stroke(); ctx.strokeStyle = '#ff3d5e'; ctx.lineWidth = s * 0.04; ctx.stroke(); ctx.restore();
  }
  let ty0 = head[1] - s * 0.62;
  if (opts.label) {
    const fs = Math.max(12, s * 0.3); ctx.font = `800 ${fs}px system-ui, Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const tw = ctx.measureText(opts.label).width + fs * 0.9;
    ctx.fillStyle = 'rgba(8,10,34,0.82)'; roundRect(ctx, head[0] - tw / 2, ty0 - fs * 0.62, tw, fs * 1.24, fs * 0.62); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillText(opts.label, head[0], ty0 + 1);
    ty0 -= fs * 1.0;
  }
  if (P.text && s > 8) bubble(ctx, head[0], ty0 - s * 0.1, P.text, s);
}
function sparkle(ctx, x, y, r, col) { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y - r * 1.6); ctx.quadraticCurveTo(x, y, x + r * 1.6, y); ctx.quadraticCurveTo(x, y, x, y + r * 1.6); ctx.quadraticCurveTo(x, y, x - r * 1.6, y); ctx.quadraticCurveTo(x, y, x, y - r * 1.6); ctx.fill(); }
function heartAt(ctx, x, y, r, col, shine) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y + r * 0.9);
  ctx.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.6, y - r * 1.1, x, y - r * 0.35);
  ctx.bezierCurveTo(x + r * 0.6, y - r * 1.1, x + r * 1.4, y - r * 0.1, x, y + r * 0.9); ctx.fill();
  if (shine) { ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, r * 0.12); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.ellipse(x - r * 0.5, y - r * 0.4, r * 0.18, r * 0.1, -0.6, 0, TAU); ctx.fill(); }
}
function bubble(ctx, x, y, txt, s) {
  const fs = Math.max(15, s * 0.42); ctx.font = `900 italic ${fs}px system-ui, Arial`; const w = ctx.measureText(txt).width + fs * 1.1, h = fs * 1.5;
  ctx.fillStyle = 'rgba(255,255,255,0.96)'; roundRect(ctx, x - w / 2, y - h, w, h, fs * 0.55); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - fs * 0.25, y - 1); ctx.lineTo(x, y + fs * 0.3); ctx.lineTo(x + fs * 0.25, y - 1); ctx.fill();
  ctx.fillStyle = '#1a1030'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y - h / 2 + 1);
}
export function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// marker ring under a player + arrow above
export function drawMarker(ctx, cam, x, y, col, t) {
  const p = cam.p(x, y, 0), s = p[2]; if (p[3] < 3) return; const rx = s * (0.85 + Math.sin(t * 6) * 0.04), ry = rx * Math.max(0.3, cam.sinP * 1.15);
  ctx.save(); ctx.globalAlpha = 0.22; ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(p[0], p[1], rx, ry, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(3, s * 0.08); ctx.beginPath(); ctx.ellipse(p[0], p[1], rx, ry, 0, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(1.5, s * 0.03); ctx.beginPath(); const a0 = t * 3; ctx.ellipse(p[0], p[1], rx, ry, 0, a0, a0 + 1.2); ctx.stroke(); ctx.beginPath(); ctx.ellipse(p[0], p[1], rx, ry, 0, a0 + Math.PI, a0 + Math.PI + 1.2); ctx.stroke();
  // arrow above the head
  const ay = p[1] - s * 2.55 - Math.abs(Math.sin(t * 5)) * s * 0.12, aw = s * 0.26; ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, s * 0.04); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(p[0] - aw, ay - aw * 1.1); ctx.lineTo(p[0] + aw, ay - aw * 1.1); ctx.lineTo(p[0], ay); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
}

// ---------- ball: blue and white, spins, shadow, highlight, outline ----------
const ICO = (() => { const g = (1 + Math.sqrt(5)) / 2, v = []; for (const a of [-1, 1]) for (const b of [-g, g]) { v.push([0, a, b], [a, b, 0], [b, 0, a]); } return v.map(q => { const l = Math.hypot(...q); return q.map(c => c / l); }); })();
let lastBallAxis = [0.3, 1, 0];
export function drawBall(ctx, cam, b, t) {
  const sh = cam.p(b.x, b.y, 0), p = cam.p(b.x, b.y, b.z + 0.16); if (p[3] < 2) return;
  const r = Math.max(6.5, p[2] * 0.235);
  // shadow (stays on the grass, shrinks with height)
  const hz = 1 / (1 + b.z * 0.5), ratio = Math.max(0.32, cam.sinP * 1.15); ctx.fillStyle = `rgba(0,0,0,${0.42 * hz})`; ctx.beginPath(); ctx.ellipse(sh[0] + r * 0.1, sh[1] + r * 0.12, r * 1.15 * hz, r * 1.15 * hz * ratio, 0, 0, TAU); ctx.fill();
  // trail on fast shots
  if (b.trail && b.trail.length > 1) {
    ctx.lineCap = 'round'; for (let i = 1; i < b.trail.length; i++) { const a = cam.p(b.trail[i - 1][0], b.trail[i - 1][1], b.trail[i - 1][2] + 0.16), c = cam.p(b.trail[i][0], b.trail[i][1], b.trail[i][2] + 0.16); ctx.strokeStyle = `rgba(150,215,255,${0.1 + 0.4 * i / b.trail.length})`; ctx.lineWidth = r * (0.4 + 0.8 * i / b.trail.length); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke(); }
  }
  // roll axis: perpendicular to the ball's screen motion
  const vsx = (b.vx || 0) * cam.R[0] + (b.vy || 0) * cam.R[1], vsy = -(((b.vx || 0) * cam.F[0] + (b.vy || 0) * cam.F[1]) * cam.sinP) - (b.vz || 0) * 0.9; const vl = Math.hypot(vsx, vsy);
  if (vl > 0.4) lastBallAxis = [-vsy / vl, vsx / vl, 0];
  const [ax, ay] = lastBallAxis, ang = (b.spinA || 0) * 1.6, ca = Math.cos(ang), sa = Math.sin(ang);
  // white body
  const g = ctx.createRadialGradient(p[0] - r * 0.35, p[1] - r * 0.4, r * 0.1, p[0], p[1], r); g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#e4ecff'); g.addColorStop(1, '#9db4e6');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.fill();
  // blue panels (icosahedron vertices rotated about the roll axis)
  ctx.save(); ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.clip();
  for (const v of ICO) {
    const dot = ax * v[0] + ay * v[1], cx = ay * v[2] - 0 * v[1], cy = 0 * v[0] - ax * v[2], cz = ax * v[1] - ay * v[0];
    const x = v[0] * ca + cx * sa + ax * dot * (1 - ca), y = v[1] * ca + cy * sa + ay * dot * (1 - ca), z = v[2] * ca + cz * sa;
    if (z < -0.15) continue; const sc = 0.4 + 0.6 * Math.max(0, z), rr = r * 0.34 * (0.5 + 0.5 * Math.max(0, z + 0.15));
    ctx.save(); ctx.translate(p[0] + x * r * 0.86, p[1] - y * r * 0.86); ctx.rotate(Math.atan2(-y, x)); ctx.scale(sc, 1); ctx.fillStyle = '#1b52e0'; ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.fill(); ctx.restore();
  }
  // shading + highlight
  const sg = ctx.createRadialGradient(p[0] - r * 0.4, p[1] - r * 0.45, r * 0.2, p[0] + r * 0.2, p[1] + r * 0.25, r * 1.15); sg.addColorStop(0, 'rgba(255,255,255,0.35)'); sg.addColorStop(0.55, 'rgba(0,0,40,0)'); sg.addColorStop(1, 'rgba(0,10,60,0.5)'); ctx.fillStyle = sg; ctx.fillRect(p[0] - r, p[1] - r, r * 2, r * 2);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.ellipse(p[0] - r * 0.36, p[1] - r * 0.4, r * 0.2, r * 0.12, -0.7, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#0a1f6b'; ctx.lineWidth = Math.max(1.4, r * 0.14); ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = Math.max(1, r * 0.1); ctx.beginPath(); ctx.arc(p[0], p[1], r + Math.max(1.2, r * 0.12), 0, TAU); ctx.stroke();
}

// ---------- particles (confetti / fireworks) + final screen lighting ----------
let vig = null, vigKey = '';
function vignette(ctx) {
  const m = ctx.getTransform(), W = ctx.canvas.width / m.a, H = ctx.canvas.height / m.d; if (!(W > 10)) return;
  const key = W + 'x' + H; if (!vig || vigKey !== key) { vigKey = key; vig = mk(256, Math.max(32, Math.round(256 * H / W))); const g = vig.getContext('2d'), w = vig.width, h = vig.height;
    const r = g.createRadialGradient(w / 2, h * 0.5, h * 0.35, w / 2, h * 0.5, w * 0.62); r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,12,0.5)'); g.fillStyle = r; g.fillRect(0, 0, w, h);
    const tp = g.createLinearGradient(0, 0, 0, h * 0.22); tp.addColorStop(0, 'rgba(0,0,12,0.35)'); tp.addColorStop(1, 'rgba(0,0,12,0)'); g.fillStyle = tp; g.fillRect(0, 0, w, h * 0.22); }
  ctx.drawImage(vig, 0, 0, W, H);
}
export class FX {
  constructor() { this.parts = []; }
  confetti(W, H, cols) { for (let i = 0; i < 160; i++) this.parts.push({ x: Math.random() * W, y: -20 - Math.random() * H * 0.5, vx: (Math.random() - 0.5) * 60, vy: 80 + Math.random() * 120, c: cols[i % cols.length], r: Math.random() * 6, life: 4 + Math.random() * 2, k: 'c', w: 5 + Math.random() * 6 }); }
  firework(x, y, col) { for (let i = 0; i < 60; i++) { const a = Math.random() * 7, v = 80 + Math.random() * 200; this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: col, life: 1.2 + Math.random() * 0.6, k: 'f' }); } }
  step(dt) { for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; if (p.k === 'f') { p.vy += 120 * dt; p.vx *= 0.98; } else { p.r += dt * 6; p.x += Math.sin(p.r * 1.3) * 18 * dt; } } this.parts = this.parts.filter(p => p.life > 0); }
  draw(ctx) {
    vignette(ctx);
    for (const p of this.parts) {
      ctx.globalAlpha = Math.min(1, p.life); ctx.fillStyle = p.c;
      if (p.k === 'c') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.scale(1, Math.sin(p.r * 2.1)); ctx.fillRect(-p.w / 2, -2.5, p.w, 5); ctx.restore(); }
      else { ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5); ctx.globalAlpha *= 0.4; ctx.fillRect(p.x - p.vx * 0.03 - 2, p.y - p.vy * 0.03 - 2, 4, 4); }
    }
    ctx.globalAlpha = 1;
  }
}
