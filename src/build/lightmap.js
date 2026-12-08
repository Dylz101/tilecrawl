// Bakes a top-down irradiance map from LightSpecs: half-inch texels, smooth distance falloff, and
// occlusion by walking the tile grid from the light to each texel. Walls, wooden doors and secret
// doors stop light; arches and portcullises let it through.
import * as THREE from 'three';
import { TILE, EDGE, KIND, OPP, ELEV, WALL_H } from '../shared/constants.js';

const TEXEL = 0.5;
const MARGIN = 6;

// Light volume (render engineer, v2): the bake now covers NY height slices, so light falls off up a
// wall, a wall top above a torch is not lit like the floor below it, light passes over a wall only
// where the ray clears its top, and through arches and gates only below their opening. Alpha holds
// the dominant vertical direction to the light (0 = from straight below, 1 = from straight above)
// so the shader can turn wall tops and undersides away from a torch.
export const NY = 4, Y0 = -0.2, DY = 1.2;     // slices at y = -0.2, 1.0, 2.2, 3.4 inches
const OPEN_TOP = { [EDGE.ARCH]: 1.3, [EDGE.GATE]: 1.45 };   // light passes below these heights

function edgeAt(d, ax, ay, dir, bx, by) {
  const inA = ax >= 0 && ay >= 0 && ax < d.w && ay < d.h && d.kind[ay * d.w + ax] !== KIND.VOID;
  const inB = bx >= 0 && by >= 0 && bx < d.w && by < d.h && d.kind[by * d.w + bx] !== KIND.VOID;
  let e = EDGE.OPEN;
  if (inA) e = d.edges[(ay * d.w + ax) * 4 + dir];
  else if (inB) e = d.edges[(by * d.w + bx) * 4 + OPP[dir]];
  return e;
}
function levelAt(d, x, y) { return x >= 0 && y >= 0 && x < d.w && y < d.h ? (d.level[y * d.w + x] || 0) * ELEV : 0; }

/** True when the ray (x0,y0,z0)->(x1,y1,z1) crosses no tile edge below that edge's blocking height. */
function visible(d, x0, y0, z0, x1, y1, z1) {
  let tx = Math.floor(x0 / TILE), ty = Math.floor(z0 / TILE);
  const ex = Math.floor(x1 / TILE), ey = Math.floor(z1 / TILE);
  if (tx === ex && ty === ey) return true;
  const dx = x1 - x0, dz = z1 - z0, dy = y1 - y0;
  const sx = dx > 0 ? 1 : -1, sy = dz > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(TILE / dx) : Infinity, tdy = dz !== 0 ? Math.abs(TILE / dz) : Infinity;
  let tmx = dx !== 0 ? ((sx > 0 ? (tx + 1) * TILE - x0 : x0 - tx * TILE) / Math.abs(dx)) : Infinity;
  let tmy = dz !== 0 ? ((sy > 0 ? (ty + 1) * TILE - z0 : z0 - ty * TILE) / Math.abs(dz)) : Infinity;
  for (let guard = 0; guard < 64; guard++) {
    let nx = tx, ny = ty, dir, s;
    if (tmx < tmy) { nx = tx + sx; dir = sx > 0 ? 1 : 3; s = tmx; tmx += tdx; }
    else { ny = ty + sy; dir = sy > 0 ? 2 : 0; s = tmy; tmy += tdy; }
    const e = edgeAt(d, tx, ty, dir, nx, ny);
    if (e !== EDGE.OPEN) {
      const base = Math.max(levelAt(d, tx, ty), levelAt(d, nx, ny));
      const y = y0 + dy * s - base;
      if (y < WALL_H + 0.05) {
        const open = OPEN_TOP[e];
        if (!(open !== undefined && y < open)) return false;
      }
    }
    tx = nx; ty = ny;
    if (tx === ex && ty === ey) return true;
  }
  return true;
}

/**
 * @param {object} d Dungeon
 * @param {object[]} lights LightSpec[] ({x,y,z,color,intensity,distance,kind})
 * @param {{ spill?: number }} [opts] spill: optional extra share of room light over wall tops (the
 *   volume already lets light clear walls where it physically can, so 0 by default)
 * @returns {{ flame: Float32Array, glow: Float32Array, w, h, ny, y0, dy, minX, minZ, width, depth, ms }}
 *   flame/glow are RGBA per texel (rgb linear irradiance, a = vertical direction weight sum), x fastest,
 *   then z, then the height slice.
 */
