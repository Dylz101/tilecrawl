// Writes the dungeon master's room key: for every numbered area a bold name, a short boxed
// read-aloud paragraph (only what characters can perceive), then terse referee notes.
// Everything is derived from the Dungeon and region.plan, and every choice goes through a
// per-region seeded stream, so the same dungeon always yields the same key.
import { makeRng } from '../shared/rng.js';
import { KIND, EDGE, OPP, N, E, S, W } from '../shared/constants.js';
import { canStep } from '../shared/dungeon.js';
import { planContents } from './plan.js';
import { STYLE_TABLES, MONSTERS, ROLE_KINDS, PROP_TEXT, MENTION_ORDER, FEATURE_NOTES, BEHAVIOUR, LAIR_NOTE, SURPRISE,
  WANDER_BEHAVIOUR, MAGIC, COIN_RANGE, ROLE_CUES } from './tables/index.js';
import { DIRS, numWord, cap, art, joinList, tidy, fill, titleCase } from './util.js';

const LIT_PROPS = new Set(['torch', 'brazier', 'campfire', 'candles', 'lava_vent', 'crystal', 'mushrooms', 'pedestal']);
const AMBIENT_LIGHT = new Set(['lava', 'ice']);
const TRAP_PROPS = new Set(['pressure_plate', 'spikes', 'trapdoor']);
const CHASM = {
  clauses: ['a chasm yawns across the floor, its far edge lost in shadow', 'the floor ends at the lip of a sheer-sided chasm', 'a deep, black crack splits the floor from wall to wall'],
  hazard: 'The chasm drops 30 ft: a fall means 3d6 bludgeoning damage, and climbing out is a DC 14 Strength (Athletics) check.',
};
const LIQUID_WORD = { dungeon: 'water', cavern: 'water', tomb: 'water', sewer: 'filth', lava: 'lava', ice: 'ice' };
const DOOR_TYPES = { [EDGE.DOOR]: 'door', [EDGE.ARCH]: 'arch', [EDGE.GATE]: 'gate' };
const DC_BY_SEV = [12, 12, 14, 16];
const DMG_BY_SEV = ['2d6', '2d6', '4d6', '6d6'];

function plural(phrase) {
  const m = phrase.match(/^(.*?)( (?:in|of) .*)$/);
  if (m) return plural(m[1]) + m[2];
  if (/(?:s|x|ch|sh)$/.test(phrase)) return phrase + 'es';
  if (/[^aeiou]y$/.test(phrase)) return phrase.slice(0, -1) + 'ies';
  return phrase + 's';
}

