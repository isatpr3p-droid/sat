/* isatprep · Word Run · the city street.
   The world the runner runs through: a bright boulevard with buildings wall to wall on both sides, pavements with
   trees, lamps, parked cars and cafe tables, taller blocks behind, a hazy skyline far ahead, clouds and a few birds.

   The models come from the city pack (vendor/wordrun/worlds/city.wrp, made by build/wordrun/pack_world.py from free
   CC0 kits, see vendor/wordrun/CREDITS.txt). The street itself is our own layout: this file decides what stands where.

   How it stays fast:
   - The road is cut into pieces of 40 m. Each piece is TWO meshes: the ground (road, kerbs, pavement) and
     everything standing on it. Seven pieces are on screen and are moved to the front again once they are behind.
   - Twelve different pieces are built before the run starts. A piece that moves to the front gets another one of
     them (sometimes flipped left to right), so the street does not repeat in a fixed order. Nothing is built
     during a run.
   - A piece that is still far away shows a lighter version of itself (plainer buildings, no small things).
   - Faces the camera can never see (backs of buildings, roofs, walls hidden by the next building, the hidden side
     of parked cars) are left out, and the many-sided wheels of the kit's cars and trams are swapped for simple ones.
   - The street uses its own random numbers. It never touches the numbers that place gates, words and obstacles.

   If the pack cannot be loaded, plainPack() gives the same street made of plain coloured blocks, so a run can
   always start.

     const city = makeCity();  scene.add(city.group, city.far);
     const set = await city.build(pack || plainPack());   // slow part, done in small steps
     city.install(set);                                   // swap it in (never during a run)
     city.reset();                                        // back to the start spot
     city.update(z, t);                                   // every frame: z is where the runner is */
import * as THREE from '../../vendor/three/three.module.js';
import { mergePlacements } from './pack.js?v=68bf5b2e90';

const SEG = 40, NSEG = 7;                       // length of one road piece (m) and how many are in the scene
const HALF = 3.6, KERB = 0.16;                  // half the width of the three lanes; height of the pavement
const WALL = 7.0, BAY = 5.7;                    // where the building fronts stand; how far a parking bay cuts into the pavement
const NVAR = 12;                                // how many different road pieces are built

// What the obstacles are. The game uses hz and hb to decide a hit: hz is how far the obstacle reaches toward the
// runner coming up to it, hb how far it reaches on the far side (the same as hz unless it says otherwise).
// Every tall obstacle begins TALL_FRONT in front of its spot, as tall obstacles always did, so there is exactly as
// much time to leave its lane as before; a tram or a goods box is long, and all of that length lies behind its nose.
// heavy: too big to be knocked off the road. w and d size the soft shadow under an obstacle.
// Colours tell the move: red and white stripes = jump over it, yellow and dark = slide under it.
const TALL_FRONT = 0.85;
export const OBSTACLES = {
  low: [{ id: 'barrier', hz: 0.5, w: 2.3, d: 0.8 }, { id: 'boxes', hz: 0.5, w: 2.3, d: 1.0 }, { id: 'planter', hz: 0.5, w: 2.3, d: 0.9 }],
  bar: [{ id: 'arm', hz: 0.18, w: 2.4, d: 0.5 }, { id: 'board', hz: 0.18, w: 2.4, d: 0.5 }],
  tall: [{ id: 'tram', hz: TALL_FRONT, hb: 3.72, heavy: true, w: 2.5, d: 4.9 }, { id: 'crates', hz: TALL_FRONT, w: 2.4, d: 2.0 },
    { id: 'box_red', hz: TALL_FRONT, hb: 2.86, heavy: true, w: 2.5, d: 4.2 }, { id: 'box_blue', hz: TALL_FRONT, hb: 2.86, heavy: true, w: 2.5, d: 4.2 }]
};

/* ------------------------------------------------------------ small helpers */
const ONE = new THREE.Vector3(1, 1, 1), _c = new THREE.Color(), _v = new THREE.Vector3();
const lin = hex => { _c.set(hex); return [_c.r, _c.g, _c.b]; };
const mulc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function rng(seed) {          // the street's own random numbers
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const pick = (R, a) => a[Math.floor(R() * a.length)];

// A shape built from flat coloured faces. It can be placed like a pack model.
class Shape {
  constructor() { this.P = []; this.N = []; this.C = []; this.I = []; this.m = null; }
  // where the next faces go: a spot and a turn (ry: around the up axis, rz: tilt sideways, rx: tilt forward)
  at(x = 0, y = 0, z = 0, ry = 0, rz = 0, rx = 0) {
    this.m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), ONE);
    return this;
  }
  // one flat face. col: one colour, or one colour per corner. both: also seen from behind.
  // hint: a direction the face must look in (the corners are turned around if they were listed the other way).
  poly(pts, col, both, hint) {
    const n = pts.length, q = new Array(n * 3);
    for (let k = 0; k < n; k++) { _v.set(pts[k][0], pts[k][1], pts[k][2]); if (this.m) _v.applyMatrix4(this.m); q[k * 3] = _v.x; q[k * 3 + 1] = _v.y; q[k * 3 + 2] = _v.z; }
    const e = (n - 1) * 3, ax = q[3] - q[0], ay = q[4] - q[1], az = q[5] - q[2], bx = q[e] - q[0], by = q[e + 1] - q[1], bz = q[e + 2] - q[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    let turn = false;
    if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { turn = true; nx = -nx; ny = -ny; nz = -nz; }
    const per = Array.isArray(col[0]);
    for (let s = 0; s < (both ? 2 : 1); s++) {
      const base = this.P.length / 3, f = s ? -1 : 1, back = turn !== !!s;
      for (let k = 0; k < n; k++) { const c = per ? col[k] : col; this.P.push(q[k * 3], q[k * 3 + 1], q[k * 3 + 2]); this.N.push(nx * f, ny * f, nz * f); this.C.push(c[0], c[1], c[2]); }
      for (let k = 1; k < n - 1; k++) { if (back) this.I.push(base, base + k + 1, base + k); else this.I.push(base, base + k, base + k + 1); }
    }
    return this;
  }
  // a flat piece of ground between x0..x1 and z0..z1 at height y, looking up
  flat(x0, x1, z0, z1, y, col) { return this.poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], col, false, [0, 1, 0]); }
  // a box centred on x and z, from o.y (0) up. o.top: another colour on top. o.skip: faces to leave out
  // (t top, b bottom, f front +z, k back -z, l left -x, r right +x). The bottom is left out unless o.skip says otherwise.
  box(w, h, d, col, o) {
    const x = w / 2, z = d / 2, sk = o && o.skip != null ? o.skip : 'b', top = (o && o.top) || col, y0 = (o && o.y) || 0, y1 = y0 + h;
    if (!sk.includes('f')) this.poly([[-x, y0, z], [x, y0, z], [x, y1, z], [-x, y1, z]], col);
    if (!sk.includes('k')) this.poly([[x, y0, -z], [-x, y0, -z], [-x, y1, -z], [x, y1, -z]], col);
    if (!sk.includes('r')) this.poly([[x, y0, z], [x, y0, -z], [x, y1, -z], [x, y1, z]], col);
    if (!sk.includes('l')) this.poly([[-x, y0, -z], [-x, y0, z], [-x, y1, z], [-x, y1, -z]], col);
    if (!sk.includes('t')) this.poly([[-x, y1, z], [x, y1, z], [x, y1, -z], [-x, y1, -z]], top);
    if (!sk.includes('b')) this.poly([[-x, y0, -z], [x, y0, -z], [x, y0, z], [-x, y0, z]], col);
    return this;
  }
  // a simple wheel lying on its side along x: tyre and one flat cap on the +x side
  wheel(r, w, tyre, cap) {
    const n = 10, a = k => (k + 0.5) / n * Math.PI * 2, x = w / 2;
    for (let k = 0; k < n; k++) {
      const y0 = Math.cos(a(k)) * r, z0 = Math.sin(a(k)) * r, y1 = Math.cos(a(k + 1)) * r, z1 = Math.sin(a(k + 1)) * r;
      this.poly([[-x, y0, z0], [x, y0, z0], [x, y1, z1], [-x, y1, z1]], tyre, false, [0, (y0 + y1) / 2, (z0 + z1) / 2]);
    }
    const ring = []; for (let k = 0; k < n; k++) ring.push([x, Math.cos(a(k)) * r, Math.sin(a(k)) * r]);
    this.poly(ring, tyre, false, [1, 0, 0]);
    const hub = []; for (let k = 0; k < n; k++) hub.push([x + 0.012, Math.cos(a(k)) * r * 0.52, Math.sin(a(k)) * r * 0.52]);
    return this.poly(hub, cap, false, [1, 0, 0]);
  }
  prefab(name) {
    const nv = this.P.length / 3, pos = new Float32Array(this.P), nrm = new Int8Array(nv * 3), col = new Float32Array(this.C);
    for (let i = 0; i < nv * 3; i++) nrm[i] = Math.round(this.N[i] * 127);
    const idx = nv > 65535 ? new Uint32Array(this.I) : new Uint16Array(this.I);
    return wrap(name || 'shape', pos, nrm, col, idx);
  }
}
function wrap(name, pos, nrm, col, idx) {
  const box = new THREE.Box3();
  for (let i = 0; i < pos.length; i += 3) box.expandByPoint(_v.set(pos[i], pos[i + 1], pos[i + 2]));
  return { name, verts: pos.length / 3, tris: idx.length / 3, pos, nrm, col, idx, box, size: box.getSize(new THREE.Vector3()),
    walls: { left: box.min.x, right: box.max.x, back: box.min.z, front: box.max.z } };
}
const like = (pf, o) => Object.assign({ name: pf.name, verts: pf.verts, tris: pf.tris, pos: pf.pos, nrm: pf.nrm, col: pf.col, idx: pf.idx, box: pf.box, size: pf.size, walls: pf.walls }, o);
// Leave out the triangles that drop(T) says yes to. T tells where the triangle is, which way it looks and its colour.
const T = { minx: 0, maxx: 0, miny: 0, maxy: 0, minz: 0, maxz: 0, nx: 0, ny: 0, nz: 0, r: 0, g: 0, b: 0, lum: 0 };
function cut(pf, drop) {
  const I = pf.idx, P = pf.pos, N = pf.nrm, C = pf.col, out = new I.constructor(I.length); let k = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    T.minx = Math.min(P[a], P[b], P[c]); T.maxx = Math.max(P[a], P[b], P[c]);
    T.miny = Math.min(P[a + 1], P[b + 1], P[c + 1]); T.maxy = Math.max(P[a + 1], P[b + 1], P[c + 1]);
    T.minz = Math.min(P[a + 2], P[b + 2], P[c + 2]); T.maxz = Math.max(P[a + 2], P[b + 2], P[c + 2]);
    const fx = N[a] + N[b] + N[c], fy = N[a + 1] + N[b + 1] + N[c + 1], fz = N[a + 2] + N[b + 2] + N[c + 2], l = Math.hypot(fx, fy, fz) || 1;
    T.nx = fx / l; T.ny = fy / l; T.nz = fz / l;
    T.r = (C[a] + C[b] + C[c]) / 3; T.g = (C[a + 1] + C[b + 1] + C[c + 1]) / 3; T.b = (C[a + 2] + C[b + 2] + C[c + 2]) / 3; T.lum = (T.r + T.g + T.b) / 3;
    if (drop(T)) continue;
    out[k++] = I[t]; out[k++] = I[t + 1]; out[k++] = I[t + 2];
  }
  return like(pf, { idx: out.slice(0, k), tris: k / 3 });
}
// Several placed models joined into one model that can be placed again.
function bake(list, name) {
  const g = mergePlacements(null, list, { floatColors: true }); if (!g) return new Shape().prefab(name);
  return wrap(name, g.attributes.position.array, g.attributes.normal.array, g.attributes.color.array, g.index.array);
}
// The same model in another colour (keeps its light and dark faces).
function recolor(pf, hex) {
  const base = lin(hex), C = pf.col, out = new Float32Array(C.length); let m = 0;
  for (let i = 0; i < C.length; i += 3) m += C[i] + C[i + 1] + C[i + 2];
  m = m / C.length || 1;
  for (let i = 0; i < C.length; i += 3) { const k = Math.min(1.5, (C[i] + C[i + 1] + C[i + 2]) / 3 / m); out[i] = Math.min(1, base[0] * k); out[i + 1] = Math.min(1, base[1] * k); out[i + 2] = Math.min(1, base[2] * k); }
  return like(pf, { col: out });
}
// Softer, friendlier colours: very dark walls come up a little and everything gets slightly more colour.
function grade(pf) {
  const C = pf.col, out = new Float32Array(C.length);
  for (let i = 0; i < C.length; i += 3) {
    let r = C[i], g = C[i + 1], b = C[i + 2]; const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = l + (r - l) * 1.12; g = l + (g - l) * 1.12; b = l + (b - l) * 1.12;
    out[i] = Math.min(1, Math.max(0, r) + 0.05 * (1 - r) * (1 - r)); out[i + 1] = Math.min(1, Math.max(0, g) + 0.05 * (1 - g) * (1 - g)); out[i + 2] = Math.min(1, Math.max(0, b) + 0.05 * (1 - b) * (1 - b));
  }
  return like(pf, { col: out });
}
// A far tower in the haze: its foot melts into the warm horizon and its top keeps a little of its own colour.
function hazed(pf, horizon, cool) {
  const C = pf.col, P = pf.pos, out = new Float32Array(C.length), H = pf.box.max.y || 1;
  for (let i = 0; i < C.length; i += 3) {
    const u = Math.min(1, Math.max(0, P[i + 1] / H)), k = 0.93 - 0.33 * u;
    for (let j = 0; j < 3; j++) { const to = horizon[j] + (cool[j] - horizon[j]) * u; out[i + j] = C[i + j] + (to - C[i + j]) * k; }
  }
  return like(pf, { col: out });
}
// One material for everything from the pack: the painted colours, soft light, and a little light of their own
// so that walls in the shade stay bright and friendly.
function softLit(mat, k) {
  mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * ' + k.toFixed(3) + ';'); };
  mat.customProgramCacheKey = () => 'soft' + k;
  return mat;
}

