// Shared, pure helpers over the Dungeon data model (SPEC section 3). Every other module that
// needs to ask "can a figure walk from here to there" should use canStep so that the generator,
// the checker, dressing and the room key all agree on one definition of walkability.
import { TILE, ELEV, N, E, S, W, DX, DY, OPP, KIND, EDGE } from './constants.js';

/** Liquid flavour per tile (Dungeon.liquid). 0 for anything that is not LIQUID or a BRIDGE over it. */
export const LIQ = { NONE: 0, WATER: 1, SLUDGE: 2, LAVA: 3, ICE: 4, CHASM: 5 };
export const LIQ_NAMES = ['none', 'water', 'sludge', 'lava', 'ice', 'chasm'];

export function idx(d, tx, ty) { return ty * d.w + tx; }
export function inBounds(d, tx, ty) { return tx >= 0 && ty >= 0 && tx < d.w && ty < d.h; }
export function edgeAt(d, i, dir) { return d.edges[i * 4 + dir]; }

/** Index of the neighbour of tile i in direction dir, or -1 past the grid border. */
export function neighbour(d, i, dir) {
  const tx = (i % d.w) + DX[dir], ty = ((i / d.w) | 0) + DY[dir];
  return tx >= 0 && ty >= 0 && tx < d.w && ty < d.h ? ty * d.w + tx : -1;
}

export function isWalkable(d, i) {
  const k = d.kind[i];
  return k === KIND.FLOOR || k === KIND.STAIRS || k === KIND.BRIDGE;
}

/** True for edge types a figure can pass (SECRET only when secrets are allowed). */
export function isPassableEdge(e, secrets = true) {
  return e === EDGE.OPEN || e === EDGE.DOOR || e === EDGE.ARCH || e === EDGE.GATE || (secrets && e === EDGE.SECRET);
}

/**
 * The height (in steps) at which tile i meets its edge `dir`, or null when that edge of the tile
 * cannot be crossed at all (liquid, stair sides, bridge sides). Stairs meet their low end at
 * `level` and their high end at `level + 1`.
 */
export function edgeLevel(d, i, dir) {
  const k = d.kind[i];
  if (k === KIND.FLOOR) return d.level[i];
  if (k === KIND.BRIDGE) return (d.aux[i] === 0) === (dir === N || dir === S) ? d.level[i] : null;
  if (k === KIND.STAIRS) {
    const up = d.aux[i];
    if (dir === up) return d.level[i] + 1;
    if (dir === OPP[up]) return d.level[i];
    return null;
  }
  return null;
}

/**
 * Can a figure step from tile i across edge `dir` to the neighbouring tile? Implements
 * invariants 3 to 6: passable edge type, both tiles walkable, bridges only along their axis,
 * stairs only through their ends, and equal height on both sides of the edge (so an OPEN edge
 * between different levels is a ledge).
 * @param {{secrets?: boolean}} [opts] SECRET edges count as passable unless secrets === false.
 */
export function canStep(d, i, dir, opts) {
  const j = neighbour(d, i, dir);
  if (j < 0) return false;
  const e = d.edges[i * 4 + dir];
  if (!isPassableEdge(e, !opts || opts.secrets !== false)) return false;
  const a = edgeLevel(d, i, dir);
  if (a === null) return false;
  const b = edgeLevel(d, j, OPP[dir]);
  return b !== null && a === b;
}

/** Height of the walking surface. Stairs report the middle of the ramp. */
export function floorY(d, i) {
  return (d.level[i] + (d.kind[i] === KIND.STAIRS ? 0.5 : 0)) * ELEV;
}

export function tileCenter(d, i) {
  return { x: ((i % d.w) + 0.5) * TILE, z: (((i / d.w) | 0) + 0.5) * TILE };
}

/**
 * Walking distance (in steps) from a start tile to every tile, -1 where unreachable.
 * @returns {Int32Array}
 */
export function walkDistances(d, start, opts) {
  const n = d.w * d.h;
  const dist = new Int32Array(n).fill(-1);
  if (start < 0 || !isWalkable(d, start)) return dist;
  const q = new Int32Array(n);
  let qh = 0, qt = 0;
  q[qt++] = start; dist[start] = 0;
  while (qh < qt) {
    const i = q[qh++];
    for (let dir = 0; dir < 4; dir++) {
      if (!canStep(d, i, dir, opts)) continue;
      const j = neighbour(d, i, dir);
      if (dist[j] < 0) { dist[j] = dist[i] + 1; q[qt++] = j; }
    }
  }
  return dist;
}

