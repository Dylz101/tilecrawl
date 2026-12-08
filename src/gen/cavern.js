// 'cavern' method (cavern, lava, ice): noisy blob chambers joined by winding tunnels dug with a
// noise-weighted router, smoothed, with straight wall runs broken up. Region boundaries are open
// rock floor; the only doors are occasional ARCH squeezes where a narrow tunnel meets a chamber.
import { KIND, EDGE, N, E, S, W, DX, DY, OPP } from '../shared/constants.js';
import { canStep, isWalkable, neighbour, LIQ } from '../shared/dungeon.js';
import { PENDING } from './grid.js';
import { findPath, valueNoise } from './route.js';
import { resolveCorridors } from './rooms.js';
import { flood, interiorTiles, raiseRegion, raiseTiles } from './features.js';
import { minKeyed } from '../styles/layout.js';
import { countOf } from './post.js';

const SIZE_F = [0.5, 1, 1.5, 2.2];

export function planCavern(C) {
  const { G, rng, P, S: st } = C;
  G.openJoin = true;
  const { w, h } = G;
  const need = minKeyed(st.size, st.density);
  const target = Math.max(need + 2, Math.round(P.chambers[st.size] * [0.72, 1, 1.25][st.density]));
  const rf = [0.88, 1, 1.08][st.density];
  const [rmin, rmax] = P.radius[st.size];

  // --- Chamber seeds -------------------------------------------------------------------------
  const seeds = [];
  const side = rng.weighted([S, N, E, W], [3, 1, 1, 1]);
  // Chambers meant to hold a lake are drawn larger so a rim of floor survives around the water.
  let bigLeft = Math.round((P.lakes[st.hazards] || 0) * (st.size >= 2 ? 1.4 : 1));
  const mk = (cx, cy, big) => {
    const r = rng.range(rmin, rmax) * rf * (big ? 1.5 : 1);
    const asp = rng.range(0.75, 1.3);
    return { cx, cy, rx: r * Math.sqrt(asp), ry: r / Math.sqrt(asp), harm: [rng.range(0.06, 0.16), rng.range(0, 6.3), rng.range(0.04, 0.12), rng.range(0, 6.3), rng.range(0.03, 0.08), rng.range(0, 6.3)] };
  };
  {
    // Entrance chamber sits near the chosen border; a short mouth tunnel reaches the edge.
    const s0 = mk(0, 0);
    s0.rx = Math.max(s0.rx, 1.3); s0.ry = Math.max(s0.ry, 1.3);
    const along = side === N || side === S ? rng.range(w * 0.25, w * 0.75) : rng.range(h * 0.25, h * 0.75);
    if (side === S) { s0.cx = along; s0.cy = h - 1.5 - s0.ry; }
    else if (side === N) { s0.cx = along; s0.cy = 1.5 + s0.ry; }
    else if (side === E) { s0.cy = along; s0.cx = w - 1.5 - s0.rx; }
    else { s0.cy = along; s0.cx = 1.5 + s0.rx; }
    seeds.push(s0);
  }
  for (const minClear of [0.8, 0.4, 0.1]) {
    for (let k = 1; k < target * 4 && seeds.length < target; k++) {
      let best = null, bestScore = -Infinity;
      for (let t = 0; t < 16; t++) {
        const s = mk(0, 0, bigLeft > 0 && t < 10 && minClear > 0.5);
        if (minClear < 0.5) { s.rx *= 0.8; s.ry *= 0.8; }
        const m = w <= 10 ? 0.6 : 1;
        s.cx = rng.range(m + s.rx, w - m - s.rx);
        s.cy = rng.range(m + s.ry, h - m - s.ry);
        if (s.cx < 1.5 || s.cy < 1.5 || s.cx > w - 1.5 || s.cy > h - 1.5) continue;
        let clear = Infinity;
        for (const o of seeds) {
          const d = Math.hypot(s.cx - o.cx, s.cy - o.cy) - (Math.max(s.rx, s.ry) + Math.max(o.rx, o.ry));
          clear = Math.min(clear, d);
        }
        if (clear < minClear) continue;
        const score = Math.min(clear, [4, 2.5, 1.5][st.density]) + rng.next();
        if (score > bestScore) { bestScore = score; best = s; }
      }
      if (best) { seeds.push(best); if (Math.max(best.rx, best.ry) > rmax * rf * 1.05) bigLeft--; }
    }
    if (seeds.length >= need + 1) break;
  }

  // --- Carve chambers ------------------------------------------------------------------------
  const chambers = [];
  for (const s of seeds) {
    const r = G.addRegion('cavern', 'cave', { keyed: true });
    const tiles = [];
    const x0 = Math.max(1, Math.floor(s.cx - s.rx * 1.4)), x1 = Math.min(w - 2, Math.ceil(s.cx + s.rx * 1.4));
    const y0 = Math.max(1, Math.floor(s.cy - s.ry * 1.4)), y1 = Math.min(h - 2, Math.ceil(s.cy + s.ry * 1.4));
    const [a1, p1, a2, p2, a3, p3] = s.harm;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = G.at(x, y);
      if (G.kind[i] !== KIND.VOID) continue;
      const dx = (x + 0.5 - s.cx) / s.rx, dy = (y + 0.5 - s.cy) / s.ry;
      const th = Math.atan2(dy, dx);
      const lim = 1 + a1 * Math.sin(2 * th + p1) + a2 * Math.sin(3 * th + p2) + a3 * Math.sin(5 * th + p3) + (C.noise[i] - 0.5) * 0.35;
      if (dx * dx + dy * dy < lim * lim) tiles.push(i);
    }
    if (tiles.length < 3) { r.dead = true; continue; }
    G.paint(tiles, r.id);
    r.seed = s;
    chambers.push(r);
  }
  if (!chambers.length || chambers[0].seed !== seeds[0]) throw new Error('no entrance chamber');

  // --- Tunnels -------------------------------------------------------------------------------
  const tunnelNoise = valueNoise(w, h, rng.fork('tunnels'), 2);
  const noiseW = [1.2, 2.6, 4][st.corridors];
  const passInner = (i) => { const x = i % w, y = (i / w) | 0; return x >= 1 && y >= 1 && x <= w - 2 && y <= h - 2; };
  const digParams = { noise: tunnelNoise, noiseW, turn: [0.5, 0.25, 0.1][st.corridors], reuse: 0.35, adjCorr: 0, adjRoom: 0, passable: passInner };
  const widenP = [0.45, 0.22, 0.08][st.corridors];
  const dig = (path) => {
    let widen = false, wside = 1;
    for (let k = 0; k < path.length; k++) {
      const i = path[k];
      if (G.kind[i] === KIND.VOID) { G.kind[i] = KIND.FLOOR; G.region[i] = PENDING; }
      if (k % 3 === 0) { widen = rng.chance(widenP); wside = rng.chance(0.5) ? 1 : 3; }
      if (widen && k > 0) {
        const dir = dirBetween(G, path[k - 1], i);
        if (dir < 0) continue;
        const j = G.nb(i, (dir + wside) & 3);
        if (j >= 0 && passInner(j) && G.kind[j] === KIND.VOID) { G.kind[j] = KIND.FLOOR; G.region[j] = PENDING; }
      }
    }
  };
  const tunnel = (a, b) => {
    const starts = G.tilesOf(a.id).map(t => ({ tile: t, dir: 4, cost: rng.next() * 0.5 }));
    const goal = new Uint8Array(G.n);
    for (const t of G.tilesOf(b.id)) goal[t] = 1;
    const path = findPath(G, starts, goal, digParams);
    if (path) dig(path);
    return !!path;
  };
  // MST over chamber centres, then loops by corridor setting.
  const n = chambers.length;
  const cd = (p, q) => Math.hypot(p.seed.cx - q.seed.cx, p.seed.cy - q.seed.cy) - Math.max(p.seed.rx, p.seed.ry) - Math.max(q.seed.rx, q.seed.ry);
  const inTree = new Uint8Array(n); inTree[0] = 1;
  const edges = [];
  const adj = chambers.map(() => []);
  for (let k = 1; k < n; k++) {
    let bi = -1, bj = -1, bd = Infinity;
    for (let i = 0; i < n; i++) if (inTree[i]) for (let j = 0; j < n; j++) if (!inTree[j]) {
      const d = cd(chambers[i], chambers[j]);
      if (d < bd) { bd = d; bi = i; bj = j; }
    }
    inTree[bj] = 1; edges.push([bi, bj]); adj[bi].push(bj); adj[bj].push(bi);
  }
  for (const [i, j] of edges) tunnel(chambers[i], chambers[j]);
  const hops = (s, t) => { const dist = new Array(n).fill(-1); dist[s] = 0; const q = [s]; while (q.length) { const u = q.shift(); if (u === t) return dist[u]; for (const v of adj[u]) if (dist[v] < 0) { dist[v] = dist[u] + 1; q.push(v); } } return 99; };
  const loopN = Math.round(n * [0.08, 0.18, 0.32][st.corridors]) + [0, 0, 1][st.corridors];
  const cands = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const hp = hops(i, j); if (hp >= 3) cands.push([cd(chambers[i], chambers[j]) - hp + rng.next() * 2, i, j]); }
  cands.sort((p, q) => p[0] - q[0]);
  for (let k = 0; k < Math.min(loopN, cands.length); k++) {
    if (cands[k][0] > 9) break;
    tunnel(chambers[cands[k][1]], chambers[cands[k][2]]);
  }
  // Dead-end side passages.
  const spurN = Math.round([0, 0.3, 1.0][st.corridors] * n);
  for (let k = 0; k < spurN; k++) caveSpur(C, passInner);

  // Mouth: from the entrance chamber straight out to the border.
  const ent = chambers[0];
  carveMouth(C, ent, side);

  smooth(C, passInner);
  breakStraightWalls(C);
  dropUnreachable(C);

  // Drop chambers swallowed entirely by neighbours (none left) and count keyed areas.
  resolveCorridors(C);
  let live = chambers.filter(r => G.tilesOf(r.id).length > 0);
  // Small grids cannot always fit enough separate blobs: split the largest chambers into lobes,
  // then promote the roomiest tunnel stretches, before giving up on this attempt.
  for (let guard = 0; live.length < need && guard < 6; guard++) {
    const big = live.map(r => [r, G.tilesOf(r.id)]).sort((a, b) => b[1].length - a[1].length)[0];
    if (!big || big[1].length < 8) break;
    const [r, tiles] = big;
    const xs = tiles.map(i => G.x(i)), ys = tiles.map(i => G.y(i));
    const spanX = Math.max(...xs) - Math.min(...xs), spanY = Math.max(...ys) - Math.min(...ys);
    const key = spanX >= spanY ? xs : ys;
    const sorted = key.slice().sort((a, b) => a - b);
    const cut = sorted[Math.floor(sorted.length / 2)];
    const part = tiles.filter((_, k) => key[k] >= cut);
    if (part.length < 3 || part.length > tiles.length - 3) break;
    const r2 = G.addRegion('cavern', 'cave', { keyed: true });
    r2.seed = r.seed;
    for (const i of part) G.region[i] = r2.id;
    chambers.push(r2);
    live = chambers.filter(q => G.tilesOf(q.id).length > 0);
  }
  if (live.length < need) {
    const tun = G.regions.filter(r => r.type === 'corridor' && !r.dead).map(r => [r, G.tilesOf(r.id).length]).filter(x => x[1] >= 5).sort((a, b) => b[1] - a[1]);
    for (const [r] of tun) { if (live.length >= need) break; r.type = 'cavern'; r.shape = 'cave'; r.keyed = true; live.push(r); }
  }
  if (live.length < need) throw new Error('too few chambers');

  // --- Liquids -------------------------------------------------------------------------------
  cavernLiquids(C, live);
  breakStraightWalls(C);
  // --- Elevation -----------------------------------------------------------------------------
  cavernElevation(C, live);
  // --- Arch squeezes -------------------------------------------------------------------------
  addArches(C);
}

