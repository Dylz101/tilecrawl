// Wooden furniture: chest, barrel, crate, table, stool, bookshelf, bed, weapon_rack.
import { drapeShape, drapeSheet, mesh, cellBig, cellFine, cellTiny, candleShape, rockShape, skullShape as skullShapeImport } from './sculpt.js';
import {
  sdBox, sdEllipsoid, sdCapsule, sdSphere, sdUnion, sdSubtract, sdDisplace, sdCone, sdTorus, sdIntersect, sdPlane, lod,
  makeParts, propRng, xf, axes, box, chamferBox, plank, strap, rivet, ring, hoop, lathe, cylinder,
  rod, lump, extrude, clothPanel, arcStrap, merge, displace, smoothNormals, noise3, stoneBlock,
} from '../util.js';

const PI = Math.PI;
const tintW = (r) => r.range(0.86, 1.08);

// plank orientations (plank() is built long along X, wide along Z, thin along Y)
const FRONT = 'x z -y';     // long X, wide Y, thin Z (front/back boards)
const SIDE = 'y z x';       // long Z, wide Y, thin X (side boards)
const UPRIGHT = 'z x y';    // long Y, wide X, thin Z (posts facing front)
const TOPZ = 'z y -x';      // long Z, wide X, thin Y (deck boards running front to back)

