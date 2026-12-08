// Height field of the rock the dungeon is carved into (setting 'carved'). Pure: typed arrays and
// numbers only, no three.js, so it can be checked in Node.
//
// Two nested lattices, both offset by 1/8 inch from the tile lattice:
// - inner: 1/4 inch spacing over the grid plus INNER_MARGIN, carrying the joins with the walls;
// - outer: 1 inch spacing over the apron beyond it, every fourth inner vertex coinciding with one.
// The offset puts a vertex row 1/8 inch inside every wall (walls are 1/2 inch thick, back face on
// the tile edge), so the rock's boundary and its vertical skirt sit inside the wall bodies and no
// gap can open between rock and wall. A cell is rock when it touches a void tile (or the outside).
//
// Height = blend of (a) the measured top of each wall that borders the rock, sampled on that inner
// row, so the rock follows every wall and stays just under its cap, and (b) a far field diffused
// from the room levels over the whole apron; plus relief noise (fissures, outcrops, swells) that
// grows away from the walls and calms far out, and the entrance cutting.
import { TILE, ELEV, KIND, DX, DY } from '../../shared/constants.js';
import { fbm3, noise3, smooth, hashF } from '../profiles/rock-geom.js';

export const S_IN = 0.25;
export const S_OUT = 1;
export const INNER_MARGIN = 10;      // inches of fine lattice beyond the grid (holds the entrance cutting)
export const SKIRT_Y = -0.62;        // bottom of the hidden skirts inside the walls
const OFF = 0.125;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * Cellular noise on jittered cells of `size` inches: the nearest feature point (its cell id and
 * centre) and the gap to the second nearest, for broken bedrock plates with cracks between them.
 */
function cellular(x, z, size, seed) {
  const gx = Math.floor(x / size), gz = Math.floor(z / size);
  let f1 = 1e9, f2 = 1e9, id = 0, cx = 0, cz = 0;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const ix = gx + a, iz = gz + b;
    const px = (ix + 0.15 + 0.7 * hashF(ix, iz, seed, 1)) * size, pz = (iz + 0.15 + 0.7 * hashF(ix, iz, seed, 2)) * size;
    const dd = Math.hypot(px - x, pz - z);
    if (dd < f1) { f2 = f1; f1 = dd; id = ix * 7919 + iz; cx = px; cz = pz; } else if (dd < f2) f2 = dd;
  }
  return { f1, f2, id, cx, cz };
}

/**
 * @param {object} d Dungeon
 * @param {{x:number,z:number,c:number}[]} samples wall-top constraints on the inner row of each wall bordering rock
 * @param {object} P style parameters (setting/styles.js)
 * @param {number} gap inches from the grid to the rim
 */