/** Remove floor nothing can reach (left by a failed tunnel); whole chambers may disappear. */
function dropUnreachable(C) {
  const { G } = C;
  const dist = G.distances(true);
  for (let i = 0; i < G.n; i++) if (G.kind[i] !== KIND.VOID && dist[i] < 0) G.clearTile(i);
}

function dirBetween(G, a, b) {
  for (let d = 0; d < 4; d++) if (G.nb(a, d) === b) return d;
  return -1;
}

function caveSpur(C, passInner) {
  const { G, rng } = C;
  const corr = [];
  for (let i = 0; i < G.n; i++) if (G.kind[i] === KIND.FLOOR) corr.push(i);
  if (!corr.length) return;
  for (let t = 0; t < 40; t++) {
    let cur = rng.pick(corr);
    let dir = rng.int(0, 3);
    const tiles = [];
    const len = rng.int(2, 6);
    for (let s = 0; s < len; s++) {
      if (s > 0 && rng.chance(0.35)) dir = (dir + (rng.chance(0.5) ? 1 : 3)) & 3;
      const v = G.nb(cur, dir);
      if (v < 0 || !passInner(v) || G.kind[v] !== KIND.VOID) break;
      let touches = 0;
      for (let d = 0; d < 4; d++) { const k = G.nb(v, d); if (k >= 0 && k !== cur && G.kind[k] !== KIND.VOID) touches++; }
      if (touches) break;
      G.kind[v] = KIND.FLOOR; G.region[v] = PENDING; tiles.push(v); cur = v;
    }
    if (tiles.length >= 2) return;
    for (const v of tiles) G.clearTile(v);
  }
}

