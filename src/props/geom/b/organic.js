// Organic and mineral growths: bones, mushrooms, crystal, campfire. Builders take (variant, { detail }).
import { THREE, makeKit2, detailOf, fbm, vnoise, nearDisp, sculpt, SD, rhull, mat, tube, revolve, tongue, uni, cap, ell, sph, sub, isect, xfs } from './util-b.js';

const { sdBox, sdPlane, sdCone, sdRound } = SD;
const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;

// ---- bones ----------------------------------------------------------------------------------
/**
 * Human skull in a unit frame (cranium about 1.8 long, face towards +Z, chin down), so proportions
 * are easy to read and tune; xfs scales it into place. Brow, cheekbones and muzzle are smooth-
 * blended masses; orbits, nasal aperture and temporal hollows are carved out.
 */
function skullShape(withJaw = true, jawDrop = 0) {
  const parts = [
    ell([0, 0.12, -0.18], [0.76, 0.72, 0.92]),
    ell([0, -0.06, 0.32], [0.6, 0.58, 0.55]),
    cap([-0.4, 0.04, 0.64], [0.4, 0.04, 0.64], 0.15),
    cap([-0.5, -0.28, 0.46], [-0.66, -0.22, 0.0], 0.11), cap([0.5, -0.28, 0.46], [0.66, -0.22, 0.0], 0.11),
    sdBox([0, -0.5, 0.56], [0.3, 0.2, 0.2], 0.12),
    ell([0, -0.62, -0.25], [0.35, 0.2, 0.4]),
  ];
  // upper teeth along the dental arch
  for (let i = 0; i < 8; i++) { const a = (i / 7 - 0.5) * 2.1, r = 0.3; parts.push(cap([Math.sin(a) * r, -0.62, 0.42 + Math.cos(a) * r * 0.75], [Math.sin(a) * r * 0.97, -0.8, 0.42 + Math.cos(a) * r * 0.72], 0.055, 0.045)); }
  let s = uni(0.16, parts.slice(0, 7));
  s = uni(0.03, s, uni(0, parts.slice(7)));
  s = sub(s, ell([-0.29, -0.1, 0.8], [0.21, 0.19, 0.3]), 0.05);
  s = sub(s, ell([0.29, -0.1, 0.8], [0.21, 0.19, 0.3]), 0.05);
  s = sub(s, cap([0, -0.24, 0.9], [0, -0.42, 0.84], 0.085, 0.06), 0.035);
  s = sub(s, ell([-0.78, -0.12, 0.08], [0.2, 0.26, 0.34]), 0.1);
  s = sub(s, ell([0.78, -0.12, 0.08], [0.2, 0.26, 0.34]), 0.1);
  if (!withJaw) return s;
  // mandible: a U of bone along the arch, rising into the rami at the back, with lower teeth
  const jp = [], jy = -0.98 - jawDrop;
  for (let i = 0; i <= 8; i++) { const a = (i / 8 - 0.5) * 2.6, r = 0.36; jp.push([Math.sin(a) * r * 1.1, jy + 0.04 * Math.cos(a * 2), 0.32 + Math.cos(a) * r]); }
  const jaw = [];
  for (let i = 0; i < jp.length - 1; i++) jaw.push(cap(jp[i], jp[i + 1], 0.1));
  jaw.push(cap(jp[0], [-0.55, -0.55 - jawDrop * 0.4, -0.02], 0.09, 0.07), cap(jp[8], [0.55, -0.55 - jawDrop * 0.4, -0.02], 0.09, 0.07));
  jaw.push(ell([0, jy - 0.02, 0.7], [0.14, 0.1, 0.08]));
  for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 1.9, r = 0.31; jaw.push(cap([Math.sin(a) * r, jy + 0.06, 0.34 + Math.cos(a) * r * 0.8], [Math.sin(a) * r, jy + 0.2, 0.34 + Math.cos(a) * r * 0.78], 0.05, 0.042)); }
  return uni(0.02, s, uni(0.05, jaw));
}

