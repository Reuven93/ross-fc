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
export const SKIN = ['#f3d2b8', '#e0b08a', '#c68d62', '#8d5a3b', '#5b3a26'];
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
export const ADS = [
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
// Pose angles in radians. Legs/arms: [a swing forward from hanging, b out sideways, bend (legs: negative = knee flexed; arms: positive = forearm forward), b2 lower segment sideways]
// lean = torso pitch forward, hipY = hip height offset (m, only when g=0), spin = extra turn, roll/pitch = whole-body rotation (dive, slide),
// sway = sideways shift, head = nod (+ down), tw = shoulder twist, g = 1 keeps the lower foot on the grass (0 = airborne / free pose)
const sm = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
function key(t, k) { if (t <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return lerp(k[i - 1][1], k[i][1], sm((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))); return k[k.length - 1][1]; }
function leftFoot(pl) { return pl.look && pl.look.foot ? pl.look.foot === 'L' : ((pl.n | 0) * 7 + 3) % 5 === 0; }
function poseFor(pl, t) {
  const P = { lean: 0, hipY: 0, spin: 0, roll: 0, pitch: 0, sway: 0, head: 0, tw: 0, g: 1, legL: [0, 0.07, 0, 0.07], legR: [0, 0.07, 0, 0.07], armL: [0, 0.16, 0.25, 0.16], armR: [0, 0.16, 0.25, 0.16], text: null, heart: false, shades: false, horn: false, rainbow: false, Lsign: false };
  const ph = pl.phase || 0, spd = pl.spd || 0, sp = Math.min(1, spd / 8.5);
  const at = pl.at || 0; // time in current anim
  switch (pl.anim) {
    case 'run': default: {
      if (spd < 0.45) { // idle stance: weight shift, breathing, arms relaxed
        const b = Math.sin(t * 1.7 + pl.n * 1.3), br = Math.sin(t * 2.3 + pl.n);
        P.legL = [0.04 + b * 0.03, 0.1, -0.1 - Math.max(0, b) * 0.1, 0.1]; P.legR = [-0.03 - b * 0.03, 0.1, -0.1 - Math.max(0, -b) * 0.1, 0.1];
        P.armL = [0.06 + br * 0.04, 0.2, 0.28, 0.12]; P.armR = [0.04 - br * 0.04, 0.2, 0.28, 0.12]; P.lean = 0.07 + br * 0.01; P.sway = b * 0.012; P.head = 0.05; break;
      }
      const A = 0.2 + 0.62 * sp, c = 0.05 + 0.17 * sp, K = 0.3 + 1.6 * Math.pow(sp, 1.15), kb = 0.1 + 0.1 * sp, Aa = 0.2 + 0.85 * sp, eb = 0.8 + 0.7 * sp;
      const leg = (p) => [c + A * Math.sin(p), 0.06, -(kb + K * Math.pow(Math.max(0, Math.sin(p + 1.35)), 1.3)), 0.06];
      const arm = (p) => { const sn = Math.sin(p); return [0.05 - Aa * sn, 0.14 + 0.05 * (1 - sp), eb - 0.3 * sn, 0.02]; };
      P.legL = leg(ph); P.legR = leg(ph + Math.PI); P.armL = arm(ph); P.armR = arm(ph + Math.PI);
      P.lean = 0.05 + 0.3 * sp; P.tw = Math.sin(ph) * 0.3 * sp; P.sway = Math.sin(ph) * 0.02 * sp; P.head = -0.1 * sp; break;
    }
    case 'kick': {
      const kp = clampv(pl.kp ?? 0.8, 0.3, 1.1), lf = leftFoot(pl);
      const a = key(at, [[0, -0.1], [0.11, -0.5 - 0.55 * kp], [0.2, 1.2 + 0.35 * kp], [0.27, 1.55 + 0.3 * kp], [0.4, 0.3]]);
      const fl = key(at, [[0, 0.3], [0.11, 0.9 + 1.0 * kp], [0.2, 0.15], [0.27, 0.2], [0.4, 0.5]]);
      const kl = [a, 0.05, -fl, 0.05], pls = [0.12, 0.1, -0.45 - 0.2 * kp, 0.1];
      const lean = key(at, [[0, 0.05], [0.11, -0.1], [0.2, 0.1 + 0.1 * kp], [0.4, 0.15]]);
      const swing = key(at, [[0, 0], [0.11, 1], [0.2, -0.6], [0.4, 0]]);
      if (lf) { P.legL = kl; P.legR = pls; } else { P.legR = kl; P.legL = pls; }
      const sgn = lf ? -1 : 1; // arm on the kicking-leg side goes back, the other forward
      const aK = [0.1 - 0.9 * swing * 0.8, 0.6, 0.4, 0.6], aP = [0.1 + 0.9 * swing, 0.7, 0.5, 0.7];
      if (lf) { P.armL = aK; P.armR = aP; } else { P.armR = aK; P.armL = aP; }
      P.lean = lean; P.tw = sgn * key(at, [[0, 0], [0.11, 0.3], [0.22, -0.3], [0.4, 0]]); P.head = 0.2; break;
    }
    case 'throw': { const k = Math.min(1, at / 0.6); const a = Math.PI - 0.1 - k * 1.7, w = sm(at / 0.3); P.armL = [a, 0.18, 0.5 * (1 - k) + 0.3, 0.12]; P.armR = [a, 0.18, 0.5 * (1 - k) + 0.3, 0.12]; P.lean = -0.25 + k * 0.5; P.legL = [0.3, 0.1, -0.2, 0.1]; P.legR = [-0.3, 0.1, -0.12 - 0.2 * w * (1 - k), 0.1]; P.head = -0.25 * (1 - k); break; }
    case 'tackle': { P.legR = [1.05, 0.08, -0.1, 0.08]; P.legL = [-0.15, 0.1, -1.7, 0.1]; P.lean = 0.35; P.armL = [0.7, 0.8, 0.3, 0.8]; P.armR = [-0.4, 0.8, 0.3, 0.8]; P.tw = 0.2; P.head = -0.2; break; }
    case 'slide': { P.g = 0; P.pitch = -1.22; P.hipY = -0.72; P.legR = [0.2, 0.05, -0.05, 0.05]; P.legL = [0.5, 0.12, -1.7, 0.12]; P.armL = [-0.2, 0.55, 0.3, 0.55]; P.armR = [-1.3, 0.35, 0.2, 0.35]; P.lean = 0.2; P.head = -0.15; break; }
    case 'fall': { const k = sm(at / 0.3), dsd = (pl.n | 0) % 2 ? 1 : -1; P.g = 0; P.pitch = -1.15 * k; P.roll = 0.5 * dsd * k; P.hipY = -0.62 * k; P.armL = [1.5 + 0.8 * k, 0.5, 0.3, 0.5]; P.armR = [1.3 + 0.9 * k, 0.6, 0.2, 0.6]; P.legL = [0.3, 0.2, -0.7, 0.2]; P.legR = [-0.1, 0.25, -0.3, 0.25]; P.head = -0.2 * k; break; }
    case 'header': {
      const k = Math.min(1, at / 0.5); P.g = 0; P.hipY = Math.sin(k * Math.PI) * 0.42; P.pitch = lerp(-0.4, 0.3, sm((k - 0.25) / 0.4)); P.lean = 0.05;
      P.legL = [-0.5, 0.15, -1.2, 0.15]; P.legR = [-0.15, 0.18, -0.8, 0.18]; P.armL = [1.0 - 0.6 * k, 1.0, 0.4, 1.0]; P.armR = [0.9 - 0.6 * k, 1.0, 0.4, 1.0]; P.head = lerp(-0.4, 0.5, sm((k - 0.3) / 0.3)); break; }
    case 'dive': {
      const dd = pl.diveDir || 1, fx = key(at, [[0, 0.5], [0.12, 1.1], [0.35, 0.25], [0.95, 0.35], [1.25, 0.2]]);
      P.g = 0; P.roll = dd * key(at, [[0, 0], [0.1, 0.05], [0.4, 1.5], [0.95, 1.5], [1.25, 0]]);
      P.hipY = key(at, [[0, 0.96], [0.1, 0.8], [0.35, 1.0], [0.62, 0.42], [0.72, 0.2], [0.95, 0.2], [1.25, 0.96]]) - 0.96;
      const ar = key(at, [[0, 0.8], [0.12, 1.0], [0.35, 3.0], [0.95, 3.0], [1.25, 0.4]]);
      P.armL = [ar, 0.14, 0.05, 0.14]; P.armR = [ar, 0.14, 0.05, 0.14]; P.legL = [0.05, 0.14, -fx, 0.14]; P.legR = [-0.2, 0.2, -fx - 0.5, 0.2];
      P.lean = key(at, [[0, 0.2], [0.12, 0.3], [0.4, 0], [1.25, 0]]); P.head = -0.25; break; }
    case 'gkhold': { P.armL = [0.95, 0.0, 1.15, -0.45]; P.armR = [0.95, 0.0, 1.15, -0.45]; P.lean = 0.1; P.legL = [0.1, 0.12, -0.15, 0.12]; P.legR = [-0.05, 0.12, -0.12, 0.12]; P.head = 0.15; break; }
    case 'trap': { const s = Math.sin(clampv(at / 0.3, 0, 1) * Math.PI); P.legR = [0.5 * s, 0.25, -0.5 * s, 0.25]; P.legL = [-0.05, 0.1, -0.2, 0.1]; P.armL = [0.3, 0.6 * s + 0.2, 0.3, 0.3]; P.armR = [0.3, 0.6 * s + 0.2, 0.3, 0.3]; P.lean = 0.15; P.head = 0.3; break; }
    case 'gkthrow': { const k = clampv(at / 0.5, 0, 1), up = k < 0.4 ? k / 0.4 : 1 - (k - 0.4) / 0.6; P.armR = [Math.PI * (0.3 + 0.6 * up), 0.3, 0.2, 0.3]; P.armL = [0.8 * up, 0.4, 0.3, 0.4]; P.lean = -0.15 * up + 0.2 * (1 - up); P.legL = [0.3, 0.1, -0.2, 0.1]; P.legR = [-0.2, 0.1, -0.15, 0.1]; break; }
    case 'gkready': { const b = Math.sin(t * 5 + pl.n) * 0.05; P.armL = [0.65 + b, 0.75, 0.75, 0.55]; P.armR = [0.65 - b, 0.75, 0.75, 0.55]; P.legL = [0.55, 0.3, -1.05, 0.3]; P.legR = [0.45, 0.3, -1.0, 0.3]; P.lean = 0.3; P.head = -0.3; break; }
    case 'cheer': { const b = Math.abs(Math.sin(t * 8 + pl.n)); P.g = 0; P.hipY = b * 0.28; P.armL = [Math.PI * 0.88, 0.4, 0.15, 0.4]; P.armR = [Math.PI * 0.88, 0.4, 0.15, 0.4]; P.legL = [0.1, 0.1, -0.25 * (1 - b), 0.1]; P.legR = [-0.1, 0.1, -0.25 * (1 - b), 0.1]; P.lean = -0.08; break; }
    case 'sad': { P.armL = [2.5, 0.35, 2.4, -0.3]; P.armR = [2.5, 0.35, 2.4, -0.3]; P.lean = 0.28; P.head = 0.4; P.legL = [0.02, 0.1, -0.1, 0.1]; P.legR = [-0.02, 0.1, -0.1, 0.1]; break; }
    case 'skill': { const k = at / 0.5; P.spin = k * Math.PI * 2; P.legR = [0.7 * Math.sin(k * 6), 0.3, -0.35, 0.3]; P.legL = [0.1, 0.2, -0.4, 0.2]; P.armL = [0.5, 1.0, 0.3, 1.0]; P.armR = [0.5, 1.0, 0.3, 1.0]; P.lean = 0.12; break; }
    case 'stepover': { const k = at * 10; P.legR = [0.35, 0.3 + 0.45 * Math.sin(k), -0.45, 0.3]; P.legL = [0.25, 0.3 + 0.45 * Math.sin(k + 3), -0.45, 0.3]; P.armL = [0.4, 0.9, 0.3, 0.9]; P.armR = [0.4, 0.9, 0.3, 0.9]; P.lean = 0.2; break; }
    // ---------- celebrations (the kids chose these) ----------
    case 'knee': { P.g = 0; P.hipY = -0.45; P.legL = [0.02, 0.2, -1.55, 0.2]; P.legR = [0.02, 0.2, -1.55, 0.2]; P.lean = -0.4; const pump = Math.sin(t * 8) * 0.12; P.armL = [2.4 + pump, 1.0, 0.2, 1.0]; P.armR = [2.4 - pump, 1.0, 0.2, 1.0]; P.head = -0.25; P.text = pl.celebText; break; }
    case 'siu': {
      P.g = 0;
      if (at < 0.6) { const j = Math.sin(at / 0.6 * Math.PI); P.hipY = j * 0.8; P.spin = (at / 0.6) * Math.PI; P.legL = [0.4, 0.1, -1.5, 0.1]; P.legR = [0.1, 0.12, -1.1, 0.12]; P.armL = [1.2, 1.0, 0.2, 1.0]; P.armR = [1.2, 1.0, 0.2, 1.0]; P.lean = -0.1; }
      else { P.spin = Math.PI; const k = Math.min(1, (at - 0.6) / 0.12); P.hipY = -0.04 * k * (1 - Math.min(1, (at - 0.6) / 0.5)); P.legL = [0, 0.34, 0, 0.34]; P.legR = [0, 0.34, 0, 0.34]; P.armL = [0.08, 0.62, 0, 0.62]; P.armR = [0.08, 0.62, 0, 0.62]; P.lean = -0.3; P.head = -0.3; P.text = 'SIUUUU!'; P.g = 1; }
      break; }
    case 'heart': { const b = Math.sin(t * 6) * 0.05; P.armL = [2.45 + b, 0.25, 1.9, -1.0]; P.armR = [2.45 + b, 0.25, 1.9, -1.0]; P.heart = true; P.lean = -0.06; P.legL = [0.02, 0.1, -0.1, 0.1]; P.legR = [-0.02, 0.1, -0.1, 0.1]; break; }
    case 'shh': { P.armR = [2.15, -0.2, 2.5, -0.35]; P.armL = [1.0, 0.45, 2.0, -1.3]; P.text = 'Shhh...'; P.lean = 0.05; P.head = 0.2; P.legL = [0.0, 0.1, -0.1, 0.1]; P.legR = [0, 0.1, -0.1, 0.1]; break; }
    case 'mbappe': { P.armL = [0.45, 0.18, 1.2, -1.35]; P.armR = [0.5, 0.18, 1.1, -1.35]; P.lean = -0.18; P.head = -0.35; P.legL = [0, 0.16, 0, 0.16]; P.legR = [0, 0.16, 0, 0.16]; P.shades = true; P.text = '😎'; break; }
    case 'L': { const k = Math.sin(t * 9); P.g = 0; P.armL = [2.75, 0.05, 1.5, -0.4]; P.armR = [0.4, 0.55, 0.3, 0.55]; P.legL = [0.1, 0.12 + Math.max(0, k) * 0.7, -0.1, 0.1]; P.legR = [0.1, 0.12 + Math.max(0, -k) * 0.7, -0.1, 0.1]; P.hipY = Math.abs(k) * 0.07 - 0.02; P.sway = k * 0.07; P.lean = k * 0.06; P.Lsign = true; P.text = 'L'; break; }
    case 'monkey': { const k = Math.sin(t * 10); P.g = 0; P.hipY = -0.3 + Math.abs(k) * 0.12; P.legL = [0.7, 0.45, -1.2, 0.45]; P.legR = [0.7, 0.45, -1.2, 0.45]; P.armL = k > 0 ? [2.9, 0.35, 2.2, 0.0] : [0.5, 0.7, 0.35, 0.7]; P.armR = k > 0 ? [0.5, 0.7, 0.35, 0.7] : [2.9, 0.35, 2.2, 0.0]; P.lean = 0.42; P.head = 0.3; P.sway = k * 0.06; P.text = 'OOH OOH AAH!'; break; }
    case 'unicorn': { const k = Math.sin(t * 7); P.g = 0; P.hipY = Math.abs(k) * 0.3 - 0.02; P.armL = [3.05, 0.08, 0.2, 0.08]; P.armR = [0.8 + k * 0.4, 0.5, 1.1, 0.5]; P.legL = [0.55 * k, 0.1, -0.9 - 0.4 * Math.max(0, k), 0.1]; P.legR = [-0.55 * k, 0.1, -0.9 - 0.4 * Math.max(0, -k), 0.1]; P.lean = 0.15; P.horn = true; P.rainbow = true; P.text = '🦄'; break; }
  }
  return P;
}
const NUMF = ['lean', 'hipY', 'spin', 'roll', 'pitch', 'sway', 'head', 'tw', 'g'];
const FAST = { kick: 1, dive: 1, tackle: 1, header: 1, slide: 1, throw: 1 };
function blendPose(pl, P, t) {
  const old = pl._pp, dt = t - (pl._pt ?? -9);
  if (dt === 0 && pl._pq) return pl._pq; // same frame drawn twice
  pl._pt = t;
  if (!old || dt <= 0 || dt > 0.2) { pl._pp = P; pl._pq = P; return P; }
  const k = 1 - Math.exp(-dt * (pl.anim === 'run' ? 28 : FAST[pl.anim] ? 34 : 16));
  for (const f of NUMF) P[f] = lerp(old[f], P[f], k);
  for (const f of ['legL', 'legR', 'armL', 'armR']) { const a = P[f], b = old[f]; for (let i = 0; i < 4; i++) a[i] = lerp(b[i], a[i], k); }
  pl._pp = P; pl._pq = P; return P;
}
const angd = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
const FREEH = { run: 1, kick: 1, tackle: 1, gkready: 1, stepover: 1, throw: 1, gkhold: 1, header: 1 };
// torso heading leads, the legs follow a little later
function headings(pl, t) {
  const d = pl.dir || 0, dt = t - (pl._ht ?? -9);
  if (dt === 0 && pl._hT !== undefined) return;
  if (pl._hT !== undefined && dt > 0 && dt < 0.2 && FREEH[pl.anim]) { pl._hT += angd(d, pl._hT) * (1 - Math.exp(-dt * 20)); pl._hL += angd(pl._hT, pl._hL) * (1 - Math.exp(-dt * 8)); }
  else { pl._hT = d; pl._hL = d; }
  pl._ht = t;
}

// shadow sprite (soft blob for far players)
let shadowSpr = null;
function shadowSprite() {
  if (shadowSpr) return shadowSpr; const c = mk(96, 48), g = c.getContext('2d'); g.translate(48, 24); g.scale(1, 0.5);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 46); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 46, 0, TAU); g.fill(); return shadowSpr = c;
}
export const BOOTS = ['#141414', '#f5f5f5', '#ffd23d', '#ff4d6d', '#3dd6ff', '#7dff6a'];
const LIGHT = [-0.55, -0.83]; // screen direction towards the stadium light (upper left)
const LX = 0.42, LY = 0.5;    // shadow shift per metre of height (world x, y)
// tapered capsule path from a (radius ra) to b (radius rb)
function capsule(ctx, ax, ay, bx, by, ra, rb) {
  const ang = Math.atan2(by - ay, bx - ax); ctx.arc(ax, ay, ra, ang + Math.PI / 2, ang + Math.PI * 1.5, false); ctx.arc(bx, by, rb, ang - Math.PI / 2, ang + Math.PI / 2, false); ctx.closePath();
}
// limb with a muscle bulge and a lit / shaded side
function tube(ctx, a, b, ra, rb, col, dark, hi, bt, br) {
  ctx.beginPath(); capsule(ctx, a[0], a[1], b[0], b[1], ra, rb);
  if (br) { const bx = lerp(a[0], b[0], bt), by = lerp(a[1], b[1], bt); ctx.moveTo(bx + br, by); ctx.arc(bx, by, br, 0, TAU, false); }
  ctx.fillStyle = dark ? shade(col, -0.28) : col; ctx.fill();
  if (hi && !dark) {
    const dx = b[0] - a[0], dy = b[1] - a[1], Ln = Math.hypot(dx, dy) || 1; let nx = -dy / Ln, ny = dx / Ln; if (nx * LIGHT[0] + ny * LIGHT[1] < 0) { nx = -nx; ny = -ny; }
    const o = ra * 0.45, o2 = rb * 0.45;
    ctx.beginPath(); capsule(ctx, a[0] - nx * o, a[1] - ny * o, b[0] - nx * o2, b[1] - ny * o2, ra * 0.5, rb * 0.5); ctx.globalAlpha = 0.2; ctx.fillStyle = '#000'; ctx.fill();
    ctx.beginPath(); capsule(ctx, a[0] + nx * o, a[1] + ny * o, b[0] + nx * o2, b[1] + ny * o2, ra * 0.36, rb * 0.36); ctx.globalAlpha = 0.22; ctx.fillStyle = '#fff'; ctx.fill(); ctx.globalAlpha = 1;
  }
}
function smoothPath(ctx, pts, first) {
  if (first) ctx.moveTo(pts[0][0], pts[0][1]); else ctx.lineTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
}

