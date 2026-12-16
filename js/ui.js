// Menus: home, team pick, packs, my team, training, career, celebrations, settings, results.
import { CLUBS, PL, UCL_OTHERS, club, bestXI, teamRating, pickKits, makeTeam, tier, ALL_PLAYERS, ICON_PLAYERS, PLAYER_BY_ID, SLOT_POS, fits, ICON_CLUB } from './data.js';
import { S, save, addCoins, KEY, migrate } from './store.js';
import { EDITIONS, MAX_ED, XP_NEED, TP_PACK, edByOvr, cardOf, needOf, boosted, addXP, canUpgrade, train, buyTP, upgrade, packCard, myPlayers } from './cards.js';
import { PHOTOS } from './photos.js';
import { portraitSVG } from './portrait.js';
import { newCareer, nextFixture, recordResult, sortTbl, simScore } from './career.js';
import { CELEBS } from './match.js';
import { Camera, drawPlayer } from './render.js';
import * as SFX from './audio.js';
import { wifiMenu } from './netui.js';

const $ui = document.getElementById('ui');
let G = null; // game api from main.js
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CELEB_NAMES = { knee: 'Knee Slide', siu: 'SIUUU!', heart: 'Finger Heart', shh: 'Shhh!', mbappe: 'Mbappé Arms', L: 'The L Dance', monkey: 'Monkey Dance', unicorn: 'Unicorn Gallop', random: 'Surprise Me!' };

const SHORT_NAME = { 'AFC Bournemouth': 'Bournemouth', 'Brighton & Hove Albion': 'Brighton', 'Manchester City': 'Man City', 'Manchester United': 'Man United', 'Newcastle United': 'Newcastle', 'Nottingham Forest': 'Nott\'m Forest', 'Tottenham Hotspur': 'Tottenham', 'West Ham United': 'West Ham', 'Wolverhampton Wanderers': 'Wolves', 'Crystal Palace': 'Palace', 'Leeds United': 'Leeds', 'Bayer Leverkusen': 'Leverkusen', 'Paris Saint-Germain': 'Paris SG', 'Borussia Dortmund': 'Dortmund', 'Bayern Munich': 'Bayern', 'Atletico Madrid': 'Atlético' };
const shortName = (c) => SHORT_NAME[c.name] || c.name;
// one club button for the pick grids (min-width:0 + small crest so long names never spill out of the card)
const clubBtn = (c, act, handler, on_, rating) => `<button class="club ${on_ ? 'on' : ''}" style="min-width:0;padding:6px 8px;gap:7px;font-size:13px" ${on(act, handler)}>${crest(c, 34)}<div style="min-width:0;line-height:1.15">${esc(shortName(c))}${rating != null ? `<div class="r">⭐ ${rating}</div>` : ''}</div></button>`;
export function initUI(api) { G = api; S.owned = S.owned.filter(id => PLAYER_BY_ID[id]); for (const id of Object.keys(S.cards)) if (!PLAYER_BY_ID[id]) delete S.cards[id]; home(); }
function show(html, cls = '') { $ui.classList.remove('hidden'); $ui.innerHTML = `<div class="screen ${cls}">${html}</div>`; bindClicks(); }
export function hideUI() { $ui.classList.add('hidden'); $ui.innerHTML = ''; }
let handlers = {};
function on(id, fn) { handlers[id] = fn; return `data-act="${id}"`; }
function bindClicks() {
  $ui.querySelectorAll('[data-act]').forEach(el => el.addEventListener('click', (e) => { e.stopPropagation(); SFX.unlockAudio(); SFX.click(); const f = handlers[el.dataset.act]; if (f) f(); }));
}
function topBar(title, backTo = home) {
  return `<div class="top"><button class="back" ${on('back', backTo)}>◀ Back</button><h2>${title}</h2><div class="spacer"></div><div class="coins">🪙 ${S.coins.toLocaleString()}</div></div>`;
}
export function crest(c, size) {
  const b = c.badge || { bg: c.kit.home.shirt, fg: '#fff', ring: '#fff' };
  return `<div class="crest" style="background:${b.bg};color:${b.fg};border-color:${b.ring};${size ? `width:${size}px;height:${size}px;font-size:${Math.max(9, Math.round(size * 0.3))}px` : ''}">${c.short}</div>`;
}
// ---- card look: portrait (photo or drawn), edition frame, name plate ----
const SVG_CACHE = new Map(); // drawn portraits: one svg string per player id + edition
function portraitHTML(p, ed) {
  const ph = PHOTOS[p.id];
  if (ph) return `<img class="ph" src="${esc(ph.f)}" loading="lazy" alt="" draggable="false">`;
  const k = p.id + '|' + ed; let svg = SVG_CACHE.get(k);
  if (svg === undefined) { try { svg = portraitSVG(p, club(p.club).kit.home); } catch (e) { svg = ''; } SVG_CACHE.set(k, svg); }
  return svg;
}
export function cardHTML(p, extra = '', attrs = '') {
  const c = club(p.club); const gk = p.pos === 'GK'; const icon = p.club === 'ICN';
  const ed = p.ed ?? cardOf(p.id)?.ed ?? edByOvr(p); const E = EDITIONS[ed];
  const homeClub = ed === 0 && !icon && p.club === S.favClub; // the player's own club squad: shown as a Club card, not Bronze (a high rating on a Bronze card confused)
  const L = gk ? ['DIV', 'HAN', 'KIC', 'REF', 'SPD', 'POS'] : ['PAC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY'];
  const v = [p.pac, p.sho, p.pas, p.dri, p.def, p.phy];
  const parts = p.name.split(' '); const nm = parts.length > 1 ? parts.slice(1).join(' ') : p.name;
  const nsz = nm.length > 15 ? 'font-size:.66em' : nm.length > 11 ? 'font-size:.82em' : '';
  return `<div class="card ${E.cls} ${icon ? 'icon' : ''} ${extra}" ${attrs}><div class="pt">${portraitHTML(p, ed)}</div><div class="ovr">${p.ovr}</div><div class="pos">${p.pos}</div><div class="clb">${c ? c.short : ''}</div>
  <div class="nm" style="${nsz}">${esc(nm)}</div><div class="st">${L.map((l, i) => `<span><b>${v[i]}</b> ${l}</span>`).join('')}</div><div class="rb">${icon ? '👑 ICON · ' : homeClub ? '🏠 CLUB' : E.em + ' '}${homeClub ? '' : E.name.toUpperCase()}</div></div>`;
}
const readyN = () => myPlayers().filter(p => canUpgrade(p.id)).length;