/** Long bone from a to b: a slightly bowed shaft with knuckled condyles at both ends. */
function longBone(a, b, r, { bow = 0.06, femur = false } = {}) {
  const A = new V3(...a), B = new V3(...b), d = B.clone().sub(A), L = d.length(); d.normalize();
  const side = new V3(-d.z, 0, d.x).normalize();
  const up = new V3().crossVectors(d, side);
  const mid = A.clone().add(B).multiplyScalar(0.5).addScaledVector(up, L * bow * 0.3);
  const P = (v) => v.toArray();
  const parts = [cap(P(A.clone().addScaledVector(d, r)), P(mid), r * 1.15, r * 0.85), cap(P(mid), P(B.clone().addScaledVector(d, -r)), r * 0.85, r * 1.1)];
  // distal end: two condyles side by side
  for (const k of [-1, 1]) parts.push(sph(P(B.clone().addScaledVector(d, -r * 0.7).addScaledVector(side, k * r * 0.75)), r * 1.05));
  if (femur) {
    // proximal head on a short angled neck, plus the greater trochanter knob
    const neckEnd = A.clone().addScaledVector(d, r * 0.9).addScaledVector(side, r * 2.0).addScaledVector(up, r * 0.6);
    parts.push(cap(P(A.clone().addScaledVector(d, r * 2)), P(neckEnd), r * 0.75), sph(P(neckEnd), r * 1.35), sph(P(A.clone().addScaledVector(side, -r * 0.6)), r * 1.05));
  } else for (const k of [-1, 1]) parts.push(sph(P(A.clone().addScaledVector(d, r * 0.7).addScaledVector(side, k * r * 0.65)), r * 1.0));
  return uni(r * 0.9, parts);
}

/** Rib: a flattened curved bar following an arc, tapering towards its free end. Returns { pts, radii }. */
function rib(c, R, a0, a1, r, ry = 0, tilt = 0.3, y = 0) {
  const n = 9, pts = [], radii = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n), lx = Math.cos(a) * R, lz = Math.sin(a) * R * 0.8;
    const ly = Math.sin(i / n * Math.PI) * R * tilt;
    pts.push([c[0] + lx * Math.cos(ry) - lz * Math.sin(ry), c[1] + y + ly, c[2] + lx * Math.sin(ry) + lz * Math.cos(ry)]);
    radii.push(r * (1 - 0.4 * i / n) * (i === 0 || i === n ? 0.6 : 1));
  }
  return { pts, radii };
}

/** Vertebra lying on its side: a drum with a spinous process and two transverse wings. */
function vertebra(c, s, ry) {
  const body = xfs(sdCone([0, -0.5, 0], 1.0, 0.75, 0.75, 0.2), { rx: Math.PI / 2 });
  const parts = [body, cap([0, 0, -0.7], [0, 0.9, -1.6], 0.28, 0.2), cap([-1.4, 0.2, -0.6], [1.4, 0.2, -0.6], 0.25), sph([0, 0, -0.9], 0.55)];
  return xfs(sub(uni(0.25, parts), cap([0, 0, -0.9], [0, 0, -0.9], 0.32), 0.05), { x: c[0], y: c[1], z: c[2], ry, s });
}

