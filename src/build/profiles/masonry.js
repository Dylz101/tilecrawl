// Shared geometry for the masonry profiles (brick for sewer, slab for tomb). Not a profile itself
// (it is not listed in list.js). Everything returns BufferGeometry with position, normal and uv in
// the frames described in notes/build.md.
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { gridSurface, merge, clean, boxUV, extrudeOutline, box } from '../geom.js';
import { WALL_T } from '../../shared/constants.js';

const clamp01 = v => Math.max(0, Math.min(1, v));

/** Low-passed height sampler (as block.js): a coarse grid cannot follow a mortar line. */
function sampler(surface, variant, f) {
  return (u, v) => {
    let acc = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const w = (a ? 1 : 2) * (b ? 1 : 2);
      acc += w * surface.heightAt(variant, clamp01(u + a * f), clamp01(v + b * f));
    }
    return acc / 16;
  };
}

/**
 * Wall-atlas slab with displaced faces whose planes may lean with height (a battered wall), a flat
 * top at H and closed ends. zIn(y) is where the inner face's stone peaks stand, zOut(y) where the
 * outer face's peaks stand (outer stones bulge toward -z by `backK` of the relief).
 */
export function faceSlab(ctx, { s0 = -1, s1 = 1, H, vIn, vOut, zIn = () => WALL_T, zOut = () => 0, segU, segV, backK = 0.35, y0 = null, inK = 1, offIn = null, offOut = null }) {
  const P = ctx.params;
  const yb = y0 ?? -P.embed;
  const surf = ctx.surface('wall');
  if (!surf) return box(s0, s1, yb, H, zOut(0), zIn(0));
  const R = surf.relief;
  const nu = Math.max(2, Math.round(segU * (s1 - s0) / 2));
  const f = 0.3 / Math.max(8, segU);
  const hIn0 = sampler(surf, vIn, f), hOut0 = sampler(surf, vOut, f);
  const hIn = offIn ? (u, v) => hIn0(u, v) + offIn(u, v) : hIn0;
  const hOut = offOut ? (u, v) => hOut0(u, v) + offOut(u, v) : hOut0;
  const rIn = surf.uvRect(vIn), rOut = surf.uvRect(vOut);
  const uOf = s => (s + 1) / 2;
  const topV = 0.98;
  const bands = H > 2.5 ? [{ ya: yb, yb: H - 2, off: H - 4 }, { ya: H - 2, yb: H, off: H - 2 }] : [{ ya: yb, yb: 0, off: -2 }, { ya: 0, yb: H, off: 0 }];
  const sAt = i => s0 + (s1 - s0) * i / nu;
  const zi = (u, v, y) => zIn(y) - R * inK + inK * hIn(u, v);
  const zo = (u, v, y) => zOut(y) - 0.02 + backK * (R - hOut(u, v));
  const pieces = [];
  for (const B of bands) {
    if (B.yb <= B.ya + 1e-4) continue;
    const nv = Math.max(2, Math.round(segV * (B.yb - B.ya) / 2));
    const vAt = y => Math.min(topV, Math.max(0, (y - B.off) / 2));
    for (const inner of [true, false]) {
      const r = inner ? rIn : rOut;
      pieces.push(gridSurface(nu, nv, (i, j) => {
        const s = sAt(i), y = B.ya + (B.yb - B.ya) * j / nv, v = vAt(y);
        const u = inner ? uOf(s) : 1 - uOf(s);
        const z = inner ? zi(u, v, y) : zo(u, v, y);
        return [s, y, z, r.u0 + u * (r.u1 - r.u0), r.v0 + v * (r.v1 - r.v0)];
      }, !inner));
    }
  }
  const vTop = Math.min(topV, (H - bands[bands.length - 1].off) / 2);
  // flat top cap textured from the top course of the inner cell
  pieces.push(gridSurface(nu, 1, (i, k) => {
    const s = sAt(i), u = uOf(s);
    const z = k === 0 ? zi(u, vTop, H) : zo(1 - u, vTop, H);
    return [s, H, z, rIn.u0 + u * (rIn.u1 - rIn.u0), rIn.v0 + (vTop - 0.2 * k) * (rIn.v1 - rIn.v0)];
  }));
  // end caps
  for (const end of [0, 1]) {
    const s = end ? s1 : s0, u = uOf(s);
    const ny = 8;
    pieces.push(gridSurface(1, ny, (i, j) => {
      const y = yb + (H - yb) * j / ny;
      const v = clamp01(Math.min(topV, ((y % 2) + 2) % 2 / 2));
      const z = i === 0 ? zi(u, v, y) : zo(1 - u, v, y);
      return [s, y, z, rIn.u0 + (0.4 + 0.1 * i) * (rIn.u1 - rIn.u0), rIn.v0 + v * (rIn.v1 - rIn.v0)];
    }, end === 0));
  }
  return merge(pieces);
}