// ---------- home ----------
export function home() {
  const fav = club(S.favClub);
  show(`<div class="top"><div class="logo">ROSS FC <small>27</small></div><div class="spacer"></div>${crest(fav)}<div class="coins tpill">⚡ ${S.tp}</div><div class="coins">🪙 ${S.coins.toLocaleString()}</div><button class="back" ${on('set', settings)}>⚙️</button></div>
  <div class="grid">
    <button class="tile big t1" ${on('quick', () => pickTeams('quick'))}><span class="ic">⚽</span>QUICK MATCH<span class="sub">Play the computer · any team</span></button>
    <button class="tile big t2" ${on('career', () => { careerTab = null; career(); })}><span class="ic">🏆</span>CAREER<span class="sub">Premier League + Champions League</span></button>
    <button class="tile t4" ${on('packs', packs)}><span class="ic">🎁</span>PACKS${S.free ? `<span class="badge-dot">${S.free} FREE</span>` : ''}<span class="sub">Get new players</span></button>
    <button class="tile t3" ${on('team', myTeam)}><span class="ic">⭐</span>MY TEAM<span class="sub">Dream Team · ⭐ ${teamRating(dreamXI())}</span></button>
    <button class="tile tu" ${on('upg', () => upgradeScreen())}><span class="ic">⬆️</span>UPGRADE${readyN() ? `<span class="badge-dot">${readyN()} READY</span>` : ''}<span class="sub">⚡ ${S.tp} training points</span></button>
    <button class="tile t5" ${on('train', training)}><span class="ic">🎯</span>TRAINING<span class="sub">Skills = coins + packs</span></button>
    <button class="tile t6" ${on('two', () => pickTeams('two'))}><span class="ic">👫</span>2 PLAYERS<span class="sub">Same iPad, one side each</span></button>
    <button class="tile t7" ${on('pens', () => pickTeams('pens'))}><span class="ic">🥅</span>PENALTIES<span class="sub">Shootout!</span></button>
    <button class="tile t9" ${on('celebs', celebs)}><span class="ic">🕺</span>CELEBRATIONS<span class="sub">${CELEB_NAMES[S.celeb]}</span></button>
    <button class="tile t8" ${on('wifi', wifi)}><span class="ic">📶</span>WI-FI MATCH<span class="sub">Play a friend on another iPad</span></button>
  </div>`);
}
function modal(title, text, btns = [['OK', null]]) {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="panel"><h2>${title}</h2><p style="font-size:18px">${text}</p><div class="row" style="justify-content:center">${btns.map((b, i) => `<button class="btn ${i ? 'grey' : ''}" data-i="${i}">${b[0]}</button>`).join('')}</div></div>`;
  m.querySelectorAll('button').forEach(b => b.addEventListener('click', (e) => { e.stopPropagation(); SFX.click(); m.remove(); const f = btns[+b.dataset.i][1]; if (f) f(); }));
  ($ui.firstElementChild || $ui).appendChild(m);
}

// ---------- team picking ----------
function dreamTeamClub() { const fav = club(S.favClub); return { ...fav, id: 'DRM', name: 'Dream Team', short: 'DRM', players: dreamXI(), badge: { bg: '#ffd23d', fg: '#231a00', ring: '#fff' } }; }
export function dreamXI() {
  if (!S.dreamXI || S.dreamXI.length !== 11 || S.dreamXI.some(id => !PLAYER_BY_ID[id])) { S.dreamXI = bestXI(myPlayers()).map(p => p.id); save(); }
  return S.dreamXI.map(id => boosted(PLAYER_BY_ID[id]));
}
// Wi-Fi match: link the two iPads, then the host picks both teams
function wifi() {
  wifiMenu({ back: home, onConnected: (link) => {
    if (link.isHost) return pickTeams('wifi', link);
    G.startNet(link, {}, (res) => results(res, { type: 'wifi', side: 1 }));
  } });
}
function pickTeams(mode, link = null) {
  const st = { step: 0, picks: ['DRM', null], tab: 'DRM' };
  const render = () => {
    const title = mode === 'two' ? (st.step === 0 ? 'Player 1: pick your team' : 'Player 2: pick your team') : mode === 'wifi' ? (st.step === 0 ? 'Pick YOUR team' : 'Pick your friend\'s team') : st.step === 0 ? 'Pick your team' : 'Pick the other team';
    const list = st.tab === 'PL' ? PL : st.tab === 'UCL' ? UCL_OTHERS : [];
    const clubs = st.tab === 'DRM' ? [dreamTeamClub()] : list;
    const cur = st.picks[st.step];
    const a = st.picks[0] && teamFor(st.picks[0]), b = st.picks[1] && teamFor(st.picks[1]);
    show(`${topBar(title, st.step ? () => { st.step = 0; render(); } : () => { if (link) link.close(); home(); })}
      <div class="tabs"><button class="tab ${st.tab === 'DRM' ? 'on' : ''}" ${on('tD', () => { st.tab = 'DRM'; render(); })}>⭐ My Dream Team</button>
      <button class="tab ${st.tab === 'PL' ? 'on' : ''}" ${on('tP', () => { st.tab = 'PL'; render(); })}>Premier League</button>
      <button class="tab ${st.tab === 'UCL' ? 'on' : ''}" ${on('tU', () => { st.tab = 'UCL'; render(); })}>Champions League</button>
      <div class="spacer"></div>
      <div class="vs" style="margin:0;gap:14px">${a ? crest(a, 40) : ''}<b class="x" style="font-size:24px">VS</b>${b ? crest(b, 40) : '<div class="crest" style="width:40px;height:40px;border-color:#555">?</div>'}</div>
      <button class="btn green" ${st.step === 1 && !st.picks[1] ? 'disabled' : ''} ${on('next', () => { if (st.step === 0) { st.step = 1; st.tab = 'PL'; render(); } else go(); })}>${st.step === 0 ? 'NEXT ▶' : 'KICK OFF ▶'}</button></div>
      <div class="clubs">${clubs.map(c => clubBtn(c, 'c' + c.id, () => { st.picks[st.step] = c.id; render(); }, cur === c.id, teamRating(c.id === 'DRM' ? c.players : bestXI(c.players)))).join('')}</div>`);
  };
  const go = () => {
    const [h, a] = [teamFor(st.picks[0]), teamFor(st.picks[1])];
    const [kh, ka] = pickKits(h, a);
    const home = makeTeam(h, h.id === 'DRM' ? h.players : bestXI(h.players), kh, h.name); home.short = h.short;
    const away = makeTeam(a, a.id === 'DRM' ? a.players : bestXI(a.players), ka, a.name); away.short = a.short;
    if (home.short === away.short) away.short = away.short + '2';
    if (mode === 'wifi') return G.startNet(link, { home, away }, (res) => results(res, { type: 'wifi', side: 0 }));
    const humans = mode === 'two' ? 2 : 1;
    G.start({ home, away, humans, mode: mode === 'pens' ? 'pens' : 'match', knockout: false }, (res) => results(res, { type: mode }));
  };
  render();
}
const teamFor = (id) => id === 'DRM' ? dreamTeamClub() : club(id);

// ---------- results + rewards ----------
function results(res, ctx) {
  if (res.drill) {
    const coins = res.score * 25; const pack = (res.drill === 'drill-shoot' && res.score >= 10) || (res.drill === 'drill-dribble' && res.score >= 30);
    const tp = res.score * 3; S.tp += tp; addCoins(coins); if (pack) { S.free++; save(); }
    const best = S.best[res.drill] || 0; if (res.score > best) { S.best[res.drill] = res.score; save(); }
    show(`${topBar('Training done!', training)}<div class="panel" style="text-align:center;margin:auto"><h2 style="font-size:60px">${res.score} points</h2>
      <p style="font-size:22px">+${coins} coins 🪙 · +${tp} ⚡ ${pack ? '<br>+1 FREE PACK 🎁' : ''}</p><p class="muted">Best: ${Math.max(best, res.score)}</p>
      <div class="row" style="justify-content:center"><button class="btn green" ${on('again', () => G.start({ drill: res.drill }, (r) => results(r, ctx)))}>AGAIN</button><button class="btn blue" ${on('tr', training)}>TRAINING</button></div></div>`);
    return;
  }
  const me = ctx.side || 0; const [h, a] = res.score; const two = ctx.type === 'two';
  const pensW = res.pens ? (res.pens[0] > res.pens[1] ? 0 : 1) : null;
  const mine = res.score[me], theirs = res.score[1 - me];
  const won = mine > theirs || (mine === theirs && pensW === me), drew = h === a && pensW === null;
  let coins = 0, pack = false, tp = 0, xps = [];
  if (!two) { coins = (won ? 400 : drew ? 250 : 150) + mine * 50; pack = won || ctx.type === 'career'; S.played++; if (won) S.won++; addCoins(coins); if (pack) S.free++; tp = (won ? 60 : drew ? 40 : 30) + 10 * mine; S.tp += tp; if (ctx.type !== 'wifi' && res[me ? 'away' : 'home']?.id === 'DRM') xps = dreamXP(res, me); save(); }
  const sc = (side) => res.scorers.filter(s => s.side === side).map(s => `⚽ ${esc(s.name)} ${s.min}'`).join('<br>');
  const title = two ? (won ? `${esc(res.home.name)} WIN!` : drew ? 'DRAW!' : `${esc(res.away.name)} WIN!`) : won ? 'YOU WIN! 🎉' : drew ? 'DRAW' : 'GOOD GAME!';
  if (won) { SFX.fanfare(); }
  show(`<div class="top"><h2>${title}</h2><div class="spacer"></div><div class="coins">🪙 ${S.coins.toLocaleString()}</div></div>
    <div class="vs">${['home', 'away'].map((k, i) => `<div class="side">${crest(res[k], 90)}${esc(res[k].name)}<div class="muted" style="font-size:15px;margin-top:6px">${sc(i)}</div></div>${i === 0 ? `<div class="x">${h} - ${a}${res.pens ? `<div style="font-size:18px">(${res.pens[0]}-${res.pens[1]} pens)</div>` : ''}</div>` : ''}`).join('')}</div>
    <div class="panel" style="text-align:center;font-size:20px;font-weight:800">${two ? 'Great match!' : `+${coins} coins 🪙 ${pack ? ' · +1 FREE PACK 🎁' : ''}<div style="color:#ffe27a;margin-top:6px">⚡ +${tp} training points</div>${xps.map(x => `<div style="color:#9dffd0;font-size:17px;margin-top:4px">⭐ ${esc(x.name)} scored: ${x.add ? `+${x.add} XP` : 'card is full, UPGRADE it!'}</div>`).join('')}`}<div class="muted" style="font-size:15px;margin-top:6px">Shots ${res.stats.shots[0]} - ${res.stats.shots[1]} · Possession ${Math.round(100 * res.stats.poss[0] / ((res.stats.poss[0] + res.stats.poss[1]) || 1))}%</div></div>
    <div class="row" style="justify-content:center;margin-top:16px">${ctx.type === 'career' ? `<button class="btn green" ${on('cont', () => { careerTab = null; career(); })}>CONTINUE CAREER ▶</button>` : `<button class="btn green" ${on('home', home)}>HOME</button>`}${pack ? `<button class="btn gold" ${on('open', packs)}>OPEN PACK 🎁</button>` : ''}${two ? '' : `<button class="btn blue" ${on('upg', () => upgradeScreen())}>UPGRADE ⬆️</button>`}</div>`);
}

