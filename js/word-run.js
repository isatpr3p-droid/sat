/* isatprep · Word Run. A 3D runner (three.js, vendor/three) down a bright city street on the way to school. A card at
   the top shows a meaning; three gates ahead show three words. Run through the right one. The street and its obstacles
   are built in js/wr/city.js from a pack of ready-made models, the runner is a small animated model (js/wr/runner.js);
   their files are listed in word-run.html under <template id="wrAssets">. Words and progress come from
   window.IsatVocab (js/vocab.js).
   Signed in: every run goes on this week's board (wr_submit / wr_board in supabase/wordrun.sql) and can be shared as a
   picture (js/sharecard.js). Signed out: guests play Easy words; their best run of the week waits on the device and goes
   on the board once after they log in. Losing the last heart gives one last chance per run: a word to answer in 6 seconds. */
import * as THREE from '../vendor/three/three.module.js';
import { makeSimpleRunner } from './wr/runner-simple.js?v=956e7d8a32';
import { loadPack, assetUrl } from './wr/pack.js?v=68bf5b2e90';
import { makeCity, plainPack, OBSTACLES } from './wr/city.js?v=9bf732ea76';

// Older browsers (Safari before 16, Chrome before 99) cannot draw a rounded rectangle on a canvas by themselves:
// the word cards, the runners' painted skins and anything else drawn here use this plain version instead.
if (window.CanvasRenderingContext2D && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.max(0, Math.min(Array.isArray(r) ? +r[0] || 0 : +r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
    this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); return this;
  };
}
const V = window.IsatVocab, WORDS = (V && V.words) || [], ACC = window.IsatAccount;
const PTS = [0, 100, 150, 200];                      // points per right word on Easy, Medium, Hard (times the streak bonus)
const GKEY = 'isatprep:run:guest';                   // a guest's best run this week, sent once after they log in
let GUEST = false, BOARD = null, LAST = null;
// ME: coins, looks, today's board and the streak (supabase/wordrun2.sql, wr_me); V2 once that answers. Until the file
// is run, the game keeps to what wordrun.sql offers: no Today's Run, no looks.
let ME = null, V2 = false;
const MKEY = 'isatprep:run:mode', LKEY = 'isatprep:run:look', CKEY = 'isatprep:run:char';
let MODE = get('isatprep:run:mode') === 'day' ? 'day' : 'free';
// Today's Run: the same road and words for everyone, from the Tashkent date
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function todayKey() { return new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10); }
let roadR = Math.random, wordR = Math.random;
const app = document.getElementById('app');
const LANE = 2.4;
const GATE_GAP = 84, PROMPT_AT = 110, START_SPEED = 13, MAX_SPEED = 21;
const SUN = new THREE.Vector3(-0.38, 0.82, -0.44).normalize();
const C = { green: '#0f5c3e', ink: '#22252a', pages: '#f3ecdc', sky: '#5aa9ea', hor: '#f7e6c9' };
const PARTY = ['#2f6fb5', '#c4552e', '#e7c15a', '#0f5c3e', '#efe6d2', '#7b5ea7', '#e58a9a', '#3a8f8a', '#d9733b', '#2b3a55'];   // confetti colours
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
function del(k) { try { localStorage.removeItem(k); } catch (e) { } }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
function short(m) {
  let s = m.split(/;\s*/)[0].trim();
  if (s.length > 64) { const cut = s.lastIndexOf(',', 64); s = cut > 24 ? s.slice(0, cut) : s.slice(0, s.lastIndexOf(' ', 62)) + '…'; }
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* ------------------------------------------------------------ geometry helpers */
// A box with smoothly rounded edges: a segmented box whose edge vertices are pushed onto quarter circles.
function rbox(w, h, d, r = 0.05, seg = 2) {
  const n = 2 * seg + 1, g = new THREE.BoxGeometry(2, 2, 2, n, n, n), P = g.attributes.position, N = g.attributes.normal;
  const H = [w / 2, h / 2, d / 2], R = Math.min(r, w / 2, h / 2, d / 2), q = [0, 0, 0], inn = [0, 0, 0], v = new THREE.Vector3();
  for (let k = 0; k < P.count; k++) {
    const c = [P.getX(k), P.getY(k), P.getZ(k)];
    for (let a = 0; a < 3; a++) {
      const i = Math.round((c[a] + 1) * n / 2), half = H[a];
      q[a] = i <= seg ? -half + R * (i / seg) : half - R + R * ((i - seg - 1) / seg);
      inn[a] = clamp(q[a], -(half - R), half - R);
    }
    v.set(q[0] - inn[0], q[1] - inn[1], q[2] - inn[2]);
    const len = v.length();
    if (len > 1e-7) { v.multiplyScalar(1 / len); P.setXYZ(k, inn[0] + v.x * R, inn[1] + v.y * R, inn[2] + v.z * R); N.setXYZ(k, v.x, v.y, v.z); }
  }
  return g;
}
const M4 = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
// Merge many parts (geometry + matrix + colour) into one vertex-coloured geometry: one draw call for a whole chunk of scenery.
function merge(parts) {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.g.attributes.position.count; ni += p.g.index ? p.g.index.count : p.g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
  let vo = 0, io = 0;
  for (const p of parts) {
    const P = p.g.attributes.position, N = p.g.attributes.normal; nm.getNormalMatrix(p.m); c.set(p.c);
    for (let i = 0; i < P.count; i++) {
      const o = (vo + i) * 3;
      v.fromBufferAttribute(P, i).applyMatrix4(p.m); pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z;
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[o] = v.x; nor[o + 1] = v.y; nor[o + 2] = v.z;
      col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
    }
    if (p.g.index) { const I = p.g.index; for (let i = 0; i < I.count; i++) idx[io + i] = I.getX(i) + vo; io += I.count; }
    else { for (let i = 0; i < P.count; i++) idx[io + i] = vo + i; io += P.count; }
    vo += P.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
  return g;
}
/* ------------------------------------------------------------ renderer, scene, light */
const canvas = document.getElementById('wrc');
// Phones get the light settings from the start: no shadow picture (the soft dark patches under the runner, the
// gates and the obstacles stay), a picture that is a little less sharp, and no edge smoothing on sharp screens.
const LOWQ = /Android|iPhone|iPad/i.test(navigator.userAgent) && Math.min(screen.width, screen.height) < 500;
const WEAK = LOWQ && ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3);   // a small phone with little power
const DPR = window.devicePixelRatio || 1;
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !(LOWQ && DPR >= 2), powerPreference: 'high-performance' }); }
catch (e) { app.innerHTML = '<p class="wr-err">Your browser can’t show 3D graphics. Try Chrome or Safari.</p>'; throw e; }
renderer.setPixelRatio(Math.min(DPR, LOWQ ? (WEAK ? 1.25 : 1.5) : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = !LOWQ; renderer.shadowMap.type = THREE.PCFShadowMap;
let shadowOn = !LOWQ;                                 // is the shadow picture being drawn right now
const ANISO = Math.min(4, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
const VIEW = [210, 195, 170, 150];                    // how far the street is drawn (m), by quality level
scene.fog = new THREE.Fog(C.hor, 60, VIEW[0]);        // a soft haze into the warm horizon; the street ends inside it
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 900);

// sky: a gradient dome with a soft sun, drawn behind everything
const skyMat = new THREE.ShaderMaterial({
  uniforms: { top: { value: new THREE.Color(C.sky) }, hor: { value: new THREE.Color(C.hor) }, sunCol: { value: new THREE.Color('#fff1cf') }, sunDir: { value: SUN } },
  vertexShader: 'varying vec3 vDir; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vDir = normalize(w.xyz - cameraPosition); gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = gl_Position.w * 0.99999; }',
  fragmentShader: 'uniform vec3 top; uniform vec3 hor; uniform vec3 sunCol; uniform vec3 sunDir; varying vec3 vDir;' +
    'void main(){ float h = vDir.y; vec3 c = mix(hor, top, smoothstep(0.0, 0.6, h)); c = mix(c, hor * 0.96, smoothstep(0.0, -0.25, h));' +
    ' float s = max(dot(vDir, sunDir), 0.0); c += sunCol * (pow(s, 900.0) * 2.2 + pow(s, 24.0) * 0.28 + pow(s, 4.0) * 0.06);' +
    ' gl_FragColor = vec4(c, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  side: THREE.BackSide, depthWrite: false, fog: false
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMat); sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);

// image-based light from the same sky (gives the coins and the runner a soft sheen)
{
  const env = new THREE.Scene(); env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(env, 0.03).texture; scene.environmentIntensity = 0.4; pm.dispose();
}
scene.add(new THREE.HemisphereLight('#e2eefb', '#e3cfa8', 1.05));
const sun = new THREE.DirectionalLight('#ffeccc', 2.5);
sun.castShadow = !LOWQ; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 18, bottom: -12, near: 1, far: 70 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
scene.add(sun, sun.target);

/* ------------------------------------------------------------ the street */
// The city street (js/wr/city.js): road pieces that are moved to the front again, a skyline, clouds and birds. Its
// models come in one pack file that loads while the start screen is up; the Run button waits for it. If the file does
// not come (or takes more than 10 seconds) the same street is built from plain blocks, so a run can always start.
// A pack that arrives late takes over on the start screen or when the run ends, never during a run.
const CITY = makeCity({ horizon: C.hor }); scene.add(CITY.group, CITY.far);
const LITE = [55, 50, 45, 40];                        // from how far (m) a road piece shows its lighter version, by quality level
const stepOf = lv => Math.min(3, lv + (WEAK ? 1 : 0));               // a small phone with little power starts one step lower
scene.fog.far = CITY.view = VIEW[stepOf(0)]; CITY.liteAt = LITE[stepOf(0)];
const segs = CITY.segs;
const WORLD = { ready: false, plain: false, busy: false, late: null, wait: null };
const sceneryMat = CITY.mat;
// the slow work (joining models) is done in small steps, and stops while a run is on
const worldPause = () => new Promise(r => { const go = () => (canSwap() ? r() : setTimeout(go, 400)); setTimeout(go, 0); });
function worldFrom(pack) {
  const real = !!pack;
  if (WORLD.busy) { if (real) WORLD.wait = pack; return; }
  if (WORLD.ready && (!real || !WORLD.plain)) return;
  WORLD.busy = true;
  CITY.build(pack || plainPack(), worldPause).then(set => { if (canSwap()) useWorld(set); else WORLD.late = set; return true; }, () => false).then(ok => {
    WORLD.busy = false; const next = WORLD.wait; WORLD.wait = null;
    if (next) worldFrom(next); else if (!ok && real && !WORLD.ready) worldFrom(null);      // a pack that cannot be used: the plain street instead
  });
}
function useWorld(set) {
  WORLD.late = null; CITY.install(set, S.mode === 'idle'); WORLD.ready = true; WORLD.plain = set.plain;
  for (const b of OB_BATCH) b.mesh.geometry = set.ob[b.kind][b.vi];
  warmAll(); paintGo();
}
// The shadow picture (runner, gates and obstacles on the road) can be switched off on slow phones without building
// any shader again; the soft patches under the runner and the obstacles stay.
function shadows(on) { if (LOWQ) return; shadowOn = on; renderer.shadowMap.autoUpdate = on; renderer.shadowMap.needsUpdate = true; CITY.shadows(on); }
// Getting ready: every shader is built and every model is sent to the graphics card before the Run button opens,
// so nothing has to be prepared in the middle of a run. Two steps:
// 1. the shaders are built in the background (the page stays usable; the 3D picture holds still for that moment);
// 2. everything is drawn once for real, on a single pixel in the corner of the real picture. Drawing into a
//    hidden picture instead would build other shaders than the ones the game uses.
const WARM = { busy: false, again: false };
function withAll(fn) {
  const keep = [], extra = [];
  scene.traverse(o => { keep.push(o, o.visible, o.frustumCulled); o.visible = true; o.frustumCulled = false; });
  for (const g of CITY.geometries()) { const m = new THREE.Mesh(g, CITY.mat); m.frustumCulled = false; scene.add(m); extra.push(m); }
  const counts = BATCHES.map(b => b.count); for (const b of BATCHES) b.count = Math.max(1, b.count);
  let out = null; try { out = fn(); } catch (e) { }
  BATCHES.forEach((b, i) => { b.count = counts[i]; });
  for (const m of extra) scene.remove(m);
  for (let i = 0; i < keep.length; i += 3) { keep[i].visible = keep[i + 1]; keep[i].frustumCulled = keep[i + 2]; }
  return out;
}
function warmDraw() {
  withAll(() => { renderer.setScissorTest(true); renderer.setScissor(0, 0, 1, 1); renderer.render(scene, camera); });
  renderer.setScissorTest(false);
}
function warmAll() {
  if (WARM.busy) { WARM.again = true; return; }
  WARM.busy = true;
  const done = () => { if (!WARM.busy) return; warmDraw(); WARM.busy = false; if (WARM.again) { WARM.again = false; warmAll(); } paintGo(); };
  // outside the start screen (a street or runner that came late, at the end of a run) it is done in one go
  if (S.mode !== 'idle' || !renderer.compileAsync) { done(); return; }
  const p = withAll(() => renderer.compileAsync(scene, camera));
  if (!p) { done(); return; }
  p.then(done, done); setTimeout(done, 8000);
}

/* ------------------------------------------------------------ the runner */
// The runner is a small animated model (js/wr/runner.js). Its files load while the start screen is up, and the Run
// button waits for them. R starts as an empty stand-in that is never drawn. If the files do not come (or take more
// than 10 seconds) a plain runner built from simple shapes takes over (js/wr/runner-simple.js), so a run can always
// start; the files are then asked for again a little later, and the real runner takes over at the next calm moment.
// The game moves R.root and R.shadow and keeps the numbers run, air, sl, sq, trip and fall; R.update() poses the body.
let R = { root: new THREE.Object3D(), shadow: new THREE.Mesh(), height: 1.9, run: 0, air: 0, sl: 0, sq: 0, trip: 0, fall: 0, setLook() { }, update() { } };
const RST = { phase: 0, running: 0, air: 0, slide: 0, trip: 0, fall: 0, vx: 0, vy: 0, y: 0, t: 0, sq: 0, yaw: 0, idle: true };   // what R.update reads, refilled every frame
// ready: a runner is on the road; busy: another body is loading; late: the model that came after the plain runner
// took over; dress: the saved look came in the middle of a run
const RUN = { ready: false, busy: false, late: null, dress: false };
// The model's code (js/wr/runner.js and the model reader it needs) is fetched after the page is up, so a slow or
// failed download of it never holds up the start screen: RM is that code once it is here.
let RM = null;
let CHAR = get(CKEY) || 'timur', CHAR_OK = CHAR;      // which runner the player picked (kept on this device); the one on screen
function useRunner(n) {
  n.root.position.copy(R.root.position); n.shadow.position.copy(R.shadow.position);
  for (const k of ['run', 'air', 'sl', 'sq', 'trip', 'fall']) n[k] = R[k] || 0;
  scene.remove(R.root, R.shadow); R = n; scene.add(R.root, R.shadow); R.update(RST, 0);      // posed at once, even on the pause screen
  RUN.ready = true; RUN.late = null;
  applyLook(SHOP.open ? shopLook() : LOOK); warmAll();      // build its shaders now, not in the middle of a run
  paintGo(); if (SHOP.open) paintShop(true);
}
const canSwap = () => S.mode === 'idle' || S.mode === 'over';
// a calm moment to change the runner: the start screen, the end of a run, or the pause screen when it is not in the air
const calm = () => canSwap() || (S.mode === 'paused' && S.y <= 0.001 && !(S.slide > 0));
let realTry = 0;
function loadReal() {
  import(assetUrl('runner-code') || './wr/runner.js').then(m => {
    RM = m; if (!m.CHARACTERS[CHAR]) CHAR = m.DEFAULT_CHARACTER; CHAR_OK = CHAR;
    return m.loadRunner({ character: CHAR });
  }).then(n => { if (!RUN.ready || calm()) useRunner(n); else RUN.late = n; },
    () => { if (!RUN.ready) useRunner(makeSimpleRunner()); if (realTry < 3) setTimeout(loadReal, [5000, 20000, 60000][realTry++]); });
}
loadReal();
setTimeout(() => { if (!RUN.ready) useRunner(makeSimpleRunner()); }, 10000);
loadPack(assetUrl('city'), { gz: assetUrl('city-gz') }).then(worldFrom, () => worldFrom(null));
setTimeout(() => { if (!WORLD.ready && !WORLD.busy) worldFrom(null); }, 10000);

/* ------------------------------------------------------------ gates */
const postMat = new THREE.MeshLambertMaterial({ color: C.ink });
const postGeo = (() => {
  const parts = [];
  for (const g of [-1, 0, 1]) {
    for (const s of [-1, 1]) parts.push({ g: new THREE.BoxGeometry(0.12, 3.15, 0.12), m: M4(g * LANE + s * 1.06, 1.575, 0), c: '#ffffff' });
    parts.push({ g: new THREE.BoxGeometry(2.26, 0.12, 0.16), m: M4(g * LANE, 3.15, 0), c: '#ffffff' });
    for (const s of [-1, 1]) parts.push({ g: new THREE.CylinderGeometry(0.16, 0.2, 0.1, 8), m: M4(g * LANE + s * 1.06, 0.05, 0), c: '#ffffff' });
  }
  return merge(parts);
})();
// A word card: one flat shape with rounded corners. The picture of the word covers the front; the back and the edge
// take their colour from the picture's plain border.
const cardGeo = (() => {
  const w = 2.04, h = 1.02, d = 0.08, r = 0.07, n = 4, ring = [];
  for (const [cx, cy, a0] of [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 1], [-w / 2 + r, -h / 2 + r, 2], [w / 2 - r, -h / 2 + r, 3]])
    for (let k = 0; k <= n; k++) { const a = (a0 + k / n) * Math.PI / 2; ring.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  const P = [], N = [], U = [], I = [], N0 = ring.length;
  const v = (x, y, z, nx, ny, nz, u, t) => { P.push(x, y, z); N.push(nx, ny, nz); U.push(u, t); return P.length / 3 - 1; };
  const f0 = v(0, 0, d / 2, 0, 0, 1, 0.5, 0.5); for (const [x, y] of ring) v(x, y, d / 2, 0, 0, 1, x / w + 0.5, y / h + 0.5);
  for (let k = 0; k < N0; k++) I.push(f0, f0 + 1 + k, f0 + 1 + (k + 1) % N0);
  const b0 = v(0, 0, -d / 2, 0, 0, -1, 0.5, 0.012); for (const [x, y] of ring) v(x, y, -d / 2, 0, 0, -1, 0.5, 0.012);
  for (let k = 0; k < N0; k++) I.push(b0, b0 + 1 + (k + 1) % N0, b0 + 1 + k);
  for (let k = 0; k < N0; k++) {
    const [x0, y0] = ring[k], [x1, y1] = ring[(k + 1) % N0], l = Math.hypot(y1 - y0, x0 - x1) || 1, nx = (y1 - y0) / l, ny = (x0 - x1) / l;
    const a = v(x0, y0, d / 2, nx, ny, 0, 0.5, 0.012), b = v(x1, y1, d / 2, nx, ny, 0, 0.5, 0.012), c = v(x1, y1, -d / 2, nx, ny, 0, 0.5, 0.012), e = v(x0, y0, -d / 2, nx, ny, 0, 0.5, 0.012);
    I.push(a, e, c, a, c, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I);
  return g;
})();
const GLOW = 0.42, CARD = new THREE.Color('#ffffff'), CARD_ON = new THREE.Color('#d6f5e4');   // a card's own light; its colour, and when the runner is heading for it
const CARD_RIGHT = new THREE.Color('#c9f2da'), CARD_WRONG = new THREE.Color('#f6b9ad'), CARD_SHOW = new THREE.Color('#bfeed3');
const CARD_W = 512, CARD_H = 256, CARD_FONT = 'px Geist, system-ui, sans-serif';
// The word on a card. Short words are not allowed to get huge and long words are drawn a little narrower rather than
// tiny, so the three cards of a row read alike. The word is measured once; its size follows from that one width.
function drawWord(gate, word) {
  const x = gate.cx, w = CARD_W, h = CARD_H;
  x.fillStyle = '#fffdf8'; x.fillRect(0, 0, w, h);
  x.strokeStyle = '#0f5c3e'; x.lineWidth = 5; x.beginPath(); x.roundRect(11, 11, w - 22, h - 22, 22); x.stroke();
  x.font = '700 100' + CARD_FONT;
  const fit = w * 0.84 / (x.measureText(word).width || 1) * 100;       // the size at which the word fills the card, with room left and right
  let fs = Math.min(94, fit), squeeze = 1;
  if (fit < 72) { fs = Math.min(72, fit / 0.8); squeeze = fit / fs; }
  x.save(); x.translate(w / 2, h / 2 + 5); x.scale(squeeze, 1);
  x.font = '700 ' + Math.round(fs) + CARD_FONT; x.fillStyle = '#141414'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(word, 0, 0);
  x.restore();
  gate.tex.needsUpdate = true;
}
// Cards waiting for their word. In a run one card is drawn per frame (a new row stands far away in the haze, so there
// is time): three cards drawn and sent to the graphics card in one frame was the longest frame of the whole run.
const cardQ = [];
function drawCards(all) { while (cardQ.length) { const g = cardQ.shift(); drawWord(g, g.word.w); if (!all) return; } }
function makeRow() {
  const row = new THREE.Group(), posts = new THREE.Mesh(postGeo, postMat); posts.castShadow = true; row.add(posts);
  row.userData.gates = [-1, 0, 1].map(g => {
    const pivot = new THREE.Group(); pivot.position.set(g * LANE, 3.06, 0); row.add(pivot);
    const cv = document.createElement('canvas'); cv.width = CARD_W; cv.height = CARD_H;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = ANISO;
    // the card lights itself a little, so the word reads the same in sun and in shade
    const cardMat = new THREE.MeshLambertMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: GLOW });
    const card = new THREE.Mesh(cardGeo, cardMat); card.position.y = -0.6; card.castShadow = true; pivot.add(card);
    return { pivot, card, cardMat, cv, cx: cv.getContext('2d'), tex, word: null, t: -1, kind: '' };
  });
  scene.add(row); return row;
}
const rows = [makeRow(), makeRow(), makeRow()];
const marker = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.36, 12), new THREE.MeshStandardMaterial({ color: '#16a06a', roughness: 0.35, emissive: '#0f5c3e', emissiveIntensity: 0.6 }));
marker.rotation.x = Math.PI; marker.castShadow = true; marker.visible = false; scene.add(marker);

