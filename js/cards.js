// Card editions: Bronze < Silver < Gold < Rare Gold < Ultimate. Each edition boosts ovr and all six stats.
import { PLAYER_BY_ID } from './data.js';
import { S, save, own } from './store.js';

export const EDITIONS = [
  { name: 'Bronze', em: '🥉', boost: 0, cls: 'ed0' },
  { name: 'Silver', em: '🥈', boost: 2, cls: 'ed1' },
  { name: 'Gold', em: '🥇', boost: 4, cls: 'ed2' },
  { name: 'Rare Gold', em: '✨', boost: 7, cls: 'ed3' },
  { name: 'Ultimate', em: '💎', boost: 10, cls: 'ed4' },
];
export const MAX_ED = EDITIONS.length - 1;
export const XP_NEED = [100, 200, 350, 600]; // XP to go from edition i to i+1
export const TP_PACK = { tp: 100, cost: 300 }; // buy 100 ⚡ for 300 🪙
const STATS = ['ovr', 'pac', 'sho', 'pas', 'dri', 'def', 'phy'];

// edition of a card by base rating, for players we have no entry for (opponents)
export const edByOvr = (p) => (p.ovr >= 75 ? 2 : p.ovr >= 65 ? 1 : 0);
// owned card, or a base-club player not owned yet (Bronze, 0 xp, can be trained). null = not yours.
export function cardOf(id) {
  const c = S.cards[id]; if (c) return c;
  const p = PLAYER_BY_ID[id]; return p && p.club === S.favClub ? { ed: 0, xp: 0, base: true } : null;
}
export const isMine = (id) => !!cardOf(id);
export const needOf = (id) => { const c = cardOf(id); return c && c.ed < MAX_ED ? XP_NEED[c.ed] : 0; };
// new player object with the edition boost (keeps id, look, everything else)
export function boosted(p, ed) {
  const e = ed ?? p.ed ?? cardOf(p.id)?.ed ?? 0;
  const base = PLAYER_BY_ID[p.id] || p; const b = EDITIONS[e].boost;
  const o = { ...p, ed: e };
  for (const k of STATS) o[k] = Math.min(99, base[k] + b);
  return o;
}
// make sure a trainable card has an entry (base-club players get one the first time)
function entry(id) { if (!S.cards[id]) { const c = cardOf(id); if (!c) return null; own(id, c.ed); } return S.cards[id]; }
// add XP (capped at the amount needed for the next edition). Returns the XP really added.
export function addXP(id, n) {
  const c = entry(id); if (!c || c.ed >= MAX_ED) return 0;
  const need = XP_NEED[c.ed]; const add = Math.max(0, Math.min(n, need - c.xp));
  c.xp += add; save(); return add;
}
export const canUpgrade = (id) => { const c = cardOf(id); return !!c && c.ed < MAX_ED && c.xp >= XP_NEED[c.ed]; };
// move training points from the pool into a card; amt 'max' = as much as fits
export function train(id, amt) {
  const c = cardOf(id); if (!c || c.ed >= MAX_ED) return 0;
  const room = XP_NEED[c.ed] - c.xp; const n = Math.min(amt === 'max' ? 1e9 : amt, S.tp, room);
  if (n <= 0) return 0;
  S.tp -= n; addXP(id, n); save(); return n;
}
export function buyTP() { if (S.coins < TP_PACK.cost) return false; S.coins -= TP_PACK.cost; S.tp += TP_PACK.tp; save(); return true; }
export function upgrade(id) {
  if (!canUpgrade(id)) return false;
  const c = entry(id); c.ed++; c.xp = 0; save(); return true;
}
// a pack card: new -> create at that edition; higher edition -> UPGRADED; else +100 XP. Returns 'new' | 'up' | 'xp'
export function packCard(id, ed) {
  const c = S.cards[id];
  if (!c) { own(id, ed); return 'new'; }
  if (ed > c.ed) { c.ed = ed; c.xp = 0; save(); return 'up'; }
  addXP(id, 100); return 'xp';
}
// all cards I can play and train: owned + the base club, best first
export function myPlayers() {
  const ids = new Set([...Object.keys(S.cards), ...Object.keys(PLAYER_BY_ID).filter(id => PLAYER_BY_ID[id].club === S.favClub)]);
  return [...ids].filter(id => PLAYER_BY_ID[id]).map(id => boosted(PLAYER_BY_ID[id])).sort((a, b) => b.ovr - a.ovr || b.ed - a.ed);
}
