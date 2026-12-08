// `rock` profile: organic cave terrain for cavern, lava and ice. Still modular 2 x 2 inch pieces on
// the same joinery as `block` (see notes/build.md and notes/caves.md), but walls are masses of living
// rock: an irregular cross-section that bulges in and out, leans, and rises from about 1.3 to 2.5
// inches with no flat cap, with boulders and stalagmite stubs fused to the foot.
//
// Continuity: every wall piece has the same cross-section at its two ends (x = +-1) and all of its
// variation is faded in by a window that is flat (zero, with zero slope) at the ends, so pieces of a
// run join into one ridge; normals at the ends come from ghost columns of that same standard
// section, so the joint does not shade as a seam either. Corners and wall ends sit in posts, which
// here are rounded rock masses big enough to swallow a wall end.
import * as THREE from 'three';
import { WALL_T, SLAB } from '../../shared/constants.js';
import { block } from './block.js';
import { LIQ } from '../../shared/dungeon.js';
import { box, chamferBox, merge, clean, xf, cylinder } from '../geom.js';
import { gridMesh, lump, boulder, stub, stream, harmonics, fbm3, smooth, hashU } from './rock-geom.js';

const PARAMS = {
  inset: 0.035, topInset: 0.006, floorSink: 0.065, embed: 0.48, postEps: 0.04, opening: 0.92, doorH: 1.4, archSpring: 1.1,
};
const STYLE_SEED = { cavern: 11, lava: 23, ice: 37 };
const sseed = ctx => STYLE_SEED[ctx.style] ?? 5;

// how far a wall's texture spans vertically: from the table (-0.5) to 2.4 inches
const V0 = -0.5, VSPAN = 2.9;
const BACK_SHIFT = { lava: 0.36 };
// Lava walls are tall basalt columns: stretching one cell over 2.9" (3.6" on stair tiles) smeared the
// columns into streaks. There the cell is laid at true scale (2" per cell, like the floor) and
// mirrored back at the top (a fold, not a seam: the lava wall cell has no border band to show it).
const FOLD = { lava: true };
const fold = t => { const m = ((t % 2) + 2) % 2; return m <= 1 ? m : 2 - m; };
function vOf(style, y, shift = 0) {
  if (FOLD[style]) return fold((y - V0) / 2 + shift * 0.8);
  return Math.min(1, Math.max(0, shift + (1 - shift) * (y - V0) / VSPAN));
}
// each piece runs this far past its edge in an interlocking tongue, so the joint between two
// pieces is not one straight vertical line
const TONGUE = 0.08;

/** Low-passed atlas height (as block's sampler) so a coarse mesh carries rock shapes, not mortar lines. */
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

// Catmull-Rom on [p1, p2] with neighbours p0, p3 (2D points [z, y]).
function cr(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}

// ---------------------------------------------------------------------------------------------
// walls

/** Window: 0 with zero slope at the piece ends, 1 over the middle. */
const win = x => smooth(0, 0.42, 1 - Math.abs(x));

/**
 * Cross-section control points at x for a wall of nominal height H (2, or 3 on stair tiles).
 * Returned as [z, y] pairs from the inner bottom, up the room face, over the crest and down the back.
 */
function makeSection(ctx, variant, H) {
  const r = stream(sseed(ctx), variant, Math.round(H * 10), 1);
  const fH = harmonics(r, 3, 1.1), fI = harmonics(r, 3), fC = harmonics(r, 2), fB = harmonics(r, 2), fBel = harmonics(r, 2), fS = harmonics(r, 2);
  const k = H / 2;
  const bias = r.range(-0.12, 0.3);
  const ice = ctx.style === 'ice', lava = ctx.style === 'lava';
  // ice walls stand steeper (faceted blue ice with snow at the foot); lava basalt is blockier
  const lean = ice ? 0.6 : lava ? 0.8 : 1;
  const E = ctx.params.embed;
  return x => {
    const w = win(x);
    const Hx = k * (1.55 + w * (bias + 0.12 + 0.5 * fH(x)));        // 1.3 .. 2.5 for H = 2
    const zi = 0.6 + w * (0.08 + 0.2 * fI(x));                        // inner foot, bulges into the room
    const zc = 0.24 + w * 0.1 * fC(x) * lean;                         // crest position
    const zb = -0.12 + w * (-0.06 + 0.09 * fB(x));                    // back foot, a little into the void
    const bel = (0.05 + w * 0.11 * fBel(x)) * lean;                   // belly of the room face
    const sh = w * 0.08 * fS(x);
    const foot = ice ? 0.1 : 0.03;                                    // snow drift / scree flare at the base
    return [
      [zi + foot, -E],
      [zi + foot, 0.0],
      [zi - 0.01 + bel * 0.5, 0.3 * Hx],
      [zi - 0.06 + bel + sh - 0.12 * (1 - lean), 0.58 * Hx],
      [zc + (zi - zc) * 0.45 + sh, 0.84 * Hx],
      [zc + 0.06, 0.97 * Hx],
      [zc - 0.07, Hx],
      [zc - 0.17, 0.93 * Hx],
      [zb + 0.06 - sh * 0.5, 0.62 * Hx],
      [zb - 0.02, 0.28 * Hx],
      [zb, 0.0],
      [zb, -E],
    ];
  };
}

