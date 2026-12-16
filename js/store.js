// Saved progress on this iPad (no accounts, nothing leaves the device).
const KEY = 'rossfc27';
const DEFAULT = {
  coins: 1500, owned: [], favClub: 'ARS', dreamXI: null, celeb: 'random', difficulty: 1, halfLen: 150,
  sound: true, voice: true, career: null, best: {}, played: 0, won: 0, packsOpened: 0, trophies: [], free: 1,
};
export const S = load();
function load() { try { return { ...DEFAULT, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { ...DEFAULT }; } }
export function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} }
export function addCoins(n) { S.coins += n; save(); }
export function own(id) { if (!S.owned.includes(id)) { S.owned.push(id); save(); return true; } return false; }
