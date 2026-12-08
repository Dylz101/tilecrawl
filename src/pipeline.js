// buildDungeon(settings): the whole pure pipeline from settings to everything the app shows.
// Order matters: dress may repair a room plan that cannot physically fit, so the key is written last.
import { generateLayout } from './gen/index.js';
import { planContents, generateKey } from './key/index.js';
import { normaliseSettings, encodeCode } from './code.js';
import { emitParts, buildList } from './pieces.js';

// The dresser is guarded so the pipeline still runs (bare map, key from the plan) if it is missing or throws.
let dressFn = null;
try { const m = await import('./dress/index.js'); dressFn = m.dress || m.default || null; } catch (e) { dressFn = null; }

/**
 * @param {object} settings partial Settings; normalised first
 * @returns {{ settings, code, dungeon, key, parts, buildList, timings }}
 */
export function buildDungeon(settings) {
  const S = normaliseSettings(settings);
  const t = {};
  const clock = () => (typeof performance !== 'undefined' ? performance.now() : 0);
  let t0 = clock();
  const dungeon = generateLayout(S);
  t.layout = clock() - t0; t0 = clock();
  planContents(dungeon);
  if (dressFn) {
    try { dressFn(dungeon); } catch (e) { dungeon.props = []; dungeon.dressError = String(e && e.message || e); }
  }
  t.dress = clock() - t0; t0 = clock();
  const key = generateKey(dungeon);
  t.key = clock() - t0; t0 = clock();
  const parts = emitParts(dungeon);
  Object.defineProperty(dungeon, '__parts', { value: parts, enumerable: false, configurable: true });
  const list = buildList(dungeon);
  t.parts = clock() - t0;
  return { settings: S, code: encodeCode(S), dungeon, key, parts, buildList: list, timings: t, dressed: !!dressFn };
}

export const hasDresser = () => !!dressFn;
