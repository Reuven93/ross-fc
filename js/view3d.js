// 3D match view (three.js, all files in the repo, works offline).
// The match engine stays in match.js; this file only draws it. World axes are the engine's own:
// x along the pitch (0..105), y across (0..68), z up, metres. The three.js camera copies match.cam
// (same position, target and focal length), so the 2D overlay (HUD, labels, power bar) lines up exactly.
import * as THREE from './vendor/three/three.module.min.js';
import { GLTFLoader } from './vendor/three/GLTFLoader.js';
import { clone as cloneSkinned } from './vendor/three/SkeletonUtils.js';
import { mergeGeometries } from './vendor/three/BufferGeometryUtils.js';
import { PW, PH, SKIN, BOOTS, ADS, lookOf } from './render.js';

const GY = PH / 2, POST = 3.66, BAR = 2.44, BALL_R = 0.16;
const PARTS = 9; // shirt, sleeve, skin, shorts, socks, boots, hands, hair (colour only), face/head (skin; face and hairline drawn in the shader)
const PAT = { plain: 0, stripes: 1, pinstripe: 2, hoops: 3, halves: 4, sash: 5 };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export async function createView3D() {
  const canvas = document.createElement('canvas'); canvas.id = 'game3d';
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;display:block;pointer-events:none';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 700); camera.up.set(0, 0, 1);
  scene.background = skyTexture();
  scene.fog = new THREE.Fog(0x1a2440, 160, 420);

  // ---- light: soft sky + one shadow light (the floodlights) ----
  scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x2a4a22, 0.85).translateZ(10));
  const sun = new THREE.DirectionalLight(0xfff4e0, 3.1); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = -38; sc.right = 38; sc.top = 30; sc.bottom = -30; sc.near = 10; sc.far = 160;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; scene.add(sun, sun.target);

  buildPitch(scene, aniso);
  const stadium = buildStadium(scene, aniso);
  const goals = [buildGoal(scene, 0), buildGoal(scene, 1)];

  // ---- ball ----
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 28, 18), new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.45, metalness: 0, emissive: 0x303030 }));
  ball.castShadow = true; scene.add(ball);
  const trail = makeTrail(scene);

  // ---- marker ring under the player each child controls ----
  const ringGeo = new THREE.RingGeometry(0.62, 0.86, 40);
  const rings = [0x3dd6ff, 0xff9d3d].map(c => { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false })); m.renderOrder = 2; m.visible = false; scene.add(m); return m; });

  // ---- players ----
  const gltf = await new GLTFLoader().loadAsync('models/player.glb');
  const rig = preparePlayerModel(gltf);
  const players = new Map(); // engine player object -> Player3D
  let teamsKey = '';

  // ---- speed: lower the pixel ratio when the frame rate drops ----
  const prSteps = [1.5, 1.25, 1.0, 0.85]; let prI = 0, fpsAcc = 0, fpsN = 0, fpsLast = 0, fps = 60, lastNow = 0;
  const dprCap = () => Math.min(window.devicePixelRatio || 1, prSteps[prI]);
  let W = 0, H = 0, PR = 0;
  function size(w, h) { const pr = dprCap(); if (w !== W || h !== H || pr !== PR) { W = w; H = h; PR = pr; renderer.setPixelRatio(pr); renderer.setSize(w, h, false); } }

  let lastM = null;
  function syncPlayers(m) {
    const key = m.players.map(p => p.side + ':' + p.name + ':' + (p.kit && p.kit.shirt)).join('|');
    if (key !== teamsKey || m !== lastM || m.players.some(p => !players.has(p))) { lastM = m; for (const P of players.values()) P.dispose(scene); players.clear(); teamsKey = key; for (const p of m.players) players.set(p, new Player3D(rig, p, scene)); }
  }

  let ballAxis = new THREE.Vector3(1, 0, 0); const qTmp = new THREE.Quaternion(); let msSum = 0, msN = 0, msMax = 0, msOut = 0, msMaxOut = 0, this_px = null, this_py = null;
  function render(m, w, h, now) {
    const t0 = performance.now();
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 1 / 60; lastNow = now;
    // fps meter (worst case over the last second) + adaptive pixel ratio
    fpsAcc += dt; fpsN++; if (fpsAcc >= 1) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; if (now - fpsLast > 2500) { if (fps < 50 && prI < prSteps.length - 1) { prI++; fpsLast = now; } } }
    size(w, h); syncPlayers(m);
    const c = m.cam; // already set up by the engine this frame
    const sh = c.shake ? (Math.random() - 0.5) * c.shake * 0.012 : 0;
    camera.position.set(c.pos[0] + sh, c.pos[1], c.pos[2] + sh * 0.5); camera.lookAt(c.tgt[0], c.tgt[1], c.tgt[2]);
    camera.fov = 2 * Math.atan(h / 2 / c.f) * 180 / Math.PI; camera.aspect = w / h; camera.updateProjectionMatrix();
    // shadow box follows the action
    sun.target.position.set(c.tgt[0], c.tgt[1], 0); sun.position.set(c.tgt[0] - 28, c.tgt[1] - 34, 70); sun.target.updateMatrixWorld();
    for (const [p, P] of players) P.update(p, m, dt);
    // rings
    rings.forEach((r, i) => r.visible = false);
    if (m.state !== 'goal' && m.state !== 'replay') for (const hh of m.humans) { const cp = m.ctrl && m.ctrl[hh.side]; if (!cp || cp.hidden) continue; const r = rings[hh.side === 0 ? 0 : 1]; r.visible = true; r.position.set(cp.x, cp.y, 0.03); r.scale.setScalar(1 + Math.sin(m.t * 6) * 0.06); }
    // ball
    const b = m.ball; ball.position.set(b.x, b.y, (b.z || 0) + BALL_R);
    // roll from the real movement (also right on the Wi-Fi guest, where the ball has no speed values)
    const mvx = (b.x - (this_px ?? b.x)) / dt, mvy = (b.y - (this_py ?? b.y)) / dt; this_px = b.x; this_py = b.y;
    const v = Math.min(40, Math.hypot(mvx, mvy));
    if (v > 0.05 && v < 40) { ballAxis.set(-mvy / v, mvx / v, 0); qTmp.setFromAxisAngle(ballAxis, v * dt / BALL_R * (b.z > 0.05 ? 0.6 : 1)); ball.quaternion.premultiply(qTmp); }
    trail.update(b, v);
    for (const g of goals) g.update(b, dt);
    stadium.update(m.t, m.excite || 0, dt);
    renderer.render(scene, camera);
    const ms = performance.now() - t0; msSum += ms; msN++; msMax = Math.max(msMax, ms); if (msN >= 60) { msOut = msSum / msN; msMaxOut = msMax; msSum = 0; msN = 0; msMax = 0; }
  }
  function info() { return { fps: Math.round(fps), jsMs: +msOut.toFixed(2), jsMsMax: +msMaxOut.toFixed(2), pixelRatio: renderer.getPixelRatio(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }; }
  function show(v) { canvas.style.display = v ? 'block' : 'none'; }
  function dispose() { for (const P of players.values()) P.dispose(scene); players.clear(); renderer.dispose(); canvas.remove(); }
  return { canvas, render, info, show, dispose };
}

