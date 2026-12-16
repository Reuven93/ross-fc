// Career: one Premier League season (play each club once) plus the Champions League (league phase, then knockouts).
import { PL, UCL_OTHERS, club, bestXI, teamRating } from './data.js';
import { S, save } from './store.js';

const rating = (id) => teamRating(bestXI(club(id).players));
function poisson(l) { let L = Math.exp(-l), k = 0, p = 1; do { k++; p *= Math.random(); } while (p > L); return k - 1; }
export function simScore(a, b) { const ra = rating(a), rb = rating(b); const d = (ra - rb) / 8; return [poisson(Math.max(0.3, 1.35 + d * 0.5 + 0.15)), poisson(Math.max(0.3, 1.35 - d * 0.5))]; }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }
const row = (id) => ({ id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 });
function addRes(tbl, a, b, ga, gb) {
  const A = tbl.find(r => r.id === a), B = tbl.find(r => r.id === b); if (!A || !B) return;
  A.p++; B.p++; A.gf += ga; A.ga += gb; B.gf += gb; B.ga += ga;
  if (ga > gb) { A.w++; A.pts += 3; B.l++; } else if (ga < gb) { B.w++; B.pts += 3; A.l++; } else { A.d++; B.d++; A.pts++; B.pts++; }
}
export const sortTbl = (t) => [...t].sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);

export function newCareer(me) {
  // Premier League rounds (circle method)
  const ids = shuffle(PL.map(c => c.id)); const n = ids.length, rounds = [];
  for (let r = 0; r < n - 1; r++) { const pairs = []; for (let i = 0; i < n / 2; i++) { const a = ids[i], b = ids[n - 1 - i]; pairs.push(r % 2 ? [b, a] : [a, b]); } rounds.push(pairs); ids.splice(1, 0, ids.pop()); }
  // Champions League: 16 European clubs + 4 English (me + 3 best others)
  const eng = PL.filter(c => c.id !== me).sort((a, b) => rating(b.id) - rating(a.id)).slice(0, 3).map(c => c.id);
  const ucl = [me, ...eng, ...UCL_OTHERS.map(c => c.id)];
  const sched = []; let pl = 0, cl = 0;
  for (let i = 0; pl < rounds.length || cl < 6; i++) { if (cl < 6 && i % 3 === 2) sched.push({ comp: 'UCL', round: cl++ }); else if (pl < rounds.length) sched.push({ comp: 'PL', round: pl++ }); else sched.push({ comp: 'UCL', round: cl++ }); }
  S.career = { me, season: (S.career ? S.career.season + 1 : 1), plRounds: rounds, plTbl: PL.map(c => row(c.id)), ucl, uclTbl: ucl.map(row), uclPlayed: [], sched, idx: 0, ko: null, koStage: null, done: false, results: [], trophies: S.career ? S.career.trophies : [] };
  save(); return S.career;
}

// the next match for the player: {comp, home, away, label, knockout}
export function nextFixture() {
  const C = S.career; if (!C || C.done) return null;
  if (C.idx < C.sched.length) {
    const f = C.sched[C.idx];
    if (f.comp === 'PL') { const pr = C.plRounds[f.round].find(p => p.includes(C.me)); return { comp: 'PL', home: pr[0], away: pr[1], label: `Premier League · Matchday ${f.round + 1}` }; }
    // UCL league phase: random opponent not met yet
    if (!f.opp) { const left = C.ucl.filter(id => id !== C.me && !C.uclPlayed.includes(id)); f.opp = left[(Math.random() * left.length) | 0]; f.home = Math.random() < 0.5; save(); }
    return { comp: 'UCL', home: f.home ? C.me : f.opp, away: f.home ? f.opp : C.me, label: `Champions League · Game ${f.round + 1} of 6` };
  }
  if (C.ko) { const tie = C.ko.find(t => t.includes(C.me)); if (tie) return { comp: 'UCL', home: tie[0], away: tie[1], label: `Champions League · ${C.koStage}`, knockout: true }; }
  return null;
}

// record the player's result (gf, ga from the player's view are converted here) and simulate everything else in that round
export function recordResult(fix, hs, as, pensWinner) {
  const C = S.career;
  C.results.push({ comp: fix.comp, home: fix.home, away: fix.away, hs, as, label: fix.label });
  if (C.idx < C.sched.length) {
    const f = C.sched[C.idx];
    if (f.comp === 'PL') {
      for (const [a, b] of C.plRounds[f.round]) { if (a === fix.home && b === fix.away) addRes(C.plTbl, a, b, hs, as); else { const [x, y] = simScore(a, b); addRes(C.plTbl, a, b, x, y); } }
    } else {
      addRes(C.uclTbl, fix.home, fix.away, hs, as); C.uclPlayed.push(f.opp);
      const others = shuffle(C.ucl.filter(id => id !== fix.home && id !== fix.away));
      for (let i = 0; i + 1 < others.length; i += 2) { const [x, y] = simScore(others[i], others[i + 1]); addRes(C.uclTbl, others[i], others[i + 1], x, y); }
    }
    C.idx++;
    if (C.idx === C.sched.length) startKnockouts(C);
  } else {
    // knockout: decide winners
    const winners = [];
    for (const [a, b] of C.ko) {
      let w;
      if (a === fix.home && b === fix.away) w = hs > as ? a : as > hs ? b : pensWinner;
      else { const [x, y] = simScore(a, b); w = x > y ? a : y > x ? b : (Math.random() < 0.5 ? a : b); }
      winners.push(w);
    }
    const out = !winners.includes(C.me);
    if (C.koStage === 'Final') { if (!out) { C.trophies.push(`Champions League ${C.season}`); } C.uclOut = out ? 'lost the final' : 'won'; C.ko = null; finishSeason(C); }
    else if (out) { C.uclOut = `out in the ${C.koStage.toLowerCase()}`; C.ko = null; finishSeason(C); }
    else { C.ko = []; for (let i = 0; i < winners.length; i += 2) C.ko.push([winners[i], winners[i + 1]]); C.koStage = C.ko.length === 1 ? 'Final' : 'Semi-final'; }
  }
  save();
}
function startKnockouts(C) {
  const top = sortTbl(C.uclTbl).slice(0, 8).map(r => r.id);
  if (!top.includes(C.me)) { C.uclOut = 'out in the league phase'; C.ko = null; finishSeason(C); return; }
  C.ko = [[top[0], top[7]], [top[3], top[4]], [top[1], top[6]], [top[2], top[5]]]; C.koStage = 'Quarter-final';
}
function finishSeason(C) {
  const pos = sortTbl(C.plTbl).findIndex(r => r.id === C.me) + 1;
  if (pos === 1) C.trophies.push(`Premier League ${C.season}`);
  C.plPos = pos; C.done = true; S.trophies = C.trophies;
}
