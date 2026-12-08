// Stage 1: sculpt a height field (in inches) for one 2 x 2 inch cell, the way a terrain sculptor
// would: lay out stones, give each its own height and tilt, round and chip the edges, crack and
// pit the faces, cut deep mortar gaps, scribe the game grid. Pure typed-array code.
import { makeFbm, makeRng, hash2, hf2, blur, clamp01, smooth, sampleField, pooled } from './noise.js';

export function makeGrid(cell, pad) {
  const step = 2 / cell;
  return { cell, pad, E: cell + 2 * pad, step, x0: -pad * step };
}

const mod2 = v => { v %= 2; return v < 0 ? v + 2 : v; };

// ---------------------------------------------------------------------------------------------
// Layouts. Each returns { lookup(x, y) -> id >= 0 } in inch space (already warped).
// Shared data (course heights, strata lines) comes from `shared` so every variant of a wall
// lines up with every other variant at the piece seams.

function splitRect(out, rng, x0, y0, x1, y1, depth, o) {
  const w = x1 - x0, h = y1 - y0;
  const p = depth === 0 ? o.split0 : depth === 1 ? o.split1 : o.split2;
  if (depth < 3 && Math.max(w, h) > 2 * o.min && rng.chance(p)) {
    const vertical = w > h * 1.25 ? true : h > w * 1.25 ? false : rng.chance(0.5);
    const t = rng.range(0.32, 0.68);
    if (vertical) { const xm = x0 + w * t; splitRect(out, rng, x0, y0, xm, y1, depth + 1, o); splitRect(out, rng, xm, y0, x1, y1, depth + 1, o); }
    else { const ym = y0 + h * t; splitRect(out, rng, x0, y0, x1, ym, depth + 1, o); splitRect(out, rng, x0, ym, x1, y1, depth + 1, o); }
  } else out.push([x0, y0, x1, y1]);
}

function rectLookup(rects) {
  return (x, y) => {
    for (let k = 0; k < rects.length; k++) {
      const r = rects[k];
      if (x >= r[0] && x < r[2] && y >= r[1] && y < r[3]) return k;
    }
    // warped points that fall just outside every rect: nearest rect by centre
    let best = 0, bd = 1e9;
    for (let k = 0; k < rects.length; k++) {
      const r = rects[k];
      const dx = Math.max(r[0] - x, 0, x - r[2]), dy = Math.max(r[1] - y, 0, y - r[3]);
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = k; }
    }
    return best;
  };
}

/** Floor flagstones aligned to the 1-inch squares, some squares split, some stones spanning two. */
function layoutFlagstones(rng, o) {
  const rects = [];
  const used = new Set();
  const nMerge = rng.chance(o.merge) ? (rng.chance(o.merge * 0.6) ? 2 : 1) : 0;
  for (let m = 0; m < nMerge; m++) {
    const horiz = rng.chance(0.5);
    const a = rng.int(0, 1);
    const key = horiz ? [`0,${a}`, `1,${a}`] : [`${a},0`, `${a},1`];
    if (used.has(key[0]) || used.has(key[1])) continue;
    used.add(key[0]); used.add(key[1]);
    const r = horiz ? [0, a, 2, a + 1] : [a, 0, a + 1, 2];
    // a long stone is often split along its length so it does not dominate
    if (rng.chance(o.mergeSplit)) splitRect(rects, rng, r[0], r[1], r[2], r[3], 2, o);
    else rects.push(r);
  }
  for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
    if (used.has(`${sx},${sy}`)) continue;
    splitRect(rects, rng, sx, sy, sx + 1, sy + 1, 0, o);
  }
  return { lookup: rectLookup(rects), count: rects.length };
}

/** Jittered-grid voronoi plates. Periodic over the 2-inch cell so it can tile. */
function layoutVoronoi(rng, o) {
  const nx = o.nx, ny = o.ny, seed = rng.u32() | 0, jit = o.jitter;
  const px = new Float32Array(nx * ny), py = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    px[j * nx + i] = (i + 0.5 + jit * (hf2(i, j, seed) - 0.5)) * 2 / nx;
    py[j * nx + i] = (j + 0.5 + jit * (hf2(i, j, seed + 7) - 0.5)) * 2 / ny;
  }
  // merge some cells into a neighbour so plates come in mixed sizes, not one uniform grain
  const remap = new Int32Array(nx * ny);
  for (let k = 0; k < nx * ny; k++) remap[k] = k;
  if (o.mergeP) {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (remap[k] !== k || hf2(i, j, seed + 3) >= o.mergeP) continue;
      const right = hf2(i, j, seed + 5) < 0.5;
      const ni = right ? (i + 1) % nx : i, nj = right ? j : (j + 1) % ny;
      const nk = nj * nx + ni;
      if (remap[nk] === nk) remap[nk] = k;
    }
  }
  const ax = o.ax || 1, ay = o.ay || 1;
  const lookup = (x, y) => {
    x = mod2(x); y = mod2(y);
    const gi = Math.floor(x / 2 * nx), gj = Math.floor(y / 2 * ny);
    let best = 0, bd = 1e9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      let ii = gi + di, jj = gj + dj, ox = 0, oy = 0;
      if (ii < 0) { ii += nx; ox = -2; } else if (ii >= nx) { ii -= nx; ox = 2; }
      if (jj < 0) { jj += ny; oy = -2; } else if (jj >= ny) { jj -= ny; oy = 2; }
      const k = jj * nx + ii;
      const dx = (px[k] + ox - x) * ax, dy = (py[k] + oy - y) * ay;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = k; }
    }
    return remap[best];
  };
  return { lookup, count: nx * ny };
}

/** Course heights shared by every variant of a surface. */
export function makeCourses(rng, o) {
  const n = o.courses;
  const hs = [];
  let tot = 0;
  for (let i = 0; i < n; i++) { const h = 1 + (o.courseJitter || 0) * (rng.next() * 2 - 1); hs.push(h); tot += h; }
  const ys = [0];
  for (let i = 0; i < n; i++) ys.push(ys[i] + hs[i] / tot * 2);
  ys[n] = 2;
  return ys;
}

