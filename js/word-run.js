/* isatprep · Word Run. A 3D runner (three.js, vendor/three) through "Paper City": a notebook-paper road on a giant book,
   with stacked books, pencils and paper planes around it. A card at the top shows a meaning; three gates ahead show three
   words. Run through the right one. Everything is modelled in code (no downloaded models). Words and progress come from
   window.IsatVocab (js/vocab.js).
   Signed in: every run goes on this week's board (wr_submit / wr_board in supabase/wordrun.sql) and can be shared as a
   picture (js/sharecard.js). Signed out: guests play Easy words; their best run of the week waits on the device and goes
   on the board once after they log in. Losing the last heart gives one last chance per run: a word to answer in 6 seconds. */
import * as THREE from '../vendor/three/three.module.js';

const V = window.IsatVocab, WORDS = (V && V.words) || [], ACC = window.IsatAccount;
const PTS = [0, 100, 150, 200];                      // points per right word on Easy, Medium, Hard (times the streak bonus)
const GKEY = 'isatprep:run:guest';                   // a guest's best run this week, sent once after they log in
let GUEST = false, BOARD = null, LAST = null;
// ME: coins, looks, today's board and the streak (supabase/wordrun2.sql, wr_me); V2 once that answers. Until the file
// is run, the game keeps to what wordrun.sql offers: no Today's Run, no looks.
let ME = null, V2 = false;
const MKEY = 'isatprep:run:mode', LKEY = 'isatprep:run:look';
let MODE = get('isatprep:run:mode') === 'day' ? 'day' : 'free';
// Today's Run: the same road and words for everyone, from the Tashkent date
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function todayKey() { return new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10); }
let roadR = Math.random, wordR = Math.random;
const app = document.getElementById('app');
const LANE = 2.4, TW = LANE * 3, SEG = 40, NSEG = 7, SLAB = 0.68, GROUND = -0.8;
const GATE_GAP = 84, PROMPT_AT = 110, START_SPEED = 13, MAX_SPEED = 21;
const SUN = new THREE.Vector3(-0.38, 0.82, -0.44).normalize();
const C = { paper: '#f8f2e4', green: '#0f5c3e', ink: '#22252a', pages: '#f3ecdc', ground: '#ecdfc6', sky: '#5fa8e4', hor: '#f4e4c6' };
const BOOKS = ['#2f6fb5', '#c4552e', '#e7c15a', '#0f5c3e', '#efe6d2', '#7b5ea7', '#e58a9a', '#3a8f8a', '#d9733b', '#2b3a55'];

let seed = 11;
const srand = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
const spick = a => a[Math.floor(srand(0, a.length - 1e-6))];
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
function canvasTex(w, h, draw, rep) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}

/* ------------------------------------------------------------ renderer, scene, light */
const canvas = document.getElementById('wrc');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { app.innerHTML = '<p class="wr-err">Your browser can’t show 3D graphics. Try Chrome or Safari.</p>'; throw e; }
const LOWQ = /Android|iPhone|iPad/i.test(navigator.userAgent) && Math.min(screen.width, screen.height) < 500;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LOWQ ? 1.75 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const ANISO = renderer.capabilities.getMaxAnisotropy();

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(C.hor, 55, 250);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);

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

// image-based light from the same sky (gives the gold and the paper a soft sheen)
{
  const env = new THREE.Scene(); env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(env, 0.03).texture; scene.environmentIntensity = 0.4; pm.dispose();
}
scene.add(new THREE.HemisphereLight('#dceaf8', '#d9c29a', 0.85));
const sun = new THREE.DirectionalLight('#ffeccc', 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(LOWQ ? 1024 : 2048, LOWQ ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 18, bottom: -12, near: 1, far: 70 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
scene.add(sun, sun.target);

/* ------------------------------------------------------------ materials */
const sceneryMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
const trackTex = canvasTex(512, 512, (x, w, h) => {
  x.fillStyle = C.paper; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 5200; i++) { x.fillStyle = 'rgba(120,96,60,' + (Math.random() * 0.05).toFixed(3) + ')'; x.fillRect(Math.random() * w, Math.random() * h, 1.4, 1.4); }
  for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(96,146,206,.6)'; x.fillRect(0, i * 64 + 31, w, 3); }   // ruled lines, one per metre
  x.fillStyle = 'rgba(214,96,96,.55)'; x.fillRect(30, 0, 2.5, h); x.fillRect(w - 33, 0, 2.5, h);              // margin lines
  x.fillStyle = 'rgba(70,70,70,.42)';
  for (const lx of [w / 3, 2 * w / 3]) for (let y = 0; y < h; y += 64) x.fillRect(lx - 2.5, y + 10, 5, 38);    // pencil lane dashes
}, [1, SEG / 8]);
trackTex.anisotropy = ANISO;
const trackMat = new THREE.MeshStandardMaterial({ map: trackTex, roughness: 0.92 });
const pageTex = canvasTex(256, 64, (x, w, h) => {
  x.fillStyle = C.pages; x.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 3) { x.fillStyle = y % 6 ? 'rgba(150,130,95,.18)' : 'rgba(255,255,255,.5)'; x.fillRect(0, y, w, 1); }
}, [SEG / 4, 1]);
pageTex.anisotropy = ANISO;
const pageMat = new THREE.MeshStandardMaterial({ map: pageTex, roughness: 0.95 });

/* ------------------------------------------------------------ scenery pieces (merged per chunk) */
function book(parts, x, y, z, w, h, d, yaw, color) {          // lying flat; spine on -x side
  const base = M4(x, y + h / 2, z, 0, yaw, 0);
  parts.push({ g: rbox(w, h, d, Math.min(0.07, h * 0.28), 2), m: base, c: color });
  parts.push({ g: rbox(w - 0.03, h * 0.72, d + 0.008, 0.012, 1), m: base.clone().multiply(M4(0.018)), c: C.pages });
  parts.push({ g: rbox(0.012, h * 0.5, d * 0.55, 0.004, 1), m: base.clone().multiply(M4(-w / 2 - 0.002)), c: '#f4e3b0' });   // spine label
}
function standing(parts, x, z, t, H, d, color, side) {     // upright, spine facing the road
  const base = M4(x, GROUND + H / 2, z);
  parts.push({ g: rbox(d, H, t, Math.min(0.06, t * 0.3), 2), m: base, c: color });
  parts.push({ g: rbox(d - 0.03, H + 0.006, t * 0.72, 0.01, 1), m: base.clone().multiply(M4(side * 0.018)), c: C.pages });
  for (const yy of [0.32, 0.22]) parts.push({ g: rbox(0.012, 0.06, t * 0.78, 0.004, 1), m: base.clone().multiply(M4(-side * (d / 2 + 0.002), H * yy)), c: '#f2d58a' });
}
function stack(parts, x, z, big) {
  let y = GROUND; const n = Math.round(srand(big ? 5 : 3, big ? 9 : 7));
  for (let i = 0; i < n; i++) {
    const w = srand(1.7, 2.7) * (big ? 1.6 : 1), d = srand(1.15, 1.7) * (big ? 1.6 : 1), h = srand(0.28, 0.5) * (big ? 1.7 : 1);
    book(parts, x + srand(-0.14, 0.14), y, z + srand(-0.14, 0.14), w, h, d, srand(-0.2, 0.2) + (srand(0, 1) < 0.5 ? 0 : Math.PI), spick(BOOKS));
    y += h;
  }
}
function pencil(parts, x, z, L) {
  const b = GROUND;
  parts.push({ g: new THREE.CylinderGeometry(0.15, 0.15, 0.26, 18), m: M4(x, b + 0.13, z), c: '#ec8f9e' });
  parts.push({ g: new THREE.CylinderGeometry(0.157, 0.157, 0.2, 18), m: M4(x, b + 0.36, z), c: '#c9c5ba' });
  parts.push({ g: new THREE.CylinderGeometry(0.15, 0.15, L, 6), m: M4(x, b + 0.46 + L / 2, z, 0, Math.PI / 6), c: '#f2c230' });
  parts.push({ g: new THREE.ConeGeometry(0.15, 0.5, 6), m: M4(x, b + 0.46 + L + 0.25, z, 0, Math.PI / 6), c: '#f0d2a4' });
  parts.push({ g: new THREE.ConeGeometry(0.05, 0.17, 6), m: M4(x, b + 0.46 + L + 0.43, z, 0, Math.PI / 6), c: '#3a3a3a' });
}
function note(parts, x, z) {
  parts.push({ g: rbox(1.1, 0.02, 1.1, 0.008, 1), m: M4(x, GROUND + 0.01, z, 0, srand(-0.6, 0.6)), c: spick(['#f7e27c', '#f4a7b9', '#a8dcc6', '#a9c8f0']) });
}
function paperBall(parts, x, z) {
  const r = srand(0.25, 0.45);
  parts.push({ g: new THREE.IcosahedronGeometry(r, 1), m: M4(x, GROUND + r * 0.8, z, srand(0, 3), srand(0, 3), 0, 1, 0.85, 1), c: '#f7f3ea' });
}
function chunkScenery(si) {
  seed = 1000 + si * 97;
  const parts = [];
  // the road's book: green cover under the pages and a raised green trim along both edges
  parts.push({ g: new THREE.BoxGeometry(TW + 0.7, 0.12, SEG), m: M4(0, GROUND + 0.06, -SEG / 2), c: C.green });
  for (const s of [-1, 1]) parts.push({ g: new THREE.BoxGeometry(0.2, 0.09, SEG), m: M4(s * (TW / 2 + 0.06), 0.03, -SEG / 2), c: C.green });
  for (const s of [-1, 1]) {
    const edge = TW / 2 + 0.6;
    for (let z = -3; z > -SEG + 2;) {
      const r = srand(0, 1), x = s * (edge + srand(1.4, 3.2));
      if (r < 0.42) { stack(parts, x - s * 0.4, z, false); z -= srand(4.5, 7); }
      else if (r < 0.7) {
        let zz = z; const n = Math.round(srand(4, 8));
        for (let i = 0; i < n; i++) { const t = srand(0.24, 0.42); standing(parts, s * (edge + 2.1), zz - t / 2, t, srand(1.6, 2.6), 1.25, spick(BOOKS), s); zz -= t + 0.015; }
        z = zz - srand(2, 4);
      }
      else if (r < 0.84) { pencil(parts, s * (edge + srand(0.9, 1.6)), z, srand(2.4, 4.2)); z -= srand(3, 5); }
      else { note(parts, s * (edge + srand(0.8, 3)), z); if (srand(0, 1) < 0.6) paperBall(parts, s * (edge + srand(1, 3.5)), z - 1.2); z -= srand(2.5, 4); }
    }
    for (let z = -6; z > -SEG; z -= srand(11, 17)) stack(parts, s * srand(9, 15), z, true);
  }
  const mesh = new THREE.Mesh(merge(parts), sceneryMat); mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/* ------------------------------------------------------------ road chunks (recycled forever) */
const segs = [];
for (let i = 0; i < NSEG; i++) {
  const g = new THREE.Group();
  const top = new THREE.Mesh(new THREE.PlaneGeometry(TW, SEG), trackMat); top.rotation.x = -Math.PI / 2; top.position.z = -SEG / 2; top.receiveShadow = true;
  g.add(top);
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(SEG, SLAB), pageMat);
    side.rotation.y = s * Math.PI / 2; side.position.set(s * TW / 2, -SLAB / 2, -SEG / 2); side.receiveShadow = true; g.add(side);
  }
  g.add(chunkScenery(i));
  g.position.z = SEG - i * SEG;
  scene.add(g); segs.push(g);
}