function carveMouth(C, r, side) {
  const { G } = C;
  const tiles = G.tilesOf(r.id);
  // The chamber tile nearest the border, preferring the middle of the chamber's extent.
  let best = -1, bd = Infinity;
  for (const i of tiles) {
    const x = G.x(i), y = G.y(i);
    const d = side === S ? G.h - 1 - y : side === N ? y : side === E ? G.w - 1 - x : x;
    const c = side === N || side === S ? Math.abs(x - r.seed.cx) : Math.abs(y - r.seed.cy);
    const s = d * 4 + c;
    if (s < bd) { bd = s; best = i; }
  }
  let cur = best;
  for (;;) {
    const nx = G.nb(cur, side);
    if (nx < 0) break;
    if (G.kind[nx] === KIND.VOID) G.paint([nx], r.id);
    cur = nx;
  }
  // Keep the mouth off the grid corners.
  const x = G.x(cur), y = G.y(cur);
  if ((x === 0 || x === G.w - 1) && (y === 0 || y === G.h - 1)) throw new Error('mouth at corner');
  G.region[cur] = r.id;
  G.entrance = { tx: x, ty: y, dir: side, type: EDGE.ARCH };
  C.entRoom = r;
}

/** Fill notches: an empty cell mostly surrounded by floor becomes floor of its majority region. */
function smooth(C, passInner) {
  const { G } = C;
  const add = [];
  for (let i = 0; i < G.n; i++) {
    if (G.kind[i] !== KIND.VOID || !passInner(i)) continue;
    let f = 0;
    const votes = new Map();
    const x = G.x(i), y = G.y(i);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const k = G.at(x + dx, y + dy);
      if (k >= 0 && G.kind[k] !== KIND.VOID) { f++; const r = G.region[k]; votes.set(r, (votes.get(r) || 0) + (r >= 0 ? 1.5 : 1)); }
    }
    if (f >= 5) {
      let br = PENDING, bv = -1;
      for (const [r, v] of votes) if (v > bv || (v === bv && r > br)) { bv = v; br = r; }
      add.push([i, br]);
    }
  }
  for (const [i, r] of add) { G.kind[i] = KIND.FLOOR; G.region[i] = r; }
}

