// Geometry for dressing: a half-inch occupancy field over the whole dungeon, per-region spaces that
// accept or reject a footprint, and the connectivity guard that keeps blocking props from cutting a
// room. Everything is conservative: a footprint is tested against every half-inch cell it touches,
// so the independent (centre-point) checks in test/dress.test.mjs always agree with it.
import { TILE, WALL_T, KIND, EDGE, N, E, S, W, DX, DY, OPP, ELEV } from '../shared/constants.js';
import { canStep, neighbour } from '../shared/dungeon.js';
import { PROPS } from '../props/catalog.js';

export const WALL_ROT = [0, -Math.PI / 2, Math.PI, Math.PI / 2];   // front into the room for a wall on edge N,E,S,W
export const INWARD = [[0, 1], [-1, 0], [0, -1], [1, 0]];           // unit vector into the room for edge N,E,S,W
// Repetition limits: per dungeon at size M (scaled by map area) and per room.
export const DUNGEON_CAP = { pipe: 10, mushrooms: 14, candles: 10, lava_vent: 10, rubble: 12, bones: 10 };
export const ROOM_CAP = { candles: 3, mushrooms: 4, lava_vent: 3, pipe: 3, rubble: 2, bones: 3 };
export const KEEP_R = 1.02;                                          // clearance from door/stairs/bridge middles
const FS = 0.5;
const EPS = 1e-4;
export const round3 = v => Math.round(v * 1000) / 1000;
export const round4 = v => Math.round(v * 10000) / 10000;

/** World midpoint of tile edge `dir`. */
export function edgeMid(tx, ty, dir) {
  return dir === N ? [tx * 2 + 1, ty * 2] : dir === E ? [tx * 2 + 2, ty * 2 + 1] : dir === S ? [tx * 2 + 1, ty * 2 + 2] : [tx * 2, ty * 2 + 1];
}

/** Footprint of a prop of `type` at (x,z) turned by rot. */
export function footprint(type, x, z, rot) {
  const P = PROPS[type];
  const hw = P.w / 2, hd = P.d / 2, c = Math.cos(rot), s = Math.sin(rot);
  return { x, z, rot, hw, hd, c, s, ex: Math.abs(c) * hw + Math.abs(s) * hd, ez: Math.abs(s) * hw + Math.abs(c) * hd };
}

function overlapsCell(fp, cx0, cz0, half = 0.25, shrink = 0) {
  // Rotated rectangle against an axis-aligned square (centre cx0,cz0, half-size `half`).
  const h = half - shrink;
  if (Math.min(fp.x + fp.ex, cx0 + h) - Math.max(fp.x - fp.ex, cx0 - h) <= EPS) return false;
  if (Math.min(fp.z + fp.ez, cz0 + h) - Math.max(fp.z - fp.ez, cz0 - h) <= EPS) return false;
  const aligned = Math.abs(fp.s) < 1e-9 || Math.abs(fp.c) < 1e-9;
  if (aligned) return true;
  const dx = cx0 - fp.x, dz = cz0 - fp.z;
  const pu = dx * fp.c - dz * fp.s, pv = dx * fp.s + dz * fp.c;
  const ext = h * (Math.abs(fp.c) + Math.abs(fp.s));
  return Math.abs(pu) < fp.hw + ext - EPS && Math.abs(pv) < fp.hd + ext - EPS;
}

/** Do two footprints overlap (or come closer than `gap`)? */
export function fpOverlap(a, b, gap = 0.02) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const axes = [[a.c, -a.s, a.hw, a.hd, 0], [a.s, a.c, a.hw, a.hd, 1], [b.c, -b.s, b.hw, b.hd, 0], [b.s, b.c, b.hw, b.hd, 1]];
  for (const [ax, az] of axes) {
    const ra = a.hw * Math.abs(ax * a.c - az * a.s) + a.hd * Math.abs(ax * a.s + az * a.c);
    const rb = b.hw * Math.abs(ax * b.c - az * b.s) + b.hd * Math.abs(ax * b.s + az * b.c);
    if (Math.abs(dx * ax + dz * az) - ra - rb >= gap) return false;
  }
  return true;
}

