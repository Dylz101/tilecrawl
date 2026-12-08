// Carved stone props: altar, statue, sarcophagus, pillar, well, throne, pedestal.
import * as THREE from 'three';
import {
  makeParts, propRng, xf, axes, box, chamferBox, stoneBlock, plank, strap, rivet, ring, hoop, lathe,
  cylinder, rod, lump, extrude, clothPanel, merge, displace, smoothNormals, noise3, boxUV, clean, flame, floorClamp,
  sdSphere, sdEllipsoid, sdCapsule, sdBox, sdCone, sdTorus, sdUnion, sdSubtract, sdIntersect, sdPlane, sdXf, sdDisplace, lod, getDetail,
} from '../util.js';
import { goblet } from './furniture.js';
import { robedFigure, knightFigure, headShape, skullShape, rockShape, candleShape, drapeShape, flatHandShape, mesh, cellBig, cellFine, cellTiny, foldRelief } from './sculpt.js';

const PI = Math.PI;
const tintS = (r) => r.range(0.88, 1.06);

/** Roughen a geometry with seeded noise: worn, hand-sculpted surfaces. amp in inches. */
function weather(g, amp, freq, seed = 0) {
  displace(g, (x, y, z) => {
    const n = noise3(x * freq + seed, y * freq, z * freq - seed);
    const m = noise3(x * freq * 2.3 - seed, y * freq * 2.3 + 5, z * freq * 2.3);
    const k = amp * (0.7 * n + 0.3 * m);
    const l = Math.hypot(x, z) || 1;
    return [x / l * k, k * 0.3, z / l * k];
  }, { flat: false });
  return smoothNormals(g, 40);
}

/** Radial folds on a lathe body (robes): `n` folds, amplitude amp, fading towards y = top. */
function folds(g, n, amp, yTop, phase = 0, yFade0 = 0) {
  return displace(g, (x, y, z) => {
    const a = Math.atan2(x, z);
    const f = Math.max(0, Math.min(1, 1 - (y - yFade0) / Math.max(0.01, yTop - yFade0)));
    const k = amp * f * (Math.sin(a * n + phase) * 0.75 + Math.sin(a * n * 2.1 + phase * 1.7) * 0.25);
    const l = Math.hypot(x, z) || 1;
    return [x / l * k, 0, z / l * k];
  }, { flat: false });
}

/** Smooth-shaded lathe that is then squashed in z (flattened body forms). */
function body(profile, seg, sz = 1, sx = 1) {
  const g = lathe(profile, seg);
  g.scale(sx, 1, sz);
  return smoothNormals(g, 55);
}

// ------------------------------------------------------------------------------------------------
export function altar(v) {
  const r = propRng('altar', v);
  const P = makeParts();
  const top = 0.72;
  if (v === 2) {
    // rough natural altar: a cracked slab on two boulders
    for (const sx of [-1, 1]) P.add('stone', mesh(rockShape([sx * 0.5, 0.28, r.range(-0.05, 0.05)], [0.32, 0.31, 0.3], r, 0.22), () => cellBig() * 1.15, 0), { tint: tintS(r) });
    P.add('stone', mesh(rockShape([0, 0.12, 0.1], [0.2, 0.15, 0.18], r, 0.3), () => cellBig() * 1.15, 0), { tint: 0.9 });
    const slab = stoneBlock(1.66, 0.16, 0.78, r, { c: 0.05, chip: 0.8 });
    P.add('stone', weather(xf(slab, { y: top - 0.08, rz: 0.02 }), 0.025, 3, 1.3), { tint: 1.02 });
    P.add('gold', xf(lathe([[0.0, 0], [0.12, 0.0], [0.15, 0.06], [0.16, 0.08], [0.12, 0.05], [0, 0.04]], 12), { x: 0.2, y: top }));
    addSkull(P, 0.075, { x: -0.35, y: top, z: 0.05, ry: 0.4 });
    return P.finish({ height: 0.9 });
  }
  P.add('stone', xf(stoneBlock(1.76, 0.12, 0.86, r, { c: 0.03 }), { y: 0.06 }), { tint: 0.92 });
  if (v === 0) {
    const bw = [0.5, 0.56, 0.5];
    let x = -0.79;
    bw.forEach((w, i) => {
      P.add('stone', xf(stoneBlock(w - 0.01, top - 0.26, 0.68, r, { c: 0.035, chip: 0.5 }), { x: x + w / 2, y: 0.12 + (top - 0.26) / 2 }), { tint: tintS(r) });
      x += w;
    });
    // carved front panel: raised frame with a sunk roundel
    const pz = 0.34;
    for (const s of [-1, 1]) {
      P.add('stone', xf(chamferBox(0.44, 0.05, 0.04, 0.012), { y: 0.42 + s * 0.12 + 0.02, z: pz + 0.02 }), { tint: 1.06 });
      P.add('stone', xf(chamferBox(0.05, 0.29, 0.04, 0.012), { x: s * 0.2, y: 0.44, z: pz + 0.02 }), { tint: 1.06 });
    }
    P.add('gold', xf(lathe([[0.0, 0], [0.09, 0], [0.1, 0.015], [0.07, 0.03], [0.0, 0.035]], 12, { flat: true }), { y: 0.44, z: pz, rx: PI / 2 }));
    // top slab with a gold trim band
    P.add('stone', xf(stoneBlock(1.72, 0.14, 0.82, r, { c: 0.04, chip: 0.5 }), { y: top - 0.07 }), { tint: 1.02 });
    P.add('gold', xf(chamferBox(1.6, 0.035, 0.02, 0.006), { y: top - 0.08, z: 0.415 }));
    // offerings: chalice, two candlesticks, a cloth runner
    P.add('gold', xf(goblet(0.06, 0.17), { y: top }));
    for (const sx of [-1, 1]) P.add('gold', xf(lathe([[0.065, 0], [0.06, 0.02], [0.02, 0.035], [0.02, 0.09], [0.04, 0.1], [0.035, 0.115], [0.0, 0.115]], 8), { x: sx * 0.62, y: top }));
    for (const sx of [-1, 1]) P.add('bone', xf(cylinder(0.025, 0.025, 0.05, 6), { x: sx * 0.62, y: top + 0.14 }), { tint: 1.1 });
    const runner = clothPanel(0.36, 0.2, r, { folds: 2, amp: 0.008, t: 0.03, segX: 4, segY: 3 });
    P.add('cloth', xf(runner, { y: top + 0.02, z: 0.425 }), { tint: 0.95 });
    P.add('cloth', xf(box(0.36, 0.02, 0.62), { y: top + 0.01, z: 0.11 }), { tint: 0.95 });
    for (const sx of [-1, 1]) {
      P.add('stone', xf(lathe([[0.0, 0], [0.12, 0], [0.13, 0.02], [0.1, 0.035], [0.06, 0.03], [0.0, 0.045]], 12, { flat: true }), { x: sx * 0.54, y: 0.42, z: 0.34, rx: PI / 2 }), { tint: 1.06 });
    }
  } else {
    // table altar: slab on two carved end blocks, offering basin in the middle
    for (const sx of [-1, 1]) {
      P.add('stone', xf(stoneBlock(0.42, top - 0.26, 0.66, r, { c: 0.04, chip: 0.6 }), { x: sx * 0.6, y: 0.12 + (top - 0.26) / 2 }), { tint: tintS(r) });
      // vertical fluting on the end blocks
      for (const dx of [-0.1, 0, 0.1]) P.add('stone', xf(chamferBox(0.05, 0.36, 0.03, 0.012), { x: sx * 0.6 + dx, y: 0.42, z: 0.335 }), { tint: 1.08 });
    }
    P.add('stone', xf(stoneBlock(0.8, top - 0.3, 0.4, r, { c: 0.03, chip: 0.4 }), { y: 0.12 + (top - 0.3) / 2, z: -0.05 }), { tint: 0.9, ao: 0.85 });
    P.add('stone', xf(stoneBlock(1.76, 0.14, 0.84, r, { c: 0.045, chip: 0.6 }), { y: top - 0.07 }), { tint: 1.02 });
    P.add('stone', xf(lathe([[0, 0], [0.17, 0], [0.2, 0.06], [0.21, 0.1], [0.17, 0.1], [0.15, 0.05], [0, 0.04]], 14), { y: top }), { tint: 1.05 });
    P.add('gold', xf(extrude([[-0.02, 0], [0.02, 0], [0.012, 0.18], [0, 0.22], [-0.012, 0.18]], 0.012, { bevel: 0.004 }), { x: 0.45, y: top + 0.01, z: 0.05, rx: -PI / 2, rz: 0.5 }));
    P.add('gold', xf(chamferBox(0.08, 0.03, 0.025, 0.01), { x: 0.45 - 0.0, y: top + 0.015, z: 0.05, ry: -0.5 }));
    P.add('gold', xf(lathe([[0.0, 0], [0.11, 0], [0.12, 0.012], [0.08, 0.026], [0.0, 0.03]], 12, { flat: true }), { y: 0.4, z: 0.15, rx: PI / 2 }));
  }
  return P.finish({ height: 0.9 });
}

