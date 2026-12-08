// Shared modelling helpers for procedural prop meshes (props-a and props-b).
//
// Conventions every helper follows, so parts can be mixed freely:
// - Units are inches, +Y up, +Z is the prop's front (SPEC section 4).
// - Every primitive returns a NON-INDEXED BufferGeometry with `position`, `normal` and `uv`.
//   UVs are box-mapped in the primitive's own local frame at 1 UV unit = 2 inches, before it is
//   moved, so planks keep their grain along their long axis (local X) after rotation. Only rigid
//   transforms (translate, rotate, uniform scale via `xf`) should be applied afterwards.
// - Primitives are centred on the origin unless the JSDoc says otherwise (lathe profiles and
//   `flame` start at y = 0).
// - Collect parts with `makeParts()`, then `finish()` merges them per material slot and bakes the
//   `color` attribute (vertex shading; white = neutral, kept in about 0.55..1.15).
// - Randomness: always `propRng(type, variant, label)`; never Math.random.
import * as THREE from 'three';
import { makeRng } from '../../shared/rng.js';

/** UV units per inch: 1 UV unit = 2 inches. */
export const UV_PER_INCH = 0.5;
/** Thinnest feature allowed on a miniature, in inches. */
export const MIN_T = 0.05;
/** Slots that are self-lit and get flat neutral vertex colour instead of baked shading. */
export const UNSHADED_SLOTS = new Set(['flame', 'glow', 'crystal']);

// ---------------------------------------------------------------------------------------------
// detail levels (v2). Builders read the current level through lod()/segs(); lib.js sets it.
let DETAIL = 'high';
/** Detail level names, finest first. */
export const DETAIL_LEVELS = ['high', 'medium', 'low'];
/** Current detail level ('high' unless inside withDetail). */
export function getDetail() { return DETAIL; }
/** Run fn with the detail level set to level (restored afterwards, even on throw). */
export function withDetail(level, fn) {
  const prev = DETAIL; DETAIL = DETAIL_LEVELS.includes(level) ? level : 'high';
  try { return fn(); } finally { DETAIL = prev; }
}
/** Pick the value for the current detail level. */
export function lod(high, medium, low) { return DETAIL === 'high' ? high : DETAIL === 'medium' ? medium : low; }
/** Scale a v1 segment count for the current level (high ~2.2x, medium ~1.3x, low ~0.75x), min 3. */
export function segs(n) { return Math.max(3, Math.round(n * lod(2, 1.2, 0.7))); }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

// ---------------------------------------------------------------------------------------------
// randomness

/** Seeded stream for one prop variant; label separates independent sub-streams. */
export function propRng(type, variant, label = '') {
  return makeRng(`prop/${type}/${variant}${label ? '/' + label : ''}`);
}

/** Cheap deterministic hash of three floats to [0,1), for position-keyed jitter that must not depend on call order. */
export function hash3(x, y, z) {
  let h = Math.imul(Math.round(x * 1000) | 0, 73856093) ^ Math.imul(Math.round(y * 1000) | 0, 19349663) ^ Math.imul(Math.round(z * 1000) | 0, 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 3D value noise in [-1,1] built on hash3 (for lumps and wobble). */
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const h = (a, b, c) => hash3(xi + a, yi + b, zi + c);
  const l = (a, b, t) => a + (b - a) * t;
  return 2 * l(l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v),
    l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v), w) - 1;
}

// ---------------------------------------------------------------------------------------------
// geometry plumbing

/** Make a geometry non-indexed and drop everything except position/normal/uv (computes normals if missing). */
export function clean(g, { flat = false } = {}) {
  let out = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') out.deleteAttribute(k);
  if (flat || !out.attributes.normal) out.computeVertexNormals();
  if (out !== g) g.dispose();
  return out;
}

