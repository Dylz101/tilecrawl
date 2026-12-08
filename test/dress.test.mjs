// Dressing tests: node test/dress.test.mjs [seedsPerStyle=200]
// Real generateLayout output, every style, all sizes and dressing levels. The geometry checks below are written
// independently of src/dress/space.js (point sampling instead of cell tests) so they catch its mistakes.
import { generateLayout } from '../src/gen/index.js';
import { dress } from '../src/dress/index.js';
import { hashDungeon, canStep, neighbour } from '../src/shared/dungeon.js';
import { STYLES, KIND, EDGE, N, E, S, W, DX, DY, OPP, ELEV } from '../src/shared/constants.js';
import { PROPS } from '../src/props/catalog.js';

const SEEDS = +process.argv[2] || 200;
const FIELDS = ['type', 'x', 'z', 'y', 'rot', 'variant', 'region', 'tile', 'blocks', 'mount'];
const WALL_ROT = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
const TRAPS = ['pressure_plate', 'spikes', 'trapdoor'];

const problems = new Map();
let checks = 0, failures = 0;
function bad(kind, ctx, msg) { failures++; if (!problems.has(kind)) problems.set(kind, { n: 0, ex: [] }); const p = problems.get(kind); p.n++; if (p.ex.length < 3) p.ex.push(`${ctx}: ${msg}`); }
const soft = new Map();   // rate checks: physically impossible in a few closets, so a threshold applies instead of zero failures
function rate(kind, ctx, cond, msg) { if (!soft.has(kind)) soft.set(kind, { n: 0, bad: 0, ex: [] }); const s = soft.get(kind); s.n++; if (!cond) { s.bad++; if (s.ex.length < 3) s.ex.push(`${ctx}: ${typeof msg === 'function' ? msg() : msg}`); } return cond; }
function ok(kind, ctx, cond, msg) { checks++; if (!cond) bad(kind, ctx, typeof msg === 'function' ? msg() : msg); return cond; }

const fpOf = p => {
  const P = PROPS[p.type], c = Math.cos(p.rot), s = Math.sin(p.rot);
  const cx = P.mount === 'wall' ? p.x + (P.d / 2) * Math.sin(p.rot) : p.x, cz = P.mount === 'wall' ? p.z + (P.d / 2) * Math.cos(p.rot) : p.z;
  return { x: cx, z: cz, hw: P.w / 2, hd: P.d / 2, c, s };
};
const local = (fp, px, pz) => { const dx = px - fp.x, dz = pz - fp.z; return [dx * fp.c - dz * fp.s, dx * fp.s + dz * fp.c]; };
const dist2 = (fp, px, pz) => { const [lx, lz] = local(fp, px, pz); return Math.hypot(Math.max(Math.abs(lx) - fp.hw, 0), Math.max(Math.abs(lz) - fp.hd, 0)); };
function overlapDepth(a, b) {
  let min = Infinity;
  for (const [ax, az] of [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]]) {
    const ra = a.hw * Math.abs(ax * a.c - az * a.s) + a.hd * Math.abs(ax * a.s + az * a.c);
    const rb = b.hw * Math.abs(ax * b.c - az * b.s) + b.hd * Math.abs(ax * b.s + az * b.c);
    min = Math.min(min, ra + rb - Math.abs((b.x - a.x) * ax + (b.z - a.z) * az));
  }
  return min;   // > 0 means interpenetrating
}

function edgeMid(tx, ty, dir) { return dir === N ? [tx * 2 + 1, ty * 2] : dir === E ? [tx * 2 + 2, ty * 2 + 1] : dir === S ? [tx * 2 + 1, ty * 2 + 2] : [tx * 2, ty * 2 + 1]; }