/**
 * Walls longer than 3 tiles in a straight line read as masonry, not rock. Push a bump out of the
 * wall (or bite a notch in when the wall is on the grid border) in the middle of each long run.
 */
export function breakStraightWalls(C, maxRun = 3) {
  const { G, rng } = C;
  const entI = G.entrance ? G.entrance.ty * G.w + G.entrance.tx : -1;
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;
    for (let d = 0; d < 4; d++) {
      const along = (d + 1) & 3;
      const seen = new Uint8Array(G.n);
      for (let i = 0; i < G.n; i++) {
        if (seen[i] || !isWallTile(G, i, d)) continue;
        // Walk back to the start of the run.
        let s = i;
        for (;;) { const p = G.nb(s, OPP[along]); if (p >= 0 && isWallTile(G, p, d)) s = p; else break; }
        const run = [];
        for (let c = s; c >= 0 && isWallTile(G, c, d); c = G.nb(c, along)) { run.push(c); seen[c] = 1; }
        if (run.length <= maxRun) continue;
        // Break every few tiles so long walls become ragged throughout.
        for (let k = 1 + rng.int(0, 1); k < run.length - 1; k += rng.int(2, 3)) {
          const t = run[k];
          const v = G.nb(t, d);
          const vx = v >= 0 ? G.x(v) : -1, vy = v >= 0 ? G.y(v) : -1;
          const kt = G.kind[t];
          if (v >= 0 && G.kind[v] === KIND.VOID && (kt === KIND.FLOOR || kt === KIND.LIQUID)) {
            // The bump continues whatever it grows from: rock floor, or the river bank as liquid.
            G.kind[v] = kt; G.liquid[v] = G.liquid[t]; G.region[v] = G.region[t]; G.level[v] = G.level[t]; changed = true;
          } else if (kt === KIND.LIQUID) {
            // A river against the grid border: bite the bank back instead.
            G.clearTile(t); changed = true;
          } else if (t !== entI && G.kind[t] === KIND.FLOOR) {
            const back = G.nb(t, OPP[d]);
            const a = G.nb(t, along), b = G.nb(t, OPP[along]);
            const da = back >= 0 ? G.nb(back, along) : -1, db = back >= 0 ? G.nb(back, OPP[along]) : -1;
            const fl = (k) => k >= 0 && G.kind[k] === KIND.FLOOR;
            if (fl(back) && fl(a) && fl(b) && fl(da) && fl(db)) {
              G.clearTile(t); changed = true;
            }
          }
        }
      }
    }
    if (!changed) break;
  }
}

