// Wi-Fi match menu: two iPads on the same Wi-Fi swap codes with QR pictures (or pasted text).
// wifiMenu({ onConnected(link), back() }) renders into #ui. No server, nothing leaves the Wi-Fi.
import { createHost, createGuest } from './net.js';
import { drawQR, decodeImageData, loadDecoder } from './vendor/qr.js';

const CONNECT_TIMEOUT_MS = 15000;
const SAME_WIFI = 'Are both iPads on the same Wi-Fi?';

export function wifiMenu({ onConnected, back }) {
  const $ui = document.getElementById('ui');
  let link = null, stream = null, video = null, raf = 0, timers = [], handed = false, dead = false, scanOn = false, audioCtx = null;
  let myCode = '';

  const q = (id) => document.getElementById(id);
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  function beep() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; g.gain.value = 0.12; o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + 0.12);
    } catch (e) {}
  }
  function stopCam() {
    scanOn = false; cancelAnimationFrame(raf);
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    if (video) { try { video.pause(); video.srcObject = null; } catch (e) {} video = null; }
  }
  function dropLink() { const l = link; link = null; if (l && !handed) l.close(); }
  function leave() { dead = true; clearTimers(); stopCam(); dropLink(); back && back(); }

  function paint(title, body, onBack) {
    stopCam();
    $ui.classList.remove('hidden');
    $ui.innerHTML = `<div class="screen wifi"><div class="top"><button class="back" id="w-back">◀ Back</button><h2>${title}</h2><div class="spacer"></div></div>${body}</div>`;
    q('w-back').onclick = (e) => { e.stopPropagation(); clearTimers(); stopCam(); dropLink(); onBack ? onBack() : choose(); };
  }
  const status = (msg, cls = '') => { const el = q('w-status'); if (el) { el.textContent = msg; el.className = 'wifi-status ' + cls; } };
  const on = (id, fn) => { const el = q(id); if (el) el.onclick = (e) => { e.stopPropagation(); fn(e); }; };

  // ----- link wiring -----
  function wire(l) {
    l.ready.then(() => { if (l === link && !dead) done(l); });
    l.onClose(() => { if (l !== link || handed || dead) return; fail('The connection stopped. ' + SAME_WIFI); });
    l.pc.addEventListener('connectionstatechange', () => { if (l === link && l.pc.connectionState === 'connecting') status('Connecting...'); });
  }
  function done(l) {
    handed = true; clearTimers(); stopCam();
    beep();
    paint('Wi-Fi match', `<div class="wifi-body"><div class="wifi-text"><div class="wifi-big ok">Connected! ✅</div></div></div>`);
    onConnected && onConnected(l);
  }
  function fail(msg) {
    clearTimers(); stopCam(); dropLink();
    paint('Wi-Fi match', `<div class="wifi-body"><div class="wifi-text"><div class="wifi-big bad">Could not connect 😕</div><p>${msg}</p>
      <div class="row" style="justify-content:center"><button class="btn gold" id="w-again">Try again</button><button class="btn grey" id="w-leave">Back</button></div></div></div>`);
    on('w-again', choose); on('w-leave', leave);
  }
  function startConnectTimer() {
    status('Connecting...');
    later(() => { if (link && !handed) fail('It took too long. ' + SAME_WIFI); }, CONNECT_TIMEOUT_MS);
  }

  // ----- camera + scanning -----
  async function openCam() {
    const md = navigator.mediaDevices;
    if (!md || !md.getUserMedia) throw Object.assign(new Error('no camera api'), { name: 'NoCamera' });
    const tries = [{ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }, { video: { facingMode: 'user' }, audio: false }, { video: true, audio: false }];
    let err;
    for (const c of tries) {
      try { return await md.getUserMedia(c); } catch (e) { err = e; if (e.name === 'NotAllowedError' || e.name === 'SecurityError') break; }
    }
    throw err;
  }
  // Starts the camera in #w-video and calls onText(text) -> Promise<boolean> for each decoded QR (true = accepted, stop).
  async function startScan(onText, onNoCam) {
    video = q('w-video');
    try {
      stream = await openCam();
      if (!video) { stopCam(); return; }
      video.setAttribute('playsinline', ''); video.muted = true; video.srcObject = stream;
      await video.play();
      await loadDecoder();
    } catch (e) {
      stopCam();
      onNoCam(e.name === 'NotAllowedError' ? 'Camera is off. Allow the camera, or type the code instead.' : 'No camera here (it needs https). Type the code instead.');
      return;
    }
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
    const vid = video; let last = 0, busy = false; scanOn = true;
    const tick = async (t) => {
      if (!scanOn || vid !== video) return;
      raf = requestAnimationFrame(tick);
      if (busy || t - last < 90 || vid.readyState < 2 || !vid.videoWidth) return;
      last = t; busy = true;
      try {
        const w = Math.min(640, vid.videoWidth), h = Math.round(w * vid.videoHeight / vid.videoWidth);
        cv.width = w; cv.height = h; g.drawImage(vid, 0, 0, w, h);
        const txt = await decodeImageData(g.getImageData(0, 0, w, h));
        if (txt && scanOn) {
          scanOn = false; // pause while we check it
          const ok = await onText(txt);
          if (!ok && vid === video) { scanOn = true; raf = requestAnimationFrame(tick); }
        }
      } catch (e) { console.warn(e); } finally { busy = false; }
    };
    raf = requestAnimationFrame(tick);
  }

  const camBox = (text) => `<div class="wifi-cam"><video id="w-video" playsinline muted autoplay></video><div class="wifi-frame"></div></div>`;
  const qrBox = () => `<div class="wifi-qr"><canvas id="w-qr"></canvas></div>`;
  const textBox = (id, label, ro, val = '') => `<label class="wifi-lbl">${label}</label><textarea id="${id}" class="wifi-code" ${ro ? 'readonly' : ''} spellcheck="false" autocapitalize="characters" autocomplete="off" autocorrect="off">${val}</textarea>`;
  function copyBtn(btnId, taId) {
    on(btnId, async () => {
      const ta = q(taId); ta.select(); ta.setSelectionRange(0, 99999);
      try { await navigator.clipboard.writeText(ta.value); } catch (e) { try { document.execCommand('copy'); } catch (e2) {} }
      q(btnId).textContent = 'Copied ✓';
    });
  }

  // ----- screens -----
  function choose() {
    clearTimers(); dropLink(); handed = false;
    paint('Wi-Fi match', `<div class="wifi-body"><div class="wifi-choose">
      <p class="wifi-text">Play a friend on <b>another iPad</b>!<br>Both iPads must use the <b>same Wi-Fi</b>.<br>One iPad makes a game. The other iPad joins it.</p>
      <div class="wifi-tiles"><button class="tile t3" id="w-host"><span class="ic">📣</span>Make a game<span class="sub">This iPad shows a picture</span></button>
      <button class="tile t2" id="w-join"><span class="ic">📷</span>Join a game<span class="sub">This iPad scans the picture</span></button></div></div></div>`, leave);
    on('w-host', () => host('qr')); on('w-join', () => join('qr'));
  }

  // HOST: 1) make code, show QR  2) scan the answer (camera or typed)
  async function host(mode) {
    clearTimers(); dropLink(); handed = false;
    link = createHost(); const l = link; wire(l);
    paint('Make a game', `<div class="wifi-body"><div class="wifi-text"><div class="wifi-big">Making your picture...</div></div></div>`);
    try { myCode = await l.makeOffer(); } catch (e) { if (l === link) fail('Something went wrong: ' + e.message); return; }
    if (l !== link) return;
    mode === 'text' ? hostText() : hostShow();
  }
  function hostShow() {
    paint('Make a game', `<div class="wifi-body">${qrBox()}<div class="wifi-text">
      <ol class="wifi-steps"><li>Hold this iPad so the other iPad can see the picture.</li>
      <li>On the other iPad, tap <b>Join a game</b> and point its camera at this picture.</li>
      <li>Then the other iPad shows a picture. Tap <b>NEXT</b> here.</li></ol>
      <div class="row"><button class="btn gold" id="w-next">NEXT ▶</button></div>
      <p><a class="wifi-link" id="w-txt">Type a code instead</a></p></div></div>`, undefined);
    drawQR(q('w-qr'), myCode, 440);
    on('w-next', hostScan); on('w-txt', () => hostText());
  }
  function hostScan() {
    paint('Make a game', `<div class="wifi-body">${camBox()}<div class="wifi-text">
      <div class="wifi-big">Now scan the other iPad</div><p>Point this iPad's camera at the picture on the other iPad.</p>
      <div id="w-status" class="wifi-status">Looking for the picture...</div>
      <div class="row"><button class="btn grey" id="w-prev">◀ Show my picture again</button></div>
      <p><a class="wifi-link" id="w-txt">Type a code instead</a></p></div></div>`);
    on('w-prev', hostShow); on('w-txt', () => hostText());
    startScan((txt) => hostAnswer(txt), (m) => { hostText(m); });
  }
  async function hostAnswer(txt) {
    const l = link;
    try { await l.acceptAnswer(txt); } catch (e) { status('That is not the right picture. Try again.', 'bad'); return false; }
    if (l !== link) return true;
    beep(); stopCam(); connecting('Make a game'); return true;
  }
  function hostText(note) {
    paint('Make a game', `<div class="wifi-body wifi-col"><div class="wifi-text">${note ? `<p class="wifi-status bad">${note}</p>` : ''}
      ${textBox('w-mine', 'Your code (give it to the other iPad):', true, myCode)}<div class="row"><button class="btn blue" id="w-copy">Copy</button><button class="btn grey" id="w-pic">Show as picture</button></div>
      ${textBox('w-theirs', 'Their code (paste it here):', false)}
      <div class="row"><button class="btn gold" id="w-use">Connect</button></div><div id="w-status" class="wifi-status"></div></div></div>`);
    copyBtn('w-copy', 'w-mine'); on('w-pic', hostShow);
    on('w-use', async () => { try { await link.acceptAnswer(q('w-theirs').value); connecting('Make a game'); } catch (e) { status(e.message, 'bad'); } });
  }

  // JOIN: 1) scan host QR (camera or typed)  2) show our answer QR
  function join(mode) {
    clearTimers(); dropLink(); handed = false;
    link = createGuest(); wire(link);
    mode === 'text' ? joinText() : joinScan();
  }
  function joinScan() {
    paint('Join a game', `<div class="wifi-body">${camBox()}<div class="wifi-text">
      <div class="wifi-big">Scan the other iPad</div><p>On the other iPad, tap <b>Make a game</b>. Then point this iPad's camera at the picture on that iPad.</p>
      <div id="w-status" class="wifi-status">Looking for the picture...</div>
      <p><a class="wifi-link" id="w-txt">Type a code instead</a></p></div></div>`);
    on('w-txt', () => joinText());
    startScan((txt) => joinOffer(txt, false), (m) => joinText(m));
  }
  async function joinOffer(txt, typed) {
    const l = link; let ans;
    try { ans = await l.acceptOffer(txt); } catch (e) { status(typed ? e.message : 'That is not the right picture. Try again.', 'bad'); return false; }
    if (l !== link) return true;
    myCode = ans; beep(); stopCam();
    return typed ? (joinAnswerText(), true) : (joinAnswerShow(), true);
  }
  function joinAnswerShow() {
    paint('Join a game', `<div class="wifi-body">${qrBox()}<div class="wifi-text">
      <div class="wifi-big">Now show this picture</div><p>Hold this iPad so the other iPad's camera can see this picture.<br>The game starts by itself!</p>
      <div id="w-status" class="wifi-status">Waiting for the other iPad...</div>
      <p><a class="wifi-link" id="w-txt">Type a code instead</a></p></div></div>`);
    drawQR(q('w-qr'), myCode, 440); on('w-txt', joinAnswerText);
  }
  function joinAnswerText() {
    paint('Join a game', `<div class="wifi-body wifi-col"><div class="wifi-text">
      ${textBox('w-mine', 'Your code (give it back to the first iPad):', true, myCode)}<div class="row"><button class="btn blue" id="w-copy">Copy</button><button class="btn grey" id="w-pic">Show as picture</button></div>
      <div id="w-status" class="wifi-status">Waiting for the other iPad...</div></div></div>`);
    copyBtn('w-copy', 'w-mine'); on('w-pic', joinAnswerShow);
  }
  function joinText(note) {
    paint('Join a game', `<div class="wifi-body wifi-col"><div class="wifi-text">${note ? `<p class="wifi-status bad">${note}</p>` : ''}
      ${textBox('w-theirs', 'Code from the other iPad (paste it here):', false)}
      <div class="row"><button class="btn gold" id="w-use">Use code</button></div><div id="w-status" class="wifi-status"></div></div></div>`);
    on('w-use', () => joinOffer(q('w-theirs').value, true));
  }

  function connecting(title) {
    clearTimers();
    paint(title, `<div class="wifi-body"><div class="wifi-text"><div class="wifi-big">Connecting...</div><div class="wifi-spin"></div>
      <div id="w-status" class="wifi-status">Connecting...</div></div></div>`);
    startConnectTimer();
  }

  choose();
  return { close: leave };
}