function keepPoints(d) {
  const pts = [];
  for (let ty = 0; ty < d.h; ty++) for (let tx = 0; tx < d.w; tx++) {
    const i = ty * d.w + tx;
    for (let dir = 0; dir < 4; dir++) { const e = d.edges[i * 4 + dir]; if (e >= EDGE.DOOR) pts.push(edgeMid(tx, ty, dir)); }
    if (d.kind[i] === KIND.STAIRS) pts.push(edgeMid(tx, ty, d.aux[i]), edgeMid(tx, ty, OPP[d.aux[i]]));
    if (d.kind[i] === KIND.BRIDGE) for (const dir of d.aux[i] === 0 ? [N, S] : [E, W]) pts.push(edgeMid(tx, ty, dir));
  }
  return pts;
}

/** Is world point (x,z) on usable floor of region `rid`? Returns the level or null. */
function floorAt(d, x, z, rid) {
  const tx = Math.floor(x / 2), ty = Math.floor(z / 2);
  if (tx < 0 || ty < 0 || tx >= d.w || ty >= d.h) return null;
  const i = ty * d.w + tx;
  if (d.kind[i] !== KIND.FLOOR || d.region[i] !== rid) return null;
  const u = x - tx * 2, v = z - ty * 2, e = k => d.edges[i * 4 + k] !== EDGE.OPEN, t = 0.5 - 2e-3;
  if ((e(N) && v < t) || (e(S) && v > 2 - t) || (e(W) && u < t) || (e(E) && u > 2 - t)) return null;
  return d.level[i];
}

function checkFloorProp(d, ctx, p) {
  const P = PROPS[p.type], fp = fpOf(p);
  let level = null, good = true, why = '';
  for (let a = -fp.hw; a <= fp.hw + 1e-9 && good; a += Math.max(0.05, fp.hw / 6)) for (let b = -fp.hd; b <= fp.hd + 1e-9; b += Math.max(0.05, fp.hd / 6)) {
    const aa = Math.max(-fp.hw + 1e-3, Math.min(fp.hw - 1e-3, a)), bb = Math.max(-fp.hd + 1e-3, Math.min(fp.hd - 1e-3, b));
    const x = fp.x + aa * fp.c + bb * fp.s, z = fp.z - aa * fp.s + bb * fp.c;
    const lv = floorAt(d, x, z, p.region);
    if (lv === null) { good = false; why = `point ${x.toFixed(2)},${z.toFixed(2)} off floor`; break; }
    if (level === null) level = lv; else if (level !== lv) { good = false; why = 'spans levels'; break; }
  }
  ok('footprint on floor', ctx, good, () => `${p.type} at ${p.x},${p.z} rot ${p.rot}: ${why}`);
  if (good) ok('y is floor surface', ctx, Math.abs(p.y - level * ELEV) < 1e-6, `${p.type} y ${p.y} level ${level}`);
  if (P.mount === 'corner') {
    const gx = p.x / 2, gz = p.z / 2;
    let c = Number.isInteger(gx) && Number.isInteger(gz);
    if (c) {
      const ts = [[gx - 1, gz - 1], [gx, gz - 1], [gx - 1, gz], [gx, gz]];
      let lv = null;
      for (const [tx, ty] of ts) {
        if (tx < 0 || ty < 0 || tx >= d.w || ty >= d.h) { c = false; break; }
        const i = ty * d.w + tx;
        if (d.kind[i] !== KIND.FLOOR || d.region[i] !== p.region) { c = false; break; }
        if (lv === null) lv = d.level[i]; else if (lv !== d.level[i]) c = false;
        for (const dir of [N, E, S, W]) {
          const j = neighbour(d, i, dir), inside = ts.some(([ux, uy]) => uy * d.w + ux === j);
          if (inside && d.edges[i * 4 + dir] !== EDGE.OPEN) c = false;
        }
      }
    }
    ok('corner prop on clean intersection', ctx, c, `${p.type} at ${p.x},${p.z}`);
  }
}