/* ------------------------------------------------------------ coins and confetti */
// Many copies of one model drawn in one go. The game keeps a light handle for each copy (where it is, how it is
// turned, whether it shows); once a frame the handles that show are written out with put().
const BATCHES = [];
function makeBatch(geo, mat, max, shadow) {
  const m = new THREE.InstancedMesh(geo, mat, max); m.count = 0; m.frustumCulled = false; m.castShadow = !!shadow; scene.add(m); BATCHES.push(m); return m;
}
function put(batch, o) { o.updateMatrix(); batch.setMatrixAt(batch.count++, o.matrix); }
// a coin: a bright yellow rim, a paler face with a small raised dot, and a warm light of its own
const coinGeo = merge([{ g: new THREE.CylinderGeometry(0.32, 0.32, 0.07, 14), m: M4(0, 0, 0, Math.PI / 2), c: '#ffb81c' }].concat(...[1, -1].map(s => [
  { g: new THREE.CircleGeometry(0.235, 12), m: M4(0, 0, s * 0.05, 0, s > 0 ? 0 : Math.PI), c: '#ffe27a' }, { g: new THREE.CircleGeometry(0.1, 8), m: M4(0, 0, s * 0.065, 0, s > 0 ? 0 : Math.PI), c: '#fff3b8' }])));
const coinMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.3, emissive: '#e08a00', emissiveIntensity: 0.6 });
const coinBatch = makeBatch(coinGeo, coinMat, 90, false);
const coins = [];
for (let i = 0; i < 90; i++) { const c = new THREE.Object3D(); c.visible = false; c.userData = { on: false, t: -1 }; coins.push(c); }
const CONF = 220, conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.1), new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), CONF);
conf.frustumCulled = false; conf.visible = false; scene.add(conf);
const cp = []; const dummy = new THREE.Object3D(), tmpC = new THREE.Color();
for (let i = 0; i < CONF; i++) { cp.push({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3() }); conf.setColorAt(i, tmpC.set(PARTY[i % PARTY.length])); }
function burst(x, y, z, n, colors) {
  let k = 0;
  for (let i = 0; i < CONF && k < n; i++) {
    const q = cp[i]; if (q.life > 0) continue;
    q.life = 1.4 + Math.random() * 0.6; q.p.set(x + (Math.random() - 0.5) * 2.6, y + Math.random() * 0.8, z);
    q.v.set((Math.random() - 0.5) * 8, 2.5 + Math.random() * 5, -S.speed * (1.05 + Math.random() * 0.25));
    q.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); q.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
    if (colors) conf.setColorAt(i, tmpC.set(colors[k % colors.length]));
    k++;
  }
  conf.instanceColor.needsUpdate = true; conf.userData.live = true; conf.visible = true;
}

/* ------------------------------------------------------------ dust, sparkles and speed lines */
// Dust and sparkles are soft round dots that always face the camera: pale, see-through, quick to grow and gone in
// a third of a second. They travel along with the runner and fall back slowly, so none of them reaches the camera.
const softDot = (() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
})();
const DUST = '#d9dce6';
const PUFF = 90, puffs = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map: softDot, transparent: true, opacity: 0.5, depthWrite: false }), PUFF);
puffs.frustumCulled = false; puffs.renderOrder = 2; puffs.visible = false; scene.add(puffs);
const pp = []; for (let i = 0; i < PUFF; i++) { pp.push({ life: 0, max: 1, s: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), g: 0 }); puffs.setColorAt(i, tmpC.set(DUST)); }
function puff(x, y, z, n, o) {
  let k = 0; const life = o.life || 0.34, size = o.size || 1, spread = o.spread || 0.6, speed = o.speed || 1.6, up = o.up || 0.8;
  for (let i = 0; i < PUFF && k < n; i++) {
    const q = pp[i]; if (q.life > 0) continue;
    q.max = q.life = life * (0.7 + Math.random() * 0.6); q.s = size * (0.7 + Math.random() * 0.7); q.g = o.gravity || 0;
    q.p.set(x + (Math.random() - 0.5) * spread, y + Math.random() * 0.1, z + (Math.random() - 0.5) * 0.4);
    const a = Math.random() * Math.PI * 2, sp = speed * (0.5 + Math.random());
    q.v.set(Math.cos(a) * sp, up * (0.5 + Math.random()), Math.sin(a) * sp * 0.4 - S.speed * 0.8);
    puffs.setColorAt(i, tmpC.set(o.color || DUST)); k++;
  }
  puffs.instanceColor.needsUpdate = true; puffs.userData.live = true; puffs.visible = true;
}
const P_LAND = { speed: 2.2, up: 0.5, size: 1.1 }, P_SLIDE = { speed: 0.7, up: 0.35, size: 0.8, life: 0.26 }, P_HIT = { speed: 3, up: 1.4, size: 1.5, life: 0.42, spread: 1.6 },
  P_SHIELD = { color: '#8cc8ff', size: 1.1, speed: 3.4, up: 2, life: 0.4 }, P_COIN = { color: '#ffe27a', size: 0.55, speed: 2.4, up: 2.2, life: 0.3 },
  P_HEART = { color: '#ff8f82', size: 0.9, speed: 2.6, up: 2.4, life: 0.4 }, P_PW = { magnet: { color: '#ff8a7a', size: 0.85, speed: 2.8, up: 2.4, life: 0.4 },
    shield: { color: '#8cc8ff', size: 0.85, speed: 2.8, up: 2.4, life: 0.4 }, think: { color: '#b9a6ff', size: 0.85, speed: 2.8, up: 2.4, life: 0.4 } };
const LINES = 36, lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.025, 0.025, 3), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, fog: false }), LINES);
lines.frustumCulled = false; scene.add(lines);
const lp = []; for (let i = 0; i < LINES; i++) lp.push(new THREE.Vector3(1e4, 0, 0));

/* ------------------------------------------------------------ obstacles and the heart pickup */
// low: a road barrier, boxes or a planter (jump over); bar: a barrier arm or a hanging board (slide under);
// tall: a tram, a stack of boxes or a big goods box (change lanes). The models are made in js/wr/city.js.
// Every look is drawn as one batch. Each obstacle on the road is a handle: its spot, and in userData its kind,
// its look, and how far it reaches along the road: hz toward the runner coming up to it, hb on the far side.
// A tram or a goods box is long, but its nose stands where a tall obstacle always began, so the time to get out
// of its lane is the same as ever; its length lies behind the nose.
const nothing = new THREE.BufferGeometry();
for (const k of ['position', 'normal', 'color']) nothing.setAttribute(k, new THREE.Float32BufferAttribute(9, 3));
const OBS = [], OB_BATCH = [], POOL = { low: 8, bar: 8, tall: 7 };
for (const kind of ['low', 'bar', 'tall']) OBSTACLES[kind].forEach((def, vi) => {
  const mesh = makeBatch(nothing, CITY.obMat, POOL[kind], true); OB_BATCH.push({ mesh, kind, vi });
  const hb = def.hb == null ? def.hz : def.hb;
  for (let i = 0; i < POOL[kind]; i++) {
    const o = new THREE.Object3D(); o.visible = false;
    o.userData = { kind, vi, hz: def.hz, hb, oz: (def.hz - hb) / 2, heavy: !!def.heavy, sw: def.w, sd: def.d, batch: mesh, on: false, k: -1, hit: false, side: false, sg: 0, v: new THREE.Vector3(), w: new THREE.Vector3() }; OBS.push(o);
  }
});
// a soft dark patch on the road under every obstacle (and, without the shadow picture, under every row of gates)
const blobBatch = (() => {
  const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
  return makeBatch(geo, new THREE.MeshBasicMaterial({ map: softDot, color: '#1a2030', transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), OBS.length + 12, false);
})();
function spawnOb(kind, lane, z) {
  // which look: fixed by the spot on the road, so on Today's Run everyone meets the same obstacle there
  const n = OBSTACLES[kind].length, vi = (((Math.round(-z * 2) * 7 + lane * 5) % n) + n) % n;
  let m = null;
  for (let i = 0; i < OBS.length; i++) { const u = OBS[i].userData; if (u.kind === kind && !u.on && (u.vi === vi || !m)) { m = OBS[i]; if (u.vi === vi) break; } }
  if (!m) return;
  m.position.set((lane - 1) * LANE, 0, z); m.rotation.set(0, kind === 'low' ? (Math.random() - 0.5) * 0.14 + (Math.random() < 0.5 ? Math.PI : 0) : 0, 0); m.scale.setScalar(1);
  const u = m.userData; m.visible = true; u.on = true; u.k = -1; u.hit = false; u.side = false;
}
const heartP = (() => {
  const h = new THREE.Shape();
  h.moveTo(0, -0.34); h.bezierCurveTo(-0.06, -0.28, -0.44, -0.04, -0.44, 0.16); h.bezierCurveTo(-0.44, 0.38, -0.2, 0.46, 0, 0.28);
  h.bezierCurveTo(0.2, 0.46, 0.44, 0.38, 0.44, 0.16); h.bezierCurveTo(0.44, -0.04, 0.06, -0.28, 0, -0.34);
  const g = new THREE.ExtrudeGeometry(h, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 5, curveSegments: 20 }); g.center();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#e2453a', roughness: 0.28, metalness: 0.15, emissive: '#6a0f08', emissiveIntensity: 0.35 }));
  m.castShadow = true; m.visible = false; m.userData = { on: false, t: -1 }; scene.add(m); return m;
})();
function placeHeart(lane, z) { heartP.position.set((lane - 1) * LANE, 1.15, z); heartP.visible = true; heartP.scale.setScalar(1); Object.assign(heartP.userData, { on: true, t: -1 }); }
// power-ups: a magnet pulls coins in for 10 seconds, a shield takes one hit, think time slows the next gate down
const PW_KINDS = ['magnet', 'shield', 'think'], PW_SIZE = 1.3;
const PW = (() => {
  // each power-up is one painted model and a ring of light around it: two draws, whatever it is made of
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.12 });
  const out = {}, glowGeo = new THREE.TorusGeometry(0.62, 0.035, 6, 32);
  const part = (g, c, x = 0, y = 0, z = 0, rx = 0) => ({ g, c, m: M4(x, y, z, rx) });
  const make = (kind, glow, parts) => {
    const g = new THREE.Group(), body = new THREE.Mesh(merge(parts), mat); body.castShadow = true;
    g.add(body, new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ color: glow, transparent: true, opacity: 0.55 })));
    g.visible = false; g.userData = { kind, on: false, t: -1 }; scene.add(g); out[kind] = g;
  };
  const red = '#d8382c', steel = '#dfe3e8', wood = '#8a5a2b';
  make('magnet', '#ff8a7a', [part(new THREE.TorusGeometry(0.24, 0.1, 10, 20, Math.PI), red, 0, 0.06, 0)].concat(...[-1, 1].map(s =>
    [part(new THREE.CylinderGeometry(0.1, 0.1, 0.2, 14), red, s * 0.24, -0.04, 0), part(new THREE.CylinderGeometry(0.1, 0.1, 0.13, 14), steel, s * 0.24, -0.2, 0)])));
  const shieldGeo = (k, depth) => {                    // a shield: flat on top, round shoulders, a point at the bottom
    const s = new THREE.Shape(); s.moveTo(0, -0.44 * k); s.bezierCurveTo(-0.2 * k, -0.34 * k, -0.36 * k, -0.16 * k, -0.36 * k, 0.1 * k); s.lineTo(-0.36 * k, 0.3 * k);
    s.quadraticCurveTo(-0.18 * k, 0.4 * k, 0, 0.34 * k); s.quadraticCurveTo(0.18 * k, 0.4 * k, 0.36 * k, 0.3 * k); s.lineTo(0.36 * k, 0.1 * k); s.bezierCurveTo(0.36 * k, -0.16 * k, 0.2 * k, -0.34 * k, 0, -0.44 * k);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 8 }); g.translate(0, 0, -depth / 2); return g;
  };
  make('shield', '#8cc8ff', [part(shieldGeo(1, 0.1), '#2f6fb5'), part(shieldGeo(0.74, 0.17), '#8cc8ff'),
    part(new THREE.CylinderGeometry(0.1, 0.1, 0.24, 5), '#ffe27a', 0, 0, 0, Math.PI / 2)]);
  make('think', '#b9a6ff', [-1, 1].map(s => part(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 18), wood, 0, s * 0.33, 0)).concat(
    [part(new THREE.ConeGeometry(0.2, 0.3, 18), '#cfe9f5', 0, 0.15, 0, Math.PI), part(new THREE.ConeGeometry(0.2, 0.3, 18), '#e7c15a', 0, -0.15, 0)],
    [-1, 1].map(s => part(new THREE.CylinderGeometry(0.025, 0.025, 0.66, 6), wood, s * 0.2, 0, 0.04))));
  return out;
})();
const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshStandardMaterial({ color: '#a8d6ff', transparent: true, opacity: 0.17, roughness: 0.15,
  emissive: '#3f8fe0', emissiveIntensity: 0.35, depthWrite: false }));
