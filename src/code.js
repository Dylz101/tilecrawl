// Settings and the shareable dungeon code. The code travels in location.hash, so it is
// restricted to [a-z0-9-] and is always decodable back to exactly the same settings.
import { STYLES } from './shared/constants.js';

export const DEFAULT_SETTINGS = Object.freeze({
  seed: 'amber-crypt-4821', style: 'dungeon', size: 1, density: 1, corridors: 1,
  dressing: 2, elevation: 1, hazards: 1,
});

// [key, max] in code order.
const DIGITS = [['size', 3], ['density', 2], ['corridors', 2], ['dressing', 3], ['elevation', 2], ['hazards', 2]];
const SEED_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const WORDS_A = ['amber', 'ashen', 'bleak', 'briar', 'cinder', 'crimson', 'dusk', 'ember', 'fallow', 'gilded',
  'hollow', 'iron', 'jade', 'lost', 'mire', 'murky', 'obsidian', 'pale', 'quiet', 'raven', 'rust', 'silent',
  'sunken', 'thorn', 'umber', 'veiled', 'wicked', 'woe', 'frost', 'gloom'];
const WORDS_B = ['crypt', 'vault', 'warren', 'delve', 'keep', 'cellar', 'barrow', 'grotto', 'hollow', 'depths',
  'tomb', 'cistern', 'forge', 'lair', 'maze', 'pit', 'spire', 'sump', 'undercroft', 'gallery', 'den', 'reach',
  'catacomb', 'sanctum', 'chasm', 'mine', 'bastion', 'rift', 'tunnels', 'refuge'];

/** @param {string} s */
export function isValidSeed(s) {
  return typeof s === 'string' && s.length >= 1 && s.length <= 32 && SEED_RE.test(s);
}

/** Lowercase, collapse anything illegal to hyphens, trim and cap at 32 chars; empty falls back to the default. */
function cleanSeed(s) {
  let t = String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '');
  return t || DEFAULT_SETTINGS.seed;
}

function clampInt(v, max, dflt) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return dflt;
  return Math.min(max, Math.max(0, n));
}

/** Fill gaps with defaults and clamp everything into range, so any partial object becomes legal Settings. */
export function normaliseSettings(partial = {}) {
  const p = partial || {};
  const out = {
    seed: cleanSeed(p.seed ?? DEFAULT_SETTINGS.seed),
    style: STYLES.includes(p.style) ? p.style : DEFAULT_SETTINGS.style,
  };
  for (const [k, max] of DIGITS) out[k] = clampInt(p[k] ?? DEFAULT_SETTINGS[k], max, DEFAULT_SETTINGS[k]);
  return out;
}

export function encodeCode(settings) {
  const s = normaliseSettings(settings);
  return `tc1-${s.style}-${DIGITS.map(([k]) => s[k]).join('')}-${s.seed}`;
}

/** @returns {object|null} Settings, or null for anything malformed. */
export function decodeCode(str) {
  if (typeof str !== 'string' || !/^[a-z0-9-]+$/.test(str)) return null;
  const parts = str.split('-');
  if (parts.length < 4 || parts[0] !== 'tc1') return null;
  const style = parts[1];
  if (!STYLES.includes(style)) return null;
  const digits = parts[2];
  if (!/^[0-9]{6}$/.test(digits)) return null;
  const seed = parts.slice(3).join('-');
  if (!isValidSeed(seed)) return null;
  const out = { seed, style };
  for (let i = 0; i < DIGITS.length; i++) {
    const [k, max] = DIGITS[i];
    const n = digits.charCodeAt(i) - 48;
    if (n > max) return null;
    out[k] = n;
  }
  return out;
}

/** Two evocative words and a number, always a valid seed. */
export function randomSeed(rng) {
  return `${rng.pick(WORDS_A)}-${rng.pick(WORDS_B)}-${rng.int(1000, 9999)}`;
}