// segments between consecutive control points (the first and last spans are straight drops)
const SEGS = [1, 2, 3, 3, 3, 2, 2, 3, 3, 2, 1];
const SEGS_LO = [1, 1, 2, 2, 2, 2, 2, 2, 2, 1, 1];   // large dungeons (detail.wallV <= 9)

function sectionPoints(C, SEG = SEGS) {
  const pts = [];
  const n = C.length;
  for (let s = 0; s < n - 1; s++) {
    const m = SEG[s];
    for (let q = 0; q < m; q++) {
      const t = q / m;
      if (s === 0 || s === n - 2) pts.push([C[s][0] + (C[s + 1][0] - C[s][0]) * t, C[s][1] + (C[s + 1][1] - C[s][1]) * t]);
      else pts.push(cr(C[Math.max(0, s - 1)], C[s], C[s + 1], C[Math.min(n - 1, s + 2)], t));
    }
  }
  pts.push(C[n - 1]);
  return pts;   // ends at the back bottom; the loop closes along the bottom back to the first point
}

/** Wall: local x along the edge (-1..1), edge line z = 0, room toward +z, floor y = 0. */
export function wall(ctx, { variant, outer = (variant + 3) % 8, height }) {
  const H = height;
  const surf = ctx.surface('wall');
  const sec = makeSection(ctx, variant, H);
  const nu = Math.max(8, Math.round(ctx.detail.wallU * 1.4));
  const SEG = ctx.detail.wallV <= 9 ? SEGS_LO : SEGS;
  const probe = sectionPoints(sec(0), SEG);
  const nv = probe.length;                 // loop rows; the bottom edge closes it (wrapV)
  const R = surf ? surf.relief : 0;
  const hS = surf ? sampler(surf, variant, 0.3 / nu) : null;
  const rect = surf ? surf.uvRect(variant) : { u0: 0, v0: 0, u1: 1, v1: 1 };
  const seed = hashU(sseed(ctx), variant, H * 10) % 9973;
  const cache = new Map();
  const xAt = i => -(1 + TONGUE) + 2 * (1 + TONGUE) * i / nu;
  const uOf = x => x > 1 ? 1 - (x - 1) / 2 : x < -1 ? (-1 - x) / 2 : (x + 1) / 2;   // mirrored on the tongue
  const phase = [hashU(seed, 1) % 628 / 100, hashU(seed, 2) % 628 / 100];
  const secAt = i => {
    if (!cache.has(i)) cache.set(i, sectionPoints(sec(xAt(i)), SEG));
    return cache.get(i);
  };
  const P = (i, j) => {
    const x = xAt(i);
    const pts = secAt(i);
    const p = pts[j], a = pts[(j + 1) % nv], b = pts[(j - 1 + nv) % nv];
    // outward normal of the section in (z, y): rotate the tangent
    let tz = a[0] - b[0], ty = a[1] - b[1];
    const tl = Math.hypot(tz, ty) || 1; tz /= tl; ty /= tl;
    const nz = ty, ny = -tz;   // section runs room-face up then back down: (ty, -tz) points outward
    let z = p[0], y = p[1];
    const w = win(x);
    if (y > -0.05) {
      const hy = Math.max(0, y) / Math.max(1, H);
      // lumps grow toward the crest so the silhouette is knobbly; the foot stays planted
      const lumpA = (0.05 + 0.09 * hy) * w;
      // fine knobs plus a broad bulge and recess across the width, so a face is never a plane
      let d = lumpA * fbm3(x * 1.7 + seed * 0.13, y * 1.9, z * 1.7, seed, 3) + 0.08 * w * fbm3(x * 0.8 - seed * 0.07, y * 0.7, 0.5, seed + 17, 2);
      // the tongue weaves in and out of the neighbour's surface along the height
      if (Math.abs(x) > 1) d += 0.03 * Math.sin(y * 8.5 + phase[x > 0 ? 1 : 0]) - 0.008;
      z += nz * d; y += ny * d;
      if (hS) {
        const u = uOf(x), v = vOf(ctx.style, p[1]);
        const dd = 0.9 * (hS(u, v) - R * 0.5) * smooth(0, 0.18, 1 - Math.abs(x));
        z += nz * dd; y += ny * dd;
      }
    }
    const u = uOf(x), v = vOf(ctx.style, y);
    return [x, y, z, rect.u0 + u * (rect.u1 - rect.u0), rect.v0 + v * (rect.v1 - rect.v0)];
  };
  // ghost columns beyond the ends use the standard section (window 0), so end normals match neighbours
  const Pg = (i, j) => {
    if (i >= 0 && i <= nu) return P(i, j);
    const pts = sectionPoints(sec(i < 0 ? -1 : 1), SEG);
    const x = xAt(i);
    return [x, pts[j][1], pts[j][0], 0, 0];
  };
  const body = gridMesh(nu, nv, Pg, { wrapV: true, ghost: 1 });
  // the back (void side, seen from outside the dungeon) takes another atlas cell, mapped so that it is
  // not mirrored and, for lava, so its foot sits above the cell's glowing low band: the heat belongs
  // on the room side near the floor, not as a line around the outside of the terrain
  if (surf) {
    const ro = surf.uvRect(outer), shift = BACK_SHIFT[ctx.style] ?? 0;
    const apex = SEG.slice(0, 6).reduce((a, b) => a + b, 0);
    const pa = body.attributes.position, ua = body.attributes.uv;
    for (let t = 0; t < pa.count; t += 3) {
      const row = Math.floor(t / 3 / (2 * nu));
      if (row < apex) continue;
      for (let k = t; k < t + 3; k++) {
        const u = 1 - uOf(pa.getX(k)), v = vOf(ctx.style, pa.getY(k), shift);
        ua.setXY(k, ro.u0 + u * (ro.u1 - ro.u0), ro.v0 + v * (ro.v1 - ro.v0));
      }
    }
  }
  const parts = [body];
  // end caps: fans across the standard section (hidden in posts or against the next piece)
  for (const end of [-1, 1]) {
    const pts = sectionPoints(sec(end), SEG);
    let cz = 0, cy = 0;
    for (const p of pts) { cz += p[0]; cy += p[1]; }
    cz /= pts.length; cy /= pts.length;
    const pos = [], nor = [], uv = [];
    for (let j = 0; j < pts.length; j++) {
      const a = pts[j], b = pts[(j + 1) % pts.length];
      const tri = end > 0 ? [[cz, cy], a, b] : [[cz, cy], b, a];
      // caps are shrunk toward the centroid so they stay inside the neighbour's (lumpier) body
      for (const q0 of tri) { const q = [cz + (q0[0] - cz) * 0.8, cy + (q0[1] - cy) * 0.8]; pos.push(end * (1 + TONGUE), q[1], q[0]); nor.push(end, 0, 0); uv.push(rect.u0 + 0.5 * (rect.u1 - rect.u0), rect.v0 + vOf(ctx.style, q[1]) * (rect.v1 - rect.v0)); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    parts.push(g);
  }
  // fused boulders and stalagmite stubs at the foot (room side), one boulder on the back
  const r = stream(sseed(ctx), variant, Math.round(H * 10), 2);
  const extra = [];
  const s0 = sec(0);
  const footZ = x => sec(x)[1][0];
  const nb = r.int(0, 2);
  for (let b = 0; b < nb; b++) {
    const x = r.range(-0.55, 0.55), rad = r.range(0.2, 0.32);
    extra.push(boulder({ cx: x, cy: rad * 0.2, cz: footZ(x) - rad * 0.15, rx: rad * r.range(1.1, 1.6), ry: rad * 0.85, rz: rad, seed: seed + b * 13, amp: 0.24, flatBelow: -0.06 }));
  }
  if (ctx.style !== 'ice') {
    const ns = ctx.style === 'lava' ? 0 : r.int(0, 2);
    for (let s = 0; s < ns; s++) {
      const x = r.range(-0.6, 0.6);
      extra.push(stub({ cx: x, cz: footZ(x) + 0.04, r: r.range(0.07, 0.12), h: r.range(0.25, 0.55), seed: seed + 50 + s }));
    }
  } else {
    // icicle ridges hang from the crest on the room side
    const ni = r.int(2, 4);
    for (let s = 0; s < ni; s++) {
      const x = r.range(-0.7, 0.7);
      const S = sec(x), cz = S[4][0] + 0.02, y1 = S[4][1] + 0.05, len = r.range(0.3, 0.7);
      const g = stub({ cx: 0, cz: 0, r: r.range(0.04, 0.07), h: len, y0: 0, seed: seed + 80 + s });
      g.scale(1, -1, 1);           // point down (the mirror reverses the winding)
      flipWinding(g);
      g.translate(x, y1, cz);
      extra.push(g);
    }
  }
  if (r() < 0.6) {
    const x = r.range(-0.5, 0.5), rad = r.range(0.14, 0.24);
    extra.push(boulder({ cx: x, cy: rad * 0.1 - 0.35, cz: s0[11][0] - rad * 0.2, rx: rad * 1.4, ry: rad, rz: rad, seed: seed + 99, flatBelow: -0.5 }));
  }
  const res = { wall: merge(parts.map(g => clean(g))) };
  if (extra.length) res.trim = merge(extra.map(g => clean(g)));
  return res;
}

function flipWinding(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let t = 0; t < p.count; t += 3) {
    for (const a of [p, n, uv]) {
      if (!a) continue;
      for (let c = 0; c < a.itemSize; c++) { const x = a.getComponent(t + 1, c); a.setComponent(t + 1, c, a.getComponent(t + 2, c)); a.setComponent(t + 2, c, x); }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// posts: rounded rock masses at corners, wall ends and jambs

export function post(ctx, { w, d, top, variant = 0 }) {
  if (!ctx.surface('trim')) return { trim: box(-w / 2, w / 2, -SLAB, top, -d / 2, d / 2) };
  const pad = 0.34;
  const rx = w / 2 + pad, rz = d / 2 + pad;
  const seed = hashU(sseed(ctx), Math.round(w * 100), Math.round(d * 100), variant * 7 + Math.round(top * 10)) % 9973;
  const r = stream(seed, 3);
  // a little above the wall ends it caps, not a tower: corners read as broad tapering mounds
  const peak = top - 0.24 + r.range(-0.04, 0.22);
  const y0 = -SLAB - 0.005;
  const lx = r.range(-0.08, 0.08), lz = r.range(-0.08, 0.08);
  // the core alone must swallow every wall end at the vertex (an exposed end cap read as a flat cut panel)
  const g = lump({ rx: rx * 0.95, rz: rz * 0.95, seed, amp: 0.14, ampTop: 1.6, freq: 1.5, nTheta: Math.max(10, Math.round(ctx.detail.wallU * 1.4)), nT: Math.max(8, ctx.detail.wallV + 1),
    shape: t => {
      // flared foot, a body that narrows with height, then a broad rounded crown
      const yy = y0 + (peak - y0) * Math.sin(t * Math.PI / 2);
      const q = (yy - y0) / (peak - y0);
      const body = 1.08 - 0.22 * q;
      const crown = Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (q - 0.65) / 0.35), 2.2)), 0.5);
      return [body * crown, yy];
    },
    squash: (x, y, z) => {
      const k = Math.max(0, y) / peak;
      return [x + k * k * lx, y, z + k * k * lz];
    } });
  // satellites fused to the core break the silhouette (no beehives): rounded boulders in the
  // cavern, basalt spires in lava, ice shards in the ice cave
  const parts = [g];
  const ns = r.int(3, 4), base = r.range(0, 6.283);
  for (let k = 0; k < ns; k++) {
    const a = base + (k / ns) * 6.283 + r.range(-0.4, 0.4);
    const ox = Math.cos(a) * rx * r.range(0.72, 0.9), oz = Math.sin(a) * rz * r.range(0.72, 0.9);
    const sd = seed + 31 + k * 7;
    if (ctx.style === 'lava' || ctx.style === 'ice') {
      const ice = ctx.style === 'ice';
      const h = peak * r.range(0.6, 1.15), rr = r.range(0.17, 0.27), y0b = -SLAB;
      const lean = ice ? r.range(0.05, 0.16) : r.range(0, 0.05);
      parts.push(lump({ cx: ox, cz: oz, rx: rr, rz: rr * r.range(0.8, 1), seed: sd, amp: ice ? 0.05 : 0.1, freq: 2, nTheta: ice ? 5 : 6, nT: 6, phase: r.range(0, 6.283),
        shape: t => [ice ? Math.pow(1 - t, 0.9) : (t < 0.8 ? 1 - 0.25 * t : (1 - t) * 4 * 0.8), y0b + (h - y0b) * t],
        squash: (x, y, z) => { const q = Math.max(0, y) / h; return [x + Math.cos(a) * lean * q, y, z + Math.sin(a) * lean * q]; } }));
    } else {
      const h = peak * r.range(0.5, 0.95), rr = r.range(0.25, 0.34);
      parts.push(boulder({ cx: ox, cy: h * 0.5 - 0.2, cz: oz, rx: rr * 1.1, ry: h * 0.55 + 0.1, rz: rr, seed: sd, amp: 0.22, nTheta: 10, nT: 7, flatBelow: -SLAB }));
    }
  }
  return { trim: merge(parts) };
}