function checkWallProp(d, ctx, p) {
  const P = PROPS[p.type], i = p.tile;
  if (!ok('wall prop edge', ctx, p.dir >= 0 && p.dir < 4 && d.kind[i] === KIND.FLOOR && d.region[i] === p.region && d.edges[i * 4 + p.dir] === EDGE.WALL, `${p.type} tile ${i} dir ${p.dir} edge ${d.edges[i * 4 + p.dir]}`)) return;
  const tx = i % d.w, ty = (i / d.w) | 0;
  const face = p.dir === N ? ty * 2 + 0.5 : p.dir === S ? ty * 2 + 1.5 : p.dir === W ? tx * 2 + 0.5 : tx * 2 + 1.5;
  const onFace = p.dir === N || p.dir === S ? Math.abs(p.z - face) < 2e-3 : Math.abs(p.x - face) < 2e-3;
  const along = p.dir === N || p.dir === S ? p.x - tx * 2 : p.z - ty * 2;
  ok('wall prop on inner face', ctx, onFace && along - P.w / 2 > -1e-3 && along + P.w / 2 < 2 + 1e-3, `${p.type} ${p.x},${p.z} dir ${p.dir}`);
  ok('wall prop faces room', ctx, Math.abs(p.rot - WALL_ROT[p.dir]) < 1e-3, `rot ${p.rot} dir ${p.dir}`);
  const rel = p.y - d.level[i] * ELEV;
  ok('wall prop mount height', ctx, rel >= 0.25 && rel + P.h <= 2.0 + 1e-6, `${p.type} rel y ${rel}`);
  if (p.type === 'torch') ok('torch height', ctx, Math.abs(rel - 1.0) < 0.15, `torch rel ${rel}`);
  const fp = fpOf(p);
  let lv = null, good = true;
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
    const aa = a * (fp.hw - 1e-3), bb = b * (fp.hd - 1e-3);
    const x = fp.x + aa * fp.c + bb * fp.s, z = fp.z - aa * fp.s + bb * fp.c;
    const l = floorAt(d, x, z, p.region);
    if (l === null) good = false;
  }
  ok('wall prop footprint on floor', ctx, good, `${p.type} at ${p.x},${p.z} dir ${p.dir}`);
}