/** Coursed blocks / bricks / planks. */
function layoutCourses(rng, o, shared) {
  const ys = shared.courses;
  const rows = [];
  for (let c = 0; c < ys.length - 1; c++) {
    const xs = [0];
    if (o.bond) {
      const off = (c % 2) * o.bond * 0.5 + (o.bondShift || 0) * c;
      for (let x = mod2(off) - o.bond; x < 2; x += o.bond) if (x > 0) xs.push(x);
    } else {
      const minW = o.minW, maxW = o.maxW;
      let x = rng.range(minW * 0.5, maxW);
      if (o.forceJoint) x = rng.range(minW, maxW);
      while (x < 2 - minW * 0.7) { xs.push(x); x += rng.range(minW, maxW); }
    }
    xs.push(2);
    rows.push(xs);
  }
  const lookup = (x, y) => {
    if (o.periodic) x = mod2(x);
    if (o.periodicY) y = mod2(y);
    let c = 0;
    while (c < ys.length - 2 && y >= ys[c + 1]) c++;
    const xs = rows[c];
    if (o.bond || o.periodic) {
      // wrap: the last block joins the first so blocks cross the cell edge seamlessly
      let k = 0;
      while (k < xs.length - 2 && x >= xs[k + 1]) k++;
      if (k === xs.length - 2 && o.wrapJoin) k = 0;
      return c * 32 + k;
    }
    let k = 0;
    while (k < xs.length - 2 && x >= xs[k + 1]) k++;
    return c * 32 + k;
  };
  return { lookup, count: ys.length * 32, rows };
}

/** Rock strata: wavy bedding planes shared across variants, split by slanted joints. */
function layoutStrata(rng, o, shared) {
  const lines = shared.strata; // [{y, fn}]
  const nb = lines.length - 1;
  const splits = [];
  for (let b = 0; b < nb; b++) {
    const xs = [];
    let x = rng.range(0.15, 0.9);
    while (x < 1.85) { xs.push({ x, slant: rng.range(-0.6, 0.6) }); x += rng.range(o.minW, o.maxW); }
    splits.push(xs);
  }
  const lookup = (x, y) => {
    if (o.periodic) x = mod2(x);
    if (o.periodicY) y = mod2(y);
    let b = 0;
    while (b < nb - 1 && y >= lines[b + 1].y + lines[b + 1].fn(x, 0)) b++;
    const xs = splits[b];
    let k = 0;
    for (let s = 0; s < xs.length; s++) if (x + xs[s].slant * (y - lines[b].y) > xs[s].x) k = s + 1;
    // tiling rock: the piece right of the last fissure continues as the first one across the wrap
    if (o.periodic && k === xs.length) k = 0;
    return b * 32 + k;
  };
  return { lookup, count: nb * 32 };
}

export /**
 * Mixed paving for worn floors: each 1-inch square is a large paver, a run of small bricks in
 * running bond, or a basketweave patch, so a floor is never a uniform grid of identical bricks.
 */
function layoutPaving(rng, o) {
  const sq = [];
  const kinds = o.kinds || ['paver', 'bond', 'basket', 'bond'];
  for (let q = 0; q < 4; q++) {
    const kind = rng.pick(kinds);
    const rot = rng.chance(0.5);
    const split = kind === 'paver' && rng.chance(0.5) ? rng.range(0.35, 0.65) : 0;
    sq.push({ kind, rot, split });
  }
  const lookup = (x, y) => {
    const sx = Math.min(1, Math.max(0, Math.floor(x))), sy = Math.min(1, Math.max(0, Math.floor(y)));
    const Q = sq[sy * 2 + sx];
    let u = x - sx, w = y - sy;
    if (Q.rot) { const t = u; u = w; w = t; }
    let local = 0;
    if (Q.kind === 'paver') local = Q.split && u > Q.split ? 1 : 0;
    else if (Q.kind === 'bond') {
      const row = Math.floor(w / 0.25), off = (row % 2) * 0.25;
      local = row * 5 + Math.floor((u + off) / 0.5);
    } else {
      const bx = Math.floor(u / 0.5), by = Math.floor(w / 0.5);
      const hz = (bx + by) % 2 === 0;
      const lu = u - bx * 0.5, lw = w - by * 0.5;
      local = 8 + (by * 2 + bx) * 2 + (hz ? (lw < 0.25 ? 0 : 1) : (lu < 0.25 ? 0 : 1));
    }
    return (sy * 2 + sx) * 32 + local;
  };
  return { lookup, count: 4 * 32 };
}

export function makeShared(rng, sc) {
  const L = sc.layout;
  const shared = {};
  if (L.type === 'courses') shared.courses = makeCourses(rng.fork('courses'), L);
  if (L.type === 'strata') {
    const r = rng.fork('strata');
    const ys = makeCourses(r, { courses: L.bands, courseJitter: L.bandJitter });
    shared.strata = ys.map((y, i) => {
      if (i === 0 || i === ys.length - 1) return { y, fn: () => 0 };
      const f = makeFbm({ freq: 0.75, octaves: 3, gain: 0.55, seed: r.u32() | 0, periodX: L.periodic ? 2 : 0 });
      return { y, fn: x => f(x, 0.37 * i) * L.wave };
    });
  }
  if (sc.glyphs) shared.glyphSeed = rng.fork('glyphs').u32();
  return shared;
}

function buildLayout(rng, sc, shared) {
  const L = sc.layout;
  switch (L.type) {
    case 'flagstones': return layoutFlagstones(rng, L);
    case 'voronoi': return layoutVoronoi(rng, L);
    case 'courses': return layoutCourses(rng, L, shared);
    case 'strata': return layoutStrata(rng, L, shared);
    case 'paving': return layoutPaving(rng, L);
    default: return { lookup: () => 0, count: 1 };
  }
}

// ---------------------------------------------------------------------------------------------
// Distance from each pixel to the nearest stone boundary: exact Euclidean transform
// (Felzenszwalb & Huttenlocher), then a one-pixel blur so bevels shade without terracing.
function edt1d(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let sx = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (sx <= z[k]) { k--; sx = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = sx; z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const dq = q - v[k]; d[q] = dq * dq + f[v[k]]; }
}

