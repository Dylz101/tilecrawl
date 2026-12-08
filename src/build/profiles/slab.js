// `slab` profile (desert tomb): planned ashlar architecture. Smooth sandstone walls whose faces
// lean inward (battered) under a torus-and-cavetto cornice, the carved glyph band of the wall atlas
// at one height, square pilasters, trapezoidal portals, stone slab or bronze-bound doors, bronze
// bar gates, broad steps between stepped plinths, moulded dais edges and pool kerbs, sand drifted
// along the wall feet.
// Slots: wall (glyph ashlar atlas), trim (smooth sandstone), riser, gold (gilding and bronze),
// wood, liquidBed (the tomb recipe paints it as rippled sand: wall drifts and silted pool beds).
import * as THREE from 'three';
import { floorTop, slab, riser, basinBed, secretOutline } from './block.js';
import { chamferBox, box, merge, clean, xf, cylinder, gridSurface, atlasBox } from '../geom.js';
import { faceSlab, railX, slabXY, arc, jit, finish, wallStones, stoneOffset, quoinPost, stoneQ } from './masonry.js';
import { WALL_T, SLAB } from '../../shared/constants.js';
import { LIQ } from '../../shared/dungeon.js';

const PARAMS = { wetWalls: true, busyWalls: (v, h) => v % 3 === 0 && h <= 2.01, doorH: 1.42 };
const CORN = 0.3;        // cornice height
const BATTER = 0.075;    // inner face lean over the wall height
const BACK_BATTER = 0.05;

/**
 * Torus roll and cavetto gorge on the front (z1) face and, when `both`, on the back (z0) face too.
 * Drawn in (z, y) from y0 to y0 + CORN; `dIn` is how far the face below stands back from z1.
 */
function cornice(z0, z1, y0, { both = true, dIn = BATTER, dOut = BACK_BATTER } = {}) {
  const prof = (zf, s, d) => {
    // s = +1 front (toward +z), -1 back; from the bottom up
    // starts just behind the battered face (so no sliver of wall cap shows), a plain fillet, then the gorge
    const pts = [[zf - s * (d + 0.012), y0], [zf - s * (d + 0.012), y0 + 0.085]];
    for (let k = 1; k <= 7; k++) {
      const t = k / 7;
      pts.push([zf - s * (d + 0.012) * Math.cos(t * Math.PI / 2), y0 + 0.085 + 0.15 * Math.sin(t * Math.PI / 2)]);
    }
    pts.push([zf, y0 + CORN]);
    return pts;
  };
  const front = prof(z1, 1, dIn);
  const back = both ? prof(z0, -1, dOut) : [[z0, y0], [z0, y0 + CORN]];
  return [...back.slice().reverse().map(p => p), ...front.slice().reverse()].reverse();
}

function corniceRail(x0, x1, z0, z1, y0, { both = true, dIn = BATTER, dOut = BACK_BATTER } = {}) {
  // stepped cornice: three crisp bevelled courses, each oversailing the one below. (A curved cavetto
  // stretched the parallax texture into a dark glassy band along every wall.)
  const fz = t => z1 - dIn * (1 - t), bz = t => (both ? z0 + dOut * (1 - t) : z0);
  const steps = [[0, 0.08, 0.35], [0.08, 0.18, 0.75], [0.18, CORN, 1.18]];
  return merge(steps.map(([ya, yb, t]) => chamferBox(x0, x1, y0 + ya - (ya ? 0.002 : 0), y0 + yb, Math.min(bz(t), bz(t) - (t > 1 ? 0.012 : 0)), fz(t), 0.009)));
}

/**
 * The cornice as a run of long cut blocks: one continuous moulding, crisp, with fine joints and a
 * barely perceptible settle between blocks (stonework); a single rail when stonework is off.
 */
function corniceBlocks(ctx, x0, x1, z0, z1, y0, opts, variant) {
  if (!stoneQ(ctx).caps) return [corniceRail(x0, x1, z0, z1, y0, opts)];
  const out = [];
  let a = x0, k = 0;
  while (a < x1 - 0.05) {
    const r = q => jit(variant * 29 + k * 5 + 11, q);
    let b = Math.min(x1, a + 0.6 + 0.5 * r(1));
    if (x1 - b < 0.35) b = x1;
    const g0 = a === x0 ? 0 : 0.004, g1 = b === x1 ? 0 : 0.004;
    const dy = (r(2) - 0.5) * 0.008;
    out.push(corniceRail(a + g0, b - g1, z0, z1, y0 + dy, opts));
    a = b; k++;
  }
  return out;
}

