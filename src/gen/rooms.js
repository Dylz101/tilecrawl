// Building blocks for the 'rooms' layout method: room footprints, placement, door slots,
// corridor routing between rooms, dead-end spurs and secret vaults. sewer.js and tomb.js reuse
// these with their own skeletons (main tunnels, processional hall).
import { KIND, EDGE, OPP, DX, DY } from '../shared/constants.js';
import { Grid, PENDING } from './grid.js';
import { makeShape, shapeArea } from './shapes.js';
import { findPath } from './route.js';
import { doorSpot, doorBeside } from './doors.js';

// ---------------------------------------------------------------------------------------------
// Room specs

const SIZE_CLASSES = {
  small: { w: [2, 3], h: [2, 3] },
  medium: { w: [3, 4], h: [3, 5] },
  large: { w: [5, 6], h: [5, 7] },
};
const SHAPE_MIN = { rect: [2, 2], L: [3, 3], cross: [5, 5], octagon: [4, 4], round: [5, 5] };

/** Draw one room spec (shape and size) from the style's mix. */
export function roomSpec(C, cls) {
  const { rng, P } = C;
  const sc = SIZE_CLASSES[cls];
  let w = rng.int(sc.w[0], sc.w[1]), h = rng.int(sc.h[0], sc.h[1]);
  if (cls !== 'small' && rng.chance(0.5)) { const t = w; w = h; h = t; }
  if (cls === 'large' && rng.chance(0.25)) { w = Math.min(w, 6); h = Math.min(h + 0, 7); }
  const names = [], weights = [];
  for (const [name, wt] of Object.entries(P.shapes)) {
    const m = SHAPE_MIN[name] || [2, 2];
    if (w >= m[0] && h >= m[1]) { names.push(name); weights.push(name === 'L' && Math.min(w, h) < 4 ? wt * 0.4 : wt); }
  }
  const shapeName = names.length ? rng.weighted(names, weights) : 'rect';
  const s = makeShape(shapeName, w, h, rng);
  const tags = [];
  if (s.shape === 'rect' && w >= 5 && h >= 5 && rng.chance(P.pillared ?? 0.5)) tags.push('pillared');
  return { ...s, cls, tags };
}

export function roomSpecs(C, count) {
  const { rng, P, S } = C;
  const mix = P.sizeMix[S.size].slice();
  // Sparse maps lean to smaller rooms, packed maps to larger ones.
  if (S.density === 0) { mix[0] *= 1.3; mix[2] *= 0.6; }
  const out = [];
  for (let k = 0; k < count; k++) out.push(roomSpec(C, rng.weighted(['small', 'medium', 'large'], mix)));
  // Big rooms first so they find space; small ones fill the gaps afterwards.
  out.sort((a, b) => shapeArea(b) - shapeArea(a));
  return out;
}

// ---------------------------------------------------------------------------------------------
// Placement

/**
 * Can a mask be stamped at (x,y)? Tiles must be empty and keep a one-tile gap (8-neighbourhood)
 * to everything except cells explicitly allowed by `allow(i)` (an abutting partner).
 */
export function canPlace(C, spec, x, y, allow, bounds) {
  const G = C.G;
  const b = bounds || C.bounds;
  if (x < b.x0 || y < b.y0 || x + spec.w - 1 > b.x1 || y + spec.h - 1 > b.y1) return false;
  for (let my = 0; my < spec.h; my++) for (let mx = 0; mx < spec.w; mx++) {
    if (!spec.mask[my * spec.w + mx]) continue;
    const i = G.at(x + mx, y + my);
    if (G.kind[i] !== KIND.VOID || G.blocked[i] === 2) return false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const k = G.at(x + mx + dx, y + my + dy);
      if (k < 0 || G.kind[k] === KIND.VOID) continue;
      if (allow && allow(k)) continue;
      return false;
    }
  }
  return true;
}

