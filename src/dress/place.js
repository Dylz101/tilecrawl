// Placement policies: how a person would arrange a piece. Each policy proposes candidate spots,
// scores them, and offers them to Space.place in order until one fits. All randomness comes from
// the rng passed in, so the same dungeon always lands the same way.
import { N, E, S, W, EDGE, KIND } from '../shared/constants.js';
import { PROPS } from '../props/catalog.js';
import { WALL_ROT, INWARD, footprint, round3 } from './space.js';

const TAU = Math.PI * 2;
export const MOUNT_Y = { torch: 1.0, banner: 0.5, shackles: 0.8, wall_carving: 0.4, pipe: 1.1 };
export const faceTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

export function regionInfo(d, r) {
  const tiles = r.tiles.filter(i => d.kind[i] === KIND.FLOOR);
  let sx = 0, sz = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const i of tiles) {
    const tx = i % d.w, ty = (i / d.w) | 0;
    sx += tx * 2 + 1; sz += ty * 2 + 1;
    x0 = Math.min(x0, tx * 2); x1 = Math.max(x1, tx * 2 + 2); z0 = Math.min(z0, ty * 2); z1 = Math.max(z1, ty * 2 + 2);
  }
  const A = Math.max(1, tiles.length);
  const doors = [];
  for (const dr of d.doors) {
    let tx, ty, dir, other;
    if (dr.a === r.id) { tx = dr.tx; ty = dr.ty; dir = dr.dir; other = dr.b; }
    else if (dr.b === r.id) { tx = dr.tx + [0, 1, 0, -1][dr.dir]; ty = dr.ty + [-1, 0, 1, 0][dr.dir]; dir = [2, 3, 0, 1][dr.dir]; other = dr.a; }
    else continue;
    const mid = dir === N ? [tx * 2 + 1, ty * 2] : dir === E ? [tx * 2 + 2, ty * 2 + 1] : dir === S ? [tx * 2 + 1, ty * 2 + 2] : [tx * 2, ty * 2 + 1];
    const od = other < 0 ? -1 : (d.regions[other].depth ?? 9);
    doors.push({ x: mid[0], z: mid[1], dir, tile: ty * d.w + tx, od, other, type: dr.type });
  }
  let door = null;
  for (const dr of doors) if (!door || dr.od < door.od) door = dr;
  const cx = sx / A, cz = sz / A;
  return { tiles, A, cx, cz, x0, x1, z0, z1, mx: (x0 + x1) / 2, mz: (z0 + z1) / 2, longX: (x1 - x0) >= (z1 - z0), doors, door, r };
}

function normExt(type, rot, nx, nz) {
  const P = PROPS[type], c = Math.cos(rot), s = Math.sin(rot);
  return Math.abs(nx * c - nz * s) * P.w / 2 + Math.abs(nx * s + nz * c) * P.d / 2;
}

/** Wall-hugging candidates for a floor prop: back (or long side, with side=true) against each wall edge. */
export function wallCands(C, type, side = false) {
  const { d, S: sp } = C, out = [];
  for (const i of sp.floorTiles) {
    const tx = i % d.w, ty = (i / d.w) | 0;
    for (let dir = 0; dir < 4; dir++) {
      if (d.edges[i * 4 + dir] !== EDGE.WALL) continue;
      const rot = WALL_ROT[dir] + (side ? Math.PI / 2 : 0);
      const [nx, nz] = INWARD[dir];
      const ext = normExt(type, rot, nx, nz) + 0.01;
      const lo = (dir === N || dir === S ? tx : ty) * 2;
      for (let s = 0.25; s <= 1.76; s += 0.25) {
        const a = lo + s;
        let x, z;
        if (dir === N) { x = a; z = ty * 2 + 0.5 + ext; } else if (dir === S) { x = a; z = ty * 2 + 1.5 - ext; }
        else if (dir === W) { x = tx * 2 + 0.5 + ext; z = a; } else { x = tx * 2 + 1.5 - ext; z = a; }
        out.push({ x, z, rot, dir, tile: i, along: a });
      }
    }
  }
  return out;
}

