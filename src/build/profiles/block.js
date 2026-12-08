// `block` profile: dressed-stone modular dungeon terrain (classic style, and the fallback for every
// style that has no profile of its own). Every builder returns { [materialSlot]: BufferGeometry } in
// the piece's local frame; see notes/build.md for the frames and the full interface.
import * as THREE from 'three';
import { makeReliefGeometry } from '../../paint/relief.js';
import { chamferBox, box, cylinder, merge, gridSurface, extrudeOutline, clean, xf, boxUV, atlasBox } from '../geom.js';
import { WALL_T, SLAB } from '../../shared/constants.js';
import { wallStones, stoneOffset, capStones, quoinPost, stoneQ, stoneBox, atlasStone, jit } from './masonry.js';

export const BLOCK_PARAMS = {
  inset: 0.035,         // slab and riser sides stand this far inside the tile edge: the dark seam
  topInset: 0.02,       // relief top inset (its skirt overhangs the slab by inset - topInset)
  floorSink: 0.065,     // relief base plane below the walking surface (typical stone sits at y = 0)
  embed: 0.48,          // walls and frames reach this far below their floor (covers basin beds)
  postEps: 0.04,
  opening: 0.92,        // clear width between door posts
  doorH: 1.45,          // door / gate opening height
  archSpring: 1.12,
};

// ---------------------------------------------------------------------------------------------
// floors

/** Relief top of a floor tile, walking surface at y = 0, centred on the tile. */
export function floorTop(ctx, { variant, damage = 0 }) {
  const P = ctx.params;
  const s = ctx.surface('floor');
  if (!s) return { floor: box(-1 + P.topInset, 1 - P.topInset, -0.06, 0, -1 + P.topInset, 1 - P.topInset) };
  const g = makeReliefGeometry(s, variant, { size: 2 - 2 * P.topInset, segments: ctx.detail.floorSeg, rim: true, skirt: 0.09 });
  g.translate(0, -P.floorSink, 0);
  if (stoneQ(ctx).floors) wearFloor(g, variant, damage);
  const out = [clean(g)];
  if (damage === 3 && stoneQ(ctx).floors) {
    // rubble in the broken corner: a few chips of the same stone
    for (let k = 0; k < 4; k++) {
      const r = q => jit(variant * 17 + k, q + 40);
      const x = 0.62 + 0.28 * r(1), z = 0.62 + 0.28 * r(2), e = 0.035 + 0.04 * r(3);
      const yb = -0.075 + 0.01 * r(5);
      out.push(atlasStone(s, variant, { u0: 0.3, u1: 0.45, v0: 0.3, v1: 0.45 }, { x0: x - e, x1: x + e * (0.7 + 0.6 * r(4)), y0: yb, y1: yb + e * 1.1, z0: z - e * 0.8, z1: z + e }, { c: e * 0.35, chip: e * 0.5, corner: k, ry: r(6) * 3, rx: (r(7) - 0.5) * 0.6 }));
    }
  }
  return { floor: merge(out) };
}

/**
 * Wear a floor top in place: edges that are not ruler-straight (the rim wanders inward), a shallow
 * dish worn into the middle, and for damaged flags a lift, a settle or a broken corner. The scribed
 * grid and the tile seams are kept: only the rim moves sideways and heights change smoothly.
 */