function bones(v, opts) {
  const kit = makeKit2('bones', v, 0.25, detailOf(opts)), rng = kit.rng;
  const cell = kit.pick(0.0135, 0.025, 0.038), scell = kit.pick(0.0095, 0.019, 0.03);
  const S = [], skulls = [], R = [];
  const sk = (x, z, ry, s = 0.105, roll = 0, pitch = 0, jaw = true, drop = 0) => {
    // rest the skull so its lowest point touches the floor
    skulls.push(xfs(skullShape(jaw, drop), { x, y: (jaw ? 1.08 + drop * 0.6 : 0.8) * s, z, ry, rz: roll, rx: pitch, s }));
  };
  const lb = (x1, z1, x2, z2, r = 0.024, o = {}) => S.push(longBone([x1, r * 1.1 + (o.lift || 0), z1], [x2, r * 1.1 + (o.lift2 ?? o.lift ?? 0), z2], r, o));
  if (v === 0) {
    sk(-0.13, 0.1, 0.6, 0.105, 0.08, -0.12);
    lb(-0.05, -0.26, 0.33, 0.18, 0.026, { femur: true });
    lb(0.3, -0.22, -0.08, 0.1, 0.022, { lift: 0.045, lift2: 0.01 });
    S.push(vertebra([0.22, 0.03, -0.3], 0.035, 1.0), vertebra([-0.3, 0.03, -0.16], 0.033, 0.3));
  } else if (v === 1) {
    // fallen skeleton: spine, splayed ribcage, skull at the head end and one arm bone
    for (let i = 0; i < 7; i++) S.push(vertebra([-0.28 + i * 0.075, 0.034, 0.03 * Math.sin(i * 0.9)], 0.034, Math.PI / 2 + 0.08 * i));
    for (let i = 0; i < 5; i++) for (const sg of [-1, 1]) {
      // each rib leaves the spine, bows out sideways and curls back, slumped flat on the floor
      const x0 = -0.17 + i * 0.075, Rr = 0.15 - i * 0.01, pts = [], radii = [];
      for (let k = 0; k <= 9; k++) { const t = k / 9, a = t * Math.PI * 0.85; pts.push([x0 + Rr * 0.6 * (1 - Math.cos(a)) + 0.02 * t, 0.016 + 0.035 * Math.sin(t * Math.PI) * (1 - 0.15 * i), sg * Rr * Math.sin(a) * 1.05]); radii.push(0.014 * (1 - 0.4 * t) * (k === 0 || k === 9 ? 0.6 : 1)); }
      R.push({ pts, radii });
    }
    sk(0.32, 0.04, -1.4, 0.095, 0.25, 0.0, true, 0.15);
    lb(-0.32, 0.28, 0.08, 0.31, 0.02);
    lb(-0.3, -0.27, 0.02, -0.3, 0.018);
  } else if (v === 2) {
    // a pile of long bones with a skull resting on top
    lb(-0.3, -0.2, 0.28, -0.1, 0.025, { femur: true });
    lb(-0.28, 0.02, 0.3, 0.08, 0.023, { lift: 0.03 });
    lb(-0.22, 0.26, 0.32, 0.2, 0.022);
    lb(-0.3, 0.14, 0.1, -0.28, 0.02, { lift: 0.05, lift2: 0.035 });
    sk(0.1, 0.0, -0.4, 0.1, -0.1, 0.18);
    S.push(vertebra([0.3, 0.03, 0.3], 0.034, 0.8));
  } else {
    // two skulls, a loose jaw and broken ribs
    sk(-0.17, -0.1, 0.9, 0.105, 0.05, -0.05);
    sk(0.21, 0.2, 2.5, 0.09, -0.35, 0.1, false);
    lb(0.05, -0.3, 0.33, -0.05, 0.022);
    lb(-0.32, 0.2, -0.02, 0.33, 0.021, { femur: true });
    R.push(rib([0.22, 0.02, -0.08], 0.13, 0.3, 2.2, 0.015, 0.3, 0.3), rib([0.26, 0.02, -0.16], 0.12, 0.3, 2.0, 0.015, 0.4, 0.3));
  }
  sculpt(kit, 'bone', nearDisp(uni(0.006, S), (x, y, z) => 0.0015 * fbm(x * 60, y * 60, z * 60, kit.ns, 1), 0.003), cell, { clipY: 0, tint: 1.0 });
  for (const s of skulls) sculpt(kit, 'bone', s, scell, { clipY: 0, tint: 1.04 });
  // ribs are thin: they get their own finer grid so they do not break up
  for (const rb of R) {
    // ribs are thin flat bars: a tube with an oval section is cleaner than a grid at this size
    kit.add('bone', tube(rb.pts, rb.radii, kit.n(8, 4), { profile: (a) => 1 - 0.35 * Math.abs(Math.sin(a)) }), { tint: 1.02 });
    const caps = []; for (let i = 0; i < rb.pts.length - 1; i++) caps.push(cap(rb.pts[i], rb.pts[i + 1], rb.radii[i]));
    kit.occ(uni(0, caps).d, kit.newId());
  }
  return kit.build({ limit: [0.8, 0.8, 0.25], centre: true, ao: 0.75, aoDist: 0.04 });
}

// ---- mushrooms ------------------------------------------------------------------------------
/**
 * One mushroom: a thick curved stem with a bulbous foot (tube along a bent path), a domed cap
 * with a rolled rim, and a gilled underside in the glow slot so the gills light from beneath.
 */
