// `brick` profile (sewer): a brick-built storm sewer under a city. Brick walls on a dressed-stone
// base course under a rounded stone coping, brick pilasters with stone caps, round brick arches,
// iron-banded doors and iron grates, stone kerbs along the channel, iron grating bridges.
// Slots: wall (brick atlas), riser (tileable brick: slab sides, arch infill, voussoirs, stair bodies),
// trim (dressed stone: base course, coping, kerbs, treads, keystones), iron, wood.
import * as THREE from 'three';
import { stoneSlab, floorTop, slab, riser, basinBed, secretOutline } from './block.js';
import { chamferBox, box, merge, clean, atlasBox, xf, cylinder, boxUV, extrudeOutline } from '../geom.js';
import { railX, slabXY, arc, stoneSpots, solidUV, jit, finish, wallStones, stoneOffset, quoinPost, stoneQ, stoneBox } from './masonry.js';
import { WALL_T, SLAB } from '../../shared/constants.js';

const PARAMS = { busyWalls: (v, h) => v % 4 === 1 && h <= 2.01 };   // only pier walls care about wall props
const BASE_H = 0.3;          // stone base course height above the floor
const COPE = 0.2;            // coping height
const RECESS = 0.035;        // brick faces stand back from the stone base and coping

/** Rounded coping across z0..z1 (z0 < z1), sitting on y0, top at y1. */
function coping(x0, x1, z0, z1, y0, y1) {
  const cz = (z0 + z1) / 2, rz = (z1 - z0) / 2, sh = 0.055;
  const pts = [[z0, y0], [z1, y0], [z1, y0 + sh], ...arc(cz, y0 + sh, rz, y1 - y0 - sh, 0, Math.PI, 12).slice(1, -1), [z0, y0 + sh]];
  return railX(pts, x0, x1);
}

/** Brick run with stone base course and coping; zIn / zOut are the brick face planes. */
function brickRun(ctx, { s0 = -1, s1 = 1, H, vIn, vOut, zFront = WALL_T, zBack = -0.02, backK = 0.35, both = false, springer = false, variant = 0 }) {
  const P = ctx.params, Q = stoneQ(ctx), surf = ctx.surface('wall');
  const Hb = H - COPE;
  const zIn = zFront - RECESS;
  // stoneSlab's outer peaks sit at zOut - 0.02
  const zOut = both ? zBack + RECESS + 0.02 : 0.025;
  // bricks set slightly in and out of the face so the bond reads in relief, not only in paint
  const offIn = Q.offsets && surf ? stoneOffset(wallStones(surf, vIn), vIn, 0.02, 0.05) : null;
  const offOut = Q.offsets && surf ? stoneOffset(wallStones(surf, vOut), vOut, 0.01, 0.05) : null;
  const wall = stoneSlab(ctx, { s0, s1, H: Hb + 0.01, vIn, vOut, zIn, zOut, segU: ctx.detail.wallU, segV: ctx.detail.wallV, topAmp: 0, backK, offIn, offOut }).wall;
  const trim = [
    chamferBox(s0, s1, -P.embed, BASE_H, zBack, zFront, 0.03),
    chamferBox(s0, s1, BASE_H - 0.001, BASE_H + 0.035, zBack + 0.012, zFront - 0.012, 0.012),
  ];
  const riser = [];
  if (Q.caps) {
    // coping laid as separate stones: varied length, a little settled, real joints, now and then one gone
    let a = s0, k = 0;
    while (a < s1 - 0.05) {
      const r = q => jit(variant * 41 + k * 7 + 3, q);
      let b = Math.min(s1, a + 0.42 + 0.4 * r(1));
      if (s1 - b < 0.25) b = s1;
      const g0 = a === s0 ? 0.002 : 0.009, g1 = b === s1 ? 0.002 : 0.009;
      if (r(2) < 0.1 && b - a < 0.8 && a > s0 && b < s1) { a = b; k++; continue; }
      const c = coping(a + g0, b - g1, zBack - 0.005, zFront + 0.01 * r(3), Hb, H + (r(4) - 0.5) * 0.06);
      const rz = (r(5) - 0.5) * 0.07, cx = (a + b) / 2;
      c.translate(-cx, -Hb, 0); c.rotateZ(rz); c.rotateY((r(6) - 0.5) * 0.05); c.translate(cx, Hb + 0.004, 0);
      trim.push(c);
      a = b; k++;
    }
  } else trim.push(coping(s0, s1, zBack - 0.005, zFront, Hb, H));
  if (springer && Q.caps) {
    // vault springers: two corbelled brick courses stepping out under the coping, as if the barrel
    // vault of the sewer sprang from here (the vault itself is left off so the rooms stay open)
    riser.push(chamferBox(s0, s1, Hb - 0.13, Hb - 0.065, zIn - 0.02, zFront + 0.02, 0.01));
    riser.push(chamferBox(s0, s1, Hb - 0.068, Hb + 0.004, zIn - 0.02, zFront + 0.05, 0.012));
  }
  return { wall: [wall], trim, riser };
}