function checkConnectivity(d, ctx, r, props) {
  // 1-inch cells; blocked when the cell centre is inside a blocking footprint.
  const x0 = r.x0 * 2, z0 = r.y0 * 2, cw = (r.x1 - r.x0 + 1) * 2, ch = (r.y1 - r.y0 + 1) * 2;
  const inReg = new Set(r.tiles);
  const cell = (tx, ty, sx, sy) => ((ty - r.y0) * 2 + sy) * cw + (tx - r.x0) * 2 + sx;
  const walk = new Uint8Array(cw * ch);
  for (const i of r.tiles) {
    if (d.kind[i] === KIND.VOID || d.kind[i] === KIND.LIQUID) continue;
    const tx = i % d.w, ty = (i / d.w) | 0;
    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) walk[cell(tx, ty, sx, sy)] = 1;
  }
  const blocked = new Uint8Array(cw * ch);
  for (const p of props) {
    if (!p.blocks) continue;
    const fp = fpOf(p);
    for (let c = 0; c < cw * ch; c++) {
      if (!walk[c]) continue;
      const [lx, lz] = local(fp, x0 + (c % cw) + 0.5, z0 + ((c / cw) | 0) + 0.5);
      if (Math.abs(lx) < fp.hw && Math.abs(lz) < fp.hd) blocked[c] = 1;
    }
  }
  const nbrs = c => {
    const out = [], cx = c % cw, cy = (c / cw) | 0, tx = r.x0 + (cx >> 1), ty = r.y0 + (cy >> 1), i = ty * d.w + tx;
    for (const dir of [N, E, S, W]) {
      const nx = cx + DX[dir], ny = cy + DY[dir];
      if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
      const sameTile = (nx >> 1) === (cx >> 1) && (ny >> 1) === (cy >> 1);
      if (!sameTile) {
        const j = neighbour(d, i, dir);
        if (j < 0 || !inReg.has(j) || !canStep(d, i, dir)) continue;
      }
      if (walk[ny * cw + nx]) out.push(ny * cw + nx);
    }
    return out;
  };
  const label = (useBlocked) => {
    const lab = new Int32Array(cw * ch).fill(-1); let n = 0;
    for (let s = 0; s < cw * ch; s++) {
      if (!walk[s] || lab[s] >= 0 || (useBlocked && blocked[s])) continue;
      lab[s] = n; const st = [s];
      while (st.length) for (const q of nbrs(st.pop())) if (lab[q] < 0 && !(useBlocked && blocked[q])) { lab[q] = n; st.push(q); }
      n++;
    }
    return lab;
  };
  const base = label(false), now = label(true);
  // ports: passable edges to other regions, and every listed door
  const ports = [];
  for (const i of r.tiles) {
    if (d.kind[i] === KIND.VOID || d.kind[i] === KIND.LIQUID) continue;
    const tx = i % d.w, ty = (i / d.w) | 0;
    for (const dir of [N, E, S, W]) {
      const j = neighbour(d, i, dir);
      const out = j >= 0 && canStep(d, i, dir) && !inReg.has(j);
      const entrance = j < 0 || d.kind[j] === KIND.VOID ? d.edges[i * 4 + dir] >= EDGE.DOOR || (d.edges[i * 4 + dir] === EDGE.OPEN && false) : false;
      if (!out && !entrance) continue;
      if (entrance && d.edges[i * 4 + dir] === EDGE.WALL) continue;
      const cs = [0, 1].map(q => cell(tx, ty, dir === N || dir === S ? q : dir === W ? 0 : 1, dir === W || dir === E ? q : dir === N ? 0 : 1));
      ports.push(cs);
    }
  }
  const map = new Map();
  let fine = true;
  for (const cs of ports) {
    const bl = cs.map(c => base[c]).find(l => l >= 0);
    if (bl === undefined) continue;
    const nl = cs.map(c => now[c]).filter(l => l >= 0);
    if (!nl.length) { fine = false; break; }
    // within one port the two cells are alternatives; compare via first free cell
    const key = bl, want = map.get(key);
    if (want === undefined) map.set(key, new Set(nl));
    else if (![...want].some(l => nl.includes(l))) {
      // may still be joined through a third cell; fall back to a search
      let joined = false;
      const seen = new Set(); const st = [cs.find(c => now[c] >= 0)];
      while (st.length && !joined) { const c = st.pop(); if (seen.has(c)) continue; seen.add(c); if ([...want].includes(now[c])) joined = true; }
      if (!joined) fine = false;
    } else for (const l of nl) want.add(l);
  }
  ok('blocking props keep doors connected', ctx, fine, `region ${r.id} (${r.role}) cut by blocking props`);
}