// Dream Team players who scored get +25 XP on their own card (once per match each)
function dreamXP(res, me) {
  const ids = new Map(dreamXI().map(p => [p.name, p.id])); const done = new Set(), out = [];
  for (const sc of res.scorers) { const id = sc.side === me && ids.get(sc.name); if (id && !done.has(id)) { done.add(id); out.push({ name: sc.name, add: addXP(id, 25) }); } }
  return out;
}

// ---------- packs ----------
const PACKS = [
  { id: 'free', name: 'Free Pack', ic: '🎁', cost: 0, cls: 't3', desc: '3 players · Silver, Gold or Rare Gold', n: 3, rule: (i) => i === 0 ? [82, 99] : [74, 99] },
  { id: 'gold', name: 'Gold Pack', ic: '🥇', cost: 500, cls: 't4', desc: '3 players 75+ · Gold or Rare Gold', n: 3, rule: () => [75, 99] },
  { id: 'rare', name: 'Super Pack', ic: '💎', cost: 1200, cls: 't2', desc: '5 players · first card Rare Gold, the rest Gold', n: 5, rule: (i) => i === 0 ? [85, 99] : [78, 99] },
  { id: 'icon', name: 'Icon Pack', ic: '👑', cost: 3000, cls: 't5', desc: '1 Icon legend + 2 players · all Gold or better', n: 3, rule: (i) => i === 0 ? 'icon' : [83, 99] },
];
function packs() {
  show(`${topBar('Packs')}<div class="packs">${PACKS.map(p => {
    const can = p.id === 'free' ? S.free > 0 : S.coins >= p.cost;
    return `<button class="pack ${p.cls}" ${can ? '' : 'disabled style="opacity:.45"'} ${on('p' + p.id, () => can && openPack(p))}><div class="ic">${p.ic}</div>${p.name}<div class="desc">${p.desc}</div><div class="cost">${p.id === 'free' ? `${S.free} to open` : can ? `🪙 ${p.cost.toLocaleString()}` : `🔒 ${(p.cost - S.coins).toLocaleString()} more coins`}</div></button>`;
  }).join('')}</div><p class="muted" style="text-align:center">Win matches and do training to get free packs and coins. If you get a player again, his card goes UP or gets +100 XP!</p>`);
}
function drawCards(pk) {
  const got = [], ids = new Set();
  for (let i = 0; i < pk.n; i++) {
    const r = pk.rule(i); let pool;
    if (r === 'icon') pool = ICON_PLAYERS; else pool = ALL_PLAYERS.filter(p => p.club !== 'ICN' && p.ovr >= r[0] && p.ovr <= r[1]);
    pool = pool.filter(p => !ids.has(p.id));
    // weight towards players you don't own yet
    const fresh = pool.filter(p => !S.cards[p.id]); const src = fresh.length && Math.random() < 0.8 ? fresh : pool;
    const p = src[(Math.random() * src.length) | 0]; ids.add(p.id); got.push({ p, ed: rollEd(pk, i) });
  }
  return got;
}
// which edition a pack card is
function rollEd(pk, i) {
  const r = Math.random();
  if (pk.id === 'free') return r < 0.05 ? 3 : r < 0.30 ? 2 : 1;
  if (pk.id === 'gold') return r < 0.20 ? 3 : 2;
  if (pk.id === 'rare') return i === 0 || r < 0.25 ? 3 : 2;
  return i === 0 && r < 0.30 ? 3 : 2;
}
function openPack(pk) {
  if (pk.id === 'free') S.free--; else S.coins -= pk.cost; S.packsOpened++; save();
  // add each card to my collection: NEW, UPGRADED (higher edition) or +100 XP (same or lower)
  const cards = drawCards(pk).map(({ p, ed }) => { const st = packCard(p.id, ed); return { p: boosted(p, S.cards[p.id].ed), st }; })
    .sort((a, b) => (b.p.club === 'ICN') - (a.p.club === 'ICN') || b.p.ovr - a.p.ovr);
  const isWalk = (p) => p.club === 'ICN' || p.ed >= 3 || p.ovr >= 86;
  const wi = cards.findIndex(c => isWalk(c.p)); const walk = wi >= 0; const best = walk ? cards[wi].p : null;
  const TAG = { new: ['NEW!', 'new'], up: ['UPGRADED! ⬆️', 'up'], xp: ['+100 XP', 'xp'] };
  const o = document.createElement('div'); o.className = 'opening'; $ui.firstElementChild.appendChild(o);
  const reveal = () => {
    o.innerHTML = `<div class="stage">${cards.map((c, i) => `<div class="flip" data-i="${i}"><div class="backf">⚽</div><div class="face ${i === wi ? 'glow' : ''}">${cardHTML(c.p)}<div class="ptag ${TAG[c.st][1]}">${TAG[c.st][0]}</div></div></div>`).join('')}</div>
      <p class="muted" style="margin-top:18px;font-size:18px">Tap a card to turn it</p><div class="row"><button class="btn gold" id="all">TURN ALL</button><button class="btn green" id="done">DONE</button></div>`;
    const flips = [...o.querySelectorAll('.flip')];
    flips.forEach(f => f.addEventListener('click', () => { if (!f.classList.contains('done')) { f.classList.add('done'); SFX.click(); } }));
    o.querySelector('#all').addEventListener('click', () => flips.forEach((f, i) => setTimeout(() => { f.classList.add('done'); SFX.click(); }, i * 180)));
    o.querySelector('#done').addEventListener('click', () => { o.remove(); packs(); });
  };
  if (walk) {
    const c = club(best.club); const head = best.club === 'ICN' ? '👑 ICON!' : best.ed === 4 ? '💎 ULTIMATE!' : best.ed === 3 ? '✨ RARE GOLD!' : '🔥 WALKOUT!';
    const steps = [head, best.pos, c.name, `${best.ovr}`];
    let i = 0; SFX.fanfare();
    const next = () => { if (i >= steps.length) { reveal(); setTimeout(() => { const f = o.querySelectorAll('.flip')[wi]; if (f) f.classList.add('done'); }, 300); return; } o.innerHTML = `<div class="walkout" style="color:${i === 2 ? '#7fe8ff' : '#ffd23d'}">${esc(steps[i])}</div>`; i++; SFX.kick(0.8); setTimeout(next, 900); };
    next();
  } else reveal();
}

