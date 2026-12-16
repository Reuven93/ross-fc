// Local Wi-Fi link for Ross FC 27: two iPads, WebRTC data channels, NO server, NO STUN/TURN, NO internet.
// The connection "code" (SDP, minified) is swapped by QR code or pasted text.
//
//   const host = createHost();   const code1 = await host.makeOffer();      // show as QR
//   const guest = createGuest(); const code2 = await guest.acceptOffer(code1); // show as QR
//   await host.acceptAnswer(code2);
//   await Promise.all([host.ready, guest.ready]);  // both channels open
//   link.send({t:'state', ...}, true)   // fast = unordered, no retransmits (state / input)
//   link.send({t:'goal'})               // reliable + ordered (events)
//
// Code format: binary (header, ufrag, pwd, sha-256 fingerprint, candidates, checksum) written as
// base-44 text using only the QR "alphanumeric" alphabet (0-9 A-Z $ % * + - . / :). That is
// ~8.1 bits per byte inside the QR (denser than base64 in byte mode), upper-case only, no spaces.

const ALPHA = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$%*+-./:';
const NCH = 44n;
const GATHER_CAP_MS = 3000;
const HEARTBEAT_MS = 1000;
const DEAD_MS = 5000;
const VERSION = 1;

// ---------- code <-> bytes ----------
function bytesToCode(bytes) {
  let n = 1n; // sentinel keeps leading zero bytes
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  let s = '';
  while (n > 0n) { s = ALPHA[Number(n % NCH)] + s; n /= NCH; }
  return s;
}
function codeToBytes(code) {
  const c = String(code).toUpperCase().replace(/[\s\u200b]+/g, '');
  if (!c) throw new Error('Empty code');
  let n = 0n;
  for (const ch of c) {
    const i = ALPHA.indexOf(ch);
    if (i < 0) throw new Error('Bad character in code: ' + ch);
    n = n * NCH + BigInt(i);
  }
  const out = [];
  while (n > 1n) { out.push(Number(n & 255n)); n >>= 8n; }
  if (n !== 1n) throw new Error('Bad code');
  return Uint8Array.from(out.reverse());
}
const fletcher = (b, end) => { let x = 1, y = 0; for (let i = 0; i < end; i++) { x = (x + b[i]) % 255; y = (y + x) % 255; } return (y << 8) | x; };

// ---------- SDP <-> minimal description ----------
const MDNS = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i;
const hex2 = (h) => h.match(/../g).map(x => parseInt(x, 16));