// Along a tiling axis the transform runs on the core cell repeated three times, so a stone that
// crosses the wrap gets the same distances on both sides (the extended grid alone is too narrow
// for large stones).
function edgeDistance(id, grid, perX, perY) {
  const { E, pad, cell: C } = grid;
  const W = perX ? C : E, H = perY ? C : E, ox = perX ? pad : 0, oy = perY ? pad : 0;
  const INF = 1e12;
  const at = (i, j) => {
    if (perX) i = ((i % C) + C) % C;
    if (perY) j = ((j % C) + C) % C;
    if (i < 0 || j < 0 || i >= W || j >= H) return -2;
    return id[(j + oy) * E + i + ox];
  };
  const g = new Float64Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = at(i, j);
    const n = [at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)];
    const diff = v < 0 || n.some(q => q !== -2 && q !== v);
    g[j * W + i] = diff ? 0 : INF;
  }
  const L = 3 * Math.max(W, H);
  const f = new Float64Array(L), d = new Float64Array(L), vv = new Int32Array(L), z = new Float64Array(L + 1);
  const pass = (len, periodic, get, set) => {
    if (periodic) {
      for (let r = 0; r < 3; r++) for (let q = 0; q < len; q++) f[r * len + q] = get(q);
      edt1d(f, 3 * len, d, vv, z);
      for (let q = 0; q < len; q++) set(q, d[len + q]);
    } else {
      for (let q = 0; q < len; q++) f[q] = get(q);
      edt1d(f, len, d, vv, z);
      for (let q = 0; q < len; q++) set(q, d[q]);
    }
  };
  for (let i = 0; i < W; i++) pass(H, perY, q => g[q * W + i], (q, val) => { g[q * W + i] = val; });
  for (let j = 0; j < H; j++) pass(W, perX, q => g[j * W + q], (q, val) => { g[j * W + q] = val; });
  const out = new Float32Array(E * E);
  for (let j = 0; j < E; j++) for (let i = 0; i < E; i++) {
    const k = j * E + i;
    if (id[k] < 0) continue;
    const ci = perX ? (((i - pad) % C) + C) % C : i, cj = perY ? (((j - pad) % C) + C) % C : j;
    // boundary pixels sit half a pixel from the true joint
    out[k] = Math.sqrt(g[cj * W + ci]) + 0.5;
  }
  const b = blur(out, E, 1, 1);
  for (let k = 0; k < E * E; k++) if (id[k] < 0) b[k] = 0;
  return b;
}

// ---------------------------------------------------------------------------------------------
// Invented glyphs built from rings, dots, arcs, waves and stems in a unit box (x 0..1, y 0..1).
// Curves dominate so the band never spells anything in a real alphabet.
function makeGlyphs(seed, count) {
  const glyphs = [];
  const r = (g, k) => hash2(g, k, seed) / 4294967296;
  for (let g = 0; g < count; g++) {
    const els = [];
    const kind = Math.floor(r(g, 1) * 6);
    if (kind === 0) { els.push({ t: 'ring', x: 0.5, y: 0.62, r: 0.3 }, { t: 'dot', x: 0.5, y: 0.62, r: 0.1 }, { t: 'seg', x0: 0.5, y0: 0.0, x1: 0.5, y1: 0.3 }); }
    else if (kind === 1) { els.push({ t: 'wave', y: 0.3, a: 0.1, f: 2 }, { t: 'wave', y: 0.7, a: 0.1, f: 2 }); if (r(g, 2) < 0.5) els.push({ t: 'dot', x: 0.5, y: 0.5, r: 0.09 }); }
    else if (kind === 2) { els.push({ t: 'arc', x: 0.5, y: 0.25, r: 0.32, a0: 0, a1: Math.PI }, { t: 'seg', x0: 0.5, y0: 0.25, x1: 0.5, y1: 1.0 }, { t: 'dot', x: 0.5, y: 0.0, r: 0.08 }); }
    else if (kind === 3) { const n = 2 + Math.floor(r(g, 3) * 2); for (let k = 0; k < n; k++) els.push({ t: 'arc', x: 0.5, y: 0.15 + k * 0.3, r: 0.3, a0: Math.PI, a1: 2 * Math.PI }); }
    else if (kind === 4) { els.push({ t: 'ring', x: 0.5, y: 0.5, r: 0.36 }, { t: 'ring', x: 0.5, y: 0.5, r: 0.14 }); }
    else { els.push({ t: 'seg', x0: 0.2, y0: 0.0, x1: 0.2, y1: 1.0 }, { t: 'arc', x: 0.2, y: 0.7, r: 0.3, a0: -Math.PI / 2, a1: Math.PI / 2 }, { t: 'dot', x: 0.75, y: 0.15, r: 0.09 }); }
    glyphs.push(els);
  }
  return glyphs;
}

function glyphDist(els, x, y, gw, gh) {
  // distances in inches: scale unit coords by the glyph box
  let d = 1e9;
  for (const e of els) {
    let v;
    if (e.t === 'seg') v = segDist(x, y, e.x0 * gw, e.y0 * gh, e.x1 * gw, e.y1 * gh);
    else if (e.t === 'dot') v = Math.max(0, Math.hypot(x - e.x * gw, y - e.y * gh) - e.r * gw) * 2;
    else if (e.t === 'ring') v = Math.abs(Math.hypot(x - e.x * gw, y - e.y * gw * gh / gw) - e.r * gw);
    else if (e.t === 'arc') {
      const dx = x - e.x * gw, dy = y - e.y * gh;
      let a = Math.atan2(dy, dx); if (a < e.a0) a += 2 * Math.PI;
      if (a >= e.a0 && a <= e.a1) v = Math.abs(Math.hypot(dx, dy) - e.r * gw);
      else {
        const p0x = e.x * gw + Math.cos(e.a0) * e.r * gw, p0y = e.y * gh + Math.sin(e.a0) * e.r * gw;
        const p1x = e.x * gw + Math.cos(e.a1) * e.r * gw, p1y = e.y * gh + Math.sin(e.a1) * e.r * gw;
        v = Math.min(Math.hypot(x - p0x, y - p0y), Math.hypot(x - p1x, y - p1y));
      }
    } else if (e.t === 'wave') {
      if (x < 0 || x > gw) v = 1e9;
      else v = Math.abs(y - (e.y * gh + e.a * gh * Math.sin(x / gw * Math.PI * 2 * e.f / 2 * 2)));
    }
    if (v < d) d = v;
  }
  return d;
}