// ---------------------------------------------------------------------------------------------
// floors, slabs, risers

/** Rough cave floor: the atlas relief plus broad natural undulation and a ragged outline. */
export function floorTop(ctx, { variant }) {
  const P = ctx.params;
  const s = ctx.surface('floor');
  if (!s) return { floor: box(-1 + P.topInset, 1 - P.topInset, -0.06, 0, -1 + P.topInset, 1 - P.topInset), trim: skirt(ctx, variant) };
  const n = Math.max(8, ctx.detail.floorSeg);
  const half = 1 - P.topInset;
  const rect = s.uvRect(variant);
  const hS = sampler(s, variant, 0.3 / n);
  const seed = hashU(sseed(ctx), variant, 4) % 9973;
  // the ground undulates (faded to zero at the rim so neighbouring tiles still meet)
  const amp = ctx.style === 'ice' ? 0.04 : 0.085;
  const hv = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const u = i / n, v = j / n;
    const x = (u - 0.5) * 2 * half, z = (0.5 - v) * 2 * half;
    const edge = Math.min(u, 1 - u, v, 1 - v);
    // broad undulation, faded out toward the rim so neighbouring tiles meet at the same height
    const m = amp * fbm3(x * 0.9 + seed * 0.01, 0.3, z * 0.9, seed, 2) * smooth(0.02, 0.3, edge);
    hv[j * (n + 1) + i] = hS(u, v) + m - P.floorSink;
  }
  // ragged outline: the boundary ring is pulled in by a little, by a seeded amount
  const pull = (u, v) => {
    const edge = Math.min(u, 1 - u, v, 1 - v);
    if (edge > 0.001) return 1;
    const t = u + v * 3.1;
    return 1 - 0.006 * (1 + Math.sin(t * 9.0 + seed) * 0.6 + Math.sin(t * 23.0 + seed * 0.3) * 0.4);
  };
  const Pf = (i, j) => {
    const ic = Math.max(0, Math.min(n, i)), jc = Math.max(0, Math.min(n, j));
    const u = ic / n, v = jc / n;
    const k = pull(u, v);
    return [(u - 0.5) * 2 * half * k, hv[jc * (n + 1) + ic], (0.5 - v) * 2 * half * k, rect.u0 + u * (rect.u1 - rect.u0), rect.v0 + v * (rect.v1 - rect.v0)];
  };
  // gridMesh normal = d/di x d/dj; i runs +x, j runs -z: x cross -z = +y (up). Good.
  const top = gridMesh(n, n, Pf, {});
  // rim skirt: drop each boundary vertex straight down
  const pos = [], nor = [], uv = [];
  const ring = [];
  for (let i = 0; i < n; i++) ring.push([i, 0]);
  for (let j = 0; j < n; j++) ring.push([n, j]);
  for (let i = n; i > 0; i--) ring.push([i, n]);
  for (let j = n; j > 0; j--) ring.push([0, j]);
  const drop = 0.16;
  for (let q = 0; q < ring.length; q++) {
    const A = Pf(...ring[q]), B = Pf(...ring[(q + 1) % ring.length]);
    let ex = B[0] - A[0], ez = B[2] - A[2];
    // outward normal of the edge (ring runs counter-clockwise seen from above in x/z with z flipped)
    let nx = -ez, nz = ex; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    if (nx * (A[0] + B[0]) + nz * (A[2] + B[2]) < 0) { nx = -nx; nz = -nz; }
    const a0 = [A[0], A[1], A[2]], a1 = [A[0], -drop, A[2]], b0 = [B[0], B[1], B[2]], b1 = [B[0], -drop, B[2]];
    const tri = (p, q2, r2) => { for (const v of [p, q2, r2]) { pos.push(...v); nor.push(nx, 0, nz); uv.push(A[3], A[4]); } };
    // wind so the face points outward
    const cxp = (b0[0] - a0[0]) * (a1[2] - a0[2]) - (b0[2] - a0[2]) * (a1[0] - a0[0]);
    void cxp;
    tri(a0, a1, b0); tri(b0, a1, b1);
  }
  const sk = new THREE.BufferGeometry();
  sk.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  sk.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  sk.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  fixOutward(sk);
  // the drop at the tile edge is rock, triplanar: in the floor atlas every face of it sampled one texel row
  return { floor: top, trim: merge([sk, skirt(ctx, variant)]) };
}