/** Candidate positions on a half-inch lattice over the region. */
export function gridCands(C, rots, step = 0.5, jitter = 0, rng = null) {
  const { info: I, S: sp } = C, out = [];
  if (I.A <= 6) step = Math.min(step, 0.25);
  for (let z = I.z0 + 0.5; z < I.z1; z += step) for (let x = I.x0 + 0.5; x < I.x1; x += step) {
    const cl = sp.clearAt(x, z);
    if (cl < 1) continue;
    for (const r of rots) {
      const jx = jitter && rng ? rng.range(-jitter, jitter) : 0, jz = jitter && rng ? rng.range(-jitter, jitter) : 0;
      out.push({ x: x + jx, z: z + jz, rot: r, cl });
    }
  }
  return out;
}

export function cornerness(C, c, type) {
  const fp = footprint(type, c.x, c.z, c.rot), sp = C.S;
  let n = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (sp.clearAt(c.x + dx * (fp.ex + 0.3), c.z + dz * (fp.ez + 0.3)) === 0) n++;
  }
  return n;
}

/** Bonus for sitting snugly beside (and parallel to) a prop of the same type, so repeats form rows. */
function alignBonus(C, type, c) {
  let b = 0;
  for (const it of C.S.items) {
    if (it.type !== type || it.wall) continue;
    const dr = Math.abs(((c.rot - it.fp.rot) % Math.PI + Math.PI * 1.5) % Math.PI - Math.PI / 2);
    if (dr > 0.02) continue;
    const dx = c.x - it.fp.x, dz = c.z - it.fp.z;
    const lx = dx * it.fp.c - dz * it.fp.s, lz = dx * it.fp.s + dz * it.fp.c;
    if (Math.abs(lz) < 0.12 && Math.abs(lx) < it.fp.hw * 2 + 0.45) b = Math.max(b, 4);
    else if (Math.abs(lx) < 0.12 && Math.abs(lz) < it.fp.hd * 2 + 0.45) b = Math.max(b, 3);
  }
  return b;
}

export function pickPlace(C, type, cands, score, rng, noise = 1.5, maxTry = 70) {
  const variant = rng.int(0, 7);
  const sc = cands.map(c => ({ c, s: score(c) + rng.next() * noise }));
  sc.sort((a, b) => b.s - a.s);
  let tries = 0;
  for (const { c } of sc) {
    const p = C.S.place(type, c.x, c.z, c.rot, { variant });
    if (p) return p;
    if (++tries >= maxTry) break;
  }
  return null;
}

const doorDist = (C, c) => (C.info.door ? dist(c.x, c.z, C.info.door.x, C.info.door.z) : 0);

/** Against a wall. Options: far, near, corner, side, mid. */
export function pWall(C, type, rng, o = {}) {
  const cands = wallCands(C, type, !!o.side);
  const P = PROPS[type];
  const score = c => {
    let s = alignBonus(C, type, c);
    const dd = doorDist(C, c);
    if (o.far) s += 0.6 * dd;
    if (o.near) s -= 0.5 * dd;
    if (P.blocks && dd < 2.8) s -= 2.5;
    const cn = cornerness(C, c, type);
    s += (o.corner ? 4 : 0.5) * cn;
    if (o.mid) {
      const lat = C.info.longX === (c.dir === N || c.dir === S) ? Math.abs(c.along - (c.dir === N || c.dir === S ? C.info.mx : C.info.mz)) : 9;
      s -= 0.9 * lat;
    }
    return s;
  };
  return pickPlace(C, type, cands, score, rng, o.noise ?? 1.5);
}