function checkDungeon(d, ctx, lvl, stat) {
  const style = d.style, props = d.props;
  const keep = keepPoints(d);
  const walls = [], floors = [];
  for (const p of props) {
    const P = PROPS[p.type];
    if (!ok('known type', ctx, !!P, `type ${p.type}`)) continue;
    ok('prop fields', ctx, FIELDS.every(k => k in p) && Object.keys(p).filter(k => !FIELDS.includes(k)).every(k => k === 'dir') && Number.isFinite(p.x + p.z + p.y + p.rot), `bad fields on ${p.type}: ${Object.keys(p)}`);
    ok('style allows type', ctx, P.styles === '*' || P.styles.includes(style), `${p.type} not allowed in ${style}`);
    ok('mount and blocks match catalogue', ctx, p.mount === P.mount && p.blocks === P.blocks, `${p.type} ${p.mount}/${p.blocks}`);
    ok('variant is a small integer', ctx, Number.isInteger(p.variant) && p.variant >= 0 && p.variant < 8, `variant ${p.variant}`);
    const r = d.regions[p.region];
    ok('region valid', ctx, !!r && r.id === p.region && d.region[p.tile] === p.region, `${p.type} region ${p.region} tile ${p.tile}`);
    if (P.mount === 'wall') { checkWallProp(d, ctx, p); walls.push(p); } else { checkFloorProp(d, ctx, p); floors.push(p); }
    // clearance from door middles, stairs and bridge ends
    const fp = fpOf(p);
    ok('clear of doors, stairs and bridges', ctx, keep.every(([kx, kz]) => dist2(fp, kx, kz) >= 1 - 1e-3), () => `${p.type} at ${p.x},${p.z} within 1 inch of a door/stairs/bridge`);
    if (P.mount !== 'wall' && r && !(r.number > 0)) ok('no blocking props in corridors', ctx, !p.blocks, `${p.type} blocks in corridor ${r.id}`);
  }
  // overlaps
  for (let a = 0; a < floors.length; a++) for (let b = a + 1; b < floors.length; b++) {
    const A = floors[a], B = floors[b];
    if (A.region !== B.region || Math.hypot(A.x - B.x, A.z - B.z) > 3.2) continue;
    ok('footprints disjoint', ctx, overlapDepth(fpOf(A), fpOf(B)) < 0.005, `${A.type}@${A.x},${A.z} overlaps ${B.type}@${B.x},${B.z}`);
  }
  for (let a = 0; a < walls.length; a++) for (let b = a + 1; b < walls.length; b++) {
    const A = walls[a], B = walls[b];
    if (Math.hypot(A.x - B.x, A.z - B.z) > 3) continue;
    ok('wall props disjoint', ctx, overlapDepth(fpOf(A), fpOf(B)) < 0.005, `${A.type} overlaps ${B.type} at ${A.x},${A.z}`);
  }
  // torches: spacing and never behind tall furniture
  const torches = walls.filter(p => p.type === 'torch');
  for (let a = 0; a < torches.length; a++) for (let b = a + 1; b < torches.length; b++) {
    ok('torch spacing', ctx, Math.hypot(torches[a].x - torches[b].x, torches[a].z - torches[b].z) >= 4.0, `torches ${torches[a].x},${torches[a].z} and ${torches[b].x},${torches[b].z}`);
  }
  for (const t of walls) for (const f of floors) {
    if (f.region !== t.region || !f.blocks || PROPS[f.type].h < (t.y - d.level[t.tile]) - 0.05 || Math.hypot(t.x - f.x, t.z - f.z) > 3) continue;
    ok('wall prop not behind tall furniture', ctx, dist2(fpOf(f), t.x, t.z) > 0.2, `${t.type} behind ${f.type} at ${f.x},${f.z}`);
  }
  // repetition caps (per dungeon at size M, scaled by map area; plan features may add to them)
  const CAPS = { pipe: 10, mushrooms: 14, candles: 10, lava_vent: 10, rubble: 12, bones: 10 };
  for (const [type, c] of Object.entries(CAPS)) {
    const cap = Math.max(2, Math.round(c * d.w * d.h / 192)) + d.regions.filter(r => r.plan && r.plan.feature === type).length;
    ok('repetition cap per dungeon', ctx, props.filter(p => p.type === type).length <= cap, `${props.filter(p => p.type === type).length} ${type} > ${cap}`);
  }
  // connectivity
  const byRegion = new Map();
  for (const p of floors) { if (!byRegion.has(p.region)) byRegion.set(p.region, []); byRegion.get(p.region).push(p); }
  for (const [rid, ps] of byRegion) if (ps.some(p => p.blocks)) checkConnectivity(d, ctx, d.regions[rid], ps);
  // plan agreement
  const planCount = { feature: 0, trap: 0, treasure: 0 };
  for (const r of d.regions) {
    const mine = props.filter(p => p.region === r.id), has = t => mine.filter(p => p.type === t).length;
    if (!(r.number > 0)) { ok('corridor has no plan props', ctx, !mine.some(p => ['chest', 'treasure', 'mini_monster', 'mini_hero', ...TRAPS].includes(p.type)), `corridor ${r.id}`); continue; }
    const pl = r.plan;
    if (!ok('plan present', ctx, !!pl, `region ${r.id}`)) continue;
    if (pl.feature) { planCount.feature++; ok('plan feature placed', ctx, has(pl.feature) >= 1, `region ${r.id} ${r.role} (${r.tiles.length}t) feature ${pl.feature}`); }
    for (const t of TRAPS) {
      const want = pl.trap && pl.trap.kind === t;
      if (want) planCount.trap++;
      ok('visible trap agrees with plan', ctx, want ? has(t) === 1 : has(t) === 0, `region ${r.id} trap ${pl.trap ? pl.trap.kind : 'none'} but ${has(t)} ${t}`);
    }
    const tr = pl.treasure && !pl.treasure.hidden ? (pl.treasure.tier >= 2 ? 'chest' : 'treasure') : null;
    if (tr) planCount.treasure++;
    ok('treasure agrees with plan', ctx, (tr ? has(tr) === 1 : true) && has('chest') + has('treasure') === (tr ? 1 : 0), `region ${r.id} plan ${JSON.stringify(pl.treasure)} chests ${has('chest')} heaps ${has('treasure')}`);
    const mons = has('mini_monster');
    if (lvl === 0) ok('no miniatures at dressing 0', ctx, mons === 0 && has('mini_hero') === 0, 'minis at level 0');
    else {
      ok('figures only for encounters, at most tier', ctx, pl.encounter ? mons <= Math.min(4, pl.encounter.tier) : mons === 0, `region ${r.id} encounter ${JSON.stringify(pl.encounter)} figures ${mons}`);
      if (pl.encounter) rate('encounter has a figure', ctx, mons >= 1, `region ${r.id} ${r.role} ${r.tiles.length}t tier ${pl.encounter.tier}`);
      if (r.number === 1) { rate('entrance has 3 or 4 heroes', ctx, has('mini_hero') >= 3, `entrance ${r.tiles.length}t has ${has('mini_hero')} heroes`); ok('at most 4 heroes', ctx, has('mini_hero') <= 4, 'too many heroes'); }
      else ok('heroes only at entrance', ctx, has('mini_hero') === 0, 'hero away from entrance');
    }
    if (lvl >= 1) {
      const lit = mine.some(p => PROPS[p.type].light);
      stat.rooms++; if (lit) stat.lit++;
      rate('keyed room has a light', ctx, lit, () => `region ${r.id} ${r.role} ${r.tiles.length}t has no light`);
    }
    if (lvl === 0) ok('bare level holds only plan props', ctx, mine.every(p => [pl.feature, pl.trap && pl.trap.kind, 'chest', 'treasure'].includes(p.type)), `region ${r.id}: ${mine.map(p => p.type)}`);
  }
  if (lvl >= 1) for (const r of d.regions) if (!(r.number > 0) && r.tiles.length >= 6) {
    stat.corr++; const lit = props.some(p => p.region === r.id && PROPS[p.type].light); if (lit) stat.corrLit++;
    rate('long corridor has a light', ctx, lit, () => `corridor ${r.id} (${r.tiles.length} tiles) is dark`);
  }
  return planCount;
}