bubble.visible = false; scene.add(bubble);
function placePw(kind, lane, z) {
  const p = PW[kind]; if (!p || p.userData.on) return false;
  p.position.set((lane - 1) * LANE, 1.2, z); p.visible = true; p.scale.setScalar(PW_SIZE); p.userData.on = true; p.userData.t = -1; return true;
}
function freeCoin() { for (let i = 0; i < coins.length; i++) if (!coins[i].userData.on) return coins[i]; return null; }
function coinAt(x, y, z) { const c = freeCoin(); if (!c) return; c.position.set(x, y, z); c.visible = true; c.scale.setScalar(1); const u = c.userData; u.on = true; u.t = -1; u.y0 = y; }
function coinLine(lane, z0, n) { for (let k = 0; k < n; k++) coinAt((lane - 1) * LANE, 0.95, z0 - k * 2.4); }
function coinArc(lane, z) { for (let k = -2; k <= 2; k++) coinAt((lane - 1) * LANE, 0.95 + 1.3 * (1 - (k / 2.5) ** 2), z - k * 1.5); }
// One stretch of road between two gate rows: a few waves of obstacles (always with a way through), coins, now and then
// a heart or a power-up. Every wave throws the same number of dice whatever happens in the run, so on Today's Run
// (roadR seeded by the date) everyone gets the same road.
function buildSection(z0, z1) {
  const R0 = roadR, sec = S.secNo++, d = clamp(sec / 6, 0, 1);
  const kinds = ['low', 'bar', 'tall'], rk = () => kinds[Math.floor(R0() * 3)], ri = n => Math.floor(R0() * n);
  const wantHeart = R0() < 0.35, pw = PW_KINDS[ri(3)], wantPw = sec >= 1 && R0() < 0.42;
  let heartDone = !(wantHeart && S.hearts < 3 && !heartP.userData.on), pwDone = !wantPw;
  const gap = () => Math.max(13, (S.daily ? Math.min(MAX_SPEED, START_SPEED + sec * 0.5) : S.speed) * 1.15);
  for (let z = z0 - 4; z > z1; z -= gap() + R0() * 6) {
    const lanes = [null, null, null], r = R0();
    if (d < 0.17 || r < 0.45 - d * 0.25) lanes[ri(3)] = rk();
    else if (r < 0.86) { const f = ri(3); for (let i = 0; i < 3; i++) if (i !== f) lanes[i] = rk(); }
    else for (let i = 0; i < 3; i++) lanes[i] = R0() < 0.5 ? 'low' : 'bar';
    lanes.forEach((k, i) => { if (k) spawnOb(k, i, z); });
    const free = [0, 1, 2].filter(i => !lanes[i]), low = [0, 1, 2].filter(i => lanes[i] === 'low');
    const a = R0(), b = R0(), c = ri(3);
    if (low.length && a < 0.45) coinArc(low[c % low.length], z);
    else if (free.length) {
      const fl = free[c % free.length];
      if (!pwDone && b >= 0.6) { pwDone = true; if (!placePw(pw, fl, z + 2)) coinLine(fl, z + 5, 5); }
      else if (!heartDone && b < 0.4) { placeHeart(fl, z + 2); heartDone = true; }
      else coinLine(fl, z + 5, 5);
    }
  }
}

/* ------------------------------------------------------------ sound (Web Audio, no files) */
const SKEY = 'isatprep:vocab:sound'; let actx = null;
const soundOn = () => get(SKEY) !== 'off';
// The sound engine is set up a moment after the page opens and woken by the first touch or key, so the tap on Run
// does not have to wait for it.
function audio() { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); return actx; }
setTimeout(() => { try { if (soundOn() && !actx) actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }, 1200);
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { try { if (actx && actx.state === 'suspended') actx.resume(); } catch (e) { } }, { capture: true, passive: true });
function tone(f, d, type, vol, when, slide) {
  if (!soundOn()) return;
  try {
    audio();
    const t = actx.currentTime + (when || 0), o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.07, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + 0.02);
  } catch (e) { }
}
function noise(d, f0, f1, vol, type) {
  if (!soundOn()) return;
  try {
    audio();
    if (!noise.buf) { const b = actx.createBuffer(1, actx.sampleRate, actx.sampleRate), c = b.getChannelData(0); for (let i = 0; i < c.length; i++) c[i] = Math.random() * 2 - 1; noise.buf = b; }
    const t = actx.currentTime, src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    src.buffer = noise.buf; f.type = type || 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + d * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(f); f.connect(g); g.connect(actx.destination); src.start(t); src.stop(t + d + 0.02);
  } catch (e) { }
}
const SFX = {
  coin: () => { tone(1318, 0.07, 'triangle', 0.04); tone(1760, 0.1, 'sine', 0.035, 0.05); },
  right: () => [784, 988, 1175, 1568].forEach((f, k) => tone(f, 0.16, 'triangle', 0.06, k * 0.06)),
  wrong: () => tone(196, 0.3, 'sawtooth', 0.05, 0, 98),
  jump: () => { tone(420, 0.16, 'sine', 0.04, 0, 720); noise(0.18, 600, 1800, 0.05); },
  slide: () => noise(0.4, 1800, 400, 0.07),
  lane: () => noise(0.16, 900, 2600, 0.07),
  land: () => { noise(0.12, 500, 140, 0.08, 'lowpass'); tone(110, 0.09, 'sine', 0.04); },
  crash: () => { tone(140, 0.4, 'sawtooth', 0.07, 0, 55); tone(90, 0.3, 'square', 0.04, 0.02, 50); },
  bump: () => tone(240, 0.12, 'square', 0.035, 0, 150),
  heart: () => [880, 1109, 1319, 1760].forEach((f, k) => tone(f, 0.14, 'sine', 0.05, k * 0.05)),
  power: () => [660, 990, 1320].forEach((f, k) => tone(f, 0.18, 'triangle', 0.05, k * 0.07)),
  shield: () => { tone(520, 0.3, 'sine', 0.06, 0, 1040); noise(0.25, 2400, 600, 0.05); },
  buy: () => [1046, 1318, 1568, 2093].forEach((f, k) => tone(f, 0.12, 'triangle', 0.05, k * 0.06)),
  count: () => tone(523, 0.09, 'triangle', 0.06),
  go: () => { tone(784, 0.1, 'triangle', 0.07); tone(1046, 0.18, 'triangle', 0.07, 0.1); },
  end: () => [659, 523, 392].forEach((f, k) => tone(f, 0.22, 'triangle', 0.06, k * 0.13))
};

/* ------------------------------------------------------------ game state */
const S = { mode: 'idle', z: 0, x: 0, vx: 0, lane: 1, y: 0, vy: 0, slide: 0, speed: START_SPEED, phase: 0, t: 0,
  score: 0, coins: 0, right: 0, wrong: 0, streak: 0, bestStreak: 0, hearts: 3, nextGate: -70, shake: 0, missed: {}, lv: 1, inv: 0, secNo: 0, prevLane: 1, fromX: 0, slowT: 0, dieT: 0,
  again: [], daily: false, wpts: 0, bonus: 0 };
let deck = [];
function buildDeck() {
  if (S.daily) {
    const sh = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(wordR() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const e = sh(V.byLevel(1).slice()), m = sh(V.byLevel(2).slice()), h = sh(V.byLevel(3).slice());
    deck = e.slice(0, 4).concat(m.slice(0, 5), h.slice(0, 300)); return;
  }
  const list = V.byLevel(S.lv).slice(), review = [], rest = [];
  list.forEach(w => (V.shaky(w.i) ? review : rest).push(w));
  const sh = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  sh(review); sh(rest); deck = [];
  while (review.length || rest.length) deck.push((review.length && (deck.length % 4 === 0 || !rest.length)) ? review.shift() : rest.shift());
}
// A word missed in this run comes back a couple of gates later, with new wrong choices, until it's right.
function pickRow() {
  const k = S.again.findIndex(a => a.due <= rowId + 1);
  if (k >= 0) { const c = choices(WORDS[S.again.splice(k, 1)[0].i]); c.again = true; return c; }
  if (deck.length < 3) buildDeck();
  return choices(deck.shift(), S.daily ? wordR : Math.random);
}
function choices(target, rnd = Math.random) {
  const pool = V.byLevel(target.l || S.lv), out = [target];
  while (out.length < 3) {
    const w = pool[Math.floor(rnd() * pool.length)];
    if (out.some(o => o.i === w.i || o.w.toLowerCase() === w.w.toLowerCase() || short(o.m).toLowerCase() === short(w.m).toLowerCase())) continue;
    if (w.p !== target.p && rnd() < 0.75) continue;          // same part of speech, so grammar doesn't give it away
    out.push(w);
  }
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return { words: out, answer: out.indexOf(target), target };
}
let rowId = 0;
function placeRow(row, z) {
  const r = pickRow(); row.position.z = z; row.visible = true;
  Object.assign(row.userData, { z, answer: r.answer, target: r.target, again: !!r.again, done: false, sink: -1, id: ++rowId }); row.position.y = 0;
  row.userData.gates.forEach((g, k) => {
    g.word = r.words[k]; g.t = -1; g.kind = ''; g.hl = 0;
    g.pivot.rotation.set(0, 0, 0); g.pivot.position.y = 3.06; g.pivot.scale.setScalar(1); g.cardMat.color.copy(CARD); g.cardMat.emissiveIntensity = GLOW;
    if (cardQ.indexOf(g) < 0) cardQ.push(g);
  });
}
function resetWorld() {
  Object.assign(S, { z: 0, x: 0, vx: 0, lane: 1, y: 0, vy: 0, slide: 0, speed: START_SPEED, phase: 0, score: 0, coins: 0, right: 0, wrong: 0,
    streak: 0, bestStreak: 0, hearts: 3, nextGate: -72, shake: 0, missed: {}, inv: 0, secNo: 0, prevLane: 1, fromX: 0, slowT: 0, dieT: 0, chance: false, lastMissed: -1,
    again: [], mag: 0, shield: false, think: false, thinkOn: 0, slowMo: 0, counted: false, wpts: 0, bonus: 0 });
  Object.values(PW).forEach(p => { p.visible = false; p.userData.on = false; });
  rows.forEach(r => { r.visible = false; r.userData.z = 1e9; r.userData.done = true; });
  coins.forEach(c => { c.visible = false; c.userData.on = false; });
  OBS.forEach(o => { o.visible = false; o.userData.on = false; }); heartP.visible = false; heartP.userData.on = false;
  R.fall = 0; R.trip = 0; R.root.visible = true; cardQ.length = 0; HUDV.sc = HUDV.pb = HUDV.lane = -1; HUDV.pon = false;
  // the street's own numbers: Today's Run shows everyone the same street, any other run starts with a new one
  CITY.reset(S.daily ? hashStr('street:' + todayKey()) : (Math.random() * 0x7fffffff) | 0);
  camera.position.set(0, 3, 5.4); chase.set(0, 3, 5.4); look.set(0, 1.6, -10); S.shown = 0; S.near = null;
  buildDeck();
  buildSection(-22, S.nextGate + 18);
  placeRow(rows[0], S.nextGate); S.nextGate -= GATE_GAP;         // the first gates are already standing on the start screen
  drawCards(true);
}

/* ------------------------------------------------------------ input */
function move(d) {
  if (S.mode !== 'run') return;
  const l = clamp(S.lane + d, 0, 2); if (l !== S.lane) { S.prevLane = S.lane; S.lane = l; S.fromX = S.x; SFX.lane(); }
}
function jump() {
  if (S.mode !== 'run') return;
  if (S.y <= 0.001) { S.vy = 9.4; S.slide = 0; R.sq = -0.7; SFX.jump(); }
}
function slide() {
  if (S.mode !== 'run') return;
  if (S.y > 0.001) S.vy = -16;                       // fast drop, then slide on landing
  S.slide = 0.7; SFX.slide();
}
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (S.mode === 'chance') {
    const m = { 1: 0, 2: 1, 3: 2, ArrowLeft: 0, ArrowUp: 1, ArrowDown: 1, ArrowRight: 2 }[k];
    if (m != null) { e.preventDefault(); if (CH && performance.now() - CH.at > 450) endChance(m); }
    return;
  }
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { move(-1); e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { move(1); e.preventDefault(); }
  else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') { if (S.mode === 'run') { jump(); e.preventDefault(); } }
  else if (k === 'ArrowDown' || k === 's' || k === 'S') { slide(); e.preventDefault(); }
  else if (k === 'Escape' || k === 'p') { if (S.mode === 'run') pause(true); else if (S.mode === 'paused') pause(false); }
});
let sw = null;
canvas.addEventListener('pointerdown', e => { sw = { x: e.clientX, y: e.clientY, done: false }; });
window.addEventListener('pointermove', e => {
  if (!sw || sw.done) return;
  const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
  sw.done = true;
  if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 1 : -1); else if (dy < 0) jump(); else slide();
});
window.addEventListener('pointerup', () => { sw = null; });