function isWallTile(G, i, d) {
  if (G.kind[i] === KIND.VOID) return false;
  const j = G.nb(i, d);
  return j < 0 || G.kind[j] === KIND.VOID;
}

// ---------------------------------------------------------------------------------------------
// Liquids

function poolBlob(C, r, size, liq) {
  const { G, rng } = C;
  const inner = interiorTiles(G, r.id, 1, true);
  if (!inner.length) return false;
  const set = new Set(inner);
  const start = rng.pick(inner);
  const blob = [start];
  const inBlob = new Set(blob);
  for (let t = 0; t < 20 && blob.length < size; t++) {
    const b = rng.pick(blob);
    const v = G.nb(b, rng.int(0, 3));
    if (v >= 0 && set.has(v) && !inBlob.has(v)) { blob.push(v); inBlob.add(v); }
  }
  if (!flood(G, blob, liq)) return false;
  r.tags.push('pool');
  return true;
}

function lake(C, r, liq) {
  const { G } = C;
  const inner = interiorTiles(G, r.id, 1, true);
  if (inner.length < 3) return false;
  if (flood(G, inner, liq)) { r.tags.push('lake'); return true; }
  // Too much: try the core only (tiles two steps from the rim).
  const core = interiorTiles(G, r.id, 2);
  if (core.length >= 2 && flood(G, core, liq)) { r.tags.push('lake'); return true; }
  return false;
}

