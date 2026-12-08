// Sculpted (signed-distance) forms for props-a: heads, hands, robed and armoured figures, skulls,
// rocks, heaps, wax and drapery. Each function returns SDF shapes; callers mesh them with sdfMesh
// at a cell size picked by lod(), meshing small detailed parts (heads, hands) on a finer grid.
import * as THREE from 'three';
import { smoothNormals, boxUV } from '../util.js';
import {
  sdSphere, sdEllipsoid, sdCapsule, sdBox, sdCone, sdTorus, sdUnion, sdSubtract, sdIntersect, sdPlane,
  sdXf, sdDisplace, sdRound, sdfMesh, noise3, lod, xf,
} from '../util.js';

const PI = Math.PI;

/** Cell sizes (inches) for big forms, small detailed parts and tiny parts at the current level. */
export const cellBig = () => lod(0.037, 0.07, 0.115);
export const cellFine = () => lod(0.0145, 0.028, 0.045);
export const cellTiny = () => lod(0.008, 0.016, 0.028);

/** Cloth fold relief around the Y axis: creased valleys, rounded ridges, deeper towards y0. */
export function foldRelief(n, amp, y0, y1, phase = 0) {
  return (x, y, z) => {
    const a = Math.atan2(x, z);
    const f = Math.max(0, Math.min(1, (y1 - y) / (y1 - y0)));
    const r = (Math.abs(Math.sin(a * n / 2 + phase)) - 0.55) * 2;
    const r2 = (Math.abs(Math.sin(a * (n + 3) / 2 + phase * 1.7 + y * 3)) - 0.55) * 0.6;
    return amp * f * (r + r2);
  };
}

/** Stylised human head centred on the cranium, facing +Z: brow, nose, sockets, cheeks, jaw. s = scale (1 ~ 0.17 in tall). */
export function headShape(c = [0, 0, 0], s = 1, { neck = true } = {}) {
  const P = (x, y, z) => [c[0] + x * s, c[1] + y * s, c[2] + z * s];
  let h = sdUnion(0.03 * s,
    sdEllipsoid(P(0, 0.012, -0.006), [0.072 * s, 0.084 * s, 0.084 * s]),
    sdEllipsoid(P(0, -0.035, 0.028), [0.058 * s, 0.068 * s, 0.054 * s]),
    sdSphere(P(0, -0.084, 0.05), 0.024 * s),
    neck ? sdCapsule(P(0, -0.06, -0.01), P(0, -0.16, -0.02), 0.04 * s, 0.048 * s) : null,
  );
  h = sdUnion(0.012 * s, h,
    sdCapsule(P(0, -0.002, 0.074), P(0, -0.034, 0.09), 0.011 * s, 0.016 * s),        // nose
    sdCapsule(P(-0.04, 0.022, 0.066), P(0.04, 0.022, 0.066), 0.013 * s),              // brow
    sdSphere(P(-0.04, -0.03, 0.055), 0.021 * s), sdSphere(P(0.04, -0.03, 0.055), 0.021 * s),   // cheeks
    sdEllipsoid(P(-0.072, -0.01, 0.0), [0.012 * s, 0.024 * s, 0.016 * s]), sdEllipsoid(P(0.072, -0.01, 0.0), [0.012 * s, 0.024 * s, 0.016 * s]),
  );
  h = sdSubtract(h, sdSphere(P(-0.028, 0.004, 0.083), 0.017 * s), 0.008 * s);
  h = sdSubtract(h, sdSphere(P(0.028, 0.004, 0.083), 0.017 * s), 0.008 * s);
  h = sdSubtract(h, sdCapsule(P(-0.018, -0.058, 0.082), P(0.018, -0.058, 0.082), 0.005 * s), 0.006 * s);   // mouth line
  return h;
}

