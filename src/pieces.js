// Piece catalogue: turns a Dungeon into the physical modular pieces that build it. Pure (no DOM,
// no three.js); the 3D builder and the build list both read from here so the picture on screen
// and the shopping list can never disagree.
//
// Joinery rules (all distances in inches, see SPEC section 1):
// - Every non-void tile gets exactly one base piece: floor | stairs | basin (LIQUID and BRIDGE).
//   A base piece spans from its top surface down to level - SLAB; `riser` pieces (1 inch blocks,
//   one per elevation step) carry it down to the table, so raised tiles never float.
// - Walls are edge walls: one `wall` per (tile, dir) with EDGE.WALL, inside its own tile, full
//   2 inch length. Posts sit on grid vertices and swallow the wall ends, so walls never need
//   mitring and never meet face to face.
// - A vertex gets a `post` unless it is a clean straight joint (walls on the same sides of both
//   collinear arms, same height, no door). The post footprint is the bounding box of the wall
//   quadrants that touch the vertex, grown by POST_EPS (inner planes) or POST_EPS_BACK (edge line)
//   so its faces are never coplanar with a wall face. This caps convex corners (it fills the diagonal hole between the two walls),
//   concave corners, wall ends at ledges or openings, and door jambs.
// - A door edge (DOOR/SECRET/ARCH/GATE) is listed on both of its tiles but drawn once, as one
//   `door` piece centred on the edge line that spans the wall thickness of every side that has a
//   tile (one side for the entrance).
import { TILE, SLAB, ELEV, WALL_T, WALL_H, N, E, S, W, DX, DY, OPP, KIND, EDGE } from './shared/constants.js';
import { hashString } from './shared/rng.js';
import { LIQ } from './shared/dungeon.js';
import { PROPS } from './props/catalog.js';

export const POST_EPS = 0.004;         // post faces on a wall's inner plane stand this far proud (stone peaks reach the plane)
export const POST_EPS_BACK = 0.03;     // faces on the edge line clear the back faces' stones (they bulge 0.02 outward)
export const POST_CAP = 0.04;          // posts rise this far above the nominal top of the tallest wall they cap
export const CUT_KEEP = 0.4;           // cutaway leaves this much wall above the floor
export const BED_DEPTH = 0.38;         // liquid bed below the walking surface
export const SURFACE_DEPTH = { [LIQ.WATER]: 0.13, [LIQ.SLUDGE]: 0.21, [LIQ.LAVA]: 0.16, [LIQ.ICE]: 0.08, [LIQ.CHASM]: null };
export const STAIR_H_EXTRA = ELEV;     // walls on a stair tile are this much taller (they span both levels)
export const VARIANTS = 8;             // atlas variants per structural surface
const CAVE = new Set(['cavern', 'lava', 'ice']);

const isDoorEdge = e => e === EDGE.DOOR || e === EDGE.SECRET || e === EDGE.ARCH || e === EDGE.GATE;

/** Seeded uint32 per (seed, tile, kind): the only source of per-piece variety. */
function h32(seed, i, kind) { return hashString(`${seed}|${i}|${kind}`); }

function wallHeight(d, i) { return WALL_H + (d.kind[i] === KIND.STAIRS ? STAIR_H_EXTRA : 0); }

/**
 * Every physical piece of the dungeon.
 * Part shapes (all carry kind, tile, tx, ty, level, y = world height of the piece's floor line):
 *   floor  { variant, rot, tint }
 *   stairs { dir (ascent), variant, tint }
 *   basin  { liquid, bedY, surfaceY (null for chasm), variant, rot, tint }
 *   bridge { axis 0 = N-S | 1 = E-W, liquid, deck 'wood' | 'stone', variant, tint }
 *   riser  { count } blocks stacked from the table up to y - SLAB
 *   wall   { dir, height, variant, outer (variant of the back face), flip, tint, sink }
 *   post   { gx, gy, x0, x1, z0, z1 (world footprint), top, floorY, sink, tint }
 *   door   { dir, type, other (tile index or -1), sides 1 | 2, locked, hinge 0 | 1, open (radians), variant, tint, sink, regionA, regionB }
 * @returns {object[]}
 */