function mushroom(kit, x, z, { h = 0.3, sr = 0.05, cr = 0.18, ch = 0.12, lean = [0, 0], gills = 28, spots = 3, curl = 0.25, button = false } = {}) {
  // stems are pale flesh (bone slot); caps take the cloth slot's colour
  const stemSlot = 'bone', capSlot = button ? 'bone' : 'cloth';
  const rng = kit.rng, lo = kit.detail === 'low', small = cr < 0.06 || lo, rows = small ? 3 : kit.n(8, 3), segS = small ? (lo ? 5 : kit.n(7, 5)) : kit.n(12, 6);
  const path = [], radii = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    path.push([lean[0] * t * t, -0.02 + (h + 0.02) * t, lean[1] * t * t]);
    radii.push(sr * (1 + 0.7 * Math.pow(1 - t, 4) - 0.18 * Math.sin(t * Math.PI) + 0.1 * t));
  }
  kit.add(stemSlot, tube(path, radii, segS, { caps: true }), { p: [x, 0, z], tint: 1.0, uv: 'cyl', uvR: sr, vfn: (p) => 0.85 + 0.25 * clamp((p.y - 0.0) / Math.max(0.05, h), 0, 1) });
  // cap frame: tilted with the stem's lean, sitting on its top
  const top = path[path.length - 1].slice(); top[0] += x; top[2] += z;
  const tilt = new THREE.Euler(lean[1] * 2.2, rng.range(0, TAU), -lean[0] * 2.2, 'XYZ');
  const m = new THREE.Matrix4().compose(new V3(top[0], top[1] - ch * 0.15, top[2]), new THREE.Quaternion().setFromEuler(tilt), new V3(1, 1, 1));
  const seg = lo ? (cr < 0.06 ? 6 : 10) : Math.max(10, Math.round(gills * kit.pick(1.6, 0.75, 1)));
  const wob = rng.range(0, 9);
  const rimMod = (a) => 1 + 0.06 * Math.sin(a * 3 + wob) + 0.03 * Math.sin(a * 7 + wob * 2);
  // dome: profile from the crown out to the rolled rim
  const dome = [];
  const nd = small ? 3 : kit.n(6, 3);
  for (let j = 0; j <= nd; j++) {
    const t = j / nd, ang = t * Math.PI * 0.5;
    dome.push([Math.max(0.001, Math.sin(ang) * cr), ch * Math.cos(ang) * (1 - 0.1 * t)]);
  }
  dome.push([cr * 1.02, -ch * curl * 0.5], [cr * 0.94, -ch * curl]);
  kit.add(capSlot, revolve(dome.reverse(), seg, (a, t, r) => [r * (rimMod(a) - 1), 0]), { m, tint: 0.9, uv: 'cyl', vfn: (p, n) => 1 + 0.08 * n.y });
  // gilled underside: from the rim in to the stem, ridges every 2pi/gills
  const under = [];
  const nu = small ? 1 : kit.n(4, 2);
  for (let j = 0; j <= nu; j++) { const t = j / nu; under.push([lerp(cr * 0.94, sr * 1.05, t), lerp(-ch * curl, -ch * 0.05, t) - Math.sin(t * Math.PI) * ch * 0.18]); }
  const gmod = kit.detail === 'low' || cr < 0.06 ? null : (a, t, r) => {
    const g = Math.pow(Math.abs(Math.sin(a * gills / 2)), 0.6);
    return [r * (rimMod(a) - 1), -(1 - g) * ch * 0.14 * Math.sin(t * Math.PI) - 0.004];
  };
  kit.add('glow', revolve(under.reverse(), seg, gmod || ((a, t, r) => [r * (rimMod(a) - 1), 0])), { m });
  const rs = rng.fork(`spots${x.toFixed(3)},${z.toFixed(3)}`);
  for (let i = 0; i < (lo ? 0 : spots); i++) {
    const a = i / spots * TAU + rs.range(0, 1), f = rs.range(0.35, 0.8), ang = f * Math.PI * 0.5;
    const lp = new V3(Math.cos(a) * Math.sin(ang) * cr * rimMod(a), ch * Math.cos(ang) * (1 - 0.1 * f), Math.sin(a) * Math.sin(ang) * cr * rimMod(a));
    const nrm = lp.clone().setY(lp.y * 2).normalize();
    const mm = m.clone().multiply(new THREE.Matrix4().compose(lp, new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), nrm), new V3(1, 0.4, 1)));
    kit.add('glow', new THREE.SphereGeometry(cr * rs.range(0.1, 0.15), kit.n(8, 5), kit.n(5, 3)), { m: mm });
  }
}