// ------------------------------------------------------------------------------------------------
export function chest(v) {
  const r = propRng('chest', v);
  const P = makeParts();
  const open = v === 1, broken = v === 2;
  const W = open ? 0.84 : 0.9, D = open ? 0.34 : 0.58, Hb = open ? 0.28 : 0.36, z0 = open ? 0.07 : 0;
  const t = 0.045;
  P.add('wood', xf(chamferBox(W - 0.02, 0.045, D - 0.02, 0.012), { y: 0.0225, z: z0 }), { tint: 0.8 });
  P.add('wood', xf(box(W - 0.07, Hb - 0.05, D - 0.07), { y: Hb / 2 + 0.01, z: z0 }), { ao: 0.55 });
  const rows = 3, ph = (Hb - 0.045) / rows;
  for (const s of [1, -1]) for (let i = 0; i < rows; i++) {
    const y = 0.045 + ph * (i + 0.5);
    if (broken && s === 1 && i === 1) {
      // smashed board: two stubs with a dark hole between them
      for (const side of [-1, 1]) {
        const L = r.range(0.14, 0.2);
        const g = axes(plank(L, ph - 0.014, t, r, { endJag: 0.05 }), FRONT);
        P.add('wood', xf(g, { x: side * (W / 2 - L / 2), y, z: z0 + s * (D / 2 - t / 2), rz: side * r.range(0.02, 0.08) }), { tint: tintW(r) });
      }
      continue;
    }
    P.add('wood', xf(axes(plank(W, ph - 0.014, t, r), FRONT), { y, z: z0 + s * (D / 2 - t / 2) }), { tint: tintW(r) });
  }
  for (const s of [1, -1]) for (let i = 0; i < rows; i++) {
    P.add('wood', xf(axes(plank(D - 2 * t, ph - 0.014, t, r, { lowpoly: true }), SIDE), { x: s * (W / 2 - t / 2), y: 0.045 + ph * (i + 0.5), z: z0 }), { tint: tintW(r) });
  }
  // iron corner posts with rivets
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    P.add('iron', xf(chamferBox(0.07, Hb - 0.01, 0.07, 0.012), { x: sx * (W / 2 - 0.03), y: Hb / 2 + 0.005, z: z0 + sz * (D / 2 - 0.03) }));
    P.add('iron', xf(rivet(0.018), { x: sx * (W / 2 - 0.03), y: Hb - 0.08, z: z0 + sz * (D / 2 + 0.005), rx: sz * PI / 2 }));
  }
  // front straps under the lid straps
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const g = axes(strap(Hb - 0.06, 0.07, 0.02, { rivets: 2, rivetR: 0.016 }), '-y x z');
    if (sz < 0) xf(g, { ry: PI });
    P.add('iron', xf(g, { x: sx * 0.27, y: Hb / 2 + 0.01, z: z0 + sz * (D / 2 + 0.01) }));
  }
  // side ring handles
  for (const sx of [-1, 1]) {
    P.add('iron', xf(chamferBox(0.03, 0.08, 0.1, 0.01), { x: sx * (W / 2 + 0.012), y: Hb * 0.62, z: z0 }));
    P.add('iron', xf(ring(0.05, 0.012, 8, 3, PI), { x: sx * (W / 2 + 0.03), y: Hb * 0.62, z: z0, rz: PI, ry: PI / 2 }));
  }
  // lid: barrel-vault of planks around an axis along X
  const L = makeParts();
  const a = open ? 0.85 : 1.05, rr = (D / 2) / Math.sin(a), cy = Hb + 0.05 - rr * Math.cos(a);
  const n = 5, da = (2 * a) / n;
  const rimH = 0.05;
  L.add('wood', xf(box(W - 0.07, rimH, D - 0.07), { y: Hb + rimH / 2, z: z0 }), { ao: 0.6 });
  for (const s of [1, -1]) L.add('wood', xf(axes(plank(W, rimH, t, r), FRONT), { y: Hb + rimH / 2, z: z0 + s * (D / 2 - t / 2) }), { tint: tintW(r) });
  for (let i = 0; i < n; i++) {
    const th = -a + da * (i + 0.5);
    const wid = 2 * rr * Math.sin(da / 2) - 0.012;
    const g = plank(W - 0.02, wid, t, r);
    L.add('wood', xf(g, { rx: th, y: cy + (rr - t / 2) * Math.cos(th), z: z0 + (rr - t / 2) * Math.sin(th) }), { tint: tintW(r) });
  }
  // gable ends
  const seg = [];
  for (let i = 0; i <= 8; i++) { const th = -a + (2 * a) * i / 8; seg.push([rr * Math.sin(th) * 0.97, cy + rr * Math.cos(th) * 0.97 - Hb - 0.05]); }
  for (const sx of [-1, 1]) {
    const g = axes(extrude(seg.reverse(), t, { bevel: 0.008 }), 'z y -x');
    seg.reverse();
    L.add('wood', xf(g, { x: sx * (W / 2 - t / 2 - 0.01), y: Hb + 0.05, z: z0 }), { tint: 0.92 });
  }
  for (const sx of [-1, 1]) {
    L.add('iron', xf(arcStrap(rr + 0.012, -a - 0.02, a + 0.02, 0.07, 0.03, 7), { x: sx * 0.27, y: cy, z: z0 }));
    for (const th of [-0.5, 0.5]) L.add('iron', xf(rivet(0.016), { rx: th, x: sx * 0.27, y: cy + (rr + 0.012) * Math.cos(th), z: z0 + (rr + 0.012) * Math.sin(th) }));
  }
  // lock: shaped gold escutcheon with a keyhole, a hinged hasp from the lid, a staple through it
  const plate = [[-0.07, -0.06], [0.07, -0.06], [0.07, 0.04], [0.035, 0.065], [-0.035, 0.065], [-0.07, 0.04]];
  P.add('gold', xf(extrude(plate, 0.025, { bevel: 0.007 }), { y: Hb - 0.085, z: z0 + D / 2 + 0.012 }));
  P.add('iron', xf(extrude([[-0.006, -0.025], [0.006, -0.025], [0.004, -0.005], [0.011, 0.004], [0.006, 0.013], [-0.006, 0.013], [-0.011, 0.004], [-0.004, -0.005]], 0.01, { bevel: 0.002 }), { y: Hb - 0.1, z: z0 + D / 2 + 0.024 }), { ao: 0.45 });
  for (const sx of [-1, 1]) P.add('gold', xf(rivet(0.012), { x: sx * 0.05, y: Hb - 0.125, z: z0 + D / 2 + 0.024, rx: PI / 2 }));
  L.add('gold', xf(extrude([[-0.032, -0.07], [0.032, -0.07], [0.032, 0.02], [0.018, 0.05], [-0.018, 0.05], [-0.032, 0.02]], 0.02, { bevel: 0.006 }), { y: Hb + 0.04, z: z0 + D / 2 + 0.014 }));
  L.add('gold', xf(cylinder(0.012, 0.012, 0.075, 8), { y: Hb + 0.085, z: z0 + D / 2 + 0.016, rz: PI / 2 }));
  P.add('iron', xf(ring(0.018, 0.006, 10, 4, PI), { y: Hb - 0.035, z: z0 + D / 2 + 0.03, rx: PI / 2, rz: PI }));
  // strap hinges at the back: knuckles on a pin with leaves down the body and up the lid
  for (const sx of [-1, 1]) {
    P.add('iron', xf(cylinder(0.018, 0.018, 0.11, 10), { x: sx * 0.27, y: Hb + 0.05, z: z0 - D / 2 - 0.012, rz: PI / 2 }));
    for (const dx of [-0.062, 0.062]) P.add('iron', xf(cylinder(0.009, 0.009, 0.016, 6), { x: sx * 0.27 + dx, y: Hb + 0.05, z: z0 - D / 2 - 0.012, rz: PI / 2 }));
  }
  if (open || broken) {
    const hinge = { y: Hb + 0.05, z: z0 - D / 2 };
    const ang = open ? -1.95 : -0.22;
    L.transform({ y: -hinge.y, z: -hinge.z });
    L.transform({ rx: ang, rz: broken ? 0.06 : 0 });
    L.transform({ y: hinge.y + (broken ? 0.0 : 0), z: hinge.z, x: broken ? 0.02 : 0 });
  }
  P.addParts(L);
  if (broken) {
    // the smashed board leans against the front, splintered end up
    const sp = axes(plank(0.36, ph - 0.02, t, r, { endJag: 0.06 }), FRONT);
    P.add('wood', xf(sp, { x: 0.05, y: 0.21, z: D / 2 + 0.016, rz: 1.1, rx: -0.08 }), { tint: 1.05 });
  }
  if (open || broken) {
    // treasure heap inside
    // a heap of coins filling the chest, clipped to its walls
    const o = r.range(0, 40);
    let heap = sdEllipsoid([0, Hb - 0.04, z0], [W / 2 - 0.02, 0.09, D / 2 - 0.02]);
    heap = sdDisplace(heap, (x, y, z) => 0.012 * noise3(x * 28 + o, y * 28, z * 28) + 0.015 * noise3(x * 8, o, z * 8), 0.03);
    heap = sdIntersect(heap, sdBox([0, Hb - 0.1, z0], [W / 2 - 0.05, 0.2, D / 2 - 0.05]));
    P.add('gold', mesh(heap, () => cellFine() * 1.9), { tint: 0.9 });
    for (let i = 0; i < (open ? 10 : 6); i++) {
      P.add('gold', xf(lathe([[0, 0], [0.04, 0], [0.041, 0.012], [0.032, 0.0135], [0, 0.011]], lod(12, 8, 6), { flat: true, exactSeg: true }), { x: r.range(-0.28, 0.28), y: Hb + 0.02 + r.range(0, 0.03), z: z0 + r.range(-0.1, 0.1), rx: r.range(-0.6, 0.6), rz: r.range(-0.6, 0.6) }));
    }
    if (open) P.add('gold', xf(goblet(0.05, 0.16), { x: 0.18, y: Hb - 0.02, z: z0 + 0.03, rz: 0.25 }));
  }
  return P.finish({ height: 0.7 });
}

