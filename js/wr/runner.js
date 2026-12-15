/* isatprep · Word Run · the runner.
   One rigged body (32 bones, about 1,700 triangles) that plays its clips: Idle, Run, Jump and Death (Crouch is kept in
   the file but the slide is now the standing pose laid back low, see SL below).
   The body models and clips come from Kenney's "Animated Characters Protagonists" pack (CC0), made small by
   build/wordrun/pack_runner.py. The characters are our own: their skins are painted here on a 512 x 512 canvas
   (paintSkin), and their hair pieces, hats and bags are small shapes built here and pinned to the head and chest bones.

   The graphics card draws it in a few pieces: the body, the hair or hat, the bag (the rocket bag's flames are one
   more) and the soft patch on the road under it.

   The page lists the files once (the build adds ?v=<hash> to each href):
     <template id="wrAssets">
       <a data-k="runner-anims" href="vendor/wordrun/runner/anims.glb"></a>
       <a data-k="runner-medium" href="vendor/wordrun/runner/body-medium.glb"></a>
       <a data-k="runner-feminine" href="vendor/wordrun/runner/body-feminine.glb"></a>
     </template>

   How the game uses it:
     const R = await loadRunner({ character: 'timur', look: { hood: '#12704b', hat: 'none', pack: '#e9bf3c' } });
     scene.add(R.root, R.shadow);                     // root: feet at y 0, facing -z, 1.9 m tall
     R.setLook({ hood: '#24406e', hat: 'cap', pack: '#c9ced6', rocket: true });      // any time outside a run
     R.root.position.set(x, y, z);                    // the game moves the runner; the clips never do
     R.update(state, dt);                             // every frame; state is one object the game keeps and refills

   loadRunner rejects if a file cannot be loaded. The game shows its start screen at once, keeps the Run button
   waiting until the promise is done, and puts in a plain stand-by runner (runner-simple.js) if the files fail or
   take too long, so a slow or failed download never stops a run. */
import * as THREE from '../../vendor/three/three.module.js';
import { GLTFLoader } from '../../vendor/three/addons/loaders/GLTFLoader.js?v=65de16af89';
import { clone as cloneRig } from '../../vendor/three/addons/utils/SkeletonUtils.js?v=e135ffd133';

const RUNNER_HEIGHT = 1.9;
const HATS = ['none', 'beanie', 'cap', 'santa', 'phones', 'crown'];
const HOODS = { green: '#12704b', navy: '#24406e', red: '#b8372c', purple: '#6a4a9c', orange: '#d9732e', pink: '#d9778f', black: '#2a2c31' };

/* The cast: four students. "body" picks the model; everything else is paint and small shapes. */
export const CHARACTERS = {
  timur: { name: 'Timur', body: 'medium', tone: '#eab88f', hair: '#2e211a', style: 'quiff', brows: 1.15, eye: '#2a1d16',
    hoodie: 'pocket', legs: 'joggers', trousers: '#b99c6e', shoe: '#f6f3ec', accent: '#1f9d68', sock: '#f6f3ec' },
  leo: { name: 'Leo', body: 'medium', tone: '#8f5a3c', hair: '#17120f', style: 'curls', brows: 1, eye: '#1a120d', glasses: '#22252a',
    hoodie: 'stripe', legs: 'shorts', trousers: '#8a8f99', shoe: '#27406b', accent: '#f08a3c', sock: '#f6f3ec' },
  mira: { name: 'Mira', body: 'feminine', tone: '#f2c7a4', hair: '#8a4a2b', style: 'pony', brows: 0.8, eye: '#33231a', freckles: true,
    hoodie: 'zip', legs: 'jeans', trousers: '#3f6aa3', shoe: '#f6f3ec', accent: '#e56b8c', sock: '#f6f3ec' },
  nilu: { name: 'Nilu', body: 'feminine', tone: '#c98f64', hair: '#1b1512', style: 'bun', brows: 0.85, eye: '#20150f',
    hoodie: 'sleeves', legs: 'joggers', trousers: '#8fa6c6', shoe: '#2f8f8a', accent: '#f3c234', sock: '#f6f3ec' }
};
export const DEFAULT_CHARACTER = 'timur';
const DEFAULT_LOOK = { hood: HOODS.green, hat: 'none', pack: '#e9bf3c', rocket: false };

/* ------------------------------------------------------------ where the files are */
// Every shipped file is listed once in word-run.html inside <template id="wrAssets">; the build adds ?v=<hash> there.
function assetUrl(key) {
  const t = document.getElementById('wrAssets');
  const a = t && (t.content || t).querySelector('a[data-k="' + key + '"]');
  return a ? new URL(a.getAttribute('href'), document.baseURI).href : null;
}
// A file that has not come after 12 seconds counts as failed for now, but its download goes on: asking for it again
// later waits for that same download. A download that broke is started afresh.
const files = new Map(), going = new Map(), LOAD_LIMIT = 12000;
function loadFile(key, urls) {
  if (!files.has(key)) {
    const url = (urls && urls[key]) || assetUrl(key);
    if (url && !going.has(key)) {
      const d = new GLTFLoader().loadAsync(url); going.set(key, d);
      d.catch(() => { if (going.get(key) === d) going.delete(key); });
    }
    const p = !url ? Promise.reject(new Error('Word Run: no file listed for ' + key)) : new Promise((done, fail) => {
      const h = setTimeout(() => fail(new Error('Word Run: ' + key + ' took too long')), LOAD_LIMIT);
      going.get(key).then(v => { clearTimeout(h); done(v); }, e => { clearTimeout(h); fail(e); });
    });
    p.catch(() => { if (files.get(key) === p) files.delete(key); });
    files.set(key, p);
  }
  return files.get(key);
}