function mushrooms(v, opts) {
  const kit = makeKit2('mushrooms', v, 0.6, detailOf(opts)), rng = kit.rng;
  const M = (x, z, o) => mushroom(kit, x, z, o);
  const buttons = (n, rad, cx = 0, cz = 0) => {
    const r2 = rng.fork('buttons');
    for (let i = 0; i < n; i++) {
      const a = r2.range(0, TAU), r = rad * Math.sqrt(r2.range(0.2, 1)), s = r2.range(0.6, 1);
      if ((kit.detail === 'low' && i % 2) || (kit.detail === 'medium' && i % 3 === 1)) continue;
      M(cx + Math.cos(a) * r, cz + Math.sin(a) * r, { h: 0.05 * s, sr: 0.018 * s, cr: 0.04 * s, ch: 0.035 * s, lean: [r2.range(-0.01, 0.01), r2.range(-0.01, 0.01)], gills: 12, spots: 0, curl: 0.3, button: i % 3 === 0 });
    }
  };
  if (v === 0) {
    M(-0.05, 0.0, { h: 0.36, sr: 0.055, cr: 0.21, ch: 0.13, lean: [0.05, 0.03], gills: 30, spots: 4 });
    M(0.19, 0.16, { h: 0.22, sr: 0.04, cr: 0.13, ch: 0.09, lean: [-0.03, 0.02], gills: 22, spots: 3 });
    M(0.17, -0.19, { h: 0.16, sr: 0.035, cr: 0.11, ch: 0.08, lean: [0.04, -0.03], gills: 20, spots: 2 });
    M(-0.24, 0.19, { h: 0.13, sr: 0.03, cr: 0.09, ch: 0.065, lean: [-0.04, 0.03], gills: 18, spots: 2 });
    M(-0.22, -0.2, { h: 0.19, sr: 0.035, cr: 0.11, ch: 0.075, lean: [-0.02, -0.04], gills: 20, spots: 2 });
    buttons(7, 0.33);
  } else if (v === 1) {
    // one big parasol with a ring of small ones at its foot
    M(0, 0, { h: 0.42, sr: 0.07, cr: 0.28, ch: 0.15, lean: [-0.05, 0.02], gills: 36, spots: 6, curl: 0.2 });
    M(0.28, 0.18, { h: 0.12, sr: 0.03, cr: 0.09, ch: 0.065, lean: [0.03, 0.02], gills: 16, spots: 2 });
    M(-0.27, 0.22, { h: 0.15, sr: 0.032, cr: 0.1, ch: 0.07, lean: [-0.03, 0.02], gills: 18, spots: 2 });
    M(0.2, -0.27, { h: 0.1, sr: 0.028, cr: 0.08, ch: 0.06, lean: [0.02, -0.03], gills: 16, spots: 1 });
    buttons(9, 0.36);
  } else if (v === 2) {
    // a tall leaning trio sharing one foot
    M(-0.1, 0.0, { h: 0.44, sr: 0.05, cr: 0.15, ch: 0.12, lean: [-0.09, 0.03], gills: 24, spots: 3 });
    M(0.04, 0.06, { h: 0.36, sr: 0.048, cr: 0.15, ch: 0.11, lean: [0.08, 0.04], gills: 24, spots: 3 });
    M(-0.02, -0.08, { h: 0.28, sr: 0.045, cr: 0.13, ch: 0.1, lean: [0.02, -0.09], gills: 22, spots: 2 });
    M(0.26, -0.14, { h: 0.12, sr: 0.03, cr: 0.09, ch: 0.065, lean: [0.03, -0.02], gills: 16, spots: 1 });
    buttons(8, 0.34);
  } else {
    // fairy ring: a loose circle of small and medium caps
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU + rng.range(-0.2, 0.2), r = rng.range(0.22, 0.28), s = rng.range(0.7, 1.1);
      M(Math.cos(a) * r, Math.sin(a) * r, { h: 0.13 * s, sr: 0.035 * s, cr: 0.11 * s, ch: 0.07 * s, lean: [Math.cos(a) * 0.03, Math.sin(a) * 0.03], gills: 20, spots: 2 });
    }
    buttons(10, 0.36);
  }
  return kit.build({ limit: [0.8, 0.8, 0.6], centre: true, ao: 0.5, aoDist: 0.05 });
}

// ---- crystal --------------------------------------------------------------------------------
/**
 * Quartz-like prism: an irregular hexagon (real crystals grow unequal faces) running up to a
 * six-faced pyramidal termination, with a fine bevel so every arris catches a highlight.
 * Built along +Y from the origin, then tilted about its foot.
 */
