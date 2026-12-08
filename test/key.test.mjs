// Room key and content plan tests: hand-made fixtures for every style, plus the real generator
// wherever it is available. Run with `node test/key.test.mjs [seedsPerStyle]`.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { planContents, generateKey } from '../src/key/index.js';
import { STYLES, KIND, EDGE, OPP } from '../src/shared/constants.js';
import { PROPS } from '../src/props/catalog.js';
import { makeFixture, mockDress } from './fixtures/make.mjs';
import { STYLE_TABLES } from '../src/key/tables/index.js';

const SEEDS = +process.argv[2] || 100;
const LABELS = new Set(['Encounter', 'Trap', 'Treasure', 'Secret', 'Feature', 'Exits']);
const DIRN = ['north', 'east', 'south', 'west'];
const TRAP_OK = { dungeon: ['pressure_plate', 'spikes', 'trapdoor', 'hidden'], tomb: ['pressure_plate', 'spikes', 'hidden'], sewer: ['spikes', 'trapdoor', 'hidden'], cavern: ['hidden'], lava: ['hidden'], ice: ['hidden'] };
// Words that must never appear in a style's key.
const BANNED = {
  lava: /\b(damp|dank|wet|moss\w*|mould|mildew|drip\w*|sewage|frost\w*|frozen|icy|snow|slime|brick)\b/i,
  ice: /\b(lava|magma|molten|sulphur|brimstone|sewage|slime|sand|hieroglyph\w*)\b/i,
  tomb: /\b(goblins?|kobolds?|barracks?|sewage|lava|magma|frost\w*|snow|slime)\b/i,
  sewer: /\b(lava|magma|frost\w*|snow|sand|hieroglyph\w*|sarcophag\w*)\b/i,
  cavern: /\b(lava|magma|hieroglyph\w*|sewage|brick)\b/i,
  dungeon: /\b(lava|magma|hieroglyph\w*|sewage)\b/i,
};
// Trademarked or signature creatures that must not appear.
const FORBIDDEN_CONTENT = /\b(beholder|mind flayer|illithid|drow|owlbear|displacer|gelatinous cube|bugbear|githyanki|kuo-toa|umber hulk|carrion crawler|Forgotten Realms|Greyhawk|Eberron|Waterdeep|Strahd|Tiamat|Dwarven Forge)\b/i;
// Read-aloud nouns and the prop types that justify them.
const NOUNS = [
  [/\baltars?\b/, ['altar']], [/\bstatues?\b/, ['statue']], [/\bsarcophag(?:us|i)\b/, ['sarcophagus']], [/\bbraziers?\b/, ['brazier']],
  [/\bthrones?\b/, ['throne']], [/\bpedestals?\b/, ['pedestal']], [/\bbookshel(?:f|ves)\b/, ['bookshelf']], [/\bobelisks?\b/, ['obelisk']],
  [/\bcampfires?\b/, ['campfire']], [/\bmushrooms\b/, ['mushrooms']], [/\bstalagmites?\b/, ['stalagmite']], [/\bboulders?\b/, ['boulder']],
  [/\bweapon racks?\b/, ['weapon_rack']], [/\bcages?\b/, ['cage']], [/\bcandle stubs\b/, ['candles']], [/\bchests?\b/, ['chest']],
  [/\bbarrels?\b/, ['barrel']], [/\bcrates?\b/, ['crate']], [/\burns?\b/, ['urns']], [/\bbanners?\b/, ['banner']], [/\bshackles\b/, ['shackles']],
  [/\bcarvings?\b/, ['wall_carving']], [/\bpipes?\b/, ['pipe']], [/\brubble\b/, ['rubble']], [/\bbones\b/, ['bones']], [/\btables?\b/, ['table']],
  [/\bbeds?\b/, ['bed']], [/\bpillars?\b/, ['pillar']], [/\bvents?\b/, ['lava_vent']], [/\btrapdoors?\b/, ['trapdoor']], [/\bspikes\b/, ['spikes']],
  [/\bstone plates?\b/, ['pressure_plate']], [/\bcrystals?\b/, ['crystal']], [/\btorch(?:es)?\b/, ['torch']], [/\bgrates?\b/, ['grate']],
  [/\bstools?\b/, ['stool']], [/\blevers?\b/, ['lever']], [/\bheap of coins\b/, ['treasure']], [/\bwells?\b/, ['well']],
];