/* ------------------------------------------------------------ colour helpers */
const _c = new THREE.Color();
function rgb(hex) { const n = parseInt(String(hex).replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function css(a) { return 'rgb(' + Math.round(a[0]) + ',' + Math.round(a[1]) + ',' + Math.round(a[2]) + ')'; }
function mix(a, b, t) { const A = rgb(a), B = rgb(b); return css([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]); }
const dark = (hex, t) => mix(hex, '#000000', t), light = (hex, t) => mix(hex, '#ffffff', t);
function hexOf(cssOrHex) { return '#' + _c.set(cssOrHex).getHexString(); }
function luma(hex) { const c = rgb(hex); return (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114) / 255; }

/* ------------------------------------------------------------ the skin painter
   The body's flat skin, on a 1024-unit square (drawn at half size on a 512 canvas):
     head      x 0-640,  y 0-490     face in the middle (x 322), the two side edges meet at the back of the head
     hoodie    x 0-640,  y 490-1024  chest below the neck hole (321, 747), back above it, sleeves left and right
     soles     x 640-1024, y 0-134
     shoes     x 640-824,  y 134-524 (two, toes down)
     hands     x 824-1024, y 134-524 and x 640-1024, y 524-764
     trousers  x 611-1024, y 764-1024 (front left, back right) */
export function paintSkin(canvas, ch, look) {
  const x = canvas.getContext('2d'), k = canvas.width / 1024;
  x.setTransform(k, 0, 0, k, 0, 0); x.lineCap = 'round'; x.lineJoin = 'round';
  const tone = ch.tone, hood = look.hood || HOODS.green, hoodD = dark(hood, 0.2), hoodL = light(hood, 0.16);
  const paleHood = luma(hood) < 0.2;                    // on a black hoodie the darker details would vanish
  const trim = paleHood ? light(hood, 0.2) : hoodD, cord = light(hood, 0.72);
  const rect = (c, a, b, w, h) => { x.fillStyle = c; x.fillRect(a, b, w, h); };
  const line = (c, w, pts) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.stroke(); };
  const oval = (c, cx, cy, rx, ry, rot) => { x.fillStyle = c; x.beginPath(); x.ellipse(cx, cy, rx, ry, rot || 0, 0, Math.PI * 2); x.fill(); };
  const soft = (c, cx, cy, r, a) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r), q = rgb(hexOf(c)); g.addColorStop(0, 'rgba(' + q + ',' + a + ')'); g.addColorStop(1, 'rgba(' + q + ',0)'); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); };

  /* ---- skin: head, hands */
  rect(tone, 0, 0, 640, 490); rect(tone, 824, 134, 200, 390); rect(tone, 640, 524, 384, 240);
  { const g = x.createLinearGradient(0, 380, 0, 490); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(60,20,0,.14)'); x.fillStyle = g; x.fillRect(0, 380, 640, 110); }   // under the chin
  /* ---- face */
  const F = FACE[ch.body] || FACE.medium, fx = 322, ey = F.eyeY, ex = F.eyeX;
  soft('#e2664f', fx - F.cheekX, ey + F.cheekY, F.cheekR, 0.3); soft('#e2664f', fx + F.cheekX, ey + F.cheekY, F.cheekR, 0.3);
  for (const s of [-1, 1]) {
    oval(ch.eye, fx + s * ex, ey, F.eyeR, F.eyeR * 1.28);
    oval('#ffffff', fx + s * ex - F.eyeR * 0.32, ey - F.eyeR * 0.5, F.eyeR * 0.34, F.eyeR * 0.34);
    const bw = F.eyeR * 1.5, by = ey - F.eyeR * 2.3;
    line(dark(ch.hair, 0.1), F.eyeR * 0.62 * ch.brows, [fx + s * (ex - bw * 0.8), by + F.eyeR * 0.25, fx + s * (ex + bw * 0.1), by - F.eyeR * 0.2, fx + s * (ex + bw), by + F.eyeR * 0.3]);
    for (const e of F.ears) oval(dark(tone, 0.1), fx + s * e[0], e[1], e[2], e[3]);
  }
  if (ch.freckles) for (const s of [-1, 1]) for (const p of [[0, 0], [9, 5], [-8, 6], [3, 11]]) oval(dark(tone, 0.24), fx + s * (F.cheekX - 4) + p[0] * F.eyeR / 11, ey + F.cheekY - 8 + p[1] * F.eyeR / 11, F.eyeR * 0.17, F.eyeR * 0.17);
  x.strokeStyle = dark(tone, 0.2); x.lineWidth = F.eyeR * 0.3; x.beginPath(); x.arc(fx, ey + F.noseY, F.eyeR * 0.5, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke();     // nose
  x.strokeStyle = mix('#7a2f25', tone, 0.25); x.lineWidth = F.eyeR * 0.42; x.beginPath(); x.arc(fx, ey + F.mouthY - F.smile * 0.55, F.smile, 0.14 * Math.PI, 0.86 * Math.PI); x.stroke();   // smile
  if (ch.glasses) {
    x.strokeStyle = ch.glasses; x.lineWidth = F.eyeR * 0.36;
    for (const s of [-1, 1]) { x.beginPath(); x.arc(fx + s * ex, ey + 1, F.eyeR * 2.0, 0, Math.PI * 2); x.stroke(); line(ch.glasses, F.eyeR * 0.36, [fx + s * (ex + F.eyeR * 2), ey - 2, fx + s * F.ears[0][0], F.ears[0][1] - 10]); }
    line(ch.glasses, F.eyeR * 0.36, [fx - ex + F.eyeR * 2, ey - 2, fx + ex - F.eyeR * 2, ey - 2]);
  }
  /* ---- hair */
  paintHair(x, ch, F);

  /* ---- hoodie */
  rect(hood, 0, 490, 640, 534);
  { const g = x.createLinearGradient(0, 760, 0, 1010); g.addColorStop(0, 'rgba(255,255,255,.05)'); g.addColorStop(1, 'rgba(0,0,0,.10)'); x.fillStyle = g; x.fillRect(200, 760, 250, 250); }
  // the hood lying on the back, and its lining around the neck
  x.fillStyle = trim; x.beginPath(); x.moveTo(238, 742); x.quadraticCurveTo(232, 640, 262, 590); x.quadraticCurveTo(322, 556, 382, 590); x.quadraticCurveTo(412, 640, 406, 742); x.closePath(); x.fill();
  x.strokeStyle = paleHood ? light(hood, 0.3) : dark(hood, 0.32); x.lineWidth = 5; x.beginPath(); x.moveTo(262, 600); x.quadraticCurveTo(322, 572, 382, 600); x.stroke();
  oval(trim, 321, 747, 62, 54); oval(dark(hood, 0.45), 321, 747, 44, 38);
  // strings
  for (const s of [-1, 1]) { line(cord, 5, [321 + s * 20, 790, 321 + s * 24, 846]); oval(cord, 321 + s * 24, 852, 5, 8); }
  // hem and cuffs
  rect(trim, 200, 984, 250, 40); rect(trim, 200, 490, 250, 26);
  rect(trim, 24, 650, 34, 175); rect(trim, 584, 650, 34, 175);
  if (ch.hoodie === 'pocket' || ch.hoodie === 'stripe') {            // front pocket
    x.strokeStyle = trim; x.lineWidth = 6; x.beginPath(); x.moveTo(262, 968); x.lineTo(250, 916); x.quadraticCurveTo(322, 884, 394, 916); x.lineTo(382, 968); x.closePath(); x.stroke();
    x.fillStyle = 'rgba(0,0,0,.07)'; x.fill();
  }
  if (ch.hoodie === 'stripe') { rect(hoodL, 200, 842, 250, 20); rect(cord, 200, 864, 250, 8); rect(hoodL, 200, 594, 250, 20); rect(cord, 200, 616, 250, 8); }   // a band around the chest
  if (ch.hoodie === 'zip') {
    line(cord, 5, [321, 796, 321, 1000]); for (let yy = 806; yy < 996; yy += 14) line(dark(hood, 0.35), 2, [316, yy, 326, yy]);
    for (const s of [-1, 1]) line(trim, 6, [321 + s * 44, 930, 321 + s * 72, 968]);           // two slanted pockets
  }
  if (ch.hoodie === 'sleeves') {                                     // two rings on each upper arm, a patch on the chest
    for (const a of [140, 470]) { rect(cord, a, 650, 12, 175); rect(cord, a + 20, 650, 12, 175); }
    x.fillStyle = cord; x.beginPath(); x.roundRect(352, 822, 34, 34, 8); x.fill();
    x.fillStyle = hood; x.beginPath(); x.arc(369, 839, 8, 0, Math.PI * 2); x.fill();
  }
  // bag straps over the shoulders (the bag itself hides the back)
  if (look.pack) { const st = dark(look.pack, look.rocket ? 0.55 : 0.5); for (const s of [-1, 1]) { line(st, 15, [321 + s * 66, 742, 321 + s * 70, 905]); line(st, 15, [321 + s * 66, 742, 321 + s * 62, 640]); } }

  /* ---- shoes and soles */
  rect(dark(ch.shoe, 0.55), 640, 0, 384, 134);
  for (const oy of [134, 330]) {
    rect(ch.shoe, 640, oy, 184, 196 + (oy === 330 ? 0 : 0));
    x.save(); x.beginPath(); x.rect(640, oy, 184, 196); x.clip();
    oval(light(ch.shoe, 0.55), 732, oy + 196, 86, 78);                               // toe cap
    x.strokeStyle = dark(ch.shoe, 0.18); x.lineWidth = 3; x.beginPath(); x.ellipse(732, oy + 196, 86, 78, 0, Math.PI, 0); x.stroke();
    for (const s of [-1, 1]) line(ch.accent, 13, [732 + s * 70, oy + 34, 732 + s * 44, oy + 112]);   // side stripes
    x.fillStyle = dark(ch.shoe, 0.12); x.beginPath(); x.moveTo(706, oy + 14); x.lineTo(758, oy + 14); x.lineTo(750, oy + 106); x.lineTo(714, oy + 106); x.closePath(); x.fill();   // tongue
    for (let q = 0; q < 3; q++) line(luma(ch.shoe) > 0.6 ? dark(ch.shoe, 0.3) : light(ch.shoe, 0.75), 4, [716, oy + 62 + q * 14, 748, oy + 62 + q * 14]);
    rect(dark(ch.shoe, 0.1), 640, oy, 184, 10); rect(ch.accent, 640, oy, 26, 44); rect(ch.accent, 798, oy, 26, 44);   // collar and heel tab
    x.restore();
  }
  /* ---- trousers */
  const tr = ch.trousers, trD = dark(tr, 0.22);
  rect(tr, 611, 764, 413, 260);
  { const g = x.createLinearGradient(0, 780, 0, 1010); g.addColorStop(0, 'rgba(255,255,255,.06)'); g.addColorStop(1, 'rgba(0,0,0,.12)'); x.fillStyle = g; x.fillRect(611, 764, 413, 260); }
  for (const a of [657, 797, 848, 988]) line(trD, 3, [a, 800, a, 1004]);              // side seams
  for (const a of [868, 938]) { x.strokeStyle = trD; x.lineWidth = 3; x.strokeRect(a, 826, 34, 30); }   // back pockets
  if (ch.legs === 'shorts') {
    rect(tone, 611, 914, 413, 110); rect(dark(tr, 0.25), 611, 904, 413, 10);
    rect(ch.sock, 611, 968, 413, 56); rect(ch.accent, 611, 976, 413, 8);
  } else if (ch.legs === 'jeans') {
    rect(light(tr, 0.3), 611, 984, 413, 40); line(trD, 2, [611, 984, 1024, 984]);       // rolled cuffs
    for (const a of [636, 760]) line(light(tr, 0.14), 14, [a + 30, 870, a + 30, 960]);  // worn knees
  } else { rect(trD, 611, 990, 413, 34); for (const a of [690, 770]) line(light(tr, 0.5), 4, [a - 2, 792, a - 5, 822]); }   // joggers: cuffs and cords
}
// where the face sits on each body's skin (1024 units): the same drawing, placed and sized per body
const FACE = {
  medium: { eyeY: 226, eyeX: 37, eyeR: 12, cheekX: 62, cheekY: 36, cheekR: 30, noseY: 20, mouthY: 52, smile: 17, ears: [[135, 240, 12, 20]] },
  feminine: { eyeY: 228, eyeX: 40, eyeR: 13.5, cheekX: 62, cheekY: 36, cheekR: 30, noseY: 20, mouthY: 52, smile: 17, ears: [[135, 240, 12, 20]] }
};
function paintHair(x, ch, F) {
  const c = ch.hair, hi = light(c, 0.16);
  // the hairline from the back of the head (x 0), around the ear, across the forehead, mirrored: [x, y] points
  const lines = {
    quiff: [[0, 352], [80, 344], [138, 300], [172, 204], [214, 192], [232, 232], [250, 176], [300, 150], [360, 164], [392, 176]],
    curls: [[0, 356], [80, 346], [140, 300], [172, 208], [212, 196], [230, 226], [250, 170], [290, 158], [322, 152]],
    pony: [[0, 366], [70, 356], [132, 318], [170, 206], [212, 196], [232, 300], [250, 230], [256, 180], [300, 196], [352, 176], [392, 172]],
    bun: [[0, 362], [70, 352], [132, 314], [170, 208], [214, 198], [234, 244], [250, 178], [286, 160], [322, 176]]
  };
  const L = lines[ch.style] || lines.quiff, pts = L.slice(), last = L[L.length - 1][0];
  for (let i = L.length - 1; i >= 0; i--) if (644 - L[i][0] > last + 1) pts.push([644 - L[i][0], L[i][1]]);
  x.fillStyle = c; x.beginPath(); x.moveTo(-4, -4); x.lineTo(pts[0][0] - 4, pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; x.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
  x.lineTo(648, pts[pts.length - 1][1]); x.lineTo(648, -4); x.closePath(); x.fill();
  // light from above: the crown is lighter, the nape darker, and a soft band of shine runs around the head, so the
  // back of the head (what the player sees all run long) has a round form and is not one flat patch
  x.save(); x.clip();
  { const g = x.createLinearGradient(0, 0, 0, 380); g.addColorStop(0, 'rgba(255,255,255,.30)'); g.addColorStop(0.3, 'rgba(255,255,255,.10)'); g.addColorStop(0.62, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.30)'); x.fillStyle = g; x.fillRect(0, 0, 648, 400); }
  { const g = x.createLinearGradient(0, 92, 0, 168); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.26)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 92, 648, 76); }
  x.restore();
  // a few lighter strands
  x.strokeStyle = hi; x.lineWidth = 5; x.globalAlpha = 0.55;
  for (const s of [[60, 120, 110, 240], [150, 60, 170, 170], [470, 60, 500, 180], [560, 110, 540, 250], [290, 70, 330, 130]]) { x.beginPath(); x.moveTo(s[0], s[1]); x.quadraticCurveTo(s[0] - 12, (s[1] + s[3]) / 2, s[2], s[3]); x.stroke(); }
  x.globalAlpha = 1;
  if (ch.style === 'curls') { x.fillStyle = c; for (let a = 236; a <= 408; a += 24) { x.beginPath(); x.arc(a, 168 + (a % 48 ? 4 : 0), 15, 0, Math.PI * 2); x.fill(); } }
}

/* ------------------------------------------------------------ small shapes: merged into one mesh per hat, hair piece or bag */
const _v = new THREE.Vector3(), _n3 = new THREE.Matrix3();
function P(g, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return { g, c, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)) };
}
function mergeParts(parts) {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.g.attributes.position.count; ni += p.g.index ? p.g.index.count : p.g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint16Array(ni), c = new THREE.Color();
  let vo = 0, io = 0;
  for (const p of parts) {
    const A = p.g.attributes.position, N = p.g.attributes.normal; _n3.getNormalMatrix(p.m); c.set(p.c);
    for (let i = 0; i < A.count; i++) {
      const o = (vo + i) * 3;
      _v.fromBufferAttribute(A, i).applyMatrix4(p.m); pos[o] = _v.x; pos[o + 1] = _v.y; pos[o + 2] = _v.z;
      _v.fromBufferAttribute(N, i).applyMatrix3(_n3).normalize(); nor[o] = _v.x; nor[o + 1] = _v.y; nor[o + 2] = _v.z;
      col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
    }
    if (p.g.index) { const I = p.g.index; for (let i = 0; i < I.count; i++) idx[io + i] = I.getX(i) + vo; io += I.count; }
    else { for (let i = 0; i < A.count; i++) idx[io + i] = vo + i; io += A.count; }
    vo += A.count; p.g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere(); g.userData.tris = ni / 3;
  return g;
}
const ball = (r, w = 10, h = 7) => new THREE.SphereGeometry(r, w, h);
const tube = (r1, r2, h, n = 12, open = false) => new THREE.CylinderGeometry(r1, r2, h, n, 1, open);
const ring = (r, t, n = 16, m = 6, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, m, n, arc);
// a box with rounded edges
function rbox(w, h, d, r, seg = 2) {
  const n = 2 * seg + 1, g = new THREE.BoxGeometry(2, 2, 2, n, n, n), A = g.attributes.position, N = g.attributes.normal;
  const H = [w / 2, h / 2, d / 2], R = Math.min(r, w / 2, h / 2, d / 2), q = [0, 0, 0], inn = [0, 0, 0];
  for (let i = 0; i < A.count; i++) {
    const c = [A.getX(i), A.getY(i), A.getZ(i)];
    for (let a = 0; a < 3; a++) { const j = Math.round((c[a] + 1) * n / 2); q[a] = j <= seg ? -H[a] + R * (j / seg) : H[a] - R + R * ((j - seg - 1) / seg); inn[a] = Math.max(-(H[a] - R), Math.min(H[a] - R, q[a])); }
    _v.set(q[0] - inn[0], q[1] - inn[1], q[2] - inn[2]); const len = _v.length();
    if (len > 1e-7) { _v.multiplyScalar(1 / len); A.setXYZ(i, inn[0] + _v.x * R, inn[1] + _v.y * R, inn[2] + _v.z * R); N.setXYZ(i, _v.x, _v.y, _v.z); }
  }
  return g;
}

/* Head sizes for one body, in the model's own units (the face looks toward +z): centre, half sizes, the top. */
function headBox(info) {
  const a = info.head.min, b = info.head.max;
  return { cx: 0, cz: (a[2] + b[2]) / 2, top: b[1], bot: a[1], rx: (b[0] - a[0]) / 2, rz: (b[2] - a[2]) / 2, h: b[1] - a[1] };
}
// A thin shell lifted off the head's own surface: hats and thick hair made this way fit every head exactly.
// o: { y0 (lowest edge), y1 (optional top edge), slope (edge rises toward the face), zc + zw (keep only a strip over
// the head, ear to ear), off (how far it stands off the skin), c (colour) }
function shell(rig, o) {
  const g = rig.mesh.geometry, A = g.attributes.position, N = g.attributes.normal, I = g.index.array, f = rig.headVerts, H = rig.H;
  const map = new Map(), pos = [], nor = [], idx = [], slope = o.slope || 0;
  const lo = i => o.y0 + slope * (A.getZ(i) - H.cz);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (!(f[a] && f[b] && f[c])) continue;
    // keep a triangle when it reaches into the wanted part at all; its points are then pulled onto the edges
    if (!(A.getY(a) >= lo(a) || A.getY(b) >= lo(b) || A.getY(c) >= lo(c))) continue;
    if (o.y1 != null && Math.min(A.getY(a), A.getY(b), A.getY(c)) > o.y1) continue;
    if (o.zw != null && (Math.min(A.getZ(a), A.getZ(b), A.getZ(c)) > o.zc + o.zw || Math.max(A.getZ(a), A.getZ(b), A.getZ(c)) < o.zc - o.zw)) continue;
    for (let q = 0; q < 3; q++) {
      const v = I[t + q];
      if (!map.has(v)) {
        let x = A.getX(v), y = Math.max(A.getY(v), lo(v)), z = A.getZ(v);
        if (o.y1 != null) y = Math.min(y, o.y1);
        if (o.zw != null) z = clamp(z, o.zc - o.zw, o.zc + o.zw);
        map.set(v, pos.length / 3); pos.push(x + N.getX(v) * o.off, y + N.getY(v) * o.off, z + N.getZ(v) * o.off); nor.push(N.getX(v), N.getY(v), N.getZ(v));
      }
      idx.push(map.get(v));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx);
  return { g: out, c: o.c, m: new THREE.Matrix4() };
}
// how wide and deep the head is at one height
function section(rig, y) {
  const A = rig.mesh.geometry.attributes.position, f = rig.headVerts, H = rig.H, out = { x: 0, front: -Infinity, back: Infinity };
  for (let i = 0; i < A.count; i++) if (f[i] && Math.abs(A.getY(i) - y) < H.h * 0.09) { out.x = Math.max(out.x, Math.abs(A.getX(i))); out.front = Math.max(out.front, A.getZ(i)); out.back = Math.min(out.back, A.getZ(i)); }
  if (!out.x) { out.x = H.rx; out.front = H.cz + H.rz; out.back = H.cz - H.rz; }
  return out;
}
// Hair pieces: the part of each haircut that stands out from the head. Pieces on top hide under most hats.
function hairParts(ch, rig, hat) {
  const H = rig.H, c = ch.hair, d = hexOf(dark(c, 0.18)), out = [], u = H.rx, bare = hat === 'none' || hat === 'phones';
  if (ch.style === 'quiff' && bare) {
    out.push(P(ball(u * 0.62, 10, 7), c, 0, H.top - u * 0.1, H.cz + H.rz * 0.34, -0.3, 0, 0, 1.25, 0.5, 1.05));
    out.push(P(ball(u * 0.4, 8, 6), d, u * 0.1, H.top + u * 0.02, H.cz + H.rz * 0.62, -0.5, 0, 0.1, 1.3, 0.6, 0.9));
  }
  if (ch.style === 'curls' && bare) {
    out.push(shell(rig, { y0: H.top - H.h * 0.46, slope: 0.2, off: u * 0.12, c }));
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.2; out.push(P(ball(u * 0.36, 7, 5), i % 2 ? c : d, Math.sin(a) * H.rx * 0.74, H.top - H.h * 0.04 + (i % 2) * u * 0.08, H.cz + Math.cos(a) * H.rz * 0.76)); }
    out.push(P(ball(u * 0.44, 7, 5), c, 0, H.top + u * 0.1, H.cz)); out.push(P(ball(u * 0.36, 7, 5), d, u * 0.3, H.top + u * 0.06, H.cz - H.rz * 0.3));
  }
  if (ch.style === 'pony') {
    const by = H.top - H.h * (bare ? 0.1 : 0.5), bz = H.cz - H.rz * (bare ? 0.9 : 1.0);
    out.push(P(ball(u * 0.34, 8, 6), ch.accent, 0, by, bz));                                  // hair tie
    out.push(P(ball(u * 0.56, 10, 7), c, 0, by - u * 0.5, bz - u * 0.56, 0.55, 0, 0, 0.9, 1.5, 0.8));
    out.push(P(ball(u * 0.42, 9, 7), c, 0, by - u * 1.3, bz - u * 0.78, 0.2, 0, 0, 0.8, 1.5, 0.7));
    out.push(P(ball(u * 0.26, 8, 6), d, 0, by - u * 1.95, bz - u * 0.8, 0, 0, 0, 0.8, 1.3, 0.7));
  }
  if (ch.style === 'bun' && bare) {
    out.push(P(ball(u * 0.52, 10, 8), c, 0, H.top + u * 0.16, H.cz - H.rz * 0.42, 0, 0, 0, 1, 0.86, 1));
    out.push(P(ring(u * 0.36, u * 0.09, 12, 5), ch.accent, 0, H.top - u * 0.08, H.cz - H.rz * 0.36, Math.PI / 2 - 0.35, 0, 0));
  }
  if (ch.style === 'bun' && !bare) out.push(P(ball(u * 0.44, 9, 7), c, 0, H.top - H.h * 0.62, H.cz - H.rz * 1.02, 0, 0, 0, 1, 0.9, 0.8));   // a low bun under hats
  return out;
}
function hatParts(hat, rig) {
  const H = rig.H, o = [], u = H.rx, brim = H.top - H.h * 0.37;
  if (hat === 'beanie') {
    o.push(shell(rig, { y0: brim, slope: 0.1, off: u * 0.07, c: '#c4552e' }));
    o.push(shell(rig, { y0: brim, y1: brim + H.h * 0.13, slope: 0.1, off: u * 0.13, c: '#9e3f22' }));
    o.push(P(ball(u * 0.3, 9, 7), '#f3ecdc', 0, H.top + u * 0.24, H.cz));
  } else if (hat === 'cap') {
    const sc = section(rig, brim + H.h * 0.04);
    o.push(shell(rig, { y0: brim + H.h * 0.02, slope: 0.06, off: u * 0.06, c: '#2f6fb5' }));
    o.push(P(tube(1, 1, 0.1, 14), '#24406e', 0, brim + H.h * 0.06, sc.front + u * 0.3, 0.14, 0, 0, sc.x * 0.92, u * 0.5, u * 0.62));
    o.push(P(ball(u * 0.11, 7, 5), '#24406e', 0, H.top + u * 0.07, H.cz));
  } else if (hat === 'santa') {
    o.push(shell(rig, { y0: brim + H.h * 0.06, slope: 0.08, off: u * 0.06, c: '#d8382c' }));
    o.push(shell(rig, { y0: brim, y1: brim + H.h * 0.12, slope: 0.08, off: u * 0.15, c: '#fbf8f2' }));
    const tip = new THREE.Matrix4().compose(new THREE.Vector3(0, H.top - H.h * 0.16, H.cz - H.rz * 0.1), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.55, 0, 0.14)), new THREE.Vector3(1, 1, 1));
    const cone = P(new THREE.ConeGeometry(1, 1, 14, 1, true), '#d8382c', 0, H.h * 0.36, 0, 0, 0, 0, H.rx * 0.86, H.h * 0.72, H.rz * 0.8); cone.m.premultiply(tip); o.push(cone);
    const bob = P(ball(u * 0.27, 9, 7), '#fbf8f2', 0, H.h * 0.74, 0); bob.m.premultiply(tip); o.push(bob);
  } else if (hat === 'phones') {
    const ey = H.top - H.h * 0.56, sc = section(rig, ey), r = H.h * 0.17;
    o.push(shell(rig, { y0: ey, zc: H.cz - H.rz * 0.08, zw: H.rz * 0.14, off: u * 0.13, c: '#3b4049' }));
    for (const s of [-1, 1]) {
      o.push(P(tube(1, 1, 1, 14), '#e2453a', s * (sc.x + u * 0.1), ey, H.cz - H.rz * 0.08, 0, 0, Math.PI / 2, r, u * 0.26, r));
      o.push(P(tube(1, 1, 1, 12), '#1f2226', s * (sc.x + u * 0.25), ey, H.cz - H.rz * 0.08, 0, 0, Math.PI / 2, r * 0.62, u * 0.06, r * 0.62));
    }
  } else if (hat === 'crown') {
    const r = u * 0.66, y = H.top - u * 0.04;
    o.push(P(tube(r, r * 0.9, r * 0.5, 14, true), '#e7b92f', 0, y + r * 0.25, H.cz));
    o.push(P(tube(r * 0.9, r * 0.9, 0.02, 14), '#c99a1c', 0, y + r * 0.06, H.cz));
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; o.push(P(new THREE.ConeGeometry(r * 0.24, r * 0.5, 6), '#e7b92f', Math.sin(a) * r * 0.96, y + r * 0.7, H.cz + Math.cos(a) * r * 0.96)); o.push(P(ball(r * 0.1, 6, 4), i % 2 ? '#d8382c' : '#2f6fb5', Math.sin(a) * r * 0.96, y + r * 0.98, H.cz + Math.cos(a) * r * 0.96)); }
    o.push(P(ball(r * 0.14, 7, 5), '#d8382c', 0, y + r * 0.26, H.cz + r));
  }
  return o;
}
// Bags sit on the back (toward -z). Plain bags are white and coloured by their material; the rocket has its own colours.
function bagParts(info, rocket) {
  const a = info.chest.min, b = info.chest.max, T = info.torso, o = [];
  const w = (T.max[0] - T.min[0]) * 0.96, top = b[1] - (b[1] - T.min[1]) * 0.06, h = (top - T.min[1]) * 0.64, back = a[2], d = w * 0.5, cy = top - h / 2, cz = back - d * 0.36;
  if (!rocket) {
    o.push(P(rbox(w, h, d, d * 0.42, 2), '#ffffff', 0, cy, cz));
    o.push(P(rbox(w * 0.72, h * 0.36, d * 0.4, d * 0.16, 1), '#c9c9c9', 0, cy - h * 0.2, cz - d * 0.46));       // pocket
    o.push(P(rbox(w * 0.5, h * 0.05, d * 0.1, d * 0.03, 1), '#8d8d8d', 0, cy + h * 0.2, cz - d * 0.5));         // zip
    o.push(P(ring(w * 0.15, w * 0.04, 8, 5, Math.PI), '#3a3a3a', 0, cy + h * 0.5, cz));                        // handle
  } else {
    const r = w * 0.42;
    o.push(P(new THREE.CapsuleGeometry(r, h * 0.5, 4, 12), '#d5dae1', 0, cy, cz - r * 0.2));
    o.push(P(new THREE.ConeGeometry(r * 0.98, r * 1.1, 12), '#d8382c', 0, cy + h * 0.25 + r * 1.05, cz - r * 0.2));
    o.push(P(ring(r * 0.42, r * 0.11, 12, 5), '#e7c15a', 0, cy + h * 0.12, cz - r * 1.16));
    o.push(P(tube(r * 0.4, r * 0.4, r * 0.1, 12), '#7fc4f0', 0, cy + h * 0.12, cz - r * 1.14, Math.PI / 2));
    for (const s of [-1, 1]) {
      o.push(P(rbox(r * 0.2, h * 0.36, r * 0.9, r * 0.08, 1), '#d8382c', s * r * 1.12, cy - h * 0.22, cz - r * 0.2, 0, 0, s * 0.3));
      o.push(P(tube(r * 0.34, r * 0.42, h * 0.3, 10), '#7d848f', s * r * 0.5, cy - h * 0.46, cz - r * 0.2));
    }
  }
  return { parts: o, flame: rocket ? { x: w * 0.21, y: cy - h * 0.62, z: cz - w * 0.084, r: w * 0.14, h: h * 0.42 } : null };
}