// ================= player model =================
// one shared geometry; each vertex gets a "part" (shirt, shorts, skin, ...) from the bone that moves it most
function preparePlayerModel(gltf) {
  const root = gltf.scene; let mesh = null; root.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
  const geo = mesh.geometry, skel = mesh.skeleton, names = skel.bones.map(b => b.name);
  const pos = geo.attributes.position, sj = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, n = pos.count;
  let headTop = 0; for (let i = 0; i < n; i++) headTop = Math.max(headTop, pos.getY(i));
  const part = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = sj.getComponent(i, k); } }
    const nm = names[bi] || '', y = pos.getY(i), z = pos.getZ(i);
    let p = 0;
    if (/spine|shoulder/.test(nm)) p = 0;
    else if (/upper_arm/.test(nm)) p = 1;
    else if (/forearm|neck/.test(nm)) p = 2;
    else if (/hand|f_|thumb|palm/.test(nm)) p = 6;
    else if (/head/.test(nm)) p = 8; // hairline, face and beard are drawn in the kit shader from the bind position
    else if (/hips/.test(nm)) p = 3;
    else if (/thigh/.test(nm)) p = y > 0.64 ? 3 : 2;
    else if (/shin/.test(nm)) p = y > 0.47 ? 2 : 4;
    else if (/foot|toe/.test(nm)) p = 5;
    part[i] = p;
  }
  geo.setAttribute('part', new THREE.BufferAttribute(part, 1));
  geo.deleteAttribute('uv'); geo.computeBoundingSphere();
  // clips: keep the hips over the same spot on the ground (the engine moves the players). The rig's root is turned so
  // that its local z is up: x and y are frozen, z (height) stays animated.
  const clips = {};
  for (const c of gltf.animations) {
    for (const t of c.tracks) if (/hips\.position$|^root\.position$/.test(t.name)) { const v = t.values; const x0 = v[0], y0 = v[1]; for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 1] = y0; } }
    clips[c.name] = c;
  }
  // bind-pose -> head-bone space, so hair meshes built in model coordinates can be children of the head bone
  const hi = names.indexOf('DEF-head');
  const headInv = hi >= 0 ? skel.boneInverses[hi].clone().multiply(mesh.bindMatrix) : null;
  return { root, clips, headTop, headInv, hairGeo: {} };
}