/**
 * Extrude a cross-section drawn in (z, y) along local x from x0 to x1 (mouldings, copings, kerbs).
 * Box UVs in the piece frame so collinear pieces continue the texture.
 */
export function railX(profile, x0, x1, bevel = 0, { alongProfile = false } = {}) {
  const g = extrudeOutline(profile, null, -x1, -x0, bevel);
  g.rotateY(-Math.PI / 2);     // extrusion depth -> world x, outline x -> world z
  const out = boxUV(clean(g));
  if (alongProfile) profileUV(out);
  return out;
}

/**
 * Curved mouldings: box projection stretches the texture into streaks and seams where a curve turns
 * past 45 degrees. Map u along the rail and v along the profile (height plus depth) instead.
 */
function profileUV(g) {
  const p = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    if (Math.abs(nrm.getX(k)) > 0.7) uv.setXY(k, z * 0.5, y * 0.5);
    else uv.setXY(k, x * 0.5, (y + Math.abs(z - 0.24)) * 0.5);
  }
  uv.needsUpdate = true;
}

/** Extrude an outline in (x, y) through z0..z1 (frame infill, voussoirs, jambs), box UVs. */
export function slabXY(points, z0, z1, bevel = 0, holes = null) {
  return extrudeOutline(points, holes, z0, z1, bevel);
}

/** Elliptic arc points from angle a0 to a1 (radians), centre (cx, cy), radii rx, ry. */
export function arc(cx, cy, rx, ry, a0, a1, n) {
  const pts = [];
  for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
  return pts;
}

/**
 * Points on a tileable surface where a stone (brick) face is highest: UVs sampled around one of
 * these read as one solid brick colour instead of a slice of brick-and-mortar texture.
 */
const spotCache = new WeakMap();
export function stoneSpots(surface, n = 24) {
  if (!surface) return [[0.5, 0.5]];
  if (spotCache.has(surface)) return spotCache.get(surface);
  const G = 48, cand = [];
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const u = (i + 0.5) / G, v = (j + 0.5) / G;
    let lo = Infinity;
    // the lowest height in a small ring: high only well inside a stone face
    for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) lo = Math.min(lo, surface.heightAt(0, u + a * 0.025, v + b * 0.025));
    cand.push([lo, u, v]);
  }
  cand.sort((a, b) => b[0] - a[0]);
  const out = [];
  for (const c of cand) {
    if (out.length >= n) break;
    if (out.every(o => Math.hypot(o[0] - c[1], o[1] - c[2]) > 0.09)) out.push([c[1], c[2]]);
  }
  if (!out.length) out.push([0.5, 0.5]);
  spotCache.set(surface, out);
  return out;
}

/** Replace a geometry's UVs with a tiny patch around (u, v) so it shows one flat colour. */
export function solidUV(g, u, v, s = 0.02) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let k = 0; k < p.count; k++) { uv[k * 2] = u + (p.getX(k) + p.getZ(k)) * s; uv[k * 2 + 1] = v + p.getY(k) * s; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Deterministic 0..1 hash for per-variant shape jitter. */
export function jit(a, b = 0) {
  let h = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x2545, 0xc2b2ae35);
  h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2d); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/** Collect {slot: [geoms]} into {slot: merged}. */
