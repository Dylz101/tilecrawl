// Decides what every numbered area holds, before props are placed. The dresser reads
// region.plan to put matching props in the room, and the key writer reads the same plan,
// so the two always agree. Everything is seeded from the dungeon seed and each region's own
// facts; nothing here looks at dungeon.props.
import { makeRng } from '../shared/rng.js';
import { KIND } from '../shared/constants.js';
import { PROPS } from '../props/catalog.js';

// Chance that a room of each role is occupied. Entrance is handled separately (always safe).
const ENCOUNTER = { guard: 0.85, hall: 0.45, quarters: 0.6, storage: 0.25, shrine: 0.5, library: 0.3, crypt: 0.75,
  prison: 0.6, lair: 0.95, vault: 0.5, throne: 0.95, workshop: 0.4, pool: 0.4, empty: 0.12 };
const TRAP = { guard: 0.1, hall: 0.2, quarters: 0.08, storage: 0.25, shrine: 0.3, library: 0.2, crypt: 0.3,
  prison: 0.12, lair: 0.08, vault: 0.6, throne: 0.2, workshop: 0.3, pool: 0.15, empty: 0.14 };
const TREASURE = { guard: 0.3, hall: 0.3, quarters: 0.4, storage: 0.7, shrine: 0.5, library: 0.45, crypt: 0.6,
  prison: 0.25, lair: 0.65, vault: 1, throne: 1, workshop: 0.45, pool: 0.25, empty: 0.12 };
const LAIR = { lair: 1, throne: 1, quarters: 0.5, crypt: 0.35, prison: 0.15, workshop: 0.2, storage: 0.3, pool: 0.3, empty: 0.2, hall: 0.15, shrine: 0.15, library: 0.1, guard: 0.1, vault: 0 };

// Fixtures a role favours, as [prop type, weight]. Filtered to what the style allows.
const FEATURE_CHANCE = { entrance: 0.25, guard: 0.35, hall: 0.45, quarters: 0.25, storage: 0.1, shrine: 0.95, library: 0.85,
  crypt: 0.9, prison: 0.8, lair: 0.3, vault: 0.85, throne: 0.95, workshop: 0.5, pool: 0.7, empty: 0.2 };
const FEATURE_POOL = {
  entrance: [['statue', 2], ['brazier', 2], ['obelisk', 1], ['pedestal', 0.5]],
  guard: [['weapon_rack', 3], ['brazier', 2], ['statue', 1]],
  hall: [['statue', 3], ['brazier', 2], ['altar', 1], ['crystal', 2], ['obelisk', 1]],
  quarters: [['brazier', 1], ['campfire', 3]],
  storage: [['brazier', 1]],
  shrine: [['altar', 6], ['statue', 2], ['brazier', 2], ['pedestal', 1], ['obelisk', 1], ['crystal', 2]],
  library: [['bookshelf', 6], ['pedestal', 2], ['obelisk', 1], ['crystal', 1]],
  crypt: [['sarcophagus', 6], ['statue', 2], ['altar', 2], ['obelisk', 1], ['crystal', 1]],
  prison: [['cage', 6], ['brazier', 1]],
  lair: [['campfire', 3], ['mushrooms', 2], ['statue', 0.5]],
  vault: [['pedestal', 6], ['statue', 1], ['crystal', 1], ['altar', 1], ['sarcophagus', 1]],
  throne: [['throne', 8], ['brazier', 2], ['statue', 2], ['altar', 1], ['pedestal', 1], ['crystal', 1]],
  workshop: [['brazier', 3], ['weapon_rack', 1], ['lava_vent', 3]],
  pool: [['well', 5], ['statue', 2], ['crystal', 2], ['lava_vent', 2], ['mushrooms', 1]],
  empty: [['statue', 2], ['altar', 1], ['brazier', 1], ['crystal', 1], ['pedestal', 1], ['obelisk', 1], ['mushrooms', 1], ['campfire', 1]],
};