function parseSDP(sdp) {
  const lines = sdp.split(/\r?\n/);
  const get = (p) => { const l = lines.find(x => x.startsWith(p)); return l ? l.slice(p.length).trim() : null; };
  const ufrag = get('a=ice-ufrag:'), pwd = get('a=ice-pwd:'), fpl = get('a=fingerprint:'), setup = get('a=setup:');
  if (!ufrag || !pwd || !fpl) throw new Error('SDP is missing ICE/DTLS info');
  const [alg, fp] = fpl.split(/\s+/);
  if (alg.toLowerCase() !== 'sha-256') throw new Error('Unsupported fingerprint ' + alg);
  const cands = [];
  for (const l of lines) {
    if (!l.startsWith('a=candidate:')) continue;
    const p = l.slice(12).trim().split(/\s+/); // foundation comp proto prio addr port typ type
    if (p[1] !== '1' || p[2].toLowerCase() !== 'udp' || p[6] !== 'typ') continue;
    const addr = p[4], port = +p[5], typ = p[7];
    const type = { host: 0, srflx: 1, prflx: 2, relay: 3 }[typ];
    if (type === undefined) continue;
    let kind, bytes;
    const m4 = addr.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    const mm = addr.match(MDNS);
    if (m4) { if (+m4[1] === 169 && +m4[2] === 254) continue; kind = 0; bytes = m4.slice(1).map(Number); }
    else if (mm) { kind = 1; bytes = hex2(mm.slice(1).join('')); }
    else if (addr.includes(':')) { if (/^fe80/i.test(addr)) continue; kind = 2; bytes = ip6bytes(addr); if (!bytes) continue; }
    else continue;
    if (!(port > 0 && port < 65536)) continue;
    cands.push({ kind, type, bytes, port });
  }
  // prefer IPv4/mDNS (LAN); IPv6 only if nothing else; at most 6
  let use = cands.filter(c => c.kind !== 2);
  if (!use.length) use = cands.filter(c => c.kind === 2);
  const seen = new Set();
  use = use.filter(c => { const k = c.kind + c.bytes.join(',') + ':' + c.port; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
  if (!use.length) throw new Error('No network address found (is Wi-Fi on?)');
  return { ufrag, pwd, fp: fp.split(':').map(h => parseInt(h, 16)), setup: setup || 'actpass', cands: use };
}
function ip6bytes(a) {
  let [h, t] = a.split('::'); const hp = h ? h.split(':') : [], tp = t !== undefined ? (t ? t.split(':') : []) : null;
  let parts = hp; if (tp) { const fill = 8 - hp.length - tp.length; if (fill < 0) return null; parts = [...hp, ...Array(fill).fill('0'), ...tp]; }
  if (parts.length !== 8) return null;
  const out = []; for (const p of parts) { const v = parseInt(p || '0', 16); if (!(v >= 0 && v < 65536)) return null; out.push(v >> 8, v & 255); } return out;
}
function ip6str(b) { const w = []; for (let i = 0; i < 16; i += 2) w.push(((b[i] << 8) | b[i + 1]).toString(16)); return w.join(':'); }
const hexs = (b) => b.map(x => x.toString(16).padStart(2, '0')).join('');

// description -> code. kind: 0 offer, 1 answer
function packDesc(d, kind) {
  const enc = new TextEncoder();
  const u = enc.encode(d.ufrag), p = enc.encode(d.pwd);
  if (u.length > 255 || p.length > 255) throw new Error('ICE strings too long');
  const setupN = { actpass: 0, active: 1, passive: 2 }[d.setup] ?? 0;
  const out = [(VERSION << 4) | (kind << 3) | setupN, u.length, ...u, p.length, ...p, ...d.fp, d.cands.length];
  for (const c of d.cands) { out.push((c.kind << 4) | c.type, ...c.bytes, c.port >> 8, c.port & 255); }
  const ck = fletcher(out, out.length);
  out.push(ck >> 8, ck & 255);
  return bytesToCode(out);
}
function unpackDesc(code, wantKind) {
  const b = codeToBytes(code);
  if (b.length < 40) throw new Error('Code is too short');
  const ck = fletcher(b, b.length - 2);
  if (((b[b.length - 2] << 8) | b[b.length - 1]) !== ck) throw new Error('Code is damaged. Please scan again.');
  let i = 0;
  const h = b[i++];
  if ((h >> 4) !== VERSION) throw new Error('Code is from a different game version');
  const kind = (h >> 3) & 1;
  if (wantKind !== undefined && kind !== wantKind) throw new Error(wantKind === 0 ? 'This is not the first code' : 'This is not the answer code');
  const setup = ['actpass', 'active', 'passive'][h & 7] || 'actpass';
  const dec = new TextDecoder();
  const ul = b[i++]; const ufrag = dec.decode(b.subarray(i, i + ul)); i += ul;
  const pl = b[i++]; const pwd = dec.decode(b.subarray(i, i + pl)); i += pl;
  const fp = Array.from(b.subarray(i, i + 32)); i += 32;
  const n = b[i++]; const cands = [];
  for (let k = 0; k < n; k++) {
    const kt = b[i++]; const kind2 = kt >> 4, type = kt & 15;
    const len = kind2 === 0 ? 4 : 16; const bytes = Array.from(b.subarray(i, i + len)); i += len;
    const port = (b[i] << 8) | b[i + 1]; i += 2;
    cands.push({ kind: kind2, type, bytes, port });
  }
  if (i !== b.length - 2) throw new Error('Code has the wrong length');
  return { ufrag, pwd, fp, setup, cands, kind };
}
function buildSDP(d) {
  const T = ['host', 'srflx', 'prflx', 'relay'];
  const L = [
    'v=0', 'o=- ' + (Date.now() % 1e9 + 4611731400430051336) + ' 2 IN IP4 127.0.0.1', 's=-', 't=0 0',
    'a=group:BUNDLE 0', 'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 0.0.0.0',
  ];
  d.cands.forEach((c, i) => {
    const addr = c.kind === 0 ? c.bytes.join('.') : c.kind === 1
      ? [hexs(c.bytes.slice(0, 4)), hexs(c.bytes.slice(4, 6)), hexs(c.bytes.slice(6, 8)), hexs(c.bytes.slice(8, 10)), hexs(c.bytes.slice(10, 16))].join('-') + '.local'
      : ip6str(c.bytes);
    const prio = 2122260223 - i * 256 - (c.type ? 1000000 * c.type : 0);
    L.push(`a=candidate:${i + 1} 1 udp ${prio} ${addr} ${c.port} typ ${T[c.type]} generation 0`);
  });
  L.push('a=end-of-candidates', 'a=ice-ufrag:' + d.ufrag, 'a=ice-pwd:' + d.pwd,
    'a=fingerprint:sha-256 ' + d.fp.map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(':'),
    'a=setup:' + d.setup, 'a=mid:0', 'a=sctp-port:5000', 'a=max-message-size:262144');
  return L.join('\r\n') + '\r\n';
}

// exported for tests/tools
export const codec = { bytesToCode, codeToBytes, parseSDP, packDesc, unpackDesc, buildSDP };

// ---------- link ----------
function makeLink(isHost) {
  const pc = new RTCPeerConnection({ iceServers: [] }); // LAN only: no STUN/TURN
  const link = {
    isHost, pc, rtt: 0, state: 'new', // new | connecting | open | closed
    ready: null, send: null, onMessage: null, onClose: null, close: null,
  };
  let msgFn = null, closeFn = null, closed = false, openCount = 0, lastRx = performance.now(), timer = 0;
  const backlog = [];
  let resolveReady; link.ready = new Promise(r => { resolveReady = r; });

  const rel = pc.createDataChannel('rel', { negotiated: true, id: 0, ordered: true });
  const fast = pc.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });

  const doClose = (why) => {
    if (closed) return; closed = true; link.state = 'closed'; link.closeReason = why;
    clearInterval(timer);
    try { rel.close(); } catch (e) {} try { fast.close(); } catch (e) {} try { pc.close(); } catch (e) {}
    if (closeFn) try { closeFn(why); } catch (e) { console.error(e); }
  };
  const incoming = (ev) => {
    lastRx = performance.now();
    let o; try { o = JSON.parse(ev.data); } catch (e) { return; }
    if (o && o._) { // internal heartbeat
      if (o._ === 'p') { try { fast.readyState === 'open' && fast.send(JSON.stringify({ _: 'q', t: o.t })); } catch (e) {} }
      else if (o._ === 'q') { const r = performance.now() - o.t; link.rtt = link.rtt ? link.rtt * 0.7 + r * 0.3 : r; }
      return;
    }
    if (msgFn) { try { msgFn(o); } catch (e) { console.error(e); } } else backlog.push(o);
  };
  rel.onmessage = incoming; fast.onmessage = incoming;
  const opened = () => {
    if (++openCount < 2) return;
    link.state = 'open'; lastRx = performance.now();
    timer = setInterval(() => {
      if (performance.now() - lastRx > DEAD_MS) return doClose('timeout');
      try { fast.readyState === 'open' && fast.send(JSON.stringify({ _: 'p', t: performance.now() })); } catch (e) {}
      try { rel.readyState === 'open' && rel.send('{"_":"k"}'); } catch (e) {}
    }, HEARTBEAT_MS);
    resolveReady(link);
  };
  rel.onopen = opened; fast.onopen = opened;
  rel.onclose = () => doClose('channel'); fast.onclose = () => doClose('channel');
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connecting') { if (link.state === 'new') link.state = 'connecting'; }
    else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') doClose(pc.connectionState);
    // 'disconnected' can recover; the 5 s heartbeat timer decides
  };

  link.send = (obj, fastCh = false) => {
    const ch = fastCh ? fast : rel;
    if (ch.readyState !== 'open') return false;
    try { ch.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
  };
  link.onMessage = (fn) => { msgFn = fn; if (fn) while (backlog.length) { const o = backlog.shift(); try { fn(o); } catch (e) { console.error(e); } } };
  link.onClose = (fn) => { closeFn = fn; if (closed && fn) fn(link.closeReason); };
  link.close = () => doClose('local');
  link.bufferedAmount = () => fast.bufferedAmount;

  link._gather = () => new Promise((res) => {
    if (pc.iceGatheringState === 'complete') return res();
    const t = setTimeout(done, GATHER_CAP_MS);
    function done() { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', chk); res(); }
    function chk() { if (pc.iceGatheringState === 'complete') done(); }
    pc.addEventListener('icegatheringstatechange', chk);
  });
  return link;
}

// Host (iPad A): makeOffer() -> code string; acceptAnswer(code) after the guest's answer code is scanned.
export function createHost() {
  const link = makeLink(true);
  link.makeOffer = async () => {
    const offer = await link.pc.createOffer();
    await link.pc.setLocalDescription(offer);
    await link._gather();
    return packDesc(parseSDP(link.pc.localDescription.sdp), 0);
  };
  link.acceptAnswer = async (code) => {
    const d = unpackDesc(code, 1);
    await link.pc.setRemoteDescription({ type: 'answer', sdp: buildSDP(d) });
  };
  return link;
}

// Guest (iPad B): acceptOffer(code) -> answer code string.
export function createGuest() {
  const link = makeLink(false);
  link.acceptOffer = async (code) => {
    const d = unpackDesc(code, 0);
    await link.pc.setRemoteDescription({ type: 'offer', sdp: buildSDP(d) });
    const ans = await link.pc.createAnswer();
    await link.pc.setLocalDescription(ans);
    await link._gather();
    return packDesc(parseSDP(link.pc.localDescription.sdp), 1);
  };
  return link;
}