export function pCentre(C, type, rng, o = {}) {
  const P = PROPS[type];
  const ax = o.ax ?? C.info.cx, az = o.az ?? C.info.cz;
  const rots = o.rots ?? [C.info.longX ? 0 : Math.PI / 2];
  const cands = gridCands(C, rots, 0.5);
  const score = c => -dist(c.x, c.z, ax, az) + Math.min(c.cl, 4) * 0.3 - (P.blocks && C.info.door && doorDist(C, c) < 2.4 ? 2 : 0);
  return pickPlace(C, type, cands, score, rng, o.noise ?? 0.8);
}

/** Natural objects: free rotation, jittered positions, biased to walls or corners (or open floor). */
export function pNatural(C, type, rng, o = {}) {
  const where = o.where || 'wall';
  const rots = [0, 1, 2].map(() => rng.range(0, TAU));
  let cands = gridCands(C, [0], 0.5, 0.2, rng);
  if (cands.length > 140) { rng.shuffle(cands); cands = cands.slice(0, 140); }
  cands = cands.map(c => ({ ...c, rot: rots[(rng.int(0, 2))] }));
  const score = c => {
    if (where === 'open') return Math.min(c.cl, 6) + (o.anchor ? -dist(c.x, c.z, o.anchor.x, o.anchor.z) * 0.5 : 0);
    const cn = cornerness(C, c, type);
    if (where === 'corner') return cn * 3 - Math.abs(c.cl - 2) * 0.3;
    return 3 - Math.abs(c.cl - 2) * 1.2 + cn * 0.8;
  };
  return pickPlace(C, type, cands, score, rng, o.noise ?? 2.5);
}

/** A cluster: a seed near a wall or corner and a few neighbours around it. types = [[type, weight]]. */
export function pCluster(C, types, n, rng, o = {}) {
  const pickType = () => rng.weighted(types.map(t => t[0]), types.map(t => t[1]));
  let t0 = pickType();
  let seed = null;
  for (let k = 0; k < 4 && !seed; k++) seed = pNatural(C, t0, rng.fork('seed' + k), { where: o.where || 'wall' });
  if (!seed) { t0 = types[types.length - 1][0]; seed = pNatural(C, t0, rng.fork('seedb'), { where: 'wall' }); }
  if (!seed) return 0;
  let got = 1;
  for (let k = 1; k < n; k++) {
    const type = pickType();
    const variant = rng.int(0, 7);
    for (let t = 0; t < 16; t++) {
      const a = rng.range(0, TAU), r = rng.range(0.75, 1.7);
      if (C.S.place(type, seed.x + Math.cos(a) * r, seed.z + Math.sin(a) * r, rng.range(0, TAU), { variant })) { got++; break; }
    }
  }
  return got;
}

/** Mirror a placement across the room's centre line along its long axis (formal rooms). */
export function mirror(C, x, z, rot) {
  const I = C.info;
  return I.longX ? { x, z: 2 * I.mz - z, rot: Math.PI - rot } : { x: 2 * I.mx - x, z, rot: -rot };
}

/** Symmetric pair of wall pieces. Returns the first prop or null. */
export function pPair(C, type, rng, o = {}) {
  const sp = C.S;
  const cands = wallCands(C, type, !!o.side);
  const P = PROPS[type];
  const score = c => {
    let s = alignBonus(C, type, c) + 0.4 * cornerness(C, c, type) - (P.blocks && doorDist(C, c) < 2.8 ? 2.5 : 0);
    s += o.far ? 0.4 * doorDist(C, c) : 0;
    return s;
  };
  const variant = rng.int(0, 7);
  const sc = cands.map(c => ({ c, s: score(c) + rng.next() * 2 }));
  sc.sort((a, b) => b.s - a.s);
  let tries = 0;
  for (const { c } of sc) {
    const m = sp.mark();
    const a = sp.place(type, c.x, c.z, c.rot, { variant });
    if (a) {
      const q = mirror(C, c.x, c.z, c.rot);
      if (Math.hypot(q.x - c.x, q.z - c.z) > 0.6 && sp.place(type, q.x, q.z, q.rot, { variant })) return a;
      sp.rollback(m);
    }
    if (++tries > 90) break;
  }
  return null;
}

