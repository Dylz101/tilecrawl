// Corridor router: Dijkstra/A* over (tile, heading) states so that turning can cost extra.
// The same router digs organic cave tunnels when given a noisy cost field.
import { KIND } from '../shared/constants.js';
import { PENDING } from './grid.js';

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length; k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v;
    const top = v[0];
    const lk = k.pop(), lv = v.pop();
    const n = k.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lk) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lk; v[i] = lv;
    }
    return top;
  }
}

/**
 * Find a corridor path.
 * @param {import('./grid.js').Grid} G
 * @param {{tile:number, dir:number, cost:number}[]} starts  first corridor cells (dir = heading out of the door)
 * @param {Uint8Array} goal  1 where the path may end
 * @param {object} P  cost parameters
 *   noise: Float32Array|null, noiseW, turn, reuse, adjCorr, adjRoom, passable?(i) -> bool
 * @returns {number[]|null} tiles from start to goal
 */
export function findPath(G, starts, goal, P) {
  const { n, w } = G;
  const S = n * 5;
  const gs = new Float64Array(S).fill(Infinity);
  const par = new Int32Array(S).fill(-1);
  const heap = new Heap();
  // Heuristic: Manhattan distance to the goal bounding box, scaled by the cheapest step cost.
  let gx0 = 1e9, gy0 = 1e9, gx1 = -1, gy1 = -1;
  for (let i = 0; i < n; i++) if (goal[i]) {
    const x = i % w, y = (i / w) | 0;
    if (x < gx0) gx0 = x; if (x > gx1) gx1 = x; if (y < gy0) gy0 = y; if (y > gy1) gy1 = y;
  }
  if (gx1 < 0) return null;
  const minStep = Math.min(1, P.reuse);
  const hfn = (i) => {
    const x = i % w, y = (i / w) | 0;
    const dx = x < gx0 ? gx0 - x : x > gx1 ? x - gx1 : 0;
    const dy = y < gy0 ? gy0 - y : y > gy1 ? y - gy1 : 0;
    return (dx + dy) * minStep;
  };
  const passable = P.passable || ((i) => G.kind[i] === KIND.VOID ? !G.blocked[i] : G.region[i] === PENDING);
  const enterCost = (from, i) => {
    if (G.region[i] === PENDING) return P.reuse;
    let c = 1 + (P.noise ? P.noiseW * P.noise[i] : 0);
    if (P.adjCorr || P.adjRoom) {
      for (let d = 0; d < 4; d++) {
        const k = G.nb(i, d);
        if (k < 0 || k === from) continue;
        if (G.region[k] === PENDING) c += P.adjCorr;
        else if (G.kind[k] !== 0) c += G.regions[G.region[k]]?.type === 'corridor' ? P.adjCorr : P.adjRoom;
      }
    }
    return c;
  };
  for (const s of starts) {
    if (!passable(s.tile)) continue;
    const st = s.tile * 5 + s.dir;
    const g = s.cost + enterCost(-1, s.tile);
    if (g < gs[st]) { gs[st] = g; par[st] = -1; heap.push(g + hfn(s.tile), st); }
  }
  while (heap.size) {
    const st = heap.pop();
    const i = (st / 5) | 0, hd = st % 5;
    const g = gs[st];
    if (goal[i]) {
      const path = [];
      let cur = st;
      while (cur >= 0) { path.push((cur / 5) | 0); cur = par[cur]; }
      return path.reverse();
    }
    for (let d = 0; d < 4; d++) {
      const j = G.nb(i, d);
      if (j < 0 || !passable(j)) continue;
      let c = enterCost(i, j);
      if (hd < 4 && hd !== d) c += P.turn;
      const nst = j * 5 + d;
      const ng = g + c;
      if (ng < gs[nst]) { gs[nst] = ng; par[nst] = st; heap.push(ng + hfn(j), nst); }
    }
  }
  return null;
}

/** Smooth value noise in [0,1) over the grid, for winding corridors and cave outlines. */
export function valueNoise(w, h, rng, scale) {
  const gw = Math.ceil(w / scale) + 2, gh = Math.ceil(h / scale) + 2;
  const lat = new Float32Array(gw * gh);
  for (let i = 0; i < lat.length; i++) lat[i] = rng.next();
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fx = x / scale, fy = y / scale;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    let tx = fx - x0, ty = fy - y0;
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    const a = lat[y0 * gw + x0], b = lat[y0 * gw + x0 + 1], c = lat[(y0 + 1) * gw + x0], d = lat[(y0 + 1) * gw + x0 + 1];
    out[y * w + x] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  }
  return out;
}