// keep a heap lump inside the chest walls (squash the overflow back in)
function clampHeap(g, hx, hz, z0, yMin) {
  return displace(g, (x, y, z) => [Math.max(-hx, Math.min(hx, x)) - x, Math.max(yMin, y) - y, Math.max(z0 - hz, Math.min(z0 + hz, z)) - z]);
}

/** Small goblet, base at y = 0. */
export function goblet(r, h) {
  return lathe([[r * 0.75, 0], [r * 0.7, h * 0.08], [r * 0.18, h * 0.15], [r * 0.15, h * 0.45], [r * 0.4, h * 0.55], [r, h * 0.8], [r * 1.05, h], [r * 0.85, h * 0.98], [r * 0.6, h * 0.75]], 8);
}

// ------------------------------------------------------------------------------------------------
function barrelBody(P, r, { R = 0.37, Re = 0.31, H = 1.0, staves = 13, lid = true, brokenTop = false, hoops = 4 } = {}) {
  const prof = (k) => {
    const pts = [];
    const steps = lod(14, 8, 5);
    for (let i = 0; i <= steps; i++) {
      const y = H * i / steps, u = (y / H) * 2 - 1;
      pts.push([Re + (R - Re) * (1 - u * u) * k, y]);
    }
    return pts;
  };
  const da = 2 * PI / staves;
  P.add('wood', xf(lathe(prof(0.92).map(([x, y]) => [x - 0.05, y]), 10), {}), { ao: 0.4 });
  for (let i = 0; i < staves; i++) {
    const top = brokenTop && r.chance(0.45) ? H - r.range(0.06, 0.2) : H;
    const outer = prof(1).filter(p => p[1] <= top + 1e-6);
    if (outer[outer.length - 1][1] < top) outer.push([Re + (R - Re) * (1 - ((top / H) * 2 - 1) ** 2), top]);
    const inner = outer.map(([x, y]) => [x - 0.04, y]).reverse();
    const loop = [...outer, ...inner, outer[0]];
    const g = lathe(loop, 2, { flat: true, phi: i * da + 0.012, arc: da - 0.024 });
    // stave grain runs up the barrel: U along the height, V across one painted board course
    const pa = g.attributes.position.array, uv = g.attributes.uv.array;
    const ou = r.range(0, 1), ov = (r.int(0, 4) + 0.5) / 5, ac = i * da + da / 2;
    for (let k = 0, j = 0; k < pa.length; k += 3, j += 2) {
      uv[j] = pa[k + 1] * 0.5 / 1.6 + ou;
      uv[j + 1] = (Math.atan2(pa[k], pa[k + 2]) - ac) * R * 0.5 + ov;
    }
    P.add('wood', g, { tint: tintW(r) });
  }
  const hoopYs = hoops === 4 ? [0.07, 0.25, 0.75, 0.93] : [0.1, 0.9];
  for (const f of hoopYs) {
    const y = H * f, u = f * 2 - 1;
    const rad = Re + (R - Re) * (1 - u * u) + 0.012;
    P.add('iron', xf(hoop(rad, 0.055, 0.03, 16), { y }));
  }
  if (lid) {
    // head: a disc sunk inside the stave rim, with board joints scored across it
    const lidY = H - 0.05, rin = Re - 0.04;
    P.add('wood', xf(cylinder(rin, rin, 0.04, 14, { flat: true }), { y: lidY }), { tint: 0.95 });
    for (const x of [-rin / 3, rin / 3]) P.add('wood', xf(box(0.018, 0.012, 2 * Math.sqrt(rin * rin - x * x) - 0.01), { x, y: lidY + 0.017 }), { ao: 0.55 });
  }
}

export function barrel(v) {
  const r = propRng('barrel', v);
  const P = makeParts();
  if (v === 2) {
    // tipped on its side, resting on two chocks; shorter so it fits the 0.8 footprint
    const B = makeParts();
    barrelBody(B, r, { R: 0.3, Re: 0.255, H: 0.74, staves: 12, lid: true });
    B.transform({ y: -0.37 });
    B.transform({ rz: PI / 2, ry: 0.12 });
    B.transform({ y: 0.3 });
    B.ground();
    P.addParts(B);
    for (const x of [-0.22, 0.22]) {
      for (const s of [-1, 1]) P.add('wood', xf(chamferBox(0.1, 0.07, 0.1, 0.015), { x, y: 0.035, z: s * 0.24, ry: 0.4 * s }), { tint: 0.85 });
    }
    // spill of grain/water stain as a low lump at the mouth
    return P.finish({ height: 0.6 });
  }
  barrelBody(P, r, { lid: v === 0, brokenTop: v === 1, hoops: v === 1 ? 2 : 4 });
  if (v === 0) {
    P.add('iron', xf(ring(0.04, 0.01, 8, 3), { y: 0.97, rx: PI / 2 }));
  }
  if (v === 1) {
    // dark liquid surface inside the open barrel
    P.add('wood', xf(cylinder(0.28, 0.28, 0.02, 12), { y: 0.82 }), { ao: 0.6, tint: 0.7 });
  }
  return P.finish({ height: 1.0 });
}