export function makeField(d, samples, P, gap) {
  const W = d.w * TILE, Hh = d.h * TILE;
  const seed = P.seed | 0;
  // ---- lattices ----
  const ix0 = -INNER_MARGIN + OFF, iz0 = -INNER_MARGIN + OFF;
  const inx = Math.round((W + 2 * INNER_MARGIN) / S_IN), inz = Math.round((Hh + 2 * INNER_MARGIN) / S_IN);   // cells, multiples of 4
  const A = Math.ceil(gap + 9);                        // apron beyond the inner rect, inches (rim sits at gap + margin)
  const ox0 = ix0 - A, oz0 = iz0 - A;
  const onx = inx / 4 + 2 * A, onz = inz / 4 + 2 * A;
  const tileKind = (tx, tz) => (tx < 0 || tz < 0 || tx >= d.w || tz >= d.h) ? KIND.VOID : d.kind[tz * d.w + tx];
  const voidAt = (tx, tz) => tileKind(tx, tz) === KIND.VOID;

  // ---- far field: tile-level values diffused over an extended tile grid ----
  const M = Math.ceil((INNER_MARGIN + A) / TILE) + 2;
  const tw = d.w + 2 * M, th = d.h + 2 * M;
  const T = new Float32Array(tw * th), fixed = new Uint8Array(tw * th);
  const sumC = new Float32Array(d.w * d.h), nC = new Uint16Array(d.w * d.h);
  for (const s of samples) {
    if (s.tile == null) continue;
    sumC[s.tile] += s.c; nC[s.tile]++;
  }
  let gSum = 0, gN = 0;
  for (let i = 0; i < d.w * d.h; i++) {
    if (d.kind[i] === KIND.VOID) continue;
    const tx = i % d.w, tz = (i / d.w) | 0;
    const v = nC[i] ? sumC[i] / nC[i] : d.level[i] * ELEV + P.nominal;
    const k = (tz + M) * tw + tx + M;
    T[k] = v; fixed[k] = 1; gSum += v; gN++;
  }
  const G = gN ? gSum / gN : P.nominal;
  // initial guess and the border held at the mean so the far apron settles to one plain
  for (let k = 0; k < tw * th; k++) if (!fixed[k]) T[k] = G;
  for (let it = 0; it < 260; it++) {
    for (let tz = 1; tz < th - 1; tz++) for (let tx = 1; tx < tw - 1; tx++) {
      const k = tz * tw + tx;
      if (fixed[k]) continue;
      T[k] = (T[k - 1] + T[k + 1] + T[k - tw] + T[k + tw]) * 0.25 * 0.985 + G * 0.015;
    }
  }
  // distance (inches) from each extended tile centre to the nearest non-void tile, chamfer 3-4
  const DT = new Float32Array(tw * th).fill(1e9);
  for (let k = 0; k < tw * th; k++) if (fixed[k]) DT[k] = 0;
  for (let pass = 0; pass < 2; pass++) {
    const fw = pass === 0;
    for (let a = 0; a < tw * th; a++) {
      const k = fw ? a : tw * th - 1 - a;
      const tx = k % tw, tz = (k / tw) | 0;
      const nb = fw ? [[-1, 0], [0, -1], [-1, -1], [1, -1]] : [[1, 0], [0, 1], [1, 1], [-1, 1]];
      for (const [ddx, ddz] of nb) {
        const x = tx + ddx, z = tz + ddz;
        if (x < 0 || z < 0 || x >= tw || z >= th) continue;
        const v = DT[z * tw + x] + (ddx && ddz ? 1.414 : 1) * TILE;
        if (v < DT[k]) DT[k] = v;
      }
    }
  }
  const bil = (arr, x, z) => {
    const fx = clamp(x / TILE - 0.5 + M, 0, tw - 1.001), fz = clamp(z / TILE - 0.5 + M, 0, th - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * tw + i;
    return (arr[k] * (1 - u) + arr[k + 1] * u) * (1 - v) + (arr[k + tw] * (1 - u) + arr[k + tw + 1] * u) * v;
  };
  const far = (x, z) => bil(T, x, z);
  // distance from the dungeon's footprint: 0 at the walls, growing over the apron
  const roomDist = (x, z) => Math.max(0, bil(DT, x, z) - 1);
  const gridDist = (x, z) => Math.hypot(Math.max(0, -x, x - W), Math.max(0, -z, z - Hh));

  // ---- wall samples bucketed per inch ----
  const bucket = new Map();
  const bkey = (bx, bz) => bx * 65536 + bz;
  for (const s of samples) {
    const k = bkey(Math.floor(s.x), Math.floor(s.z));
    if (!bucket.has(k)) bucket.set(k, []);
    bucket.get(k).push(s);
  }
  const NEAR_R = 1.6;
  /** Weighted wall-top value near (x, z) and the distance to the nearest sample. */
  function nearWall(x, z) {
    let sw = 0, sc = 0, dmin = Infinity, cNear = 0;
    const bx = Math.floor(x), bz = Math.floor(z);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const L = bucket.get(bkey(bx + a, bz + b));
      if (!L) continue;
      for (const s of L) {
        const dd = Math.hypot(s.x - x, s.z - z);
        if (dd > NEAR_R) continue;
        const w = 1 / Math.pow(dd * dd + 0.004, 1.6);
        sw += w; sc += w * s.c;
        if (dd < dmin) { dmin = dd; cNear = s.c; }
      }
    }
    return sw > 0 ? { v: sc / sw, dmin, cNear } : null;
  }

  // ---- entrance cutting ----
  const e = d.entrance;
  const ei = e.ty * d.w + e.tx;
  const eL = d.level[ei] * ELEV;
  const eX = e.tx * TILE + 1 + DX[e.dir], eZ = e.ty * TILE + 1 + DY[e.dir];
  const eDx = DX[e.dir], eDz = DY[e.dir];
  const cutFloor = eL - 0.07;
  /** Returns the cutting's ground height at (x, z) given the rock height there, or the rock height. */
  function cutting(x, z, h) {
    const rx = x - eX, rz = z - eZ;
    const t = rx * eDx + rz * eDz, u = Math.abs(-rx * eDz + rz * eDx);
    if (t < -0.2 || t > 11 || u > 5.5) return h;
    const tt = Math.max(0, t);
    const rise = smooth(2.2, 9.5, tt);
    const floor = cutFloor + 0.05 * (fbm3(x * 1.3, 0, z * 1.3, seed + 77) * 0.5) * smooth(0.5, 2, tt);
    const f = floor + (h - floor) * rise;
    const w = 0.95 + 0.2 * tt;
    const side = smooth(w, w + 1.1 + 0.12 * tt, u);
    return Math.min(h, f + (h - f) * side);
  }

  // ---- relief ----
  const amp = P.amp, fis = P.fissure, outc = P.outcrop;
  /** Base height before relief (wall-top blend). */
  function baseAt(x, z, nw) {
    const fv = far(x, z);
    if (!nw) return fv;
    return nw.v + (fv - nw.v) * smooth(0.3, 1.5, nw.dmin);
  }
  function plateAt(x, z, size = P.plate ?? 3.2) {
    const wx = x + 0.6 * fbm3(x * 0.4, 1.7, z * 0.4, seed + 11, 2), wz = z + 0.6 * fbm3(x * 0.4, 5.3, z * 0.4, seed + 12, 2);
    const c = cellular(wx, wz, size, seed + 13);
    c.wx = wx; c.wz = wz;
    return c;
  }
  // ---- what the ground is made of, in world space (shared by relief, tint and the surface blend) ----
  const BL = P.blend || {};
  /** 0..1: where the rock has shattered into small pieces (clusters ten to twenty inches across), or
   *  for banded styles (sewer) where rubble bands run through the earth. */
  function shatterAt(x, z) {
    if (BL.bands) {
      const t = (x * 0.55 + z * 0.84) * 0.16 + 2.2 * fbm3(x * 0.04, 6.6, z * 0.04, seed + 31, 3);
      return smooth(0.35, 0.8, Math.sin(t)) * smooth(0.3, 0.6, fbm3(x * 0.07, 1.2, z * 0.07, seed + 32, 2) * 0.5 + 0.5);
    }
    const a = fbm3(x * 0.055, 2.2, z * 0.055, seed + 33, 3), b = fbm3(x * 0.14, 4.4, z * 0.14, seed + 34, 2);
    // clusters, not fields: only the upper tail of the two noises shatters
    return Math.max(smooth(0.3, 0.48, a), 0.75 * smooth(0.42, 0.6, b));
  }
  /** 0..1 on a few long fracture lines that run for many inches and branch (thin, so only on the fine lattice). */
  function fractureAt(x, z) {
    const wx = x + 3 * fbm3(x * 0.05, 0.3, z * 0.05, seed + 41, 2), wz = z + 3 * fbm3(x * 0.05, 9.3, z * 0.05, seed + 42, 2);
    const main = 1 - Math.abs(noise3(wx * 0.06, 1.1, wz * 0.06, seed + 43) * 2 - 1) * 26;
    const br = (1 - Math.abs(noise3(wx * 0.15, 5.1, wz * 0.15, seed + 44) * 2 - 1) * 30) * smooth(0.1, 0.4, fbm3(x * 0.08, 7.7, z * 0.08, seed + 45, 2));
    return clamp(Math.max(main, br), 0, 1);
  }
  /** Stepped ledges where strata end: a low-frequency field quantised into terraces with steep risers. */
  function ledgeAt(x, z) {
    if (!P.ledge) return 0;
    const n = (fbm3(x * 0.04, 3.9, z * 0.04, seed + 51, 3) * 0.5 + 0.5) * (P.ledgeSteps ?? 3) + 0.15 * fbm3(x * 0.3, 1, z * 0.3, seed + 52, 2);
    const f = Math.floor(n), t = n - f;
    return P.ledge * (f + smooth(0.78, 0.98, t));
  }
  /**
   * Paint tint multiplied over the ground texture per vertex: two scales of macro drift (tens of
   * inches), darker shattered ground and dark fracture lines, and per style what lies high or low.
   */
  function tintAt(x, z, h, base) {
    const drift = fbm3(x * 0.05, 3.3, z * 0.05, seed + 21, 2), drift2 = fbm3(x * 0.017, 8.1, z * 0.017, seed + 23, 2);
    const low = smooth(0.1, -0.4, h - base), raised = smooth(0.05, 0.5, h - base);
    const sh = shatterAt(x, z), fr = fractureAt(x, z) * (1 - smooth(10, 20, gridDist(x, z)));
    const c = plateAt(x, z, 1.3), pv = (hashF(c.id, 7, seed, 3) - 0.5) * sh;
    let v = (1 + 0.24 * drift + 0.22 * drift2 + 0.3 * pv) * (1 - 0.12 * sh) * (1 - 0.4 * fr), r = 1 + 0.05 * drift2, g = 1, b = 1 - 0.05 * drift2;
    const tint = P.tint || {};
    const mix = (k, t) => { r += (t[0] - r) * k; g += (t[1] - g) * k; b += (t[2] - b) * k; };
    if (tint.raised) mix(raised * 0.8, tint.raised);
    if (tint.low) mix(low, tint.low);
    if (tint.patch) mix(smooth(0.15, 0.45, fbm3(x * 0.07, 8.8, z * 0.07, seed + 22, 3)) * 0.7, tint.patch);
    return [r * v, g * v, b * v];
  }
  /** Weight of the broken surface (0 bare sweeps, 1 broken pieces / scree / drift / ice) at a vertex. */
  function mixAt(x, z, h, base, slope) {
    const nw = nearWall(x, z), near = nw ? nw.dmin : 9;
    let w = (BL.mask ?? 0.9) * shatterAt(x, z) + (BL.frac ?? 0.4) * fractureAt(x, z)
      + (BL.low ?? 0.5) * smooth(0.05, -0.45, h - base) + (BL.steep ?? 0) * smooth(0.45, 1.3, slope)
      + (BL.near ?? 0) * (1 - smooth(0.6, 1.6, near)) + 0.18 * fbm3(x * 0.3, 2.9, z * 0.3, seed + 61, 2) + (BL.bias ?? 0);
    return clamp(w, 0, 1);
  }
  function reliefAt(x, z, nw) {
    const rd = roomDist(x, z), gd = gridDist(x, z);
    const near = nw ? nw.dmin : 9;
    // close to a wall: only small dips, so caps stay proud; then the large forms; far out: broad, calm swells
    const grow = smooth(0.25, 2.2, near) * smooth(0.0, 3.0, rd + near * 0.5);
    const calm = 1 - 0.55 * smooth(10, 26, gd);
    let r = 0;
    // large forms first: hollows and humps a foot across, then smaller undulation; fine bumps are texture
    r += amp * grow * calm * (fbm3(x * 0.11, 0.5, z * 0.11, seed + 1, 3) * 1.0 + fbm3(x * 0.35, 2.5, z * 0.35, seed + 2, 2) * 0.25);
    // stepped ledges where strata end
    r += grow * calm * (ledgeAt(x, z) - (P.ledge ?? 0) * (P.ledgeSteps ?? 3) * 0.5);
    // quarried away in steps beside the walls: the worked face drops toward each room
    if (P.quarry) r += P.quarry * (smooth(1.05, 1.3, near) + 0.6 * smooth(2.6, 2.85, near)) - P.quarry * 1.3;
    // shattered clusters: small pieces, each lifted and tilted, cracked apart
    const sh = shatterAt(x, z);
    if (sh > 0.01) {
      const c = plateAt(x, z, P.shard ?? 1.4), wx = c.wx, wz = c.wz;
      const hp = hashF(c.id, 3, seed, 9) - 0.5, tx = hashF(c.id, 4, seed, 9) - 0.5, tz = hashF(c.id, 5, seed, 9) - 0.5;
      const lift = hp * 0.5 + (tx * (wx - c.cx) + tz * (wz - c.cz)) * 0.4;
      const crack = 1 - smooth(0.03, 0.14, c.f2 - c.f1);
      r += (P.shatterAmp ?? 0.3) * sh * grow * (lift - 0.8 * crack);
    }
    // a few long fractures that bite down along their length
    r -= fis * fractureAt(x, z) * smooth(0.5, 1.8, near) * (1 - smooth(10, 20, gd));
    // outcrops in the wider rock away from the rooms
    const oc = fbm3(x * 0.09, 9.1, z * 0.09, seed + 5, 3);
    r += outc * smooth(0.2, 0.55, oc) * smooth(1.5, 5, rd) * smooth(1.2, 3, near);
    // broad swells over the far apron, rising a little toward the rim
    r += P.swell * smooth(4, 22, gd) * (fbm3(x * 0.05, 4.4, z * 0.05, seed + 6, 2) * 0.8 + 0.35 * smooth(gap * 0.5, gap, gd));
    if (near < 0.75) r = Math.min(r, 0);
    return r;
  }
  function heightAt(x, z) {
    const nw = nearWall(x, z);
    let h = baseAt(x, z, nw) + reliefAt(x, z, nw);
    // never above the nearest wall's top within reach of its back face
    if (nw && nw.dmin < 0.6) h = Math.min(h, nw.cNear + 0.02);
    return cutting(x, z, h);
  }
  /** Where the surface goes in the lowered-wall view: just under the cut walls, relief flattened. */
  function cutTarget(x, z, h, base) {
    const lv = base - P.nominal;    // the level this rock was derived from
    return Math.min(h, lv + 0.29 + 0.12 * clamp(h - base, -1.5, 2));
  }

  // ---- inner lattice ----
  const inV = (inx + 1) * (inz + 1);
  const iH = new Float32Array(inV), iB = new Float32Array(inV);
  for (let j = 0; j <= inz; j++) for (let i = 0; i <= inx; i++) {
    const x = ix0 + i * S_IN, z = iz0 + j * S_IN, k = j * (inx + 1) + i;
    const nw = nearWall(x, z);
    iB[k] = baseAt(x, z, nw);
    iH[k] = heightAt(x, z);
  }
  // boundary vertices between coarse ones: linear along the edge so the outer lattice meets them crack-free
  const fixEdge = (get, set, n) => { for (let a = 0; a < n; a += 4) for (let q = 1; q < 4; q++) set(a + q, get(a) + (get(a + 4) - get(a)) * q / 4); };
  for (const j of [0, inz]) {
    fixEdge(a => iH[j * (inx + 1) + a], (a, v) => { iH[j * (inx + 1) + a] = v; }, inx);
    fixEdge(a => iB[j * (inx + 1) + a], (a, v) => { iB[j * (inx + 1) + a] = v; }, inx);
  }
  for (const i of [0, inx]) {
    fixEdge(a => iH[a * (inx + 1) + i], (a, v) => { iH[a * (inx + 1) + i] = v; }, inz);
    fixEdge(a => iB[a * (inx + 1) + i], (a, v) => { iB[a * (inx + 1) + i] = v; }, inz);
  }
  const rock = new Uint8Array(inx * inz);
  for (let j = 0; j < inz; j++) for (let i = 0; i < inx; i++) {
    const x0 = ix0 + i * S_IN + 1e-4, x1 = ix0 + (i + 1) * S_IN - 1e-4;
    const z0 = iz0 + j * S_IN + 1e-4, z1 = iz0 + (j + 1) * S_IN - 1e-4;
    const ta = Math.floor(x0 / TILE), tb = Math.floor(x1 / TILE), sa = Math.floor(z0 / TILE), sb = Math.floor(z1 / TILE);
    rock[j * inx + i] = (voidAt(ta, sa) || voidAt(tb, sa) || voidAt(ta, sb) || voidAt(tb, sb)) ? 1 : 0;
  }

  // ---- outer lattice ----
  const outV = (onx + 1) * (onz + 1);
  const oH = new Float32Array(outV), oB = new Float32Array(outV);
  const innerI0 = A, innerI1 = A + inx / 4, innerJ0 = A, innerJ1 = A + inz / 4;
  for (let j = 0; j <= onz; j++) for (let i = 0; i <= onx; i++) {
    const k = j * (onx + 1) + i;
    if (i >= innerI0 && i <= innerI1 && j >= innerJ0 && j <= innerJ1) {
      // shared with (or hidden under) the inner lattice: copy so the seam matches exactly
      const ii = (i - innerI0) * 4, jj = (j - innerJ0) * 4, ki = jj * (inx + 1) + ii;
      oH[k] = iH[ki]; oB[k] = iB[ki];
      continue;
    }
    const x = ox0 + i * S_OUT, z = oz0 + j * S_OUT;
    oB[k] = far(x, z);
    oH[k] = heightAt(x, z);
  }
  const outerCell = (i, j) => !(i >= innerI0 && i < innerI1 && j >= innerJ0 && j < innerJ1);

  /** Surface height anywhere on the apron (bilinear on the lattice that covers the point). */
  function surfaceAt(x, z) {
    const fi = (x - ix0) / S_IN, fj = (z - iz0) / S_IN;
    if (fi >= 0 && fj >= 0 && fi < inx && fj < inz) {
      const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, k = j * (inx + 1) + i, n = inx + 1;
      return (iH[k] * (1 - u) + iH[k + 1] * u) * (1 - v) + (iH[k + n] * (1 - u) + iH[k + n + 1] * u) * v;
    }
    const gi = clamp((x - ox0) / S_OUT, 0, onx - 1e-3), gj = clamp((z - oz0) / S_OUT, 0, onz - 1e-3);
    const i = Math.floor(gi), j = Math.floor(gj), u = gi - i, v = gj - j, k = j * (onx + 1) + i, n = onx + 1;
    return (oH[k] * (1 - u) + oH[k + 1] * u) * (1 - v) + (oH[k + n] * (1 - u) + oH[k + n + 1] * u) * v;
  }
  /** True when (x, z) lies on rock (not inside a room or corridor tile, nor within a wall). */
  function onRock(x, z, pad = 0) {
    for (const [a, b] of [[-pad, -pad], [pad, -pad], [-pad, pad], [pad, pad]]) {
      if (!voidAt(Math.floor((x + a) / TILE), Math.floor((z + b) / TILE))) return false;
    }
    return true;
  }
  /** True when (x, z) is inside the entrance cutting (keep rubble and spires out of it). */
  function inCutting(x, z, pad = 0.6) {
    const rx = x - eX, rz = z - eZ;
    const t = rx * eDx + rz * eDz, u = Math.abs(-rx * eDz + rz * eDx);
    return t > -0.5 && t < 10.5 && u < 0.95 + 0.2 * Math.max(0, t) + 1.1 + pad;
  }

  /** The fissure lines' signed field (fissures run along its zero set) and how deep they bite there. */
  function fissureAt(x, z) {
    // the molten seams follow the long fractures: their centre line is where the warped noise crosses 0.5
    const wx = x + 3 * fbm3(x * 0.05, 0.3, z * 0.05, seed + 41, 2), wz = z + 3 * fbm3(x * 0.05, 9.3, z * 0.05, seed + 42, 2);
    const fq = noise3(wx * 0.06, 1.1, wz * 0.06, seed + 43) * 2 - 1;
    const nw = nearWall(x, z), near = nw ? nw.dmin : 9;
    return { f: fq, depth: fis * smooth(0.5, 1.8, near) };
  }

  return {
    fissureAt, tintAt, mixAt, shatterAt,
    W, H: Hh, gap, apron: A, G,
    inner: { x0: ix0, z0: iz0, nx: inx, nz: inz, s: S_IN, H: iH, B: iB, rock },
    outer: { x0: ox0, z0: oz0, nx: onx, nz: onz, s: S_OUT, H: oH, B: oB, cell: outerCell },
    surfaceAt, onRock, inCutting, roomDist, gridDist, far, cutTarget, nearWall,
    entrance: { x: eX, z: eZ, dx: eDx, dz: eDz, floor: cutFloor },
    bounds: { minX: ox0, maxX: ox0 + onx * S_OUT, minZ: oz0, maxZ: oz0 + onz * S_OUT },
  };
}