export function stampRoom(C, spec, x, y, extra = {}) {
  const G = C.G;
  const r = G.addRegion(extra.type || 'room', spec.shape, { keyed: true, node: true, ...extra });
  r.tags.push(...spec.tags, ...(extra.addTags || []));
  r.box = { x0: x, y0: y, x1: x + spec.w - 1, y1: y + spec.h - 1 };
  r.cls = spec.cls;
  const tiles = [];
  for (let my = 0; my < spec.h; my++) for (let mx = 0; mx < spec.w; mx++)
    if (spec.mask[my * spec.w + mx]) tiles.push(G.at(x + mx, y + my));
  G.paint(tiles, r.id);
  r.tilesGen = tiles;
  C.rooms.push(r);
  return r;
}

function boxGap(a, b) {
  const dx = Math.max(0, a.x0 - b.x1 - 1, b.x0 - a.x1 - 1);
  const dy = Math.max(0, a.y0 - b.y1 - 1, b.y0 - a.y1 - 1);
  return Math.max(dx, dy);
}

/** Place a room somewhere free, preferring positions spread away from existing rooms. */
export function placeRoom(C, spec, opts = {}) {
  const { G, rng } = C;
  const b = opts.bounds || C.bounds;
  const xr = b.x1 - b.x0 - spec.w + 1, yr = b.y1 - b.y0 - spec.h + 1;
  if (xr < 0 || yr < 0) return null;
  let best = null, bestScore = -Infinity, found = 0;
  const cap = C.spreadCap;
  for (let t = 0; t < 60 && found < (opts.k || 7); t++) {
    const x = b.x0 + rng.int(0, xr), y = b.y0 + rng.int(0, yr);
    if (!canPlace(C, spec, x, y, null, b)) continue;
    found++;
    const box = { x0: x, y0: y, x1: x + spec.w - 1, y1: y + spec.h - 1 };
    let gap = 99;
    for (const r of C.rooms) if (r.box) gap = Math.min(gap, boxGap(box, r.box));
    let score = Math.min(gap, cap) + rng.next() * 1.5;
    if (opts.score) score += opts.score(x, y, spec);
    if (score > bestScore) { bestScore = score; best = { x, y }; }
  }
  if (!best) return null;
  return stampRoom(C, spec, best.x, best.y, opts.extra);
}

/** Door candidates between two touching regions, both ends judged by the corner rule. */
export function sharedDoorSlots(C, ra, rb) {
  const G = C.G;
  const out = [];
  for (const t of G.tilesOf(ra.id)) {
    for (let d = 0; d < 4; d++) {
      const o = G.nb(t, d);
      if (o < 0 || G.region[o] !== rb.id) continue;
      if (G.kind[t] !== KIND.FLOOR || G.kind[o] !== KIND.FLOOR) continue;
      const q1 = ra.type === 'room' ? doorSpot(G, t, d) : 2;
      const q2 = rb.type === 'room' ? doorSpot(G, o, OPP[d]) : 2;
      if (!q1 || !q2) continue;
      if (G.hasDoor(t) || G.hasDoor(o) || doorBeside(G, G.door, t, d)) continue;
      out.push({ t, d, o, q: Math.min(q1, q2) });
    }
  }
  return out;
}

/**
 * Place a room touching `partner` along a wall so that a door can join them directly.
 * Returns {room, slot} or null.
 */
export function abutRoom(C, spec, partner, opts = {}) {
  const { G, rng } = C;
  const pb = partner.box;
  const b = opts.bounds || C.bounds;
  const sides = rng.shuffle([0, 1, 2, 3]);
  for (const side of sides) {
    for (let t = 0; t < 8; t++) {
      let x, y;
      if (side === 0) { y = pb.y0 - spec.h; x = rng.int(pb.x0 - spec.w + 2, pb.x1 - 1); }
      else if (side === 2) { y = pb.y1 + 1; x = rng.int(pb.x0 - spec.w + 2, pb.x1 - 1); }
      else if (side === 3) { x = pb.x0 - spec.w; y = rng.int(pb.y0 - spec.h + 2, pb.y1 - 1); }
      else { x = pb.x1 + 1; y = rng.int(pb.y0 - spec.h + 2, pb.y1 - 1); }
      if (!canPlace(C, spec, x, y, (k) => G.region[k] === partner.id, b)) continue;
      const room = stampRoom(C, spec, x, y, opts.extra);
      const slots = sharedDoorSlots(C, room, partner).filter(s => s.q >= (opts.minQ || 1));
      if (!slots.length) { unstamp(C, room); continue; }
      slots.sort((p, q) => q.q - p.q);
      const top = slots.filter(s => s.q === slots[0].q);
      return { room, slot: rng.pick(top) };
    }
  }
  return null;
}

