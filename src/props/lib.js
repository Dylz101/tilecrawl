// Prop mesh library: merges the builders of both prop engineers and caches built parts per detail level.
import { BUILDERS as BUILDERS_A, VARIANTS as VARIANTS_A } from './geom/a/index.js';
import { BUILDERS as BUILDERS_B, VARIANTS as VARIANTS_B } from './geom/b/index.js';
import { withDetail, DETAIL_LEVELS } from './geom/util.js';

const BUILDERS = { ...BUILDERS_B, ...BUILDERS_A };

/** Number of variants per prop type (1..4). */
export const PROP_VARIANTS = { ...VARIANTS_B, ...VARIANTS_A };

/** Detail levels accepted by getPropParts, finest first. */
export const PROP_DETAILS = DETAIL_LEVELS;

const CACHE = new Map();

/**
 * Cached parts for a prop: [{ slot, geometry }]. Variant is taken modulo the type's count.
 * opts.detail is 'high' (default) | 'medium' | 'low'; every level keeps the same silhouette.
 * Builders receive (variant, detail) and run inside withDetail so util helpers pick the level up.
 * Returns [] for an unknown type so a missing builder never breaks a scene.
 */
export function getPropParts(type, variant = 0, opts = {}) {
  const detail = DETAIL_LEVELS.includes(opts?.detail) ? opts.detail : 'high';
  const n = PROP_VARIANTS[type] || 1;
  const v = ((variant | 0) % n + n) % n;
  const key = `${type}#${v}#${detail}`;
  let parts = CACHE.get(key);
  if (!parts) {
    const b = BUILDERS[type];
    parts = b ? withDetail(detail, () => b(v, detail)) : [];
    CACHE.set(key, parts);
  }
  return parts;
}

/** Prop types that have a builder. */
export function hasProp(type) { return !!BUILDERS[type]; }