export function pointDist(fp, px, pz) {
  const dx = px - fp.x, dz = pz - fp.z;
  const lx = dx * fp.c - dz * fp.s, lz = dx * fp.s + dz * fp.c;
  return Math.hypot(Math.max(Math.abs(lx) - fp.hw, 0), Math.max(Math.abs(lz) - fp.hd, 0));
}

/** The half-inch field: which region owns each cell, at which level. Wall insets are excluded. */
export function buildField(d) {
  const fw = d.w * 4, fh = d.h * 4;
  const own = new Int16Array(fw * fh).fill(-1);
  const lvl = new Int8Array(fw * fh);
  for (let ty = 0; ty < d.h; ty++) for (let tx = 0; tx < d.w; tx++) {
    const i = ty * d.w + tx;
    if (d.kind[i] !== KIND.FLOOR || d.region[i] < 0) continue;
    const e = k => d.edges[i * 4 + k] !== EDGE.OPEN;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      if ((sy === 0 && e(N)) || (sy === 3 && e(S)) || (sx === 0 && e(W)) || (sx === 3 && e(E))) continue;
      const f = (ty * 4 + sy) * fw + tx * 4 + sx;
      own[f] = d.region[i]; lvl[f] = d.level[i];
    }
  }
  // Points that must stay clear: door middles, stairs ends, bridge ends.
  const keep = [], seen = new Set();
  const add = (tx, ty, dir) => {
    const [x, z] = edgeMid(tx, ty, dir), k = x * 1000 + z;
    if (!seen.has(k)) { seen.add(k); keep.push({ x, z }); }
  };
  for (let ty = 0; ty < d.h; ty++) for (let tx = 0; tx < d.w; tx++) {
    const i = ty * d.w + tx;
    for (let dir = 0; dir < 4; dir++) {
      const e = d.edges[i * 4 + dir];
      if (e === EDGE.DOOR || e === EDGE.SECRET || e === EDGE.ARCH || e === EDGE.GATE) add(tx, ty, dir);
    }
    if (d.kind[i] === KIND.STAIRS) { add(tx, ty, d.aux[i]); add(tx, ty, OPP[d.aux[i]]); }
    else if (d.kind[i] === KIND.BRIDGE) { const a = d.aux[i] === 0 ? [N, S] : [E, W]; add(tx, ty, a[0]); add(tx, ty, a[1]); }
  }
  const scale = (d.w * d.h) / (16 * 12);
  const caps = {};
  for (const [t, c] of Object.entries(DUNGEON_CAP)) caps[t] = Math.max(2, Math.round(c * scale));
  return { d, fw, fh, own, lvl, keep, torches: [], caps, counts: {} };
}

/** One region's placement space. */
export class Space {
  constructor(F, region) {
    const d = F.d;
    this.F = F; this.d = d; this.r = region; this.id = region.id;
    this.force = false;     // required props ignore repetition caps
    this.rc = {};
    this.items = [];        // placed footprints: { type, fp, h, wall, yb, blocks, prop }
    this.props = [];
    this.floorTiles = region.tiles.filter(i => d.kind[i] === KIND.FLOOR);
    this.corridor = !(region.number > 0);
    const x0 = region.x0 * 2 - KEEP_R - 0.1, x1 = (region.x1 + 1) * 2 + KEEP_R + 0.1;
    const z0 = region.y0 * 2 - KEEP_R - 0.1, z1 = (region.y1 + 1) * 2 + KEEP_R + 0.1;
    this.keep = F.keep.filter(k => k.x >= x0 && k.x <= x1 && k.z >= z0 && k.z <= z1);
    this._initCells();
    this._clear = null;
  }

