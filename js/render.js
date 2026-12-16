// Camera, pitch, stadium, player puppets, ball and effects. World units are metres.
// Pitch: x 0..105 (left goal to right goal), y 0..68 (near touchline to far touchline), z up.
export const PW = 105, PH = 68;

export class Camera {
  constructor() { this.pos = [52, -30, 17]; this.tgt = [52, 30, 0]; this.f = 900; this.W = 1; this.H = 1; this.shake = 0; }
  setup(W, H) {
    this.W = W; this.H = H;
    const [cx, cy, cz] = this.pos, [tx, ty, tz] = this.tgt;
    let fx = tx - cx, fy = ty - cy, fz = tz - cz; const fl = Math.hypot(fx, fy, fz); fx /= fl; fy /= fl; fz /= fl;
    // right = fwd x up(0,0,1)
    let rx = fy, ry = -fx, rz = 0; const rl = Math.hypot(rx, ry) || 1; rx /= rl; ry /= rl;
    // up = right x fwd
    const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
    this.F = [fx, fy, fz]; this.R = [rx, ry, rz]; this.U = [ux, uy, uz];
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
}

// ---------- colour helpers ----------
export function shade(hex, amt) {
  let c = hex.replace('#', ''); if (c.length === 3) c = c.split('').map(ch => ch + ch).join('');
  const n = parseInt(c, 16); let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amt < 0) { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; } else { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
const SKIN = ['#f3d2b8', '#e0b08a', '#c68d62', '#8d5a3b', '#5b3a26'];

// ---------- stadium + pitch ----------
let crowdPat = null;
function crowdPattern(ctx) {
  if (crowdPat) return crowdPat;
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d');
  g.fillStyle = '#1b1e33'; g.fillRect(0, 0, 128, 64);
  const cols = ['#e33', '#fff', '#36f', '#fc3', '#f8c', '#3c6', '#c33', '#eee', '#999', '#f60'];
  for (let i = 0; i < 700; i++) { g.fillStyle = cols[(Math.random() * cols.length) | 0]; g.globalAlpha = 0.5 + Math.random() * 0.5; g.fillRect((Math.random() * 128) | 0, (Math.random() * 64) | 0, 2, 2); }
  crowdPat = ctx.createPattern(c, 'repeat'); return crowdPat;
}
function quad(ctx, cam, pts) {
  ctx.beginPath(); pts.forEach((q, i) => { const s = cam.p(q[0], q[1], q[2] || 0); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.closePath();
}

export function drawStadium(ctx, cam, t, excite, homeCol, awayCol) {
  const W = cam.W, H = cam.H;
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.5); sky.addColorStop(0, '#05071a'); sky.addColorStop(1, '#1a2350');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // far stand (behind y = PH) rows
  const pat = crowdPattern(ctx); const jump = excite > 0 ? Math.abs(Math.sin(t * 9)) * 3 * excite : 0;
  for (let r = 0; r < 14; r++) {
    const y0 = PH + 5 + r * 2.2, z0 = 0.8 + r * 1.5;
    quad(ctx, cam, [[-25, y0, z0], [130, y0, z0], [130, y0 + 2.2, z0 + 1.5], [-25, y0 + 2.2, z0 + 1.5]]);
    ctx.save(); ctx.fillStyle = pat; ctx.translate(r * 37, -jump * ((r % 2) ? 1 : 0.6)); ctx.fill(); ctx.restore();
    ctx.fillStyle = `rgba(0,0,0,${0.35 - r * 0.02})`; ctx.fill();
  }
  // roof + floodlights
  quad(ctx, cam, [[-25, PH + 36, 23], [130, PH + 36, 23], [130, PH + 20, 26], [-25, PH + 20, 26]]); ctx.fillStyle = '#2a2f4a'; ctx.fill();
  for (let i = 0; i < 6; i++) { const s = cam.p(-5 + i * 23, PH + 22, 25.5); const g = ctx.createRadialGradient(s[0], s[1], 1, s[0], s[1], 40 * s[2] / 10); g.addColorStop(0, 'rgba(255,255,230,0.95)'); g.addColorStop(1, 'rgba(255,255,230,0)'); ctx.fillStyle = g; ctx.fillRect(s[0] - 60, s[1] - 60, 120, 120); }
  // end stands
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? -6 : PW + 6;
    for (let r = 0; r < 8; r++) {
      const xx = x0 + side * r * 2.4, z0 = 0.8 + r * 1.6;
      quad(ctx, cam, [[xx, -10, z0], [xx, PH + 6, z0], [xx + side * 2.4, PH + 6, z0 + 1.6], [xx + side * 2.4, -10, z0 + 1.6]]);
      ctx.save(); ctx.fillStyle = pat; ctx.translate(r * 21, -jump); ctx.fill(); ctx.restore(); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fill();
    }
  }
  // surround (track)
  quad(ctx, cam, [[-30, -14], [135, -14], [135, PH + 6], [-30, PH + 6]]); ctx.fillStyle = '#1f5a2a'; ctx.fill();
  // far ad boards
  const adCols = [homeCol, '#ffffff', awayCol, '#ffcc00'];
  for (let i = 0; i < 14; i++) {
    const x = -10 + i * 9;
    quad(ctx, cam, [[x, PH + 3.5, 0], [x + 9, PH + 3.5, 0], [x + 9, PH + 3.5, 1], [x, PH + 3.5, 1]]);
    ctx.fillStyle = adCols[(i + ((t * 0.5) | 0)) % 4]; ctx.fill();
    const m = cam.p(x + 4.5, PH + 3.5, 0.5); ctx.fillStyle = i % 2 ? '#111' : '#fff'; ctx.font = `900 ${Math.max(6, m[2] * 0.7)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(i % 3 === 0 ? 'ROSS FC' : i % 3 === 1 ? 'UNICORN' : 'SUNRISE', m[0], m[1]);
  }
}

export function drawPitch(ctx, cam) {
  // grass stripes
  for (let i = 0; i < 20; i++) {
    const x0 = -6 + i * (117 / 20) - 0.0001;
    quad(ctx, cam, [[x0, -4], [x0 + 117 / 20 + 0.05, -4], [x0 + 117 / 20 + 0.05, PH + 3], [x0, PH + 3]]);
    ctx.fillStyle = i % 2 ? '#2f8f3c' : '#37a046'; ctx.fill();
  }
  const s0 = cam.p(cam.tgt[0], cam.tgt[1], 0);
  ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = Math.max(1.2, s0[2] * 0.12); ctx.lineJoin = 'round';
  const line = (pts) => { ctx.beginPath(); pts.forEach((q, i) => { const s = cam.p(q[0], q[1]); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.stroke(); };
  const arc = (cx, cy, r, a0, a1) => { const pts = []; for (let i = 0; i <= 32; i++) { const a = a0 + (a1 - a0) * i / 32; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } line(pts); };
  line([[0, 0], [PW, 0], [PW, PH], [0, PH], [0, 0]]);
  line([[PW / 2, 0], [PW / 2, PH]]);
  arc(PW / 2, PH / 2, 9.15, 0, Math.PI * 2);
  for (const side of [0, 1]) {
    const gx = side ? PW : 0, d = side ? -1 : 1;
    line([[gx, PH / 2 - 20.16], [gx + d * 16.5, PH / 2 - 20.16], [gx + d * 16.5, PH / 2 + 20.16], [gx, PH / 2 + 20.16]]);
    line([[gx, PH / 2 - 9.16], [gx + d * 5.5, PH / 2 - 9.16], [gx + d * 5.5, PH / 2 + 9.16], [gx, PH / 2 + 9.16]]);
    const a = Math.acos(5.5 / 9.15);
    if (side) arc(PW - 11, PH / 2, 9.15, Math.PI - a, Math.PI + a); else arc(11, PH / 2, 9.15, -a, a);
    const sp = cam.p(gx + d * 11, PH / 2); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(sp[0], sp[1], sp[2] * 0.22, sp[2] * 0.12, 0, 0, 7); ctx.fill();
  }
  arc(0, 0, 1, 0, Math.PI / 2); arc(PW, 0, 1, Math.PI / 2, Math.PI); arc(0, PH, 1, -Math.PI / 2, 0); arc(PW, PH, 1, Math.PI, Math.PI * 1.5);
  const c = cam.p(PW / 2, PH / 2); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(c[0], c[1], c[2] * 0.2, c[2] * 0.1, 0, 0, 7); ctx.fill();
}

// near-side ad boards are drawn after players far away but they are low, so we draw them with the pitch
export function drawNearBoards(ctx, cam, t) {
  for (let i = 0; i < 14; i++) {
    const x = -10 + i * 9;
    quad(ctx, cam, [[x, -5, 0], [x + 9, -5, 0], [x + 9, -5, 0.9], [x, -5, 0.9]]);
    ctx.fillStyle = i % 2 ? '#0b1a5c' : '#e8e8f0'; ctx.fill();
    const m = cam.p(x + 4.5, -5, 0.45); ctx.fillStyle = i % 2 ? '#7fe8ff' : '#c0102a'; ctx.font = `900 italic ${Math.max(6, m[2] * 0.6)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(i % 2 ? 'ROSS FC 27' : 'GO GUNNERS', m[0], m[1]);
  }
}

// goal frame; back = true draws net/back posts (before players), false draws front posts + crossbar
export function drawGoal(ctx, cam, side, part) {
  const gx = side ? PW : 0, d = side ? 1 : -1, y0 = PH / 2 - 3.66, y1 = PH / 2 + 3.66, h = 2.44, dep = 2.2;
  const L = (a, b) => { const p = cam.p(...a), q = cam.p(...b); ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); };
  if (part === 'back') {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
    for (let i = 0; i <= 14; i++) { const y = y0 + (y1 - y0) * i / 14; L([gx + d * dep, y, 0], [gx + d * dep, y, h * 0.8]); L([gx + d * dep, y, h * 0.8], [gx, y, h]); }
    for (let k = 0; k <= 6; k++) { const z = h * 0.8 * k / 6; L([gx + d * dep, y0, z], [gx + d * dep, y1, z]); }
    for (let k = 0; k <= 6; k++) { const xx = gx + d * dep * k / 6; L([xx, y1, 0], [xx, y1, h - 0.2 * h * k / 6]); L([xx, y0, 0], [xx, y0, h - 0.2 * h * k / 6]); }
    ctx.strokeStyle = '#ddd'; ctx.lineWidth = Math.max(2, cam.p(gx, y1, 0)[2] * 0.1);
    L([gx, y1, 0], [gx, y1, h]);
  } else {
    const s = cam.p(gx, y0, 0)[2];
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(2.5, s * 0.12); ctx.lineCap = 'round';
    L([gx, y0, 0], [gx, y0, h]); L([gx, y0, h], [gx, y1, h]);
  }
}

// ---------- player puppet ----------
// pose: {lean, hipY, spin, roll, legL:[a,b,bend], legR, armL:[a,b,bend], armR}
function poseFor(pl, t) {
  const P = { lean: 0, hipY: 0, spin: 0, roll: 0, legL: [0, 0.06, 0], legR: [0, 0.06, 0], armL: [0, 0.15, 0.3], armR: [0, 0.15, 0.3], text: null, heart: false, squat: 0 };
  const ph = pl.phase || 0, sp = Math.min(1, (pl.spd || 0) / 8);
  const at = pl.at || 0; // time in current anim
  switch (pl.anim) {
    case 'run': default: {
      if (sp < 0.05) { const b = Math.sin(t * 2 + pl.n) * 0.03; P.armL[0] = b; P.armR[0] = -b; break; }
      const sw = Math.sin(ph) * (0.25 + 0.65 * sp), kn = 0.2 + 1.2 * sp;
      P.legL = [sw, 0.05, -Math.max(0, Math.sin(ph + 1.2)) * kn]; P.legR = [-sw, 0.05, -Math.max(0, Math.sin(ph + 1.2 + Math.PI)) * kn];
      P.armL = [-sw * 0.9, 0.12, 0.9 + sp * 0.5]; P.armR = [sw * 0.9, 0.12, 0.9 + sp * 0.5];
      P.lean = 0.08 + sp * 0.2; P.hipY = -Math.abs(Math.cos(ph)) * 0.04 * sp; break;
    }
    case 'kick': { const k = Math.min(1, at / 0.35); const s = k < 0.4 ? -0.9 * (k / 0.4) : -0.9 + 2.4 * ((k - 0.4) / 0.6);
      P.legR = [s, 0.05, k < 0.5 ? -1.3 * k * 2 : -0.2]; P.legL = [0.05, 0.08, -0.1]; P.armL = [0.6, 0.7, 0.4]; P.armR = [-0.5, 0.5, 0.3]; P.lean = -0.05 + 0.15 * k; break; }
    case 'throw': { const k = Math.min(1, at / 0.6); P.armL = P.armR = [Math.PI - 0.3 - k * 1.8, 0.15, 0.8 * (1 - k)]; P.armR = [...P.armL]; P.lean = -0.2 + k * 0.35; break; }
    case 'tackle': { P.legR = [1.0, 0.1, 0]; P.legL = [-0.3, 0.05, -0.5]; P.lean = 0.25; P.armL = [0.5, 0.5, 0.4]; P.armR = [-0.4, 0.5, 0.4]; break; }
    case 'slide': { P.roll = -1.15; P.hipY = -0.65; P.legR = [1.4, 0.05, 0]; P.legL = [1.0, 0.05, -1.2]; P.armL = [-1.5, 0.6, 0.2]; P.armR = [2.4, 0.3, 0.2]; break; }
    case 'fall': { const k = Math.min(1, at / 0.3); P.roll = 1.4 * k; P.hipY = -0.75 * k; P.armL = [1.5, 0.4, 0]; P.armR = [1.3, 0.5, 0]; P.legL = [0.2, 0.1, -0.4]; P.legR = [-0.1, 0.1, 0]; break; }
    case 'header': { const k = Math.min(1, at / 0.5); const j = Math.sin(k * Math.PI); P.hipY = j * 0.45; P.lean = -0.3 + 0.7 * k; P.legL = [-0.3, 0.1, -1.2]; P.legR = [0.2, 0.1, -0.8]; P.armL = [1.2, 0.8, 0.4]; P.armR = [1.0, 0.8, 0.4]; break; }
    case 'dive': { const k = Math.min(1, at / 0.4); P.roll = (pl.diveDir || 1) * 1.3 * k; P.hipY = 0.4 * Math.sin(k * 2.2) - 0.5 * k; P.armL = P.armR = [Math.PI * 0.95, (pl.diveDir || 1) > 0 ? 0.5 : 0.2, 0.1]; P.armR = [Math.PI * 0.95, 0.3, 0.1]; P.legL = [0.1, 0.25, -0.2]; P.legR = [-0.1, 0.25, 0]; break; }
    case 'gkhold': { P.armL = [1.2, -0.2, 0.9]; P.armR = [1.2, -0.2, 0.9]; break; }
    case 'gkready': { P.armL = [0.4, 0.55, 0.6]; P.armR = [0.4, 0.55, 0.6]; P.legL = [0.2, 0.18, -0.4]; P.legR = [0.2, 0.18, -0.4]; P.hipY = -0.08; P.lean = 0.2; break; }
    case 'cheer': { const b = Math.abs(Math.sin(t * 8 + pl.n)); P.hipY = b * 0.25; P.armL = [Math.PI * 0.9, 0.35, 0.2]; P.armR = [Math.PI * 0.9, 0.35, 0.2]; break; }
    case 'sad': { P.armL = [2.6, 0.5, 2.3]; P.armR = [2.6, 0.5, 2.3]; P.lean = 0.15; break; }
    case 'skill': { const k = at / 0.5; P.spin = k * Math.PI * 2; P.legR = [0.6 * Math.sin(k * 6), 0.3, -0.3]; P.armL = [0.4, 0.9, 0.3]; P.armR = [0.4, 0.9, 0.3]; break; }
    case 'stepover': { const k = at * 10; P.legR = [0.3, 0.3 + 0.4 * Math.sin(k), -0.4]; P.legL = [0.2, 0.3 + 0.4 * Math.sin(k + 3), -0.4]; P.armL = [0.3, 0.8, 0.3]; P.armR = [0.3, 0.8, 0.3]; P.lean = 0.15; break; }
    // ---------- celebrations ----------
    case 'knee': { P.hipY = -0.42; P.legL = [0.0, 0.25, -1.55]; P.legR = [0.0, 0.25, -1.55]; P.lean = -0.45; P.armL = [1.7, 1.2, 0.1]; P.armR = [1.7, 1.2, 0.1]; P.text = pl.celebText; break; }
    case 'siu': {
      if (at < 0.6) { P.hipY = Math.sin(at / 0.6 * Math.PI) * 0.7; P.spin = (at / 0.6) * Math.PI; P.legL = [0.3, 0.1, -1.4]; P.legR = [0.1, 0.1, -1.0]; P.armL = [1.0, 0.9, 0.2]; P.armR = [1.0, 0.9, 0.2]; }
      else { P.spin = Math.PI; P.legL = [0, 0.32, 0]; P.legR = [0, 0.32, 0]; P.armL = [0.1, 0.55, 0]; P.armR = [0.1, 0.55, 0]; P.lean = -0.25; P.text = 'SIUUUU!'; }
      break; }
    case 'heart': { P.armL = [2.5, -0.3, 1.5]; P.armR = [2.5, -0.3, 1.5]; P.heart = true; P.lean = -0.05; break; }
    case 'shh': { P.armR = [2.0, -0.15, 2.4]; P.armL = [0.1, 0.2, 0.1]; P.text = 'Shhh...'; P.lean = 0.05; break; }
    case 'mbappe': { P.armL = [1.45, -0.6, 1.7]; P.armR = [1.35, -0.55, 1.7]; P.lean = -0.18; P.legL = [0, 0.14, 0]; P.legR = [0, 0.14, 0]; P.text = '😎'; break; }
    case 'L': { const k = Math.sin(t * 9); P.armL = [2.9, 0.2, 1.6]; P.armR = [0.3, 0.5, 0.2]; P.legL = [0.1, 0.1 + Math.max(0, k) * 0.7, 0]; P.legR = [0.1, 0.1 + Math.max(0, -k) * 0.7, 0]; P.hipY = Math.abs(k) * 0.06; P.text = 'L'; break; }
    case 'monkey': { const k = Math.sin(t * 10); P.hipY = -0.18 + Math.abs(k) * 0.12; P.legL = [0.6, 0.35, -1.0]; P.legR = [0.6, 0.35, -1.0]; P.armL = k > 0 ? [2.8, 0.3, 2.3] : [0.6, 1.0, 2.2]; P.armR = k > 0 ? [0.6, 1.0, 2.2] : [2.8, 0.3, 2.3]; P.lean = 0.2; P.text = 'OOH OOH AAH!'; break; }
    case 'unicorn': { const k = Math.sin(t * 7); P.hipY = Math.abs(k) * 0.3; P.armL = [3.0, 0.1, 0.3]; P.armR = [0.6, 0.6, 1.2]; P.legL = [0.5 * k, 0.1, -0.8]; P.legR = [-0.5 * k, 0.1, -0.8]; P.text = '🦄'; break; }
  }
  return P;
}

// draws one player. kit: {shirt, sleeve, shorts, socks, pattern, alt, num}
export function drawPlayer(ctx, cam, pl, t, opts = {}) {
  const base = cam.p(pl.x, pl.y, 0); const s = base[2];
  const P = poseFor(pl, t);
  const th = (pl.dir || 0) + P.spin;
  // camera horizontal axes: R (screen right) and F (into the screen), both flattened to the ground
  const Fl = Math.hypot(cam.F[0], cam.F[1]) || 1, Fx = cam.F[0] / Fl, Fy = cam.F[1] / Fl, Rx = cam.R[0], Ry = cam.R[1];
  const wfx = Math.cos(th), wfy = Math.sin(th), wlx = -Math.sin(th), wly = Math.cos(th);
  const fx = wfx * Rx + wfy * Ry, fyw = wfx * Fx + wfy * Fy; // forward: screen-right part, away-from-camera part
  const lxs = wlx * Rx + wly * Ry, lyw = wlx * Fx + wly * Fy; // left: same
  const tilt = 0.28; // depth shows slightly up on screen
  // body-frame -> screen offset (metres) [sx, sy(up), depth]
  const B = (f, l, u) => [f * fx + l * lxs, u + (f * fyw + l * lyw) * tilt, f * fyw + l * lyw];
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(base[0], base[1], s * 0.45, s * 0.16, 0, 0, 7); ctx.fill();
  const hip = 0.95 + P.hipY + (pl.z || 0);
  const lean = P.lean;
  // torso endpoints
  const shU = hip + 0.5 * Math.cos(lean), shF = 0.5 * Math.sin(lean);
  const limb = (root, a, b, bend, side, L1, L2) => {
    const dir = (aa) => [Math.sin(aa) * Math.cos(b), side * Math.sin(b), -Math.cos(aa) * Math.cos(b)];
    const d1 = dir(a), k = [root[0] + d1[0] * L1, root[1] + d1[1] * L1, root[2] + d1[2] * L1];
    const d2 = dir(a + bend), e = [k[0] + d2[0] * L2, k[1] + d2[1] * L2, k[2] + d2[2] * L2];
    return [root, k, e];
  };
  const kit = pl.kit;
  const legs = [['L', 1, P.legL], ['R', -1, P.legR]].map(([n, sd, L]) => ({ n, sd, j: limb([0, sd * 0.1, hip], L[0], L[1], L[2], sd, 0.47, 0.47) }));
  // arms bend forward (elbow), legs bend back (knee)
  const roll = P.roll * (fx >= 0 ? 1 : -1);
  const toS = (q) => { const b = B(q[0], q[1], q[2]); const rx = b[0], ry = b[1] - 0.6; const cr = Math.cos(roll), sr = Math.sin(roll);
    const X = rx * cr - ry * sr, Y = rx * sr + ry * cr + 0.6; return [base[0] + X * s, base[1] - Y * s, b[2]]; };
  const seg = (a, b, w, col) => { ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, w * s); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
  const parts = [];
  for (const lg of legs) {
    const [h, k, e] = lg.j.map(toS); const dep = h[2] + 0.01;
    parts.push({ d: dep, f: () => {
      const dark = dep > 0.02 ? -0.18 : 0;
      seg(h, k, 0.17, shade(kit.shorts, dark)); // thigh (shorts top)
      const mid = [(h[0] + k[0]) / 2, (h[1] + k[1]) / 2]; seg(mid, k, 0.13, shade(SKIN[pl.skin ?? 1], dark));
      seg(k, e, 0.13, shade(kit.socks, dark));
      ctx.fillStyle = pl.boot || '#111'; ctx.beginPath(); ctx.ellipse(e[0] + (e[0] - k[0]) * 0.1 + fx * s * 0.06, e[1], s * 0.1, s * 0.055, 0, 0, 7); ctx.fill();
    } });
  }
  for (const am of [{ n: 'L', sd: 1 }, { n: 'R', sd: -1 }]) {
    const a3 = limb([shF, am.sd * 0.19, shU - 0.04], (am.n === 'L' ? P.armL : P.armR)[0], (am.n === 'L' ? P.armL : P.armR)[1], (am.n === 'L' ? P.armL : P.armR)[2], am.sd, 0.3, 0.28);
    const [h, k, e] = a3.map(toS); const dep = h[2];
    parts.push({ d: dep, f: () => { const dark = dep > 0.02 ? -0.18 : 0; seg(h, k, 0.13, shade(kit.sleeve || kit.shirt, dark)); seg(k, e, 0.1, shade(SKIN[pl.skin ?? 1], dark));
      ctx.fillStyle = shade(pl.gloves || SKIN[pl.skin ?? 1], dark); ctx.beginPath(); ctx.arc(e[0], e[1], s * 0.055, 0, 7); ctx.fill(); }, hand: e });
  }
  // torso
  const tor = () => {
    const hl = toS([0, 0.13, hip + 0.02]), hr = toS([0, -0.13, hip + 0.02]), sl = toS([shF, 0.2, shU]), sr = toS([shF, -0.2, shU]);
    ctx.save(); ctx.beginPath(); ctx.moveTo(hl[0], hl[1]); ctx.lineTo(sl[0], sl[1]); ctx.lineTo(sr[0], sr[1]); ctx.lineTo(hr[0], hr[1]); ctx.closePath();
    const front = Math.abs(lxs); const cx = (hl[0] + hr[0] + sl[0] + sr[0]) / 4; const halfW = Math.max(Math.abs(sl[0] - sr[0]) / 2, s * 0.13);
    // thicken side view
    if (front < 0.4) { ctx.moveTo(cx - halfW, hl[1]); ctx.lineTo(cx - halfW, sl[1]); ctx.lineTo(cx + halfW, sr[1]); ctx.lineTo(cx + halfW, hr[1]); }
    ctx.fillStyle = kit.shirt; ctx.fill(); ctx.clip();
    const top = Math.min(sl[1], sr[1]) - 3, bot = Math.max(hl[1], hr[1]) + 3, left = cx - halfW - 4, w = halfW * 2 + 8;
    ctx.fillStyle = kit.alt;
    if (kit.pattern === 'stripes') for (let i = -3; i <= 3; i += 2) ctx.fillRect(cx + i * halfW / 3.5 - halfW / 7, top, halfW / 3.5, bot - top);
    else if (kit.pattern === 'pinstripe') for (let i = -6; i <= 6; i += 2) ctx.fillRect(cx + i * halfW / 7, top, Math.max(1, halfW / 14), bot - top);
    else if (kit.pattern === 'hoops') for (let i = 0; i < 4; i++) ctx.fillRect(left, top + (bot - top) * (i * 2 + 1) / 8, w, (bot - top) / 8);
    else if (kit.pattern === 'halves') ctx.fillRect(cx, top, w, bot - top);
    else if (kit.pattern === 'sash') { ctx.beginPath(); ctx.moveTo(left, top); ctx.lineTo(left + w * 0.35, top); ctx.lineTo(left + w, bot); ctx.lineTo(left + w * 0.65, bot); ctx.fill(); }
    else { ctx.fillRect(left, top, w, (bot - top) * 0.12); }
    // number on back / small badge on front
    const facingAway = fyw > 0.3;
    if (s > 9) {
      if (facingAway && pl.num != null) { ctx.fillStyle = kit.num; ctx.font = `900 ${s * 0.3}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(pl.num, cx, (top + bot) / 2); }
      else if (fyw < -0.3) { ctx.fillStyle = kit.num; ctx.beginPath(); ctx.arc(cx + halfW * 0.4, top + (bot - top) * 0.3, s * 0.035, 0, 7); ctx.fill(); }
    }
    ctx.restore();
    // shorts block
    ctx.fillStyle = kit.shorts; ctx.beginPath(); ctx.ellipse((hl[0] + hr[0]) / 2, (hl[1] + hr[1]) / 2 + s * 0.04, Math.max(Math.abs(hl[0] - hr[0]) / 2 + s * 0.04, s * 0.12), s * 0.09, 0, 0, 7); ctx.fill();
    // head
    const nk = toS([shF * 1.15, 0, shU + 0.08]), hd = toS([shF * 1.25, 0, shU + 0.22]);
    seg(nk, hd, 0.09, SKIN[pl.skin ?? 1]);
    ctx.fillStyle = SKIN[pl.skin ?? 1]; ctx.beginPath(); ctx.arc(hd[0], hd[1], s * 0.12, 0, 7); ctx.fill();
    ctx.fillStyle = pl.hair || '#2a1a10'; ctx.beginPath();
    if (fyw > 0.3) ctx.arc(hd[0], hd[1], s * 0.122, 0, 7);
    else ctx.arc(hd[0] - fx * s * 0.02, hd[1] - s * 0.02, s * 0.122, Math.PI * 1.05, Math.PI * 1.95 + (fx < 0 ? 0 : 0.3));
    ctx.fill();
    if (fyw < 0.3 && s > 14) { // face
      ctx.fillStyle = '#111'; const ex = hd[0] + fx * s * 0.04, ey = hd[1] - s * 0.01;
      if (Math.abs(fx) < 0.6) { ctx.fillRect(ex - s * 0.045, ey, s * 0.022, s * 0.022); ctx.fillRect(ex + s * 0.025, ey, s * 0.022, s * 0.022); }
      else ctx.fillRect(ex + fx * s * 0.04, ey, s * 0.022, s * 0.022);
    }
    return hd;
  };
  parts.push({ d: 0, f: tor, torso: true });
  parts.sort((a, b) => b.d - a.d);
  let head = null;
  for (const p of parts) { const r = p.f(); if (p.torso) head = r; }
  // celebration overlays
  if (P.heart) { const hd = head; heartAt(ctx, hd[0], hd[1] - s * 0.55, s * 0.32); }
  if (P.text && s > 8) bubble(ctx, head[0], head[1] - s * 0.75, P.text, s);
  if (opts.label) { ctx.font = `800 ${Math.max(11, s * 0.32)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillStyle = 'rgba(0,0,0,0.55)'; const tw = ctx.measureText(opts.label).width; ctx.fillRect(head[0] - tw / 2 - 4, head[1] - s * 0.45 - Math.max(11, s * 0.32) - 2, tw + 8, Math.max(11, s * 0.32) + 4); ctx.fillStyle = '#fff'; ctx.fillText(opts.label, head[0], head[1] - s * 0.45); }
}
function heartAt(ctx, x, y, r) {
  ctx.fillStyle = '#ff3d7f'; ctx.beginPath(); ctx.moveTo(x, y + r * 0.9);
  ctx.bezierCurveTo(x - r * 1.4, y - r * 0.1, x - r * 0.6, y - r * 1.1, x, y - r * 0.35);
  ctx.bezierCurveTo(x + r * 0.6, y - r * 1.1, x + r * 1.4, y - r * 0.1, x, y + r * 0.9); ctx.fill();
}
function bubble(ctx, x, y, txt, s) {
  const fs = Math.max(14, s * 0.45); ctx.font = `900 italic ${fs}px system-ui`; const w = ctx.measureText(txt).width + fs;
  ctx.fillStyle = 'rgba(255,255,255,0.95)'; roundRect(ctx, x - w / 2, y - fs * 1.4, w, fs * 1.5, fs * 0.5); ctx.fill();
  ctx.fillStyle = '#1a1030'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y - fs * 0.65);
}
export function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// marker ring under a player
export function drawMarker(ctx, cam, x, y, col, t) {
  const p = cam.p(x, y, 0); const r = p[2] * (0.75 + Math.sin(t * 6) * 0.05);
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, p[2] * 0.1); ctx.beginPath(); ctx.ellipse(p[0], p[1], r, r * 0.38, 0, 0, 7); ctx.stroke();
  // arrow above
  ctx.fillStyle = col; const ay = p[1] - p[2] * 2.65; ctx.beginPath(); ctx.moveTo(p[0] - p[2] * 0.22, ay - p[2] * 0.25); ctx.lineTo(p[0] + p[2] * 0.22, ay - p[2] * 0.25); ctx.lineTo(p[0], ay); ctx.fill();
}

export function drawBall(ctx, cam, b, t) {
  const sh = cam.p(b.x, b.y, 0), p = cam.p(b.x, b.y, b.z + 0.11);
  const r = Math.max(3.5, p[2] * 0.2);
  ctx.fillStyle = `rgba(0,0,0,${0.35 / (1 + b.z * 0.4)})`; ctx.beginPath(); ctx.ellipse(sh[0], sh[1], r * 1.1, r * 0.45, 0, 0, 7); ctx.fill();
  const g = ctx.createRadialGradient(p[0] - r * 0.35, p[1] - r * 0.35, r * 0.1, p[0], p[1], r);
  g.addColorStop(0, '#bfe4ff'); g.addColorStop(0.5, '#2f7bff'); g.addColorStop(1, '#0a2a8a');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 7); ctx.fill();
  // spinning white panels
  const rot = b.spinA || 0; ctx.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 3; i++) { const a = rot + i * 2.1; const px = p[0] + Math.cos(a) * r * 0.5, py = p[1] + Math.sin(a) * r * 0.5; ctx.beginPath(); ctx.arc(px, py, r * 0.25, 0, 7); ctx.fill(); }
  // trail on fast shots
  if (b.trail && b.trail.length > 1) {
    ctx.strokeStyle = 'rgba(160,220,255,0.5)'; ctx.lineWidth = r * 1.1; ctx.lineCap = 'round'; ctx.beginPath();
    b.trail.forEach((q, i) => { const s = cam.p(q[0], q[1], q[2] + 0.11); i ? ctx.lineTo(s[0], s[1]) : ctx.moveTo(s[0], s[1]); }); ctx.stroke();
  }
}

// ---------- particles (confetti / fireworks) ----------
export class FX {
  constructor() { this.parts = []; }
  confetti(W, H, cols) { for (let i = 0; i < 160; i++) this.parts.push({ x: Math.random() * W, y: -20 - Math.random() * H * 0.5, vx: (Math.random() - 0.5) * 60, vy: 80 + Math.random() * 120, c: cols[i % cols.length], r: Math.random() * 6, life: 4 + Math.random() * 2, k: 'c' }); }
  firework(x, y, col) { for (let i = 0; i < 60; i++) { const a = Math.random() * 7, v = 80 + Math.random() * 200; this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: col, life: 1.2 + Math.random() * 0.6, k: 'f' }); } }
  step(dt) { for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; if (p.k === 'f') { p.vy += 120 * dt; p.vx *= 0.98; } else p.r += dt * 6; } this.parts = this.parts.filter(p => p.life > 0); }
  draw(ctx) { for (const p of this.parts) { ctx.globalAlpha = Math.min(1, p.life); ctx.fillStyle = p.c; if (p.k === 'c') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillRect(-4, -2, 8, 4); ctx.restore(); } else ctx.fillRect(p.x - 2, p.y - 2, 4, 4); } ctx.globalAlpha = 1; }
}
