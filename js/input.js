// Touch controls drawn on the canvas, FC Mobile style: floating joystick left, action buttons right.
// One Pad per human player. For 2 players on one iPad, each gets one half of the screen.
// Layout is in CSS pixels, sized for an iPad Pro 11in held sideways (1194 x 834) and scaled for other screens.
const DEAD = 0.12;          // stick dead zone (fraction of the stick travel)
const TAU = Math.PI * 2;
const STICK_ZONE = 0.4;     // the floating stick may start in this share of the pad's zone (the thumb side)
const idleStick = () => ({ id: null, ox: 0, oy: 0, x: 0, y: 0, cx: 0, cy: 0 });
const COL = { a: '#ff5a3c', b: '#3dd6ff', c: '#5bf06a', d: '#d96bff', s: '#ffd23d' };
const LABELS = {
  atk: { a: 'SHOOT', b: 'PASS', c: 'THROUGH', d: 'SKILL' },
  def: { a: 'TACKLE', b: 'SWITCH', c: 'PRESS', d: 'SLIDE' },
};
// cluster slots in px at scale 1, from the centre of the big button: dx towards the stick side, dy up
const SLOTS = { a: [0, 0, 56], b: [130, 0, 44], c: [92, 108, 42], d: [-8, 134, 40], s: [204, 98, 40] };

// iPad safe areas (home indicator, rounded corners) read once from CSS env() and cached per screen size
let SAFE = null, SAFE_KEY = '';
function safeInsets(W, H) {
  const key = W + 'x' + H; if (SAFE && key === SAFE_KEY) return SAFE;
  SAFE = { t: 0, r: 0, b: 0, l: 0 }; SAFE_KEY = key;
  try {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    document.body.appendChild(d); const c = getComputedStyle(d);
    SAFE = { t: parseFloat(c.paddingTop) || 0, r: parseFloat(c.paddingRight) || 0, b: parseFloat(c.paddingBottom) || 0, l: parseFloat(c.paddingLeft) || 0 };
    d.remove();
  } catch (e) { /* no DOM: keep zeros */ }
  return SAFE;
}

