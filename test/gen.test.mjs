// Layout generator test: validity, speed, determinism and settings effects over many seeds.
// node test/gen.test.mjs [--n=1000] [--det=200] [--styles=dungeon,tomb] [--quiet]
import { generateLayout } from '../src/gen/index.js';
import { validate } from '../src/gen/validate.js';
import { hashDungeon, isWalkable, canStep, neighbour } from '../src/shared/dungeon.js';
import { STYLES, KIND, EDGE } from '../src/shared/constants.js';

const args = Object.fromEntries(process.argv.slice(2).map(a => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const N_PER_STYLE = +(args.n || 1296);   // 4 full cycles of the 324 setting combinations
const N_DET = +(args.det || 200);
const styles = args.styles ? String(args.styles).split(',') : STYLES;
const SIZE_NAMES = ['S', 'M', 'L', 'XL'];
const WORDS = ['amber', 'crypt', 'ash', 'bone', 'cold', 'dusk', 'ember', 'frost', 'gloom', 'iron', 'moss', 'rune', 'salt', 'thorn', 'vault', 'wyrm'];

// Every combination family of size, density, corridors, elevation and hazards (4*3*3*3*3 = 324),
// cycled evenly; dressing does not affect the layout but is varied anyway.
const combos = [];
for (let size = 0; size < 4; size++) for (let density = 0; density < 3; density++) for (let corridors = 0; corridors < 3; corridors++)
  for (let elevation = 0; elevation < 3; elevation++) for (let hazards = 0; hazards < 3; hazards++)
    combos.push({ size, density, corridors, elevation, hazards });

function settingsFor(style, k) {
  const c = combos[k % combos.length];
  const seed = `${WORDS[k % 16]}-${WORDS[(k * 7 + 3) % 16]}-${1000 + ((k * 7919) % 9000)}`;
  return { seed, style, ...c, dressing: k % 4 };
}
const code = (s) => `tc1-${s.style}-${s.size}${s.density}${s.corridors}${s.dressing}${s.elevation}${s.hazards}-${s.seed}`;

/** Longest straight run of wall along one side (in tiles), for the 'no long straight walls' goal. */
function longestWall(d) {
  let best = 0;
  for (let dir = 0; dir < 4; dir++) {
    const along = (dir + 1) & 3;
    for (let i = 0; i < d.w * d.h; i++) {
      const isW = (k) => k >= 0 && d.kind[k] !== KIND.VOID && d.edges[k * 4 + dir] === EDGE.WALL && (neighbour(d, k, dir) < 0 || d.kind[neighbour(d, k, dir)] === KIND.VOID);
      if (!isW(i) || isW(neighbour(d, i, (along + 2) & 3))) continue;
      let len = 0;
      for (let k = i; isW(k); k = neighbour(d, k, along)) len++;
      if (len > best) best = len;
    }
  }
  return best;
}

function measure(d) {
  const n = d.w * d.h;
  let nonVoid = 0, stairs = 0, liquid = 0, bridge = 0, raised = 0, deadEnds = 0, corrTiles = 0, walk = 0, steps = 0;
  for (let i = 0; i < n; i++) {
    const k = d.kind[i];
    if (k !== KIND.VOID) nonVoid++;
    if (k === KIND.STAIRS) stairs++;
    if (k === KIND.LIQUID) liquid++;
    if (k === KIND.BRIDGE) bridge++;
    if (isWalkable(d, i)) {
      walk++;
      if (d.level[i] > 0) raised++;
      let deg = 0;
      for (let dir = 0; dir < 4; dir++) if (canStep(d, i, dir)) deg++;
      steps += deg;
      const r = d.regions[d.region[i]];
      if (r.type === 'corridor') { corrTiles++; if (deg === 1) deadEnds++; }
    }
  }
  const doorTypes = { door: 0, secret: 0, arch: 0, gate: 0 };
  for (const dr of d.doors) {
    if (dr.type === EDGE.DOOR) doorTypes.door++; else if (dr.type === EDGE.SECRET) doorTypes.secret++;
    else if (dr.type === EDGE.ARCH) doorTypes.arch++; else if (dr.type === EDGE.GATE) doorTypes.gate++;
  }
  // Alternative routes: independent cycles of the region graph, counting every door as an edge
  // and every pair of regions that meet in open floor (caverns) as one edge.
  const openPairs = new Set();
  for (let i = 0; i < n; i++) {
    if (!isWalkable(d, i)) continue;
    for (const dir of [1, 2]) {
      const j = neighbour(d, i, dir);
      if (j < 0 || d.region[j] === d.region[i] || d.edges[i * 4 + dir] !== EDGE.OPEN || !canStep(d, i, dir)) continue;
      const a = Math.min(d.region[i], d.region[j]), b = Math.max(d.region[i], d.region[j]);
      openPairs.add(a * 65536 + b);
    }
  }
  const loops = (d.doors.length - 1) + openPairs.size - d.regions.length + 1;
  // Dead ends: corridor tips (one way out, and the tile behind is a passage, not a room bulge).
  let tips = 0;
  for (let i = 0; i < n; i++) {
    if (!isWalkable(d, i) || d.regions[d.region[i]].type !== 'corridor') continue;
    const outs = [];
    for (let dir = 0; dir < 4; dir++) if (canStep(d, i, dir)) outs.push(neighbour(d, i, dir));
    if (outs.length !== 1) continue;
    let deg2 = 0;
    for (let dir = 0; dir < 4; dir++) if (canStep(d, outs[0], dir)) deg2++;
    if (deg2 <= 2) tips++;
  }
  deadEnds = tips;
  return {
    coverage: nonVoid / n, stairs, liquid, bridge, raised, deadEnds, corrTiles, loops,
    keyed: d.regions.filter(r => r.number > 0).length,
    wallRun: d.method === 'cavern' ? longestWall(d) : 0,
    secret: d.regions.some(r => r.secret) ? 1 : 0,
    doorTypes,
  };
}

const failures = [];
let total = 0;
const t0 = performance.now();
const table = [];
const effects = {};

for (const style of styles) {
  const agg = SIZE_NAMES.map(() => ({ n: 0, time: 0, maxTime: 0, keyed: 0, coverage: 0, door: 0, secret: 0, arch: 0, gate: 0, stairs: 0, liquid: 0, bridge: 0, withSecret: 0, attempts: 0, wallRun: 0 }));
  const eff = { density: [[], [], []], corridors: [[], [], []], corridorsDE: [[], [], []], corridorsLoops: [[], [], []], elevation: [[], [], []], hazards: [[], [], []] };
  for (let k = 0; k < N_PER_STYLE; k++) {
    const s = settingsFor(style, k);
    total++;
    let d;
    const ts = performance.now();
    try { d = generateLayout(s); } catch (e) { failures.push(`${code(s)}  threw: ${e && e.message}`); continue; }
    const dt = performance.now() - ts;
    const v = validate(d);
    if (!v.ok) failures.push(`${code(s)}  invalid: ${v.errors.slice(0, 3).join('; ')}`);
    if (dt > 500) failures.push(`${code(s)}  slow: ${dt.toFixed(0)} ms`);
    const m = measure(d);
    if (m.wallRun > 4) failures.push(`${code(s)}  straight cave wall of ${m.wallRun} tiles`);
    const a = agg[s.size];
    a.wallRun = Math.max(a.wallRun, m.wallRun);
    a.n++; a.time += dt; a.maxTime = Math.max(a.maxTime, dt); a.keyed += m.keyed; a.coverage += m.coverage;
    a.door += m.doorTypes.door; a.secret += m.doorTypes.secret; a.arch += m.doorTypes.arch; a.gate += m.doorTypes.gate;
    a.stairs += m.stairs; a.liquid += m.liquid; a.bridge += m.bridge; a.withSecret += m.secret; a.attempts += d.attempts || 1;
    eff.density[s.density].push(m.coverage);
    eff.corridorsDE[s.corridors].push(m.deadEnds);
    eff.corridorsLoops[s.corridors].push(m.loops);
    eff.elevation[s.elevation].push(m.raised + m.stairs);
    eff.hazards[s.hazards].push(m.liquid + m.bridge);
  }
  for (let z = 0; z < 4; z++) {
    const a = agg[z];
    if (!a.n) continue;
    table.push({ style, size: SIZE_NAMES[z], n: a.n, 'ms mean': +(a.time / a.n).toFixed(1), 'ms max': +a.maxTime.toFixed(0),
      keyed: +(a.keyed / a.n).toFixed(1), 'cover %': +(100 * a.coverage / a.n).toFixed(1),
      door: +(a.door / a.n).toFixed(1), arch: +(a.arch / a.n).toFixed(1), gate: +(a.gate / a.n).toFixed(1), secret: +(a.secret / a.n).toFixed(2),
      stairs: +(a.stairs / a.n).toFixed(1), liquid: +(a.liquid / a.n).toFixed(1), bridge: +(a.bridge / a.n).toFixed(1),
      'secret %': +(100 * a.withSecret / a.n).toFixed(0), tries: +(a.attempts / a.n).toFixed(2),
      ...(a.wallRun ? { 'cave wall max': a.wallRun } : {}) });
  }
  effects[style] = eff;
}
const genTime = performance.now() - t0;

// Determinism: regenerate and compare hashes.
let detFail = 0, detN = 0;
for (const style of styles) {
  for (let k = 0; k < N_DET; k++) {
    const s = settingsFor(style, k * 5 + 1);
    let h1, h2;
    try { h1 = hashDungeon(generateLayout(s)); h2 = hashDungeon(generateLayout({ ...s })); } catch (e) { continue; }
    detN++;
    if (h1 !== h2) { detFail++; failures.push(`${code(s)}  nondeterministic: ${h1} != ${h2}`); }
  }
  // Dressing must not change the layout.
  const s = settingsFor(style, 7);
  const a = generateLayout({ ...s, dressing: 0 }), b = generateLayout({ ...s, dressing: 3 });
  for (const key of ['kind', 'level', 'edges']) if (a[key].join() !== b[key].join()) failures.push(`${style}: dressing changed the layout`);
}

// Checker self-test: corrupt valid dungeons in known ways and make sure validate() notices.
function clone(d) {
  return { ...d, kind: d.kind.slice(), level: d.level.slice(), region: d.region.slice(), aux: d.aux.slice(), edges: d.edges.slice(),
    regions: d.regions.map(r => ({ ...r, tiles: r.tiles.slice(), links: r.links.slice() })), doors: d.doors.map(x => ({ ...x })) };
}
const mutations = {
  'asymmetric edge': (d) => { for (let i = 0; i < d.w * d.h; i++) if (d.kind[i] && d.edges[i * 4 + 1] === EDGE.OPEN && neighbour(d, i, 1) >= 0 && d.kind[neighbour(d, i, 1)]) { d.edges[i * 4 + 1] = EDGE.WALL; return true; } },
  'door into a wall': (d) => { const dr = d.doors.find(x => x.b >= 0); if (!dr) return; const i = dr.ty * d.w + dr.tx; d.edges[i * 4 + dr.dir] = EDGE.WALL; d.edges[neighbour(d, i, dr.dir) * 4 + (dr.dir + 2) % 4] = EDGE.WALL; return true; },
  'number gap': (d) => { const r = d.regions.find(x => x.number > 1); if (!r) return; r.number = 99; return true; },
  'stairs turned': (d) => { for (let i = 0; i < d.w * d.h; i++) if (d.kind[i] === KIND.STAIRS) { d.aux[i] = (d.aux[i] + 1) % 4; return true; } },
  'liquid on a door': (d) => { const dr = d.doors.find(x => x.b >= 0); if (!dr) return; const i = dr.ty * d.w + dr.tx; d.kind[i] = KIND.LIQUID; return true; },
  'unreachable room': (d) => { const dr = d.doors.find(x => x.b >= 0 && d.regions[x.a].number > 1 && d.doors.filter(y => y.a === x.a || y.b === x.a).length === 1); if (!dr) return;
    const i = dr.ty * d.w + dr.tx; d.edges[i * 4 + dr.dir] = EDGE.WALL; d.edges[neighbour(d, i, dr.dir) * 4 + (dr.dir + 2) % 4] = EDGE.WALL; d.doors.splice(d.doors.indexOf(dr), 1); return true; },
  'open shell': (d) => { for (let i = 0; i < d.w; i++) if (d.kind[i] && i !== d.entrance.ty * d.w + d.entrance.tx) { d.edges[i * 4] = EDGE.OPEN; return true; } },
};
let selfChecks = 0;
for (const style of styles) for (let k = 0; k < 6; k++) {
  const base = generateLayout(settingsFor(style, k * 13 + 2));
  for (const [name, fn] of Object.entries(mutations)) {
    const d = clone(base);
    if (!fn(d)) continue;
    selfChecks++;
    if (validate(d).ok) failures.push(`checker missed "${name}" on ${code(settingsFor(style, k * 13 + 2))}`);
  }
}
console.log(`Checker self-test: ${selfChecks} corrupted dungeons, all must be rejected.`);

const mean = (arr) => arr.length ? arr.reduce((p, q) => p + q, 0) / arr.length : 0;
console.log(`\nGenerated ${total} dungeons in ${(genTime / 1000).toFixed(1)} s; determinism ${detN - detFail}/${detN} identical.\n`);
console.table(table);

console.log('\nSettings effects (means per setting value 0 / 1 / 2):');
const effRows = [];
const monotonicFail = [];
for (const style of styles) {
  const e = effects[style];
  const row = (name, arr, digits = 1) => {
    const ms = arr.map(mean);
    if (!(ms[0] < ms[1] && ms[1] < ms[2])) monotonicFail.push(`${style} ${name}: ${ms.map(x => x.toFixed(2)).join(' / ')}`);
    return ms.map(x => x.toFixed(digits)).join(' / ');
  };
  effRows.push({ style, 'density: cover %': row('density coverage', e.density.map(a => a.map(x => x * 100))),
    'corridors: dead ends': row('corridors dead ends', e.corridorsDE), 'corridors: loops': row('corridors loops', e.corridorsLoops),
    'elevation: raised+stairs': row('elevation tiles', e.elevation), 'hazards: liquid+bridge': row('hazards tiles', e.hazards) });
}
console.table(effRows);
for (const m of monotonicFail) failures.push(`not monotonic: ${m}`);

// Speed targets.
for (const r of table) {
  if (r.size === 'M' && r['ms mean'] > 30) failures.push(`${r.style} M mean ${r['ms mean']} ms > 30 ms target`);
  if (r.size === 'XL' && r['ms mean'] > 150) failures.push(`${r.style} XL mean ${r['ms mean']} ms > 150 ms target`);
}

if (failures.length) {
  console.error(`\nFAIL: ${failures.length} problem(s). First 10:`);
  for (const f of failures.slice(0, 10)) console.error('  ' + f);
  process.exit(1);
}
console.log('\nPASS');
