// Layout checker: validate(dungeon) -> { ok, errors }. Enforces every invariant of SPEC section 3
// plus the door-placement rules the generator promises (no corner doors, no doors side by side).
import { SIZES, STYLES, ROLES, OPP, KIND, EDGE, N, S } from '../shared/constants.js';
import { canStep, isWalkable, neighbour, edgeLevel } from '../shared/dungeon.js';
import { doorSpot } from './doors.js';
import { minKeyed } from '../styles/layout.js';

const SHAPES = ['rect', 'L', 'cross', 'octagon', 'round', 'cave', 'passage'];

export function validate(d) {
  const errors = [];
  const err = (m) => { if (errors.length < 60) errors.push(m); };
  try { check(d, err); } catch (e) { err('checker crashed: ' + (e && e.message)); }
  return { ok: errors.length === 0, errors };
}

function check(d, err) {
  const { w, h } = d;
  const n = w * h;
  const at = (i) => `(${i % w},${(i / w) | 0})`;
  if (d.version !== 1) err('version must be 1');
  if (!STYLES.includes(d.style)) err('bad style');
  const sz = SIZES[d.settings?.size];
  if (!sz || sz.w !== w || sz.h !== h) err('grid size does not match settings');
  for (const k of ['kind', 'level', 'region', 'aux']) if (!d[k] || d[k].length !== n) { err(`${k} length`); return; }
  if (!d.edges || d.edges.length !== n * 4) { err('edges length'); return; }
  if (!Array.isArray(d.props)) err('props must be an array');
  const R = d.regions;

  // Per-tile basics.
  for (let i = 0; i < n; i++) {
    const k = d.kind[i];
    if (k > 4) err(`bad kind at ${at(i)}`);
    if (d.level[i] < 0 || d.level[i] > 3) err(`level out of range at ${at(i)}`);
    if (k === KIND.VOID) {
      if (d.region[i] !== -1) err(`void tile with region at ${at(i)}`);
    } else if (d.region[i] < 0 || d.region[i] >= R.length) err(`non-void tile without region at ${at(i)}`);
    if (k === KIND.STAIRS && (d.aux[i] > 3 || d.level[i] > 2)) err(`bad stairs at ${at(i)}`);
    if (k === KIND.BRIDGE && d.aux[i] > 1) err(`bad bridge axis at ${at(i)}`);
  }

  // 1 and 2: edge symmetry and the outer shell.
  const ent = d.entrance;
  const entI = ent ? ent.ty * w + ent.tx : -1;
  if (!ent || ent.tx < 0 || ent.ty < 0 || ent.tx >= w || ent.ty >= h) { err('missing entrance'); return; }
  if (neighbour(d, entI, ent.dir) >= 0) err('entrance does not face the grid border');
  if (!isWalkable(d, entI)) err('entrance tile not walkable');
  const entE = d.edges[entI * 4 + ent.dir];
  if (entE !== EDGE.ARCH && entE !== EDGE.DOOR) err('entrance edge must be ARCH or DOOR');
  for (let i = 0; i < n; i++) {
    for (let dir = 0; dir < 4; dir++) {
      const e = d.edges[i * 4 + dir];
      if (e > 5) err(`bad edge value at ${at(i)}`);
      const j = neighbour(d, i, dir);
      if (d.kind[i] === KIND.VOID) { if (e !== EDGE.OPEN) err(`void tile with edge at ${at(i)}`); continue; }
      if (j >= 0 && d.kind[j] !== KIND.VOID && d.edges[j * 4 + OPP[dir]] !== e) err(`asymmetric edge at ${at(i)} dir ${dir}`);
      if (j < 0 || d.kind[j] === KIND.VOID) {
        if (i === entI && dir === ent.dir) continue;
        if (e !== EDGE.WALL) err(`shell edge not WALL at ${at(i)} dir ${dir}`);
      }
    }
  }

  // 3: doors between walkable tiles of different regions at compatible levels, listed once.
  const listed = new Map();
  for (const dr of d.doors) {
    const i = dr.ty * w + dr.tx;
    if (dr.tx < 0 || dr.ty < 0 || dr.tx >= w || dr.ty >= h) { err('door out of grid'); continue; }
    const j = neighbour(d, i, dr.dir);
    const key = j < 0 || i < j ? i * 4 + dr.dir : j * 4 + OPP[dr.dir];
    if (listed.has(key)) err(`door listed twice at ${at(i)}`);
    listed.set(key, dr);
    if (d.edges[i * 4 + dr.dir] !== dr.type) err(`door type mismatch at ${at(i)}`);
    if (![EDGE.DOOR, EDGE.SECRET, EDGE.ARCH, EDGE.GATE].includes(dr.type)) err(`bad door type at ${at(i)}`);
    if (dr.a !== d.region[i]) err(`door.a mismatch at ${at(i)}`);
    if (j < 0) {
      if (!(i === entI && dr.dir === ent.dir)) err(`door to outside that is not the entrance at ${at(i)}`);
      if (dr.b !== -1) err('entrance door.b must be -1');
      continue;
    }
    if (dr.b !== d.region[j]) err(`door.b mismatch at ${at(i)}`);
  }
  for (let i = 0; i < n; i++) for (let dir = 0; dir < 4; dir++) {
    const e = d.edges[i * 4 + dir];
    if (e !== EDGE.DOOR && e !== EDGE.SECRET && e !== EDGE.ARCH && e !== EDGE.GATE) continue;
    const j = neighbour(d, i, dir);
    const key = j < 0 || i < j ? i * 4 + dir : j * 4 + OPP[dir];
    if (!listed.has(key)) err(`door edge not in doors list at ${at(i)} dir ${dir}`);
    if (j < 0) continue;
    if (!isWalkable(d, i) || !isWalkable(d, j)) { err(`door into a non-walkable tile at ${at(i)} dir ${dir}`); continue; }
    if (d.region[i] === d.region[j]) err(`door inside one region at ${at(i)}`);
    if (!canStep(d, i, dir)) err(`door with incompatible levels at ${at(i)} dir ${dir}`);
    // Door placement quality (room walls only): not at a corner, not beside another door.
    const ri = R[d.region[i]];
    if (ri && ri.type === 'room' && d.kind[i] === KIND.FLOOR && doorSpot(d, i, dir) === 0) err(`door at a room corner at ${at(i)} dir ${dir}`);
    if (besideDoor(d, i, dir)) err(`doors side by side at ${at(i)} dir ${dir}`);
  }

  // 4 to 6: stairs, bridges, liquid.
  for (let i = 0; i < n; i++) {
    const k = d.kind[i];
    if (k === KIND.STAIRS) {
      const up = d.aux[i];
      const lo = neighbour(d, i, OPP[up]), hi = neighbour(d, i, up);
      if (lo < 0 || !canStep(d, i, OPP[up])) err(`stairs low end blocked at ${at(i)}`);
      else if (edgeLevel(d, lo, up) !== d.level[i]) err(`stairs low end wrong level at ${at(i)}`);
      if (hi < 0 || !canStep(d, i, up)) err(`stairs high end blocked at ${at(i)}`);
      else if (edgeLevel(d, hi, OPP[up]) !== d.level[i] + 1) err(`stairs high end wrong level at ${at(i)}`);
      for (const sd of [(up + 1) & 3, (up + 3) & 3]) {
        const e = d.edges[i * 4 + sd];
        if (e !== EDGE.WALL && e !== EDGE.OPEN) err(`stairs side has a door at ${at(i)}`);
        if (canStep(d, i, sd)) err(`stairs side walkable at ${at(i)}`);
      }
    } else if (k === KIND.BRIDGE) {
      const axis = d.aux[i] === 0 ? [N, S] : [1, 3];
      for (const dir of axis) if (!canStep(d, i, dir)) err(`bridge end blocked at ${at(i)} dir ${dir}`);
      for (const dir of d.aux[i] === 0 ? [1, 3] : [N, S]) if (canStep(d, i, dir)) err(`bridge side walkable at ${at(i)}`);
    } else if (k === KIND.LIQUID) {
      for (let dir = 0; dir < 4; dir++) if (canStep(d, i, dir)) err(`liquid walkable at ${at(i)}`);
    }
    // Symmetry of the step relation (ledges are ledges from both sides).
    for (let dir = 0; dir < 4; dir++) {
      const j = neighbour(d, i, dir);
      if (j >= 0 && canStep(d, i, dir) !== canStep(d, j, OPP[dir])) err(`one-way step at ${at(i)} dir ${dir}`);
    }
  }

  // Regions.
  const seenTile = new Int32Array(n).fill(-1);
  R.forEach((r, id) => {
    if (r.id !== id) err(`region id mismatch ${id}`);
    if (!['room', 'corridor', 'cavern'].includes(r.type)) err(`region ${id} bad type`);
    if (!SHAPES.includes(r.shape)) err(`region ${id} bad shape ${r.shape}`);
    if (!ROLES.includes(r.role)) err(`region ${id} bad role ${r.role}`);
    if (!r.tiles.length) err(`region ${id} empty`);
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, walk = 0;
    for (const i of r.tiles) {
      if (d.region[i] !== id) err(`region ${id} tile list mismatch at ${at(i)}`);
      if (seenTile[i] >= 0) err(`tile in two regions at ${at(i)}`);
      seenTile[i] = id;
      const x = i % w, y = (i / w) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      if (isWalkable(d, i)) walk++;
    }
    if (r.x0 !== x0 || r.y0 !== y0 || r.x1 !== x1 || r.y1 !== y1) err(`region ${id} bounds`);
    if (!walk) err(`region ${id} has no walkable tile`);
    const ai = Math.floor(r.cy) * w + Math.floor(r.cx);
    if (!(r.cx >= 0 && r.cy >= 0 && r.cx < w && r.cy < h) || d.region[ai] !== id || !isWalkable(d, ai)) err(`region ${id} anchor not on its walkable tile`);
    if (r.type === 'corridor' && (r.number !== 0 || r.role !== 'empty')) err(`corridor ${id} must be number 0 and role empty`);
    for (const l of r.links) if (l < 0 || l >= R.length || l === id) err(`region ${id} bad link`);
  });
  for (let i = 0; i < n; i++) if (d.kind[i] !== KIND.VOID && seenTile[i] < 0) err(`tile missing from region lists at ${at(i)}`);

  // 7: reachability, numbering, secrets.
  const reach = bfs(d, entI, true), reachOpen = bfs(d, entI, false);
  const numbers = R.filter(r => r.number > 0).map(r => r.number).sort((a, b) => a - b);
  numbers.forEach((num, k) => { if (num !== k + 1) err('keyed numbers have gaps or duplicates'); });
  const entRegion = R[d.region[entI]];
  if (!entRegion || entRegion.number !== 1) err('entrance tile is not in area number 1');
  for (const r of R) {
    const any = r.tiles.some(i => reach[i]);
    const anyOpen = r.tiles.some(i => reachOpen[i]);
    if (!any) err(`region ${r.id} (number ${r.number}) unreachable`);
    if (r.secret && anyOpen) err(`region ${r.id} marked secret but reachable without secret doors`);
    if (!r.secret && any && !anyOpen) err(`region ${r.id} only reachable through secret doors but not marked secret`);
  }
  // 8: every walkable tile reachable; no long double-walled parallel corridors.
  for (let i = 0; i < n; i++) if (isWalkable(d, i) && !reach[i]) { err(`walkable tile unreachable at ${at(i)}`); break; }
  for (const dir of [1, 2]) {
    const along = dir === 1 ? 2 : 1;   // run direction perpendicular to the wall
    const run = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const j = neighbour(d, i, dir);
      if (j < 0 || d.edges[i * 4 + dir] !== EDGE.WALL || !isCorr(d, i) || !isCorr(d, j)) continue;
      const p = neighbour(d, i, OPP[along]);
      run[i] = (p >= 0 ? run[p] : 0) + 1;
      if (run[i] > 3) { err(`corridors run side by side behind a double wall at ${at(i)}`); break; }
    }
  }
  // 9: minimum keyed areas.
  const need = minKeyed(d.settings.size, d.settings.density);
  if (numbers.length < need) err(`only ${numbers.length} keyed areas, need ${need}`);
}

function isCorr(d, i) { const r = d.region[i]; return r >= 0 && d.regions[r].type === 'corridor' && isWalkable(d, i); }

function besideDoor(d, i, dir) {
  for (const p of [(dir + 1) & 3, (dir + 3) & 3]) {
    const k = neighbour(d, i, p);
    if (k < 0) continue;
    const e = d.edges[k * 4 + dir];
    if (e === EDGE.DOOR || e === EDGE.SECRET || e === EDGE.ARCH || e === EDGE.GATE) return true;
  }
  return false;
}

function bfs(d, s, secrets) {
  const n = d.w * d.h;
  const seen = new Uint8Array(n);
  if (s < 0 || !isWalkable(d, s)) return seen;
  const q = [s]; seen[s] = 1;
  const opts = { secrets };
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    for (let dir = 0; dir < 4; dir++) {
      if (!canStep(d, i, dir, opts)) continue;
      const j = neighbour(d, i, dir);
      if (!seen[j]) { seen[j] = 1; q.push(j); }
    }
  }
  return seen;
}
