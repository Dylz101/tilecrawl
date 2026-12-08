// Rock forms, sculpted as signed-distance fields: stalagmite, boulder, lava_vent; rubble is a
// stacked heap of bevelled fracture fragments. Builders take (variant, { detail }).
import { THREE, makeKit2, detailOf, fbm, vnoise, nearDisp, sculpt, SD, rhull, rbox, clathe, mat, boxOcc, tongue, uni, cap, ell, sph, sub, isect, xfs } from './util-b.js';

const { sdBox, sdPlane, sdXf, sdRound, sdCone, smin } = SD;
const sdCapsule = cap, sdEllipsoid = ell, sdSphere = sph, sdUnion = uni, sdSubtract = sub, sdIntersect = isect;
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;

// ---- stalagmite -----------------------------------------------------------------------------
/**
 * One spire as a chain of round cones along a wandering axis with a blunt rounded top (stalagmites
 * build up from splashes, so they are rarely needle sharp). Flowstone shows as a few lopsided
 * rims plus vertical wax-like lobes and drip flutes hanging under them; `broken` snaps the top
 * off along a tilted fracture plane. Returns an sd shape.
 */
function spire(rng, { x = 0, z = 0, R = 0.2, H = 1, lean = [0, 0], rims = 3, lobes = 6, broken = 0, tip = 0.3, minR = 0 } = {}) {
  const parts = [], K = 10, ph = rng.range(0, 9);
  const axis = (t) => [x + lean[0] * Math.pow(t, 1.5) + 0.025 * R * 5 * Math.sin(t * 4.3 + ph), t * H, z + lean[1] * Math.pow(t, 1.5) + 0.025 * R * 5 * Math.cos(t * 3.7 + ph)];
  const rad = (t) => Math.max(minR, lerp(R, R * tip, Math.pow(t, 1.15)) * (1 + 0.5 * Math.exp(-t * 9)) * (1 + 0.08 * Math.sin(t * 13 + ph)));
  for (let i = 0; i < K; i++) {
    const t0 = i / K, t1 = (i + 1) / K;
    parts.push(sdCapsule(axis(t0), axis(t1), rad(t0), rad(t1)));
  }
  const top = broken ? 1 - broken : 1;
  // wax lobes: vertical swellings on the flanks, staggered so no two rings line up
  for (let j = 0; j < lobes; j++) {
    const t = rng.range(0.05, top * 0.85), a = rng.range(0, TAU), c = axis(t), r = rad(t);
    const len = r * rng.range(1.0, 2.2), w = r * rng.range(0.35, 0.55);
    const o = r * 0.62;
    parts.push(sdCapsule([c[0] + Math.cos(a) * o, c[1] + len * 0.5, c[2] + Math.sin(a) * o], [c[0] + Math.cos(a) * o * 1.15, Math.max(0, c[1] - len * 0.5), c[2] + Math.sin(a) * o * 1.15], w * 0.7, w));
  }
  // flowstone rims, lopsided and tilted, each shedding a few drip flutes below it
  for (let j = 0; j < rims; j++) {
    const t = (0.16 + (j + rng.range(0.15, 0.85)) / rims * 0.62) * top;
    const c = axis(t), r = rad(t), a = rng.range(0, TAU), off = r * 0.25;
    parts.push(sdXf(sdEllipsoid([0, 0, 0], [r * rng.range(1.28, 1.42), r * rng.range(0.2, 0.3), r * rng.range(1.2, 1.35)]),
      { x: c[0] + Math.cos(a) * off, y: c[1], z: c[2] + Math.sin(a) * off, rx: rng.range(-0.25, 0.25), rz: rng.range(-0.25, 0.25), ry: rng.range(0, TAU) }));
    const nf = 3 + (rng.next() * 3 | 0);
    for (let k = 0; k < nf; k++) {
      const b = a + rng.range(-1.5, 1.5), len = H * rng.range(0.08, 0.2);
      const t2 = Math.max(0, t - len / H), c2 = axis(t2), rr = r * rng.range(0.18, 0.27);
      parts.push(sdCapsule([c[0] + Math.cos(b) * r * 1.18, c[1] - r * 0.1, c[2] + Math.sin(b) * r * 1.05], [c2[0] + Math.cos(b) * rad(t2) * 0.95, c2[1], c2[2] + Math.sin(b) * rad(t2) * 0.95], Math.max(rr, minR * 0.5), Math.max(rr * 0.6, minR * 0.4)));
    }
  }
  let s = sdUnion(R * 0.25, parts);
  if (broken) {
    // snapped top: a tilted fracture plane plus a conchoidal chip off one side
    const tb = 1 - broken, yb = H * tb, tilt = rng.range(0.25, 0.45), a = rng.range(0, TAU), cb = axis(tb), rb = rad(tb);
    s = sdIntersect(s, sdPlane([cb[0], yb, cb[2]], [Math.cos(a) * tilt, 1, Math.sin(a) * tilt]), 0.01);
    const ca = a + 2.2;
    s = sdIntersect(s, sdPlane([cb[0] + Math.cos(ca) * rb * 0.75, yb - rb * 0.3, cb[2] + Math.sin(ca) * rb * 0.75], [Math.cos(ca), 0.9, Math.sin(ca)]), 0.008);
  }
  return s;
}