/** Closed fist around a vertical grip, knuckles towards +Z, centred at c; s = scale. */
export function fistShape(c, s = 1, rotY = 0) {
  const P = (x, y, z) => [x * s, y * s, z * s];
  let f = sdUnion(0.012 * s,
    sdBox(P(0, 0, 0), [0.032 * s, 0.04 * s, 0.03 * s], 0.018 * s),
    sdCapsule(P(-0.03, 0.02, 0.0), P(-0.012, 0.035, 0.035), 0.013 * s),               // thumb
  );
  for (let i = 0; i < 3; i++) f = sdSubtract(f, sdCapsule(P(-0.05, 0.022 - i * 0.022 + 0.011, 0.033), P(0.05, 0.022 - i * 0.022 + 0.011, 0.033), 0.004 * s), 0.004 * s);
  return sdXf(f, { x: c[0], y: c[1], z: c[2], ry: rotY });
}

/** Open hand laid flat (palm down, fingers towards +Z), centred at c; for crossed hands on effigies. */
export function flatHandShape(c, s = 1, rotY = 0) {
  const parts = [sdEllipsoid([0, 0, 0], [0.032 * s, 0.014 * s, 0.036 * s])];
  for (let i = 0; i < 4; i++) {
    const x = (-0.022 + i * 0.0147) * s;
    parts.push(sdCapsule([x, 0, 0.025 * s], [x * 1.1, -0.004 * s, (0.07 - Math.abs(i - 1.5) * 0.008) * s], 0.0075 * s, 0.0065 * s));
  }
  parts.push(sdCapsule([-0.03 * s, 0, 0.0], [-0.045 * s, 0, 0.035 * s], 0.009 * s));
  return sdXf(sdUnion(0.006 * s, parts), { x: c[0], y: c[1], z: c[2], ry: rotY });
}

/** Stylised skull, base on y = 0, facing +Z; s = half-width in inches (~0.08). */
export function skullShape(s = 0.08) {
  const k = s / 0.08;
  const P = (x, y, z) => [x * k, y * k, z * k];
  let sk = sdUnion(0.02 * k,
    sdEllipsoid(P(0, 0.085, -0.005), [0.072 * k, 0.07 * k, 0.085 * k]),
    sdBox(P(0, 0.04, 0.045), [0.05 * k, 0.04 * k, 0.035 * k], 0.02 * k),
    sdEllipsoid(P(0, 0.018, 0.055), [0.04 * k, 0.02 * k, 0.03 * k]),
  );
  sk = sdSubtract(sk, sdSphere(P(-0.027, 0.06, 0.085), 0.02 * k), 0.006 * k);
  sk = sdSubtract(sk, sdSphere(P(0.027, 0.06, 0.085), 0.02 * k), 0.006 * k);
  sk = sdSubtract(sk, sdCone(P(0, 0.03, 0.085), 0.025 * k, 0.012 * k, 0.003 * k), 0.004 * k);
  for (let i = -2; i <= 2; i++) sk = sdSubtract(sk, sdBox(P(i * 0.014, 0.012, 0.08), [0.0025 * k, 0.012 * k, 0.012 * k]), 0.002 * k);
  return sk;
}