/**
 * Place a room against any wall tile of `partner` (for partners with irregular extents such as
 * sewer main tunnels). Returns {room, slot} or null.
 */
export function abutAt(C, spec, partner, opts = {}) {
  const { G, rng } = C;
  const cands = [];
  for (const t of G.tilesOf(partner.id)) {
    if (G.kind[t] !== KIND.FLOOR) continue;
    for (let d = 0; d < 4; d++) { const o = G.nb(t, d); if (o >= 0 && G.kind[o] === KIND.VOID && !G.blocked[o]) cands.push([t, d, o]); }
  }
  for (let k = 0; k < 24 && cands.length; k++) {
    const [t, d, o] = rng.pick(cands);
    const ox = G.x(o), oy = G.y(o);
    let x, y;
    if (d === 0 || d === 2) { x = ox - rng.int(1, Math.max(1, spec.w - 2)); y = d === 0 ? oy - spec.h + 1 : oy; }
    else { y = oy - rng.int(1, Math.max(1, spec.h - 2)); x = d === 3 ? ox - spec.w + 1 : ox; }
    if (!canPlace(C, spec, x, y, (q) => G.region[q] === partner.id, opts.bounds)) continue;
    const room = stampRoom(C, spec, x, y, opts.extra);
    const slots = sharedDoorSlots(C, room, partner).filter(s => s.q >= (opts.minQ || 1) && (!opts.slotOk || opts.slotOk(s)));
    if (!slots.length) { unstamp(C, room); continue; }
    slots.sort((p, q) => q.q - p.q);
    const top = slots.filter(s => s.q === slots[0].q);
    return { room, slot: rng.pick(top) };
  }
  return null;
}

export function unstamp(C, room) {
  const G = C.G;
  for (const i of G.tilesOf(room.id)) G.clearTile(i);
  room.dead = true; room.keyed = false; room.node = false;
  const k = C.rooms.indexOf(room);
  if (k >= 0) C.rooms.splice(k, 1);
}

// ---------------------------------------------------------------------------------------------
// Door slots and routing

/**
 * Door slots on the outside of a region: {t (inside tile), d, o (outside cell), q}.
 * Only cells a corridor may occupy count as outside (empty and not blocked, or corridor).
 */
export function slotsOf(C, r) {
  const G = C.G;
  const out = [];
  const tiles = G.tilesOf(r.id);
  let doors = 0;
  for (const t of tiles) doors += G.doorCount(t);
  if (r.maxDoors !== undefined && doors >= r.maxDoors) return out;
  for (const t of tiles) {
    if (G.kind[t] !== KIND.FLOOR || G.hasDoor(t)) continue;
    if (r.slotFilter && !r.slotFilter(t)) continue;
    for (let d = 0; d < 4; d++) {
      const o = G.nb(t, d);
      if (o < 0) continue;
      const empty = G.kind[o] === KIND.VOID && !G.blocked[o];
      if (!empty && G.region[o] !== PENDING) continue;
      if (G.doorCount(o) >= 2) continue;
      const q = r.type === 'room' || r.cornerRule ? doorSpot(G, t, d) : 2;
      if (!q) continue;
      if (doorBeside(G, G.door, t, d)) continue;
      out.push({ t, d, o, q });
    }
  }
  return out;
}

/** Outside cells of the region's existing doors (corridor tiles a new path may end on). */
function doorCells(C, r) {
  const G = C.G;
  const out = [];
  for (const t of G.tilesOf(r.id)) for (let d = 0; d < 4; d++) {
    if (!G.door[t * 4 + d]) continue;
    const o = G.nb(t, d);
    if (o >= 0 && G.region[o] === PENDING) out.push(o);
  }
  return out;
}