export function finish(out) {
  const res = {};
  for (const k in out) { const m = merge(out[k].filter(Boolean).map(g => clean(g))); if (m) res[k] = m; }
  return res;
}

// =============================================================================================
// Stonework (graphics phase 3): walls built from stones whose edges agree with the painted joints.

const smooth01 = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const median = a => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };

/** Centres of the runs where f[i] < thr (indices / n in 0..1); with `wrap`, a run over the ends is one run. */
function runs(f, thr, wrap) {
  const n = f.length, out = [];
  let i = 0;
  while (i < n) {
    if (f[i] >= thr) { i++; continue; }
    let j = i; while (j < n && f[j] < thr) j++;
    out.push([i, j - 1]); i = j;
  }
  if (wrap && out.length > 1 && out[0][0] === 0 && out[out.length - 1][1] === n - 1) {
    const a = out.shift(), b = out.pop();
    out.push([b[0], a[1] + n]);
  }
  return out.map(([a, b]) => (((a + b) / 2 + 0.5) / n) % 1);
}

const stoneCache = new WeakMap();
/**
 * The painted stone layout of one wall-atlas variant, read back from the height field: course
 * boundaries (v, 0 at the wall foot) and the joints (u) in every course. `stoneAt(u, v)` gives the
 * stone's id, its uv rectangle and the uv distance to its nearest edge. Geometry built from this
 * puts its seams exactly on the painted mortar lines.
 */
export function wallStones(surface, variant) {
  if (!surface) return null;
  let per = stoneCache.get(surface);
  if (!per) { per = new Map(); stoneCache.set(surface, per); }
  if (per.has(variant)) return per.get(variant);
  const h = (u, v) => surface.heightAt(variant, u, v);
  const NV = 96, NU = 48, NJ = 128;
  const prof = [];
  for (let j = 0; j < NV; j++) { let a = 0; for (let i = 0; i < NU; i++) a += h((i + 0.5) / NU, (j + 0.5) / NV); prof.push(a / NU); }
  const cs = runs(prof, median(prof) * 0.62, false).filter(c => c > 0.06 && c < 0.94);
  const courses = [0, ...cs, 1];
  const rows = [];
  for (let c = 0; c < courses.length - 1; c++) {
    const v0 = courses[c], v1 = courses[c + 1];
    const f = [];
    for (let i = 0; i < NJ; i++) {
      const u = (i + 0.5) / NJ;
      f.push(Math.min(h(u, v0 + 0.3 * (v1 - v0)), h(u, (v0 + v1) / 2), h(u, v0 + 0.7 * (v1 - v0))));
    }
    const lo = Math.min(...f), md = median(f);
    let J = runs(f, lo + 0.45 * (md - lo), true).sort((a, b) => a - b);
    // a joint within 3% of the cell edge is the cell border itself
    J = J.map(u => (u < 0.03 || u > 0.97 ? 0 : u));
    J = [...new Set(J.map(u => +u.toFixed(4)))].sort((a, b) => a - b);
    if (!J.length || J[0] !== 0) J.unshift(0);
    rows.push(J);
  }
  const stoneAt = (u, v) => {
    let c = 0;
    while (c < courses.length - 2 && v >= courses[c + 1]) c++;
    const J = rows[c];
    let k = J.length - 1;
    for (let q = 0; q < J.length - 1; q++) if (u >= J[q] && u < J[q + 1]) { k = q; break; }
    const u0 = J[k], u1 = k + 1 < J.length ? J[k + 1] : 1;
    const v0 = courses[c], v1 = courses[c + 1];
    return { id: c * 64 + k, course: c, u0, u1, v0, v1, edge: Math.min(u - u0, u1 - u, v - v0, v1 - v) };
  };
  const res = { courses, rows, stoneAt };
  per.set(variant, res);
  return res;
}

/**
 * Per-stone face offset in inches (proud > 0): each painted stone stands a little proud of or back
 * from the wall plane, ramping over `ramp` (uv) from its joints so the mortar stays where it is.
 */