function segDist(px, py, x0, y0, x1, y1) {
  const dx = x1 - x0, dy = y1 - y0;
  const t = clamp01(((px - x0) * dx + (py - y0) * dy) / (dx * dx + dy * dy));
  const ex = px - x0 - t * dx, ey = py - y0 - t * dy;
  return Math.sqrt(ex * ex + ey * ey);
}

// ---------------------------------------------------------------------------------------------
/**
 * Sculpt one cell. Returns typed arrays over the extended grid (cell + gutter on each side).
 * h: height in inches. prof: 0 in mortar, rising to 1 on a stone's top. stone: per-pixel id.
 */
export function sculptCell(sc, grid, rng, shared, variant) {
  const { E, x0, step } = grid;
  const N = E * E;
  const perX = !!sc.periodic?.[0], perY = !!sc.periodic?.[1];
  const PX = perX ? 2 : 0, PY = perY ? 2 : 0;
  const border = sc.border || 'none';     // 'all' | 'y' | 'none'
  const seed = rng.u32() | 0;
  const layout = buildLayout(rng.fork('layout'), sc, shared);

  // --- stone id map through a low-frequency domain warp so joints wander like hand-cut stone
  const warpAmp = sc.warp ?? 0.03;
  const wfx = makeFbm({ freq: sc.warpFreq ?? 2, octaves: 2, gain: 0.45, seed: seed + 11, periodX: PX, periodY: PY });
  const wfy = makeFbm({ freq: sc.warpFreq ?? 2, octaves: 2, gain: 0.45, seed: seed + 23, periodX: PX, periodY: PY });
  const id = new Int32Array(N);
  const X = new Float32Array(E), Y = new Float32Array(E);
  for (let i = 0; i < E; i++) X[i] = x0 + (i + 0.5) * step;
  for (let j = 0; j < E; j++) Y[j] = x0 + (j + 0.5) * step;
  const bx = border === 'all', by = border === 'all' || border === 'y';
  const WX = sampleField(grid, wfx, 4, pooled('WX', N)), WY = sampleField(grid, wfy, 4, pooled('WY', N));
  for (let j = 0, k = 0; j < E; j++) {
    const y = Y[j];
    for (let i = 0; i < E; i++, k++) {
      const x = X[i];
      if ((bx && (x < 0 || x >= 2)) || (by && (y < 0 || y >= 2))) { id[k] = -1; continue; }
      id[k] = layout.lookup(x + warpAmp * WX[k], y + warpAmp * WY[k]);
    }
  }
  // rubble: small broken bricks and stone chips lying in earth (sewer ground). Stamped into the id
  // map as their own stones, so they get bevels, chips and picked colours like any stone.
  let rubbleN = 0;
  if (sc.rubble) {
    const R = sc.rubble, rr = makeRng(`${seed}/rubble`);
    const wrapX = perX ? [-2, 0, 2] : [0], wrapY = perY ? [-2, 0, 2] : [0];
    rubbleN = R.n;
    for (let n = 0; n < R.n; n++) {
      const cx = rr.range(0, 2), cy = rr.range(0, 2);
      const w = rr.range(R.w[0], R.w[1]), hh = w * rr.range(R.h[0], R.h[1]);
      const ang = rr.range(0, Math.PI), ca = Math.cos(ang), sa = Math.sin(ang);
      const cut = rr.range(-0.4, 0.4);   // one corner broken off
      const r = Math.hypot(w, hh) / step;
      for (const ox of wrapX) for (const oy of wrapY) {
        const pi = (cx + ox - x0) / step - 0.5, pj = (cy + oy - x0) / step - 0.5;
        const i0 = Math.max(0, Math.floor(pi - r)), i1 = Math.min(E - 1, Math.ceil(pi + r));
        const j0 = Math.max(0, Math.floor(pj - r)), j1 = Math.min(E - 1, Math.ceil(pj + r));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const k = j * E + i;
          if (id[k] < 0) continue;
          const wx = (i - pi) * step + 0.02 * WX[k], wy = (j - pj) * step + 0.02 * WY[k];
          const u = wx * ca + wy * sa, v = -wx * sa + wy * ca;
          if (Math.abs(u) < w / 2 && Math.abs(v) < hh / 2 && u / w + v / hh < 0.5 + cut * 0.5 + 0.35) id[k] = 1 + n;
        }
      }
    }
  }
  const dist = edgeDistance(id, grid, perX, perY);

  // --- per-stone parameters, keyed by id through a hash so they need no table
  const maxId = Math.max(layout.count, rubbleN) + 2;
  const sBase = new Float32Array(maxId), sTx = new Float32Array(maxId), sTy = new Float32Array(maxId);
  const sMiss = new Uint8Array(maxId), sIce = new Uint8Array(maxId);
  const sCrack = new Uint8Array(maxId), sCx = new Float32Array(maxId), sCy = new Float32Array(maxId), sN = new Float32Array(maxId);
  // centroids; on a tiling axis use a circular mean so a stone split by the wrap stays whole
  const sSx = new Float32Array(maxId), sSy = new Float32Array(maxId);
  const TAU = Math.PI;   // 2 inches -> 2*pi
  for (let k = 0; k < N; k++) {
    const v = id[k];
    if (v < 0) continue;
    const x = X[k % E], y = Y[(k / E) | 0];
    if (perX) { sCx[v] += Math.cos(x * TAU); sSx[v] += Math.sin(x * TAU); } else sCx[v] += x;
    if (perY) { sCy[v] += Math.cos(y * TAU); sSy[v] += Math.sin(y * TAU); } else sCy[v] += y;
    sN[v]++;
  }
  const relief = sc.relief;
  for (let v = 0; v < maxId; v++) {
    if (sN[v]) {
      sCx[v] = perX ? Math.atan2(sSx[v], sCx[v]) / TAU : sCx[v] / sN[v];
      sCy[v] = perY ? Math.atan2(sSy[v], sCy[v]) / TAU : sCy[v] / sN[v];
    }
    const r1 = hf2(v, 1, seed), r2 = hf2(v, 2, seed), r3 = hf2(v, 3, seed);
    sBase[v] = relief * (sc.stoneBase + sc.stoneJitter * (r1 * 2 - 1));
    if (sc.rubble) sBase[v] = relief * (v === 0 ? sc.rubble.earth : sc.rubble.base + sc.stoneJitter * (r1 * 2 - 1));
    const ang = r2 * 6.2832, tl = (sc.tilt ?? 0.03) * relief * (0.4 + 0.6 * r3);
    sTx[v] = Math.cos(ang) * tl; sTy[v] = Math.sin(ang) * tl;
    // a stone that covers the whole tileable cell cannot tilt (it would step at the wrap)
    if ((sc.rubble || sc.layout.type === 'none') && v === 0) { sTx[v] = 0; sTy[v] = 0; }
    sCrack[v] = hf2(v, 4, seed) < (sc.crackStones ?? 0.25) ? 1 : 0;
    // only small bricks go missing; a lost paver would read as a hole in the tile
    sMiss[v] = sN[v] * step * step < 0.2 && hf2(v * 7 + 3, 6, seed ^ 0x51ed27) < (sc.missing ?? 0) ? 1 : 0;
    sIce[v] = hf2(v, 7, seed) < (sc.iceShare ?? 0) ? 1 : 0;
  }

  const surf = makeFbm({ freq: sc.surfFreq ?? 5, octaves: sc.surfOct ?? 3, gain: 0.55, seed: seed + 31, periodX: PX, periodY: PY, sx: sc.surfSx || 1, sy: sc.surfSy || 1 });
  const chipF = makeFbm({ freq: sc.chipFreq ?? 7, octaves: 2, gain: 0.5, seed: seed + 41, periodX: PX, periodY: PY });
  const crackF = makeFbm({ freq: sc.crackFreq ?? 1.5, octaves: 3, gain: 0.5, seed: seed + 51, periodX: PX, periodY: PY });
  const crackM = makeFbm({ freq: 2, octaves: 2, gain: 0.5, seed: seed + 53, periodX: PX, periodY: PY });
  const SURF = sampleField(grid, surf, 1, pooled('SURF', N)), CHIP = sampleField(grid, chipF, 2, pooled('CHIP', N));
  // Fine detail that only exists at full resolution (grit, chisel marks, hairline cracks, fine
  // pits). It fades in with the pixel density, never moves a stone or a joint, and uses its own
  // hash streams, so the quick pass and the full pass share one layout.
  const fineK = smooth(0.0095, 0.0045, step) * (sc.fine ?? 1);
  const gritAmt = (sc.grit ?? 0.012) * relief * fineK;
  const GRIT = gritAmt > 0 ? sampleField(grid, makeFbm({ freq: 38, octaves: 1, seed: seed + 91, periodX: PX, periodY: PY, kind: 'value' }), 1, pooled('GRIT', N)) : null;
  const hairAmt = (sc.hairline ?? 0) * relief * fineK;
  const HAIR = hairAmt > 0 ? sampleField(grid, makeFbm({ freq: 2.6, octaves: 3, gain: 0.5, seed: seed + 93, periodX: PX, periodY: PY }), 2, pooled('HAIR', N)) : null;
  const HAIRM = hairAmt > 0 ? sampleField(grid, makeFbm({ freq: 1.6, octaves: 2, gain: 0.5, seed: seed + 94, periodX: PX, periodY: PY }), 4, pooled('HAIRM', N)) : null;
  const chiselAmt = (sc.chisel ?? 0) * relief * fineK;
  const chiselSp = sc.chiselSpacing ?? 0.045;
  // fine pits: tiny, many, in their own lattice
  const FPIT = pooled('FPIT', N, true);
  const fpitAmt = (sc.finePits ?? 0.05) * relief * fineK;
  if (fpitAmt > 0) {
    const n = Math.round(60 * 2), cellIn = 2 / n;
    const wrapX = perX ? [-2, 0, 2] : [0], wrapY = perY ? [-2, 0, 2] : [0];
    const dens = sc.finePitDensity ?? 0.05;
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      if (hf2(a, b, seed + 81) >= dens) continue;
      const cx = (a + hf2(a, b, seed + 82)) * cellIn, cy = (b + hf2(a, b, seed + 83)) * cellIn;
      const rad = cellIn * (0.35 + 0.6 * hf2(a, b, seed + 84)), rp = rad / step;
      for (const ox of wrapX) for (const oy of wrapY) {
        const pi = (cx + ox - x0) / step - 0.5, pj = (cy + oy - x0) / step - 0.5;
        const i0 = Math.max(0, Math.floor(pi - rp)), i1 = Math.min(E - 1, Math.ceil(pi + rp));
        const j0 = Math.max(0, Math.floor(pj - rp)), j1 = Math.min(E - 1, Math.ceil(pj + rp));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const dd = ((i - pi) * (i - pi) + (j - pj) * (j - pj)) / (rp * rp);
          if (dd < 1) { const v = (1 - dd); const k = j * E + i; if (v > FPIT[k]) FPIT[k] = v; }
        }
      }
    }
  }
  const anyCrack = (sc.crackDepth ?? 0.35) > 0 && (sc.crackStones ?? 0.25) > 0;
  const CRF = anyCrack ? sampleField(grid, crackF, 2, pooled('CRF', N)) : null, CRM = anyCrack ? sampleField(grid, crackM, 4, pooled('CRM', N)) : null;
  // pits: round dimples stamped at jittered lattice points (thresholded noise makes square dashes)
  const pitFreq = sc.pitFreq ?? 18;
  const PIT = pooled('PIT', N, true);
  if ((sc.pits ?? 0.15) > 0) {
    const n = Math.round(pitFreq * 2), cellIn = 2 / n;
    const dens = clamp01((1 - (sc.pitThr ?? 0.72)) * 2.5);
    const wrapX = perX ? [-2, 0, 2] : [0], wrapY = perY ? [-2, 0, 2] : [0];
    const clusterF = makeFbm({ freq: 2.2, octaves: 2, gain: 0.5, seed: seed + 66, periodX: PX, periodY: PY, kind: 'value' });
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      const cx = (a + hf2(a, b, seed + 62)) * cellIn, cy = (b + hf2(a, b, seed + 63)) * cellIn;
      // clustered: pitting gathers in patches instead of an even sprinkle
      const local = dens * (0.25 + 1.5 * clusterF(cx, cy));
      if (hf2(a, b, seed + 61) >= local) continue;
      const sz = hf2(a, b, seed + 64);
      const rad = cellIn * (0.12 + 0.55 * sz * sz), depth = 0.4 + 0.6 * hf2(a, b, seed + 65);
      const ang = hf2(a, b, seed + 67) * Math.PI, el = 0.45 + 0.55 * hf2(a, b, seed + 68);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const rp = rad / step;
      for (const ox of wrapX) for (const oy of wrapY) {
        const pi = (cx + ox - x0) / step - 0.5, pj = (cy + oy - x0) / step - 0.5;
        const i0 = Math.max(0, Math.floor(pi - rp)), i1 = Math.min(E - 1, Math.ceil(pi + rp));
        const j0 = Math.max(0, Math.floor(pj - rp)), j1 = Math.min(E - 1, Math.ceil(pj + rp));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const u = (i - pi) * ca + (j - pj) * sa, w = (-(i - pi) * sa + (j - pj) * ca) / el;
          const dd = (u * u + w * w) / (rp * rp);
          if (dd < 1) { const v = depth * (1 - dd) * (1 - dd); const k = j * E + i; if (v > PIT[k]) PIT[k] = v; }
        }
      }
    }
  }

  // knocks: chunks broken off stone edges and corners. Stamped where a random probe lands right
  // on a joint, so they bite into the bevel instead of floating mid-face.
  const KN = pooled('KN', N, true);
  const nKn = sc.knocks ?? 0;
  if (nKn > 0) {
    const kr = makeRng(`${seed}/knocks`);
    const wrapX = perX ? [-2, 0, 2] : [0], wrapY = perY ? [-2, 0, 2] : [0];
    const lim = (sc.mortar ?? 0.02) + 0.025;
    let placed = 0;
    // the probe asks the layout itself (in inches), not the pixel grid, so a quick low-resolution
    // pass and the full pass knock the same chunks out of the same stones
    const idAt = (x, y) => {
      if ((bx && (x < 0 || x >= 2)) || (by && (y < 0 || y >= 2))) return -1;
      return layout.lookup(x + warpAmp * wfx(x, y), y + warpAmp * wfy(x, y));
    };
    const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.707, 0.707], [-0.707, 0.707], [0.707, -0.707], [-0.707, -0.707]];
    for (let t = 0; t < nKn * 40 && placed < nKn; t++) {
      const cx = kr.range(0, 2), cy = kr.range(0, 2);
      const c0 = idAt(cx, cy);
      let near = false;
      if (c0 >= 0) for (const [dx, dy] of D8) if (idAt(cx + dx * lim, cy + dy * lim) !== c0) { near = true; break; }
      if (!near) { kr.next(); continue; }
      placed++;
      const rad = kr.range(0.035, 0.11) * (sc.knockSize ?? 1), rp = rad / step;
      const ang = kr.range(0, Math.PI), el = kr.range(0.5, 1);
      const ca = Math.cos(ang), sa = Math.sin(ang);
      for (const ox of wrapX) for (const oy of wrapY) {
        const pi = (cx + ox - x0) / step - 0.5, pj = (cy + oy - x0) / step - 0.5;
        const i0 = Math.max(0, Math.floor(pi - rp)), i1 = Math.min(E - 1, Math.ceil(pi + rp));
        const j0 = Math.max(0, Math.floor(pj - rp)), j1 = Math.min(E - 1, Math.ceil(pj + rp));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const u = (i - pi) * ca + (j - pj) * sa, w = (-(i - pi) * sa + (j - pj) * ca) / el;
          const dd = Math.sqrt(u * u + w * w) / rp;
          if (dd < 1) { const v = rad * (1 - dd * dd); const k = j * E + i; if (v > KN[k]) KN[k] = v; }
        }
      }
    }
  }

  const h = pooled('h', N), prof = pooled('prof', N), crack = pooled('crack', N, true), groove = pooled('groove', N, true);
  const mw = sc.mortar ?? 0.025, bev = sc.bevel ?? 0.06, dome = (sc.dome ?? 0.15) * relief, domeW = sc.domeW ?? 0.25;
  const surfAmp = (sc.surfAmp ?? 0.08) * relief, chipAmt = sc.chips ?? 0.05, chipThr = sc.chipThr ?? 0.15;
  const crackW = sc.crackW ?? 0.035, crackD = (sc.crackDepth ?? 0.35) * relief, pitAmt = (sc.pits ?? 0.15) * relief;
  const mortarH = (sc.mortarDepth ?? 0.0) * relief;
  const grid1 = sc.grid, rim = sc.rim;
  const sharpness = sc.profilePow ?? 2;
  for (let j = 0, k = 0; j < E; j++) {
    const y = Y[j];
    for (let i = 0; i < E; i++, k++) {
      const x = X[i];
      const v = id[k];
      let hv;
      const sv = SURF[k], mortarNoise = surfAmp * 0.6 * sv;
      if (v < 0) { hv = mortarH + mortarNoise; prof[k] = 0; }
      else if (sMiss[v]) {
        // a brick gone missing: a dark socket a little below the joints, rough bottom
        hv = mortarH - 0.15 * relief + mortarNoise; prof[k] = 0;
      }
      else {
        const d = dist[k] * step;
        const c = CHIP[k];
        const dEff = d - chipAmt * Math.max(0, c - chipThr) * 2.5 - KN[k];
        const t = clamp01((dEff - mw) / bev);
        const p = 1 - Math.pow(1 - t, sharpness);
        const domeT = clamp01((dEff - mw) / domeW);
        let ddx = x - sCx[v], ddy = y - sCy[v];
        if (perX) ddx -= 2 * Math.round(ddx / 2);
        if (perY) ddy -= 2 * Math.round(ddy / 2);
        const top = sBase[v] + sTx[v] * ddx + sTy[v] * ddy + dome * (domeT * (2 - domeT)) + surfAmp * sv;
        hv = mortarH + mortarNoise + (top - mortarH - mortarNoise) * p;
        prof[k] = p;
        if (sCrack[v] && crackD > 0) {
          const n = Math.abs(CRF[k]);
          const m = smooth(-0.1, 0.25, CRM[k]);
          const cv = (1 - smooth(crackW * 0.3, crackW, n)) * m * t;
          if (cv > 0) { hv -= crackD * cv; crack[k] = cv; }
        }
        if (pitAmt > 0 && PIT[k] > 0) hv -= pitAmt * PIT[k] * p;
        if (fineK > 0) {
          if (GRIT) hv += gritAmt * (GRIT[k] - 0.5) * 2 * p;
          if (fpitAmt > 0 && FPIT[k] > 0) hv -= fpitAmt * FPIT[k] * p;
          if (HAIR) {
            // hairline cracks: thin wandering lines on some stones, patchy along their length
            const hn = Math.abs(HAIR[k]);
            const hw = 0.012;
            const hm = smooth(0.05, 0.3, HAIRM[k]) * (hf2(v, 9, seed) < (sc.hairStones ?? 0.5) ? 1 : 0);
            const hc = (1 - smooth(hw * 0.25, hw, hn)) * hm * t;
            if (hc > 0) { hv -= hairAmt * hc; if (hc * 0.6 > crack[k]) crack[k] = hc * 0.6; }
          }
          if (chiselAmt > 0) {
            // tool marks: parallel shallow strokes across a dressed face, one direction per stone
            // tiling surfaces keep the strokes on an axis with a spacing that divides the period
            let ang = hf2(v, 10, seed) * Math.PI, sp = chiselSp;
            if (perX || perY) { ang = hf2(v, 10, seed) < 0.5 ? 0 : Math.PI / 2; sp = 2 / Math.round(2 / chiselSp); }
            const u = ddx * Math.cos(ang) + ddy * Math.sin(ang);
            const ph = u / sp + hf2(v, 11, seed) * 4 + 0.6 * SURF[k];
            const f = ph - Math.floor(ph);
            const groove = f < 0.5 ? f * 2 : (1 - f) * 2;
            hv -= chiselAmt * (1 - groove) * (1 - groove) * smooth(0.2, 0.7, p) * (0.6 + 0.4 * CHIP[k]);
          }
        }
      }
      if (grid1 && x > 0 && x < 2 && y > 0 && y < 2) {
        // scribed 1-inch grid: a narrow V groove, straight and unwarped, cut across stones
        const gx = Math.abs(x - 1), gy = Math.abs(y - 1);
        const g = Math.max(clamp01(1 - gx / grid1.w), clamp01(1 - gy / grid1.w));
        if (g > 0) { const gg = Math.sqrt(g); hv -= grid1.depth * relief * gg; groove[k] = gg; }
      }
      if (rim) {
        const e = Math.min(x, 2 - x, y, 2 - y);
        if (e < rim.w) { const q = 1 - Math.max(0, e) / rim.w; hv -= rim.drop * relief * q * q; }
      }
      h[k] = hv;
    }
  }

  // --- icicle facets: vertical ridges on ice stones (a triangle wave, so faces stay flat and
  // catch light like cut planes); a gentle warp keeps the ridges from looking ruled
  if (sc.iceFacets) {
    const F = sc.iceFacets, a = F.amp * relief;
    for (let j = 0, k = 0; j < E; j++) for (let i = 0; i < E; i++, k++) {
      const v = id[k];
      if (v < 0 || !sIce[v] || prof[k] <= 0) continue;
      const ph = hf2(v, 8, seed) * 7 + WX[k] * 0.8;
      const t = X[i] * F.f + ph;
      const tri = 1 - 2 * Math.abs(t - Math.floor(t) - 0.5) * 2;
      h[k] += a * tri * prof[k];
    }
  }
  // --- embedded rounded stones: domes pushed up out of the rock with a thin seat around them
  if (sc.cobbles) {
    const C2 = sc.cobbles, cr = makeRng(`${seed}/cobbles`);
    const wrapX = perX ? [-2, 0, 2] : [0], wrapY = perY ? [-2, 0, 2] : [0];
    for (let n = 0; n < C2.n; n++) {
      const cx = cr.range(0.15, 1.85), cy = cr.range(0.15, 1.85), rad = cr.range(C2.rmin, C2.rmax), el = cr.range(0.6, 1), ang = cr.range(0, Math.PI);
      const ca = Math.cos(ang), sa = Math.sin(ang), rp = rad / step * 1.25, amp = C2.amp * relief;
      for (const ox of wrapX) for (const oy of wrapY) {
        const pi = (cx + ox - x0) / step - 0.5, pj = (cy + oy - x0) / step - 0.5;
        const i0 = Math.max(0, Math.floor(pi - rp)), i1 = Math.min(E - 1, Math.ceil(pi + rp));
        const j0 = Math.max(0, Math.floor(pj - rp)), j1 = Math.min(E - 1, Math.ceil(pj + rp));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const k = j * E + i;
          if (id[k] < 0) continue;
          const u = (i - pi) * ca + (j - pj) * sa, w = (-(i - pi) * sa + (j - pj) * ca) / el;
          const d = Math.sqrt(u * u + w * w) / (rad / step);
          if (d < 1) { const top = relief * (sc.stoneBase ?? 0.7) * 0.85 + amp * Math.sqrt(1 - d * d); if (top > h[k]) { h[k] = top; prof[k] = 1; } }
          else if (d < 1.2) h[k] -= amp * (C2.seat ?? 0.5) * (1 - Math.abs(d - 1.1) / 0.1);
        }
      }
    }
  }

  // --- woven cloth: over-under threads, period chosen to divide the 2-inch cell
  let weave = null;
  if (sc.weave) {
    const f = sc.weave.f, a = sc.weave.amp * relief;
    weave = new Float32Array(N);
    for (let j = 0, k = 0; j < E; j++) for (let i = 0; i < E; i++, k++) {
      const u = X[i] * f, w = Y[j] * f;
      const cu = Math.floor(u), cw = Math.floor(w);
      const over = ((cu + cw) & 1) ? 1 : -1;
      const su = Math.sin((u - cu) * Math.PI), sw = Math.sin((w - cw) * Math.PI);
      const t = over > 0 ? su * (0.6 + 0.4 * sw) : sw * (0.6 + 0.4 * su);
      weave[k] = t * 2 - 1;
      h[k] += a * t;
    }
  }
  // --- rivets on a lattice; they land near plate corners and edges
  if (sc.rivets) {
    const R = sc.rivets, r = R.r, pitch = R.pitch, off = R.offset ?? pitch / 4, a = R.height * relief;
    for (let j = 0, k = 0; j < E; j++) for (let i = 0; i < E; i++, k++) {
      const lx = ((X[i] - off) % pitch + pitch) % pitch - pitch / 2, ly = ((Y[j] - off) % pitch + pitch) % pitch - pitch / 2;
      const dd = Math.sqrt(lx * lx + ly * ly) / r;
      if (dd < 1) { h[k] += a * Math.sqrt(1 - dd * dd); prof[k] = 1; }
    }
  }

  // --- carved glyph band (tomb walls)
  let glyph = null, band = null;
  if (sc.glyphs && shared.courses) {
    const G = sc.glyphs;
    const ys = shared.courses;
    const band0 = ys[G.course], band1 = ys[G.course + 1];
    const bh = band1 - band0;
    const gseed = (shared.glyphSeed ^ Math.imul(variant + 1, 0x9e3779b1)) | 0;
    const gw = G.width, gap = G.gap;
    const nG = Math.floor(2 / (gw + gap));
    const glyphs = makeGlyphs(gseed, nG);
    const pitch = 2 / nG;
    const gy0 = band0 + bh * 0.2, gy1 = band1 - bh * 0.2;
    const sw = G.stroke;
    glyph = new Float32Array(N);
    band = [band0, band1];
    for (let j = 0; j < E; j++) {
      const y = Y[j];
      if (y < gy0 - sw || y > gy1 + sw) continue;
      for (let i = 0; i < E; i++) {
        const x = X[i];
        if (x < 0 || x >= 2) continue;
        const gi = Math.floor(x / pitch);
        const g = glyphs[gi];
        const lx = (x - gi * pitch - (pitch - gw) / 2) / gw, ly = (y - gy0) / (gy1 - gy0);
        const dmin = glyphDist(g, lx * gw, ly * (gy1 - gy0), gw, gy1 - gy0);
        const m = 1 - smooth(sw * 0.45, sw, dmin);
        const k = j * E + i;
        if (m > 0 && prof[k] > 0.5) { glyph[k] = m; h[k] -= G.depth * relief * m; }
      }
    }
  }

  // --- drifted fill (sand, snow): settles into the low places, sculpted not painted
  let fill = null;
  if (sc.fill) {
    const F = sc.fill;
    const lowF = makeFbm({ freq: F.freq ?? 1.5, octaves: 3, gain: 0.5, seed: seed + 71, periodX: PX, periodY: PY });
    const hb = blur(h, E, Math.max(2, Math.round(0.12 / step)), 2);
    fill = new Float32Array(N);
    const LOW = sampleField(grid, lowF, 4);
    for (let j = 0, k = 0; j < E; j++) for (let i = 0; i < E; i++, k++) {
      // the tile's own rim slope takes drifted snow too when asked (ice floors: the seam between
      // tiles otherwise showed as a speckled strip of bare dark rock)
      if (id[k] < 0 && !F.border) continue;
      let amt = id[k] < 0 ? 1 : smooth(F.thr, F.thr + 0.35, LOW[k]);
      // drifts piled against the foot of a wall face (cell y runs up the wall)
      if (F.low) amt = Math.max(amt, (F.lowAmt ?? 1) * (1 - smooth(F.low * 0.4, F.low, Y[j] + 0.25 * (LOW[k] - 0.5))));
      if (F.edge) {
        // drifts bank up against the tile rim and deepest in its corners
        const ex = Math.min(X[i], 2 - X[i]), ey = Math.min(Y[j], 2 - Y[j]);
        const nearE = 1 - smooth(0.04, F.edgeW ?? 0.3, Math.min(ex, ey));
        const corner = (1 - smooth(0.05, 0.55, ex)) * (1 - smooth(0.05, 0.55, ey));
        amt = Math.max(amt, F.edge * Math.max(nearE * (0.3 + 0.9 * LOW[k]), corner * 1.2));
        // the outermost band is solid snow: profiles that hang a skirt off the tile rim sample it
        if (F.border && Math.min(ex, ey) < 0.07) amt = 1;
      }
      if (amt <= 0) continue;
      const level = hb[k] - relief * F.below + relief * F.amount * amt;
      if (level > h[k]) {
        const dep = level - h[k];
        h[k] = level;
        fill[k] = smooth(0, relief * 0.08, dep);
      }
    }
  }

  return { h, id, prof, crack, groove, glyph, band, fill, dist, layout, weave, surf: SURF, sIce: sc.iceShare ? sIce : null, maxId };
}