export function wall(ctx, { variant, outer, height, wet = false, busy = false }) {
  const r = brickRun(ctx, { H: height, vIn: variant, vOut: outer, springer: true, variant });
  const Q = stoneQ(ctx);
  if (Q.caps && height <= 2.01 && variant % 4 === 1 && !busy && !wet) {
    // buttress pier mid-wall on a quarter of the walls: brick on a stone plinth, stone weathering cap
    const Hb = height - COPE, pw = 0.17, pz = WALL_T + 0.11;
    r.riser.push(boxUV(stoneBox(-pw, pw, BASE_H, Hb - 0.14, WALL_T - 0.06, pz, 0.015)));
    r.trim.push(chamferBox(-pw - 0.025, pw + 0.025, -0.05, BASE_H + 0.02, WALL_T - 0.06, pz + 0.025, 0.02));
    r.trim.push(chamferBox(-pw - 0.02, pw + 0.02, Hb - 0.15, Hb - 0.1, WALL_T - 0.06, pz + 0.03, 0.018));
  }
  return finish(r);
}

/** Brick pilaster on a stone plinth with a stone cap. */
export function post(ctx, { w, d, top, variant = 0 }) {
  const hw = w / 2, hd = d / 2;
  const s = ctx.surface('wall');
  const Q = stoneQ(ctx);
  if (Q.quoins) {
    // dressed limestone quoins, long and short in alternate courses, on the stone base course
    const ys = [];
    for (let y = BASE_H + 0.06; y < top - 0.3; y += 0.34) ys.push(y);
    ys.push(top - 0.17);
    const q = quoinPost(ctx, { w, d, top: top - 0.17, variant, surface: null, st: null, coursesY: ys, rough: 0.6, proud: 0.012, split: Q.split, slot: 'trim', below: -SLAB - 0.005 });
    const o = 0.03;
    const trim = [
      chamferBox(-hw - 0.02, hw + 0.02, -SLAB - 0.006, top - 2.04 + BASE_H + 0.06, -hd - 0.02, hd + 0.02, 0.025),
      chamferBox(-hw - o, hw + o, top - 0.17, top - 0.07, -hd - o, hd + o, 0.03),
      chamferBox(-hw - 0.012, hw + 0.012, top - 0.075, top, -hd - 0.012, hd + 0.012, 0.03),
    ];
    return finish({ trim: [...q, ...trim] });
  }
  const body = s ? atlasBox(s, variant, -hw, hw, -SLAB - 0.005, top - 0.16, -hd, hd) : box(-hw, hw, -SLAB - 0.005, top - 0.16, -hd, hd);
  const o = 0.03;
  const trim = [
    chamferBox(-hw - 0.02, hw + 0.02, -SLAB - 0.006, top - 2.04 + BASE_H + 0.06, -hd - 0.02, hd + 0.02, 0.025),
    chamferBox(-hw - o, hw + o, top - 0.17, top - 0.07, -hd - o, hd + o, 0.03),
    chamferBox(-hw - 0.012, hw + 0.012, top - 0.075, top, -hd - 0.012, hd + 0.012, 0.03),
  ];
  return finish({ wall: [body], trim });
}

function depthRange(sides) { return sides === 2 ? [-WALL_T, WALL_T] : [0, WALL_T]; }