export function routeParams(C, loop) {
  const c = C.S.corridors;
  return {
    noise: C.noise,
    noiseW: [0.15, 1.6, 3.2][c],
    turn: [5, 1.2, 0.25][c],
    reuse: loop ? 1.8 : [0.45, 0.6, 0.9][c],
    adjCorr: 3.5,
    adjRoom: [0.6, 0.35, 0.2][c],
  };
}

function commitDoor(C, slot, type) {
  C.G.setDoor(slot.t, slot.d, type || EDGE.DOOR);
}

/**
 * Join region a to region b (or to `goalCells` when given) with a corridor.
 * @returns {boolean}
 */
export function connect(C, a, b, opts = {}) {
  const { G, rng } = C;
  const startSlots = slotsOf(C, a);
  const starts = [];
  const startBy = new Map();
  for (const s of startSlots) {
    const cost = (s.q === 2 ? 0 : 0.9) + rng.next() * 0.7;
    const prev = startBy.get(s.o);
    if (!prev || cost < prev.cost) startBy.set(s.o, { ...s, cost });
  }
  for (const o of doorCells(C, a)) startBy.set(o, { o, cost: 0, reuse: true, d: 4 });
  for (const s of startBy.values()) starts.push({ tile: s.o, dir: s.d, cost: s.cost });
  if (!starts.length) return false;

  const goal = new Uint8Array(G.n);
  const goalSlots = new Map();
  if (b) {
    for (const s of slotsOf(C, b)) {
      const prev = goalSlots.get(s.o);
      if (!prev || s.q > prev.q) goalSlots.set(s.o, s);
      goal[s.o] = 1;
    }
    for (const o of doorCells(C, b)) { goal[o] = 1; goalSlots.set(o, { reuse: true }); }
  }
  if (opts.goalCells) for (const o of opts.goalCells) { goal[o] = 1; if (!goalSlots.has(o)) goalSlots.set(o, { reuse: true }); }
  // A start cell that is also a goal would make a zero-length "corridor"; that is fine only when
  // it really is a fresh cell between two facing doors.
  const P = { ...routeParams(C, opts.loop), ...(opts.params || {}) };
  if (opts.passable || C.passable) P.passable = opts.passable || C.passable;
  const path = findPath(G, starts, goal, P);
  if (!path) return false;
  const s = startBy.get(path[0]);
  const e = goalSlots.get(path[path.length - 1]);
  let fresh = 0;
  for (const i of path) if (G.region[i] !== PENDING) fresh++;
  const newDoors = (s.reuse ? 0 : 1) + (e && !e.reuse ? 1 : 0);
  if (opts.loop) {
    if (newDoors === 0 && fresh < 3) return false;
    if (opts.maxLen && path.length > opts.maxLen) return false;
  }
  for (const i of path) if (G.region[i] !== PENDING) { G.kind[i] = KIND.FLOOR; G.region[i] = PENDING; G.level[i] = 0; }
  // Re-check door rules at commit time: the path itself may have changed what is outside.
  if (!s.reuse) commitDoor(C, s, opts.doorType);
  if (e && !e.reuse) {
    if (G.hasDoor(e.t) || doorBeside(G, G.door, e.t, e.d)) {
      // Rare clash with the start door (both rooms share the cell): fall back to any other slot.
      const alt = slotsOf(C, b).find(q => q.o === path[path.length - 1]);
      if (alt) commitDoor(C, alt, opts.doorType);
    } else commitDoor(C, e, opts.doorType);
  }
  return true;
}

/** Connect two touching regions with a direct door. */
export function directDoor(C, ra, rb, type) {
  const slots = sharedDoorSlots(C, ra, rb);
  if (!slots.length) return false;
  slots.sort((p, q) => q.q - p.q);
  const top = slots.filter(s => s.q === slots[0].q);
  const s = C.rng.pick(top);
  C.G.setDoor(s.t, s.d, type || EDGE.DOOR);
  return true;
}

// ---------------------------------------------------------------------------------------------
// Graph of connections

export function centerOf(r) {
  return { x: (r.box.x0 + r.box.x1) / 2, y: (r.box.y0 + r.box.y1) / 2 };
}