/** Moulded plinth along the inner foot of a wall: a square base with a torus roll, battered back to the face. */
function plinth(x0, x1, zf) {
  const pts = [[zf - 0.04, -0.06], [zf + 0.045, -0.06], [zf + 0.045, 0.06], ...arc(zf + 0.02, 0.085, 0.025, 0.025, -Math.PI / 2, Math.PI / 2, 5).slice(1), [zf - 0.002, 0.13], [zf - 0.04, 0.13]];
  return railX(pts, x0, x1, 0, { alongProfile: true });
}

/**
 * Low sand fillet in the angle between wall and floor. The same profile at both ends, so a wall run
 * reads as one continuous drift; gentle swells only mid-piece; a long concave tail that slides under
 * the floor stones so the edge dies into the floor instead of ending on a line.
 */
function sandDrift(variant, s0 = -1, s1 = 1, n = 14) {
  const p1 = jit(variant, 1) * 6.28, p2 = jit(variant, 2) * 6.28;
  const mid = x => (1 - x * x) * (1 - x * x);
  // banks over the moulded plinth (0.13 high) so the sand visibly drifts against the wall
  const hAt = x => 0.2 + mid(x) * (0.03 * Math.sin(x * 3.1 + p1) + 0.015 * Math.sin(x * 6.7 + p2));
  const dAt = x => 0.46 + mid(x) * 0.07 * Math.sin(x * 4.3 + p2);
  const nv = 6, z0 = WALL_T - 0.05;
  const prof = (x, t) => {
    const h = hAt(x), d = dAt(x);
    return [z0 + (d + 0.05) * t, -0.045 + (h + 0.045) * Math.pow(1 - t, 2.2)];
  };
  const parts = [gridSurface(n, nv, (i, j) => {
    const x = s0 + (s1 - s0) * i / n, t = j / nv;
    const [z, y] = prof(x, t);
    return [x, y, z, (z + y) * 0.9, x * 0.9];   // wind ripples run along the wall
  }, true)];
  // close the ends so a drift that stops at a doorway shows a cut bank, not a hollow
  for (const [x, flip] of [[s0, false], [s1, true]]) {
    const pts = [];
    for (let j = 0; j <= nv; j++) pts.push(prof(x, j / nv));
    const pos = [], uv = [];
    for (let j = 0; j < nv; j++) {
      const a0 = pts[j], a1 = pts[j + 1];
      const tri = flip ? [[z0, -0.03], a0, a1] : [[z0, -0.03], a1, a0];
      for (const [z, y] of tri) { pos.push(x, y, z); uv.push(z * 0.5, y * 0.5); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    parts.push(g);
  }
  return merge(parts);
}

function batteredWall(ctx, { s0 = -1, s1 = 1, H, vIn, vOut, zFront = WALL_T, zBack = 0, both = false, backK = 0.35 }) {
  const Hc = H - CORN;
  const lean = y => Math.max(0, Math.min(1, y / Hc));
  const zIn = y => zFront - BATTER * lean(y);
  // faceSlab puts outer peaks at zOut - 0.02
  const zOut = both ? (y => zBack + 0.02 + BATTER * lean(y)) : (y => zBack + BACK_BATTER * lean(y));
  const Q = stoneQ(ctx), surf = ctx.surface('wall');
  // crisp ashlar: blocks only a hair proud or back, enough to catch a raking light
  const offIn = Q.offsets && surf ? stoneOffset(wallStones(surf, vIn), vIn, 0.01, 0.015) : null;
  const offOut = Q.offsets && surf ? stoneOffset(wallStones(surf, vOut), vOut, 0.008, 0.015) : null;
  const wall = faceSlab(ctx, { s0, s1, H: Hc + 0.01, vIn, vOut, zIn, zOut, segU: ctx.detail.wallU, segV: ctx.detail.wallV, backK, offIn, offOut });
  const trim = corniceBlocks(ctx, s0, s1, both ? zBack : zBack - 0.02, zFront, Hc, { both: true, dIn: BATTER, dOut: both ? BATTER : BACK_BATTER }, vIn);
  if (Q.caps) trim.push(plinth(s0, s1, zFront));
  return { wall: [wall], trim };
}

export function wall(ctx, { variant, outer, height, wet = false, busy = false }) {
  const r = batteredWall(ctx, { H: height, vIn: variant, vOut: outer });
  if (stoneQ(ctx).caps && height <= 2.01 && variant % 3 === 0 && !busy) {
    // engaged pilaster at mid-wall on a third of the walls, battered like the wall, with a capital
    const Hc = height - CORN, pw = 0.15, zf = WALL_T + 0.06;
    r.trim.push(slabXY([[-pw, 0.12], [pw, 0.12], [pw - 0.01, Hc - 0.06], [-pw + 0.01, Hc - 0.06]], WALL_T - 0.08, zf - 0.03, 0.008));
    r.trim.push(chamferBox(-pw - 0.02, pw + 0.02, Hc - 0.07, Hc + 0.004, WALL_T - 0.08, zf, 0.012));
    r.trim.push(chamferBox(-pw - 0.03, pw + 0.03, -0.06, 0.15, WALL_T - 0.05, zf + 0.02, 0.012));
  }
  if (!wet && height <= 2.01) r.liquidBed = [sandDrift(variant, -1, 1, Math.max(8, ctx.detail.wallU))];
  return finish(r);
}

/** Square pilaster: plinth, plain shaft, necking and a flared capital under a square abacus. */
export function post(ctx, { w, d, top, variant = 0 }) {
  const hw = w / 2, hd = d / 2, fl = top - 2.04;
  // the shaft carries the wall atlas, so the glyph band runs on around every pilaster
  const s = ctx.surface('wall');
  const Q = stoneQ(ctx);
  let shaft = s ? atlasBox(s, variant, -hw, hw, -SLAB - 0.005, top - CORN + 0.01, -hd, hd) : box(-hw, hw, -SLAB - 0.005, top - CORN + 0.01, -hd, hd);
  if (s && Q.quoins) {
    // crisp ashlar quoins: courses at the painted course heights, joints alternating, arrises sharp
    shaft = merge(quoinPost(ctx, { w, d, top: top - CORN + 0.01, variant, surface: s, st: wallStones(s, variant), rough: 0.12, proud: 0.004, split: Q.split }));
  }
  const trim = [
    chamferBox(-hw - 0.03, hw + 0.03, -SLAB - 0.006, fl + 0.16, -hd - 0.03, hd + 0.03, 0.02),
    chamferBox(-hw - 0.012, hw + 0.012, top - CORN - 0.005, top - CORN + 0.06, -hd - 0.012, hd + 0.012, 0.02),
    chamferBox(-hw - 0.004, hw + 0.004, top - CORN + 0.05, top - 0.12, -hd - 0.004, hd + 0.004, 0.01),
    chamferBox(-hw - 0.035, hw + 0.035, top - 0.13, top, -hd - 0.035, hd + 0.035, 0.02),
  ];
  return finish({ wall: [shaft], trim });
}

function depthRange(sides) { return sides === 2 ? [-WALL_T, WALL_T] : [0, WALL_T]; }

export function doorFrame(ctx, { type, sides, locked }) {
  const P = ctx.params, H = 2, Hc = H - CORN;
  const half = P.opening / 2 + 0.02;
  const [za, zb] = depthRange(sides);
  const both = sides === 2;
  const out = { trim: [], gold: [], wall: [] };
  out.trim.push(chamferBox(-half + 0.01, half - 0.01, -0.12, 0.03, za + 0.02, zb - 0.02, 0.015));
  if (type === 'secret') return finish(out);
  const fa = both ? za + 0.02 : 0.0, fb = zb - 0.02;
  out.trim.push(corniceRail(-half, half, both ? za : -0.02, zb, Hc, { both: true, dIn: 0.04, dOut: 0.04 }));
  const lt = type === 'arch' ? 1.5 : P.doorH;
  // lintel: a smooth block proud of the wall faces, a gilded sun disc with outspread wings on each face
  out.trim.push(chamferBox(-half, half, lt, Hc + 0.005, fa - 0.02, fb + 0.02, 0.02));
  const faces = both ? [-1, 1] : [1];
  const cy = (lt + Hc) / 2;
  for (const s of faces) {
    const z = s > 0 ? fb + 0.02 : fa - 0.02;
    const disc = new THREE.CylinderGeometry(0.055, 0.055, 0.02, 14);
    disc.rotateX(Math.PI / 2); disc.translate(0, cy, z + s * 0.008);
    out.gold.push(clean(disc));
    for (const sx of [-1, 1]) {
      const wing = slabXY([[sx * 0.07, cy + 0.03], [sx * 0.3, cy + 0.045], [sx * 0.33, cy + 0.015], [sx * 0.07, cy - 0.03]], 0, 0.01);
      wing.translate(0, 0, z + (s > 0 ? 0 : -0.01));
      out.gold.push(wing);
    }
  }
  if (type === 'arch') {
    // trapezoidal portal: jambs lean in toward the lintel
    for (const sx of [-1, 1]) {
      const pts = sx > 0 ? [[half, -0.0], [half, lt + 0.005], [0.33, lt + 0.005], [0.445, 0.0]] : [[-half, 0.0], [-0.445, 0.0], [-0.33, lt + 0.005], [-half, lt + 0.005]];
      out.trim.push(slabXY(pts, fa - 0.01, fb + 0.01, 0.01));
    }
  } else {
    // a plain architrave reveal inside the posts
    for (const sx of [-1, 1]) out.trim.push(chamferBox(sx > 0 ? 0.445 : -half, sx > 0 ? half : -0.445, 0.0, lt + 0.005, fa - 0.008, fb + 0.008, 0.01));
    if (type === 'gate') {
      const w = P.opening - 0.08, n = 7;
      for (let k = 0; k < n; k++) {
        const x = -w / 2 + w * (k + 0.5) / n;
        out.gold.push(cylinder(0.022, 0.03, lt + 0.04, 7, x, 0));
        const tip = new THREE.ConeGeometry(0.032, 0.09, 6); tip.translate(x, lt - 0.12, 0);
        out.gold.push(clean(tip));
      }
      for (const y of [0.12, 0.62, lt - 0.18]) out.gold.push(box(-w / 2 - 0.02, w / 2 + 0.02, y - 0.03, y + 0.03, -0.035, 0.035));
    }
    if (type === 'door' && locked) {
      out.gold.push(box(-half - 0.02, half + 0.02, 0.64, 0.72, 0.1, 0.16));
      for (const sx of [-1, 1]) out.gold.push(box(sx * 0.4 - 0.04, sx * 0.4 + 0.04, 0.58, 0.78, 0.05, 0.18));
    }
  }
  return finish(out);
}

/** Door leaf: a stone slab with a gilded inlay line (variant 0) or bronze-bound cedar (variant 1). */
export function doorLeaf(ctx, { variant = 0 }) {
  const P = ctx.params;
  const w = P.opening - 0.02, hgt = P.doorH - 0.06, y0 = 0.035;
  const out = { trim: [], gold: [], wood: [] };
  if (variant === 0) {
    const t = 0.11;
    out.trim.push(chamferBox(0.005, w, y0, y0 + hgt, -t / 2, t / 2, 0.02));
    const ins = 0.09, lw = 0.018;
    for (const s of [-1, 1]) {
      const z = s * (t / 2 + 0.002);
      const z0 = Math.min(z, z + s * 0.006), z1 = Math.max(z, z + s * 0.006);
      out.gold.push(box(ins, w - ins, y0 + ins, y0 + ins + lw, z0, z1));
      out.gold.push(box(ins, w - ins, y0 + hgt - ins - lw, y0 + hgt - ins, z0, z1));
      out.gold.push(box(ins, ins + lw, y0 + ins, y0 + hgt - ins, z0, z1));
      out.gold.push(box(w - ins - lw, w - ins, y0 + ins, y0 + hgt - ins, z0, z1));
      const disc = new THREE.CylinderGeometry(0.06, 0.06, 0.012, 12);
      disc.rotateX(Math.PI / 2); disc.translate(w / 2, y0 + hgt * 0.62, z + s * 0.004);
      out.gold.push(clean(disc));
    }
  } else {
    const t = 0.085, n = 4, pw = w / n;
    for (let k = 0; k < n; k++) out.wood.push(chamferBox(k * pw + 0.005, (k + 1) * pw - 0.005, y0, y0 + hgt - 0.015 * jit(7, k), -t / 2, t / 2, 0.012, [k * 0.37, 0, 0]));
    for (const y of [y0 + 0.16, y0 + hgt * 0.5, y0 + hgt - 0.18]) {
      out.gold.push(box(0, w, y - 0.04, y + 0.04, -t / 2 - 0.014, t / 2 + 0.014));
      for (let k = 0; k < 5; k++) out.gold.push(cylinder(0.018, 0, 0.012, 6, 0, 0).rotateX(Math.PI / 2).translate(0.08 + k * (w - 0.16) / 4, y, t / 2 + 0.02));
    }
    for (const s of [-1, 1]) {
      const ring = new THREE.TorusGeometry(0.06, 0.014, 5, 10);
      xf(ring, { x: w - 0.15, y: y0 + hgt * 0.4, z: s * (t / 2 + 0.03) });
      out.gold.push(clean(ring));
    }
  }
  return finish(out);
}

export function secretSlab(ctx, { sides, variant }) {
  const P = ctx.params, half = P.opening / 2 + 0.03, both = sides === 2;
  const r = batteredWall(ctx, { s0: -half, s1: half, H: 2, vIn: variant, vOut: (variant + 5) % 8,
    zFront: WALL_T, zBack: both ? -WALL_T : 0, both, backK: both ? 1 : 0.35 });
  return finish(r);
}

/** Broad stone steps between stepped plinths that rise above each tread. */
export function stairs(ctx, { variant = 0 }) {
  const a = 1 - ctx.params.inset, pw = 0.17;
  const out = { trim: [], riser: [] };
  const xi = a - pw;
  for (let k = 0; k < 4; k++) {
    const zHi = a - 0.5 * k, zLo = Math.max(-a, a - 0.5 * (k + 1));
    const top = 0.25 * (k + 1);
    out.riser.push(box(-xi, xi, -SLAB, top - 0.06, zLo, zHi - 0.03));
    out.trim.push(chamferBox(-xi + 0.003, xi - 0.003, top - 0.065, top, zLo, Math.min(a + 0.015, zHi + 0.025), 0.018, [k * 0.41, 0, k * 0.23]));
    for (const sx of [-1, 1]) {
      const x0 = sx > 0 ? xi : -a, x1 = sx > 0 ? a : -xi;
      out.trim.push(chamferBox(x0, x1, -SLAB, top + 0.13, zLo + (k === 3 ? 0 : 0), zHi, 0.02, [k * 0.3, 0, 0]));
      out.trim.push(chamferBox(x0 - 0.012, x1 + 0.012, top + 0.1, top + 0.15, zLo - 0.012 * (k === 3 ? 0 : 1), zHi + 0.012, 0.012));
    }
  }
  return finish(out);
}

/** Processional bridge: a thick slab with moulded fascias and low kerbs. */
export function bridge(ctx, { variant = 0 }) {
  const trim = [chamferBox(-0.64, 0.64, -0.24, 0.06, -1.0, 1.0, 0.03)];
  for (const sx of [-1, 1]) {
    trim.push(chamferBox(sx * 0.66 - 0.04, sx * 0.66 + 0.04, -0.12, -0.04, -1.0, 1.0, 0.025));
    trim.push(chamferBox(sx * 0.58 - 0.06, sx * 0.58 + 0.06, 0.05, 0.15, -0.98, 0.98, 0.025));
  }
  trim.push(chamferBox(-0.5, 0.5, -0.4, -0.22, -0.32, 0.32, 0.04));
  return finish({ trim });
}

/**
 * Lips: a pool kerb with a rounded nosing over the water (shore), or a moulded dais edge: a torus
 * nosing at the top and a small plinth where the riser meets the lower floor (ledge).
 */
export function lip(ctx, { type, drop = 1, dir = 0, corner = false }) {
  const e = (dir & 1) * 0.006;
  if (type === 'shore') {
    const t = 0.07 + e, k = 0.27;
    if (corner) return { trim: chamferBox(1 - k, 1.0, -0.45, t, -0.0, k, 0.025) };
    const pts = [[k, -0.45], [k, t], [0.03, t], ...arc(0.03, t - 0.045, 0.06, 0.045, Math.PI / 2, Math.PI * 1.5, 6).slice(1), [0.0, -0.45]];
    return { trim: railX(pts, -1, 1) };
  }
  const t = 0.075 + e;
  const top = [[0.22, -0.16], [0.22, t], [0.02, t], ...arc(0.02, t - 0.05, 0.07, 0.05, Math.PI / 2, Math.PI * 1.5, 6).slice(1), [0.0, -0.16]];
  const parts = [railX(top, -1, 1)];
  const yb = -drop;
  parts.push(railX([[0.04, yb - 0.05], [0.04, yb + 0.11], [-0.01, yb + 0.11], [-0.035, yb + 0.08], [-0.04, yb - 0.05]], -1, 1));
  return finish({ trim: parts });
}

export const slabProfile = {
  id: 'slab',
  params: PARAMS,
  liquidMaterial: { [LIQ.WATER]: 'still' },
  floorTop, slab, riser, basinBed, secretOutline,
  wall, post, doorFrame, doorLeaf, secretSlab, stairs, bridge, lip,
};
export default slabProfile;
