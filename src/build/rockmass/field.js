// Rock mass field (pure, no three.js): one density field for the whole cave, derived from the tile
// grid. Positive = rock. The plan is a signed distance to the open floor (walled tile edges carry a
// half-inch strip of rock inside their tile, void is rock), and every height adds a wandering wall
// line, a belly that leans over the floor edge, a flared foot, a crest that falls away on the void
// side, and noise at several scales with a shape vocabulary per style. Deterministic.
import { KIND, EDGE, WALL_T } from '../../shared/constants.js';

const isDoor = e => e === EDGE.DOOR || e === EDGE.SECRET || e === EDGE.ARCH || e === EDGE.GATE;

// ---- fast deterministic noise -------------------------------------------------------------------
function ihash(x, y, z, s) {
  let h = (Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ Math.imul(s, 0x165667b1)) | 0;
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const fade = t => t * t * (3 - 2 * t);
export function vnoise3(x, y, z, s) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz);
  const a = ihash(ix, iy, iz, s), b = ihash(ix + 1, iy, iz, s), c = ihash(ix, iy + 1, iz, s), d = ihash(ix + 1, iy + 1, iz, s);
  const e = ihash(ix, iy, iz + 1, s), f = ihash(ix + 1, iy, iz + 1, s), g = ihash(ix, iy + 1, iz + 1, s), h = ihash(ix + 1, iy + 1, iz + 1, s);
  const x0 = a + (b - a) * fx, x1 = c + (d - c) * fx, x2 = e + (f - e) * fx, x3 = g + (h - g) * fx;
  const y0 = x0 + (x1 - x0) * fy, y1 = x2 + (x3 - x2) * fy;
  return (y0 + (y1 - y0) * fz) * 2 - 1;
}
export const vnoise2 = (x, z, s) => vnoise3(x, 0.5, z, s);
function fbm2(x, z, s, o = 3) { let a = 0, m = 1, t = 0, f = 1; for (let k = 0; k < o; k++) { a += m * vnoise2(x * f, z * f, s + k * 31); t += m; m *= 0.5; f *= 2.03; } return a / t; }
function fbm3(x, y, z, s, o = 2) { let a = 0, m = 1, t = 0, f = 1; for (let k = 0; k < o; k++) { a += m * vnoise3(x * f, y * f, z * f, s + k * 31); t += m; m *= 0.5; f *= 2.07; } return a / t; }
/** 2D cells (jittered grid): nearest-cell id hash and the gap to the second nearest. */
function cell2(x, z, s) {
  const ix = Math.floor(x), iz = Math.floor(z);
  let d1 = 9, d2 = 9, id = 0;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const px = ix + a + ihash(ix + a, iz + b, 1, s), pz = iz + b + ihash(ix + a, iz + b, 2, s);
    const d = Math.hypot(px - x, pz - z);
    if (d < d1) { d2 = d1; d1 = d; id = ihash(ix + a, iz + b, 3, s); } else if (d < d2) d2 = d;
  }
  return [id, d2 - d1];
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

