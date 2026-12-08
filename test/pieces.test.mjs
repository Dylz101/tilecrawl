// node test/pieces.test.mjs [seedsPerStyle]
import { generateLayout } from '../src/gen/index.js';
import { emitParts, buildList, isMini } from '../src/pieces.js';
import { buildDungeon } from '../src/pipeline.js';
import { STYLES, KIND, EDGE, OPP, DX, DY, WALL_T, TILE } from '../src/shared/constants.js';

const SEEDS = +(process.argv[2] || 200);
let fails = 0, checks = 0;
const fail = (m) => { if (fails < 30) console.log('FAIL', m); fails++; };
const BASE = new Set(['floor', 'stairs', 'basin']);
const t0 = Date.now();
let partTotal = 0;
for (const style of STYLES) {
  for (let s = 0; s < SEEDS; s++) {
    const settings = { seed: `pc-${s}`, style, size: s % 4, density: s % 3, corridors: (s >> 2) % 3, elevation: (s >> 1) % 3, hazards: (s >> 3) % 3, dressing: 1 };
    const d = generateLayout(settings);
    const parts = emitParts(d);
    partTotal += parts.length;
    const tag = `${style}/${settings.seed}`;
    const n = d.w * d.h;
    // floors: exactly one base piece per non-void tile, none on void
    const base = new Int32Array(n);
    for (const p of parts) if (BASE.has(p.kind)) base[p.tile]++;
    for (let i = 0; i < n; i++) { checks++; const want = d.kind[i] ? 1 : 0; if (base[i] !== want) fail(`${tag} tile ${i} has ${base[i]} base pieces (kind ${d.kind[i]})`); }
    // bridges and risers
    for (let i = 0; i < n; i++) {
      const br = parts.filter(p => p.kind === 'bridge' && p.tile === i).length;
      if (br !== (d.kind[i] === KIND.BRIDGE ? 1 : 0)) fail(`${tag} bridge count ${br} at ${i}`);
    }
    for (const p of parts) if (p.kind === 'riser' && p.count !== d.level[p.tile]) fail(`${tag} riser count`);
    // walls: once per WALL side; doors: once per door edge, covering both sides
    const wallSeen = new Map(), doorCover = new Map();
    for (const p of parts) {
      if (p.kind === 'wall') { const k = p.tile * 4 + p.dir; wallSeen.set(k, (wallSeen.get(k) || 0) + 1); }
      if (p.kind === 'door') {
        const k1 = p.tile * 4 + p.dir; doorCover.set(k1, (doorCover.get(k1) || 0) + 1);
        if (p.other >= 0) { const k2 = p.other * 4 + OPP[p.dir]; doorCover.set(k2, (doorCover.get(k2) || 0) + 1); }
        if (d.edges[k1] !== p.type) fail(`${tag} door type mismatch`);
      }
    }
    for (let i = 0; i < n; i++) {
      if (!d.kind[i]) continue;
      for (let dir = 0; dir < 4; dir++) {
        const e = d.edges[i * 4 + dir], k = i * 4 + dir;
        checks++;
        if (e === EDGE.WALL) { if (wallSeen.get(k) !== 1) fail(`${tag} wall ${i}/${dir} drawn ${wallSeen.get(k) || 0}x`); if (doorCover.has(k)) fail(`${tag} wall has door`); }
        else if (e >= EDGE.DOOR) { if (doorCover.get(k) !== 1) fail(`${tag} door ${i}/${dir} drawn ${doorCover.get(k) || 0}x`); if (wallSeen.has(k)) fail(`${tag} door has wall`); }
        else if (wallSeen.has(k) || doorCover.has(k)) fail(`${tag} piece on open edge`);
      }
    }
    // every wall end is capped: each wall endpoint vertex has a post or a collinear continuation
    const posts = new Set(parts.filter(p => p.kind === 'post').map(p => p.gy * (d.w + 1) + p.gx));
    for (const p of parts) if (p.kind === 'door') {
      const ends = endpoints(p.tx, p.ty, p.dir);
      for (const [gx, gy] of ends) if (!posts.has(gy * (d.w + 1) + gx)) fail(`${tag} door without jamb post`);
    }
    for (const p of parts) if (p.kind === 'wall') {
      for (const [gx, gy] of endpoints(p.tx, p.ty, p.dir)) {
        if (posts.has(gy * (d.w + 1) + gx)) continue;
        // continuation: a wall on the same side of the next tile along the run, same level and height
        const along = (p.dir === 0 || p.dir === 2) ? [1, 0] : [0, 1];
        const sx = gx * 2 - (p.tx * 2 + 1), sz = gy * 2 - (p.ty * 2 + 1);
        const step = (p.dir === 0 || p.dir === 2) ? Math.sign(sx) : Math.sign(sz);
        const ntx = p.tx + along[0] * step, nty = p.ty + along[1] * step;
        const q = parts.find(o => o.kind === 'wall' && o.tx === ntx && o.ty === nty && o.dir === p.dir);
        if (!q || q.height !== p.height || q.level !== p.level) fail(`${tag} uncapped wall end at ${gx},${gy}`);
      }
    }
    // post footprints: never coplanar with a wall face (walls at tile edge and edge +/- WALL_T)
    for (const p of parts) if (p.kind === 'post') {
      for (const v of [p.x0, p.x1, p.z0, p.z1]) { const m = ((v % 0.5) + 0.5) % 0.5; if (m < 0.003 || m > 0.497) fail(`${tag} post face on wall plane ${v}`); }
      if (p.x1 - p.x0 > 1.061 || p.z1 - p.z0 > 1.061) fail(`${tag} post wider than a doubled wall`);
    }
    // build list
    const bl = buildList(d);
    const nonVoid = d.kind.reduce((a, k) => a + (k ? 1 : 0), 0);
    const tiles = bl.groups.find(g => g.name === 'Tiles').items.reduce((a, it) => a + it.count, 0);
    checks++;
    if (tiles !== nonVoid) fail(`${tag} build list tiles ${tiles} != ${nonVoid}`);
    const sum = bl.groups.reduce((a, g) => a + g.items.reduce((b, it) => b + it.count, 0), 0);
    if (sum !== bl.total) fail(`${tag} build list total`);
    const doorsWant = parts.filter(p => p.kind === 'door').length;
    const doorsGot = (bl.groups.find(g => g.name === 'Doors')?.items || []).reduce((a, it) => a + it.count, 0);
    if (doorsGot !== doorsWant) fail(`${tag} door count ${doorsGot} != ${doorsWant}`);
    // determinism
    if (s % 20 === 0) {
      const again = JSON.stringify(emitParts(generateLayout(settings)));
      checks++;
      if (again !== JSON.stringify(parts)) fail(`${tag} parts not deterministic`);
    }
  }
}
function endpoints(tx, ty, dir) {
  if (dir === 0) return [[tx, ty], [tx + 1, ty]];
  if (dir === 2) return [[tx, ty + 1], [tx + 1, ty + 1]];
  if (dir === 3) return [[tx, ty], [tx, ty + 1]];
  return [[tx + 1, ty], [tx + 1, ty + 1]];
}
// full pipeline with props: props counted in the list, deterministic
for (const style of STYLES) {
  const a = buildDungeon({ seed: 'amber-crypt-4821', style, size: 2 });
  const b = buildDungeon({ seed: 'amber-crypt-4821', style, size: 2 });
  checks++;
  if (JSON.stringify(a.buildList) !== JSON.stringify(b.buildList) || JSON.stringify(a.parts) !== JSON.stringify(b.parts)) fail(`${style} pipeline not deterministic`);
  const nProps = a.dungeon.props.filter(p => !isMini(p.type)).length;
  if (a.buildList.groups.some(g => g.name === 'Miniatures')) fail(`${style} build list still has a Miniatures group`);
  const listed = a.buildList.groups.filter(g => g.name === 'Props').reduce((s, g) => s + g.items.reduce((x, it) => x + it.count, 0), 0);
  if (nProps !== listed) fail(`${style} props listed ${listed} != ${nProps}`);
}
console.log(`pieces: ${SEEDS} seeds x ${STYLES.length} styles, ${partTotal} parts, ${checks} checks, ${fails} failures, ${Date.now() - t0} ms`);
process.exit(fails ? 1 : 0);
