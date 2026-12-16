// Touch controls drawn on the canvas, FC Mobile style: floating joystick left, action buttons right.
// One Pad per human player. For 2 players on one iPad, each gets one half of the screen.
import { roundRect } from './render.js';

export class Pad {
  constructor(zone) {
    this.zone = zone; // {x0,x1} as fractions of the width
    this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }; // x,y in -1..1
    this.buttons = []; this.pressed = {}; this.held = {}; this.holdT = {}; this.released = {};
    this.mirror = false;
  }
  layout(W, H, attack) {
    const x0 = this.zone.x0 * W, x1 = this.zone.x1 * W, w = x1 - x0, u = Math.min(W, H) / 10;
    const right = this.mirror ? (bx) => x0 + bx : (bx) => x1 - bx;
    const lbl = attack ? { a: 'SHOOT', b: 'PASS', c: 'THROUGH', d: 'SKILL' } : { a: 'TACKLE', b: 'SWITCH', c: 'PRESS', d: 'SLIDE' };
    const single = w > W * 0.75;
    const k = single ? 1 : 0.8;
    this.buttons = [
      { k: 'a', label: lbl.a, x: right(1.25 * u * k), y: H - 1.35 * u * k, r: 0.95 * u * k, col: '#ff4d4d' },
      { k: 'b', label: lbl.b, x: right(3.25 * u * k), y: H - 0.95 * u * k, r: 0.72 * u * k, col: '#3dd6ff' },
      { k: 'c', label: lbl.c, x: right(1.05 * u * k), y: H - 3.35 * u * k, r: 0.68 * u * k, col: '#7dff6a' },
      { k: 'd', label: lbl.d, x: right(2.95 * u * k), y: H - 2.85 * u * k, r: 0.6 * u * k, col: '#ffd23d' },
      { k: 's', label: 'SPRINT', x: right(4.9 * u * k), y: H - 0.85 * u * k, r: 0.62 * u * k, col: '#c77dff' },
    ];
    this.stickHome = { x: this.mirror ? x1 - 2.2 * u * k : x0 + 2.2 * u * k, y: H - 2.2 * u * k, r: 1.3 * u * k };
  }
  inZone(x, W) { return x >= this.zone.x0 * W && x <= this.zone.x1 * W; }
  touchStart(id, x, y, W) {
    for (const b of this.buttons) if (Math.hypot(x - b.x, y - b.y) < b.r * 1.15) { this.pressed[b.k] = true; this.held[b.k] = id; this.holdT[b.k] = 0; return true; }
    const sideOk = this.mirror ? x > (this.zone.x0 + (this.zone.x1 - this.zone.x0) * 0.45) * W : x < (this.zone.x0 + (this.zone.x1 - this.zone.x0) * 0.55) * W;
    if (sideOk && this.stick.id === null) { this.stick = { id, ox: x, oy: y, x: 0, y: 0, cx: x, cy: y }; return true; }
    return false;
  }
  touchMove(id, x, y) {
    if (this.stick.id === id) {
      const R = this.stickHome.r; let dx = x - this.stick.ox, dy = y - this.stick.oy; const d = Math.hypot(dx, dy);
      if (d > R) { this.stick.ox = x - dx / d * R; this.stick.oy = y - dy / d * R; dx = x - this.stick.ox; dy = y - this.stick.oy; }
      this.stick.x = dx / R; this.stick.y = dy / R; this.stick.cx = x; this.stick.cy = y; return true;
    }
    return false;
  }
  touchEnd(id) {
    if (this.stick.id === id) { this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }; return true; }
    for (const k in this.held) if (this.held[k] === id) { this.released[k] = this.holdT[k]; delete this.held[k]; return true; }
    return false;
  }
  tick(dt) { for (const k in this.held) this.holdT[k] += dt; }
  // read and clear one-shot presses
  take(k) { const v = this.pressed[k]; this.pressed[k] = false; return v; }
  takeRelease(k) { const v = this.released[k]; delete this.released[k]; return v; }
  isHeld(k) { return this.held[k] !== undefined; }
  // joystick as world vector: screen right = +x, screen up = +y (far side)
  dir() { const m = Math.hypot(this.stick.x, this.stick.y); if (m < 0.18) return null; const mm = Math.min(1, m); return { x: this.stick.x / m * mm, y: -this.stick.y / m * mm, m: mm }; }
  clear() { this.pressed = {}; this.released = {}; this.held = {}; this.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }; }

  draw(ctx, attack, W, H) {
    this.layout(W, H, attack);
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const b of this.buttons) {
      const on = this.held[b.k] !== undefined;
      ctx.globalAlpha = on ? 0.85 : 0.55; ctx.fillStyle = 'rgba(10,15,40,0.65)'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = b.col; ctx.stroke();
      ctx.globalAlpha = 0.95; ctx.fillStyle = '#fff'; ctx.font = `900 italic ${b.r * 0.34}px system-ui`; ctx.fillText(b.label, b.x, b.y);
      if (b.k === 'a' && attack && on) { const p = Math.min(1, this.holdT.a / 0.8); ctx.strokeStyle = p > 0.85 ? '#ff2' : '#fff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 6, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); ctx.stroke(); }
    }
    const h = this.stick.id !== null ? { x: this.stick.ox, y: this.stick.oy } : this.stickHome, R = this.stickHome.r;
    ctx.globalAlpha = 0.45; ctx.fillStyle = 'rgba(10,15,40,0.6)'; ctx.beginPath(); ctx.arc(h.x, h.y, R, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.globalAlpha = 0.85; ctx.fillStyle = '#e8f0ff'; ctx.beginPath(); ctx.arc(h.x + this.stick.x * R, h.y + this.stick.y * R, R * 0.42, 0, 7); ctx.fill();
    ctx.restore();
  }
}