/** Stylised skull geometry, base at y = 0, facing +Z (cranium and jaw only; see addSkull for sockets). */
export function skull(s = 0.08) {
  return mesh(skullShape(s), () => s * lod(0.14, 0.26, 0.42));
}

/** Add a sculpted skull (sockets, nasal cavity, teeth) to a parts collection; t = rigid xf options. */
export function addSkull(P, s, t = {}, slot = 'bone') {
  const S = makeParts();
  S.add(slot, skull(s), { tint: 1.05 });
  S.transform(t);
  P.addParts(S);
}

// ------------------------------------------------------------------------------------------------
function plinth(P, r, H = 0.36) {
  P.add('stone', xf(stoneBlock(0.86, 0.14, 0.86, r, { c: 0.04, chip: 0.5 }), { y: 0.07 }), { tint: 0.9 });
  P.add('stone', xf(chamferBox(0.76, 0.05, 0.76, 0.02), { y: 0.165 }), { tint: 0.96 });
  P.add('stone', xf(stoneBlock(0.7, H - 0.19, 0.7, r, { c: 0.035, chip: 0.4 }), { y: 0.19 + (H - 0.19) / 2 }), { tint: 1.0 });
  P.add('stone', xf(chamferBox(0.74, 0.04, 0.74, 0.015), { y: H - 0.02 }), { tint: 1.05 });
}