/* ------------------------------------------------------------ the stand-by street (no pack) */
// name: width, height, depth, colour, roof colour
const PLAIN = {
  bld_a: [4.8, 6.2, 5.2, '#3f8f99', '#8f9aa0'], bld_b: [6.4, 6.2, 5.2, '#d9814a', '#8f9aa0'], bld_c: [4.8, 9, 5.2, '#d8574f', '#8f9aa0'], bld_d: [6.4, 9, 5.2, '#3fa56f', '#8f9aa0'],
  bld_e: [8, 9, 5.2, '#c9694a', '#8f9aa0'], bld_f: [8, 9, 5.2, '#e0b04a', '#8f9aa0'], bld_g: [8, 9, 5.2, '#4f8fb5', '#8f9aa0'], bld_h: [8, 11.8, 5.2, '#5f7fb0', '#8f9aa0'],
  car_hatch: [1.68, 1.4, 3.2, '#d8453a'], car_sedan: [1.68, 1.4, 3.7, '#4f7fb5'], car_wagon: [1.68, 1.4, 3.7, '#3fa56f'], car_taxi: [1.68, 1.5, 3.7, '#e9b93a'], car_police: [1.68, 1.5, 3.7, '#e8eaee'],
  streetlight: [0.14, 3.8, 0.14, '#6f7680'], light_c: [0.16, 3.8, 0.16, '#6f7680'], bench: [1.6, 0.4, 0.6, '#b9774f'], bush: [0.76, 1.5, 0.8, '#3fa56f'], hydrant: [0.4, 0.9, 0.4, '#d8453a'],
  dumpster: [2.2, 1.2, 1.4, '#3fa56f'], box_a: [0.8, 0.7, 0.8, '#d9b07a'], box_b: [0.6, 0.68, 0.6, '#cfa26c'],
  parasol_a: [1.7, 2.2, 1.7, '#3fa56f'], parasol_b: [1.7, 2.2, 1.7, '#3fa56f'],
  far_a: [6, 24, 6, '#e9edf2'], far_b: [6, 26.7, 6, '#e9edf2'], far_c: [6, 27, 6, '#e9edf2'], far_d: [6, 21, 6, '#e9edf2'], far_e: [6, 21.6, 6, '#e9edf2'], far_f: [6, 24, 6, '#dfe8f2'],
  far_g: [6, 24, 6, '#dfe8f2'], far_h: [6, 25.2, 6, '#dfe8f2'], far_i: [6, 21.3, 6, '#e9edf2'], far_j: [6, 21, 6, '#e9edf2'], far_k: [6, 18.6, 6, '#e9edf2'], far_l: [6, 22.2, 6, '#e9edf2'], far_m: [6, 23.7, 6, '#e9edf2'],
  tower_a: [9, 20, 9, '#8fb5dc'], tower_b: [9, 31, 9, '#8fb5dc'], tower_c: [9, 28, 9, '#8fb5dc'],
  tram_b: [2.19, 3.1, 4.57, '#e9b93a', '#6f7680'], wagon_red: [1.8, 2.45, 4.86, '#d8453a'], wagon_blue: [1.8, 2.45, 4.86, '#4f7fd8']
};
// The same street from plain coloured blocks, for when the pack file does not arrive.
export function plainPack() {
  const prefabs = {};
  for (const n in PLAIN) {
    const [w, h, d, c, top] = PLAIN[n], s = new Shape();
    s.box(w, h, d, lin(c), { top: top ? lin(top) : mulc(lin(c), 1.1), skip: '' });
    if (n.startsWith('bld_')) {                      // rows of windows on the front
      const win = lin('#eaf3f7');
      for (let y = 3.6; y < h - 1; y += 2.8) for (let x = -w / 2 + 0.8; x < w / 2 - 0.7; x += 1.6) s.poly([[x - 0.4, y, d / 2 + 0.02], [x + 0.4, y, d / 2 + 0.02], [x + 0.4, y + 1.3, d / 2 + 0.02], [x - 0.4, y + 1.3, d / 2 + 0.02]], win);
      s.poly([[-w / 2 + 0.5, 0.3, d / 2 + 0.02], [w / 2 - 0.5, 0.3, d / 2 + 0.02], [w / 2 - 0.5, 2.5, d / 2 + 0.02], [-w / 2 + 0.5, 2.5, d / 2 + 0.02]], lin('#f4ead8'));
    }
    prefabs[n] = s.prefab(n);
  }
  return { world: 'city', plain: true, prefabs, names: Object.keys(prefabs) };
}