/**
 * Derive normal (tangent-space xyz in [-1,1]), cavity (0 open .. 1 deep recess) and convexity
 * (0 flat .. 1 sharp raised edge) from a height field in inches.
 */
export function deriveMaps(h, grid, sc) {
  const { E, step } = grid;
  const N = E * E;
  const relief = sc.relief;
  const strength = sc.normalStrength ?? 1.5;
  const nrm = new Float32Array(N * 3);
  const inv = strength / (2 * step);
  for (let j = 0, k = 0; j < E; j++) {
    const jm = j > 0 ? j - 1 : j, jp = j < E - 1 ? j + 1 : j;
    for (let i = 0; i < E; i++, k++) {
      const im = i > 0 ? i - 1 : i, ip = i < E - 1 ? i + 1 : i;
      const gx = (h[j * E + ip] - h[j * E + im]) * inv;
      const gy = (h[jp * E + i] - h[jm * E + i]) * inv;
      const l = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      nrm[k * 3] = -gx * l; nrm[k * 3 + 1] = -gy * l; nrm[k * 3 + 2] = l;
    }
  }
  const bL = blur(h, E, Math.max(2, Math.round(0.09 / step)), 2);
  const bS = blur(h, E, Math.max(2, Math.round(0.045 / step)), 2);
  const cavity = new Float32Array(N), convex = new Float32Array(N), micro = new Float32Array(N);
  const cs = 1 / (relief * (sc.cavityScale ?? 0.22));
  const vs = 1 / (relief * (sc.convexScale ?? 0.18)), ms = 1 / (relief * (sc.microScale ?? 0.05));
  for (let k = 0; k < N; k++) {
    cavity[k] = clamp01((bL[k] - h[k]) * cs);
    // convex: stone-scale (edges and corners stand proud of their surroundings)
    convex[k] = clamp01((h[k] - bL[k]) * vs);
    // micro: grain-scale bumps, what a dry brush skims on a flat face
    micro[k] = Math.max(-1, Math.min(1, (h[k] - bS[k]) * ms));
  }
  return { nrm, cavity, convex, micro };
}