export class Pad {
  constructor(zone) {
    this.zone = zone; // {x0,x1} as fractions of the width
    this.stick = idleStick(); // x,y in -1..1 (screen down = +y)
    this.buttons = []; this.pressed = {}; this.held = {}; this.holdT = {}; this.released = {};
    // split screen: the right-hand pad is the mirror image (stick on the far right, buttons towards the middle)
    this.mirror = zone.x0 >= 0.45 && zone.x1 - zone.x0 < 0.75;
    this.anim = {}; this._clock = 0; this._atk = true; this._lw = 0; this._lh = 0;
    this.stickR = 62; this.stickHome = { x: 0, y: 0, r: 92 };
  }
  layout(W, H, attack) {
    this._atk = attack; this._lw = W; this._lh = H;
    const sf = safeInsets(W, H), z = this.zone;
    const x0 = z.x0 * W, x1 = z.x1 * W, single = x1 - x0 > W * 0.75;
    const k = (single ? 1 : 0.8) * Math.max(0.72, Math.min(1.3, H / 834));
    // keep clear of the screen edges and the home indicator; the middle of a split screen gets a smaller gap
    const eL = (z.x0 <= 0.001 ? 30 + sf.l : 22), eR = (z.x1 >= 0.999 ? 30 + sf.r : 22), eB = Math.max(sf.b, 12) + 34;
    const ax = this.mirror ? x0 + eL + SLOTS.a[2] * k : x1 - eR - SLOTS.a[2] * k, ay = H - eB - SLOTS.a[2] * k;
    const lbl = attack ? LABELS.atk : LABELS.def;
    this.buttons = ['a', 'b', 'c', 'd', 's'].map((key) => {
      const [dx, dy, r] = SLOTS[key]; // dx points towards the stick side, so it goes left of the big button on the right-hand pad
      return { k: key, label: key === 's' ? 'SPRINT' : lbl[key], x: ax + (this.mirror ? dx : -dx) * k, y: ay - dy * k, r: r * k, col: COL[key] };
    });
    const Rb = 92 * k; this.stickR = 62 * k;
    this.stickHome = { x: this.mirror ? x1 - eR - Rb - 24 * k : x0 + eL + Rb + 24 * k, y: H - eB - Rb - 8 * k, r: Rb };
  }
  inZone(x, W) { return x >= this.zone.x0 * W && x <= this.zone.x1 * W; }
  // is this point where the floating stick may start?
  inStickZone(x, W) {
    const x0 = this.zone.x0 * W, x1 = this.zone.x1 * W, w = (x1 - x0) * STICK_ZONE;
    return this.mirror ? x >= x1 - w : x <= x0 + w;
  }
  touchStart(id, x, y, W, H) {
    if (!this.buttons.length || this._lw !== W || (H && this._lh !== H)) this.layout(W, H || this._lh || 834, this._atk);
    let best = null, bd = 1e9;
    for (const b of this.buttons) { const d = Math.hypot(x - b.x, y - b.y) / b.r; if (d < 1.15 && d < bd) { best = b; bd = d; } }
    if (best) {
      if (this.held[best.k] === undefined) { this.pressed[best.k] = true; this.held[best.k] = id; this.holdT[best.k] = 0; }
      return true; // a second finger on a button that is already held is ignored, not turned into a stick
    }
    if (this.inStickZone(x, W) && this.stick.id === null) { this.stick = { id, ox: x, oy: y, x: 0, y: 0, cx: x, cy: y }; return true; }
    return false;
  }
  touchMove(id, x, y) {
    if (this.stick.id === id) {
      const R = this.stickR; let dx = x - this.stick.ox, dy = y - this.stick.oy; const d = Math.hypot(dx, dy);
      if (d > R) { this.stick.ox = x - dx / d * R; this.stick.oy = y - dy / d * R; dx = x - this.stick.ox; dy = y - this.stick.oy; } // the base follows a thumb that goes too far
      this.stick.x = dx / R; this.stick.y = dy / R; this.stick.cx = x; this.stick.cy = y; return true;
    }
    return false;
  }
  touchEnd(id) {
    if (this.stick.id === id) { this.stick = idleStick(); return true; }
    for (const k in this.held) if (this.held[k] === id) { this.released[k] = this.holdT[k]; delete this.held[k]; return true; }
    return false;
  }
  // let go of everything this pad is holding (lost touch, app switch, edge swipe)
  releaseAll() { for (const k in this.held) { this.released[k] = this.holdT[k]; delete this.held[k]; } this.stick = idleStick(); }
  tick(dt) { for (const k in this.held) this.holdT[k] += dt; }
  // read and clear one-shot presses
  take(k) { const v = this.pressed[k]; this.pressed[k] = false; return v; }
  takeRelease(k) { const v = this.released[k]; delete this.released[k]; return v; }
  isHeld(k) { return this.held[k] !== undefined; }
  // joystick as world vector: screen right = +x, screen up = +y (far side). Small dead zone, then full speed at ~85% of the travel.
  dir() { const m = Math.hypot(this.stick.x, this.stick.y); if (m < DEAD) return null; const mm = Math.min(1, (Math.min(1, m) - DEAD) / (0.85 - DEAD)); return { x: this.stick.x / m * mm, y: -this.stick.y / m * mm, m: mm }; }
  clear() { this.pressed = {}; this.released = {}; this.held = {}; this.stick = idleStick(); this.anim = {}; }

