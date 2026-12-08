// Stage 2: paint the sculpted cell like a miniature painter, one layer at a time. Each layer is
// its own pass over the whole cell (basecoat, overbrush, drybrush, wash, then picked-out details)
// so it can be reasoned about and tuned per style on its own; small loops also let the JIT
// inline the helpers. Colours are mixed in sRGB space, which is how paint on a palette behaves
// perceptually. Pure typed-array code.
import { makeFbm, perlin, perlinP, pperm, vnoiseP, vperm, hf2, hash2, clamp01, smooth, lerp, BIG, makeRng, sampleField, pooled } from './noise.js';

export function hex(c) {
  if (Array.isArray(c)) return c;
  const n = parseInt(c.replace('#', ''), 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

// Canonical order in which picked-out details are applied, whatever order a recipe lists them.
const DETAIL_ORDER = ['grain', 'translucent', 'moss', 'lichen', 'damp', 'slime', 'wetLow', 'rust', 'rustRecess', 'soot', 'frost',
  'ice', 'hairline', 'snowcap', 'fill', 'gridPaint', 'dust', 'pigment', 'metalRaised', 'glow', 'weaveTint', 'fibre'];

/**
 * Paint one cell. Inputs are the sculpt result and derived maps over the extended grid.
 * Returns rgb (sRGB 0..1, interleaved), roughness, metalness and optional emissive.
 */
export function paintCell(pc, sc, grid, rng, S, M, variant) {
  const { E, x0, step } = grid;
  const N = E * E;
  const perX = !!sc.periodic?.[0], perY = !!sc.periodic?.[1];
  const PX = perX ? 2 : 0, PY = perY ? 2 : 0;
  const seed = rng.u32() | 0;
  const X = new Float32Array(E), Y = new Float32Array(E);
  for (let i = 0; i < E; i++) X[i] = x0 + (i + 0.5) * step;
  for (let j = 0; j < E; j++) Y[j] = x0 + (j + 0.5) * step;

  const D = {};
  for (const d of pc.details || []) {
    const c = { ...d };
    for (const key of ['color', 'color2', 'mid', 'light', 'edge', 'hot', 'scorch', 'deep', 'cloud', 'inner', 'lip']) if (typeof c[key] === 'string') c[key] = hex(c[key]);
    if (c.colors) c.colors = c.colors.map(hex);
    D[d.type] = c;
  }

  // per-stone choices: value jitter, warm/cool drift, drybrush loading, picked-out colour, ice
  const picks = (pc.picks || []).map(p => ({ c: hex(p.color), w: p.weight ?? 1, mix: p.mix ?? 0.65 }));
  const pickTot = picks.reduce((a, p) => a + p.w, 0);
  const maxId = S.maxId ?? S.layout.count + 1;
  const sTone = new Float32Array(maxId), sPick = new Int8Array(maxId).fill(-1), sWarm = new Float32Array(maxId);
  const sDry = new Float32Array(maxId), sIce = new Uint8Array(maxId);
  for (let v = 0; v < maxId; v++) {
    sTone[v] = 1 + (pc.stoneTone ?? 0.12) * (hf2(v, 11, seed) * 2 - 1);
    sWarm[v] = (pc.stoneWarm ?? 0.04) * (hf2(v, 12, seed) * 2 - 1);
    sDry[v] = 0.75 + 0.5 * hf2(v, 14, seed);
    // rubble surfaces: the earth (stone 0) is never picked out, every fragment is
    const share = sc.rubble ? (v === 0 ? 0 : 1) : (pc.pickShare ?? 0);
    if (picks.length && hf2(v, 13, seed) < share) {
      let r = hf2(v, 15, seed) * pickTot, k = 0;
      while (k < picks.length - 1 && r > picks[k].w) { r -= picks[k].w; k++; }
      sPick[v] = k;
    }
    if (D.ice && (S.sIce ? S.sIce[v] : hf2(v, 21, seed) < D.ice.share)) sIce[v] = 1;
  }

  const dry = pc.dry, ov = pc.over;
  const fields = {
    MOT: sampleField(grid, makeFbm({ freq: 2, octaves: 3, gain: 0.6, seed: seed + 1, periodX: PX, periodY: PY }), 2, pooled('MOT', N)),
    OVP: sampleField(grid, makeFbm({ freq: 3, octaves: 2, gain: 0.5, seed: seed + 2, periodX: PX, periodY: PY, kind: 'value' }), 4, pooled('OVP', N)),
    DRP: sampleField(grid, makeFbm({ freq: dry.patchFreq ?? 1.5, octaves: 3, gain: 0.55, seed: seed + 3, periodX: PX, periodY: PY, kind: 'value' }), 4, pooled('DRP', N)),
    BRK: sampleField(grid, makeFbm({ freq: 6, octaves: 2, gain: 0.5, seed: seed + 9, periodX: PX, periodY: PY, kind: 'value' }), 2, pooled('BRK', N)),
  };
  // Brush direction: walls are brushed downwards, floors in a direction per tile. A tileable
  // surface keeps its strokes on an axis so the streak noise stays periodic.
  let ang = (dry.angle ?? 0) + (dry.angleJitter ?? 0.5) * (rng.next() * 2 - 1);
  const axisLocked = perX || perY;
  if (axisLocked) ang = Math.abs(Math.cos(ang)) > 0.707 ? 0 : Math.PI / 2;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const sAlong = dry.streakAlong ?? 2.5, sAcross = dry.streakAcross ?? 36;
  fields.ST = sampleField(grid, axisLocked
    ? makeFbm({ freq: 1, octaves: 2, gain: 0.5, seed: seed + 4, periodX: PX, periodY: PY, sx: ang === 0 ? sAlong : sAcross, sy: ang === 0 ? sAcross : sAlong })
    : ((P4, P5) => (x, y) => {
      const u = x * ca + y * sa, w = -x * sa + y * ca;
      return 0.65 * perlinP(P4, u * sAlong, w * sAcross, BIG, BIG) + 0.35 * perlinP(P5, u * sAlong * 2, w * sAcross * 2, BIG, BIG);
    })(pperm(seed + 4), pperm(seed + 5)), 1, pooled('ST', N));
  // bristle marks and sponge stipple: brush texture that only shows at full resolution
  const fineK = smooth(0.0095, 0.0045, step) * (pc.fine ?? 1);
  if (fineK > 0) {
    const bA = sAlong * 3, bX = sAcross * 5;
    fields.BRI = sampleField(grid, axisLocked
      ? makeFbm({ freq: 1, octaves: 1, seed: seed + 12, periodX: PX, periodY: PY, sx: ang === 0 ? bA : bX, sy: ang === 0 ? bX : bA })
      : ((P) => (x, y) => perlinP(P, (x * ca + y * sa) * bA, (-x * sa + y * ca) * bX, BIG, BIG))(pperm(seed + 12)), 1, pooled('BRI', N));
    fields.SPG = sampleField(grid, makeFbm({ freq: 42, octaves: 1, seed: seed + 13, periodX: PX, periodY: PY, kind: 'value' }), 1, pooled('SPG', N));
  }
  const vr = makeRng(`${rng.seed}/details`);
  const ctx = {
    pc, sc, S, M, E, N, X, Y, step, seed, variant, perX, perY, PX, PY, D, fields, picks, fineK,
    sTone, sPick, sWarm, sDry, sIce,
    soot: D.soot && vr.chance(D.soot.chance ?? 0.3) ? { cx: vr.range(0.5, 1.5), w: vr.range(0.25, 0.45) } : null,
    rustOn: D.rust ? vr.chance(D.rust.chance ?? 0.5) : false,
    cr: pooled('cr', N), cg: pooled('cg', N), cb: pooled('cb', N),
    rough: pooled('rough', N), metal: pooled('metal', N), emis: D.glow ? pooled('emis', N * 3, true) : null,
    // wet film (0 dry .. 1 standing water): drives the shader's clear-coat sheen, packed in ORM alpha
    wet: pooled('wet', N, true),
  };
  ctx.speck = (f, s) => {
    const key = `speck${f}_${s}`;
    if (!fields[key]) {
      // gradient noise, not value noise: thresholded value noise shows its square lattice cells as
      // little blocks once a cell is several pixels wide (full resolution)
      const P = pperm(seed + s), qx = perX ? Math.round(f * 2) : BIG, qy = perY ? Math.round(f * 2) : BIG;
      fields[key] = sampleField(grid, (x, y) => clamp01(0.5 + 0.75 * perlinP(P, x * f, y * f, qx, qy)), 1, pooled(key, N));
    }
    return fields[key];
  };
  ctx.dn = () => fields.DN || (fields.DN = sampleField(grid, makeFbm({ freq: 1.2, octaves: 3, gain: 0.55, seed: seed + 7, periodX: PX, periodY: PY }), 4, pooled('DN', N)));
  ctx.dn2 = () => fields.DN2 || (fields.DN2 = sampleField(grid, makeFbm({ freq: 2.5, octaves: 3, gain: 0.5, seed: seed + 8, periodX: PX, periodY: PY }), 2, pooled('DN2', N)));

  basecoat(ctx, hex(pc.base));
  overbrush(ctx, hex(pc.mid), ov);
  drybrush(ctx, hex(pc.light), hex(pc.highlight || pc.light), dry);
  washLayer(ctx, hex(pc.wash), hex(pc.washTint || pc.wash));
  for (const t of DETAIL_ORDER) if (D[t] && DETAILS[t]) DETAILS[t](ctx, D[t]);

  const rgb = pooled('rgb', N * 3);
  const { cr, cg, cb, rough, metal } = ctx;
  for (let k = 0; k < N; k++) {
    rgb[k * 3] = clamp01(cr[k]); rgb[k * 3 + 1] = clamp01(cg[k]); rgb[k * 3 + 2] = clamp01(cb[k]);
    rough[k] = clamp01(rough[k]); metal[k] = clamp01(metal[k]);
  }
  const wet = ctx.wet;
  for (let k = 0; k < N; k++) wet[k] = clamp01(wet[k]);
  return { rgb, rough, metal, emis: ctx.emis, wet };
}

// --- 1. basecoat: flat dark, slightly uneven where the brush loaded more paint -----------------
function basecoat(ctx, base) {
  const { N, cr, cg, cb, rough, metal, pc, S, fields } = ctx;
  const MOT = fields.MOT, prof = S.prof, surf = S.surf, h = S.h, relief = ctx.sc.relief;
  const rb = pc.rough ?? 0.9, mb = pc.metal ?? 0, polish = pc.polish ?? 0;
  for (let k = 0; k < N; k++) {
    const t = 1 + 0.06 * MOT[k];
    cr[k] = base[0] * t; cg[k] = base[1] * t; cb[k] = base[2] * t;
    rough[k] = rb + 0.05 * (1 - prof[k]) + 0.03 * surf[k];
    // worn: the high faces that feet and hands rub are a little smoother than the rest
    if (polish) rough[k] -= polish * smooth(0.55, 0.95, h[k] / relief) * (0.55 + 0.45 * MOT[k]) * prof[k];
    metal[k] = mb;
  }
}

// --- 2. overbrush: heavy mid-tone scrubbed over the stone faces, missing the deep recesses -----
function overbrush(ctx, mid, ov) {
  const { N, cr, cg, cb, S, M, fields, sTone, sWarm, sPick, sIce, picks, D } = ctx;
  const { MOT, OVP } = fields;
  const SPG = fields.SPG, fineK = ctx.fineK;
  const id = S.id, prof = S.prof, cav = M.cavity, micro = M.micro;
  const bite = (ov.cavityBite ?? 1.6) * 0.55, tex = ov.texture ?? 0.2, op = ov.opacity ?? 0.9, lo = ov.lo, hi = ov.hi;
  const ice = D.ice ? D.ice.mid : null;
  for (let k = 0; k < N; k++) {
    const v = id[k];
    const tone = v >= 0 ? sTone[v] : 1;
    let m0 = mid[0] * tone, m1 = mid[1] * tone, m2 = mid[2] * tone;
    if (v >= 0) {
      const w = sWarm[v]; m0 *= 1 + w; m2 *= 1 - w;
      const pk = sPick[v];
      if (pk >= 0) { const P = picks[pk]; m0 += (P.c[0] * tone - m0) * P.mix; m1 += (P.c[1] * tone - m1) * P.mix; m2 += (P.c[2] * tone - m2) * P.mix; }
      if (ice && sIce[v]) { m0 = ice[0] * tone; m1 = ice[1] * tone; m2 = ice[2] * tone; }
    }
    const mot = MOT[k];
    const reach = smooth(0.05, 0.6, prof[k]) - cav[k] * bite + 0.18 * (OVP[k] - 0.5) + tex * micro[k];
    let a = clamp01(smooth(lo, hi, reach) * op * (1 + 0.1 * mot));
    // the overbrush is stippled on with a worn brush: tiny gaps where the basecoat shows
    if (SPG) a *= 1 - fineK * 0.35 * smooth(0.55, 0.85, SPG[k]) * (1 - a * 0.5);
    const g = 1 + 0.1 * mot;
    cr[k] += (m0 * g - cr[k]) * a; cg[k] += (m1 * g - cg[k]) * a; cb[k] += (m2 * g - cb[k]) * a;
  }
}

// --- 3. drybrush: dragged across, catching raised edges and texture only; streaky and patchy ---
function drybrush(ctx, light, hiCol, dry) {
  const { N, E, cr, cg, cb, S, M, fields, sTone, sPick, sDry, sIce, picks, D, sc, step } = ctx;
  const { ST, BRK, DRP } = fields;
  const BRI = fields.BRI, fineK = ctx.fineK;
  const id = S.id, prof = S.prof, dist = S.dist, surf = S.surf, h = S.h, cav = M.cavity, cvx = M.convex;
  const relief = sc.relief;
  const edgeW = (sc.mortar ?? 0.02) + (sc.bevel ?? 0.05) + (dry.edgeWidth ?? 0.03);
  const floor = dry.streakFloor ?? 0.35, sLo = dry.streakLo ?? -0.25, sHi = dry.streakHi ?? 0.35;
  const pLo = dry.patchLo ?? 0.3, pHi = dry.patchHi ?? 0.7;
  const wEdge = dry.edge ?? 1, wCvx = dry.convex ?? 0.6, wTex = dry.texture ?? 0.25, wTop = dry.top ?? 0.1, wFace = dry.face ?? 0;
  const op = dry.opacity ?? 0.8, iceLight = D.ice ? D.ice.light : null, cavBite = dry.cavBite ?? 1.2;
  const hiOp = dry.hiOpacity || 0, hLo = dry.hiLo ?? 0.55, hHi = dry.hiHi ?? 0.9;
  for (let k = 0; k < N; k++) {
    const v = id[k], p = prof[k], c = cav[k], st = ST[k], t2 = surf[k];
    let streak = floor + (1 - floor) * smooth(sLo, sHi, st) * smooth(0.15, 0.65, BRK[k]);
    // individual bristle lines inside each stroke
    if (BRI) streak *= 1 - fineK * 0.55 * smooth(-0.05, 0.35, -BRI[k]);
    const patch = smooth(pLo, pHi, DRP[k]);
    // the arris: top of each stone's rounded shoulder, where a dry brush always bites first
    const de = v >= 0 ? dist[k] * step : 0;
    const arris = smooth(0.35, 0.85, p) * (1 - smooth(edgeW * 0.35, edgeW * (0.55 + 0.6 * BRK[k]), de));
    const catchv = arris * wEdge + cvx[k] * wCvx + wTex * t2 * 1.35 + wTop * (h[k] / relief - 0.6) - c * cavBite;
    let a = smooth(dry.lo, dry.hi, catchv) * streak * (0.35 + 0.65 * patch) * op;
    // light second dusting across the faces: catches surface grain only, never the recesses
    const fa = smooth(0.1, 0.65, t2 * 1.65) * streak * (0.3 + 0.7 * patch) * wFace * p * clamp01(1 - c * 2);
    if (fa > a) a = fa;
    let tone = 1, l0 = light[0], l1 = light[1], l2 = light[2];
    if (v >= 0) {
      a *= sDry[v]; tone = sTone[v];
      if (iceLight && sIce[v]) { l0 = iceLight[0]; l1 = iceLight[1]; l2 = iceLight[2]; }
    }
    if (p < 0.2) a *= p * 5;
    const tt = 1 + 0.5 * (tone - 1);
    l0 *= tt; l1 *= tt; l2 *= tt;
    if (v >= 0 && sPick[v] >= 0) { const pc = picks[sPick[v]].c; l0 += (pc[0] - l0) * 0.25; l1 += (pc[1] - l1) * 0.25; l2 += (pc[2] - l2) * 0.25; }
    a = clamp01(a);
    cr[k] += (l0 - cr[k]) * a; cg[k] += (l1 - cg[k]) * a; cb[k] += (l2 - cb[k]) * a;
    // a second, sparser pass with a brighter colour on the very sharpest edges
    if (hiOp && p >= 0.3) {
      const ha = clamp01(smooth(hLo, hHi, cvx[k] + 0.2 * t2) * smooth(0, 0.6, st) * patch * hiOp);
      cr[k] += (hiCol[0] - cr[k]) * ha; cg[k] += (hiCol[1] - cg[k]) * ha; cb[k] += (hiCol[2] - cb[k]) * ha;
    }
  }
  void E;
}

// --- 4. wash: tinted glaze that runs into cracks, mortar and pits and dries with a tide line ---
function washLayer(ctx, wash, tint) {
  const { N, cr, cg, cb, S, M, pc } = ctx;
  const prof = S.prof, crack = S.crack, groove = S.groove, cav = M.cavity;
  const gw = pc.grooveWash ?? 1.1;
  const lo = pc.washLo ?? 0.3, hi = pc.washHi ?? 0.75, wm = pc.washMortar ?? 0.6, str = pc.washStrength ?? 0.8, gl = pc.washGlobal ?? 0.12;
  const g0 = 1 + (tint[0] - 1) * gl, g1 = 1 + (tint[1] - 1) * gl, g2 = 1 + (tint[2] - 1) * gl;
  for (let k = 0; k < N; k++) {
    const c = cav[k];
    let recess = smooth(lo, hi, c);
    const mo = (1 - prof[k]) * wm; if (mo > recess) recess = mo;
    const cr2 = crack[k] * 0.65; if (cr2 > recess) recess = cr2;
    const gr = groove[k] * gw; if (gr > recess) recess = gr;
    const tide = smooth(0.08, 0.2, c) * (1 - smooth(0.2, 0.4, c)) * 0.35;
    const t = clamp01((recess + tide) * str);
    cr[k] *= g0 * (1 + (wash[0] - 1) * t); cg[k] *= g1 * (1 + (wash[1] - 1) * t); cb[k] *= g2 * (1 + (wash[2] - 1) * t);
  }
}

// --- 5. picked-out details ------------------------------------------------------------------------
const DETAILS = {
  grain(ctx, g) {
    const { E, X, Y, cr, cg, cb, perX, perY, seed } = ctx;
    for (let j = 0, k = 0; j < E; j++) for (let i = 0; i < E; i++, k++) {
      const x = X[i], y = Y[j];
      const gn = perlin(x * g.fx, y * g.fy + 0.5 * perlin(x, y * 3, perX ? 2 : BIG, perY ? 6 : BIG, seed + 30), perX ? Math.round(g.fx * 2) : BIG, perY ? Math.round(g.fy * 2) : BIG, seed + 31);
      const t = 1 + g.amount * gn;
      cr[k] *= t; cg[k] *= t; cb[k] *= t;
    }
  },
  moss(ctx, m) {
    const { N, cr, cg, cb, rough, S, M } = ctx;
    const DN = ctx.dn(), SP = ctx.speck(30, 40);
    const c1 = m.color, c2 = m.color2 || m.color, op = m.opacity ?? 0.85;
    for (let k = 0; k < N; k++) {
      const where = clamp01(M.cavity[k] * 1.6 + (1 - S.prof[k]) * 1.1 + S.crack[k]);
      const sp = SP[k];
      const a = clamp01(where * smooth(m.thr, m.thr + 0.18, DN[k]) * smooth(0.25, 0.6, sp) * op);
      if (a <= 0) continue;
      const r0 = c1[0] + (c2[0] - c1[0]) * sp, r1 = c1[1] + (c2[1] - c1[1]) * sp, r2 = c1[2] + (c2[2] - c1[2]) * sp;
      cr[k] += (r0 - cr[k]) * a; cg[k] += (r1 - cg[k]) * a; cb[k] += (r2 - cb[k]) * a;
      rough[k] += (0.95 - rough[k]) * a;
    }
  },
  lichen(ctx, m) {
    const { N, cr, cg, cb, S } = ctx;
    const DN2 = ctx.dn2(), A = ctx.speck(11, 41), B = ctx.speck(40, 42), c = m.color, op = m.opacity ?? 0.6;
    for (let k = 0; k < N; k++) {
      const spot = smooth(m.thr, m.thr + 0.06, A[k]) * smooth(0.1, 0.5, DN2[k]) * S.prof[k];
      if (spot <= 0) continue;
      const a = clamp01(spot * op * (0.6 + 0.4 * B[k]));
      cr[k] += (c[0] - cr[k]) * a; cg[k] += (c[1] - cg[k]) * a; cb[k] += (c[2] - cb[k]) * a;
    }
  },
  damp(ctx, m) {
    const { N, cr, cg, cb, rough } = ctx;
    const DN2 = ctx.dn2(), c = m.color || [0.42, 0.42, 0.45], amt = m.amount ?? 0.4, gloss = m.gloss ?? 0.25;
    for (let k = 0; k < N; k++) {
      const a = smooth(m.thr, m.thr + 0.3, 1 - DN2[k]) * amt;
      if (a <= 0) continue;
      cr[k] *= 1 + (c[0] - 1) * a; cg[k] *= 1 + (c[1] - 1) * a; cb[k] *= 1 + (c[2] - 1) * a;
      rough[k] -= gloss * a;
      // the film collects in the hollows of a damp patch before it covers the faces
      ctx.wet[k] += (a / Math.max(amt, 1e-3)) * (m.wet ?? 0.7) * (0.55 + 0.45 * smooth(0, 0.5, ctx.M.cavity[k]));
    }
  },
  slime(ctx, m) {
    const { E, X, Y, cr, cg, cb, rough, M, perX, seed } = ctx;
    const c = m.color, op = m.opacity ?? 0.8, gloss = m.gloss ?? 0.35, y0 = m.y0 ?? 0.1, y1 = m.y1 ?? 0.8;
    for (let j = 0, k = 0; j < E; j++) {
      const low = 1 - smooth(y0, y1, Y[j]);
      if (low <= 0) { k += E; continue; }
      for (let i = 0; i < E; i++, k++) {
        const drip = smooth(-0.1, 0.5, perlin(X[i] * 9, Y[j] * 1.3, perX ? 18 : BIG, BIG, seed + 50) + 0.6 * low - 0.3);
        const a = clamp01(low * (0.45 + 0.55 * drip) * op) * (0.7 + 0.3 * M.cavity[k]);
        const t = a * 0.85;
        cr[k] += (c[0] - cr[k]) * t; cg[k] += (c[1] - cg[k]) * t; cb[k] += (c[2] - cb[k]) * t;
        rough[k] -= gloss * a;
        if (a > ctx.wet[k]) ctx.wet[k] = a;
      }
    }
  },
  wetLow(ctx, m) {
    const { E, Y, cr, cg, cb, rough } = ctx;
    for (let j = 0, k = 0; j < E; j++) {
      const a = 1 - smooth(0, m.height, Y[j]);
      const d = 1 - 0.15 * a * 0.6;
      const w = a * (m.wet ?? 0.8);
      for (let i = 0; i < E; i++, k++) { rough[k] -= m.gloss * a; cr[k] *= d; cg[k] *= d; cb[k] *= d; if (w > ctx.wet[k]) ctx.wet[k] = w; }
    }
  },
  rust(ctx, m) {
    if (!ctx.rustOn) return;
    const { E, X, Y, cr, cg, cb, metal, perX, seed } = ctx;
    const DN = ctx.dn(), c = m.color, thr = m.thr ?? 0.35, op = m.opacity ?? 0.6;
    for (let j = 0, k = 0; j < E; j++) for (let i = 0; i < E; i++, k++) {
      const s = smooth(thr, thr + 0.25, perlin(X[i] * 11, Y[j] * 0.9, perX ? 22 : BIG, BIG, seed + 60));
      const a = clamp01(s * smooth(0.2, 0.7, DN[k]) * op);
      if (a <= 0) continue;
      cr[k] += (c[0] - cr[k]) * a; cg[k] += (c[1] - cg[k]) * a; cb[k] += (c[2] - cb[k]) * a;
      metal[k] *= 1 - a;
    }
  },
  rustRecess(ctx, m) {
    const { N, cr, cg, cb, rough, metal, S, M } = ctx;
    const DN = ctx.dn(), A = ctx.speck(14, 61), B = ctx.speck(25, 62), c1 = m.color, c2 = m.color2 || m.color, op = m.opacity ?? 0.8;
    for (let k = 0; k < N; k++) {
      const a = clamp01((smooth(0.05, 0.45, M.cavity[k]) * 1.2 + (1 - S.prof[k]) * 0.9 + S.crack[k]) * smooth(0.3, 0.7, A[k] * 0.7 + DN[k] * 0.4 + 0.1)) * op;
      if (a <= 0) continue;
      const b = B[k];
      const r0 = c1[0] + (c2[0] - c1[0]) * b, r1 = c1[1] + (c2[1] - c1[1]) * b, r2 = c1[2] + (c2[2] - c1[2]) * b;
      cr[k] += (r0 - cr[k]) * a; cg[k] += (r1 - cg[k]) * a; cb[k] += (r2 - cb[k]) * a;
      metal[k] *= 1 - a; rough[k] += (0.92 - rough[k]) * a;
    }
  },
  soot(ctx, m) {
    const s = ctx.soot;
    if (!s) return;
    const { E, X, Y, cr, cg, cb } = ctx;
    const DN = ctx.dn(), op = m.opacity ?? 0.55;
    for (let j = 0, k = 0; j < E; j++) for (let i = 0; i < E; i++, k++) {
      const y = Y[j], dx = (X[i] - s.cx) / (s.w * (0.5 + 0.4 * y));
      const a = clamp01(Math.exp(-dx * dx) * smooth(0.3, 1.6, y) * (0.7 + 0.3 * DN[k]) * op);
      cr[k] *= 1 - 0.75 * a; cg[k] *= 1 - 0.77 * a; cb[k] *= 1 - 0.78 * a;
    }
  },
  frost(ctx, m) {
    const { N, cr, cg, cb, S, M, fields, sc } = ctx;
    const c = m.color, lo = m.lo ?? 0.25, hi = m.hi ?? 0.6, op = m.opacity ?? 0.7, relief = sc.relief;
    const tw = m.texture ?? 0.35, hw = m.height ?? 0.25, up = m.up ?? 0, cw = m.convex ?? 1;
    for (let k = 0; k < N; k++) {
      const a = clamp01(smooth(lo, hi, cw * M.convex[k] + tw * S.surf[k] + hw * (S.h[k] / relief - 0.5) + up * M.nrm[k * 3 + 1]) * smooth(-0.3, 0.3, fields.ST[k] + 0.2) * op);
      cr[k] += (c[0] - cr[k]) * a; cg[k] += (c[1] - cg[k]) * a; cb[k] += (c[2] - cb[k]) * a;
    }
  },
  translucent(ctx, m) {
    // clear ice: deep colour in the body of a plate, paler and frosted toward its edges, with
    // cloudy inclusions, so a flat painted plate reads as depth rather than opaque blue
    const { N, cr, cg, cb, S, sIce, step } = ctx;
    const DN = ctx.dn(), DN2 = ctx.dn2(), deep = m.deep, edge = m.edge, cloud = m.cloud, op = m.opacity ?? 1;
    for (let k = 0; k < N; k++) {
      const v = S.id[k];
      if (v < 0 || !sIce[v] || S.prof[k] <= 0) continue;
      const de = S.dist[k] * step;
      const t = smooth(0.02, m.width ?? 0.25, de);
      let c0 = edge[0] + (deep[0] - edge[0]) * t, c1 = edge[1] + (deep[1] - edge[1]) * t, c2 = edge[2] + (deep[2] - edge[2]) * t;
      const cl = smooth(0.1, 0.55, DN[k] * 0.6 + DN2[k] * 0.6) * (m.cloudAmt ?? 0.35) * t;
      c0 += (cloud[0] - c0) * cl; c1 += (cloud[1] - c1) * cl; c2 += (cloud[2] - c2) * cl;
      // cracks stay dark: the clear-ice glaze does not fill them
      const a = op * S.prof[k] * (1 - S.crack[k]);
      cr[k] += (c0 - cr[k]) * a; cg[k] += (c1 - cg[k]) * a; cb[k] += (c2 - cb[k]) * a;
    }
  },
  hairline(ctx, m) {
    // white fracture lines along plate joints instead of dark mortar
    const { N, cr, cg, cb, S, step } = ctx;
    const A = ctx.speck(20, 95), c = m.color, w = m.width ?? 0.02, op = m.opacity ?? 0.8;
    for (let k = 0; k < N; k++) {
      const v = S.id[k];
      if (v < 0) continue;
      const a = clamp01((1 - smooth(w * 0.3, w, S.dist[k] * step)) * op * (0.6 + 0.4 * A[k]));
      if (a <= 0) continue;
      cr[k] += (c[0] - cr[k]) * a; cg[k] += (c[1] - cg[k]) * a; cb[k] += (c[2] - cb[k]) * a;
    }
  },
  snowcap(ctx, m) {
    // snow settles on every upward-facing ledge of a wall (tangent-space +y is up the wall)
    const { N, cr, cg, cb, rough, S, M } = ctx;
    const DN = ctx.dn(), A = ctx.speck(30, 96), c = m.color, op = m.opacity ?? 0.95;
    for (let k = 0; k < N; k++) {
      if (S.id[k] < 0) continue;
      const up = M.nrm[k * 3 + 1];
      const a = clamp01(smooth(m.lo ?? 0.15, m.hi ?? 0.45, up + 0.25 * (DN[k] - 0.2)) * op * (0.75 + 0.25 * A[k]));
      if (a <= 0) continue;
      cr[k] += (c[0] - cr[k]) * a; cg[k] += (c[1] - cg[k]) * a; cb[k] += (c[2] - cb[k]) * a;
      rough[k] += (0.92 - rough[k]) * a;
    }
  },
  gridPaint(ctx, m) {
    // paint on the scribed grid: a colour inside the groove (frost on ice) and/or a drybrushed
    // lip along it (ash on lava) so players can count squares on dark styles
    const { E, X, Y, cr, cg, cb, sc, fields } = ctx;
    if (!sc.grid) return;
    const w = sc.grid.w, ic = m.inner, lc = m.lip, io = m.innerOpacity ?? 0.8, lo = m.lipOpacity ?? 0.7;
    for (let j = 0, k = 0; j < E; j++) for (let i = 0; i < E; i++, k++) {
      const x = X[i], y = Y[j];
      if (x <= 0 || x >= 2 || y <= 0 || y >= 2) continue;
      const d = Math.min(Math.abs(x - 1), Math.abs(y - 1));
      if (d > w * 3) continue;
      if (ic) {
        const a = clamp01((1 - smooth(w * 0.35, w * 0.9, d)) * io);
        cr[k] += (ic[0] - cr[k]) * a; cg[k] += (ic[1] - cg[k]) * a; cb[k] += (ic[2] - cb[k]) * a;
      }
      if (lc) {
        const band = smooth(w * 0.8, w * 1.15, d) * (1 - smooth(w * 1.7, w * 2.8, d));
        const a = clamp01(band * lo * (0.45 + 0.55 * smooth(-0.3, 0.3, fields.ST[k])) * (0.6 + 0.4 * fields.BRK[k]));
        cr[k] += (lc[0] - cr[k]) * a; cg[k] += (lc[1] - cg[k]) * a; cb[k] += (lc[2] - cb[k]) * a;
      }
    }
  },
  ice(ctx, m) {
    // ice stones are a little glossy; their colour was set in the overbrush and drybrush layers
    const { N, rough, S, sIce } = ctx;
    const r = m.rough ?? 0.3;
    for (let k = 0; k < N; k++) { const v = S.id[k]; if (v >= 0 && sIce[v]) rough[k] = r; }
  },
  fill(ctx, m) {
    const { N, cr, cg, cb, rough, S, M } = ctx;
    const fill = S.fill;
    if (!fill) return;
    const G = ctx.speck(45, 70), c = m.color, op = m.opacity ?? 0.95, rr = m.rough ?? 0.95;
    for (let k = 0; k < N; k++) {
      const f = fill[k];
      if (f <= 0) continue;
      // outside the tile (the rim's gutter, seen on skirts and in tile seams) the drift is plain
      const g = S.id[k] < 0 ? 0.97 : (0.9 + 0.2 * G[k]) * (1 - 0.25 * M.cavity[k]);
      const a = clamp01(f * op);
      cr[k] += (c[0] * g - cr[k]) * a; cg[k] += (c[1] * g - cg[k]) * a; cb[k] += (c[2] * g - cb[k]) * a;
      rough[k] += (rr - rough[k]) * f;
      ctx.wet[k] *= 1 - f;
    }
  },
  dust(ctx, m) {
    const { N, cr, cg, cb, M } = ctx;
    const DN2 = ctx.dn2(), A = ctx.speck(40, 71), c = m.color, op = m.opacity ?? 0.5;
    for (let k = 0; k < N; k++) {
      const a = clamp01(smooth(0.15, 0.6, M.cavity[k]) * smooth(0.35, 0.65, DN2[k]) * op * (0.6 + 0.4 * A[k]));
      if (a <= 0) continue;
      cr[k] += (c[0] - cr[k]) * a; cg[k] += (c[1] - cg[k]) * a; cb[k] += (c[2] - cb[k]) * a;
    }
  },
  pigment(ctx, m) {
    const { E, X, Y, cr, cg, cb, S, seed, variant } = ctx;
    const glyph = S.glyph, band = S.band;
    if (!glyph) return;
    const DN = ctx.dn(), DN2 = ctx.dn2(), A = ctx.speck(12, 90), pal = m.colors, op = m.opacity ?? 0.6, bandOp = m.band ?? 0.3;
    for (let j = 0, k = 0; j < E; j++) for (let i = 0; i < E; i++, k++) {
      const x = X[i], y = Y[j];
      let c = null, a = 0;
      if (glyph[k] > 0) {
        c = pal[hash2(Math.floor(x / 0.33) + 7 * Math.floor(y / 0.5), variant, seed) % pal.length];
        a = glyph[k] * (0.35 + 0.65 * smooth(0.25, 0.6, DN[k])) * op;
      } else if (band && y > band[0] && y < band[1] && S.prof[k] > 0.5) {
        // what is left of the painted band: flaked, patchy, mostly gone
        c = pal[(Math.floor(x * 1.5) + variant) % pal.length];
        a = smooth(0.55, 0.75, DN2[k]) * smooth(0.3, 0.6, A[k]) * bandOp;
      }
      if (!c || a <= 0) continue;
      a = clamp01(a);
      cr[k] += (c[0] - cr[k]) * a; cg[k] += (c[1] - cg[k]) * a; cb[k] += (c[2] - cb[k]) * a;
    }
  },
  metalRaised(ctx, m) {
    const { N, cr, cg, cb, rough, metal, S, M } = ctx;
    const e0 = m.edge, eo = m.edgeOpacity ?? 0.7;
    for (let k = 0; k < N; k++) {
      const a = clamp01(S.prof[k] * (1 - M.cavity[k] * 1.5));
      metal[k] += (m.metal - metal[k]) * a;
      rough[k] += (m.rough - rough[k]) * a;
      // burnished edges: bare metal shows where hands and boots wear the paint off
      const e = clamp01(smooth(0.3, 0.8, M.convex[k]) * a * eo);
      cr[k] += (e0[0] - cr[k]) * e; cg[k] += (e0[1] - cg[k]) * e; cb[k] += (e0[2] - cb[k]) * e;
    }
  },
  glow(ctx, m) {
    const { E, X, Y, cr, cg, cb, S, M, sc, step, emis } = ctx;
    const DN2 = ctx.dn2(), gc = m.color, gh = m.hot || m.color, sco = m.scorch || [0.23, 0.08, 0.03];
    const thr = m.thr ?? 0, rim = m.rim ?? 0.12, inten = m.intensity ?? 1, bordered = sc.border === 'all';
    for (let j = 0, k = 0; j < E; j++) for (let i = 0; i < E; i++, k++) {
      const x = X[i], y = Y[j], v = S.id[k];
      // glow lives in the cracks inside a piece, never along its outer rim
      const inner = bordered ? smooth(0.07, 0.16, Math.min(x, 2 - x, y, 2 - y)) : 1;
      const gap = Math.max((1 - S.prof[k]) * (v < 0 ? 0 : 1), S.crack[k] * 0.9) * inner;
      const pulse = smooth(thr, thr + 0.5, DN2[k] + 0.25);
      let e = gap * (0.35 + 0.65 * pulse) * (0.5 + 0.5 * smooth(0.05, 0.6, M.cavity[k]));
      // optional height fade (wall cells: y runs up the wall): heat stays low, near the lava
      const lowF = m.low ? (m.lowFloor ?? 0) + (1 - (m.lowFloor ?? 0)) * (1 - smooth(m.low * 0.35, m.low, y + 0.3 * (DN2[k] - 0.5))) : 1;
      e *= lowF;
      // heat scorches the stone near the glowing seams (and only where it is hot)
      const near = v >= 0 ? clamp01((1 - smooth(0, rim, S.dist[k] * step)) * 0.55 * pulse * lowF) : 0;
      cr[k] += (sco[0] - cr[k]) * near; cg[k] += (sco[1] - cg[k]) * near; cb[k] += (sco[2] - cb[k]) * near;
      if (e <= 0) continue;
      const a1 = clamp01(e * 0.7), a2 = clamp01(e * e * 0.5);
      cr[k] += (gc[0] - cr[k]) * a1; cg[k] += (gc[1] - cg[k]) * a1; cb[k] += (gc[2] - cb[k]) * a1;
      cr[k] += (gh[0] - cr[k]) * a2; cg[k] += (gh[1] - cg[k]) * a2; cb[k] += (gh[2] - cb[k]) * a2;
      const ec = e * e * inten;
      emis[k * 3] = clamp01(lerp(gc[0], gh[0], e) * ec);
      emis[k * 3 + 1] = clamp01(lerp(gc[1], gh[1], e) * ec);
      emis[k * 3 + 2] = clamp01(lerp(gc[2], gh[2], e) * ec);
    }
  },
  weaveTint(ctx, m) {
    const { N, cr, cg, cb, S } = ctx;
    if (!S.weave) return;
    for (let k = 0; k < N; k++) { const t = 1 + m.amount * S.weave[k]; cr[k] *= t; cg[k] *= t; cb[k] *= t; }
  },
  fibre(ctx, m) {
    const { N, cr, cg, cb } = ctx;
    const A = ctx.speck(90, 80), B = ctx.speck(23, 81);
    for (let k = 0; k < N; k++) { const f = 1 + m.amount * (A[k] - 0.5 + 0.6 * (B[k] - 0.5)); cr[k] *= f; cg[k] *= f; cb[k] *= f; }
  },
};

// ---------------------------------------------------------------------------------------------
/**
 * Tileable brush-stroke and stipple texture for the shader detail layer. One tile is about an
 * inch on the table. R: stroke luminance, G: stipple, B/A: slope of the stroke ridges (for a
 * faint normal perturbation), all centred on 0.5.
 */
export function generateDetailTexture(size = 256, seed = 'tilecrawl-detail') {
  const rng = makeRng(seed);
  const N = size * size;
  const acc = new Float32Array(N), wsum = new Float32Array(N), stip = new Float32Array(N);
  const strokes = Math.round(size * size / 90);
  for (let s = 0; s < strokes; s++) {
    const cx = rng.next() * size, cy = rng.next() * size;
    // strokes cluster around a few directions, as a hand works a patch at a time
    const dir = (Math.floor(rng.next() * 3) * 1.05 + rng.gauss() * 0.25);
    const len = size * rng.range(0.07, 0.2), wid = size * rng.range(0.012, 0.03);
    const val = rng.gauss() * 0.5;
    const phase = rng.next() * 6.28, bristles = rng.range(3, 6);
    const ca = Math.cos(dir), sa = Math.sin(dir);
    const R = Math.ceil(len / 2 + wid);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const u = (dx * ca + dy * sa) / (len / 2), w = (-dx * sa + dy * ca) / wid;
      const rr = u * u + w * w * w * w;
      if (rr >= 1 || Math.abs(w) >= 1) continue;
      // taper: paint thins out at the tail of the stroke
      const taper = (1 - rr) * (0.6 + 0.4 * (u + 1) / 2);
      const bristle = 0.75 + 0.25 * Math.sin(w * bristles * 3.14 + phase);
      const px = ((Math.round(cx) + dx) % size + size) % size, py = ((Math.round(cy) + dy) % size + size) % size;
      const k = py * size + px;
      acc[k] += val * bristle * taper; wsum[k] += taper;
    }
  }
  const dots = Math.round(size * size / 25);
  for (let s = 0; s < dots; s++) {
    const cx = rng.next() * size, cy = rng.next() * size, r = rng.range(0.6, 1.8) * size / 256, val = rng.gauss() * 0.6;
    const R = Math.ceil(r + 1);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy) / r;
      if (d >= 1) continue;
      const px = ((Math.round(cx) + dx) % size + size) % size, py = ((Math.round(cy) + dy) % size + size) % size;
      stip[py * size + px] += val * (1 - d * d);
    }
  }
  const lum = new Float32Array(N);
  for (let k = 0; k < N; k++) lum[k] = wsum[k] > 0 ? acc[k] / Math.max(1, wsum[k]) : 0;
  const out = new Uint8ClampedArray(N * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = y * size + x;
    const l = lum[k], xr = lum[y * size + (x + 1) % size], yu = lum[((y + 1) % size) * size + x];
    out[k * 4] = 128 + 127 * Math.tanh(l * 1.5);
    out[k * 4 + 1] = 128 + 127 * Math.tanh(stip[k] * 1.2);
    out[k * 4 + 2] = 128 + 127 * Math.tanh((xr - l) * 4);
    out[k * 4 + 3] = 128 + 127 * Math.tanh((yu - l) * 4);
  }
  return { size, data: out };
}