// ------------------------------------------------------------------------------------------------
function crateBox(P, r, S, Hh, { lidOff = false, y0 = 0, x0 = 0, z0 = 0, ry = 0, brackets = true } = {}) {
  const C = makeParts();
  const t = 0.04, bat = 0.07;
  C.add('wood', xf(box(S - 0.06, Hh - 0.06, S - 0.06), { y: Hh / 2 }), { ao: 0.55 });
  const nb = Math.max(3, Math.round((Hh - 0.02) / 0.15));
  const bh = (Hh - 0.02) / nb;
  // four walls of horizontal boards
  for (let face = 0; face < 4; face++) {
    const F = makeParts();
    for (let i = 0; i < nb; i++) F.add('wood', xf(axes(plank(S - 0.02, bh - 0.012, t, r, { lowpoly: true }), FRONT), { y: 0.01 + bh * (i + 0.5), z: S / 2 - t / 2 }), { tint: tintW(r) });
    // frame battens and a diagonal brace on the face
    for (const sx of [-1, 1]) F.add('wood', xf(axes(plank(Hh - 0.03, bat, 0.035, r, { endJag: 0 }), UPRIGHT), { x: sx * (S / 2 - bat / 2 - 0.005), y: Hh / 2, z: S / 2 + 0.0175 }), { tint: tintW(r) * 1.04 });
    for (const y of [bat / 2 + 0.005, Hh - bat / 2 - 0.005]) F.add('wood', xf(axes(plank(S - bat * 2 - 0.02, bat, 0.035, r), FRONT), { y, z: S / 2 + 0.0175 }), { tint: tintW(r) * 1.04 });
    const dl = Math.hypot(S - bat * 2.4, Hh - bat * 2.4) - bat * 0.9;
    F.add('wood', xf(axes(plank(dl, bat * 0.9, 0.03, r), FRONT), { y: Hh / 2, z: S / 2 + 0.015, rz: (face % 2 ? 1 : -1) * Math.atan2(Hh - bat * 2.4, S - bat * 2.4) }), { tint: tintW(r) });
    F.transform({ ry: face * PI / 2 });
    C.addParts(F);
  }
  // lid
  const Lp = makeParts();
  const nl = 4, lw = (S - 0.02) / nl;
  for (let i = 0; i < nl; i++) Lp.add('wood', xf(axes(plank(S - 0.02, lw - 0.012, t, r, { lowpoly: true }), TOPZ), { x: -S / 2 + 0.01 + lw * (i + 0.5), y: Hh - t / 2 + 0.035 }), { tint: tintW(r) });
  for (const sz of [-1, 1]) Lp.add('wood', xf(plank(S - 0.04, bat, 0.03, r), { y: Hh + 0.05, z: sz * (S / 2 - bat / 2 - 0.02) }), { tint: tintW(r) * 1.05 });
  if (lidOff) { Lp.transform({ y: -Hh, x: S / 2 }); Lp.transform({ rz: 0.22, ry: 0.06 }); Lp.transform({ y: Hh + 0.0, x: -S / 2 + 0.02 }); }
  C.addParts(Lp);
  if (brackets) for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0.06, Hh - 0.06]) {
    const o = S / 2 + 0.045;
    C.add('iron', xf(chamferBox(0.13, 0.11, 0.02, 0.008), { x: sx * (S / 2 - 0.05), y, z: sz * o }));
    C.add('iron', xf(chamferBox(0.02, 0.11, 0.13, 0.008), { x: sx * o, y, z: sz * (S / 2 - 0.05) }));
    C.add('iron', xf(rivet(0.015), { x: sx * (S / 2 - 0.07), y, z: sz * (o + 0.01), rx: sz * PI / 2 }));
    C.add('iron', xf(rivet(0.015), { x: sx * (o + 0.01), y, z: sz * (S / 2 - 0.07), rz: -sx * PI / 2 }));
  }
  C.transform({ ry, x: x0, y: y0, z: z0 });
  P.addParts(C);
}

export function crate(v) {
  const r = propRng('crate', v);
  const P = makeParts();
  if (v === 0) crateBox(P, r, 0.74, 0.68);
  else if (v === 1) {
    crateBox(P, r, 0.8, 0.36, { brackets: false });
    crateBox(P, r.fork('top'), 0.46, 0.26, { y0: 0.425, ry: 0.35, x0: 0.04, z0: -0.04, brackets: false });
  } else {
    crateBox(P, r, 0.74, 0.54, { lidOff: true, brackets: false });
    // straw stuffing poking out of the open top
    // straw packing: a tangle of stalks bulging out of the open top
    const st = [];
    for (let i = 0; i < lod(70, 40, 18); i++) {
      const a = r.range(0, 2 * PI), d = Math.sqrt(r.next()) * 0.27, b = r.range(0, 2 * PI), l = r.range(0.08, 0.18);
      const cx = Math.cos(a) * d, cz = Math.sin(a) * d, cy = 0.53 + r.range(0, 0.06) * (1 - d / 0.3);
      st.push(sdCapsule([cx - Math.cos(b) * l / 2, cy, cz - Math.sin(b) * l / 2], [cx + Math.cos(b) * l / 2, cy + r.range(-0.02, 0.05), cz + Math.sin(b) * l / 2], 0.009));
    }
    st.push(sdEllipsoid([0, 0.52, 0], [0.3, 0.05, 0.3]));
    P.add('wood', mesh(sdUnion(0.012, st), () => lod(0.016, 0.028, 0.045)), { tint: 1.14 });
  }
  return P.finish({ height: 0.8 });
}

