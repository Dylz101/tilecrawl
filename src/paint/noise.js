// Seeded hashing and noise for the paint pipeline. Self-contained on purpose: src/shared is written
// concurrently and texture output must stay byte-stable regardless of changes there.
// Everything is integer-hash based (Math.imul), so results are identical across JS engines.

/** FNV-1a over UTF-16 code units, then avalanche. */
export function hashString(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return mix32(h);
}

/** murmur3 finaliser: cheap full avalanche of a 32-bit int. */
export function mix32(h) {
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export function hash2(x, y, seed) {
  return mix32(Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1));
}

export function hash3(x, y, z, seed) {
  return mix32(Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x1b873593) ^ Math.imul(seed | 0, 0x9e3779b1));
}

/** Hash to float in [0,1). */
export const hf2 = (x, y, seed) => hash2(x, y, seed) / 4294967296;

/**
 * sfc32 stream seeded from a string. fork(label) derives an independent stream from the seed
 * string + label without advancing the parent, matching the shared rng contract in SPEC.
 */
export function makeRng(seed) {
  const s = String(seed);
  let a = hashString(s + '#a'), b = hashString(s + '#b'), c = hashString(s + '#c'), d = 1;
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b | 0) + d | 0;
    d = d + 1 | 0;
    a = b ^ b >>> 9;
    b = c + (c << 3) | 0;
    c = c << 21 | c >>> 11;
    c = c + t | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  const rng = {
    seed: s,
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor((hi - lo + 1) * next()),
    chance: p => next() < p,
    pick: arr => arr[Math.floor(arr.length * next())],
    /** roughly normal, mean 0, sd ~1 */
    gauss: () => (next() + next() + next() + next() - 2) * 1.7320508,
    u32: () => Math.floor(next() * 4294967296) >>> 0,
    fork: label => makeRng(s + '/' + label),
  };
  return rng;
}

const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
const GX = new Float32Array([1, -1, 1, -1, 1.4142, -1.4142, 0, 0]);
const GY = new Float32Array([1, 1, -1, -1, 0, 0, 1.4142, -1.4142]);

// Seeded permutation tables, cached per seed. Lattice coordinates are wrapped to the tile period
// before lookup when an axis tiles; otherwise the table's own 256-cell period is far larger than
// any 2-inch cell at the frequencies used.
const PERMS = new Map();
function permFor(seed) {
  let p = PERMS.get(seed);
  if (p) return p;
  p = new Uint8Array(512);
  for (let i = 0; i < 256; i++) p[i] = i;
  let s = mix32(seed ^ 0x5bd1e995) || 1;
  for (let i = 255; i > 0; i--) {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    const j = s % (i + 1);
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  if (PERMS.size > 4096) PERMS.clear();
  PERMS.set(seed, p);
  return p;
}

/**
 * Periodic 2D gradient noise in roughly [-1,1]. px, py are lattice periods (integers); pass BIG
 * for an axis that does not need to tile.
 */
export function perlin(x, y, px, py, seed) {
  return perlinP(permFor(seed | 0), x, y, px, py);
}

export function perlinP(P, x, y, px, py) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  let x0, x1, y0, y1;
  if (px === BIG) { x0 = xi & 255; x1 = (x0 + 1) & 255; }
  else { x0 = xi % px; if (x0 < 0) x0 += px; x1 = x0 + 1 === px ? 0 : x0 + 1; x0 &= 255; x1 &= 255; }
  if (py === BIG) { y0 = yi & 255; y1 = (y0 + 1) & 255; }
  else { y0 = yi % py; if (y0 < 0) y0 += py; y1 = y0 + 1 === py ? 0 : y0 + 1; y0 &= 255; y1 &= 255; }
  const a = P[x0], b = P[x1];
  const h00 = P[a + y0] & 7, h10 = P[b + y0] & 7, h01 = P[a + y1] & 7, h11 = P[b + y1] & 7;
  const n00 = GX[h00] * xf + GY[h00] * yf;
  const n10 = GX[h10] * (xf - 1) + GY[h10] * yf;
  const n01 = GX[h01] * xf + GY[h01] * (yf - 1);
  const n11 = GX[h11] * (xf - 1) + GY[h11] * (yf - 1);
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const r0 = n00 + (n10 - n00) * u, r1 = n01 + (n11 - n01) * u;
  return (r0 + (r1 - r0) * v) * 0.95;
}

/** Periodic value noise in [0,1]; cheaper and blotchier than perlin, good for patches. */
export function vnoise(x, y, px, py, seed) {
  return vnoiseP(permFor((seed | 0) ^ 0x3c6ef372), x, y, px, py);
}

/** Permutation table for vnoiseP, so hot loops skip the cache lookup. */
export const vperm = seed => permFor((seed | 0) ^ 0x3c6ef372);
export const pperm = seed => permFor(seed | 0);

export function vnoiseP(P, x, y, px, py) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  let x0, x1, y0, y1;
  if (px === BIG) { x0 = xi & 255; x1 = (x0 + 1) & 255; }
  else { x0 = xi % px; if (x0 < 0) x0 += px; x1 = x0 + 1 === px ? 0 : x0 + 1; x0 &= 255; x1 &= 255; }
  if (py === BIG) { y0 = yi & 255; y1 = (y0 + 1) & 255; }
  else { y0 = yi % py; if (y0 < 0) y0 += py; y1 = y0 + 1 === py ? 0 : y0 + 1; y0 &= 255; y1 &= 255; }
  const pa = P[x0], pb = P[x1];
  const a = P[pa + y0] / 255, b = P[pb + y0] / 255, c = P[pa + y1] / 255, d = P[pb + y1] / 255;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export const BIG = 1 << 20;

