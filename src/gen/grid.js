// Mutable working grid used while a layout is being generated. It carries the same array names
// as the final Dungeon so the shared canStep/walkDistances helpers work on it directly.
import { DX, DY, OPP, KIND, EDGE } from '../shared/constants.js';
import { isWalkable, canStep, neighbour } from '../shared/dungeon.js';

export const PENDING = -2;   // corridor tile whose region is resolved later by connected components

export class Grid {
  constructor(w, h) {
    this.w = w; this.h = h;
    const n = this.n = w * h;
    this.kind = new Uint8Array(n);
    this.level = new Int8Array(n);
    this.region = new Int16Array(n).fill(-1);
    this.aux = new Uint8Array(n);
    this.liquid = new Uint8Array(n);
    this.door = new Uint8Array(n * 4);     // door edge type, stored on both sides
    this.locked = new Uint8Array(n * 4);
    this.edges = new Uint8Array(n * 4);
    this.regions = [];
    this.openJoin = false;                 // cavern method: region boundaries are open floor
    this.entrance = null;                  // {tx, ty, dir, type}
    this.blocked = new Uint8Array(n);      // 1: corridors may not use; 2: rooms may not use either
    this.sym = null;                       // optional symmetry hook (tomb)
    this.stairOk = null;                   // optional (tile, dir) -> bool veto for stairs
  }
  x(i) { return i % this.w; }
  y(i) { return (i / this.w) | 0; }
  at(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? y * this.w + x : -1; }
  nb(i, d) {
    const x = i % this.w + DX[d], y = ((i / this.w) | 0) + DY[d];
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? y * this.w + x : -1;
  }
  addRegion(type, shape, extra = {}) {
    const r = { id: this.regions.length, type, shape, tags: [], ...extra };
    this.regions.push(r);
    return r;
  }
  /** Mark tiles as walkable floor of a region. */
  paint(tiles, regionId, level = 0) {
    for (const i of tiles) { this.kind[i] = KIND.FLOOR; this.region[i] = regionId; this.level[i] = level; this.aux[i] = 0; this.liquid[i] = 0; }
  }
  clearTile(i) {
    this.kind[i] = KIND.VOID; this.region[i] = -1; this.level[i] = 0; this.aux[i] = 0; this.liquid[i] = 0;
    for (let d = 0; d < 4; d++) this.clearDoor(i, d);
  }
  setDoor(i, d, type, locked = false) {
    const j = this.nb(i, d);
    this.door[i * 4 + d] = type; this.locked[i * 4 + d] = locked ? 1 : 0;
    if (j >= 0) { this.door[j * 4 + OPP[d]] = type; this.locked[j * 4 + OPP[d]] = locked ? 1 : 0; }
  }
  clearDoor(i, d) { this.setDoor(i, d, 0, false); }
  hasDoor(i) { const b = i * 4; return this.door[b] || this.door[b + 1] || this.door[b + 2] || this.door[b + 3]; }
  doorCount(i) { const b = i * 4; return (this.door[b] ? 1 : 0) + (this.door[b + 1] ? 1 : 0) + (this.door[b + 2] ? 1 : 0) + (this.door[b + 3] ? 1 : 0); }
  isCorr(i) { return i >= 0 && this.region[i] === PENDING; }
  isEmpty(i) { return i >= 0 && this.kind[i] === KIND.VOID; }
  walkable(i) { return isWalkable(this, i); }

  refreshEdges() {
    const { n, kind, region, door, edges } = this;
    const ent = this.entrance;
    const entI = ent ? ent.ty * this.w + ent.tx : -1;
    for (let i = 0; i < n; i++) {
      const b = i * 4;
      if (kind[i] === KIND.VOID) { edges[b] = edges[b + 1] = edges[b + 2] = edges[b + 3] = 0; continue; }
      for (let d = 0; d < 4; d++) {
        const j = this.nb(i, d);
        let e;
        if (j < 0 || kind[j] === KIND.VOID) e = (i === entI && d === ent.dir) ? ent.type : EDGE.WALL;
        else if (door[b + d]) e = door[b + d];
        else if (region[i] === region[j] || this.openJoin) e = EDGE.OPEN;
        else e = EDGE.WALL;
        edges[b + d] = e;
      }
    }
  }

  /**
   * Walking distances from the entrance (edges are refreshed first).
   * @returns {Int32Array} -1 = unreachable
   */
  distances(secrets = true) {
    this.refreshEdges();
    const { n } = this;
    const dist = new Int32Array(n).fill(-1);
    const ent = this.entrance;
    if (!ent) return dist;
    const s = ent.ty * this.w + ent.tx;
    if (!isWalkable(this, s)) return dist;
    const q = new Int32Array(n);
    let qh = 0, qt = 0;
    q[qt++] = s; dist[s] = 0;
    const opts = { secrets };
    while (qh < qt) {
      const i = q[qh++];
      for (let d = 0; d < 4; d++) {
        if (!canStep(this, i, d, opts)) continue;
        const j = neighbour(this, i, d);
        if (dist[j] < 0) { dist[j] = dist[i] + 1; q[qt++] = j; }
      }
    }
    return dist;
  }

  /** True when every walkable tile can be reached from the entrance (secret doors passable). */
  allReachable() {
    // Mirrored plans (tomb) re-apply their symmetry before every validity check, so a feature
    // is judged on the full map it will produce.
    if (this.sym) this.sym();
    const dist = this.distances(true);
    for (let i = 0; i < this.n; i++) if (dist[i] < 0 && isWalkable(this, i)) return false;
    return true;
  }

  snapshot() {
    return { kind: this.kind.slice(), level: this.level.slice(), aux: this.aux.slice(), liquid: this.liquid.slice(),
      region: this.region.slice(), door: this.door.slice(), locked: this.locked.slice() };
  }
  restore(s) {
    this.kind.set(s.kind); this.level.set(s.level); this.aux.set(s.aux); this.liquid.set(s.liquid);
    this.region.set(s.region); this.door.set(s.door); this.locked.set(s.locked);
  }

  tilesOf(regionId) {
    const out = [];
    for (let i = 0; i < this.n; i++) if (this.region[i] === regionId) out.push(i);
    return out;
  }
}