/** Robed, hooded figure standing on y = 0, facing +Z. pose: 'staff' (right hand out, book in left) or 'pray'. */
export function robedFigure(rng, { pose = 'staff', hood = true } = {}) {
  const ph = rng.range(0, 6);
  // body: flared skirt, chest, shoulders; folds deepen towards the hem
  let robe = sdUnion(0.09,
    sdCone([0, 0, 0], 0.98, 0.28, 0.165, 0.02),
    sdEllipsoid([0, 1.1, 0], [0.185, 0.27, 0.13]),
    sdCapsule([-0.16, 1.3, -0.01], [0.16, 1.3, -0.01], 0.075),
  );
  robe = sdDisplace(robe, foldRelief(9, 0.032, 0.0, 1.05, ph), 0.045);
  // front fold falling from the belt, and a hem lip
  robe = sdUnion(0.03, robe, sdCapsule([0.02, 0.05, 0.25], [0.01, 0.82, 0.15], 0.035, 0.015));
  robe = sdUnion(0.02, robe, sdTorus([0, 0.83, 0], 0.17, 0.022));                        // rope belt
  robe = sdUnion(0.02, robe, sdCapsule([0.12, 0.83, 0.1], [0.15, 0.55, 0.16], 0.014, 0.012));  // belt tail
  // sleeves: wide bell cuffs
  const arm = (side, elbow, wrist) => sdUnion(0.04,
    sdCapsule([side * 0.17, 1.27, 0], elbow, 0.06, 0.058),
    sdCapsule(elbow, wrist, 0.06, 0.082),
  );
  let hands = [];
  if (pose === 'staff') {
    robe = sdUnion(0.05, robe, arm(1, [0.23, 0.98, 0.04], [0.27, 0.93, 0.15]), arm(-1, [-0.21, 0.98, 0.06], [-0.08, 1.0, 0.17]));
    hands.push(fistShape([0.28, 0.92, 0.205], 1.1, -0.2));
    hands.push(fistShape([-0.04, 1.02, 0.2], 1.0, 0.9));
  } else {
    robe = sdUnion(0.05, robe, arm(1, [0.2, 0.98, 0.07], [0.05, 1.05, 0.17]), arm(-1, [-0.2, 0.98, 0.07], [-0.05, 1.05, 0.17]));
    hands.push(sdXf(flatHandShape([0, 0, 0], 1.1), { x: 0.0, y: 1.1, z: 0.2, rx: -1.3, rz: 0.0 }));
  }
  // hood: a thick cowl open at the front, its peak drooping back, falling onto the shoulders
  let hd = null;
  if (hood) {
    hd = sdUnion(0.05,
      sdEllipsoid([0, 1.47, -0.02], [0.135, 0.165, 0.15]),
      sdCapsule([0, 1.56, -0.08], [0, 1.6, -0.17], 0.06, 0.02),
      sdEllipsoid([0, 1.33, -0.02], [0.2, 0.08, 0.16]),
    );
    hd = sdSubtract(hd, sdEllipsoid([0, 1.44, 0.1], [0.095, 0.13, 0.12]), 0.02);
    hd = sdDisplace(hd, (x, y, z) => 0.008 * Math.sin(Math.atan2(x, z) * 6 + y * 8), 0.01);
  }
  const head = headShape([0, 1.45, 0.025], 0.95);
  return { robe, hood: hd, head, hands };
}