function wearFloor(g, variant, damage) {
  const p = g.attributes.position;
  const ph = [0, 1, 2, 3].map(k => jit(variant * 11 + 3, k) * 6.283);
  const amp = 0.012 + 0.018 * jit(variant, 9);
  const tx = (jit(variant, 21) - 0.5) * 0.05, tz = (jit(variant, 22) - 0.5) * 0.05;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ax = Math.abs(x), az = Math.abs(z);
    // rim: pull each edge inward by a slow wave along it (only within 0.2 in of the edge)
    if (ax > 0.78) { const t = (ax - 0.78) / 0.2; x -= Math.sign(x) * amp * Math.min(1, t) * (0.5 + 0.5 * Math.sin(z * 3.3 + ph[x > 0 ? 0 : 1])); }
    if (az > 0.78) { const t = (az - 0.78) / 0.2; z -= Math.sign(z) * amp * Math.min(1, t) * (0.5 + 0.5 * Math.sin(x * 3.1 + ph[z > 0 ? 2 : 3])); }
    // worn dish: feet wear the middle of a flag more than its edges
    y -= 0.014 * Math.max(0, 1 - (x * x + z * z) / 1.6);
    if (damage === 1) y += 0.03 + (x * tx + z * tz) + 0.025 * (z + 1) / 2;
    else if (damage === 2) y -= 0.035 + 0.02 * (x + 1) / 2;
    else if (damage === 3) { const dc = Math.hypot(1 - x, 1 - z); if (dc < 0.75) y -= 0.05 * (1 - dc / 0.75) ** 0.7; }
    p.setXYZ(i, x, y, z);
  }
  p.needsUpdate = true;
}

floorTop.wears = true;   // index.js asks for damaged flags only from floor builders that draw them

/** The bottom course stands out as a plinth course, so the wall foot steps instead of meeting the floor square. */
function plinthCourse(st, off) {
  return (u, v) => {
    const s = st.stoneAt(u, v);
    return off(u, v) + (s.course === 0 ? 0.035 * Math.min(1, s.edge / 0.03) : 0);
  };
}

/** Which tiles get a damaged flag (1 lifted, 2 sunken, 3 broken corner): about one in twelve. */
export function floorDamage(part) {
  const r = (part.tint * 7919.137 + part.tile * 0.618) % 1;
  return r < 0.03 ? 1 : r < 0.055 ? 2 : r < 0.085 ? 3 : 0;
}

/** The 0.5 inch slab under a floor top (y from -SLAB to just under the relief base). */
export function slab(ctx) {
  const P = ctx.params, a = 1 - P.inset;
  return { riser: chamferBox(-a, a, -SLAB, -P.floorSink + 0.005, -a, a, 0.03) };
}

/** One 1 inch elevation block, y from 0 to 1 (stacked under raised slabs). */
export function riser(ctx) {
  const a = 1 - ctx.params.inset;
  return { riser: chamferBox(-a, a, 0, 1, -a, a, 0.04) };
}

// ---------------------------------------------------------------------------------------------
// walls

/**
 * Low-passed height sampler: a coarse grid cannot follow a mortar line, so blur slightly (as relief.js does).
 */
function sampler(surface, variant, f) {
  return (u, v) => {
    let acc = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const w = (a ? 1 : 2) * (b ? 1 : 2);
      acc += w * surface.heightAt(variant, Math.min(1, Math.max(0, u + a * f)), Math.min(1, Math.max(0, v + b * f)));
    }
    return acc / 16;
  };
}

/**
 * Stone slab with two displaced faces, a displaced top and end caps.
 * s runs along local x from s0 to s1; the inner face looks along +z with its stone peaks at zIn, the
 * outer face along -z with peaks at zOut. H is the nominal height above the floor (y = 0).
 */