// kit colours by part, with shirt patterns, in one small shader change of the Lambert material
function kitMaterial() {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const u = { uCol: { value: Array.from({ length: PARTS }, () => new THREE.Color()) }, uAlt: { value: new THREE.Color() }, uPat: { value: 0 },
    uHair: { value: 1 }, uBeard: { value: 0 }, uBeardCol: { value: new THREE.Color() }, uBand: { value: 0 }, uBandCol: { value: new THREE.Color() },
    uNum: { value: new THREE.Vector2(-1, -1) }, uNumCol: { value: new THREE.Color(1, 1, 1) }, uDig: { value: digitAtlas() } };
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'attribute float part;\nflat varying float vPart;\nvarying vec3 vBind;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part; vBind = position;');
    sh.fragmentShader = `uniform vec3 uCol[${PARTS}];\nuniform vec3 uAlt;\nuniform float uPat;\nuniform float uHair, uBeard, uBand;\nuniform vec3 uBeardCol, uBandCol, uNumCol;\nuniform vec2 uNum;\nuniform sampler2D uDig;\nflat varying float vPart;\nvarying vec3 vBind;\n` + FACE_FN + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      int pi = int(vPart + 0.5); vec3 kc = uCol[0];
      for (int k = 1; k < ${PARTS}; k++) if (k == pi) kc = uCol[k];
      if (pi == 0 && uPat > 0.5) { float m = 0.0;
        if (uPat < 1.5) m = step(0.5, fract(vBind.x * 7.0 + 0.25));
        else if (uPat < 2.5) m = step(0.86, fract(vBind.x * 14.0));
        else if (uPat < 3.5) m = step(0.5, fract(vBind.y * 7.0));
        else if (uPat < 4.5) m = step(0.0, vBind.x);
        else m = step(abs(vBind.x + (vBind.y - 1.25) * 0.9), 0.07);
        kc = mix(kc, uAlt, m); }
      if (pi == 0 && vBind.z < -0.07 && uNum.y >= 0.0) kc = mix(kc, uNumCol, max(digitAt(uNum.x, 0.047), digitAt(uNum.y, uNum.x < 0.0 ? 0.0 : -0.047)));
      if (pi == 8) kc = faceColour(kc);
      diffuseColor.rgb *= kc;`);
  };
  mat.customProgramCacheKey = () => 'kit';
  return mat;
}

const LOCO = ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop'];
// special animation -> clip (missing = locomotion with a hand-made pose on top)
const SPECIAL = { fall: 'Death01', gkready: 'Crouch_Idle_Loop', slide: 'Sitting_Idle_Loop', knee: 'Crouch_Idle_Loop', dive: 'Jump_Loop', header: 'Jump_Start', cheer: 'Jump_Loop', siu: 'Jump_Loop', sad: 'Idle_Talking_Loop',
  heart: 'Dance_Loop', shh: 'Idle_Talking_Loop', mbappe: 'Idle_Talking_Loop', L: 'Dance_Loop', monkey: 'Dance_Loop', unicorn: 'Dance_Loop', throw: 'Idle_Loop', gkhold: 'Idle_Loop' };
const ONCE = new Set(['Death01', 'Jump_Start']);
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };

class Player3D {
  constructor(rig, p, scene) {
    this.outer = new THREE.Group(); this.inner = new THREE.Group(); this.inner.rotation.x = Math.PI / 2; this.outer.add(this.inner);
    this.model = cloneSkinned(rig.root); this.inner.add(this.model);
    this.model.traverse(o => { if (o.isSkinnedMesh) { this.mesh = o; o.castShadow = true; o.frustumCulled = false; } });
    this.mat = kitMaterial(); this.mesh.material = this.mat;
    this.bones = {}; this.mesh.skeleton.bones.forEach(b => this.bones[b.name] = b);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.act = {}; for (const [k, c] of Object.entries(rig.clips)) { const a = this.mixer.clipAction(c); if (ONCE.has(k)) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; } a.play(); a.setEffectiveWeight(0); a.timeScale = 0; this.act[k] = a; }
    this.rig = rig; this.hairMesh = null; this.hairKey = '';
    this.phase = Math.random(); this.special = null; this.wSpec = 0; this.specT = 0; this.style(p);
    scene.add(this.outer);
  }
  style(p) {
    const L = lookOf(p), kit = p.kit, u = this.mat.userData.u, col = u.uCol.value;
    const set = (i, c) => col[i].set(c || '#888');
    set(0, kit.shirt); set(1, kit.sleeve || kit.shirt); set(2, L.skin); set(3, kit.shorts); set(4, kit.socks); set(5, L.boots); set(6, p.gloves || L.skin); set(7, L.hs === 'bald' ? L.skin : L.hair); set(8, L.skin);
    u.uAlt.value.set(kit.alt || '#ffffff'); u.uPat.value = PAT[kit.pattern] || 0;
    styleHeadLook(this, L, p, kit);
    this.u = L.u || 1; this.bw = L.bw || 1; this.inner.scale.set(this.bw, this.u, this.bw * 0.96 + 0.04);
  }
  update(p, m, dt) {
    const o = this.outer; o.visible = !p.hidden; if (p.hidden) return;
    o.position.set(p.x, p.y, p.z || 0); o.rotation.z = (p.dir || 0) + Math.PI / 2;
    const spd = p.spd || 0, anim = p.anim || 'run', at = p.at || 0;
    // locomotion blend by speed, one shared step phase so the feet do not slide between clips
    const w = [smooth(0.9, 0.25, spd), Math.min(smooth(0.25, 0.9, spd), smooth(3.2, 1.8, spd)), Math.min(smooth(1.8, 3.2, spd), smooth(7.4, 5.6, spd)), smooth(5.6, 7.4, spd)];
    const strideM = w[0] * 1 + w[1] * 1.5 + w[2] * 2.9 + w[3] * 4.3; this.phase = (this.phase + dt * Math.max(spd, 0.6) / strideM) % 1;
    const spec = SPECIAL[anim] || null, clipName = spec && this.act[spec] ? spec : null;
    if (clipName !== this.special) { this.special = clipName; this.specT = 0; }
    this.specT += dt; this.wSpec = clipName ? Math.min(1, this.wSpec + dt * 8) : Math.max(0, this.wSpec - dt * 8);
    if (clipName) this.lastSpec = clipName;
    for (let i = 0; i < 4; i++) { const a = this.act[LOCO[i]]; a.time = (i === 0 ? (m.t * 0.4 + p.n * 0.37) % 1 : this.phase) * a.getClip().duration; a.setEffectiveWeight(w[i] * (1 - this.wSpec)); }
    for (const k of new Set(Object.values(SPECIAL))) { const a = this.act[k]; if (!a || LOCO.includes(k)) continue; const on = k === this.lastSpec ? this.wSpec : 0; a.setEffectiveWeight(on); if (on > 0) { const d = a.getClip().duration; a.time = ONCE.has(k) ? Math.min(d - 0.01, this.specT * (k === 'Death01' ? 1.6 : 1.2)) : (this.specT % d); } }
    if (this.lastSpec === 'Idle_Loop' && this.wSpec > 0) { const a = this.act.Idle_Loop; a.setEffectiveWeight(Math.max(w[0] * (1 - this.wSpec), this.wSpec)); }
    this.mixer.update(0);
    this.pose(p, anim, at, m);
  }
  // hand-made poses on top of the clips (the free library has no football moves)
  pose(p, anim, at, m) {
    const B = this.bones, inn = this.inner; inn.position.set(0, 0, 0); inn.rotation.set(Math.PI / 2, 0, 0);
    let need = false; const R = [];
    const rot = (bone, axis, ang) => { const b = B[bone.replace('.', '')]; if (b && ang) { R.push([b, axis, ang]); need = true; } }; // three.js drops the dots from bone names
    if (anim === 'kick' || anim === 'tackle') { // right leg: back swing then strike through the ball
      const T = anim === 'kick' ? at / 0.42 : at / 0.36, k = anim === 'kick' ? 1 : 0.7;
      const swing = T < 0.3 ? 0.9 * (T / 0.3) : T < 0.55 ? 0.9 - 2.4 * ((T - 0.3) / 0.25) : -1.5 + 1.5 * clamp((T - 0.55) / 0.45, 0, 1);
      rot('DEF-thigh.R', AX.x, swing * k); rot('DEF-shin.R', AX.x, T < 0.4 ? 1.1 * k * Math.sin(T / 0.4 * Math.PI) : 0);
      rot('DEF-spine.001', AX.x, -0.18 * k * Math.sin(clamp(T, 0, 1) * Math.PI)); rot('DEF-upper_arm.L', AX.z, -0.6 * k); rot('DEF-upper_arm.R', AX.z, 0.4 * k);
    } else if (anim === 'stepover' || anim === 'skill') { const s = Math.sin(at * 14); rot('DEF-thigh.R', AX.z, 0.35 * Math.max(0, s)); rot('DEF-thigh.L', AX.z, -0.35 * Math.max(0, -s)); rot('DEF-spine.001', AX.y, 0.3 * s); }
    else if (anim === 'throw') { const k = Math.min(1, at * 4); rot('DEF-upper_arm.L', AX.x, -2.6 * k); rot('DEF-upper_arm.R', AX.x, -2.6 * k); rot('DEF-forearm.L', AX.x, -0.6 * k); rot('DEF-forearm.R', AX.x, -0.6 * k); }
    else if (anim === 'gkhold') { rot('DEF-upper_arm.L', AX.x, -1.1); rot('DEF-upper_arm.R', AX.x, -1.1); rot('DEF-forearm.L', AX.y, 0.9); rot('DEF-forearm.R', AX.y, -0.9); }
    else if (anim === 'header') { const s = Math.sin(clamp(at / 0.35, 0, 1) * Math.PI); rot('DEF-spine.002', AX.x, 0.5 * s); rot('DEF-neck', AX.x, 0.4 * s); }
    else if (anim === 'trap') { const s = Math.sin(clamp(at / 0.3, 0, 1) * Math.PI); rot('DEF-thigh.R', AX.x, 0.55 * s); rot('DEF-shin.R', AX.x, 0.5 * s); rot('DEF-thigh.R', AX.y, -0.4 * s); rot('DEF-spine.001', AX.x, 0.15 * s); rot('DEF-upper_arm.L', AX.z, -0.4 * s); rot('DEF-upper_arm.R', AX.z, 0.4 * s); } // first touch: foot out to cushion the ball, arms for balance
    else if (anim === 'gkthrow') { const T = clamp(at / 0.5, 0, 1), k = T < 0.4 ? T / 0.4 : 1 - (T - 0.4) / 0.6; rot('DEF-upper_arm.R', AX.x, -2.4 * (T < 0.4 ? T / 0.4 : 1) + 1.6 * Math.max(0, (T - 0.4) / 0.6)); rot('DEF-spine.001', AX.y, -0.4 * k); rot('DEF-upper_arm.L', AX.x, -0.9 * k); }
    else if (anim === 'dive') { // whole body rolls to the side; arms reach up
      const k = smooth(0, 0.32, at), lat = (p.diveDir || 0) === 0 ? 0 : Math.sign(p.diveDir);
      const sideW = (p.side ? -1 : 1) * (p.diveDir || 0); const sl = Math.sign(sideW * Math.cos(p.dir || 0)) || lat;
      inn.rotation.set(Math.PI / 2, 0, -sl * 1.35 * k, 'XYZ'); inn.position.z = [0.25, 0.7, 1.2][p.diveH | 0] * Math.sin(Math.min(1, at / 0.7) * Math.PI) * k;
      rot('DEF-upper_arm.L', AX.x, -2.7 * k); rot('DEF-upper_arm.R', AX.x, -2.7 * k);
    } else if (anim === 'slide') { const k = smooth(0, 0.15, at); inn.rotation.set(Math.PI / 2 - 0.3 * k, 0, 0); inn.position.z = -0.3 * k; }
    else if (anim === 'knee') { const k = smooth(0, 0.2, at); inn.rotation.set(Math.PI / 2 - 0.3 * k, 0, 0); rot('DEF-upper_arm.L', AX.z, 1.3 * k); rot('DEF-upper_arm.R', AX.z, -1.3 * k); rot('DEF-neck', AX.x, -0.4 * k); }
    else if (anim === 'siu') { const T = at % 1.6; if (T > 0.9) { rot('DEF-upper_arm.L', AX.z, 1.2); rot('DEF-upper_arm.R', AX.z, -1.2); } }
    else if (anim === 'heart') { rot('DEF-upper_arm.L', AX.x, -1.6); rot('DEF-upper_arm.R', AX.x, -1.6); rot('DEF-forearm.L', AX.x, -1.0); rot('DEF-forearm.R', AX.x, -1.0); }
    else if (anim === 'shh') { rot('DEF-upper_arm.R', AX.x, -1.4); rot('DEF-forearm.R', AX.x, -2.0); }
    else if (anim === 'mbappe') { rot('DEF-upper_arm.L', AX.x, -0.5); rot('DEF-upper_arm.R', AX.x, -0.5); rot('DEF-forearm.L', AX.y, 1.6); rot('DEF-forearm.R', AX.y, -1.6); }
    else if (anim === 'sad') { rot('DEF-neck', AX.x, 0.5); rot('DEF-spine.002', AX.x, 0.25); }
    else if (anim === 'run' && (p.spd || 0) < 0.9 && p.gk && p === (m.ball && m.ball.owner)) { rot('DEF-upper_arm.L', AX.x, -1.0); rot('DEF-upper_arm.R', AX.x, -1.0); }
    if (!need) return;
    // rotate each bone about an axis given in the model's own frame (x = player's left, y = up, z = front)
    this.model.updateMatrixWorld(true);
    const mq = new THREE.Quaternion(); this.mesh.getWorldQuaternion(mq); const mqi = mq.clone().invert();
    const pq = new THREE.Quaternion(), d = new THREE.Quaternion(), ax = new THREE.Vector3();
    for (const [bone, axis, ang] of R) {
      bone.parent.getWorldQuaternion(pq); pq.premultiply(mqi); // parent in model frame
      ax.copy(axis).applyQuaternion(pq.clone().invert()); d.setFromAxisAngle(ax, ang);
      bone.quaternion.premultiply(d); bone.updateMatrixWorld(true);
    }
  }
  dispose(scene) { scene.remove(this.outer); this.mixer.stopAllAction(); this.mat.dispose(); this.mesh.skeleton.dispose(); if (this.hairMesh) { this.hairMesh.removeFromParent(); this.hairMesh = null; } } // hair geometry and materials are shared: not disposed here
}

// ================= pitch =================
function buildPitch(scene, aniso) {
  const X0 = -12, Y0 = -10, LX = PW + 24, LY = PH + 20, S = 16; // 16 px per metre
  const c = mk(Math.round(LX * S), Math.round(LY * S)), g = c.getContext('2d');
  const X = (x) => (x - X0) * S, Y = (y) => (LY - (y - Y0)) * S; // canvas y is flipped (texture v up = world +y)
  g.fillStyle = '#2f8a3c'; g.fillRect(0, 0, c.width, c.height);
  const n = 18; for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? '#3a9a46' : '#318f3f'; g.fillRect(X(i * PW / n), 0, PW / n * S + 1, c.height); }
  // grain
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data; for (let i = 0; i < d.length; i += 4) { const r = (Math.random() - 0.5) * 18; d[i] += r * 0.6; d[i + 1] += r; d[i + 2] += r * 0.5; } g.putImageData(id, 0, 0);
  // wear in the goal mouths
  for (const gx of [0, PW]) { const rg = g.createRadialGradient(X(gx), Y(GY), 2, X(gx), Y(GY), 9 * S); rg.addColorStop(0, 'rgba(120,110,60,0.45)'); rg.addColorStop(1, 'rgba(120,110,60,0)'); g.fillStyle = rg; g.fillRect(X(gx) - 10 * S, Y(GY) - 10 * S, 20 * S, 20 * S); }
  g.strokeStyle = 'rgba(255,255,255,0.93)'; g.lineWidth = 0.13 * S; g.lineCap = 'round';
  const line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(X(x1), Y(y1)); g.lineTo(X(x2), Y(y2)); g.stroke(); };
  const rect = (x1, y1, x2, y2) => { line(x1, y1, x2, y1); line(x2, y1, x2, y2); line(x2, y2, x1, y2); line(x1, y2, x1, y1); };
  const arc = (x, y, r, a0, a1) => { g.beginPath(); g.arc(X(x), Y(y), r * S, a0, a1); g.stroke(); };
  rect(0, 0, PW, PH); line(PW / 2, 0, PW / 2, PH); arc(PW / 2, GY, 9.15, 0, 7);
  for (const s of [0, 1]) {
    const gx = s ? PW : 0, f = s ? -1 : 1;
    rect(gx, GY - 20.16, gx + f * 16.5, GY + 20.16); rect(gx, GY - 9.16, gx + f * 5.5, GY + 9.16);
    const a = Math.acos(5.5 / 9.15); s ? arc(PW - 11, GY, 9.15, Math.PI - a, Math.PI + a) : arc(11, GY, 9.15, -a, a);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(X(gx + f * 11), Y(GY), 0.18 * S, 0, 7); g.fill();
  }
  g.beginPath(); g.arc(X(PW / 2), Y(GY), 0.18 * S, 0, 7); g.fill();
  for (const [x, y, a0] of [[0, 0, -Math.PI / 2], [PW, 0, Math.PI], [0, PH, 0], [PW, PH, Math.PI / 2]]) arc(x, y, 1, a0, a0 + Math.PI / 2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(LX, LY), new THREE.MeshLambertMaterial({ map: tex }));
  m.position.set(X0 + LX / 2, Y0 + LY / 2, 0); m.receiveShadow = true; scene.add(m);
  // dark surround (track) under the stands
  const s = new THREE.Mesh(new THREE.PlaneGeometry(260, 200), new THREE.MeshLambertMaterial({ color: 0x1f3a26 })); s.position.set(PW / 2, GY, -0.02); s.receiveShadow = true; scene.add(s);
}

// ================= goal =================
function buildGoal(scene, side) {
  const g = new THREE.Group(), x = side ? PW : 0, f = side ? 1 : -1, D = 2.0, r = 0.06;
  const white = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const post = new THREE.CylinderGeometry(r, r, BAR + r, 12); post.rotateX(Math.PI / 2);
  for (const yy of [GY - POST, GY + POST]) { const p = new THREE.Mesh(post, white); p.position.set(x, yy, (BAR + r) / 2); p.castShadow = true; g.add(p); }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, POST * 2 + r * 2, 12), white); bar.position.set(x, GY, BAR); bar.castShadow = true; g.add(bar);
  // net: back, roof and two sides with a see-through net texture
  const nt = netTexture(); const nm = new THREE.MeshBasicMaterial({ map: nt, transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.05 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(POST * 2, BAR), nm.clone()); back.material.map = nt.clone(); back.material.map.repeat.set(POST * 2 / 0.25, BAR / 0.25); back.material.map.needsUpdate = true;
  back.rotation.set(Math.PI / 2, Math.PI / 2, 0); back.position.set(x + f * D, GY, BAR / 2); g.add(back);
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(D, POST * 2), nm.clone()); roof.material.map = nt.clone(); roof.material.map.repeat.set(D / 0.25, POST * 2 / 0.25); roof.material.map.needsUpdate = true;
  roof.position.set(x + f * D / 2, GY, BAR); g.add(roof);
  for (const yy of [GY - POST, GY + POST]) { const sd = new THREE.Mesh(new THREE.PlaneGeometry(D, BAR), nm.clone()); sd.material.map = nt.clone(); sd.material.map.repeat.set(D / 0.25, BAR / 0.25); sd.material.map.needsUpdate = true; sd.rotation.x = Math.PI / 2; sd.position.set(x + f * D / 2, yy, BAR / 2); g.add(sd); }
  // back supports
  const sup = new THREE.CylinderGeometry(0.03, 0.03, BAR, 6); sup.rotateX(Math.PI / 2);
  for (const yy of [GY - POST, GY + POST]) { const s = new THREE.Mesh(sup, white); s.position.set(x + f * D, yy, BAR / 2); g.add(s); }
  scene.add(g);
  // the back of the net bulges when the ball hits it
  let bulge = 0; const back0 = back.position.x;
  return { update(b, dt) { const inNet = side ? b.x > PW + 0.2 : b.x < -0.2; if (inNet && Math.abs(b.y - GY) < POST && b.z < BAR) bulge = Math.min(0.5, bulge + dt * 6); else bulge = Math.max(0, bulge - dt * 1.5); back.position.x = back0 + f * bulge; } };
}
function netTexture() {
  const c = mk(32, 32), g = c.getContext('2d'); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2; g.strokeRect(1, 1, 31, 31);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ================= stadium: stands, crowd, roof, floodlights, LED boards =================
function buildStadium(scene, aniso) {
  const grp = new THREE.Group(); scene.add(grp);
  // stands: far side (y > PH) and both ends. Each = rows of steps, merged into one mesh.
  const ROWS = 16, RD = 0.85, RH = 0.5, D0 = 9, Z0 = 1.6;
  const stands = [ // origin, along vector, outward normal, length
    { o: [-14, PH + D0], u: [1, 0], n: [0, 1], len: PW + 28 },
    { o: [-D0 - 2, -6], u: [0, 1], n: [-1, 0], len: PH + 12 },
    { o: [PW + D0 + 2, -6], u: [0, 1], n: [1, 0], len: PH + 12 },
  ];
  const pos = [], colr = [], idx = []; let vi = 0; const col = new THREE.Color();
  const quad = (a, b, c2, d, cc) => { for (const v of [a, b, c2, d]) { pos.push(...v); colr.push(cc.r, cc.g, cc.b); } idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3); vi += 4; };
  const crowd = [];
  for (const s of stands) {
    const P = (along, out, z) => [s.o[0] + s.u[0] * along + s.n[0] * out, s.o[1] + s.u[1] * along + s.n[1] * out, z];
    for (let r = 0; r < ROWS; r++) {
      const o0 = r * RD, o1 = o0 + RD, z = Z0 + r * RH, cc = col.set(r % 2 ? 0x2a3350 : 0x323c5e).clone(), cr = col.set(0x1b2238).clone();
      quad(P(0, o0, z), P(s.len, o0, z), P(s.len, o1, z), P(0, o1, z), cc); // tread
      quad(P(0, o1, z), P(s.len, o1, z), P(s.len, o1, z + RH), P(0, o1, z + RH), cr); // riser
      for (let a = 0.4; a < s.len - 0.3; a += 0.62 + Math.random() * 0.12) if (Math.random() < 0.9) crowd.push([...P(a, o0 + RD * 0.45, z), Math.atan2(-s.n[0], s.n[1])]);
    }
    // front wall
    quad(P(0, 0, 0), P(s.len, 0, 0), P(s.len, 0, Z0), P(0, 0, Z0), col.set(0x10162a).clone());
    // back wall + roof
    const ob = ROWS * RD, zb = Z0 + ROWS * RH;
    quad(P(0, ob, zb), P(s.len, ob, zb), P(s.len, ob, zb + 7), P(0, ob, zb + 7), col.set(0x27315a).clone());
    quad(P(0, ob, zb + 7), P(s.len, ob, zb + 7), P(s.len, ob * 0.25, zb + 9.5), P(0, ob * 0.25, zb + 9.5), col.set(0x39456e).clone());
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); sg.setIndex(idx); sg.computeVertexNormals();
  const sm = new THREE.Mesh(sg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); grp.add(sm);
  // crowd: one instanced mesh (body + head, only the faces seen from the pitch), colours per fan, they jump when the match gets exciting
  const merged = fanGeometry();
  const cm = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const cu = { uT: { value: 0 }, uEx: { value: 0 } };
  cm.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, cu);
    sh.vertexShader = 'uniform float uT; uniform float uEx; attribute float aHead; varying float vHead; varying float vSeed;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float seed = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453); vHead = aHead; vSeed = seed;
      float hop = max(0.0, sin(uT * (5.0 + seed * 4.0) + seed * 30.0)); transformed.z += hop * (0.05 + 0.45 * uEx) * step(0.35, seed + uEx * 0.5);`);
    sh.fragmentShader = 'varying float vHead; varying float vSeed;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 skins[4]; skins[0] = vec3(0.93,0.76,0.62); skins[1] = vec3(0.78,0.56,0.40); skins[2] = vec3(0.50,0.33,0.22); skins[3] = vec3(0.32,0.21,0.14);
      int si = int(vSeed * 3.99); vec3 sk = skins[0]; for (int k = 1; k < 4; k++) if (k == si) sk = skins[k];
      diffuseColor.rgb = mix(diffuseColor.rgb, sk, vHead);`);
  };
  const im = new THREE.InstancedMesh(merged, cm, crowd.length); const mt = new THREE.Matrix4(); const cc = new THREE.Color();
  const shirts = ['#e8202a', '#ffffff', '#1e5bd6', '#ffd23d', '#111111', '#ef0107', '#6cabdd', '#ff7a1a', '#2ecc71', '#c0c8d0'];
  crowd.forEach((p, i) => { mt.makeRotationZ(p[3]).setPosition(p[0], p[1], p[2]); im.setMatrixAt(i, mt); im.setColorAt(i, cc.set(shirts[(Math.random() * shirts.length) | 0]).multiplyScalar(0.75 + Math.random() * 0.25)); });
  im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; grp.add(im);
  // LED boards around the pitch, scrolling
  const strip = adTexture(aniso); const boards = [];
  const board = (x1, y1, x2, y2) => { const L = Math.hypot(x2 - x1, y2 - y1); const t = strip.clone(); t.needsUpdate = true; t.repeat.set(L / 96, 1); const b = new THREE.Mesh(new THREE.PlaneGeometry(L, 1.0), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
    b.rotation.x = Math.PI / 2; b.rotation.y = Math.atan2(y2 - y1, x2 - x1); b.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0.5); grp.add(b); boards.push(t); return b; };
  const bf = board(-6, PH + 5.5, PW + 6, PH + 5.5); bf.rotation.set(Math.PI / 2, 0, 0); // faces -y (towards the camera)
  const bl = board(-7, -4, -7, PH + 4); bl.rotation.order = 'ZXY'; bl.rotation.set(Math.PI / 2, 0, Math.PI / 2); // faces +x
  const br = board(PW + 7, -4, PW + 7, PH + 4); br.rotation.order = 'ZXY'; br.rotation.set(Math.PI / 2, 0, -Math.PI / 2); // faces -x
  // floodlight towers
  const towerG = new THREE.CylinderGeometry(0.35, 0.6, 34, 8); towerG.rotateX(Math.PI / 2); const towerM = new THREE.MeshLambertMaterial({ color: 0x55607a });
  const lampG = new THREE.BoxGeometry(5, 0.6, 3.2); const lampM = new THREE.MeshBasicMaterial({ color: 0xfffbe8, toneMapped: false });
  const glow = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xfff4d0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  for (const [x, y] of [[-18, PH + 26], [PW + 18, PH + 26], [-22, -14], [PW + 22, -14]]) {
    const t = new THREE.Mesh(towerG, towerM); t.position.set(x, y, 17); grp.add(t);
    const l = new THREE.Mesh(lampG, lampM); l.position.set(x, y, 34.5); l.lookAt(PW / 2, GY, 0); grp.add(l);
    const s = new THREE.Sprite(glow); s.position.set(x, y, 34.5); s.scale.set(22, 22, 1); grp.add(s);
  }
  // dugouts on the far side: dark shelter with a white roof edge
  const dg = new THREE.BoxGeometry(9, 2, 2.2); const dm = new THREE.MeshLambertMaterial({ color: 0x5d6d92 }); const rg = new THREE.BoxGeometry(9.4, 2.4, 0.15); const rm = new THREE.MeshLambertMaterial({ color: 0xdfe6f5 });
  for (const x of [PW / 2 - 12, PW / 2 + 12]) { const d = new THREE.Mesh(dg, dm); d.position.set(x, PH + 3.2, 1); grp.add(d); const r = new THREE.Mesh(rg, rm); r.position.set(x, PH + 3.0, 2.15); grp.add(r); }
  return { update(t, ex, dt) { cu.uT.value = t; cu.uEx.value += (Math.min(1, ex) - cu.uEx.value) * Math.min(1, dt * 2); for (const b of boards) b.offset.x = (t * 0.012) % 1; } };
}
// a fan = body + head, front and top faces only (8 triangles), facing -y
function fanGeometry() {
  const P = [], N = [], H = [];
  const quad = (a, b, c, d, n, h) => { for (const v of [a, b, c, a, c, d]) { P.push(...v); N.push(...n); H.push(h); } };
  const box = (w, d, z0, z1, h) => { const x = w / 2, y = d / 2;
    quad([-x, -y, z0], [x, -y, z0], [x, -y, z1], [-x, -y, z1], [0, -1, 0], h); // front
    quad([-x, -y, z1], [x, -y, z1], [x, y, z1], [-x, y, z1], [0, 0, 1], h); }; // top
  box(0.44, 0.3, 0, 0.62, 0); box(0.22, 0.22, 0.64, 0.88, 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aHead', new THREE.Float32BufferAttribute(H, 1)); return g;
}
function adTexture(aniso) {
  const AW = 12 * 40, AH = 40, c = mk(AW * ADS.length, AH), g = c.getContext('2d');
  ADS.forEach((a, i) => { const x = i * AW; const gr = g.createLinearGradient(0, 0, 0, AH); gr.addColorStop(0, a[2]); gr.addColorStop(1, a[1]); g.fillStyle = gr; g.fillRect(x, 0, AW, AH);
    g.font = `900 italic ${AH * 0.66}px system-ui, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = a[3]; g.fillText(a[0], x + AW / 2, AH * 0.54); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x, 0, 3, AH); });
  g.fillStyle = 'rgba(0,0,0,0.18)'; for (let y = 0; y < AH; y += 3) g.fillRect(0, y, c.width, 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = aniso; return t;
}
function glowTexture() { const c = mk(64, 64), g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(0.25, 'rgba(255,250,220,0.35)'); r.addColorStop(1, 'rgba(255,250,220,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function skyTexture() { const c = mk(4, 256), g = c.getContext('2d'); const r = g.createLinearGradient(0, 0, 0, 256); r.addColorStop(0, '#0a1030'); r.addColorStop(0.55, '#24356a'); r.addColorStop(1, '#4a5f96'); g.fillStyle = r; g.fillRect(0, 0, 4, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
// the blue-and-white ball: blue patches around the 12 icosahedron corners
function ballTexture() {
  const W = 256, H = 128, c = mk(W, H), g = c.getContext('2d'), id = g.createImageData(W, H), d = id.data;
  const gr = (1 + Math.sqrt(5)) / 2, V = []; for (const a of [-1, 1]) for (const b of [-gr, gr]) V.push([0, a, b], [a, b, 0], [b, 0, a]);
  const VN = V.map(v => { const l = Math.hypot(...v); return v.map(x => x / l); });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const th = (x / W) * Math.PI * 2, ph = (y / H) * Math.PI, dir = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
    let best = -1; for (const v of VN) best = Math.max(best, v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]);
    const blue = best > 0.93, edge = best > 0.915 && best <= 0.93, i = (y * W + x) * 4;
    const col = blue ? [32, 90, 235] : edge ? [20, 40, 120] : [248, 250, 255]; d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
  }
  g.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// short fading line behind fast balls
function makeTrail(scene) {
  const N = 14, pts = new Float32Array(N * 3), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })); line.frustumCulled = false; scene.add(line);
  let n = 0;
  return { update(b, v) { const sp = Math.hypot(v, b.vz || 0); if (sp < 14 || b.owner) { n = Math.max(0, n - 2); } else { pts.copyWithin(3, 0, (N - 1) * 3); pts[0] = b.x; pts[1] = b.y; pts[2] = (b.z || 0) + BALL_R; n = Math.min(N, n + 1); } geo.setDrawRange(0, n); geo.attributes.position.needsUpdate = true; line.visible = n > 1; } };
}