/** Per-dungeon state: remembers which fragments were used so a key does not repeat itself. */
function makeContext(dungeon, style) {
  const used = new Map();
  const monsterUse = new Map();
  return {
    dungeon, style, used, monsterUse, lastSkeletons: [],
    /** Pick an item not yet used in this bucket; once all are used the bucket starts over. */
    pickU(rng, bucket, arr) {
      let set = used.get(bucket);
      if (!set) used.set(bucket, (set = new Set()));
      let pool = arr.filter(x => !set.has(x));
      if (!pool.length) { set.clear(); pool = arr; }
      const v = rng.pick(pool);
      set.add(v);
      return v;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Geometry: what a character standing in the region could see.

function regionFacts(d, r) {
  const tw = r.x1 - r.x0 + 1, th = r.y1 - r.y0 + 1;
  const f = { tw, th, tiles: r.tiles.length, liquid: null, bridge: null, stairs: [], raised: null, sunken: null };
  let lcount = 0, lx0 = 1e9, ly0 = 1e9, lx1 = -1, ly1 = -1; const flavours = {};
  let rx = 0, ry = 0, rn = 0, sx = 0, sy = 0, sn = 0, maxUp = 0;
  const cxw = (r.x0 + r.x1 + 1) / 2, cyw = (r.y0 + r.y1 + 1) / 2;
  for (const i of r.tiles) {
    const tx = i % d.w, ty = (i / d.w) | 0, k = d.kind[i];
    if (k === KIND.LIQUID) {
      lcount++; lx0 = Math.min(lx0, tx); ly0 = Math.min(ly0, ty); lx1 = Math.max(lx1, tx); ly1 = Math.max(ly1, ty);
      const fl = d.liquid ? d.liquid[i] : 0; flavours[fl] = (flavours[fl] || 0) + 1;
    } else if (k === KIND.BRIDGE) {
      if (!f.bridge) f.bridge = { axis: d.aux[i] };
    } else if (k === KIND.STAIRS) {
      f.stairs.push({ dir: d.aux[i] });
    } else if (k === KIND.FLOOR) {
      if (d.level[i] > r.level) { rx += tx + 0.5 - cxw; ry += ty + 0.5 - cyw; rn++; maxUp = Math.max(maxUp, d.level[i] - r.level); }
      else if (d.level[i] < r.level) { sx += tx + 0.5 - cxw; sy += ty + 0.5 - cyw; sn++; }
    }
  }
  if (lcount) {
    const lw = lx1 - lx0 + 1, lh = ly1 - ly0 + 1, aspect = Math.max(lw, lh) / Math.max(1, Math.min(lw, lh));
    const flavour = +Object.keys(flavours).sort((a, b) => flavours[b] - flavours[a])[0];
    f.liquid = { count: lcount, frac: lcount / r.tiles.length, channel: aspect >= 3 && lcount >= 3, flavour: flavour || 0 };
  }
  const side = (x, y) => (Math.abs(x) >= Math.abs(y) ? (x > 0 ? DIRS[E] : DIRS[W]) : (y > 0 ? DIRS[S] : DIRS[N]));
  if (rn) f.raised = { frac: rn / r.tiles.length, dir: side(rx / rn, ry / rn), steps: maxUp };
  if (sn) f.sunken = { frac: sn / r.tiles.length, dir: side(sx / sn, sy / sn) };
  f.sizeClass = f.tiles <= 4 ? 'tiny' : f.tiles <= 9 ? 'small' : f.tiles <= 20 ? 'medium' : 'large';
  return f;
}

/** Every way out of every region, by compass direction as seen from inside the region. */
function computeExits(d) {
  const byId = new Map(d.regions.map(r => [r.id, r]));
  const exits = new Map(d.regions.map(r => [r.id, []]));
  const seen = new Set();
  const add = (rid, e) => {
    const key = `${rid}|${e.dir}|${e.type}|${e.other}`;
    if (seen.has(key) && e.type === 'open') return;
    seen.add(key);
    (exits.get(rid) || []).push(e);
  };
  for (const dr of d.doors) {
    const t = dr.type === EDGE.SECRET ? 'secret' : DOOR_TYPES[dr.type] || 'door';
    if (exits.has(dr.a)) add(dr.a, { dir: dr.dir, type: t, other: dr.b, locked: !!dr.locked });
    if (dr.b >= 0 && exits.has(dr.b)) add(dr.b, { dir: OPP[dr.dir], type: t, other: dr.a, locked: !!dr.locked });
  }
  // Open connections (caverns, stairs, abutting rooms with no door between them).
  for (let i = 0; i < d.w * d.h; i++) {
    const ri = d.region[i];
    if (ri < 0 || !exits.has(ri)) continue;
    for (let dir = 0; dir < 4; dir++) {
      if (d.edges[i * 4 + dir] !== EDGE.OPEN) continue;
      const tx = (i % d.w) + [0, 1, 0, -1][dir], ty = ((i / d.w) | 0) + [-1, 0, 1, 0][dir];
      if (tx < 0 || ty < 0 || tx >= d.w || ty >= d.h) continue;
      const j = ty * d.w + tx, rj = d.region[j];
      if (rj < 0 || rj === ri || !canStep(d, i, dir, { secrets: false })) continue;
      // `stairs` (additive, for the interface): the step crosses a stair tile, up or down from this side.
      const st = d.kind[i] === KIND.STAIRS || d.kind[j] === KIND.STAIRS;
      add(ri, { dir, type: 'open', other: rj, locked: false, stairs: st ? (d.level[j] > d.level[i] || (d.kind[i] === KIND.STAIRS && d.aux[i] === dir) ? 'up' : 'down') : null });
    }
  }
  // Links the doors and open edges did not explain still need to appear.
  for (const r of d.regions) {
    for (const o of r.links || []) {
      if (!byId.has(o)) continue;
      if (!exits.get(r.id).some(e => e.other === o) && !byId.get(o).secret && !r.secret) add(r.id, { dir: -1, type: 'open', other: o, locked: false });
    }
  }
  for (const list of exits.values()) list.sort((a, b) => ((a.dir < 0 ? 9 : a.dir) - (b.dir < 0 ? 9 : b.dir)) || (a.other - b.other));
  return { exits, byId };
}

/** Numbered areas reachable from a corridor without passing through another numbered area. */
function reachNumbers(start, from, exits, byId) {
  const out = new Set(), seen = new Set([from, start]);
  const queue = [start];
  while (queue.length) {
    const id = queue.shift();
    for (const e of exits.get(id) || []) {
      if (e.type === 'secret' || e.other < 0 || seen.has(e.other)) continue;
      seen.add(e.other);
      const o = byId.get(e.other);
      if (!o) continue;
      if (o.number > 0) { if (!o.secret) out.add(o.number); } else queue.push(e.other);
    }
  }
  return [...out].sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------------------------
// Fixtures: what the region contains that characters can see.

function regionProps(d, r) {
  return (d.props || []).filter(p => p.region === r.id);
}

function whereIs(p, r, rng) {
  if (p.mount === 'wall' && p.dir != null) return `the ${DIRS[p.dir]} wall`;
  const cx = r.x0 + r.x1 + 1, cz = r.y0 + r.y1 + 1;
  const nx = (p.x - cx) / (r.x1 - r.x0 + 1), nz = (p.z - cz) / (r.y1 - r.y0 + 1);
  if (Math.max(Math.abs(nx), Math.abs(nz)) < 0.35) return 'MIDDLE';
  return Math.abs(nx) >= Math.abs(nz) ? (nx > 0 ? 'east' : 'west') : (nz > 0 ? 'south' : 'north');
}

function describeFixture(rng, ctx, r, type, items) {
  const t = PROP_TEXT[type];
  if (!t) return null;
  const n = items.length || 1;
  const adjPool = [...t.adj, ...((t.styleAdj && t.styleAdj[ctx.style.id]) || [])];
  const adj = rng.chance(0.8) ? rng.pick(adjPool) : '';
  const verbs = n === 1 ? t.v1 : t.vn;
  const usedVerbs = ctx.verbUsed || (ctx.verbUsed = new Set());
  const freshVerbs = verbs.filter(v => !usedVerbs.has(v));
  const verb = rng.pick(freshVerbs.length ? freshVerbs : verbs);
  usedVerbs.add(verb);
  const positions = items.map(p => whereIs(p, r, rng)).filter(Boolean);
  if (t.wall) {
    const wall = positions.find(x => x.startsWith('the ')) || `the ${rng.pick(DIRS)} wall`;
    const noun = n === 1 ? t.one : t.many;
    const lead = n === 1 ? art(`${adj ? adj + ' ' : ''}${noun}`) : `${numWord(n)} ${adj ? adj + ' ' : ''}${noun}`;
    return `${lead} ${verb} ${wall}`;
  }
  let place;
  const dirUsed = ctx.dirUsed || (ctx.dirUsed = new Set());
  if (n === 1 && positions.length && positions[0] !== 'MIDDLE' && dirUsed.has(positions[0])) positions.length = 0;
  if (n === 1 && positions.length) {
    const p = positions[0];
    dirUsed.add(p);
    const opts = p === 'MIDDLE' ? ['in the middle of the floor', 'at the heart of the room', 'near the middle of the room']
      : [`against the ${p} wall`, `at the ${p} end of the room`, `in the ${p} part of the room`, `toward the ${p} side`, `near the ${p} wall`, `along the ${p} side`, `hard by the ${p} wall`, `in the ${p} reaches of the room`, `where the ${p} wall meets the floor`, `over toward the ${p} wall`, `just off the ${p} wall`];
    const used = ctx.placeUsed || (ctx.placeUsed = new Set());
    const fresh = opts.filter(o => !used.has(o));
    place = ctx.pickU(rng, 'place:' + p, fresh.length ? fresh : opts);
    used.add(place);
  } else if (n === 1) {
    place = ctx.pickU(rng, 'place:none', ['near the middle of the room', 'against one wall', 'off to one side', 'in the open', 'toward the far side', 'close to the middle', 'by one of the walls', 'a little off-centre', 'in a corner']);
  } else {
    place = rng.pick(['about the room', 'along the walls', 'here and there', 'around the room']);
  }
  if (t.mass) {
    const head = n === 1 ? `${art(`${t.mass} ${adj ? adj + ' ' : ''}${t.one}`)} ${verb}` : `${cap(`${adj ? adj + ' ' : ''}${t.many}`).toLowerCase()} ${verb}`;
    return `${head} ${place}`;
  }
  const noun = n === 1 ? t.one : t.many;
  const lead = n === 1 ? art(`${adj ? adj + ' ' : ''}${noun}`) : `${numWord(n)} ${adj ? adj + ' ' : ''}${noun}`;
  return `${lead} ${verb} ${place}`;
}

// ---------------------------------------------------------------------------------------------
// Read-aloud.

const SIZE_ADJ = { tiny: ['cramped', 'tiny', 'close'], small: ['small', 'modest', 'narrow'], medium: ['wide', 'spacious', 'good-sized'], large: ['vast', 'great', 'sprawling', 'sweeping'] };
const ENTER = ['step into', 'enter', 'come into', 'emerge in', 'find yourselves in'];
const OPEN_TAILS = ['', ', its corners lost in shadow', ', quiet and still', ', its far side hard to make out', ', dim and close', ', its edges swallowed by the dark', ', cold with disuse', ', hushed and waiting', ', its roof out of sight', ', still as a held breath'];
const EXIT_LEADS = ['You can leave by {L}.', 'The way onward is through {L}.', 'You see {L}.', 'Passage out is by {L}.', 'Leaving means going through {L}.', 'You can go on through {L}.'];

function shapeAdj(rng, r, f, style) {
  switch (r.shape) {
    case 'L': return ['L-shaped'];
    case 'cross': return ['cross-shaped'];
    case 'octagon': return ['eight-sided', 'cut-cornered'];
    case 'round': return ['round', 'roughly round'];
    case 'cave': return style.caveAdj;
    case 'passage': return ['narrow', 'winding'];
    default: {
      if (f.tw === f.th) return ['square'];
      const ratio = Math.max(f.tw, f.th) / Math.min(f.tw, f.th);
      return ratio >= 2 ? ['long and narrow', 'oblong'] : ['rectangular', 'broad'];
    }
  }
}

function buildNP(rng, r, f, style, pillars) {
  const noun = r.role === 'hall' && style.roomNoun.includes('hall') ? 'hall' : rng.pick(style.roomNoun);
  const size = rng.pick(SIZE_ADJ[f.sizeClass]);
  const shapes = shapeAdj(rng, r, f, style);
  const shape = pillars ? 'pillared' : rng.pick(shapes);
  const longShape = /narrow|oblong/.test(shape);
  const roll = rng.next();
  let parts;
  if (r.shape === 'cave' || roll < 0.55) parts = [size, shape];
  else if (roll < 0.78) parts = [size];
  else parts = [shape];
  if (longShape && f.sizeClass === 'large') parts = [shape];
  return { noun, size, shape, parts, np: `${parts.join(', ')} ${noun}`.replace(/\s+/g, ' ') };
}

function exitWord(ctx, rng, cache, type) {
  if (!cache[type]) {
    const list = ctx.style.exits[type] || ctx.style.exits.open;
    cache[type] = rng.pick(list);
  }
  return cache[type];
}

function visibleExitItems(rng, ctx, exits, byId, cache) {
  const vis = exits.filter(e => e.type !== 'secret' && e.dir >= 0);
  const groups = new Map();
  for (const e of vis) {
    const key = e.other < 0 ? 'outside' : e.type;
    const g = groups.get(key) || new Map();
    const k = e.other < 0 ? e.dir : e.dir;
    g.set(k, (g.get(k) || 0) + 1);
    groups.set(key, g);
  }
  const items = [];
  for (const [type, dirs] of groups) {
    const isOutside = type === 'outside';
    const noun = exitWord(ctx, rng, cache, isOutside ? 'arch' : type);
    const single = [], multi = [];
    for (const [dir, c] of [...dirs].sort((a, b) => a[0] - b[0])) (c > 1 ? multi : single).push([dir, c]);
    if (isOutside) {
      for (const [dir] of single) items.push(`the ${noun} to the ${DIRS[dir]} (the way you came in)`);
      continue;
    }
    if (single.length === 1) items.push(`${art(noun)} to the ${DIRS[single[0][0]]}`);
    else if (single.length > 1) items.push(`${plural(noun)} to the ${joinList(single.map(s => DIRS[s[0]]))}`);
    for (const [dir, c] of multi) items.push(`${numWord(c)} ${plural(noun)} to the ${DIRS[dir]}`);
  }
  return items;
}

function composeReadAloud(rng, ctx, r, f, plan, facts) {
  const style = ctx.style;
  const props = facts.props;
  const hasProps = ctx.hasProps;
  const types = new Map();
  for (const p of props) (types.get(p.type) || types.set(p.type, []).get(p.type)).push(p);
  const pillars = (types.get('pillar') || []).length;
  const litHere = [...types.keys()].some(t => LIT_PROPS.has(t)) || (f.liquid && ctx.style.id === 'lava');
  const np = buildNP(rng, r, f, style, pillars >= 2);

  // Clauses for the middle sentence. Each carries a priority: the plan's fixture and every
  // physical fact (liquid, bridge, stairs, raised ground) are always kept, the rest fill the space.
  const items = [];
  const addClause = (text, pri) => items.push({ text, pri, ord: items.length });
  const featureType = plan && plan.feature;
  const chosen = [];
  if (featureType && PROP_TEXT[featureType]) chosen.push(featureType);
  if (hasProps) {
    const present = MENTION_ORDER.filter(t => types.has(t) && t !== featureType && !TRAP_PROPS.has(t));
    const room = f.liquid || f.raised ? 1 : 2;
    let n = 0;
    for (const t of present.slice(0, 4)) if (n < room && (n === 0 || rng.chance(0.6))) { chosen.push(t); n++; }
  }
  // A visible trap prop is part of the room's furniture.
  if (hasProps && plan && plan.trap && TRAP_PROPS.has(plan.trap.kind) && types.has(plan.trap.kind)) chosen.push(plan.trap.kind);
  for (const t of chosen) {
    const phrase = describeFixture(rng, ctx, r, t, types.get(t) || []);
    if (phrase) addClause(phrase, t === featureType ? 0 : 2);
  }
  if (pillars >= 3) {
    const nw = numWord(Math.min(pillars, 12));
    addClause(ctx.pickU(rng, 'pillars', [`${nw} thick pillars hold up the roof`, `${nw} squat pillars march across the room`, `${nw} heavy pillars crowd the floor`, `${nw} pillars rise into the gloom overhead`, `${nw} round pillars stand like a colonnade`, `${nw} blunt pillars divide the room`]), 3);
  } else if (pillars === 2) {
    addClause(ctx.pickU(rng, 'pillars2', ['two thick pillars hold up the roof', 'a pair of squat pillars stands in the room', 'two pillars flank the middle of the floor', 'a pair of pillars rises to the roof', 'two stout pillars bear the weight of the roof', 'twin pillars stand like sentries']), 3);
  }

  if (f.liquid) {
    const fl = f.liquid.flavour;
    const sz = f.liquid.channel ? 'channel' : f.liquid.frac < 0.2 ? 'pool' : 'wide';
    let c = fl === 5 ? ctx.pickU(rng, 'chasm', CHASM.clauses) : ctx.pickU(rng, `liq:${sz}`, style.liquid[sz]);
    if (f.bridge) {
      const [a, b] = f.bridge.axis === 0 ? ['north', 'south'] : ['west', 'east'];
      const [from, to] = rng.chance(0.5) ? [a, b] : [b, a];
      const bridge = rng.pick(style.liquid.bridge);
      c += rng.pick([`, and ${bridge} crosses it from ${from} to ${to}`, `, and ${bridge} reaches across it, running ${from} to ${to}`, `, and ${bridge} carries you across from ${from} to ${to}`]);
    }
    addClause(c, 1);
  } else if (f.bridge) {
    const run = f.bridge.axis === 0 ? 'north to south' : 'west to east';
    const bridge = rng.pick(style.liquid.bridge);
    addClause(rng.pick([`${bridge} runs from ${run}`, `${bridge} reaches across a gap, running ${run}`, `${bridge} stretches ${run}`]), 1);
  }
  if (f.raised || f.stairs.length) {
    const stairs = ctx.pickU(rng, 'stairs', style.raised.stairs);
    const dais = rng.pick(style.raised.dais);
    const up = f.stairs.length ? DIRS[f.stairs[0].dir] : null;
    if (f.raised && f.stairs.length) addClause(rng.pick([`${stairs} climbs toward the ${up} to ${dais} at the ${f.raised.dir} end`, `${dais} fills the ${f.raised.dir} end, reached by ${stairs}`, `at the ${f.raised.dir} end, ${stairs} leads up to ${dais}`, `${stairs} rises toward the ${up}, and beyond it lies ${dais}`]), 1);
    else if (f.raised) addClause(rng.pick([`${dais} rises at the ${f.raised.dir} end of the room`, `${dais} takes up the ${f.raised.dir} end`, `the floor climbs to ${dais} at the ${f.raised.dir} end`]), 1);
    else addClause(rng.pick([`${stairs} climbs toward the ${up}`, `${stairs} leads up toward the ${up}`, `${stairs} rises at the ${up} side of the room`]), 1);
  } else if (f.sunken) {
    addClause(`the floor drops a step lower toward the ${f.sunken.dir}`, 1);
  }
  // Atmosphere.
  const sense = [];
  const enc = plan && plan.encounter;
  if (enc && ctx.encounterCue && rng.chance(0.55)) sense.push(ctx.encounterCue);
  const cues = plan && plan.climax ? ROLE_CUES.throne : (ROLE_CUES[r.role] || []);
  if (cues.length && rng.chance(plan && plan.climax ? 1 : 0.3)) sense.push(ctx.pickU(rng, 'rolecue:' + r.role, cues));
  const smellSoundFeel = rng.weighted(['smell', 'sound', 'feel'], [0.5, 0.3, 0.2]);
  const senseClause = ctx.pickU(rng, `sense:${smellSoundFeel}`, style[smellSoundFeel]);
  const sensory = new Set(style[smellSoundFeel]);
  if (!sense.length || rng.chance(0.35)) sense.push(senseClause);
  const floorClause = rng.chance(0.25) ? ctx.pickU(rng, 'floor', style.floor) : null;

  // Sentence 1.
  const ambient = AMBIENT_LIGHT.has(style.id);
  const dark = ctx.pickU(rng, 'dark', style.light.dark);
  const seeing = ctx.pickU(rng, 'seeing', style.light.seeing);
  const a = art(np.np), A = cap(a);
  const entrance = r.number === 1;
  const sk = [];
  if (entrance) {
    sk.push(['e1', () => `You are standing in ${a}.`]);
    sk.push(['e2', () => `Just inside the entrance lies ${a}.`]);
    sk.push(['e3', () => `The way in leads you into ${a}.`]);
  } else {
    sk.push(['enter', () => `You ${rng.pick(ENTER)} ${a}.`]);
    sk.push(['opens', () => `${A} opens before you${ctx.pickU(rng, 'tail', OPEN_TAILS)}.`]);
    sk.push(['seeing', () => `${seeing} ${a}.`]);
    if (np.parts.length > 1) sk.push(['this', () => `This ${np.noun} is ${np.parts.join(' and ')}.`]);
    if (ambient || !litHere) sk.push(['dark', () => `${cap(dark)}, and you find yourselves in ${a}.`]);
  }
  const senseIdx = sense.findIndex(x => sensory.has(x) && /^(the air|a |somewhere|every|your|water|sand|each|ash|heat)/.test(x));
  const senseFirst = !entrance && senseIdx >= 0 && rng.chance(0.3);
  let s1;
  if (senseFirst) {
    s1 = `${cap(sense.splice(senseIdx, 1)[0])} as you ${rng.pick(['enter', 'step into', 'come into'])} ${a}.`;
    ctx.lastSkeletons.push('sense');
  } else {
    const fresh = sk.filter(([id]) => !ctx.lastSkeletons.slice(-2).includes(id));
    const [id, fn] = rng.pick(fresh.length ? fresh : sk);
    ctx.lastSkeletons.push(id);
    s1 = fn();
  }

  // Sentence 2.
  sense.forEach((t, k) => addClause(t, 4 + k));
  if (floorClause) addClause(floorClause, 6);
  const keep = new Set();
  const byPri = [...items].sort((x, y) => x.pri - y.pri || x.ord - y.ord);
  for (const it of byPri) if (it.pri <= 1 || keep.size < 4) keep.add(it);
  const cap2 = items.filter(it => keep.has(it)).map(it => it.text);
  const nested = cap2.some(c => c.includes(', and '));
  let s2 = '';
  if (cap2.length === 1) s2 = cap(cap2[0]) + '.';
  else if (nested || cap2.length > 4) s2 = cap(cap2.join('; ')) + '.';
  else if (cap2.length === 2) s2 = cap(cap2[0]) + rng.pick(['; ', ', and ']) + cap2[1] + '.';
  else if (cap2.length > 2) s2 = cap(cap2[0]) + '; ' + cap2.slice(1, -1).join('; ') + ', and ' + cap2[cap2.length - 1] + '.';

  // Sentence 3: exits.
  const cache = facts.exitWords;
  const exitItems = visibleExitItems(rng, ctx, facts.exits, facts.byId, cache);
  let s3;
  if (exitItems.length) {
    const joined = joinList(exitItems);
    const lead = ctx.pickU(rng, 'exitlead', /passage|tunnel/.test(joined) ? EXIT_LEADS.filter(x => !x.startsWith('Passage out')) : EXIT_LEADS);
    s3 = fill(lead, { L: joined });
  } else {
    s3 = rng.pick(['You can see no other way out.', 'No other exit is plain to see.', 'There is no other way out that you can see.']);
  }
  return tidy([s1, s2, s3].filter(Boolean).join(' '));
}

// ---------------------------------------------------------------------------------------------
// Notes.

function chooseMonster(rng, ctx, r, tier, canMimic) {
  const style = ctx.style;
  const table = style.monsters[tier] || style.monsters[Math.max(1, tier - 1)];
  const prefer = ROLE_KINDS[r.role] || [];
  const ids = [], ws = [];
  for (const [id, w] of table) {
    if (id === 'mimic' && !canMimic) continue;
    const m = MONSTERS[id];
    let wt = w * (prefer.includes(m.kind) ? 3 : 1);
    wt *= Math.pow(0.35, ctx.monsterUse.get(id) || 0);
    ids.push(id); ws.push(wt);
  }
  const id = rng.weighted(ids, ws);
  ctx.monsterUse.set(id, (ctx.monsterUse.get(id) || 0) + 1);
  return id;
}

function countFor(rng, m, tier) {
  const t = m.tiers;
  let range = t[tier];
  if (!range) {
    const keys = Object.keys(t).map(Number).sort((a, b) => a - b);
    const lower = keys.filter(k => k <= tier).pop();
    range = t[lower !== undefined ? lower : keys[0]];
    if (lower === undefined) range = [Math.max(1, range[0]), range[1]];
  }
  return rng.int(range[0], range[1]);
}

function statLine(m, n) {
  return `AC ${m.ac}, ${m.hp} hp${n > 1 ? ' each' : ''}; ${m.atk}`;
}

function encounterNote(rng, ctx, r, plan, hasChest) {
  const enc = plan.encounter;
  const id = chooseMonster(rng, ctx, r, enc.tier, hasChest);
  const m = MONSTERS[id];
  ctx.encounterCue = m.cue;
  if (id === 'mimic') {
    return {
      data: { tier: enc.tier, count: 1, creature: m.one, ac: m.ac, hp: m.hp, attack: m.atk, behaviour: 'disguised as the chest', lair: !!enc.lair, mimic: true },
      text: `The chest here is a mimic (${statLine(m, 1)}). It sticks fast to anything that touches it (DC 12 Strength check to pull free) and attacks once someone lifts the lid. ${rng.pick(['It has been waiting a long time.', 'Scratch marks on the floor show it has moved.', 'A DC 14 Wisdom (Perception) check notices the chest has no dust on it.'])}`,
      mimic: true,
    };
  }
  const n = countFor(rng, m, enc.tier);
  const subject = n === 1 ? art(m.one) : `${numWord(n)} ${m.many}`;
  const kind = m.kind;
  const how = rng.pick(BEHAVIOUR[kind] || BEHAVIOUR.beast);
  let text = `${cap(subject)} (${statLine(m, n)}), ${how}.`;
  const data = { tier: enc.tier, count: n, creature: n === 1 ? m.one : m.many, ac: m.ac, hp: m.hp, attack: m.atk, behaviour: how, lair: !!enc.lair, mimic: false, leader: null };
  if (m.leader && enc.tier >= 2 && n >= 3 && rng.chance(0.5)) {
    const L = m.leader;
    text += ` ${cap(art(L.one))} (AC ${L.ac}, ${L.hp} hp; ${L.atk}) commands them.`;
    data.leader = { creature: L.one, ac: L.ac, hp: L.hp, attack: L.atk };
  }
  if (enc.lair) text += ' ' + rng.pick((LAIR_NOTE[kind] || LAIR_NOTE.beast)[n === 1 ? 'one' : 'many']);
  else if (rng.chance(0.55)) text += ' ' + ctx.pickU(rng, 'surprise', SURPRISE);
  if (plan.climax) text += ' ' + rng.pick(['Nothing here retreats; this is the hardest fight in the dungeon.', 'The fight is to the death: this is the heart of the dungeon.']);
  return { text, mimic: false, data };
}

function trapNote(rng, ctx, plan, visibleKinds) {
  const trap = plan.trap;
  const style = ctx.style;
  const sev = trap.severity || 1;
  const vars = { dc: DC_BY_SEV[sev], dmg: DMG_BY_SEV[sev], find: DC_BY_SEV[sev], fix: DC_BY_SEV[sev] };
  const spec = style.traps[trap.kind];
  let pool;
  if (trap.kind === 'hidden' || !spec) pool = style.traps.hidden || Object.values(style.traps).flatMap(s => s.hidden || []);
  else pool = visibleKinds.has(trap.kind) && spec.visible ? spec.visible : (spec.hidden || spec.visible);
  const text = fill(ctx.pickU(rng, `trap:${trap.kind}`, pool), vars);
  // Structured fields for the room card; the numbers are the ones the text was filled with.
  const ab = /(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma)\s+sav/.exec(text);
  const dmg = new RegExp(`${vars.dmg}\\s+(\\w+)\\s+damage`).exec(text);
  const data = {
    kind: trap.kind, visible: trap.kind !== 'hidden' && !!spec && visibleKinds.has(trap.kind) && !!spec.visible,
    findDC: /DC\s*\d+\s*(Wisdom|Intelligence)\s*\((Perception|Investigation)\)/.test(text) ? +/DC\s*(\d+)\s*(?:Wisdom|Intelligence)\s*\((?:Perception|Investigation)\)/.exec(text)[1] : vars.find,
    saveDC: ab ? vars.dc : null, saveAbility: ab ? ab[1] : null,
    damage: text.includes(vars.dmg) ? `${vars.dmg}${dmg ? ' ' + dmg[1] : ''}` : null,
  };
  return { text, data };
}

function coinPhrase(rng, tier) {
  const [lo, hi] = COIN_RANGE[tier];
  const gp = Math.max(5, Math.round(rng.int(lo, hi) / 5) * 5);
  if (tier <= 2 && gp >= 20) {
    const roll = rng.next();
    if (roll < 0.3) return `${gp * 10} sp`;
    if (roll < 0.5) return `${Math.max(5, Math.round(gp * 0.6 / 5) * 5)} gp and ${Math.round(gp * 0.4 * 10 / 10) * 10} sp`;
  }
  return `${gp} gp`;
}

function treasureNote(rng, ctx, r, plan, facts, mimicHere) {
  const tr = plan.treasure;
  const style = ctx.style;
  const items = [coinPhrase(rng, tr.tier)];
  const itemCount = tr.tier === 1 ? (rng.chance(0.4) ? 1 : 0) : tr.tier === 2 ? 1 : tr.tier === 3 ? rng.int(1, 2) : 2;
  const picked = new Set();
  for (let k = 0; k < itemCount; k++) {
    const it = ctx.pickU(rng, 'titem', style.treasure.items);
    if (!picked.has(it)) { picked.add(it); items.push(it); }
  }
  const magicP = tr.tier === 4 ? 0.85 : tr.tier === 3 ? 0.35 : tr.tier === 2 ? 0.05 : 0;
  if (rng.chance(magicP)) items.push(ctx.pickU(rng, 'magic', MAGIC));
  const contents = joinList(items);
  const data = { tier: tr.tier, hidden: !!tr.hidden, coins: items[0], items: items.slice(1), where: null };
  if (tr.hidden) return { text: `A hidden cache holds ${contents}. See Secret for how to find it.`, data };
  const types = facts.types;
  let where;
  if (mimicHere) where = 'Scattered under and around the mimic';
  else if (ctx.hasProps && types.has('chest')) where = rng.chance(0.4) ? `In the chest (locked: DC ${12 + (tr.tier)} Dexterity with thieves' tools, or DC ${15 + tr.tier} Strength to break)` : 'In the chest';
  else if (plan.feature === 'pedestal') where = 'On the pedestal';
  else if (plan.feature === 'sarcophagus') where = 'Inside the sarcophagus, among the wrappings';
  else if (plan.feature === 'altar') where = 'On the altar, as offerings';
  else if (ctx.hasProps && types.has('treasure')) where = 'In the heap of coins and trinkets';
  else where = cap(tr.tier >= 3 ? ctx.pickU(rng, 'trich', style.treasure.rich) : ctx.pickU(rng, 'tcont', style.treasure.containers));
  data.where = where.replace(/\s*\(locked[^)]*\)/, '');
  return { text: `${where}: ${contents}.`, data };
}

function secretNotes(rng, ctx, r, exits, byId, plan, facts) {
  const style = ctx.style;
  const notes = [];
  for (const e of exits.filter(x => x.type === 'secret')) {
    const o = byId.get(e.other);
    const dir = e.dir >= 0 ? DIRS[e.dir] : null;
    const where = dir ? `The ${dir} wall` : 'A wall';
    const target = !o ? 'the outside' : o.number > 0 ? `area ${o.number}` : 'a passage';
    const dc = 13 + rng.int(0, 3);
    if (r.secret) notes.push(`${where} hides the secret door you came through. It is easy to find from this side (DC 10 Wisdom (Perception)), and it opens onto ${target}.`);
    else notes.push(`${where} hides a secret door to ${target}. A DC ${dc} Wisdom (Perception) check spots ${ctx.pickU(rng, 'secfind', style.secretFind)}. Once found, it opens easily${e.locked ? ' (locked: DC 15 Dexterity with thieves\' tools)' : ''}.`);
  }
  if (plan && plan.treasure && plan.treasure.hidden) {
    const spots = ['behind a loose stone in the ' + rng.pick(DIRS) + ' wall', 'under a loose slab in the floor', 'in a hollow in the ' + rng.pick(DIRS) + ' wall, covered by a flat stone', 'in a crack at the foot of the ' + rng.pick(DIRS) + ' wall'];
    if (plan.feature && PROP_TEXT[plan.feature]) spots.push('in a hollow beneath the ' + PROP_TEXT[plan.feature].one);
    const place = rng.pick(spots);
    notes.push(`The treasure is hidden ${place}: DC ${13 + rng.int(0, 3)} Wisdom (Perception) to find it.`);
  }
  return notes.join(' ');
}

function exitsNote(rng, ctx, r, exits, byId, allExits, cache) {
  const parts = [];
  const style = ctx.style;
  const tunnel = ['cavern', 'lava', 'ice'].includes(style.id) ? 'tunnel' : 'passage';
  for (const e of exits.filter(x => x.type !== 'secret')) {
    const dirName = e.dir >= 0 ? cap(DIRS[e.dir]) : 'Elsewhere';
    const noun = exitWord(ctx, rng, cache, e.other < 0 ? 'arch' : e.type);
    let lock = '';
    if (e.locked && e.type === 'door') lock = " (locked: DC 15 Dexterity with thieves' tools, or DC 18 Strength to break)";
    else if (e.locked && e.type === 'gate') lock = " (locked: DC 16 Dexterity with thieves' tools, or DC 20 Strength to lift)";
    let tail;
    const o = e.other >= 0 ? byId.get(e.other) : null;
    const plainNoun = /passage|tunnel/.test(noun);
    if (e.other < 0) tail = ', leading to the outside';
    else if (o && o.number > 0) tail = rng.pick([` leading to area ${o.number}`, ` joining area ${o.number}`, ` giving on area ${o.number}`]);
    else {
      const reach = reachNumbers(e.other, r.id, allExits, byId);
      const nums = `${reach.length > 1 ? 'areas' : 'area'} ${joinList(reach.map(String))}`;
      const many = reach.length > 4;
      if (!reach.length) tail = plainNoun ? ', coming to a dead end' : rng.pick([`, leading to a dead-end ${tunnel}`, `, beyond which a ${tunnel} dead-ends`]);
      else if (many) tail = rng.pick([`, onto a main ${tunnel} that serves ${nums}`, `, onto a long ${tunnel} that branches to ${nums}`]);
      else if (plainNoun) tail = rng.pick([`, running on to ${nums}`, `, which leads on to ${nums}`]);
      else tail = rng.pick([`, leading by a ${tunnel} to ${nums}`, `, beyond which a ${tunnel} runs to ${nums}`, `, then a ${tunnel} to ${nums}`]);
    }
    const what = e.other < 0 ? `the ${noun} you came in by` : art(noun);
    parts.push(`${dirName}: ${what}${lock}${tail}.`);
  }
  if (!parts.length) parts.push('No exits except secret ones.');
  return parts.join(' ');
}

// ---------------------------------------------------------------------------------------------

const FEATURE_ROLE_NAMES = new Set(['empty', 'hall', 'storage', 'workshop', 'quarters']);

function roomName(rng, ctx, r, plan) {
  const style = ctx.style;
  const used = ctx.used;
  const taken = used.get('names') || used.set('names', new Set()).get('names');
  const role = style.names[r.role] ? r.role : 'empty';
  let pool = style.names[role];
  if (plan && plan.climax && role !== 'throne' && rng.chance(0.7)) pool = style.names.throne;
  else if (plan && plan.feature && style.featureNames[plan.feature] && FEATURE_ROLE_NAMES.has(role) && rng.chance(0.5)) pool = [style.featureNames[plan.feature], ...pool];
  let free = pool.filter(x => !taken.has(x));
  if (!free.length) free = style.names.empty.filter(x => !taken.has(x));
  let name;
  if (free.length) name = rng.pick(free);
  else {
    const base = rng.pick(pool);
    const q = rng.pick(['Lesser', 'Outer', 'Inner', 'Rear', 'Lower', 'Upper', 'Second', 'Old']);
    name = base.startsWith('The ') ? `The ${q} ${base.slice(4)}` : `${q} ${base}`;
    let k = 0; while (taken.has(name)) name = `${name} ${++k + 1}`;
  }
  taken.add(name);
  return name;
}

function refName(name) {
  return name.startsWith('The ') ? 'the ' + name.slice(4) : `the ${name}`;
}

function makeTitle(rng, style) {
  const t = style.titles;
  let lead = rng.pick(t.lead); const noun = rng.pick(t.noun), tail = rng.pick(t.tail);
  if (lead.toLowerCase() === noun.toLowerCase()) lead = t.lead.find(x => x.toLowerCase() !== noun.toLowerCase());
  const pat = rng.pick([`The ${lead} ${noun}`, `The ${noun} of ${tail}`, `${lead} ${noun} of ${tail}`, `The ${lead} ${noun}`]);
  return titleCase(pat).replace(/\bOf\b/g, 'of').replace(/\bThe\b(?=.+\bThe\b)/g, 'the');
}

function makeWandering(rng, ctx) {
  const style = ctx.style;
  const out = [];
  const ids = [...new Set([...(style.monsters[1] || []), ...(style.monsters[2] || [])].map(x => x[0]))].filter(id => id !== 'mimic');
  rng.shuffle(ids);
  const take = ids.slice(0, 4);
  for (const id of take) {
    const m = MONSTERS[id];
    const inOne = style.monsters[1].some(x => x[0] === id);
    const n = countFor(rng, m, inOne ? 1 : 2);
    const subject = n === 1 ? art(m.one) : `${numWord(n)} ${m.many}`;
    out.push(`${cap(subject)} (${statLine(m, n)}), ${ctx.pickU(rng, 'wander:' + m.kind, WANDER_BEHAVIOUR[m.kind] || WANDER_BEHAVIOUR.beast)}.`);
  }
  const events = style.wanderEvents.slice();
  rng.shuffle(events);
  out.splice(rng.int(0, out.length), 0, events[0]);
  out.splice(rng.int(0, out.length), 0, events[1] || events[0]);
  return out.slice(0, 6);
}

/**
 * @param {object} dungeon a Dungeon (see SPEC section 3); props may be empty
 * @returns {{title:string, hook:string, entries:Array<{number:number, regionId:number, name:string, size:string, readAloud:string, notes:Array<{label:string,text:string}>}>, wandering:string[]}}
 */
const DIR_LETTER = ['N', 'E', 'S', 'W'];
const QUIET_SKIP = new Set(['torch', 'mini_hero', 'mini_monster', 'candles', 'banner', 'pillar', 'rubble', 'bones', 'cobweb', 'moss', 'puddle']);
function structured(r, plan, encounter, trapData, treasureData, sec, featText, exits, byId, allExits, props) {
  const tags = [];
  if (r.number === 1) tags.push('entrance');
  if (plan.climax) tags.push('boss');
  if (r.role === 'vault') tags.push('vault');
  if (r.secret) tags.push('secret');
  const ex = [];
  for (const e of exits) {
    const o = e.other >= 0 ? byId.get(e.other) : null;
    let to = [];
    if (e.other < 0) to = [];
    else if (o && o.number > 0) to = [o.number];
    else to = reachNumbers(e.other, r.id, allExits, byId);
    ex.push({ dir: e.dir >= 0 ? DIR_LETTER[e.dir] : '', type: e.other < 0 ? 'out' : e.stairs ? 'stairs' : e.type, stairs: e.stairs || null, to: to[0] || 0, toAll: to, locked: !!e.locked });
  }
  const secrets = exits.filter(e => e.type === 'secret');
  const firstSentence = t => (t.match(/^[^.]*\./) || [t])[0];
  return {
    role: r.role, tags, exits: ex,
    encounter: encounter ? encounter.data : null,
    trap: trapData,
    treasure: treasureData,
    secret: sec ? { doors: secrets.length, cache: !!(plan.treasure && plan.treasure.hidden), text: tidy(sec) } : null,
    feature: plan.feature || featText ? { type: plan.feature || null, text: featText ? tidy(firstSentence(featText)) : '' } : null,
    climax: !!plan.climax,
    // The furniture worth a word, most frequent first: lets a quiet room's card say what is in it.
    furnishings: [...(props || []).reduce((m, p) => (QUIET_SKIP.has(p.type) ? m : m.set(p.type, (m.get(p.type) || 0) + 1)), new Map())]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 2).map(([type, count]) => ({ type, count })),
  };
}

export function generateKey(dungeon) {
  const styleId = dungeon.style || dungeon.settings.style;
  const style = STYLE_TABLES[styleId];
  if (dungeon.regions.some(r => r.number > 0 && r.plan === undefined)) planContents(dungeon);
  const ctx = makeContext(dungeon, style);
  ctx.hazardSeen = {};
  ctx.hasProps = !!(dungeon.props && dungeon.props.length);
  const root = makeRng(`${dungeon.settings.seed}|${styleId}|key`);
  const { exits: allExits, byId } = computeExits(dungeon);
  const rooms = dungeon.regions.filter(r => r.number > 0).sort((a, b) => a.number - b.number);
  const entries = [];

  for (const r of rooms) {
    const rng = root.fork('room-' + r.number);
    const plan = r.plan || { encounter: null, trap: null, treasure: null, feature: null, climax: false };
    const f = regionFacts(dungeon, r);
    const props = ctx.hasProps ? regionProps(dungeon, r) : [];
    const types = new Map();
    for (const p of props) (types.get(p.type) || types.set(p.type, []).get(p.type)).push(p);
    const exits = allExits.get(r.id) || [];
    const exitWords = {};
    ctx.encounterCue = null;
    ctx.placeUsed = null;
    ctx.verbUsed = null;
    ctx.dirUsed = null;

    // Notes are built first: the encounter fixes which creature cue the read-aloud may use.
    const notes = [];
    let encounter = null;
    if (plan.encounter) {
      encounter = encounterNote(rng.fork('enc'), ctx, r, plan, types.has('chest'));
      notes.push({ label: 'Encounter', text: encounter.text });
    }
    let trapData = null;
    if (plan.trap) {
      const t = trapNote(rng.fork('trap'), ctx, plan, new Set([...types.keys()].filter(t => TRAP_PROPS.has(t))));
      trapData = t.data;
      notes.push({ label: 'Trap', text: t.text });
    }
    const frng = rng.fork('feat');
    let featText = '';
    if (plan.feature && FEATURE_NOTES[plan.feature]) {
      const gp = Math.max(10, Math.round(frng.int(20, 60) * (plan.treasure ? plan.treasure.tier : 1) / 5) * 5);
      featText = fill(ctx.pickU(frng, 'feat:' + plan.feature, FEATURE_NOTES[plan.feature]), { gp });
    }
    if (f.liquid) {
      const fl = f.liquid.flavour;
      const liq = fl === 5 ? 'chasm' : LIQUID_WORD[style.id];
      const seenAt = ctx.hazardSeen[liq];
      let hz;
      if (seenAt) hz = frng.pick([`Treat the ${liq} here as in area ${seenAt}.`, `The ${liq} is as dangerous as in area ${seenAt}.`]);
      else {
        ctx.hazardSeen[liq] = r.number;
        hz = fl === 5 ? CHASM.hazard : fill(frng.pick(style.liquid.hazard), { n: frng.pick([10, 15, 20]), dmg: '2d6' });
      }
      featText = featText ? `${featText} ${hz}` : hz;
    }
    if (featText) notes.push({ label: 'Feature', text: featText });
    const facts = { props, types, exits, byId, exitWords };
    let treasureData = null;
    if (plan.treasure) {
      const t = treasureNote(rng.fork('tre'), ctx, r, plan, facts, !!(encounter && encounter.mimic));
      treasureData = t.data;
      notes.push({ label: 'Treasure', text: t.text });
    }
    const sec = secretNotes(rng.fork('sec'), ctx, r, exits, byId, plan, facts);
    if (sec) notes.push({ label: 'Secret', text: sec });

    const readAloud = composeReadAloud(rng.fork('ra'), ctx, r, f, plan, facts);
    notes.push({ label: 'Exits', text: exitsNote(rng.fork('exits'), ctx, r, exits, byId, allExits, exitWords) });
    // Order for the table: Encounter, Trap, Feature, Treasure, Secret, Exits (already built that way).

    entries.push({
      number: r.number, regionId: r.id,
      name: roomName(rng.fork('name'), ctx, r, plan),
      size: `${f.tw * 10} x ${f.th * 10} ft`,
      readAloud, notes: notes.map(n => ({ label: n.label, text: tidy(n.text) })),
      // Structured fields for the interface's room cards (SPEC 8.4). Additive: `notes` stays the
      // source text, these repeat its facts in a form that can be shown as icons and chips.
      ...structured(r, plan, encounter, trapData, treasureData, sec, featText, exits, byId, allExits, props),
    });
  }

  const trng = root.fork('title');
  const climaxRoom = rooms.find(r => r.plan && r.plan.climax) || rooms[rooms.length - 1];
  const climaxEntry = entries.find(e => climaxRoom && e.number === climaxRoom.number) || entries[entries.length - 1];
  const hook = fill(trng.pick(style.hooks), { climax: climaxEntry ? refName(climaxEntry.name) : 'the deepest chamber', num: climaxEntry ? climaxEntry.number : 1 });
  return {
    title: makeTitle(trng, style),
    hook,
    entries,
    wandering: makeWandering(root.fork('wander'), ctx),
  };
}