/** Flowstone apron that fuses spires to the floor: overlapping flat lobes with a rimstone lip. */
function apron(rng, cx, cz, R, n = 6, h = 0.12) {
  const lobes = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + rng.range(-0.3, 0.3), r = R * rng.range(0.45, 0.72);
    const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r, rw = R * rng.range(0.32, 0.45);
    lobes.push(sdEllipsoid([px, 0, pz], [rw, h * rng.range(0.55, 0.9), rw]));
    // a small raised lip where the pool edge set, like rimstone
    lobes.push(sdCapsule([px + Math.cos(a + 1.4) * rw * 0.6, h * 0.25, pz + Math.sin(a + 1.4) * rw * 0.6], [px + Math.cos(a - 1.4) * rw * 0.6, h * 0.25, pz + Math.sin(a - 1.4) * rw * 0.6], h * 0.22));
  }
  lobes.push(sdEllipsoid([cx, 0, cz], [R * 0.75, h * 1.5, R * 0.75]));
  return sdUnion(0.05, lobes);
}

/** Rock surface: broad undulation, vertical drip striations and fine pitting. */
function flowNoise(ns, amp = 1) {
  return (x, y, z) => amp * (0.012 * fbm(x * 6, y * 6, z * 6, ns, 2) + 0.006 * fbm(x * 22, y * 4, z * 22, ns + 5, 2) + 0.003 * fbm(x * 40, y * 40, z * 40, ns + 9, 1));
}

function stalagmite(v, opts) {
  const kit = makeKit2('stalagmite', v, 1.4, detailOf(opts)), rng = kit.rng;
  const cell = kit.pick(0.026, 0.05, 0.085);
  const minR = kit.pick(0, cell * 0.45, cell * 0.6);
  const S = [];
  if (v === 0) {
    S.push(spire(rng, { R: 0.2, H: 1.36, lean: [0.06, -0.03], rims: 3, lobes: 7 , minR }));
    S.push(apron(rng, 0, 0, 0.33, 7, 0.12));
  } else if (v === 1) {
    S.push(spire(rng, { x: -0.07, z: -0.04, R: 0.21, H: 1.25, lean: [0.03, 0.04], rims: 3, lobes: 6, broken: 0.3 , minR }));
    S.push(spire(rng, { x: 0.17, z: 0.14, R: 0.1, H: 0.5, lean: [0.04, 0.02], rims: 2, lobes: 5 , minR }));
    S.push(spire(rng, { x: 0.16, z: -0.18, R: 0.07, H: 0.3, rims: 1, lobes: 5 , minR }));
    S.push(apron(rng, 0.02, 0, 0.3, 7, 0.1));
  } else if (v === 2) {
    S.push(spire(rng, { x: -0.08, z: -0.03, R: 0.16, H: 1.32, lean: [0.08, 0.02], rims: 3, lobes: 6 , minR }));
    S.push(spire(rng, { x: 0.13, z: 0.07, R: 0.14, H: 0.88, lean: [-0.03, 0.02], rims: 3, lobes: 6 , minR }));
    S.push(spire(rng, { x: -0.06, z: 0.19, R: 0.09, H: 0.52, rims: 2, lobes: 5, broken: 0.2 , minR }));
    S.push(spire(rng, { x: 0.19, z: -0.17, R: 0.07, H: 0.3, rims: 1, lobes: 5 , minR }));
    S.push(apron(rng, 0.02, 0.02, 0.3, 7, 0.1));
  } else if (v === 3) {
    // squat flowstone mound with a leaning pair: a "melted candle" boss
    S.push(sdEllipsoid([0, 0, 0], [0.31, 0.24, 0.29]));
    S.push(spire(rng, { x: -0.08, z: 0, R: 0.15, H: 1.05, lean: [0.1, 0.03], rims: 3, lobes: 6 , minR }));
    S.push(spire(rng, { x: 0.13, z: 0.05, R: 0.11, H: 0.66, lean: [-0.05, 0.02], rims: 3, lobes: 5, broken: 0.22 , minR }));
    S.push(apron(rng, 0, 0, 0.3, 8, 0.12));
  } else {
    // stump: a thick column snapped low, with a fresh fracture face and a fallen tip beside it
    S.push(spire(rng, { x: -0.04, z: -0.02, R: 0.24, H: 1.0, lean: [0.02, 0.02], rims: 3, lobes: 7, broken: 0.48 , minR }));
    S.push(sdXf(spire(rng, { R: 0.09, H: 0.42, rims: 1, lobes: 5, tipR: 0.01 , minR }), { x: 0.14, y: 0.08, z: 0.2, rz: -1.45, ry: 0.4, order: 'YXZ' }));
    S.push(apron(rng, 0, 0, 0.3, 6, 0.1));
  }
  const shape = nearDisp(sdUnion(0.05, S), flowNoise(kit.ns), 0.025);
  sculpt(kit, 'stone', shape, cell, { clipY: 0, vfn: strata(kit.ns, 0.06), uv: 'cyl' });
  return kit.build({ limit: [0.7, 0.7, 1.4], centre: true, ao: 0.55, aoDist: 0.08 });
}