// ================= faces, hair, shirt numbers =================
// Face, hairline, beard, headband: drawn in the kit shader from the bind-pose position (zero extra draw calls).
// Model frame: x = player's left, y = up, z = front. Head spans y 1.58..1.83, x +-0.087, z -0.11..0.12.
const FACE_FN = `
float digitAt(float d, float cx) {
  if (d < 0.0) return 0.0;
  vec2 q = vec2((cx - vBind.x) / 0.085 + 0.5, (vBind.y - 1.29) / 0.16);
  if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) return 0.0;
  return texture2D(uDig, vec2((d + q.x) / 10.0, q.y)).a;
}
vec3 faceColour(vec3 sk) {
  vec3 p = vBind; float sx = abs(p.x), y = p.y;
  float fr = smoothstep(0.03, 0.07, p.z);                                   // front of the head only
  vec3 hc = uCol[7];
  vec3 kc = sk * (1.0 - 0.14 * fr * smoothstep(0.045, 0.087, sx) - 0.10 * fr * smoothstep(1.62, 1.58, y)); // soft shading: temples, jaw
  float hl = mix(1.775, 1.665, smoothstep(0.045, -0.07, p.z));               // hairline: high on the forehead, low at the back
  kc = mix(kc, hc, uHair * smoothstep(hl - 0.003, hl + 0.004, y));
  if (uBand > 0.5) kc = mix(kc, uBandCol, smoothstep(0.0, 0.004, 0.014 - abs(y - 1.772 - 0.02 * smoothstep(0.0, -0.1, p.z))));
  kc = mix(kc, uBeardCol, uBeard * (1.0 - smoothstep(1.655, 1.675, y)) * smoothstep(-0.045, 0.0, p.z) * smoothstep(1.575, 1.595, y + 0.0 * sx));
  kc *= 1.0 - 0.10 * fr * (1.0 - smoothstep(0.0, 1.0, length(vec2((p.x) / 0.012, (y - 1.700) / 0.022)))); // nose shade
  vec2 ey = vec2((sx - 0.034) / 0.021, (y - 1.728) / 0.0135);                // eyes
  float w = 1.0 - smoothstep(0.82, 1.0, length(ey));
  float ir = 1.0 - smoothstep(0.7, 1.0, length(vec2((sx - 0.034) / 0.0098, (y - 1.728) / 0.0125)));
  kc = mix(kc, vec3(0.97, 0.97, 0.95), w * fr);
  kc = mix(kc, vec3(0.10, 0.07, 0.05), ir * fr);
  float br = (1.0 - smoothstep(0.7, 1.0, abs(sx - 0.034) / 0.021)) * (1.0 - smoothstep(0.0025, 0.0055, abs(y - 1.752 - (sx - 0.034) * 0.25)));
  kc = mix(kc, (uHair < 0.5 ? sk : hc) * 0.6, br * fr * 0.9);        // eyebrows
  float mo = (1.0 - smoothstep(0.7, 1.0, p.x * p.x / (0.026 * 0.026))) * (1.0 - smoothstep(0.0012, 0.0032, abs(y - 1.640 + p.x * p.x * 9.0)));
  kc = mix(kc, vec3(0.42, 0.13, 0.13), mo * fr);                              // mouth
  return kc;
}
`;