/** Make every triangle's winding agree with its stored normal. */
function fixOutward(g) {
  const p = g.attributes.position, n = g.attributes.normal;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), f = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1); c.fromBufferAttribute(p, t + 2);
    f.subVectors(b, a).cross(c.clone().sub(a));
    nn.fromBufferAttribute(n, t);
    if (f.dot(nn) < 0) {
      for (const at of [p, n, g.attributes.uv]) for (let k = 0; k < at.itemSize; k++) { const x = at.getComponent(t + 1, k); at.setComponent(t + 1, k, at.getComponent(t + 2, k)); at.setComponent(t + 2, k, x); }
    }
  }
}

/**
 * Rough rock sides for a slab or riser: a squircle ring from y0 to y1 whose outline wanders in and
 * out (more toward the bottom, where a sculpted base meets the table), never past the tile edge.
 */
function rockRing(ctx, { y0, y1, seed, inTop = 0.965, wobble = 0.03, flare = 0.02, rows = 4 }) {
  const nTheta = ctx.detail.floorSeg <= 14 ? 32 : 48;
  const P = (i, j) => {
    const th = (i / nTheta) * Math.PI * 2, t = j / rows;
    const c = Math.cos(th), s = Math.sin(th);
    const e = 10;   // squircle exponent: nearly square with rounded corners
    const rr = 1 / Math.pow(Math.pow(Math.abs(c), e) + Math.pow(Math.abs(s), e), 1 / e);
    const y = y0 + (y1 - y0) * t;
    const low = 1 - t;
    const nse = fbm3(c * 2.2 + seed * 0.07, y * 2.4, s * 2.2, seed, 3);
    let k = inTop + (flare * low * low) + wobble * (0.35 + 0.65 * low) * nse;
    k = Math.min(0.992, Math.max(0.9, k));
    return [c * rr * k, y, s * rr * k, (i / nTheta) * 4, y * 0.5];
  };
  return gridMesh(nTheta, rows, P, { wrapU: true, fixU: 4, flip: true });
}