/** Banding in the baked colour: thin lighter growth layers like real flowstone. */
function strata(ns, amp) {
  return (p, n) => 1 + amp * (Math.sin(p.y * 46 + 5 * vnoise(p.x * 3, p.y * 2, p.z * 3, ns)) * 0.5) + (n.y > 0.55 ? 0.05 : 0);
}

// ---- boulder --------------------------------------------------------------------------------
/**
 * Faceted weathered rock: a rounded box-ellipsoid cut by fracture planes placed relative to the
 * mass's own support in each direction, so every cut bites a similar amount; k softens the
 * arrises the way weathering does. Chips are small planes across the bisector of two fracture
 * faces, so they read as flaked edges rather than drilled holes.
 */
function facetRock(rng, { c = [0, 0, 0], half = [0.4, 0.3, 0.4], round = 0.6, planes = 6, depth = [0.72, 0.88], k = 0.035, chips = 3, ry = 0, upBias = 0.35 } = {}) {
  const r = Math.min(...half) * round;
  let s = sdXf(uni(0.0, sdBox([0, 0, 0], half, r), sdEllipsoid([0, 0, 0], half.map(h => h * 1.08))), { x: c[0], y: c[1], z: c[2], ry });
  // the box/ellipsoid hybrid: intersect softly so corners stay rounded
  s = isect(sdXf(sdBox([0, 0, 0], half, r), { x: c[0], y: c[1], z: c[2], ry }), sdXf(sdEllipsoid([0, 0, 0], half.map(h => h * 1.22)), { x: c[0], y: c[1], z: c[2], ry }), 0.05);
  const sup = (n) => Math.sqrt((half[0] * n[0]) ** 2 + (half[1] * n[1]) ** 2 + (half[2] * n[2]) ** 2);
  const ns = [];
  const a0 = rng.range(0, TAU);
  for (let i = 0; i < planes; i++) {
    const a = a0 + i / planes * TAU * 1.0 + rng.range(-0.35, 0.35), e = rng.range(-0.2, 0.25) + (i % 3 === 0 ? upBias + 0.25 : 0);
    const l = Math.hypot(Math.cos(a), e, Math.sin(a)), n = [Math.cos(a) / l, e / l, Math.sin(a) / l];
    // rotate by ry so the cuts follow the mass
    const nx = n[0] * Math.cos(ry) + n[2] * Math.sin(ry), nz = -n[0] * Math.sin(ry) + n[2] * Math.cos(ry);
    const nn = [nx, n[1], nz], dist = sup(n) * rng.range(depth[0], depth[1]);
    ns.push({ n: nn, dist });
    s = isect(s, sdPlane([c[0] + nn[0] * dist, c[1] + nn[1] * dist, c[2] + nn[2] * dist], nn), k);
  }
  for (let i = 0; i < chips && ns.length > 1; i++) {
    const A = ns[(i * 2) % ns.length], Bp = ns[(i * 2 + 1) % ns.length];
    const m = [A.n[0] + Bp.n[0], A.n[1] + Bp.n[1] + rng.range(-0.3, 0.5), A.n[2] + Bp.n[2]], l = Math.hypot(...m);
    const n = m.map(x => x / l);
    // distance a little inside the edge line where the two faces meet
    const dd = (A.dist + Bp.dist) / 2 / Math.max(0.5, (A.n[0] * n[0] + A.n[1] * n[1] + A.n[2] * n[2])) * rng.range(0.9, 0.96);
    s = isect(s, sdPlane([c[0] + n[0] * dd, c[1] + n[1] * dd, c[2] + n[2] * dd], n), k * 0.4);
  }
  return s;
}
function rockNoise(ns, amp = 1) {
  return (x, y, z) => amp * (0.022 * fbm(x * 2.4, y * 2.4, z * 2.4, ns, 2) + 0.007 * fbm(x * 10, y * 10, z * 10, ns + 3, 2) + 0.0025 * vnoise(x * 34, y * 34, z * 34, ns + 7));
}

