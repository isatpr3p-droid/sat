/* isatprep · Word Run · the stand-by runner.
   A plain runner built from simple shapes and moved by code. The game only builds it when the real runner's files
   (js/wr/runner.js) cannot be loaded, so a bad connection never stops a run. It has the same handles as the real one:
   root, shadow, the numbers run / air / sl / sq / trip / fall, setLook(look), update(state, dt) and warm(). */
import * as THREE from '../../vendor/three/three.module.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function makeSimpleRunner() {
  const M = (c, r = 0.7, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r }, o));
  const mHood = M('#12704b', 0.86), mHoodD = M('#0d5a3c', 0.86), mSkin = M('#e9b892', 0.55), mHair = M('#2a1f18', 0.9),
    mPants = M('#2c3039', 0.85), mShoe = M('#f8f6f1', 0.5), mPack = M('#e9bf3c', 0.55), mPackD = M('#c99a26', 0.6), mDark = M('#1f2226', 0.7);
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; parent.add(m); return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), ball = (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h);
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const hips = new THREE.Group(); hips.position.y = 0.86; body.add(hips);
  const torso = new THREE.Group(); hips.add(torso);
  add(torso, new THREE.CapsuleGeometry(0.2, 0.3, 6, 16), mHood, 0, 0.32, 0, 1.12, 1, 0.84);
  add(hips, new THREE.CapsuleGeometry(0.17, 0.08, 6, 14), mPants, 0, 0.02, 0, 1.18, 1, 0.86);
  add(torso, ball(0.16), mHoodD, 0, 0.58, 0.12, 1.32, 0.72, 0.8);                               // the hood resting on the back
  const pack = new THREE.Group(); pack.position.set(0, 0.34, 0.2); torso.add(pack);
  add(pack, box(0.36, 0.42, 0.2), mPack); add(pack, box(0.26, 0.15, 0.07), mPackD, 0, -0.08, 0.11);
  // the rocket bag: a red nose, two thrusters and flames that flicker while running
  const rocket = new THREE.Group(); rocket.visible = false; pack.add(rocket);
  const mJet = M('#7d848f', 0.35, { metalness: 0.7 }), mRed = M('#d8382c', 0.4), flames = [];
  const mFlame = new THREE.MeshBasicMaterial({ color: '#ffb23e', transparent: true, opacity: 0.9 });
  add(rocket, new THREE.ConeGeometry(0.12, 0.16, 16), mRed, 0, 0.29, 0.01);
  for (const s of [-1, 1]) {
    add(rocket, new THREE.CylinderGeometry(0.06, 0.075, 0.26, 12), mJet, s * 0.12, -0.2, 0.06);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 10), mFlame); f.rotation.x = Math.PI; f.position.set(s * 0.12, -0.44, 0.06); rocket.add(f); flames.push(f);
  }
  const head = new THREE.Group(); head.position.y = 0.66; torso.add(head);
  add(head, ball(0.24, 24, 18), mSkin, 0, 0.2, 0);
  add(head, new THREE.SphereGeometry(0.255, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), mHair, 0, 0.21, 0.015).rotation.x = 0.5;
  const tuft = add(head, ball(0.16), mHair, 0, 0.36, 0.04, 1.3, 0.55, 1.2);
  for (const s of [-1, 1]) add(head, ball(0.034, 10, 8), mDark, s * 0.085, 0.215, -0.222, 1, 1.35, 0.6);    // eyes (the face looks toward -z)
  // hats: one shows at a time
  const hats = {}, hat = name => { const g = new THREE.Group(); g.visible = false; head.add(g); hats[name] = g; return g; };
  const dome = new THREE.SphereGeometry(0.268, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  { const g = hat('beanie'); add(g, dome, M('#c4552e', 0.95), 0, 0.25, 0.01, 1, 1.08, 1); add(g, ball(0.075, 10, 8), M('#f3ecdc', 1), 0, 0.55, 0.01); }
  { const g = hat('cap'); add(g, dome, M('#2f6fb5', 0.7), 0, 0.26, 0.01, 1, 0.92, 1); add(g, new THREE.CylinderGeometry(0.19, 0.19, 0.025, 20), M('#24406e', 0.7), 0, 0.27, -0.25, 1, 1, 1.15); }
  { const g = hat('santa'), white = M('#fbf8f2', 1);
    add(g, new THREE.TorusGeometry(0.255, 0.06, 8, 24), white, 0, 0.29, 0.02).rotation.x = Math.PI / 2;
    const tip = new THREE.Group(); tip.position.set(0, 0.3, 0.03); tip.rotation.x = 0.55; g.add(tip);
    add(tip, new THREE.ConeGeometry(0.25, 0.48, 20), mRed, 0, 0.24, 0); add(tip, ball(0.07, 10, 8), white, 0, 0.5, 0); }
  { const g = hat('phones');
    add(g, new THREE.TorusGeometry(0.275, 0.028, 8, 24, Math.PI), mDark, 0, 0.22, 0.02);
    for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.09, 0.09, 0.07, 16), M('#e2453a', 0.4), s * 0.272, 0.2, 0.02).rotation.z = Math.PI / 2; }
  { const g = hat('crown'), gold = M('#e7b92f', 0.3, { metalness: 0.75 });
    add(g, new THREE.CylinderGeometry(0.17, 0.155, 0.13, 20, 1, true), gold, 0, 0.47, 0.03).material.side = THREE.DoubleSide;
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; add(g, new THREE.ConeGeometry(0.035, 0.1, 8), gold, Math.sin(a) * 0.165, 0.58, 0.03 + Math.cos(a) * 0.165); } }
  const arms = [], legs = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.29, 0.5, 0); torso.add(sh);
    add(sh, new THREE.CapsuleGeometry(0.075, 0.16, 4, 12), mHood, 0, -0.13, 0);
    const el = new THREE.Group(); el.position.y = -0.28; sh.add(el);
    add(el, new THREE.CapsuleGeometry(0.068, 0.13, 4, 12), mHood, 0, -0.1, 0); add(el, ball(0.072, 12, 8), mSkin, 0, -0.23, 0);
    arms.push({ s, sh, el });
    const hip = new THREE.Group(); hip.position.set(s * 0.11, -0.02, 0); hips.add(hip);
    add(hip, new THREE.CapsuleGeometry(0.088, 0.24, 4, 12), mPants, 0, -0.2, 0);
    const knee = new THREE.Group(); knee.position.y = -0.41; hip.add(knee);
    add(knee, new THREE.CapsuleGeometry(0.078, 0.22, 4, 12), mPants, 0, -0.18, 0);
    const foot = new THREE.Group(); foot.position.y = -0.38; knee.add(foot);
    add(foot, box(0.16, 0.14, 0.3), mShoe, 0, -0.01, -0.05);
    legs.push({ s, hip, knee, foot });
  }
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  { const x = cv.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(50,34,12,.55)'); g.addColorStop(0.55, 'rgba(50,34,12,.22)'); g.addColorStop(1, 'rgba(50,34,12,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
  const blob = new THREE.CanvasTexture(cv); blob.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.6, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.012;

  return {
    root, shadow, simple: true, height: 2.05, run: 0, air: 0, sl: 0, sq: 0, trip: 0, fall: 0,
    // look: { hood: colour, hat: name, pack: colour, rocket: true or false }
    setLook(look) {
      mHood.color.set(look.hood); mHoodD.color.set(look.hood).multiplyScalar(0.78);
      mPack.color.set(look.pack); mPackD.color.set(look.pack).multiplyScalar(0.8);
      mPack.metalness = look.rocket ? 0.6 : 0; mPack.roughness = look.rocket ? 0.3 : 0.55; rocket.visible = !!look.rocket;
      for (const k in hats) hats[k].visible = k === look.hat;
      tuft.visible = look.hat === 'none' || look.hat === 'phones';
      return Promise.resolve(this);
    },
    warm(renderer, scene, camera) { try { renderer.compile(scene, camera); } catch (e) { } },
    // the same state object the real runner takes (see update in runner.js)
    update(st) {
      const p = st.phase, run = st.running, air = st.air, sl = st.slide, trip = st.trip, fall = st.fall, sq = st.sq || 0;
      for (const L of legs) {
        const q = p + (L.s < 0 ? 0 : Math.PI);
        let th = 0.9 * Math.sin(q) * run, kn = 0.06 + (0.18 + 1.35 * Math.pow(Math.max(0, Math.cos(q)), 1.4)) * run;
        th = lerp(th, L.s < 0 ? 1.0 : -0.3, air); kn = lerp(kn, L.s < 0 ? 1.5 : 0.5, air);
        th = lerp(th, L.s < 0 ? 1.5 : 1.2, sl); kn = lerp(kn, L.s < 0 ? 0.1 : 0.8, sl);
        th = lerp(th, 0.15, fall); kn = lerp(kn, 0.1, fall);
        L.hip.rotation.x = th; L.knee.rotation.x = -kn; L.foot.rotation.x = 0.25 * Math.sin(q) * run * (1 - sl);
      }
      for (const A of arms) {
        const q = p + (A.s < 0 ? Math.PI : 0);
        let sh = 0.85 * Math.sin(q) * run, el = lerp(0.12, 1.3 + 0.25 * Math.sin(q), run), shz = A.s * 0.1;
        sh = lerp(sh, -0.5, air); shz = lerp(shz, A.s * 0.95, air); el = lerp(el, 0.6, air);
        sh = lerp(sh, -0.6, sl); shz = lerp(shz, A.s * 0.5, sl);
        sh = lerp(sh, -0.4, trip); shz += A.s * trip; sh = lerp(sh, -2.6, fall); shz = lerp(shz, A.s * 0.3, fall);
        A.sh.rotation.set(sh, 0, shz); A.el.rotation.x = el;
      }
      hips.position.y = 0.86 + Math.abs(Math.sin(p)) * 0.07 * run * (1 - air) - sl * 0.52;
      torso.rotation.set(lerp(-0.02, -0.2, run) + sl * 0.95 + air * 0.1 - trip * 0.55, 0.15 * Math.sin(p) * run * (1 - sl), 0);
      torso.scale.y = 1 + 0.012 * Math.sin(st.t * 2.4) * (1 - run);
      head.rotation.set(-sl * 0.75 + 0.1 * run, -0.12 * Math.sin(p) * run, 0);
      body.rotation.set(-1.4 * fall, clamp(-st.vx * 0.02, -0.25, 0.25) + (st.yaw || 0), clamp(-st.vx * 0.045, -0.32, 0.32));
      body.scale.set(1 + 0.08 * sq, 1 - 0.14 * sq, 1 + 0.08 * sq);
      if (rocket.visible) for (const f of flames) f.scale.set(1, (run > 0.5 ? 1.1 : 0.55) + Math.random() * 0.45, 1);
    }
  };
}