function skirt(ctx, variant) {
  return rockRing(ctx, { y0: -SLAB, y1: -0.13, seed: hashU(sseed(ctx), variant, 5) % 9973, inTop: 0.962, wobble: 0.028, flare: 0.026 });
}

/** Hidden core under the floor top (the rocky skirt in floorTop carries the look and the variety). */
export function slab(ctx) {
  const a = 0.93;
  return { trim: box(-a, a, -SLAB, -ctx.params.floorSink - 0.02, -a, a) };   // triplanar rock (the riser paint read as static at basin edges)
}

export function riser(ctx) {
  const ring = rockRing(ctx, { y0: 0, y1: 1.0, seed: sseed(ctx) * 3 + 1, inTop: 0.955, wobble: 0.035, flare: 0.015, rows: 6 });
  const top = box(-0.9, 0.9, 0.9, 0.995, -0.9, 0.9);
  return { trim: merge([clean(ring), top]) };
}

// ---------------------------------------------------------------------------------------------
// doors: natural squeezes

function rockLintel(ctx, { za, zb, seed, y = 1.62 }) {
  const zc = (za + zb) / 2, rz = (zb - za) / 2 + 0.08;
  const parts = [];
  parts.push(boulder({ cx: 0, cy: y + 0.14, cz: zc, rx: 0.78, ry: 0.32, rz, seed, amp: 0.16, nTheta: 14, nT: 9 }));
  parts.push(boulder({ cx: -0.25, cy: y + 0.32, cz: zc + 0.03, rx: 0.42, ry: 0.28, rz: rz * 0.9, seed: seed + 3, amp: 0.2, nTheta: 10, nT: 7 }));
  parts.push(boulder({ cx: 0.3, cy: y + 0.28, cz: zc - 0.03, rx: 0.38, ry: 0.3, rz: rz * 0.92, seed: seed + 5, amp: 0.2, nTheta: 10, nT: 7 }));
  return parts;
}