  // ---------- drawing ----------
  draw(ctx, attack, W, H) {
    this.layout(W, H, attack);
    const now = performance.now(), dt = this._clock ? Math.min(0.05, (now - this._clock) / 1000) : 0; this._clock = now;
    const ease = Math.min(1, dt * 22);
    for (const b of this.buttons) { const t = this.held[b.k] !== undefined ? 1 : 0, v = this.anim[b.k] || 0; this.anim[b.k] = v + (t - v) * ease; }
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    this.drawStick(ctx, now / 1000);
    for (const b of this.buttons) this.drawButton(ctx, b, this.anim[b.k] || 0, attack);
    ctx.restore();
  }
  drawStick(ctx, t) {
    const st = this.stick, act = st.id !== null, kbd = st.id === 'kb', R = this.stickR, Rb = this.stickHome.r;
    const hx = act && !kbd ? st.ox : this.stickHome.x, hy = act && !kbd ? st.oy : this.stickHome.y;
    const k = Rb / 92, m = Math.hypot(st.x, st.y), on = act && m >= DEAD;
    ctx.save(); ctx.globalAlpha = act ? 1 : 0.62 + 0.1 * Math.sin(t * 3);
    // base: dark glass disc with a white ring
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 16 * k; ctx.shadowOffsetY = 3 * k;
    ctx.fillStyle = act ? 'rgba(8,14,36,0.62)' : 'rgba(8,14,36,0.5)'; ctx.beginPath(); ctx.arc(hx, hy, Rb, 0, TAU); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.lineWidth = 4 * k; ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.beginPath(); ctx.arc(hx, hy, Rb, 0, TAU); ctx.stroke();
    ctx.lineWidth = 2 * k; ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.beginPath(); ctx.arc(hx, hy, Rb * 0.6, 0, TAU); ctx.stroke();
    // four small arrows on the base
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; ctx.save(); ctx.translate(hx + Math.cos(a) * Rb * 0.8, hy + Math.sin(a) * Rb * 0.8); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(7 * k, 0); ctx.lineTo(-5 * k, -7 * k); ctx.lineTo(-5 * k, 7 * k); ctx.closePath(); ctx.fill(); ctx.restore(); }
    // direction arrow outside the base, pointing where the player will run
    if (on) {
      const a = Math.atan2(st.y, st.x), d = Rb + 16 * k, s = 17 * k;
      ctx.save(); ctx.translate(hx + Math.cos(a) * d, hy + Math.sin(a) * d); ctx.rotate(a);
      ctx.shadowColor = '#3dd6ff'; ctx.shadowBlur = 14; ctx.fillStyle = '#8ff0ff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * k; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.6, -s * 0.85); ctx.lineTo(-s * 0.25, 0); ctx.lineTo(-s * 0.6, s * 0.85); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
    // knob
    const kx = hx + Math.max(-1, Math.min(1, st.x)) * R, ky = hy + Math.max(-1, Math.min(1, st.y)) * R, kr = 33 * k;
    const g = ctx.createRadialGradient(kx - kr * 0.35, ky - kr * 0.4, kr * 0.1, kx, ky, kr);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, on ? '#bdf3ff' : '#dfe9ff'); g.addColorStop(1, on ? '#4cc9e8' : '#9fb2dd');
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 10 * k; ctx.shadowOffsetY = 3 * k; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(kx, ky, kr, 0, TAU); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.lineWidth = 3 * k; ctx.strokeStyle = on ? '#3dd6ff' : 'rgba(255,255,255,0.9)'; ctx.stroke();
    ctx.restore();
  }
  drawButton(ctx, b, p, attack) {
    const r = b.r * (1 - 0.1 * p), big = b.k === 'a', held = this.held[b.k] !== undefined;
    ctx.save(); ctx.translate(b.x, b.y);
    // frosted dark glass: mostly opaque dark fill so grass and pitch lines never show through
    ctx.shadowColor = p > 0.02 ? b.col : 'rgba(0,0,0,0.55)'; ctx.shadowBlur = p > 0.02 ? 12 + 26 * p : 14; ctx.shadowOffsetY = p > 0.02 ? 0 : 4;
    ctx.fillStyle = 'rgba(9,15,38,0.84)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    if (p > 0.01) { ctx.globalAlpha = 0.55 * p; ctx.fillStyle = b.col; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
    const g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, 'rgba(255,255,255,0.26)'); g.addColorStop(0.5, 'rgba(255,255,255,0.03)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r - 2, 0, TAU); ctx.fill();
    ctx.lineWidth = Math.max(3, r * 0.07); ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.lineWidth = Math.max(3, r * 0.075); ctx.strokeStyle = b.col; ctx.beginPath(); ctx.arc(0, 0, r - r * 0.13, 0, TAU); ctx.stroke();
    // icon + label
    const fs = Math.max(12, r * (big ? 0.28 : 0.31)), is = r * (big ? 0.36 : 0.33);
    drawIcon(ctx, attack || b.k === 's' ? b.k : 'd' + b.k, 0, -r * 0.2, is, b.col);
    ctx.font = `900 italic ${fs}px system-ui, -apple-system, sans-serif`; ctx.lineJoin = 'round'; ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.fillStyle = '#fff';
    ctx.strokeText(b.label, 0, r * 0.5); ctx.fillText(b.label, 0, r * 0.5);
    ctx.restore();
    // power ring on SHOOT / PASS / THROUGH: fills while held (0.75 s = full, same as HOLD_FULL in match.js)
    if (attack && held && 'abc'.includes(b.k)) {
      const pw = Math.min(1, this.holdT[b.k] / 0.75), rr = b.r + 11;
      ctx.save(); ctx.translate(b.x, b.y); ctx.lineCap = 'round';
      ctx.lineWidth = 9; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.arc(0, 0, rr, 0, TAU); ctx.stroke();
      const col = pw > 0.85 ? (Math.floor(performance.now() / 90) % 2 ? '#fff35c' : '#ff9d2e') : pw > 0.5 ? '#ffd23d' : '#5bf06a';
      ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.lineWidth = 8; ctx.strokeStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, rr, -Math.PI / 2, -Math.PI / 2 + Math.max(0.02, pw) * TAU); ctx.stroke(); ctx.restore();
    }
  }
}

