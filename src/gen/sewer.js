// Sewer: a skeleton of 3-wide main tunnels (sludge channel in the middle, walkways on both
// sides, bridges across, junction sumps) with cisterns and side rooms reached by 1-wide side
// tunnels that join the walkways through arches and grates.
import { KIND, EDGE } from '../shared/constants.js';
import { roomSpecs, roomSpec, placeRoom, abutAt, resolveCorridors, sharedDoorSlots, directDoor } from './rooms.js';
import { placeEntranceRoom, connectAll, deadEndsAndVaults, roomHazards, roomElevation, countOf } from './post.js';
import { addPool } from './features.js';
import { makeShape } from './shapes.js';
import { minKeyed } from '../styles/layout.js';
import { PENDING } from './grid.js';

export function planSewer(C) {
  const { G, rng, P, S } = C;
  const { w, h } = G;
  const main = G.addRegion('corridor', 'passage', { keyed: false, node: true, cornerRule: true, noLoop: false });
  main.tags.push('main');
  const mains = layoutMains(C);
  // Walkways first, then channels on top, so that crossing channels cut the walkways.
  const walk = new Uint8Array(G.n), chan = new Uint8Array(G.n);
  for (const m of mains) {
    for (let a = m.a; a <= m.b; a++) for (const off of [0, 2]) {
      const i = m.axis === 'h' ? G.at(a, m.p + off) : G.at(m.p + off, a);
      if (i >= 0) walk[i] = 1;
    }
    for (let a = m.ca; a <= m.cb; a++) {
      const i = m.axis === 'h' ? G.at(a, m.p + 1) : G.at(m.p + 1, a);
      if (i >= 0) chan[i] = 1;
    }
  }
  const mainTiles = [];
  for (let i = 0; i < G.n; i++) if (walk[i] || chan[i]) mainTiles.push(i);
  G.paint(mainTiles, main.id);
  for (let i = 0; i < G.n; i++) if (chan[i]) { G.kind[i] = KIND.LIQUID; G.liquid[i] = P.liquid; }
  // Junction bridges: where a channel cuts a walkway, carry the walkway over it.
  for (let i = 0; i < G.n; i++) {
    if (!(chan[i] && walk[i])) continue;
    for (const [axis, d1, d2] of [[1, 1, 3], [0, 0, 2]]) {
      const a = G.nb(i, d1), b = G.nb(i, d2);
      const sa = G.nb(i, (d1 + 1) & 3), sb = G.nb(i, (d1 + 3) & 3);
      if (a >= 0 && b >= 0 && G.kind[a] === KIND.FLOOR && G.kind[b] === KIND.FLOOR && G.region[a] === main.id && G.region[b] === main.id &&
          (sa < 0 || G.kind[sa] !== KIND.FLOOR) && (sb < 0 || G.kind[sb] !== KIND.FLOOR)) {
        G.kind[i] = KIND.BRIDGE; G.aux[i] = axis; break;
      }
    }
  }
  // Crossing bridges along each tunnel, every few tiles, away from junctions and the border.
  for (const m of mains) {
    let next = m.ca + rng.int(2, 4);
    for (let a = m.ca + 1; a < m.cb; a++) {
      if (a < next) continue;
      const i = m.axis === 'h' ? G.at(a, m.p + 1) : G.at(m.p + 1, a);
      const s1 = m.axis === 'h' ? G.at(a, m.p) : G.at(m.p, a), s2 = m.axis === 'h' ? G.at(a, m.p + 2) : G.at(m.p + 2, a);
      const before = m.axis === 'h' ? G.at(a - 1, m.p + 1) : G.at(m.p + 1, a - 1);
      const after = m.axis === 'h' ? G.at(a + 1, m.p + 1) : G.at(m.p + 1, a + 1);
      const ok = G.kind[i] === KIND.LIQUID && G.kind[s1] === KIND.FLOOR && G.kind[s2] === KIND.FLOOR &&
        before >= 0 && after >= 0 && G.kind[before] === KIND.LIQUID && G.kind[after] === KIND.LIQUID &&
        a > 0 && a < (m.axis === 'h' ? w - 1 : h - 1);
      if (!ok) continue;
      G.kind[i] = KIND.BRIDGE; G.aux[i] = m.axis === 'h' ? 0 : 1;
      next = a + rng.int(4, 6);
    }
  }
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (const i of mainTiles) { x0 = Math.min(x0, G.x(i)); x1 = Math.max(x1, G.x(i)); y0 = Math.min(y0, G.y(i)); y1 = Math.max(y1, G.y(i)); }
  main.box = { x0, y0, x1, y1 };
  // Doors onto the main tunnel only from plain walkway tiles.
  main.slotFilter = (t) => G.kind[t] === KIND.FLOOR;

  // Rooms: an access chamber on the border, cisterns, side chambers.
  const need = minKeyed(S.size, S.density);
  const target = Math.max(need + 1, Math.round(P.roomCount[S.size] * [0.75, 1, 1.25][S.density]));
  const specs = roomSpecs(C, target);
  let ei = specs.findIndex(s => s.cls !== 'large');
  if (ei < 0) ei = specs.length - 1;
  const entSpec = specs.splice(ei, 1)[0];
  if (!placeEntranceRoom(C, entSpec) && !placeEntranceRoom(C, entSpec, { allow: (k) => G.region[k] === main.id })) throw new Error('no entrance room');
  if (sharedDoorSlots(C, C.entRoom, main).length) directDoor(C, C.entRoom, main, EDGE.ARCH);
  const nCis = Math.max(S.hazards > 0 ? 1 : 0, Math.round(target * P.cisterns[S.hazards]));
  let cisterns = 0;
  for (const spec of specs) {
    if (cisterns < nCis && !(spec.w < 3 || spec.h < 3) || (cisterns < nCis && rng.chance(0.5))) {
      // A cistern needs a floor ring around its pool: at least 3x3, bigger when flooding is heavy.
      if (spec.w < 3 || spec.h < 3) Object.assign(spec, makeShape(rng.pick(['rect', 'octagon']), S.hazards === 2 ? 4 : 3, S.hazards === 2 ? 4 : 3, rng), { tags: [] });
      spec.tags.push('cistern'); cisterns++;
    }
    if (rng.chance(P.abut[S.density])) {
      const res = abutAt(C, spec, main, { minQ: 2 });
      if (res) { G.setDoor(res.slot.t, res.slot.d, rng.chance(0.6) ? EDGE.ARCH : EDGE.GATE); continue; }
    }
    if (!placeRoom(C, spec)) {
      const res = abutAt(C, spec, main, { minQ: 1 });
      if (res) { G.setDoor(res.slot.t, res.slot.d, rng.chance(0.6) ? EDGE.ARCH : EDGE.GATE); continue; }
      for (let t = 0; t < 2; t++) if (placeRoom(C, roomSpec(C, 'small'))) break;
    }
  }
  connectAll(C, [], [main]);
  deadEndsAndVaults(C, countOf(rng, P.secretVaults[S.size] * [0.6, 0.85, 1][S.density] + 0.2));
  // Side tunnels meet the main tunnel walkways through arches or grates.
  for (const t of main.tilesGen || G.tilesOf(main.id)) for (let d = 0; d < 4; d++) {
    if (G.door[t * 4 + d] === EDGE.DOOR) G.setDoor(t, d, rng.chance(0.55) ? EDGE.ARCH : EDGE.GATE);
  }
  resolveCorridors(C);
  // Cisterns hold a central pool.
  for (const r of C.rooms) {
    if (!r.tags.includes('cistern')) continue;
    const ok = addPool(C, r, P.liquid, S.hazards === 2 ? 4 : 3);
    r.tags = r.tags.filter(t => t !== 'pool');
    if (!ok) r.tags = r.tags.filter(t => t !== 'cistern');
  }
  roomHazards(C, { skip: (r) => r.tags.includes('cistern'), pools: [0, 0.1, 0.35][S.hazards] });
  roomElevation(C);
}

