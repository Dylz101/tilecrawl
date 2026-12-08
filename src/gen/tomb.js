// Tomb: planned architecture mirrored about a central north-south axis. A vestibule on the
// south edge opens onto a long processional hall that ends in the sepulchre; burial chambers
// open off the hall and off short passages; secret vaults hide behind them.
// The grid's last column is left empty so the axis is a tile column (odd width), which lets
// doors and passages sit exactly on the axis.
import { KIND, EDGE, N, E, S, W, OPP } from '../shared/constants.js';
import { makeShape } from './shapes.js';
import { PENDING } from './grid.js';
import { roomSpec, roomSpecs, placeRoom, abutAt, stampRoom, canPlace, directDoor, resolveCorridors } from './rooms.js';
import { connectAll, deadEndsAndVaults, roomHazards, roomElevation, countOf } from './post.js';
import { raiseRegion, addStrip, flood, addPool } from './features.js';
import { minKeyed } from '../styles/layout.js';

export function planTomb(C) {
  const { G, rng, P, S: st } = C;
  const { w, h } = G;
  const a = w / 2 - 1;                        // axis column
  const mir = (i) => G.y(i) * w + (2 * a - G.x(i));
  C.bounds = { x0: 0, y0: 0, x1: a - 2, y1: h - 1 };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = G.at(x, y);
    if (x === w - 1) G.blocked[i] = 2;
    else if (x === a - 1 || x > a) G.blocked[i] = 1;
  }
  G.stairOk = (t, d) => !(G.x(t) === a && (d === E || d === W));

  const wide = st.size >= 2;
  const centred = (shape, cw, ch, y, extra) => {
    const spec = makeShape(shape, cw, ch, rng);
    spec.tags = []; spec.cls = cw * ch > 16 ? 'large' : 'medium';
    const x = a - (cw - 1) / 2;
    const all = { x0: 0, y0: 0, x1: w - 2, y1: h - 1 };
    if (!canPlace(C, spec, x, y, (k) => G.region[k] >= 0 && G.regions[G.region[k]].centred, all)) return null;
    return stampRoom(C, spec, x, y, { centred: true, ...extra });
  };
  // Vestibule on the south border with the entrance on the axis.
  const vw = wide ? 5 : 3, vh = st.size === 0 ? 2 : rng.int(2, 3);
  const vest = centred('rect', vw, vh, h - vh);
  if (!vest) throw new Error('no vestibule');
  G.entrance = { tx: a, ty: h - 1, dir: S, type: rng.chance(P.entranceTypes.door) ? EDGE.DOOR : EDGE.ARCH };
  C.entRoom = vest;
  // Sepulchre at the north end.
  const ew = wide ? rng.pick([5, 7]) : (st.size === 0 ? 3 : rng.pick([3, 5])), eh = st.size === 0 ? 2 : rng.int(3, Math.min(4, Math.floor(h / 4)));
  const ey = st.size === 0 ? 0 : rng.int(0, 1);
  const endShape = ew >= 5 && eh >= 4 ? rng.pick(['rect', 'octagon', 'cross']) : 'rect';
  const end = centred(endShape, ew, eh, ey, { roleHint: 'throne', addTags: ['sepulchre'] });
  if (!end) throw new Error('no sepulchre');
  // Processional hall between them, abutting both with doors on the axis. Larger maps may break
  // it with a crossing (transept) room in the middle.
  const hw = wide ? 5 : 3;
  const hy0 = ey + eh + (rng.chance(0.4) ? 1 : 0), hy1 = h - vh - 1 - (rng.chance(0.3) ? 1 : 0);
  const halls = [];
  if (st.size >= 2 && hy1 - hy0 >= 9 && rng.chance(0.7)) {
    const cy = Math.floor((hy0 + hy1) / 2) - 1;
    const crossW = hw + 4, crossH = 3;
    const h1 = centred('rect', hw, cy - hy0, hy0, { roleHint: 'hall', addTags: ['processional', 'pillared'] });
    const cr = centred('cross', crossW, crossW >= 5 ? 5 : 3, cy - 1, { addTags: ['transept'] }) || centred('rect', hw + 2, crossH, cy, { addTags: ['transept'] });
    const top = cr ? cr.box.y1 + 1 : cy + crossH;
    const h2 = centred('rect', hw, hy1 - top + 1, top, { roleHint: 'hall', addTags: ['processional', 'pillared'] });
    if (h1 && cr && h2) halls.push(h1, cr, h2);
    else throw new Error('no hall');
  } else {
    const hall = centred('rect', hw, hy1 - hy0 + 1, hy0, { roleHint: 'hall', addTags: ['processional', 'pillared'] });
    if (!hall) throw new Error('no hall');
    halls.push(hall);
  }
  // Join the spine: direct doors on the axis where rooms touch, otherwise a short axis passage.
  const spine = [end, ...halls, vest];
  for (let k = 0; k + 1 < spine.length; k++) joinOnAxis(C, spine[k], spine[k + 1], a);

  // Side chambers on the west half (mirrored later).
  const need = minKeyed(st.size, st.density);
  const pairs = Math.max(Math.ceil((need - spine.length) / 2), Math.round(P.roomCount[st.size] * [0.7, 1, 1.35][st.density]));
  const specs = roomSpecs(C, pairs);
  const partners = [...halls, end, vest];
  for (const spec of specs) {
    let done = false;
    if (rng.chance(0.6)) {
      const partner = rng.weighted(partners, partners.map(r => (r.tags.includes('processional') ? 3 : 1)));
      const res = abutAt(C, spec, partner, { minQ: 2, extra: { left: true, roleHint: rng.chance(0.6) ? 'crypt' : undefined } });
      if (res) { G.setDoor(res.slot.t, res.slot.d, EDGE.DOOR); done = true; }
    }
    if (!done) placeRoom(C, spec, { extra: { left: true } });
  }
  // Corridors may only use the west half or the axis column itself (blocked cells excluded).
  C.passable = (i) => (G.kind[i] === KIND.VOID ? !G.blocked[i] : G.region[i] === PENDING);
  connectAll(C, []);
  deadEndsAndVaults(C, countOf(rng, P.secretVaults[st.size] * [0.6, 0.85, 1][st.density] + 0.3));
  for (const r of C.rooms) if (!r.centred) r.left = true;

  // Mirror everything east and resolve corridors on the full map.
  const twin = new Map();
  const sym = () => mirror(C, a, mir, twin);
  sym();
  resolveCorridors(C);
  for (let i = 0; i < G.n; i++) {
    const x = G.x(i);
    if (x >= a || G.region[i] < 0) continue;
    const r = G.region[i], m = G.region[mir(i)];
    if (!twin.has(r) && m >= 0) twin.set(r, m);
  }
  for (const r of G.regions) if (r.type === 'corridor' && !twin.has(r.id)) twin.set(r.id, r.id);
  G.sym = sym;

  // Reflecting pools flank the processional path.
  const hz = st.hazards;
  if (hz > 0) for (const hall of halls) if (hall.tags.includes('processional')) hallPools(C, hall, a, hz);
  roomHazards(C, { skip: (r) => !r.left });
  if (hz === 2) addPool(C, end, C.P.liquid, 3);
  // Elevation: the sepulchre stands raised above the hall; side chambers too.
  if (st.elevation > 0) {
    const k = st.elevation === 2 && rng.chance(0.5) ? 2 : 1;
    if (!raiseRegion(C, end, k) && k === 2) raiseRegion(C, end, 1);
    if (st.elevation === 2 || rng.chance(0.5)) addStrip(C, end, 'dais');
  }
  roomElevation(C, { skip: (r) => !r.left });
  sym();
  G.sym = null;
  // Door types are chosen later (roles); make the east side copy the west side's choices.
  C.mirrorDoors = (doors) => {
    const key = (x, y, d) => `${x},${y},${d}`;
    const byKey = new Map(doors.map(dr => [key(dr.tx, dr.ty, dr.dir), dr]));
    for (const dr of doors) {
      if (dr.tx >= a || dr.b < 0) continue;
      const md = dr.dir === E ? W : dr.dir === W ? E : dr.dir;
      const m = byKey.get(key(2 * a - dr.tx, dr.ty, md));
      if (m) { m.type = dr.type; m.locked = dr.locked; }
    }
  };
  // Twins carry the same tags as their originals.
  for (const r of C.rooms) if (r.left && twin.has(r.id)) {
    const t = G.regions[twin.get(r.id)];
    if (t && t !== r) { t.tags = [...r.tags]; t.roleHint = r.roleHint; t.box = r.box; t.cls = r.cls; }
  }
}