export function statue(v) {
  const r = propRng('statue', v);
  const P = makeParts();
  const B = 0.36;              // plinth top
  plinth(P, r, B);
  const F = makeParts();       // figure, built standing on y = 0
  const add = (g, opts = { tint: 1.0 }) => F.add('stone', g, opts);
  if (v === 0) {
    // hooded priest: staff in the right fist, a book held to the chest
    const f = robedFigure(r, { pose: 'staff' });
    add(mesh(f.robe, cellBig, 0, 0.06));
    add(mesh(f.hood, cellBig, undefined, 0.04), { tint: 1.03 });
    add(mesh(f.head, cellFine), { ao: 0.7 });
    for (const h of f.hands) add(mesh(h, cellFine), { tint: 1.02 });
    add(xf(chamferBox(0.2, 0.26, 0.05, 0.02), { x: -0.13, y: 1.08, z: 0.16, rx: -0.2, rz: 0.12 }), { tint: 1.05 });
    add(xf(chamferBox(0.18, 0.245, 0.058, 0.008), { x: -0.125, y: 1.08, z: 0.163, rx: -0.2, rz: 0.12 }), { tint: 0.9 });
    add(rod([0.28, 0.0, 0.205], [0.28, 1.62, 0.205], 0.026, 8), { tint: 1.0 });
    add(xf(lathe([[0.03, 0], [0.042, 0.02], [0.036, 0.05], [0.042, 0.07], [0.03, 0.09]], 10), { x: 0.28, y: 1.55, z: 0.205 }), { tint: 1.04 });
    add(xf(ring(0.085, 0.02, 16, 6), { x: 0.28, y: 1.73, z: 0.205, ry: 0.5 }), { tint: 1.05 });
    add(mesh(sdSphere([0.28, 1.73, 0.205], 0.042), cellFine), { tint: 1.08 });
  } else if (v === 1) {
    // armoured knight: hands on the pommel of a sword planted point-down, cape behind
    const k = knightFigure(r);
    // plates are meshed on finer grids than the limbs so their edges stay crisp
    add(mesh(k.legs, () => cellBig() * 1.1, 0, 0.045));
    add(mesh(k.arms, () => cellBig() * 1.1, undefined, 0.045));
    add(mesh(k.torso, () => cellBig() * 0.85), { tint: 1.03 });
    add(mesh(k.fauld, () => cellBig() * 0.62, undefined, 0.04), { tint: 1.0 });
    add(mesh(k.pauldrons, () => cellBig() * 0.62, undefined, 0.04), { tint: 1.05 });
    add(mesh(k.helm, () => cellFine() * 1.2), { tint: 1.04 });
    add(mesh(k.cape, cellBig, undefined, 0.05), { tint: 0.95 });
    for (const h of k.hands) add(mesh(h, cellFine), { tint: 1.02 });
    add(xf(lathe([[0, 0], [0.03, 0.005], [0.04, 0.03], [0.03, 0.055], [0, 0.06]], 10), { y: 0.95, z: 0.22 }), { tint: 1.08 });
    add(rod([0, 0.79, 0.22], [0, 0.95, 0.22], 0.024, 8), { tint: 1.0 });
    add(xf(chamferBox(0.34, 0.04, 0.05, 0.015), { y: 0.78, z: 0.22 }), { tint: 1.06 });
    for (const sx of [-1, 1]) add(xf(lathe([[0, 0], [0.025, 0.01], [0.025, 0.03], [0, 0.04]], 8), { x: sx * 0.17, y: 0.78, z: 0.22, rz: -sx * PI / 2 }), { tint: 1.06 });
    add(xf(extrude([[-0.045, 0], [0.045, 0], [0.04, 0.64], [0, 0.73], [-0.04, 0.64]], 0.03, { bevel: 0.009 }), { y: 0.76, z: 0.22, rz: PI }), { tint: 1.04 });
    add(xf(box(0.012, 0.5, 0.008), { y: 0.48, z: 0.236 }), { ao: 0.75 });   // fuller
  } else {
    // broken priest: robe snapped at the thighs, the hooded head fallen onto the plinth, rubble
    const f = robedFigure(r, { pose: 'pray' });
    const o = r.range(0, 30);
    const cut = sdPlane([0, 0.62, 0], [0, 1, 0]);
    const broken = sdIntersect(f.robe, sdDisplace(cut, (x, y, z) => -0.09 * noise3(x * 6 + o, 0, z * 6) - 0.04 * noise3(x * 17, o, z * 17), 0.14));
    add(mesh(broken, cellBig, 0, 0.06));
    // the fallen head lies on its side at the plinth's front-left corner, still in its hood
    const hd = sdUnion(0.01, sdIntersect(f.hood, sdPlane([0, 1.3, 0], [0, -1, 0])), f.head);
    const fallen = sdXf(hd, { x: 0, y: -1.45, z: 0 });
    add(mesh(sdXf(fallen, { x: -0.18, y: 0.115, z: 0.17, rz: 1.35, ry: 0.7 }), cellFine, 0), { tint: 1.0 });
    add(mesh(rockShape([0.22, 0.05, 0.2], [0.09, 0.06, 0.08], r, 0.35), cellFine, 0), { tint: 0.95 });
    add(mesh(rockShape([0.25, 0.03, -0.2], [0.06, 0.04, 0.05], r, 0.35), cellFine, 0), { tint: 0.95 });
    add(mesh(rockShape([-0.24, 0.03, -0.18], [0.05, 0.035, 0.06], r, 0.35), cellFine, 0), { tint: 0.95 });
  }
  F.transform({ y: B });
  P.addParts(F);
  return P.finish({ height: 2.2, floorAO: 0.72 });
}

// fallen stone head (a featureless hooded face)
function skullFace(r) {
  return merge([
    xf(lathe([[0, 0], [0.07, 0.01], [0.09, 0.08], [0.085, 0.15], [0.05, 0.21], [0, 0.22]], 10), {}),
    xf(lathe([[0.11, 0], [0.13, 0.06], [0.135, 0.15], [0.11, 0.24], [0.05, 0.28], [0.0, 0.29]], 12, { phi: 0.75, arc: 2 * PI - 1.5 }), { y: -0.02 }),
  ]);
}

/** Cut a lathe body at about yCut with a jagged fracture: vertices above collapse onto a noisy break line. */
function cutJagged(g, yCut, r) {
  const o = r.range(0, 20);
  return displace(g, (x, y, z) => {
    const a = Math.atan2(x, z);
    const yc = yCut + 0.07 * noise3(Math.cos(a) * 2 + o, Math.sin(a) * 2, 0) + 0.03 * Math.sin(a * 5 + o);
    if (y <= yc) return [0, 0, 0];
    // inside the break: pull inward to form a rough top
    const k = Math.min(1, (y - yc) / 0.4);
    return [-x * k * 0.95, yc + 0.02 * k * noise3(x * 9, z * 9, o) - y, -z * k * 0.95];
  });
}