export function bindTouches(canvas, getPads, onTap) {
  const pos = (t) => { const r = canvas.getBoundingClientRect(); return [t.clientX - r.left, t.clientY - r.top]; };
  const W = () => canvas.getBoundingClientRect().width;
  const owner = new Map();
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const [x, y] = pos(t); let used = false;
      for (const p of getPads()) if (p.inZone(x, W()) && p.touchStart(t.identifier, x, y, W())) { owner.set(t.identifier, p); used = true; break; }
      if (!used && onTap) onTap(x, y);
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) { const p = owner.get(t.identifier); if (p) p.touchMove(t.identifier, ...pos(t)); } }, { passive: false });
  const end = (e) => { e.preventDefault(); for (const t of e.changedTouches) { const p = owner.get(t.identifier); if (p) p.touchEnd(t.identifier); owner.delete(t.identifier); } };
  canvas.addEventListener('touchend', end, { passive: false }); canvas.addEventListener('touchcancel', end, { passive: false });
  // mouse + keyboard for testing on a computer
  let mdown = false;
  canvas.addEventListener('mousedown', (e) => { const [x, y] = pos(e); mdown = true; let used = false; for (const p of getPads()) if (p.inZone(x, W()) && p.touchStart('m', x, y, W())) { owner.set('m', p); used = true; break; } if (!used && onTap) onTap(x, y); });
  window.addEventListener('mousemove', (e) => { if (!mdown) return; const p = owner.get('m'); if (p) p.touchMove('m', ...pos(e)); });
  window.addEventListener('mouseup', () => { mdown = false; const p = owner.get('m'); if (p) p.touchEnd('m'); owner.delete('m'); });
  const keys = {};
  const keyMap = { ' ': 'a', 'Enter': 'a', 'j': 'b', 'k': 'c', 'l': 'd', 'Shift': 's' };
  window.addEventListener('keydown', (e) => { if (keys[e.key]) return; keys[e.key] = true; const pad = getPads()[0]; if (!pad) return; const b = keyMap[e.key]; if (b) { pad.pressed[b] = true; pad.held[b] = 'kb' + b; pad.holdT[b] = 0; } kb(pad); });
  window.addEventListener('keyup', (e) => { keys[e.key] = false; const pad = getPads()[0]; if (!pad) return; const b = keyMap[e.key]; if (b && pad.held[b]) { pad.released[b] = pad.holdT[b]; delete pad.held[b]; } kb(pad); });
  function kb(pad) { if (pad.stick.id !== null && pad.stick.id !== 'kb') return; const x = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0), y = (keys.ArrowDown || keys.s ? 1 : 0) - (keys.ArrowUp || keys.w ? 1 : 0); if (x || y) { const m = Math.hypot(x, y); pad.stick = { id: 'kb', ox: 0, oy: 0, x: x / m, y: y / m }; } else if (pad.stick.id === 'kb') pad.stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }; }
}