// ---------- my team ----------
const SLOT_XY = [[50, 90], [12, 68], [33, 76], [67, 76], [88, 68], [22, 44], [50, 64], [78, 44], [14, 20], [50, 13], [86, 20]]; // CDM sits deeper so no card covers the centre circle
function myTeam(sel = null) {
  const xi = dreamXI(); const fav = club(S.favClub);
  const pool = myPlayers();
  let side = '';
  if (sel !== null) {
    const slot = SLOT_POS[sel];
    const cand = pool.filter(p => (slot === 'GK') === (p.pos === 'GK') && !S.dreamXI.includes(p.id)).sort((a, b) => (fits(slot, a.pos) < 0) - (fits(slot, b.pos) < 0) || b.ovr - a.ovr);
    side = `<h2 style="font-size:22px;margin-bottom:8px">Pick a ${slot}</h2><div class="cards">${cand.map(p => cardHTML(p, 'small', on('pick' + p.id, () => { S.dreamXI[sel] = p.id; save(); myTeam(); }))).join('') || '<p class="muted">Open packs to get more players!</p>'}</div>`;
  } else {
    const n = readyN();
    side = `<h2 style="font-size:22px;margin-bottom:8px">Tap a player to swap him</h2>
      <div class="opt"><button class="btn gold" ${on('upg', () => upgradeScreen())}>⬆️ Upgrade players${n ? ` · ${n} ready` : ''}</button></div>
      <div class="opt">Base club: <button class="tab on" ${on('favc', chooseFav)}>${esc(fav.name)} ▾</button></div>
      <div class="opt"><button class="btn grey" ${on('auto', () => { S.dreamXI = bestXI(pool).map(p => p.id); save(); myTeam(); })}>⚡ Best team for me</button></div>
      <p class="muted">You have ${pool.length} players. Your Dream Team plays in ${esc(fav.name)} kits.<br>Cards go 🥉 Bronze → 🥈 Silver → 🥇 Gold → ✨ Rare Gold → 💎 Ultimate. Each step makes the player better. Your club's own players start as 🏠 Club cards (same level as Bronze).</p>`;
  }
  show(`${topBar(`Dream Team · ⭐ ${teamRating(xi)}`)}<div class="pitchbox"><div class="mini-pitch">${xi.map((p, i) => `<div class="slot" style="left:${SLOT_XY[i][0]}%;top:${SLOT_XY[i][1]}%">${cardHTML({ ...p, pos: SLOT_POS[i] }, sel === i ? 'pick' : '', on('s' + i, () => myTeam(i)))}</div>`).join('')}</div><div class="side-list">${side}</div></div>`);
}