// Trap kinds with a visible prop only exist where the catalogue allows that prop in the style.
const TRAP_KINDS = {
  dungeon: [['pressure_plate', 3], ['spikes', 2.5], ['trapdoor', 2], ['hidden', 2.5]],
  tomb: [['pressure_plate', 3.5], ['spikes', 2.5], ['hidden', 4]],
  sewer: [['spikes', 3], ['trapdoor', 3], ['hidden', 4]],
  cavern: [['hidden', 1]], lava: [['hidden', 1]], ice: [['hidden', 1]],
};

const HAZARD_SCALE = [0, 1, 2.2];
const QUIET_SHARE = 0.33;

function allowedIn(style, type) {
  const p = PROPS[type];
  return !!p && (p.styles === '*' || p.styles.includes(style));
}

function pickFeature(rng, style, role, seen) {
  const pool = (FEATURE_POOL[role] || FEATURE_POOL.empty).filter(([t]) => allowedIn(style, t));
  if (!pool.length) return null;
  // A dungeon with six altars reads badly: each repeat of a fixture is less likely, thrones most of all.
  const weights = pool.map(([t, w]) => w * Math.pow(t === 'throne' ? 0.05 : 0.4, seen[t] || 0));
  const f = rng.weighted(pool.map(p => p[0]), weights);
  seen[f] = (seen[f] || 0) + 1;
  return f;
}

function tierFor(rng, d, tiles) {
  const score = d * 0.82 + (tiles >= 16 ? 0.05 : 0) + rng.range(-0.12, 0.12);
  let t = score < 0.3 ? 1 : score < 0.58 ? 2 : score < 0.86 ? 3 : 4;
  if (t === 4 && d < 0.7) t = 3;
  return t;
}

/**
 * Fills region.plan on every numbered region (and null on corridors). Returns the dungeon.
 *
 * region.plan = {
 *   encounter: null | { tier: 1..4, lair: boolean },
 *   trap:      null | { kind: 'pressure_plate'|'spikes'|'trapdoor'|'hidden', severity: 1..3 },
 *   treasure:  null | { tier: 1..4, hidden: boolean },
 *   feature:   null | prop type id (a key of PROPS allowed in the style),
 *   climax:    boolean,   // the deepest large room: tier 4 lair, tier 4 treasure
 *   quiet:     boolean,   // no encounter and no trap
 * }
 */