export function pairDist(a, b) {
  const g = boxGap(a.box, b.box);
  const ca = centerOf(a), cb = centerOf(b);
  return g * 1.5 + (Math.abs(ca.x - cb.x) + Math.abs(ca.y - cb.y)) * 0.35;
}

/**
 * Minimum spanning tree plus extra loop edges over the node regions.
 * `pre` lists pairs already joined (abutting doors).
 */
export function planEdges(C, nodes, pre, loopCount) {
  const { rng } = C;
  const n = nodes.length;
  const parent = nodes.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const idx = new Map(nodes.map((r, i) => [r.id, i]));
  const adj = nodes.map(() => []);
  for (const [a, b] of pre) {
    const ia = idx.get(a.id), ib = idx.get(b.id);
    if (ia === undefined || ib === undefined) continue;
    parent[find(ia)] = find(ib);
    adj[ia].push(ib); adj[ib].push(ia);
  }
  const pairs = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const w = nodes[i].noLink || nodes[j].noLink ? 1e9 : pairDist(nodes[i], nodes[j]) * (0.9 + rng.next() * 0.25);
    pairs.push([w, i, j]);
  }
  pairs.sort((p, q) => p[0] - q[0]);
  const tree = [];
  for (const [w, i, j] of pairs) {
    if (w >= 1e9) continue;
    const a = find(i), b = find(j);
    if (a === b) continue;
    parent[a] = b;
    tree.push([nodes[i], nodes[j]]);
    adj[i].push(j); adj[j].push(i);
  }
  // Loops: prefer short pairs whose tree distance is long, so each loop is a real alternative route.
  const hops = (s, t) => {
    const dist = new Array(n).fill(-1); dist[s] = 0; const q = [s];
    while (q.length) { const u = q.shift(); if (u === t) return dist[u]; for (const v of adj[u]) if (dist[v] < 0) { dist[v] = dist[u] + 1; q.push(v); } }
    return 99;
  };
  const cand = [];
  for (const [w, i, j] of pairs) {
    if (w >= 1e9 || nodes[i].noLoop || nodes[j].noLoop) continue;
    const h = hops(i, j);
    if (h < 3) continue;
    cand.push([w - Math.min(h, 6) * 1.2 + rng.next() * 2, i, j]);
  }
  cand.sort((p, q) => p[0] - q[0]);
  const loops = [];
  for (let k = 0; k < cand.length && loops.length < loopCount; k++) {
    const [, i, j] = cand[k];
    if (cand[k][0] > 14) break;
    loops.push([nodes[i], nodes[j]]);
    adj[i].push(j); adj[j].push(i);
  }
  return { tree, loops };
}

// ---------------------------------------------------------------------------------------------
// Dead ends and vaults

/** Extend a dead-end corridor from an existing corridor tile. Returns the spur tiles. */
export function addSpur(C, opts = {}) {
  const { G, rng } = C;
  const corr = [];
  for (let i = 0; i < G.n; i++) if (G.region[i] === PENDING) corr.push(i);
  if (!corr.length) return null;
  // A spur may run along room walls but must not touch another corridor (it would merge).
  const free = (v, from) => {
    if (v < 0 || G.kind[v] !== KIND.VOID || G.blocked[v]) return false;
    for (let d = 0; d < 4; d++) { const k = G.nb(v, d); if (k >= 0 && k !== from && G.region[k] === PENDING) return false; }
    return true;
  };
  for (let t = 0; t < 30; t++) {
    const c = rng.pick(corr);
    let dir = rng.int(0, 3);
    let cur = c;
    const tiles = [];
    const len = opts.len || rng.int(2, 5);
    for (let s = 0; s < len; s++) {
      if (s > 0 && rng.chance(opts.turn ?? 0.2)) dir = (dir + (rng.chance(0.5) ? 1 : 3)) & 3;
      let v = G.nb(cur, dir);
      if (!free(v, cur)) {
        if (s === 0) break;
        const nd = (dir + (rng.chance(0.5) ? 1 : 3)) & 3;
        v = G.nb(cur, nd);
        if (!free(v, cur)) break;
        dir = nd;
      }
      G.kind[v] = KIND.FLOOR; G.region[v] = PENDING; G.level[v] = 0;
      tiles.push(v); cur = v;
    }
    if (tiles.length >= (opts.minLen || 2)) return { tiles, end: cur, dir };
    for (const v of tiles) G.clearTile(v);
  }
  return null;
}