/* ------------------------------------------------------------ HUD and screens */
const ICON = {
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  play: '<svg viewBox="0 0 24 24" class="f"><path d="M7 4.5v15l12-7.5z"/></svg>',
  heart: '<svg viewBox="0 0 24 24" class="f"><path d="M12 20.5s-7.5-4.6-9.2-9.4C1.6 7.6 3.9 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.3 0 5.6 3.1 4.4 6.6-1.7 4.8-9.2 9.4-9.2 9.4z"/></svg>',
  snd: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V3M7.5 7.5 12 3l4.5 4.5"/><path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2"/></svg>',
  magnet: '<svg viewBox="0 0 24 24"><path d="M5 4h5v7a2 2 0 0 0 4 0V4h5v7a7 7 0 0 1-14 0z"/><path d="M5 8h5M14 8h5"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3l7.5 2.6v5.6c0 4.4-3 7.9-7.5 9.8-4.5-1.9-7.5-5.4-7.5-9.8V5.6z"/></svg>',
  think: '<svg viewBox="0 0 24 24"><path d="M6 3h12M6 21h12M7.5 3v2.5a4.5 4.5 0 0 0 9 0V3M7.5 21v-2.5a4.5 4.5 0 0 1 9 0V21"/></svg>',
  flame: '<svg viewBox="0 0 24 24" class="f"><path d="M12.5 2.5c.6 3.2 4.9 5.4 4.9 10.3a5.4 5.4 0 0 1-10.8.2c0-2.2 1-3.8 2.3-5 .2 1.5.9 2.6 2 3.1-.6-3.3.4-6.2 1.6-8.6z"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
};
// Looks for the runner (supabase/wordrun2.sql has the same prices): [id, name, price, colour]
const LOOKS = {
  hood: [['green', 'Green', 0, '#12704b'], ['navy', 'Navy', 60, '#24406e'], ['red', 'Red', 60, '#b8372c'], ['purple', 'Purple', 90, '#6a4a9c'],
    ['orange', 'Orange', 90, '#d9732e'], ['pink', 'Pink', 90, '#d9778f'], ['black', 'Black', 150, '#2a2c31']],
  hat: [['none', 'No hat', 0], ['beanie', 'Beanie', 120], ['cap', 'Cap', 150], ['santa', 'Santa hat', 200], ['phones', 'Headphones', 250], ['crown', 'Crown', 600]],
  pack: [['yellow', 'Yellow', 0, '#e9bf3c'], ['blue', 'Blue', 60, '#2f6fb5'], ['red', 'Red', 60, '#c4552e'], ['teal', 'Teal', 60, '#3a8f8a'], ['rocket', 'Rocket', 400, '#c9ced6']]
};
const FREE_LOOK = { hood: 'hood:green', hat: 'hat:none', pack: 'pack:yellow' };
const HAT_ICON = {
  none: '<svg viewBox="0 0 32 32"><circle cx="16" cy="17" r="9"/><path d="M8 8l16 16"/></svg>',
  beanie: '<svg viewBox="0 0 32 32" class="f"><circle cx="16" cy="6.5" r="3" fill="#f3ecdc"/><path d="M6 21a10 10 0 0 1 20 0z" fill="#c4552e"/><rect x="5" y="20" width="22" height="5" rx="2.5" fill="#9e3f22"/></svg>',
  cap: '<svg viewBox="0 0 32 32" class="f"><path d="M7 20a9 9 0 0 1 18 0z" fill="#2f6fb5"/><path d="M3 20h17a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" fill="#24406e"/></svg>',
  santa: '<svg viewBox="0 0 32 32" class="f"><path d="M7 21C8 11 14 5 21 6c3 1 4 5 4 8l-3 1c0-2-1-4-3-4-4 0-7 5-7 10z" fill="#d8382c"/><circle cx="24" cy="16.5" r="2.6" fill="#fff"/><rect x="5" y="20" width="16" height="5" rx="2.5" fill="#fff" stroke="#ddd5c3"/></svg>',
  phones: '<svg viewBox="0 0 32 32"><path d="M7 19v-3a9 9 0 0 1 18 0v3" stroke="#1f2226" stroke-width="2.4" fill="none"/><rect x="4.5" y="17" width="6" height="9" rx="3" fill="#e2453a" stroke="none"/><rect x="21.5" y="17" width="6" height="9" rx="3" fill="#e2453a" stroke="none"/></svg>',
  crown: '<svg viewBox="0 0 32 32" class="f"><path d="M5 11l5 5 6-8 6 8 5-5-2 13H7z" fill="#e7b92f"/><circle cx="16" cy="19" r="1.8" fill="#d8382c"/></svg>'
};
const home = () => GUEST ? 'welcome.html' : 'vocab.html';
const signedIn = () => !GUEST && !!(ACC && ACC.on() && ACC.me());
const LVN = ['', 'Easy', 'Medium', 'Hard'];
function hudHtml() {
  return '<div class="wr-hud" id="hud">' +
    '<div class="wr-top"><a class="wr-ic" id="closeBtn" href="' + home() + '" aria-label="' + (GUEST ? 'Back to isatprep' : 'Back to Vocabulary') + '">' + ICON.close + '</a>' +
    '<div class="wr-hearts" id="hearts">' + ICON.heart.repeat(3) + '</div>' +
    '<div class="wr-score"><span class="wr-vh">Score</span><b class="mono" id="score">0</b></div>' +
    '<div class="wr-coin"><i></i><span class="wr-vh">Coins</span><b class="mono" id="coins">0</b></div>' +
    '<button class="wr-ic" id="pauseBtn" aria-label="Pause">' + ICON.pause + '</button>' +
    '<button class="wr-ic" id="sndBtn" data-snd type="button"></button></div>' +
    '<div class="wr-prompt" id="prompt"><span class="cap" id="pcap">Find the word</span><b id="ptext"></b>' +
    '<div class="wr-opts" id="opts"><span></span><span></span><span></span></div><span class="wr-pbar"><i id="pbar"></i></span></div>' +
    '<div class="wr-streak" id="streak"></div><div class="wr-tip" id="tip"></div><div class="wr-pw" id="pw"></div></div>' +
    '<div class="wr-pops" id="pops"></div><div class="wr-count" id="count"></div>';
}
let PICK = 1;                                      // the level picked for a free run
let HOW = false;                                   // short screens: the how-to-play lines are open
function startHtml() {
  V.load(); PICK = GUEST ? 1 : V.level();
  const best = V.best('run'), day = MODE === 'day' && V2 && !GUEST, me = signedIn() && V2 && ME;
  const lv = l => { const lock = GUEST && l > 1;
    return '<button role="radio" data-lv="' + l + '" aria-checked="' + (l === PICK) + '"' + (lock ? ' aria-disabled="true" class="is-lock"' : '') + '>' + LVN[l] +
      (lock ? '<small>Log in</small>' : '<small class="mono">' + fmt(V.byLevel(l).length) + '</small>') + '</button>'; };
  const modes = GUEST || V2 ? '<div class="wr-mode" role="radiogroup" aria-label="Kind of run">' +
    '<button role="radio" data-mode="free" aria-checked="' + !day + '">Free run</button>' +
    '<button role="radio" data-mode="day" aria-checked="' + day + '"' + (GUEST ? ' aria-disabled="true" class="is-lock"' : '') + '>Today’s Run' +
    (GUEST ? ICON.lock : '') + '</button></div>' : '';
  const db = me && ME.day, dm = db && db.me;
  const streak = me && ME.streak && !ME.streak.done ? '<p class="wr-sline">' + ICON.flame + 'Get 10 words right in one run and today counts for your streak.</p>' : '';
  return '<div class="wr-sheet" id="startSheet"><div class="wr-sheet-in' + (HOW ? ' is-how' : '') + '">' +
    '<span class="cap">Vocabulary · game</span><h1>Word Run</h1>' + modes +
    (day ? '<p class="wr-how">Everyone gets the same road and the same words today. The words get harder as you go.</p>' +
        '<div class="wr-dayme">' + (dm ? '<b class="mono">#' + dm.pos + '</b> of ' + db.n + ' today · your best <b class="mono">' + fmt(dm.score) + '</b>'
          : db && db.n ? db.n + (db.n === 1 ? ' student has' : ' students have') + ' played today. Your turn.' : 'Nobody has played today yet. Be the first.') + '</div>'
      : '<p class="wr-how">A meaning appears at the top. Three gates, three words. Run through the right one. Harder words score more.</p>' +
        '<div class="wr-lv" role="radiogroup" aria-label="Level">' + [1, 2, 3].map(lv).join('') + '</div>') +
    (GUEST ? '<p class="wr-lvnote" id="lvNote" hidden></p>' : '') + streak +
    '<div class="wr-keys wr-how"><span><kbd>←</kbd><kbd>→</kbd> lanes</span><span><kbd>↑</kbd> jump</span><span><kbd>↓</kbd> slide</span><span class="wr-touch">Swipe to change lanes, jump and slide</span></div>' +
    '<button class="wr-link wr-howb" type="button" id="howBtn" aria-expanded="' + HOW + '">How to play</button>' +      // short screens: the two lines above fold away behind this
    '<button class="wr-go" id="goBtn"' + (canRun() ? '' : ' disabled') + '>' + goLabel(day) + '</button>' +
    '<div class="wr-foot"><span id="wrBest">' + footText(best) + '</span>' +
    '<button class="wr-looksb" id="looksBtn" type="button">' + (me ? '<i class="wr-ci"></i><b class="mono">' + fmt(ME.coins || 0) + '</b>' : '') + 'Looks</button>' +
    '</div></div></div>';
}
// The Run button waits until the runner is on the road (its files load while the start screen is up).
// The Run button also waits for the street.
const canRun = () => RUN.ready && !RUN.busy && WORLD.ready && !WARM.busy;
function goLabel(day) { return canRun() ? ICON.play + (day ? 'Run today’s road' : 'Run') : RUN.ready && !RUN.busy ? 'Getting the street ready…' : 'Getting the runner ready…'; }
function paintGo() { const b = $('goBtn'); if (b) { b.disabled = !canRun(); b.innerHTML = goLabel(MODE === 'day' && V2 && !GUEST); } }
function footText(best) {
  const me = BOARD && BOARD.me; if (me) best = Math.max(best, me.score);      // a new phone still shows this week's run
  return (best ? 'Best <b class="mono">' + fmt(best) + '</b>' : 'No best yet') + (me ? ' · <b class="mono">#' + me.pos + '</b> this week' : '');
}
// The HUD's elements are looked up once, and a number or a class is only written when it has changed: a write on
// every frame made the browser lay the page out again on every frame.
const HUDE = {}, HUDV = { sc: -1, pb: -1, lane: -1, pon: false, mb: -1 };
function render() {
  app.innerHTML = hudHtml() + startHtml();
  app.className = 'wr is-idle';
  for (const id of ['score', 'coins', 'hearts', 'streak', 'prompt', 'ptext', 'pcap', 'opts', 'pbar']) HUDE[id] = $(id);
  HUDE.opt = [...HUDE.opts.children]; HUDE.heart = [...HUDE.hearts.children]; HUDE.mag = null;
  HUDV.sc = HUDV.pb = HUDV.lane = -1; HUDV.pon = false;
  document.querySelectorAll('[data-snd]').forEach(paintSnd); aimSoon();
}
// the start screen again, with what came back from the server
function refreshStart() {
  if (SHOP.open) { paintShop(true); return; }
  if (S.mode !== 'idle') return;
  const sh = $('startSheet'); if (sh) sh.outerHTML = startHtml(); aimSoon();
}
function guestNote(html) { const n = $('lvNote'); if (n) { n.innerHTML = html + ' <a class="wr-link" href="welcome.html?next=word-run.html#join">Log in</a>'; n.hidden = false; } }

/* ------------------------------------------------------------ one sound button: game sounds and the winter music together */
function paintSnd(b) {
  const on = soundOn(); b.innerHTML = (on ? ICON.snd : ICON.mute) + (b.dataset.snd === 'text' ? '<span>Sound ' + (on ? 'on' : 'off') + '</span>' : '');
  b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? 'Sound is on. Turn it off' : 'Sound is off. Turn it on');
}
function setSound(on) {
  set(SKEY, on ? 'on' : 'off');
  try { if (window.IsatXmas && IsatXmas.musicSet) IsatXmas.musicSet(on); } catch (e) { }
  document.querySelectorAll('[data-snd]').forEach(paintSnd);
}

/* ------------------------------------------------------------ looks: what the runner wears, and the shop */
let LOOK = Object.assign({}, FREE_LOOK);
const SHOP = { open: false, tab: 'hood', sel: null, busy: false, msg: '' };
function lookOf(id) { const [k, v] = String(id).split(':'); return (LOOKS[k] || []).find(x => x[0] === v); }
function owns(id) { return id === FREE_LOOK[id.split(':')[0]] || !!(ME && ME.own && ME.own.indexOf(id) >= 0); }
function wornFrom(l) {
  const out = Object.assign({}, FREE_LOOK);
  for (const k of ['hood', 'hat', 'pack']) if (l && l[k] && lookOf(l[k]) && String(l[k]).split(':')[0] === k) out[k] = l[k];
  return out;
}
function setLook(l, save) {
  LOOK = wornFrom(l); if (save) set(LKEY, JSON.stringify(LOOK));
  if (S.mode === 'idle' || S.mode === 'over' || S.mode === 'count') applyLook(LOOK); else RUN.dress = true;      // never repaint the runner in the middle of a run
}
// Dress the runner: l is a look ({ hood, hat, pack } ids). Shows at once; picking a runner with another body first
// loads one more small file, and the Run button waits for it.
function applyLook(l) {
  const hood = lookOf(l.hood) || LOOKS.hood[0], pack = lookOf(l.pack) || LOOKS.pack[0], hat = String(l.hat).split(':')[1];
  let p; try { p = R.setLook({ character: CHAR, hood: hood[3], hat, pack: pack[3], rocket: pack[0] === 'rocket' }); } catch (e) { p = Promise.reject(e); }
  return Promise.resolve(p).then(() => true, () => false);
}
const shopLook = () => Object.assign({}, LOOK, { [SHOP.tab]: SHOP.sel || LOOK[SHOP.tab] });      // what the shop is showing: worn things plus the one being tried on
// Another runner can be picked while one is still loading: the last pick wins. A file that does not come within
// 12 seconds counts as failed (js/wr/runner.js), and the runner that was on screen stays.
let pickNo = 0;
function pickChar(id) {
  if (!RM || !RM.CHARACTERS[id] || id === CHAR || !R.rig) return;
  const no = ++pickNo; CHAR = id; RUN.busy = true; SHOP.msg = ''; paintShop(true);
  applyLook(shopLook()).then(ok => {
    if (no !== pickNo) return;
    RUN.busy = false;
    if (ok) { CHAR_OK = id; set(CKEY, id); warmAll(); SFX.lane(); }
    else {
      CHAR = CHAR_OK; applyLook(shopLook()); SHOP.msg = 'That runner didn’t load. Check your connection and try again.';
      setTimeout(() => { SHOP.msg = ''; paintShop(true); }, 2600);
    }
    paintShop(true); paintGo();
  });
}
// small round pictures of the runners' faces for the shop, cut from the same painted skins the models wear
const FACES = {};
function faceOf(id) {
  if (!FACES[id]) {
    const big = faceOf.cv || (faceOf.cv = document.createElement('canvas')), cv = document.createElement('canvas'); big.width = big.height = 512; cv.width = cv.height = 96;
    RM.paintSkin(big, RM.CHARACTERS[id], { hood: lookOf(LOOK.hood)[3] });
    cv.getContext('2d').drawImage(big, 97, 38, 128, 128, 0, 0, 96, 96);
    FACES[id] = cv.toDataURL('image/png');
  }
  return FACES[id];
}
function coinsLeft() { return ME ? ME.coins || 0 : 0; }
// The Looks sheet. On top: the row of runners, free for everyone. Under it: the hoodies, hats and bags bought with
// coins (only with an account; guests see the way to log in).
function shopHtml() {
  const tab = SHOP.tab, sel = SHOP.sel || LOOK[tab], buy = !GUEST && !!ME;
  const item = it => { const id = tab + ':' + it[0], worn = LOOK[tab] === id, own = owns(id);
    return '<button type="button" class="wr-item" data-item="' + id + '" aria-pressed="' + (id === sel) + '">' +
      (tab === 'hat' ? '<span class="wr-hico">' + HAT_ICON[it[0]] + '</span>' : '<span class="wr-sw' + (it[0] === 'rocket' ? ' rocket' : '') + '" style="background:' + it[3] + '"></span>') +
      '<b>' + esc(it[1]) + '</b><small>' + (worn ? 'Wearing' : own ? 'Yours' : '<i class="wr-ci"></i>' + fmt(it[2])) + '</small></button>'; };
  const chars = R.rig && RM ? '<div class="wr-chars" role="radiogroup" aria-label="Runner">' + Object.keys(RM.CHARACTERS).map(id =>
    '<button type="button" role="radio" data-char="' + id + '" aria-checked="' + (id === CHAR) + '"' + (RUN.busy && id === CHAR ? ' class="is-wait"' : '') + '>' +
    '<img src="' + faceOf(id) + '" alt="" width="28" height="28"><b>' + esc(RM.CHARACTERS[id].name) + '</b></button>').join('') + '</div>' : '';
  return '<div class="wr-sheet wr-shop" id="shopSheet"><div class="wr-sheet-in">' +
    '<div class="wr-shead"><h2>Looks</h2>' + (buy ? '<span class="wr-wallet" aria-label="Coins"><i class="wr-ci"></i><b class="mono">' + fmt(coinsLeft()) + '</b></span>' : '') + '</div>' + chars +
    (buy ? '<div class="wr-tabs" role="tablist">' + [['hood', 'Hoodie'], ['hat', 'Hat'], ['pack', 'Bag']].map(([k, n]) =>
        '<button role="tab" type="button" data-tab="' + k + '" aria-selected="' + (k === tab) + '">' + n + '</button>').join('') + '</div>' +
      '<div class="wr-items t-' + tab + '">' + LOOKS[tab].map(item).join('') + '</div>' +
      '<div class="wr-sact">' + shopAct(sel) + '</div>'
      : (SHOP.msg ? '<p class="wr-smsg" role="status">' + esc(SHOP.msg) + '</p>' : '') +
        (GUEST ? '<p class="wr-snote">Hoodies, hats and bags are bought with the coins you pick up. <a class="wr-link" href="welcome.html?next=word-run.html#join">Log in</a> to keep your coins.</p>' : '')) +
    '<button class="wr-link" type="button" id="shopDone">Done</button></div></div>';
}
function shopAct(sel) {
  const it = lookOf(sel), own = owns(sel);
  if (SHOP.msg) return '<p class="wr-smsg" role="status">' + esc(SHOP.msg) + '</p>';
  if (LOOK[SHOP.tab] === sel) return '<button class="wr-go is-done" type="button" disabled>Wearing it</button>';
  if (own) return '<button class="wr-go" type="button" id="wearBtn">Wear it</button>';
  const need = it[2] - coinsLeft();
  return need > 0 ? '<button class="wr-go is-done" type="button" disabled>' + fmt(need) + ' more coins needed</button>'
    : '<button class="wr-go" type="button" id="buyBtn">Buy for <i class="wr-ci"></i>' + fmt(it[2]) + '</button>';
}
function openShop() {
  if (!RUN.ready) return;
  SHOP.open = true; SHOP.tab = SHOP.tab || 'hood'; SHOP.sel = LOOK[SHOP.tab]; SHOP.msg = '';
  let html; try { html = shopHtml(); } catch (e) { SHOP.open = false; SHOP.sel = null; return; }      // never hide the start screen for a sheet that cannot be drawn
  const sh = $('startSheet'); if (sh) sh.hidden = true;
  const old = $('shopSheet'); if (old) old.remove();
  app.insertAdjacentHTML('beforeend', html); app.classList.add('is-shop'); rowAt(null); aimSoon();
}
// On a phone the hoodies, hats or bags are one row that scrolls sideways: the row keeps its place when the sheet is
// drawn again (left), and opens with the picked one in the middle (left null). The picked one is always in sight.
function rowAt(left) {
  const row = document.querySelector('#shopSheet .wr-items'); if (!row || row.scrollWidth <= row.clientWidth + 1) return;
  if (left != null) row.scrollLeft = left;
  const p = row.querySelector('[aria-pressed="true"]'); if (!p) return;
  const a = row.getBoundingClientRect(), b = p.getBoundingClientRect();
  if (left == null) row.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  else if (b.left < a.left + 14) row.scrollLeft -= a.left + 14 - b.left;
  else if (b.right > a.right - 14) row.scrollLeft += b.right - a.right + 14;
}
// draw the sheet again and show what is picked on the runner (keep: only the sheet, the runner is already dressed)
// (keyboard focus stays on the same button, or on the thing picked if that button is gone)
function paintShop(keep) {
  const el = $('shopSheet');
  if (el) {
    const a = document.activeElement, k = a && a !== el && el.contains(a) ? ['data-char', 'data-item', 'data-tab', 'id'].find(n => a.hasAttribute(n)) : null, v = k && a.getAttribute(k);
    const row = el.querySelector('.wr-items'), left = row && row.classList.contains('t-' + SHOP.tab) ? row.scrollLeft : null;
    el.outerHTML = shopHtml(); rowAt(left);
    if (k) {
      const sh = $('shopSheet'), same = sh && sh.querySelector('[' + k + '="' + v + '"]:not([disabled])');
      const to = same || (sh && (sh.querySelector('[data-item="' + SHOP.sel + '"]') || sh.querySelector('[data-char="' + CHAR + '"]') || $('shopDone')));
      if (to) to.focus({ preventScroll: true });
    }
  }
  if (!keep) applyLook(shopLook()); aimSoon();
}
function closeShop() {
  SHOP.open = false; SHOP.sel = null; applyLook(LOOK);
  const el = $('shopSheet'); if (el) el.remove(); app.classList.remove('is-shop');
  const sh = $('startSheet'); if (sh) { sh.outerHTML = startHtml(); } aimSoon();
}
function shopCall(fn, id) {
  if (SHOP.busy) return; SHOP.busy = true;
  rpc(fn, { p_item: id }).then(m => {
    SHOP.busy = false; ME = Object.assign(ME || {}, m); setLook(m.look, true);
    if (fn === 'wr_buy') { SFX.buy(); burst(S.x, 1.4, S.z - 0.5, 70, ['#e7c15a', '#ffffff', '#0f5c3e', '#2fb37a']); }
    SHOP.sel = id; paintShop();
  }, e => {
    SHOP.busy = false; const m = (e && e.message) || '';
    SHOP.msg = /not_enough/.test(m) ? 'Not enough coins yet.' : 'That didn’t go through. Check your connection and try again.'; paintShop();
    setTimeout(() => { SHOP.msg = ''; paintShop(); }, 2600);
  });
}
// Signed in: coins, looks, today's board and the streak. A failure means wordrun2.sql isn't run yet.
function loadMe() {
  if (!signedIn()) return Promise.resolve(null);
  return rpc('wr_me').then(m => { ME = m; V2 = true; setLook(m.look, true); return m; }, () => { V2 = false; ME = null; return null; });
}

