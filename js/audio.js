// Sound made in code (no files): crowd, whistle, kicks, goal roar, plus spoken commentary.
let ac = null, crowdGain = null, master = null;
export const settings = { sound: true, voice: true };

export function unlockAudio() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ac.createGain(); master.gain.value = 0.8; master.connect(ac.destination);
  // looping crowd noise
  const len = ac.sampleRate * 3, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  let last = 0; for (let i = 0; i < len; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 6; }
  const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
  const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
  crowdGain = ac.createGain(); crowdGain.gain.value = 0;
  src.connect(bp); bp.connect(crowdGain); crowdGain.connect(master); src.start();
}
export function crowd(level) { if (!ac || !crowdGain) return; crowdGain.gain.setTargetAtTime(settings.sound ? level : 0, ac.currentTime, 0.4); }

function noiseBurst(dur, freq, vol, type = 'lowpass') {
  if (!ac || !settings.sound) return;
  const len = Math.floor(ac.sampleRate * dur), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
  const s = ac.createBufferSource(); s.buffer = buf; const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = ac.createGain(); g.gain.value = vol; s.connect(f); f.connect(g); g.connect(master); s.start();
}
export function kick(power = 0.5) { noiseBurst(0.09, 400 + power * 500, 0.6 + power * 0.6); tone(90 + power * 40, 0.08, 0.5, 'sine'); }
function tone(f, dur, vol, type = 'square', at = 0) {
  if (!ac || !settings.sound) return;
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f;
  const t0 = ac.currentTime + at; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
  return o;
}
export function whistle(n = 1) {
  if (!ac || !settings.sound) return;
  for (let i = 0; i < n; i++) {
    const long = n === 3 && i === 2; const o = tone(2900, long ? 0.9 : 0.3, 0.18, 'sine', i * 0.45);
    if (o) { const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 38; lg.gain.value = 120; lfo.connect(lg); lg.connect(o.frequency); lfo.start(ac.currentTime + i * 0.45); lfo.stop(ac.currentTime + i * 0.45 + 1); }
  }
}
export function roar() { if (!ac) return; crowd(1.0); setTimeout(() => crowd(0.35), 3500); noiseBurst(2.5, 900, 0.5, 'bandpass'); }
export function post() { tone(660, 0.35, 0.3, 'triangle'); tone(990, 0.3, 0.2, 'triangle', 0.02); }
export function click() { tone(880, 0.05, 0.15, 'square'); }
export function fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 0.18, 'triangle', i * 0.12)); }

export function say(text) {
  if (!settings.voice || !window.speechSynthesis) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 1.05; u.pitch = 1.05; u.lang = 'en-GB'; speechSynthesis.speak(u); } catch {}
}