// ------------------------------------------------------------------------------------------------
export function table(v) {
  const r = propRng('table', v);
  const P = makeParts();
  const L = 1.9, D = 0.92, top = 0.48, tk = 0.07;
  const nb = 4, bw = D / nb;
  for (let i = 0; i < nb; i++) {
    P.add('wood', xf(plank(L, bw - 0.014, tk, r, { warp: 0.006 }), { y: top + tk / 2 - 0.004, z: -D / 2 + bw * (i + 0.5) }), { tint: tintW(r) });
  }
  if (v === 2) {
    // trestle: two splayed X-frames and a long stretcher
    for (const sx of [-1, 1]) {
      for (const s of [-1, 1]) {
        P.add('wood', xf(rod([sx * 0.72, 0.06, s * 0.36], [sx * 0.72, top - 0.04, -s * 0.3], 0.05, 4, { flat: true }), {}), { tint: tintW(r) });
      }
      P.add('wood', xf(axes(plank(0.84, 0.09, 0.08, r), TOPZ), { x: sx * 0.72, y: top - 0.05 }), { tint: 0.9 });
      P.add('wood', xf(axes(plank(0.86, 0.1, 0.07, r), TOPZ), { x: sx * 0.72, y: 0.04 }), { tint: 0.85 });
    }
    P.add('wood', xf(plank(1.5, 0.1, 0.08, r), { y: 0.26, rx: PI / 4 }), { tint: 0.9 });
  } else {
    // stout square legs with chamfers, apron and low stretchers
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      P.add('wood', xf(chamferBox(0.11, top - 0.005, 0.11, 0.025), { x: sx * (L / 2 - 0.12), y: (top - 0.005) / 2, z: sz * (D / 2 - 0.1) }), { tint: tintW(r) });
    }
    for (const sz of [-1, 1]) P.add('wood', xf(axes(plank(L - 0.3, 0.1, 0.05, r), FRONT), { y: top - 0.05, z: sz * (D / 2 - 0.1) }), { tint: 0.85 });
    for (const sx of [-1, 1]) P.add('wood', xf(axes(plank(D - 0.3, 0.1, 0.05, r), SIDE), { x: sx * (L / 2 - 0.12), y: top - 0.05 }), { tint: 0.85 });
    P.add('wood', xf(plank(L - 0.3, 0.07, 0.07, r), { y: 0.12 }), { tint: 0.85 });
    for (const sx of [-1, 1]) P.add('wood', xf(axes(plank(D - 0.24, 0.07, 0.07, r), SIDE), { x: sx * (L / 2 - 0.12), y: 0.12 }), { tint: 0.85 });
  }
  if (v >= 1) {
    const y = top + tk - 0.004;
    // clutter: tankards, plate, open book, candle stub, bread
    P.add('wood', xf(tankard(r), { x: -0.55, y, z: 0.12 }));
    P.add('wood', xf(tankard(r), { x: -0.38, y, z: -0.18, ry: 2 }));
    P.add('iron', xf(lathe([[0.14, 0], [0.15, 0.015], [0.12, 0.02], [0.0, 0.015]], 12), { x: 0.1, y, z: 0.05 }));
    // a loaf: domed, slashed across the top
    let loaf = sdEllipsoid([0.1, y + 0.05, 0.05], [0.09, 0.045, 0.06]);
    for (let i = -1; i <= 1; i++) loaf = sdSubtract(loaf, sdCapsule([0.1 + i * 0.04 - 0.02, y + 0.1, 0.0], [0.1 + i * 0.04 + 0.02, y + 0.1, 0.1], 0.008), 0.006);
    P.add('wood', mesh(loaf, cellTiny), { tint: 1.12 });
    const bk = makeParts();
    for (const s of [-1, 1]) bk.add('cloth', xf(chamferBox(0.17, 0.035, 0.24, 0.01), { x: s * 0.085, rz: -s * 0.08 }), { tint: 0.9 });
    for (const s of [-1, 1]) bk.add('bone', xf(box(0.15, 0.03, 0.22), { x: s * 0.08, y: 0.03, rz: -s * 0.08 }), { tint: 1.08 });
    bk.transform({ ry: 0.3, x: 0.55, y: y + 0.02, z: -0.08 });
    P.addParts(bk);
    if (v === 2) {
      P.add('gold', xf(goblet(0.05, 0.15), { x: -0.1, y, z: -0.25 }));
      P.add('cloth', xf(rod([0.4, y + 0.04, 0.25], [0.8, y + 0.04, 0.2], 0.04, 6), {}), { tint: 1.1 });
    }
  }
  return P.finish({ height: 0.7 });
}

function tankard(r) {
  const parts = [lathe([[0.065, 0], [0.07, 0.02], [0.068, 0.14], [0.055, 0.15], [0.05, 0.03]], 8)];
  parts.push(xf(ring(0.04, 0.012, 7, 3, PI), { x: 0.07, y: 0.075, rz: -PI / 2 }));
  return merge(parts);
}

