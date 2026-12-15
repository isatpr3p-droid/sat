// Word Run world packs.
// A pack is one small file with many ready-made models ("prefabs"): buildings, cars, lamps, trams.
// Every prefab already has its colours painted onto its corners, so it needs no picture file,
// and many prefabs can be joined into ONE mesh per piece of road (one draw for a whole block).
// The file is made by build/wordrun/pack_world.py (the layout is written at the top of that file).
//
//   const pack = await loadPack(assetUrl('city'));
//   const block = new THREE.Mesh(mergePlacements(pack, [
//     { prefab: 'bld_a', x: -9, z: -10, rotY: Math.PI / 2 },
//     { prefab: 'car_taxi', x: -4.6, z: -22, tint: '#ffd0d0' },
//   ]), packMaterial());
//
// Do the loading and joining before the run starts. Nothing here runs per frame.
// After the first pack mesh is in the scene, call renderer.compile(scene, camera) once,
// so its shader is built before the player starts running.
import * as THREE from '../../vendor/three/three.module.js';

// sRGB byte -> linear value (three.js wants linear numbers for corner colours).
const LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }

// Address of a shipped file. The page lists them in <template id="wrAssets"><a data-k="KEY" href="..."></a></template>,
// and the build step adds ?v=<hash> to each href, so a changed file is always fetched fresh.
export function assetUrl(key) {
  const t = document.getElementById('wrAssets');
  const a = t && (t.content || t).querySelector('a[data-k="' + key + '"]');
  return a ? new URL(a.getAttribute('href'), document.baseURI).href : null;
}

// Reads a pack that is already in memory (an ArrayBuffer). Throws an Error if the file is not a good pack.
export function parsePack(buf) {
  if (!buf || buf.byteLength < 8) throw new Error('not a world pack');
  const head = new DataView(buf, 0, 8);
  if (head.getUint32(0, true) !== 0x31505257) throw new Error('not a world pack');   // the letters "WRP1"
  const tl = head.getUint32(4, true), base = 8 + tl;
  if (base > buf.byteLength) throw new Error('world pack is cut short');
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, tl)));
  if (meta.format !== 'wrp' || meta.version !== 1) throw new Error('unknown world pack version');
  const prefabs = {}, names = [], tagged = {};
  for (const m of meta.prefabs) {
    const nv = m.nv, ni = m.ni, nn = m.nn, nc = m.nc;
    let a = base + m.at; const end = a + m.bytes;
    if (end > buf.byteLength) throw new Error('world pack is cut short');
    // slice() copies, so the numbers never need to sit on even addresses in the file
    const pos = new Float32Array(nv * 3);
    for (let k = 0; k < 3; k++) {
      const nt = m.na[k];
      if (nt) {            // a short list of the different values, then one list number per corner
        const tab = new Int16Array(buf.slice(a, a + nt * 2)), id = new Uint8Array(buf, a + nt * 2, nv); a += nt * 2 + nv;
        for (let i = 0; i < nv; i++) pos[i * 3 + k] = tab[id[i]] * m.q;
      } else {             // one value per corner
        const raw = new Int16Array(buf.slice(a, a + nv * 2)); a += nv * 2;
        for (let i = 0; i < nv; i++) pos[i * 3 + k] = raw[i] * m.q;
      }
    }
    const nt = new Int8Array(buf, a, nn * 3); a += nn * 3;
    const nid = nn <= 256 ? new Uint8Array(buf, a, nv) : new Uint16Array(buf.slice(a, a + nv * 2)); a += nn <= 256 ? nv : nv * 2;
    const ct = new Uint8Array(buf, a, nc * 3); a += nc * 3;
    const cid = nc <= 256 ? new Uint8Array(buf, a, nv) : new Uint16Array(buf.slice(a, a + nv * 2)); a += nc <= 256 ? nv : nv * 2;
    const nrm = new Int8Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint16Array(ni);
    for (let i = 0; i < nv; i++) {
      const o = i * 3, n = nid[i] * 3, c = cid[i] * 3;
      nrm[o] = nt[n]; nrm[o + 1] = nt[n + 1]; nrm[o + 2] = nt[n + 2];
      col[o] = LIN[ct[c]]; col[o + 1] = LIN[ct[c + 1]]; col[o + 2] = LIN[ct[c + 2]];
    }
    // triangles: each corner number is stored as "next new corner minus this corner" in 7-bit pieces
    const by = new Uint8Array(buf, a, end - a);
    for (let i = 0, k = 0, high = 0; i < ni; i++) {
      let code = 0, sh = 0, b;
      do { b = by[k++]; code |= (b & 127) << sh; sh += 7; } while (b & 128);
      idx[i] = high - code; if (code === 0) high++;
    }
    const b = m.box, w = m.walls;
    const pf = {
      name: m.name, kit: m.kit, tags: m.tags || [], tris: ni / 3, verts: nv,
      box: new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5])),
      size: new THREE.Vector3(m.size[0], m.size[1], m.size[2]),            // width (x), height (y), depth (z) in metres
      walls: { left: w[0], right: w[1], back: w[2], front: w[3] },          // x of the two side walls, z of the back and front walls
      pos,                                                                 // x,y,z per corner, metres
      nrm,                                                                 // facing per corner, -127..127
      col,                                                                 // r,g,b per corner, linear 0..1
      idx,                                                                 // three corner numbers per triangle
      _g: null,
    };
    // The stand-alone geometry is only made when somebody asks for it.
    Object.defineProperty(pf, 'geometry', { enumerable: true, get() { return this._g || (this._g = prefabGeometry(this)); } });
    prefabs[m.name] = pf; names.push(m.name);
    for (const t of pf.tags) (tagged[t] || (tagged[t] = [])).push(m.name);
  }
  return { world: meta.world, prefabs, names, tagged, kits: meta.kits || {}, bytes: buf.byteLength };
}

