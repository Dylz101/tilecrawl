// Geometry helpers for the `rock` profile (cavern, lava, ice): seeded noise and smooth-shaded grid
// meshes with normals taken from central differences, so that two pieces whose edge rows coincide
// also shade identically across the joint (no lighting seam between wall pieces of one ridge).
import * as THREE from 'three';

// ---------------------------------------------------------------------------------------------
// deterministic hashing and noise (no Math.random: pieces must be identical run to run)

export function hashU(a, b = 0, c = 0, d = 0) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1) ^ Math.imul(d | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}
export const hashF = (a, b, c, d) => hashU(a, b, c, d) / 4294967296;

/** Small seeded stream: r() in [0,1), range(a,b). */
export function stream(...key) {
  let n = 0;
  const r = () => hashF(key[0] | 0, (key[1] | 0) + 7919 * (key[2] | 0), (key[3] | 0) * 31 + 17, n++);
  r.range = (a, b) => a + (b - a) * r();
  r.int = (a, b) => a + Math.floor((b - a + 1) * r());
  return r;
}

const fade = t => t * t * (3 - 2 * t);
/** 3D value noise in [0,1]. */
export function noise3(x, y, z, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz);
  const h = (a, b, c) => hashF(ix + a, iy + b, iz + c, seed);
  const x00 = h(0, 0, 0) + (h(1, 0, 0) - h(0, 0, 0)) * fx, x10 = h(0, 1, 0) + (h(1, 1, 0) - h(0, 1, 0)) * fx;
  const x01 = h(0, 0, 1) + (h(1, 0, 1) - h(0, 0, 1)) * fx, x11 = h(0, 1, 1) + (h(1, 1, 1) - h(0, 1, 1)) * fx;
  const y0 = x00 + (x10 - x00) * fy, y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}
/** Signed fbm in about [-1, 1]. */
export function fbm3(x, y, z, seed = 0, oct = 3) {
  let a = 0, amp = 1, tot = 0, f = 1;
  for (let o = 0; o < oct; o++) { a += amp * (noise3(x * f, y * f, z * f, seed + o * 101) * 2 - 1); tot += amp; amp *= 0.5; f *= 2.03; }
  return a / tot;
}

/** Smooth 1D random curve on [-1,1] from a few seeded harmonics, in about [-1,1]. */
export function harmonics(r, n = 3, base = 1.0) {
  const h = [];
  for (let k = 0; k < n; k++) h.push({ a: 1 / Math.pow(k + 1, 0.7), f: (k + base) * r.range(0.85, 1.2) * Math.PI, p: r.range(0, 6.283) });
  const norm = h.reduce((s, q) => s + q.a, 0) * 0.7;
  return x => { let s = 0; for (const q of h) s += q.a * Math.sin(q.f * x + q.p); return Math.max(-1, Math.min(1, s / norm)); };
}

export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------------------------------------
// grid mesh: P(i, j) -> [x, y, z, u, v]. Columns i may carry ghost columns used only for normals.

/**
 * @param {number} nu columns (vertices nu+1 between i0 and i1 inclusive, plus `ghost` on each side)
 * @param {number} nv rows (vertices nv+1, or nv when wrapV, row nv == row 0)
 * @param {(i:number,j:number)=>number[]} P position/uv per vertex; i runs from -ghost to nu+ghost
 * @param {{ wrapU?: boolean, wrapV?: boolean, ghost?: number, flip?: boolean }} o
 */