// ---- per-player look (pl.look from looks.js; falls back to pl.skin / pl.hair) ----
const BUILD = { slim: 0.9, normal: 1, strong: 1.12 };
const HS_FALLBACK = ['short', 'crop', 'quiff', 'slick', 'buzz', 'short'];
export function lookOf(pl) {
  const lk = pl.look || (pl.d && pl.d.look), tag = lk || pl.hair;
  if (pl._L && pl._Ls === tag && pl._Lk === pl.skin) return pl._L;
  const si = clampv((lk ? lk.skin : pl.skin) ?? 1, 0, 4) | 0, n = Math.abs(pl.n | 0), skin = SKIN[si], hair = (lk && lk.hair) || pl.hair || '#2a1a10';
  const L = { skin, skinD: shade(skin, -0.2), skinH: shade(skin, 0.14), hair, hs: (lk && lk.hs) || (si >= 3 ? 'curly' : HS_FALLBACK[n % 6]), beard: (lk && lk.beard) || 'none', bc: (lk && lk.bc) || hair, u: clampv(((lk && lk.h) || 183) / 183, 0.86, 1.1), bw: BUILD[lk && lk.b] || 1, boots: (lk && lk.boots) || pl.boot || BOOTS[n % 6], boots2: lk && lk.boots2, sleeves: lk && lk.sleeves, tape: lk && lk.tape };
  pl._L = L; pl._Ls = tag; pl._Lk = pl.skin; return L;
}

