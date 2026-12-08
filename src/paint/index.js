// generateSurface: sculpt + paint every variant of a recipe and pack them into atlases.
// Pure (no DOM, no three.js); runs in Node for tests and timing, and in Web Workers.
//
// Generation is split so a worker pool can share it out: generateCells() sculpts and paints any
// subset of a recipe's variant cells into packed per-cell arrays, assembleSurface() lays a full set
// of cells out as the atlas. generateSurface() is the two together. Each cell depends only on the
// recipe, the seed and its variant index, so cells made in different workers (or on the main
// thread) assemble to byte-identical surfaces.
import { makeRng } from './noise.js';
import { makeGrid, makeShared, sculptCell, deriveMaps } from './sculpt.js';
import { paintCell, generateDetailTexture } from './paint.js';
import { getRecipe, RECIPES, STYLE_IDS, STRUCT_SLOTS, GENERIC_SLOTS } from './recipes.js';

export { generateDetailTexture, RECIPES, STYLE_IDS, STRUCT_SLOTS, GENERIC_SLOTS, getRecipe };

const resolveRecipe = r => (r && typeof r === 'object' && r.sculpt && r.paint ? r : getRecipe(r));

/**
 * Atlas geometry for a recipe at a cell size. The gutter is exactly 1/16 of the cell, so every
 * uvRect is the same at any resolution: geometry built against a quick low-resolution surface
 * stays correct when the full-resolution textures arrive.
 */
export function surfaceLayout(recipe, opts = {}) {
  const r = resolveRecipe(recipe);
  const nv = Math.max(1, opts.variants ?? r.variants);
  let C = opts.cell ?? r.cell;
  const atlas = !!r.atlas;
  if (atlas) C = Math.max(64, Math.round(C / 16) * 16);
  const g = atlas ? C / 16 : 0;
  const pad = Math.max(g, Math.round(C * (atlas ? 0.08 : 0.11)));
  let cols = atlas ? Math.min(nv, Math.ceil(Math.sqrt(nv * 2))) : 1;
  if (!atlas && nv > 1) cols = nv;
  const rows = Math.ceil(nv / cols);
  const span = C + 2 * g;
  return { nv, C, atlas, g, pad, cols, rows, span, W: cols * span, H: rows * span };
}

/**
 * Sculpt and paint the given variant cells. Each result holds the cell plus its gutter (span x span):
 * albedo, normal (RGB; alpha is filled with height at assembly), orm (alpha = wet film), emissive or
 * null, and the raw height in inches with its range. Buffers are fresh (transferable).
 */
export function generateCells(recipe, opts = {}, variants = null) {
  const r = resolveRecipe(recipe);
  const L = surfaceLayout(r, opts);
  const seed = opts.seed ?? 'tilecrawl';
  const { C, g, pad, span } = L;
  const grid = makeGrid(C, pad);
  const E = grid.E;
  const root = makeRng(`${seed}|${r.id}`);
  const shared = makeShared(root.fork('shared'), r.sculpt);
  const aoStrength = r.paint.ao ?? 0.75;
  const list = variants || Array.from({ length: L.nv }, (_, v) => v);
  const out = [];
  for (const v of list) {
    const vr = root.fork(`v${v}`);
    const S = sculptCell(r.sculpt, grid, vr.fork('sculpt'), shared, v);
    const M = deriveMaps(S.h, grid, r.sculpt);
    const P = paintCell(r.paint, r.sculpt, grid, vr.fork('paint'), S, M, v);
    const n = span * span;
    const albedo = new Uint8ClampedArray(n * 4), normal = new Uint8ClampedArray(n * 4), orm = new Uint8ClampedArray(n * 4);
    const emissive = P.emis ? new Uint8ClampedArray(n * 4) : null;
    const h = new Float32Array(n);
    const hs = S.h, rgb = P.rgb, nrm = M.nrm, cav = M.cavity, rough = P.rough, metal = P.metal, em = P.emis, wet = P.wet;
    let hMin = Infinity, hMax = -Infinity;
    for (let j = 0, o = 0; j < span; j++) {
      let k = (j + pad - g) * E + (pad - g);
      for (let i = 0; i < span; i++, k++, o++) {
        const o4 = o * 4, k3 = k * 3;
        albedo[o4] = (rgb[k3] * 255 + 0.5) | 0; albedo[o4 + 1] = (rgb[k3 + 1] * 255 + 0.5) | 0; albedo[o4 + 2] = (rgb[k3 + 2] * 255 + 0.5) | 0; albedo[o4 + 3] = 255;
        normal[o4] = (nrm[k3] * 127.5 + 128) | 0; normal[o4 + 1] = (nrm[k3 + 1] * 127.5 + 128) | 0; normal[o4 + 2] = (nrm[k3 + 2] * 127.5 + 128) | 0;
        orm[o4] = ((1 - aoStrength * cav[k]) * 255 + 0.5) | 0; orm[o4 + 1] = (rough[k] * 255 + 0.5) | 0; orm[o4 + 2] = (metal[k] * 255 + 0.5) | 0;
        orm[o4 + 3] = (wet[k] * 255 + 0.5) | 0;
        if (emissive) { emissive[o4] = (em[k3] * 255 + 0.5) | 0; emissive[o4 + 1] = (em[k3 + 1] * 255 + 0.5) | 0; emissive[o4 + 2] = (em[k3 + 2] * 255 + 0.5) | 0; emissive[o4 + 3] = 255; }
        const hv = hs[k];
        h[o] = hv;
        if (hv < hMin) hMin = hv;
        if (hv > hMax) hMax = hv;
      }
    }
    out.push({ v, span, albedo, normal, orm, emissive, h, hMin, hMax });
  }
  return out;
}

