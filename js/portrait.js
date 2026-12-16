// Drawn head-and-shoulders portrait from player.look + kit colours. Plain SVG string, no filters.
const SKIN = ['#f3d2b8', '#e0b08a', '#c68d62', '#8d5a3b', '#5b3a26'];
const hash2 = (s) => parseInt(s, 36) >> 4;
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const rgb = (c) => { c = c.replace('#', ''); if (c.length === 3) c = [...c].map(x => x + x).join(''); const n = parseInt(c, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
// mix colour a toward colour b by t (0..1)
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const lum = (c) => { const [r, g, b] = rgb(c); return (r * 299 + g * 587 + b * 114) / 1000; };

const DEF_LOOK = { skin: 1, hair: '#1a1a1a', hs: 'short', beard: 'none', bc: '#1a1a1a', h: 180, b: 'normal' };
const DEF_KIT = { shirt: '#c8102e', sleeve: '#c8102e', alt: '#ffffff', num: '#ffffff' };

// ---- hair: each style returns { back, front } svg (back is drawn behind the head) ----
const CAP = (top, line, extra = '') => `M58 86C54 ${top + 18} 76 ${top} 100 ${top}C124 ${top} 146 ${top + 18} 142 86C140 72 134 ${line} 124 ${line - 2}C112 ${line + 3} 88 ${line + 3} 76 ${line - 2}C66 ${line} 60 72 58 86Z${extra}`;
function hair(hs, c, band, v) {
  const d = mix(c, '#000', 0.3), l = mix(c, '#fff', 0.22), p = (dd, f = c, x = '') => `<path d="${dd}" fill="${f}" ${x}/>`;
  const curls = (cx, cy, r, n, a0, a1, cr) => { let s = ''; for (let i = 0; i < n; i++) { const a = (a0 + (a1 - a0) * i / (n - 1)) * Math.PI / 180, rr = r + (i % 2 ? 3 : -2); s += `<circle cx="${(cx + Math.cos(a) * rr).toFixed(1)}" cy="${(cy + Math.sin(a) * rr).toFixed(1)}" r="${cr + (i % 3)}" fill="${i % 3 === 1 ? d : c}"/>`; } return s; };
  switch (hs) {
    case 'bald': return { front: `<ellipse cx="90" cy="52" rx="16" ry="6" fill="#fff" opacity=".13"/>` };
    case 'buzz': return { front: p('M59 86C55 50 78 38 100 38C122 38 145 50 141 86C139 68 130 58 100 57C70 58 61 68 59 86Z', c, 'opacity=".85"') + `<path d="M62 80C62 56 80 46 100 46C120 46 138 56 138 80" stroke="${c}" stroke-width="5" fill="none" opacity=".35"/>` };
    case 'crop': return { front: p(CAP(35 - v, 64 - v), c) + `<path d="M74 52Q100 44 126 52" stroke="${l}" stroke-width="2" fill="none" opacity=".5"/>` };
    case 'short': return { front: p(CAP(28 + v * 2, 58 + v), c) + `<path d="M${70 + v * 6} 60C${80 + v * 6} 44 ${100 + v * 6} 40 ${126} 44" stroke="${d}" stroke-width="1.6" fill="none" opacity=".6"/>` + p('M84 38C96 30 116 32 126 42C112 38 96 40 84 38Z', l, 'opacity=".5"') + `<path d="M76 58C90 52 112 52 126 58" stroke="${d}" stroke-width="1.5" fill="none" opacity=".5"/>` };
    case 'slick': return { front: p('M59 84C52 46 76 22 102 22C126 22 148 46 141 84C139 66 130 52 112 50C92 48 70 52 63 66Z', c) + `<path d="M66 46C84 28 116 26 136 44" stroke="${l}" stroke-width="3" fill="none" opacity=".6"/><path d="M96 34C98 44 100 50 104 52" stroke="${d}" stroke-width="1.5" fill="none"/>` };
    case 'quiff': return { front: p('M58 84C48 50 68 28 94 24C104 8 138 14 148 42C152 58 144 70 142 84C139 68 130 58 116 55C100 51 84 54 72 62C64 68 60 76 58 84Z', c) + `<path d="M84 34C100 18 126 20 138 38" stroke="${l}" stroke-width="3" fill="none" opacity=".6"/><path d="M90 40C108 28 128 32 136 46" stroke="${d}" stroke-width="1.5" fill="none"/>` };
    case 'curly': return { front: p(CAP(40, 62), c) + curls(100, 66, 42, 15, 188, 352, 9) };
    case 'afro': return { back: `<ellipse cx="100" cy="64" rx="58" ry="54" fill="${c}"/>` + curls(100, 62, 53, 17, 150, 390, 10), front: p(CAP(44, 62), d, 'opacity=".55"') };
    case 'long': return { back: p('M50 70C42 110 46 142 58 156L142 156C154 142 158 110 150 70C146 36 54 36 50 70Z', c) + `<path d="M62 110C60 130 62 146 68 152M138 110C140 130 138 146 132 152" stroke="${d}" stroke-width="2" fill="none"/>`,
      front: p(CAP(31, 58), c) + p('M60 70C54 98 56 124 62 138L69 128C66 108 67 90 68 72Z') + p('M140 70C146 98 144 124 138 138L131 128C134 108 133 90 132 72Z') + `<path d="M100 32C94 44 88 52 76 58" stroke="${d}" stroke-width="1.5" fill="none"/>` };
    case 'bun': return { back: `<circle cx="100" cy="21" r="15" fill="${c}"/><path d="M90 16C98 12 106 14 110 24M92 28C100 22 108 24 112 30" stroke="${d}" stroke-width="1.5" fill="none"/>`,
      front: p('M59 84C54 48 78 30 100 30C124 30 146 48 141 84C139 68 130 56 100 54C70 56 62 68 59 84Z', c) + `<path d="M72 48C88 38 112 38 128 48" stroke="${l}" stroke-width="2" fill="none" opacity=".5"/>` + `<rect x="88" y="30" width="24" height="5" rx="2.5" fill="${d}"/>` };
    case 'mohawk': return { front: p('M60 84C57 54 78 44 100 44C122 44 143 54 140 84C137 70 130 62 100 61C70 62 63 70 60 84Z', c, 'opacity=".4"') + p('M86 62C84 40 88 18 100 12C112 18 116 40 114 62C108 58 92 58 86 62Z', c) + `<path d="M100 14L100 58M93 24L92 56M107 24L108 56" stroke="${d}" stroke-width="1.5" fill="none"/>` };
    case 'dreads': { let s = ''; for (let i = 0; i < 9; i++) { const x = 64 + i * 9, y2 = 112 + (i % 3) * 14 - (i > 2 && i < 6 ? 30 : 0); s += `<path d="M${x} 50C${x + (i < 4 ? -8 : i > 4 ? 8 : 0)} 80 ${x + (i < 4 ? -6 : i > 4 ? 6 : 0)} ${y2 - 20} ${x + (i < 4 ? -4 : i > 4 ? 4 : 0)} ${y2}" stroke="${i % 2 ? d : c}" stroke-width="8" stroke-linecap="round" fill="none"/>`; } return { back: s, front: p(CAP(33, 60), c) + `<path d="M74 44C90 38 112 38 128 46" stroke="${d}" stroke-width="2" fill="none"/>` }; }
    case 'braids': { let s = ''; for (let i = 0; i < 7; i++) { const x = 72 + i * 9.3; s += `<path d="M${x} 62C${x + (i - 3) * 1.5} 52 ${100 + (i - 3) * 8} 46 ${100 + (i - 3) * 6} ${40 + Math.abs(i - 3) * 3}" stroke="${d}" stroke-width="2.4" fill="none"/>`; } return { front: p(CAP(33, 62), c) + s }; }
    case 'headband': return { back: p('M52 72C44 104 48 128 58 142L142 142C152 128 156 104 148 72C144 38 56 38 52 72Z', c),
      front: p(CAP(33, 60), c) + p('M60 70C55 92 57 112 62 126L69 118C66 102 67 86 68 72Z') + p('M140 70C145 92 143 112 138 126L131 118C134 102 133 86 132 72Z') + `<path d="M59 66Q100 54 141 66" stroke="${band}" stroke-width="8" fill="none"/>` };
  }
  return hair('short', c, band, v);
}

// ---- beards (drawn over the lower face) ----
function beard(kind, c) {
  const d = mix(c, '#000', 0.25), f = (dd, o = 1) => `<path d="${dd}" fill="${c}" opacity="${o}"/>`;
  switch (kind) {
    case 'stubble': return f('M61 100C64 128 82 142 100 142C118 142 136 128 139 100C134 110 126 112 118 114C108 110 92 110 82 114C74 112 66 110 61 100Z', 0.2) + f('M82 114C92 108 108 108 118 114C110 112 90 112 82 114Z', 0.18);
    case 'short': return f('M61 98C62 128 80 146 100 146C120 146 138 128 139 98C136 108 128 112 120 115C108 111 92 111 80 115C72 112 64 108 61 98Z', 0.88) + `<path d="M88 118C94 114 106 114 112 118" stroke="${d}" stroke-width="1" fill="none"/>`;
    case 'full': return f('M59 88C58 132 80 156 100 156C120 156 142 132 141 88C138 106 130 112 120 116C108 111 92 111 80 116C70 112 62 106 59 88Z') + `<path d="M76 130C86 142 114 142 124 130" stroke="${d}" stroke-width="2" fill="none" opacity=".5"/>`;
    case 'goatee': return f('M88 112C94 107 106 107 112 112C114 124 108 142 100 144C92 142 86 124 88 112Z') + f('M80 117C90 108 110 108 120 117C110 114 90 114 80 117Z') + f('M62 104C66 126 78 140 94 142C76 136 68 122 62 104Z', 0.2) + f('M138 104C134 126 122 140 106 142C124 136 132 122 138 104Z', 0.2);
    case 'moustache': return f('M82 116C90 109 110 109 118 116C112 116 106 114 100 115C94 114 88 116 82 116Z');
  }
  return '';
}

export function portraitSVG(player, kit) {
  const L = { ...DEF_LOOK, ...(player && player.look) }, K = { ...DEF_KIT, ...kit };
  if (player && !player.look) { L.skin = player.skin ?? L.skin; L.hair = player.hair || L.hair; L.bc = L.hair; }
  const id = hash(String((player && player.id) || (player && player.name) || 'x'));
  const skin0 = SKIN[Math.max(0, Math.min(4, L.skin | 0))], skin = mix(skin0, ((hash2(id) % 2) ? '#fff' : '#000'), (hash2(id) % 5) / 100), sh = mix(skin, '#3a1a0a', 0.22), sh2 = mix(skin, '#3a1a0a', 0.38), hi = mix(skin, '#fff', 0.18);
  const sw = { slim: 64, normal: 74, strong: 86 }[L.b] || 74, nw = L.b === 'strong' ? 17 : L.b === 'slim' ? 12 : 14;
  const hn = parseInt(id, 36) || 7, v = hn % 3, fv = (hn >> 3) % 5 - 2, bt = 2.6 + ((hn >> 6) % 4) * 0.35;
  const hc = L.hair, bc = L.bc || hc, dark = lum(skin) < 110;
  const ink = mix(hc, '#000', 0.35), eyeCol = lum(hc) > 150 && L.skin < 2 ? '#4f7490' : '#2a1a10';
  const band = lum(hc) > 170 ? K.alt : '#f4f4f4';
  const H = hair(L.hs, hc, band, v), seam = 100 - sw + 22, shirtTrim = K.alt;
  const shirt = `M${100 - sw} 200L${100 - sw} 178Q${100 - sw + 2} 160 ${100 - 32} 152L${100 - 17} 147Q100 172 ${100 + 17} 147L${100 + 32} 152Q${100 + sw - 2} 160 ${100 + sw} 178L${100 + sw} 200Z`;
  const sleeve = () => `M${100 - sw} 200L${100 - sw} 178Q${100 - sw + 2} 160 ${100 - 32} 152L${100 - sw + 22} 200Z`;
  const long = L.sleeves === 'long';
  const g = (n) => `${n}${id}`;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs>`
    + `<linearGradient id="${g('f')}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset=".55" stop-color="${skin}"/><stop offset="1" stop-color="${sh}"/></linearGradient>`
    + `<linearGradient id="${g('s')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${K.shirt}"/><stop offset="1" stop-color="${mix(K.shirt, '#000', 0.25)}"/></linearGradient></defs>`;
  s += H.back || '';
  // shoulders, neck, shirt
  s += `<rect x="${100 - nw}" y="112" width="${nw * 2}" height="48" fill="${sh}"/>`;
  s += `<path d="${shirt}" fill="url(#${g('s')})"/>`;
  s += `<path d="${sleeve(1)}" fill="${K.sleeve}"/>`;
  s += `<path d="M${100 + sw} 200L${100 + sw} 178Q${100 + sw - 2} 160 ${100 + 32} 152L${100 + sw - 22} 200Z" fill="${K.sleeve}"/>`;
  s += long ? '' : `<path d="M${100 - sw} 188L${100 - sw + 14} 188M${100 + sw} 188L${100 + sw - 14} 188" stroke="${shirtTrim}" stroke-width="5"/>`;
  s += `<path d="M${seam} 200L${100 - 34} 152M${200 - seam} 200L${100 + 34} 152" stroke="${mix(K.shirt, '#000', 0.3)}" stroke-width="1.2" opacity=".6"/>`;
  // neck skin inside collar, collar trim
  s += `<path d="M${100 - 17} 147Q100 172 ${100 + 17} 147L${100 + nw} 130L${100 - nw} 130Z" fill="${sh}"/>`;
  s += `<path d="M${100 - 18} 146Q100 174 ${100 + 18} 146" stroke="${shirtTrim}" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  s += `<ellipse cx="100" cy="134" rx="${nw + 6}" ry="9" fill="${sh2}" opacity=".5"/>`;
  // ears
  s += `<ellipse cx="59" cy="98" rx="6" ry="10" fill="${skin}"/><ellipse cx="141" cy="98" rx="6" ry="10" fill="${sh}"/><path d="M58 94Q61 98 58 103M142 94Q139 98 142 103" stroke="${sh2}" stroke-width="1.5" fill="none"/>`;
  // face
  const jaw = L.b === 'strong' ? 'M58 80C58 54 78 40 100 40C122 40 142 54 142 80C142 112 128 140 100 144C72 140 58 112 58 80Z' : 'M60 80C60 54 79 41 100 41C121 41 140 54 140 80C140 110 126 140 100 144C74 140 60 110 60 80Z';
  s += `<path d="${jaw}" fill="url(#${g('f')})"/>`;
  s += `<path d="M64 108C70 128 84 140 100 142" stroke="${sh2}" stroke-width="2" fill="none" opacity=".25"/>`;
  s += beard(L.beard, bc);
  // eyes + brows
  const eye = (x) => `<ellipse cx="${x}" cy="93" rx="7" ry="3.8" fill="#fbfbfb"/><circle cx="${x}" cy="93" r="3" fill="${eyeCol}"/><circle cx="${x}" cy="93" r="1.2" fill="#000"/><path d="M${x - 8} 92Q${x} 87 ${x + 8} 92" stroke="${sh2}" stroke-width="1.6" fill="none"/>`;
  s += eye(82 - fv * 0.6) + eye(118 + fv * 0.6);
  const bw = L.hs === 'bald' || lum(hc) > 160 ? mix(hc, '#000', 0.4) : ink;
  s += `<path d="M72 84Q82 79 92 83M108 83Q118 79 128 84" stroke="${bw}" stroke-width="${bt.toFixed(2)}" stroke-linecap="round" fill="none"/>`;
  // nose + mouth
  s += `<path d="M99 94Q96 106 94 110M101 94Q104 106 106 110" stroke="${sh2}" stroke-width="1.6" fill="none" opacity=".45"/><path d="M93 111Q100 116 107 111" stroke="${sh2}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  const lip = dark ? mix(skin, '#000', 0.35) : mix(skin, '#b03a3a', 0.55);
  s += `<path d="M90 125Q100 129 110 125Q100 124 90 125Z" fill="${lip}"/><path d="M90 125Q100 123 110 125" stroke="${mix(lip, '#000', 0.3)}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
  s += H.front || '';
  return s + '</svg>';
}

export function portraitDataURL(player, kit) { return 'data:image/svg+xml;utf8,' + encodeURIComponent(portraitSVG(player, kit)); }