export function emitParts(d) {
  const { w, h } = d;
  const seed = d.settings?.seed ?? 'tilecrawl';
  const style = d.style;
  const parts = [];
  const n = w * h;
  const floorVar = new Int16Array(n).fill(-1), floorRot = new Int8Array(n).fill(-1);
  const at = (tx, ty) => (tx < 0 || ty < 0 || tx >= w || ty >= h) ? -1 : ty * w + tx;
  const tint = (i, k) => (h32(seed, i, k + ':tint') % 1000) / 999;

  // ---- base pieces ----
  for (let i = 0; i < n; i++) {
    const k = d.kind[i];
    if (k === KIND.VOID) continue;
    const tx = i % w, ty = (i / w) | 0, level = d.level[i], y = level * ELEV;
    const base = { tile: i, tx, ty, level, y };
    const hv = h32(seed, i, 'floor');
    // greedy pick against the west and north neighbours so no two adjacent tiles share a look
    let v = hv % VARIANTS, r = (hv >>> 8) & 3;
    const wv = tx > 0 ? floorVar[i - 1] : -1, nv = ty > 0 ? floorVar[i - w] : -1;
    for (let g = 0; g < VARIANTS && (v === wv || v === nv); g++) v = (v + 1) % VARIANTS;
    if (r === (tx > 0 ? floorRot[i - 1] : -1)) r = (r + 1) & 3;
    floorVar[i] = v; floorRot[i] = r;
    if (k === KIND.FLOOR) parts.push({ kind: 'floor', ...base, variant: v, rot: r, tint: tint(i, 'floor') });
    else if (k === KIND.STAIRS) parts.push({ kind: 'stairs', ...base, dir: d.aux[i], variant: v, tint: tint(i, 'stairs') });
    else {
      const liquid = d.liquid ? d.liquid[i] || LIQ.WATER : LIQ.WATER;
      const sd = SURFACE_DEPTH[liquid];
      parts.push({ kind: 'basin', ...base, liquid, bedY: y - BED_DEPTH, surfaceY: sd == null ? null : y - sd, variant: v, rot: r, tint: tint(i, 'basin') });
      if (k === KIND.BRIDGE) {
        const deck = (style === 'sewer' || style === 'cavern' || style === 'ice') ? 'wood' : 'stone';
        parts.push({ kind: 'bridge', ...base, axis: d.aux[i] ? 1 : 0, liquid, deck, variant: v, tint: tint(i, 'bridge') });
      }
    }
    const chasm = (k === KIND.LIQUID || k === KIND.BRIDGE) && d.liquid && d.liquid[i] === LIQ.CHASM;
    if (level > 0 && !chasm) parts.push({ kind: 'riser', ...base, count: level });
  }

  // ---- walls ----
  const wallVar = new Int16Array(n * 4).fill(-1);
  for (let i = 0; i < n; i++) {
    if (d.kind[i] === KIND.VOID) continue;
    const tx = i % w, ty = (i / w) | 0, level = d.level[i];
    for (let dir = 0; dir < 4; dir++) {
      if (d.edges[i * 4 + dir] !== EDGE.WALL) continue;
      const hv = h32(seed, i * 4 + dir, 'wall');
      let v = hv % VARIANTS;
      // previous wall along the same run (west for N/S walls, north for E/W walls)
      const prev = (dir === N || dir === S) ? at(tx - 1, ty) : at(tx, ty - 1);
      const pv = prev >= 0 ? wallVar[prev * 4 + dir] : -1;
      if (v === pv) v = (v + 1 + ((hv >>> 9) % (VARIANTS - 1))) % VARIANTS;
      wallVar[i * 4 + dir] = v;
      const height = wallHeight(d, i);
      parts.push({
        kind: 'wall', tile: i, tx, ty, level, y: level * ELEV, dir, height,
        variant: v, outer: (v + 3 + ((hv >>> 12) & 3)) % VARIANTS, flip: (hv >>> 15) & 1,
        tint: tint(i * 4 + dir, 'wall'), sink: height - CUT_KEEP,
      });
    }
  }

  // ---- doors (once per door edge) ----
  const doorAt = new Map();
  for (const dr of d.doors || []) doorAt.set((dr.ty * w + dr.tx) * 4 + dr.dir, dr);
  const seen = new Set();
  for (let i = 0; i < n; i++) {
    if (d.kind[i] === KIND.VOID) continue;
    for (let dir = 0; dir < 4; dir++) {
      const e = d.edges[i * 4 + dir];
      if (!isDoorEdge(e)) continue;
      const tx = i % w, ty = (i / w) | 0;
      const j = at(tx + DX[dir], ty + DY[dir]);
      const other = j >= 0 && d.kind[j] !== KIND.VOID ? j : -1;
      const key = other >= 0 ? Math.min(i * 4 + dir, other * 4 + OPP[dir]) : i * 4 + dir;
      if (seen.has(key)) continue;
      seen.add(key);
      // Anchor on the door record's side when there is one, so `dir` points out of the keyed room.
      let a = i, ad = dir;
      const rec = doorAt.get(i * 4 + dir) || (other >= 0 ? doorAt.get(other * 4 + OPP[dir]) : null);
      if (rec && other >= 0 && rec.ty * w + rec.tx === other) { a = other; ad = OPP[dir]; }
      const b = a === i ? other : i;
      const ax = a % w, ay = (a / w) | 0;
      const lvA = edgeY(d, a, ad), lvB = b >= 0 ? edgeY(d, b, OPP[ad]) : lvA;
      const hv = h32(seed, key, 'door');
      const height = WALL_H;
      parts.push({
        kind: 'door', tile: a, tx: ax, ty: ay, level: d.level[a], y: Math.min(lvA, lvB), dir: ad, type: e,
        other: b, sides: b >= 0 ? 2 : 1, locked: !!rec?.locked, hinge: hv & 1,
        open: e === EDGE.DOOR ? 0.25 + ((hv >>> 3) % 100) / 100 * 0.35 : 0,
        variant: (hv >>> 10) % VARIANTS, tint: tint(key, 'door'), sink: height - CUT_KEEP,
        regionA: d.region[a], regionB: b >= 0 ? d.region[b] : -1, entrance: b < 0,
      });
    }
  }

  // ---- posts ----
  // side = { tile, dir, top, floor, door } for each tile edge on an arm; quadrant = tile corner square
  const side = (tx, ty, dir) => {
    const i = at(tx, ty);
    if (i < 0 || d.kind[i] === KIND.VOID) return null;
    const e = d.edges[i * 4 + dir];
    if (e === EDGE.OPEN) return null;
    const floor = isDoorEdge(e) ? edgeY(d, i, dir) : d.level[i] * ELEV;
    return { i, tx, ty, e, door: isDoorEdge(e), floor, top: floor + (isDoorEdge(e) ? WALL_H : wallHeight(d, i)) };
  };
  const same = (a, b) => (!a && !b) || (a && b && !a.door && !b.door && a.floor === b.floor && a.top === b.top);
  for (let gy = 0; gy <= h; gy++) for (let gx = 0; gx <= w; gx++) {
    // arms: N between NW/NE (their E/W edges), S between SW/SE, W between NW/SW (S/N edges), E between NE/SE
    const nW = side(gx - 1, gy - 1, E), nE = side(gx, gy - 1, W);
    const sW = side(gx - 1, gy, E), sE = side(gx, gy, W);
    const wN = side(gx - 1, gy - 1, S), wS = side(gx - 1, gy, N);
    const eN = side(gx, gy - 1, S), eS = side(gx, gy, N);
    const all = [nW, nE, sW, sE, wN, wS, eN, eS].filter(Boolean);
    if (!all.length) continue;
    const vert = nW || nE || sW || sE, horiz = wN || wS || eN || eS;
    if (vert && !horiz && same(nW, sW) && same(nE, sE)) continue;   // straight N-S joint
    if (horiz && !vert && same(wN, eN) && same(wS, eS)) continue;   // straight E-W joint
    const vx = gx * TILE, vz = gy * TILE;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity, floorY = -Infinity;
    for (const s of all) {
      // the quadrant of tile s at this vertex
      const qx0 = s.tx < gx ? vx - WALL_T : vx, qz0 = s.ty < gy ? vz - WALL_T : vz;
      x0 = Math.min(x0, qx0); x1 = Math.max(x1, qx0 + WALL_T);
      z0 = Math.min(z0, qz0); z1 = Math.max(z1, qz0 + WALL_T);
      top = Math.max(top, s.top); floorY = Math.max(floorY, s.floor);
    }
    const i = at(Math.min(gx, w - 1), Math.min(gy, h - 1));
    parts.push({
      kind: 'post', tile: i, tx: gx, ty: gy, gx, gy, level: Math.round(floorY / ELEV), y: floorY,
      x0: x0 - (x0 === vx ? POST_EPS_BACK : POST_EPS), x1: x1 + (x1 === vx ? POST_EPS_BACK : POST_EPS),
      z0: z0 - (z0 === vz ? POST_EPS_BACK : POST_EPS), z1: z1 + (z1 === vz ? POST_EPS_BACK : POST_EPS),
      top: top + POST_CAP, floorY, sink: Math.max(0, top - floorY - CUT_KEEP),
      tint: tint(gy * (w + 1) + gx, 'post'),
    });
  }
  // ---- lips (optional for profiles; block draws none) ----
  // A floor edge that is OPEN towards liquid at the same level ('shore') or towards a lower walkable
  // tile that is not a stair ('ledge') gets a lip: kerbs along channels and pools, mouldings on
  // dais edges. A corner lip fills the floor tile corner diagonal to a liquid corner, where two
  // neighbouring shore lips would otherwise leave a notch.
  const isLq = j => j >= 0 && (d.kind[j] === KIND.LIQUID || d.kind[j] === KIND.BRIDGE);
  const lipAt = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    if (d.kind[i] !== KIND.FLOOR) continue;
    const tx = i % w, ty = (i / w) | 0;
    for (let dir = 0; dir < 4; dir++) {
      if (d.edges[i * 4 + dir] !== EDGE.OPEN) continue;
      const j = at(tx + DX[dir], ty + DY[dir]);
      if (j < 0 || d.kind[j] === KIND.VOID || d.kind[j] === KIND.STAIRS) continue;
      if (isLq(j) && d.level[j] === d.level[i]) lipAt[i * 4 + dir] = 1;
      else if (d.level[j] < d.level[i]) lipAt[i * 4 + dir] = 2;
    }
  }
  for (let i = 0; i < n; i++) {
    if (d.kind[i] !== KIND.FLOOR) continue;
    const tx = i % w, ty = (i / w) | 0, level = d.level[i];
    for (let dir = 0; dir < 4; dir++) {
      const t = lipAt[i * 4 + dir];
      if (t) {
        const j = at(tx + DX[dir], ty + DY[dir]);
        parts.push({ kind: 'lip', tile: i, tx, ty, level, y: level * ELEV, dir, type: t === 1 ? 'shore' : 'ledge', drop: level - d.level[j], corner: false,
          variant: h32(seed, i * 4 + dir, 'lip') % VARIANTS, tint: tint(i * 4 + dir, 'lip') });
      }
      // corner between dir and the next edge clockwise
      const d2 = (dir + 1) & 3;
      if (t || lipAt[i * 4 + d2]) continue;
      const g = at(tx + DX[dir] + DX[d2], ty + DY[dir] + DY[d2]);
      if (!isLq(g) || d.level[g] !== level) continue;
      const n1 = at(tx + DX[dir], ty + DY[dir]), n2 = at(tx + DX[d2], ty + DY[d2]);
      if (n1 < 0 || n2 < 0 || lipAt[n1 * 4 + d2] !== 1 || lipAt[n2 * 4 + dir] !== 1) continue;
      parts.push({ kind: 'lip', tile: i, tx, ty, level, y: level * ELEV, dir, type: 'shore', drop: 0, corner: true, variant: 0, tint: tint(i * 4 + dir, 'lipc') });
    }
  }
  return parts;
}