function prism(rng, r, h, { tip = 1.4, bevel = 0.004, seg = 1 } = {}) {
  const pts = [], rot = rng.range(0, TAU);
  const w = []; for (let i = 0; i < 6; i++) w.push(r * rng.range(0.8, 1.15));
  const apex = [rng.range(-0.2, 0.2) * r, h + r * tip, rng.range(-0.2, 0.2) * r];
  for (let i = 0; i < 6; i++) {
    const a = rot + i / 6 * TAU;
    pts.push([Math.cos(a) * w[i], -0.08, Math.sin(a) * w[i]]);
    pts.push([Math.cos(a) * w[i] * 0.97, h, Math.sin(a) * w[i] * 0.97]);
  }
  pts.push(apex);
  return rhull(pts, bevel, seg);
}

function crystal(v, opts) {
  const kit = makeKit2('crystal', v, 1.3, detailOf(opts)), rng = kit.rng;
  const seg = kit.pick(1, 0, 0), bev = kit.pick(0.006, 0, 0);
  const C = (x, z, r, h, tiltDeg, dirDeg, o = {}) => {
    const t = tiltDeg * Math.PI / 180, d = dirDeg * Math.PI / 180;
    const g = prism(rng, r, h, { bevel: bev, seg, tip: o.tip ?? rng.range(1.2, 1.7) });
    const q = new THREE.Quaternion().setFromAxisAngle(new V3(Math.sin(d), 0, -Math.cos(d)), t);
    const m = new THREE.Matrix4().compose(new V3(x, o.y ?? 0.02, z), q, new V3(1, 1, 1));
    kit.add(o.glow ? 'glow' : 'crystal', g, { m });
  };
  // rough matrix rock the crystals grow out of
  const matrix = (R, h, cx = 0, cz = 0) => {
    const lumps = [];
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + rng.range(-0.3, 0.3), r = R * rng.range(0.35, 0.75); lumps.push(ell([cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r], [R * rng.range(0.3, 0.45), h * rng.range(0.6, 1.2), R * rng.range(0.3, 0.45)])); }
    lumps.push(ell([cx, 0, cz], [R * 0.7, h * 1.4, R * 0.7]));
    const s = nearDisp(uni(0.05, lumps), (x, y, z) => 0.016 * fbm(x * 7, y * 7, z * 7, kit.ns, 2) + 0.005 * fbm(x * 25, y * 25, z * 25, kit.ns + 3, 1), 0.02);
    sculpt(kit, 'stone', s, kit.pick(0.026, 0.06, 0.1), { clipY: 0, tint: 0.92 });
  };
  if (v === 0) {
    matrix(0.42, 0.13);
    C(0, 0, 0.12, 0.8, 4, 20); C(0.16, 0.07, 0.085, 0.5, 20, 10); C(-0.16, 0.1, 0.09, 0.55, 18, 160); C(0.04, -0.17, 0.08, 0.45, 22, 270);
    C(-0.17, -0.14, 0.07, 0.32, 28, 220); C(0.25, -0.12, 0.06, 0.26, 32, 320); C(0.09, 0.2, 0.05, 0.2, 38, 60); C(-0.06, 0.24, 0.045, 0.16, 42, 110);
    C(0.07, 0.04, 0.05, 0.28, 30, 40, { y: 0.35 }); C(-0.05, -0.03, 0.04, 0.2, 35, 200, { y: 0.45 });
    C(0.3, 0.2, 0.04, 0.1, 40, 40, { glow: true }); C(-0.3, -0.25, 0.035, 0.09, 40, 220, { glow: true }); C(-0.32, 0.12, 0.03, 0.08, 45, 160, { glow: true });
  } else if (v === 1) {
    // a fan of blades along a ridge of matrix
    matrix(0.42, 0.11);
    for (let i = 0; i < 7; i++) C(-0.27 + i * 0.09, 0.05 * Math.sin(i * 1.7), 0.07 + (i % 3) * 0.012, 0.3 + (i === 3 ? 0.42 : i === 2 || i === 4 ? 0.25 : 0) + (i % 2) * 0.06, 25 - Math.abs(i - 3) * -4, i < 3 ? 180 : i > 3 ? 0 : 90);
    C(0.0, -0.18, 0.07, 0.38, 28, 270); C(-0.1, 0.2, 0.08, 0.34, 26, 90); C(0.12, 0.19, 0.05, 0.22, 34, 70);
    C(0.3, 0.2, 0.035, 0.1, 40, 20, { glow: true }); C(-0.32, -0.16, 0.035, 0.09, 40, 200, { glow: true });
  } else if (v === 2) {
    // twin towers with a skirt of small points
    matrix(0.42, 0.12);
    C(-0.1, 0.0, 0.14, 0.78, 6, 200); C(0.13, 0.05, 0.12, 0.6, 12, 20);
    C(-0.02, 0.22, 0.065, 0.3, 28, 90); C(0.0, -0.2, 0.065, 0.28, 30, 270); C(0.27, -0.16, 0.055, 0.2, 32, 330); C(-0.27, 0.18, 0.05, 0.18, 34, 140);
    C(0.22, 0.2, 0.045, 0.14, 40, 50); C(-0.25, -0.18, 0.045, 0.15, 40, 220); C(0.0, 0.0, 0.05, 0.26, 40, 300, { y: 0.4 });
    C(0.16, 0.28, 0.03, 0.08, 40, 60, { glow: true }); C(-0.3, -0.05, 0.03, 0.08, 45, 180, { glow: true });
  } else {
    // a single great point with intergrown side crystals
    matrix(0.4, 0.12);
    C(0, 0, 0.17, 0.86, 4, 300, { tip: 1.6 }); C(0.22, 0.12, 0.07, 0.36, 22, 20); C(-0.21, 0.15, 0.065, 0.3, 24, 160); C(0.02, -0.23, 0.065, 0.28, 26, 270);
    C(0.09, 0.05, 0.05, 0.3, 40, 30, { y: 0.3 }); C(-0.08, -0.06, 0.045, 0.24, 45, 210, { y: 0.42 }); C(0.05, -0.08, 0.04, 0.2, 45, 300, { y: 0.55 });
    C(-0.28, -0.12, 0.035, 0.1, 40, 200, { glow: true }); C(0.28, -0.16, 0.035, 0.09, 40, 340, { glow: true });
  }
  return kit.build({ limit: [0.9, 0.9, 1.3], centre: true, ao: 0.5, aoDist: 0.06 });
}