/* ------------------------------------------------------------ colours of the street */
const K = {
  road: lin('#5b6172'), road2: lin('#585e6f'), mark: lin('#e6e0cc'), edge: lin('#aeb0b3'), zebra: lin('#d9d5c6'), bay: lin('#4d5263'),
  kerb: lin('#dcd6c8'), kerbSide: lin('#b3ad9f'), pave: lin('#c9c0ae'), pave2: lin('#beb5a3'), paveWall: lin('#9c9383'),
  wood: lin('#a9764a'), woodDark: lin('#7d5636'), stone: lin('#b8b2a6'), soil: lin('#57432f'), trunk: lin('#80593a'),
  tyre: lin('#2b2e38'), hub: lin('#c3c8d0'),
  red: lin('#e2453a'), white: lin('#f6f3ea'), yellow: lin('#f5c02e'), dark: lin('#2c303a'), steel: lin('#8d95a3'), amber: lin('#ff9a2e'),
  blue: lin('#2f7fd6'), teal: lin('#2f9f93'), coral: lin('#ef6f5a'), green: lin('#2fa06a'), pink: lin('#f3a0b8'), purple: lin('#8a6fd0')
};
const FLAGS = ['#ef5a4a', '#f5c02e', '#2fa06a', '#2f7fd6', '#f3a0b8', '#f6f3ea', '#ff9a2e'].map(lin);
const LEAVES = ['#4fae62', '#6bbb55', '#3f9f6a', '#8cc152', '#f2a2bd'];
const HAZE = ['#f1e2d0', '#dfe6ee', '#ece4d8', '#e3dcd6', '#d9e3ee'];       // soft tints for the tall blocks behind the street