// ------------------------------------------------------------------------------------------------
export function stool(v) {
  const r = propRng('stool', v);
  const P = makeParts();
  const h = 0.42;
  if (v === 0) {
    P.add('wood', xf(lathe([[0.0, 0], [0.19, 0], [0.205, 0.02], [0.2, 0.055], [0.18, 0.065], [0, 0.065]], 12, { flat: true }), { y: h - 0.065 }), { tint: tintW(r) });
    // a split across the seat and a few nail heads
    P.add('wood', xf(box(0.3, 0.012, 0.014), { y: h + 0.002, z: 0.03, ry: 0.15 }), { ao: 0.55 });
    for (let i = 0; i < 3; i++) { const a = i * 2 * PI / 3 + 0.3; P.add('iron', xf(rivet(0.014), { x: Math.cos(a) * 0.1, y: h, z: Math.sin(a) * 0.1 })); }
    for (let i = 0; i < 3; i++) {
      const a = i * 2 * PI / 3 + 0.3;
      P.add('wood', rod([Math.cos(a) * 0.18, 0.015, Math.sin(a) * 0.18], [Math.cos(a) * 0.1, h - 0.06, Math.sin(a) * 0.1], 0.03, 6, { rB: 0.035, flat: true }), { tint: tintW(r) });
    }
    P.add('wood', xf(ring(0.135, 0.018, 9, 3), { y: 0.14, rx: PI / 2 }), { tint: 0.9 });
  } else {
    for (let i = 0; i < 2; i++) P.add('wood', xf(plank(0.4, 0.195, 0.06, r, { endJag: 0.006 }), { y: h - 0.03, z: -0.1 + i * 0.2 }), { tint: tintW(r) });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add('iron', xf(rivet(0.014), { x: sx * 0.14, y: h, z: sz * 0.14 }));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      P.add('wood', rod([sx * 0.185, 0.015, sz * 0.185], [sx * 0.14, h - 0.06, sz * 0.14], 0.032, 4, { flat: true, rB: 0.036 }), { tint: tintW(r) });
    }
    for (const sz of [-1, 1]) P.add('wood', xf(chamferBox(0.32, 0.04, 0.04, 0.01), { y: 0.15, z: sz * 0.165 }), { tint: 0.9 });
  }
  return P.finish({ height: 0.45 });
}

// ------------------------------------------------------------------------------------------------
export function bookshelf(v) {
  const r = propRng('bookshelf', v);
  const P = makeParts();
  const W = 1.56, D = 0.46, H = 1.66, t = 0.07;
  const z0 = 0;
  // sides, top with cornice, plinth, back boards
  for (const sx of [-1, 1]) P.add('wood', xf(chamferBox(t, H - 0.08, D - 0.02, 0.015), { x: sx * (W / 2 - t / 2 - 0.02), y: (H - 0.08) / 2, z: z0 }), { tint: tintW(r) });
  P.add('wood', xf(chamferBox(W, 0.07, D, 0.02), { y: H - 0.035 }), { tint: 1.0 });
  P.add('wood', xf(chamferBox(W - 0.08, 0.04, D - 0.04, 0.012), { y: H - 0.09 }), { tint: 0.92 });
  P.add('wood', xf(chamferBox(W - 0.04, 0.1, D - 0.02, 0.02), { y: 0.05 }), { tint: 0.85 });
  const nbk = 7, bkW = (W - 2 * t - 0.04) / nbk;
  for (let i = 0; i < nbk; i++) P.add('wood', xf(axes(plank(H - 0.12, bkW - 0.008, 0.035, r), UPRIGHT), { x: -W / 2 + t + 0.02 + bkW * (i + 0.5), y: (H - 0.12) / 2 + 0.06, z: -D / 2 + 0.03 }), { tint: tintW(r) * 0.85, ao: 0.8 });
  P.add('wood', xf(box(W - 2 * t - 0.03, H - 0.14, 0.02), { y: H / 2, z: -D / 2 + 0.01 }), { ao: 0.5 });
  const shelves = [0.1, 0.48, 0.87, 1.26];
  for (const y of shelves.slice(1)) P.add('wood', xf(plank(W - 2 * t - 0.04, D - 0.05, 0.05, r), { y, z: 0.005 }), { tint: tintW(r) });
  // books
  const inner = W - 2 * t - 0.06;
  shelves.forEach((sy, si) => {
    const base = sy + (si === 0 ? 0.0 : 0.025);
    const maxH = (shelves[si + 1] ?? H - 0.11) - base - 0.03;
    let x = -inner / 2;
    const empty = v === 1 ? r.range(0.25, 0.6) : r.range(0.0, 0.12);
    while (x < inner / 2 - 0.05) {
      if (r.chance(0.12)) { x += r.range(0.04, 0.12); continue; }
      if (v === 1 && x > inner / 2 - inner * empty) {
        // a lying stack and a jar fill the gap
        let y = base;
        for (let k = 0; k < r.int(2, 4); k++) {
          const th = r.range(0.04, 0.06);
          P.add('cloth', xf(chamferBox(r.range(0.22, 0.28), th, r.range(0.22, 0.3), 0.008), { x: x + 0.15, y: y + th / 2, z: 0.02, ry: r.range(-0.2, 0.2) }), { tint: r.range(0.7, 1.12) });
          y += th;
        }
        if (si === 2) P.add('bone', xf(mesh(skullShapeImport(0.075), () => 0.075 * lod(0.14, 0.26, 0.42)), { x: inner / 2 - 0.12, y: base, z: 0.04, ry: -0.4 }), { tint: 1.05 });
        break;
      }
      const bw = r.range(0.035, 0.07), bh = Math.min(maxH, r.range(0.2, 0.32)), bd = r.range(0.25, 0.32);
      const lean = r.chance(0.1) ? r.range(0.15, 0.35) : 0;
      const g = box(bw, bh, bd);
      const tint = r.range(0.62, 1.12);
      if (lean) { xf(g, { x: bw / 2, y: bh / 2 }); xf(g, { rz: -lean }); xf(g, { x: x, y: base, z: 0.04 }); x += bh * Math.sin(lean) + bw; }
      else { xf(g, { x: x + bw / 2, y: base + bh / 2, z: 0.04 + r.range(-0.02, 0.02) }); x += bw + 0.004; }
      P.add('cloth', g, { tint });
    }
  });

  return P.finish({ height: 1.7 });
}