export function stoneSlab(ctx, { s0 = -1, s1 = 1, H, vIn, vOut, zIn = WALL_T, zOut = 0, segU, segV, topAmp = 0.9, backK = 0.35, offIn = null, offOut = null }) {
  const P = ctx.params;
  const surf = ctx.surface('wall');
  if (!surf) return { wall: box(s0, s1, -P.embed, H, zOut, zIn) };
  const R = surf.relief;
  const nu = Math.max(2, Math.round(segU * (s1 - s0) / 2));
  const f = 0.3 / Math.max(8, segU);
  const hIn0 = sampler(surf, vIn, f), hOut0 = sampler(surf, vOut, f);
  // stones proud of or back from the face plane (stonework), on top of the painted relief
  const hIn = offIn ? (u, v) => hIn0(u, v) + offIn(u, v) : hIn0;
  const hOut = offOut ? (u, v) => hOut0(u, v) + offOut(u, v) : hOut0;
  const rIn = surf.uvRect(vIn), rOut = surf.uvRect(vOut);
  const uOf = s => (s + 1) / 2;                      // cell u along the 2 inch edge
  // silhouette: the top course's own stones set the height, mortar joints notch it
  const topV = 0.93;
  const ht = s => H + topAmp * (hIn(uOf(s), topV) - R * 0.55);
  // vertical bands so a 2 inch cell maps 1:1 onto 2 inches of wall (tall walls repeat the cell)
  const bands = H > 2.5 ? [{ ya: -P.embed, yb: H - 2, off: H - 4 }, { ya: H - 2, yb: null, off: H - 2 }] : [{ ya: -P.embed, yb: 0, off: -2 }, { ya: 0, yb: null, off: 0 }];
  const pieces = [];
  const sAt = i => s0 + (s1 - s0) * i / nu;
  for (const B of bands) {
    const top = B.yb == null;
    const nv = Math.max(2, Math.round(segV * ((top ? H : B.yb) - B.ya) / 2));
    const yAt = (i, j) => { const yb = top ? ht(sAt(i)) : B.yb; return B.ya + (yb - B.ya) * j / nv; };
    const vAt = y => Math.min(top ? topV + 0.02 : 1, Math.max(0, (y - B.off) / 2));
    for (const inner of [true, false]) {
      const h = inner ? hIn : hOut, r = inner ? rIn : rOut;
      pieces.push(gridSurface(nu, nv, (i, j) => {
        const s = sAt(i), y = yAt(i, j), v = vAt(y);
        const u = inner ? uOf(s) : 1 - uOf(s);
        const dz = h(u, v);
        const z = inner ? zIn - R + dz : zOut - 0.02 + backK * (R - dz);
        return [s, y, z, r.u0 + u * (r.u1 - r.u0), r.v0 + v * (r.v1 - r.v0)];
      }, !inner));
    }
  }
  // top cap: inner edge, raised middle, outer edge; textured from the top course of the inner cell
  const zi = s => zIn - R + hIn(uOf(s), topV + 0.02), zo = s => zOut - 0.02 + backK * (R - hOut(1 - uOf(s), topV + 0.02));
  const capV = [0.97, 0.845, 0.72];   // 0.5 inch of cell across the 0.5 inch top: same texel density as the faces
  pieces.push(gridSurface(nu, 2, (i, k) => {
    const s = sAt(i), y = ht(s) + (k === 1 ? 0.02 : 0);
    const z = k === 0 ? zi(s) : k === 2 ? zo(s) : (zi(s) + zo(s)) / 2;
    const u = uOf(s);
    return [s, y, z, rIn.u0 + u * (rIn.u1 - rIn.u0), rIn.v0 + capV[k] * (rIn.v1 - rIn.v0)];
  }));
  // end caps close the cross-section so a joint can never be seen through
  for (const end of [0, 1]) {
    const s = end ? s1 : s0, u = uOf(s);
    const rows = [];
    const yTop = ht(s);
    const ny = 8;
    for (let j = 0; j <= ny; j++) {
      const y = -P.embed + (yTop + P.embed) * j / ny;
      const v = Math.min(topV + 0.02, Math.max(0, y / 2));
      rows.push([y, zIn - R + hIn(u, v), zOut - 0.02 + backK * (R - hOut(1 - u, v))]);
    }
    rows.push([yTop + 0.02, (rows[ny][1] + rows[ny][2]) / 2, (rows[ny][1] + rows[ny][2]) / 2]);
    const g = gridSurface(1, ny + 1, (i, j) => {
      const [y, a, b] = rows[j];
      const z = i === 0 ? a : b;
      return [s, y, z, (z + 1) * 0.5 * (rIn.u1 - rIn.u0) * 0.25 + rIn.u0 + 0.4 * (rIn.u1 - rIn.u0), rIn.v0 + Math.max(0, Math.min(1, y / 2)) * (rIn.v1 - rIn.v0)];
    }, end === 0);
    pieces.push(g);
  }
  return { wall: merge(pieces) };
}