function jambs(ctx, { za, zb, seed, h = 1.75 }) {
  const zc = (za + zb) / 2, rz = (zb - za) / 2 + 0.06;
  const parts = [];
  for (const sx of [-1, 1]) {
    parts.push(boulder({ cx: sx * 0.68, cy: h * 0.35, cz: zc, rx: 0.24, ry: h * 0.55, rz, seed: seed + (sx > 0 ? 11 : 17), amp: 0.14, nTheta: 12, nT: 9, flatBelow: -0.4 }));
    parts.push(boulder({ cx: sx * 0.62, cy: 0.08, cz: zc + 0.1 * sx, rx: 0.16, ry: 0.14, rz: 0.18, seed: seed + (sx > 0 ? 21 : 27), amp: 0.2, nTheta: 9, nT: 6, flatBelow: -0.05 }));
  }
  return parts;
}

export function doorFrame(ctx, { type, sides, locked, height = 2 }) {
  if (!ctx.surface('trim')) return block.doorFrame(ctx, { type, sides, locked, height });
  const [za, zb] = sides === 2 ? [-WALL_T + 0.02, WALL_T - 0.02] : [0.02, WALL_T - 0.02];
  const seed = hashU(sseed(ctx), sides, type === 'arch' ? 1 : 2) % 9973;
  if (type === 'arch' || type === 'secret') {
    const trim = [...jambs(ctx, { za, zb, seed }), ...rockLintel(ctx, { za, zb, seed })];
    return { trim: merge(trim.map(g => clean(g))) };
  }
  // a timber door or gate set into a rock squeeze: block's leaf hardware, rough rock around it
  const base = block.doorFrame(ctx, { type, sides, locked, height });
  delete base.trim;
  const half = ctx.params.opening / 2 + 0.02;
  const wood = [chamferBox(-half - 0.08, half + 0.08, ctx.params.doorH, ctx.params.doorH + 0.15, za + 0.04, zb - 0.04, 0.02)];
  for (const sx of [-1, 1]) wood.push(chamferBox(sx * half - 0.06, sx * half + 0.06, 0, ctx.params.doorH, za + 0.08, zb - 0.08, 0.015));
  const trim = [...jambs(ctx, { za, zb, seed }), ...rockLintel(ctx, { za, zb, seed, y: ctx.params.doorH + 0.08 })];
  return { ...base, wood: merge([...(base.wood ? [base.wood] : []), ...wood]), trim: merge(trim.map(g => clean(g))) };
}