/** Box-map UVs per triangle from its face normal, in the geometry's current frame, at 1 UV = 2 in; `off` shifts the texture. */
export function boxUV(g, off = [0, 0]) {
  const p = g.attributes.position.array, n = p.length / 3;
  const uv = new Float32Array(n * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < n; t += 3) {
    a.fromArray(p, t * 3); b.fromArray(p, t * 3 + 3); c.fromArray(p, t * 3 + 6);
    b.sub(a); c.sub(a); b.cross(c);
    const ax = Math.abs(b.x), ay = Math.abs(b.y), az = Math.abs(b.z);
    for (let k = 0; k < 3; k++) {
      const i = (t + k) * 3;
      const x = p[i], y = p[i + 1], z = p[i + 2];
      let u, v;
      if (ay >= ax && ay >= az) { u = x; v = z; }          // top/bottom: grain along X
      else if (ax >= az) { u = z; v = y; }                 // left/right
      else { u = x; v = y; }                               // front/back
      uv[(t + k) * 2] = u * UV_PER_INCH + off[0];
      uv[(t + k) * 2 + 1] = v * UV_PER_INCH + off[1];
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Rigid transform in place: {x,y,z} translate, {rx,ry,rz} Euler radians (XYZ order), {s} uniform scale. Returns g. */
export function xf(g, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, order = 'XYZ' } = {}) {
  _e.set(rx, ry, rz, order); _q.setFromEuler(_e);
  _m.compose(_v.set(x, y, z), _q, _s.set(s, s, s));
  g.applyMatrix4(_m);
  return g;
}

/** Apply a non-uniform scale (UVs are NOT recomputed; use only for small squash/stretch). Returns g. */
export function squash(g, sx = 1, sy = 1, sz = 1) { g.scale(sx, sy, sz); return g; }

/** Concatenate non-indexed geometries that share attributes (position/normal/uv[/color]) into one. */
export function merge(geoms) {
  geoms = geoms.filter(Boolean);
  const names = ['position', 'normal', 'uv', 'color'].filter(k => geoms.every(g => g.attributes[k]));
  const out = new THREE.BufferGeometry();
  for (const k of names) {
    const size = geoms[0].attributes[k].itemSize;
    let len = 0; for (const g of geoms) len += g.attributes[k].array.length;
    const arr = new Float32Array(len); let o = 0;
    for (const g of geoms) { arr.set(g.attributes[k].array, o); o += g.attributes[k].array.length; }
    out.setAttribute(k, new THREE.BufferAttribute(arr, size));
  }
  return out;
}

/** Triangle count of a geometry or of a parts array [{geometry}]. */
export function triCount(x) {
  if (Array.isArray(x)) return x.reduce((s, p) => s + triCount(p.geometry), 0);
  return (x.index ? x.index.count : x.attributes.position.count) / 3;
}

/** Bounding box {min:[x,y,z], max:[x,y,z]} of a parts array [{geometry}]. */
export function partsBounds(parts) {
  const b = new THREE.Box3();
  for (const p of parts) { p.geometry.computeBoundingBox(); b.union(p.geometry.boundingBox); }
  return { min: b.min.toArray(), max: b.max.toArray() };
}

/** Offset each vertex by f(x,y,z) -> [dx,dy,dz] (seed via closure), then recompute flat normals. Returns g. */
export function displace(g, f, { flat = true } = {}) {
  const p = g.attributes.position.array;
  // group by quantised position so shared corners of a non-indexed mesh move together (no cracks)
  const cache = new Map();
  for (let i = 0; i < p.length; i += 3) {
    const key = `${Math.round(p[i] * 1e4)},${Math.round(p[i + 1] * 1e4)},${Math.round(p[i + 2] * 1e4)}`;
    let d = cache.get(key);
    if (!d) { d = f(p[i], p[i + 1], p[i + 2]); cache.set(key, d); }
    p[i] += d[0]; p[i + 1] += d[1]; p[i + 2] += d[2];
  }
  g.attributes.position.needsUpdate = true;
  if (flat) g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------------------------
// primitives (all centred, all box-UV'd in local space)

function fromIndexed(geo, flat) { return boxUV(clean(geo, { flat })); }

/** Plain box w x h x d centred on the origin (12 tris). */
export function box(w, h, d) { return fromIndexed(new THREE.BoxGeometry(w, h, d), false); }

/**
 * Bevelled box, centred, bevel size c on every edge, smooth weighted normals so edges catch a
 * highlight. High: rounded edges (2-3 segments); medium: 44-tri chamfer; low: chamfer, or a plain box for tiny parts.
 */
export function chamferBox(w, h, d, c = 0.03) {
  const big = Math.max(w, h, d);
  if (DETAIL === 'high') return roundedBox(w, h, d, c, big > 0.4 ? 2 : big > 0.1 ? 1 : 1);
  if (DETAIL === 'low' && big < 0.4) return box(w, h, d);
  return smoothNormals(chamferBoxFlat(w, h, d, c), 50);
}

/**
 * Rounded box: edges and corners are quarter-round of radius r with s segments, faces stay flat;
 * div = [nx, ny, nz] extra subdivisions of the flat spans (for bending or noise). Analytic normals.
 */
export function roundedBox(w, h, d, r = 0.03, s = 2, div = [1, 1, 1]) {
  const H = [w / 2, h / 2, d / 2];
  r = Math.max(1e-4, Math.min(r, H[0] * 0.95, H[1] * 0.95, H[2] * 0.95));
  const coords = (a) => {
    const inner = H[a] - r, out = [];
    for (let i = s; i >= 1; i--) out.push(-(inner + r * Math.tan(i / s * Math.PI / 4)));
    for (let i = 0; i <= div[a]; i++) out.push(-inner + 2 * inner * i / div[a]);
    for (let i = 1; i <= s; i++) out.push(inner + r * Math.tan(i / s * Math.PI / 4));
    return out;
  };
  const C = [coords(0), coords(1), coords(2)];
  const pos = [], nor = [];
  const vert = (q) => {
    const c = q.map((v, a) => Math.max(-(H[a] - r), Math.min(H[a] - r, v)));
    let nx = q[0] - c[0], ny = q[1] - c[1], nz = q[2] - c[2];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    return [[c[0] + nx * r, c[1] + ny * r, c[2] + nz * r], [nx, ny, nz]];
  };
  // face axis n, in-plane axes (u, v) with u x v = +n
  const FACES = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
  for (const [n, u, v] of FACES) for (const sgn of [1, -1]) {
    const cu = C[u], cv = C[v];
    for (let i = 0; i < cu.length - 1; i++) for (let j = 0; j < cv.length - 1; j++) {
      const corner = (ii, jj) => { const q = [0, 0, 0]; q[n] = sgn * H[n]; q[u] = cu[ii]; q[v] = cv[jj]; return vert(q); };
      const a = corner(i, j), b = corner(i + 1, j), c = corner(i + 1, j + 1), e = corner(i, j + 1);
      const tri = sgn > 0 ? [a, b, c, a, c, e] : [a, c, b, a, e, c];
      for (const [p, nn] of tri) { pos.push(...p); nor.push(...nn); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  return boxUV(g);
}

/** The v1 44-triangle flat chamfered box (kept for low-detail parts and as a base). */
export function chamferBoxFlat(w, h, d, c = 0.03) {
  c = Math.min(c, w * 0.45, h * 0.45, d * 0.45);
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const tris = [];
  const P = (sx, sy, sz, ix, iy, iz) => [sx * (hx - ix), sy * (hy - iy), sz * (hz - iz)];
  // each corner contributes 3 points: inset on two axes, flush on the third
  const corner = (sx, sy, sz) => ({ X: P(sx, sy, sz, 0, c, c), Y: P(sx, sy, sz, c, 0, c), Z: P(sx, sy, sz, c, c, 0) });
  const C = {};
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) C[`${sx}${sy}${sz}`] = corner(sx, sy, sz);
  const k = (sx, sy, sz) => C[`${sx}${sy}${sz}`];
  const quad = (a, b, cc, d) => { tris.push(a, b, cc, a, cc, d); };
  // faces
  for (const s of [-1, 1]) {
    quad(k(s, -1, -1).X, k(s, 1, -1).X, k(s, 1, 1).X, k(s, -1, 1).X);
    quad(k(-1, s, -1).Y, k(-1, s, 1).Y, k(1, s, 1).Y, k(1, s, -1).Y);
    quad(k(-1, -1, s).Z, k(1, -1, s).Z, k(1, 1, s).Z, k(-1, 1, s).Z);
  }
  // edges along X (between Y and Z faces), along Y, along Z
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) quad(k(-1, sy, sz).Y, k(1, sy, sz).Y, k(1, sy, sz).Z, k(-1, sy, sz).Z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) quad(k(sx, -1, sz).X, k(sx, 1, sz).X, k(sx, 1, sz).Z, k(sx, -1, sz).Z);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) quad(k(sx, sy, -1).X, k(sx, sy, 1).X, k(sx, sy, 1).Y, k(sx, sy, -1).Y);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) tris.push(k(sx, sy, sz).X, k(sx, sy, sz).Y, k(sx, sy, sz).Z);
  return fromTris(tris);
}

// Build a flat-shaded geometry from a triangle soup, fixing winding so every face points away from the centroid.
function fromTris(tris) {
  const pos = new Float32Array(tris.length * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < tris.length; i += 3) {
    a.fromArray(tris[i]); b.fromArray(tris[i + 1]); c.fromArray(tris[i + 2]);
    n.subVectors(b, a).cross(m.subVectors(c, a));
    m.addVectors(a, b).add(c);                       // centroid is the origin for convex helpers
    const flip = n.dot(m) < 0;
    const order = flip ? [0, 2, 1] : [0, 1, 2];
    for (let k = 0; k < 3; k++) pos.set(tris[i + order[k]], (i + k) * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return boxUV(g);
}

/** Chamfered box whose corners are randomly pushed in (chips) and faces tilted slightly: a hand-cut stone block. */
export function stoneBlock(w, h, d, rng, { c = 0.04, chip = 0.35, tilt = 0.02, tooled = 0.006 } = {}) {
  const dv = (len) => Math.max(1, Math.round(len / lod(0.22, 10, 10)));
  const g = DETAIL === 'high' ? roundedBox(w, h, d, c, Math.max(w, h, d) > 0.4 ? 2 : 1, [dv(w), dv(h), dv(d)]) 
    : DETAIL === 'low' ? box(w, h, d) : chamferBoxFlat(w, h, d, c);
  const to = rng.range(0, 40);
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const chipped = {};
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) chipped[`${sx}${sy}${sz}`] = rng.chance(chip) ? rng.range(0.4, 1) : 0;
  const tx = rng.range(-tilt, tilt), tz = rng.range(-tilt, tilt);
  return displace(g, (x, y, z) => {
    const sx = Math.sign(x) || 1, sy = Math.sign(y) || 1, sz = Math.sign(z) || 1;
    const amt = chipped[`${sx}${sy}${sz}`];
    // corner region only: weight by how close to the corner the vertex sits
    const near = Math.max(0, 1 - (Math.abs(hx - Math.abs(x)) + Math.abs(hy - Math.abs(y)) + Math.abs(hz - Math.abs(z))) / (c * 2.5));
    const k = amt * near * c * 1.6;
    // tooled faces: shallow chisel undulation, mostly along the face normal
    const tn = DETAIL === 'high' ? tooled * noise3(x * 9 + to, y * 9, z * 9 - to) : 0;
    const ax = Math.abs(x) / hx, ay = Math.abs(y) / hy, az = Math.abs(z) / hz;
    const m = Math.max(ax, ay, az);
    return [-sx * k + (ax === m ? sx * tn : 0), -sy * k + (y > 0 ? tx * x + tz * z : 0) + (ay === m ? sy * tn : 0), -sz * k + (az === m ? sz * tn : 0)];
  }, { flat: false });
  return smoothNormals(g, 40);
}

/** Cylinder or truncated cone, centred, seg sides; flat=true for faceted. cap=false omits end caps. */
export function cylinder(rTop, rBot, h, seg = 10, { flat = false, cap = true } = {}) {
  // v2: 'flat' keeps a crease at the caps but the sides are always smooth; segment count follows the detail level
  const g = fromIndexed(new THREE.CylinderGeometry(rTop, rBot, h, segs(seg), 1, !cap), false);
  return flat ? smoothNormals(g, 40) : g;
}

/** Lathe a profile [[r,y],...] (bottom to top) around Y; starts wherever the profile does. */
export function lathe(profile, seg = 12, { flat = false, phi = 0, arc = Math.PI * 2, exactSeg = false } = {}) {
  // v2: flat=true means "keep the profile's corners crisp" (crease 35 deg), never faceted around the axis
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y));
  const g = fromIndexed(new THREE.LatheGeometry(pts, exactSeg ? seg : segs(seg), phi, arc), true);
  return smoothNormals(g, flat ? 35 : 50);
}

/** Re-average normals of coincident vertices (smooth shading on a non-indexed mesh), with a crease angle in degrees. */
export function smoothNormals(g, crease = 50) {
  const p = g.attributes.position.array, n = g.attributes.normal.array;
  const groups = new Map();
  for (let i = 0; i < p.length; i += 3) {
    const key = `${Math.round(p[i] * 1e4)},${Math.round(p[i + 1] * 1e4)},${Math.round(p[i + 2] * 1e4)}`;
    (groups.get(key) || groups.set(key, []).get(key)).push(i);
  }
  // face normals first
  const fn = new Float32Array(p.length), fa = new Float32Array(p.length / 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 9) {
    a.fromArray(p, i); b.fromArray(p, i + 3); c.fromArray(p, i + 6);
    b.sub(a); c.sub(a); b.cross(c);
    const area = b.length();
    for (let k = 0; k < 3; k++) { fn[i + k * 3] = b.x; fn[i + k * 3 + 1] = b.y; fn[i + k * 3 + 2] = b.z; }
    // keep the unnormalised (area-weighted) vector in fw, the unit normal in fn
    if (area > 0) for (let k = 0; k < 9; k++) fn[i + k] /= area;
    for (let k = 0; k < 3; k++) fa[i / 3 + k] = area;
  }
  const cosC = Math.cos(crease * Math.PI / 180);
  for (const idx of groups.values()) {
    for (const i of idx) {
      let x = 0, y = 0, z = 0;
      // area weighting: big flat faces dominate, so bevel strips bend the normal instead of the face (weighted normals)
      for (const j of idx) {
        const d = fn[i] * fn[j] + fn[i + 1] * fn[j + 1] + fn[i + 2] * fn[j + 2];
        if (d >= cosC) { const wgt = fa[j / 3]; x += fn[j] * wgt; y += fn[j + 1] * wgt; z += fn[j + 2] * wgt; }
      }
      const l = Math.hypot(x, y, z) || 1;
      n[i] = x / l; n[i + 1] = y / l; n[i + 2] = z / l;
    }
  }
  g.attributes.normal.needsUpdate = true;
  return g;
}

/** Cylinder from point a to point b ([x,y,z] arrays) with radius r: rods, bars, legs, handles. */
export function rod(a, b, r, seg = 6, { rB = r, flat = false, cap = true } = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const g = cylinder(r, rB, len, seg, { flat, cap });   // along +Y; rB at a (bottom), r at b (top)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  _m.compose(A.clone().add(B).multiplyScalar(0.5), q, _s.set(1, 1, 1));
  g.applyMatrix4(_m);
  return g;
}

/** Torus ring (radius R, tube r) in the XY plane: chain links, pull rings, hoops. */
export function ring(R, r, seg = 12, tubeSeg = 5, arc = Math.PI * 2) {
  return fromIndexed(new THREE.TorusGeometry(R, r, segs(tubeSeg), segs(seg), arc), false);
}

/** Low-poly dome stud (rivet/nail head), base on y = 0, pointing +Y. */
export function rivet(r = 0.03, h = r * 0.7, seg = 5) {
  // domed head with a small flange: reads as a forged rivet under a raking light
  return DETAIL === 'low' ? lathe([[r, 0], [r * 0.7, h * 0.75], [0, h]], seg, { flat: true })
    : lathe([[r * 1.05, 0], [r, h * 0.2], [r * 0.85, h * 0.6], [r * 0.5, h * 0.92], [0, h]], seg, { flat: false });
}

/**
 * Worn wooden plank along local X (length len, width w along Z, thickness t along Y), centred.
 * Ends are slightly irregular and edges rounded by a chamfer; `rng` gives per-plank warp.
 */
export function plank(len, w, t, rng, { c = 0.025, warp = 0.012, endJag = 0.02, lowpoly = false } = {}) {
  // lowpoly: plain 12-tri box for boards that are mostly hidden or far from the eye
  const cc = Math.min(c, t * 0.4, w * 0.4);
  const nDiv = lowpoly ? 1 : Math.max(1, Math.round(len / lod(0.16, 10, 10)));
  const g = (lowpoly && DETAIL !== 'high') || DETAIL === 'low' ? box(len, t, w)
    : DETAIL === 'medium' ? chamferBoxFlat(len, t, w, cc) : roundedBox(len, t, w, cc, 1, [nDiv, 1, 1]);
  const bow = rng ? rng.range(-warp, warp) : 0, twist = rng ? rng.range(-warp, warp) : 0;
  const jA = rng ? rng.range(-endJag, endJag) : 0, jB = rng ? rng.range(-endJag, endJag) : 0;
  const wo = rng ? rng.range(0, 50) : 0;
  const hx = len / 2, ht = t / 2, hw = w / 2;
  displace(g, (x, y, z) => {
    const u = x / hx;
    const dx = (x > 0 ? jB : jA) * (z / hw) * (Math.abs(u) > 0.9 ? 1 : 0);
    // edge wear: the long top edges are knocked back irregularly, more towards the ends
    let wy = 0, wz = 0;
    if (DETAIL === 'high' && rng) {
      const edge = Math.max(0, (Math.abs(z) - (hw - cc * 1.2)) / (cc * 1.2)) * Math.max(0, (y - (ht - cc * 1.2)) / (cc * 1.2));
      const n = Math.max(0, noise3(x * 7 + wo, wo, z > 0 ? 1 : 5)) * (0.6 + 0.4 * Math.abs(u));
      wy = -edge * n * cc * 0.8; wz = -Math.sign(z) * edge * n * cc * 0.8;
    }
    return [dx, bow * (1 - u * u) + twist * u * (z / hw) + wy, wz];
  }, { flat: false });
  smoothNormals(g, 40);
  boxUV(g);
  if (rng) fitPlankUV(g, rng);
  return g;
}

/**
 * Painted wood textures are coursed boards (5 per 2 in tile, joints every 0.8..1.7 in). A
 * miniature plank is far narrower, so centre it on one course and stretch the grain 1.6x so a
 * plank rarely crosses a board joint. Deviation from strict 1 UV = 2 in, along the grain only.
 */
export function fitPlankUV(g, rng, { courses = 5, stretch = 1.6 } = {}) {
  const uv = g.attributes.uv.array;
  const ou = rng.range(0, 1), ov = (rng.int(0, courses - 1) + 0.5) / courses;
  for (let i = 0; i < uv.length; i += 2) { uv[i] = uv[i] / stretch + ou; uv[i + 1] = uv[i + 1] + ov; }
  g.attributes.uv.needsUpdate = true;
  return g;
}

/**
 * Iron strap along local X (length len, width w along Y, thickness t along Z, outer face at +Z),
 * centred, with `rivets` evenly spaced dome studs on its +Z face.
 */
export function strap(len, w, t, { rivets = 0, rivetR = null, c = 0.012, seed = 0 } = {}) {
  let band;
  if (DETAIL === 'high') {
    // forged band: rounded edges and a hammered, slightly wavering face
    band = roundedBox(len, w, t, Math.min(c, t * 0.45), 1, [Math.max(1, Math.round(len / 0.05)), 1, 1]);
    const o = seed * 7.3 + len * 13.1;
    displace(band, (x, y, z) => [0, 0.12 * w * 0.1 * noise3(x * 6 + o, 0, 3), (z > 0 ? 1 : 0.3) * t * 0.22 * noise3(x * 22 + o, y * 22, 1)], { flat: false });
    smoothNormals(band, 45);
    boxUV(band);
  } else band = chamferBox(len, w, t, c);
  const parts = [band];
  const rr = rivetR ?? Math.max(MIN_T * 0.5, w * 0.28);
  for (let i = 0; i < rivets; i++) {
    const x = rivets === 1 ? 0 : -len / 2 + rr * 1.6 + (len - rr * 3.2) * i / (rivets - 1);
    parts.push(xf(rivet(rr, rr * 0.7), { x, z: t / 2, rx: Math.PI / 2 }));
  }
  return merge(parts);
}

/** Hoop band (barrel/bucket ring): outer radius r, height h along Y, thickness t, centred at y=0. */
export function hoop(r, h, t, seg = 16) {
  const g = lathe([[r - t, -h / 2], [r, -h / 2 + t * 0.4], [r, h / 2 - t * 0.4], [r - t, h / 2]], seg);
  return g;
}

/** Irregular rock/lump: icosahedron of radius r displaced by seeded noise, flat shaded. detail 0..2 (20/80/180 tris). */
export function lump(r, rng, { detail = 1, rough = 0.25, squashY = 1, freq = 1.6, crease = 55 } = {}) {
  const g = clean(new THREE.IcosahedronGeometry(r, Math.max(0, detail + lod(2, 1, 0))), { flat: true });
  const o = rng ? [rng.range(0, 50), rng.range(0, 50), rng.range(0, 50)] : [0, 0, 0];
  displace(g, (x, y, z) => {
    const l = Math.hypot(x, y, z) || 1;
    const k = 1 + rough * noise3(x / r * freq + o[0], y / r * freq + o[1], z / r * freq + o[2]);
    return [x * (k - 1), y * (k * squashY - 1), z * (k - 1)];
  });
  return boxUV(smoothNormals(g, crease));
}

/** Clamp every vertex below y up to y (flattens the underside of lumps so they sit on the floor). Returns g. */
export function floorClamp(g, y = 0) {
  const p = g.attributes.position.array;
  let hit = false;
  for (let i = 1; i < p.length; i += 3) if (p[i] < y) { p[i] = y; hit = true; }
  if (hit) { g.attributes.position.needsUpdate = true; g.computeVertexNormals(); boxUV(g); }
  return g;
}

/** Extrude a 2D outline [[x,y],...] (CCW, XY plane) by depth along +Z, centred on z, with optional bevel. */
export function extrude(outline, depth, { bevel = 0.02, curveSegments = 4, holes = [] } = {}) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.001, depth - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: lod(3, 2, 1), curveSegments: segs(curveSegments),
  });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return smoothNormals(fromIndexed(g, true), 38);
}