function boulder(v, opts) {
  const kit = makeKit2('boulder', v, 0.8, detailOf(opts)), rng = kit.rng;
  const cell = kit.pick(0.032, 0.062, 0.1);
  let shape;
  if (v === 0) {
    // big rounded weathered boulder: few broad faces, strongly softened
    shape = facetRock(rng, { c: [0, 0.34, 0], half: [0.5, 0.42, 0.44], round: 0.8, planes: 5, depth: [0.8, 0.92], k: 0.08, chips: 2 });
    shape = nearDisp(shape, rockNoise(kit.ns, 1.3), 0.05);
  } else if (v === 1) {
    // split boulder: two halves with a crack running through, the smaller half slumped away
    const whole = facetRock(rng, { c: [0, 0.34, 0], half: [0.46, 0.4, 0.42], round: 0.7, planes: 5, depth: [0.78, 0.9], k: 0.05, chips: 1 });
    const crackN = [0.86, 0.12, 0.5];
    const half1 = sdIntersect(whole, sdPlane([0.04, 0, 0], crackN), 0.015);
    const half2 = sdXf(sdIntersect(whole, sdPlane([0.08, 0, 0], crackN.map(x => -x)), 0.015), { x: 0.05, y: -0.03, z: 0.03, rz: -0.14, rx: 0.05 });
    shape = nearDisp(sdUnion(0.0, half1, half2), rockNoise(kit.ns), 0.05);
  } else if (v === 2) {
    // low bedded slab: stepped strata ledges along a tilted bedding plane
    const base = facetRock(rng, { c: [0, 0.2, 0], half: [0.5, 0.21, 0.42], round: 0.5, planes: 6, depth: [0.82, 0.95], k: 0.025, chips: 3, upBias: -0.2 });
    const terr = (x, y, z) => {
      const t = (y + 0.08 * x) / 0.1, f = t - Math.floor(t);
      return -0.02 * Math.pow(f, 3) + 0.02 * fbm(x * 3, y * 3, z * 3, kit.ns, 2) + 0.006 * fbm(x * 12, y * 30, z * 12, kit.ns + 2, 2);
    };
    shape = nearDisp(base, terr, 0.04);
  } else if (v === 3) {
    // tall angular block, many crisp fracture faces, with a spall fragment leaning on it
    const main = facetRock(rng, { c: [0, 0.4, 0], half: [0.32, 0.4, 0.29], round: 0.35, planes: 8, depth: [0.8, 0.94], k: 0.022, chips: 4, ry: 0.4 });
    const spall = facetRock(rng.fork('spall'), { c: [0.34, 0.09, 0.27], half: [0.15, 0.09, 0.12], round: 0.5, planes: 4, depth: [0.75, 0.9], k: 0.015, chips: 1, ry: 1.1 });
    shape = nearDisp(sdUnion(0.015, main, spall), rockNoise(kit.ns, 0.7), 0.04);
  } else {
    // three weathered stones nested together, each with its own faces
    const a = facetRock(rng.fork('a'), { c: [-0.15, 0.26, -0.06], half: [0.32, 0.27, 0.29], round: 0.75, planes: 4, k: 0.06, chips: 1 });
    const b = facetRock(rng.fork('b'), { c: [0.25, 0.15, 0.12], half: [0.22, 0.16, 0.2], round: 0.7, planes: 4, k: 0.05, chips: 1, ry: 0.8 });
    const c = facetRock(rng.fork('c'), { c: [-0.02, 0.1, 0.3], half: [0.16, 0.1, 0.13], round: 0.7, planes: 3, k: 0.04, chips: 1, ry: 2 });
    shape = nearDisp(sdUnion(0.03, a, b, c), rockNoise(kit.ns, 0.8), 0.04);
  }
  sculpt(kit, 'stone', shape, cell, { clipY: 0, vfn: (p, n) => 1 + (n.y > 0.6 ? 0.06 : 0) - (n.y < -0.2 ? 0.08 : 0) });
  return kit.build({ limit: [1.1, 1.1, 0.8], centre: true, ao: 0.6, aoDist: 0.1 });
}

// ---- rubble ---------------------------------------------------------------------------------
/**
 * Inner points of a broken stone: a few points on a jittered ellipsoid plus a flattish base. The
 * hull of so few points has the large, irregular facets of real fracture faces.
 */