/** Armoured knight resting both hands on a sword pommel at the given height. */
export function knightFigure(rng) {
  const legs = [], plates = [];
  for (const sx of [-1, 1]) {
    legs.push(sdCapsule([sx * 0.095, 0.58, 0], [sx * 0.1, 0.33, 0.01], 0.078, 0.062));    // cuisse
    legs.push(sdCapsule([sx * 0.1, 0.31, 0.01], [sx * 0.1, 0.07, 0], 0.062, 0.05));        // greave
    legs.push(sdEllipsoid([sx * 0.1, 0.32, 0.045], [0.055, 0.05, 0.045]));                 // poleyn
    legs.push(sdUnion(0.02, sdEllipsoid([sx * 0.1, 0.04, 0.05], [0.055, 0.04, 0.11]), sdCapsule([sx * 0.1, 0.03, 0.0], [sx * 0.1, 0.03, 0.14], 0.035, 0.025)));
  }
  let lower = sdUnion(0.015, legs);
  // grooves where plates meet on the legs
  for (const sx of [-1, 1]) for (const y of [0.22, 0.45]) lower = sdSubtract(lower, sdTorus([sx * 0.1, y, 0.005], 0.07, 0.006), 0.004);
  // fauld: three stepped lames, a breastplate with a ridge, a gorget
  for (let i = 0; i < 3; i++) {
    // each lame flares at its lower edge with a rolled lip, so the steps cast a line of shadow
    plates.push(sdCone([0, 0.56 + i * 0.09, 0], 0.088, 0.222 - i * 0.02, 0.196 - i * 0.02, 0.008));
    plates.push(sdTorus([0, 0.565 + i * 0.09, 0], 0.214 - i * 0.02, 0.011));
  }
  let torso = sdUnion(0.06,
    sdEllipsoid([0, 1.06, 0.0], [0.2, 0.27, 0.15]),
    sdCapsule([-0.17, 1.27, -0.01], [0.17, 1.27, -0.01], 0.08),
  );
  torso = sdUnion(0.015, torso, sdCapsule([0, 0.88, 0.135], [0, 1.22, 0.125], 0.017));      // ridge
  torso = sdSubtract(torso, sdTorus([0, 0.86, 0], 0.17, 0.007), 0.005);                  // waist line
  torso = sdUnion(0.02, torso, sdCone([0, 1.28, -0.01], 0.09, 0.11, 0.075, 0.015));      // gorget
  const fauld = sdUnion(0.004, plates);
  let pauldrons = null;
  let arms = null;
  // pauldrons: three overlapping lames each side
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
    const lame = sdXf(sdEllipsoid([0, 0, 0], [0.11 - k * 0.016, 0.06, 0.1 - k * 0.012]), { x: sx * (0.22 - k * 0.012), y: 1.3 + k * 0.035 - 0.05, z: -0.005, rz: -sx * 0.45 });
    pauldrons = pauldrons ? sdUnion(0.004, pauldrons, lame) : lame;
  }
  // arms: rerebrace, couter, vambrace down to gauntlets meeting on the pommel
  const hands = [];
  for (const sx of [-1, 1]) {
    const arm = sdUnion(0.03,
      sdCapsule([sx * 0.25, 1.2, 0], [sx * 0.26, 0.98, 0.05], 0.058, 0.052),
      sdSphere([sx * 0.26, 0.97, 0.05], 0.058),
      sdCapsule([sx * 0.26, 0.97, 0.05], [sx * 0.07, 0.92, 0.2], 0.05, 0.046),
    );
    arms = arms ? sdUnion(0, arms, arm) : arm;
    hands.push(sdXf(sdBox([0, 0, 0], [0.045, 0.04, 0.05], 0.022), { x: sx * 0.045, y: 0.93, z: 0.22, ry: sx * 0.4 }));
  }
  // helm: barrel helm with a domed top, a raised visor ridge and a crest
  let helm = sdUnion(0.02,
    sdCone([0, 1.36, 0.0], 0.2, 0.108, 0.1, 0.02),
    sdEllipsoid([0, 1.57, 0.0], [0.1, 0.06, 0.1]),
  );
  helm = sdUnion(0.008, helm, sdBox([0, 1.5, 0.09], [0.008, 0.11, 0.025], 0.006));
  helm = sdSubtract(helm, sdBox([0, 1.5, 0.11], [0.08, 0.009, 0.05], 0.004), 0.004);       // eye slit
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) helm = sdSubtract(helm, sdSphere([sx * 0.05, 1.42 - i * 0.022, 0.1], 0.007), 0.003);
  helm = sdUnion(0.02, helm, sdXf(sdBox([0, 0, 0], [0.012, 0.05, 0.13], 0.01), { y: 1.64, z: -0.02, rx: 0.1 }));
  // cape: heavy folds hanging from the shoulders behind, flaring to the knees
  const cape = [];
  for (let i = 0; i < 6; i++) {
    const u = i / 5 - 0.5;
    cape.push(sdCapsule([u * 0.36, 1.26, -0.13], [u * 0.5 + rng.range(-0.02, 0.02), 0.4, -0.2 - Math.abs(u) * 0.02], 0.035, 0.05 + rng.range(0, 0.012)));
  }
  let cp = sdUnion(0.05, cape);
  cp = sdUnion(0.06, cp, sdBox([0, 1.15, -0.11], [0.2, 0.12, 0.03], 0.02));
  return { legs: lower, fauld, torso, pauldrons, arms, helm, hands, cape: cp };
}

/** Rough rock: noise-displaced ellipsoid, flat-bottomed when clipped at the floor. */
export function rockShape(c, rad, rng, rough = 0.25) {
  const o = rng.range(0, 40);
  const m = Math.min(...rad);
  return sdDisplace(sdEllipsoid(c, rad), (x, y, z) => m * rough * (0.65 * noise3(x * 5 + o, y * 5, z * 5) + 0.35 * noise3(x * 13, y * 13 + o, z * 13)), m * rough);
}