/**
 * Put a small room at the end of a corridor spur (or against a room) behind a door of the given
 * type. Used for secret vaults.
 */
export function vaultAtSpur(C, spur, doorType, extra = {}) {
  const { G, rng } = C;
  const e = spur.end, d = spur.dir;
  const specs = rng.shuffle([[2, 2], [2, 3], [3, 2], [3, 3]]);
  for (const [w, h] of specs) {
    const spec = makeShape('rect', w, h, rng);
    spec.tags = []; spec.cls = 'small';
    const fx = G.x(e) + DX[d], fy = G.y(e) + DY[d];
    // Slide the room sideways so the door tile f sits on a wall facing the spur end.
    for (let off = 0; off < (d === 0 || d === 2 ? w : h); off++) {
      let x, y;
      if (d === 0) { y = fy - h + 1; x = fx - off; }
      else if (d === 2) { y = fy; x = fx - off; }
      else if (d === 1) { x = fx; y = fy - off; }
      else { x = fx - w + 1; y = fy - off; }
      if (!canPlace(C, spec, x, y, (k) => k === e)) continue;
      const room = stampRoom(C, spec, x, y, extra);
      const f = G.at(fx, fy);
      if (G.region[f] !== room.id || !doorSpot(G, f, OPP[d])) { unstamp(C, room); continue; }
      G.setDoor(f, OPP[d], doorType);
      return room;
    }
  }
  return null;
}

/** Connected components of pending corridor tiles become corridor regions. */
export function resolveCorridors(C) {
  const G = C.G;
  const seen = new Uint8Array(G.n);
  for (let i = 0; i < G.n; i++) {
    if (G.region[i] !== PENDING || seen[i]) continue;
    const r = G.addRegion('corridor', 'passage', { keyed: false });
    const stack = [i]; seen[i] = 1;
    const tiles = [];
    while (stack.length) {
      const u = stack.pop(); tiles.push(u);
      for (let d = 0; d < 4; d++) {
        const v = G.nb(u, d);
        if (v >= 0 && !seen[v] && G.region[v] === PENDING) { seen[v] = 1; stack.push(v); }
      }
    }
    for (const u of tiles) G.region[u] = r.id;
  }
}

/**
 * Make sure every room is reachable from the entrance: reconnect stragglers, and as a last resort
 * remove them (and any corridor fragment that leads nowhere).
 */
export function ensureConnected(C) {
  const G = C.G;
  for (let pass = 0; pass < 3; pass++) {
    const dist = G.distances(true);
    const lost = C.rooms.filter(r => !r.dead && r.node !== false && !G.tilesOf(r.id).some(t => dist[t] >= 0));
    if (!lost.length) break;
    const reachedCorr = [];
    for (let i = 0; i < G.n; i++) if (dist[i] >= 0 && G.region[i] === PENDING) reachedCorr.push(i);
    const reachedRooms = C.rooms.filter(r => !r.dead && G.tilesOf(r.id).some(t => dist[t] >= 0));
    for (const r of lost) {
      let ok = false;
      const targets = reachedRooms.slice().sort((p, q) => pairDist(r, p) - pairDist(r, q)).slice(0, 4);
      for (const t of targets) { if (connect(C, r, t, { goalCells: reachedCorr })) { ok = true; break; } }
      if (!ok && pass === 2) unstamp(C, r);
    }
  }
  // Drop corridor fragments that nothing reaches.
  const dist = G.distances(true);
  for (let i = 0; i < G.n; i++) if (G.kind[i] !== KIND.VOID && dist[i] < 0 && G.region[i] === PENDING) G.clearTile(i);
  for (const r of C.rooms.slice()) if (!G.tilesOf(r.id).some(t => dist[t] >= 0)) unstamp(C, r);
}