let _digitTex = null;
function digitAtlas() {
  if (_digitTex) return _digitTex;
  const c = mk(640, 120), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.font = '900 108px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let d = 0; d < 10; d++) { g.save(); g.translate(d * 64 + 32, 62); g.scale(0.82, 1); g.fillText(String(d), 0, 0); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  return (_digitTex = t);
}

// beard string -> strength in the shader
const beardAmt = (b) => !b || b === 'none' ? 0 : /stubble|shadow/.test(b) ? 0.4 : 0.95;
const HAIR_NONE = new Set(['bald', 'buzz', 'headband']);

function styleHeadLook(P, L, p, kit) {
  const u = P.mat.userData.u, hs = L.hs || 'short';
  u.uHair.value = hs === 'bald' ? 0 : hs === 'mohawk' ? 0.3 : 1;
  u.uBeard.value = beardAmt(L.beard); u.uBeardCol.value.set(L.bc || L.hair || '#222');
  u.uBand.value = hs === 'headband' ? 1 : 0; u.uBandCol.value.set(kit.alt || '#ffffff');
  const n = p.num != null ? Math.abs(Math.floor(+p.num)) % 100 : -1;
  if (n < 0 || isNaN(n)) u.uNum.value.set(-1, -1); else if (n < 10) u.uNum.value.set(-1, n); else u.uNum.value.set(Math.floor(n / 10), n % 10);
  u.uNumCol.value.set(kit.num || '#ffffff');
  // hair mesh (shared geometry per shape, shared material per colour), child of the head bone
  const key = HAIR_NONE.has(hs) ? '' : hs + '|' + (L.hair || '');
  if (key === P.hairKey) return;
  P.hairKey = key;
  if (P.hairMesh) { P.hairMesh.removeFromParent(); P.hairMesh = null; }
  const head = P.bones['DEF-head']; if (!key || !head || !P.rig.headInv) return;
  const shape = hairShape(P.rig, hs);
  const m = new THREE.Mesh(shape, hairMaterial(L.hair || '#2a1a10'));
  m.castShadow = false; m.receiveShadow = false; m.matrixAutoUpdate = false; m.updateMatrix();
  head.add(m); P.hairMesh = m;
}

