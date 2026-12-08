// dress(dungeon) -> dungeon: decides which props go where. Pure and deterministic; fills dungeon.props.
import { KIND, EDGE } from '../shared/constants.js';
import { makeRng } from '../shared/rng.js';
import { PROPS } from '../props/catalog.js';
import { planContents } from '../key/index.js';
import { buildField, Space } from './space.js';
import { regionInfo, pDecor, pNatural } from './place.js';
import { recipeFor } from './recipes.js';
import { runSpec, runLights, solveCore, placeCore, releaseMinis } from './furnish.js';

const CAVE = new Set(['cavern', 'lava', 'ice']);
const FORMAL_ROLES = new Set(['throne', 'shrine', 'crypt', 'vault']);

/** Steps for one region as { tier, run(rng) } in the order they run. Tier -1 is internal bookkeeping. */
function stepsFor(C) {
  const { plan, r } = C;
  const steps = [];
  const add = (tier, run, first = false) => steps.push({ tier, run, first });
  if (!C.S.corridor) {
    // Required props and figures are decided together at tier -1; required ones are placed at tier 0, figures at tier 1.
    add(-1, rng => solveCore(C, rng));
    add(0, () => placeCore(C));
    add(1, () => releaseMinis(C));
    for (const sp of recipeFor(C.style, r.role || 'empty')) add(sp.t, rng => runSpec(C, sp, rng));
  } else {
    // Dead ends collect bones and rubble.
    add(3, rng => {
      let k = 0;
      for (const i of C.S.floorTiles) {
        let w = 0;
        for (let dir = 0; dir < 4; dir++) if (C.d.edges[i * 4 + dir] === EDGE.WALL) w++;
        if (w < 3 || k >= 2) continue;
        const r2 = rng.fork('de' + i), tx = i % C.d.w, ty = (i / C.d.w) | 0;
        if (C.S.place(r2.chance(0.6) ? 'bones' : 'rubble', tx * 2 + 1, ty * 2 + 1, r2.range(0, 6.28), { variant: r2.int(0, 7) })) k++;
      }
    });
    if (C.style === 'sewer') add(2, rng => { const n = Math.floor(r.tiles.length / 9); for (let k = 0; k < n; k++) pNatural(C, 'grate', rng.fork('g' + k), { where: 'open' }); });
  }
  if (C.S.corridor && C.style === 'sewer') {
    // Pipes run along tunnel walls.
    add(2, rng => { const n = Math.floor(r.tiles.length / 7); for (let k = 0; k < n; k++) pDecor(C, 'pipe', rng.fork('p' + k), {}); });
    add(3, rng => { const n = Math.floor(r.tiles.length / 5); for (let k = 0; k < n; k++) pDecor(C, 'pipe', rng.fork('p' + k), {}); });
  }
  for (const tier of [1, 2, 3]) add(tier, rng => runLights(C, tier, rng), true);
  // Lights go first within a tier so furniture is placed around them, not on top of their wall spots.
  return steps.map((s, k) => ({ ...s, k })).sort((a, b) => a.tier - b.tier || (b.first ? 1 : 0) - (a.first ? 1 : 0) || a.k - b.k);
}

/**
 * Furnish a generated dungeon. Replaces dungeon.props.
 * @param {object} dungeon from generateLayout
 */
export function dress(dungeon) {
  const d = dungeon;
  const style = d.style || d.settings.style;
  const level = Math.max(0, Math.min(3, d.settings.dressing ?? 2));
  if (d.regions.some(r => r.number > 0 && r.plan === undefined)) planContents(d);
  const allowed = new Set(Object.keys(PROPS).filter(t => PROPS[t].styles === '*' || PROPS[t].styles.includes(style)));
  const base = makeRng(d.settings.seed).fork('dress');
  const F = buildField(d);
  const cave = CAVE.has(style);
  // (Corridors run first within a tier: a long tunnel has few wall spots, a room has many.)
  const order = [...d.regions].sort((a, b) => (a.number > 0) - (b.number > 0) || a.id - b.id);
  // Tier-major: every region runs tier t before any region runs tier t+1, so a lower dressing level is exactly a
  // subset of a higher one (including torch spacing, which is global).
  const ctxs = [];
  for (const r of order) {
    if (!r.tiles.some(i => d.kind[i] === KIND.FLOOR)) {
      // A keyed area that is all stairs, bridge or liquid has nowhere to stand a prop: withdraw its visible items from the plan.
      if (r.plan) {
        const rep = (d.dressRepairs || (d.dressRepairs = []));
        if (r.plan.feature) { rep.push({ region: r.id, number: r.number, field: 'feature', was: JSON.stringify(r.plan.feature) }); r.plan.feature = null; }
        if (r.plan.trap && r.plan.trap.kind !== 'hidden') { rep.push({ region: r.id, number: r.number, field: 'trap', was: JSON.stringify(r.plan.trap) }); r.plan.trap = { ...r.plan.trap, kind: 'hidden' }; }
        if (r.plan.treasure && !r.plan.treasure.hidden) { rep.push({ region: r.id, number: r.number, field: 'treasure', was: JSON.stringify(r.plan.treasure) }); r.plan.treasure = { ...r.plan.treasure, hidden: true }; }
      }
      continue;
    }
    const S = new Space(F, r);
    const C = { d, r, S, style, cave, allowed, plan: r.plan || null, info: regionInfo(d, r), refs: {}, core: { req: [], minis: [] }, formal: style === 'tomb' || FORMAL_ROLES.has(r.role) };
    ctxs.push({ C, rr: base.fork('r' + r.id), steps: stepsFor(C) });
  }
  for (let tier = -1; tier <= level; tier++) {
    for (const { C, rr, steps } of ctxs) steps.forEach((st, k) => { if (st.tier === tier) st.run(rr.fork(`${tier}.${k}`)); });
  }
  const byRegion = new Map(ctxs.map(x => [x.C.r.id, x.C.S.props]));
  const out = [];
  for (const r of d.regions) out.push(...(byRegion.get(r.id) || []));
  d.props = out;
  return d;
}

export default dress;