function prefabGeometry(pf) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pf.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(pf.nrm, 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(pf.col, 3));
  g.setIndex(new THREE.BufferAttribute(pf.idx, 1));
  g.boundingBox = pf.box.clone();
  g.boundingSphere = pf.box.getBoundingSphere(new THREE.Sphere());
  g.name = pf.name;
  return g;
}

// Fetches and reads a pack. The promise fails (never hangs) if the file is missing, broken or too slow,
// so the caller can fall back to its simple scenery:  loadPack(url).catch(() => null)
export async function loadPack(url, opts) {
  const ms = (opts && opts.timeout) || 20000, gz = opts && opts.gz;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), ms) : 0;
  try {
    if (!url) throw new Error('no world pack address');
    // opts.gz: the address of a squeezed copy of the same file (about a quarter of the size). It is tried first
    // where the browser can unpack it; any trouble with it and the plain file is fetched instead.
    if (gz && typeof DecompressionStream === 'function') {
      try { return parsePack(await unpack(await grab(gz, ctl))); } catch (e) { if (ctl && ctl.signal.aborted) throw e; }
    }
    return parsePack(await grab(url, ctl));
  } finally { clearTimeout(timer); }
}
async function grab(url, ctl) {
  const res = await fetch(url, ctl ? { signal: ctl.signal } : undefined);
  if (!res.ok) throw new Error('world pack: HTTP ' + res.status);
  return res.arrayBuffer();
}
async function unpack(buf) {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;          // the server has already unpacked it on the way
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// How big a joined mesh would be, without building it: { verts, tris }.
export function countPlacements(pack, list) {
  let verts = 0, tris = 0;
  for (const it of list) { const pf = typeof it.prefab === 'string' ? pack.prefabs[it.prefab] : it.prefab; if (pf) { verts += pf.verts; tris += pf.tris; } }
  return { verts, tris };
}

const _tint = new THREE.Color();

// Faces the game's camera can never see while it follows the runner from behind (it looks down the road
// towards -Z from about head height): faces that look straight away down the road, and flat tops higher
// than 5 m (roofs, upper window sills). Pass as opts.cull to mergePlacements for road pieces that are only
// ever seen during a run. Do NOT use it for the piece around the start spot, where the camera circles.
export const SEEN_FROM_BEHIND = [{ nz: -1, min: 0.85 }, { ny: 1, min: 0.98, above: 5 }];

// Joins many placed prefabs into ONE geometry (position, normal, color, index): one draw for the lot.
// Each item: { prefab: name or prefab object, x, y, z, rotY (radians, turn to the left seen from above),
//              scale (a number, or [sx, sy, sz]), mirror (true = flip left and right), tint (colour to multiply by),
//              keepAll (true = opts.cull does not touch this item) }.
// Prefabs face +Z and stand on y = 0, so rotY: Math.PI / 2 turns a front to face +X.
// Unknown prefab names are skipped. Returns null when nothing is left to draw.
// opts.cull: a list of rules { nx, ny, nz, min, above, below }. A triangle is left out when it faces the
//   direction (nx, ny, nz) (closer than `min`, default 0.5) and, if given, lies fully above / below that height.
// opts.floatColors: true keeps colours as floats (4x the memory; only for special shaders).
export function mergePlacements(pack, list, opts) {
  const { verts: maxV, tris: maxT } = countPlacements(pack, list);
  if (!maxV) return null;
  const cull = (opts && opts.cull) || null, floatCol = !!(opts && opts.floatColors);
  let P = new Float32Array(maxV * 3), N = new Int8Array(maxV * 3);
  let C = floatCol ? new Float32Array(maxV * 3) : new Uint8Array(maxV * 3);
  let I = new Uint32Array(maxT * 3);
  let nv = 0, ni = 0, x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  let map = new Int32Array(1024);
  for (const it of list) {
    const pf = typeof it.prefab === 'string' ? pack.prefabs[it.prefab] : it.prefab;
    if (!pf) continue;
    const s = it.scale == null ? 1 : it.scale;
    let sx = typeof s === 'number' ? s : s[0]; const sy = typeof s === 'number' ? s : s[1], sz = typeof s === 'number' ? s : s[2];
    if (it.mirror) sx = -sx;
    const flip = ((sx < 0 ? 1 : 0) + (sy < 0 ? 1 : 0) + (sz < 0 ? 1 : 0)) % 2 === 1;
    const r = it.rotY || 0, cr = Math.cos(r), sr = Math.sin(r), tx = it.x || 0, ty = it.y || 0, tz = it.z || 0;
    const kx = 1 / sx, ky = 1 / sy, kz = 1 / sz;        // facings turn with the inverse scale
    let tr = 1, tg = 1, tb = 1;
    if (it.tint != null) { _tint.set(it.tint); tr = _tint.r; tg = _tint.g; tb = _tint.b; }
    const pp = pf.pos, pn = pf.nrm, pc = pf.col, pi = pf.idx, rules = it.keepAll ? null : cull;
    if (map.length < pf.verts) map = new Int32Array(pf.verts);
    map.fill(-1, 0, pf.verts);
    for (let t = 0; t < pi.length; t += 3) {
      const a = pi[t], b = pi[flip ? t + 2 : t + 1], c = pi[flip ? t + 1 : t + 2];
      if (rules) {
        // which way the whole triangle faces, in the world
        let fx = (pn[a * 3] + pn[b * 3] + pn[c * 3]) * kx, fy = (pn[a * 3 + 1] + pn[b * 3 + 1] + pn[c * 3 + 1]) * ky, fz = (pn[a * 3 + 2] + pn[b * 3 + 2] + pn[c * 3 + 2]) * kz;
        const l = 1 / (Math.hypot(fx, fy, fz) || 1), wx = (fx * cr + fz * sr) * l, wy = fy * l, wz = (-fx * sr + fz * cr) * l;
        const ya = pp[a * 3 + 1] * sy + ty, yb = pp[b * 3 + 1] * sy + ty, yc = pp[c * 3 + 1] * sy + ty;
        let out = false;
        for (const q of rules) {
          if (wx * (q.nx || 0) + wy * (q.ny || 0) + wz * (q.nz || 0) <= (q.min == null ? 0.5 : q.min)) continue;
          if (q.above != null && Math.min(ya, yb, yc) < q.above) continue;
          if (q.below != null && Math.max(ya, yb, yc) > q.below) continue;
          out = true; break;
        }
        if (out) continue;
      }
      for (let k = 0; k < 3; k++) {
        const v = k === 0 ? a : k === 1 ? b : c;
        let m = map[v];
        if (m < 0) {
          m = map[v] = nv++;
          const i = v * 3, o = m * 3;
          const lx = pp[i] * sx, ly = pp[i + 1] * sy, lz = pp[i + 2] * sz;
          const px = lx * cr + lz * sr + tx, py = ly + ty, pz = -lx * sr + lz * cr + tz;
          P[o] = px; P[o + 1] = py; P[o + 2] = pz;
          if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz;
          let ax = pn[i] * kx, ay = pn[i + 1] * ky, az = pn[i + 2] * kz;
          const l = 127 / (Math.hypot(ax, ay, az) || 1); ax *= l; ay *= l; az *= l;
          N[o] = Math.round(ax * cr + az * sr); N[o + 1] = Math.round(ay); N[o + 2] = Math.round(-ax * sr + az * cr);
          if (floatCol) { C[o] = pc[i] * tr; C[o + 1] = pc[i + 1] * tg; C[o + 2] = pc[i + 2] * tb; }
          else { C[o] = Math.min(255, pc[i] * tr * 255 + 0.5); C[o + 1] = Math.min(255, pc[i + 1] * tg * 255 + 0.5); C[o + 2] = Math.min(255, pc[i + 2] * tb * 255 + 0.5); }
        }
        I[ni++] = m;
      }
    }
  }
  if (!ni) return null;
  // cut the arrays to what was really used (slice copies, so the big work arrays can be freed)
  if (nv < maxV) { P = P.slice(0, nv * 3); N = N.slice(0, nv * 3); C = C.slice(0, nv * 3); }
  const index = nv > 65535 ? I.slice(0, ni) : new Uint16Array(I.subarray(0, ni));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3, !floatCol));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  return g;
}