/**
 * A river or chasm crossing the map border to border, preferring to run through open cave, then
 * bridged wherever it cut the cave in two (fords of bare rock as a last resort).
 */
function river(C, liq, width, jagged) {
  const { G, rng } = C;
  const { w, h } = G;
  const snap = G.snapshot();
  const entI = G.entrance.ty * w + G.entrance.tx;
  const protect = new Set([entI]);
  { let c = entI; for (let k = 0; k < 2; k++) { c = G.nb(c, OPP[G.entrance.dir]); if (c >= 0) protect.add(c); } }
  const vertical = rng.chance(w >= h ? 0.65 : 0.35);
  const starts = [], goal = new Uint8Array(G.n);
  const lo = vertical ? Math.floor(w * 0.25) : Math.floor(h * 0.25), hi = vertical ? Math.ceil(w * 0.75) : Math.ceil(h * 0.75);
  for (let k = lo; k <= hi; k++) {
    const a = vertical ? G.at(k, 0) : G.at(0, k);
    const b = vertical ? G.at(k, h - 1) : G.at(w - 1, k);
    starts.push({ tile: a, dir: 4, cost: rng.next() * 3 });
    goal[b] = 1;
  }
  const nz = valueNoise(w, h, rng.fork('river'), 3);
  const params = {
    noise: nz, noiseW: jagged ? 4 : 3, turn: jagged ? 0 : 0.2, reuse: 1, adjCorr: 0, adjRoom: 0,
    // Rivers cross the map; they never run along the side borders.
    passable: (i) => !protect.has(i) && G.kind[i] !== KIND.STAIRS &&
      (vertical ? (G.x(i) > 0 && G.x(i) < w - 1) : (G.y(i) > 0 && G.y(i) < h - 1)),
  };
  // Floor is cheap so the river follows the caves; rock is expensive. Waypoints at a third and
  // two thirds of the way, pulled to opposite sides, make it meander instead of running straight.
  const wfn = (i) => (G.kind[i] === KIND.VOID ? 2.2 : 0.4);
  const span = vertical ? h : w, across = vertical ? w : h;
  const side0 = rng.chance(0.5);
  const wps = [1, 2].map((k, q) => {
    const along = Math.round((span * k) / 3);
    const off = Math.round(across * ((q === 0) === side0 ? rng.range(0.2, 0.4) : rng.range(0.6, 0.8)));
    return vertical ? G.at(off, along) : G.at(along, off);
  });
  let base = [];
  let cur = starts;
  for (const wp of [...wps, null]) {
    let g = goal;
    if (wp !== null) { g = new Uint8Array(G.n); g[wp] = 1; if (protect.has(wp)) continue; }
    const seg = findPathWeighted(G, cur, g, params, wfn);
    if (!seg) return false;
    base = base.concat(base.length ? seg.slice(1) : seg);
    cur = [{ tile: seg[seg.length - 1], dir: 4, cost: 0 }];
  }
  const tiles = new Set();
  for (let k = 0; k < base.length; k++) {
    tiles.add(base[k]);
    if (width > 1) {
      const side = vertical ? E : S;
      const j = G.nb(base[k], side);
      if (j >= 0 && !protect.has(j)) tiles.add(j);
    }
  }
  for (const i of tiles) {
    if (G.hasDoor(i)) { G.restore(snap); return false; }
    G.kind[i] = KIND.LIQUID; G.liquid[i] = liq; G.aux[i] = 0;
    if (G.region[i] < 0) G.region[i] = -1;
  }
  if (!reconnect(C, liq)) { G.restore(snap); return false; }
  return true;
}