/** Choose main tunnel lines: {axis, p (first row/col), a..b walkway extent, ca..cb channel extent}. */
function layoutMains(C) {
  const { G, rng, P, S } = C;
  const { w, h } = G;
  let n = P.mains[S.size];
  if (S.density === 0 && S.size >= 3) n--;
  if (S.density === 2 && S.size >= 1) n++;
  const mains = [];
  // Small maps run the trunk across the short side so tunnels do not swallow the grid.
  const horizontalFirst = S.size <= 2 ? false : rng.chance(0.6);
  const mid = (len) => rng.int(Math.max(2, Math.floor(len * 0.3)), Math.max(2, Math.ceil(len * 0.62) - 3));
  const first = horizontalFirst ? { axis: 'h', p: mid(h), a: 0, b: w - 1 } : { axis: 'v', p: mid(w), a: 0, b: h - 1 };
  first.ca = first.a; first.cb = first.b;
  mains.push(first);
  if (n >= 2) {
    // Perpendicular branch: a T off the first main (small maps) or a full crossing.
    const axis = first.axis === 'h' ? 'v' : 'h';
    const len = axis === 'v' ? w : h, span = axis === 'v' ? h : w;
    const p = rng.int(Math.max(2, Math.floor(len * 0.28)), Math.min(len - 5, Math.ceil(len * 0.7) - 3));
    const full = S.size >= 3 && rng.chance(0.6);
    let m;
    if (full) m = { axis, p, a: 0, b: span - 1, ca: 0, cb: span - 1 };
    else if (rng.chance(0.5)) m = { axis, p, a: 0, b: first.p, ca: 0, cb: first.p + 1 };
    else m = { axis, p, a: first.p + 2, b: span - 1, ca: first.p + 1, cb: span - 1 };
    mains.push(m);
  }
  if (n >= 3) {
    // A second line parallel to the first, joined to the branch, leaving room between them.
    const len = first.axis === 'h' ? h : w, span = first.axis === 'h' ? w : h;
    const br = mains[1];
    const opts = [];
    for (let p = 1; p <= len - 4; p++) if (Math.abs(p - first.p) >= 7) opts.push(p);
    if (opts.length) {
      const p = rng.pick(opts);
      const reachesBranch = br.ca <= p + 1 && br.cb >= p + 1;
      let m;
      if (reachesBranch) {
        if (rng.chance(0.5)) m = { axis: first.axis, p, a: 0, b: br.p + 2, ca: 0, cb: br.p + 1 };
        else m = { axis: first.axis, p, a: br.p, b: span - 1, ca: br.p + 1, cb: span - 1 };
        if (rng.chance(0.35)) { m.a = 0; m.b = span - 1; m.ca = 0; m.cb = span - 1; }
        mains.push(m);
      }
    }
  }
  if (n >= 4) {
    const br = mains[1];
    const len = br.axis === 'v' ? w : h, span = br.axis === 'v' ? h : w;
    const opts = [];
    for (let p = 1; p <= len - 4; p++) if (Math.abs(p - br.p) >= 8) opts.push(p);
    if (opts.length) {
      const p = rng.pick(opts);
      const f = mains[0];
      if (rng.chance(0.5)) mains.push({ axis: br.axis, p, a: 0, b: f.p + 2, ca: 0, cb: f.p + 1 });
      else mains.push({ axis: br.axis, p, a: f.p, b: span - 1, ca: f.p + 1, cb: span - 1 });
    }
  }
  return mains;
}