// ---- exact 1D/2D distance transform (Felzenszwalb) ----------------------------------------------
function edt1(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
/** Squared distance (in samples) from every sample to the nearest sample where src is true. */
function edt2(src, nx, nz) {
  const g = new Float64Array(nx * nz);
  for (let i = 0; i < nx * nz; i++) g[i] = src[i] ? 0 : 1e12;
  const L = Math.max(nx, nz), f = new Float64Array(L), d = new Float64Array(L), v = new Int32Array(L), z = new Float64Array(L + 1);
  for (let i = 0; i < nx; i++) { for (let k = 0; k < nz; k++) f[k] = g[k * nx + i]; edt1(f, nz, d, v, z); for (let k = 0; k < nz; k++) g[k * nx + i] = d[k]; }
  for (let k = 0; k < nz; k++) { for (let i = 0; i < nx; i++) f[i] = g[k * nx + i]; edt1(f, nx, d, v, z); for (let i = 0; i < nx; i++) g[k * nx + i] = d[i]; }
  return g;
}

// ---- style vocabulary ---------------------------------------------------------------------------
export const ROCK_STYLE = {
  // water-worn limestone: rounded, flowstone curtains (vertical drapery), shelves, hollows
  cavern: { wander: 0.26, belly: 0.34, foot: 0.16, crest: 1.95, crestVar: 0.45, n3: 0.16, n3f: 0.75, fine: 0.04, drape: 0.11, drapeF: 2.1, shelf: 0.07, hollow: 0.24, seed: 11 },
  // blocky columnar basalt: columns of their own heights, flat-ish faces, sharp horizontal fractures
  lava: { wander: 0.12, belly: 0.16, foot: 0.08, crest: 1.9, crestVar: 0.3, n3: 0.06, n3f: 1.0, fine: 0.025, columns: 0.6, colOff: 0.2, colH: 0.45, fracture: 0.09, seed: 23 },
  // glacier: smooth scooped faces, horizontal pressure ridges, big overhangs
  ice: { wander: 0.22, belly: 0.4, foot: 0.12, crest: 2.0, crestVar: 0.4, n3: 0.07, n3f: 0.55, fine: 0.012, scoop: 0.2, ridge: 0.08, seed: 37 },
};

/**
 * Prepare the plan of the field.
 * @param d Dungeon
 * @param {{ h: number, crestMin?: (fn: (x:number,z:number,top:number)=>void)=>void }} o
 */
export function makeRockField(d, style, { h, crestSamples = [] }) {
  const S = ROCK_STYLE[style] || ROCK_STYLE.cavern;
  const W = d.w * 2, Hh = d.h * 2;
  const pad = 2.6;
  const x0 = -pad, z0 = -pad;
  const nx = Math.ceil((W + 2 * pad) / h) + 1, nz = Math.ceil((Hh + 2 * pad) / h) + 1;
  const N = nx * nz;
  const solid = new Uint8Array(N), keep = new Float32Array(N).fill(9);   // keep: distance outside a door's clear box (negative inside)
  const lv = new Float32Array(N).fill(-1), tl = new Float32Array(N).fill(-1);
  let maxTop = 0;
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * h, z = z0 + k * h, q = k * nx + i;
    const tx = Math.floor(x / 2), tz = Math.floor(z / 2);
    if (tx < 0 || tz < 0 || tx >= d.w || tz >= d.h) { solid[q] = 1; continue; }
    const t = tz * d.w + tx;
    if (d.kind[t] === KIND.VOID) { solid[q] = 1; continue; }
    const lx = x - tx * 2, lz = z - tz * 2;
    const into = [lz, 2 - lx, 2 - lz, lx];   // N E S W
    let s = 0;
    for (let dir = 0; dir < 4; dir++) {
      const e = d.edges[t * 4 + dir];
      if (e === EDGE.WALL && into[dir] < WALL_T) s = 1;
      if (isDoor(e)) {
        // clear box through the doorway (both sides of the edge), so squeezes stay walkable
        const along = (dir & 1) ? lz - 1 : lx - 1;
        const kd = Math.max(Math.abs(along) - 0.62, into[dir] - 0.75);
        if (kd < keep[q]) keep[q] = kd;
      }
    }
    solid[q] = s;
    const L = d.level[t];
    lv[q] = L; tl[q] = L + (d.kind[t] === KIND.STAIRS ? 1 : 0);
    if (tl[q] > maxTop) maxTop = tl[q];
  }
  // door boxes reach across the edge into the neighbour tile too: spread keep by a cheap dilation
  // (each sample takes the min over a 0.8 in neighbourhood along both axes)
  const rad = Math.ceil(0.8 / h);
  const keep2 = new Float32Array(keep);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const q = k * nx + i; if (keep[q] >= 0.5) continue;
    for (let b = -rad; b <= rad; b++) for (let a = -rad; a <= rad; a++) {
      const ii = i + a, kk = k + b; if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) continue;
      const qq = kk * nx + ii, dd = Math.hypot(a, b) * h;
      const v = keep[q] + dd; if (v < keep2[qq]) keep2[qq] = v;
    }
  }
  // signed plan distance: + inside rock (to the nearest open sample), - over open floor
  const open = new Uint8Array(N); for (let q = 0; q < N; q++) open[q] = solid[q] ? 0 : 1;
  const dO = edt2(open, nx, nz), dS = edt2(solid, nx, nz);
  const sd = new Float32Array(N);
  for (let q = 0; q < N; q++) sd[q] = solid[q] ? Math.sqrt(dO[q]) * h - h / 2 : -(Math.sqrt(dS[q]) * h - h / 2);
  // levels spread from the open floor into the rock (breadth first), then softened inside the rock
  const queue = new Int32Array(N); let qh = 0, qt = 0;
  for (let q = 0; q < N; q++) if (lv[q] >= 0 && !solid[q]) queue[qt++] = q;
  for (let q = 0; q < N; q++) if (solid[q]) { lv[q] = -1; tl[q] = -1; }
  while (qh < qt) {
    const q = queue[qh++], i = q % nx, k = (q / nx) | 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ii = i + a, kk = k + b; if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) continue;
      const qq = kk * nx + ii; if (lv[qq] >= 0) continue;
      lv[qq] = lv[q]; tl[qq] = tl[q]; queue[qt++] = qq;
    }
  }
  for (let q = 0; q < N; q++) if (lv[q] < 0) { lv[q] = 0; tl[q] = 0; }
  const blurIn = (src) => {
    const r = Math.max(1, Math.round(0.5 / h)), out = new Float32Array(src);
    const tmp = new Float32Array(N);
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { let s = 0, c = 0; for (let a = -r; a <= r; a++) { const ii = i + a; if (ii >= 0 && ii < nx) { s += src[k * nx + ii]; c++; } } tmp[k * nx + i] = s / c; }
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const q = k * nx + i; if (!solid[q]) continue; let s = 0, c = 0; for (let b = -r; b <= r; b++) { const kk = k + b; if (kk >= 0 && kk < nz) { s += tmp[kk * nx + i]; c++; } } out[q] = s / c; }
    return out;
  };
  const base = blurIn(lv), topB = blurIn(tl);
  // crest height per plan sample, raised wherever the carved setting's rock must tuck under it
  const crest = new Float32Array(N), wander = new Float32Array(N), belly = new Float32Array(N), colId = new Float32Array(N);
  const cmin = new Float32Array(N).fill(-9), cw = new Float32Array(N);
  const cr = Math.ceil(1.1 / h);
  for (const s of crestSamples) {
    const ci = Math.round((s.x - x0) / h), ck = Math.round((s.z - z0) / h);
    for (let b = -cr; b <= cr; b++) for (let a = -cr; a <= cr; a++) {
      const ii = ci + a, kk = ck + b; if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) continue;
      const dd = Math.hypot(a, b) * h;
      if (dd > 1.1) continue;
      const qq = kk * nx + ii;
      if (s.top > cmin[qq]) cmin[qq] = s.top;
      const wt = 1 - smooth(0.4, 1.1, dd); if (wt > cw[qq]) cw[qq] = wt;
    }
  }
  const sd0 = S.seed;
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const q = k * nx + i, x = x0 + i * h, z = z0 + k * h;
    let c = S.crest + S.crestVar * fbm2(x * 0.28, z * 0.28, sd0 + 1, 3) + 0.18 * fbm2(x * 0.9, z * 0.9, sd0 + 2, 2);
    let w = S.wander * fbm2(x * 0.32, z * 0.32, sd0 + 3, 3) + S.wander * 0.35 * fbm2(x * 1.15, z * 1.15, sd0 + 4, 2);
    if (S.columns) {
      const [id, gap] = cell2(x / S.columns, z / S.columns, sd0 + 5);
      colId[q] = id;
      w += S.colOff * (id * 2 - 1) - 0.06 * (1 - smooth(0, 0.12, gap));   // a narrow notch between columns
      c += S.colH * (id * 2 - 1);
    }
    c = Math.min(2.55, Math.max(1.3, c));
    // where the carved setting's ground meets the mass (void side), the crest stands just proud of
    // it so the two read as one body; between rooms the field's own crest rules
    const own = topB[q] + c;
    // within 0.4 in of the setting's boundary row the crest is pinned just above its ground; it
    // blends back to the field's own crest over the next 0.7 in
    if (cmin[q] > -5) {
      const pin = cmin[q] - 0.07 + 0.08 * (0.5 + 0.5 * fbm2(x * 0.7, z * 0.7, sd0 + 7, 2));
      crest[q] = Math.max(pin, own + (pin - own) * cw[q]);
    } else crest[q] = own;
    wander[q] = w;
    belly[q] = S.belly * smooth(-0.35, 0.6, fbm2(x * 0.22, z * 0.22, sd0 + 6, 2));
  }
  const yMin = -0.62, yMax = maxTop + 2.6 + 0.3;
  // bound on everything density() adds to sd + wander apart from the always-positive belly and foot
  const amp = S.n3 + S.fine + (S.drape || 0) + (S.hollow || 0) + (S.scoop || 0) + (S.fracture || 0) + 0.02;
  return { S, h, x0, z0, nx, nz, sd, keep: keep2, amp, base, crest, wander, belly, colId, yMin, yMax, style };
}