/* ------------------------------------------------------------ the far world (moves with the runner) */
const far = new THREE.Group(); scene.add(far);
{
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshStandardMaterial({ color: C.ground, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND; ground.receiveShadow = true; far.add(ground);
  seed = 4242; const parts = [];
  for (let i = 0; i < 16; i++) {                                         // skyline: towers of giant books
    const s = i % 2 ? 1 : -1, x = s * srand(26, 80), z = -srand(110, 230); let y = GROUND;
    const n = Math.round(srand(6, 13));
    for (let k = 0; k < n; k++) { const h = srand(1.2, 2.2); book(parts, x + srand(-0.5, 0.5), y, z, srand(7, 11), h, srand(5, 8), srand(-0.3, 0.3), spick(BOOKS)); y += h; }
  }
  for (let i = 0; i < 10; i++) {                                          // soft paper hills
    const s = i % 2 ? 1 : -1;
    parts.push({ g: new THREE.IcosahedronGeometry(1, 2), m: M4(s * srand(40, 140), GROUND - 4, -srand(160, 300), 0, srand(0, 3), 0, srand(30, 60), srand(9, 18), srand(20, 40)), c: spick(['#dfd2b6', '#d5dcc0', '#e6d9bd']) });
  }
  const m = new THREE.Mesh(merge(parts), sceneryMat); far.add(m);
  const cloudParts = [];                                                  // puffy paper clouds
  for (let i = 0; i < 9; i++) {
    const cx = srand(-90, 90), cy = srand(22, 42), cz = -srand(90, 260), k = Math.round(srand(4, 7));
    for (let j = 0; j < k; j++) { const r = srand(2.5, 5); cloudParts.push({ g: new THREE.IcosahedronGeometry(r, 2), m: M4(cx + j * r * 0.9 - k * 1.6, cy + srand(-0.6, 1.4), cz + srand(-1.5, 1.5), 0, 0, 0, 1, 0.62, 0.8), c: '#ffffff' }); }
  }
  const clouds = new THREE.Mesh(merge(cloudParts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: '#fff6e6', emissiveIntensity: 0.55 }));
  far.add(clouds); far.userData.clouds = clouds;
}
// paper planes gliding over the city
const planes = [];
{
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.9, -0.62, 0.06, 0.6, 0, 0, 0.6, 0, 0, -0.9, 0, 0, 0.6, 0.62, 0.06, 0.6, 0, 0, -0.9, 0, -0.2, 0.6, 0, 0, 0.6], 3));
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(g, mat); p.scale.setScalar(1.6); p.castShadow = false; p.userData = { ph: i * 1.7, x: (i % 2 ? 1 : -1) * (7 + i * 3), y: 7 + i * 1.6, z: -30 - i * 18 }; far.add(p); planes.push(p); }
}