// ---------------------------------------------------------------------------------------------
const t0 = Date.now();
const report = [];
let repairs = 0, keyedAll = 0;
for (const style of STYLES) {
  const per = [0, 1, 2, 3].map(() => ({ enc: 0, encOK: 0, ent: 0, entOK: 0, repairs: 0, rooms: 0, lit: 0, corr: 0, corrLit: 0, props: 0, keyed: 0, types: {}, n: 0 }));
  for (let n = 0; n < SEEDS; n++) {
    const base = { seed: `dress-${style}-${n}`, style, size: n % 4, density: (n >> 2) % 3, corridors: (n >> 1) % 3, dressing: 2, elevation: (n >> 3) % 3, hazards: (n * 7) % 3 };
    const d0 = generateLayout(base);
    let prevCount = -1, prevProps = null;
    for (const lvl of [0, 1, 2, 3]) {
      const d = d0;
      d.settings = { ...base, dressing: lvl };
      const ctx = `${style} #${n} size ${base.size} dressing ${lvl}`;
      let threw = false;
      try { dress(d); } catch (e) { threw = true; bad('dress threw', ctx, e.stack.split('\n').slice(0, 3).join(' | ')); }
      if (threw) continue;
      const st = per[lvl];
      checkDungeon(d, ctx, lvl, st);
      if (lvl === 0) { repairs += (d.dressRepairs || []).length; keyedAll += d.regions.filter(r => r.number > 0).length; }
      st.n++; st.props += d.props.length;
      const keyedN = d.regions.filter(r => r.number > 0).length; st.keyed += keyedN;
      for (const p of d.props) st.types[p.type] = (st.types[p.type] || 0) + 1;
      // determinism and monotonic subsets
      const h1 = hashDungeon(d);
      if (n % 5 === 0) {
        dress(d); ok('dress twice is identical', ctx, hashDungeon(d) === h1, 'second dress differs');
        const fresh = generateLayout(base); fresh.settings = { ...base, dressing: lvl };
        dress(fresh); ok('fresh dungeon dresses identically', ctx, hashDungeon(fresh) === h1, 'fresh dress differs');
      }
      ok('props never shrink with dressing', ctx, d.props.length >= prevCount, `${d.props.length} < ${prevCount}`);
      if (prevProps) {
        const key = p => `${p.type}|${p.x}|${p.z}|${p.rot}`;
        const now = new Set(d.props.map(key));
        const lost = prevProps.filter(p => !now.has(key(p)));
        ok('lower dressing is a subset of higher', ctx, lost.length === 0, `${lost.length} props vanished, e.g. ${lost[0] && key(lost[0])}`);
      }
      prevCount = d.props.length; prevProps = d.props.slice();
    }
  }
  const means = per.map(s => s.props / Math.max(1, s.n));
  ok('mean props rise with dressing', style, means[0] < means[1] && means[1] < means[2] && means[2] < means[3], `means ${means.map(m => m.toFixed(1))}`);
  report.push({ style, per });
}