/**
 * Heavy cloth panel hanging in the XY plane (w across X, h down from y=0 to y=-h), thickness t
 * along Z, with `folds` vertical folds of depth `amp`; `sag` drapes the bottom edge.
 */
export function clothPanel(w, h, rng, { folds = 3, amp = 0.05, t = MIN_T, segX = 12, segY = 4, sag = 0.04, flare = 0.0, phase = null } = {}) {
  const ph = phase ?? (rng ? rng.range(0, 6.28) : 0);
  const zAt = clothFoldZ(folds, amp, ph);
  const g = new THREE.BoxGeometry(w, h, t, Math.max(2, Math.round(segX * lod(3, 1.3, 0.7))), Math.max(2, Math.round(segY * lod(4, 1.6, 0.8))), 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const u = x / w + 0.5, v = 0.5 - y / h;          // v = 0 at top, 1 at bottom
    // bottom corners hang lower than the middle when sag > 0 (weight pulls the folds down)
    const drop = sag * v * v * (Math.cos((u - 0.5) * Math.PI) - 0.5);
    p.setXYZ(i, x * (1 + flare * v), y - h / 2 - drop, p.getZ(i) + zAt(u, v));
  }
  const out = clean(g);
  out.computeVertexNormals();
  return smoothNormals(boxUV(out), 60);
}