/** Edge wall: local x along the edge (-1..1), edge line z = 0, inner face toward +z, floor y = 0. */
export function wall(ctx, { variant, outer, height }) {
  const Q = stoneQ(ctx), surf = ctx.surface('wall');
  if (!surf || !Q.caps) return stoneSlab(ctx, { H: height, vIn: variant, vOut: outer, segU: ctx.detail.wallU, segV: ctx.detail.wallV });
  // the top course is laid as separate cap stones cut at the painted joints, so the skyline breaks
  const st = wallStones(surf, variant), so = wallStones(surf, outer);
  const base = height > 2.5 ? height - 2 : 0;
  const yCap = base + st.courses[st.courses.length - 2] * 2;
  const slab = stoneSlab(ctx, { H: yCap + 0.006, vIn: variant, vOut: outer, segU: ctx.detail.wallU, segV: ctx.detail.wallV, topAmp: 0,
    offIn: Q.offsets ? plinthCourse(st, stoneOffset(st, variant, 0.04)) : null, offOut: Q.offsets ? stoneOffset(so, outer, 0.03) : null });
  const caps = capStones(ctx, { surface: surf, variant, st, y0: yCap, y1: height + 0.02, zIn: WALL_T, zOut: 0, rough: 1, damage: 1 });
  return { wall: merge([slab.wall, ...caps]) };
}

/**
 * Post (corner and joint cap): footprint w x d centred on the origin, from the table (y -0.5) to world
 * y `top`. Quiet by design: the same wall stone, a plain top barely above the wall cap.
 */
export function post(ctx, { w, d, top, variant = 0 }) {
  const hw = w / 2, hd = d / 2;
  const s = ctx.surface('wall');
  if (!s) return { wall: box(-hw, hw, -SLAB - 0.005, top, -hd, hd) };
  const Q = stoneQ(ctx);
  if (Q.quoins) return { wall: merge(quoinPost(ctx, { w, d, top, variant, surface: s, st: wallStones(s, variant), rough: 1, proud: 0.014, split: Q.split })) };
  return { wall: atlasBox(s, variant, -hw, hw, -SLAB - 0.005, top, -hd, hd) };
}

// ---------------------------------------------------------------------------------------------
// doors: local frame like walls, edge line z = 0, s along x, side `a` toward +z.
// sides = 2 spans z in [-0.5, 0.5]; sides = 1 (entrance) spans [0, 0.5].

function depthRange(sides, recess = 0.04) {
  return sides === 2 ? [-WALL_T + recess, WALL_T - recess] : [recess, WALL_T - recess];
}