function joinOnAxis(C, upper, lower, a) {
  const { G, rng } = C;
  const top = G.at(a, upper.box.y1), bot = G.at(a, lower.box.y0);
  const type = rng.chance(0.7) ? EDGE.ARCH : EDGE.DOOR;
  if (G.y(bot) === G.y(top) + 1) { G.setDoor(top, S, type); return; }
  // Short passage along the axis.
  for (let y = upper.box.y1 + 1; y < lower.box.y0; y++) {
    const i = G.at(a, y);
    G.kind[i] = KIND.FLOOR; G.region[i] = PENDING;
  }
  G.setDoor(top, S, type);
  G.setDoor(bot, N, rng.chance(0.5) ? type : EDGE.DOOR);
}

/** Copy the west half onto the east half (tiles, regions via twins, doors). */
function mirror(C, a, mir, twin) {
  const { G } = C;
  const { w, h } = G;
  // Fresh twins for west-half regions that have none yet (rooms are created before mirroring).
  for (let i = 0; i < G.n; i++) {
    const x = G.x(i);
    if (x >= a) continue;
    const r = G.region[i];
    if (r >= 0 && !twin.has(r)) {
      const src = G.regions[r];
      if (src.centred) { twin.set(r, r); continue; }
      const t = G.addRegion(src.type, src.shape, { keyed: src.keyed, twinOf: r, roleHint: src.roleHint });
      t.tags = [...src.tags];
      twin.set(r, t.id);
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = a + 1; x < w; x++) {
      const i = y * w + x;
      for (let d = 0; d < 4; d++) { G.door[i * 4 + d] = 0; G.locked[i * 4 + d] = 0; }
    }
    const ai = y * w + a;
    G.door[ai * 4 + E] = 0; G.locked[ai * 4 + E] = 0;
    for (let x = 0; x < a; x++) {
      const i = y * w + x, j = mir(i);
      G.kind[j] = G.kind[i]; G.level[j] = G.level[i]; G.liquid[j] = G.liquid[i];
      let ax = G.aux[i];
      if (G.kind[i] === KIND.STAIRS && (ax === E || ax === W)) ax = OPP[ax];
      G.aux[j] = ax;
      const r = G.region[i];
      G.region[j] = r >= 0 ? twin.get(r) : r;
    }
    G.region[y * w + w - 1] = -1; G.kind[y * w + w - 1] = KIND.VOID;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x <= a; x++) {
    const i = y * w + x;
    for (let d = 0; d < 4; d++) {
      const t = G.door[i * 4 + d];
      if (!t) continue;
      if (x === a && d !== W) continue;
      const md = d === E ? W : d === W ? E : d;
      const j = mir(i);
      const lk = G.locked[i * 4 + d];
      G.setDoor(j, md, t, !!lk);
    }
  }
}