/** Fold offset used by clothPanel: (u 0..1 across, v 0..1 down) -> z. Use it to lay trim/emblems onto the same folds. */
export function clothFoldZ(folds, amp, phase) {
  // heavy cloth: rounded ridges, tighter valleys (second harmonic), folds deepening towards the hem
  return (u, v) => { const t = u * Math.PI * folds + phase; return amp * (Math.sin(t) * 0.85 - 0.3 * Math.cos(2 * t) + 0.15) * (0.35 + 0.65 * v); };
}

/** Teardrop LED-style flame, base at y = 0, height h, max radius r; twisted and slightly leaning. */
export function flame(h, r, rng, { seg = 7 } = {}) {
  const lean = rng ? rng.range(-0.08, 0.08) : 0;
  const prof = DETAIL === 'low' ? [[0, 0], [r * 0.7, h * 0.08], [r, h * 0.25], [r * 0.85, h * 0.45], [r * 0.5, h * 0.7], [r * 0.18, h * 0.9], [0, h]]
    : [[0, 0], [r * 0.45, h * 0.02], [r * 0.75, h * 0.08], [r * 0.95, h * 0.17], [r, h * 0.26], [r * 0.93, h * 0.38], [r * 0.78, h * 0.5], [r * 0.58, h * 0.63], [r * 0.38, h * 0.76], [r * 0.2, h * 0.88], [r * 0.07, h * 0.96], [0, h]];
  const g = lathe(prof, seg, { flat: false });
  return displace(g, (x, y, z) => {
    const v = y / h;
    const a = v * 1.6;   // twist
    const nx = x * Math.cos(a) - z * Math.sin(a), nz = x * Math.sin(a) + z * Math.cos(a);
    return [nx - x + lean * v * v * h, 0, nz - z];
  }, { flat: false });
}