/** Ring of wedge bricks between radii r0 and r1 over angles a0..a1 (proud of both faces). */
function voussoirs(ctx, cx, cy, r0, r1, a0, a1, n, z0, z1, out, keySlot = 'trim') {
  const spots = stoneSpots(ctx.surface('riser'));
  const gap = 0.012;
  for (let k = 0; k < n; k++) {
    const t0 = a0 + (a1 - a0) * k / n, t1 = a0 + (a1 - a0) * (k + 1) / n;
    const g0 = t0 + gap / r1 * (t1 > t0 ? 1 : -1), g1 = t1 - gap / r1 * (t1 > t0 ? 1 : -1);
    const pts = [[cx + Math.cos(g0) * r0, cy + Math.sin(g0) * r0], [cx + Math.cos(g0) * r1, cy + Math.sin(g0) * r1],
      [cx + Math.cos(g1) * r1, cy + Math.sin(g1) * r1], [cx + Math.cos(g1) * r0, cy + Math.sin(g1) * r0]];
    const key = k === (n - 1) / 2;
    const g = slabXY(pts, z0 - (key ? 0.02 : 0), z1 + (key ? 0.02 : 0), 0.006);
    if (key) out[keySlot].push(g);
    else { const sp = spots[(k * 7) % spots.length]; out.riser.push(solidUV(g, sp[0], sp[1], 0.015)); }
  }
}

export function doorFrame(ctx, { type, sides, locked }) {
  const P = ctx.params, H = 2;
  const half = P.opening / 2 + 0.02;
  const [za, zb] = depthRange(sides);
  const Hb = H - COPE;
  const out = { trim: [], iron: [], riser: [], wall: [] };
  // brick face planes of the neighbouring walls
  const fa = sides === 2 ? za + RECESS : 0.03, fb = zb - RECESS;
  out.trim.push(chamferBox(-half + 0.01, half - 0.01, -0.12, 0.035, za + 0.02, zb - 0.02, 0.02));
  if (type === 'secret') return finish(out);
  out.trim.push(coping(-half, half, sides === 2 ? za : -0.025, zb, Hb, H));
  if (type === 'arch') {
    const r = P.opening / 2, ys = P.archSpring, ring = 0.15;
    const pts = [[-half, ys - 0.12], [-r, ys - 0.12], [-r, ys], ...arc(0, ys, r, r, Math.PI, 0, 18).slice(1, -1), [r, ys], [r, ys - 0.12], [half, ys - 0.12], [half, Hb + 0.012], [-half, Hb + 0.012]];
    out.riser.push(slabXY(pts, fa, fb));
    voussoirs(ctx, 0, ys, r, r + ring, Math.PI, 0, 11, fa - 0.022, fb + 0.022, out);
    // stone springers carry the ring
    for (const sx of [-1, 1]) out.trim.push(chamferBox(sx > 0 ? r - 0.03 : -half, sx > 0 ? half : -r + 0.03, ys - 0.12, ys, fa - 0.03, fb + 0.03, 0.015));
  } else {
    // flat head on a stone lintel, a segmental relieving arch of bricks above it
    const dh = P.doorH;
    out.trim.push(chamferBox(-half, half, dh, dh + 0.12, fa - 0.025, fb + 0.025, 0.02));
    out.riser.push(slabXY([[-half, dh + 0.11], [half, dh + 0.11], [half, Hb + 0.012], [-half, Hb + 0.012]], fa, fb));
    const R = 0.75, cy = dh + 0.12 - R + 0.1;
    const a = Math.asin(0.44 / R);
    voussoirs(ctx, 0, cy, R, R + 0.12, Math.PI / 2 + a, Math.PI / 2 - a, 9, fa - 0.015, fb + 0.015, out, 'riser');
    if (type === 'gate') {
      // iron grate: square bars and flat cross straps, riveted, running up into the lintel
      const w = P.opening - 0.04, n = 7, lift = 0.05;
      for (let k = 0; k < n; k++) {
        const x = -w / 2 + w * (k + 0.5) / n;
        out.iron.push(box(x - 0.025, x + 0.025, lift, dh + 0.06, -0.025, 0.025));
      }
      for (const y of [lift + 0.1, lift + 0.55, lift + 1.0, dh - 0.07]) {
        out.iron.push(box(-w / 2 - 0.01, w / 2 + 0.01, y - 0.035, y + 0.035, -0.04, 0.04));
        for (let k = 0; k < n; k++) {
          const x = -w / 2 + w * (k + 0.5) / n;
          for (const sz of [-1, 1]) out.iron.push(xf(new THREE.SphereGeometry(0.018, 5, 3, 0, Math.PI * 2, 0, Math.PI / 2), { x, y, z: sz * 0.04, rx: sz * Math.PI / 2 }));
        }
      }
      // hinge pins on one jamb, hasp on the other
      for (const y of [0.3, 1.1]) out.iron.push(cylinder(0.03, y - 0.08, y + 0.08, 6, -w / 2 - 0.02, 0));
      out.iron.push(box(w / 2 - 0.02, w / 2 + 0.05, 0.62, 0.78, -0.06, 0.06));
    }
    if (type === 'door' && locked) {
      out.iron.push(box(-half - 0.02, half + 0.02, 0.66, 0.74, 0.1, 0.17));
      for (const sx of [-1, 1]) out.iron.push(box(sx * 0.4 - 0.04, sx * 0.4 + 0.04, 0.6, 0.8, 0.05, 0.19));
    }
  }
  return finish(out);
}