/* ------------------------------------------------------------ power-ups on screen */
function paintPw() {
  const el = $('pw'); HUDE.mag = null; HUDV.mb = -1; if (!el) return;
  el.innerHTML = (S.mag > 0 ? '<span class="wr-pwc mag">' + ICON.magnet + 'Magnet<i><b id="magBar"></b></i></span>' : '') +
    (S.shield ? '<span class="wr-pwc sh">' + ICON.shield + 'Shield</span>' : '') +
    (S.think ? '<span class="wr-pwc th' + (S.thinkOn ? ' on' : '') + '">' + ICON.think + (S.thinkOn ? 'Think time' : 'Think time next gate') + '</span>' : '');
  HUDE.mag = $('magBar');
}
function streakOpen() { return signedIn() && V2 && !!(ME && ME.streak) && !ME.streak.done && !S.counted; }
const $ = id => document.getElementById(id);
function hud() {
  HUDV.sc = Math.floor(S.score); HUDE.score.textContent = fmt(HUDV.sc); HUDE.coins.textContent = S.coins;
  for (let k = 0; k < 3; k++) HUDE.heart[k].classList.toggle('off', k >= S.hearts);
  const st = HUDE.streak; st.textContent = S.streak >= 2 ? 'Streak ×' + S.streak : ''; st.classList.toggle('on', S.streak >= 2);
}
function pop(text, cls) {
  const p = document.createElement('span'); p.className = 'wr-pop ' + (cls || ''); p.textContent = text; $('pops').appendChild(p);
  setTimeout(() => p.remove(), 1100);
}
function pause(on) {
  if (on && S.mode === 'run') {
    S.mode = 'paused'; app.classList.add('is-paused');
    const ov = document.createElement('div'); ov.className = 'wr-pause'; ov.id = 'pauseOv';
    ov.innerHTML = '<div><h2>Paused</h2><button class="wr-go" id="resumeBtn">' + ICON.play + 'Resume</button>' +
      '<button class="wr-snd" type="button" data-snd="text"></button><a class="wr-link" href="' + home() + '">Quit</a></div>';
    app.appendChild(ov); ov.querySelectorAll('[data-snd]').forEach(paintSnd);
    if (RUN.late && calm()) useRunner(RUN.late);      // the real runner came in during the run: it takes over here
  } else if (!on && S.mode === 'paused') { S.mode = 'run'; app.classList.remove('is-paused'); const ov = $('pauseOv'); if (ov) ov.remove(); }
}
function start() {
  if (!canRun()) return;
  if (SHOP.open) closeShop();
  S.daily = MODE === 'day' && V2 && signedIn(); S.lv = S.daily ? 0 : PICK;
  roadR = S.daily ? mulberry(hashStr('road:' + todayKey())) : Math.random;
  wordR = S.daily ? mulberry(hashStr('words:' + todayKey())) : Math.random;
  resetWorld(); V.load(); if (S.shot && /^blob:/.test(S.shot.src)) URL.revokeObjectURL(S.shot.src); S.shot = null; snapWant = 0;
  // the picture for the share card (a guest who logs in on the end card can share too): taken while the countdown
  // is on, about a second after the tap (between "3" and "2"), once the browser has a free moment
  const run = ++shotRun, snap = () => { if (S.mode === 'count' && run === shotRun) snapWant = 1; };
  setTimeout(() => { if (window.requestIdleCallback) requestIdleCallback(snap, { timeout: 300 }); else snap(); }, 900);
  app.className = 'wr is-count'; const sh = $('startSheet'); if (sh) sh.remove();
  const end = $('endSheet'); if (end) end.remove();
  hud(); paintPw(); S.mode = 'count';
  let n = 3, away = false; const c = $('count');
  const step = () => {
    if (S.mode !== 'count') return;
    // the tab is hidden: the countdown waits for the player to come back, then counts again from 3
    if (document.hidden) { away = true; c.innerHTML = ''; setTimeout(step, 300); return; }
    if (away) { away = false; n = 3; }
    if (n === 0) { c.innerHTML = '<span class="go">Go!</span>'; SFX.go(); S.mode = 'run'; app.className = 'wr is-run'; setTimeout(() => { c.innerHTML = ''; }, 600); return; }
    c.innerHTML = '<span>' + n + '</span>'; SFX.count(); n--; setTimeout(step, 620);
  };
  step();
}
function finish() {
  if (S.mode === 'over') return;
  S.mode = 'over'; V.save(); SFX.end();
  const r = { score: Math.floor(S.score), right: S.right, dist: Math.floor(-S.z), coins: S.coins, streak: S.bestStreak, lv: S.lv, daily: S.daily, wpts: S.wpts, bonus: S.bonus };
  S.mag = 0; S.shield = false; S.think = false; paintPw();
  r.nb = V.setBest('run', r.score) && r.score > 0;
  r.missed = Object.keys(S.missed).map(i => WORDS[+i]).filter(Boolean);
  LAST = r; app.className = 'wr is-over';
  if (r.dist > 150) keepQ();
  if (WORLD.late) useWorld(WORLD.late);              // the street's models came in during the run: they take over now
  if (RUN.late) useRunner(RUN.late);                 // so did the runner's
  else if (RUN.dress) applyLook(LOOK);               // so did the saved look
  RUN.dress = false;
  if (GUEST) keepGuest(r);
  endCard(r);
}
// The end card: a green score band, then a score list that adds up to the score with the game's own rules
// (words, coins, metres, streak bonus), then the board, the streak goal and the words to review.
// Signed in: the run goes on this week's board (sent: it already went, after logging in on this page).
// Guests: where it would land, and the way to log in.
const CUP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h10v5a5 5 0 0 1-10 0z" fill="#f3c34d"/><path d="M7 5H4v1.5A3.5 3.5 0 0 0 7.5 10M17 5h3v1.5A3.5 3.5 0 0 1 16.5 10" fill="none" stroke="#f3c34d" stroke-width="1.6"/><path d="M10.5 13h3l.5 4h-4z" fill="#f3c34d"/><rect x="7.5" y="17" width="9" height="3" rx="1" fill="#f3c34d"/></svg>';
const RICON = {
  word: '<svg viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>',
  run: '<svg viewBox="0 0 24 24"><path d="M3 16l1-8 5 2 3 3 6 1a3 3 0 0 1 3 3v1H3z"/><path d="M3 19h18"/></svg>'
};
function plural(n, one, many) { return fmt(n) + ' ' + (n === 1 ? one : many || one + 's'); }
function endCard(r, sent) {
  const old = $('endSheet'); if (old) old.remove();
  const board = signedIn(), miss = board || GUEST ? r.missed.slice(0, 3) : r.missed, best = V.best('run');
  const wp = r.wpts || 0, bn = r.bonus || 0, cp = r.coins * 10, dp = Math.max(0, r.score - wp - bn - cp);
  const row = (cls, ic, name, how, pts) => '<li class="' + cls + '"><i>' + ic + '</i><p>' + name + '<span>' + how + '</span></p><b class="wr-num">+' + fmt(pts) + '</b></li>';
  const el = document.createElement('div'); el.className = 'wr-sheet wr-end'; el.id = 'endSheet';
  // wr-endb scrolls on a short screen; wr-endf (Run again, Share) always stays in sight under it
  el.innerHTML = '<div class="wr-sheet-in"><div class="wr-endb">' +
    '<div class="wr-band"><i class="wr-cup">' + CUP + '</i><span>' + (r.daily ? 'Today’s Run' : LVN[r.lv] + ' words') + ' · run over</span>' +
      '<div class="wr-big wr-num" aria-label="Score ' + r.score + '">' + fmt(r.score) + '</div>' +
      (r.nb ? '<em class="wr-nb">New best!</em>' : '<em class="wr-pb">Best <b class="wr-num">' + fmt(best) + '</b> · ' + fmt(best - r.score + 1) + ' to beat it</em>') + '</div>' +
    '<ul class="wr-rcpt" aria-label="How your score adds up">' +
      row('w', RICON.word, plural(r.right, 'right word'), r.daily ? 'Easy 100, Medium 150, Hard 200 each' : LVN[r.lv] + ' words: ' + PTS[r.lv] + ' each', wp) +
      row('c', '<i class="wr-ci"></i>', plural(r.coins, 'coin'), '10 points each', cp) +
      row('d', RICON.run, fmt(r.dist) + ' m run', 'Half a point per metre', dp) +
      row('s' + (bn ? '' : ' zero'), ICON.flame, 'Streak bonus', bn ? 'Best streak: ' + r.streak + ' right in a row' : '3 right in a row doubles word points', bn) +
      '<li class="tot"><p>Total</p><b class="wr-num">' + fmt(r.score) + '</b></li></ul>' +
    (board ? '<div class="wr-week" id="wrWeek"><p class="wr-wait">Putting your run on the board…</p></div><div class="wr-after" id="wrAfter" hidden></div>' : '') +
    (GUEST ? '<div class="wr-gbox"><p class="wr-guest" id="wrGuest">Log in to keep your score and join this week’s board.</p>' +
      (ACC && ACC.google ? '<button class="wr-gb dark" type="button" data-acct="google"><span class="g-ico" aria-hidden="true"></span>Continue with Google</button>' : '') +
      '<button class="wr-gb light" type="button" data-acct="login"><span class="tg-ico" aria-hidden="true"></span>Log in with Telegram</button></div>' : '') +
    (miss.length ? '<div class="wr-miss"><b class="wr-mh">Words to review</b>' + miss.map(w => '<p><b>' + esc(w.w) + '</b>' + esc(short(w.m)) + '</p>').join('') +
      (r.missed.length > miss.length ? '<p class="wr-more">and ' + (r.missed.length - miss.length) + ' more</p>' : '') + '</div>' : '') + '</div><div class="wr-endf">' +
    (GUEST ? '<button class="wr-link wr-again" type="button" id="againBtn">Run again as a guest</button>'
      : '<div class="wr-btns"><button class="wr-go" id="againBtn">' + ICON.play + 'Run again</button>' +
        (board ? '<button class="wr-share" type="button" id="shareBtn" aria-label="Share">' + ICON.share + '</button>' : '') + '</div>' +
        '<a class="wr-link" href="vocab.html">Back to Vocabulary</a>') + '</div></div>';
  app.appendChild(el);
  if (board) {
    const prev = r.daily ? (ME && ME.day && ME.day.me ? ME.day.me.pos : 0) : BOARD && BOARD.me ? BOARD.me.pos : 0;
    (sent ? Promise.resolve(BOARD) : sendRun(r)).then(b => { paintWeek(r, r.daily ? b && b.day : b, prev, b); paintAfter(r, b); },
      () => { const w = $('wrWeek'); if (w) w.remove(); });
  }
  if (GUEST && r.score > 0) rpc('wr_place', { p_score: r.score }).then(p => {
    const g = $('wrGuest'); if (g && p && p.pos) g.innerHTML = 'That would be <b>#' + p.pos + ' this week</b>. Log in to keep your score and join the board.';
  }, () => { });
}
// two tiles: the place on the board, and the coins to spend on looks (a button to the shop)
function paintWeek(r, b, prev, all) {
  const w = $('wrWeek'); if (!w) return;
  const me = b && b.me; if (!me) { w.remove(); return; }
  const first = n => esc(String(n).split(' ')[0]);
  const when = r.daily ? 'today' : 'this week';
  let note = r.score < me.score ? 'Your best ' + when + ' is ' + fmt(me.score) + '. ' : '';
  note += b.above ? fmt(b.above.score - me.score + 1) + ' more to pass ' + (b.above.name ? first(b.above.name) : 'the next student') + '. ' : 'You’re first ' + when + '. ';
  const up = prev && me.pos < prev ? '<em>up ' + (prev - me.pos) + '</em>' : '';
  const coins = V2 && all && all.coins != null ? '<button class="wr-tile coin" type="button" id="toLooks"><b class="wr-num"><i class="wr-ci"></i>' + fmt(all.coins) + '</b>coins to spend on looks</button>' : '';
  w.innerHTML = '<div class="wr-tiles"><div class="wr-tile' + (me.pos === 1 ? ' is-first' : '') + '"><b class="wr-num">#' + me.pos + up + '</b>' + (r.daily ? 'today' : 'this week') + ' · of ' + fmt(b.n) + '</div>' + coins + '</div>' +
    '<small>' + note + (r.daily ? 'A new road tomorrow.' : 'The board starts over on Monday.') + '</small>';
}
// under the board: today's streak goal (10 right words in one run)
function paintAfter(r, b) {
  const el = $('wrAfter'); if (!el || !V2 || !b || b.coins == null) return;
  const st = b.streak || {};
  if (r.right >= 10 && st.done) el.innerHTML = '<p class="wr-chip fire">' + ICON.flame + 'Today counts for your streak' + (st.streak ? ' · ' + plural(st.streak, 'day') : '') + '</p>';
  else if (!st.done) {
    const n = Math.min(10, r.right);
    el.innerHTML = '<div class="wr-goal"><div><b>' + ICON.flame + 'Today’s streak</b><span>' + n + ' of 10 words</span></div>' +
      '<i role="progressbar" aria-valuemin="0" aria-valuemax="10" aria-valuenow="' + n + '" aria-label="Right words toward today’s streak"><s style="width:' + n * 10 + '%"></s></i>' +
      '<small>Get 10 words right in one run and today counts.</small></div>';
  } else return;
  el.hidden = false;
}
// back to the start screen (from the end card), to open the shop
function toStart(shop) {
  roadR = wordR = Math.random; S.daily = false; S.mode = 'idle'; S.lv = GUEST ? 1 : V.level() || 1;   // Today's Run used level 0 (all levels)
  resetWorld(); render(); if (shop) openShop();
}

