// Liquids and elevation applied on top of a connected layout. Every change is transactional:
// apply, repair crossings with stairs, verify the whole map is still reachable, else roll back.
import { KIND, EDGE, OPP, DX, DY } from '../shared/constants.js';
import { canStep, edgeLevel, isWalkable } from '../shared/dungeon.js';

const entI = (G) => (G.entrance ? G.entrance.ty * G.w + G.entrance.tx : -1);

/** Tiles of a region whose whole 8-neighbourhood is floor of the same region (no doors). */
export function interiorTiles(G, rid, ring = 1, anyRegion = false) {
  const out = [];
  for (let i = 0; i < G.n; i++) {
    if (G.region[i] !== rid || G.kind[i] !== KIND.FLOOR || G.hasDoor(i) || i === entI(G)) continue;
    let ok = true;
    const x = G.x(i), y = G.y(i);
    for (let dy = -ring; dy <= ring && ok; dy++) for (let dx = -ring; dx <= ring; dx++) {
      const k = G.at(x + dx, y + dy);
      if (k < 0 || (!anyRegion && G.region[k] !== rid) || G.kind[k] !== KIND.FLOOR || G.level[k] !== G.level[i]) { ok = false; break; }
    }
    if (ok) out.push(i);
  }
  return out;
}

/** Turn tiles into liquid if the map stays fully connected. */
export function flood(G, tiles, liq) {
  if (!tiles.length) return false;
  const snap = G.snapshot();
  const e = entI(G);
  for (const i of tiles) {
    if (i === e || G.hasDoor(i) || G.kind[i] === KIND.STAIRS) { G.restore(snap); return false; }
    G.kind[i] = KIND.LIQUID; G.liquid[i] = liq; G.aux[i] = 0;
  }
  if (!G.allReachable()) { G.restore(snap); return false; }
  return true;
}