// A plain coloured box that can be placed like a prefab (pavement, kerbs, road slabs, far walls),
// so simple shapes go into the same joined mesh instead of costing their own draw.
// It is centred on x and z and stands on y = 0, like every prefab. colour: any three.js colour ('#8a8f98').
// topColor (optional) paints the top face differently, for example a lighter roof or a road surface.
export function makeBoxPrefab(w, h, d, color, topColor) {
  const side = new THREE.Color(color), top = topColor == null ? side : new THREE.Color(topColor);
  const x = w / 2, z = d / 2;
  // six faces: facing, then four corners (counter-clockwise seen from outside)
  const F = [
    [0, 0, 1, -x, 0, z, x, 0, z, x, h, z, -x, h, z], [0, 0, -1, x, 0, -z, -x, 0, -z, -x, h, -z, x, h, -z],
    [1, 0, 0, x, 0, z, x, 0, -z, x, h, -z, x, h, z], [-1, 0, 0, -x, 0, -z, -x, 0, z, -x, h, z, -x, h, -z],
    [0, 1, 0, -x, h, z, x, h, z, x, h, -z, -x, h, -z], [0, -1, 0, -x, 0, -z, x, 0, -z, x, 0, z, -x, 0, z],
  ];
  const pos = new Float32Array(72), nrm = new Int8Array(72), col = new Float32Array(72), idx = new Uint16Array(36);
  F.forEach((f, k) => {
    const c = k === 4 ? top : side;
    for (let j = 0; j < 4; j++) {
      const o = (k * 4 + j) * 3;
      pos[o] = f[3 + j * 3]; pos[o + 1] = f[4 + j * 3]; pos[o + 2] = f[5 + j * 3];
      nrm[o] = f[0] * 127; nrm[o + 1] = f[1] * 127; nrm[o + 2] = f[2] * 127;
      col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
    }
    idx.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3], k * 6);
  });
  const pf = {
    name: 'box', kit: 'code', tags: [], tris: 12, verts: 24,
    box: new THREE.Box3(new THREE.Vector3(-x, 0, -z), new THREE.Vector3(x, h, z)), size: new THREE.Vector3(w, h, d),
    walls: { left: -x, right: x, back: -z, front: z }, pos, nrm, col, idx, _g: null,
  };
  Object.defineProperty(pf, 'geometry', { enumerable: true, get() { return this._g || (this._g = prefabGeometry(this)); } });
  return pf;
}

// A cheap material that shows the painted corner colours. Share ONE of these between all pack meshes.
export function packMaterial(opts) {
  return new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true }, opts || {}));
}