export function bakeLightmap(d, lights, opts = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const minX = -MARGIN, minZ = -MARGIN;
  const width = d.w * TILE + 2 * MARGIN, depth = d.h * TILE + 2 * MARGIN;
  const w = Math.ceil(width / TEXEL), h = Math.ceil(depth / TEXEL);
  const S = w * h;
  const flame = new Float32Array(S * NY * 4), glow = new Float32Array(S * NY * 4);
  const col = new THREE.Color();
  for (const L of lights) {
    if (!(L.intensity > 0)) continue;
    if (typeof L.color === 'number' || typeof L.color === 'string') col.set(L.color); else col.setRGB(1, 0.7, 0.4);
    const out = L.kind === 'glow' ? glow : flame;
    const R = Math.max(2.5, (L.distance || 8) * 1.0);
    const I = L.intensity * 1.6;
    const lx = L.x, ly = L.y, lz = L.z;
    const lum = col.r * 0.3 + col.g * 0.55 + col.b * 0.15;
    const i0 = Math.max(0, Math.floor((lx - R - minX) / TEXEL)), i1 = Math.min(w - 1, Math.ceil((lx + R - minX) / TEXEL));
    const j0 = Math.max(0, Math.floor((lz - R - minZ) / TEXEL)), j1 = Math.min(h - 1, Math.ceil((lz + R - minZ) / TEXEL));
    for (let j = j0; j <= j1; j++) {
      const pz = minZ + (j + 0.5) * TEXEL;
      for (let i = i0; i <= i1; i++) {
        const px = minX + (i + 0.5) * TEXEL;
        const dx = px - lx, dz = pz - lz;
        const h2 = dx * dx + dz * dz;
        if (h2 > R * R) continue;
        const win = 1 - h2 / (R * R);
        for (let k = 0; k < NY; k++) {
          const py = Y0 + k * DY;
          const vy = ly - py;
          const d2 = h2 + vy * vy;
          if (!visible(d, lx, ly, lz, px, py, pz)) continue;
          const v = I * win * win / (1 + d2 / 3.0);
          const o = ((k * h + j) * w + i) * 4;
          out[o] += v * col.r; out[o + 1] += v * col.g; out[o + 2] += v * col.b;
          out[o + 3] += v * lum * (vy / Math.sqrt(d2 + 1e-4));
        }
      }
    }
  }
  // the volume's height-aware occlusion already lets light over walls where it clears them; the old
  // flat-map spill is kept only on request (opts.forceSpill)
  if (opts.spill && opts.forceSpill) for (let k = 0; k < NY; k++) { spill(d, flame, w, h, minX, minZ, opts.spill, k); spill(d, glow, w, h, minX, minZ, opts.spill, k); }
  const fl = blur(flame, w, h), gl = blur(glow, w, h);
  const ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  return { flame: fl, glow: gl, w, h, ny: NY, y0: Y0, dy: DY, minX, minZ, width: w * TEXEL, depth: h * TEXEL, ms };
}

/**
 * Carved setting: light that fills a room spills a little over its wall tops onto the rock just
 * outside (rock texels take a share of the brightest room texel within SPILL_R, fading with distance).
 * Walls still stop light reaching anything further: only the rim of rock beside a lit room glows.
 */
const SPILL_R = 1.75;
function spill(d, a, w, h, minX, minZ, share, layer) {
  const base = layer * w * h * 4;
  const src = a.slice(base, base + w * h * 4);
  const voidAt = (x, z) => {
    const tx = Math.floor(x / TILE), tz = Math.floor(z / TILE);
    return tx < 0 || tz < 0 || tx >= d.w || tz >= d.h || d.kind[tz * d.w + tx] === KIND.VOID;
  };
  const R = Math.ceil(SPILL_R / TEXEL);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = minX + (i + 0.5) * TEXEL, z = minZ + (j + 0.5) * TEXEL;
    if (!voidAt(x, z)) continue;
    let best = 0, bk = -1, bf = 0;
    for (let b = -R; b <= R; b++) for (let q = -R; q <= R; q++) {
      const ii = i + q, jj = j + b;
      if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
      const dd = Math.hypot(q, b) * TEXEL;
      if (dd > SPILL_R) continue;
      if (voidAt(minX + (ii + 0.5) * TEXEL, minZ + (jj + 0.5) * TEXEL)) continue;
      const k = (jj * w + ii) * 4, f = (1 - dd / SPILL_R) ** 2;
      const v = (src[k] + src[k + 1] + src[k + 2]) * f;
      if (v > best) { best = v; bk = k; bf = f; }
    }
    if (bk < 0) continue;
    const k = base + (j * w + i) * 4;
    for (let c = 0; c < 4; c++) a[k + c] = Math.max(a[k + c], src[bk + c] * bf * share);
  }
}

// 3x3 blur inside each height slice
function blur(a, w, h) {
  const o = new Float32Array(a.length);
  const ny = a.length / (w * h * 4);
  for (let L = 0; L < ny; L++) {
    const base = L * w * h * 4;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let c = 0; c < 4; c++) {
      let s = 0, n = 0;
      for (let b = -1; b <= 1; b++) for (let q = -1; q <= 1; q++) {
        const x = i + q, y = j + b;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const wt = (q ? 1 : 2) * (b ? 1 : 2);
        s += a[base + (y * w + x) * 4 + c] * wt; n += wt;
      }
      o[base + (j * w + i) * 4 + c] = s / n;
    }
  }
  return o;
}