/** Wall hangings and wall-mounted pieces. */
export function pDecor(C, type, rng, o = {}) {
  const { d, S: sp, info: I } = C;
  const P = PROPS[type];
  const my = o.y ?? MOUNT_Y[type] ?? 1.0;
  const cands = [];
  for (const i of sp.floorTiles) {
    const tx = i % d.w, ty = (i / d.w) | 0;
    for (let dir = 0; dir < 4; dir++) {
      if (d.edges[i * 4 + dir] !== EDGE.WALL) continue;
      const lo = (dir === N || dir === S ? tx : ty) * 2;
      for (let s = P.w / 2 + 0.05; s <= 2 - P.w / 2 - 0.04; s += 0.25) cands.push({ tile: i, dir, along: lo + s });
    }
  }
  const same = sp.items.filter(it => it.type === type && it.wall);
  const score = c => {
    const [x, z] = c.dir === N || c.dir === S ? [c.along, (c.tile / d.w | 0) * 2 + (c.dir === N ? 0.5 : 1.5)] : [(c.tile % d.w) * 2 + (c.dir === W ? 0.5 : 1.5), c.along];
    let s = 0;
    let md = 9;
    for (const it of same) md = Math.min(md, dist(x, z, it.prop.x, it.prop.z));
    s += Math.min(md, 6) * 0.6;
    if (o.centred) s -= 0.5 * (c.dir === N || c.dir === S ? Math.abs(x - I.mx) : Math.abs(z - I.mz));
    if (o.far && I.door) s += 0.3 * dist(x, z, I.door.x, I.door.z);
    return s;
  };
  const variant = rng.int(0, 7);
  const sc = cands.map(c => ({ c, s: score(c) + rng.next() * 1.5 }));
  sc.sort((a, b) => b.s - a.s);
  let tries = 0;
  for (const { c } of sc) {
    const p = sp.placeWall(type, c.tile, c.dir, c.along, my, { variant });
    if (p) return p;
    if (++tries > 60) break;
  }
  return null;
}

/** Wall-prop pair mirrored across the room (formal rooms). */
export function pDecorPair(C, type, rng, o = {}) {
  const sp = C.S;
  const m = sp.mark();
  const a = pDecor(C, type, rng, o);
  if (!a) return null;
  // The mirrored wall piece: the wall edge facing the mirrored point.
  const q = mirror(C, a.x, a.z, a.rot), d = C.d;
  const mdir = a.dir === N || a.dir === S ? (C.info.longX ? (a.dir === N ? S : N) : a.dir) : (C.info.longX ? a.dir : (a.dir === E ? W : E));
  const [inx, inz] = INWARD[mdir];
  const tx = Math.floor((q.x - inx * 0.3) / 2), ty = Math.floor((q.z - inz * 0.3) / 2);
  if (tx < 0 || ty < 0 || tx >= d.w || ty >= d.h) { sp.rollback(m); return null; }
  const tile = ty * d.w + tx;
  const along = mdir === N || mdir === S ? q.x : q.z;
  const p = sp.placeWall(type, tile, mdir, along, o.y ?? MOUNT_Y[type] ?? 1.0, { variant: a.variant });
  if (!p) { sp.rollback(m); return null; }
  return a;
}

