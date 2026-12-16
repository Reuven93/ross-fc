// Clubs, players and cards. Real names for private family use only.
import { PL_CLUBS } from './data-pl.js';
import { UCL_CLUBS, ICONS } from './data-ucl.js';
import { lookFor } from './looks.js';

const KEYS = ['name', 'pos', 'num', 'ovr', 'pac', 'sho', 'pas', 'dri', 'def', 'phy', 'skin', 'hair'];
export const toPlayer = (a, club) => { const o = {}; KEYS.forEach((k, i) => o[k] = a[i]); o.club = club; o.id = `${club}:${o.name}`; o.skin = Math.max(0, Math.min(4, o.skin | 0)); o.look = lookFor(o); return o; };

// ---- normalise the raw club files: one club per player, unique ids, unique shirt numbers, 2 keepers ----
// Players listed in two clubs (summer 2025 moves/loans). Where it is not listed here, the first club in file order (PL before UCL) wins.
const KEEP_CLUB = {
  'Eberechi Eze': 'ARS', 'Illia Zabarnyi': 'PSG', 'Bryan Mbeumo': 'MUN', 'Yoane Wissa': 'NEW', 'Pervis Estupiñán': 'MIL',
  'João Pedro': 'CHE', 'James Trafford': 'MCI', 'Florentino Luís': 'BUR', 'Jamie Gittens': 'CHE', 'Nicolas Jackson': 'BAY',
  'Walter Benítez': 'PSV', 'Noah Okafor': 'LEE', 'Manuel Akanji': 'INT', 'Nico González': 'ATM', 'Matheus Cunha': 'MUN',
  'Anthony Elanga': 'NEW', 'Reinildo Mandava': 'SUN', 'Granit Xhaka': 'SUN',
};
// back-up keepers for clubs that lose their second keeper in the clean-up
const EXTRA_GK = {
  BUR: ['Bartosz Białkowski', 'GK', 30, 70, 66, 66, 64, 70, 40, 68, 0, '#3b2a1a'],
  CRY: ['Remi Matthews', 'GK', 31, 70, 66, 66, 64, 70, 40, 68, 0, '#3b2a1a'],
};
function normalise(raw) {
  const home = new Map();
  for (const c of raw) for (const a of c.players) { const k = KEEP_CLUB[a[0]]; if (!home.has(a[0])) home.set(a[0], k || c.id); }
  for (const [n, k] of Object.entries(KEEP_CLUB)) if (!raw.some(c => c.id === k && c.players.some(a => a[0] === n))) home.set(n, null); // safety: keep-club lacks him, fall back to first seen
  const firstSeen = new Map(); for (const c of raw) for (const a of c.players) if (!firstSeen.has(a[0])) firstSeen.set(a[0], c.id);
  return raw.map(c => {
    const rows = c.players.filter(a => (home.get(a[0]) || firstSeen.get(a[0])) === c.id).map(a => a.slice());
    if (rows.filter(a => a[1] === 'GK').length < 2 && EXTRA_GK[c.id]) rows.push(EXTRA_GK[c.id].slice());
    // unique names inside a club (ids are club:name)
    const names = new Set(); const uniq = rows.filter(a => !names.has(a[0]) && names.add(a[0]));
    // unique shirt numbers: the higher-rated player keeps his number, the other gets the next free one from 30 up
    const used = new Set(); const sorted = [...uniq].sort((x, y) => y[3] - x[3]);
    for (const a of sorted) { if (used.has(a[2]) || !(a[2] >= 1 && a[2] <= 99)) { let n = 30; while (used.has(n)) n++; a[2] = n; } used.add(a[2]); }
    return { ...c, players: uniq };
  });
}
export const CLUBS = normalise([...PL_CLUBS, ...UCL_CLUBS]).map(c => ({ ...c, players: c.players.map(a => toPlayer(a, c.id)) }));
export const ICON_CLUB = { id: 'ICN', name: 'Icons', short: 'ICN', league: 'ICON', kit: { home: { shirt: '#f5f0e0', sleeve: '#f5f0e0', shorts: '#1a1a1a', socks: '#f5f0e0', pattern: 'plain', alt: '#c9a227', num: '#1a1a1a' }, away: { shirt: '#1a1a1a', sleeve: '#1a1a1a', shorts: '#1a1a1a', socks: '#1a1a1a', pattern: 'plain', alt: '#c9a227', num: '#c9a227' } }, gk: '#c9a227', badge: { bg: '#1a1a1a', fg: '#c9a227', ring: '#c9a227' } };
export const ICON_PLAYERS = ICONS.map(a => toPlayer(a, 'ICN'));
export const ALL_PLAYERS = [...CLUBS.flatMap(c => c.players), ...ICON_PLAYERS];
export const PLAYER_BY_ID = Object.fromEntries(ALL_PLAYERS.map(p => [p.id, p]));
export const club = (id) => id === 'ICN' ? ICON_CLUB : CLUBS.find(c => c.id === id);
export const PL = CLUBS.filter(c => c.league === 'PL');
export const UCL_OTHERS = CLUBS.filter(c => c.league === 'UCL');