// head, drawn in a frame centred on the head with +y down; fl = how far the face points to the screen right (-1..1), fa = how much it faces the camera (-1..1)
function drawHead(ctx, hr, fl, fa, L, P, kit, hiq, t) {
  const vis = clampv((fa + 0.3) / 1.1, 0, 1), hs = L.hs, hc = L.hair, skin = L.skin;
  const sg = fl >= 0 ? 1 : -1, fcx = clampv(fl, -1, 1) * hr * 0.5, fcy = hr * 0.1, frx = hr * (0.36 + 0.5 * vis), fry = hr * 0.92;
  const cap = (th, yf, ys) => { // hair covering the top / back of the head down to a hairline at yf (centre) and ys (ears)
    const R = hr * (1 + th); ctx.beginPath(); ctx.ellipse(0, 0, R * 0.95, R, 0, Math.PI, TAU, false); ctx.lineTo(R * 0.95, ys); ctx.quadraticCurveTo(fcx, 2 * yf - ys, -R * 0.95, ys); ctx.closePath(); ctx.fillStyle = hc; ctx.fill();
  };
  const yf = lerp(hr * 0.78, -hr * 0.36, vis), ys = hr * 0.12;
  const after = vis < 0.45; // hanging hair is seen in front of the back / shoulders
  const strands = (n, w, len, spread) => { ctx.strokeStyle = hc; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); for (let i = 0; i < n; i++) { const x = (i / (n - 1) - 0.5) * 2 * spread * hr, sw = Math.sin(t * 5 + i) * hr * 0.05; ctx.moveTo(x, -hr * 0.1); ctx.quadraticCurveTo(x * 1.12 + sw, hr * 0.9, x * 1.05 + sw * 2, hr * (0.9 + len)); } ctx.stroke(); };
  // back layers
  if (hs === 'afro') { ctx.fillStyle = hc; ctx.beginPath(); ctx.ellipse(0, -hr * 0.22, hr * 1.5, hr * 1.42, 0, 0, TAU); ctx.fill(); }
  if (!after) { if (hs === 'long') { ctx.fillStyle = hc; ctx.beginPath(); ctx.moveTo(-hr * 0.98, -hr * 0.1); ctx.lineTo(-hr * 1.1, hr * 2.5); ctx.lineTo(hr * 1.1, hr * 2.5); ctx.lineTo(hr * 0.98, -hr * 0.1); ctx.fill(); } else if (hs === 'dreads') strands(6, hr * 0.32, 1.25, 0.95); else if (hs === 'braids') strands(7, hr * 0.1, 2.3, 0.92); }
  // head + ears
  ctx.fillStyle = L.skinD; ctx.beginPath(); ctx.ellipse(0, 0, hr * 0.93, hr, 0, 0, TAU); ctx.fill();
  if (vis < 0.95) { ctx.beginPath(); ctx.arc(-hr * 0.93, hr * 0.12, hr * 0.2, 0, TAU); ctx.arc(hr * 0.93, hr * 0.12, hr * 0.2, 0, TAU); ctx.fill(); }
  if (vis > 0.02) { ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, hr * 0.93, hr, 0, 0, TAU); ctx.clip(); ctx.fillStyle = skin; ctx.beginPath(); ctx.ellipse(fcx - frx * 0.1, fcy - hr * 0.05, frx, fry, 0, 0, TAU); ctx.fill(); ctx.restore(); }
  // hair on top of the head
  switch (hs) {
    case 'bald': ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.ellipse(-hr * 0.25, -hr * 0.62, hr * 0.3, hr * 0.14, -0.4, 0, TAU); ctx.fill(); break;
    case 'buzz': ctx.globalAlpha = 0.72; cap(0.01, yf * 0.9, ys); ctx.globalAlpha = 1; break;
    case 'crop': cap(0.05, lerp(yf, -hr * 0.5, vis * 0.6), hr * 0.0); ctx.fillStyle = hc; ctx.fillRect(-hr * 0.9, -hr * 0.86, hr * 1.8, hr * 0.2); break;
    case 'quiff': cap(0.07, yf, ys); ctx.fillStyle = hc; ctx.beginPath(); ctx.ellipse(sg * hr * 0.2 * vis, -hr * 0.98, hr * 1.0, hr * 0.46, -sg * 0.28, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = Math.max(1, hr * 0.09); ctx.beginPath(); ctx.arc(sg * hr * 0.15 * vis, -hr * 0.92, hr * 0.7, Math.PI * 1.15, Math.PI * 1.7); ctx.stroke(); break;
    case 'slick': cap(0.06, lerp(yf, -hr * 0.5, vis), ys); ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = Math.max(1, hr * 0.1); ctx.beginPath(); ctx.arc(0, 0, hr * 0.85, Math.PI * 1.12, Math.PI * 1.7); ctx.stroke(); break;
    case 'curly': cap(0.04, yf, ys); ctx.fillStyle = hc; ctx.beginPath(); for (let i = 0; i < 7; i++) { const a = Math.PI * (1.05 + i * 0.15); ctx.moveTo(Math.cos(a) * hr * 1.0 + hr * 0.3, Math.sin(a) * hr * 1.0); ctx.arc(Math.cos(a) * hr * 1.0, Math.sin(a) * hr * 1.0, hr * 0.3, 0, TAU); } ctx.fill(); break;
    case 'afro': cap(0.1, lerp(yf, -hr * 0.45, vis), ys * 0.5); break;
    case 'long': cap(0.06, yf, ys + hr * 0.2); if (after) { ctx.fillStyle = hc; ctx.beginPath(); ctx.moveTo(-hr * 0.95, hr * 0.3); ctx.lineTo(-hr * 1.1, hr * 2.5); ctx.lineTo(hr * 1.1, hr * 2.5); ctx.lineTo(hr * 0.95, hr * 0.3); ctx.fill(); } break;
    case 'bun': cap(0.06, yf, ys); ctx.fillStyle = hc; ctx.beginPath(); ctx.arc(-fl * hr * 0.3, -hr * 1.16, hr * 0.42, 0, TAU); ctx.fill(); break;
    case 'mohawk': {
      ctx.globalAlpha = 0.5; cap(0.01, yf, ys); ctx.globalAlpha = 1; ctx.fillStyle = hc;
      const hw = Math.max(hr * 0.17, Math.abs(fl) * hr * 0.85); ctx.beginPath(); ctx.moveTo(-hw, -hr * 0.8);
      for (let i = 0; i <= 5; i++) { const x = -hw + (i / 5) * 2 * hw, y = -Math.sqrt(Math.max(0, 1 - (x / hr) * (x / hr))) * hr * 0.98; ctx.lineTo(x, y - hr * (i % 2 ? 0.8 : 1.15)); }
      ctx.lineTo(hw, -hr * 0.8); ctx.fill(); break; }
    case 'dreads': cap(0.06, yf, ys); if (after) strands(6, hr * 0.32, 1.25, 0.95); break;
    case 'braids': cap(0.03, yf, ys); if (hiq) { ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = Math.max(1, hr * 0.07); ctx.beginPath(); for (let i = -1; i <= 1; i++) { ctx.moveTo(i * hr * 0.4 + fcx * 0.4, -hr * 0.4 * vis - hr * 0.2); ctx.quadraticCurveTo(i * hr * 0.55, -hr * 0.95, i * hr * 0.3, -hr * 0.6); } ctx.stroke(); } if (after) strands(7, hr * 0.1, 2.3, 0.92); break;
    case 'headband': { cap(0.05, yf, ys); ctx.strokeStyle = L.tape || kit.alt || '#fff'; ctx.lineWidth = hr * 0.26; ctx.beginPath(); ctx.moveTo(-hr * 0.94, -hr * 0.1); ctx.quadraticCurveTo(fcx, -hr * 0.5 - hr * 0.3 * vis, hr * 0.94, -hr * 0.1); ctx.stroke(); break; }
    default: cap(0.07, yf, ys);
  }
  // face
  if (vis > 0.25 && L.beard !== 'none') {
    ctx.save(); ctx.beginPath(); ctx.ellipse(fcx - frx * 0.1, fcy - hr * 0.05, frx, fry, 0, 0, TAU); ctx.clip(); ctx.fillStyle = L.bc;
    const bd = L.beard; ctx.beginPath();
    if (bd === 'stubble') { ctx.fillStyle = shade(L.bc, -0.3); ctx.globalAlpha = 0.6; ctx.ellipse(fcx, fcy + hr * 0.5, frx, hr * 0.55, 0, 0, TAU); ctx.fill(); }
    else if (bd === 'short' || bd === 'full') { const up = bd === 'full' ? 0.05 : 0.28; ctx.globalAlpha = 0.9; ctx.ellipse(fcx, fcy + hr * 0.62, frx * (bd === 'full' ? 1.05 : 0.95), hr * (0.72 - up * 0.2), 0, 0, TAU); ctx.fill(); if (bd === 'full') { ctx.beginPath(); ctx.moveTo(fcx - frx, fcy - hr * 0.2); ctx.lineTo(fcx - frx * 0.7, fcy + hr * 0.3); ctx.lineTo(fcx - frx * 0.55, fcy - hr * 0.2); ctx.moveTo(fcx + frx, fcy - hr * 0.2); ctx.lineTo(fcx + frx * 0.7, fcy + hr * 0.3); ctx.lineTo(fcx + frx * 0.55, fcy - hr * 0.2); ctx.fill(); } }
    else if (bd === 'goatee') { ctx.globalAlpha = 0.95; ctx.ellipse(fcx, fcy + hr * 0.78, frx * 0.42, hr * 0.3, 0, 0, TAU); ctx.fill(); ctx.fillRect(fcx - frx * 0.4, fcy + hr * 0.3, frx * 0.8, hr * 0.1); }
    else if (bd === 'moustache') { ctx.globalAlpha = 0.95; ctx.fillRect(fcx - frx * 0.5, fcy + hr * 0.28, frx, hr * 0.14); }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  if (vis > 0.3 && hiq) {
    const ey = fcy - hr * 0.08, ex = frx * 0.48, er = Math.max(0.8, hr * 0.12);
    for (const sd of [-1, 1]) { const x = fcx + sd * ex; ctx.fillStyle = hr > 7 ? '#fff' : 'rgba(0,0,0,0)'; if (hr > 7) { ctx.beginPath(); ctx.ellipse(x, ey, er * 1.3, er * 1.0, 0, 0, TAU); ctx.fill(); } ctx.fillStyle = '#1b1208'; ctx.beginPath(); ctx.arc(x + fl * er * 0.5, ey, er * 0.75, 0, TAU); ctx.fill(); }
    if (hr > 6) { ctx.strokeStyle = hs === 'bald' ? L.skinD : hc; ctx.lineWidth = Math.max(1, hr * 0.08); ctx.beginPath(); ctx.moveTo(fcx - ex - er * 1.4, ey - hr * 0.22); ctx.lineTo(fcx - ex + er * 1.4, ey - hr * 0.2); ctx.moveTo(fcx + ex - er * 1.4, ey - hr * 0.2); ctx.lineTo(fcx + ex + er * 1.4, ey - hr * 0.22); ctx.stroke(); ctx.strokeStyle = 'rgba(120,40,30,0.8)'; ctx.beginPath(); ctx.arc(fcx, fcy + hr * 0.32, hr * 0.2, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke(); }
    if (P.shades) { ctx.fillStyle = '#0b0b12'; roundRect(ctx, fcx - frx * 0.95, ey - hr * 0.2, frx * 1.9, hr * 0.42, hr * 0.15); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fillRect(fcx - frx * 0.7, ey - hr * 0.13, frx * 0.4, hr * 0.07); }
  } else if (vis > 0.02 && vis <= 0.3 && hiq) { // profile: eye and nose on the facing side
    ctx.fillStyle = '#1b1208'; ctx.beginPath(); ctx.arc(sg * hr * 0.55, hr * 0.0, Math.max(0.8, hr * 0.11), 0, TAU); ctx.fill(); ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(sg * hr * 0.98, hr * 0.2, hr * 0.15, 0, TAU); ctx.fill();
  }
  if (after) { if (hs === 'dreads') strands(6, hr * 0.32, 1.25, 0.95); else if (hs === 'braids') strands(7, hr * 0.1, 2.3, 0.92); }
  if (hiq && hs !== 'bald' && hs !== 'buzz') { ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.beginPath(); ctx.ellipse(-hr * 0.3, -hr * 0.7, hr * 0.3, hr * 0.13, -0.4, 0, TAU); ctx.fill(); }
  if (P.horn) { // unicorn horn
    const hb = [hr * 0.1, -hr * 0.85]; const hg = ctx.createLinearGradient(hb[0], hb[1] - hr * 1.4, hb[0], hb[1]); hg.addColorStop(0, '#fff3a0'); hg.addColorStop(1, '#ff9ad8');
    ctx.fillStyle = hg; ctx.beginPath(); ctx.moveTo(hb[0] - hr * 0.3, hb[1] + hr * 0.1); ctx.lineTo(hb[0] + hr * 0.02, hb[1] - hr * 1.5); ctx.lineTo(hb[0] + hr * 0.38, hb[1] + hr * 0.1); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1, hr * 0.1); ctx.beginPath(); for (let i = 1; i < 4; i++) { const yy = hb[1] - hr * 0.35 * i + hr * 0.1, ww2 = hr * 0.34 * (1 - i * 0.22); ctx.moveTo(hb[0] + hr * 0.04 - ww2, yy + hr * 0.1); ctx.lineTo(hb[0] + hr * 0.04 + ww2, yy - hr * 0.1); } ctx.stroke();
  }
}

// draws one player. kit: {shirt, sleeve, shorts, socks, pattern, alt, num}
export function drawPlayer(ctx, cam, pl, t, opts = {}) {
  const base = cam.p(pl.x, pl.y, 0); const s = base[2];
  if (base[3] < 3 || base[0] < -s * 2.5 || base[0] > cam.W + s * 2.5 || base[1] < -s * 0.6 || base[1] > cam.H + s * 1.2) return;
  const P = blendPose(pl, poseFor(pl, t), t); headings(pl, t);
  const kit = pl.kit, L = lookOf(pl), skin = L.skin, hiq = s > 20, u = L.u, bw = L.bw;
  const R = cam.R, Uc = cam.U, Fc = cam.F, bx = base[0], by = base[1];
  const hT = pl._hT + P.spin, hL = pl._hL + P.spin;
  const cp = Math.cos(P.pitch), sp_ = Math.sin(P.pitch), cr = Math.cos(P.roll), sr = Math.sin(P.roll), sway = P.sway;
  // local joints of the legs (hip frame) to find where the hips must be so that the lower foot stands on the grass
  const LEG1 = 0.44 * u, LEG2 = 0.45 * u, ARM1 = 0.31 * u, ARM2 = 0.28 * u, lean = P.lean;
  const dirv = (a, b, side) => [Math.sin(a) * Math.cos(b), side * Math.sin(b), -Math.cos(a) * Math.cos(b)];
  const limb = (root, a, b, bend, b2, side, L1, L2) => {
    const d1 = dirv(a, b, side), k = [root[0] + d1[0] * L1, root[1] + d1[1] * L1, root[2] + d1[2] * L1];
    const d2 = dirv(a + bend, b2, side), e = [k[0] + d2[0] * L2, k[1] + d2[1] * L2, k[2] + d2[2] * L2]; return [root, k, e, a + bend];
  };
  const legs = [[1, P.legL], [-1, P.legR]].map(([sd, Lg]) => limb([0, sd * 0.1 * bw, 0], Lg[0], Lg[1], Lg[2], Lg[3], sd, LEG1, LEG2));
  const standH = 0.075 - Math.min(legs[0][2][2], legs[1][2][2]);
  const hip0 = 0.965 * u + P.hipY;
  const hipH = lerp(hip0, standH, clampv(P.g, 0, 1)) + (pl.z || 0);
  const airborne = hipH - standH > 0.25 || P.g < 0.5;
  // transforms: local (forward, left, up) in a frame with heading h -> screen [x, y, depth, wx, wy, wz]
  const T = (h, f, l, v) => {
    const f1 = f * cp + v * sp_, v1 = -f * sp_ + v * cp, l2 = l * cr + v1 * sr + sway, v2 = -l * sr + v1 * cr, ch = Math.cos(h), sh = Math.sin(h);
    const wx = f1 * ch - l2 * sh, wy = f1 * sh + l2 * ch, wz = hipH + v2;
    return [bx + (wx * R[0] + wy * R[1]) * s, by - (wx * Uc[0] + wy * Uc[1] + wz * Uc[2]) * s, wx * Fc[0] + wy * Fc[1] + wz * Fc[2], wx, wy, wz];
  };
  const axis = (h, f, l, v) => { const f1 = f * cp + v * sp_, v1 = -f * sp_ + v * cp, l2 = l * cr + v1 * sr, v2 = -l * sr + v1 * cr, ch = Math.cos(h), sh = Math.sin(h); const wx = f1 * ch - l2 * sh, wy = f1 * sh + l2 * ch; return [wx * R[0] + wy * R[1], -(wx * Uc[0] + wy * Uc[1] + v2 * Uc[2]), wx * Fc[0] + wy * Fc[1] + v2 * Fc[2]]; };
  // ---- spine and shoulder frames ----
  const Ls = 0.52 * u, tw = hT - hL, sinL = Math.sin(lean), cosL = Math.cos(lean);
  const spine = (q) => [q * Ls * sinL, 0, q * Ls * cosL];
  const hq = (q) => hL + clampv(tw, -1.3, 1.3) * clampv(q, 0, 1);
  const hS = hq(1);
  const chest = T(hq(0.7), spine(0.7)[0], 0, spine(0.7)[2]), waist = T(hq(0.35), spine(0.35)[0], 0, spine(0.35)[2]);
  const bodyD = waist[2];
  // ---- shadow (directional, follows the pose) ----
  const sq = Math.max(0.22, Math.abs(Uc[1]));
  if (!hiq) {
    const air = Math.max(0, hipH - 0.96 * u), sw = s * 0.62 / (1 + air * 0.5), sratio = Math.max(0.3, cam.sinP * 1.15);
    ctx.globalAlpha = 0.9 / (1 + air * 0.6); ctx.drawImage(shadowSprite(), bx - sw * 1.05 + s * 0.2, by - sw * sratio + s * 0.05, sw * 2.1, sw * 2.1 * sratio); ctx.globalAlpha = 1;
  }
  const J = {}; // joint cache for shadow + drawing
  const legJ = legs.map(([r, k, e, A], i) => { const sd = i ? -1 : 1; return { h: T(hL, r[0], r[1], r[2]), k: T(hL, k[0], k[1], k[2]), e: T(hL, e[0], e[1], e[2]), A, sd }; });
  const shB = [spine(1)[0] - 0.0, 0, spine(1)[2] - 0.06 * u];
  const armJ = [[1, P.armL], [-1, P.armR]].map(([sd, Aa]) => { const j = limb([shB[0], sd * 0.235 * bw, shB[2]], Aa[0], Aa[1], Aa[2], Aa[3], sd, ARM1, ARM2); return { h: T(hS, j[0][0], j[0][1], j[0][2]), k: T(hS, j[1][0], j[1][1], j[1][2]), e: T(hS, j[2][0], j[2][1], j[2][2]), sd }; });
  const nkB = spine(1.1), neck = T(hS, nkB[0], 0, nkB[2]);
  const hdp = lean + P.head * 0.55, hcL = [nkB[0] + 0.13 * u * Math.sin(hdp) + 0.015, 0, nkB[2] + 0.13 * u * Math.cos(hdp)], hd = T(hS, hcL[0], 0, hcL[2]);
  const toeP = (lg) => { const A = lg.A, gr = clampv((0.2 - (lg.e[5] - 0.075)) / 0.15, 0, 1) * (airborne ? 0 : 1), ang = lerp(A - 0.4, 0, gr), r = legs[lg.sd > 0 ? 0 : 1][2]; lg.fa = ang; lg.toe = T(hL, r[0] + Math.cos(ang) * 0.2, r[1], r[2] + Math.sin(ang) * 0.2 - 0.02); lg.heel = T(hL, r[0] - Math.cos(ang) * 0.075, r[1], r[2] - Math.sin(ang) * 0.075 - 0.025); };
  legJ.forEach(toeP);
  if (hiq) {
    // shadow: union of body capsules pushed along the light direction onto the grass
    ctx.save(); ctx.translate(bx, by); ctx.scale(1, sq);
    const G = (p) => { const x = p[3] + p[5] * LX, y = p[4] + p[5] * LY; return [(x * R[0] + y * R[1]) * s, -(x * Uc[0] + y * Uc[1]) * s / sq]; };
    const parts2 = [];
    for (const lg of legJ) parts2.push([G(lg.h), G(lg.k), 0.09, 0.065], [G(lg.k), G(lg.e), 0.065, 0.045], [G(lg.e), G(lg.toe), 0.05, 0.04]);
    for (const a of armJ) parts2.push([G(a.h), G(a.k), 0.055, 0.045], [G(a.k), G(a.e), 0.045, 0.04]);
    parts2.push([G(T(hL, 0, 0, 0.0)), G(chest), 0.15, 0.17], [G(chest), G(hd), 0.15, 0.1]);
    for (const [pass, k, al] of [[1.45, 1.45, 0.1], [1, 1, 0.2]]) { ctx.beginPath(); for (const [a, b, ra, rb] of parts2) { ctx.moveTo(a[0] + ra * s * k, a[1]); capsule(ctx, a[0], a[1], b[0], b[1], ra * s * k, rb * s * k); } ctx.globalAlpha = al; ctx.fillStyle = '#000'; ctx.fill(); }
    ctx.globalAlpha = 1; ctx.restore();
  }
  const parts = [], hands = [];
  const boot = L.boots, boot2 = L.boots2 || shade(boot, -0.55);
  // ---- legs ----
  for (const lg of legJ) {
    const h = lg.h, k = lg.k, e = lg.e, dep = (h[2] + e[2]) / 2 + 0.01, dark = dep > bodyD + 0.07;
    parts.push({ d: dep, f: () => {
      const m1 = [lerp(h[0], k[0], 0.62), lerp(h[1], k[1], 0.62)], mk1 = [lerp(k[0], e[0], 0.14), lerp(k[1], e[1], 0.14)], m2 = [lerp(k[0], e[0], 0.28), lerp(k[1], e[1], 0.28)];
      const ho = [lerp(h[0], k[0], 0.5), lerp(h[1], k[1], 0.5)];
      tube(ctx, ho, k, s * 0.09, s * 0.068, skin, dark, hiq, 0.3, s * 0.092);          // thigh (skin below the shorts) + knee
      tube(ctx, k, mk1, s * 0.07, s * 0.07, skin, dark, false);
      tube(ctx, mk1, e, s * 0.066, s * 0.043, kit.socks, dark, hiq, 0.28, s * 0.07);   // sock over the calf
      if (hiq) { ctx.strokeStyle = dark ? shade(kit.alt || '#fff', -0.4) : kit.alt || '#fff'; ctx.lineWidth = s * 0.026; ctx.lineCap = 'butt'; const sa = [lerp(mk1[0], e[0], 0.06), lerp(mk1[1], e[1], 0.06)], dx = e[0] - k[0], dy = e[1] - k[1], Ln = Math.hypot(dx, dy) || 1, nx = -dy / Ln * s * 0.067, ny = dx / Ln * s * 0.067; ctx.beginPath(); ctx.moveTo(sa[0] - nx, sa[1] - ny); ctx.lineTo(sa[0] + nx, sa[1] + ny); ctx.stroke();
        if (L.tape) { const tp = [lerp(k[0], e[0], 0.62), lerp(k[1], e[1], 0.62)]; ctx.strokeStyle = L.tape; ctx.lineWidth = s * 0.02; ctx.beginPath(); ctx.moveTo(tp[0] - nx * 0.8, tp[1] - ny * 0.8); ctx.lineTo(tp[0] + nx * 0.8, tp[1] + ny * 0.8); ctx.stroke(); } }
      tube(ctx, h, m1, s * 0.125, s * 0.118, kit.shorts, dark, hiq);                  // shorts leg
      ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = Math.max(1, s * 0.014); ctx.beginPath(); { const dx = m1[0] - h[0], dy = m1[1] - h[1], Ln = Math.hypot(dx, dy) || 1, nx = -dy / Ln * s * 0.118, ny = dx / Ln * s * 0.118; ctx.moveTo(m1[0] - nx, m1[1] - ny); ctx.lineTo(m1[0] + nx, m1[1] + ny); ctx.stroke(); }
      // boot: cuff, shoe, sole stripe, toe highlight
      const hl = lg.heel, tp = lg.toe, bc = dark ? shade(boot, -0.35) : boot;
      ctx.beginPath(); capsule(ctx, e[0], e[1], lerp(hl[0], tp[0], 0.15), lerp(hl[1], tp[1], 0.15), s * 0.05, s * 0.05); ctx.fillStyle = bc; ctx.fill();
      ctx.beginPath(); capsule(ctx, hl[0], hl[1], tp[0], tp[1], s * 0.05, s * 0.04); ctx.fillStyle = bc; ctx.fill();
      if (hiq) { ctx.strokeStyle = dark ? shade(boot2, -0.3) : boot2; ctx.lineWidth = Math.max(1, s * 0.02); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(hl[0], hl[1] + s * 0.035); ctx.lineTo(tp[0], tp[1] + s * 0.03); ctx.stroke();
        if (!dark) { ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(lerp(hl[0], tp[0], 0.62), lerp(hl[1], tp[1], 0.62) - s * 0.018, s * 0.015, 0, TAU); ctx.fill(); } }
    } });
  }
  // ---- arms ----
  const longSl = L.sleeves === 'long';
  for (const a of armJ) {
    const h = a.h, k = a.k, e = a.e, dep = (h[2] + k[2] + e[2]) / 3 + 0.005, dark = dep > bodyD + 0.07;
    parts.push({ d: dep, f: () => {
      const gl = pl.gloves, sl = kit.sleeve || kit.shirt;
      const wr = [lerp(k[0], e[0], 0.86), lerp(k[1], e[1], 0.86)];
      tube(ctx, k, e, s * 0.05, s * 0.04, skin, dark, false);
      if (longSl) tube(ctx, k, wr, s * 0.056, s * 0.046, sl, dark, hiq);
      const se = longSl ? k : [lerp(h[0], k[0], 0.56), lerp(h[1], k[1], 0.56)];
      tube(ctx, h, se, s * 0.075, s * (longSl ? 0.062 : 0.066), sl, dark, hiq);
      if (!longSl) tube(ctx, se, [lerp(se[0], k[0], 0.5), lerp(se[1], k[1], 0.5)], s * 0.05, s * 0.05, skin, dark, false);
      ctx.fillStyle = dark ? shade(gl || skin, -0.25) : (gl || skin); ctx.beginPath(); ctx.arc(e[0], e[1], s * (gl ? 0.068 : 0.048), 0, TAU); ctx.fill();
      if (gl) { ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1; ctx.stroke(); }
    }, hand: e });
    hands.push(e);
  }
  let head = null;
  const bodyPart = () => {
    // silhouette helper: levels [frame heading, local point, half width, half depth] -> left/right outline points
    const lv = (list) => {
      const cs = list.map(([hh, f, l, v]) => T(hh, f, l, v)); const top = cs[cs.length - 1], bot = cs[0]; let vx = top[0] - bot[0], vy = top[1] - bot[1]; const vl = Math.hypot(vx, vy) || 1; const nx = -vy / vl, ny = vx / vl;
      const Lp = [], Rp = [];
      list.forEach(([hh, f, l, v, w, d], i) => { const al = axis(hh, 0, 1, 0), af = axis(hh, 1, 0, 0), a = Math.abs(al[0] * nx + al[1] * ny), b = Math.abs(af[0] * nx + af[1] * ny), e = s * Math.max(0.03, Math.hypot(w * a, d * b)); Lp.push([cs[i][0] - nx * e, cs[i][1] - ny * e]); Rp.push([cs[i][0] + nx * e, cs[i][1] + ny * e]); });
      return { cs, Lp, Rp, nx, ny, vl };
    };
    // shorts block
    const hS0 = hL, sh = lv([[hS0, 0, 0, -0.3 * u, 0.2 * bw, 0.125], [hS0, 0, 0, -0.14 * u, 0.2 * bw, 0.13], [hS0, 0, 0, 0.06 * u, 0.17 * bw, 0.12]]);
    ctx.beginPath(); smoothPath(ctx, sh.Lp, true); ctx.lineTo(sh.Rp[0][0], sh.Rp[0][1]); smoothPath(ctx, sh.Rp, false); ctx.closePath();
    ctx.fillStyle = kit.shorts; ctx.fill();
    ctx.save(); ctx.clip(); ctx.translate(sh.cs[1][0], sh.cs[1][1]); ctx.rotate(Math.atan2(sh.ny, sh.nx)); const swh = Math.max(s * 0.25, sh.vl);
    ctx.fillStyle = 'rgba(0,0,0,0.24)'; ctx.fillRect(s * 0.04, -swh, s * 0.4, swh * 2); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(-s * 0.4, -swh, s * 0.17, swh * 2);
    ctx.fillStyle = kit.alt; ctx.globalAlpha = 0.5; ctx.fillRect(-s * 0.4, -swh * 0.55 - s * 0.02, s * 0.8, s * 0.025); ctx.globalAlpha = 1; ctx.restore();
    // shirt: hem over the shorts, waist, chest, shoulders, neck
    const lst = [[hL, ...spine(-0.2), 0.18 * bw, 0.125], [hq(0.35), ...spine(0.35), 0.165 * bw, 0.115], [hq(0.7), ...spine(0.7), 0.215 * bw, 0.135], [hS, ...spine(1.0), 0.26 * bw, 0.12], [hS, ...spine(1.1), 0.06, 0.05]];
    // spine() returns [f,l,v]; level entries need [h, f, l, v, w, d]
    const lvl = lst.map(e => e), tor = lv(lvl);
    const chestC = tor.cs[2], n = [tor.nx, tor.ny], mid = [(tor.cs[0][0] + tor.cs[3][0]) / 2, (tor.cs[0][1] + tor.cs[3][1]) / 2], hl = Math.hypot(tor.cs[3][0] - tor.cs[0][0], tor.cs[3][1] - tor.cs[0][1]) / 2;
    ctx.save(); ctx.beginPath(); smoothPath(ctx, tor.Lp, true); ctx.lineTo(tor.Rp[4][0], tor.Rp[4][1]); smoothPath(ctx, tor.Rp.slice().reverse(), false); ctx.closePath();
    ctx.fillStyle = kit.shirt; ctx.fill(); ctx.clip();
    ctx.translate(mid[0], mid[1]); ctx.rotate(Math.atan2(n[1], n[0]));
    let halfW = 0; for (let i = 0; i < 4; i++) halfW = Math.max(halfW, Math.hypot(tor.Rp[i][0] - tor.Lp[i][0], tor.Rp[i][1] - tor.Lp[i][1]) / 2);
    const top = -hl - s * 0.14, bot = hl + s * 0.06, cx = 0, left = -halfW - 4, ww = halfW * 2 + 8;
    ctx.fillStyle = kit.alt;
    if (kit.pattern === 'stripes') for (let i = -3; i <= 3; i += 2) ctx.fillRect(cx + i * halfW / 3.5 - halfW / 7, top, halfW / 3.5, bot - top);
    else if (kit.pattern === 'pinstripe') for (let i = -6; i <= 6; i += 2) ctx.fillRect(cx + i * halfW / 7, top, Math.max(1, halfW / 14), bot - top);
    else if (kit.pattern === 'hoops') for (let i = 0; i < 4; i++) ctx.fillRect(left, top + (bot - top) * (i * 2 + 1) / 8, ww, (bot - top) / 8);
    else if (kit.pattern === 'halves') ctx.fillRect(cx, top, ww, bot - top);
    else if (kit.pattern === 'sash') { ctx.beginPath(); ctx.moveTo(left, top); ctx.lineTo(left + ww * 0.35, top); ctx.lineTo(left + ww, bot); ctx.lineTo(left + ww * 0.65, bot); ctx.fill(); }
    else { ctx.fillRect(left, top, ww, (bot - top) * 0.1); }
    // lit from the upper left: shaded right side, light left edge, darker hem, soft waist
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(cx + halfW * 0.2, top, halfW * 1.3, bot - top);
    ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fillRect(left, top, halfW * 0.6 + 4, bot - top);
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(left, bot - (bot - top) * 0.16, ww, (bot - top) * 0.16);
    const ef = axis(hq(0.7), 1, 0, 0), away = ef[2] > 0.25, front = ef[2] < -0.25;
    if (s > 16) {
      if (away && pl.num != null) { const fs = s * 0.34, wsc = clampv(Math.abs(axis(hq(0.7), 0, 1, 0)[0]) * 1.25 + 0.2, 0.3, 1); ctx.save(); ctx.translate(0, -hl * 0.15); ctx.scale(wsc, 1); ctx.font = `900 ${fs}px system-ui, Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = fs * 0.12; ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.strokeText(pl.num, 0, 0); ctx.fillStyle = kit.num; ctx.fillText(pl.num, 0, 0); ctx.restore(); }
      else if (front) { ctx.fillStyle = kit.num; ctx.beginPath(); ctx.arc(cx + halfW * 0.42, top + (bot - top) * 0.4, s * 0.03, 0, TAU); ctx.fill(); ctx.fillStyle = kit.alt; ctx.globalAlpha = 0.7; ctx.fillRect(cx - s * 0.012, top + s * 0.07, s * 0.024, (bot - top) * 0.32); ctx.globalAlpha = 1; }
    }
    ctx.restore();
    // neck + collar
    const nk = tor.cs[3], nt = neck;
    tube(ctx, [nk[0], nk[1]], hd, s * 0.055, s * 0.05, L.skinD, false, false);
    if (hiq) { ctx.strokeStyle = kit.alt || '#fff'; ctx.lineWidth = s * 0.03; ctx.lineCap = 'round'; const w = s * 0.075, front2 = ef[2] < -0.1; ctx.beginPath(); ctx.moveTo(nk[0] - tor.nx * w, nk[1] - tor.ny * w); ctx.quadraticCurveTo(nk[0] + (front2 ? tor.ny : 0) * s * 0.05 * 0, nk[1] + s * (front2 ? 0.075 : 0.03), nk[0] + tor.nx * w, nk[1] + tor.ny * w); ctx.stroke(); }
    // head
    const hr = s * 0.13 * (0.98 + 0.02 * u), ux = axis(hS, 0, 0, 1), hfa = axis(hS, 1, 0, 0);
    ctx.save(); ctx.translate(hd[0], hd[1]); ctx.rotate(Math.atan2(ux[0], -ux[1]));
    drawHead(ctx, hr, hfa[0], -hfa[2], L, P, kit, hiq, t); ctx.restore();
    return hd;
  };
  parts.push({ d: bodyD, f: bodyPart, torso: true });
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
    const fs = Math.max(12, s * 0.3); ctx.font = `800 ${fs}px system-ui, Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const tw2 = ctx.measureText(opts.label).width + fs * 0.9;
    ctx.fillStyle = 'rgba(8,10,34,0.82)'; roundRect(ctx, head[0] - tw2 / 2, ty0 - fs * 0.62, tw2, fs * 1.24, fs * 0.62); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillText(opts.label, head[0], ty0 + 1);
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