// ---------- upgrade: spend ⚡ training points on a card, fill its bar, then UPGRADE to the next edition ----------
const xpBar = (id) => { const c = cardOf(id); if (!c || c.ed >= MAX_ED) return `<div class="xpbar full"><i style="width:100%"></i><span>MAX 💎</span></div>`; const need = XP_NEED[c.ed]; return `<div class="xpbar ${c.xp >= need ? 'ready' : ''}"><i style="width:${Math.round(100 * c.xp / need)}%"></i><span>${c.xp >= need ? 'READY! ⬆️' : `${c.xp} / ${need} XP`}</span></div>`; };
function upgradeScreen(selId = null) {
  const xiIds = new Set(dreamXI().map(p => p.id));
  const list = myPlayers().sort((a, b) => canUpgrade(b.id) - canUpgrade(a.id) || xiIds.has(b.id) - xiIds.has(a.id) || b.ovr - a.ovr);
  const sel = list.find(p => p.id === selId) || list[0];
  const c = cardOf(sel.id), max = c.ed >= MAX_ED, nextP = max ? null : boosted(PLAYER_BY_ID[sel.id], c.ed + 1);
  const room = max ? 0 : XP_NEED[c.ed] - c.xp, ready = canUpgrade(sel.id);
  const E0 = EDITIONS[c.ed], E1 = max ? null : EDITIONS[c.ed + 1];
  const right = `<div class="upg-detail">${cardHTML(sel, 'big')}${xpBar(sel.id)}
    ${max ? `<p style="font-size:20px;font-weight:900">💎 Ultimate! This card is at its best.</p>` : `<p style="font-size:18px;margin:6px 0">${E0.em} ${E0.name} → ${E1.em} <b>${E1.name}</b>: rating <b>${sel.ovr} → ${nextP.ovr}</b></p>`}
    ${max ? '' : ready ? `<button class="btn gold pulse" style="font-size:24px" ${on('doup', () => doUpgrade(sel.id))}>UPGRADE! ⬆️</button>` : `<div class="row" style="justify-content:center">
      <button class="btn green" ${S.tp < 1 ? 'disabled' : ''} ${on('t50', () => { train(sel.id, 50); upgradeScreen(sel.id); })}>Train +50 ⚡</button>
      <button class="btn blue" ${S.tp < 1 ? 'disabled' : ''} ${on('tmax', () => { train(sel.id, 'max'); upgradeScreen(sel.id); })}>Train max (${Math.min(room, S.tp)} ⚡)</button></div>`}
    <p class="muted" style="font-size:15px;margin-top:8px">⚡ Training points come from matches, training and goals. ${S.coins >= TP_PACK.cost ? `<button class="tab" ${on('buytp', () => { buyTP(); upgradeScreen(sel.id); })}>Swap 🪙 ${TP_PACK.cost} for ⚡ ${TP_PACK.tp}</button>` : ''}</p></div>`;
  show(`<div class="top"><button class="back" ${on('back', () => myTeam())}>◀ Back</button><h2>Upgrade players</h2><div class="spacer"></div><div class="coins tpill">⚡ ${S.tp}</div><div class="coins">🪙 ${S.coins.toLocaleString()}</div></div>
    <div class="pitchbox"><div class="side-list" style="flex:1.3"><div class="cards">${list.map(p => `<div class="upg-item ${p.id === sel.id ? 'on' : ''}">${cardHTML(p, 'small', on('u' + p.id, () => upgradeScreen(p.id)))}${xpBar(p.id)}</div>`).join('')}</div></div>
    <div class="side-list" style="flex:1;align-items:center">${right}</div></div>`);
}
function doUpgrade(id) {
  const before = boosted(PLAYER_BY_ID[id]);
  if (!upgrade(id)) return;
  const after = boosted(PLAYER_BY_ID[id]); SFX.fanfare();
  const o = document.createElement('div'); o.className = 'opening';
  o.innerHTML = `<div class="walkout" style="font-size:44px">${EDITIONS[after.ed].em} ${EDITIONS[after.ed].name.toUpperCase()}!</div>
    <div class="stage" style="align-items:center">${cardHTML(before, 'big')}<div style="font-size:60px">➜</div>${cardHTML(after, 'big upgraded')}</div>
    <p style="font-size:26px;font-weight:900">${esc(after.name)}: ${after.ovr > before.ovr ? `${before.ovr} → <span style="color:#ffd23d">${after.ovr}</span> · stats up to +${EDITIONS[after.ed].boost - EDITIONS[before.ed].boost}` : `already the top rating <span style="color:#ffd23d">99</span> · the other stats still go up`}</p>
    <div class="row"><button class="btn green" id="ok">GREAT! ▶</button></div>`;
  $ui.firstElementChild.appendChild(o);
  o.querySelector('#ok').addEventListener('click', () => { SFX.click(); o.remove(); upgradeScreen(id); });
}