/* ------------------------------------------------------------ this week's board */
function rpc(fn, args) { return ACC && ACC.rpc ? ACC.rpc(fn, args || {}) : Promise.reject(new Error('offline')); }
function sendRun(r) {
  const a = { p_score: r.score, p_right: r.right, p_dist: r.dist, p_coins: r.coins, p_streak: r.streak, p_lv: r.lv };
  if (V2) a.p_daily = !!r.daily;
  return rpc('wr_submit', a).then(b => {
    BOARD = b;
    if (ME && b && b.coins != null) { ME.coins = b.coins; if (b.day) ME.day = b.day; if (b.streak) ME.streak = b.streak; }
    return b;
  });
}
function loadBoard() {
  if (!signedIn()) return Promise.resolve(null);
  return rpc('wr_board').then(b => { BOARD = b; const f = $('wrBest'); if (f) f.innerHTML = footText(V.best('run')); return b; }, () => null);
}
// Monday 00:00 Tashkent: when the board starts over (the same week as the Battle league)
function weekEnd() {
  const t = new Date(Date.now() + 5 * 3600e3), day = (t.getUTCDay() + 6) % 7;
  return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() - day + 7) - 5 * 3600e3;
}
function guestBest() { try { const g = JSON.parse(get(GKEY) || 'null'); return g && g.until > Date.now() ? g : null; } catch (e) { return null; } }
function keepGuest(r) {
  const g = guestBest(); if (r.score <= 0 || (g && g.score >= r.score)) return;
  set(GKEY, JSON.stringify({ score: r.score, right: r.right, dist: r.dist, coins: r.coins, streak: r.streak, lv: r.lv, until: weekEnd() }));
}
// Just logged in: the guest's best run of this week goes on the board, once.
function sendGuest() {
  const g = guestBest(); if (!g) { del(GKEY); return Promise.resolve(null); }
  return sendRun(g).then(b => { del(GKEY); return b; }, e => { if (/bad_run|too_soon|too_many/.test((e && e.message) || '')) del(GKEY); return null; });
}
// Logged in with Telegram on this page: the levels open, and the end card shows the board.
function afterLogin() {
  const c = $('closeBtn'); if (c) { c.href = home(); c.setAttribute('aria-label', 'Back to Vocabulary'); }
  if (S.mode === 'idle') { const sh = $('startSheet'); if (sh) sh.outerHTML = startHtml(); aimSoon(); }
  else if (S.mode === 'over' && LAST) endCard(LAST, true);
}
function shareRun() {
  const r = LAST; if (!r || !window.IsatShareCard) return;
  const bd = r.daily ? BOARD && BOARD.day : BOARD, me = bd && bd.me, top = !!(me && me.score === r.score);
  const d = { kind: 'run', score: r.score, right: r.right, streak: r.streak, lv: r.lv, daily: !!r.daily, pos: top ? me.pos : 0, n: top ? bd.n : 0, shot: S.shot, box: S.shotBox };
  const url = location.href.replace(/[?#].*$/, '');
  IsatShareCard.open(d, r.daily
    ? 'I scored ' + fmt(r.score) + ' on today’s Word Run' + (d.pos ? ' (#' + d.pos + ' of ' + d.n + ')' : '') + '. Same road for everyone today. Can you beat it? ' + url
    : 'I scored ' + fmt(r.score) + ' in Word Run' + (d.pos ? ' (#' + d.pos + ' of ' + d.n + ' this week)' : '') + '. Can you beat it? ' + url);
}

/* ------------------------------------------------------------ the last chance: one word, 6 seconds, once per run */
let CH = null;
function lastChance() {
  if (S.mode !== 'run') return;
  if (S.chance) { die(); return; }
  S.chance = true; S.mode = 'chance';
  // a word missed earlier in this run comes back (not the one just missed: its answer is still on screen)
  const ids = Object.keys(S.missed).map(Number).filter(i => i !== S.lastMissed && WORDS[i]);
  let target = ids.length ? WORDS[ids[Math.floor(Math.random() * ids.length)]] : null;
  if (!target) { if (!deck.length) buildDeck(); target = deck.shift(); }
  const c = choices(target), now = performance.now();
  CH = { target, answer: c.answer, left: 6000, last: now, at: now, done: false };
  const ov = document.createElement('div'); ov.className = 'wr-chance'; ov.id = 'chanceOv';
  ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'ccH');
  ov.innerHTML = '<div class="wr-cc"><div class="wr-cc-hearts" aria-hidden="true">' + ICON.heart.repeat(3) + '</div><h2 id="ccH">Last chance</h2>' +
    '<p>Get this word right and keep running with one heart.</p>' +
    '<div class="wr-cc-q"><span class="cap">Find the word</span><b>' + esc(short(target.m)) + '</b></div>' +
    '<div class="wr-cc-w">' + c.words.map((w, k) => '<button type="button" data-ch="' + k + '"><kbd>' + (k + 1) + '</kbd>' + esc(w.w) + '</button>').join('') + '</div>' +
    '<span class="wr-cc-t" aria-hidden="true"><i id="ccBar"></i></span><small>Once per run · 6 seconds to choose</small>' +
    '<button class="wr-link" type="button" id="ccEnd">End the run</button></div>';
  app.appendChild(ov); app.classList.add('is-chance');
  CH.iv = setInterval(tickChance, 50);
}
function tickChance() {
  if (!CH || CH.done) return;
  const now = performance.now(); if (!document.hidden) CH.left -= Math.min(now - CH.last, 200); CH.last = now;   // a hidden tab stops the clock
  const b = $('ccBar'); if (b) b.style.transform = 'scaleX(' + Math.max(0, CH.left / 6000).toFixed(3) + ')';
  if (CH.left <= 0) endChance(-1);
}
// k: the word picked; -1 time ran out; -2 "End the run"
function endChance(k) {
  if (!CH || CH.done) return;
  CH.done = true; clearInterval(CH.iv);
  const ok = k === CH.answer, t = CH.target;
  if (k >= 0) V.record(t.i, ok);
  if (ok) S.again = S.again.filter(a => a.i !== t.i);
  if (!ok && k !== -2) S.missed[t.i] = 1;
  if (k !== -2) document.querySelectorAll('#chanceOv [data-ch]').forEach((b, i) => { b.disabled = true; if (i === CH.answer) b.classList.add('ok'); else if (i === k) b.classList.add('no'); });
  if (ok) SFX.right(); else if (k !== -2) SFX.wrong();
  setTimeout(() => {
    const ov = $('chanceOv'); if (ov) ov.remove(); app.classList.remove('is-chance'); CH = null;
    S.mode = 'run';
    if (ok) { S.hearts = 1; S.inv = 2; hud(); SFX.heart(); pop('Saved! Keep going', 'heart'); } else die();
  }, k === -2 ? 0 : ok ? 500 : 1200);
}
app.addEventListener('click', e => {
  const t = e.target, b = t.closest('[data-lv]');
  if (b && b.classList.contains('is-lock')) { const n = $('lvNote'); if (n) n.hidden = false; return; }
  if (b) { PICK = +b.dataset.lv; if (!GUEST) V.setLevel(PICK); app.querySelectorAll('[data-lv]').forEach(x => x.setAttribute('aria-checked', x === b)); return; }
  const md = t.closest('[data-mode]');
  if (md) {
    if (md.classList.contains('is-lock')) { guestNote('Today’s Run opens after you log in: the same road and words for everyone, with its own board.'); return; }
    MODE = md.dataset.mode; set(MKEY, MODE); refreshStart(); return;
  }
  const hb = t.closest('#howBtn');
  if (hb) { HOW = !HOW; hb.setAttribute('aria-expanded', String(HOW)); hb.parentNode.classList.toggle('is-how', HOW); aimSoon(); return; }
  if (t.closest('#looksBtn')) { openShop(); return; }
  const cb = t.closest('[data-char]'); if (cb) { pickChar(cb.dataset.char); return; }
  if (t.closest('#toLooks')) { toStart(true); return; }
  const tb = t.closest('[data-tab]'); if (tb) { SHOP.tab = tb.dataset.tab; SHOP.sel = LOOK[SHOP.tab]; SHOP.msg = ''; paintShop(); return; }
  const it = t.closest('[data-item]'); if (it) { SHOP.sel = it.dataset.item; SHOP.msg = ''; paintShop(); return; }
  if (t.closest('#buyBtn')) { shopCall('wr_buy', SHOP.sel); return; }
  if (t.closest('#wearBtn')) { shopCall('wr_wear', SHOP.sel); return; }
  if (t.closest('#shopDone')) { closeShop(); return; }
  const sd = t.closest('[data-snd]'); if (sd) { setSound(!soundOn()); return; }
  const ch = t.closest('[data-ch]');
  if (ch || t.closest('#ccEnd')) { if (CH && performance.now() - CH.at > 450) endChance(ch ? +ch.dataset.ch : -2); return; }
  if (t.closest('#shareBtn')) { shareRun(); return; }
  if (t.closest('#goBtn') || t.closest('#againBtn')) { start(); return; }
  if (t.closest('#pauseBtn')) { pause(true); return; }
  if (t.closest('#resumeBtn')) { pause(false); return; }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });

/* ------------------------------------------------------------ the loop */
// The phone's start-screen camera. It stands low, so the houses and trees of the little square are behind the runner
// (not the road), and it is aimed so that the runner stands between the top buttons and the card or sheet that is
// open: rr is its distance, h its height, ly the height it looks at. aimIdle() works these out from where the top
// edge of the card is on the screen (sheetTop, a part of the screen's height). With the Looks sheet open (whole) the
// whole runner is shown, hat and bag included, small if need be, so a try-on can always be seen. On the start screen
// the whole runner is shown when there is room for it, and from the waist up when there is not.
const IDLE = { rr: 5.4, h: 0.8, ly: 0.3, free: 0 };
// how high the top of the runner is with a hat on (metres)
function topOf(hat) { return (R.height || 1.9) + (hat === 'hat:santa' ? 0.4 : hat && hat !== 'hat:none' ? 0.2 : 0.05); }
function aimIdle(sheetTop, whole) {
  const T = Math.tan(26 * Math.PI / 180), h = IDLE.h, top = 0.115, H = topOf(SHOP.open ? shopLook().hat : LOOK.hat);
  const sf = Math.max(top + 0.12, Math.min(sheetTop - 0.03, 0.66));          // where the lowest part shown stands
  const B = whole || (sf - top) * window.innerHeight >= 160 ? 0 : H * 0.48;      // feet, or the waist (less than 160 px of room)
  const tf = (0.5 - sf) * 2 * T, th = (0.5 - top) * 2 * T;
  let lo = 2.5, hi = 30;
  for (let i = 0; i < 26; i++) { const D = (lo + hi) / 2, p = Math.atan2(B - h, D) - Math.atan(tf); if (Math.tan(Math.atan2(H - h, D) - p) > th) lo = D; else hi = D; }
  const D = (lo + hi) / 2; IDLE.rr = D; IDLE.ly = h + D * Math.tan(Math.atan2(B - h, D) - Math.atan(tf));
}
// A phone held sideways (the media query in css/word-run.css) has the card to the right of the runner: IDLE.free is
// how many pixels are left of the card, and the start-screen camera stands the runner in the middle of them.
const BESIDE = window.matchMedia ? window.matchMedia('(orientation: landscape) and (max-height: 500px)') : { matches: false };
function aimSoon() {
  requestAnimationFrame(() => {
    const el = $('shopSheet') || $('startSheet'); if (!el || el.hidden || !el.offsetHeight) return;
    aimIdle(1 - el.offsetHeight / window.innerHeight, el.id === 'shopSheet');
    const card = el.querySelector('.wr-sheet-in');
    IDLE.free = BESIDE.matches && card ? Math.max(60, card.getBoundingClientRect().left) : 0;
  });
}
const CAMP = { a: 0.8, b: 0.6, k: 11 };      // the phone's run camera: how much it follows the runner's lane, where it looks, how quickly it follows
const camPos = new THREE.Vector3(0, 3.4, 7), camLook = new THREE.Vector3(0, 1, -8), look = new THREE.Vector3();
const chase = new THREE.Vector3(0, 3, 5.4), orbit = new THREE.Vector3(), orbitLook = new THREE.Vector3(), lookNow = new THREE.Vector3();
function judge(row) {
  const ud = row.userData, lane = clamp(Math.round(S.x / LANE) + 1, 0, 2), ok = lane === ud.answer, g = ud.gates[lane], right = ud.gates[ud.answer];
  ud.done = true; ud.sink = 0;
  if (S.thinkOn === ud.id) { S.think = false; S.thinkOn = 0; paintPw(); }
  V.record(ud.target.i, ok);
  if (ok) {
    S.right++; S.streak++; S.bestStreak = Math.max(S.bestStreak, S.streak);
    const base = PTS[ud.target.l || S.lv], pts = base * Math.min(5, 1 + Math.floor(S.streak / 3)); S.score += pts;
    S.wpts += base; S.bonus += pts - base;          // kept apart for the end card's score list
    g.t = 0; g.kind = 'right'; SFX.right(); pop('+' + pts, 'good');
    if (ud.again) setTimeout(() => pop('Got it this time', 'chip'), 420);
    else if (S.right === 10 && streakOpen()) { S.counted = true; setTimeout(() => pop('10 words: today counts for your streak', 'chip'), 420); }
    burst(g.pivot.position.x, 2.6, S.z - 1.5, Q.lv >= 2 ? 40 : 80, RIGHT_COLS);      // a slow device gets half the confetti
  } else {
    S.wrong++; S.streak = 0; S.hearts--; S.missed[ud.target.i] = 1; S.lastMissed = ud.target.i; S.shake = 1;
    S.again = S.again.filter(a => a.i !== ud.target.i); S.again.push({ i: ud.target.i, due: rowId + 1 });
    g.t = 0; g.kind = 'wrong'; right.t = 0; right.kind = 'show'; SFX.wrong(); pop(ud.target.w + ' was the word', 'bad');
    try { if (navigator.vibrate) navigator.vibrate(80); } catch (e) { }
  }
  hud();
  if (S.hearts <= 0) lastChance();
}
const RIGHT_COLS = ['#0f5c3e', '#2fb37a', '#e7c15a', '#ffffff', '#2f6fb5'];
const TIPKEY = 'isatprep:run:tips', TOUCH = window.matchMedia && matchMedia('(hover: none)').matches;
const TIPS = { low: TOUCH ? 'Swipe up to jump' : 'Press ↑ to jump', bar: TOUCH ? 'Swipe down to slide' : 'Press ↓ to slide', tall: TOUCH ? 'Swipe left or right to dodge' : 'Press ← or → to dodge' };
let tipsSeen = {}; try { tipsSeen = JSON.parse(get(TIPKEY) || '{}'); } catch (e) { }
function showTip(kind) {
  tipsSeen[kind] = 1; set(TIPKEY, JSON.stringify(tipsSeen)); S.slowT = 0.9;      // a moment of slow motion the first time
  const t = $('tip'); if (!t) return; t.textContent = TIPS[kind]; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
  clearTimeout(showTip.h); showTip.h = setTimeout(() => t.classList.remove('on'), 2400);
}
function die() {
  if (S.mode !== 'run') return;
  S.mode = 'dying'; S.dieT = 0; S.shake = 1.4; R.trip = 0;
}
// A hit obstacle is knocked off the road and tumbles away. A tram or a goods box is too heavy for that: it is
// shoved on a little, rocks and is gone in a puff.
function knock(o) {
  const u = o.userData; u.k = 0;
  if (u.heavy) { u.v.set(0, 0, -(S.speed + 8)); u.w.set(0, 0, Math.random() < 0.5 ? -1 : 1); return; }
  u.v.set((o.position.x - S.x) * 2 + (Math.random() - 0.5) * 3, 5 + Math.random() * 2, -(S.speed + 7));
  u.w.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 8);
}
function crash(o) {
  knock(o);
  if (S.inv > 0) return;
  if (S.shield) {
    S.shield = false; S.inv = 0.8; S.shake = 0.5; SFX.shield(); pop('The shield took it', 'chip'); paintPw();
    puff(S.x, 1, S.z - 0.4, 14, P_SHIELD);
    return;
  }
  puff(o.position.x, 0.4, S.z - 0.9, 12, P_HIT);
  S.hearts--; S.inv = 1.6; S.shake = 1.2; R.trip = 1; S.speed = Math.max(START_SPEED * 0.8, S.speed * 0.7);
  SFX.crash(); pop('Ouch!', 'bad'); try { if (navigator.vibrate) navigator.vibrate([60, 40, 60]); } catch (e) { }
  S.lastMissed = -1; hud();
  if (S.hearts <= 0) lastChance();
}
function collide() {
  const sliding = S.slide > 0 && S.y < 0.05;
  for (let i = 0; i < OBS.length; i++) {
    const o = OBS[i], u = o.userData; if (!u.on || u.k >= 0) continue;
    if (o.position.z > S.z + 14 + u.hb) { u.on = false; o.visible = false; continue; }
    if (!tipsSeen[u.kind] && o.position.z < S.z && S.z - o.position.z < 22 && Math.abs(o.position.x - S.x) < 1.3) showTip(u.kind);
    if (u.hit) continue;
    // ahead: how far the obstacle's spot still is in front of the runner; sx: how far the runner is to its side
    const ox = o.position.x, ahead = S.z - o.position.z, front = u.hz + 0.3, sx = S.x - ox, dx = Math.abs(sx);
    if (ahead > front || ahead < -(u.hb + 0.3)) { u.side = false; continue; }      // not next to it yet, or passed
    // u.side: the runner has been next to it, clear of its width, since it came alongside (u.sg: on which side).
    // From then on steering into it is always a bounce back to that side, never a heart, however long a frame is.
    // xa: where the runner was at the moment it came alongside (in a long frame that moment lies inside the frame).
    let xa = sx;
    const pa = S.pz - o.position.z;
    if (pa > front && pa > ahead) {
      xa = S.px - ox + (S.x - S.px) * (pa - front) / (pa - ahead);
      if (!u.side && Math.abs(xa) > 1.3) { u.side = true; u.sg = xa < 0 ? -1 : 1; }
    }
    if (dx > 1.3 && !(u.side && u.sg * sx < 0)) { u.side = true; u.sg = sx < 0 ? -1 : 1; continue; }   // next to it, not touching
    const obLane = Math.round(ox / LANE) + 1;
    const hit = u.kind === 'low' ? S.y < 0.5 : u.kind === 'bar' ? !sliding : true;
    if (!hit) { u.side = false; continue; }          // over it or under it: from here on the runner counts as in its lane
    if (u.side) {
      if ((S.lane - obLane) * u.sg > 0 && u.sg * sx > 0) continue;               // already on its way back to its side
      bounce(u, obLane, ox); continue;
    }
    // met it head on: just clipping its corner while moving into its lane from beside it (the lane change began
    // clear of its width, S.fromX) is a bounce too. Anything else is a hit, steering out of its lane too late and
    // then back included: that is no softer than steering out too late.
    if (Math.abs(xa) > 0.6 && S.lane === obLane && S.vx * xa < 0 && Math.abs(S.fromX - ox) > 1.3) { u.side = true; u.sg = xa < 0 ? -1 : 1; bounce(u, obLane, ox); continue; }
    u.hit = true; crash(o);
  }
}
// back to the side of the obstacle the runner came from (u.sg), turned round if it was still heading in, and never
// left deeper in its side than a bounce at a smooth frame rate would leave it
function bounce(u, obLane, ox) {
  S.lane = S.prevLane = clamp(obLane + u.sg, 0, 2);
  if (S.vx * u.sg < 0) S.vx *= -0.4;
  if (u.sg * (S.x - ox) < 1) S.x = ox + u.sg;
  S.shake = 0.5; R.trip = 0.45; SFX.bump();
}
// think time: the next gate (at least 10 m away) comes up in slow motion, until it's passed
function thinkNow() {
  if (!S.think || S.mode !== 'run' || !S.near) return false;
  const u = S.near.userData, ahead = S.z - u.z;
  if (S.thinkOn === u.id) return true;
  if (ahead > 10 && ahead < 60) { S.thinkOn = u.id; paintPw(); return true; }
  return false;
}
function getPw(k) {
  if (k === 'magnet') { S.mag = 10; pop('Magnet: coins come to you', 'chip'); }
  else if (k === 'shield') { S.shield = true; pop('Shield: one hit is free', 'chip'); }
  else { S.think = true; S.thinkOn = 0; pop('Think time at the next gate', 'chip'); }
  SFX.power(); paintPw();
}
let thinkCls = false;
function step(dt) {
  if (S.slowT > 0) { S.slowT -= dt; dt *= 0.45; }
  S.slowMo = damp(S.slowMo || 0, thinkNow() ? 1 : 0, 5, dt);
  if (S.slowMo > 0.01) dt *= 1 - 0.55 * S.slowMo;
  if ((S.slowMo > 0.3) !== thinkCls) { thinkCls = S.slowMo > 0.3; app.classList.toggle('is-think', thinkCls); }
  S.t += dt;
  const running = S.mode === 'run';
  if (S.mode === 'dying') {
    S.dieT += dt; S.speed = damp(S.speed, 0, 3, dt); S.z -= S.speed * dt; S.y = Math.max(0, S.y + (S.vy -= 27 * dt) * dt);
    R.fall = damp(R.fall || 0, 1, 7, dt);
    if (S.dieT > 1.3) finish();
  }
  if (running) {
    S.px = S.x; S.pz = S.z;                          // where the runner was a frame ago (collide() looks at the whole move)
    S.speed = Math.min(MAX_SPEED, S.speed + dt * 0.09);
    S.z -= S.speed * dt; S.score += S.speed * dt * 0.5;
    // the legs: about four steps a second at the starting speed, a little quicker (not much) as the run speeds up
    S.phase += dt * (S.speed < START_SPEED ? S.speed : START_SPEED + (S.speed - START_SPEED) * 0.3);
    // lanes on a critically damped spring
    const tx = (S.lane - 1) * LANE, k = 190; S.vx += (k * (tx - S.x) - 2 * Math.sqrt(k) * S.vx) * dt; S.x += S.vx * dt;
    if (S.y > 0 || S.vy > 0) { S.vy -= 27 * dt; S.y += S.vy * dt; if (S.y <= 0) { S.y = 0; S.vy = 0; R.sq = 1; puff(S.x, 0.1, S.z + 0.1, 7, P_LAND); SFX.land(); } }
    if (S.slide > 0) { S.slide -= dt; if (S.y < 0.05 && Math.random() < 0.6) puff(S.x, 0.1, S.z + 0.5, 1, P_SLIDE); }
    if (S.inv > 0) S.inv -= dt;
    if (S.mag > 0) {
      S.mag -= dt; const v = Math.max(0, S.mag / 10);
      if (HUDE.mag && Math.abs(v - HUDV.mb) > 0.01) { HUDV.mb = v; HUDE.mag.style.transform = 'scaleX(' + v.toFixed(3) + ')'; }
      if (S.mag <= 0) { S.mag = 0; paintPw(); }
    }
    collide();
    // gates: spawn ahead, judge on pass, show the nearest prompt
    while (S.nextGate > S.z - 190) {
      const free = rows.find(r => !r.visible || r.userData.z > S.z + 20);
      if (!free) break;
      buildSection(S.nextGate + GATE_GAP - 14, S.nextGate + 18);
      placeRow(free, S.nextGate); S.nextGate -= GATE_GAP;
    }
    let near = null;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.visible) continue;
      if (!r.userData.done && S.z < r.userData.z) judge(r);
      if (!r.userData.done && (!near || r.userData.z > near.userData.z)) near = r;
      if (r.userData.z > S.z + 25) r.visible = false;
    }
    const pr = HUDE.prompt;
    S.near = near && near.userData.z - S.z > -PROMPT_AT ? near : null;
    if (S.near) {
      const d = near.userData.z - S.z;
      if (S.shown !== near.userData.id) {                     // a new row: meaning plus its three words, left to right like the gates
        S.shown = near.userData.id;
        HUDE.ptext.textContent = short(near.userData.target.m);
        HUDE.pcap.textContent = near.userData.again ? 'Back again · find the word' : 'Find the word'; pr.classList.toggle('again', near.userData.again);
        for (let k = 0; k < 3; k++) HUDE.opt[k].textContent = near.userData.gates[k].word.w;
        pr.classList.remove('in'); void pr.offsetWidth; pr.classList.add('in'); HUDV.lane = -1;
      }
      if (HUDV.lane !== S.lane) { HUDV.lane = S.lane; for (let k = 0; k < 3; k++) HUDE.opt[k].classList.toggle('on', k === S.lane); }
      if (!HUDV.pon) { HUDV.pon = true; pr.classList.add('on'); }
      const v = clamp(1 + d / PROMPT_AT, 0, 1);
      if (Math.abs(v - HUDV.pb) > 0.004) { HUDV.pb = v; HUDE.pbar.style.transform = 'scaleX(' + v.toFixed(3) + ')'; }
    } else if (HUDV.pon) { HUDV.pon = false; pr.classList.remove('on'); }
    // coins
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      if (!c.userData.on) continue;
      if (S.mag > 0 && c.userData.t < 0 && c.position.z < S.z + 1 && c.position.z > S.z - 16 && Math.abs(c.position.x - S.x) < 7.5) {
        const k = 1 - Math.exp(-8 * dt); c.position.x += (S.x - c.position.x) * k; c.position.y += (S.y + 1 - c.position.y) * k; c.position.z += (S.z - c.position.z) * k;
      }
      if (c.userData.t < 0 && Math.abs(c.position.z - S.z) < 0.8 && Math.abs(c.position.x - S.x) < 1 && Math.abs(c.position.y - (S.y + 1)) < 1.1) { c.userData.t = 0; S.coins++; S.score += 10; SFX.coin(); HUDE.coins.textContent = S.coins; puff(c.position.x, c.position.y, c.position.z - 0.6, 4, P_COIN); }
      if (c.position.z > S.z + 3) { c.userData.on = false; c.visible = false; }
    }
    const hp = heartP.userData;
    if (hp.on && hp.t < 0 && Math.abs(heartP.position.z - S.z) < 0.9 && Math.abs(heartP.position.x - S.x) < 1 && S.y < 1.8) {
      hp.t = 0; puff(heartP.position.x, 1.2, heartP.position.z - 0.6, 10, P_HEART); S.hearts = Math.min(3, S.hearts + 1); SFX.heart(); pop('+1 heart', 'heart'); hud();
    }
    if (hp.on && heartP.position.z > S.z + 3) { hp.on = false; heartP.visible = false; }
    for (let i = 0; i < 3; i++) {
      const k = PW_KINDS[i], p = PW[k], u = p.userData; if (!u.on || u.t >= 0) continue;
      if (Math.abs(p.position.z - S.z) < 0.9 && Math.abs(p.position.x - S.x) < 1 && S.y < 1.8) {
        u.t = 0; getPw(k); puff(p.position.x, 1.2, p.position.z - 0.6, 12, P_PW[k]);
      } else if (p.position.z > S.z + 3) { u.on = false; p.visible = false; }
    }
    const sc = Math.floor(S.score); if (sc !== HUDV.sc) { HUDV.sc = sc; HUDE.score.textContent = fmt(sc); }
    if (cardQ.length) drawCards(false);
  } else if (cardQ.length) drawCards(true);
  // knocked-over obstacles tumble away; the heavy ones are shoved on, rock and shrink to nothing
  for (let i = 0; i < OBS.length; i++) {
    const o = OBS[i], u = o.userData; if (!u.on || u.k < 0) continue;
    u.k += dt;
    if (u.heavy) {
      u.v.z *= 1 - Math.min(1, 1.2 * dt); o.position.z += u.v.z * dt; o.rotation.z = u.w.z * 0.07 * Math.sin(u.k * 30) * Math.max(0, 1 - u.k * 2.4);
      const q = clamp((u.k - 0.12) / 0.3, 0, 1); o.scale.setScalar(Math.max(0.001, 1 - q * q));
      if (u.k > 0.42) { u.on = false; o.visible = false; }
      continue;
    }
    u.v.y -= 22 * dt; o.position.addScaledVector(u.v, dt); o.rotation.x += u.w.x * dt; o.rotation.y += u.w.y * dt; o.rotation.z += u.w.z * dt;
    if (u.k > 1.6) { u.on = false; o.visible = false; }
  }
  if (heartP.userData.on) {
    const hp = heartP.userData; heartP.rotation.y = S.t * 2.4; heartP.position.y = (hp.t < 0 ? 1.15 + Math.sin(S.t * 3) * 0.12 : heartP.position.y);
    if (hp.t < 0 && heartP.position.z > S.z + 1.2) heartP.scale.setScalar(Math.max(0.001, 1 - (heartP.position.z - S.z - 1.2) / 1.6));      // missed: it shrinks away behind the runner
    if (hp.t >= 0) { hp.t += dt; heartP.position.z = S.z - 0.4; heartP.position.y = 1.2 + hp.t * 4; heartP.scale.setScalar(Math.max(0.001, 1 + hp.t * 2 - hp.t * hp.t * 14)); if (hp.t > 0.4) { hp.on = false; heartP.visible = false; } }
  }
  for (let i = 0; i < 3; i++) {
    const p = PW[PW_KINDS[i]], u = p.userData; if (!u.on) continue;
    // it rocks from side to side instead of turning all the way round, so its face always shows
    if (u.t < 0) { p.rotation.y = Math.sin(S.t * 2.6 + p.position.z) * 0.6; p.position.y = 1.2 + Math.sin(S.t * 3 + p.position.z) * 0.12; if (p.position.z > S.z + 1.2) p.scale.setScalar(Math.max(0.001, PW_SIZE * (1 - (p.position.z - S.z - 1.2) / 1.6))); }
    else { u.t += dt; p.position.z = S.z - 0.4; p.position.y = 1.2 + u.t * 4; p.scale.setScalar(Math.max(0.001, PW_SIZE * (1 + u.t * 2 - u.t * u.t * 14))); if (u.t > 0.4) { u.on = false; p.visible = false; } }
  }
  bubble.visible = !!S.shield && S.mode !== 'idle';
  if (bubble.visible) { bubble.position.set(S.x, S.y + 0.95 - (R.sl || 0) * 0.4, S.z); bubble.scale.set(0.72, 1.02, 0.72).multiplyScalar(1 + Math.sin(S.t * 6) * 0.03); }
  // the street: pieces behind the camera move to the front; clouds drift and birds fly
  CITY.update(S.z, S.t, S.camB > 0.98);

  // runner
  R.root.position.set(S.x, S.y, S.z); R.shadow.position.set(S.x, 0.012, S.z);
  const sc = 1 - clamp(S.y / 3, 0, 0.55); R.shadow.scale.setScalar(shadowOn ? sc : 0.3 + 0.9 * sc);
  R.shadow.material.opacity = shadowOn ? 0.6 * sc : Math.max(0.5, 0.85 * sc);      // without the shadow picture this patch is all that ties the runner to the road, so it stays strong in a jump
  R.run = damp(R.run, running || S.mode === 'paused' ? 1 : 0, 6, dt);
  R.air = damp(R.air, S.y > 0.05 ? 1 : 0, 16, dt);
  R.sl = damp(R.sl, S.slide > 0 && S.y <= 0.001 ? 1 : 0, 18, dt);
  R.sq = damp(R.sq, 0, 10, dt); R.trip = damp(R.trip || 0, 0, 3.2, dt); const fall = R.fall || 0, trip = R.trip;
  RST.phase = S.phase; RST.running = R.run; RST.air = R.air; RST.slide = R.sl; RST.trip = trip; RST.fall = fall; RST.vx = S.vx; RST.vy = S.vy; RST.y = S.y; RST.t = S.t; RST.sq = R.sq;
  RST.idle = S.mode === 'idle'; RST.yaw = (1 - (S.camB || 0)) * 0.5 * (1 - R.run);      // on the start screen the runner turns toward the camera
  R.update(RST, dt);
  R.root.visible = !(S.inv > 0 && S.mode === 'run' && Math.floor(S.t * 14) % 2 === 0);   // blinks while nothing can hurt it

  // passed rows fold down into the road so the camera glides over them
  for (let i = 0; i < rows.length; i++) { const r = rows[i]; if (r.userData.sink >= 0) { r.userData.sink += dt; const u = clamp((r.userData.sink - 0.1) / 0.3, 0, 1); r.position.y = -3.6 * u * u; } }
  // gate cards: swing open when you pass the right one, shake red on a wrong one
  const nr = S.mode === 'run' || S.mode === 'paused' ? S.near : null;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], gs = r.userData.gates; if (!r.visible) continue;
    for (let k = 0; k < 3; k++) {
      const g = gs[k]; if (g.t >= 0) continue;
      g.hl = damp(g.hl || 0, nr === r && k === S.lane ? 1 : 0, 12, dt);
      g.pivot.position.y = 3.06 + 0.12 * g.hl; g.pivot.scale.setScalar(1 + 0.07 * g.hl);
      g.cardMat.color.lerpColors(CARD, CARD_ON, g.hl); g.cardMat.emissiveIntensity = GLOW + 0.14 * g.hl;
    }
  }
  marker.visible = !!nr && nr.userData.z - S.z > -70;
  if (marker.visible) {
    marker.position.set(damp(marker.position.x, (S.lane - 1) * LANE, 14, dt), 3.75 + Math.sin(S.t * 5) * 0.1, nr.userData.z);
    marker.rotation.y = S.t * 2;
  }
  for (let i = 0; i < rows.length; i++) {
    const gs = rows[i].userData.gates;
    for (let k = 0; k < 3; k++) {
      const g = gs[k]; if (g.t < 0) continue; g.t += dt; const t = g.t;
      if (g.kind === 'right') { g.pivot.rotation.x = 1.45 * (1 - Math.exp(-t * 7) * Math.cos(t * 13)); g.cardMat.color.copy(CARD_RIGHT); }
      else if (g.kind === 'wrong') { g.pivot.rotation.z = Math.sin(t * 40) * 0.12 * Math.exp(-t * 5); g.cardMat.color.copy(CARD_WRONG); g.cardMat.emissiveIntensity = 0.3; }
      else if (g.kind === 'show') { g.cardMat.color.copy(CARD_SHOW); g.cardMat.emissiveIntensity = GLOW + 0.16 + 0.14 * Math.sin(t * 8); }
    }
  }
  // coins spin; collected ones fly up and shrink
  for (let i = 0; i < coins.length; i++) {
    const c = coins[i];
    if (!c.userData.on) continue;
    c.rotation.y = S.t * 3 + c.position.z * 0.3;
    // a coin that was not picked up shrinks away just behind the runner, before it can fly past the camera
    if (c.userData.t < 0 && c.position.z > S.z + 1.2) c.scale.setScalar(Math.max(0.001, 1 - (c.position.z - S.z - 1.2) / 1.6));
    if (c.userData.t >= 0) { c.userData.t += dt; const t = c.userData.t; c.position.y = (c.userData.y0 || 0.95) + t * 5; c.position.z = S.z - 0.5; c.scale.setScalar(Math.max(0.001, 1 - t * 3)); if (t > 0.35) { c.visible = false; c.userData.on = false; } }
  }
  // write out the coins and obstacles that show (one draw for all coins, one for each obstacle look)
  for (let i = 0; i < BATCHES.length; i++) BATCHES[i].count = 0;
  for (let i = 0; i < coins.length; i++) { const c = coins[i]; if (c.userData.on && c.visible) put(coinBatch, c); }
  for (let i = 0; i < OBS.length; i++) {
    const o = OBS[i], u = o.userData; if (!u.on || !o.visible) continue;
    // a bar that has been passed drops into the road like the gates do, so it never hangs between the camera and the runner
    let q = 0;
    if (u.kind === 'bar' && u.k < 0) { q = clamp((o.position.z - S.z - 0.5) / 1.2, 0, 1); o.position.y = -3.2 * q * q; if (q >= 1) continue; }
    put(u.batch, o);
    if (u.k < 0 && q < 0.15) { dummy.position.set(o.position.x, 0.03, o.position.z + u.oz); dummy.rotation.set(0, o.rotation.y, 0); dummy.scale.set(u.sw, 1, u.sd); put(blobBatch, dummy); }
  }
  if (!shadowOn) for (let i = 0; i < rows.length; i++) {         // no shadow picture: a soft dark strip under each row of gates
    const r = rows[i]; if (!r.visible || r.userData.sink >= 0.1) continue;
    dummy.position.set(0, 0.03, r.position.z + 0.15); dummy.rotation.set(0, 0, 0); dummy.scale.set(8.6, 1, 1.5); put(blobBatch, dummy);
  }
  // only the batches that show something (or just stopped showing it) are sent to the graphics card
  for (let i = 0; i < BATCHES.length; i++) { const b = BATCHES[i]; b.visible = b.count > 0; if (b.count > 0) b.instanceMatrix.needsUpdate = true; }
  // confetti (nothing in the air: nothing to work out and nothing to draw)
  if (conf.userData.live) {
    let live = false;
    for (let i = 0; i < CONF; i++) {
      const q = cp[i];
      if (q.life > 0) {
        live = true; q.life -= dt; q.v.y -= 7 * dt; q.v.x *= 1 - 1.5 * dt; q.v.y *= 1 - 1.2 * dt; q.v.z = lerp(q.v.z, -S.speed * 0.7, 1 - Math.exp(-1.2 * dt)); q.p.addScaledVector(q.v, dt); q.r.addScaledVector(q.w, dt);
        dummy.position.copy(q.p); dummy.rotation.set(q.r.x, q.r.y, q.r.z); dummy.scale.setScalar(q.life > 0.3 ? 1 : q.life / 0.3);
      } else dummy.scale.setScalar(0);
      dummy.updateMatrix(); conf.setMatrixAt(i, dummy.matrix);
    }
    conf.instanceMatrix.needsUpdate = true; conf.userData.live = live; conf.visible = live;
  }
  // dust and sparkles: soft dots that face the camera, grow quickly and shrink away
  if (puffs.userData.live) {
    let live = false;
    for (let i = 0; i < PUFF; i++) {
      const q = pp[i];
      if (q.life > 0) {
        live = true; q.life -= dt; q.v.x *= 1 - 2.2 * dt; q.v.y *= 1 - 2.2 * dt; q.v.y -= q.g * dt; q.p.addScaledVector(q.v, dt);
        const u = 1 - q.life / q.max; dummy.position.copy(q.p); dummy.quaternion.copy(camera.quaternion); dummy.scale.setScalar(Math.max(0.001, q.s * (0.5 + u * 1.3) * (1 - u * u)));
      } else dummy.scale.setScalar(0);
      dummy.updateMatrix(); puffs.setMatrixAt(i, dummy.matrix);
    }
    puffs.instanceMatrix.needsUpdate = true; puffs.userData.live = live; puffs.visible = live;
  }
  // speed lines: faint streaks past the camera once you're going fast
  const sp = running ? clamp((S.speed - 15) / 5, 0, 1) : 0;
  lines.material.opacity = damp(lines.material.opacity, sp * 0.35, 3, dt);
  if (lines.material.opacity > 0.01) {
    for (let i = 0; i < LINES; i++) {
      const v = lp[i];
      if (v.z > S.z + 6 || v.x > 1e3) { const sd = Math.random() < 0.5 ? -1 : 1; v.set(S.x + sd * (3 + Math.random() * 5), 0.6 + Math.random() * 4.5, S.z - 20 - Math.random() * 40); }
      v.z += S.speed * 0.9 * dt; dummy.position.copy(v); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 0.6 + sp); dummy.updateMatrix(); lines.setMatrixAt(i, dummy.matrix);
    }
    lines.instanceMatrix.needsUpdate = true; lines.visible = true;
  } else lines.visible = false;
  // camera: trails the runner on a spring, widens a little with speed, shakes only on a hit
  S.shake = damp(S.shake, 0, 6, dt);
  const portrait = camera.aspect < 0.8;
  // on a phone the camera follows the runner's lane more closely and looks a little back toward the middle: the
  // runner stays well inside the narrow picture, and all three gates stay in it for longer
  camPos.set(S.x * (portrait ? CAMP.a : 0.55), (portrait ? 3.0 : 2.9) + S.y * 0.35 - R.sl * 0.35, S.z + (portrait ? 5.3 : 5.6));
  camLook.set(S.x * (portrait ? CAMP.b : 0.75), (portrait ? 1.75 : 1.4) + S.y * 0.3, S.z - 10);
  const follow = portrait ? CAMP.k : 7;
  chase.x = damp(chase.x, camPos.x, follow, dt); chase.y = damp(chase.y, camPos.y, 5, dt); chase.z = camPos.z;
  look.set(damp(look.x, camLook.x, follow, dt), damp(look.y, camLook.y, 5, dt), camLook.z);
  // on the start screen the camera circles in front of the runner, then swoops behind when the run starts
  S.camB = S.mode === 'idle' ? 0 : damp(S.camB || 0, 1, 2.4, dt);
  S.orb = damp(S.orb == null ? 2.55 : S.orb, SHOP.open && SHOP.tab === 'pack' ? 0.75 : 2.55, 2.6, dt);
  // the runner stays clear of the sheets: on a wide screen it stands to the left of them, on a phone above them (see IDLE)
  S.iR = damp(S.iR || IDLE.rr, IDLE.rr, 4, dt); S.iL = damp(S.iL == null ? IDLE.ly : S.iL, IDLE.ly, 4, dt);
  // a phone held sideways: the runner stands in the middle of the strip left of the card (IDLE.free pixels wide), a
  // little further away when that strip is narrow; side is how far to its right the camera looks
  const fr = IDLE.free, sw = window.innerWidth, wide = !portrait && fr > 0 && fr < sw;
  S.iF = damp(S.iF || 4.0, wide ? 4.0 * clamp(220 / fr, 1, 1.4) : 4.0, 4, dt);
  S.iS = damp(S.iS == null ? 1.35 : S.iS, wide ? (1 - fr / sw) * S.iF * Math.tan(23 * Math.PI / 180) * camera.aspect : Math.min(1.35, 0.9 * camera.aspect), 4, dt);
  const e = S.camB * S.camB * (3 - 2 * S.camB), th = S.orb + 0.25 * Math.sin(S.t * 0.32), rr = portrait ? S.iR : S.iF, side = portrait ? 0 : S.iS;
  orbit.set(S.x + rr * Math.sin(th) + side * Math.cos(th), portrait ? IDLE.h : 1.9, S.z + rr * Math.cos(th) - side * Math.sin(th));
  orbitLook.set(S.x + side * Math.cos(th), portrait ? S.iL : 1.0, S.z - side * Math.sin(th));
  camera.position.lerpVectors(orbit, chase, e); lookNow.lerpVectors(orbitLook, look, e);
  camera.lookAt(lookNow);
  if (S.shake > 0.01) { camera.position.x += (Math.random() - 0.5) * 0.25 * S.shake; camera.position.y += (Math.random() - 0.5) * 0.2 * S.shake; }
  const fov = lerp(portrait ? 52 : 46, portrait ? 68 : 56, e) + (S.speed - START_SPEED) * 0.6 * (running ? 1 : 0);
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = damp(camera.fov, fov, 3, dt); camera.updateProjectionMatrix(); }
  sky.position.copy(camera.position);
  // the sun's shadow box follows the runner, snapped to its texel grid so shadows don't shimmer
  const tx = 30 / sun.shadow.mapSize.x, sz = Math.round((S.z - 6) / tx) * tx;
  sun.target.position.set(0, 0, sz); sun.position.set(SUN.x * 40, SUN.y * 40, sz + SUN.z * 40);
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 0.8 ? 68 : 56; camera.updateProjectionMatrix();
}
window.addEventListener('resize', () => { resize(); aimSoon(); });