// ------------------------------------------------------------------------------------------------
export function sarcophagus(v) {
  const r = propRng('sarcophagus', v);
  const P = makeParts();
  const W = 0.88, L = 1.86, bh = 0.42, y0 = 0.08;
  P.add('stone', xf(stoneBlock(0.98, 0.08, 1.96, r, { c: 0.025, chip: 0.4 }), { y: 0.04 }), { tint: 0.9 });
  // hollow chest: a low core plus four rim walls, so an open lid shows a dark interior
  const wt = 0.09, coreH = bh - 0.16;
  P.add('stone', xf(stoneBlock(W - 0.04, coreH, L - 0.04, r, { c: 0.03, chip: 0.3 }), { y: y0 + coreH / 2 }), { tint: 0.98 });
  P.add('stone', xf(box(W - 0.06 - 2 * wt, 0.01, L - 0.06 - 2 * wt), { y: y0 + coreH + 0.005 }), { ao: 0.35 });
  for (const sx of [-1, 1]) P.add('stone', xf(stoneBlock(wt, bh - coreH, L - 0.04, r, { c: 0.02, chip: 0.3, tilt: 0 }), { x: sx * (W / 2 - 0.02 - wt / 2), y: y0 + coreH + (bh - coreH) / 2 }), { tint: 0.98 });
  for (const sz of [-1, 1]) P.add('stone', xf(stoneBlock(W - 0.04 - 2 * wt, bh - coreH, wt, r, { c: 0.02, chip: 0.3, tilt: 0 }), { y: y0 + coreH + (bh - coreH) / 2, z: sz * (L / 2 - 0.02 - wt / 2) }), { tint: 0.98 });
  // corner pilasters
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add('stone', xf(chamferBox(0.11, bh + 0.02, 0.11, 0.02), { x: sx * (W / 2 - 0.05), y: y0 + bh / 2, z: sz * (L / 2 - 0.05) }), { tint: 1.04 });
  // carved panels: raised frames on the long sides (3 each) and the foot
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
    const zc = -0.56 + i * 0.56, pw = 0.46, ph = 0.24, yc = y0 + bh * 0.5;
    const fx = sx * (W / 2 - 0.0);
    for (const s of [-1, 1]) {
      P.add('stone', xf(box(0.035, 0.04, pw), { x: fx, y: yc + s * ph / 2, z: zc }), { tint: 1.08 });
      P.add('stone', xf(box(0.035, ph, 0.04), { x: fx, y: yc, z: zc + s * pw / 2 }), { tint: 1.08 });
    }
    P.add('stone', xf(chamferBox(0.02, ph - 0.1, pw - 0.12, 0.008), { x: fx, y: yc, z: zc }), { tint: 0.94 });
  }
  for (const sz of [1, -1]) {
    for (const s of [-1, 1]) {
      P.add('stone', xf(box(0.56, 0.04, 0.035), { y: y0 + bh * 0.5 + s * 0.12, z: sz * (L / 2) }), { tint: 1.08 });
      P.add('stone', xf(box(0.04, 0.24, 0.035), { x: s * 0.28, y: y0 + bh * 0.5, z: sz * (L / 2) }), { tint: 1.08 });
    }
  }
  P.add('gold', xf(lathe([[0.0, 0], [0.08, 0], [0.09, 0.015], [0.06, 0.03], [0.0, 0.034]], 10, { flat: true }), { y: y0 + bh * 0.5, z: L / 2 + 0.005, rx: PI / 2 }));
  // lid
  const Ld = makeParts();
  const lw = v === 1 ? 0.9 : 0.96, ll = v === 1 ? 1.62 : 1.94, lt = 0.08, ly = y0 + bh;
  Ld.add('stone', xf(stoneBlock(lw, lt, ll, r, { c: 0.035, chip: 0.5 }), { y: ly + lt / 2 }), { tint: 1.03 });
  Ld.add('stone', xf(chamferBox(lw - 0.1, 0.025, ll - 0.1, 0.012), { y: ly + lt + 0.0125 }), { tint: 1.06 });
  const ty = ly + lt + 0.025;
  if (v !== 2) {
    // effigy: a sculpted robed figure lying in state, crowned, hands crossed over a sword
    Ld.add('stone', xf(chamferBox(0.36, 0.06, 0.18, 0.025), { y: ty + 0.03, z: -ll / 2 + 0.17 }), { tint: 1.04 });
    const zh = -ll / 2 + 0.2, el = ll - 0.36, y0 = ty;
    const head = sdXf(headShape([0, 0, 0], 1.0, { neck: false }), { rx: -PI / 2, y: y0 + 0.095, z: zh });
    Ld.add('stone', mesh(head, cellFine), { tint: 1.06 });
    const zs = zh + 0.16;                         // shoulder line
    // a continuous chain of round cones (shoulders to ankles), then flattened by a domed top cut
    const prof = [[0, 0.16, 0.13], [0.2, 0.155, 0.15], [0.42, 0.14, 0.13], [0.7, 0.115, 0.1], [0.95, 0.09, 0.085]];
    const pts = prof.map(([dz, rx, h]) => [[0, y0 + 0.02, zs + dz * (el - 0.1)], rx, h]);
    const caps = [];
    for (let i = 0; i < pts.length - 1; i++) caps.push(sdCapsule(pts[i][0], pts[i + 1][0], pts[i][1], pts[i + 1][1]));
    caps.push(sdCapsule([-0.13, y0 + 0.04, zs], [0.13, y0 + 0.04, zs], 0.06));
    let robe = sdUnion(0.06, caps);
    const hAt = (z) => { const u = Math.max(0, Math.min(1, (z - zs) / (el - 0.1))); return 0.13 - 0.05 * u; };
    robe = sdIntersect(robe, sdDisplace(sdPlane([0, y0, 0], [0, 1, 0]), (x, y, z) => hAt(z) - 0.25 * x * x, 0.15), 0.04);
    robe = sdIntersect(robe, sdPlane([0, y0 + 0.002, 0], [0, -1, 0]));
    robe = sdDisplace(robe, (x, y, z) => 0.012 * (Math.abs(Math.sin(x * 26 + z * 1.5)) - 0.5) * Math.min(1, Math.max(0, (z - zs - 0.25) / 0.4)), 0.012);
    const fz = zs + el - 0.12;
    // feet pointing up under the robe hem, arms laid along the body to hands crossed on the chest
    robe = sdUnion(0.03, robe, sdCapsule([-0.05, y0 + 0.03, fz], [-0.06, y0 + 0.11, fz + 0.05], 0.035, 0.028), sdCapsule([0.05, y0 + 0.03, fz], [0.06, y0 + 0.11, fz + 0.05], 0.035, 0.028));
    for (const sx of [-1, 1]) robe = sdUnion(0.035, robe, sdCapsule([sx * 0.17, y0 + 0.08, zs + 0.02], [sx * 0.17, y0 + 0.11, zs + 0.24], 0.045, 0.042), sdCapsule([sx * 0.17, y0 + 0.11, zs + 0.24], [-sx * 0.03, y0 + 0.14, zs + 0.15], 0.042, 0.038));
    Ld.add('stone', mesh(robe, () => cellBig() * 0.75, undefined, 0.045), { tint: 1.03 });
    for (const sx of [-1, 1]) Ld.add('stone', xf(mesh(flatHandShape([0, 0, 0], 1.0), cellTiny), { x: -sx * 0.035, y: y0 + 0.155, z: zs + 0.14, ry: sx * 2.0 }), { tint: 1.05 });
    Ld.add('gold', xf(hoop(0.084, 0.04, 0.016, 14), { rx: -PI / 2, y: y0 + 0.095, z: zh - 0.07 }));
    for (let i = 0; i < 5; i++) {
      const a = (i - 2) * 0.6;
      Ld.add('gold', xf(lathe([[0.018, 0], [0.012, 0.025], [0, 0.045]], 6), { rx: -PI / 2 + Math.sin(a) * 0, x: Math.sin(a) * 0.084, y: y0 + 0.095 + Math.cos(a) * 0.084, z: zh - 0.08, rz: -a, order: 'ZXY' }));
    }
    const sz0 = zs + 0.18;
    Ld.add('gold', xf(extrude([[-0.035, 0], [0.035, 0], [0.03, 0.56], [0, 0.62], [-0.03, 0.56]], 0.022, { bevel: 0.006 }), { y: y0 + 0.165, z: sz0, rx: PI / 2 }));
    Ld.add('gold', xf(chamferBox(0.2, 0.03, 0.04, 0.01), { y: y0 + 0.17, z: sz0 - 0.01 }));
    Ld.add('gold', rod([0, y0 + 0.17, sz0 - 0.15], [0, y0 + 0.17, sz0 - 0.01], 0.018, 8));
    Ld.add('gold', mesh(sdSphere([0, y0 + 0.17, sz0 - 0.165], 0.03), cellTiny));
  } else {
    // plain lid with a gold diamond inlay and a raised ridge
    Ld.add('stone', xf(chamferBox(0.16, 0.04, ll - 0.24, 0.02), { y: ty + 0.02 }), { tint: 1.06 });
    for (const zc of [-0.5, 0.0, 0.5]) Ld.add('gold', xf(extrude([[0, -0.12], [0.08, 0], [0, 0.12], [-0.08, 0]], 0.02, { bevel: 0.006 }), { y: ty + 0.045, z: zc, rx: -PI / 2 }));
  }
  if (v === 1) {
    // lid pushed back towards the head, a dark gap with bones at the foot
    Ld.transform({ z: -0.14, y: 0.0, ry: 0.02 });
    P.add('stone', xf(box(W - 0.2, 0.02, 0.3), { y: ly - 0.06, z: L / 2 - 0.22 }), { ao: 0.35 });
    addSkull(P, 0.07, { y: ly - 0.06, z: L / 2 - 0.2, rx: -0.3, ry: 0.4 });
    P.add('bone', rod([-0.2, ly - 0.03, L / 2 - 0.25], [0.15, ly - 0.02, L / 2 - 0.15], 0.02, 5));
  }
  P.addParts(Ld);
  return P.finish({ height: 0.8 });
}