// ------------------------------------------------------------------------------------------------
export function bed(v) {
  const r = propRng('bed', v);
  const P = makeParts();
  const W = 0.94, L = 1.86, rail = 0.24;
  // posts: tall at the head (back, -Z), short at the foot
  for (const sx of [-1, 1]) {
    P.add('wood', xf(chamferBox(0.09, 0.58, 0.09, 0.02), { x: sx * (W / 2 - 0.045), y: 0.29, z: -L / 2 + 0.045 }), { tint: tintW(r) });
    P.add('wood', xf(lathe([[0.05, 0], [0.055, 0.01], [0.03, 0.03], [0, 0.04]], 6, { flat: true }), { x: sx * (W / 2 - 0.045), y: 0.58 - 0.04, z: -L / 2 + 0.045 }), { tint: 1.05 });
    P.add('wood', xf(chamferBox(0.09, 0.36, 0.09, 0.02), { x: sx * (W / 2 - 0.045), y: 0.18, z: L / 2 - 0.045 }), { tint: tintW(r) });
    P.add('wood', xf(axes(plank(L - 0.18, 0.11, 0.05, r), SIDE), { x: sx * (W / 2 - 0.045), y: rail }), { tint: tintW(r) });
  }
  // headboard and footboard boards
  for (let i = 0; i < 3; i++) P.add('wood', xf(axes(plank(W - 0.18, 0.1, 0.045, r), FRONT), { y: 0.25 + i * 0.11, z: -L / 2 + 0.045 }), { tint: tintW(r) });
  for (let i = 0; i < 2; i++) P.add('wood', xf(axes(plank(W - 0.18, 0.09, 0.045, r), FRONT), { y: 0.2 + i * 0.1, z: L / 2 - 0.045 }), { tint: tintW(r) });
  // mattress: a stuffed tick with tufted dimples, sculpted
  const mw = W - 0.12, ml = L - 0.14, mt = 0.12, my = rail + 0.09;
  let tick = sdBox([0, my, 0], [mw / 2, mt / 2, ml / 2], 0.05);
  tick = sdDisplace(tick, (x, y, z) => {
    if (y < my) return 0;
    const tu = Math.cos(x / mw * 3 * 2 * PI) * Math.cos(z / ml * 8 * 2 * PI);
    return 0.004 * Math.min(0, tu - 0.7) * 4 + 0.012 * (1 - (2 * x / mw) ** 2);
  }, 0.03);
  P.add('bone', mesh(tick, () => cellBig() * 1.25, undefined, 0.06), { tint: 0.92 });
  // pillow: plump, pinched at the corners, with a dent where a head lay
  let pil = sdUnion(0.05, sdBox([0, my + mt / 2 + 0.04, -L / 2 + 0.25], [0.3, 0.025, 0.11], 0.025), sdEllipsoid([0, my + mt / 2 + 0.045, -L / 2 + 0.25], [0.28, 0.06, 0.12]));
  pil = sdSubtract(pil, sdEllipsoid([0.03, my + mt / 2 + 0.12, -L / 2 + 0.25], [0.1, 0.045, 0.07]), 0.04);
  P.add('bone', mesh(pil, () => cellFine() * 1.4), { tint: 1.05 });
  // blanket: one thick parametric sheet over the lower two thirds, falling over the sides and foot
  const bl = makeParts();
  const BL = v === 0 ? 1.15 : 0.95;
  const bt = 0.04, top = my + mt / 2 + 0.012 + bt, zb = L / 2 - 0.07 - BL;
  bl.add('cloth', drapeSheet({ w: mw + 0.06, l: BL, top, drop: 0.19, z0: zb, t: bt, folds: v === 0 ? 4 : 6, amp: v === 0 ? 0.016 : 0.026, rng: r, foot: true }), { tint: 0.95 });
  if (v === 0) {
    // turned-down edge at the head end of the blanket
    bl.add('cloth', mesh(sdCapsule([-(mw + 0.06) / 2 + 0.03, top + 0.005, zb + 0.04], [(mw + 0.06) / 2 - 0.03, top + 0.005, zb + 0.04], 0.03), cellFine), { tint: 0.98 });
  } else {
    // rumpled: a bunched roll of blanket across the bed
    bl.add('cloth', mesh(sdDisplace(sdCapsule([-0.3, top + 0.02, zb + 0.08], [0.25, top + 0.035, zb + 0.2], 0.05, 0.04), (x, y, z) => 0.01 * noise3(x * 9, y * 9, z * 9), 0.01), cellFine), { tint: 0.95 });
  }
  P.addParts(bl);
  return P.finish({ height: 0.6 });
}