/** Buffers of a cell result, for postMessage transfer lists. */
export function cellTransfers(cells) {
  const t = [];
  for (const c of cells) for (const k of ['albedo', 'normal', 'orm', 'emissive', 'h']) if (c[k]) t.push(c[k].buffer);
  return t;
}

/**
 * Lay a complete set of cells out as the Surface. Height is normalised over the whole surface
 * (0..1, relief = range in inches) and also written into the normal map's alpha (8 bits), which is
 * what the shader's parallax mapping reads.
 */
export function assembleSurface(recipe, opts, cells) {
  const r = resolveRecipe(recipe);
  const L = surfaceLayout(r, opts);
  const { nv, C, atlas, g, cols, rows, span, W, H } = L;
  const byV = new Array(nv);
  for (const c of cells) byV[c.v] = c;
  for (let v = 0; v < nv; v++) if (!byV[v]) throw new Error(`assembleSurface ${r.id}: cell ${v} missing`);
  const albedo = new Uint8ClampedArray(W * H * 4), normal = new Uint8ClampedArray(W * H * 4), orm = new Uint8ClampedArray(W * H * 4);
  const emissive = byV.some(c => c.emissive) ? new Uint8ClampedArray(W * H * 4) : undefined;
  if (emissive) for (let q = 3; q < emissive.length; q += 4) emissive[q] = 255;
  const height = new Float32Array(W * H);
  let hMin = Infinity, hMax = -Infinity;
  for (const c of byV) { if (c.hMin < hMin) hMin = c.hMin; if (c.hMax > hMax) hMax = c.hMax; }
  const relief = Math.max(1e-4, hMax - hMin);
  const invR = 1 / relief;
  for (let v = 0; v < nv; v++) {
    const c = byV[v];
    const ox = (v % cols) * span, oy = Math.floor(v / cols) * span;
    for (let j = 0; j < span; j++) {
      const row = (oy + j) * W + ox, src = j * span;
      albedo.set(c.albedo.subarray(src * 4, (src + span) * 4), row * 4);
      normal.set(c.normal.subarray(src * 4, (src + span) * 4), row * 4);
      orm.set(c.orm.subarray(src * 4, (src + span) * 4), row * 4);
      if (emissive && c.emissive) emissive.set(c.emissive.subarray(src * 4, (src + span) * 4), row * 4);
      for (let i = 0; i < span; i++) {
        const hn = (c.h[src + i] - hMin) * invR;
        height[row + i] = hn;
        normal[(row + i) * 4 + 3] = (hn * 255 + 0.5) | 0;
      }
    }
  }

  const uvRect = (variant) => {
    const v = ((variant % nv) + nv) % nv;
    const ox = (v % cols) * span + g, oy = Math.floor(v / cols) * span + g;
    return { u0: ox / W, v0: oy / H, u1: (ox + C) / W, v1: (oy + C) / H };
  };
  /** u, v in 0..1 across the variant's 2 x 2 inch face; returns inches above the lowest point. */
  const heightAt = (variant, u, v) => {
    const vv = ((variant % nv) + nv) % nv;
    const ox = (vv % cols) * span + g, oy = Math.floor(vv / cols) * span + g;
    let fx = u * C - 0.5, fy = v * C - 0.5;
    if (!atlas) { fx = ((fx % C) + C) % C; fy = ((fy % C) + C) % C; }
    else { fx = Math.min(C - 0.5 + g * 0.5, Math.max(-g * 0.5, fx)); fy = Math.min(C - 0.5 + g * 0.5, Math.max(-g * 0.5, fy)); }
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const at = (x, y) => {
      if (!atlas) { x = ((x % C) + C) % C; y = ((y % C) + C) % C; }
      return height[(oy + y) * W + ox + x];
    };
    const a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1);
    return relief * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty);
  };

  return {
    id: r.id, style: r.style, slot: r.slot, cell: C, cols, rows, variants: nv,
    gutter: g, width: W, heightPx: H, tileable: !atlas,
    albedo, normal, orm, emissive, height, relief, uvRect, heightAt,
    // v2 additions: normal.a = height (8 bit), orm.a = wet film
    channels: { normalAlpha: 'height', ormAlpha: 'wet' },
  };
}

/**
 * @param {string|object} recipeId  'dungeon.floor', 'tomb.wall', ... a generic slot ('wood', ...)
 *   or a recipe object (as workers receive them, so runtime-registered recipes work there too)
 * @param {{seed?: string, variants?: number, cell?: number}} [opts]
 * Atlas recipes (floor, wall) lay variants out in a grid with a gutter of real extended content
 * (wrapped where the surface tiles, the sculpted rim falloff where it does not) so mipmaps do not
 * bleed between cells. Other recipes are a single cell that tiles in both directions, no gutter.
 */
export function generateSurface(recipeId, opts = {}) {
  const r = resolveRecipe(recipeId);
  return assembleSurface(r, opts, generateCells(r, opts));
}