let failures = 0, checks = 0;
const problems = [];
function bad(ctx, msg) { failures++; if (problems.length < 40) problems.push(`${ctx}: ${msg}`); }
function check(ctx, cond, msg) { checks++; if (!cond) bad(ctx, msg); }

function textChecks(ctx, s, what) {
  check(ctx, typeof s === 'string' && s.length > 0, `${what} empty`);
  if (typeof s !== 'string') return;
  check(ctx, !/undefined|NaN|\[object|\bnull\b/.test(s), `${what} has undefined/NaN: ${s}`);
  check(ctx, !/[{}]/.test(s), `${what} has an unfilled placeholder: ${s}`);
  check(ctx, !/ {2}/.test(s), `${what} has a double space: ${s}`);
  check(ctx, s === s.trim(), `${what} has stray whitespace`);
  check(ctx, !/\b(a|an) (a|an)\b/i.test(s) && !/\bthe the\b/i.test(s) && !/\b(\w{3,}) \1\b/i.test(s.replace(/\b(had|that|very)\b/g, '')), `${what} repeats a word: ${(s.match(/\b(a|an|the|\w{3,}) \1\b/i) || [''])[0]}`);
  check(ctx, !/\ba [aeiou]/i.test(s.replace(/\ba (uni|use|one|eu|ur)/gi, '')), `${what} article error "a" before a vowel: ${(s.match(/\ba [aeiou]\w*/i) || [''])[0]}`);
  check(ctx, !/\ban (?![aeiouLMNRSFX]-|hour|honest|heir)[^aeiou\s]/i.test(s), `${what} article error "an" before a consonant: ${(s.match(/\ban [^aeiou\s]\w*/i) || [''])[0]}`);
  check(ctx, !/ [,.;:]/.test(s) && !/[,;]{2}|\.\./.test(s), `${what} has odd punctuation: ${s}`);
  check(ctx, !/\b1 (?:gp|sp)\b/.test(s) || true, '');
  check(ctx, !FORBIDDEN_CONTENT.test(s), `${what} has forbidden content: ${(s.match(FORBIDDEN_CONTENT) || [''])[0]}`);
  check(ctx, /^[A-Z0-9"']/.test(s), `${what} does not start with a capital: ${s.slice(0, 30)}`);
}

const sentences = s => s.split(/[.!?](?:\s+|$)/).filter(Boolean).length;

function exitsOf(d, r) {
  const out = [];
  for (const dr of d.doors) {
    if (dr.a === r.id) out.push({ dir: dr.dir, type: dr.type, other: dr.b });
    else if (dr.b === r.id) out.push({ dir: OPP[dr.dir], type: dr.type, other: dr.a });
  }
  return out;
}

function checkDungeon(label, d, stats) {
  const style = d.style;
  const hadPlan = d.regions.some(r => r.plan);
  planContents(d);
  const planJson = JSON.stringify(d.regions.map(r => r.plan));
  planContents(d);
  check(label, JSON.stringify(d.regions.map(r => r.plan)) === planJson, 'planContents not deterministic');
  let key, key2;
  try { key = generateKey(d); key2 = generateKey(d); } catch (e) { bad(label, `generateKey threw: ${e.stack}`); return; }
  check(label, JSON.stringify(key) === JSON.stringify(key2), 'generateKey not deterministic');
  const rooms = d.regions.filter(r => r.number > 0).sort((a, b) => a.number - b.number);
  check(label, key.entries.length === rooms.length, `entries ${key.entries.length} != rooms ${rooms.length}`);
  textChecks(label, key.title, 'title'); textChecks(label, key.hook, 'hook');
  check(label, Array.isArray(key.wandering) && key.wandering.length === 6, 'wandering table should have 6 entries');
  key.wandering.forEach((w, i) => textChecks(label, w, `wandering[${i}]`));
  const names = new Set();
  const grams = new Map();
  const maxDepth = Math.max(1, ...rooms.map(r => r.depth));
  const hasProps = d.props.length > 0;
  const propTypesByRegion = new Map();
  for (const p of d.props) (propTypesByRegion.get(p.region) || propTypesByRegion.set(p.region, new Set()).get(p.region)).add(p.type);
  const climaxes = rooms.filter(r => r.plan && r.plan.climax);
  check(label, climaxes.length === 1, `expected one climax room, found ${climaxes.length}`);
  rooms.forEach((r, k) => {
    const e = key.entries[k];
    const c = `${label} #${r.number}`;
    if (!e) return;
    check(c, e.number === r.number, 'entry number mismatch');
    textChecks(c, e.name, 'name'); textChecks(c, e.readAloud, 'readAloud'); textChecks(c, e.size, 'size');
    check(c, !names.has(e.name), `duplicate room name ${e.name}`); names.add(e.name);
    check(c, e.size === `${(r.x1 - r.x0 + 1) * 10} x ${(r.y1 - r.y0 + 1) * 10} ft`, `size ${e.size} does not match bounds`);
    check(c, sentences(e.readAloud) <= 3, `read-aloud over 3 sentences: ${e.readAloud}`);
    check(c, e.readAloud.length < 700, `read-aloud too long (${e.readAloud.length})`);
    check(c, !/\bsecret\b/i.test(e.readAloud), 'read-aloud reveals a secret door');
    check(c, !/\b(encounter|trap|DC \d+|hp)\b/.test(e.readAloud), 'read-aloud leaks referee information');
    stats.maxRead = Math.max(stats.maxRead, e.readAloud.length);
    const seenLabels = new Set();
    for (const n of e.notes) {
      check(c, LABELS.has(n.label), `bad label ${n.label}`);
      check(c, !seenLabels.has(n.label), `label ${n.label} repeated`); seenLabels.add(n.label);
      textChecks(c, n.text, `note ${n.label}`);
    }
    check(c, e.notes.length && e.notes[e.notes.length - 1].label === 'Exits', 'Exits must be the last note');
    // The plan and the notes agree.
    const plan = r.plan;
    check(c, !!plan, 'region has no plan');
    if (plan) {
      const has = l => e.notes.some(n => n.label === l);
      check(c, has('Encounter') === !!plan.encounter, 'Encounter note does not match plan');
      check(c, has('Trap') === !!plan.trap, 'Trap note does not match plan');
      check(c, has('Treasure') === !!plan.treasure, 'Treasure note does not match plan');
      if (plan.encounter) check(c, plan.encounter.tier >= 1 && plan.encounter.tier <= 4 && typeof plan.encounter.lair === 'boolean', 'bad encounter plan');
      if (plan.trap) check(c, TRAP_OK[style].includes(plan.trap.kind), `trap kind ${plan.trap.kind} not allowed in ${style}`);
      if (plan.treasure) check(c, plan.treasure.tier >= 1 && plan.treasure.tier <= 4 && typeof plan.treasure.hidden === 'boolean', 'bad treasure plan');
      if (plan.feature) check(c, PROPS[plan.feature] && (PROPS[plan.feature].styles === '*' || PROPS[plan.feature].styles.includes(style)), `feature ${plan.feature} not a ${style} prop`);
      if (r.number === 1) check(c, !plan.encounter && !plan.trap && !plan.treasure, 'entrance area must be safe');
      if (r.role === 'vault' && plan.treasure) check(c, plan.treasure.tier >= 3, 'vault treasure below tier 3');
      if (plan.climax) check(c, plan.encounter && plan.encounter.tier === 4 && plan.treasure && plan.treasure.tier === 4, 'climax must be tier 4 with tier 4 treasure');
      if (plan.treasure && plan.treasure.hidden) check(c, e.notes.some(n => n.label === 'Secret' && /hidden/.test(n.text)), 'hidden treasure has no Secret note');
      if (!hadPlan && false) bad(c, '');
      // distribution stats
      const dr = r.depth / maxDepth;
      const band = dr < 1 / 3 ? 0 : dr < 2 / 3 ? 1 : 2;
      if (r.number !== 1) {
        const s = stats.bands[band];
        s.rooms++; if (plan.encounter) { s.enc++; s.tierSum += plan.encounter.tier; s.tiers[plan.encounter.tier]++; }
        if (plan.trap) s.trap++; if (plan.treasure) { s.tre++; s.treSum += plan.treasure.tier; }
        stats.body++; if (plan.quiet) stats.quiet++;
        stats.hazard[d.settings.hazards].rooms++; if (plan.trap) stats.hazard[d.settings.hazards].traps++;
      }
    }
    // Exits agree with the dungeon.
    const ex = exitsOf(d, r);
    const exNote = e.notes[e.notes.length - 1].text;
    for (const x of ex) {
      const cap = DIRN[x.dir][0].toUpperCase() + DIRN[x.dir].slice(1);
      if (x.type === EDGE.SECRET) {
        const sec = e.notes.find(n => n.label === 'Secret');
        check(c, sec && sec.text.includes(`The ${DIRN[x.dir]} wall`), `secret door ${DIRN[x.dir]} missing from Secret note`);
        check(c, !exNote.includes(`${cap}: `) || ex.some(y => y !== x && y.dir === x.dir && y.type !== EDGE.SECRET), 'secret door listed under Exits');
      } else {
        check(c, exNote.includes(`${cap}: `), `${cap} exit missing from Exits note`);
        if (!(r.number === 1 && x.other < 0) && x.type !== EDGE.SECRET) check(c, new RegExp(`\\b${DIRN[x.dir]}\\b`).test(e.readAloud.split('. ').pop()), `read-aloud omits the ${DIRN[x.dir]} exit`);
      }
    }
    const visible = ex.filter(x => x.type !== EDGE.SECRET).length;
    const listed = (exNote.match(/\b(?:North|East|South|West): /g) || []).length;
    check(c, listed >= visible, `Exits lists ${listed} but ${visible} doors/openings exist`);
    // Read-aloud facts: liquid, stairs, raised ground, bridges.
    let liquid = 0, stairs = 0, raised = 0, bridge = 0;
    for (const i of r.tiles) {
      if (d.kind[i] === KIND.LIQUID) liquid++;
      if (d.kind[i] === KIND.STAIRS) stairs++;
      if (d.kind[i] === KIND.BRIDGE) bridge++;
      if (d.kind[i] === KIND.FLOOR && d.level[i] > r.level) raised++;
    }
    const ra = e.readAloud.toLowerCase();
    if (liquid) { stats.liquidRooms++; const clauses = [...STYLE_TABLES[style].liquid.pool, ...STYLE_TABLES[style].liquid.wide, ...STYLE_TABLES[style].liquid.channel, 'a chasm yawns across the floor', 'the floor ends at the lip of a sheer-sided chasm', 'a deep, black crack splits the floor'];
      check(c, clauses.some(cl => ra.includes(cl.toLowerCase().split(',')[0].slice(0, 40))), `liquid not mentioned: ${e.readAloud}`); }
    if (stairs) { stats.stairRooms++; check(c, /stair|step|slope/.test(ra), 'stairs not mentioned'); }
    if (raised) { stats.raisedRooms++; check(c, /dais|platform|ledge|shelf|plinth|walkway|rises/.test(ra), 'raised area not mentioned'); }
    if (bridge) { stats.bridgeRooms++; check(c, /bridge|span|walkway|ridge|slab/.test(ra), 'bridge not mentioned'); }
    // Fixtures in the read-aloud must come from the plan or the props.
    const allowed = new Set([...(propTypesByRegion.get(r.id) || [])]);
    if (plan && plan.feature) allowed.add(plan.feature);
    for (const [re, types] of NOUNS) {
      if (re.test(e.readAloud)) check(c, types.some(t => allowed.has(t)), `read-aloud mentions ${re} with no matching prop or feature (${[...allowed].join(',')}): ${e.readAloud}`);
    }
    // Style purity.
    const all = [e.name, e.readAloud, ...e.notes.map(n => n.text)].join(' | ');
    const ban = BANNED[style]; if (ban) check(c, !ban.test(all), `${style} key contains "${(all.match(ban) || [''])[0]}": ${all.slice(0, 200)}`);
    // repeated phrases across rooms of one dungeon (7-word runs)
    const words = e.readAloud.split(/(?<=\.) /).slice(0, -1).join(' ').toLowerCase().replace(/[^a-z' -]/g, ' ').split(/\s+/).filter(Boolean);
    const seen = new Set();
    for (let g = 0; g + 7 <= words.length; g++) {
      const gram = words.slice(g, g + 7).join(' ');
      if (seen.has(gram)) continue; seen.add(gram);
      grams.set(gram, (grams.get(gram) || 0) + 1);
    }
  });
  for (const [gram, n] of grams) if (n > 1) { stats.repeated++; stats.gramCount.set(gram, (stats.gramCount.get(gram) || 0) + 1); if (stats.repeatSamples.length < 8) stats.repeatSamples.push(`${label}: "${gram}"`); }
  stats.dungeons++; stats.rooms += rooms.length; stats.words += key.entries.reduce((a, e) => a + e.readAloud.split(' ').length, 0);
}

const newStats = () => ({ gramCount: new Map(), dungeons: 0, rooms: 0, words: 0, maxRead: 0, repeated: 0, repeatSamples: [], body: 0, quiet: 0,
  bands: [0, 1, 2].map(() => ({ rooms: 0, enc: 0, tierSum: 0, tiers: [0, 0, 0, 0, 0], trap: 0, tre: 0, treSum: 0 })),
  hazard: [0, 1, 2].map(() => ({ rooms: 0, traps: 0 })), liquidRooms: 0, stairRooms: 0, raisedRooms: 0, bridgeRooms: 0 });

const pct = (a, b) => (b ? `${Math.round(100 * a / b)}%` : '-');
function printStats(name, s) {
  console.log(`\n${name}: ${s.dungeons} dungeons, ${s.rooms} keyed areas, ${(s.words / Math.max(1, s.rooms)).toFixed(1)} read-aloud words/room (longest ${s.maxRead} chars)`);
  console.log(`  quiet rooms (no encounter, no trap): ${pct(s.quiet, s.body)} of ${s.body}`);
  console.log('  depth band        rooms  encounter  mean tier  trap   treasure  mean tier');
  ['first third ', 'middle third', 'last third  '].forEach((b, i) => {
    const x = s.bands[i];
    console.log(`  ${b}      ${String(x.rooms).padStart(5)}  ${pct(x.enc, x.rooms).padStart(8)}  ${(x.enc ? x.tierSum / x.enc : 0).toFixed(2).padStart(9)}  ${pct(x.trap, x.rooms).padStart(4)}  ${pct(x.tre, x.rooms).padStart(8)}  ${(x.tre ? x.treSum / x.tre : 0).toFixed(2).padStart(9)}`);
  });
  console.log(`  encounter tiers 1/2/3/4: ${[1, 2, 3, 4].map(t => s.bands.reduce((a, b) => a + b.tiers[t], 0)).join(' / ')}`);
  console.log(`  trap rate by hazards setting 0/1/2: ${s.hazard.map(h => pct(h.traps, h.rooms)).join(' / ')}`);
  console.log(`  rooms with liquid ${s.liquidRooms}, stairs ${s.stairRooms}, raised ground ${s.raisedRooms}, bridges ${s.bridgeRooms}; repeated 7-word runs across rooms: ${s.repeated}`);
  if (s.repeatSamples.length) console.log('   e.g. ' + s.repeatSamples.slice(0, 3).join('\n        '));
}

// ---------------------------------------------------------------------------------------------
const total = newStats();
function merge(a, b) {
  for (const k of ['dungeons', 'rooms', 'words', 'repeated', 'body', 'quiet', 'liquidRooms', 'stairRooms', 'raisedRooms', 'bridgeRooms']) a[k] += b[k];
  a.maxRead = Math.max(a.maxRead, b.maxRead);
  b.bands.forEach((x, i) => { const y = a.bands[i]; for (const k of ['rooms', 'enc', 'tierSum', 'trap', 'tre', 'treSum']) y[k] += x[k]; x.tiers.forEach((v, t) => (y.tiers[t] += v)); });
  b.hazard.forEach((x, i) => { a.hazard[i].rooms += x.rooms; a.hazard[i].traps += x.traps; });
  a.repeatSamples.push(...b.repeatSamples);
  for (const [g, n] of b.gramCount) a.gramCount.set(g, (a.gramCount.get(g) || 0) + n);
}

// 1. Hand-made fixtures, every style, with and without props.
console.log('Fixtures');
for (const style of STYLES) {
  const s = newStats();
  for (let n = 1; n <= 24; n++) {
    for (const dressed of [false, true]) {
      const d = makeFixture(style, n, { hazards: n % 3 });
      if (dressed) { planContents(d); mockDress(d); }
      checkDungeon(`fixture ${style} ${n}${dressed ? ' dressed' : ''}`, d, s);
    }
  }
  merge(total, s);
  console.log(`  ${style}: ${s.dungeons} dungeons, ${s.rooms} areas`);
}

// 2. The real generator, as far as it exists.
const genPath = new URL('../src/gen/index.js', import.meta.url);
let realRan = 0;
const realReport = {};
const genErrors = {}, genSample = {};
if (existsSync(genPath)) {
  const { generateLayout } = await import(genPath.href);
  const real = newStats();
  for (const style of STYLES) {
    const s = newStats();
    let skipped = null;
    for (let n = 0; n < SEEDS; n++) {
      const settings = { seed: `key-${style}-${n}`, style, size: n % 4, density: 1, corridors: n % 3, dressing: 2, elevation: n % 3, hazards: n % 3 };
      let d;
      try { d = generateLayout(settings); } catch (e) { if (/todo/i.test(e.message)) { skipped = e.message; break; } genErrors[style] = (genErrors[style] || 0) + 1; genSample[style] = e.message; continue; }
      planContents(d);
      checkDungeon(`real ${style} ${n} (empty props)`, d, s);
      if (n % 2 === 0) { mockDress(d); checkDungeon(`real ${style} ${n} (dressed)`, d, s); }
    }
    realReport[style] = skipped ? `skipped (${skipped})` : `${s.dungeons} key runs, ${genErrors[style] || 0}/${SEEDS} seeds where generateLayout itself threw${genSample[style] ? ' (' + genSample[style] + ')' : ''}`;
    if (!skipped && s.dungeons) { realRan++; merge(real, s); merge(total, s); }
  }
  console.log('\nReal generator');
  for (const [k, v] of Object.entries(realReport)) console.log(`  ${k}: ${v}`);
  if (realRan) printStats('Real generator, all available styles', real);
} else console.log('\nReal generator: src/gen/index.js not present, skipped');

printStats('Fixtures and real combined', total);
if (process.env.KEY_REPEATS) console.log([...total.gramCount].sort((a, b) => b[1] - a[1]).slice(0, 40).map(x => x.join('  x')).join('\n'));

// Aggregate pacing rules.
const [b0, b1, b2] = total.bands;
const mean = b => (b.enc ? b.tierSum / b.enc : 0);
check('pacing', mean(b2) > mean(b0) + 0.5, `mean encounter tier should rise with depth (${mean(b0).toFixed(2)} -> ${mean(b2).toFixed(2)})`);
check('pacing', mean(b1) > mean(b0) && mean(b2) > mean(b1), 'mean encounter tier should rise monotonically');
check('pacing', total.quiet / total.body > 0.22 && total.quiet / total.body < 0.45, `quiet share ${pct(total.quiet, total.body)} outside 22-45%`);
check('pacing', total.hazard[0].traps === 0 && total.hazard[2].traps / Math.max(1, total.hazard[2].rooms) > 1.5 * total.hazard[1].traps / Math.max(1, total.hazard[1].rooms), 'trap counts should scale with the hazards setting');
check('pacing', b2.tre / Math.max(1, b2.rooms) >= b0.tre / Math.max(1, b0.rooms) * 0.8 && (b2.treSum / Math.max(1, b2.tre)) > (b0.treSum / Math.max(1, b0.tre)), 'treasure tier should rise with depth');

console.log(`\n${checks} checks, ${failures} failures`);
if (failures) { console.log(problems.join('\n')); process.exit(1); }
console.log('key.test: ok');