function findPathWeighted(G, starts, goal, params, wfn) {
  // Reuse the corridor router with a cost field folded into the noise term.
  const nz = new Float32Array(G.n);
  for (let i = 0; i < G.n; i++) nz[i] = params.noise[i] * params.noiseW + wfn(i) - 1;
  return findPath(G, starts, goal, { ...params, noise: nz, noiseW: 1, passable: params.passable, reuse: 1, adjCorr: 0, adjRoom: 0 });
}

/** Bridge walkable components back together across liquid of the given kind. */
function reconnect(C, liq) {
  const { G, rng } = C;
  for (let guard = 0; guard < 12; guard++) {
    G.refreshEdges();
    const comp = new Int32Array(G.n).fill(-1);
    let nc = 0;
    const entI = G.entrance.ty * G.w + G.entrance.tx;
    const order = [entI];
    for (let i = 0; i < G.n; i++) order.push(i);
    for (const s of order) {
      if (comp[s] >= 0 || !isWalkable(G, s)) continue;
      const q = [s]; comp[s] = nc;
      for (let hh = 0; hh < q.length; hh++) {
        const u = q[hh];
        for (let d = 0; d < 4; d++) if (canStep(G, u, d)) { const v = neighbour(G, u, d); if (comp[v] < 0) { comp[v] = nc; q.push(v); } }
      }
      nc++;
    }
    if (nc <= 1) return true;
    // Best crossing from the entrance component (0) to any other.
    let best = null, bestS = Infinity;
    for (const strict of [true, false]) {
      for (let a = 0; a < G.n; a++) {
        if (comp[a] !== 0 || G.kind[a] !== KIND.FLOOR) continue;
        for (let d = 0; d < 4; d++) {
          const run = [];
          let c = G.nb(a, d);
          while (c >= 0 && G.kind[c] === KIND.LIQUID && run.length < 4) { run.push(c); c = G.nb(c, d); }
          if (!run.length || c < 0 || G.kind[c] !== KIND.FLOOR || comp[c] <= 0 || G.level[c] !== G.level[a]) continue;
          if (run.some(t => G.level[t] !== G.level[a])) continue;
          let sideOk = true;
          if (strict) for (const t of run) for (const sd of [(d + 1) & 3, (d + 3) & 3]) { const k = G.nb(t, sd); if (k >= 0 && isWalkable(G, k)) sideOk = false; }
          if (!sideOk) continue;
          const sc = run.length + rng.next() * 0.8;
          if (sc < bestS) { bestS = sc; best = { run, d }; }
        }
      }
      if (best) break;
    }
    if (!best) return false;
    for (const t of best.run) { G.kind[t] = KIND.BRIDGE; G.aux[t] = best.d === N || best.d === S ? 0 : 1; }
  }
  return false;
}

function cavernLiquids(C, chambers) {
  const { G, rng, P, S: st } = C;
  const hz = st.hazards;
  const pool = rng.shuffle(chambers.filter(r => r !== C.entRoom));
  // Lakes in the largest chambers.
  const nLakes = countOf(rng, (P.lakes[hz] || 0) * (st.size >= 2 ? 1.4 : 1));
  const bySize = pool.slice().sort((a, b) => G.tilesOf(b.id).length - G.tilesOf(a.id).length);
  let made = 0;
  for (const r of bySize) { if (made >= nLakes) break; if (lake(C, r, P.liquid)) made++; }
  // Rivers (lava) and chasms (ice).
  if (P.river[hz]) for (let t = 0; t < 4 && !river(C, P.liquid, P.river[hz], false); t++);
  for (let k = 0; k < (P.chasms[hz] || 0); k++) for (let t = 0; t < 4 && !river(C, LIQ.CHASM, 1, true); t++);
  // Small pools.
  const nPools = Math.round(pool.length * (P.pools[hz] || 0));
  made = 0;
  for (const r of pool) {
    if (made >= nPools) break;
    if (r.tags.includes('lake') || r.tags.includes('pool')) continue;
    if (poolBlob(C, r, rng.int(1, 4), P.liquid)) made++;
  }
}