// white line icons drawn with paths, so they look the same on every iPad (no emoji fonts)
function drawIcon(ctx, name, cx, cy, s, col) {
  ctx.save(); ctx.translate(cx, cy); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineWidth = Math.max(3, s * 0.2);
  const arrow = (x1, y1, x2, y2, h) => { const a = Math.atan2(y2 - y1, x2 - x1); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x2 + Math.cos(a) * h * 0.3, y2 + Math.sin(a) * h * 0.3); ctx.lineTo(x2 - Math.cos(a - 0.6) * h, y2 - Math.sin(a - 0.6) * h); ctx.lineTo(x2 - Math.cos(a + 0.6) * h, y2 - Math.sin(a + 0.6) * h); ctx.closePath(); ctx.fill(); };
  switch (name) {
    case 'a': { // football
      ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill(); ctx.strokeStyle = '#16213f'; ctx.fillStyle = '#16213f'; ctx.lineWidth = Math.max(1.5, s * 0.1);
      ctx.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.4); } ctx.closePath(); ctx.fill();
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5; ctx.beginPath(); ctx.moveTo(Math.cos(a) * s * 0.4, Math.sin(a) * s * 0.4); ctx.lineTo(Math.cos(a) * s * 0.92, Math.sin(a) * s * 0.92); ctx.stroke(); }
      break; }
    case 'b': arrow(-s * 0.9, 0, s * 0.7, 0, s * 0.8); break; // PASS: straight arrow
    case 'c': { // THROUGH: ball running ahead, dashed path
      ctx.setLineDash([s * 0.3, s * 0.4]); ctx.beginPath(); ctx.moveTo(-s * 0.9, s * 0.8); ctx.quadraticCurveTo(-s * 0.1, s * 0.6, s * 0.5, -s * 0.5); ctx.stroke(); ctx.setLineDash([]);
      arrow(s * 0.38, -s * 0.2, s * 0.65, -s * 0.8, s * 0.7); break; }
    case 'd': { // SKILL: sparkle
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.quadraticCurveTo(s * 0.12, -s * 0.12, s, 0); ctx.quadraticCurveTo(s * 0.12, s * 0.12, 0, s); ctx.quadraticCurveTo(-s * 0.12, s * 0.12, -s, 0); ctx.quadraticCurveTo(-s * 0.12, -s * 0.12, 0, -s); ctx.fill(); break; }
    case 's': { // SPRINT: lightning bolt
      ctx.beginPath(); ctx.moveTo(s * 0.25, -s); ctx.lineTo(-s * 0.6, s * 0.1); ctx.lineTo(-s * 0.05, s * 0.1); ctx.lineTo(-s * 0.3, s); ctx.lineTo(s * 0.65, -s * 0.2); ctx.lineTo(s * 0.05, -s * 0.2); ctx.closePath(); ctx.fill(); break; }
    case 'da': { // TACKLE: shield
      ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.85, -s * 0.6); ctx.lineTo(s * 0.7, s * 0.2); ctx.quadraticCurveTo(s * 0.4, s * 0.75, 0, s); ctx.quadraticCurveTo(-s * 0.4, s * 0.75, -s * 0.7, s * 0.2); ctx.lineTo(-s * 0.85, -s * 0.6); ctx.closePath(); ctx.fill(); break; }
    case 'db': { // SWITCH: two arrows going opposite ways
      arrow(-s * 0.8, -s * 0.4, s * 0.8, -s * 0.4, s * 0.6); arrow(s * 0.8, s * 0.4, -s * 0.8, s * 0.4, s * 0.6); break; }
    case 'dc': { // PRESS: chase chevrons
      for (const o of [-0.45, 0.2]) { ctx.beginPath(); ctx.moveTo(o * s - s * 0.3, -s * 0.8); ctx.lineTo(o * s + s * 0.5, 0); ctx.lineTo(o * s - s * 0.3, s * 0.8); ctx.stroke(); } break; }
    case 'dd': { // SLIDE: arrow with speed lines
      arrow(-s * 0.4, s * 0.2, s * 0.8, s * 0.2, s * 0.7); ctx.lineWidth = Math.max(2, s * 0.14); ctx.beginPath(); ctx.moveTo(-s * 0.9, -s * 0.3); ctx.lineTo(-s * 0.1, -s * 0.3); ctx.moveTo(-s * 0.9, s * 0.7); ctx.lineTo(-s * 0.1, s * 0.7); ctx.stroke(); break; }
    default: ctx.beginPath(); ctx.arc(0, 0, s * 0.6, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

export function bindTouches(canvas, getPads, onTap) {
  canvas.style.touchAction = 'none'; // no scroll, no pinch, no double-tap zoom and no 300 ms tap delay on the game canvas
  const rect = () => canvas.getBoundingClientRect();
  const pos = (t) => { const r = rect(); return [t.clientX - r.left, t.clientY - r.top]; };
  const W = () => rect().width, H = () => rect().height;
  const owner = new Map(); // touch id -> pad that owns it
  const release = (id) => { const p = owner.get(id); if (p) p.touchEnd(id); owner.delete(id); };
  const releaseAll = () => { for (const id of [...owner.keys()]) release(id); for (const p of getPads()) p.releaseAll(); };
  // a finger the browser lost without telling us (iOS edge swipe, app switch): let go of anything that is not touching any more
  const sync = (e) => { const alive = new Set(); for (const t of e.touches) alive.add(t.identifier); for (const id of [...owner.keys()]) if (typeof id === 'number' && !alive.has(id)) release(id); };
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault(); sync(e);
    for (const t of e.changedTouches) {
      const [x, y] = pos(t); let used = false;
      for (const p of getPads()) if (p.inZone(x, W()) && p.touchStart(t.identifier, x, y, W(), H())) { owner.set(t.identifier, p); used = true; break; }
      if (!used && onTap) onTap(x, y);
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) { const p = owner.get(t.identifier); if (p) p.touchMove(t.identifier, ...pos(t)); } }, { passive: false });
  const end = (e) => { if (e.cancelable) e.preventDefault(); for (const t of e.changedTouches) release(t.identifier); sync(e); if (e.touches.length === 0) releaseAll(); };
  canvas.addEventListener('touchend', end, { passive: false }); canvas.addEventListener('touchcancel', end, { passive: false });
  // never leave a stick or button stuck when the page loses focus
  window.addEventListener('blur', releaseAll); window.addEventListener('pagehide', releaseAll); window.addEventListener('orientationchange', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
  // iOS: stop pinch zoom and the long-press menu
  for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // mouse + keyboard for testing on a computer
  let mdown = false;
  canvas.addEventListener('mousedown', (e) => { const [x, y] = pos(e); mdown = true; let used = false; for (const p of getPads()) if (p.inZone(x, W()) && p.touchStart('m', x, y, W(), H())) { owner.set('m', p); used = true; break; } if (!used && onTap) onTap(x, y); });
  window.addEventListener('mousemove', (e) => { if (!mdown) return; const p = owner.get('m'); if (p) p.touchMove('m', ...pos(e)); });
  window.addEventListener('mouseup', () => { mdown = false; release('m'); });
  const keys = {};
  const keyMap = { ' ': 'a', 'Enter': 'a', 'j': 'b', 'k': 'c', 'l': 'd', 'Shift': 's' };
  window.addEventListener('keydown', (e) => { if (keys[e.key]) return; keys[e.key] = true; const pad = getPads()[0]; if (!pad) return; const b = keyMap[e.key]; if (b) { pad.pressed[b] = true; pad.held[b] = 'kb' + b; pad.holdT[b] = 0; } kb(pad); });
  window.addEventListener('keyup', (e) => { keys[e.key] = false; const pad = getPads()[0]; if (!pad) return; const b = keyMap[e.key]; if (b && pad.held[b]) { pad.released[b] = pad.holdT[b]; delete pad.held[b]; } kb(pad); });
  function kb(pad) { if (pad.stick.id !== null && pad.stick.id !== 'kb') return; const x = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0), y = (keys.ArrowDown || keys.s ? 1 : 0) - (keys.ArrowUp || keys.w ? 1 : 0); if (x || y) { const m = Math.hypot(x, y); pad.stick = { id: 'kb', ox: 0, oy: 0, x: x / m, y: y / m }; } else if (pad.stick.id === 'kb') pad.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }; }
}