export function doorFrame(ctx, { type, sides, height = 2, locked }) {
  const P = ctx.params;
  const half = P.opening / 2 + 0.02;   // reaches 0.02 into the posts
  const [za, zb] = depthRange(sides);
  const out = { trim: [], iron: [], wall: [] };
  // threshold stone, a hair proud of the floor
  out.trim.push(chamferBox(-half + 0.01, half - 0.01, -0.12, 0.035, za - 0.02, zb + 0.02, 0.02));
  if (type === 'arch') {
    const r = P.opening / 2, ys = P.archSpring;
    const pts = [[-half, ys], [-r, ys]];
    for (let k = 1; k < 16; k++) { const a = Math.PI - Math.PI * k / 16; pts.push([Math.cos(a) * r, ys + Math.sin(a) * r]); }
    pts.push([r, ys], [half, ys], [half, height], [-half, height]);
    out.trim.push(extrudeOutline(pts, null, za, zb, 0.015));
    if (stoneQ(ctx).caps) {
      // a ring of voussoirs standing proud of both faces, joints radial
      const n = 9, r1 = r + 0.2;
      for (let k = 0; k < n; k++) {
        if (k === (n - 1) / 2) continue;
        const a0 = Math.PI - Math.PI * k / n - 0.012, a1 = Math.PI - Math.PI * (k + 1) / n + 0.012;
        const q = [[Math.cos(a0) * r, ys + Math.sin(a0) * r], [Math.cos(a0) * r1, ys + Math.sin(a0) * r1], [Math.cos(a1) * r1, ys + Math.sin(a1) * r1], [Math.cos(a1) * r, ys + Math.sin(a1) * r]];
        const pr = 0.012 + 0.012 * jit(k, 3);
        out.trim.push(extrudeOutline(q, null, za - pr, zb + pr, 0.012));
      }
    }
    // keystone and voussoir joints read better with a proud keystone
    out.trim.push(chamferBox(-0.07, 0.07, ys + r - 0.04, Math.min(height, ys + r + 0.24), za - 0.03, zb + 0.03, 0.02));
    // springer blocks
    for (const sx of [-1, 1]) out.trim.push(chamferBox(sx > 0 ? r - 0.06 : -half, sx > 0 ? half : -r + 0.06, ys - 0.1, ys + 0.02, za - 0.025, zb + 0.025, 0.015));
  } else if (type === 'secret') {
    // the flush slab is drawn by secretSlab; the frame is just the threshold so the floor line matches
  } else {
    // lintel: a flat arch of three dressed stones, the keystone proud and a little taller
    if (stoneQ(ctx).caps) {
      const kw = 0.13;
      out.trim.push(stoneBox(-half, -kw - 0.008, P.doorH, height - 0.01, za, zb, 0.03, 0.05, 6));
      out.trim.push(stoneBox(kw + 0.008, half, P.doorH, height + 0.012, za, zb, 0.03, 0.04, 3));
      out.trim.push(stoneBox(-kw, kw, P.doorH - 0.03, height + 0.035, za - 0.018, zb + 0.018, 0.028));
    } else out.trim.push(chamferBox(-half, half, P.doorH, height, za, zb, 0.03));
    out.trim.push(chamferBox(-half - 0.005, half + 0.005, P.doorH - 0.02, P.doorH + 0.07, za - 0.025, zb + 0.025, 0.015));
    if (type === 'gate') {
      // portcullis: square bars with spikes, three cross bars; rides in the lintel slot
      const bars = 6, w = P.opening - 0.08;
      const lift = 0.12;
      for (let k = 0; k < bars; k++) {
        const x = -w / 2 + w * (k + 0.5) / bars;
        out.iron.push(box(x - 0.028, x + 0.028, lift + 0.06, P.doorH + 0.25, -0.028, 0.028));
        out.iron.push(xf(new THREE.ConeGeometry(0.035, 0.1, 4, 1), { x, y: lift + 0.03, rx: Math.PI, ry: Math.PI / 4 }));
      }
      for (const y of [lift + 0.35, lift + 0.8, lift + 1.2]) out.iron.push(box(-w / 2 - 0.02, w / 2 + 0.02, y - 0.03, y + 0.03, -0.045, 0.045));
    }
    if (type === 'door' && locked) {
      // locking bar across the closed leaf, held by two brackets on side a
      out.iron.push(box(-half - 0.02, half + 0.02, 0.66, 0.74, 0.1, 0.17));
      for (const sx of [-1, 1]) out.iron.push(box(sx * 0.4 - 0.04, sx * 0.4 + 0.04, 0.6, 0.8, 0.05, 0.19));
    }
  }
  const res = {};
  for (const k in out) { const m = merge(out[k].map(g => clean(g))); if (m) res[k] = m; }
  return res;
}