// ------------------------------------------------------------------------------------------------
export function pillar(v) {
  const r = propRng('pillar', v);
  const P = makeParts();
  const H = 2.4;
  P.add('stone', xf(stoneBlock(0.86, 0.16, 0.86, r, { c: 0.04, chip: 0.6 }), { y: 0.08 }), { tint: 0.9 });
  if (v === 1) {
    // square pillar of stacked, slightly offset blocks
    let y = 0.16;
    const nb = 6, bh = (H - 0.16 - 0.18) / nb;
    for (let i = 0; i < nb; i++) {
      const g = stoneBlock(0.6 + r.range(-0.03, 0.03), bh - 0.012, 0.6 + r.range(-0.03, 0.03), r, { c: 0.04, chip: 0.6, tilt: 0.01 });
      P.add('stone', xf(g, { x: r.range(-0.015, 0.015), y: y + bh / 2, z: r.range(-0.015, 0.015), ry: r.range(-0.04, 0.04) }), { tint: tintS(r) });
      y += bh;
    }
    P.add('stone', xf(stoneBlock(0.84, 0.18, 0.84, r, { c: 0.045, chip: 0.6, tilt: 0 }), { y: H - 0.095 }), { tint: 1.02 });
    P.add('stone', xf(chamferBox(0.7, 0.06, 0.7, 0.02), { y: H - 0.21 }), { tint: 1.0 });
    return P.finish({ height: H });
  }
  // round column: torus base, stacked drums with worn edges, flared capital
  P.add('stone', xf(lathe([[0.36, 0], [0.37, 0.03], [0.34, 0.08], [0.3, 0.1], [0.3, 0.12]], 16), { y: 0.16 }), { tint: 0.98 });
  const top = v === 2 ? 1.2 : H - 0.3;
  let y = 0.28;
  const nd = v === 2 ? 3 : 5, dh = (H - 0.3 - 0.28) / 5;
  for (let i = 0; i < nd; i++) {
    const r0 = 0.27 - i * 0.004, h = dh - 0.008;
    let g = lathe([[r0 - 0.03, 0], [r0, 0.025], [r0, h * 0.35], [r0, h * 0.65], [r0, h - 0.025], [r0 - 0.03, h], [0, h]], lod(64, 32, 14), { exactSeg: true });
    if (v === 0 && getDetail() !== 'low') {
      // sixteen shallow flutes cut down each drum
      displace(g, (x, y, z) => {
        const rr = Math.hypot(x, z); if (rr < r0 * 0.8) return [0, 0, 0];
        const f = Math.pow(Math.max(0, Math.cos(Math.atan2(x, z) * 16)), 3) * 0.014;
        return [-x / rr * f, 0, -z / rr * f];
      }, { flat: false });
      smoothNormals(g, 60);
    }
    g = weather(g, 0.008, 4, r.range(0, 9));
    if (v === 2 && i === nd - 1) g = cutJaggedTop(g, h * 0.5, r);
    P.add('stone', xf(g, { y, ry: r.range(0, 6) }), { tint: tintS(r) });
    y += dh;
  }
  if (v === 2) {
    // broken: rubble chunks at the foot
    for (let i = 0; i < 4; i++) {
      const a = r.range(0, 2 * PI);
      const rs = r.range(0.06, 0.1);
      P.add('stone', mesh(rockShape([Math.cos(a) * 0.32, 0.16 + rs * 0.4, Math.sin(a) * 0.32], [rs, rs * 0.75, rs * 0.9], r, 0.35), cellFine, 0.16), { tint: 0.95 });
    }
    return P.finish({ height: H });
  }
  P.add('stone', xf(lathe([[0.27, 0], [0.29, 0.03], [0.27, 0.06], [0.3, 0.1], [0.38, 0.12], [0.38, 0.13]], 16), { y: top - 0.02 }), { tint: 1.04 });
  P.add('stone', xf(stoneBlock(0.84, 0.15, 0.84, r, { c: 0.04, chip: 0.6, tilt: 0 }), { y: H - 0.08 }), { tint: 1.04 });
  return P.finish({ height: H });
}