/* ------------------------------------------------------------ the runner (built from simple shapes, animated in code) */
function makeRunner() {
  const M = (c, r = 0.7, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r }, o));
  const mHood = M('#12704b', 0.86), mHoodD = M('#0d5a3c', 0.86), mSkin = M('#e9b892', 0.55), mHair = M('#2a1f18', 0.9),
    mPants = M('#2c3039', 0.85), mShoe = M('#f8f6f1', 0.5), mSole = M('#1f2226', 0.7), mPack = M('#e9bf3c', 0.55), mPackD = M('#c99a26', 0.6), mStrap = M('#1f2226', 0.7);
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const hips = new THREE.Group(); hips.position.y = 0.86; body.add(hips);
  const torso = new THREE.Group(); hips.add(torso);
  add(torso, new THREE.CapsuleGeometry(0.2, 0.3, 8, 20), mHood, 0, 0.32, 0, 1.12, 1, 0.84);
  add(torso, new THREE.TorusGeometry(0.19, 0.035, 8, 24), mHoodD, 0, 0.08, 0, 1.16, 0.86, 1).rotation.x = Math.PI / 2;   // hoodie hem
  add(hips, new THREE.CapsuleGeometry(0.17, 0.08, 6, 16), mPants, 0, 0.02, 0, 1.18, 1, 0.86);
  add(torso, new THREE.SphereGeometry(0.16, 20, 14), mHoodD, 0, 0.58, 0.12, 1.32, 0.72, 0.8);                           // the hood resting on the back
  const pack = new THREE.Group(); pack.position.set(0, 0.34, 0.2); torso.add(pack);
  add(pack, rbox(0.36, 0.42, 0.2, 0.08, 3), mPack);
  add(pack, rbox(0.26, 0.15, 0.07, 0.03, 2), mPackD, 0, -0.08, 0.11);
  add(pack, new THREE.TorusGeometry(0.06, 0.016, 6, 16, Math.PI), mStrap, 0, 0.22, 0);
  for (const s of [-1, 1]) add(torso, rbox(0.045, 0.36, 0.03, 0.012, 1), mStrap, s * 0.13, 0.4, -0.15).rotation.x = -0.12;
  // the rocket bag's two thrusters, with flames that flicker while running
  const rocket = new THREE.Group(); rocket.visible = false; pack.add(rocket);
  const mJet = M('#7d848f', 0.35, { metalness: 0.7 }), mFlame = new THREE.MeshBasicMaterial({ color: '#ffb23e', transparent: true, opacity: 0.9 });
  const flames = [];
  for (const s of [-1, 1]) {
    add(rocket, new THREE.CylinderGeometry(0.06, 0.075, 0.26, 16), mJet, s * 0.12, -0.2, 0.06);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 14), mFlame); f.rotation.x = Math.PI; f.position.set(s * 0.12, -0.44, 0.06); rocket.add(f); flames.push(f);
  }
  // a red nose, red fins and a round window, so it reads as a rocket from behind
  const mRed = M('#d8382c', 0.4), mGold = M('#e7c15a', 0.3, { metalness: 0.6 }), mGlass = M('#7fc4f0', 0.15, { emissive: '#2f6fb5', emissiveIntensity: 0.25 });
  add(rocket, new THREE.ConeGeometry(0.12, 0.16, 24), mRed, 0, 0.29, 0.01);
  for (const s of [-1, 1]) add(rocket, rbox(0.03, 0.17, 0.13, 0.012, 1), mRed, s * 0.2, -0.13, 0.01).rotation.z = s * 0.35;
  add(rocket, new THREE.TorusGeometry(0.066, 0.016, 8, 24), mGold, 0, 0.08, 0.104);
  add(rocket, new THREE.CylinderGeometry(0.06, 0.06, 0.02, 24), mGlass, 0, 0.08, 0.1).rotation.x = Math.PI / 2;
  add(torso, new THREE.CylinderGeometry(0.07, 0.08, 0.1, 14), mSkin, 0, 0.6, 0);
  const head = new THREE.Group(); head.position.y = 0.66; torso.add(head);
  add(head, new THREE.SphereGeometry(0.24, 32, 24), mSkin, 0, 0.2, 0);
  const hair = add(head, new THREE.SphereGeometry(0.255, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.6), mHair, 0, 0.21, 0.015);
  hair.rotation.x = 0.5;
  const tuft = add(head, new THREE.SphereGeometry(0.16, 20, 14), mHair, 0, 0.36, 0.04, 1.3, 0.55, 1.2);                // tuft on top
  for (const s of [-1, 1]) add(head, new THREE.SphereGeometry(0.055, 12, 10), mSkin, s * 0.235, 0.19, 0.02, 0.6, 1, 1);
  const mEye = M('#1d1a17', 0.3), mWhite = M('#ffffff', 0.2), mBlush = M('#f2a28c', 0.8);
  add(head, new THREE.SphereGeometry(0.2, 24, 16), mHair, 0, 0.35, -0.1, 1.22, 0.46, 0.78);                             // fringe
  for (const s of [-1, 1]) {
    add(head, new THREE.SphereGeometry(0.034, 16, 12), mEye, s * 0.085, 0.215, -0.222, 1, 1.35, 0.6);
    add(head, new THREE.SphereGeometry(0.01, 8, 6), mWhite, s * 0.085 - 0.01, 0.232, -0.243);
    add(head, new THREE.SphereGeometry(0.04, 12, 10), mBlush, s * 0.14, 0.15, -0.2, 1.4, 0.75, 0.35);
    add(head, rbox(0.075, 0.018, 0.02, 0.008, 1), mHair, s * 0.088, 0.288, -0.218).rotation.z = s * -0.12;
  }
  add(head, new THREE.TorusGeometry(0.038, 0.009, 6, 16, Math.PI), mEye, 0, 0.135, -0.232).rotation.z = Math.PI;      // smile
  // hats (the face looks toward -z); one shows at a time
  const hats = {}, hat = name => { const g = new THREE.Group(); g.visible = false; head.add(g); hats[name] = g; return g; };
  const dome = new THREE.SphereGeometry(0.268, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
  { const g = hat('beanie'), knit = M('#c4552e', 0.95), rim = M('#9e3f22', 0.95);
    add(g, dome, knit, 0, 0.25, 0.01, 1, 1.08, 1);
    add(g, new THREE.TorusGeometry(0.262, 0.045, 10, 32), rim, 0, 0.27, 0.01).rotation.x = Math.PI / 2;
    add(g, new THREE.SphereGeometry(0.075, 14, 10), M('#f3ecdc', 1), 0, 0.55, 0.01); }
  { const g = hat('cap'), blue = M('#2f6fb5', 0.7);
    add(g, dome, blue, 0, 0.26, 0.01, 1, 0.92, 1);
    add(g, new THREE.CylinderGeometry(0.19, 0.19, 0.025, 28), M('#24406e', 0.7), 0, 0.27, -0.25, 1, 1, 1.15);
    add(g, new THREE.SphereGeometry(0.03, 10, 8), blue, 0, 0.51, 0.01); }
  { const g = hat('santa'), red = M('#d8382c', 0.85), white = M('#fbf8f2', 1);
    add(g, new THREE.TorusGeometry(0.255, 0.06, 12, 32), white, 0, 0.29, 0.02).rotation.x = Math.PI / 2;
    const tip = new THREE.Group(); tip.position.set(0, 0.3, 0.03); tip.rotation.x = 0.55; g.add(tip);
    add(tip, new THREE.ConeGeometry(0.25, 0.48, 28), red, 0, 0.24, 0);
    add(tip, new THREE.SphereGeometry(0.07, 14, 10), white, 0, 0.5, 0); }
  { const g = hat('phones'), band = M('#1f2226', 0.5), cup = M('#e2453a', 0.4);
    add(g, new THREE.TorusGeometry(0.275, 0.028, 10, 36, Math.PI), band, 0, 0.22, 0.02);
    for (const s of [-1, 1]) { const c = add(g, new THREE.CylinderGeometry(0.09, 0.09, 0.07, 22), cup, s * 0.272, 0.2, 0.02); c.rotation.z = Math.PI / 2; } }
  { const g = hat('crown'), gold = M('#e7b92f', 0.3, { metalness: 0.75 });
    add(g, new THREE.CylinderGeometry(0.17, 0.155, 0.13, 24, 1, true), gold, 0, 0.47, 0.03).material.side = THREE.DoubleSide;
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; add(g, new THREE.ConeGeometry(0.035, 0.1, 10), gold, Math.sin(a) * 0.165, 0.58, 0.03 + Math.cos(a) * 0.165); }
    add(g, new THREE.SphereGeometry(0.028, 10, 8), M('#d8382c', 0.2), 0, 0.47, -0.135); }
  const arms = [], legs = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.29, 0.5, 0); torso.add(sh);
    add(sh, new THREE.CapsuleGeometry(0.075, 0.16, 6, 14), mHood, 0, -0.13, 0);
    const el = new THREE.Group(); el.position.y = -0.28; sh.add(el);
    add(el, new THREE.CapsuleGeometry(0.068, 0.13, 6, 14), mHood, 0, -0.1, 0);
    add(el, new THREE.SphereGeometry(0.072, 14, 10), mSkin, 0, -0.23, 0);
    arms.push({ s, sh, el });
    const hip = new THREE.Group(); hip.position.set(s * 0.11, -0.02, 0); hips.add(hip);
    add(hip, new THREE.CapsuleGeometry(0.088, 0.24, 6, 14), mPants, 0, -0.2, 0);
    const knee = new THREE.Group(); knee.position.y = -0.41; hip.add(knee);
    add(knee, new THREE.CapsuleGeometry(0.078, 0.22, 6, 14), mPants, 0, -0.18, 0);
    const foot = new THREE.Group(); foot.position.y = -0.38; knee.add(foot);
    add(foot, rbox(0.16, 0.12, 0.3, 0.055, 3), mShoe, 0, 0, -0.05);
    add(foot, rbox(0.165, 0.04, 0.31, 0.018, 1), mSole, 0, -0.058, -0.05);
    legs.push({ s, hip, knee, foot });
  }
  const blob = canvasTex(128, 128, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(50,34,12,.55)'); g.addColorStop(0.55, 'rgba(50,34,12,.22)'); g.addColorStop(1, 'rgba(50,34,12,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.6, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.012;
  const R = { root, body, hips, torso, head, arms, legs, shadow, run: 0, air: 0, sl: 0, sq: 0,
    mats: { hood: mHood, hoodD: mHoodD, pack: mPack, packD: mPackD }, hats, tuft, rocket, flames };
  return R;
}
const R = makeRunner(); scene.add(R.root, R.shadow);

/* ------------------------------------------------------------ gates */
const postMat = new THREE.MeshStandardMaterial({ color: C.ink, roughness: 0.45, metalness: 0.1 });
const postGeo = (() => {
  const parts = [];
  for (const g of [-1, 0, 1]) {
    for (const s of [-1, 1]) parts.push({ g: rbox(0.12, 3.15, 0.12, 0.05, 2), m: M4(g * LANE + s * 1.06, 1.575, 0), c: '#ffffff' });
    parts.push({ g: rbox(2.26, 0.12, 0.16, 0.05, 2), m: M4(g * LANE, 3.15, 0), c: '#ffffff' });
    for (const s of [-1, 1]) parts.push({ g: new THREE.CylinderGeometry(0.16, 0.2, 0.1, 16), m: M4(g * LANE + s * 1.06, 0.05, 0), c: '#ffffff' });
  }
  return merge(parts);
})();
const cardGeo = rbox(2.04, 1.02, 0.08, 0.06, 3), faceGeo = new THREE.PlaneGeometry(1.96, 0.94);
let fontReady = false;
function drawWord(gate, word) {
  const x = gate.cv.getContext('2d'), w = gate.cv.width, h = gate.cv.height;
  x.clearRect(0, 0, w, h);
  x.fillStyle = '#fffdf8'; x.fillRect(0, 0, w, h);
  x.strokeStyle = '#0f5c3e'; x.lineWidth = 6; x.beginPath(); x.roundRect(14, 14, w - 28, h - 28, 28); x.stroke();
  let fs = 150; x.font = '600 ' + fs + 'px Geist, system-ui, sans-serif';
  while (x.measureText(word).width > w - 80 && fs > 40) { fs -= 4; x.font = '600 ' + fs + 'px Geist, system-ui, sans-serif'; }
  x.font = '700 ' + fs + 'px Geist, system-ui, sans-serif'; x.fillStyle = '#141414'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(word, w / 2, h / 2 + 6);
  gate.tex.needsUpdate = true;
}
function makeRow() {
  const row = new THREE.Group(), posts = new THREE.Mesh(postGeo, postMat); posts.castShadow = true; row.add(posts);
  row.userData.gates = [-1, 0, 1].map(g => {
    const pivot = new THREE.Group(); pivot.position.set(g * LANE, 3.06, 0); row.add(pivot);
    const cardMat = new THREE.MeshStandardMaterial({ color: '#fffdf8', roughness: 0.6, emissive: '#000000' });
    const card = new THREE.Mesh(cardGeo, cardMat); card.position.y = -0.6; card.castShadow = true; pivot.add(card);
    const cv = document.createElement('canvas'); cv.width = 640; cv.height = 307;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = ANISO;
    const faceMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.32 });
    const face = new THREE.Mesh(faceGeo, faceMat); face.position.set(0, -0.6, 0.045); pivot.add(face);
    return { pivot, card, cardMat, faceMat, cv, tex, word: null, t: -1, kind: '' };
  });
  scene.add(row); return row;
}
const rows = [makeRow(), makeRow(), makeRow()];
const marker = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.36, 24), new THREE.MeshStandardMaterial({ color: '#16a06a', roughness: 0.35, emissive: '#0f5c3e', emissiveIntensity: 0.6 }));
marker.rotation.x = Math.PI; marker.castShadow = true; marker.visible = false; scene.add(marker);

/* ------------------------------------------------------------ coins and confetti */
const coinGeo = merge([{ g: new THREE.CylinderGeometry(0.3, 0.3, 0.07, 32), m: M4(0, 0, 0, Math.PI / 2), c: '#fff' },
  { g: new THREE.CylinderGeometry(0.2, 0.2, 0.1, 32), m: M4(0, 0, 0, Math.PI / 2), c: '#fff' }]);
const coinMat = new THREE.MeshStandardMaterial({ color: '#f3c234', metalness: 0.85, roughness: 0.28, emissive: '#5a3c00', emissiveIntensity: 0.25 });
const coins = [];
for (let i = 0; i < 90; i++) { const c = new THREE.Mesh(coinGeo, coinMat); c.castShadow = true; c.visible = false; c.userData = { on: false, t: -1 }; scene.add(c); coins.push(c); }
const CONF = 220, conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.1), new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), CONF);
conf.frustumCulled = false; scene.add(conf);
const cp = []; const dummy = new THREE.Object3D(), tmpC = new THREE.Color();
for (let i = 0; i < CONF; i++) { cp.push({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3() }); conf.setColorAt(i, tmpC.set(BOOKS[i % BOOKS.length])); }
function burst(x, y, z, n, colors) {
  let k = 0;
  for (let i = 0; i < CONF && k < n; i++) {
    const q = cp[i]; if (q.life > 0) continue;
    q.life = 1.4 + Math.random() * 0.6; q.p.set(x + (Math.random() - 0.5) * 1.6, y + Math.random() * 0.6, z);
    q.v.set((Math.random() - 0.5) * 6, 2.5 + Math.random() * 5, -S.speed * (1.05 + Math.random() * 0.25));
    q.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); q.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
    if (colors) conf.setColorAt(i, tmpC.set(colors[k % colors.length]));
    k++;
  }
  conf.instanceColor.needsUpdate = true;
}

/* ------------------------------------------------------------ dust, sparkles and speed lines */
const PUFF = 90, puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 1), new THREE.MeshStandardMaterial({ roughness: 1 }), PUFF);
puffs.frustumCulled = false; scene.add(puffs);
const pp = []; for (let i = 0; i < PUFF; i++) { pp.push({ life: 0, max: 1, s: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), g: 0 }); puffs.setColorAt(i, tmpC.set('#efe3c8')); }
function puff(x, y, z, n, o = {}) {
  let k = 0;
  for (let i = 0; i < PUFF && k < n; i++) {
    const q = pp[i]; if (q.life > 0) continue;
    q.max = q.life = (o.life || 0.55) * (0.7 + Math.random() * 0.6); q.s = (o.size || 1) * (0.7 + Math.random() * 0.7); q.g = o.gravity || 0;
    q.p.set(x + (Math.random() - 0.5) * (o.spread || 0.6), y + Math.random() * 0.1, z + (Math.random() - 0.5) * 0.4);
    const a = Math.random() * Math.PI * 2, sp = (o.speed || 1.6) * (0.5 + Math.random());
    q.v.set(Math.cos(a) * sp, (o.up || 0.8) * (0.5 + Math.random()), Math.sin(a) * sp * 0.5 + (o.vz || 0));
    puffs.setColorAt(i, tmpC.set(o.color || '#efe3c8')); k++;
  }
  puffs.instanceColor.needsUpdate = true;
}
const LINES = 36, lines = new THREE.InstancedMesh(new THREE.BoxGeometry(0.025, 0.025, 3), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, fog: false }), LINES);
lines.frustumCulled = false; scene.add(lines);
const lp = []; for (let i = 0; i < LINES; i++) lp.push(new THREE.Vector3(1e4, 0, 0));