/** Door leaf in its hinge frame: spans x in [0, opening], z centred on 0, bottom on the threshold. */
export function doorLeaf(ctx, { variant = 0 }) {
  const P = ctx.params;
  const w = P.opening - 0.02, hgt = P.doorH - 0.06, y0 = 0.04, t = 0.08;
  const wood = [], iron = [];
  const n = 4, pw = w / n;
  for (let k = 0; k < n; k++) {
    const j = ((variant * 7 + k * 13) % 5) / 5;
    wood.push(chamferBox(k * pw + 0.006, (k + 1) * pw - 0.006, y0, y0 + hgt - 0.02 * j, -t / 2, t / 2, 0.012, [k * 0.37, 0, 0]));
  }
  for (const y of [y0 + 0.28, y0 + hgt - 0.3]) {
    iron.push(box(0.0, w - 0.06, y - 0.04, y + 0.04, -t / 2 - 0.018, t / 2 + 0.018));
    for (let k = 0; k < 4; k++) iron.push(box(0.1 + k * 0.22 - 0.02, 0.1 + k * 0.22 + 0.02, y - 0.02, y + 0.02, -t / 2 - 0.03, t / 2 + 0.03));
  }
  // ring pull on both faces
  for (const sz of [-1, 1]) {
    const ring = new THREE.TorusGeometry(0.07, 0.014, 5, 10);
    xf(ring, { x: w - 0.16, y: y0 + hgt * 0.48, z: sz * (t / 2 + 0.03) });
    iron.push(clean(ring));
  }
  return { wood: merge(wood), iron: merge(iron) };
}

/** Secret door: a wall-faced slab between the posts (both faces wall stone). */
export function secretSlab(ctx, { sides, variant, height = 2 }) {
  const P = ctx.params, half = P.opening / 2 + 0.03;
  return stoneSlab(ctx, { s0: -half, s1: half, H: height, vIn: variant, vOut: (variant + 5) % 8,
    zIn: WALL_T, zOut: sides === 2 ? -WALL_T + 0.02 : 0, segU: ctx.detail.wallU, segV: ctx.detail.wallV, backK: sides === 2 ? 1 : 0.35 });
}

/** Thin outline around the secret opening, shown when secrets are revealed. */
export function secretOutline(ctx, { sides, height = 2 }) {
  const P = ctx.params, half = P.opening / 2 + 0.005;
  const z = sides === 2 ? WALL_T + 0.012 : WALL_T + 0.012;
  const parts = [], t = 0.035, top = height - 0.08;
  for (const zz of sides === 2 ? [z, -z] : [z]) {
    parts.push(box(-half - t, -half + t, 0.03, top, zz - 0.01, zz + 0.01));
    parts.push(box(half - t, half + t, 0.03, top, zz - 0.01, zz + 0.01));
    parts.push(box(-half - t, half + t, top - 2 * t, top, zz - 0.01, zz + 0.01));
  }
  return { glow: merge(parts) };
}

// ---------------------------------------------------------------------------------------------
// stairs, basins, bridges

/**
 * Stairs ascending toward local -z: four steps of 0.25 x 0.5 inch in the floor stone, each with a
 * proud nosing, between two sloped stringers. The fourth tread is flush with the upper floor (y = 1).
 */