export function stoneOffset(st, variant, amp, ramp = 0.03) {
  if (!st || !amp) return () => 0;
  return (u, v) => {
    const s = st.stoneAt(u, v);
    const r = jit(s.id + 1, variant * 31 + 7);
    const o = amp * (r * 2 - 1) + (r > 0.86 ? amp * 0.8 : 0);
    return o * smooth01(0, ramp, s.edge);
  };
}

/**
 * Bevelled stone: an axis-aligned block with chamfered edges, one corner optionally knocked off
 * (`chip` inches). Flat-shaded convex hull, so every bevel catches light.
 */
export function stoneBox(x0, x1, y0, y1, z0, z1, c = 0.03, chip = 0, chipCorner = 0) {
  c = Math.max(0.002, Math.min(c, (x1 - x0) / 2.4, (y1 - y0) / 2.4, (z1 - z0) / 2.4));
  const pts = [];
  let ci = 0;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
    const sx = x === x0 ? 1 : -1, sy = y === y0 ? 1 : -1, sz = z === z0 ? 1 : -1;
    let k = chip > 0 && ci === (chipCorner & 7) ? Math.min(chip, (x1 - x0) / 2.2, (y1 - y0) / 2.2, (z1 - z0) / 2.2) : 0;
    pts.push(new THREE.Vector3(x + sx * (c + k), y + sy * k * 0.7, z + sz * (c + k * 0.6)));
    pts.push(new THREE.Vector3(x + sx * k * 0.6, y + sy * (c + k), z + sz * (c + k * 0.6)));
    pts.push(new THREE.Vector3(x + sx * (c + k), y + sy * (c + k * 0.7), z + sz * k));
    ci++;
  }
  void cx; void cy; void cz;
  const g = clean(new ConvexGeometry(pts));
  return g;
}

/**
 * Map a stone's faces onto one painted stone of an atlas cell: each face (by its dominant normal)
 * spans the stone rectangle `rect` (cell uv) across the block's bounds, so the painted bevel and
 * joint margin land on the geometric edges.
 */
