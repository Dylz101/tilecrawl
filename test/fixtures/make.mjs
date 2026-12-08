// Hand-made fixture dungeons for the key tests, plus a stand-in dresser. Rooms sit on a lattice
// and are joined by straight corridors, which is enough to exercise every fact the key reads:
// doors of each type, locked and secret doors, open connections, liquid with bridges, daises
// with stairs, entrance arch, corridors that fan out to several rooms.
import { makeRng } from '../../src/shared/rng.js';
import { KIND, EDGE, N, E, S, W, DX, DY, OPP } from '../../src/shared/constants.js';
import { PROPS } from '../../src/props/catalog.js';

const LIQ = { cavern: 1, dungeon: 1, tomb: 1, sewer: 2, lava: 3, ice: 4 };

export function makeFixture(style = 'dungeon', n = 1, opts = {}) {
  const seed = `fixture-${style}-${n}`;
  const rng = makeRng(seed);
  const cols = opts.cols || 3, rows = opts.rows || 3, SW = 13, SH = 10;
  const w = cols * SW, h = rows * SH;
  const nTiles = w * h;
  const d = {
    version: 1, settings: { seed, style, size: 1, density: 1, corridors: 1, dressing: 2, elevation: 1, hazards: opts.hazards ?? 1 },
    style, method: style === 'cavern' || style === 'lava' || style === 'ice' ? 'cavern' : 'rooms', w, h,
    kind: new Uint8Array(nTiles), level: new Int8Array(nTiles), region: new Int16Array(nTiles).fill(-1),
    aux: new Uint8Array(nTiles), liquid: new Uint8Array(nTiles), edges: new Uint8Array(nTiles * 4),
    regions: [], doors: [], entrance: null, props: [],
  };
  const idx = (x, y) => y * w + x;
  const slot = (sx, sy) => ({ sx, sy, cx: sx * SW + 6, cy: sy * SH + 5 });
  const slots = [];
  for (let sy = 0; sy < rows; sy++) for (let sx = 0; sx < cols; sx++) slots.push(slot(sx, sy));
  // Rooms.
  const roomOf = new Map();
  const shapes = ['rect', 'rect', 'L', 'cross', 'octagon', 'round', 'rect'];
  for (const s of slots) {
    const a = rng.int(1, 3), b = rng.int(1, 2);
    const reg = { id: d.regions.length, type: style === 'cavern' || style === 'lava' || style === 'ice' ? 'cavern' : 'room', number: 0, tiles: [],
      x0: s.cx - a, y0: s.cy - b, x1: s.cx + a, y1: s.cy + b, cx: s.cx, cy: s.cy, shape: rng.pick(shapes), role: 'empty', level: 0, depth: 0, links: [], secret: false };
    for (let y = reg.y0; y <= reg.y1; y++) for (let x = reg.x0; x <= reg.x1; x++) {
      // shave the corners of octagons and L shapes so the bounding box is not the whole story
      if (reg.shape === 'octagon' && (x === reg.x0 || x === reg.x1) && (y === reg.y0 || y === reg.y1) && a > 1 && b > 1) continue;
      const i = idx(x, y);
      d.kind[i] = KIND.FLOOR; d.region[i] = reg.id; reg.tiles.push(i);
    }
    d.regions.push(reg); roomOf.set(`${s.sx},${s.sy}`, reg); s.reg = reg;
  }
  // Connections: a spanning tree over the lattice plus a few loops.
  const links = [];
  const connected = new Set(['0,0']);
  const frontier = [slots[0]];
  const key = s => `${s.sx},${s.sy}`;
  const at = (sx, sy) => slots.find(s => s.sx === sx && s.sy === sy);
  while (frontier.length) {
    const s = frontier.splice(rng.int(0, frontier.length - 1), 1)[0];
    for (const [dx, dy] of rng.shuffle([[1, 0], [0, 1], [-1, 0], [0, -1]])) {
      const t = at(s.sx + dx, s.sy + dy);
      if (!t || connected.has(key(t))) continue;
      connected.add(key(t)); links.push([s, t, 'tree']); frontier.push(t);
    }
  }
  for (const s of slots) for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const t = at(s.sx + dx, s.sy + dy);
    if (t && !links.some(l => (l[0] === s && l[1] === t) || (l[0] === t && l[1] === s)) && rng.chance(0.3)) links.push([s, t, 'loop']);
  }
  // Corridors (or direct open connections in caves) with doors at both ends.
  const edgeSet = (i, dir, e) => {
    d.edges[i * 4 + dir] = e;
    const x = (i % w) + DX[dir], y = ((i / w) | 0) + DY[dir];
    if (x >= 0 && y >= 0 && x < w && y < h) d.edges[idx(x, y) * 4 + OPP[dir]] = e;
  };
  const openSet = new Set();
  const leaves = new Set(slots.slice(1).filter(s => links.filter(l => l[0] === s || l[1] === s).length === 1).map(key));
  const secretTarget = leaves.size ? [...leaves][rng.int(0, leaves.size - 1)] : null;
  for (const [s, t, kind] of links) {
    const horizontal = s.sy === t.sy;
    const [p, q] = (horizontal ? s.sx < t.sx : s.sy < t.sy) ? [s, t] : [t, s];
    const rp = p.reg, rq = q.reg;
    const corr = { id: d.regions.length, type: 'corridor', number: 0, tiles: [], x0: 0, y0: 0, x1: 0, y1: 0, cx: 0, cy: 0, shape: 'passage', role: 'empty', level: 0, depth: 0, links: [], secret: false };
    const tiles = [];
    if (horizontal) for (let x = rp.x1 + 1; x < rq.x0; x++) tiles.push(idx(x, p.cy));
    else for (let y = rp.y1 + 1; y < rq.y0; y++) tiles.push(idx(p.cx, y));
    for (const i of tiles) { d.kind[i] = KIND.FLOOR; d.region[i] = corr.id; corr.tiles.push(i); }
    const xs = tiles.map(i => i % w), ys = tiles.map(i => (i / w) | 0);
    corr.x0 = Math.min(...xs); corr.x1 = Math.max(...xs); corr.y0 = Math.min(...ys); corr.y1 = Math.max(...ys);
    corr.cx = tiles.length ? (corr.x0 + corr.x1) / 2 : 0; corr.cy = (corr.y0 + corr.y1) / 2;
    d.regions.push(corr);
    const dirP = horizontal ? E : S, dirQ = OPP[dirP];
    const first = tiles[0], last = tiles[tiles.length - 1];
    const roomEdgeTile = (r, dir) => (dir === E ? idx(r.x1, p.cy) : dir === S ? idx(p.cx, r.y1) : dir === W ? idx(r.x0, q.cy) : idx(q.cx, r.y0));
    const tp = roomEdgeTile(rp, dirP), tq = roomEdgeTile(rq, dirQ);
    const isSecret = secretTarget && (key(s) === secretTarget || key(t) === secretTarget) && kind === 'tree';
    const types = [EDGE.DOOR, EDGE.DOOR, EDGE.DOOR, EDGE.ARCH, EDGE.GATE, EDGE.OPEN];
    const pick = () => (style === 'cavern' || style === 'lava' || style === 'ice') ? rng.pick([EDGE.OPEN, EDGE.ARCH, EDGE.OPEN]) : rng.pick(types);
    const t1 = pick();
    const t2 = isSecret ? EDGE.SECRET : pick();
    const place = (tile, dir, type, reg, other) => {
      edgeSet(tile, dir, type);
      if (type === EDGE.OPEN) { openSet.add(`${tile}|${dir}`); const j = tile + DX[dir] + DY[dir] * w; openSet.add(`${j}|${OPP[dir]}`); }
      if (type !== EDGE.OPEN) d.doors.push({ tx: tile % w, ty: (tile / w) | 0, dir, type, a: reg.id, b: other.id, locked: type === EDGE.DOOR && rng.chance(0.25) || type === EDGE.GATE && rng.chance(0.4) });
    };
    place(tp, dirP, t1, rp, corr);
    place(tq, dirQ, t2, rq, corr);
    // corridors are all one region; walls beside them
    for (const i of tiles) for (const dir of [dirP === E ? N : W, dirP === E ? S : E]) if (d.edges[i * 4 + dir] === EDGE.OPEN) edgeSet(i, dir, EDGE.WALL);
    corr.links = []; rp.links.push(corr.id); rq.links.push(corr.id); corr.links.push(rp.id, rq.id);
    if (isSecret) (secretTarget && (key(s) === secretTarget ? s : t)).reg.secret = true;
  }
  // Edges: everything defaults to WALL, same-region neighbours are OPEN, the rest set above.
  for (let i = 0; i < nTiles; i++) {
    if (d.kind[i] === KIND.VOID) continue;
    for (let dir = 0; dir < 4; dir++) {
      if (d.edges[i * 4 + dir] !== EDGE.OPEN) continue;       // already a door, gate or arch
      const x = (i % w) + DX[dir], y = ((i / w) | 0) + DY[dir];
      const j = x >= 0 && y >= 0 && x < w && y < h ? idx(x, y) : -1;
      if (j >= 0 && d.region[j] === d.region[i]) continue;
      if (openSet.has(`${i}|${dir}`)) continue;
      if (j >= 0 && d.kind[j] !== KIND.VOID && d.regions[d.region[j]] && d.edges[i * 4 + dir] === EDGE.OPEN && d.doors.some(dr => (dr.tx === i % w && dr.ty === ((i / w) | 0) && dr.dir === dir))) continue;
      d.edges[i * 4 + dir] = EDGE.WALL;
      if (j >= 0) d.edges[j * 4 + OPP[dir]] = EDGE.WALL;
    }
  }
  // Re-apply the connection edges (the pass above only touched edges left OPEN).
  for (const dr of d.doors) edgeSet(dr.ty * w + dr.tx, dr.dir, dr.type);
  // Numbering by breadth-first depth over non-secret links first, then secret rooms.
  const roomsInOrder = [];
  const depth = new Map([[slots[0].reg.id, 0]]);
  const q = [slots[0].reg];
  const adj = id => d.regions[id].links.flatMap(c => d.regions[c].links.filter(o => o !== id));
  while (q.length) {
    const r = q.shift(); roomsInOrder.push(r);
    for (const o of adj(r.id).map(id => d.regions[id])) {
      if (o.type === 'corridor' || depth.has(o.id)) continue;
      depth.set(o.id, depth.get(r.id) + 1); q.push(o);
    }
  }
  roomsInOrder.forEach((r, k) => { r.number = k + 1; r.depth = depth.get(r.id); });
  d.regions.filter(r => r.type === 'corridor').forEach(c => { c.depth = Math.min(...c.links.map(l => d.regions[l].depth || 0)); });
  // Roles.
  const roleOrder = ['guard', 'hall', 'quarters', 'storage', 'shrine', 'library', 'crypt', 'prison', 'lair', 'workshop', 'pool', 'empty', 'empty'];
  roomsInOrder.forEach((r, k) => {
    r.role = k === 0 ? 'entrance' : r.secret ? 'vault' : k === roomsInOrder.length - 1 ? 'throne' : roleOrder[(k * 5 + n) % roleOrder.length];
  });
  // Entrance arch on the west wall of room 1.
  const r1 = roomsInOrder[0];
  const et = idx(r1.x0, r1.cy);
  d.entrance = { tx: r1.x0, ty: r1.cy, dir: W };
  edgeSet(et, W, EDGE.ARCH);
  d.doors.push({ tx: r1.x0, ty: r1.cy, dir: W, type: EDGE.ARCH, a: r1.id, b: -1, locked: false });
  // Liquid, bridges, daises.
  for (const r of roomsInOrder) {
    const wideEnough = r.x1 - r.x0 >= 4 && r.y1 - r.y0 >= 2;
    if (r.role === 'pool' || (r.number % 4 === 3 && wideEnough)) {
      const cx = r.cx + 1 <= r.x1 ? r.cx + 1 : r.cx;
      for (let y = r.y0 + (r.role === 'pool' ? 0 : 1); y <= r.y1 - (r.role === 'pool' ? 0 : 1); y++) {
        const i = idx(cx, y);
        if (d.region[i] !== r.id) continue;
        if (y === r.cy) { d.kind[i] = KIND.BRIDGE; d.aux[i] = 1; d.liquid[i] = LIQ[style]; }
        else { d.kind[i] = KIND.LIQUID; d.liquid[i] = LIQ[style]; }
      }
      if (style === 'ice' && r.number % 2) for (const i of r.tiles) if (d.kind[i] === KIND.LIQUID) d.liquid[i] = 5;
    } else if (r.number % 4 === 0 && wideEnough) {
      for (const i of r.tiles) {
        const x = i % w, y = (i / w) | 0;
        if (y === r.cy) continue;
        if (x === r.x1 - 2) { d.kind[i] = KIND.STAIRS; d.aux[i] = E; d.level[i] = 0; }
        else if (x > r.x1 - 2) d.level[i] = 1;
      }
    }
  }
  return d;
}