function fragmentPts(rng, sx, sy, sz, cutCorners = 2) {
  const pts = [], n = 7 + cutCorners * 2;
  for (let i = 0; i < n; i++) {
    const u = rng.range(-1, 1), a = rng.range(0, TAU), r = Math.sqrt(1 - u * u);
    const k = rng.range(0.85, 1.1);
    pts.push([Math.cos(a) * r * sx * 0.5 * k, u * sy * 0.5 * k, Math.sin(a) * r * sz * 0.5 * k]);
  }
  // guarantee a bulk: one point per octant pair so slivers are rare
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + rng.range(-0.4, 0.4); pts.push([Math.cos(a) * sx * 0.42, (i % 2 ? 0.3 : -0.4) * sy, Math.sin(a) * sz * 0.42]); }
  return pts;
}

/**
 * Heap builder: stones are dropped onto a height map so each one rests on what is already there,
 * the way a real pile settles; big pieces go first, chips and grit fill in around them.
 */
function heap(kit, R = 0.55) {
  const G = 56, H = new Float32Array(G * G), cs = 1.3 / G;
  const gi = (x) => clamp(Math.round((x + 0.65) / cs), 0, G - 1);
  const hAt = (x, z) => H[gi(z) * G + gi(x)];
  const tmp = new THREE.Vector3();
  /** pts in local frame; rot Euler; returns placed y offset or null when too tall. */
  function drop(pts, rot, X, Z, { sink = 0.01, maxTop = 0.38 } = {}) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ'));
    const P = pts.map(p => tmp.set(p[0], p[1], p[2]).applyMatrix4(m).toArray());
    let off = -Infinity, top = -Infinity, ext = 0;
    for (const p of P) { off = Math.max(off, hAt(X + p[0], Z + p[2]) - p[1]); }
    off -= sink;
    for (const p of P) { top = Math.max(top, p[1] + off); ext = Math.max(ext, Math.hypot(p[0], p[2])); }
    if (top > maxTop) return null;
    // raise the height map under the stone as a dome over its footprint
    const r = ext * 0.85, i0 = gi(X - r), i1 = gi(X + r), k0 = gi(Z - r), k1 = gi(Z + r);
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) {
      const dx = (i * cs - 0.65) - X, dz = (k * cs - 0.65) - Z, d = Math.hypot(dx, dz) / r;
      if (d < 1) H[k * G + i] = Math.max(H[k * G + i], off + (top - off) * Math.sqrt(1 - d * d) * 0.95);
    }
    return { m, off, P };
  }
  function stone(pts, rot, X, Z, o = {}) {
    const res = drop(pts, rot, X, Z, o);
    if (!res) return false;
    const r = o.r ?? 0.01, seg = o.seg ?? kit.pick(1, 0.5, 0);
    const g = rhull(pts, r, seg);
    const M = new THREE.Matrix4().makeTranslation(X, res.off, Z).multiply(res.m);
    const id = kit.newId();
    // occluder: an ellipsoid a little inside the stone's extents
    let mx = [0, 0, 0];
    for (const p of pts) for (let a = 0; a < 3; a++) mx[a] = Math.max(mx[a], Math.abs(p[a]));
    const inv = M.clone().invert(), v = new THREE.Vector3(), e = ell([0, 0, 0], mx.map(x => x * 0.8));
    kit.occ((x, y, z) => { v.set(x, y, z).applyMatrix4(inv); return e.d(v.x, v.y, v.z); }, id);
    kit.add(o.slot || 'stone', g, { m: M, tint: o.tint ?? kit.rng.range(0.88, 1.08), id, vfn: o.vfn });
    return true;
  }
  return { stone, hAt, H };
}

/** Scatter fragments in a disc, biggest first; tries a few spots per stone. */
function pile(kit, hp, n, big, small, rad, o = {}) {
  const rng = kit.rng;
  for (let i = 0; i < n; i++) {
    const f = i / Math.max(1, n - 1), s = big + (small - big) * Math.pow(f, 0.7);
    const pts = fragmentPts(rng, s * rng.range(0.9, 1.4), s * rng.range(0.45, 0.8), s * rng.range(0.8, 1.2), rng.int(1, 3));
    const rot = [rng.range(-0.5, 0.5), rng.range(0, TAU), rng.range(-0.5, 0.5)];
    for (let t = 0; t < 6; t++) {
      const a = rng.range(0, TAU), r = rad * Math.sqrt(rng.range(0.0, 1)) * (0.35 + 0.65 * f) + (o.ring || 0) * f;
      if (hp.stone(pts, rot, Math.cos(a) * r + (o.cx || 0), Math.sin(a) * r + (o.cz || 0), { r: Math.min(0.012, s * 0.08), maxTop: o.maxTop ?? 0.38, ...o })) break;
    }
  }
}