/** Plank door with heavy iron bands, rivets, strap hinges and a ring pull; hinge frame. */
export function doorLeaf(ctx, { variant = 0 }) {
  const P = ctx.params;
  const w = P.opening - 0.02, hgt = P.doorH - 0.06, y0 = 0.04, t = 0.09;
  const wood = [], iron = [];
  const n = 5, pw = w / n;
  for (let k = 0; k < n; k++) {
    const j = jit(variant, k);
    wood.push(chamferBox(k * pw + 0.005, (k + 1) * pw - 0.005, y0, y0 + hgt - 0.025 * j, -t / 2, t / 2, 0.012, [k * 0.37, 0, 0]));
  }
  const bands = [y0 + 0.2, y0 + hgt * 0.5, y0 + hgt - 0.22];
  for (const y of bands) {
    iron.push(box(0.0, w, y - 0.05, y + 0.05, -t / 2 - 0.016, t / 2 + 0.016));
    for (let k = 0; k < 6; k++) {
      const x = 0.08 + k * (w - 0.16) / 5;
      for (const sz of [-1, 1]) iron.push(xf(new THREE.SphereGeometry(0.02, 5, 3, 0, Math.PI * 2, 0, Math.PI / 2), { x, y, z: sz * (t / 2 + 0.016), rx: sz * Math.PI / 2 }));
    }
  }
  // strap hinge ends wrap the hinge edge
  for (const y of [bands[0], bands[2]]) iron.push(box(-0.03, 0.03, y - 0.06, y + 0.06, -t / 2 - 0.03, t / 2 + 0.03));
  for (const sz of [-1, 1]) {
    const ring = new THREE.TorusGeometry(0.075, 0.016, 5, 10);
    xf(ring, { x: w - 0.16, y: y0 + hgt * 0.38, z: sz * (t / 2 + 0.035) });
    iron.push(clean(ring));
    iron.push(box(w - 0.2, w - 0.12, y0 + hgt * 0.38 + 0.05, y0 + hgt * 0.38 + 0.11, sz * (t / 2) - 0.012, sz * (t / 2) + 0.012));
  }
  return { wood: merge(wood), iron: merge(iron) };
}

export function secretSlab(ctx, { sides, variant }) {
  const P = ctx.params, half = P.opening / 2 + 0.03;
  const both = sides === 2;
  const r = brickRun(ctx, { s0: -half, s1: half, H: 2, vIn: variant, vOut: (variant + 5) % 8,
    zFront: WALL_T - 0.005, zBack: both ? -WALL_T + 0.005 : 0.0, backK: both ? 1 : 0.35, both });
  return finish(r);
}

/** Worn brick steps with dressed stone treads between brick cheeks with stone copings. */
export function stairs(ctx, { variant = 0 }) {
  const a = 1 - ctx.params.inset, sw = 0.14;
  const out = { riser: [], trim: [] };
  const xi = a - sw;
  for (let k = 0; k < 4; k++) {
    const zHi = a - 0.5 * k, zLo = Math.max(-a, a - 0.5 * (k + 1));
    const top = 0.25 * (k + 1);
    const wear = 0.012 * jit(variant, k);
    out.riser.push(box(-xi, xi, -SLAB, top - 0.07, zLo, zHi - 0.04));
    out.trim.push(chamferBox(-xi + 0.004, xi - 0.004, top - 0.075 - wear, top - wear, zLo, Math.min(a + 0.02, zHi + 0.03), 0.028, [k * 0.41, 0, k * 0.23]));
  }
  for (const sx of [-1, 1]) {
    const x0 = sx > 0 ? xi : -a, x1 = sx > 0 ? a : -xi;
    const cheek = extrudeOutline([[-a, -SLAB], [-a, 0.36], [-a + 0.18, 0.36], [a, 1.06], [a, -SLAB]], null, x0, x1, 0);
    cheek.rotateY(Math.PI / 2);
    out.riser.push(boxUV(clean(cheek)));
    const cop = extrudeOutline([[-a - 0.01, 0.35], [-a + 0.18, 0.35], [a + 0.01, 1.05], [a + 0.01, 1.13], [-a + 0.17, 0.43], [-a - 0.01, 0.43]], null, x0 - 0.02, x1 + 0.02, 0.012);
    cop.rotateY(Math.PI / 2);
    out.trim.push(boxUV(clean(cop)));
  }
  return finish(out);
}