// ---------------------------------------------------------------------------------------------
// parts collection, shading bake and slot merge

/**
 * Collector of { slot, geometry } parts. add(slot, geom, opts) where opts = { tint, ao, edge }:
 * tint multiplies the baked colour (seeded variation between planks/stones), ao darkens a part
 * that sits in a recess (0..1, 1 = none), edge scales the bevel highlight. finish() merges by
 * slot and bakes shading.
 */
export function makeParts() {
  const list = [];
  const api = {
    list,
    /** Add a geometry (already positioned) under a material slot. */
    add(slot, geometry, opts = {}) { list.push({ slot, geometry, opts }); return api; },
    /** Add every part of another collection, transformed rigidly by xf options. */
    addParts(other, t = null) {
      for (const p of other.list) { if (t) xf(p.geometry, t); list.push(p); }
      return api;
    },
    /** Transform every part collected so far (rigid xf options). */
    transform(t) { for (const p of list) xf(p.geometry, t); return api; },
    /** Move the whole collection vertically so its lowest point sits at y (default 0, the floor). */
    ground(y = 0) {
      let lo = Infinity;
      for (const p of list) { p.geometry.computeBoundingBox(); lo = Math.min(lo, p.geometry.boundingBox.min.y); }
      if (Number.isFinite(lo)) for (const p of list) p.geometry.translate(0, y - lo, 0);
      return api;
    },
    /** Mirror the whole collection across x = 0 (used for symmetric builds); fixes winding. */
    mirrorX() { for (const p of list) mirrorGeom(p.geometry, 0); return api; },
    /** Merge by slot, bake vertex shading, return [{ slot, geometry }]. See bakeShading for opts. */
    finish(opts = {}) { return finishParts(list, opts); },
  };
  return api;
}

/** Mirror a geometry across the plane axis = 0 (axis 0/1/2) and fix triangle winding. Returns g. */
export function mirrorGeom(g, axis = 0) {
  const s = [1, 1, 1]; s[axis] = -1;
  g.scale(s[0], s[1], s[2]);
  const p = g.attributes.position.array, n = g.attributes.normal?.array, uv = g.attributes.uv?.array;
  for (let i = 0; i < p.length; i += 9) {
    for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
    if (n) for (let k = 0; k < 3; k++) { const t = n[i + 3 + k]; n[i + 3 + k] = n[i + 6 + k]; n[i + 6 + k] = t; }
    if (uv) { const j = i / 3 * 2; for (let k = 0; k < 2; k++) { const t = uv[j + 2 + k]; uv[j + 2 + k] = uv[j + 4 + k]; uv[j + 4 + k] = t; } }
  }
  return g;
}

/**
 * Bake the `color` attribute of one geometry. Darker near the floor and on down-facing faces,
 * lighter on up-facing faces and on bevels (fake drybrush), times tint/ao, with tiny position
 * noise. opts: { height (prop height), floorY (0), floorAO (0.68), edge (1), tint (1), ao (1) }.
 */