/**
 * A noise field sampler in inch space. freq = lattice cells per inch. periodX/periodY are the
 * tile periods in inches (0 = no tiling). Lattice periods are freq*period so octaves stay
 * seamless as long as freq*period is an integer; callers pick freqs that satisfy this.
 */
export function makeFbm({ freq = 4, octaves = 3, gain = 0.5, lac = 2, seed = 1, periodX = 0, periodY = 0, kind = 'perlin', sx = 1, sy = 1 }) {
  const fx = freq * sx, fy = freq * sy;
  const oct = [];
  let amp = 1, norm = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    // snap tiling axes to a whole number of lattice cells per period so the octave is seamless
    let lx = fx * f, ly = fy * f;
    const px = periodX ? Math.max(1, Math.round(lx * periodX)) : BIG;
    const py = periodY ? Math.max(1, Math.round(ly * periodY)) : BIG;
    if (periodX) lx = px / periodX;
    if (periodY) ly = py / periodY;
    oct.push({ lx, ly, px, py,
      amp, P: kind === 'value' ? vperm((seed + o * 1013) | 0) : pperm((seed + o * 1013) | 0) });
    norm += amp; amp *= gain; f *= lac;
  }
  const inv = 1 / norm;
  const fn = kind === 'value' ? vnoiseP : perlinP;
  return (x, y) => {
    let s = 0;
    for (let o = 0; o < oct.length; o++) {
      const q = oct[o];
      s += q.amp * fn(q.P, x * q.lx, y * q.ly, q.px, q.py);
    }
    return s * inv;
  };
}

/** Fill a Float32Array field over a grid using a sampler fn(x,y) in inches. */
export function fillField(out, grid, fn) {
  const { E, x0, step } = grid;
  for (let j = 0, k = 0; j < E; j++) {
    const y = x0 + (j + 0.5) * step;
    for (let i = 0; i < E; i++, k++) out[k] = fn(x0 + (i + 0.5) * step, y);
  }
  return out;
}

/**
 * Separable box blur, repeated passes approximate a gaussian. Edges clamp. Works in place via a
 * scratch buffer. Radius in pixels.
 */
export function blur(src, E, radius, passes = 2, out = new Float32Array(src.length)) {
  const r = Math.max(1, Math.round(radius));
  const tmp = new Float32Array(src.length);
  let a = src, b = tmp;
  const inv = 1 / (2 * r + 1);
  for (let p = 0; p < passes; p++) {
    // horizontal a -> b
    for (let j = 0; j < E; j++) {
      const row = j * E;
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += a[row + Math.min(E - 1, Math.max(0, i))];
      for (let i = 0; i < E; i++) {
        b[row + i] = acc * inv;
        acc += a[row + Math.min(E - 1, i + r + 1)] - a[row + Math.max(0, i - r)];
      }
    }
    // vertical b -> out
    const dst = p === passes - 1 ? out : (a === src ? new Float32Array(src.length) : a);
    for (let i = 0; i < E; i++) {
      let acc = 0;
      for (let j = -r; j <= r; j++) acc += b[Math.min(E - 1, Math.max(0, j)) * E + i];
      for (let j = 0; j < E; j++) {
        dst[j * E + i] = acc * inv;
        acc += b[Math.min(E - 1, j + r + 1) * E + i] - b[Math.max(0, j - r) * E + i];
      }
    }
    a = dst;
  }
  return out;
}

export const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
export const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Evaluate fn(x, y) (inch space) on every c-th pixel of the grid and bilinearly upsample.
 * Low-frequency fields do not need per-pixel evaluation; this keeps a style set inside budget.
 */
export function sampleField(grid, fn, c = 4, out) {
  const { E, x0, step } = grid;
  out = out || new Float32Array(E * E);
  if (c <= 1) return fillField(out, grid, fn);
  const n = Math.ceil((E - 1) / c) + 1;
  const cs = new Float32Array(n * n);
  for (let b = 0; b < n; b++) {
    const y = x0 + (b * c + 0.5) * step;
    for (let a = 0; a < n; a++) cs[b * n + a] = fn(x0 + (a * c + 0.5) * step, y);
  }
  const inv = 1 / c;
  const A = new Int32Array(E), A1 = new Int32Array(E), T = new Float32Array(E);
  for (let i = 0; i < E; i++) { const a = Math.floor(i * inv); A[i] = a; A1[i] = Math.min(a + 1, n - 1); T[i] = i * inv - a; }
  for (let j = 0; j < E; j++) {
    const r0 = A[j] * n, r1 = A1[j] * n, ty = T[j], row = j * E;
    for (let i = 0; i < E; i++) {
      const a = A[i], a1 = A1[i], tx = T[i];
      const p = cs[r0 + a], q = cs[r0 + a1], r = cs[r1 + a], s = cs[r1 + a1];
      const top = p + (q - p) * tx;
      out[row + i] = top + (r + (s - r) * tx - top) * ty;
    }
  }
  return out;
}

// Scratch buffers reused across cells: generation runs one cell at a time and packs it before
// the next starts, so recycling avoids most garbage-collector time. zero=true clears it.
const POOL = new Map();
export function pooled(name, n, zero = false) {
  let b = POOL.get(name);
  if (!b || b.length !== n) { b = new Float32Array(n); POOL.set(name, b); return b; }
  if (zero) b.fill(0);
  return b;
}