/** Bridge across the channel: an iron grating (variant 0) or planks (variant 1) on iron brackets. */
export function bridge(ctx, { variant = 0 }) {
  const out = { iron: [], wood: [] };
  const top = 0.19, X = 0.6, L = 1.0;
  // side bearers run onto the kerbs at both ends
  for (const sx of [-1, 1]) out.iron.push(box(sx * X - 0.03, sx * X + 0.03, top - 0.14, top, -L - 0.14, L + 0.14));
  if (variant === 0) {
    for (let k = 0; k <= 8; k++) {
      const z = -L + 0.04 + (2 * L - 0.08) * k / 8;
      out.iron.push(box(-X, X, top - 0.1, top - 0.005, z - 0.018, z + 0.018));
    }
    for (let k = 0; k < 9; k++) {
      const x = -X + 0.06 + (2 * X - 0.12) * k / 8;
      out.iron.push(box(x - 0.012, x + 0.012, top - 0.06, top, -L, L));
    }
  } else {
    const n = 8, step = 2 * L / n;
    for (let k = 0; k < n; k++) {
      const j = jit(variant * 13, k);
      const z0 = -L + k * step + 0.012, z1 = z0 + step - 0.024;
      const g = chamferBox(-X - 0.06 - j * 0.04, X + 0.06 + (1 - j) * 0.04, top - 0.07, top + 0.005, z0, z1, 0.012, [0, 0, k * 0.29]);
      xf(g, { rz: (j - 0.5) * 0.025 });
      out.wood.push(g);
    }
    for (const sx of [-1, 1]) for (let k = 0; k < 8; k++) out.iron.push(cylinder(0.016, top, top + 0.012, 6, sx * X, -L + 0.125 + k * 0.25));
  }
  // brackets bolted to the kerb faces hold the bearers
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
    const zf = sz * L;
    out.iron.push(box(sx * X - 0.035, sx * X + 0.035, -0.36, top - 0.12, zf - (sz > 0 ? 0.03 : 0), zf + (sz > 0 ? 0 : 0.03)));
    // diagonal brace from the kerb face up under the bearer
    const br = box(-0.02, 0.02, -0.17, 0.17, -0.02, 0.02);
    xf(br, { x: sx * X, y: -0.1, z: zf - sz * 0.13, rx: sz * 0.75 });
    out.iron.push(boxUV(br));
    for (const y of [-0.3, -0.12]) out.iron.push(cylinder(0.02, 0, 0.02, 6, 0, 0).rotateX(Math.PI / 2).translate(sx * X, y, zf - sz * 0.03));
  }
  return finish(out);
}

/**
 * Lip along a floor edge that faces the channel (shore) or a drop (ledge): a dressed stone kerb
 * whose face runs down past the sludge line so the channel side reads as built stone.
 */
export function lip(ctx, { type, drop = 1, dir = 0, corner = false }) {
  const t = 0.16 + (dir & 1) * 0.007, k = 0.26;
  const yb = type === 'shore' ? -0.46 : -0.25;
  if (corner) return { trim: chamferBox(1 - k, 1.0, yb, t, 0.0, k, 0.03) };
  return { trim: chamferBox(-1, 1, yb, t, -0.01, k, 0.03) };
}

export const brick = {
  id: 'brick',
  params: PARAMS,
  floorTop, slab, riser, basinBed, secretOutline,
  wall, post, doorFrame, doorLeaf, secretSlab, stairs, bridge, lip,
};
export default brick;