function cutJaggedTop(g, yCut, r) {
  const o = r.range(0, 20);
  return displace(g, (x, y, z) => {
    if (y < yCut * 0.6) return [0, 0, 0];
    const a = Math.atan2(x, z);
    const yc = yCut + 0.1 * noise3(Math.cos(a) * 1.5 + o, Math.sin(a) * 1.5, 1) + 0.04 * Math.sin(a * 3 + o);
    if (y <= yc) return [0, 0, 0];
    return [0, yc - y + 0.02 * noise3(x * 8, z * 8, o), 0];
  });
}

// ------------------------------------------------------------------------------------------------
export function well(v) {
  const r = propRng('well', v);
  const P = makeParts();
  if (v === 1) {
    // square sewer well with a plank cover pulled half off
    const S = 1.2, t = 0.24, h = 0.32;
    for (let k = 0; k < 4; k++) {
      const Sd = makeParts();
      for (let i = 0; i < 3; i++) {
        const len = (S - t) / 3;
        Sd.add('stone', xf(stoneBlock(len - 0.015, h / 2 - 0.01, t, r, { c: 0.03, chip: 0.5 }), { x: -S / 2 + t / 2 + len * (i + 0.5) - t / 2 + t / 2, y: h / 4, z: S / 2 - t / 2 }), { tint: tintS(r) });
        Sd.add('stone', xf(stoneBlock(len - 0.015, h / 2 - 0.01, t, r, { c: 0.03, chip: 0.5 }), { x: -S / 2 + t / 2 + len * (i + 0.5) + len * 0.4 - t / 2 + t / 2 - 0.1, y: h * 0.75, z: S / 2 - t / 2 }), { tint: tintS(r) });
      }
      Sd.transform({ ry: k * PI / 2 });
      P.addParts(Sd);
    }
    P.add('stone', xf(box(S - 2 * t + 0.02, 0.02, S - 2 * t + 0.02), { y: 0.14 }), { ao: 0.3 });
    P.add('iron', xf(box(S - 2 * t, 0.01, S - 2 * t), { y: 0.16 }), { ao: 0.5 });
    for (let i = 0; i < 4; i++) P.add('wood', xf(axes(plank(S - 0.06, 0.15, 0.05, r), 'z y -x'), { x: -0.32 + i * 0.16 + 0.12, y: h + 0.025, z: 0.04 }), { tint: r.range(0.85, 1.05) });
    for (const z of [-0.35, 0.35]) P.add('wood', xf(plank(0.62, 0.08, 0.04, r), { x: 0.12, y: h + 0.07, z }), { tint: 0.9 });
    P.add('iron', xf(ring(0.06, 0.012, 9, 3), { x: 0.12, y: h + 0.1, z: 0, rx: PI / 2 }));
    return P.finish({ height: 0.8 });
  }
  // round well of coursed blocks with a windlass and bucket
  const R = 0.6, t = 0.2, n = 12, ch = 0.15;
  for (let c = 0; c < 2; c++) {
    for (let i = 0; i < n; i++) {
      const a = (i + c * 0.5) * 2 * PI / n;
      const len = 2 * PI * (R - t / 2) / n - 0.02;
      const g = stoneBlock(len, ch - 0.012, t, r, { c: 0.03, chip: 0.5 });
      P.add('stone', xf(g, { x: Math.sin(a) * (R - t / 2), y: ch * (c + 0.5), z: Math.cos(a) * (R - t / 2), ry: a }), { tint: tintS(r) });
    }
  }
  for (let i = 0; i < 10; i++) {
    const a = (i + 0.25) * 2 * PI / 10;
    const len = 2 * PI * (R - t / 2) / 10 - 0.015;
    P.add('stone', xf(stoneBlock(len, 0.07, t + 0.06, r, { c: 0.025, chip: 0.6 }), { x: Math.sin(a) * (R - t / 2), y: ch * 2 + 0.035, z: Math.cos(a) * (R - t / 2), ry: a }), { tint: 1.06 });
  }
  P.add('stone', xf(cylinder(R - t + 0.01, R - t + 0.01, 0.3, 14, { cap: false }), { y: 0.15 }), { ao: 0.4 });
  P.add('iron', xf(cylinder(R - t + 0.02, R - t + 0.02, 0.02, 14), { y: 0.12 }), { ao: 0.45 });
  // windlass
  const ph = 0.78;
  for (const sx of [-1, 1]) {
    P.add('wood', xf(chamferBox(0.08, ph - ch * 2, 0.08, 0.02), { x: sx * (R - t / 2), y: ch * 2 + (ph - ch * 2) / 2 }), { tint: r.range(0.88, 1.04) });
  }
  P.add('wood', rod([-(R - t / 2) - 0.04, ph - 0.07, 0], [(R - t / 2) + 0.04, ph - 0.07, 0], 0.04, 8), { tint: 0.95 });
  P.add('wood', xf(cylinder(0.065, 0.065, 0.3, 10), { y: ph - 0.07, rz: PI / 2 }), { tint: 1.1 });   // rope drum
  P.add('iron', rod([(R - t / 2) + 0.06, ph - 0.07, 0], [(R - t / 2) + 0.06, ph - 0.2, 0.0], 0.02, 5));
  P.add('wood', rod([(R - t / 2) + 0.06, ph - 0.2, 0], [(R - t / 2) + 0.06, ph - 0.2, 0.12], 0.025, 5), { tint: 0.9 });
  P.add('wood', rod([0, ph - 0.12, 0], [0, 0.5, 0], 0.012, 4), { tint: 1.1 });
  P.add('wood', xf(lathe([[0, 0], [0.07, 0], [0.09, 0.14], [0.08, 0.14], [0.065, 0.02], [0, 0.02]], 9), { y: 0.36 }), { tint: 0.95 });
  P.add('iron', xf(hoop(0.085, 0.02, 0.012, 9), { y: 0.47 }));
  P.add('iron', xf(ring(0.085, 0.008, 8, 3, PI), { y: 0.5 }));
  return P.finish({ height: 0.8 });
}