export function bakeShading(g, opts = {}) {
  const { height = 1, floorY = 0, floorAO = 0.68, edge = 1, tint = 1, ao = 1, lo = 0.55, hi = 1.15, flat = false } = opts;
  const p = g.attributes.position.array, n = g.attributes.normal.array;
  const col = new Float32Array(p.length);
  const aoRange = Math.max(0.12, Math.min(0.35, height * 0.4));
  for (let i = 0; i < p.length; i += 3) {
    if (flat) { col[i] = col[i + 1] = col[i + 2] = 1; continue; }
    const y = p[i + 1] - floorY;
    const t = Math.min(1, Math.max(0, y / aoRange));
    const s = t * t * (3 - 2 * t);
    const nx = n[i], ny = n[i + 1], nz = n[i + 2];
    const bevel = 1 - Math.max(Math.abs(nx), Math.abs(ny), Math.abs(nz));   // 0 on flat faces, ~0.3 on 45deg chamfers
    let c = (floorAO + (1 - floorAO) * s);
    c *= 1 + 0.08 * Math.max(0, ny) - 0.18 * Math.max(0, -ny);
    c *= 1 + 0.05 * (y / Math.max(height, 0.1));
    c += edge * 0.45 * bevel * (0.6 + 0.4 * Math.max(0, ny + 0.5));
    c *= tint * ao;
    c *= 1 + 0.035 * (hash3(p[i] * 3.1, p[i + 1] * 3.1, p[i + 2] * 3.1) - 0.5);
    c = Math.min(hi, Math.max(lo, c));
    col[i] = col[i + 1] = col[i + 2] = c;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * Flame colour ramp from hot white-yellow base to orange-red tip over the part's own height. The
 * green channel (1 at base, 0.45 at tip) doubles as the height parameter for the flame shader.
 */
export function bakeFlame(g) {
  g.computeBoundingBox();
  const y0 = g.boundingBox.min.y, y1 = g.boundingBox.max.y;
  const p = g.attributes.position.array, col = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const t = Math.min(1, Math.max(0, (p[i + 1] - y0) / Math.max(1e-4, y1 - y0)));
    col[i] = 1; col[i + 1] = 1 - 0.55 * t; col[i + 2] = 0.12 + 0.75 * Math.pow(1 - t, 2);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function finishParts(list, opts) {
  const box = new THREE.Box3();
  for (const p of list) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); }
  const height = opts.height ?? Math.max(0.1, box.max.y - Math.min(0, box.min.y));
  const bySlot = new Map();
  for (const p of list) {
    if (!p.geometry.attributes.uv) boxUV(p.geometry);
    if (p.slot === 'flame') bakeFlame(p.geometry);
    else bakeShading(p.geometry, { height, floorY: opts.floorY ?? 0, floorAO: opts.floorAO ?? 0.68, ...p.opts, flat: UNSHADED_SLOTS.has(p.slot) && !p.opts.shade });
    if (!bySlot.has(p.slot)) bySlot.set(p.slot, []);
    bySlot.get(p.slot).push(p.geometry);
  }
  const out = [];
  for (const [slot, geoms] of bySlot) {
    const g = merge(geoms);
    for (const gg of geoms) gg.dispose();
    g.computeBoundingBox(); g.computeBoundingSphere();
    out.push({ slot, geometry: g });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// compound helpers

/**
 * Flat band bent around the X axis (chest-lid straps, arched trims): radius r to the outer face,
 * angles a0..a1 measured from +Y towards +Z, width w along X, thickness t, `seg` facets.
 */
export function arcStrap(r, a0, a1, w, t, seg = 6) {
  const g = lathe([[r - t, -w / 2], [r, -w / 2], [r, w / 2], [r - t, w / 2], [r - t, -w / 2]], seg, { flat: true, phi: a0, arc: a1 - a0 });
  // lathe arc lies in XZ from +Z towards +X; rotate so the axis becomes X and the arc starts at +Y
  const p = g.attributes.position.array, n = g.attributes.normal.array;
  // cyclic swizzle (x: sin, y: axis, z: cos) -> (x: axis, y: cos, z: sin) is a proper rotation, winding survives
  for (const arr of [p, n]) for (let i = 0; i < arr.length; i += 3) {
    const x = arr[i], y = arr[i + 1], z = arr[i + 2];
    arr[i] = y; arr[i + 1] = z; arr[i + 2] = x;
  }
  g.computeVertexNormals();
  return boxUV(g);
}

/** Chain of oval links from a to b ([x,y,z]); consecutive links turn 90 degrees. link = link length, wire = wire radius. */
export function chain(a, b, { link = 0.11, wire = 0.022, seg = 6, tube = 3 } = {}) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const dir = B.clone().sub(A).normalize();
  const pitch = link - wire * 2.2;
  const n = Math.max(1, Math.round(len / pitch));
  const q0 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  const out = [];
  for (let i = 0; i < n; i++) {
    const g = ring(link / 2 - wire, wire, seg, tube);
    g.scale(0.62, 1, 1);                              // oval link, long axis along local Y
    if (i % 2) g.rotateY(Math.PI / 2);
    const c = A.clone().addScaledVector(dir, (i + 0.5) * len / n);
    _m.compose(c, q0, _s.set(1, 1, 1));
    g.applyMatrix4(_m);
    out.push(g);
  }
  return merge(out);
}

/**
 * Re-map axes in place: spec like 'x z -y' means new x = old x, new y = old z, new z = -old y.
 * Use it to stand a plank built along X up on end ('z x y') or onto a face ('x z -y'). Winding is
 * fixed automatically when the mapping is a reflection. UVs are kept (grain follows the part).
 */
export function axes(g, spec) {
  const terms = spec.trim().split(/\s+/).map(t => ({ s: t[0] === '-' ? -1 : 1, k: 'xyz'.indexOf(t.replace('-', '')) }));
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  terms.forEach((t, row) => { M[row][t.k] = t.s; });
  const det = M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  for (const name of ['position', 'normal']) {
    const a = g.attributes[name]?.array; if (!a) continue;
    for (let i = 0; i < a.length; i += 3) {
      const v = [a[i], a[i + 1], a[i + 2]];
      for (let r = 0; r < 3; r++) a[i + r] = terms[r].s * v[terms[r].k];
    }
    g.attributes[name].needsUpdate = true;
  }
  if (det < 0) {
    const p = g.attributes.position.array, n = g.attributes.normal?.array, uv = g.attributes.uv?.array;
    for (let i = 0; i < p.length; i += 9) {
      for (let k = 0; k < 3; k++) { let t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; if (n) { t = n[i + 3 + k]; n[i + 3 + k] = n[i + 6 + k]; n[i + 6 + k] = t; } }
      if (uv) { const j = i / 3 * 2; for (let k = 0; k < 2; k++) { const t = uv[j + 2 + k]; uv[j + 2 + k] = uv[j + 4 + k]; uv[j + 4 + k] = t; } }
    }
  }
  return g;
}

// =================================================================================================
// Signed-distance modelling (v2). Build organic forms (anatomy, drapery, wax, heaps) as smooth
// unions of simple solids, then mesh them with surface nets. A shape is { d(x,y,z) -> signed
// distance in inches (negative inside), box: [[minX,minY,minZ],[maxX,maxY,maxZ]] }.
// Typical use:
//   const s = sdUnion(0.04, sdCapsule([0,0,0],[0,1,0],0.1), sdEllipsoid([0,1.1,0],[0.12,0.15,0.1]));
//   const g = sdfMesh(s, { cell: lod(0.012, 0.025, 0.045) });     // non-indexed, smooth normals, box UVs
// =================================================================================================

const _sdBoxPad = (box, p) => [[box[0][0] - p, box[0][1] - p, box[0][2] - p], [box[1][0] + p, box[1][1] + p, box[1][2] + p]];
const _sdBoxUnion = (a, b) => [[Math.min(a[0][0], b[0][0]), Math.min(a[0][1], b[0][1]), Math.min(a[0][2], b[0][2])], [Math.max(a[1][0], b[1][0]), Math.max(a[1][1], b[1][1]), Math.max(a[1][2], b[1][2])]];
// distance from a point to an axis-aligned box (0 inside): a cheap lower bound used to skip far shapes
const _sdBoxDist = (b, x, y, z) => Math.hypot(Math.max(b[0][0] - x, 0, x - b[1][0]), Math.max(b[0][1] - y, 0, y - b[1][1]), Math.max(b[0][2] - z, 0, z - b[1][2]));

/** Sphere of radius r at centre c. */
export function sdSphere(c, r) {
  return { d: (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r, box: _sdBoxPad([c, c], r) };
}

/** Ellipsoid with radii [rx,ry,rz] at centre c (approximate distance, good for smooth unions). */
export function sdEllipsoid(c, rad) {
  const [a, b, e] = rad;
  return {
    d: (x, y, z) => {
      const px = (x - c[0]) / a, py = (y - c[1]) / b, pz = (z - c[2]) / e;
      const k0 = Math.hypot(px, py, pz);
      const k1 = Math.hypot(px / a, py / b, pz / e);
      return k1 < 1e-9 ? -Math.min(a, b, e) : k0 * (k0 - 1) / k1;
    },
    box: [[c[0] - a, c[1] - b, c[2] - e], [c[0] + a, c[1] + b, c[2] + e]],
  };
}

/** Capsule / round cone from a to b with radius ra at a and rb at b (limbs, fingers, folds, wax drips). */
export function sdCapsule(a, b, ra, rb = ra) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz || 1e-12;
  return {
    d: (x, y, z) => {
      const pax = x - a[0], pay = y - a[1], paz = z - a[2];
      const h = Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / l2));
      return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - (ra + (rb - ra) * h);
    },
    box: _sdBoxUnion(_sdBoxPad([a, a], ra), _sdBoxPad([b, b], rb)),
  };
}