/* ------------------------------------------------------------ loading */
const blobTex = (() => { let t; return () => {
  if (!t) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(50,34,12,.55)'); g.addColorStop(0.55, 'rgba(50,34,12,.22)'); g.addColorStop(1, 'rgba(50,34,12,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  }
  return t;
}; })();
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = v => v * v * (3 - 2 * v);
const TAU = Math.PI * 2;
// bones the code turns on top of the clips, and the axis names used below (the model's own axes: x left, y up, z forward)
const EXTRA = ['Hips', 'Spine', 'Chest', 'UpperChest', 'Neck', 'Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'];

class Runner {
  constructor(opts) {
    this.opts = opts || {};
    this.root = new THREE.Group(); this.root.name = 'runner';
    this.body = new THREE.Group(); this.root.add(this.body);             // leans and squashes as one piece
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: blobTex(), transparent: true, opacity: 0.6, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.position.y = 0.012;
    // numbers the game keeps on the runner (it eases them itself and passes them to update)
    this.run = 0; this.air = 0; this.sl = 0; this.sq = 0; this.trip = 0; this.fall = 0;
    this.character = null; this.look = Object.assign({}, DEFAULT_LOOK); this.kind = null; this.ready = false;
    this.height = this.opts.height || RUNNER_HEIGHT;
    this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = 512;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.flipY = false; this.tex.anisotropy = 4;
    this.skinMat = new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.82, metalness: 0, emissive: '#ffffff', emissiveMap: this.tex, emissiveIntensity: 0.16 });   // a little glow keeps faces readable in shade
    this.partMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0 });
    this.bagMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 });
    this.flameMat = new THREE.MeshBasicMaterial({ color: '#ffb23e', transparent: true, opacity: 0.9, depthWrite: false });
    const dot = () => mergeParts([P(ball(0.001, 3, 2), '#ffffff')]);      // a stand-in shape until the first look is set
    this.headMesh = new THREE.Mesh(dot(), this.partMat); this.headMesh.castShadow = true; this.headMesh.visible = false; this.headMesh.frustumCulled = false;
    this.bagMesh = new THREE.Mesh(dot(), this.bagMat); this.bagMesh.castShadow = true; this.bagMesh.visible = false; this.bagMesh.frustumCulled = false;
    this.flames = new THREE.Mesh(dot(), this.flameMat); this.flames.visible = false; this.flames.frustumCulled = false;
    this.rocket = this.flames;                                           // the old name the game used
    this.rigs = {}; this.geo = {}; this.rig = null;
    this._trip = 0; this._lean = 0; this._look = 0; this._leap = -1; this._die = 0; this._seed = 7; this._off = 0; this._held = 0; this._lead = -1; this._sq = 0; this._fl = null;
    this._q = new THREE.Quaternion(); this._ax = new THREE.Vector3();
  }

  /* Load one body type (and the clips) and get it ready to show. Safe to call again; each file is fetched once. */
  async prepare(kind) {
    if (this.rigs[kind]) return this.rigs[kind];
    const [body, anims] = await Promise.all([loadFile('runner-' + kind, this.opts.files), loadFile('runner-anims', this.opts.files)]);
    if (this.rigs[kind]) return this.rigs[kind];
    const scene = cloneRig(body.scene), info = body.scene.userData;
    let mesh = null; scene.traverse(o => { if (o.isSkinnedMesh) mesh = o; });
    if (!mesh || !info || !info.head) throw new Error('Word Run: runner file ' + kind + ' is not the expected kind');
    mesh.material = this.skinMat; mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false;
    const holder = new THREE.Group(); holder.add(scene);
    const hs = HEAD_SCALE[kind] || 1; let top = info.height;
    if (hs !== 1) { const hb = scene.getObjectByName('Head'), m = new THREE.Matrix4().copy(mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(hb)]).invert(); hb.scale.setScalar(hs); top = m.elements[13] + (info.height - m.elements[13]) * hs; }
    const s = this.height / top; holder.scale.setScalar(s); holder.rotation.y = Math.PI;      // the model faces +z; the game runs toward -z
    holder.visible = false; this.body.add(holder);
    const bones = {}, inv = {}; mesh.skeleton.bones.forEach((b, i) => { bones[b.name] = b; inv[b.name] = mesh.skeleton.boneInverses[i]; });
    const ctrl = scene.getObjectByName('HipsCtrl');
    // which points of the mesh belong to the head (hats are shaped from them)
    const headVerts = new Uint8Array(mesh.geometry.attributes.position.count), hi = mesh.skeleton.bones.indexOf(bones.Head), SI = mesh.geometry.attributes.skinIndex, SW = mesh.geometry.attributes.skinWeight;
    for (let i = 0; i < headVerts.length; i++) { let w = 0; for (let q = 0; q < 4; q++) if (SI.getComponent(i, q) === hi) w += SW.getComponent(i, q); headVerts[i] = w >= 0.5 ? 1 : 0; }
    // pins: a group under a bone that undoes the bone's own starting turn, so shapes on it are placed in the model's
    // plain x y z and then follow the bone as it moves
    const pin = name => { const g = new THREE.Group(); g.matrixAutoUpdate = false; g.matrix.copy(inv[name]); bones[name].add(g); return g; };
    const headPin = pin('Head'), backPin = pin('UpperChest');
    // axes for the extra turns: the model's x, y, z seen from each bone's parent (rest pose)
    const axes = {}, pq = new THREE.Quaternion(), pm = new THREE.Matrix4();
    for (const n of EXTRA) {
      const par = bones[n].parent, pn = par && par.name;
      if (inv[pn]) pq.setFromRotationMatrix(pm.copy(inv[pn]).invert()); else pq.copy(ctrl.quaternion);
      pq.invert();
      axes[n] = [new THREE.Vector3(1, 0, 0).applyQuaternion(pq), new THREE.Vector3(0, 1, 0).applyQuaternion(pq), new THREE.Vector3(0, 0, 1).applyQuaternion(pq)];
    }
    const mixer = new THREE.AnimationMixer(scene), act = {};
    for (const n of ['Idle', 'Run', 'Jump', 'Crouch', 'Death']) {
      const clip = THREE.AnimationClip.findByName(anims.animations, n);
      if (!clip) throw new Error('Word Run: clip ' + n + ' is missing');
      const a = mixer.clipAction(clip); a.setLoop(THREE.LoopRepeat, Infinity); a.clampWhenFinished = false; a.enabled = true; a.setEffectiveWeight(n === 'Idle' ? 1 : 0); a.play();
      act[n] = a;
    }
    mixer.update(0);
    const rig = { kind, info, holder, scene, mesh, bones, ctrl, headPin, backPin, axes, mixer, act, scale: s, H: headBox(info), headVerts, based: false,
      extra: EXTRA.map(n => ({ bone: bones[n], base: new THREE.Quaternion() })),
      dur: { Idle: act.Idle.getClip().duration, Run: act.Run.getClip().duration, Jump: act.Jump.getClip().duration, Crouch: act.Crouch.getClip().duration, Death: act.Death.getClip().duration } };
    this.rigs[kind] = rig;
    // measure the slide once, so the lowest point of the body rests on the road whatever the body type
    const cur = this.rig, vis = holder.visible; this.rig = rig; holder.visible = true; rig.slideY = 0;
    this.update({ slide: 1, running: 1 }, 0); const sp = this.span(); rig.slideY = -sp.low; rig.slideTop = sp.top - sp.low;
    this.update({}, 0); this._trip = this._lean = this._look = this._die = this._off = this._held = this._sq = 0; this._leap = this._lead = -1;
    this.rig = cur; holder.visible = vis;
    return rig;
  }

  /* What the runner wears. character: a key of CHARACTERS; hood and pack: colours; hat: one of HATS; rocket: true for
     the rocket bag; pack: null for no bag. Returns a promise that is done when the look is on screen (changing to a
     character with another body type may need one more small download; everything else is instant). */
  setLook(look) {
    const want = Object.assign({}, this.look, look || {});
    if (HATS.indexOf(want.hat) < 0) want.hat = 'none';
    const id = CHARACTERS[look && look.character] ? look.character : (this.character || DEFAULT_CHARACTER);
    const ch = CHARACTERS[id];
    this._want = { id, want };
    if (this.rigs[ch.body]) { this._apply(id, want); return Promise.resolve(this); }
    return this.prepare(ch.body).then(() => { if (this._want && this._want.id === id) this._apply(this._want.id, this._want.want); return this; });
  }
  _apply(id, look) {
    const ch = CHARACTERS[id], rig = this.rigs[ch.body];
    if (this.rig !== rig) {
      if (this.rig) this.rig.holder.visible = false;
      this.rig = rig; rig.holder.visible = true; this.kind = ch.body;
      rig.headPin.add(this.headMesh); rig.backPin.add(this.bagMesh, this.flames);
    }
    this.character = id; this.look = look;
    paintSkin(this.canvas, ch, look); this.tex.needsUpdate = true;
    // hair piece + hat: one mesh
    const hk = ch.body + '|' + ch.style + '|' + ch.hair + '|' + (ch.accent || '') + '|' + look.hat;
    if (!this.geo[hk]) { const parts = hairParts(ch, rig, look.hat).concat(hatParts(look.hat, rig)); this.geo[hk] = parts.length ? mergeParts(parts) : null; }
    this.headMesh.visible = !!this.geo[hk]; if (this.geo[hk]) this.headMesh.geometry = this.geo[hk];
    // bag
    const hasBag = !!look.pack, bk = ch.body + '|' + (look.rocket ? 'rocket' : 'bag');
    if (hasBag && !this.geo[bk]) {
      const b = bagParts(rig.info, !!look.rocket); this.geo[bk] = mergeParts(b.parts);
      if (b.flame) { const f = b.flame, cone = () => new THREE.ConeGeometry(f.r, f.h, 8, 1, true); this.geo[bk + 'f'] = mergeParts([P(cone(), '#ffffff', -f.x, -f.h / 2, 0, Math.PI), P(cone(), '#ffffff', f.x, -f.h / 2, 0, Math.PI)]); this.geo[bk + 'p'] = f; }
    }
    this.bagMesh.visible = hasBag; if (hasBag) this.bagMesh.geometry = this.geo[bk];
    this.bagMat.color.set(look.rocket ? '#ffffff' : (look.pack || '#ffffff')); this.bagMat.roughness = look.rocket ? 0.4 : 0.6;
    this.flames.visible = hasBag && !!look.rocket;
    if (this.flames.visible) { const f = this._fl = this.geo[bk + 'p']; this.flames.geometry = this.geo[bk + 'f']; this.flames.position.set(0, f.y, f.z); }
    this.ready = true;
  }

  _turn(name, axis, angle) {                       // turn one bone a little, on top of what the clips set
    if (angle === 0) return;
    const b = this.rig.bones[name]; this._q.setFromAxisAngle(this.rig.axes[name][axis], angle); b.quaternion.premultiply(this._q);   // the turn comes first, then the bone's own
  }

  /* Pose the runner for this frame.
     st.phase    the game's stride counter (radians; one full turn = two steps)
     st.running  0..1: 0 standing, 1 running (the game's eased R.run)
     st.air      0..1: 1 while off the ground          st.slide  0..1: 1 while sliding
     st.trip     0..1: jumps to 1 on a hit, eases to 0  st.fall   0..1: grows to 1 when the run ends
     st.vx, st.vy, st.y  sideways speed, upward speed, height above the road (metres)
     st.t        game time in seconds                  st.idle   true on the start screen
     st.sq       optional squash (-1 stretch .. 1 squash), st.yaw optional extra turn of the whole body (radians) */
  update(st, dt) {
    const rig = this.rig; if (!rig) return;
    const A = rig.act, D = rig.dur, t = st.t || 0;
    const run = clamp(st.running || 0, 0, 1), air = clamp(st.air || 0, 0, 1), sl = clamp(st.slide || 0, 0, 1);
    // the fall plays at its own speed from the moment the game's fall number leaves 0
    if ((st.fall || 0) > 0.001) this._die = Math.min(this._die + dt, D.Death); else this._die = 0;
    const fall = smooth(clamp(this._die / 0.14, 0, 1));
    // in the air: a long leaping stride at take-off and landing, knees tucked up at the top. Back on the road the
    // jump counts as over (up 1): the game sets the upward speed to 0 on landing, which would read as the top of the
    // jump and tuck the knees up for one frame.
    const vy = st.vy || 0, ground = (st.y || 0) <= 0 && vy <= 0, up = ground ? 1 : clamp(0.5 - vy / 18.8, 0, 1);      // 0 leaving the ground, 0.5 at the top, 1 coming down
    const tuck = TUCK * Math.sin(Math.PI * up);
    // weights always add up to exactly 1, so the pose never drifts toward the model's rest pose
    const wDeath = fall, rest = 1 - wDeath, wSlide = rest * sl, rest2 = rest - wSlide, crouch = SL.crouch;
    const wJump = rest2 * air * tuck, wRun = rest2 * (run * (1 - air) + air * (1 - tuck)), wIdle = rest2 * (1 - run) * (1 - air);
    // the slide starts from the straight standing pose laid back (with a little of the Crouch clip mixed in)
    A.Death.setEffectiveWeight(wDeath); A.Crouch.setEffectiveWeight(wSlide * crouch); A.Jump.setEffectiveWeight(wJump);
    A.Run.setEffectiveWeight(wRun); A.Idle.setEffectiveWeight(wIdle + wSlide * (1 - crouch));
    // clip times: the run cycle follows the game's stride counter; the others follow the game's own numbers
    // (_off: on landing the run goes on from the stride held in the air, instead of hurrying back to the game's count)
    let cyc = (st.phase || 0) / TAU + this._off; cyc -= Math.floor(cyc);
    if (air > 0.03 && !ground) {                         // hold the widest stride of the run while in the air
      if (this._leap < 0) this._leap = Math.abs(cyc - LEAP_A) < 0.25 || Math.abs(cyc - LEAP_A - 1) < 0.25 || Math.abs(cyc - LEAP_A + 1) < 0.25 ? LEAP_A : LEAP_A + 0.5;
      let d = this._leap - cyc; d -= Math.round(d); d *= smooth(air); cyc += d; cyc -= Math.floor(cyc); this._held = d;
    } else if (this._leap >= 0) { this._off = (this._off + this._held) % 1; cyc += this._held; cyc -= Math.floor(cyc); this._lead = this._leap; this._leap = -1; this._held = 0; }
    A.Run.time = cyc * D.Run;
    A.Idle.time = (t % D.Idle + D.Idle) % D.Idle;
    A.Jump.time = clamp(up * D.Jump, 0, D.Jump - 1e-4);
    A.Crouch.time = D.Crouch - 1e-4;
    A.Death.time = clamp(this._die, 0, D.Death - 1e-4);
    // The mixer only writes a bone when its blended value changed, so first put back what it wrote last time
    // (otherwise the small turns below would pile up on bones that a clip holds still).
    const X = rig.extra;
    if (rig.based) for (let i = 0; i < X.length; i++) X[i].bone.quaternion.copy(X[i].base);
    rig.mixer.update(0);
    for (let i = 0; i < X.length; i++) X[i].base.copy(X[i].bone.quaternion);
    rig.based = true;

    const k = dt > 0 ? 1 - Math.exp(-dt * 22) : 1;
    this._trip += ((st.trip || 0) - this._trip) * k;
    const trip = this._trip * rest, vx = st.vx || 0, inAir = rest2 * air;
    this._lean += (clamp(-vx * 0.045, -0.32, 0.32) - this._lean) * (dt > 0 ? 1 - Math.exp(-dt * 14) : 1);
    const lean = this._lean, upright = (1 - sl) * (1 - fall);
    // small turns on top of the clips. run: nothing; jump: chest forward, one arm forward and one back, knees pulled
    // up at the top; slide: lie back low, one leg straight out in front and one knee bent, one arm trailing on the
    // road and one forward; stumble: pitch forward, arms thrown out, a quick wobble
    const wob = Math.sin(t * 26) * trip, S = wSlide, J = inAir, top = inAir * Math.sin(Math.PI * up);
    const sw = (this._leap >= 0 ? this._leap : this._lead) > LEAP_A + 0.1 ? -1 : 1;       // which leg leads in this jump (kept while the arms come down after it): the arms go the other way round
    const jA = sw > 0 ? JP.armA : JP.armB, jB = sw > 0 ? JP.armB : JP.armA, oA = sw > 0 ? JP.outA : JP.outB, oB = sw > 0 ? JP.outB : JP.outA;
    this._turn('Spine', 0, 0.36 * trip + JP.spine * J + SL.spine * S);
    this._turn('Chest', 0, 0.3 * trip + 0.05 * wob + JP.chest * J + SL.chest * S);
    this._turn('Spine', 2, lean * 0.5 * upright + 0.06 * wob);
    this._turn('Neck', 0, -0.32 * trip + JP.neck * J + SL.neck * S);
    this._turn('LeftArm', 2, 0.9 * trip + oA * J + SL.outA * S); this._turn('RightArm', 2, -0.9 * trip - oB * J - SL.outB * S);
    this._turn('LeftArm', 0, -0.5 * trip + jA * J + SL.armA * S); this._turn('RightArm', 0, -0.5 * trip + jB * J + SL.armB * S);
    this._turn('LeftForeArm', 0, SL.foreA * S); this._turn('RightForeArm', 0, SL.foreB * S);
    this._turn('LeftUpLeg', 0, -0.35 * trip + JP.thigh * top + SL.thighA * S); this._turn('RightUpLeg', 0, 0.25 * trip + JP.thigh * top + SL.thighB * S);
    this._turn('LeftUpLeg', 2, SL.splayA * S); this._turn('RightUpLeg', 2, SL.splayB * S);
    this._turn('LeftLeg', 0, 0.3 * trip + JP.shin * top + SL.shinA * S); this._turn('RightLeg', 0, JP.shin * top + SL.shinB * S);
    // start screen: look around a little; in a run the head turns a little toward the lane it is moving to
    this._look += ((st.idle ? 0.32 * Math.sin(t * 0.7) + (st.look || 0) : 0) - this._look) * (dt > 0 ? 1 - Math.exp(-dt * 6) : 1);
    this._turn('Head', 0, SL.head * S);
    this._turn('Head', 1, this._look * wIdle + clamp(vx * 0.03, -0.3, 0.3) * upright);
    this._turn('Neck', 2, -lean * 0.35 * upright);

    // the whole body: lean and turn into lane changes, lie back in the slide, squash on landing
    this._sq += ((st.sq || 0) - this._sq) * (dt > 0 ? 1 - Math.exp(-dt * 35) : 1);      // the squash on landing comes in over two or three frames
    const B = this.body, sq = this._sq;
    B.rotation.set(SL.back * S - 0.1 * trip, clamp(-vx * 0.02, -0.25, 0.25) * upright + (st.yaw || 0) + SL.yaw * S, lean * 0.6 * upright + SL.roll * S);
    // the fall goes backward in the clip; sliding the body forward as it falls keeps it under the camera (feet slip out in front)
    B.position.set(0, rig.slideY * S, SL.shift * S - FALL_SHIFT * this.height / RUNNER_HEIGHT * fall * smooth(clamp(this._die / D.Death, 0, 1)));
    B.scale.set(1 + 0.08 * sq, 1 - 0.14 * sq, 1 + 0.08 * sq);
    if (this.flames.visible) { this._seed = (this._seed * 16807) % 2147483647; this.flames.scale.set(1, (run > 0.5 ? 1.1 : 0.55) + (this._seed / 2147483647) * 0.45, 1); }
    // the slide: the bag is pressed flat against the back (its back face stays put), so it never sits as a lump
    // between the back and the road
    if (this.bagMesh.visible) {
      const z0 = rig.info.chest.min[2], fz = 1 - BAG_FLAT * S;
      this.bagMesh.scale.z = fz; this.bagMesh.position.set(0, BAG_UP * S, z0 * (1 - fz));
      if (this.flames.visible && this._fl) { this.flames.scale.z = fz; this.flames.position.set(0, this._fl.y + BAG_UP * S, z0 + (this._fl.z - z0) * fz); }
    }
  }

  /* Lowest and highest point of the body above the runner's own origin right now (metres), measured from the bones.
     Slow (it walks every point of the mesh): for loading and tests only, never in the game loop. */
  span() {
    const rig = this.rig, out = { low: 0, top: 0 }; if (!rig) return out;
    this.root.updateMatrixWorld(true); rig.mesh.skeleton.update();
    const P = rig.mesh.geometry.attributes.position, v = new THREE.Vector3(), y0 = this.root.matrixWorld.elements[13];
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); rig.mesh.applyBoneTransform(i, v); v.applyMatrix4(rig.mesh.matrixWorld); if (v.y < lo) lo = v.y; if (v.y > hi) hi = v.y; }
    out.low = lo - y0; out.top = hi - y0; return out;
  }

  dispose() {
    for (const k in this.geo) if (this.geo[k] && this.geo[k].dispose) this.geo[k].dispose();
    this.tex.dispose(); this.skinMat.dispose(); this.partMat.dispose(); this.bagMat.dispose(); this.flameMat.dispose();
    this.shadow.geometry.dispose(); this.shadow.material.dispose();
    for (const k in this.rigs) this.rigs[k].mixer.stopAllAction();
  }
}
// the part of the Jump clip used in the air, and how the slide is laid back (tuned by eye, see the test page)
const TUCK = 0.8;            // how much of the tucked Jump clip is mixed in at the top of a jump
const LEAP_A = 0.375;        // where in the run cycle the stride is widest (the other one is half a cycle later)
// the slide (angles in radians, on top of the clips). back: how far the whole body lies back; shift: metres forward;
// crouch: how much of the Crouch clip is mixed into the standing pose; then turns of single bones. A is the left
// side, B the right.
const SL = { back: 1.05, shift: -0.3, yaw: -0.3, roll: -0.22, crouch: 0, spine: -0.2, chest: 0, neck: 0.4, head: 0.3, outA: 0.4, outB: 1.1, armA: 1.3, armB: 0.3, foreA: 0, foreB: 0,
  thighA: -0.5, shinA: 0, thighB: -1.0, shinB: 1.3, splayA: 0, splayB: 0 };
// the jump, on top of the clips: chest, neck, the two arms (A leads, B trails), a little out to the sides, and the
// extra knee lift at the top
const JP = { spine: 0.15, chest: 0.1, neck: 0.1, armA: -0.6, armB: 0.7, outA: 1.3, outB: 0.1, thigh: -0.6, shin: 0.9 };
const FALL_SHIFT = 0.8;     // metres the body is moved forward over the fall
const BAG_FLAT = 0.45, BAG_UP = 0.06;      // in the slide the bag is this much thinner, and this many metres higher up the back
// head size per body, so the cast shares one look (the feminine model's head is small next to the medium one)
const HEAD_SCALE = { feminine: 1.55 };

/* Load the runner. opts: { character, look, height, files }.
   files (optional) maps 'runner-anims', 'runner-medium' and 'runner-feminine' to URLs; without it the
   URLs are read from <template id="wrAssets"> in the page. Rejects if a file cannot be loaded: the caller should then
   use the plain stand-by runner (runner-simple.js; see "the runner" in word-run.js). */
export async function loadRunner(opts) {
  opts = opts || {};
  const R = new Runner(opts);
  await R.setLook(Object.assign({ character: opts.character || DEFAULT_CHARACTER }, opts.look || {}));
  return R;
}