/* ------------------------------------------------------------ obstacles and the heart pickup */
// low: a fallen book (jump over), bar: a ruler with a hanging note (slide under), tall: a tower of books (change lanes)
const OBH = { low: 0.5, bar: 0.18, tall: 0.85 };                       // half-depth of each obstacle along the road
const obGeos = { low: [], bar: [], tall: [] };
seed = 777;
for (const c of ['#c4552e', '#2f6fb5', '#7b5ea7']) {
  const p = []; book(p, 0, 0, 0, 2.1, 0.56, 0.95, 0, c);
  p.push({ g: rbox(0.07, 0.44, 0.012, 0.004, 1), m: M4(0.55, 0.3, 0.484), c: '#e7c15a' });       // bookmark ribbon
  obGeos.low.push(merge(p));
}
for (const note of ['#f4a7b9', '#f7e27c']) {
  const p = [];
  for (const s of [-1, 1]) {
    p.push({ g: new THREE.CylinderGeometry(0.12, 0.12, 0.22, 16), m: M4(s * 1.12, 0.11, 0), c: '#ec8f9e' });
    p.push({ g: new THREE.CylinderGeometry(0.125, 0.125, 0.14, 16), m: M4(s * 1.12, 0.29, 0), c: '#c9c5ba' });
    p.push({ g: new THREE.CylinderGeometry(0.12, 0.12, 2.3, 6), m: M4(s * 1.12, 1.51, 0, 0, Math.PI / 6), c: '#f2c230' });
    p.push({ g: new THREE.ConeGeometry(0.12, 0.4, 6), m: M4(s * 1.12, 2.86, 0, 0, Math.PI / 6), c: '#f0d2a4' });
    p.push({ g: new THREE.ConeGeometry(0.04, 0.13, 6), m: M4(s * 1.12, 3.0, 0, 0, Math.PI / 6), c: '#3a3a3a' });
  }
  p.push({ g: rbox(2.5, 0.28, 0.1, 0.03, 2), m: M4(0, 1.32, 0), c: '#efc867' });                  // the ruler
  for (let i = 0; i <= 24; i++) { const h = i % 5 ? 0.07 : 0.13; p.push({ g: new THREE.BoxGeometry(0.014, h, 0.012), m: M4(-1.2 + i * 0.1, 1.46 - h / 2, 0.052), c: '#5b4a2a' }); }
  p.push({ g: rbox(2.04, 1.06, 0.04, 0.03, 2), m: M4(0, 2.03, -0.02, 0, 0, 0.015), c: note });     // the note hanging above it
  p.push({ g: rbox(0.5, 0.13, 0.05, 0.02, 1), m: M4(0, 2.55, 0.01, 0, 0, -0.04), c: '#f7f3ea' });
  const arrow = note === '#f4a7b9' ? '#b8476a' : '#a07d12';
  p.push({ g: rbox(0.13, 0.46, 0.02, 0.03, 1), m: M4(0, 2.12, 0.012), c: arrow });
  p.push({ g: rbox(0.13, 0.4, 0.02, 0.03, 1), m: M4(-0.11, 1.9, 0.012, 0, 0, 0.8), c: arrow });
  p.push({ g: rbox(0.13, 0.4, 0.02, 0.03, 1), m: M4(0.11, 1.9, 0.012, 0, 0, -0.8), c: arrow });
  obGeos.bar.push(merge(p));
}
for (let v = 0; v < 3; v++) {
  const p = []; let y = 0;
  for (let i = 0; i < 5; i++) { const h = srand(0.46, 0.6); book(p, srand(-0.08, 0.08), y, srand(-0.08, 0.08), srand(1.95, 2.2), h, srand(1.4, 1.7), srand(-0.14, 0.14) + (i % 2 ? Math.PI : 0), spick(['#2f6fb5', '#0f5c3e', '#3a8f8a', '#2b3a55', '#7b5ea7', '#c4552e'])); y += h; }
  obGeos.tall.push(merge(p));
}
const OBS = [];
for (const [kind, n] of [['low', 14], ['bar', 10], ['tall', 14]]) for (let i = 0; i < n; i++) {
  const m = new THREE.Mesh(obGeos[kind][i % obGeos[kind].length], sceneryMat); m.castShadow = m.receiveShadow = true; m.visible = false;
  m.userData = { kind, on: false, k: -1, hit: false, v: new THREE.Vector3(), w: new THREE.Vector3() }; scene.add(m); OBS.push(m);
}
function spawnOb(kind, lane, z) {
  const m = OBS.find(o => o.userData.kind === kind && !o.userData.on); if (!m) return;
  m.position.set((lane - 1) * LANE, 0, z); m.rotation.set(0, kind === 'low' ? (Math.random() - 0.5) * 0.14 + (Math.random() < 0.5 ? Math.PI : 0) : 0, 0);
  m.visible = true; Object.assign(m.userData, { on: true, k: -1, hit: false });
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
// power-ups: a magnet pulls coins in for 10 seconds, a book shield takes one hit, think time slows the next gate down
const PW_KINDS = ['magnet', 'shield', 'think'];
const PW = (() => {
  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.4 }, o));
  const add = (g, geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  const out = {}, glowGeo = new THREE.TorusGeometry(0.62, 0.035, 8, 40);
  const make = (kind, glow, build) => {
    const g = new THREE.Group(); build(g);
    add(g, glowGeo, new THREE.MeshBasicMaterial({ color: glow, transparent: true, opacity: 0.55 }));
    g.visible = false; g.userData = { kind, on: false, t: -1 }; scene.add(g); out[kind] = g;
  };
  make('magnet', '#ff8a7a', g => {
    const red = M('#d8382c', { roughness: 0.35 }), steel = M('#dfe3e8', { metalness: 0.7, roughness: 0.25 });
    add(g, new THREE.TorusGeometry(0.24, 0.1, 14, 28, Math.PI), red, 0, 0.06, 0);
    for (const s of [-1, 1]) { add(g, new THREE.CylinderGeometry(0.1, 0.1, 0.2, 18), red, s * 0.24, -0.04, 0); add(g, new THREE.CylinderGeometry(0.1, 0.1, 0.13, 18), steel, s * 0.24, -0.2, 0); }
  });
  make('shield', '#8cc8ff', g => {
    add(g, rbox(0.56, 0.74, 0.16, 0.04, 2), M('#2f6fb5', { roughness: 0.5 }));
    add(g, rbox(0.5, 0.68, 0.12, 0.02, 1), M('#f3ecdc', { roughness: 0.9 }), 0.035, 0, 0);
    add(g, new THREE.CylinderGeometry(0.13, 0.13, 0.03, 24), M('#e7c15a', { metalness: 0.6, roughness: 0.3 }), 0, 0.04, -0.09).rotation.x = Math.PI / 2;
  });
  make('think', '#b9a6ff', g => {
    const wood = M('#8a5a2b', { roughness: 0.7 }), glass = M('#cfe9f5', { transparent: true, opacity: 0.55, roughness: 0.1 }), sand = M('#e7c15a', { roughness: 0.8 });
    for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.24, 0.24, 0.06, 20), wood, 0, s * 0.33, 0);
    add(g, new THREE.ConeGeometry(0.2, 0.3, 20), glass, 0, 0.15, 0).rotation.x = Math.PI;
    add(g, new THREE.ConeGeometry(0.2, 0.3, 20), glass, 0, -0.15, 0);
    add(g, new THREE.ConeGeometry(0.15, 0.13, 20), sand, 0, -0.235, 0);
    for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.025, 0.025, 0.66, 8), wood, s * 0.2, 0, 0.04);
  });
  return out;
})();
const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshStandardMaterial({ color: '#a8d6ff', transparent: true, opacity: 0.17, roughness: 0.15,
  emissive: '#3f8fe0', emissiveIntensity: 0.35, depthWrite: false }));
bubble.visible = false; scene.add(bubble);
function placePw(kind, lane, z) {
  const p = PW[kind]; if (!p || p.userData.on) return false;
  p.position.set((lane - 1) * LANE, 1.15, z); p.visible = true; p.scale.setScalar(1); Object.assign(p.userData, { on: true, t: -1 }); return true;
}
function freeCoin() { return coins.find(c => !c.userData.on); }
function coinAt(x, y, z) { const c = freeCoin(); if (!c) return; c.position.set(x, y, z); c.visible = true; c.scale.setScalar(1); Object.assign(c.userData, { on: true, t: -1, y0: y }); }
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
function tone(f, d, type, vol, when, slide) {
  if (!soundOn()) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
    const t = actx.currentTime + (when || 0), o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.07, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + 0.02);
  } catch (e) { }
}
function noise(d, f0, f1, vol, type) {
  if (!soundOn()) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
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
  score: 0, coins: 0, right: 0, wrong: 0, streak: 0, bestStreak: 0, hearts: 3, nextGate: -70, shake: 0, missed: {}, lv: 1, inv: 0, secNo: 0, prevLane: 1, slowT: 0, dieT: 0,
  again: [], daily: false };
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
    g.pivot.rotation.set(0, 0, 0); g.pivot.position.y = 3.06; g.pivot.scale.setScalar(1); g.cardMat.color.set('#fffdf8'); g.cardMat.emissive.set('#000000'); g.faceMat.emissiveIntensity = 0.32;
    drawWord(g, r.words[k].w);
  });
}
function resetWorld() {
  Object.assign(S, { z: 0, x: 0, vx: 0, lane: 1, y: 0, vy: 0, slide: 0, speed: START_SPEED, phase: 0, score: 0, coins: 0, right: 0, wrong: 0,
    streak: 0, bestStreak: 0, hearts: 3, nextGate: -72, shake: 0, missed: {}, inv: 0, secNo: 0, prevLane: 1, slowT: 0, dieT: 0, chance: false, lastMissed: -1,
    again: [], mag: 0, shield: false, think: false, thinkOn: 0, slowMo: 0, counted: false });
  Object.values(PW).forEach(p => { p.visible = false; p.userData.on = false; });
  rows.forEach(r => { r.visible = false; r.userData.z = 1e9; r.userData.done = true; });
  coins.forEach(c => { c.visible = false; c.userData.on = false; });
  OBS.forEach(o => { o.visible = false; o.userData.on = false; }); heartP.visible = false; heartP.userData.on = false;
  R.fall = 0; R.trip = 0; R.root.visible = true;
  segs.forEach((g, i) => { g.position.z = SEG - i * SEG; });
  camera.position.set(0, 3, 5.4); chase.set(0, 3, 5.4); look.set(0, 1.6, -10); far.position.z = 0; S.shown = 0; S.near = null;
  buildDeck();
  buildSection(-22, S.nextGate + 18);
  placeRow(rows[0], S.nextGate); S.nextGate -= GATE_GAP;         // the first gates are already standing on the start screen
}