/** A pool in the middle of a room or chamber, leaving a walkable rim. */
export function addPool(C, r, liq, maxSide = 3) {
  const { G, rng } = C;
  const inner = interiorTiles(G, r.id);
  if (!inner.length) return false;
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (const i of inner) { const x = G.x(i), y = G.y(i); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const pw = Math.min(maxSide, x1 - x0 + 1), ph = Math.min(maxSide, y1 - y0 + 1);
  const px = x0 + Math.floor((x1 - x0 + 1 - pw) / 2) + (x1 - x0 + 1 > pw ? rng.int(-1, 1) : 0);
  const py = y0 + Math.floor((y1 - y0 + 1 - ph) / 2) + (y1 - y0 + 1 > ph ? rng.int(-1, 1) : 0);
  const set = new Set(inner);
  const tiles = [];
  for (let y = py; y < py + ph; y++) for (let x = px; x < px + pw; x++) { const i = G.at(x, y); if (set.has(i)) tiles.push(i); }
  if (!flood(G, tiles, liq)) return false;
  r.tags.push('pool');
  return true;
}

/**
 * A channel crossing a rectangular room from wall to wall with a bridge, the water running
 * under the walls. Returns true on success.
 */
export function addChannel(C, r, liq) {
  const { G, rng } = C;
  const b = r.box;
  if (!b || r.shape !== 'rect') return false;
  const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1;
  const opts = [];
  if (w >= 5 && h >= 3) for (let x = b.x0 + 2; x <= b.x1 - 2; x++) opts.push({ vertical: true, c: x });
  if (h >= 5 && w >= 3) for (let y = b.y0 + 2; y <= b.y1 - 2; y++) opts.push({ vertical: false, c: y });
  rng.shuffle(opts);
  for (const o of opts) {
    const tiles = [];
    const len = o.vertical ? h : w;
    for (let k = 0; k < len; k++) tiles.push(o.vertical ? G.at(o.c, b.y0 + k) : G.at(b.x0 + k, o.c));
    if (tiles.some(i => G.region[i] !== r.id || G.kind[i] !== KIND.FLOOR || G.hasDoor(i))) continue;
    const snap = G.snapshot();
    for (const i of tiles) { G.kind[i] = KIND.LIQUID; G.liquid[i] = liq; }
    // One bridge per 4 tiles of channel, never at the walls and never side by side.
    const nb = Math.max(1, Math.floor(len / 4));
    const picks = [];
    const mid = Math.floor(len / 2);
    if (nb === 1) picks.push(mid + (len > 3 ? rng.int(-1, 0) : 0));
    else { picks.push(1 + rng.int(0, 1)); picks.push(len - 2 - rng.int(0, 1)); }
    for (const k of picks) {
      const i = tiles[Math.max(1, Math.min(len - 2, k))];
      G.kind[i] = KIND.BRIDGE; G.aux[i] = o.vertical ? 1 : 0;
    }
    if (G.allReachable()) { r.tags.push('channel'); return true; }
    G.restore(snap);
  }
  return false;
}

// ---------------------------------------------------------------------------------------------
// Elevation

/**
 * Try to make the step from low tile a to high tile b (direction d from a to b) climbable by
 * turning k tiles straddling the edge into a run of stairs. Tries stairs on the low side first.
 */
/** Is tile t the landing at either end of an existing stair? Then it must stay a landing. */
function isLanding(G, t) {
  for (let q = 0; q < 4; q++) {
    const k = G.nb(t, q);
    if (k >= 0 && G.kind[k] === KIND.STAIRS && (G.aux[k] === OPP[q] || G.aux[k] === q)) return true;
  }
  return false;
}

export function fixCrossing(G, a, b, d, prefer = 'low') {
  const La = G.level[a];
  const Lb = G.level[b] ;
  const k = Lb - La;
  if (k < 1 || k > 2) return false;
  const e = entI(G);
  const ra = G.region[a], rb = G.region[b];
  const splits = [];
  for (let s = k; s >= 0; s--) splits.push(s);
  if (prefer === 'high') splits.reverse();
  for (const s of splits) {
    const chain = [];
    let ok = true;
    // Low side: a_j = a - j*d for j < s, low end a_s.
    for (let j = 0; j < s && ok; j++) {
      const t = G.at(G.x(a) - DX[d] * j, G.y(a) - DY[d] * j);
      if (t < 0 || t === e || G.kind[t] !== KIND.FLOOR || G.level[t] !== La || G.region[t] !== ra || isLanding(G, t)) { ok = false; break; }
      for (let q = 0; q < 4; q++) if (G.door[t * 4 + q] && !(j === 0 && q === d)) ok = false;
      chain.push(t);
    }
    if (!ok) continue;
    const lowEnd = G.at(G.x(a) - DX[d] * s, G.y(a) - DY[d] * s);
    if (lowEnd < 0 || (s > 0 && G.region[lowEnd] !== ra)) continue;
    chain.reverse();
    for (let j = 0; j < k - s && ok; j++) {
      const t = G.at(G.x(b) + DX[d] * j, G.y(b) + DY[d] * j);
      if (t < 0 || t === e || G.kind[t] !== KIND.FLOOR || G.level[t] !== Lb || G.region[t] !== rb || isLanding(G, t)) { ok = false; break; }
      for (let q = 0; q < 4; q++) if (G.door[t * 4 + q] && !(j === 0 && q === OPP[d])) ok = false;
      chain.push(t);
    }
    if (!ok) continue;
    const highEnd = G.at(G.x(b) + DX[d] * (k - s), G.y(b) + DY[d] * (k - s));
    if (highEnd < 0 || (k - s > 0 && G.region[highEnd] !== rb)) continue;
    if (edgeLevel(G, lowEnd, d) !== La || edgeLevel(G, highEnd, OPP[d]) !== Lb) continue;
    if (G.stairOk && chain.some(t => !G.stairOk(t, d))) continue;
    chain.forEach((t, j) => { G.kind[t] = KIND.STAIRS; G.level[t] = La + j; G.aux[t] = d; });
    return true;
  }
  return false;
}

/**
 * Raise a set of tiles by k steps, then add stairs so every door still works and every touching
 * area keeps at least one way up. Rolls back and returns false when that is impossible.
 * @param {object} [opts] prefer(crossing) -> number (higher first); stairs: 'low'|'high'
 */
export function raiseTiles(C, tiles, k, opts = {}) {
  const { G, rng } = C;
  const set = new Set(tiles);
  for (const t of tiles) if (G.level[t] + k > 3 || (G.kind[t] === KIND.STAIRS)) return false;
  G.refreshEdges();
  const mandatory = [], groups = new Map();
  for (const b of tiles) {
    for (let dd = 0; dd < 4; dd++) {
      const a = G.nb(b, dd);
      if (a < 0 || set.has(a) || !isWalkable(G, a) || !isWalkable(G, b)) continue;
      const door = G.door[b * 4 + dd];
      if (!door && !canStep(G, b, dd)) continue;
      // Stairs and bridges outside the raised area must keep meeting it at their old height.
      if (G.kind[a] !== KIND.FLOOR) return false;
      const cr = { a, b, d: OPP[dd], door };
      if (door) { mandatory.push(cr); continue; }
      const key = G.region[a] === G.region[b] ? 'in' : 'r' + G.region[a];
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(cr);
    }
  }
  const snap = G.snapshot();
  for (const t of tiles) G.level[t] += k;
  const tryList = (list) => {
    const scored = list.map(c => ({ c, s: (opts.prefer ? opts.prefer(c) : 0) + rng.next() * 0.5 }));
    scored.sort((p, q) => q.s - p.s);
    for (const { c } of scored) {
      if (G.level[c.b] - G.level[c.a] !== k) continue;
      const pref = opts.stairs || (G.regions[G.region[c.a]]?.type === 'corridor' ? 'low' : 'high');
      if (fixCrossing(G, c.a, c.b, c.d, pref)) return true;
    }
    return false;
  };
  for (const c of mandatory) {
    if (G.level[c.b] - G.level[c.a] === 0) continue;
    if (!tryList([c])) { G.restore(snap); return false; }
  }
  for (const list of groups.values()) tryList(list);
  if (!G.allReachable()) { G.restore(snap); return false; }
  return true;
}

/** Raised strip along one wall of a room: a dais (short, centred) or a gallery (full length). */
export function addStrip(C, r, kind) {
  const { G, rng } = C;
  const b = r.box;
  if (!b) return false;
  const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1;
  const sides = rng.shuffle([0, 1, 2, 3]);
  for (const side of sides) {
    const along = side === 0 || side === 2 ? w : h;
    const across = side === 0 || side === 2 ? h : w;
    if (kind === 'gallery' ? (along < 4 || across < 5) : (along < 4 || across < 4)) continue;
    const depth = kind === 'dais' && across >= 6 && rng.chance(0.5) ? 2 : 1;
    const inset = kind === 'dais' ? (along >= 6 ? rng.int(1, 2) : 1) : 0;
    const tiles = [];
    let ok = true;
    for (let dpt = 0; dpt < depth && ok; dpt++) for (let a = inset; a < along - inset; a++) {
      let x, y;
      if (side === 0) { x = b.x0 + a; y = b.y0 + dpt; }
      else if (side === 2) { x = b.x0 + a; y = b.y1 - dpt; }
      else if (side === 3) { x = b.x0 + dpt; y = b.y0 + a; }
      else { x = b.x1 - dpt; y = b.y0 + a; }
      const i = G.at(x, y);
      if (G.region[i] !== r.id) continue;
      if (G.kind[i] !== KIND.FLOOR || G.hasDoor(i) || i === entI(G)) { ok = false; break; }
      tiles.push(i);
    }
    if (!ok || tiles.length < 3) continue;
    const cxm = (b.x0 + b.x1) / 2, cym = (b.y0 + b.y1) / 2;
    const ends = kind === 'gallery';
    const prefer = (c) => {
      const x = G.x(c.b), y = G.y(c.b);
      const dist = side === 0 || side === 2 ? Math.abs(x - cxm) : Math.abs(y - cym);
      return ends ? dist : -dist;
    };
    const lvl = kind === 'gallery' && C.S.elevation === 2 && rng.chance(0.35) ? 2 : 1;
    if (raiseTiles(C, tiles, lvl, { prefer, stairs: 'low' })) { r.tags.push(kind); return true; }
  }
  return false;
}

/** Raise a whole region (room or chamber). */
export function raiseRegion(C, r, k) {
  const tiles = C.G.tilesOf(r.id);
  if (tiles.includes(entI(C.G))) return false;
  if (raiseTiles(C, tiles, k)) { r.tags.push('raised'); return true; }
  return false;
}
