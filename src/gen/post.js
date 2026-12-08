// Steps shared by every rooms-method plan once rooms and corridors exist: dead ends, secret
// vaults, secret passages, liquids and elevation.
import { KIND, EDGE, N, E, S, W } from '../shared/constants.js';
import { isWalkable } from '../shared/dungeon.js';
import { PENDING } from './grid.js';
import { makeShape } from './shapes.js';
import { addSpur, vaultAtSpur, abutRoom, connect, planEdges, ensureConnected, pairDist, canPlace, stampRoom, unstamp } from './rooms.js';
import { addPool, addChannel, raiseRegion, addStrip } from './features.js';
import { doorSpot } from './doors.js';

const SIZE_F = [0.5, 1, 1.5, 2.2];

export function countOf(rng, expected) {
  const base = Math.floor(expected);
  return base + (rng.chance(expected - base) ? 1 : 0);
}

/** Place the entrance room against a border and open the entrance on that border. */
export function placeEntranceRoom(C, spec, opts = {}) {
  const { G, rng, P } = C;
  const sides = opts.sides || rng.shuffle([S, S, N, E, W]);
  for (const side of sides) {
    for (let t = 0; t < 25; t++) {
      let x, y;
      const b = C.bounds;
      if (side === S) { y = b.y1 - spec.h + 1; x = rng.int(b.x0 + 1, Math.max(b.x0 + 1, b.x1 - spec.w)); }
      else if (side === N) { y = b.y0; x = rng.int(b.x0 + 1, Math.max(b.x0 + 1, b.x1 - spec.w)); }
      else if (side === E) { x = b.x1 - spec.w + 1; y = rng.int(b.y0 + 1, Math.max(b.y0 + 1, b.y1 - spec.h)); }
      else { x = b.x0; y = rng.int(b.y0 + 1, Math.max(b.y0 + 1, b.y1 - spec.h)); }
      if (!canPlace(C, spec, x, y, opts.allow)) continue;
      const room = stampRoom(C, spec, x, y, opts.extra);
      const cands = [];
      for (const i of G.tilesOf(room.id)) {
        if (G.nb(i, side) >= 0) continue;
        const q = doorSpot(G, i, side);
        if (q) cands.push({ i, q });
      }
      if (!cands.length) { unstamp(C, room); continue; }
      const bestQ = Math.max(...cands.map(c => c.q));
      const top = cands.filter(c => c.q === bestQ);
      const pick = top[Math.floor(top.length / 2)];
      const type = rng.chance(P.entranceTypes.door) ? EDGE.DOOR : EDGE.ARCH;
      G.entrance = { tx: G.x(pick.i), ty: G.y(pick.i), dir: side, type };
      C.entRoom = room;
      return room;
    }
  }
  return null;
}

export function connectAll(C, pre, extraNodes = []) {
  const { rng, S: st } = C;
  const nodes = C.rooms.filter(r => r.node && !r.dead).concat(extraNodes);
  const lf = C.P.loops || [0.05, 0.16, 0.32];
  const loops = Math.round(nodes.length * lf[st.corridors]) + (C.P.loops ? 0 : [0, 0, 1][st.corridors]);
  const plan = planEdges(C, nodes, pre, loops);
  plan.tree.sort((p, q) => pairDist(p[0], p[1]) - pairDist(q[0], q[1]));
  for (const [a, b] of plan.tree) connect(C, a, b);
  for (const [a, b] of plan.loops) {
    const md = Math.abs((a.box.x0 + a.box.x1) / 2 - (b.box.x0 + b.box.x1) / 2) + Math.abs((a.box.y0 + a.box.y1) / 2 - (b.box.y0 + b.box.y1) / 2);
    connect(C, a, b, { loop: true, maxLen: Math.round(md * 1.8 + 6) });
  }
  ensureConnected(C);
}