export function gridMesh(nu, nv, P, { wrapU = false, wrapV = false, ghost = 0, flip = false, fixU = 0 } = {}) {
  const gi = wrapU ? 0 : ghost;
  const cols = nu + 1 + 2 * gi, rows = nv + 1;
  const pts = new Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let c = 0; c < cols; c++) {
    const i = c - gi;
    const jj = wrapV && j === nv ? 0 : j;
    const ii = wrapU && i === nu ? 0 : i;
    const p = P(ii, jj);
    if (wrapU && i === nu && fixU) p[3] += fixU;   // integer repeat across the wrap
    pts[j * cols + c] = p;
  }
  const at = (c, j) => {
    if (wrapU) c = ((c % nu) + nu) % nu; else c = Math.max(0, Math.min(cols - 1, c));
    if (wrapV) j = ((j % nv) + nv) % nv; else j = Math.max(0, Math.min(rows - 1, j));
    return pts[j * cols + c];
  };
  const nor = new Array(cols * rows);
  for (let j = 0; j < rows; j++) for (let c = 0; c < cols; c++) {
    const a = at(c + 1, j), b = at(c - 1, j), d = at(c, j + 1), e = at(c, j - 1);
    const tu = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], tv = [d[0] - e[0], d[1] - e[1], d[2] - e[2]];
    let nx = tu[1] * tv[2] - tu[2] * tv[1], ny = tu[2] * tv[0] - tu[0] * tv[2], nz = tu[0] * tv[1] - tu[1] * tv[0];
    if (flip) { nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz);
    // a closed lump's end rings collapse to a point: their cross products are noise, so they are
    // rebuilt from the next ring below
    const pa = pts[j * cols], pb = pts[j * cols + (nu >> 1)];
    const pole = wrapU && (j === 0 || j === rows - 1) && Math.hypot(pa[0] - pb[0], pa[2] - pb[2]) < 1e-3;
    nor[j * cols + c] = l > 1e-9 && !pole ? [nx / l, ny / l, nz / l] : null;
  }
  // degenerate rows (a pole where a lump closes) take the mean normal of the ring next to them
  for (let j = 0; j < rows; j++) for (let c = 0; c < cols; c++) {
    if (nor[j * cols + c]) continue;
    const jn = j === 0 ? 1 : j - 1;
    let sx = 0, sy = 0, sz = 0;
    for (let q = 0; q < cols; q++) { const m = nor[jn * cols + q]; if (m) { sx += m[0]; sy += m[1]; sz += m[2]; } }
    const l = Math.hypot(sx, sy, sz) || 1;
    nor[j * cols + c] = [sx / l, sy / l, sz / l];
  }
  const pos = [], nn = [], uv = [];
  const push = (c, j) => { const p = pts[j * cols + c], n = nor[j * cols + c]; pos.push(p[0], p[1], p[2]); nn.push(n[0], n[1], n[2]); uv.push(p[3], p[4]); };
  const c0 = gi, c1 = gi + nu;
  for (let j = 0; j < nv; j++) for (let c = c0; c < c1; c++) {
    if (!flip) { push(c, j); push(c + 1, j); push(c, j + 1); push(c + 1, j); push(c + 1, j + 1); push(c, j + 1); }
    else { push(c, j); push(c, j + 1); push(c + 1, j); push(c + 1, j); push(c, j + 1); push(c + 1, j + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * Lumpy rock: a closed body around a vertical axis. shape(t) gives [radiusFactor, y] for t in 0..1
 * (bottom to top); the cross-section is an ellipse rx x rz, displaced by seeded 3D noise taken on
 * the direction so the wrap seam is watertight. Box-like cylindrical UVs at 1 UV = 2 in with an
 * integer number of repeats around, for tileable slots.
 */
export function lump({ cx = 0, cz = 0, rx, rz, shape, seed = 0, amp = 0.12, freq = 1.6, nTheta = 16, nT = 10, squash = null, uvOff = 0, sq = 2, phase = 0, ampTop = 0 }) {
  const per = Math.PI * (3 * (rx + rz) - Math.sqrt((3 * rx + rz) * (rx + 3 * rz)));
  const K = Math.max(1, Math.round(per / 2));
  const P = (i, j) => {
    const th = (i / nTheta) * Math.PI * 2 + phase, t = j / nT;
    const [rf, y] = shape(t);
    // sq > 2 squares the section off (superellipse), for slabs that must span a whole tile
    const c0 = Math.cos(th), s0 = Math.sin(th);
    const dx = sq === 2 ? c0 : Math.sign(c0) * Math.pow(Math.abs(c0), 2 / sq), dz = sq === 2 ? s0 : Math.sign(s0) * Math.pow(Math.abs(s0), 2 / sq);
    const n = fbm3(c0 * freq + seed * 0.37, y * freq * 0.8, s0 * freq - seed * 0.21, seed, 3);
    const k = 1 + amp * (1 + ampTop * t * t) * n;
    let x = cx + dx * rx * rf * k, z = cz + dz * rz * rf * k, yy = y;
    if (squash) [x, yy, z] = squash(x, yy, z);
    return [x, yy, z, (i / nTheta) * K + uvOff, yy * 0.5 + uvOff * 0.37];
  };
  // every crown would otherwise sample the same texel (a dark pit showed on every post top)
  return topPlanar(gridMesh(nTheta, nT, P, { wrapU: true, fixU: K, flip: true }), uvOff + ((seed * 0.6180339) % 1));
}

/**
 * Cylindrical UVs pinch toward a lump's crown; triangles that face up or down take a planar
 * projection instead (the seam lands on the shoulder, where rock texture hides it).
 */
export function topPlanar(g, off = 0) {
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let t = 0; t < p.count; t += 3) {
    const ax = p.getX(t), ay = p.getY(t), az = p.getZ(t);
    const bx = p.getX(t + 1) - ax, by = p.getY(t + 1) - ay, bz = p.getZ(t + 1) - az;
    const cx = p.getX(t + 2) - ax, cy = p.getY(t + 2) - ay, cz = p.getZ(t + 2) - az;
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
    const l = Math.hypot(nx, ny, nz) || 1;
    if (Math.abs(ny / l) < 0.72) continue;
    for (let k = 0; k < 3; k++) uv.setXY(t + k, p.getX(t + k) * 0.5 + off, p.getZ(t + k) * 0.5 + off * 0.37);
  }
  return g;
}

/** Ellipsoidal boulder centred at (cx, cy, cz) with radii (rx, ry, rz). */
export function boulder({ cx, cy, cz, rx, ry, rz, seed, amp = 0.18, nTheta = 10, nT = 7, flatBelow = null }) {
  return lump({ cx, cz, rx, rz, seed, amp, nTheta, nT, freq: 1.4,
    shape: t => { const a = Math.PI * t; let y = cy - Math.cos(a) * ry; if (flatBelow != null && y < flatBelow) y = flatBelow; return [Math.sin(a), y]; } });
}

/** Stalagmite stub: a lumpy cone. */
export function stub({ cx, cz, r, h, y0 = -0.05, seed }) {
  return lump({ cx, cz, rx: r, rz: r * 0.9, seed, amp: 0.2, nTheta: 9, nT: 6, freq: 2.2,
    shape: t => [t < 1 ? Math.pow(1 - t, 0.8) * (1 - 0.15 * Math.sin(t * 9)) + (t >= 0.999 ? 0 : 0.02) : 0, y0 + h * t] });
}