/** Height at which tile i meets edge dir (stairs meet their high end one step up). */
function edgeY(d, i, dir) {
  if (d.kind[i] === KIND.STAIRS && dir === d.aux[i]) return (d.level[i] + 1) * ELEV;
  return d.level[i] * ELEV;
}

// ---------------------------------------------------------------------------------------------
// Build list

const PATTERN_NAMES = {
  classic: { open: 'Floor tile', wall: 'Wall tile', corner: 'Corner tile', passage: 'Passage tile', deadend: 'Dead end tile', closed: 'Closet tile (4 walls)' },
  cave: { open: 'Cavern floor', wall: 'Cavern wall', corner: 'Cavern corner', passage: 'Cave passage', deadend: 'Cave dead end', closed: 'Cave nook (4 walls)' },
};
const LIQ_LABEL = { [LIQ.WATER]: 'Water', [LIQ.SLUDGE]: 'Sludge', [LIQ.LAVA]: 'Lava', [LIQ.ICE]: 'Frozen', [LIQ.CHASM]: 'Chasm' };
const DOOR_LABEL = { [EDGE.DOOR]: 'Wooden door', [EDGE.SECRET]: 'Secret door', [EDGE.ARCH]: 'Archway', [EDGE.GATE]: 'Portcullis' };

