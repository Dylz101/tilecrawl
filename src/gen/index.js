// Layout generator entry point: generateLayout(settings) -> Dungeon (SPEC section 3).
import { SIZES, STYLES } from '../shared/constants.js';
import { makeRng } from '../shared/rng.js';
import { LAYOUT } from '../styles/layout.js';
import { Grid } from './grid.js';
import { valueNoise } from './route.js';
import { finalize } from './finalize.js';
import { planClassic } from './classic.js';
import { planSewer } from './sewer.js';
import { planTomb } from './tomb.js';
import { planCavern } from './cavern.js';
import { validate } from './validate.js';

export const DEFAULTS = { seed: 'amber-crypt-4821', style: 'dungeon', size: 1, density: 1, corridors: 1, dressing: 2, elevation: 1, hazards: 1 };

const clampInt = (v, lo, hi, def) => {
  const n = Number.isFinite(+v) ? Math.round(+v) : def;
  return Math.max(lo, Math.min(hi, n));
};

/** Local normalisation so the generator never depends on src/code.js. */
export function normalise(s = {}) {
  const seed = typeof s.seed === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.seed) && s.seed.length <= 32 ? s.seed : DEFAULTS.seed;
  return {
    seed,
    style: STYLES.includes(s.style) ? s.style : DEFAULTS.style,
    size: clampInt(s.size, 0, 3, DEFAULTS.size),
    density: clampInt(s.density, 0, 2, DEFAULTS.density),
    corridors: clampInt(s.corridors, 0, 2, DEFAULTS.corridors),
    dressing: clampInt(s.dressing, 0, 3, DEFAULTS.dressing),
    elevation: clampInt(s.elevation, 0, 2, DEFAULTS.elevation),
    hazards: clampInt(s.hazards, 0, 2, DEFAULTS.hazards),
  };
}

const PLANS = { classic: planClassic, sewer: planSewer, tomb: planTomb };

function build(S, P, rng) {
  const { w, h } = SIZES[S.size];
  const G = new Grid(w, h);
  const C = {
    G, rng, P, S, rooms: [],
    bounds: { x0: 0, y0: 0, x1: w - 1, y1: h - 1 },
    spreadCap: [6, 3, 2][S.density],
    noise: valueNoise(w, h, rng.fork('noise'), 2.5),
  };
  if (P.method === 'cavern') planCavern(C);
  else PLANS[P.plan](C);
  const { regions, doors } = finalize(C);
  return {
    version: 1,
    settings: { ...S },
    style: S.style,
    method: P.method,
    w, h,
    kind: G.kind, level: G.level, region: G.region, aux: G.aux, edges: G.edges,
    liquid: G.liquid,
    regions, doors,
    entrance: { tx: G.entrance.tx, ty: G.entrance.ty, dir: G.entrance.dir },
    props: [],
  };
}

/**
 * Pure and deterministic. Dressing is deliberately not part of the layout seed, so changing the
 * dressing level re-dresses the same map instead of producing a new one.
 * @returns {object} Dungeon
 */
export function generateLayout(settings) {
  const S = normalise(settings);
  const P = LAYOUT[S.style];
  const base = makeRng(`tc1|${S.seed}|${S.style}|${S.size}${S.density}${S.corridors}${S.elevation}${S.hazards}`);
  let fallback = null, err = null;
  for (let attempt = 0; attempt < 16; attempt++) {
    try {
      const d = build(S, P, base.fork('attempt' + attempt));
      const v = validate(d);
      if (v.ok) { d.attempts = attempt + 1; return d; }
      if (!fallback) fallback = { d, v };
    } catch (e) { if (!err) err = e; }
  }
  if (fallback) { fallback.d.attempts = 16; fallback.d.errors = fallback.v.errors; return fallback.d; }
  throw err || new Error('layout generation failed');
}

export { validate };