/* ------------------------------------------------------------ input */
function move(d) {
  if (S.mode !== 'run') return;
  const l = clamp(S.lane + d, 0, 2); if (l !== S.lane) { S.prevLane = S.lane; S.lane = l; SFX.lane(); }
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
  shield: '<svg viewBox="0 0 24 24"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19"/></svg>',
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
    '<div class="wr-score"><span class="cap">Score</span><b class="mono" id="score">0</b></div>' +
    '<div class="wr-coin"><i></i><b class="mono" id="coins">0</b></div>' +
    '<button class="wr-ic" id="pauseBtn" aria-label="Pause">' + ICON.pause + '</button>' +
    '<button class="wr-ic" id="sndBtn" data-snd type="button"></button></div>' +
    '<div class="wr-prompt" id="prompt"><span class="cap" id="pcap">Find the word</span><b id="ptext"></b>' +
    '<div class="wr-opts" id="opts"><span></span><span></span><span></span></div><span class="wr-pbar"><i id="pbar"></i></span></div>' +
    '<div class="wr-streak" id="streak"></div><div class="wr-tip" id="tip"></div><div class="wr-pw" id="pw"></div></div>' +
    '<div class="wr-pops" id="pops"></div><div class="wr-count" id="count"></div>';
}
let PICK = 1;                                      // the level picked for a free run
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
  return '<div class="wr-sheet" id="startSheet"><div class="wr-sheet-in">' +
    '<span class="cap">Vocabulary · game</span><h1>Word Run</h1>' + modes +
    (day ? '<p>Everyone gets the same road and the same words today. The words get harder as you go.</p>' +
        '<div class="wr-dayme">' + (dm ? '<b class="mono">#' + dm.pos + '</b> of ' + db.n + ' today · your best <b class="mono">' + fmt(dm.score) + '</b>'
          : db && db.n ? db.n + (db.n === 1 ? ' student has' : ' students have') + ' played today. Your turn.' : 'Nobody has played today yet. Be the first.') + '</div>'
      : '<p>A meaning appears at the top. Three gates, three words. Run through the right one. Harder words score more.</p>' +
        '<div class="wr-lv" role="radiogroup" aria-label="Level">' + [1, 2, 3].map(lv).join('') + '</div>') +
    (GUEST ? '<p class="wr-lvnote" id="lvNote" hidden></p>' : '') + streak +
    '<div class="wr-keys"><span><kbd>←</kbd><kbd>→</kbd> lanes</span><span><kbd>↑</kbd> jump</span><span><kbd>↓</kbd> slide</span><span class="wr-touch">or swipe</span></div>' +
    '<button class="wr-go" id="goBtn">' + ICON.play + (day ? 'Run today’s road' : 'Run') + '</button>' +
    '<div class="wr-foot"><span id="wrBest">' + footText(best) + '</span>' +
    (me || GUEST ? '<button class="wr-looksb" id="looksBtn" type="button"><i class="wr-ci"></i>' + (me ? '<b class="mono">' + fmt(ME.coins || 0) + '</b>' : '') + 'Looks</button>' : '') +
    '</div></div></div>';
}
function footText(best) {
  const me = BOARD && BOARD.me; if (me) best = Math.max(best, me.score);      // a new phone still shows this week's run
  return (best ? 'Best <b class="mono">' + fmt(best) + '</b>' : 'No best yet') + (me ? ' · <b class="mono">#' + me.pos + '</b> this week' : '');
}
function render() {
  app.innerHTML = hudHtml() + startHtml();
  app.className = 'wr is-idle';
  document.querySelectorAll('[data-snd]').forEach(paintSnd);
}
// the start screen again, with what came back from the server
function refreshStart() {
  if (S.mode !== 'idle' || SHOP.open) return;
  const sh = $('startSheet'); if (sh) sh.outerHTML = startHtml();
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
function setLook(l, save) { LOOK = wornFrom(l); applyLook(LOOK); if (save) set(LKEY, JSON.stringify(LOOK)); }
function applyLook(l) {
  const hood = lookOf(l.hood) || LOOKS.hood[0], pack = lookOf(l.pack) || LOOKS.pack[0], hat = String(l.hat).split(':')[1];
  R.mats.hood.color.set(hood[3]); R.mats.hoodD.color.set(hood[3]).multiplyScalar(0.78);
  const rocket = pack[0] === 'rocket';
  R.mats.pack.color.set(pack[3]); R.mats.packD.color.set(pack[3]).multiplyScalar(0.8);
  R.mats.pack.metalness = rocket ? 0.6 : 0; R.mats.pack.roughness = rocket ? 0.3 : 0.55; R.rocket.visible = rocket;
  for (const k in R.hats) R.hats[k].visible = k === hat;
  R.tuft.visible = hat === 'none' || hat === 'phones';
}
function coinsLeft() { return ME ? ME.coins || 0 : 0; }
function shopHtml() {
  const tab = SHOP.tab, sel = SHOP.sel || LOOK[tab];
  const item = it => { const id = tab + ':' + it[0], worn = LOOK[tab] === id, own = owns(id);
    return '<button type="button" class="wr-item" data-item="' + id + '" aria-pressed="' + (id === sel) + '">' +
      (tab === 'hat' ? '<span class="wr-hico">' + HAT_ICON[it[0]] + '</span>' : '<span class="wr-sw' + (it[0] === 'rocket' ? ' rocket' : '') + '" style="background:' + it[3] + '"></span>') +
      '<b>' + esc(it[1]) + '</b><small>' + (worn ? 'Wearing' : own ? 'Yours' : '<i class="wr-ci"></i>' + fmt(it[2])) + '</small></button>'; };
  return '<div class="wr-sheet wr-shop" id="shopSheet"><div class="wr-sheet-in">' +
    '<div class="wr-shead"><h2>Looks</h2><span class="wr-wallet" aria-label="Coins"><i class="wr-ci"></i><b class="mono">' + fmt(coinsLeft()) + '</b></span></div>' +
    '<div class="wr-tabs" role="tablist">' + [['hood', 'Hoodie'], ['hat', 'Hat'], ['pack', 'Bag']].map(([k, n]) =>
      '<button role="tab" type="button" data-tab="' + k + '" aria-selected="' + (k === tab) + '">' + n + '</button>').join('') + '</div>' +
    '<div class="wr-items">' + LOOKS[tab].map(item).join('') + '</div>' +
    '<div class="wr-sact">' + shopAct(sel) + '</div>' +
    '<button class="wr-link" type="button" id="shopDone">Done</button></div></div>';
}
function shopAct(sel) {
  const it = lookOf(sel), own = owns(sel);
  if (SHOP.msg) return '<p class="wr-smsg">' + esc(SHOP.msg) + '</p>';
  if (LOOK[SHOP.tab] === sel) return '<button class="wr-go is-done" type="button" disabled>Wearing it</button>';
  if (own) return '<button class="wr-go" type="button" id="wearBtn">Wear it</button>';
  const need = it[2] - coinsLeft();
  return need > 0 ? '<button class="wr-go is-done" type="button" disabled>' + fmt(need) + ' more coins needed</button>'
    : '<button class="wr-go" type="button" id="buyBtn">Buy for <i class="wr-ci"></i>' + fmt(it[2]) + '</button>';
}
function openShop() {
  if (GUEST) { guestNote('Log in to keep your coins and buy looks for the runner.'); return; }
  if (!ME) return;
  SHOP.open = true; SHOP.tab = SHOP.tab || 'hood'; SHOP.sel = LOOK[SHOP.tab]; SHOP.msg = '';
  const sh = $('startSheet'); if (sh) sh.hidden = true;
  const old = $('shopSheet'); if (old) old.remove();
  app.insertAdjacentHTML('beforeend', shopHtml()); app.classList.add('is-shop');
}
function paintShop() { const el = $('shopSheet'); if (el) { el.outerHTML = shopHtml(); } applyLook(Object.assign({}, LOOK, { [SHOP.tab]: SHOP.sel || LOOK[SHOP.tab] })); }
function closeShop() {
  SHOP.open = false; SHOP.sel = null; applyLook(LOOK);
  const el = $('shopSheet'); if (el) el.remove(); app.classList.remove('is-shop');
  const sh = $('startSheet'); if (sh) { sh.outerHTML = startHtml(); }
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
  const el = $('pw'); if (!el) return;
  el.innerHTML = (S.mag > 0 ? '<span class="wr-pwc mag">' + ICON.magnet + 'Magnet<i><b id="magBar"></b></i></span>' : '') +
    (S.shield ? '<span class="wr-pwc sh">' + ICON.shield + 'Shield</span>' : '') +
    (S.think ? '<span class="wr-pwc th' + (S.thinkOn ? ' on' : '') + '">' + ICON.think + (S.thinkOn ? 'Think time' : 'Think time next gate') + '</span>' : '');
}
function streakOpen() { return signedIn() && V2 && !!(ME && ME.streak) && !ME.streak.done && !S.counted; }
const $ = id => document.getElementById(id);
function hud() {
  $('score').textContent = fmt(Math.floor(S.score)); $('coins').textContent = S.coins;
  [...$('hearts').children].forEach((h, k) => h.classList.toggle('off', k >= S.hearts));
  const st = $('streak'); st.textContent = S.streak >= 2 ? 'Streak ×' + S.streak : ''; st.classList.toggle('on', S.streak >= 2);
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
  } else if (!on && S.mode === 'paused') { S.mode = 'run'; app.classList.remove('is-paused'); const ov = $('pauseOv'); if (ov) ov.remove(); }
}
function start() {
  if (SHOP.open) closeShop();
  S.daily = MODE === 'day' && V2 && signedIn(); S.lv = S.daily ? 0 : PICK;
  roadR = S.daily ? mulberry(hashStr('road:' + todayKey())) : Math.random;
  wordR = S.daily ? mulberry(hashStr('words:' + todayKey())) : Math.random;
  resetWorld(); V.load(); snapWant = true;
  app.className = 'wr is-count'; const sh = $('startSheet'); if (sh) sh.remove();
  const end = $('endSheet'); if (end) end.remove();
  hud(); paintPw(); S.mode = 'count';
  let n = 3; const c = $('count');
  const step = () => {
    if (n === 0) { c.innerHTML = '<span class="go">Go!</span>'; SFX.go(); S.mode = 'run'; app.className = 'wr is-run'; setTimeout(() => { c.innerHTML = ''; }, 600); return; }
    c.innerHTML = '<span>' + n + '</span>'; SFX.count(); n--; setTimeout(step, 620);
  };
  step();
}
function finish() {
  if (S.mode === 'over') return;
  S.mode = 'over'; V.save(); SFX.end();
  const r = { score: Math.floor(S.score), right: S.right, dist: Math.floor(-S.z), coins: S.coins, streak: S.bestStreak, lv: S.lv, daily: S.daily };
  S.mag = 0; S.shield = false; S.think = false; paintPw();
  r.nb = V.setBest('run', r.score) && r.score > 0;
  r.missed = Object.keys(S.missed).map(i => WORDS[+i]).filter(Boolean);
  LAST = r; app.className = 'wr is-over';
  if (GUEST) keepGuest(r);
  endCard(r);
}
// The end card. Signed in: the run goes on this week's board (sent: it already went, after logging in on this page).
// Guests: where it would land, and the way to log in.
function endCard(r, sent) {
  const old = $('endSheet'); if (old) old.remove();
  const board = signedIn(), miss = board || GUEST ? r.missed.slice(0, 3) : r.missed;
  const el = document.createElement('div'); el.className = 'wr-sheet wr-end'; el.id = 'endSheet';
  el.innerHTML = '<div class="wr-sheet-in"><span class="cap">' + (r.daily ? 'Today’s Run' : LVN[r.lv] + ' words') + ' · run over</span>' +
    '<div class="wr-big mono">' + fmt(r.score) + '</div>' + (r.nb ? '<span class="wr-nb">New best!</span>' : '<span class="wr-pb mono">Best ' + fmt(V.best('run')) + '</span>') +
    '<div class="wr-stats"><div><b class="mono">' + r.right + '</b><span>right words</span></div><div><b class="mono">' + r.streak + '</b><span>best streak</span></div>' +
    '<div><b class="mono">' + r.coins + '</b><span>coins</span></div><div><b class="mono">' + fmt(r.dist) + ' m</b><span>distance</span></div></div>' +
    (board ? '<div class="wr-week" id="wrWeek"><div class="wr-wh"><b>' + (r.daily ? 'Today’s Run' : 'This week') + '</b><span id="wrWeekPos"></span></div>' +
      '<p class="wr-wait">Putting your run on the board…</p></div><div class="wr-after" id="wrAfter" hidden></div>' : '') +
    (GUEST ? '<p class="wr-guest" id="wrGuest">Log in to keep your score and join this week’s board.</p>' +
      (ACC && ACC.google ? '<button class="wr-gb dark" type="button" data-acct="google"><span class="g-ico" aria-hidden="true"></span>Continue with Google</button>' : '') +
      '<button class="wr-gb light" type="button" data-acct="login"><span class="tg-ico" aria-hidden="true"></span>Log in with Telegram</button>' : '') +
    (miss.length ? '<div class="wr-miss"><span class="cap">Words to review</span>' + miss.map(w => '<p><b>' + esc(w.w) + '</b> ' + esc(short(w.m)) + '</p>').join('') +
      (r.missed.length > miss.length ? '<p class="wr-more">and ' + (r.missed.length - miss.length) + ' more</p>' : '') + '</div>' : '') +
    (GUEST ? '<button class="wr-link wr-again" type="button" id="againBtn">Run again as a guest</button>'
      : '<div class="wr-btns"><button class="wr-go" id="againBtn">' + ICON.play + 'Run again</button>' +
        (board ? '<button class="wr-share" type="button" id="shareBtn">' + ICON.share + 'Share</button>' : '') + '</div>' +
        '<a class="wr-link" href="vocab.html">Back to Vocabulary</a>') + '</div>';
  app.appendChild(el);
  if (board) {
    const prev = r.daily ? (ME && ME.day && ME.day.me ? ME.day.me.pos : 0) : BOARD && BOARD.me ? BOARD.me.pos : 0;
    (sent ? Promise.resolve(BOARD) : sendRun(r)).then(b => { paintWeek(r, r.daily ? b && b.day : b, prev); paintAfter(r, b); },
      () => { const w = $('wrWeek'); if (w) w.remove(); });
  }
  if (GUEST && r.score > 0) rpc('wr_place', { p_score: r.score }).then(p => {
    const g = $('wrGuest'); if (g && p && p.pos) g.innerHTML = 'That would be <b>#' + p.pos + ' this week</b>. Log in to keep your score and join the board.';
  }, () => { });
}
function paintWeek(r, b, prev) {
  const w = $('wrWeek'); if (!w) return;
  const me = b && b.me; if (!me) { w.remove(); return; }
  const head = '#' + me.pos + ' of ' + b.n + (prev && me.pos < prev ? ' · up ' + (prev - me.pos) : '');
  const rows = (b.top || []).slice(0, 3);
  if (!rows.some(x => x.me)) rows.push({ pos: me.pos, score: me.score, me: true });
  const first = n => esc(String(n).split(' ')[0]);
  const when = r.daily ? 'today' : 'this week';
  let note = r.score < me.score ? 'Your best ' + when + ' is ' + fmt(me.score) + '. ' : '';
  note += b.above ? fmt(b.above.score - me.score + 1) + ' more to pass ' + (b.above.name ? first(b.above.name) : 'the next student') + '. ' : 'You’re first ' + when + '. ';
  w.innerHTML = '<div class="wr-wh"><b>' + (r.daily ? 'Today’s Run' : 'This week') + '</b><span>' + head + '</span></div><ol>' + rows.map(x =>
    '<li' + (x.me ? ' class="is-me"' : '') + '><span class="wr-p' + (x.pos <= 3 ? ' p' + x.pos : '') + '">' + x.pos + '</span><span class="wr-n">' +
    (x.me ? 'You' : x.name ? esc(x.name) : 'Hidden student') + '</span><b class="mono">' + fmt(x.score) + '</b></li>').join('') + '</ol>' +
    '<small>' + note + (r.daily ? 'A new road tomorrow.' : 'The board starts over on Monday.') + '</small>';
}
// under the board: the streak, and the coins to spend
function paintAfter(r, b) {
  const el = $('wrAfter'); if (!el || !V2 || !b || b.coins == null) return;
  const st = b.streak || {}, bits = [];
  if (r.right >= 10 && st.done) bits.push('<p class="wr-chip fire">' + ICON.flame + 'Today counts for your streak' + (st.streak ? ' · ' + st.streak + ' day' + (st.streak === 1 ? '' : 's') : '') + '</p>');
  else if (!st.done) bits.push('<p class="wr-chip">' + ICON.flame + 'Get 10 words right in one run and today counts for your streak.</p>');
  bits.push('<button class="wr-chip coin" type="button" id="toLooks"><i class="wr-ci"></i><b class="mono">' + fmt(b.coins) + '</b>coins · Spend them on looks</button>');
  el.innerHTML = bits.join(''); el.hidden = false;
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
  if (S.mode === 'idle') { const sh = $('startSheet'); if (sh) sh.outerHTML = startHtml(); }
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
  if (t.closest('#looksBtn')) { openShop(); return; }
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
const camPos = new THREE.Vector3(0, 3.4, 7), camLook = new THREE.Vector3(0, 1, -8), look = new THREE.Vector3();
const chase = new THREE.Vector3(0, 3, 5.4), orbit = new THREE.Vector3(), orbitLook = new THREE.Vector3(), lookNow = new THREE.Vector3();
function judge(row) {
  const ud = row.userData, lane = clamp(Math.round(S.x / LANE) + 1, 0, 2), ok = lane === ud.answer, g = ud.gates[lane], right = ud.gates[ud.answer];
  ud.done = true; ud.sink = 0;
  if (S.thinkOn === ud.id) { S.think = false; S.thinkOn = 0; paintPw(); }
  V.record(ud.target.i, ok);
  if (ok) {
    S.right++; S.streak++; S.bestStreak = Math.max(S.bestStreak, S.streak);
    const pts = PTS[ud.target.l || S.lv] * Math.min(5, 1 + Math.floor(S.streak / 3)); S.score += pts;
    g.t = 0; g.kind = 'right'; SFX.right(); pop('+' + pts, 'good');
    if (ud.again) setTimeout(() => pop('Got it this time', 'chip'), 420);
    else if (S.right === 10 && streakOpen()) { S.counted = true; setTimeout(() => pop('10 words: today counts for your streak', 'chip'), 420); }
    burst(g.pivot.position.x, 1.6, S.z - 1.5, 80, ['#0f5c3e', '#2fb37a', '#e7c15a', '#ffffff', '#2f6fb5']);
  } else {
    S.wrong++; S.streak = 0; S.hearts--; S.missed[ud.target.i] = 1; S.lastMissed = ud.target.i; S.shake = 1;
    S.again = S.again.filter(a => a.i !== ud.target.i); S.again.push({ i: ud.target.i, due: rowId + 1 });
    g.t = 0; g.kind = 'wrong'; right.t = 0; right.kind = 'show'; SFX.wrong(); pop(ud.target.w + ' was the word', 'bad');
    try { if (navigator.vibrate) navigator.vibrate(80); } catch (e) { }
  }
  hud();
  if (S.hearts <= 0) lastChance();
}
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
function knock(o) {
  const u = o.userData; u.k = 0;
  u.v.set((o.position.x - S.x) * 2 + (Math.random() - 0.5) * 3, 5 + Math.random() * 2, -(S.speed + 7));
  u.w.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 8);
}
function crash(o) {
  knock(o);
  if (S.inv > 0) return;
  if (S.shield) {
    S.shield = false; S.inv = 0.8; S.shake = 0.5; SFX.shield(); pop('The shield took it', 'chip'); paintPw();
    puff(S.x, 1, S.z - 0.4, 16, { color: '#8cc8ff', size: 0.5, speed: 3.4, up: 2, life: 0.5 });
    return;
  }
  puff(o.position.x, 0.3, o.position.z + 0.6, 14, { speed: 3, up: 2, size: 1.4, life: 0.8, spread: 1.6 });
  S.hearts--; S.inv = 1.6; S.shake = 1.2; R.trip = 1; S.speed = Math.max(START_SPEED * 0.8, S.speed * 0.7);
  SFX.crash(); pop('Ouch!', 'bad'); try { if (navigator.vibrate) navigator.vibrate([60, 40, 60]); } catch (e) { }
  S.lastMissed = -1; hud();
  if (S.hearts <= 0) lastChance();
}
function collide() {
  const sliding = S.slide > 0 && S.y < 0.05;
  for (const o of OBS) {
    const u = o.userData; if (!u.on || u.k >= 0) continue;
    if (o.position.z > S.z + 14) { u.on = false; o.visible = false; continue; }
    if (!tipsSeen[u.kind] && o.position.z < S.z && S.z - o.position.z < 22 && Math.abs(o.position.x - S.x) < 1.3) showTip(u.kind);
    if (u.hit) continue;
    const dz = Math.abs(o.position.z - S.z), dx = Math.abs(o.position.x - S.x);
    if (dz > OBH[u.kind] + 0.3 || dx > 1.3) continue;
    const hit = u.kind === 'low' ? S.y < 0.5 : u.kind === 'bar' ? !sliding : true;
    if (!hit) continue;
    u.hit = true;
    const obLane = Math.round(o.position.x / LANE) + 1;
    if (dx > 0.6 && obLane === S.lane && obLane !== S.prevLane) {             // clipped it from the side while changing lanes: bounce back
      S.lane = S.prevLane; S.vx *= -0.4; S.shake = 0.5; R.trip = 0.45; SFX.bump(); u.hit = false; continue;
    }
    crash(o);
  }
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
    S.speed = Math.min(MAX_SPEED, S.speed + dt * 0.09);
    S.z -= S.speed * dt; S.score += S.speed * dt * 0.5; S.phase += dt * S.speed * 0.6;
    // lanes on a critically damped spring
    const tx = (S.lane - 1) * LANE, k = 190; S.vx += (k * (tx - S.x) - 2 * Math.sqrt(k) * S.vx) * dt; S.x += S.vx * dt;
    if (S.y > 0 || S.vy > 0) { S.vy -= 27 * dt; S.y += S.vy * dt; if (S.y <= 0) { S.y = 0; S.vy = 0; R.sq = 1; puff(S.x, 0.05, S.z, 9, { speed: 2.2, up: 0.6 }); SFX.land(); } }
    if (S.slide > 0) { S.slide -= dt; if (S.y < 0.05 && Math.random() < 0.6) puff(S.x, 0.05, S.z + 0.4, 1, { speed: 0.8, up: 0.5, vz: 2 }); }
    if (S.inv > 0) S.inv -= dt;
    if (S.mag > 0) { S.mag -= dt; const mb = $('magBar'); if (mb) mb.style.transform = 'scaleX(' + Math.max(0, S.mag / 10).toFixed(3) + ')'; if (S.mag <= 0) { S.mag = 0; paintPw(); } }
    collide();
    // gates: spawn ahead, judge on pass, show the nearest prompt
    while (S.nextGate > S.z - 190) {
      const free = rows.find(r => !r.visible || r.userData.z > S.z + 20);
      if (!free) break;
      buildSection(S.nextGate + GATE_GAP - 14, S.nextGate + 18);
      placeRow(free, S.nextGate); S.nextGate -= GATE_GAP;
    }
    let near = null;
    for (const r of rows) {
      if (!r.visible) continue;
      if (!r.userData.done && S.z < r.userData.z) judge(r);
      if (!r.userData.done && (!near || r.userData.z > near.userData.z)) near = r;
      if (r.userData.z > S.z + 25) r.visible = false;
    }
    const pr = $('prompt');
    S.near = near && near.userData.z - S.z > -PROMPT_AT ? near : null;
    if (S.near) {
      const d = near.userData.z - S.z;
      if (S.shown !== near.userData.id) {                     // a new row: meaning plus its three words, left to right like the gates
        S.shown = near.userData.id;
        $('ptext').textContent = short(near.userData.target.m);
        $('pcap').textContent = near.userData.again ? 'Back again · find the word' : 'Find the word'; pr.classList.toggle('again', near.userData.again);
        [...$('opts').children].forEach((el, k) => { el.textContent = near.userData.gates[k].word.w; });
        pr.classList.remove('in'); void pr.offsetWidth; pr.classList.add('in');
      }
      [...$('opts').children].forEach((el, k) => el.classList.toggle('on', k === S.lane));
      pr.classList.add('on'); $('pbar').style.transform = 'scaleX(' + clamp(1 + d / PROMPT_AT, 0, 1).toFixed(3) + ')';
    } else pr.classList.remove('on');
    // coins
    for (const c of coins) {
      if (!c.userData.on) continue;
      if (S.mag > 0 && c.userData.t < 0 && c.position.z < S.z + 1 && c.position.z > S.z - 16 && Math.abs(c.position.x - S.x) < 7.5) {
        const k = 1 - Math.exp(-8 * dt); c.position.x += (S.x - c.position.x) * k; c.position.y += (S.y + 1 - c.position.y) * k; c.position.z += (S.z - c.position.z) * k;
      }
      if (c.userData.t < 0 && Math.abs(c.position.z - S.z) < 0.8 && Math.abs(c.position.x - S.x) < 1 && Math.abs(c.position.y - (S.y + 1)) < 1.1) { c.userData.t = 0; S.coins++; S.score += 10; SFX.coin(); hud(); puff(c.position.x, c.position.y, c.position.z - 0.6, 5, { color: '#ffd84a', size: 0.28, speed: 2.4, up: 2.2, life: 0.35, vz: -S.speed * 0.9 }); }
      if (c.position.z > S.z + 12) { c.userData.on = false; c.visible = false; }
    }
    const hp = heartP.userData;
    if (hp.on && hp.t < 0 && Math.abs(heartP.position.z - S.z) < 0.9 && Math.abs(heartP.position.x - S.x) < 1 && S.y < 1.8) {
      hp.t = 0; puff(heartP.position.x, 1.2, heartP.position.z - 0.6, 10, { color: '#ff7a6b', size: 0.5, speed: 2.6, up: 2.4, life: 0.5, vz: -S.speed * 0.9 }); S.hearts = Math.min(3, S.hearts + 1); SFX.heart(); pop('+1 heart', 'heart'); hud();
    }
    if (hp.on && heartP.position.z > S.z + 12) { hp.on = false; heartP.visible = false; }
    for (const k of PW_KINDS) {
      const p = PW[k], u = p.userData; if (!u.on || u.t >= 0) continue;
      if (Math.abs(p.position.z - S.z) < 0.9 && Math.abs(p.position.x - S.x) < 1 && S.y < 1.8) {
        u.t = 0; getPw(k); puff(p.position.x, 1.2, p.position.z - 0.6, 12, { color: k === 'magnet' ? '#ff8a7a' : k === 'shield' ? '#8cc8ff' : '#b9a6ff', size: 0.45, speed: 2.8, up: 2.4, life: 0.5, vz: -S.speed * 0.9 });
      } else if (p.position.z > S.z + 12) { u.on = false; p.visible = false; }
    }
    $('score').textContent = fmt(Math.floor(S.score));
  }
  // knocked-over obstacles tumble away
  for (const o of OBS) {
    const u = o.userData; if (!u.on || u.k < 0) continue;
    u.k += dt; u.v.y -= 22 * dt; o.position.addScaledVector(u.v, dt); o.rotation.x += u.w.x * dt; o.rotation.y += u.w.y * dt; o.rotation.z += u.w.z * dt;
    if (u.k > 1.6) { u.on = false; o.visible = false; }
  }
  if (heartP.userData.on) {
    const hp = heartP.userData; heartP.rotation.y = S.t * 2.4; heartP.position.y = (hp.t < 0 ? 1.15 + Math.sin(S.t * 3) * 0.12 : heartP.position.y);
    if (hp.t >= 0) { hp.t += dt; heartP.position.z = S.z - 0.4; heartP.position.y = 1.2 + hp.t * 4; heartP.scale.setScalar(Math.max(0.001, 1 + hp.t * 2 - hp.t * hp.t * 14)); if (hp.t > 0.4) { hp.on = false; heartP.visible = false; } }
  }
  for (const k of PW_KINDS) {
    const p = PW[k], u = p.userData; if (!u.on) continue;
    if (u.t < 0) { p.rotation.y = S.t * 2.2; p.position.y = 1.15 + Math.sin(S.t * 3 + p.position.z) * 0.12; }
    else { u.t += dt; p.position.z = S.z - 0.4; p.position.y = 1.2 + u.t * 4; p.scale.setScalar(Math.max(0.001, 1 + u.t * 2 - u.t * u.t * 14)); if (u.t > 0.4) { u.on = false; p.visible = false; } }
  }
  bubble.visible = !!S.shield && S.mode !== 'idle';
  if (bubble.visible) { bubble.position.set(S.x, S.y + 0.95 - (R.sl || 0) * 0.4, S.z); bubble.scale.set(0.72, 1.02, 0.72).multiplyScalar(1 + Math.sin(S.t * 6) * 0.03); }
  // recycle road chunks behind the camera
  for (const g of segs) if (g.position.z - SEG > S.z + 12) g.position.z -= NSEG * SEG;

  // runner
  R.root.position.set(S.x, S.y, S.z); R.shadow.position.set(S.x, 0.012, S.z);
  const sc = 1 - clamp(S.y / 3, 0, 0.55); R.shadow.scale.setScalar(sc); R.shadow.material.opacity = 0.6 * sc;
  R.run = damp(R.run, running || S.mode === 'paused' ? 1 : 0, 6, dt);
  R.air = damp(R.air, S.y > 0.05 ? 1 : 0, 16, dt);
  R.sl = damp(R.sl, S.slide > 0 && S.y <= 0.001 ? 1 : 0, 18, dt);
  R.sq = damp(R.sq, 0, 10, dt); R.trip = damp(R.trip || 0, 0, 3.2, dt); const fall = R.fall || 0, trip = R.trip;
  const p = S.phase, run = R.run;
  for (const L of R.legs) {
    const q = p + (L.s < 0 ? 0 : Math.PI);
    let th = 0.9 * Math.sin(q) * run, kn = 0.06 + (0.18 + 1.35 * Math.pow(Math.max(0, Math.cos(q)), 1.4)) * run;
    th = lerp(th, L.s < 0 ? 1.0 : -0.3, R.air); kn = lerp(kn, L.s < 0 ? 1.5 : 0.5, R.air);
    th = lerp(th, L.s < 0 ? 1.5 : 1.2, R.sl); kn = lerp(kn, L.s < 0 ? 0.1 : 0.8, R.sl);
    th = lerp(th, 0.15, fall); kn = lerp(kn, 0.1, fall);
    L.hip.rotation.x = th; L.knee.rotation.x = -kn; L.foot.rotation.x = 0.25 * Math.sin(q) * run * (1 - R.sl);
  }
  for (const A of R.arms) {
    const q = p + (A.s < 0 ? Math.PI : 0);
    let sh = 0.85 * Math.sin(q) * run, el = lerp(0.12, 1.3 + 0.25 * Math.sin(q), run), shz = A.s * 0.1;
    sh = lerp(sh, -0.5, R.air); shz = lerp(shz, A.s * 0.95, R.air); el = lerp(el, 0.6, R.air);
    sh = lerp(sh, -0.6, R.sl); shz = lerp(shz, A.s * 0.5, R.sl);
    sh = lerp(sh, -0.4, trip) ; shz += A.s * 1.0 * trip; sh = lerp(sh, -2.6, fall); shz = lerp(shz, A.s * 0.3, fall);
    A.sh.rotation.set(sh, 0, shz); A.el.rotation.x = el;
  }
  R.hips.position.y = 0.86 + Math.abs(Math.sin(p)) * 0.07 * run * (1 - R.air) - R.sl * 0.52;
  R.torso.rotation.set(lerp(-0.02, -0.2, run) + R.sl * 0.95 + R.air * 0.1 - trip * 0.55, 0.15 * Math.sin(p) * run * (1 - R.sl), 0);
  R.torso.scale.y = 1 + 0.012 * Math.sin(S.t * 2.4) * (1 - run);
  R.head.rotation.set(-R.sl * 0.75 + 0.1 * run, -0.12 * Math.sin(p) * run, 0);
  R.body.rotation.set(-1.4 * fall, clamp(-S.vx * 0.02, -0.25, 0.25) + (1 - (S.camB || 0)) * 0.5 * (1 - run), clamp(-S.vx * 0.045, -0.32, 0.32));
  R.root.visible = !(S.inv > 0 && S.mode === 'run' && Math.floor(S.t * 14) % 2 === 0);
  const sq = R.sq; R.body.scale.set(1 + 0.08 * sq, 1 - 0.14 * sq, 1 + 0.08 * sq);
  if (R.rocket.visible) for (const f of R.flames) f.scale.set(1, (running ? 1.1 : 0.55) + Math.random() * 0.45, 1);

  // passed rows fold down into the road so the camera glides over them
  for (const r of rows) if (r.userData.sink >= 0) { r.userData.sink += dt; const u = clamp((r.userData.sink - 0.1) / 0.3, 0, 1); r.position.y = -3.6 * u * u; }
  // gate cards: swing open when you pass the right one, shake red on a wrong one
  const nr = S.mode === 'run' || S.mode === 'paused' ? S.near : null;
  for (const r of rows) r.userData.gates.forEach((g, k) => {
    if (g.t >= 0) return;
    g.hl = damp(g.hl || 0, nr === r && k === S.lane ? 1 : 0, 12, dt);
    g.pivot.position.y = 3.06 + 0.12 * g.hl; g.pivot.scale.setScalar(1 + 0.07 * g.hl);
    g.cardMat.emissive.set('#0f5c3e').multiplyScalar(0.3 * g.hl); g.faceMat.emissiveIntensity = 0.32 + 0.15 * g.hl;
  });
  marker.visible = !!nr && nr.userData.z - S.z > -70;
  if (marker.visible) {
    marker.position.set(damp(marker.position.x, (S.lane - 1) * LANE, 14, dt), 3.75 + Math.sin(S.t * 5) * 0.1, nr.userData.z);
    marker.rotation.y = S.t * 2;
  }
  for (const r of rows) for (const g of r.userData.gates) {
    if (g.t < 0) continue; g.t += dt; const t = g.t;
    if (g.kind === 'right') { g.pivot.rotation.x = 1.45 * (1 - Math.exp(-t * 7) * Math.cos(t * 13)); g.cardMat.emissive.set('#0f5c3e').multiplyScalar(Math.max(0, 0.6 - t)); }
    else if (g.kind === 'wrong') { g.pivot.rotation.z = Math.sin(t * 40) * 0.12 * Math.exp(-t * 5); g.cardMat.color.set('#f6c9bf'); g.faceMat.emissiveIntensity = 0.2; }
    else if (g.kind === 'show') { g.cardMat.color.set('#cfeedd'); g.cardMat.emissive.set('#0f5c3e').multiplyScalar(0.25 + 0.15 * Math.sin(t * 8)); }
  }
  // coins spin; collected ones fly up and shrink
  for (const c of coins) {
    if (!c.userData.on) continue;
    c.rotation.y = S.t * 3 + c.position.z * 0.3;
    if (c.userData.t >= 0) { c.userData.t += dt; const t = c.userData.t; c.position.y = (c.userData.y0 || 0.95) + t * 5; c.position.z = S.z - 0.5; c.scale.setScalar(Math.max(0.001, 1 - t * 3)); if (t > 0.35) { c.visible = false; c.userData.on = false; } }
  }
  // confetti
  let live = false;
  for (let i = 0; i < CONF; i++) {
    const q = cp[i];
    if (q.life > 0) {
      live = true; q.life -= dt; q.v.y -= 7 * dt; q.v.x *= 1 - 1.5 * dt; q.v.y *= 1 - 1.2 * dt; q.v.z = lerp(q.v.z, -S.speed * 0.7, 1 - Math.exp(-1.2 * dt)); q.p.addScaledVector(q.v, dt); q.r.addScaledVector(q.w, dt);
      dummy.position.copy(q.p); dummy.rotation.set(q.r.x, q.r.y, q.r.z); dummy.scale.setScalar(q.life > 0.3 ? 1 : q.life / 0.3);
    } else dummy.scale.setScalar(0);
    dummy.updateMatrix(); conf.setMatrixAt(i, dummy.matrix);
  }
  if (live || conf.userData.live) conf.instanceMatrix.needsUpdate = true; conf.userData.live = live;

  // dust and sparkles
  let anyP = false;
  for (let i = 0; i < PUFF; i++) {
    const q = pp[i];
    if (q.life > 0) {
      anyP = true; q.life -= dt; q.v.multiplyScalar(1 - 2.2 * dt); q.v.y -= q.g * dt; q.p.addScaledVector(q.v, dt);
      const u = 1 - q.life / q.max; dummy.position.copy(q.p); dummy.rotation.set(u * 2, u * 3, 0); dummy.scale.setScalar(Math.max(0.001, q.s * (0.6 + u * 1.4) * Math.pow(1 - u, 0.7)));
    } else dummy.scale.setScalar(0);
    dummy.updateMatrix(); puffs.setMatrixAt(i, dummy.matrix);
  }
  if (anyP || puffs.userData.live) puffs.instanceMatrix.needsUpdate = true; puffs.userData.live = anyP;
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
  // far world, planes and clouds
  far.position.z = S.z; far.userData.clouds.position.x = (S.t * 0.6) % 40;
  for (const pl of planes) {
    const u = pl.userData, t = S.t * 0.5 + u.ph;
    pl.position.set(u.x + Math.sin(t) * 4, u.y + Math.sin(t * 1.7) * 0.8, u.z + Math.cos(t * 0.7) * 6);
    pl.rotation.set(Math.sin(t * 1.7) * 0.2, Math.cos(t) * 0.5, -Math.cos(t) * 0.4);
  }

  // camera: trails the runner on a spring, widens a little with speed, shakes only on a hit
  S.shake = damp(S.shake, 0, 6, dt);
  const portrait = camera.aspect < 0.8;
  camPos.set(S.x * 0.55, (portrait ? 3.0 : 2.9) + S.y * 0.35 - R.sl * 0.35, S.z + (portrait ? 5.3 : 5.6));
  camLook.set(S.x * 0.75, (portrait ? 1.75 : 1.4) + S.y * 0.3, S.z - 10);
  chase.x = damp(chase.x, camPos.x, 7, dt); chase.y = damp(chase.y, camPos.y, 5, dt); chase.z = camPos.z;
  look.set(damp(look.x, camLook.x, 7, dt), damp(look.y, camLook.y, 5, dt), camLook.z);
  // on the start screen the camera circles in front of the runner, then swoops behind when the run starts
  S.camB = S.mode === 'idle' ? 0 : damp(S.camB || 0, 1, 2.4, dt);
  S.orb = damp(S.orb == null ? 2.55 : S.orb, SHOP.open && SHOP.tab === 'pack' ? 0.75 : 2.55, 2.6, dt);
  const e = S.camB * S.camB * (3 - 2 * S.camB), th = S.orb + 0.25 * Math.sin(S.t * 0.32), rr = portrait ? 4.4 : 4.0;
  orbit.set(S.x + rr * Math.sin(th), portrait ? 2.5 : 1.9, S.z + rr * Math.cos(th)); orbitLook.set(S.x, portrait ? 0.35 : 1.0, S.z);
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
window.addEventListener('resize', resize);