// ---------------------------------------------------------------------------------------------
// stairs: rough-hewn ramp of uneven steps between rocky cheeks

export function stairs(ctx, { variant = 0 }) {
  const r = stream(sseed(ctx), variant, 7);
  const trim = [];
  const a = 0.95;
  for (let k = 0; k < 4; k++) {
    const zHi = a - 0.5 * k + (k ? 0.03 : 0), zLo = Math.max(-a, a - 0.5 * (k + 1) - 0.02);
    const top = k === 3 ? 1.0 : 0.25 * (k + 1) + r.range(-0.03, 0.02);
    // each step is two or three hewn blocks of slightly different height and front line
    const nb = r.int(2, 3);
    let x0 = -0.78;
    for (let b = 0; b < nb; b++) {
      const x1 = b === nb - 1 ? 0.78 : x0 + (1.56 / nb) * r.range(0.8, 1.2);
      const t = top + r.range(-0.025, 0.015);
      const g = chamferBox(x0 - 0.01, x1 + 0.01, -SLAB, t, zLo, zHi - r.range(0, 0.06), 0.045, [k * 0.37, b * 0.21, 0]);
      xf(g, { rz: r.range(-0.03, 0.03), rx: r.range(-0.02, 0.02) });
      trim.push(g);
      x0 = x1;
    }
  }
  // cheeks: rising rock masses along both sides
  for (const sx of [-1, 1]) {
    for (let q = 0; q < 3; q++) {
      const zc = 0.62 - q * 0.66, cy = 0.15 + q * 0.32;
      trim.push(boulder({ cx: sx * 0.9, cy, cz: zc, rx: 0.17, ry: 0.42 + q * 0.12, rz: 0.42, seed: hashU(sseed(ctx), variant, q, sx + 5) % 9973, amp: 0.18, nTheta: 10, nT: 8, flatBelow: -0.5 }));
    }
  }
  return { trim: merge(trim.map(g => clean(g))) };
}