// non-uniform scale (UV stretch is acceptable on soft cloth lumps)
function squashFree(g, sx, sy, sz) { g.scale(sx, sy, sz); g.computeVertexNormals(); return g; }

// ------------------------------------------------------------------------------------------------
export function weapon_rack(v) {
  const r = propRng('weapon_rack', v);
  const P = makeParts();
  const W = 1.5;
  for (const sx of [-1, 1]) {
    P.add('wood', xf(chamferBox(0.09, 1.2, 0.09, 0.02), { x: sx * (W / 2 - 0.05), y: 0.6, z: -0.08 }), { tint: tintW(r) });
    P.add('wood', xf(axes(plank(0.355, 0.1, 0.08, r), TOPZ), { x: sx * (W / 2 - 0.05), y: 0.04 }), { tint: 0.88 });
    P.add('wood', rod([sx * (W / 2 - 0.05), 0.06, 0.13], [sx * (W / 2 - 0.05), 0.4, -0.05], 0.03, 4, { flat: true }), { tint: 0.9 });
  }
  P.add('wood', xf(plank(W, 0.1, 0.07, r), { y: 1.06, z: -0.08, rx: PI / 2 }), { tint: tintW(r) });
  P.add('wood', xf(plank(W - 0.1, 0.16, 0.06, r), { y: 0.2, z: 0.0 }), { tint: tintW(r) });
  for (let i = 0; i < 5; i++) P.add('wood', rod([-0.6 + i * 0.3, 1.04, -0.04], [-0.6 + i * 0.3, 1.04, 0.09], 0.022, 5), { tint: 1.05 });
  P.add('iron', xf(strap(W - 0.1, 0.05, 0.02, { rivets: 6 }), { y: 1.0, z: -0.03 }));
  const slots = v === 0 ? ['sword', 'spear', 'axe', 'sword', 'halberd'] : ['spear', null, 'sword', null, 'axe'];
  slots.forEach((kind, i) => {
    if (!kind) return;
    const x = -0.6 + i * 0.3;
    const g = weapon(kind, r);
    P.addParts(g, { x, y: 0.23, z: 0.0, rz: r.range(-0.05, 0.05) });
  });
  if (v === 1) {
    // round shield leaning on the front rail
    const S = makeParts();
    S.add('wood', xf(cylinder(0.26, 0.26, 0.04, 14, { flat: true }), { rx: PI / 2 }), { tint: 0.95 });
    S.add('iron', xf(hoop(0.27, 0.05, 0.025, 14), { rx: PI / 2 }));
    S.add('iron', xf(lathe([[0.08, 0], [0.07, 0.03], [0, 0.05]], 8, { flat: true }), { rx: PI / 2, z: 0.02 }));
    S.transform({ rx: -0.2, x: 0.3, y: 0.27, z: 0.13 });
    P.addParts(S);
  }
  P.ground();   // splayed braces can dip a few thousandths below the floor
  return P.finish({ height: 1.3 });
}

/** A weapon standing on its butt at y = 0, upright along +Y; parts collection. */
function weapon(kind, r) {
  const W = makeParts();
  if (kind === 'sword') {
    W.add('iron', xf(lathe([[0.03, 0], [0.032, 0.03], [0, 0.05]], 6, { flat: true }), {}));
    W.add('wood', rod([0, 0.03, 0], [0, 0.18, 0], 0.022, 6), { tint: 0.8 });
    W.add('iron', xf(chamferBox(0.2, 0.035, 0.04, 0.01), { y: 0.2 }));
    W.add('iron', xf(extrude([[-0.035, 0], [0.035, 0], [0.03, 0.6], [0, 0.68], [-0.03, 0.6]], 0.025, { bevel: 0.006 }), { y: 0.21 }));
    W.transform({ rz: PI, y: 0.92 });   // stored point down
  } else if (kind === 'spear') {
    W.add('wood', rod([0, 0, 0], [0, 0.9, 0], 0.022, 6), { tint: tintW(r) });
    W.add('iron', xf(extrude([[-0.035, 0], [0.035, 0], [0, 0.17]], 0.03, { bevel: 0.008 }), { y: 0.88 }));
    W.add('iron', xf(cylinder(0.03, 0.03, 0.05, 6), { y: 0.88 }));
  } else if (kind === 'axe') {
    W.add('wood', rod([0, 0, 0], [0, 0.82, 0], 0.025, 6), { tint: tintW(r) });
    W.add('iron', xf(extrude([[0, -0.06], [0.08, -0.08], [0.17, -0.11], [0.15, 0.0], [0.17, 0.11], [0.08, 0.08], [0, 0.06]], 0.035, { bevel: 0.008 }), { y: 0.72 }));
    W.add('iron', xf(cylinder(0.035, 0.035, 0.12, 6), { y: 0.72 }));
  } else if (kind === 'halberd') {
    W.add('wood', rod([0, 0, 0], [0, 0.88, 0], 0.022, 6), { tint: tintW(r) });
    W.add('iron', xf(extrude([[0, -0.05], [0.13, -0.09], [0.14, 0.05], [0, 0.1], [-0.07, 0.0]], 0.03, { bevel: 0.007 }), { y: 0.76 }));
    W.add('iron', xf(extrude([[-0.025, 0], [0.025, 0], [0, 0.16]], 0.025, { bevel: 0.006 }), { y: 0.87 }));
  }
  return W;
}