// ---------------------------------------------------------------------------------------------
// Hashing for determinism tests. Two independent 32-bit FNV-style lanes keep collisions unlikely.

function mixBytes(state, bytes) {
  let a = state[0], b = state[1];
  for (let k = 0; k < bytes.length; k++) {
    const c = bytes[k];
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b ^ c, 2246822519) + 0x9e3779b9 | 0;
  }
  state[0] = a; state[1] = b;
}

function mixString(state, s) {
  const bytes = new Uint8Array(s.length * 2);
  for (let k = 0; k < s.length; k++) { const c = s.charCodeAt(k); bytes[2 * k] = c & 255; bytes[2 * k + 1] = c >>> 8; }
  mixBytes(state, bytes);
}

/** Stable hash of every array and list in the dungeon. */
export function hashDungeon(d) {
  const st = [0x811c9dc5 | 0, 0x2545f491];
  mixString(st, `${d.version}|${d.style}|${d.method}|${d.w}x${d.h}|`);
  for (const key of ['kind', 'level', 'region', 'aux', 'edges', 'liquid']) {
    const arr = d[key];
    if (!arr) { mixString(st, key + ':none'); continue; }
    mixString(st, key + ':' + arr.length);
    mixBytes(st, new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
  }
  mixString(st, JSON.stringify(d.settings || null));
  mixString(st, JSON.stringify(d.regions || []));
  mixString(st, JSON.stringify(d.doors || []));
  mixString(st, JSON.stringify(d.entrance || null));
  mixString(st, JSON.stringify(d.props || []));
  return (st[0] >>> 0).toString(16).padStart(8, '0') + (st[1] >>> 0).toString(16).padStart(8, '0');
}

// ---------------------------------------------------------------------------------------------
// ASCII map for review. Each tile is 3 characters wide between edge columns; walls sit on the
// edge rows/columns, so back-to-back walls of touching rooms read as a single line.

const LEVEL_FILL = ['.', ':', '=', '#'];
const STAIR_CH = ['^', '>', 'v', '<'];
const LIQ_CH = [' ', '~', '~', '%', '*', '/'];
const EDGE_V = [' ', '|', 'D', 'S', 'A', 'G'];   // on vertical edges (between E and W neighbours)
const EDGE_H = ['   ', '---', '-D-', '-S-', '-A-', '-G-'];

/** @param {object} d Dungeon. @param {{legend?: boolean, list?: boolean}} [opts] */
export function toAscii(d, opts = {}) {
  const { w, h } = d;
  const ent = d.entrance;
  const entI = ent ? ent.ty * w + ent.tx : -1;
  const locked = new Set();
  for (const dr of d.doors || []) if (dr.locked) {
    const i = dr.ty * w + dr.tx;
    locked.add(i * 4 + dr.dir);
    const j = neighbour(d, i, dr.dir);
    if (j >= 0) locked.add(j * 4 + OPP[dr.dir]);
  }
  const label = new Map();
  for (const r of d.regions || []) if (r.number > 0) label.set(Math.floor(r.cy) * w + Math.floor(r.cx), r.number);

  const edgeOf = (tx, ty, dir) => {
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return EDGE.OPEN;
    return d.edges[(ty * w + tx) * 4 + dir];
  };
  const isEntrance = (tx, ty, dir) => ent && ((tx === ent.tx && ty === ent.ty && dir === ent.dir) ||
    (tx + DX[dir] === ent.tx && ty + DY[dir] === ent.ty && OPP[dir] === ent.dir));
  // Edge between (tx,ty) and its neighbour in dir, seen from whichever side is a tile.
  const edgeBetween = (tx, ty, dir) => {
    const a = edgeOf(tx, ty, dir);
    if (a !== EDGE.OPEN) return a;
    return edgeOf(tx + DX[dir], ty + DY[dir], OPP[dir]);
  };
  // Open boundary between two different regions (cavern chambers and tunnels): shown as ','.
  const regionSeam = (tx, ty, dir) => {
    const nx = tx + DX[dir], ny = ty + DY[dir];
    if (tx < 0 || ty < 0 || nx < 0 || ny < 0 || tx >= w || nx >= w || ty >= h || ny >= h) return false;
    const i = ty * w + tx, j = ny * w + nx;
    const a = d.region[i], b = d.region[j];
    return a >= 0 && b >= 0 && a !== b && isWalkable(d, i) && isWalkable(d, j);
  };
  const isLocked = (tx, ty, dir) => {
    if (tx >= 0 && ty >= 0 && tx < w && ty < h && locked.has((ty * w + tx) * 4 + dir)) return true;
    const nx = tx + DX[dir], ny = ty + DY[dir];
    return nx >= 0 && ny >= 0 && nx < w && ny < h && locked.has((ny * w + nx) * 4 + OPP[dir]);
  };

  const tileStr = (tx, ty) => {
    const i = ty * w + tx;
    const k = d.kind[i];
    const lv = d.level[i];
    const fill = LEVEL_FILL[Math.max(0, Math.min(3, lv))];
    let s;
    if (k === KIND.VOID) return '   ';
    if (k === KIND.FLOOR) s = ' ' + fill + ' ';
    else if (k === KIND.LIQUID) { const c = LIQ_CH[d.liquid ? d.liquid[i] : 1] || '~'; s = c + c + c; }
    else if (k === KIND.STAIRS) s = fill + STAIR_CH[d.aux[i]] + fill;
    else if (k === KIND.BRIDGE) s = d.aux[i] === 0 ? ' H ' : '-=-';
    const num = label.get(i);
    if (num !== undefined) {
      const t = String(num);
      s = t.length === 1 ? fill + t + fill : t.length === 2 ? t + fill : t.slice(0, 3);
    }
    return s;
  };

  const lines = [];
  for (let gy = 0; gy <= h; gy++) {
    // Edge row above tile row gy (between gy-1 and gy).
    let row = '';
    for (let tx = 0; tx <= w; tx++) {
      // Corner: draw '+' when any of the four edges meeting here is not open.
      const c1 = edgeBetween(tx - 1, gy - 1, E), c2 = edgeBetween(tx - 1, gy, E);
      const c3 = edgeBetween(tx - 1, gy - 1, S), c4 = edgeBetween(tx, gy - 1, S);
      const any = c1 || c2 || c3 || c4;
      row += any ? '+' : ' ';
      if (tx < w) {
        const e = edgeBetween(tx, gy - 1, S);
        if (isEntrance(tx, gy - 1, S)) row += '-@-';
        else if (e === EDGE.DOOR && isLocked(tx, gy - 1, S)) row += '-L-';
        else if (e === EDGE.OPEN && regionSeam(tx, gy - 1, S)) row += ' , ';
        else row += EDGE_H[e] || '???';
      }
    }
    lines.push(row.replace(/\s+$/, ''));
    if (gy === h) break;
    row = '';
    for (let tx = 0; tx <= w; tx++) {
      const e = edgeBetween(tx - 1, gy, E);
      if (isEntrance(tx - 1, gy, E)) row += '@';
      else if (e === EDGE.DOOR && isLocked(tx - 1, gy, E)) row += 'L';
      else if (e === EDGE.OPEN && regionSeam(tx - 1, gy, E)) row += ',';
      else row += EDGE_V[e] || '?';
      if (tx < w) row += tileStr(tx, gy);
    }
    lines.push(row.replace(/\s+$/, ''));
  }

  if (opts.legend !== false) {
    lines.push('');
    lines.push('Legend: walls | ---  doors D (L locked)  secret S  arch A  gate G  entrance @  open area boundary ,');
    lines.push('        floor by level . 0  : 1  = 2  # 3   stairs ^ > v < point uphill (fill = lower level)');
    lines.push('        water/sludge ~  lava %  ice *  chasm /   bridge H (N-S) -=- (E-W)   numbers = keyed areas');
  }
  if (opts.list !== false && d.regions) {
    lines.push('');
    const keyed = d.regions.filter(r => r.number > 0).sort((a, b) => a.number - b.number);
    for (const r of keyed) {
      const walk = r.tiles.length;
      const tags = r.tags && r.tags.length ? ' [' + r.tags.join(',') + ']' : '';
      lines.push(`${String(r.number).padStart(3)}. ${r.role.padEnd(9)} ${r.shape.padEnd(8)} ${String(walk).padStart(3)} tiles  lvl ${r.level}  depth ${r.depth}${r.secret ? '  SECRET' : ''}${tags}`);
    }
  }
  return lines.join('\n');
}

export { N, E, S, W, DX, DY, OPP, KIND, EDGE };
