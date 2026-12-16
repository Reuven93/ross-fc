// Saved progress on this iPad (no accounts, nothing leaves the device).
// v2: S.cards = { [playerId]: { ed: 0..4, xp } } (editions), S.tp = training points. S.owned stays in sync (ids only).
import { PLAYER_BY_ID } from './data.js';
export const KEY = 'rossfc27';
const DEFAULT = {
  v: 2, coins: 1500, owned: [], cards: {}, tp: 200, favClub: 'ARS', dreamXI: null, celeb: 'random', difficulty: 0, halfLen: 150, hints: 0, gfx: '3d',
  sound: true, voice: true, career: null, best: {}, played: 0, won: 0, packsOpened: 0, trophies: [], free: 1,
};
// first edition of an old card: base rating 83+ = Gold, else Silver
const startEd = (id) => (PLAYER_BY_ID[id]?.ovr >= 83 ? 2 : 1);
// bring any saved object (old v1 or new) up to v2. Never drops coins, career, trophies or the dream team.
export function migrate(raw) {
  const s = { ...JSON.parse(JSON.stringify(DEFAULT)), ...(raw && typeof raw === 'object' ? raw : {}) };
  if (!Array.isArray(s.owned)) s.owned = [];
  const fresh = !s.cards || typeof s.cards !== 'object' || s.v !== 2;
  if (fresh) s.cards = (s.cards && typeof s.cards === 'object') ? s.cards : {};
  if (!raw || raw.tp === undefined) s.tp = 200;
  for (const id of s.owned) if (!s.cards[id] && PLAYER_BY_ID[id]) s.cards[id] = { ed: startEd(id), xp: 0 };
  for (const id of Object.keys(s.cards)) if (!s.owned.includes(id)) s.owned.push(id);
  s.v = 2;
  return s;
}
export const S = load();
function load() {
  let raw = null; try { raw = JSON.parse(localStorage.getItem(KEY)); } catch { raw = null; }
  const s = migrate(raw);
  if (raw && raw.v !== 2) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }
  return s;
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }
export function addCoins(n) { S.coins += n; save(); }
// own a player: creates his card entry (ed given, or by base rating). Returns true when he was new.
export function own(id, ed) {
  if (S.cards[id]) { if (!S.owned.includes(id)) S.owned.push(id); return false; }
  S.cards[id] = { ed: ed ?? startEd(id), xp: 0 };
  if (!S.owned.includes(id)) S.owned.push(id);
  save(); return true;
}
export function addTP(n) { S.tp += n; save(); }