// ------------------------------------------------------------------------------------------------
export function throne(v) {
  const r = propRng('throne', v);
  const P = makeParts();
  const spiky = v === 1;
  P.add('stone', xf(stoneBlock(0.98, 0.12, 0.98, r, { c: 0.035, chip: 0.5 }), { y: 0.06 }), { tint: 0.9 });
  P.add('stone', xf(stoneBlock(0.84, 0.1, 0.76, r, { c: 0.03, chip: 0.4 }), { y: 0.17, z: -0.08 }), { tint: 0.96 });
  const sy = 0.22, seatH = 0.3, seatY = sy + seatH;
  // seat block with a carved apron
  P.add('stone', xf(stoneBlock(0.62, seatH, 0.56, r, { c: 0.03, chip: 0.3 }), { y: sy + seatH / 2, z: -0.06 }), { tint: 1.0 });
  P.add('stone', xf(chamferBox(0.66, 0.06, 0.6, 0.02), { y: seatY - 0.02, z: -0.05 }), { tint: 1.06 });
  P.add('gold', xf(chamferBox(0.52, 0.03, 0.02, 0.008), { y: seatY - 0.09, z: 0.225 }));
  // arms: side blocks with rolled fronts and finials
  for (const sx of [-1, 1]) {
    const ax = sx * 0.37;
    P.add('stone', xf(stoneBlock(0.13, 0.52, 0.56, r, { c: 0.03, chip: 0.4 }), { x: ax, y: sy + 0.26, z: -0.06 }), { tint: 1.02 });
    P.add('stone', xf(chamferBox(0.16, 0.06, 0.62, 0.02), { x: ax, y: sy + 0.55, z: -0.05 }), { tint: 1.06 });
    P.add('stone', xf(cylinder(0.075, 0.075, 0.16, 12), { x: ax, y: sy + 0.52, z: 0.24, rz: PI / 2 }), { tint: 1.04 });
    if (spiky) P.add('stone', xf(lathe([[0.05, 0], [0.04, 0.06], [0.0, 0.2]], 6, { flat: true }), { x: ax, y: sy + 0.58, z: 0.2 }), { tint: 1.06 });
    else P.add('gold', xf(lathe([[0.0, 0], [0.045, 0], [0.05, 0.02], [0.02, 0.04], [0.05, 0.075], [0.03, 0.11], [0, 0.12]], 10), { x: ax, y: sy + 0.58, z: 0.22 }));
  }
  // tall back slab with shaped top, carved inset and gold emblem
  const bw = 0.76, bt = 0.14, bz = -0.37, by = seatY;
  const hb = 1.9 - by - 0.04;
  let outline;
  if (spiky) {
    outline = [[-bw / 2, 0], [bw / 2, 0], [bw / 2, hb * 0.66], [bw * 0.46, hb * 0.82], [bw * 0.34, hb * 0.7], [bw * 0.26, hb * 0.9], [bw * 0.14, hb * 0.76], [0, hb], [-bw * 0.14, hb * 0.76], [-bw * 0.26, hb * 0.9], [-bw * 0.34, hb * 0.7], [-bw * 0.46, hb * 0.82], [-bw / 2, hb * 0.66]];
  } else {
    outline = [[-bw / 2, 0], [bw / 2, 0], [bw / 2, hb * 0.74], [bw * 0.4, hb * 0.78], [bw * 0.32, hb * 0.86], [bw * 0.18, hb * 0.92], [0, hb], [-bw * 0.18, hb * 0.92], [-bw * 0.32, hb * 0.86], [-bw * 0.4, hb * 0.78], [-bw / 2, hb * 0.74]];
  }
  P.add('stone', xf(extrude(outline, bt, { bevel: 0.025 }), { y: by, z: bz }), { tint: 1.02 });
  const inset = outline.map(([x, y]) => [x * 0.72, 0.1 + y * 0.76]);
  P.add('stone', xf(extrude(inset, 0.03, { bevel: 0.01 }), { y: by, z: bz + bt / 2 + 0.005 }), { tint: 0.9, ao: 0.9 });
  // back posts with finials
  for (const sx of [-1, 1]) {
    P.add('stone', xf(chamferBox(0.12, hb * 0.74, 0.18, 0.025), { x: sx * (bw / 2 + 0.0), y: by + hb * 0.37, z: bz }), { tint: 1.05 });
    if (spiky) P.add('stone', xf(lathe([[0.06, 0], [0.05, 0.05], [0, 0.2]], 6, { flat: true }), { x: sx * bw / 2, y: by + hb * 0.74, z: bz }), { tint: 1.06 });
    else P.add('gold', xf(lathe([[0.0, 0], [0.06, 0], [0.06, 0.03], [0.03, 0.05], [0.065, 0.1], [0.04, 0.15], [0, 0.17]], 10), { x: sx * bw / 2, y: by + hb * 0.74, z: bz }));
  }
  if (!spiky) {
    // gold sunburst disc near the top
    const sun = [];
    for (let i = 0; i < 16; i++) { const a = i * PI / 8, rr = i % 2 ? 0.07 : 0.11; sun.push([Math.sin(a) * rr, Math.cos(a) * rr]); }
    P.add('gold', xf(extrude(sun, 0.03, { bevel: 0.008 }), { y: by + hb * 0.8, z: bz + bt / 2 + 0.02 }));
    P.add('gold', xf(lathe([[0, 0], [0.05, 0], [0.04, 0.025], [0, 0.03]], 10, { flat: true }), { y: by + hb * 0.8, z: bz + bt / 2 + 0.03, rx: PI / 2 }));
  } else {
    P.add('gold', xf(extrude([[0, -0.1], [0.07, 0], [0, 0.13], [-0.07, 0]], 0.03, { bevel: 0.008 }), { y: by + hb * 0.62, z: bz + bt / 2 + 0.03 }));
  }
  // cloth: cushion, drape hanging down the back, runner over the steps
  // cushion: plump, with a centre button and piped edges pulled tight at the corners
  let cush = sdUnion(0.04, sdBox([0, seatY + 0.035, -0.04], [0.28, 0.03, 0.25], 0.03), sdEllipsoid([0, seatY + 0.05, -0.04], [0.26, 0.05, 0.23]));
  cush = sdSubtract(cush, sdSphere([0, seatY + 0.11, -0.04], 0.025), 0.03);
  for (const [cx, cz] of [[-0.27, -0.28], [0.27, -0.28], [-0.27, 0.2], [0.27, 0.2]]) cush = sdSubtract(cush, sdSphere([cx, seatY + 0.07, cz], 0.04), 0.03);
  P.add('cloth', mesh(cush, () => cellFine() * 1.6), { tint: 1.05 });
  P.add('gold', mesh(sdSphere([0, seatY + 0.09, -0.04], 0.016), cellTiny));
  // tassels on the front corners
  for (const sx of [-1, 1]) P.add('gold', mesh(sdUnion(0.01, sdSphere([sx * 0.26, seatY + 0.03, 0.2], 0.014), sdCone([sx * 0.26, seatY - 0.05, 0.215], 0.07, 0.02, 0.006, 0.004)), cellTiny));
  const drape = clothPanel(0.4, hb * 0.62, r, { folds: 3, amp: 0.018, t: 0.035, segX: 8, segY: 5, flare: 0.15 });
  P.add('cloth', xf(drape, { y: by + hb * (spiky ? 0.6 : 0.7), z: bz + bt / 2 + 0.03 }), { tint: 0.95 });
  if (!spiky) {
    // runner: down the front of the seat apron and over the two steps
    P.add('cloth', xf(box(0.36, seatY - 0.27, 0.025), { y: 0.27 + (seatY - 0.27) / 2 - 0.02, z: 0.235 }), { tint: 0.92 });
    P.add('cloth', xf(box(0.36, 0.025, 0.26), { y: 0.232, z: 0.36 - 0.05 }), { tint: 0.92 });
    P.add('cloth', xf(box(0.36, 0.1, 0.025), { y: 0.17, z: 0.3 }), { tint: 0.9 });
    P.add('cloth', xf(box(0.36, 0.025, 0.2), { y: 0.13, z: 0.39 }), { tint: 0.92 });
    P.add('cloth', xf(box(0.36, 0.12, 0.025), { y: 0.065, z: 0.49 }), { tint: 0.88 });
  }
  return P.finish({ height: 1.9 });
}