let last = performance.now();
// Q.lv: the quality step in use; Q.ok: the last step seen to help (the one kept on the device); Q.try: a step being
// tried, with the frame rate before it; Q.lock: no more steps on this visit.
const Q = { lv: 0, ok: 0, n: 0, t: 0, run: 0, wait: 0, try: null, lock: false, base: renderer.getPixelRatio(),
  gap: new Float32Array(400), work: new Float32Array(400) }, QKEY = 'isatprep:run:q';
const middle = (a, n) => a.slice(0, n).sort()[n >> 1];
// Is this device too slow for the picture? Judged over two seconds of a run, leaving out the first second after Go.
// Under 48 frames a second only counts when the game's own work fills much of each frame, or the frames come
// unevenly (the graphics chip falling behind). A browser that holds every page to 30 frames a second to save
// battery gives even frames with little work in them: that is not slowness, and the picture stays as it is.
// A step down is a try: unless the next two windows of two seconds are both clearly smoother, the picture goes back
// and stays for the rest of the visit. Only a step that helped is kept on the device for next time.
function quality(raw, work) {
  if (S.mode !== 'run' || document.hidden) { Q.run = 0; Q.n = 0; Q.t = 0; return; }
  Q.run += raw; if (raw > 0.25 || Q.run < 1 || Q.lock) return;
  if (Q.wait > 0) { Q.wait -= raw; return; }
  if (Q.n < Q.gap.length) { Q.gap[Q.n] = raw; Q.work[Q.n] = work; }
  Q.n++; Q.t += raw;
  if (Q.t < 2) return;
  const n = Math.min(Q.n, Q.gap.length), fps = Q.n / Q.t, gap = middle(Q.gap, n), wk = middle(Q.work, n);
  let even = 0; for (let i = 0; i < n; i++) if (Math.abs(Q.gap[i] - gap) < gap * 0.15) even++;
  Q.n = 0; Q.t = 0;
  if (Q.try) {
    // kept only when two windows in a row are clearly smoother than the one before the step: a single lucky
    // window (the one before the step was often an unusually slow one) does not decide it
    if (fps >= 48 || fps >= Q.try.fps * 1.2) { if (++Q.try.good < 2) return; Q.ok = Q.lv; keepQ(); } else { setQuality(Q.try.from); Q.lock = true; }
    Q.try = null; return;
  }
  const capped = wk < gap * 0.3 && even >= n * 0.8;
  if (fps < 48 && !capped && Q.lv < 3) { Q.try = { from: Q.lv, fps, good: 0 }; setQuality(Q.lv + 1); Q.wait = 0.5; }
}
function savedQ() { try { const q = JSON.parse(get(QKEY) || 'null'); return q && q.lv >= 0 && q.lv <= 3 ? q : null; } catch (e) { return null; } }
function keepQ() { const q = savedQ(); if ((q ? q.lv : 0) !== Q.ok) set(QKEY, JSON.stringify({ lv: Q.ok, t: Date.now() })); }
// Slower device, lighter picture. Each step makes the picture a little less sharp (never below one dot per screen
// dot), brings the haze closer (the street behind it is not drawn) and turns far buildings plainer sooner; from
// step 1 the shadow picture is off on computers too. Nothing here builds a shader.
function setQuality(lv) {
  Q.lv = lv; renderer.setPixelRatio(Math.max(1, Q.base * [1, 0.85, 0.72, 0.6][lv]));
  shadows(lv === 0);
  scene.fog.far = CITY.view = VIEW[stepOf(lv)]; scene.fog.near = lv >= 2 ? 45 : 60; CITY.liteAt = LITE[stepOf(lv)];
}
// the step kept from last time; after three days one step up is tried again (the phone may have been busy that day)
{ const q = savedQ(); if (q && q.lv > 0) { const lv = q.lv - (Date.now() - q.t > 3 * 864e5 ? 1 : 0); if (lv > 0) { setQuality(lv); Q.ok = lv; } } }
// The share card's picture (js/sharecard.js). It is drawn by a camera of its own, in front of the runner and a little
// to the side as on the start screen, into a part of the canvas shaped like the picture on the card (1080 by 1320),
// so it comes out the same on every screen. The card shows the runner 780 px tall in the middle of its width; SHOT
// is how tall the runner is in this picture (f) and where its middle is (mid), both as parts of the picture's
// height: the card then puts the runner between y 210 and 990, whole, centred, and well clear of the isatprep badge
// at the top. It is taken in frame() just before the screen's own picture is drawn over it, so the player never sees it.
const shotCam = new THREE.PerspectiveCamera(36, 1080 / 1320, 0.1, 400), SHOT = { f: 0.53, mid: 0.51, th: 2.8 };
function takeShot() {
  const size = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio(), A = 1080 / 1320;
  let w = size.x, h = Math.floor(w / A); if (h > size.y) { h = size.y; w = Math.floor(h * A); }
  const top = topOf(LOOK.hat), half = Math.tan(shotCam.fov * Math.PI / 360), D = top / SHOT.f / (2 * half), ly = top / 2 + (SHOT.mid - 0.5) * 2 * D * half;
  shotCam.position.set(S.x + D * Math.sin(SHOT.th), ly, S.z + D * Math.cos(SHOT.th)); shotCam.lookAt(S.x, ly, S.z); shotCam.updateMatrixWorld();
  const cv = document.createElement('canvas'); cv.width = Math.round(w * pr); cv.height = Math.round(h * pr);
  try {
    renderer.setScissorTest(true); renderer.setViewport(0, 0, w, h); renderer.setScissor(0, 0, w, h);
    renderer.render(scene, shotCam);
    cv.getContext('2d').drawImage(canvas, 0, canvas.height - cv.height, cv.width, cv.height, 0, 0, cv.width, cv.height);
  } finally { renderer.setScissorTest(false); renderer.setViewport(0, 0, size.x, size.y); }
  const f = new THREE.Vector3(S.x, 0, S.z).project(shotCam), t = new THREE.Vector3(S.x, top, S.z).project(shotCam), im = new Image();
  S.shotBox = { x: (f.x + 1) / 2, top: (1 - t.y) / 2, bottom: (1 - f.y) / 2 }; S.shot = im;
  // the picture is packed in the background where the browser can do that
  if (cv.toBlob) cv.toBlob(b => { if (b) im.src = URL.createObjectURL(b); }, 'image/jpeg', 0.86); else im.src = cv.toDataURL('image/jpeg', 0.86);
}
let snapWant = 0, shotRun = 0;
function frame(now) {
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw), t0 = performance.now(); last = now;
  if (S.mode !== 'paused') step(dt);
  if (WARM.busy && S.mode === 'idle') return;      // shaders are being built in the background: the picture holds still, the page stays usable
  // the share picture is drawn just before the screen's own picture, which then covers it: one extra drawing, not two
  if (snapWant > 0 && --snapWant === 0) { try { takeShot(); } catch (e) { } }
  renderer.render(scene, camera);
  quality(raw, (performance.now() - t0) / 1000);   // the frame's own work: moving everything and drawing it
}

