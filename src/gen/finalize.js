// Turn the working grid into the Dungeon data model: compact regions, anchors, links, depth,
// secret flags, numbering by walking distance, roles and final door types.
import { KIND, EDGE, OPP } from '../shared/constants.js';
import { canStep, isWalkable, neighbour } from '../shared/dungeon.js';
import { assignRoles, assignDoorTypes } from './roles.js';

export function finalize(C) {
  const { G } = C;
  const n = G.n;
  // Liquid or other tiles left without a region join the nearest region (multi-source BFS).
  {
    const q = [];
    for (let i = 0; i < n; i++) if (G.kind[i] !== KIND.VOID && G.region[i] >= 0) q.push(i);
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      for (let d = 0; d < 4; d++) {
        const v = G.nb(u, d);
        if (v >= 0 && G.kind[v] !== KIND.VOID && G.region[v] < 0) { G.region[v] = G.region[u]; q.push(v); }
      }
    }
  }
  // A region left with no walkable tile (a tunnel drowned by a river, say) is absorbed by the
  // neighbouring region that has floor.
  {
    const walk = new Int32Array(G.regions.length);
    for (let i = 0; i < n; i++) if (G.region[i] >= 0 && isWalkable(G, i)) walk[G.region[i]]++;
    const q = [];
    for (let i = 0; i < n; i++) if (G.region[i] >= 0 && walk[G.region[i]] > 0) q.push(i);
    const orphan = (i) => G.kind[i] !== KIND.VOID && G.region[i] >= 0 && walk[G.region[i]] === 0;
    for (let h = 0; h < q.length; h++) {
      const u = q[h];
      for (let d = 0; d < 4; d++) {
        const v = G.nb(u, d);
        if (v >= 0 && orphan(v)) { G.region[v] = G.region[u]; q.push(v); }
      }
    }
    for (let i = 0; i < n; i++) if (orphan(i)) G.region[i] = -1;
  }
  // Compact regions: keep the ones that still own tiles, in id order.
  const counts = new Int32Array(G.regions.length);
  for (let i = 0; i < n; i++) if (G.region[i] >= 0) counts[G.region[i]]++;
  const remap = new Int32Array(G.regions.length).fill(-1);
  const kept = [];
  G.regions.forEach((r, id) => { if (counts[id] > 0 && !r.dead) { remap[id] = kept.length; kept.push(r); } });
  for (let i = 0; i < n; i++) {
    if (G.kind[i] === KIND.VOID) { G.region[i] = -1; continue; }
    G.region[i] = G.region[i] >= 0 ? remap[G.region[i]] : -1;
  }
  G.refreshEdges();

  const regions = kept.map((r, id) => ({
    id, type: r.type, number: 0, tiles: [], x0: 1e9, y0: 1e9, x1: -1, y1: -1, cx: 0, cy: 0,
    shape: r.shape, role: 'empty', level: 0, depth: -1, links: [], secret: false,
    tags: [...new Set(r.tags || [])],
    _src: r,
  }));
  for (let i = 0; i < n; i++) {
    const rid = G.region[i];
    if (rid < 0) continue;
    const r = regions[rid];
    r.tiles.push(i);
    const x = i % G.w, y = (i / G.w) | 0;
    if (x < r.x0) r.x0 = x; if (x > r.x1) r.x1 = x; if (y < r.y0) r.y0 = y; if (y > r.y1) r.y1 = y;
  }

  // Walking distances, with and without secret doors.
  const ent = G.entrance;
  const entTile = ent.ty * G.w + ent.tx;
  const distAll = G.distances(true);
  const distOpen = G.distances(false);

  for (const r of regions) {
    // Dominant level over walkable tiles; anchor nearest the centroid on a walkable floor tile.
    const lv = [0, 0, 0, 0];
    let sx = 0, sy = 0, cnt = 0;
    for (const i of r.tiles) {
      if (!isWalkable(G, i)) continue;
      lv[Math.max(0, Math.min(3, G.level[i]))]++;
      sx += (i % G.w) + 0.5; sy += ((i / G.w) | 0) + 0.5; cnt++;
    }
    r.level = lv.indexOf(Math.max(...lv));
    r.walkable = cnt;
    if (cnt) { sx /= cnt; sy /= cnt; }
    let best = -1, bd = Infinity;
    for (const i of r.tiles) {
      if (!isWalkable(G, i)) continue;
      const x = (i % G.w) + 0.5, y = ((i / G.w) | 0) + 0.5;
      const dd = (x - sx) ** 2 + (y - sy) ** 2 + (G.kind[i] === KIND.FLOOR ? 0 : 4) + (G.level[i] === r.level ? 0 : 1);
      if (dd < bd) { bd = dd; best = i; }
    }
    if (best >= 0) {
      const bx = best % G.w, by = (best / G.w) | 0;
      // Use the true centroid when it lands on that same tile, for nicer label placement.
      if (Math.floor(sx) === bx && Math.floor(sy) === by) { r.cx = sx; r.cy = sy; }
      else { r.cx = bx + 0.5; r.cy = by + 0.5; }
    }
    let minD = Infinity, minOpen = Infinity;
    for (const i of r.tiles) {
      if (distAll[i] >= 0 && distAll[i] < minD) minD = distAll[i];
      if (distOpen[i] >= 0 && distOpen[i] < minOpen) minOpen = distOpen[i];
    }
    r.walkDist = minD;
    r.secret = minOpen === Infinity && minD !== Infinity;
  }

  // Region links (one passable step across a region boundary) and depth by BFS from the entrance.
  const linkSets = regions.map(() => new Set());
  for (let i = 0; i < n; i++) {
    const ri = G.region[i];
    if (ri < 0 || !isWalkable(G, i)) continue;
    for (const d of [1, 2]) {
      const j = neighbour(G, i, d);
      if (j < 0) continue;
      const rj = G.region[j];
      if (rj < 0 || rj === ri) continue;
      if (canStep(G, i, d) || canStep(G, j, OPP[d])) { linkSets[ri].add(rj); linkSets[rj].add(ri); }
    }
  }
  regions.forEach((r, id) => { r.links = [...linkSets[id]].sort((a, b) => a - b); });
  const entRegion = G.region[entTile];
  regions[entRegion].depth = 0;
  const q = [entRegion];
  for (let h = 0; h < q.length; h++) {
    const u = q[h];
    for (const v of regions[u].links) if (regions[v].depth < 0) { regions[v].depth = regions[u].depth + 1; q.push(v); }
  }

  // Numbers: keyed areas ordered by walking distance from the entrance (entrance area first).
  const keyed = regions.filter(r => r.type !== 'corridor' && r._src.keyed !== false);
  keyed.sort((a, b) => (a.id === entRegion ? -1 : b.id === entRegion ? 1 : 0) || a.walkDist - b.walkDist || a.depth - b.depth || a.id - b.id);
  keyed.forEach((r, k) => { r.number = k + 1; });

  // Doors list from door edges, each physical edge once, plus the entrance.
  const doors = [];
  for (let i = 0; i < n; i++) for (const d of [1, 2]) {
    const t = G.door[i * 4 + d];
    if (!t) continue;
    const j = neighbour(G, i, d);
    if (j < 0) continue;
    // Owner side: the keyed region (lower number) so dressing can face the door into the room.
    const ri = regions[G.region[i]], rj = regions[G.region[j]];
    const pickI = ri.number > 0 && (rj.number === 0 || ri.number <= rj.number);
    const [ti, dd, ra, rb] = pickI ? [i, d, ri, rj] : [j, OPP[d], rj, ri];
    doors.push({ tx: ti % G.w, ty: (ti / G.w) | 0, dir: dd, type: t, a: ra.id, b: rb.id, locked: !!G.locked[i * 4 + d] });
  }
  doors.push({ tx: ent.tx, ty: ent.ty, dir: ent.dir, type: ent.type, a: entRegion, b: -1, locked: false });

  assignRoles(C, regions, doors);
  assignDoorTypes(C, regions, doors);
  if (C.mirrorDoors) C.mirrorDoors(doors);
  // Door types may have changed; keep the grid in sync for the edges array.
  for (const dr of doors) {
    if (dr.b < 0) continue;
    const i = dr.ty * G.w + dr.tx;
    G.setDoor(i, dr.dir, dr.type, dr.locked);
  }
  G.refreshEdges();

  for (const r of regions) { delete r._src; delete r.walkDist; delete r.walkable; }
  return { regions, doors };
}