let last = performance.now();
const Q = { lv: 0, n: 0, t: 0, base: renderer.getPixelRatio() };
function quality(raw) {
  if (S.mode !== 'run' || raw > 0.25 || document.hidden) return;
  Q.n++; Q.t += raw;
  if (Q.t < 3) return;
  const fps = Q.n / Q.t; Q.n = 0; Q.t = 0;
  if (fps < 48 && Q.lv < 3) { Q.lv++; renderer.setPixelRatio(Math.max(1, Q.base * [1, 0.8, 0.65, 0.5][Q.lv])); if (Q.lv === 3) { sun.shadow.mapSize.set(1024, 1024); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } } }
}
let snapWant = false;
function frame(now) {
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; quality(raw);
  if (S.mode !== 'paused') step(dt);
  renderer.render(scene, camera);
  if (snapWant) {           // where the runner stands in the picture (feet and head), so the share card can frame it
    snapWant = false;
    try {
      const f = new THREE.Vector3(S.x, 0, S.z).project(camera), h = new THREE.Vector3(S.x, 2.05 + (LOOK.hat === 'hat:santa' ? 0.5 : LOOK.hat !== 'hat:none' ? 0.2 : 0), S.z).project(camera), im = new Image();
      im.src = canvas.toDataURL('image/jpeg', 0.86); S.shot = im; S.shotBox = { x: (f.x + 1) / 2, top: (1 - h.y) / 2, bottom: (1 - f.y) / 2 };
    } catch (e) { }
  }
}

// a test hook (used only in local checks): step the game by hand when the page has no animation frames
window.__wr = { S, rows, OBS, heartP, segs, camera, Q, step: (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) step(dt); renderer.render(scene, camera); }, start, move, jump, slide,
  board: () => BOARD, guest: () => GUEST, chance: () => CH, me: () => ME, look: () => LOOK, PW, getPw, R, pick: () => PICK };

if (!V || !WORDS.length) app.innerHTML = '<p class="wr-err">Couldn’t load the words. Check your connection and reload.</p>';
else {
  let booted = false;
  const boot = () => {
    booted = true; resize(); render(); resetWorld();
    camera.position.set(0, 3, 5.4); look.set(0, 1.6, -10);
    (document.fonts ? document.fonts.load('600 80px Geist') : Promise.resolve()).catch(() => { }).then(() => { fontReady = true; });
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