export function stairs(ctx, { variant = 0 }) {
  const a = 1 - ctx.params.inset, sw = 0.13;     // stringer width
  const fs = ctx.surface('floor');
  const floor = [], trim = [];
  const xi = a - sw;
  for (let k = 0; k < 4; k++) {
    const zHi = a - 0.5 * k, zLo = Math.max(-a, a - 0.5 * (k + 1));
    const top = 0.25 * (k + 1);
    const v = (variant + k * 3) % 8;
    // body of the step, then a tread slab whose front overhangs as the nosing
    const body = fs ? atlasBox(fs, v, -xi, xi, -SLAB, top - 0.07, zLo, zHi - 0.03, { top: false })
      : box(-xi, xi, -SLAB, top - 0.07, zLo, zHi - 0.03);
    floor.push(body);
    trim.push(chamferBox(-xi + 0.005, xi - 0.005, top - 0.075, top, zLo - (k === 3 ? 0 : 0.0), Math.min(a + 0.02, zHi + 0.035), stoneQ(ctx).floors ? 0.034 : 0.022, [k * 0.41, 0, k * 0.23]));
  }
  // stringers: sloped stone cheeks that rise a little above the nosing line
  for (const sx of [-1, 1]) {
    const g = extrudeOutline([[-a, -SLAB], [-a, 0.4], [-a + 0.18, 0.4], [a, 1.13], [a, -SLAB]], null, sx > 0 ? xi : -a, sx > 0 ? a : -xi, 0.012);
    g.rotateY(Math.PI / 2);   // outline x becomes world -z, extrusion depth becomes world x
    trim.push(boxUV(clean(g)));
  }
  return { floor: merge(floor), trim: merge(trim) };
}

/** Basin bed (recessed floor under a liquid) with its thin slab; bed top at y = 0. */
export function basinBed(ctx, { variant = 0 }) {
  const P = ctx.params, a = 1 - P.inset;
  const s = ctx.surface('liquidBed');
  let top;
  if (s) { top = makeReliefGeometry(s, variant, { size: 2 - 2 * P.topInset, segments: 8, rim: true, skirt: 0.04 }); top.translate(0, -0.04, 0); top = clean(top); }
  else top = box(-a, a, -0.03, 0, -a, a);
  const depth = SLAB - 0.38;
  return { liquidBed: top, riser: chamferBox(-a, a, -depth, -0.035, -a, a, 0.02) };
}

/** Bridge deck along local z (N-S), walking surface at y = 0. */
export function bridge(ctx, { deck = 'stone', variant = 0 }) {
  if (deck === 'wood') {
    const wood = [], iron = [];
    const n = 8, L = 2.06, step = L / n;
    for (let k = 0; k < n; k++) {
      const j = ((variant * 31 + k * 17) % 7) / 7;
      const z0 = -L / 2 + k * step + 0.012, z1 = z0 + step - 0.024;
      const g = chamferBox(-0.62 - j * 0.05, 0.62 + (1 - j) * 0.05, -0.09, 0.0, z0, z1, 0.012, [0, 0, k * 0.29]);
      xf(g, { rz: (j - 0.5) * 0.03, y: -0.004 * j });
      wood.push(g);
    }
    for (const sx of [-1, 1]) wood.push(chamferBox(sx * 0.48 - 0.07, sx * 0.48 + 0.07, -0.26, -0.08, -1.05, 1.05, 0.02));
    for (const sx of [-1, 1]) for (const z of [-0.75, 0, 0.75]) iron.push(cylinder(0.018, -0.02, 0.012, 6, sx * 0.48, z));
    return { wood: merge(wood), iron: merge(iron) };
  }
  const trim = [chamferBox(-0.66, 0.66, -0.22, -0.005, -1.04, 1.04, 0.04)];
  for (const sx of [-1, 1]) trim.push(chamferBox(sx * 0.6 - 0.08, sx * 0.6 + 0.08, -0.05, 0.16, -1.0, 1.0, 0.035));
  // an arch soffit under the slab so it reads as a span, not a plank
  trim.push(chamferBox(-0.55, 0.55, -0.42, -0.2, -0.3, 0.3, 0.05));
  return { trim: merge(trim) };
}

export const block = {
  id: 'block',
  params: BLOCK_PARAMS,
  floorTop, floorDamage, slab, riser, wall, post, doorFrame, doorLeaf, secretSlab, secretOutline, stairs, basinBed, bridge,
};
export default block;