function cavernElevation(C, chambers) {
  const { G, rng, P, S: st } = C;
  const ev = st.elevation;
  if (!ev) return;
  const cand = rng.shuffle(chambers.filter(r => r !== C.entRoom));
  const nRaise = Math.max(1, Math.round(chambers.length * P.raised[ev]));
  let made = 0;
  for (const r of cand) {
    if (made >= nRaise) break;
    const k = ev === 2 && rng.chance(0.4) ? 2 : 1;
    if (raiseRegion(C, r, k) || (k === 2 && raiseRegion(C, r, 1))) made++;
  }
  // Shelves: part of a big chamber stands higher, reached by a stair.
  const nShelf = countOf(rng, (P.shelves[ev] || 0) * SIZE_F[st.size]);
  made = 0;
  for (const r of cand) {
    if (made >= nShelf) break;
    if (r.tags.includes('raised')) continue;
    const tiles = G.tilesOf(r.id).filter(i => G.kind[i] === KIND.FLOOR);
    if (tiles.length < 10) continue;
    let sx = 0, sy = 0;
    for (const i of tiles) { sx += G.x(i); sy += G.y(i); }
    sx /= tiles.length; sy /= tiles.length;
    const th = rng.range(0, Math.PI * 2), c = Math.cos(th), s = Math.sin(th);
    const part = tiles.filter(i => (G.x(i) - sx) * c + (G.y(i) - sy) * s > 0.4);
    if (part.length < 3 || part.length > tiles.length - 4) continue;
    if (raiseTiles(C, part, 1)) { r.tags.push('shelf'); made++; }
  }
}

/** Occasional ARCH where a one-tile tunnel squeezes into a chamber through a single opening. */
function addArches(C) {
  const { G, rng, P } = C;
  G.refreshEdges();
  const groups = new Map();
  for (let i = 0; i < G.n; i++) {
    const ri = G.region[i];
    if (ri < 0 || G.regions[ri].type !== 'corridor' || !isWalkable(G, i)) continue;
    for (let d = 0; d < 4; d++) {
      const j = G.nb(i, d);
      if (j < 0) continue;
      const rj = G.region[j];
      if (rj < 0 || rj === ri || G.regions[rj].type !== 'cavern' || !isWalkable(G, j)) continue;
      const key = ri * 4096 + rj;
      if (!groups.has(key)) groups.set(key, { n: 0, list: [] });
      const g = groups.get(key);
      g.n++;
      if (canStep(G, i, d)) g.list.push([i, d]);
    }
  }
  const keys = [...groups.keys()].sort((a, b) => a - b);
  for (const key of keys) {
    const g = groups.get(key);
    if (g.n !== 1 || g.list.length !== 1) continue;
    const [i, d] = g.list[0];
    // The tunnel side must be one tile wide at the arch.
    const narrow = [(d + 1) & 3, (d + 3) & 3].every(sd => { const k = G.nb(i, sd); return k < 0 || G.kind[k] === KIND.VOID; });
    if (!narrow || G.kind[i] !== KIND.FLOOR) continue;
    if (!rng.chance(P.arches)) continue;
    let beside = false;
    for (const sd of [(d + 1) & 3, (d + 3) & 3]) { const k = G.nb(i, sd); if (k >= 0 && G.door[k * 4 + d]) beside = true; }
    if (beside || G.hasDoor(i)) continue;
    G.setDoor(i, d, EDGE.ARCH);
  }
}