function chooseFav() {
  show(`${topBar('Pick your club', () => myTeam())}<div class="clubs">${CLUBS.map(c => clubBtn(c, 'f' + c.id, () => { S.favClub = c.id; S.dreamXI = null; save(); myTeam(); }, S.favClub === c.id, null)).join('')}</div>`);
}

// ---------- training ----------
function training() {
  show(`${topBar('Training')}<div class="grid" style="grid-template-columns:repeat(3,1fr)">
    <button class="tile t1" ${on('ds', () => G.start({ drill: 'drill-shoot' }, (r) => results(r, {})))}><span class="ic">🎯</span>SHOOTING<span class="sub">60 seconds. Goal = 1, yellow ring = 3. 10+ points = free pack. Best: ${S.best['drill-shoot'] || 0}</span></button>
    <button class="tile t3" ${on('dd', () => G.start({ drill: 'drill-dribble' }, (r) => results(r, {})))}><span class="ic">🔶</span>DRIBBLING<span class="sub">Weave past the cones. Use SPRINT and SKILL. 30+ = free pack. Best: ${S.best['drill-dribble'] || 0}</span></button>
    <button class="tile t5" ${on('dp', () => pickTeams('pens'))}><span class="ic">🥅</span>PENALTIES<span class="sub">Shootout against any team</span></button>
  </div><p class="muted" style="text-align:center">Every point = 25 coins 🪙 and 3 ⚡ training points.</p>`);
}