  // ---- 1-inch walkability cells, used for the "does it cut the room" check ----
  _initCells() {
    const { d, r } = this;
    this.cw = (r.x1 - r.x0 + 1) * 2; this.ch = (r.y1 - r.y0 + 1) * 2;
    const n = this.cw * this.ch;
    this.walk = new Uint8Array(n);
    this.adj = new Uint8Array(n);
    const inReg = new Set(r.tiles);
    const ports = [];
    const cellOf = (tx, ty, sx, sy) => ((ty - r.y0) * 2 + sy) * this.cw + (tx - r.x0) * 2 + sx;
    const edgeCells = (tx, ty, dir) => [0, 1].map(q => cellOf(tx, ty, dir === N || dir === S ? q : dir === W ? 0 : 1, dir === W || dir === E ? q : dir === N ? 0 : 1));
    for (const i of r.tiles) {
      const k = d.kind[i];
      if (k !== KIND.FLOOR && k !== KIND.STAIRS && k !== KIND.BRIDGE) continue;
      const tx = i % d.w, ty = (i / d.w) | 0;
      for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) this.walk[cellOf(tx, ty, sx, sy)] = 1;
    }
    for (const i of r.tiles) {
      const k = d.kind[i];
      if (k !== KIND.FLOOR && k !== KIND.STAIRS && k !== KIND.BRIDGE) continue;
      const tx = i % d.w, ty = (i / d.w) | 0;
      for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
        const c = cellOf(tx, ty, sx, sy);
        let m = 0;
        if (sy === 1) m |= 1 << N;
        if (sy === 0) m |= 1 << S;
        if (sx === 0) m |= 1 << E;
        if (sx === 1) m |= 1 << W;
        for (const dir of [N, E, S, W]) {
          const onEdge = (dir === N && sy === 0) || (dir === S && sy === 1) || (dir === E && sx === 1) || (dir === W && sx === 0);
          if (!onEdge) continue;
          const j = neighbour(d, i, dir);
          if (j >= 0 && canStep(d, i, dir) && inReg.has(j)) m |= 1 << dir;
        }
        this.adj[c] = m;
      }
      // One port per passable edge that leads out of the region: its two cells are alternatives.
      for (const dir of [N, E, S, W]) {
        const j = neighbour(d, i, dir);
        if (j < 0 || !canStep(d, i, dir) || inReg.has(j)) continue;
        ports.push(edgeCells(tx, ty, dir));
      }
    }
    for (const dr of d.doors) {
      let tx, ty, dir;
      if (dr.a === this.id) { tx = dr.tx; ty = dr.ty; dir = dr.dir; }
      else if (dr.b === this.id) { tx = dr.tx + DX[dr.dir]; ty = dr.ty + DY[dr.dir]; dir = OPP[dr.dir]; }
      else continue;
      const cs = edgeCells(tx, ty, dir);
      ports.push(cs);
    }
    // Merge the per-cell ports of one open edge: ports sharing a cell pair are one port.
    this.ports = ports;
    this.blk = new Uint8Array(n);
    this.base = this._portClasses();
  }

  _portClasses() {
    const { walk, adj, blk, cw, ch } = this;
    const n = cw * ch, lab = new Int32Array(n).fill(-1);
    let nl = 0; const stack = [];
    for (let s = 0; s < n; s++) {
      if (!walk[s] || blk[s] || lab[s] >= 0) continue;
      lab[s] = nl; stack.push(s);
      while (stack.length) {
        const c = stack.pop(), m = adj[c], x = c % cw;
        if ((m & 1) && c >= cw && walk[c - cw] && !blk[c - cw] && lab[c - cw] < 0) { lab[c - cw] = nl; stack.push(c - cw); }
        if ((m & 2) && x < cw - 1 && walk[c + 1] && !blk[c + 1] && lab[c + 1] < 0) { lab[c + 1] = nl; stack.push(c + 1); }
        if ((m & 4) && c + cw < n && walk[c + cw] && !blk[c + cw] && lab[c + cw] < 0) { lab[c + cw] = nl; stack.push(c + cw); }
        if ((m & 8) && x > 0 && walk[c - 1] && !blk[c - 1] && lab[c - 1] < 0) { lab[c - 1] = nl; stack.push(c - 1); }
      }
      nl++;
    }
    // Ports join the components of their free cells.
    const par = Array.from({ length: nl }, (_, i) => i);
    const find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    const out = [];
    for (const p of this.ports) {
      const ls = p.map(c => lab[c]).filter(l => l >= 0);
      if (!ls.length) { out.push(-1); continue; }
      for (let k = 1; k < ls.length; k++) par[find(ls[k])] = find(ls[0]);
      out.push(ls[0]);
    }
    return out.map(l => (l < 0 ? -1 : find(l)));
  }

  _connectedAfter() {
    const now = this._portClasses();
    const map = new Map();
    for (let k = 0; k < now.length; k++) {
      if (this.base[k] < 0) continue;
      if (now[k] < 0) return false;
      const want = map.get(this.base[k]);
      if (want === undefined) map.set(this.base[k], now[k]); else if (want !== now[k]) return false;
    }
    return true;
  }

  _blockedCells(fp) {
    const { r } = this, out = [];
    const ox = r.x0 * 2, oz = r.y0 * 2;
    const c0 = Math.max(0, Math.floor(fp.x - fp.ex - ox)), c1 = Math.min(this.cw - 1, Math.floor(fp.x + fp.ex - ox));
    const r0 = Math.max(0, Math.floor(fp.z - fp.ez - oz)), r1 = Math.min(this.ch - 1, Math.floor(fp.z + fp.ez - oz));
    for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
      if (overlapsCell(fp, ox + cx + 0.5, oz + cy + 0.5, 0.5, 0.05)) out.push(cy * this.cw + cx);
    }
    return out;
  }

  // ---- queries ----
  /** Distance (in half-inch cells) from each cell to the nearest cell not owned by this region. */
  clearAt(x, z) {
    if (!this._clear) this._buildClear();
    const f = this._fi(x, z);
    return f < 0 ? 0 : this._clear[f];
  }
  _fi(x, z) {
    const { F } = this;
    const cx = Math.floor(x / FS), cz = Math.floor(z / FS);
    return cx < 0 || cz < 0 || cx >= F.fw || cz >= F.fh ? -1 : cz * F.fw + cx;
  }
  _buildClear() {
    const { F } = this, { fw, fh, own } = F;
    const clear = new Uint8Array(fw * fh);
    const r = this.r, x0 = Math.max(0, r.x0 * 4 - 1), x1 = Math.min(fw - 1, (r.x1 + 1) * 4), z0 = Math.max(0, r.y0 * 4 - 1), z1 = Math.min(fh - 1, (r.y1 + 1) * 4);
    const q = [];
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const f = z * fw + x;
      if (own[f] !== this.id) { clear[f] = 0; q.push(f); } else clear[f] = 255;
    }
    // Outside the scanned box counts as not owned: seed the box border.
    let h = 0;
    while (h < q.length) {
      const f = q[h++], v = clear[f] + 1, x = f % fw, z = (f / fw) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = x + dx, nz = z + dz;
        if (nx < x0 || nx > x1 || nz < z0 || nz > z1) continue;
        const g = nz * fw + nx;
        if (clear[g] > v && own[g] === this.id) { clear[g] = v; q.push(g); }
      }
    }
    this._clear = clear;
  }

  /** Are all half-inch cells under the footprint owned by this region at one level? Returns the level or null. */
  cellsOK(fp) {
    const { F } = this, { fw, own, lvl } = F;
    const c0 = Math.floor((fp.x - fp.ex) / FS + 1e-6), c1 = Math.floor((fp.x + fp.ex) / FS - 1e-6);
    const r0 = Math.floor((fp.z - fp.ez) / FS + 1e-6), r1 = Math.floor((fp.z + fp.ez) / FS - 1e-6);
    let level = null;
    for (let cz = r0; cz <= r1; cz++) for (let cx = c0; cx <= c1; cx++) {
      if (cx < 0 || cz < 0 || cx >= fw || cz >= F.fh) return null;
      if (!overlapsCell(fp, (cx + 0.5) * FS, (cz + 0.5) * FS)) continue;
      const f = cz * fw + cx;
      if (own[f] !== this.id) return null;
      if (level === null) level = lvl[f]; else if (level !== lvl[f]) return null;
    }
    return level;
  }

  keepOK(fp, r = KEEP_R) {
    for (const k of this.keep) if (pointDist(fp, k.x, k.z) < r) return false;
    return true;
  }

  /** Floor-prop vs everything already placed. Wall props only conflict with tall floor props near them. */
  itemsOK(fp, h, wall, yb) {
    for (const it of this.items) {
      if (!wall && !it.wall) { if (fpOverlap(fp, it.fp)) return false; continue; }
      if (wall && it.wall) { if (fpOverlap(fp, it.fp, 0.05)) return false; continue; }
      const fl = wall ? it : { fp, h }, wl = wall ? { fp, yb } : it;
      if (fl.h > wl.yb - 0.05 && fpOverlap(fl.fp, wl.fp, 0.3)) return false;
    }
    return true;
  }

  // ---- placement ----
  /** Try to place a floor or corner prop. Returns the Prop or null. */
  capped(type) {
    if (this.force) return false;
    const rc = ROOM_CAP[type];
    if (rc !== undefined && (this.rc[type] || 0) >= (this.corridor && type === 'pipe' ? 6 : rc)) return true;
    const c = this.F.caps[type];
    return c !== undefined && (this.F.counts[type] || 0) >= c;
  }
  _count(type, k) { this.rc[type] = (this.rc[type] || 0) + k; this.F.counts[type] = (this.F.counts[type] || 0) + k; }

  place(type, x, z, rot, o = {}) {
    const P = PROPS[type];
    if (this.capped(type)) return null;
    x = round3(x); z = round3(z); rot = round4(rot);
    const fp = footprint(type, x, z, rot);
    const level = this.cellsOK(fp);
    if (level === null) return null;
    if (P.mount === 'corner' && !this._cornerOK(x, z)) return null;
    if (!this.keepOK(fp, o.keep ?? KEEP_R)) return null;
    if (!this.itemsOK(fp, type.startsWith('mini') ? 0 : P.h, false, 0)) return null;
    let cells = null;
    if (P.blocks) {
      if (this.corridor) return null;
      cells = this._blockedCells(fp);
      for (const c of cells) this.blk[c]++;
      const ok = this._connectedAfter();
      if (!ok) { for (const c of cells) this.blk[c]--; return null; }
    }
    const tx = Math.min(this.d.w - 1, Math.max(0, Math.floor(x / TILE))), ty = Math.min(this.d.h - 1, Math.max(0, Math.floor(z / TILE)));
    const prop = { type, x, z, y: level * ELEV, rot, variant: o.variant ?? 0, region: this.id, tile: ty * this.d.w + tx, blocks: P.blocks, mount: P.mount };
    this.items.push({ type, fp, h: type.startsWith('mini') ? 0 : P.h, wall: false, yb: 0, blocks: P.blocks, cells, prop });
    this.props.push(prop);
    this._count(type, 1);
    return prop;
  }

  _cornerOK(X, Z) {
    const { d } = this;
    if (Math.abs(X / TILE - Math.round(X / TILE)) > 1e-6 || Math.abs(Z / TILE - Math.round(Z / TILE)) > 1e-6) return false;
    const gx = Math.round(X / TILE), gz = Math.round(Z / TILE);
    const ts = [[gx - 1, gz - 1], [gx, gz - 1], [gx - 1, gz], [gx, gz]];
    let lv = null;
    for (const [tx, ty] of ts) {
      if (tx < 0 || ty < 0 || tx >= d.w || ty >= d.h) return false;
      const i = ty * d.w + tx;
      if (d.kind[i] !== KIND.FLOOR || d.region[i] !== this.id) return false;
      if (lv === null) lv = d.level[i]; else if (lv !== d.level[i]) return false;
    }
    const at = (tx, ty, dir) => d.edges[(ty * d.w + tx) * 4 + dir];
    return at(gx - 1, gz - 1, E) === EDGE.OPEN && at(gx, gz - 1, W) === EDGE.OPEN && at(gx - 1, gz, E) === EDGE.OPEN && at(gx, gz, W) === EDGE.OPEN &&
      at(gx - 1, gz - 1, S) === EDGE.OPEN && at(gx - 1, gz, N) === EDGE.OPEN && at(gx, gz - 1, S) === EDGE.OPEN && at(gx, gz, N) === EDGE.OPEN;
  }

  /** Wall prop on the WALL edge `dir` of floor tile `tile`; `along` is the world coordinate along that wall. */
  placeWall(type, tile, dir, along, mountY, o = {}) {
    const { d } = this, P = PROPS[type];
    if (this.capped(type)) return null;
    if (d.kind[tile] !== KIND.FLOOR || d.region[tile] !== this.id || d.edges[tile * 4 + dir] !== EDGE.WALL) return null;
    const tx = tile % d.w, ty = (tile / d.w) | 0;
    const lo = (dir === N || dir === S ? tx : ty) * 2;
    along = round3(along);
    if (along - P.w / 2 < lo + 0.04 || along + P.w / 2 > lo + 2 - 0.04) return null;
    let fx, fz;
    if (dir === N) { fx = along; fz = ty * 2 + WALL_T; } else if (dir === S) { fx = along; fz = ty * 2 + 2 - WALL_T; }
    else if (dir === W) { fx = tx * 2 + WALL_T; fz = along; } else { fx = tx * 2 + 2 - WALL_T; fz = along; }
    const rot = WALL_ROT[dir], [nx, nz] = INWARD[dir];
    const fp = footprint(type, round3(fx + nx * P.d / 2), round3(fz + nz * P.d / 2), rot);
    const level = this.cellsOK(fp);
    if (level === null || level !== d.level[tile]) return null;
    if (!this.keepOK(fp, o.keep ?? KEEP_R)) return null;
    if (!this.itemsOK(fp, P.h, true, mountY)) return null;
    if (P.light) {
      for (const t of this.F.torches) if (Math.hypot(t.x - fx, t.z - fz) < (o.spacing ?? 4.8)) return null;
    }
    const prop = { type, x: round3(fx), z: round3(fz), y: round3(level * ELEV + mountY), rot, variant: o.variant ?? 0, region: this.id, tile, blocks: false, mount: 'wall', dir };
    this.items.push({ type, fp, h: P.h, wall: true, yb: mountY, blocks: false, cells: null, prop });
    this.props.push(prop);
    this._count(type, 1);
    if (type === 'torch') this.F.torches.push({ x: fx, z: fz });
    return prop;
  }

  /** Hold a spot for a miniature that will appear at a higher dressing level. */
  reserve(type, x, z, rot) {
    this.items.push({ type, fp: footprint(type, x, z, rot), h: 0, wall: false, yb: 0, blocks: false, cells: null, prop: null, reserved: true });
  }
  unreserve(spots) {
    this.items = this.items.filter(it => !(it.reserved && spots.some(s => s.type === it.type && s.x === it.fp.x && s.z === it.fp.z)));
  }

  mark() { return { items: this.items.length, props: this.props.length, torches: this.F.torches.length }; }
  rollback(m) {
    while (this.items.length > m.items) {
      const it = this.items.pop();
      if (it.prop) this._count(it.type, -1);
      if (it.cells) for (const c of it.cells) this.blk[c]--;
    }
    this.props.length = m.props;
    this.F.torches.length = m.torches;
  }
}