console.log(`\nChecked ${checks} conditions on ${SEEDS * STYLES.length} dungeons x 4 dressing levels in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
for (const { style, per } of report) {
  console.log(`\n${style}`);
  for (let lvl = 0; lvl < 4; lvl++) {
    const s = per[lvl];
    const top = Object.entries(s.types).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, c]) => `${t} ${(c / s.n).toFixed(1)}`).join(', ');
    console.log(`  dressing ${lvl}: ${(s.props / Math.max(1, s.keyed)).toFixed(2)} props per keyed room (${(s.props / s.n).toFixed(0)} per dungeon), rooms lit ${s.rooms ? (100 * s.lit / s.rooms).toFixed(1) + '%' : 'n/a'}, long corridors lit ${s.corr ? (100 * s.corrLit / s.corr).toFixed(1) + '%' : 'n/a'}`);
    console.log(`      top types per dungeon: ${top}`);
  }
}
console.log('\nRate checks (cases that cannot physically fit in a closet are tolerated up to the threshold):');
const LIMITS = { 'encounter has a figure': 0.93, 'entrance has 3 or 4 heroes': 0.9, 'keyed room has a light': 0.985, 'long corridor has a light': 0.98 };
for (const [k, s] of soft) {
  const share = 1 - s.bad / Math.max(1, s.n);
  console.log(`  ${k}: ${(100 * share).toFixed(1)}% (${s.n - s.bad}/${s.n})${s.ex.length ? '   e.g. ' + s.ex[0] : ''}`);
  if (share < (LIMITS[k] ?? 1)) { failures++; bad('rate below threshold', k, `${(100 * share).toFixed(1)}% < ${(100 * LIMITS[k]).toFixed(1)}%`); }
}
console.log(`  plan items withdrawn because nothing fits: ${repairs} in ${report.length ? SEEDS * STYLES.length : 0} dungeons (${keyedAll} keyed rooms, ${(100 * repairs / Math.max(1, keyedAll)).toFixed(2)}%)`);
if (repairs / Math.max(1, keyedAll) > 0.02) { failures++; bad('too many plan repairs', 'all', `${repairs} of ${keyedAll} rooms`); }
if (failures) {
  console.log(`\n${failures} FAILURES in ${problems.size} categories:`);
  for (const [k, v] of [...problems].sort((a, b) => b[1].n - a[1].n)) { console.log(`  ${k}: ${v.n}`); for (const e of v.ex) console.log(`      ${e}`); }
  process.exit(1);
}
console.log('\nAll dress checks passed.');