// ---------------------------------------------------------------------------------------------
// bridges: a natural stone span (lava) or rope-and-plank (cavern, ice)

export function bridge(ctx, { deck = 'stone', variant = 0 }) {
  const r = stream(sseed(ctx), variant, 9);
  if (deck === 'wood') {
    const wood = [];
    const n = 8, L = 2.04, step = L / n;
    for (let k = 0; k < n; k++) {
      const j = r();
      const z0 = -L / 2 + k * step + 0.016, z1 = z0 + step - 0.03;
      const g = chamferBox(-0.56 - j * 0.07, 0.56 + (1 - j) * 0.07, -0.07, 0.0, z0, z1, 0.012, [0, 0, k * 0.29]);
      xf(g, { rz: (j - 0.5) * 0.06, ry: (r() - 0.5) * 0.08, y: -0.01 * r() });
      wood.push(g);
    }
    // stakes at the tile ends and sagging rope rails, plus the two ropes the planks are lashed to
    const rope = [];
    for (const sx of [-1, 1]) {
      for (const z of [-0.97, 0.97]) wood.push(xf(cylinder(0.035, -0.25, 0.48, 6), { x: sx * 0.66, z, rz: sx * 0.08 }));
      rope.push(ropeTube([[sx * 0.69, 0.44, -0.97], [sx * 0.68, 0.33, 0], [sx * 0.69, 0.44, 0.97]]));
      rope.push(ropeTube([[sx * 0.46, -0.075, -1.02], [sx * 0.46, -0.1, 0], [sx * 0.46, -0.075, 1.02]], 0.026));
    }
    return { wood: merge([...wood.map(g => clean(g)), ...rope]) };
  }
  // stone: one lumpy slab of rock with a flat walking top and an arched belly
  const seed = hashU(sseed(ctx), variant, 10) % 9973;
  const slabG = lump({ rx: 0.66, rz: 1.1, seed, amp: 0.06, freq: 1.2, nTheta: 24, nT: 8, sq: 7,
    shape: t => {
      // rounded belly, straight sides, then a flat walking top that keeps the full width
      if (t < 0.5) return [0.92 * Math.sin(t / 0.5 * Math.PI / 2), -0.42 + 0.3 * t / 0.5];
      if (t < 0.85) return [1, -0.12 + 0.11 * (t - 0.5) / 0.35];
      return [1 - (t - 0.85) / 0.15, -0.004];
    },
    squash: (x, y, z) => {
      // the belly arches up in the middle of the span
      const arch = y < -0.1 ? 0.18 * Math.max(0, 1 - (z * z) / 1.0) : 0;
      return [x, y + arch * (y < -0.1 ? 1 : 0), z];
    } });
  const trim = [slabG];
  for (const sx of [-1, 1]) {
    const z = r.range(-0.6, 0.6);
    trim.push(boulder({ cx: sx * 0.58, cy: 0.02, cz: z, rx: 0.12, ry: 0.1, rz: 0.16, seed: seed + (sx > 0 ? 1 : 2), amp: 0.2, nTheta: 8, nT: 6, flatBelow: -0.1 }));
  }
  return { trim: merge(trim.map(g => clean(g))) };
}

function ropeTube(pts, radius = 0.02) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
  return clean(new THREE.TubeGeometry(curve, 12, radius, 5, false));
}

/** Basin bed as block's, with its sides in the triplanar rock (the riser paint read as static at pool edges). */
export function basinBed(ctx, o) {
  const r = block.basinBed(ctx, o);
  return { liquidBed: r.liquidBed, trim: r.riser };
}

export const rock = {
  id: 'rock',
  params: PARAMS,
  postVariants: 3,
  // cave pools are dark still water (liquids.js 'cave'), not the dungeon's rippling cistern water
  liquidMaterial: { [LIQ.WATER]: 'cave' },
  floorTop, slab, riser, wall, post, doorFrame, stairs, bridge, basinBed,
};
export default rock;