/** Grit and dust: a low lumpy mound, paler than the stones, that the heap sits in. */
function dust(kit, R, h, cell, cx = 0, cz = 0) {
  const rng = kit.rng, lobes = [];
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + rng.range(-0.4, 0.4), r = R * rng.range(0.3, 0.65); lobes.push(ell([cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r], [R * rng.range(0.3, 0.45), h * rng.range(0.5, 1), R * rng.range(0.3, 0.45)])); }
  lobes.push(ell([cx, 0, cz], [R * 0.6, h * 1.3, R * 0.6]));
  const s = nearDisp(uni(0.06, lobes), (x, y, z) => 0.008 * fbm(x * 14, 0, z * 14, kit.ns + 21, 2), 0.01);
  sculpt(kit, 'stone', s, cell, { clipY: 0, tint: 1.05, rgb: [1.04, 1.0, 0.95] });
}

function rubble(v, opts) {
  const kit = makeKit2('rubble', v, 0.4, detailOf(opts)), rng = kit.rng;
  const hp = heap(kit);
  const dcell = kit.pick(0.045, 0.075, 0.11);
  const nScale = kit.pick(1, 0.5, 0.2);         // fewer grit pieces at lower detail; big stones stay
  const grit = (n, rad, o) => { const r2 = kit.rng.fork('grit'); const save = kit.rng; kit.rng = r2; pile(kit, hp, Math.round(n * nScale), 0.07, 0.035, rad, { seg: 0, ...o }); kit.rng = save; };
  if (v === 0) {
    // general heap of broken stones
    dust(kit, 0.42, 0.07, dcell);
    pile(kit, hp, 14, 0.26, 0.12, 0.34);
    pile(kit, hp, 14, 0.12, 0.07, 0.48);
    grit(26, 0.56);
  } else if (v === 1) {
    // collapsed ceiling: broad thin slabs at odd angles, with smaller debris between them
    dust(kit, 0.45, 0.05, dcell);
    for (let i = 0; i < 4; i++) {
      const pts = fragmentPts(rng, rng.range(0.4, 0.55), rng.range(0.06, 0.08), rng.range(0.3, 0.42), 2);
      const a = i * 1.7 + 0.4, r = 0.12 + (i % 2) * 0.2;
      hp.stone(pts, [rng.range(-0.25, 0.25), rng.range(0, TAU), rng.range(-0.3, 0.3)], Math.cos(a) * r, Math.sin(a) * r, { r: 0.012 });
    }
    pile(kit, hp, 12, 0.13, 0.07, 0.5);
    grit(22, 0.56);
  } else if (v === 2) {
    // a toppled column drum with a broken face and the shattered pieces of a second one
    const cell = kit.pick(0.024, 0.045, 0.07);
    // local frame: axis along X, centred; flutes are shallow grooves round the shaft
    let drum = sdXf(SD.sdCone([0, -0.21, 0], 0.42, 0.17, 0.17, 0.012), { rz: Math.PI / 2 });
    // an entasis-free drum with a raised fillet band near the sound end
    drum = uni(0.01, drum, xfs(SD.sdTorus([0, 0, 0], 0.168, 0.014), { x: -0.17, rz: Math.PI / 2 }));
    drum = isect(drum, sdPlane([0.12, 0, 0], [0.92, 0.25, -0.3]), 0.008);
    drum = sub(drum, sph([0.13, 0.15, 0.06], 0.07), 0.01);
    drum = sdXf(drum, { ry: 0.35, x: -0.12, y: 0.17, z: -0.05 });
    drum = nearDisp(drum, (x, y, z) => 0.005 * fbm(x * 14, y * 14, z * 14, kit.ns, 2), 0.01);
    sculpt(kit, 'stone', drum, cell, { clipY: 0, tint: 1.04 });
    hp.H.forEach((_, i, H) => { const x = (i % 56) * (1.3 / 56) - 0.65, z = Math.floor(i / 56) * (1.3 / 56) - 0.65; const u = (x + 0.12) * Math.cos(0.35) - (z + 0.05) * Math.sin(0.35); const w = (x + 0.12) * Math.sin(0.35) + (z + 0.05) * Math.cos(0.35); if (Math.abs(w) < 0.17 && u > -0.25 && u < 0.2) H[i] = 0.3 * Math.sqrt(Math.max(0, 1 - (w / 0.17) ** 2)); });
    dust(kit, 0.4, 0.05, dcell, 0.15, 0.1);
    pile(kit, hp, 8, 0.2, 0.12, 0.3, { cx: 0.2, cz: 0.2 });
    pile(kit, hp, 10, 0.1, 0.06, 0.5);
    grit(20, 0.56);
  } else {
    // dressed masonry blocks spilled from a wall, edges chipped, mortar crumbs between them
    dust(kit, 0.44, 0.05, dcell);
    for (let i = 0; i < 9; i++) {
      const w = rng.range(0.26, 0.32), h = rng.range(0.1, 0.13), d = rng.range(0.14, 0.17);
      const pts = [];
      for (let c = 0; c < 8; c++) {
        const p = [(c & 1 ? 0.5 : -0.5) * w, (c & 2 ? 0.5 : -0.5) * h, (c & 4 ? 0.5 : -0.5) * d];
        if (c === (i % 8) || (i % 3 === 0 && c === ((i + 3) % 8))) { for (let a = 0; a < 3; a++) { const q = p.slice(); q[a] *= rng.range(0.45, 0.7); pts.push(q); } }
        else pts.push(p);
      }
      const a = i * 2.3 + rng.range(-0.3, 0.3), r = 0.42 * Math.sqrt((i + 0.5) / 9);
      hp.stone(pts, [rng.range(-0.25, 0.25), rng.range(0, TAU), rng.range(-0.3, 0.3)], Math.cos(a) * r, Math.sin(a) * r, { r: 0.012, sink: 0.02, tint: rng.range(0.95, 1.1) });
    }
    pile(kit, hp, 10, 0.1, 0.06, 0.5);
    grit(24, 0.56);
  }
  return kit.build({ limit: [1.2, 1.2, 0.4], centre: true, ao: 0.7, aoDist: 0.06 });
}