// ---- campfire -------------------------------------------------------------------------------
/** Rounded river stone: few hull points with a generous bevel, so faces are soft but not blobs. */
function pebble(rng, sx, sy, sz, r, seg) {
  const pts = [];
  for (let i = 0; i < 9; i++) { const u = rng.range(-1, 1), a = rng.range(0, TAU), q = Math.sqrt(1 - u * u); pts.push([Math.cos(a) * q * (sx / 2 - r), u * (sy / 2 - r), Math.sin(a) * q * (sz / 2 - r)]); }
  pts.push([0, -(sy / 2 - r), 0], [sx / 2 - r, 0, 0], [-(sx / 2 - r), 0, 0]);
  return rhull(pts, r, seg);
}
/** Split log: a wedge of a round log (bark arc plus two split faces) along X. */
function splitLog(rng, len, R, frac, seg, rs) {
  const pts = [], n = Math.max(5, Math.round(14 * frac)), a0 = rng.range(0, TAU);
  for (const x of [-len / 2, len / 2]) {
    if (frac < 0.99) pts.push([x, 0, 0]);
    for (let i = 0; i <= n; i++) { const a = a0 + i / n * TAU * frac; pts.push([x * rng.range(0.96, 1), Math.cos(a) * R, Math.sin(a) * R]); }
  }
  return rhull(pts, rs, seg);
}