/** Candle with a dished top, drips down the side and an optional wax puddle; base at y0. */
export function candleShape(x, z, h, r, rng, y0 = 0) {
  let c = sdUnion(0.01,
    sdCone([x, y0, z], h, r * 1.08, r * 0.97, 0.006),
    sdTorus([x, y0 + h - 0.008, z], r * 0.82, r * 0.22),
  );
  c = sdSubtract(c, sdSphere([x, y0 + h + r * 0.55, z], r * 0.75), 0.006);
  const drips = [];
  for (let i = 0; i < 3; i++) {
    const a = rng.range(0, 2 * PI), dl = rng.range(0.25, 0.7) * h;
    const px = x + Math.cos(a) * r * 0.98, pz = z + Math.sin(a) * r * 0.98;
    drips.push(sdCapsule([px, y0 + h - 0.006, pz], [px + Math.cos(a) * 0.006, y0 + h - dl, pz + Math.sin(a) * 0.006], 0.009, 0.013));
  }
  return sdUnion(0.008, c, drips);
}

/** Thick blanket draped over a mattress top: flat on top, falling over the sides and foot in heavy folds. */
export function drapeShape({ w, l, top, drop, z0, t = 0.035, folds = 5, amp = 0.02, rng }) {
  const ph = rng.range(0, 6);
  // a flat slab whose underside follows a rounded mattress, bent down at the edges via a box intersect trick:
  const sheet = sdUnion(0.06,
    sdBox([0, top, z0 + l / 2], [w / 2, t / 2, l / 2], t * 0.45),
    sdBox([w / 2 - t / 2, top - drop / 2, z0 + l / 2], [t / 2, drop / 2, l / 2], t * 0.45),
    sdBox([-w / 2 + t / 2, top - drop / 2, z0 + l / 2], [t / 2, drop / 2, l / 2], t * 0.45),
    sdBox([0, top - drop / 2, z0 + l - t / 2], [w / 2, drop / 2, t / 2], t * 0.45),
  );
  // folds: ripples along the length on the sides and across on the top, growing towards the hem
  return sdDisplace(sheet, (x, y, z) => {
    const hang = Math.max(0, Math.min(1, (top - y) / drop));
    const side = Math.sin(z * 2 * PI * folds / l + ph) * hang;
    const topRip = Math.sin(x * 22 + ph) * Math.sin(z * 9) * 0.25 * (1 - hang);
    return amp * (side + topRip);
  }, amp);
}

/**
 * Mesh helper: mesh a shape with the given cell function, optional floor clip. maxCell caps the cell
 * so thin parts (limbs, sheets, capes) never fall through the grid at low detail (same silhouette).
 */
export function mesh(shape, cellFn = cellBig, clipY, maxCell = Infinity) {
  const cell = Math.min(cellFn(), maxCell);
  return sdfMesh(shape, clipY === undefined ? { cell } : { cell, clipY });
}

/**
 * Parametric draped sheet (blanket, tablecloth): flat on top at height `top`, rolling over rounded
 * edges and hanging `drop` down both sides (x = +-w/2) and over the foot (z = z0 + l), with heavy
 * folds that deepen towards the hem, and real thickness t. Much cheaper than an SDF sheet.
 */
