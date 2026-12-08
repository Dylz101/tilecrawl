// Profile registry: structural shapes per style. A profile module in this folder named after its
// id (rock.js, brick.js, slab.js, ...) is loaded when listed in list.js; it may implement any subset of the
// block builders and inherits the rest from `block`. List the id in list.js. See notes/build.md.
import { block } from './block.js';
import { PROFILE_FILES } from './list.js';

export const STYLE_PROFILE = { dungeon: 'block', cavern: 'rock', lava: 'rock', ice: 'rock', sewer: 'brick', tomb: 'slab' };
const REGISTRY = new Map([['block', block]]);

/** Register (or replace) a profile. Missing builders and params fall back to block's. */
export function registerProfile(profile) {
  if (!profile || !profile.id) throw new Error('profile needs an id');
  REGISTRY.set(profile.id, { ...block, ...profile, params: { ...block.params, ...(profile.params || {}) } });
}

// Optional profiles owned by other engineers, listed in list.js once their file exists.
for (const id of PROFILE_FILES) {
  if (id === 'block') continue;
  try {
    const m = await import(`./${id}.js`);
    const p = m.default || m[id] || m.profile;
    if (p) registerProfile({ ...p, id: p.id || id });
  } catch (e) { /* not written yet: the style renders with block */ }
}

/** The profile for a style (block when the style's profile is not available). */
export function getProfile(styleId) {
  return REGISTRY.get(STYLE_PROFILE[styleId]) || block;
}

export function listProfiles() { return [...REGISTRY.keys()]; }