/** Miniature figures: the dresser may still emit them; nothing draws or lists them (SPEC 7.1). */
export const isMini = t => t === 'mini_hero' || t === 'mini_monster';
const pretty = t => t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, ' ');

/** Classify a tile by which of its four edges carry a wall (doors count: the door piece replaces a wall section). */
export function wallPattern(d, i) {
  let bits = 0;
  for (let dir = 0; dir < 4; dir++) if (d.edges[i * 4 + dir] !== EDGE.OPEN) bits |= 1 << dir;
  const c = (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1) + ((bits >> 3) & 1);
  if (c === 0) return 'open';
  if (c === 1) return 'wall';
  if (c === 3) return 'deadend';
  if (c === 4) return 'closed';
  return bits === 5 || bits === 10 ? 'passage' : 'corner';
}

function isChannel(d, i) {
  const r = d.regions?.[d.region[i]];
  const tags = r?.tags || [];
  if (tags.includes('channel') || tags.includes('main')) return true;
  // a run of liquid in a line with floor on both flanks reads as a channel
  const w = d.w, tx = i % w, ty = (i / w) | 0;
  const liq = (x, y) => x >= 0 && y >= 0 && x < w && y < d.h && (d.kind[y * w + x] === KIND.LIQUID || d.kind[y * w + x] === KIND.BRIDGE);
  const flo = (x, y) => x >= 0 && y >= 0 && x < w && y < d.h && d.kind[y * w + x] === KIND.FLOOR;
  return (liq(tx, ty - 1) && liq(tx, ty + 1) && flo(tx - 1, ty) && flo(tx + 1, ty)) ||
         (liq(tx - 1, ty) && liq(tx + 1, ty) && flo(tx, ty - 1) && flo(tx, ty + 1));
}