// ---- lava_vent ------------------------------------------------------------------------------
/** A fissure groove: a chain of thin capsules wandering down a slope from p0 along direction a. */
function fissure(rng, pts, r0, r1) {
  const caps = [];
  for (let i = 0; i < pts.length - 1; i++) caps.push(cap(pts[i], pts[i + 1], lerp(r0, r1, i / (pts.length - 1)), lerp(r0, r1, (i + 1) / (pts.length - 1))));
  return uni(0, caps);
}
function flames(kit, list) {
  const seg = kit.n(12, 6), rows = kit.n(12, 6);
  for (const f of list) kit.add('flame', tongue(f.h, f.r, f.bend || [0, 0], seg, rows), { p: [f.x, f.y, f.z] });
}
/**
 * Crust plates: a Voronoi network on seeds scattered over the surface. Near a cell border the
 * surface is pushed in (the glowing crack), inside a cell it bulges slightly (a cooled plate).
 */
function plates(seeds, width, depth, bulge = 0.006) {
  const n = seeds.length;
  return (x, y, z) => {
    let d1 = Infinity, d2 = Infinity, i1 = 0, i2 = 0;
    for (let i = 0; i < n; i++) {
      const s = seeds[i], dx = x - s[0], dy = y - s[1], dz = z - s[2], d = dx * dx + dy * dy + dz * dz;
      if (d < d1) { d2 = d1; i2 = i1; d1 = d; i1 = i; } else if (d < d2) { d2 = d; i2 = i; }
    }
    const a = seeds[i1], b = seeds[i2], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
    const border = (d2 - d1) / (2 * L);
    const t = clamp(border / width, 0, 1), g = 1 - t * t * (3 - 2 * t);
    return -depth * g + bulge * clamp(border / (width * 3), 0, 1);
  };
}
function lavaVent(v, opts) {
  const kit = makeKit2('lava_vent', v, 0.4, detailOf(opts)), rng = kit.rng;
  const cell = kit.pick(0.026, 0.05, 0.085), gcell = kit.pick(0.06, 0.09, 0.13);
  const seeds = [];
  let body, throat, surf;
  if (v === 0) {
    // spatter cone: a ragged rampart round a crater, lumps of thrown lava welded to its flanks
    const cone = SD.sdCone([0, -0.02, 0], 0.32, 0.42, 0.21, 0.035);
    const blobs = [];
    for (let i = 0; i < 9; i++) {
      const a = rng.range(0, TAU), t = rng.range(0.1, 0.85), r = lerp(0.41, 0.22, t), y = t * 0.3;
      blobs.push(sdXf(ell([0, 0, 0], [rng.range(0.06, 0.09), rng.range(0.022, 0.035), rng.range(0.045, 0.07)]), { x: Math.cos(a) * r, y, z: Math.sin(a) * r, ry: -a, rz: 0.5 }));
    }
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + rng.range(-0.2, 0.2); blobs.push(ell([Math.cos(a) * 0.19, 0.3 + rng.range(-0.01, 0.025), Math.sin(a) * 0.19], [0.05, 0.04, 0.05])); }
    body = sub(uni(0.03, cone, blobs), ell([0, 0.36, 0], [0.155, 0.2, 0.155]), 0.025);
    throat = [0, 0.18, 0];
    // plate seeds over the flanks, denser near the hot crater
    for (let i = 0; i < 34; i++) { const t = Math.pow(rng.next(), 0.8), r = lerp(0.2, 0.44, t), a = rng.range(0, TAU); seeds.push([Math.cos(a) * r, 0.3 - (r - 0.21) / 0.21 * 0.32 + rng.range(-0.02, 0.02), Math.sin(a) * r]); }
    for (let i = 0; i < 8; i++) { const a = rng.range(0, TAU); seeds.push([Math.cos(a) * 0.15, rng.range(0.2, 0.3), Math.sin(a) * 0.15]); }
    surf = plates(seeds, 0.024, 0.05);
  } else {
    // fissure vent: two lips of crusted rock along a glowing split
    const lips = [];
    for (const sg of [-1, 1]) for (let i = 0; i < 5; i++) {
      const x = -0.32 + i * 0.16 + rng.range(-0.02, 0.02) + (sg > 0 ? 0.05 : 0);
      lips.push(facetRock(rng, { c: [x, 0.08, sg * (0.13 + rng.range(-0.015, 0.02))], half: [0.1, rng.range(0.11, 0.16), 0.1], round: 0.55, planes: 5, depth: [0.72, 0.88], k: 0.018, chips: 1, ry: rng.range(-0.6, 0.6), upBias: 0.5 }));
    }
    for (let i = 0; i < 6; i++) { const a = rng.range(0, TAU), r = rng.range(0.3, 0.4); lips.push(facetRock(rng, { c: [Math.cos(a) * r, 0.0, Math.sin(a) * r * 0.8], half: [0.08, 0.06, 0.07], round: 0.6, planes: 3, k: 0.015, chips: 0, ry: a })); }
    const slot = nearDisp(cap([-0.5, 0.2, 0], [0.5, 0.2, 0], 0.045), (x, y, z) => 0.02 * fbm(x * 9, y * 9, z * 9, kit.ns + 8, 2), 0.02);
    body = sub(uni(0.025, lips), uni(0, slot, sdBox([0, 0.3, 0], [0.5, 0.1, 0.045], 0.02)), 0.015);
    throat = [0, 0.05, 0];
    for (let i = 0; i < 30; i++) seeds.push([rng.range(-0.45, 0.45), rng.range(0.0, 0.26), rng.range(-0.32, 0.32)]);
    surf = plates(seeds, 0.02, 0.045);
  }
  const crust = (x, y, z) => surf(x, y, z) + 0.004 * fbm(x * 14, y * 14, z * 14, kit.ns, 2);
  const rock = nearDisp(body, crust, 0.045);
  sculpt(kit, 'stone', rock, cell, { clipY: 0, tint: 0.95, vfn: (p, n) => 1 + (n.y > 0.5 ? 0.05 : 0) });
  // the molten core: the same body shrunk inside the crust, seen only through the cracks and throat
  const core = uni(0.02, sdRound(body, -0.024), v === 0 ? ell(throat, [0.13, 0.06, 0.13]) : nearDisp(cap([-0.38, 0.06, 0], [0.38, 0.06, 0], 0.05), (x, y, z) => 0.015 * fbm(x * 8, y * 8, z * 8, kit.ns + 3, 2), 0.02));
  sculpt(kit, 'glow', core, gcell, { clipY: 0.005, occ: false });
  if (v === 0) flames(kit, [{ x: 0, y: 0.17, z: 0, h: 0.22, r: 0.07, bend: [0.03, 0.02] }, { x: 0.05, y: 0.17, z: 0.03, h: 0.15, r: 0.05, bend: [0.03, 0.02] }, { x: -0.04, y: 0.17, z: -0.03, h: 0.17, r: 0.05, bend: [-0.03, 0.02] }]);
  else flames(kit, [{ x: 0.05, y: 0.06, z: 0, h: 0.28, r: 0.06, bend: [-0.03, 0.04] }, { x: -0.2, y: 0.06, z: 0.0, h: 0.2, r: 0.05, bend: [0.02, 0.0] }, { x: 0.25, y: 0.06, z: 0, h: 0.16, r: 0.045, bend: [0.0, 0.02] }]);
  return kit.build({ limit: [0.9, 0.9, 0.4], centre: true, ao: 0.5, aoDist: 0.05 });
}

export const BUILDERS = { stalagmite, boulder, rubble, lava_vent: lavaVent };
export const VARIANTS = { stalagmite: 5, boulder: 5, rubble: 4, lava_vent: 2 };