// ---------- career ----------
let careerTab = null; // 'PL' | 'UCL' table shown on the career screen (null = follow the next fixture)
function career() {
  const C = S.career;
  if (!C) {
    show(`${topBar('Career: pick your club')}<p class="muted">Play the Premier League and the Champions League. Win trophies!</p><div class="clubs">${PL.map(c => clubBtn(c, 'k' + c.id, () => { newCareer(c.id); career(); }, S.favClub === c.id, teamRating(bestXI(c.players)))).join('')}</div>`);
    return;
  }
  const me = club(C.me); const fx = nextFixture();
  const plT = sortTbl(C.plTbl), clT = sortTbl(C.uclTbl);
  const tab = careerTab || (fx && fx.comp === 'UCL' ? 'UCL' : 'PL');
  const tbl = (rows, n) => `<table class="tbl"><tr><th>#</th><th style="text-align:left">Club</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr>${rows.slice(0, n).map((r, i) => `<tr class="${r.id === C.me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(shortName(club(r.id)))}</td><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.gf - r.ga}</td><td><b>${r.pts}</b></td></tr>`).join('')}</table>`;
  let main;
  if (C.done) {
    main = `<div class="panel" style="text-align:center"><h2>Season ${C.season} over!</h2><p style="font-size:22px">Premier League: ${C.plPos}${['st', 'nd', 'rd'][C.plPos - 1] || 'th'} place<br>Champions League: ${C.uclOut === 'won' ? 'WINNERS! 🏆' : C.uclOut || 'finished'}</p>
      <p style="font-size:22px">${C.trophies.filter(t => t.endsWith(' ' + C.season)).map(t => '🏆 ' + t).join('<br>') || 'No trophy this time. Next season!'}</p>
      <button class="btn green" ${on('ns', () => { newCareer(C.me); career(); })}>NEXT SEASON ▶</button></div>`;
  } else {
    const h = club(fx.home), a = club(fx.away);
    main = `<div class="panel" style="text-align:center"><div class="muted" style="font-size:18px">${fx.label}</div>
      <div class="vs">${crest(h, 80)}<div class="x">VS</div>${crest(a, 80)}</div><div style="font-weight:900;font-size:22px">${esc(h.name)} v ${esc(a.name)}</div>
      <div class="row" style="justify-content:center;margin-top:12px"><button class="btn green" ${on('play', () => playCareer(fx))}>PLAY ▶</button><button class="btn grey" ${on('sim', () => { simCareer(fx); })}>Skip (computer plays)</button></div></div>`;
  }
  show(`${topBar(`${esc(me.name)} · Season ${C.season}`)}
    <div style="display:flex;gap:16px;flex:1;min-height:0"><div style="flex:1;display:flex;flex-direction:column;gap:12px">${main}
      <div class="panel" style="flex:1;overflow:auto"><b>Trophies</b><div style="font-size:18px;margin-top:6px">${(C.trophies.length ? C.trophies.map(t => '🏆 ' + esc(t)).join('<br>') : '<span class="muted">None yet</span>')}</div>
      <div style="margin-top:10px"><b>Last results</b><div class="muted">${C.results.slice(-4).reverse().map(r => `${club(r.home).short} ${r.hs}-${r.as} ${club(r.away).short}`).join(' · ')}</div></div>
      <button class="btn grey" style="margin-top:12px;font-size:15px" ${on('quitc', () => modal('Start again?', 'This ends your career.', [['Yes, start again', () => { S.career = null; careerTab = null; save(); career(); }], ['No', null]]))}>New career</button></div></div>
    <div class="panel" style="flex:1.2;overflow:auto;touch-action:pan-y"><div class="tabs"><button class="tab ${tab === 'PL' ? 'on' : ''}" ${on('tabPL', () => { careerTab = 'PL'; career(); })}>Premier League</button><button class="tab ${tab === 'UCL' ? 'on' : ''}" ${on('tabUCL', () => { careerTab = 'UCL'; career(); })}>Champions League${C.koStage ? ' · ' + C.koStage : ''}</button></div>${tab === 'PL' ? tbl(plT, 20) : tbl(clT, 20) + '<p class="muted" style="font-size:14px;margin:8px 0 0">Top 8 go to the quarter-finals.</p>'}</div></div>`);
}
function playCareer(fx) {
  // the player's club is always side 0 (attacks left to right); convert back to home/away for the tables
  const meIsHome = fx.home === S.career.me;
  const m = club(S.career.me), o = club(meIsHome ? fx.away : fx.home);
  const [km, ko] = pickKits(m, o);
  const mine = makeTeam(m, bestXI(m.players), km), opp = makeTeam(o, bestXI(o.players), ko);
  G.start({ home: mine, away: opp, humans: 1, mode: 'match', knockout: !!fx.knockout }, (res) => {
    const [a, b] = res.score; const pw = res.pens ? (res.pens[0] > res.pens[1] ? m.id : o.id) : null;
    recordResult(fx, meIsHome ? a : b, meIsHome ? b : a, pw);
    results(res, { type: 'career' });
  });
}
function simCareer(fx) {
  const [x, y] = simScore(fx.home, fx.away); recordResult(fx, x, y, Math.random() < 0.5 ? fx.home : fx.away); careerTab = null; career();
}

// ---------- celebrations ----------
function celebs() {
  const list = ['random', ...CELEBS];
  show(`${topBar('Pick your goal celebration')}<div class="celebs">${list.map(c => `<button class="celeb ${S.celeb === c ? 'on' : ''}" ${on('ce' + c, () => { S.celeb = c; save(); celebs(); })}><canvas data-c="${c}" width="240" height="150"></canvas>${CELEB_NAMES[c]}</button>`).join('')}</div>`);
  const cvs = [...$ui.querySelectorAll('canvas[data-c]')]; const fav = club(S.favClub); const star = dreamXI()[9];
  const cam = new Camera(); cam.pos = [0, -6, 1.3]; cam.tgt = [0, 0, 1.0];
  const t0 = performance.now();
  const loop = () => {
    if (!cvs[0] || !cvs[0].isConnected) return;
    const t = (performance.now() - t0) / 1000;
    for (const cv of cvs) {
      const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, cv.width, cv.height); cam.f = 240; cam.setup(cv.width, cv.height);
      let a = cv.dataset.c; if (a === 'random') a = CELEBS[Math.floor(t / 2) % CELEBS.length];
      const pl = { x: 0, y: 0, z: 0, dir: -Math.PI / 2, anim: a, at: a === 'siu' ? (t % 2.5) : t, phase: 0, spd: 0, kit: fav.kit.home, num: star.num, skin: star.skin, hair: star.hair, look: star.look, n: 1, celebText: star.name.split(' ').pop().toUpperCase() + '!' };
      if (a === 'knee') pl.dir = 0;
      drawPlayer(ctx, cam, pl, t);
    }
    requestAnimationFrame(loop);
  };
  loop();
}