function campfire(v, opts) {
  const kit = makeKit2('campfire', v, 0.5, detailOf(opts)), rng = kit.rng;
  const seg = kit.pick(1, 0.5, 0);
  // stone ring, inner faces scorched
  const ns = 10;
  for (let i = 0; i < ns; i++) {
    const a = i / ns * TAU + rng.range(-0.08, 0.08), r = 0.355 + rng.range(-0.02, 0.025);
    const sx = rng.range(0.17, 0.22), sy = rng.range(0.11, 0.16), sz = rng.range(0.13, 0.17);
    const m = mat([Math.cos(a) * r, sy * 0.42, Math.sin(a) * r], [rng.range(-0.15, 0.15), -a + rng.range(-0.3, 0.3), rng.range(-0.1, 0.1)]);
    kit.add('stone', pebble(rng, sx, sy, sz, 0.03, seg), { m, tint: rng.range(0.9, 1.08), vfn: (p) => 1 - 0.3 * clamp(1 - (Math.hypot(p.x, p.z) - 0.25) / 0.12, 0, 1) });
  }
  // ash bed and glowing coals
  const ash = nearDisp(uni(0.05, ell([0, 0, 0], [0.27, 0.06, 0.27]), ell([0.06, 0, -0.04], [0.18, 0.075, 0.16])), (x, y, z) => 0.008 * fbm(x * 18, y * 18, z * 18, kit.ns, 2), 0.01);
  sculpt(kit, 'stone', ash, kit.pick(0.03, 0.06, 0.09), { clipY: 0, tint: 1.12, rgb: [1.0, 0.98, 0.96], vfn: (p) => 0.9 + 0.5 * clamp(Math.hypot(p.x, p.z) / 0.27, 0, 1) * 0.3 });
  for (let i = 0; i < 9; i++) {
    const a = rng.range(0, TAU), r = rng.range(0.03, 0.17);
    kit.add('flame', pebble(rng, rng.range(0.04, 0.07), rng.range(0.025, 0.04), rng.range(0.035, 0.06), 0.01, kit.pick(0.5, 0, 0)), { m: mat([Math.cos(a) * r, 0.045, Math.sin(a) * r], [0, rng.range(0, TAU), 0]) });
  }
  const logSeg = kit.pick(1, 0.5, 0);
  const log = (a, b, R, frac = 0.5) => {
    const A = new V3(...a), B = new V3(...b), d = B.clone().sub(A), L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new V3(1, 0, 0), d.clone().normalize());
    const roll = new THREE.Quaternion().setFromAxisAngle(new V3(1, 0, 0), rng.range(0, TAU));
    const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q.multiply(roll), new V3(1, 1, 1));
    // charred towards the fire: the colour falls off with distance from the centre
    kit.add('wood', splitLog(rng, L, R, frac, logSeg, 0.008), { m, tint: 0.95, vfn: (p) => 0.62 + 0.45 * clamp((Math.hypot(p.x, p.z) - 0.04) / 0.25, 0, 1) });
  };
  if (v === 0) {
    // teepee of split logs leaning into the centre
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.5 + rng.range(-0.1, 0.1); log([Math.cos(a) * 0.29, 0.04, Math.sin(a) * 0.29], [Math.cos(a) * 0.02, 0.3, Math.sin(a) * 0.02], rng.range(0.045, 0.058), i % 2 ? 0.5 : 1); }
  } else {
    // burnt-down log cabin: two layers crossing, one log collapsed into the ash
    log([-0.27, 0.06, -0.1], [0.26, 0.05, -0.12], 0.06, 0.5); log([-0.25, 0.06, 0.11], [0.27, 0.06, 0.1], 0.058, 0.5);
    log([-0.1, 0.15, -0.27], [-0.12, 0.15, 0.26], 0.05, 0.3); log([0.12, 0.13, -0.26], [0.1, 0.08, 0.2], 0.052, 0.3);
    log([-0.2, 0.035, 0.0], [0.15, 0.03, 0.05], 0.04, 0.75);
  }
  const fl = kit.n(12, 5), fr = kit.n(12, 4);
  const F = [{ x: 0, y: 0.06, z: 0, h: 0.44, r: 0.1, bend: [0.03, -0.02] }, { x: 0.08, y: 0.06, z: 0.05, h: 0.3, r: 0.07, bend: [0.04, 0.02] }, { x: -0.08, y: 0.06, z: 0.06, h: 0.33, r: 0.07, bend: [-0.04, 0] }, { x: -0.02, y: 0.06, z: -0.09, h: 0.26, r: 0.06, bend: [0, -0.03] }, { x: 0.06, y: 0.06, z: -0.05, h: 0.2, r: 0.05, bend: [0.02, -0.03] }];
  for (const f of F) kit.add('flame', tongue(f.h * (v === 1 ? 0.85 : 1), f.r, f.bend, fl, fr), { p: [f.x, f.y, f.z] });
  return kit.build({ limit: [0.9, 0.9, 0.5], centre: true, ao: 0.55, aoDist: 0.05 });
}

export const BUILDERS = { bones, mushrooms, crystal, campfire };
export const VARIANTS = { bones: 4, mushrooms: 4, crystal: 4, campfire: 2 };