// position groups for the 4-3-3 slots: GK, LB, CB, CB, RB, CM, CDM, CM, LW, ST, RW
export const SLOT_POS = ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'CDM', 'CM', 'LW', 'ST', 'RW'];
const FITS = { GK: ['GK'], LB: ['LB', 'LWB', 'CB', 'RB'], RB: ['RB', 'RWB', 'CB', 'LB'], CB: ['CB', 'LB', 'RB', 'CDM'], CDM: ['CDM', 'CM', 'CB'], CM: ['CM', 'CDM', 'CAM'], CAM: ['CAM', 'CM'], LW: ['LW', 'LM', 'RW', 'ST', 'CAM'], RW: ['RW', 'RM', 'LW', 'ST', 'CAM'], ST: ['ST', 'CF', 'LW', 'RW', 'CAM'] };
export const fits = (slot, pos) => (FITS[slot] || [slot]).indexOf(pos);

// best 11 from a list of players
export function bestXI(players) {
  const used = new Set(), xi = [];
  for (const slot of SLOT_POS) {
    let best = null, bs = -1e9;
    for (const p of players) { if (used.has(p.id)) continue; const f = fits(slot, p.pos); const s = f < 0 ? p.ovr - 30 : p.ovr - f * 4; if (slot === 'GK' && p.pos !== 'GK') continue; if (slot !== 'GK' && p.pos === 'GK') continue; if (s > bs) { bs = s; best = p; } }
    if (best) { used.add(best.id); xi.push(best); }
  }
  return xi;
}
export const teamRating = (xi) => Math.round(xi.reduce((a, p) => a + p.ovr, 0) / xi.length);

// kits: pick the away kit if colours clash
function colDist(a, b) { const n = (h) => { const c = parseInt(h.replace('#', '').padEnd(6, '0').slice(0, 6), 16); return [(c >> 16) & 255, (c >> 8) & 255, c & 255]; }; const x = n(a), y = n(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); }
export function pickKits(home, away) {
  const h = home.kit.home; let a = away.kit.home;
  if (colDist(h.shirt, a.shirt) < 140 || colDist(h.shorts, a.shorts) + colDist(h.shirt, a.shirt) < 220) a = away.kit.away;
  if (colDist(h.shirt, a.shirt) < 110) a = { ...a, shirt: '#f2f2f2', sleeve: '#f2f2f2', num: '#111' };
  return [h, a];
}
// build a match team object
export function makeTeam(c, xi, kit, nameOverride) {
  return { id: c.id, name: nameOverride || c.name, short: c.short, kit, gk: c.gk, badge: c.badge, players: xi.map(p => ({ ...p })) };
}

export const tier = (p) => p.club === 'ICN' ? 'icon' : p.ovr >= 88 ? 'hero' : p.ovr >= 83 ? 'elite' : p.ovr >= 75 ? 'gold' : p.ovr >= 65 ? 'silver' : 'bronze';