export function drapeSheet({ w, l, top, drop, z0, t = 0.04, folds = 5, amp = 0.02, rng, foot = true, rEdge = 0.05 }) {
  const ph = rng.range(0, 6), ph2 = rng.range(0, 6);
  const nU = lod(30, 18, 10), nV = lod(36, 20, 12);
  // arc-length parameterised edge profile: hang -> round -> flat -> round -> hang
  const prof = (len, half, d) => {
    const segs = [d - rEdge, rEdge * PI / 2, 2 * (half - rEdge), rEdge * PI / 2, d - rEdge];
    const total = segs.reduce((a, b) => a + b, 0);
    return (s) => {
      let x = s * total;
      if (x < segs[0]) return [-half, -d + x, 1 - x / segs[0]];
      x -= segs[0];
      if (x < segs[1]) { const a = x / rEdge; return [-half + rEdge - rEdge * Math.cos(a), -rEdge + rEdge * Math.sin(a), 0]; }
      x -= segs[1];
      if (x < segs[2]) return [-half + rEdge + x, 0, 0];
      x -= segs[2];
      if (x < segs[3]) { const a = x / rEdge; return [half - rEdge + rEdge * Math.sin(a), -rEdge + rEdge * Math.cos(a), 0]; }
      x -= segs[3];
      return [half, -rEdge - x, x / segs[4]];
    };
  };
  const PX = prof(w, w / 2, drop);
  // along z: flat from z0, then (optionally) over the foot edge and down
  const footLen = foot ? rEdge * PI / 2 + (drop - rEdge) : 0;
  const flatLen = l - (foot ? rEdge : 0);
  const PZ = (s) => {
    const x = s * (flatLen + footLen);
    if (x <= flatLen) return [z0 + x, 0, 0];
    const k = x - flatLen;
    if (k < rEdge * PI / 2) { const a = k / rEdge; return [z0 + flatLen + rEdge * Math.sin(a), -rEdge + rEdge * Math.cos(a), 0]; }
    return [z0 + flatLen + rEdge, -rEdge - (k - rEdge * PI / 2), (k - rEdge * PI / 2) / Math.max(1e-4, drop - rEdge)];
  };
  const surf = (u, v, off) => {
    const [x, yx, hx] = PX(u), [z, yz, hz] = PZ(v);
    let y = top + Math.max(-drop, yx + yz);
    // folds: side drops ripple along z, the foot drop ripples along x
    const fx = amp * Math.sin(z / l * PI * 2 * folds + ph) * hx;
    const fz = amp * Math.sin(x / w * PI * 2 * folds * 0.8 + ph2) * hz;
    let X = x + Math.sign(x) * fx, Z = z + fz;
    return [X, y, Z];
  };
  // build top and bottom skins, then stitch the hem
  const P = [], N = [];
  const grid = (off) => {
    const pts = [];
    for (let j = 0; j <= nV; j++) for (let i = 0; i <= nU; i++) pts.push(surf(i / nU, j / nV, off));
    return pts;
  };
  const A = grid(0);
  // normals of the top skin by central differences, used to offset the underside by t
  const at = (i, j) => A[Math.min(nV, Math.max(0, j)) * (nU + 1) + Math.min(nU, Math.max(0, i))];
  const B = A.map((p, k) => {
    const i = k % (nU + 1), j = Math.floor(k / (nU + 1));
    const du = at(i + 1, j).map((v, q) => v - at(i - 1, j)[q]), dv = at(i, j + 1).map((v, q) => v - at(i, j - 1)[q]);
    let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
    const ln = Math.hypot(...n) || 1; n = n.map(c => c / ln);
    if (n[1] < -0.2 || (Math.abs(n[1]) < 0.2 && n[0] * p[0] + (p[2] - z0 - l / 2) * n[2] < 0)) n = n.map(c => -c);
    return [p[0] - n[0] * t, p[1] - n[1] * t, p[2] - n[2] * t];
  });
  const tri = (a, b, c) => P.push(...a, ...b, ...c);
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  for (let j = 0; j < nV; j++) for (let i = 0; i < nU; i++) {
    const k = j * (nU + 1) + i, k2 = k + nU + 1;
    quad(A[k], A[k2], A[k2 + 1], A[k + 1]);
    quad(B[k], B[k + 1], B[k2 + 1], B[k2]);
  }
  // hem: the four borders of the grid
  for (let i = 0; i < nU; i++) { const a = i, b = i + 1; quad(A[a], A[b], B[b], B[a]); const c = nV * (nU + 1) + i, d = c + 1; quad(A[c], B[c], B[d], A[d]); }
  for (let j = 0; j < nV; j++) { const a = j * (nU + 1), b = a + nU + 1; quad(A[a], B[a], B[b], A[b]); const c = a + nU, d = b + nU; quad(A[c], A[d], B[d], B[c]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.computeVertexNormals();
  return boxUV(smoothNormals(g, 70));
}