export function rectUV(g, cellRect, rect, b) {
  const p = g.attributes.position, n = p.count;
  const uv = new Float32Array(n * 2);
  const du = cellRect.u1 - cellRect.u0, dv = cellRect.v1 - cellRect.v0;
  const a = new THREE.Vector3(), bb = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3();
  const fx = x => (x - b.x0) / (b.x1 - b.x0), fy = y => (y - b.y0) / (b.y1 - b.y0), fz = z => (z - b.z0) / (b.z1 - b.z0);
  // keep 4% of the rect as margin on each side: the painted stone's own bevel stays inside the face
  const U = t => cellRect.u0 + (rect.u0 + (rect.u1 - rect.u0) * (0.04 + 0.92 * clamp01(t))) * du;
  const V = t => cellRect.v0 + (rect.v0 + (rect.v1 - rect.v0) * (0.04 + 0.92 * clamp01(t))) * dv;
  for (let t = 0; t < n; t += 3) {
    a.fromBufferAttribute(p, t); bb.fromBufferAttribute(p, t + 1); c.fromBufferAttribute(p, t + 2);
    nn.subVectors(c, bb).cross(bb.clone().sub(a)).negate();
    const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z);
    for (let k = 0; k < 3; k++) {
      const x = p.getX(t + k), y = p.getY(t + k), z = p.getZ(t + k);
      let u, v;
      // tops and beds: keep the painted stone's proportions instead of stretching its face over the depth
      if (ay >= ax && ay >= az) { u = fx(x); v = 0.5 + (fz(z) - 0.5) * Math.min(1, ((b.z1 - b.z0) / (b.y1 - b.y0)) * ((rect.v1 - rect.v0) ? 1 : 1)); }
      else if (ax >= az) { u = nn.x > 0 ? 1 - fz(z) : fz(z); v = fy(y); }
      else { u = nn.z > 0 ? fx(x) : 1 - fx(x); v = fy(y); }
      uv[(t + k) * 2] = U(u); uv[(t + k) * 2 + 1] = V(v);
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** A painted stone rectangle to dress a block with: the k-th stone of the variant (cycled). */
export function pickRect(st, k, minW = 0) {
  const all = [];
  for (let c = 0; c < st.courses.length - 1; c++) {
    const J = st.rows[c];
    for (let q = 0; q < J.length; q++) {
      const u0 = J[q], u1 = q + 1 < J.length ? J[q + 1] : 1;
      if (u1 - u0 >= minW) all.push({ u0, u1, v0: st.courses[c], v1: st.courses[c + 1] });
    }
  }
  if (!all.length) return { u0: 0.1, u1: 0.9, v0: 0.1, v1: 0.9 };
  return all[((k % all.length) + all.length) % all.length];
}

/**
 * One dressed stone in the wall atlas: block bounds, chamfer, chip, painted rect, then an optional
 * small rotation (rx, ry, rz) about its own centre.
 */
export function atlasStone(surface, variant, rect, b, { c = 0.03, chip = 0, corner = 0, rx = 0, ry = 0, rz = 0 } = {}) {
  const g = stoneBox(b.x0, b.x1, b.y0, b.y1, b.z0, b.z1, c, chip, corner);
  if (surface) rectUV(g, surface.uvRect(variant), rect, b);
  else boxUV(g);
  if (rx || ry || rz) {
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, cz = (b.z0 + b.z1) / 2;
    g.translate(-cx, -cy, -cz);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
    g.translate(cx, cy, cz);
  }
  return g;
}

/**
 * A wall's top course as separate cap stones, cut at the painted joints of the inner face's top
 * course: varying height and overhang, bevelled and chipped, real gaps, and (by `damage`) a few
 * missing, cracked or knocked askew. Spans local x s0..s1, z zOut..zIn, sits on y0, nominal top y1.
 */
export function capStones(ctx, { surface, variant, st, s0 = -1, s1 = 1, y0, y1, zIn, zOut, rough = 1, damage = 1, gap = 0.016, overIn = 0.03, overOut = 0.015, slot = 'wall', minLen = 0.22 }) {
  const out = [];
  const top = st.rows[st.rows.length - 1];
  const vr0 = st.courses[st.courses.length - 2], vr1 = 1;
  // joints in local s (inner face: u = (s + 1) / 2), clipped to the run
  const J = [];
  for (const u of top) { const s = u * 2 - 1; if (s > s0 + minLen && s < s1 - minLen) J.push(s); }
  const cuts = [s0, ...J, s1];
  const H = y1 - y0;
  for (let k = 0; k < cuts.length - 1; k++) {
    const a = cuts[k] + (k ? gap / 2 : 0.002), b = cuts[k + 1] - (k < cuts.length - 2 ? gap / 2 : 0.002);
    const r = q => jit(variant * 97 + k * 13 + 5, q);
    const u0 = (cuts[k] + 1) / 2, u1 = (cuts[k + 1] + 1) / 2;
    const rect = { u0: Math.max(0, u0), u1: Math.min(1, u1), v0: vr0, v1: vr1 };
    if (r(1) < 0.07 * damage && b - a < 1.2) {
      // missing: a low broken stub, or nothing
      if (r(9) < 0.5) out.push(atlasStone(surface, variant, rect, { x0: a, x1: b, y0, y1: y0 + H * 0.28, z0: zOut + 0.03, z1: zIn - 0.02 }, { c: 0.02, chip: 0.06, corner: (r(10) * 8) | 0 }));
      continue;
    }
    const hh = H * (0.9 + 0.2 * r(2) * rough) + (r(3) > 0.8 ? 0.04 * rough : 0);
    const oi = overIn * (0.25 + 0.75 * r(4)), oo = overOut * r(5);
    const c = 0.024 + 0.03 * r(6) * rough, chip = r(7) > 0.45 ? (0.03 + 0.07 * r(8)) * rough : 0;
    const askew = r(11) < 0.1 * damage;
    const rot = { rx: (r(12) - 0.5) * 0.04 * rough, rz: (r(13) - 0.5) * 0.04 * rough, ry: askew ? (r(14) - 0.5) * 0.16 : 0 };
    const zs = askew ? (r(15) - 0.5) * 0.04 : 0;
    const box3 = (x0, x1, hgt) => ({ x0, x1, y0: y0 - 0.004, y1: y0 + hgt, z0: zOut - oo + zs, z1: zIn + oi + zs });
    if (r(16) < 0.12 * damage && b - a > 0.55) {
      // cracked through: two pieces with a gap, each settled differently
      const m = a + (b - a) * (0.35 + 0.3 * r(17));
      out.push(atlasStone(surface, variant, { ...rect, u1: (m + 1) / 2 }, box3(a, m - 0.009, hh), { c, chip, corner: (r(18) * 8) | 0, ...rot, rz: rot.rz + 0.025 }));
      out.push(atlasStone(surface, variant, { ...rect, u0: (m + 1) / 2 }, box3(m + 0.009, b, hh - 0.015), { c, corner: (r(19) * 8) | 0, ...rot, rz: rot.rz - 0.03 }));
      continue;
    }
    out.push(atlasStone(surface, variant, rect, box3(a, b, hh), { c, chip, corner: (r(20) * 8) | 0, ...rot }));
  }
  return out;
}

/**
 * Corner / joint post as quoins: courses at the wall's painted course heights, each course split
 * into a long and a short stone whose joint swaps side from course to course, worn arrises, a few
 * chips, faces a little proud of the walls. Below the floor a plain block (hidden by the slabs).
 */
export function quoinPost(ctx, { w, d, top, variant, surface, st, coursesY = null, rough = 1, proud = 0.012, split = true, below = -0.505, slot = 'wall' }) {
  const hw = w / 2, hd = d / 2;
  const out = [];
  // course boundaries in y: the painted courses repeated every 2 inches from the floor (y = 0)
  let ys = coursesY;
  if (!ys) {
    ys = [];
    for (let base = 0; base < top; base += 2) for (let c = 0; c < st.courses.length - 1; c++) ys.push(base + st.courses[c] * 2);
    ys = ys.filter(y => y < top - 0.18);
    ys.push(top);
  }
  out.push(box(-hw + 0.002, hw - 0.002, below, ys[0] + 0.01, -hd + 0.002, hd - 0.002));
  const longX = w >= d;
  for (let k = 0; k < ys.length - 1; k++) {
    const r = q => jit(variant * 53 + k * 7 + Math.round(w * 100) + Math.round(d * 37), q);
    const y0 = ys[k] + 0.004, y1 = ys[k + 1] - (k < ys.length - 2 ? 0.004 : 0);
    const p = proud * (0.5 + r(1));
    const B = { x0: -hw - p, x1: hw + p, y0, y1: k === ys.length - 2 ? y1 + 0.02 * r(9) * rough : y1, z0: -hd - p, z1: hd + p };
    const c = 0.02 + 0.035 * r(2) * rough;
    const L = longX ? w : d;
    const pieces = [];
    if (split && L > 0.55) {
      const f = (k % 2 ? 0.64 : 0.36) + (r(3) - 0.5) * 0.08;
      const m = -L / 2 + L * f;
      if (longX) { pieces.push({ ...B, x1: m - 0.006 }, { ...B, x0: m + 0.006 }); }
      else { pieces.push({ ...B, z1: m - 0.006 }, { ...B, z0: m + 0.006 }); }
    } else pieces.push(B);
    pieces.forEach((b, i) => {
      const chip = r(4 + i) > 0.55 ? (0.03 + 0.05 * r(6 + i)) * rough : 0;
      const rect = st ? pickRect(st, variant * 5 + k * 3 + i, 0.18) : null;
      if (slot === 'wall' && surface) out.push(atlasStone(surface, variant, rect, b, { c, chip, corner: (r(8 + i) * 8) | 0 }));
      else out.push(boxUV(stoneBox(b.x0, b.x1, b.y0, b.y1, b.z0, b.z1, c, chip, (r(8 + i) * 8) | 0)));
    });
  }
  return out;
}

/** Quality switches for the stonework (ctx.stonework); defaults to the cheapest when absent. */
export function stoneQ(ctx) {
  return ctx.stonework || { level: 'low', quoins: false, split: false, offsets: false, caps: true, floors: false };
}