/* ------------------------------------------------------------ the city */
export function makeCity(o) {
  const HOR = lin((o && o.horizon) || '#f7e6c9');                     // the colour of the haze at the end of the street
  const mat = softLit(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.34);
  // the same look for the obstacles, as a material of its own: they are drawn as batches of copies, and one material
  // shared between batches and plain models makes the renderer look its shader up again on every switch
  const obMat = softLit(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.34);
  const farMat = softLit(new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }), 0.7);
  const cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const birdMat = new THREE.MeshBasicMaterial({ color: '#4b5568', fog: false, side: THREE.DoubleSide });
  const group = new THREE.Group(), far = new THREE.Group();
  const tiny = new THREE.BufferGeometry(); tiny.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
  tiny.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); tiny.setAttribute('color', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));

  // the road pieces: a group with the ground and the things standing on it
  const segs = [];
  for (let i = 0; i < NSEG; i++) {
    const g = new THREE.Group(), ground = new THREE.Mesh(tiny, mat), scenery = new THREE.Mesh(tiny, mat);
    ground.receiveShadow = true; g.add(ground, scenery); g.position.z = SEG - i * SEG; g.visible = false;
    g.userData = { ground, scenery, v: -1, one: null }; group.add(g); segs.push(g);
  }
  const cap = new THREE.Mesh(tiny, mat); cap.visible = false; cap.position.z = SEG; cap.receiveShadow = true; group.add(cap);   // the little square behind the start spot
  // until the street is ready: a plain strip of road, so the runner never stands on nothing
  const bare = (() => {
    const s = new Shape();
    s.flat(-HALF, HALF, 60, -260, 0, K.road);
    for (const sd of [-1, 1]) { s.flat(sd * HALF, sd * (WALL + 6), 60, -260, KERB, K.pave); s.poly([[sd * HALF, 0, 60], [sd * HALF, 0, -260], [sd * HALF, KERB, -260], [sd * HALF, KERB, 60]], K.kerbSide, false, [-sd, 0, 0]); }
    const m = new THREE.Mesh(mergePlacements(null, [{ prefab: s.prefab('bare') }]), mat); m.receiveShadow = true; m.frustumCulled = false; group.add(m); return m;
  })();
  const skyline = new THREE.Mesh(tiny, farMat), clouds = new THREE.Mesh(tiny, cloudMat);
  skyline.visible = clouds.visible = false; skyline.frustumCulled = clouds.frustumCulled = false; far.add(skyline, clouds);
  // birds: a few small V shapes that flap by squashing up and down
  const NB = 6, birdGeo = new THREE.BufferGeometry();
  birdGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.18, -0.8, 0.3, 0, 0, 0, -0.18, 0, 0, 0.18, 0, 0, -0.18, 0.8, 0.3, 0], 3));
  const birds = new THREE.InstancedMesh(birdGeo, birdMat, NB); birds.frustumCulled = false; far.add(birds);
  const dummy = new THREE.Object3D();

  // view: how far the street is drawn; liteAt: from how far a piece shows its lighter version (the game sets both)
  const city = { group, far, segs, mat, obMat, ready: false, plain: false, view: 240, liteAt: 70, set: null, stats: null };
  let seedNow = 90210, bagR = rng(seedNow), lastT = 0;

  /* ---------------------------------------------------------- building one set of everything from a pack */
  // pause(): the game hands this in so that the work is done in small steps and never during a run
  city.build = async function (pack, pause) {
    const wait = pause || (() => new Promise(r => setTimeout(r, 0)));
    const plain = !!pack.plain, cache = {};
    const raw = n => pack.prefabs[n] || (cache['!' + n] || (cache['!' + n] = new Shape().box(1, 1, 1, K.steel).prefab(n)));
    const G = n => cache[n] || (cache[n] = plain ? raw(n) : grade(raw(n)));                 // a pack model in the street's colours
    const memo = (key, make) => cache[key] || (cache[key] = make());
    const geo = (list, cull) => mergePlacements(pack, list, cull ? { cull } : null) || tiny;
    // faces never seen from behind the runner: those looking away down the road, flat tops above the camera, undersides below it
    const CULL_RUN = [{ nz: -1, min: 0.85 }, { ny: 1, min: 0.98, above: 3.7 }, { ny: -1, min: 0.98, below: 2.6 }];
    const CULL_START = [{ ny: 1, min: 0.98, above: 4.2 }];                                    // around the start spot the camera looks from the front too

    /* ---- pieces put together from pack models and simple shapes ---- */
    const BLD = { bld_a: [4.8, 6.2], bld_b: [6.4, 6.2], bld_c: [4.8, 9], bld_d: [6.4, 9], bld_e: [8, 9], bld_f: [8, 9], bld_g: [8, 9], bld_h: [8, 11.8] };   // width along the street, height
    const BLD_PICK = ['bld_a', 'bld_a', 'bld_a', 'bld_b', 'bld_b', 'bld_b', 'bld_c', 'bld_c', 'bld_d', 'bld_d', 'bld_e', 'bld_e', 'bld_f', 'bld_g', 'bld_g', 'bld_h'];
    const SHOPS = { bld_a: 1, bld_e: 1, bld_g: 1 };                                         // these have a shop front with an awning
    // a street building for one side of the road. near: how tall the building before it is (its wall hides ours up to there).
    // lite: the far version, without the thin sides of window frames and ledges (only what faces the street, and big faces)
    const building = (n, sd, near, full, lite) => memo(n + '|' + sd + '|' + near + '|' + (full ? 1 : lite ? 2 : 0), () => {
      const pf = G(n), b = pf.box;
      return cut(pf, t => {
        if (t.nz < -0.85) return true;                                                       // the back
        if (t.ny > 0.9 && t.miny > (full ? 4.2 : 3.7)) return true;                          // roofs and ledges above eye height
        if (full) return false;
        if (t.ny < -0.9 && t.maxy < 2.6) return true;                                        // undersides below eye height
        if (t.nx * sd < -0.85) return true;                                                  // the side that looks away down the road
        // the side wall that looks back at the camera: hidden by the building before this one, up to its roof
        if (t.nx * sd > 0.85 && t.maxy < near - 0.05 && (sd > 0 ? t.minx > b.max.x - 0.12 : t.maxx < b.min.x + 0.12)) return true;
        if (lite && t.nz < 0.5 && Math.max(t.maxx - t.minx, t.maxy - t.miny, t.maxz - t.minz) < 1.2) return true;
        return false;
      });
    });
    // a tall pale block for the second row: only what shows above the street's roofs
    const block = n => memo('blk|' + n, () => cut(G(n), t => t.maxy < 5.6 || t.nz < -0.85 || (t.ny < -0.9 && t.maxy < 12)));
    // a parked car, seen from the road and from behind. The kit's many-sided wheels are swapped for two simple ones
    // on the road side; the kerb side, the far end and the floor are left out.
    // tail: the car is turned around, so its tail (not its nose) points at the camera.
    const car = (n, tail) => memo('car|' + n + (tail ? '|t' : ''), () => {
      const src = raw(n), P = src.pos, C = src.col, I = src.idx, wh = [null, null];          // the front and the back wheel: [z0, z1, top, x0, x1]
      const tri = (t, f) => f(I[t] * 3, I[t + 1] * 3, I[t + 2] * 3);
      if (!plain) for (let t = 0; t < I.length; t += 3) tri(t, (a, b, c) => {                // the tyres are the only parts in these dark greys
        const l = (C[a] + C[a + 1] + C[a + 2] + C[b] + C[b + 1] + C[b + 2] + C[c] + C[c + 1] + C[c + 2]) / 9;
        if (l < 0.035 || l > 0.065 || Math.min(P[a], P[b], P[c]) < 0.5) return;
        const q = wh[P[a + 2] > 0 ? 0 : 1] || (wh[P[a + 2] > 0 ? 0 : 1] = [9, -9, 0, 9, -9]);
        for (const k of [a, b, c]) { q[0] = Math.min(q[0], P[k + 2]); q[1] = Math.max(q[1], P[k + 2]); q[2] = Math.max(q[2], P[k + 1]); q[3] = Math.min(q[3], P[k]); q[4] = Math.max(q[4], P[k]); }
      });
      const wheels = wh.filter(Boolean).map(q => ({ z: (q[0] + q[1]) / 2, r: Math.max(q[2], q[1] - q[0]) / 2, x0: q[3], x1: q[4] }));
      const inWheel = k => wheels.some(w => Math.abs(P[k]) > w.x0 - 0.02 && Math.hypot(P[k + 1] - w.r, P[k + 2] - w.z) < w.r + 0.02);
      const keep = new I.constructor(I.length); let nk = 0;
      for (let t = 0; t < I.length; t += 3) tri(t, (a, b, c) => { if (!(inWheel(a) && inWheel(b) && inWheel(c))) { keep[nk++] = I[t]; keep[nk++] = I[t + 1]; keep[nk++] = I[t + 2]; } });
      const far = tail ? 1 : -1;
      const body = cut(like(G(n), { idx: keep.slice(0, nk), tris: nk / 3 }), t => t.nx < -0.7 || t.maxx < -0.3 || t.nz * far > 0.7 || (t.ny < -0.9 && t.maxy < 0.3));
      const s = new Shape();
      for (const w of wheels) s.at((w.x0 + w.x1) / 2, w.r, w.z).wheel(w.r, w.x1 - w.x0, K.tyre, K.hub);
      return bake([{ prefab: body }, { prefab: s.prefab('wheels') }], 'car');
    });
    // a street tree: the kit's green shrub, bigger and recoloured, on a trunk in a stone planter
    const tree = k => memo('tree|' + k, () => {
      const leaf = recolor(cut(raw('bush'), t => t.r > t.g), LEAVES[k % 5]), s = new Shape();
      s.box(0.95, 0.42, 0.95, K.stone, { top: K.soil }); s.box(0.17, 1.5, 0.17, K.trunk, { y: 0.4 });
      const sc = 2.5 + (k % 3) * 0.25;
      return bake([{ prefab: s.prefab('planter') }, { prefab: leaf, y: 1.7 - 0.5 * sc, scale: [sc, sc, sc] }], 'tree');
    });
    const lamp = () => memo('lamp', () => cut(G('streetlight'), t => t.ny < -0.9 && t.maxy < 0.1));
    // a string of little flags across the street, from wall to wall
    const bunting = (y, k) => memo('bunt|' + y + '|' + k, () => {
      const s = new Shape(), n = 21, at = i => { const x = -WALL + 2 * WALL * i / n, u = x / WALL; return [x, y - 1.1 * (1 - u * u)]; };
      for (let i = 0; i < n; i++) {
        const [x0, y0] = at(i), [x1, y1] = at(i + 1), c = FLAGS[(i + k) % FLAGS.length];
        s.poly([[x0, y0, 0], [x1, y1, 0], [x1, y1 + 0.05, 0], [x0, y0 + 0.05, 0]], K.dark, true);
        s.poly([[x0 + 0.08, y0, 0], [x1 - 0.08, y1, 0], [(x0 + x1) / 2, (y0 + y1) / 2 - 0.62, 0]], c, true);
      }
      return s.prefab('bunting');
    });
    // a footbridge over the street: deck, coloured railings, two pillars on the pavements
    const bridge = k => memo('bridge|' + k, () => {
      const s = new Shape(), rail = [K.teal, K.coral, K.blue][k % 3], deck = lin('#efe9dc'), under = lin('#b9b2a4');
      s.at(0, 5.2, 0).box(WALL * 2 + 0.6, 0.38, 2.6, deck, { skip: '' , top: under });
      s.at(0, 5.0, 0).box(WALL * 2 + 0.6, 0.2, 1.2, under, { skip: 't' });
      for (const z of [-1.26, 1.26]) {
        s.at(0, 5.58, z).box(WALL * 2 + 0.6, 0.16, 0.1, rail, { skip: '' }); s.at(0, 6.42, z).box(WALL * 2 + 0.6, 0.12, 0.12, deck, { skip: '' });
        for (let x = -WALL; x <= WALL + 0.01; x += 1.4) s.at(x, 5.58, z).box(0.1, 0.9, 0.1, deck, { skip: 'tb' });
        for (let x = -WALL + 0.7, i = 0; x < WALL; x += 1.4, i++) if (i % 2 === 0) s.at(x, 5.78, z).box(1.24, 0.6, 0.05, rail, { skip: 'tblr' });
      }
      for (const x of [-4.5, 4.5]) { s.at(x, 0, 0).box(0.55, 5.0, 0.55, deck, { skip: 'tb' }); s.at(x, 0, 0).box(0.8, 0.5, 0.8, under, { skip: 'b' }); s.at(x, 4.6, 0).box(0.9, 0.4, 1.4, under, { skip: 't' }); }
      return s.prefab('bridge');
    });
    // a cloth banner on two tall poles, in blocks of colour
    const banner = k => memo('banner|' + k, () => {
      const s = new Shape(), cols = [[K.green, K.white, K.yellow], [K.blue, K.white, K.coral], [K.purple, K.yellow, K.white]][k % 3];
      for (const x of [-4.15, 4.15]) { s.at(x, 0, 0).box(0.16, 7.2, 0.16, K.steel, { skip: 'b' }); s.at(x, 0, 0).box(0.42, 0.5, 0.42, K.dark); s.at(x, 7.2, 0).box(0.3, 0.3, 0.3, K.yellow, { skip: '' }); }
      const x0 = -4.07, w = 8.14 / 7;
      for (let i = 0; i < 7; i++) {
        const a = x0 + i * w, b = a + w, c = cols[i % 3], dip = i % 2 ? 0.28 : 0;
        s.at().poly([[a, 5.55 + dip, 0], [b, 5.55 + 0.28 - dip, 0], [b, 6.75, 0], [a, 6.75, 0]], c, true);
      }
      s.at().poly([[x0, 6.75, 0], [-x0, 6.75, 0], [-x0, 6.9, 0], [x0, 6.9, 0]], K.dark, true);
      return s.prefab('banner');
    });

    /* ---- one road piece: first decide what stands where, then make the ground and the things on it ---- */
    // which buildings stand along one side, filling the 40 m exactly (they are stretched a few per cent to fit)
    function rowOf(R) {
      const row = []; let sum = 0, last = '';
      while (SEG - sum > 2.4) {
        const left = SEG - sum; let n = pick(R, BLD_PICK), tries = 0;
        while ((n === last || (left < 8 && Math.abs(BLD[n][0] - left) > 1.7)) && tries++ < 40) n = pick(R, BLD_PICK);
        row.push({ n, w: BLD[n][0], h: BLD[n][1] }); sum += BLD[n][0]; last = n;
      }
      let z = 0; for (const b of row) { b.w *= SEG / sum; b.z = z - b.w / 2; z -= b.w; }
      return row;
    }
    function plan(seed, over, start) {
      const R = rng(seed), L = { over, start, rows: {}, bays: {}, shade: [], items: [], feet: [], marks: [], R };
      const oz = over === 'bridge' ? -19 : over === 'cross' ? -20 : over === 'banner' ? -12 : null;   // where the thing over the road stands
      L.oz = oz;
      if (over === 'bridge') L.shade.push([oz + 4.4, oz + 1.2, 0.74]);                        // the bridge's shadow on the road
      if (start === 'A') L.cross = [-33.2, -36.8]; else if (over === 'cross') L.cross = [oz + 1.8, oz - 1.8];
      for (const sd of [-1, 1]) {
        L.rows[sd] = rowOf(R);
        const lamps = sd < 0 ? [-10] : [-30], slots = sd < 0 ? [[-8.5, -21.5], [-28.5, -38.5]] : [[-1.5, -11.5], [-18.5, -31.5]];
        const bays = L.bays[sd] = [];
        for (const [a, b] of slots) {
          if (R() > 0.52 || start === 'A' || (start && a > -8)) continue;            // no parked cars right by the start spot: the camera looks from the front there
          const two = a - b > 11.4 && R() < 0.35, len = two ? 10.8 : 5.6, z0 = a - R() * (a - b - len);
          if (oz != null && z0 > oz - 3.2 && z0 - len < oz + 3.2) continue;                  // keep clear of bridge pillars, banner poles and crossings
          if (L.cross && z0 > L.cross[1] - 1 && z0 - len < L.cross[0] + 1) continue;
          const bay = { z0, z1: z0 - len, cars: [] }; bays.push(bay);
          for (let k = 0; k < (two ? 2 : 1); k++) { const r = R(), zc = z0 - 2.8 - k * 5.4; bay.cars.push({ zc, what: r < 0.72 ? pick(R, ['car_hatch', 'car_sedan', 'car_wagon', 'car_taxi', 'car_sedan', 'car_hatch', 'car_police']) : r < 0.86 ? 'bin' : '' }); }
        }
        const inBay = (z, pad) => bays.some(b => z < b.z0 + pad && z > b.z1 - pad);
        const nearOver = (z, pad) => (oz != null && Math.abs(z - oz) < pad) || (L.cross && z < L.cross[0] + 1.2 && z > L.cross[1] - 1.2);
        const kx = sd * (HALF + 0.72), wx = sd * (WALL - 0.62), face = sd < 0 ? Math.PI / 2 : -Math.PI / 2;
        // along the kerb: lamps, trees, a hydrant
        for (const z of lamps) if (!nearOver(z, 1.5)) { L.items.push({ prefab: lamp(), x: sd * (HALF + 0.55), y: KERB, z, rotY: sd < 0 ? Math.PI : 0, scale: 1.25 }); L.feet.push([sd * (HALF + 0.68), z, 0.34, 0.5]); }
        for (let z = -2.4; z > -SEG + 1; z -= 6.4) {
          if (inBay(z, 0.9) || nearOver(z, 2.6) || lamps.some(l => Math.abs(l - z) < 2.3)) continue;
          const r = R();
          if (r < 0.7) { const tz = z + R() - 0.5; L.items.push({ prefab: tree(Math.floor(R() * 15)), x: kx + sd * 0.1, y: KERB, z: tz, rotY: R() * 6 }); L.feet.push([kx + sd * 0.42, tz, 0.9, 0.6]); }
          else if (r < 0.82) { L.items.push({ small: true, prefab: G('hydrant'), x: kx - sd * 0.2, y: KERB, z, rotY: face }); L.feet.push([kx + sd * 0.02, z, 0.36, 0.5]); }
        }
        // along the walls: cafe parasols in front of shops, benches, boxes
        for (const b of L.rows[sd]) {
          const r = R(), z = b.z + (R() - 0.5) * (b.w - 3.4);
          if (SHOPS[b.n] && r < 0.6 && !inBay(z, 1.3)) { L.items.push({ prefab: G(R() < 0.5 ? 'parasol_a' : 'parasol_b'), x: sd * (WALL - 1.3), y: KERB, z, rotY: R() * 6, tint: pick(R, ['#ffffff', '#ffd9c2', '#fff0b0', '#cfe6ff']) }); L.feet.push([sd * (WALL - 1.3), z, 1.0, 0.68]); }
          else if (r < 0.2) L.items.push({ small: true, prefab: G('bench'), x: wx, y: KERB, z, rotY: face });
          else if (r < 0.36) { L.items.push({ small: true, prefab: G('box_a'), x: wx, y: KERB, z, rotY: R() }); if (R() < 0.6) L.items.push({ small: true, prefab: G('box_b'), x: wx - sd * 0.1, y: KERB, z: z - 0.85, rotY: R() }); }
        }
        // in the parking bays
        for (const bay of bays) for (const c of bay.cars) {
          if (c.what === 'bin') { L.items.push({ prefab: G('dumpster'), x: sd * (HALF + 1.02), z: c.zc, rotY: face + (R() - 0.5) * 0.1, scale: 0.92 }); R(); }
          else if (c.what) L.items.push({ prefab: car(c.what, sd > 0), x: sd * (HALF + 1.03), z: c.zc, rotY: sd < 0 ? 0 : Math.PI, tint: pick(R, ['#ffffff', '#ffffff', '#ffe9d0', '#e2f0ff']) });
        }
        // the second row: tall pale blocks behind, sometimes a glass tower
        for (let z = -5 + (sd < 0 ? 0 : -6); z > -SEG + 1; z -= 13) {
          const r = R();
          if (r < 0.07 && !start) L.items.push({ prefab: block(pick(R, ['tower_a', 'tower_c', 'tower_b'])), x: sd * (WALL + 10.6), z: z + R() * 3, rotY: face });
          else if (r < 0.9) L.items.push({ prefab: block(pick(R, ['far_a', 'far_b', 'far_c', 'far_d', 'far_e', 'far_f', 'far_g', 'far_i', 'far_j', 'far_k', 'far_l', 'far_m'])), x: sd * (WALL + 8.4 + R() * 1.5), z: z + R() * 3, rotY: face, scale: [1.15, 0.8 + R() * 0.35, 1.15], tint: pick(R, HAZE) });
        }
      }
      // over the road
      if (over === 'bridge') L.items.push({ prefab: bridge(Math.floor(R() * 3)), z: oz });
      else if (over === 'banner') { L.items.push({ prefab: banner(Math.floor(R() * 3)), z: oz, keepAll: true }); L.items.push({ prefab: bunting(8.2, 2), z: -30, keepAll: true }); }
      else if (over === 'cross') for (const sd of [-1, 1]) L.items.push({ prefab: G('light_c'), x: sd * (HALF + 0.45 - 1.96), y: KERB, z: oz + sd * 2.6, rotY: sd < 0 ? Math.PI : 0, scale: [1.35, 1.62, 1.35] });   // tall, so the lamps pass well above the camera
      else if (over === 'flags') { L.items.push({ prefab: bunting(8.3, Math.floor(R() * 7)), z: -9 - R() * 4, keepAll: true }); L.items.push({ prefab: bunting(7.8, Math.floor(R() * 7)), z: -27 - R() * 6, keepAll: true }); }
      else if (over === 'flag') L.items.push({ prefab: bunting(8, Math.floor(R() * 7)), z: -16 - R() * 10, keepAll: true });
      // painted on the road, from numbers of their own: arrows in the lanes, a mended patch or two, a drain cover
      const M = rng(seed * 31 + 5), clearOf = (z, pad) => !(L.cross && z < L.cross[0] + pad && z > L.cross[1] - pad);
      if (over === 'cross') L.marks.push(['arrows', 0, oz + 7.5]);
      else if (!start && M() < 0.5) { const z = -6 - M() * 26; if (clearOf(z, 5)) L.marks.push(['arrows', 0, z]); }
      for (let k = 0; k < 2; k++) { const x = (Math.floor(M() * 3) - 1) * 2.4 + (M() - 0.5) * 0.5, z = -3 - M() * 32, w = 1.1 + M() * 0.8, l = 1.6 + M() * 2.2, tone = M() < 0.5 ? 0.92 : 1.07; if (clearOf(z, l + 1)) L.marks.push(['patch', x, z, w, l, tone]); }
      if (M() < 0.6) { const x = (M() < 0.5 ? -1 : 1) * (1.2 + 0.62), z = -4 - M() * 32; if (clearOf(z, 1.5)) L.marks.push(['cover', x, z]); }
      return L;
    }
    // the ground of one piece: lanes with their lines, kerbs, pavements, parking bays, a crossing
    function ground(L) {
      const s = new Shape(), zs = new Set([0, -SEG]);
      const dashAt = z => { const u = ((-z % 5) + 5) % 5; return u > 1.5 && u < 3.5; };
      for (let k = 0; k < SEG / 5; k++) { zs.add(-(k * 5 + 1.5)); zs.add(-(k * 5 + 3.5)); zs.add(-(k * 5 + 5)); }
      if (L.cross) { zs.add(L.cross[0]); zs.add(L.cross[1]); zs.add(L.cross[0] + 1.1); zs.add(L.cross[0] + 0.7); }
      for (const sh of L.shade) { zs.add(sh[0]); zs.add(sh[1]); }
      const shadeAt = z => { let k = 1; for (const sh of L.shade) if (z < sh[0] && z > sh[1]) k *= sh[2]; return k; };
      const rows = [...zs].filter(z => z <= 0 && z >= -SEG).sort((a, b) => b - a);
      s.flat(-HALF, HALF, 0, -SEG, -0.03, K.road);                                           // a sheet underneath, so a hairline gap between tiles never shows the sky
      for (let i = 0; i < rows.length - 1; i++) {
        const z0 = rows[i], z1 = rows[i + 1], mid = (z0 + z1) / 2, sh = shadeAt(mid), road = mulc(Math.floor(-mid / 5) % 2 ? K.road2 : K.road, sh);
        const cells = [];                                                                     // [x0, x1, colour] from left to right
        if (L.cross && mid < L.cross[0] && mid > L.cross[1]) {
          cells.push([-HALF, -3.3, road]);
          for (let x = -3.3; x < 3.29; x += 0.6) { cells.push([x, x + 0.34, mulc(K.zebra, sh)]); cells.push([x + 0.34, Math.min(3.3, x + 0.6), road]); }
          cells.push([3.3, HALF, road]);
        } else if (L.cross && mid < L.cross[0] + 1.1 && mid > L.cross[0] + 0.7) cells.push([-HALF, -3.34, road], [-3.34, 3.34, mulc(K.zebra, sh)], [3.34, HALF, road]);   // the stop line
        else {
          const clear = L.cross && mid < L.cross[0] + 3.2 && mid > L.cross[1] - 2.2;             // no lane dashes right next to a crossing
          const d = dashAt(mid) && !clear ? mulc(K.mark, sh) : road, e = mulc(K.edge, sh);
          cells.push([-HALF, -3.47, road], [-3.47, -3.35, e], [-3.35, -1.27, road], [-1.27, -1.13, d], [-1.13, 1.13, road], [1.13, 1.27, d], [1.27, 3.35, road], [3.35, 3.47, e], [3.47, HALF, road]);
        }
        for (let a = 0; a < cells.length;) {                                                  // neighbours of one colour become one tile
          let b = a; while (b + 1 < cells.length && cells[b + 1][2] === cells[a][2]) b++;
          s.flat(cells[a][0], cells[b][1], z0, z1, 0, cells[a][2]); a = b + 1;
        }
      }
      for (const sd of [-1, 1]) {
        const bays = L.bays[sd] || [], cuts = new Set([0, -SEG]);
        for (let z = -2.5; z > -SEG; z -= 2.5) cuts.add(z);
        for (const b of bays) { cuts.add(b.z0); cuts.add(b.z1); }
        for (const sh of L.shade) { cuts.add(sh[0]); cuts.add(sh[1]); }
        const zz = [...cuts].sort((a, b) => b - a), toRoad = [-sd, 0, 0];
        for (let i = 0; i < zz.length - 1; i++) {
          const z0 = zz[i], z1 = zz[i + 1], mid = (z0 + z1) / 2, bay = bays.find(b => mid < b.z0 && mid > b.z1), sh = shadeAt(mid);
          const xi = bay ? BAY : HALF, tone = mulc(Math.floor(-mid / 2.5) % 2 ? K.pave2 : K.pave, sh), kerb = mulc(K.kerb, sh), wall = mulc(K.paveWall, sh);
          const X = x => sd * x, f = (xa, xb, col) => s.flat(Math.min(X(xa), X(xb)), Math.max(X(xa), X(xb)), z0, z1, KERB, col);
          f(xi, xi + 0.3, kerb); f(xi + 0.3, WALL - 1.1, tone);
          // the last metre darkens towards the wall, like the soft shade at the foot of a building
          s.poly([[X(WALL - 1.1), KERB, z0], [X(WALL + 0.3), KERB, z0], [X(WALL + 0.3), KERB, z1], [X(WALL - 1.1), KERB, z1]], [tone, wall, wall, tone], false, [0, 1, 0]);
          s.poly([[X(xi), 0, z0], [X(xi), 0, z1], [X(xi), KERB, z1], [X(xi), KERB, z0]], mulc(K.kerbSide, sh), false, toRoad);
          if (bay) {
            const car = bay.cars.find(c => c.what && Math.abs(c.zc - mid) < 1.9), floor = mulc(K.bay, sh * (car ? 0.78 : 1));
            s.flat(Math.min(X(HALF), X(BAY)), Math.max(X(HALF), X(BAY)), z0, z1, 0, floor);
          }
        }
        for (const b of bays) for (const [z, dir] of [[b.z0, -1], [b.z1, 1]])                 // the pavement's edge at both ends of a bay
          s.poly([[X0(sd, HALF), 0, z], [X0(sd, BAY), 0, z], [X0(sd, BAY), KERB, z], [X0(sd, HALF), KERB, z]], K.kerbSide, false, [0, 0, dir]);
      }
      // painted road details, a finger's width above the road
      const UP = [0, 1, 0], y1 = 0.012, roadAt = z => mulc(Math.floor(-z / 5) % 2 ? K.road2 : K.road, shadeAt(z));
      for (const m of L.marks) {
        const x = m[1], z = m[2];
        if (m[0] === 'arrows') for (const lx of [-2.4, 0, 2.4]) {                             // an arrow in each lane, pointing the way the runner goes
          const c = mulc(K.mark, 0.9 * shadeAt(z));
          s.poly([[lx - 0.09, y1, z], [lx + 0.09, y1, z], [lx + 0.09, y1, z - 1.5], [lx - 0.09, y1, z - 1.5]], c, false, UP);
          s.poly([[lx - 0.34, y1, z - 1.5], [lx + 0.34, y1, z - 1.5], [lx, y1, z - 2.35]], c, false, UP);
        } else if (m[0] === 'patch') {                                                        // a mended piece of road, a shade off
          const w = m[3] / 2, l = m[4], c = mulc(roadAt(z - l / 2), m[5]);
          s.poly([[x - w, y1, z], [x + w, y1, z], [x + w, y1, z - l], [x - w, y1, z - l]], c, false, UP);
        } else {                                                                              // a round drain cover
          const ring = [], inner = [], n = 10; for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; ring.push([x + Math.cos(a) * 0.36, y1, z + Math.sin(a) * 0.36]); inner.push([x + Math.cos(a) * 0.27, y1 + 0.004, z + Math.sin(a) * 0.27]); }
          s.poly(ring, mulc(K.steel, 0.62 * shadeAt(z)), false, UP); s.poly(inner, mulc(K.bay, 0.9 * shadeAt(z)), false, UP);
        }
      }
      // a soft dark patch on the pavement under each tree, lamp, hydrant and parasol: it ties them to the ground
      // on phones, where no shadow picture is drawn. Dark in the middle, fading into the pavement's own colour.
      const paveAt = (ax, z) => { const tone = mulc(Math.floor(-z / 2.5) % 2 ? K.pave2 : K.pave, shadeAt(z)); return ax <= WALL - 1.1 ? tone : mixc(tone, mulc(K.paveWall, shadeAt(z)), Math.min(1, (ax - (WALL - 1.1)) / 1.4)); };
      for (const [fx, fz, r, dark] of L.feet) {
        if ((L.bays[fx < 0 ? -1 : 1] || []).some(b => fz < b.z0 + r * 1.2 && fz > b.z1 - r * 1.2)) continue;      // not over a parking bay
        const n = 10, c0 = mulc(paveAt(Math.abs(fx), fz), dark), rim = [];
        for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, px = fx + Math.cos(a) * r, pz = fz + Math.sin(a) * r * 1.15; rim.push([[px, KERB + 0.012, pz], paveAt(Math.abs(px), pz)]); }
        for (let k = 0; k < n; k++) s.poly([[fx, KERB + 0.012, fz], rim[k][0], rim[k + 1][0]], [c0, rim[k][1], rim[k + 1][1]], false, UP);
      }
      return mergePlacements(null, [{ prefab: s.prefab('ground') }]) || tiny;
    }
    const X0 = (sd, x) => sd * x;
    // everything that stands on one piece
    // lite: the version shown while the piece is still far away (lighter buildings, no small things)
    function scenery(L, lite) {
      const list = lite ? L.items.filter(it => !it.small) : L.items.slice(), full = !!L.start;
      for (const sd of [-1, 1]) {
        const row = L.rows[sd]; let near = 6.2;
        for (const b of row) {
          const pf = building(b.n, sd, near, full, lite), sx = b.w / BLD[b.n][0];
          list.push({ prefab: pf, x: sd * (WALL + pf.walls.front), y: KERB, z: b.z, rotY: sd < 0 ? Math.PI / 2 : -Math.PI / 2, scale: [sx, 1, 1], keepAll: true });
          near = b.h;
        }
      }
      return geo(list, full ? CULL_START : CULL_RUN);
    }

    const set = { plain, vars: [], start: [], cap: null, skyline: null, clouds: null, ob: { low: [], bar: [], tall: [] }, tris: {} };
    const OVER = ['flags', 'bridge', '', 'cross', 'banner', 'flag', 'bridge', '', 'flags', 'cross', 'flag', 'banner'];
    for (const st of ['A', 'B']) { const L = plan(st === 'A' ? 7001 : 7002, st === 'A' ? 'flag' : 'flags', st); const g = scenery(L); set.start.push({ ground: ground(L), scenery: g, lite: g }); await wait(); }
    for (let v = 0; v < NVAR; v++) { const L = plan(100 + v * 37, OVER[v % OVER.length], ''); set.vars.push({ ground: ground(L), scenery: scenery(L), lite: scenery(L, true) }); await wait(); }

    /* ---- the little square behind the start spot (z from 0 to about 16, joined on behind the first piece) ---- */
    {
      const s = new Shape(), list = [];
      for (let z = 0, i = 0; z < 3.6; z += 1.2, i++) s.flat(-15, 15, z + 1.2, z, KERB, i % 2 ? K.pave2 : K.pave);
      s.poly([[-HALF, 0, 0], [HALF, 0, 0], [HALF, KERB, 0], [-HALF, KERB, 0]], K.kerbSide, false, [0, 0, -1]);
      list.push({ prefab: s.prefab('square') });
      let x = -12; for (const n of ['bld_g', 'bld_h', 'bld_e']) { const pf = building(n, 0, 0, true); list.push({ prefab: pf, x: x + 4, y: KERB, z: 3.6 + pf.walls.front, rotY: Math.PI }); x += 8; }
      for (const [n, bx, bz, t] of [['tower_b', 5, 16, null], ['far_b', -8, 14, HAZE[1]], ['far_m', 16, 13, HAZE[0]], ['far_c', -17, 12, HAZE[3]]]) list.push({ prefab: block(n), x: bx, z: bz, rotY: Math.PI, tint: t || undefined });
      list.push({ prefab: tree(4), x: -5.2, y: KERB, z: 1.7 }, { prefab: tree(1), x: 5.4, y: KERB, z: 1.8 }, { prefab: G('bench'), x: 0, y: KERB, z: 2.6 }, { prefab: lamp(), x: -2.6, y: KERB, z: 0.7, rotY: -Math.PI / 2, scale: 1.25 }, { prefab: lamp(), x: 2.6, y: KERB, z: 0.7, rotY: -Math.PI / 2, scale: 1.25 });
      list.push({ prefab: G('parasol_a'), x: 8.6, y: KERB, z: 2.1, tint: '#ffd9c2' }, { prefab: G('box_a'), x: -8.5, y: KERB, z: 2.8, rotY: 0.4 });
      set.cap = geo(list, CULL_START);
    }
    await wait();

    /* ---- far ahead: a hazy skyline, and clouds ---- */
    {
      const R = rng(4242), list = [], names = ['far_a', 'far_b', 'far_c', 'far_d', 'far_f', 'far_g', 'far_h', 'far_i', 'far_l', 'far_m'];
      const cools = ['#a9bfdb', '#b9c8dc', '#c9c6d3', '#9fb6d6', '#bccbdb', '#cfc6c6'].map(lin);
      for (let i = 0; i < 30; i++) {
        const x = (i - 14.5) * 15 + (R() - 0.5) * 9, mid = Math.max(0, 1 - Math.abs(x) / 150), s = 3.2 + R() * 1.2;
        const n = pick(R, names), k = Math.floor(R() * cools.length);
        list.push({ prefab: memo('sky|' + n + k, () => hazed(raw(n), HOR, cools[k])), x, z: -278 - R() * 50 - Math.abs(x) * 0.12, rotY: Math.floor(R() * 4) * Math.PI / 2, scale: [s, 1.6 + mid * 2.2 + R() * 0.9, s] });
      }
      set.skyline = mergePlacements(pack, list, { cull: [{ nz: -1, min: 0.85 }, { ny: -1, min: 0.9 }] }) || tiny;
      // clouds: a few soft lumps each, white on top and a little blue underneath
      const s = new Shape(), ico = new THREE.IcosahedronGeometry(1, 1).attributes.position, top = lin('#ffffff'), low = lin('#d5e2f3');
      const lump = (cx, cy, cz, rx, ry, rz) => {
        for (let i = 0; i < ico.count; i += 3) {
          const pts = [], cols = [];
          for (let k = 0; k < 3; k++) { const y = Math.max(-0.35, ico.getY(i + k)); pts.push([cx + ico.getX(i + k) * rx, cy + y * ry, cz + ico.getZ(i + k) * rz]); cols.push(mixc(low, top, Math.min(1, Math.max(0, (y + 0.35) / 0.9)))); }
          s.poly(pts, cols);
        }
      };
      const spots = [[-70, 62, -210], [55, 78, -250], [-10, 96, -300], [120, 58, -190], [-150, 70, -260], [30, 50, -150], [-40, 44, 120], [60, 56, 160], [-95, 60, 190]];
      for (const [cx, cy, cz] of spots) {
        const n = 3 + Math.floor(R() * 3), w = 9 + R() * 7;
        for (let j = 0; j < n; j++) { const u = n > 1 ? j / (n - 1) - 0.5 : 0, r = w * (0.75 - Math.abs(u) * 0.55) * (0.8 + R() * 0.4); lump(cx + u * w * 2.4, cy + r * 0.12, cz + (R() - 0.5) * 5, r * 1.25, r * 0.62, r * 0.9); }
      }
      set.clouds = mergePlacements(null, [{ prefab: s.prefab('clouds') }]) || tiny;
    }
    await wait();

    /* ---- obstacles (each one is centred on its lane, standing on the road, seen from +z) ---- */
    const stripes = (s, x0, x1, y, h, z, a, b, n) => { const w = (x1 - x0) / n; for (let i = 0; i < n; i++) s.at(x0 + w * (i + 0.5), y, z).box(w, h, 0.09, i % 2 ? b : a, { skip: i === 0 ? 'r' : i === n - 1 ? 'l' : 'lr' }); };
    // low 1: a striped road barrier on two feet, with two warning lamps
    { const s = new Shape();
      for (const x of [-0.86, 0.86]) { s.at(x, 0, 0).box(0.1, 0.5, 0.1, K.steel); s.at(x, 0, 0).box(0.16, 0.07, 0.72, K.dark, { skip: 'b' }); s.at(x, 0.5, 0).box(0.15, 0.1, 0.15, K.amber, { skip: 'b' }); }
      stripes(s, -1.08, 1.08, 0.26, 0.24, 0.06, K.red, K.white, 8); stripes(s, -1.08, 1.08, 0.07, 0.12, 0.06, K.white, K.red, 8);
      set.ob.low.push(geo([{ prefab: s.prefab('barrier') }])); }
    // low 2: a row of cardboard boxes
    // (obstacle boxes are orange crates; the plain cardboard ones are only decoration on the pavements)
    const crateA = recolor(G('box_a'), '#f08a3c'), crateB = recolor(G('box_b'), '#e9762e');
    set.ob.low.push(geo([{ prefab: crateA, x: -0.72, scale: 0.74, rotY: 0.2 }, { prefab: crateB, x: -0.02, z: 0.06, scale: 0.8, rotY: -0.3 }, { prefab: crateA, x: 0.7, scale: 0.72, rotY: -0.12 }]));
    // low 3: a long wooden planter with a clipped hedge and flowers
    { const s = new Shape(), hedge = lin('#4fae62');
      s.box(2.12, 0.3, 0.62, K.wood, { top: K.soil }); s.at(0, 0, 0).box(2.2, 0.07, 0.7, K.woodDark);
      s.at(0, 0.3, 0).box(1.96, 0.18, 0.46, hedge, { top: lin('#6cc46f') });
      for (let i = 0; i < 6; i++) s.at(-0.82 + i * 0.33, 0.48, i % 2 ? 0.1 : -0.1).box(0.11, 0.07, 0.11, [K.pink, K.white, K.yellow][i % 3], { skip: 'b' });
      set.ob.low.push(geo([{ prefab: s.prefab('planter') }])); }
    // the yellow sign with a dark arrow pointing down: "go under"
    const downSign = (s, x, y, size, z = 0) => {
      const h = size / 2;
      s.at(x, y, z).poly([[-h, -h, 0.05], [h, -h, 0.05], [h, h, 0.05], [-h, h, 0.05]], K.yellow).poly([[-h, -h, -0.03], [h, -h, -0.03], [h, h, -0.03], [-h, h, -0.03]], K.dark, false, [0, 0, -1]);
      s.poly([[-0.1 * size, 0.02 * size, 0.06], [0.1 * size, 0.02 * size, 0.06], [0.1 * size, 0.34 * size, 0.06], [-0.1 * size, 0.34 * size, 0.06]], K.dark);
      s.poly([[-0.3 * size, 0.04 * size, 0.06], [0, -0.34 * size, 0.06], [0.3 * size, 0.04 * size, 0.06]], K.dark, false, [0, 0, 1]);
    };
    // bar 1: a barrier arm across the lane at chest height, in yellow and dark stripes, with the "go under" sign
    // on its post (nothing stands higher than the post, so nothing gets between the camera and the runner)
    { const s = new Shape();
      s.at(-1.08, 0, 0).box(0.26, 1.72, 0.26, K.yellow, { top: K.dark }); s.at(-1.08, 0, 0).box(0.4, 0.3, 0.4, K.dark);
      s.at(1.08, 0, 0).box(0.1, 1.36, 0.1, K.steel); s.at(1.08, 0, 0).box(0.3, 0.1, 0.3, K.dark);
      const w = 2.3 / 9; for (let i = 0; i < 9; i++) s.at(-1.12 + w * (i + 0.5), 1.36, 0.06).box(w, 0.24, 0.12, i % 2 ? K.dark : K.yellow, { skip: i === 0 ? 'r' : i === 8 ? 'l' : 'lr' });
      s.at(-1.34, 1.32, 0.06).box(0.3, 0.32, 0.2, K.dark, { skip: '' });
      downSign(s, -1.08, 0.94, 0.58, 0.15);
      set.ob.bar.push(geo([{ prefab: s.prefab('arm') }])); }
    // bar 2: a low frame with a wide yellow board hanging in it; the board has arrows pointing down
    { const s = new Shape();
      for (const x of [-1.1, 1.1]) { s.at(x, 0, 0).box(0.16, 2.4, 0.16, K.steel); s.at(x, 0, 0).box(0.34, 0.5, 0.34, K.yellow, { top: K.dark }); }
      s.at(0, 2.26, 0).box(2.36, 0.16, 0.16, K.steel, { skip: '' });
      for (const x of [-0.7, 0.7]) s.at(x, 2.14, 0).box(0.05, 0.14, 0.05, K.dark, { skip: 'tb' });
      s.at(0, 1.36, 0).box(2.0, 0.8, 0.1, K.yellow, { skip: '' });
      s.at(0, 1.35, 0).box(2.02, 0.12, 0.12, K.dark, { skip: '' });
      for (const x of [-0.62, 0, 0.62]) { s.at(x, 1.86, 0); for (const k of [-1, 1]) s.poly([[0, -0.3, 0.06], [k * 0.24, 0.02, 0.06], [k * 0.24, 0.2, 0.06], [0, -0.12, 0.06]], K.dark, false, [0, 0, 1]); }
      set.ob.bar.push(geo([{ prefab: s.prefab('board') }])); }
    // tall 1: a tram. The kit's wheel sets are swapped for a plain dark skirt.
    { const body = cut(G('tram_b'), t => t.maxy < 0.66), s = new Shape();
      s.box(1.62, 0.56, 4.1, lin('#3b4154'), { y: 0.1, skip: 't' }); for (const z of [-1.2, 1.2]) s.at(0, 0, z).box(1.78, 0.42, 0.9, K.dark, { skip: 'tb' });
      const back = TALL_FRONT - body.box.max.z;                                           // its nose stands TALL_FRONT in front of its spot
      set.ob.tall.push(geo([{ prefab: body, z: back }, { prefab: s.prefab('skirt'), z: back }])); }
    // tall 2: boxes stacked on a pallet
    { const s = new Shape(), list = []; s.box(2.2, 0.06, 1.7, K.wood, { y: 0.1, skip: '' }); for (const x of [-0.9, 0, 0.9]) s.at(x, 0, 0).box(0.2, 0.1, 1.7, K.woodDark);
      list.push({ prefab: s.prefab('pallet') });
      const R = rng(55);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) list.push({ prefab: r === 2 && c === 1 ? crateB : crateA, x: (c ? 0.53 : -0.53) + (R() - 0.5) * 0.08, y: 0.16 + r * 0.9, z: (R() - 0.5) * 0.06, rotY: (R() - 0.5) * 0.1, scale: r === 2 && c === 1 ? [1.45, 1.2, 2.3] : [1.28, 1.27, 2.0] });
      set.ob.tall.push(geo(list)); }
    // tall 3 and 4: a big goods box (red, blue) set down on the road
    for (const n of ['wagon_red', 'wagon_blue']) {
      const body = plain ? G(n) : cut(G(n), t => t.miny < 0.8), s = new Shape();        // only the box itself, without the wagon under it
      for (const z of [-1.4, 1.4]) s.at(0, 0, z).box(2.0, 0.14, 0.3, K.dark);
      const back = TALL_FRONT - body.box.max.z * 0.8;
      set.ob.tall.push(geo([plain ? { prefab: body, y: 0.13, z: back, scale: [1.2, 0.88, 0.8] } : { prefab: body, y: 0.13 - 0.83 * 1.32, z: back, scale: [1.2, 1.32, 0.8] }, { prefab: s.prefab('skids'), z: back }]));
    }
    const count = g => (g && g.index ? g.index.count / 3 : 0);
    set.tris = { vars: set.vars.map(v => count(v.scenery) + count(v.ground)), lite: set.vars.map(v => count(v.lite) + count(v.ground)), start: set.start.map(v => count(v.scenery) + count(v.ground)), cap: count(set.cap), skyline: count(set.skyline), clouds: count(set.clouds),
      low: set.ob.low.map(count), bar: set.ob.bar.map(count), tall: set.ob.tall.map(count) };
    return set;
  };

  /* ---------------------------------------------------------- putting a built set into the scene */
  // atStart: the runner stands on the start spot (otherwise the pieces keep their places and only change their looks)
  city.install = function (set, atStart) {
    const old = city.set; city.set = set; city.plain = set.plain; city.stats = set.tris;
    bare.visible = false; cap.geometry = set.cap; skyline.geometry = set.skyline; clouds.geometry = set.clouds; skyline.visible = clouds.visible = true;
    city.ready = true;
    if (atStart) city.reset(); else { for (const g of segs) g.userData.v = -9; for (const g of segs) { g.visible = true; fresh(g); } }
    if (old) {                                                   // free the set that was there before
      const drop = g => { if (g && g !== tiny) g.dispose(); };
      for (const v of old.vars.concat(old.start)) { drop(v.ground); drop(v.scenery); if (v.lite !== v.scenery) drop(v.lite); }
      drop(old.cap); drop(old.skyline); drop(old.clouds); for (const k in old.ob) old.ob[k].forEach(drop);
    }
  };
  // the shadows of the runner, gates and obstacles fall on the ground only; off on slow phones
  city.shadows = on => { for (const g of segs) g.userData.ground.receiveShadow = on; cap.receiveShadow = bare.receiveShadow = on; };
  // every geometry of the set, so the game can send them all to the graphics card before the first run
  city.geometries = () => { const s = city.set, out = []; if (!s) return out; for (const v of s.vars.concat(s.start)) { out.push(v.ground, v.scenery); if (v.lite !== v.scenery) out.push(v.lite); } out.push(s.cap, s.skyline, s.clouds); return out; };
  function dress(g, v, flip) {
    const u = g.userData, s = city.set; u.v = v;
    const one = v < 0 ? s.start[-v - 1] : s.vars[v];
    u.one = one; u.ground.geometry = one.ground; u.scenery.geometry = one.scenery; g.scale.x = flip ? -1 : 1;
  }
  // a piece that moves to the front gets a look that no other piece on screen has right now
  function fresh(g) {
    const n = city.set.vars.length; let v = Math.floor(bagR() * n);
    for (let tries = 0; tries < n; tries++, v = (v + 1) % n) { let used = false; for (const s of segs) if (s.userData.v === v) used = true; if (!used) break; }
    dress(g, v, bagR() < 0.5);
  }
  // back to the start spot: the two pieces around the runner are the full ones (the camera circles there)
  // seed: the street's own starting number for this run (the same seed gives the same street)
  city.reset = function (seed) {
    if (seed != null) seedNow = seed;
    segs.forEach((g, i) => { g.position.z = SEG - i * SEG; });
    if (!city.ready) return;
    bagR = rng(seedNow);
    segs.forEach((g, i) => { g.userData.v = -9; });
    segs.forEach((g, i) => { if (i < 2) dress(g, -1 - i, false); else fresh(g); });
    cap.visible = true; city.update(0, lastT, false);
  };
  // every frame. z: where the runner is; t: the game clock; behind: the camera is in its place behind the runner
  // (then a piece that lies wholly behind the camera is not drawn)
  city.update = function (z, t, behind) {
    lastT = t;
    for (const g of segs) {
      if (g.position.z - SEG > z + 12) { g.position.z -= NSEG * SEG; if (city.ready) fresh(g); }       // behind the camera: move it to the front
      if (!city.ready) continue;
      g.visible = g.position.z > z - city.view + 3 && !(behind && g.position.z - SEG > z + 6.5);         // hidden while still fully inside the haze, or behind the camera
      const u = g.userData, want = g.position.z < z - city.liteAt ? u.one.lite : u.one.scenery;          // far away: the lighter version
      if (u.scenery.geometry !== want) u.scenery.geometry = want;
    }
    if (cap.visible && (z < -45 || (behind && z < -7))) cap.visible = false;
    far.position.z = z;
    clouds.position.x = Math.sin(t * 0.021) * 34;
    for (let i = 0; i < NB; i++) {
      const a = t * 0.16 + i * 0.9, lag = i * 0.34, cx = Math.sin(a - lag) * 13 + (i % 2 ? 4 : -5), cz = -72 + Math.cos(a * 0.7 - lag) * 26;
      dummy.position.set(cx, 15.5 + Math.sin(a * 1.3 + i) * 2 + i * 0.5, cz);
      dummy.rotation.set(0, Math.atan2(Math.cos(a - lag) * 13, -Math.sin(a * 0.7 - lag) * 18) + Math.PI, 0);
      dummy.scale.set(1.2, 1.2 * Math.sin(t * 7.5 + i * 1.7), 1.2); dummy.updateMatrix(); birds.setMatrixAt(i, dummy.matrix);
    }
    birds.instanceMatrix.needsUpdate = true;
  };
  return city;
}