/** Dead-end spurs, some ending in a secret vault, and vaults built against rooms. */
export function deadEndsAndVaults(C, vaultQuota) {
  const { G, rng, S: st, P } = C;
  const nRooms = C.rooms.length;
  const spurs = Math.round([0, 0.14, 0.45][st.corridors] * nRooms) + [0, 1, 2][st.corridors];
  let vaults = 0;
  for (let k = 0; k < spurs; k++) {
    const sp = addSpur(C, { turn: st.corridors === 2 ? 0.35 : 0.15, len: rng.int(2, st.corridors === 2 ? 6 : 4) });
    if (!sp) break;
    if (vaults < vaultQuota && rng.chance(0.5)) {
      if (vaultAtSpur(C, sp, EDGE.SECRET, { addTags: ['hidden'], maxDoors: 1, noLink: true })) vaults++;
    }
  }
  // Remaining vaults: a small room behind a secret door in an existing room's wall.
  for (let t = 0; t < 10 && vaults < vaultQuota; t++) {
    const partners = C.rooms.filter(r => !r.dead && r !== C.entRoom && r.type === 'room' && !r.tags.includes('hidden'));
    if (!partners.length) break;
    const partner = rng.pick(partners);
    const spec = makeShape('rect', rng.int(2, 3), rng.int(2, 3), rng);
    spec.tags = []; spec.cls = 'small';
    const res = abutRoom(C, spec, partner, { extra: { addTags: ['hidden'], maxDoors: 1 } });
    if (!res) continue;
    G.setDoor(res.slot.t, res.slot.d, EDGE.SECRET);
    vaults++;
  }
  // Secret passage: hide one door that is not needed to reach anything.
  if (rng.chance(P.secretPassage)) {
    const before = reachCount(G, false);
    const cands = [];
    for (let i = 0; i < G.n; i++) for (const d of [1, 2]) if (G.door[i * 4 + d] === EDGE.DOOR) cands.push([i, d]);
    rng.shuffle(cands);
    for (const [i, d] of cands.slice(0, 8)) {
      G.setDoor(i, d, EDGE.SECRET);
      if (reachCount(G, false) === before) break;
      G.setDoor(i, d, EDGE.DOOR);
    }
  }
}

function reachCount(G, secrets) {
  const dist = G.distances(secrets);
  let c = 0;
  for (let i = 0; i < G.n; i++) if (dist[i] >= 0) c++;
  return c;
}

/** Pools and channels in rooms. */
export function roomHazards(C, opts = {}) {
  const { rng, P, S: st } = C;
  const hz = st.hazards;
  const rooms = rng.shuffle(C.rooms.filter(r => !r.dead && r !== C.entRoom && r.type === 'room' && !(opts.skip && opts.skip(r))));
  const nPools = Math.round(rooms.length * (opts.pools ?? P.pools?.[hz] ?? 0));
  let made = 0;
  for (const r of rooms) {
    if (made >= nPools) break;
    if (addPool(C, r, P.liquid, r.box && Math.min(r.box.x1 - r.box.x0, r.box.y1 - r.box.y0) >= 5 ? 3 : 2)) made++;
  }
  const nCh = countOf(rng, (P.channels?.[hz] ?? 0) * SIZE_F[st.size]);
  made = 0;
  for (const r of rooms) {
    if (made >= nCh) break;
    if (r.tags.includes('pool')) continue;
    if (addChannel(C, r, P.liquid)) made++;
  }
}

/** Raised rooms, daises and galleries. */
export function roomElevation(C, opts = {}) {
  const { rng, P, S: st } = C;
  const ev = st.elevation;
  if (!ev) return;
  const rooms = C.rooms.filter(r => !r.dead && r !== C.entRoom && r.type === 'room' && !(opts.skip && opts.skip(r)));
  const order = rng.shuffle(rooms.slice());
  const nRaise = Math.max(ev === 2 ? 2 : 1, Math.round(rooms.length * P.raised[ev]));
  let made = 0;
  for (const r of order) {
    if (made >= nRaise) break;
    const k = ev === 2 && rng.chance(0.35) ? 2 : 1;
    if (raiseRegion(C, r, k) || (k === 2 && raiseRegion(C, r, 1))) made++;
  }
  const nDais = countOf(rng, (P.daises?.[ev] ?? 0) * SIZE_F[st.size]);
  made = 0;
  for (const r of order) {
    if (made >= nDais) break;
    if (r.tags.includes('dais') || r.tags.includes('gallery')) continue;
    if (addStrip(C, r, 'dais')) made++;
  }
  const nGal = countOf(rng, (P.galleries?.[ev] ?? 0) * SIZE_F[st.size]);
  made = 0;
  for (const r of order.slice().sort((a, b) => b.tilesGen.length - a.tilesGen.length)) {
    if (made >= nGal) break;
    if (r.tags.includes('dais') || r.tags.includes('gallery')) continue;
    if (addStrip(C, r, 'gallery')) made++;
  }
}