// ---------- settings ----------
function settings() {
  const opt = (label, key, vals) => `<div class="opt">${label}: ${vals.map(([v, l]) => `<button class="tab ${S[key] === v ? 'on' : ''}" ${on(key + v, () => { S[key] = v; save(); SFX.settings.sound = S.sound; SFX.settings.voice = S.voice; settings(); })}>${l}</button>`).join('')}</div>`;
  show(`${topBar('Settings')}<div class="panel" style="overflow:auto;touch-action:pan-y">
    ${opt('How hard', 'difficulty', [[0, 'Easy 🙂'], [1, 'Normal'], [2, 'Hard 💪']])}
    ${opt('Match length', 'halfLen', [[90, '3 min'], [150, '5 min'], [240, '8 min'], [300, '10 min']])}
    ${opt('Graphics', 'gfx', [['3d', '3D stadium'], ['2d', 'Simple (faster)']])}
    ${opt('Sound', 'sound', [[true, 'On'], [false, 'Off']])}
    ${opt('Commentator voice', 'voice', [[true, 'On'], [false, 'Off']])}
    <div class="opt"><button class="btn blue" ${on('bk', backupBox)}>💾 Save backup</button><button class="btn blue" ${on('ld', restoreBox)}>📥 Load backup</button><button class="btn grey" ${on('cr', credits)}>📷 Photo credits</button></div>
    <p class="muted">Played ${S.played} · Won ${S.won} · Packs opened ${S.packsOpened}</p>
    <p class="muted">How to play: left thumb moves. SHOOT (hold longer = harder), PASS (tap = short, hold = long), THROUGH ball, SKILL move, SPRINT. When the other team has the ball: TACKLE, SWITCH player, PRESS (hold to chase), SLIDE. Tip: tap SHOOT while a cross is coming for a first-time volley or header!</p>
    <button class="btn grey" ${on('reset', () => modal('Start the whole game again?', 'All cards, coins and career go away.', [['Yes, reset', () => { localStorage.removeItem(KEY); location.reload(); }], ['No', null]]))}>Reset game</button></div>`);
}
// backup code = 'RFC27:' + base64 of the whole save (unicode safe)
const toCode = () => 'RFC27:' + btoa(unescape(encodeURIComponent(JSON.stringify(S))));
const fromCode = (txt) => { const t = String(txt).trim().replace(/\s+/g, ''); if (!t.startsWith('RFC27:')) throw new Error('bad'); return JSON.parse(decodeURIComponent(escape(atob(t.slice(6))))); };
function backupBox() {
  const code = toCode();
  show(`${topBar('Save backup', settings)}<div class="panel"><p style="font-size:18px">This code holds all your cards, coins and career. Copy it and keep it safe (for example in Notes). Use <b>Load backup</b> to bring it back.</p>
    <textarea id="bk" class="codebox" readonly>${code}</textarea>
    <div class="row"><button class="btn green" ${on('cp', async () => { const ta = document.getElementById('bk'); ta.select(); let ok = false; try { await navigator.clipboard.writeText(code); ok = true; } catch { try { ok = document.execCommand('copy'); } catch {} } document.getElementById('cpok').textContent = ok ? '✅ Copied!' : 'Select the text and copy it.'; })}>📋 Copy</button><span id="cpok" style="font-size:18px;font-weight:900"></span></div></div>`);
}
function restoreBox() {
  show(`${topBar('Load backup', settings)}<div class="panel"><p style="font-size:18px">Paste a backup code here. It replaces what is on this iPad now.</p>
    <textarea id="ld" class="codebox" placeholder="RFC27:..."></textarea><p id="lderr" style="color:#ff8a8a;font-weight:900"></p>
    <div class="row"><button class="btn green" ${on('go', () => {
      let data; try { data = migrate(fromCode(document.getElementById('ld').value)); } catch { document.getElementById('lderr').textContent = 'That code does not work. Check that you copied all of it.'; return; }
      modal('Load this backup?', `${(data.owned || []).length} cards · ${data.coins} coins. What is on this iPad now goes away.`, [['Yes, load it', () => { localStorage.setItem(KEY, JSON.stringify(data)); location.reload(); }], ['No', null]]);
    })}>📥 Load</button></div></div>`);
}
// photo credits: every Wikimedia Commons photo with author + licence (CC BY / BY-SA need this)
function credits() {
  const rows = Object.entries(PHOTOS).map(([id, ph]) => ({ n: PLAYER_BY_ID[id]?.name || id.split(':')[1], ...ph, a: String(ph.a || '').replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1').trim() })).sort((a, b) => a.n.localeCompare(b.n));
  show(`${topBar('Photo credits', settings)}<div class="panel" style="overflow:auto;touch-action:pan-y;font-size:14px">
    <p style="font-size:16px">Player photos come from <b>Wikimedia Commons</b> and are free to use under the licence shown (CC = Creative Commons, see creativecommons.org/licenses). They were cut to a head-and-shoulders square and made smaller. Players without a free photo get a drawn picture. Ross FC 27 is a family game, not linked to any club or league.</p>
    <p style="font-size:16px"><b>3D match:</b> the 3D players and their movements come from the <b>Universal Animation Library by Quaternius</b> (quaternius.com, via github.com/J-Ponzo/gltf-universal-animation-library), licence <b>CC0 1.0</b> (public domain). The 3D drawing uses <b>three.js</b> (threejs.org), MIT licence, copyright 2010-2026 three.js authors (version 0.187). The stadium, pitch, ball and crowd are made in the game's own code.</p>
    <table class="tbl credits"><tr><th style="text-align:left">Player</th><th style="text-align:left">Photo by</th><th>Licence</th><th style="text-align:left">Source</th></tr>
    ${rows.map(r => `<tr><td style="text-align:left">${esc(r.n)}</td><td style="text-align:left">${esc(r.a || 'Unknown')}</td><td>${esc(r.l)}</td><td style="text-align:left"><a href="${esc(r.u)}" target="_blank" rel="noopener">${esc((r.t || '').replace(/^File:/, ''))}</a></td></tr>`).join('')}</table></div>`);
}

export function pauseMenu(resume, quit) {
  const m = document.createElement('div'); m.className = 'modal';
  m.innerHTML = `<div class="panel"><h2>PAUSED</h2><div class="row" style="justify-content:center;margin-top:16px"><button class="btn green" id="r">RESUME</button><button class="btn grey" id="q">QUIT MATCH</button></div></div>`;
  $ui.classList.remove('hidden'); $ui.innerHTML = ''; $ui.appendChild(m);
  m.querySelector('#r').addEventListener('click', () => { hideUI(); resume(); });
  m.querySelector('#q').addEventListener('click', () => { quit(); home(); });
}