export function planContents(dungeon) {
  const style = dungeon.style || dungeon.settings.style;
  const hazards = dungeon.settings.hazards ?? 1;
  const rng = makeRng(`${dungeon.settings.seed}|${style}|plan`);
  const rooms = dungeon.regions.filter(r => r.number > 0).sort((a, b) => a.number - b.number);
  for (const r of dungeon.regions) if (!(r.number > 0)) r.plan = null;
  if (!rooms.length) return dungeon;

  const maxDepth = Math.max(1, ...rooms.map(r => r.depth || 0));
  const liquidCount = r => r.tiles.reduce((n, i) => n + (dungeon.kind[i] === KIND.LIQUID ? 1 : 0), 0);

  // The climax is the deepest large non-secret room; ties go to the bigger room, then the lower number.
  const sizes = rooms.map(r => r.tiles.length).sort((a, b) => a - b);
  const median = sizes[Math.floor(sizes.length / 2)];
  const open = rooms.filter(r => !r.secret && r.number !== 1 && r.role !== 'entrance');
  const largeOnes = open.filter(r => r.tiles.length >= Math.max(10, median));
  const candidates = largeOnes.length ? largeOnes : open;
  let climax = null;
  for (const r of candidates) {
    if (!climax || r.depth > climax.depth || (r.depth === climax.depth && r.tiles.length > climax.tiles.length)) climax = r;
  }

  const seenFeatures = {};
  for (const r of rooms) {
    const rr = rng.fork('room-' + r.number);
    const d = Math.min(1, (r.depth || 0) / maxDepth);
    const role = r.role || 'empty';
    const entrance = r.number === 1 || role === 'entrance';
    const isClimax = r === climax;
    const plan = { encounter: null, trap: null, treasure: null, feature: null, climax: isClimax, quiet: false };

    if (!entrance) {
      let pe = (ENCOUNTER[role] ?? 0.3) * (r.secret ? 0.7 : 1);
      if (isClimax || role === 'throne') pe = 1;
      if (rr.chance(pe)) {
        let tier = tierFor(rr, d, r.tiles.length);
        if (role === 'guard') tier = Math.min(tier, 2);
        if (isClimax) tier = 4;
        else if (tier === 4 && role !== 'throne' && role !== 'lair' && role !== 'vault' && !rr.chance(0.5)) tier = 3;
        plan.encounter = { tier, lair: isClimax || rr.chance(LAIR[role] ?? 0.15) };
      }
      let pt = (TRAP[role] ?? 0.15) * HAZARD_SCALE[hazards] * (0.5 + d) * (plan.encounter ? 0.7 : 1);
      if (r.secret) pt = Math.max(pt, 0.5 * HAZARD_SCALE[hazards]);
      if (isClimax) pt *= 0.4;
      if (rr.chance(Math.min(0.85, pt))) {
        const kinds = TRAP_KINDS[style] || TRAP_KINDS.dungeon;
        plan.trap = { kind: rr.weighted(kinds.map(k => k[0]), kinds.map(k => k[1])), severity: d < 0.34 ? 1 : d < 0.67 ? 2 : 3 };
      }
      let ptr = TREASURE[role] ?? 0.3;
      if (isClimax) ptr = 1;
      if (rr.chance(ptr)) {
        let tier = Math.min(4, Math.max(1, 1 + Math.floor(d * 3 + rr.range(0, 0.7))));
        if (role === 'vault') tier = d >= 0.5 ? 4 : 3;
        else if (role === 'throne') tier = Math.max(tier, 3);
        if (isClimax) tier = 4;
        if (plan.encounter && plan.encounter.lair) tier = Math.min(4, tier + (rr.chance(0.3) ? 1 : 0));
        const hidden = !isClimax && (role === 'vault' ? rr.chance(0.1) : rr.chance(r.secret ? 0.15 : 0.2));
        plan.treasure = { tier, hidden };
      }
    }

    // Feature: also allowed in the entrance area, where it is only scenery.
    let pf = FEATURE_CHANCE[role] ?? 0.2;
    if (isClimax) pf = 1;
    if (rr.chance(pf)) plan.feature = pickFeature(rr, style, isClimax && role !== 'throne' ? 'throne' : role, seenFeatures);
    if (!plan.feature && role === 'pool' && liquidCount(r) === 0 && rr.chance(0.3)) plan.feature = pickFeature(rr, style, 'empty', seenFeatures);

    r.plan = plan;
  }

  // Pacing: about a third of the rooms after the entrance should be quiet. Convert the
  // mildest dangerous rooms, or arm the quietest ones, until the count is close enough.
  const body = rooms.filter(r => r.number !== 1 && r.role !== 'entrance');
  const isQuiet = r => !r.plan.encounter && !r.plan.trap;
  const want = body.length * QUIET_SHARE;
  const lo = Math.floor(want), hi = Math.ceil(want);
  const bal = rng.fork('balance');
  let quiet = body.filter(isQuiet);
  if (quiet.length < lo) {
    const eligible = body.filter(r => !isQuiet(r) && !r.plan.climax && r.role !== 'lair' && r.role !== 'throne' && (r.plan.encounter ? r.plan.encounter.tier <= 2 && !r.plan.encounter.lair : true));
    bal.shuffle(eligible).sort((a, b) => (a.depth || 0) - (b.depth || 0));
    for (const r of eligible) {
      if (quiet.length >= lo) break;
      r.plan.encounter = null; r.plan.trap = null; quiet.push(r);
    }
  } else if (quiet.length > hi) {
    const eligible = bal.shuffle(quiet.filter(r => r.role !== 'empty' && !r.secret));
    for (const r of eligible) {
      if (quiet.length <= hi) break;
      const d = Math.min(1, (r.depth || 0) / maxDepth);
      r.plan.encounter = { tier: Math.max(1, Math.min(3, 1 + Math.floor(d * 2.6))), lair: false };
      quiet = quiet.filter(x => x !== r);
    }
  }
  for (const r of rooms) r.plan.quiet = r.number !== 1 && isQuiet(r);
  return dungeon;
}