const _hairMats = new Map();
function hairMaterial(c) {
  const k = String(c).toLowerCase(); let m = _hairMats.get(k);
  if (!m) { m = new THREE.MeshLambertMaterial({ color: new THREE.Color(c), side: THREE.DoubleSide }); _hairMats.set(k, m); }
  return m;
}

// Hair shapes are built once in model (bind-pose) coordinates, then moved into head-bone space.
const HAIR_ALIAS = { crop: 'crop', short: 'short', quiff: 'quiff', slick: 'slick', curly: 'curly', afro: 'afro', long: 'long', bun: 'bun', mohawk: 'mohawk', dreads: 'dreads', braids: 'braids' };
function hairShape(rig, hs) {
  const k = HAIR_ALIAS[hs] || 'short';
  if (!rig.hairGeo[k]) {
    const g = buildHair(k);
    g.applyMatrix4(rig.headInv); g.computeBoundingSphere(); g.computeBoundingBox();
    rig.hairGeo[k] = g;
  }
  return rig.hairGeo[k];
}

const HC = { y: 1.70, z: 0.003 }; // head centre (bind pose)
// a skull cap: ellipsoid with a lower edge that is high at the front (forehead), low at the back (neck)
function capGeo(sx, sy, sz, front, side, back, segs = 10, rings = 4, cy = HC.y, cz = HC.z) {
  const pos = [0, cy + sy, cz]; // pole (index 0)
  const idx = [];
  for (let r = 1; r <= rings; r++) {
    for (let c = 0; c < segs; c++) {
      const ph = c / segs * Math.PI * 2, a = Math.abs(Math.atan2(Math.sin(ph), Math.cos(ph)));
      const tm = a < Math.PI / 2 ? front + (side - front) * (a / (Math.PI / 2)) : side + (back - side) * ((a - Math.PI / 2) / (Math.PI / 2));
      const th = tm * r / rings;
      pos.push(sx * Math.sin(th) * Math.sin(ph), cy + sy * Math.cos(th), cz + sz * Math.sin(th) * Math.cos(ph));
    }
  }
  const v = (r, c) => 1 + (r - 1) * segs + (c % segs);
  for (let c = 0; c < segs; c++) idx.push(0, v(1, c + 1), v(1, c));
  for (let r = 1; r < rings; r++) for (let c = 0; c < segs; c++) { idx.push(v(r, c), v(r, c + 1), v(r + 1, c)); idx.push(v(r, c + 1), v(r + 1, c + 1), v(r + 1, c)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// low-poly lumpy ball (non-indexed icosahedron with the corners pushed in and out)
function lumpGeo(sx, sy, sz, cx, cy, cz, lump = 0.12, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, key = (x, y, z) => Math.sin(x * 91.7 + y * 47.3 + z * 63.1) * 43758.5453;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), h = key(x, y, z), f = 1 + lump * ((h - Math.floor(h)) - 0.5) * 2;
    p.setXYZ(i, cx + x * sx * f, cy + y * sy * f, cz + z * sz * f);
  }
  g.deleteAttribute('uv'); g.computeVertexNormals();
  return g;
}
function strandGeo(x, y, z, r0, r1, len, tilt) { // hanging lock
  const g = new THREE.CylinderGeometry(r0, r1, len, 4, 1, true); g.translate(0, -len / 2, 0);
  g.rotateX(tilt); g.translate(x, y, z); return g;
}
function buildHair(k) {
  const parts = [];
  const cap = (a, b, c, d, e, f, s, r) => parts.push(capGeo(a, b, c, d, e, f, s, r));
  const M = new THREE.Matrix4();
  switch (k) {
    case 'crop': cap(0.095, 0.138, 0.125, 0.85, 1.4, 1.7); break;
    case 'quiff': {
      cap(0.098, 0.142, 0.13, 1.0, 1.5, 1.85);
      parts.push(lumpGeo(0.055, 0.04, 0.065, 0, 1.845, 0.06, 0.06, 0)); break;
    }
    case 'slick': cap(0.1, 0.146, 0.136, 0.95, 1.55, 1.95); break;
    case 'curly': parts.push(lumpGeo(0.105, 0.085, 0.118, 0, 1.79, -0.025, 0.13)); break;
    case 'afro': parts.push(lumpGeo(0.15, 0.125, 0.135, 0, 1.805, -0.03, 0.1)); break;
    case 'long': {
      cap(0.098, 0.142, 0.13, 1.0, 1.5, 1.85);
      const c = new THREE.CylinderGeometry(0.1, 0.1, 0.27, 10, 1, true, Math.PI - 1.7, 3.4); c.translate(0, 1.6, -0.012); parts.push(c); break;
    }
    case 'bun': { cap(0.098, 0.142, 0.13, 1.0, 1.5, 1.85); const b = new THREE.SphereGeometry(0.05, 7, 5); b.translate(0, 1.855, -0.055); parts.push(b); break; }
    case 'mohawk': {
      for (let i = 0; i < 7; i++) { // a fin of boxes along an arc, front -> back over the top
        const t = i / 6, b = new THREE.BoxGeometry(0.03, 0.05 + 0.03 * Math.sin(t * Math.PI), 0.07), a = 1.0 - t * 2.5; // polar angle from straight up (+ = front)
        b.rotateX(a); b.translate(0, HC.y + 0.135 * Math.cos(a) + 0.02, HC.z + 0.12 * Math.sin(a)); parts.push(b); }
      break;
    }
    case 'dreads': case 'braids': {
      const br = k === 'braids';
      cap(0.096, 0.14, 0.128, 1.0, 1.5, 1.85, 8, 3);
      const n = br ? 6 : 8, len = br ? 0.26 : 0.2;
      for (let i = 0; i < n; i++) { const a = (0.4 + 1.2 * i / (n - 1)) * Math.PI; parts.push(strandGeo(0.103 * Math.sin(a), 1.69, HC.z + 0.12 * Math.cos(a), br ? 0.009 : 0.013, br ? 0.006 : 0.008, len, br ? 0.05 : 0.12)); }
      break;
    }
    default: cap(0.098, 0.142, 0.13, 1.0, 1.5, 1.85); // short
  }
  const flat = parts.map(g => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; });
  const out = flat.length === 1 ? flat[0] : mergeGeometries(flat);
  return out;
}