/** Box with half-extents [hx,hy,hz] at centre c, edges rounded by r (r <= smallest half-extent). */
export function sdBox(c, half, r = 0) {
  const hx = half[0] - r, hy = half[1] - r, hz = half[2] - r;
  return {
    d: (x, y, z) => {
      const qx = Math.abs(x - c[0]) - hx, qy = Math.abs(y - c[1]) - hy, qz = Math.abs(z - c[2]) - hz;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
    },
    box: [[c[0] - half[0], c[1] - half[1], c[2] - half[2]], [c[0] + half[0], c[1] + half[1], c[2] + half[2]]],
  };
}

/** Capped cone along +Y from base centre c: radius r0 at y = c.y, r1 at y = c.y + h, rounded by r. */
export function sdCone(c, h, r0, r1, r = 0) {
  return {
    d: (x, y, z) => {
      // 2D distance to a trapezoid in (radial, height) space
      const q = Math.hypot(x - c[0], z - c[2]), py = y - c[1];
      const k1x = r1, k1y = h, k2x = r1 - r0, k2y = h;
      const cax = q - Math.min(q, py < h / 2 ? r0 : r1), cay = Math.abs(py - h / 2) - h / 2;
      const k2l = k2x * k2x + k2y * k2y;
      const t = Math.max(0, Math.min(1, ((k1x - q) * k2x + (k1y - py) * k2y) / k2l));
      const cbx = q - k1x + k2x * t, cby = py - k1y + k2y * t;
      const s = (cbx < 0 && cay < 0) ? -1 : 1;
      return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby)) - r;
    },
    box: [[c[0] - Math.max(r0, r1) - r, c[1] - r, c[2] - Math.max(r0, r1) - r], [c[0] + Math.max(r0, r1) + r, c[1] + h + r, c[2] + Math.max(r0, r1) + r]],
  };
}

/** Torus in the XZ plane at centre c: ring radius R, tube radius r. */
export function sdTorus(c, R, r) {
  return {
    d: (x, y, z) => Math.hypot(Math.hypot(x - c[0], z - c[2]) - R, y - c[1]) - r,
    box: [[c[0] - R - r, c[1] - r, c[2] - R - r], [c[0] + R + r, c[1] + r, c[2] + R + r]],
  };
}

/** Polynomial smooth minimum: blends two distances over a fillet of size k. */
export function smin(a, b, k) {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Smooth union of shapes with fillet k (k = 0 for a hard union). Accepts shapes or arrays of shapes. */
export function sdUnion(k, ...shapes) {
  shapes = shapes.flat().filter(Boolean);
  let box = shapes[0].box;
  for (const s of shapes) box = _sdBoxUnion(box, s.box);
  return {
    d: (x, y, z) => {
      let d = Infinity;
      for (const s of shapes) {
        // skip shapes whose bounds are already farther than the blend could reach
        if (d !== Infinity && _sdBoxDist(s.box, x, y, z) > d + k) continue;
        d = d === Infinity ? s.d(x, y, z) : smin(d, s.d(x, y, z), k);
      }
      return d;
    },
    box: _sdBoxPad(box, k * 0.25),
  };
}

/** Carve shape b out of shape a with a smooth edge of size k (sockets, mouths, fold creases, hollows). */
export function sdSubtract(a, b, k = 0) {
  return {
    d: (x, y, z) => {
      const da = a.d(x, y, z);
      if (_sdBoxDist(b.box, x, y, z) > Math.max(0, -da) + k) return da;
      return -smin(-da, b.d(x, y, z), k);
    },
    box: a.box,
  };
}

/** Intersection of a and b with smooth edge k (cut a form to a slab or half-space). */
export function sdIntersect(a, b, k = 0) {
  return { d: (x, y, z) => -smin(-a.d(x, y, z), -b.d(x, y, z), k), box: a.box };
}

/** Half-space below the plane through point p with outward normal n (use with sdIntersect to slice). */
export function sdPlane(p, n) {
  const l = Math.hypot(n[0], n[1], n[2]); const nx = n[0] / l, ny = n[1] / l, nz = n[2] / l;
  return { d: (x, y, z) => (x - p[0]) * nx + (y - p[1]) * ny + (z - p[2]) * nz, box: [[-1e3, -1e3, -1e3], [1e3, 1e3, 1e3]] };
}

/** Rigidly transform a shape ({x,y,z,rx,ry,rz} like xf); the field is sampled through the inverse transform. */
export function sdXf(shape, t) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(t.x || 0, t.y || 0, t.z || 0),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(t.rx || 0, t.ry || 0, t.rz || 0, t.order || 'XYZ')), new THREE.Vector3(1, 1, 1));
  const inv = m.clone().invert().elements;
  const b = new THREE.Box3(new THREE.Vector3(...shape.box[0]), new THREE.Vector3(...shape.box[1])).applyMatrix4(m);
  return {
    d: (x, y, z) => shape.d(inv[0] * x + inv[4] * y + inv[8] * z + inv[12], inv[1] * x + inv[5] * y + inv[9] * z + inv[13], inv[2] * x + inv[6] * y + inv[10] * z + inv[14]),
    box: [b.min.toArray(), b.max.toArray()],
  };
}

/** Offset a shape's surface by f(x,y,z) inches (positive grows it): sculpted noise, tool marks, folds. pad = max |f|. */
export function sdDisplace(shape, f, pad = 0.05) {
  return { d: (x, y, z) => shape.d(x, y, z) - f(x, y, z), box: _sdBoxPad(shape.box, pad) };
}

/** Grow (r > 0) or shrink a shape uniformly: rounds every edge when used after a hard union. */
export function sdRound(shape, r) {
  return { d: (x, y, z) => shape.d(x, y, z) - r, box: _sdBoxPad(shape.box, Math.max(0, r)) };
}

/**
 * Mesh a shape with surface nets. opts: cell (grid spacing, inches; drives triangle count),
 * box (override bounds), clip (only keep the part with y >= clipY, flat-capped, e.g. 0 for the floor),
 * smooth (vertex relaxation passes, default 1). Returns a non-indexed geometry with smooth normals
 * from the field gradient and per-triangle box UVs at 1 UV = 2 in.
 */