/** Torches (and other wall lights): spread along walls, preferring the neighbourhood of doors when there is no light yet. */
export function pTorch(C, rng, o = {}) {
  const { d, S: sp, info: I } = C;
  const P = PROPS.torch;
  const cands = [];
  for (const i of sp.floorTiles) {
    const tx = i % d.w, ty = (i / d.w) | 0;
    for (let dir = 0; dir < 4; dir++) {
      if (d.edges[i * 4 + dir] !== EDGE.WALL) continue;
      const lo = (dir === N || dir === S ? tx : ty) * 2;
      for (const s of [0.5, 1.0, 1.5]) cands.push({ tile: i, dir, along: lo + s });
    }
  }
  const lights = sp.items.filter(it => PROPS[it.type].light).map(it => (it.wall ? it.prop : it.prop));
  const score = c => {
    const x = c.dir === N || c.dir === S ? c.along : (c.tile % d.w) * 2 + (c.dir === W ? 0.5 : 1.5);
    const z = c.dir === N || c.dir === S ? (c.tile / d.w | 0) * 2 + (c.dir === N ? 0.5 : 1.5) : c.along;
    let md = 9;
    for (const l of lights) md = Math.min(md, dist(x, z, l.x, l.z));
    let s = Math.min(md, 9);
    // Deliberate look: beside doorways, otherwise on tile centres so spacing comes out even.
    if (!sp.corridor) {
      let nd = 99;
      for (const dr of I.doors) nd = Math.min(nd, dist(x, z, dr.x, dr.z));
      if (nd > 1.5 && nd < 3.6) s += lights.length ? 1.2 : 2.5;
    }
    if (Math.abs((c.along % 2 + 2) % 2 - 1) < 0.01) s += 0.9;
    return s;
  };
  const variant = rng.int(0, 7);
  const sc = cands.map(c => ({ c, s: score(c) + rng.next() * 1.2 }));
  sc.sort((a, b) => b.s - a.s);
  let tries = 0;
  for (const spacing of lights.length ? [4.8] : [4.8, 4.2]) {
    tries = 0;
    for (const { c } of sc) {
      const p = sp.placeWall('torch', c.tile, c.dir, c.along, MOUNT_Y.torch, { variant, spacing });
      if (p) return p;
      if (++tries > 80) break;
    }
  }
  return null;
}

/** Flank the main door with a symmetric pair (wall-backed floor pieces or torches). */
export function pFlank(C, type, rng, o = {}) {
  const door = C.info.door, sp = C.S;
  if (!door) return null;
  const P = PROPS[type];
  const dir = door.dir, rot = WALL_ROT[dir], [nx, nz] = INWARD[dir];
  const tx = dir === N || dir === S ? 1 : 0, tz = dir === N || dir === S ? 0 : 1;
  const variant = rng.int(0, 7);
  const m = sp.mark();
  for (const lat of [1.7, 2.0, 2.3, 2.6, 3.0, 1.5]) {
    const ext = normExt(type, rot, nx, nz) + 0.01;
    const off = 0.5 + ext;
    const a = [door.x + nx * off + tx * lat, door.z + nz * off + tz * lat];
    const b = [door.x + nx * off - tx * lat, door.z + nz * off - tz * lat];
    if (P.mount === 'wall') {
      const tile = lat2 => {
        const x = door.x + nx * 0.3 + tx * lat2, z = door.z + nz * 0.3 + tz * lat2;
        const ttx = Math.floor(x / 2), tty = Math.floor(z / 2);
        return ttx >= 0 && tty >= 0 && ttx < C.d.w && tty < C.d.h ? tty * C.d.w + ttx : -1;
      };
      const ta = tile(lat), tb = tile(-lat);
      const al = s2 => (dir === N || dir === S ? s2[0] : s2[1]);
      if (ta < 0 || tb < 0) continue;
      const p1 = sp.placeWall(type, ta, dir, al(a), MOUNT_Y[type] ?? 1.0, { variant });
      const p2 = p1 && sp.placeWall(type, tb, dir, al(b), MOUNT_Y[type] ?? 1.0, { variant });
      if (p1 && p2) return p1;
    } else {
      const p1 = sp.place(type, a[0], a[1], rot, { variant });
      const p2 = p1 && sp.place(type, b[0], b[1], rot, { variant });
      if (p1 && p2) return p1;
    }
    sp.rollback(m);
  }
  return null;
}

export { WALL_ROT };