// ------------------------------------------------------------------------------------------------
export function pedestal(v) {
  const r = propRng('pedestal', v);
  const P = makeParts();
  P.add('stone', xf(stoneBlock(0.56, 0.1, 0.56, r, { c: 0.03, chip: 0.5 }), { y: 0.05 }), { tint: 0.92 });
  if (v === 0) {
    let col = lathe([[0.24, 0], [0.24, 0.03], [0.2, 0.06], [0.2, 0.08], [0.14, 0.12], [0.12, 0.2], [0.115, 0.55], [0.13, 0.6], [0.15, 0.6], [0.2, 0.66], [0.22, 0.68]], 14);
    col = weather(col, 0.006, 6, 2);
    P.add('stone', xf(col, { y: 0.1 }), { tint: 1.0 });
    P.add('stone', xf(stoneBlock(0.46, 0.06, 0.46, r, { c: 0.02, chip: 0.4 }), { y: 0.81 }), { tint: 1.04 });
    // three carved talons curling up around the orb
    const talons = [];
    for (let i = 0; i < 3; i++) {
      const a = i * 2 * PI / 3 + 0.5, c = Math.cos(a), sn = Math.sin(a);
      talons.push(sdCapsule([sn * 0.07, 0.84, c * 0.07], [sn * 0.11, 0.88, c * 0.11], 0.026, 0.022));
      talons.push(sdCapsule([sn * 0.11, 0.88, c * 0.11], [sn * 0.095, 0.94, c * 0.095], 0.022, 0.014));
      talons.push(sdCapsule([sn * 0.095, 0.94, c * 0.095], [sn * 0.06, 0.975, c * 0.06], 0.014, 0.005));
    }
    talons.push(sdCone([0, 0.835, 0], 0.025, 0.1, 0.08, 0.01));
    P.add('stone', mesh(sdUnion(0.02, talons), cellFine), { tint: 1.06 });
    P.add('glow', mesh(sdSphere([0, 0.91, 0], 0.08), cellTiny));
  } else {
    // square column with a collar and a capital; rune channels cut into each face hold glowing inlays
    let col = sdUnion(0.012,
      sdBox([0, 0.44, 0], [0.12, 0.33, 0.12], 0.02),
      sdBox([0, 0.14, 0], [0.155, 0.04, 0.155], 0.015),
      sdBox([0, 0.72, 0], [0.15, 0.035, 0.15], 0.015),
    );
    const runes = [];
    for (let k = 0; k < 4; k++) {
      const strokes = [[0, 0.5, 0.012, 0.075], [0, 0.4, 0.045, 0.01], [0.025, 0.33, 0.01, 0.04], [-0.03, 0.58, 0.03, 0.01]];
      for (const [x, y, hw, hh] of strokes) {
        const a = k * PI / 2;
        const groove = sdXf(sdBox([x, y, 0.12], [hw, hh, 0.012], 0.003), { ry: a });
        col = sdSubtract(col, groove, 0.003);
        runes.push(xf(box(hw * 2 - 0.004, hh * 2 - 0.004, 0.01), { x: x * Math.cos(a) + 0.113 * Math.sin(a), y, z: -x * Math.sin(a) + 0.113 * Math.cos(a), ry: a }));
      }
    }
    P.add('stone', mesh(col, () => cellFine() * 1.1), { tint: 1.0 });
    P.add('glow', merge(runes));
    P.add('stone', xf(stoneBlock(0.42, 0.07, 0.42, r, { c: 0.025, chip: 0.5 }), { y: 0.795 }), { tint: 1.04 });
    const gem = clean(new THREE.OctahedronGeometry(0.085, 0), { flat: true });
    gem.scale(1, 1.5, 1); gem.computeVertexNormals();
    P.add('glow', xf(boxUV(gem), { y: 0.87, ry: 0.4 }));
  }
  return P.finish({ height: 1.0 });
}