/** A stand-in for dress(): places props that follow region.plan, plus some dressing. */
export function mockDress(d) {
  const rng = makeRng(d.settings.seed + '|mockdress');
  const props = [];
  const allowed = t => PROPS[t] && (PROPS[t].styles === '*' || PROPS[t].styles.includes(d.style));
  const centre = (r, k) => {
    const floor = r.tiles.filter(i => d.kind[i] === KIND.FLOOR && d.level[i] === r.level);
    const i = floor[(k * 7 + r.number) % floor.length];
    return { i, x: ((i % d.w) + 0.5) * 2, z: (((i / d.w) | 0) + 0.5) * 2 };
  };
  const put = (r, type, k, extra = {}) => {
    if (!allowed(type)) return;
    const c = centre(r, k);
    props.push({ type, x: c.x, z: c.z, y: r.level, rot: 0, variant: 0, region: r.id, tile: c.i, blocks: PROPS[type].blocks, mount: PROPS[type].mount, ...extra });
  };
  for (const r of d.regions.filter(x => x.number > 0)) {
    const p = r.plan;
    if (p && p.feature) put(r, p.feature, 1);
    if (p && p.trap && p.trap.kind !== 'hidden') put(r, p.trap.kind, 3);
    if (p && p.treasure && !p.treasure.hidden) put(r, p.treasure.tier >= 2 ? 'chest' : 'treasure', 5);
    if (p && p.encounter && p.encounter.lair) put(r, 'mini_monster', 6);
    const extras = ['torch', 'barrel', 'crate', 'bones', 'rubble', 'candles', 'urns', 'stalagmite', 'boulder', 'mushrooms', 'table', 'bed', 'bookshelf', 'brazier', 'banner', 'pipe', 'shackles', 'wall_carving'];
    const count = rng.int(0, 4);
    for (let k = 0; k < count; k++) {
      const t = rng.pick(extras);
      if (PROPS[t] && PROPS[t].mount === 'wall' && allowed(t)) {
        const c = centre(r, 11 + k);
        const dir = rng.int(0, 3);
        props.push({ type: t, x: c.x, z: c.z, y: 0.5, rot: 0, variant: 0, region: r.id, tile: c.i, blocks: false, mount: 'wall', dir });
      } else put(r, t, 11 + k);
    }
    if ((r.x1 - r.x0) >= 4) for (const [ox, oy] of [[0, 0], [1, 0]]) {
      if (!allowed('pillar')) break;
      props.push({ type: 'pillar', x: (r.x0 + 1 + ox * 2) * 2, z: (r.y0 + 1 + oy) * 2, y: 0, rot: 0, variant: 0, region: r.id, tile: r.tiles[0], blocks: true, mount: 'corner' });
    }
  }
  d.props = props;
  return d;
}