// a test hook (used only in local checks): step the game by hand when the page has no animation frames
window.__wr = { IDLE, CAMP, S, rows, OBS, heartP, segs, camera, Q, CITY, WORLD, WARM, BATCHES, coins, setQuality, worldFrom, puff, burst, sun, step: (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) step(dt); renderer.render(scene, camera); }, start, move, jump, slide,
  board: () => BOARD, guest: () => GUEST, chance: () => CH, me: () => ME, look: () => LOOK, PW, getPw, get R() { return R; }, RUN, char: () => CHAR, pickChar, renderer, scene, pick: () => PICK };

if (!V || !WORDS.length) app.innerHTML = '<p class="wr-err">Couldn’t load the words. Check your connection and reload.</p>';
else {
  let booted = false;
  const boot = () => {
    booted = true; resize(); render(); resetWorld();
    camera.position.set(0, 3, 5.4); look.set(0, 1.6, -10);
    // the cards that were drawn before the font arrived are drawn again with it
    (document.fonts ? document.fonts.load('700 80px Geist') : Promise.resolve()).catch(() => { }).then(() => { for (const r of rows) if (r.visible) for (const g of r.userData.gates) if (g.word && cardQ.indexOf(g) < 0) cardQ.push(g); });
    renderer.setAnimationLoop(frame);
  };
  // signed out: play as a guest instead of going to the landing page; logging in here later runs the first one
  (window.IsatGate || (f => f()))(() => {
    const was = booted && GUEST; GUEST = false;
    try { setLook(JSON.parse(get(LKEY) || 'null')); } catch (e) { }
    if (!booted) boot();
    if (!signedIn()) return;
    Promise.all([sendGuest().then(loadBoard), loadMe()]).then(() => { if (was) afterLogin(); else refreshStart(); });
  }, () => { GUEST = true; boot(); });
}