export function sdfMesh(shape, opts = {}) {
  const cell = opts.cell ?? 0.02;
  const src = opts.clipY !== undefined ? sdIntersect(shape, sdPlane([0, opts.clipY, 0], [0, -1, 0])) : shape;
  const bx = opts.box ?? _sdBoxPad(shape.box, cell * 1.5);
  if (opts.clipY !== undefined) bx[0] = [bx[0][0], Math.max(bx[0][1], opts.clipY - cell * 1.5), bx[0][2]];
  const nx = Math.max(2, Math.ceil((bx[1][0] - bx[0][0]) / cell)) + 1;
  const ny = Math.max(2, Math.ceil((bx[1][1] - bx[0][1]) / cell)) + 1;
  const nz = Math.max(2, Math.ceil((bx[1][2] - bx[0][2]) / cell)) + 1;
  const ox = bx[0][0], oy = bx[0][1], oz = bx[0][2];
  const F = new Float32Array(nx * ny * nz);
  const idx = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) F[idx(i, j, k)] = src.d(ox + i * cell, oy + j * cell, oz + k * cell);
  // one vertex per cell that straddles the surface, at the mean of its edge crossings
  const vid = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cid = (i, j, k) => (k * (ny - 1) + j) * (nx - 1) + i;
  const verts = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { const v = F[idx(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]; cv[c] = v; if (v < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      if ((cv[a] < 0) === (cv[b] < 0)) continue;
      const t = cv[a] / (cv[a] - cv[b]);
      sx += (a & 1) + (((b & 1) - (a & 1)) * t); sy += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t); sz += ((a >> 2) & 1) + ((((b >> 2) & 1) - ((a >> 2) & 1)) * t); n++;
    }
    vid[cid(i, j, k)] = verts.length / 3;
    verts.push(ox + (i + sx / n) * cell, oy + (j + sy / n) * cell, oz + (k + sz / n) * cell);
  }
  // quads across every grid edge with a sign change
  const quads = [];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = F[idx(i, j, k)], b = F[idx(i + 1, j, k)];
    if ((a < 0) === (b < 0)) continue;
    const q = [cid(i, j - 1, k - 1), cid(i, j, k - 1), cid(i, j, k), cid(i, j - 1, k)].map(c => vid[c]);
    if (a < 0) q.reverse();
    quads.push(q);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[idx(i, j, k)], b = F[idx(i, j + 1, k)];
    if ((a < 0) === (b < 0)) continue;
    const q = [cid(i - 1, j, k - 1), cid(i - 1, j, k), cid(i, j, k), cid(i, j, k - 1)].map(c => vid[c]);
    if (a < 0) q.reverse();
    quads.push(q);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[idx(i, j, k)], b = F[idx(i, j, k + 1)];
    if ((a < 0) === (b < 0)) continue;
    const q = [cid(i - 1, j - 1, k), cid(i, j - 1, k), cid(i, j, k), cid(i - 1, j, k)].map(c => vid[c]);
    if (a < 0) q.reverse();
    quads.push(q);
  }
  // pull each vertex onto the surface along the field gradient (sharper, less grid-stepped result)
  const e = cell * 0.35;
  const grad = (x, y, z) => {
    const gx = src.d(x + e, y, z) - src.d(x - e, y, z), gy = src.d(x, y + e, z) - src.d(x, y - e, z), gz = src.d(x, y, z + e) - src.d(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    return [gx / l, gy / l, gz / l];
  };
  const passes = opts.project ?? 2;
  for (let p = 0; p < passes; p++) for (let v = 0; v < verts.length; v += 3) {
    const d = src.d(verts[v], verts[v + 1], verts[v + 2]);
    if (Math.abs(d) > cell) continue;
    const g = grad(verts[v], verts[v + 1], verts[v + 2]);
    verts[v] -= g[0] * d; verts[v + 1] -= g[1] * d; verts[v + 2] -= g[2] * d;
  }
  const nrm = new Float32Array(verts.length);
  for (let v = 0; v < verts.length; v += 3) { const g = grad(verts[v], verts[v + 1], verts[v + 2]); nrm[v] = g[0]; nrm[v + 1] = g[1]; nrm[v + 2] = g[2]; }
  // split each quad along its shorter diagonal
  const pos = [], nor = [];
  const d2 = (a, b) => (verts[a * 3] - verts[b * 3]) ** 2 + (verts[a * 3 + 1] - verts[b * 3 + 1]) ** 2 + (verts[a * 3 + 2] - verts[b * 3 + 2]) ** 2;
  const push = (...ids) => { for (const id of ids) { pos.push(verts[id * 3], verts[id * 3 + 1], verts[id * 3 + 2]); nor.push(nrm[id * 3], nrm[id * 3 + 1], nrm[id * 3 + 2]); } };
  for (const q of quads) {
    if (q.some(v => v < 0)) continue;
    // quads above come out clockwise seen from outside; emit them reversed so faces point out
    if (d2(q[0], q[2]) <= d2(q[1], q[3])) push(q[0], q[2], q[1], q[0], q[3], q[2]);
    else push(q[0], q[3], q[1], q[1], q[3], q[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  return boxUV(g);
}

/** Smooth tube of radius r (or [r0, r1] tapering) along a Catmull-Rom curve through points [[x,y,z],...]: scrolls, curved bars, ribs. */
export function tube(points, r, seg = 12, radial = 6, { closed = false } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed, 'centripetal');
  const [r0, r1] = Array.isArray(r) ? r : [r, r];
  const g = new THREE.TubeGeometry(curve, segs(seg), Math.max(r0, r1), segs(radial), closed);
  if (r0 !== r1) {
    // taper: scale each ring towards the curve by its position along the tube
    const p = g.attributes.position, rings = segs(seg) + 1, per = segs(radial) + 1, rMax = Math.max(r0, r1);
    for (let i = 0; i < rings; i++) {
      const c = curve.getPointAt(i / (rings - 1)), k = (r0 + (r1 - r0) * i / (rings - 1)) / rMax;
      for (let j = 0; j < per; j++) { const idx = i * per + j; p.setXYZ(idx, c.x + (p.getX(idx) - c.x) * k, c.y + (p.getY(idx) - c.y) * k, c.z + (p.getZ(idx) - c.z) * k); }
    }
  }
  const out = boxUV(clean(g));
  if (!closed) {
    // cap both ends with small domes so tube ends are not open
    const a = curve.getPointAt(0), b = curve.getPointAt(1);
    return merge([out, xf(boxUV(clean(new THREE.SphereGeometry(r0, segs(radial), segs(3)))), { x: a.x, y: a.y, z: a.z }), xf(boxUV(clean(new THREE.SphereGeometry(r1, segs(radial), segs(3)))), { x: b.x, y: b.y, z: b.z })]);
  }
  return out;
}