/**
 * The shopping list a hobbyist needs to build this dungeon from modular terrain.
 * The Tiles group holds exactly one entry per non-void tile, so its counts sum to the tile count.
 * @returns {{ groups: { name: string, items: { name: string, count: number }[] }[], total: number, tiles: number }}
 */
export function buildList(d) {
  const cave = CAVE.has(d.style) || d.method === 'cavern';
  const names = PATTERN_NAMES[cave ? 'cave' : 'classic'];
  const tiles = new Map(), doors = new Map(), props = new Map(), lights = new Map();
  const add = (m, k, c = 1) => m.set(k, (m.get(k) || 0) + c);
  let risers = 0, nonVoid = 0;
  for (let i = 0; i < d.w * d.h; i++) {
    const k = d.kind[i];
    if (k === KIND.VOID) continue;
    nonVoid++;
    if (!((k === KIND.LIQUID || k === KIND.BRIDGE) && d.liquid && d.liquid[i] === LIQ.CHASM)) risers += d.level[i];
    if (k === KIND.FLOOR) add(tiles, names[wallPattern(d, i)]);
    else if (k === KIND.STAIRS) add(tiles, cave ? 'Rock stairs' : 'Stairs');
    else {
      const lq = d.liquid ? d.liquid[i] || LIQ.WATER : LIQ.WATER;
      const lbl = LIQ_LABEL[lq] || 'Water';
      if (k === KIND.BRIDGE) add(tiles, `Bridge over ${lbl.toLowerCase() === 'frozen' ? 'ice' : lbl.toLowerCase()}`);
      else if (lq === LIQ.CHASM) add(tiles, 'Chasm tile');
      else add(tiles, `${lbl} ${isChannel(d, i) ? 'channel' : 'pool'} tile`);
    }
  }
  const parts = d.__parts || null;
  const doorParts = parts ? parts.filter(p => p.kind === 'door') : emitParts(d).filter(p => p.kind === 'door');
  for (const p of doorParts) add(doors, DOOR_LABEL[p.type] + (p.type === EDGE.DOOR && p.locked ? ' (locked)' : '') + (p.entrance ? ' (entrance)' : ''));
  for (const pr of d.props || []) {
    // Miniatures are not drawn (owner decision, SPEC 7.1), so the list does not count them either.
    if (isMini(pr.type)) continue;
    const c = PROPS[pr.type];
    add(props, pretty(pr.type));
    if (c?.light) add(lights, c.light.flicker >= 0.45 ? 'LED flicker light' : 'LED glow light');
  }
  const sorted = m => [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1));
  const order = [names.open, names.wall, names.corner, names.passage, names.deadend, names.closed];
  const tileItems = sorted(tiles).sort((a, b) => {
    const ia = order.indexOf(a.name), ib = order.indexOf(b.name);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || b.count - a.count;
  });
  const groups = [{ name: 'Tiles', items: tileItems }];
  if (doors.size) groups.push({ name: 'Doors', items: sorted(doors) });
  if (risers) groups.push({ name: 'Elevation', items: [{ name: 'Riser block (1 in)', count: risers }] });
  if (props.size) groups.push({ name: 'Props', items: sorted(props) });
  if (lights.size) groups.push({ name: 'Lights', items: sorted(lights) });
  let total = 0;
  for (const g of groups) for (const it of g.items) total += it.count;
  return { groups, total, tiles: nonVoid };
}

export { SLAB, WALL_T, WALL_H };
