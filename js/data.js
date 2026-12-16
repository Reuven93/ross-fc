// Clubs, players and cards. Real names for private family use only.
import { PL_CLUBS } from './data-pl.js';
import { UCL_CLUBS, ICONS } from './data-ucl.js';

const KEYS = ['name', 'pos', 'num', 'ovr', 'pac', 'sho', 'pas', 'dri', 'def', 'phy', 'skin', 'hair'];
export const toPlayer = (a, club) => { const o = {}; KEYS.forEach((k, i) => o[k] = a[i]); o.club = club; o.id = `${club}:${o.name}`; return o; };

export const CLUBS = [...PL_CLUBS, ...UCL_CLUBS].map(c => ({ ...c, players: c.players.map(a => toPlayer(a, c.id)) }));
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