/** Two channels of still water either side of the hall's centre line, crossed by bridges. */
function hallPools(C, hall, a, hz) {
  const { G, rng } = C;
  const b = hall.box;
  const hw = b.x1 - b.x0 + 1, len = b.y1 - b.y0 + 1;
  if (len < 4) return;
  const col = hw >= 5 ? a - 1 : (hw === 3 && hz === 2 && len >= 5 ? -1 : -1);
  if (col < 0) return;
  const tiles = [];
  const y0 = b.y0 + 1, y1 = b.y1 - 1;
  for (let y = y0; y <= y1; y++) tiles.push(G.at(col, y));
  if (tiles.some(i => G.region[i] !== hall.id || G.kind[i] !== KIND.FLOOR)) return;
  const snap = G.snapshot();
  for (const i of tiles) { G.kind[i] = KIND.LIQUID; G.liquid[i] = C.P.liquid; }
  const nb = Math.max(1, Math.round((y1 - y0 + 1) / (hz === 2 ? 5 : 3)));
  for (let k = 0; k < nb; k++) {
    const y = y0 + Math.round(((k + 0.5) * (y1 - y0 + 1)) / nb - 0.5);
    const i = G.at(col, Math.max(y0, Math.min(y1, y)));
    G.kind[i] = KIND.BRIDGE; G.aux[i] = 1;
  }
  if (!G.allReachable()) { G.restore(snap); return; }
  hall.tags.push('channel');
}