/**
 * Density at plan sample q (world x, z) and height y. Positive inside rock.
 */
export function density(F, q, x, y, z) {
  const S = F.S, b = F.base[q], Hc = F.crest[q], sd = F.sd[q];
  const span = Math.max(0.8, Hc - b), yn = (y - b) / span;
  // plan: wandering line, belly leaning over the floor edge, foot flowing onto the floor
  let p = sd + F.wander[q];
  const yc = Math.min(1, Math.max(0, yn));
  p += F.belly[q] * Math.sin(Math.PI * Math.pow(yc, 0.75)) * (yn < 1 ? 1 : 0);
  p += S.foot * Math.pow(Math.max(0, 1 - yn * 3.5), 2);
  // shape vocabulary
  const sdd = S.seed;
  p += S.n3 * fbm3(x * S.n3f, y * S.n3f * 0.9, z * S.n3f, sdd + 10, 2) + S.fine * vnoise3(x * 4.2, y * 4.2, z * 4.2, sdd + 11);
  if (S.drape) p += S.drape * vnoise3(x * S.drapeF, y * 0.4, z * S.drapeF, sdd + 12);                        // flowstone curtains
  if (S.shelf) p += S.shelf * smooth(0.6, 0.9, vnoise3(x * 0.4, y * 2.2, z * 0.4, sdd + 13));        // shelves
  if (S.hollow) p -= S.hollow * smooth(0.45, 0.9, vnoise3(x * 0.7, y * 0.9, z * 0.7, sdd + 14)) * smooth(0.1, 0.3, yn) * (1 - smooth(0.7, 0.95, yn));
  if (S.scoop) p -= S.scoop * smooth(0.2, 0.9, vnoise3(x * 0.55, y * 0.75, z * 0.55, sdd + 15));     // scooped faces
  if (S.ridge) p += S.ridge * (1 - Math.abs(vnoise3(x * 0.5, y * 3.1, z * 0.5, sdd + 16)));          // pressure ridges
  if (S.fracture) p -= S.fracture * smooth(0.72, 0.95, Math.abs(vnoise3(x * 0.3, y * 2.4 + F.colId[q] * 7, z * 0.3, sdd + 17)));
  // ridge top: a plateau over the wall strip, falling steeply on the void side, rounded crest
  const top = Hc + 0.08 * vnoise3(x * 1.3, 0.3, z * 1.3, sdd + 18) - 2.3 * Math.max(0, sd - 0.42) - y;
  let f = smin(p, top, 0.3);
  f = Math.min(f, y - F.yMin);
  // walkable cores and door clear boxes stay open
  if (sd < 0) f = Math.min(f, 0.42 + sd);
  f = Math.min(f, F.keep[q]);
  return f;
}
