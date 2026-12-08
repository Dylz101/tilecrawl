// Runs recipe entries, required plan props, miniatures and lights for one region.
import { N, E, S, W, EDGE, KIND } from '../shared/constants.js';
import { PROPS, propsForStyle } from '../props/catalog.js';
import { WALL_ROT, INWARD, round4, fpOverlap } from './space.js';
import { FLAVOR } from './recipes.js';
import { gridCands, pickPlace, pWall, pCentre, pNatural, pCluster, pPair, pDecor, pDecorPair, pTorch, pFlank, faceTo, regionInfo } from './place.js';

const TAU = Math.PI * 2;
const have = (C, type) => C.S.props.filter(p => p.type === type).length;
export const lightCount = C => C.S.props.filter(p => PROPS[p.type].light).length;
const firstOf = (C, type) => C.S.props.find(p => p.type === type);

function resolveN(v, A, rng) {
  if (typeof v === 'number') return v;
  if (Array.isArray(v)) return rng.int(v[0], v[1]);
  const n = Math.round(A / v.per + rng.range(-0.35, 0.35));
  return Math.max(v.min ?? 0, Math.min(v.max ?? 99, n));
}

function local(a, lx, lz) {
  const c = Math.cos(a.rot), s = Math.sin(a.rot);
  return { x: a.x + lx * c + lz * s, z: a.z - lx * s + lz * c };
}

// ---- macros ----
const STOOL_SLOTS = [[-0.5, 0.78], [0.5, 0.78], [-0.5, -0.78], [0.5, -0.78], [-1.28, 0], [1.28, 0]];

function placeStools(C, n, rng) {
  const t = C.refs.table;
  if (!t || n <= 0) return 0;
  const order = rng.shuffle(STOOL_SLOTS.slice());
  let got = 0;
  for (const [lx, lz] of order) {
    if (got >= n) break;
    const p = local(t, lx, lz);
    if (C.S.place('stool', p.x, p.z, faceTo(p.x, p.z, t.x, t.z), { variant: rng.int(0, 7) })) got++;
  }
  return got;
}

function tableSet(C, sp, rng) {
  if (C.info.A < (sp.minA || 0)) return;
  if (!C.refs.table) {
    const rots = C.info.longX ? [0, Math.PI / 2] : [Math.PI / 2, 0];
    let t = pCentre(C, 'table', rng, { rots: [rots[0]] });
    if (!t) t = pWall(C, 'table', rng, {});
    if (!t) return;
    C.refs.table = t;
  }
  placeStools(C, sp.stools || 0, rng.fork('st'));
}

function pillars(C, rng) {
  const r = C.r;
  if (!(r.tags || []).includes('pillared')) return;
  const lines = L => {
    if (L < 5) return [];
    const out = [1, L - 1];
    let a = 1, b = L - 1;
    while (b - 2 - (a + 2) >= 0) {
      a += 2; b -= 2;
      if (a === b) { out.push(a); break; }
      if (b - a < 2) break;
      out.push(a, b);
    }
    return out.sort((x, y) => x - y);
  };
  const xs = lines(r.x1 - r.x0 + 1), zs = lines(r.y1 - r.y0 + 1);
  let got = 0;
  for (const kz of zs) for (const kx of xs) {
    if (C.S.place('pillar', (r.x0 + kx) * 2, (r.y0 + kz) * 2, 0, { variant: rng.int(0, 7) })) got++;
  }
  if (!got) {
    // Grid intersections blocked (channels, narrow halls): line the long walls with mirrored statues and obelisks instead.
    const I = C.info, len = I.longX ? I.x1 - I.x0 : I.z1 - I.z0;
    const n = Math.max(2, Math.min(4, Math.round(len / 4)));
    for (let k = 0; k < n; k++) {
      const type = k % 2 ? 'obelisk' : 'statue';
      if (C.allowed.has(type)) pPair(C, type, rng.fork('line' + k), {});
    }
  }
}

function sarc(C, sp, rng, n) {
  const I = C.info, W_ = I.longX ? I.z1 - I.z0 : I.x1 - I.x0, L = I.longX ? I.x1 - I.x0 : I.z1 - I.z0;
  const lat = W_ >= 6.5 ? [-1.5, 1.5] : W_ >= 4 ? [0] : [];
  const rot = I.longX ? Math.PI / 2 : 0;
  let got = 0;
  const stations = [0];
  for (let s = 3; s <= L / 2; s += 3) stations.push(s, -s);
  for (const s of stations) {
    for (const l of lat) {
      if (got >= n) return got;
      const x = I.longX ? I.mx + s : I.mx + l, z = I.longX ? I.mz + l : I.mz + s;
      for (const sh of [0, 0.5, -0.5]) {
        const p = C.S.place('sarcophagus', x + (I.longX ? sh : 0), z + (I.longX ? 0 : sh), rot, { variant: rng.int(0, 7) });
        if (p) { got++; break; }
      }
    }
  }
  while (got < n && pWall(C, 'sarcophagus', rng.fork('w' + got), { side: true })) got++;
  return got;
}

function around(C, sp, rng) {
  const a = firstOf(C, sp.anchor);
  if (!a) return 0;
  // Flanking pieces come as a set: both sides or neither, so a throne is never guarded by one brazier.
  const m = C.S.mark();
  let got = 0;
  for (const [lx, lz] of sp.offs) {
    const p = local(a, lx, lz);
    if (C.S.place(sp.type, p.x, p.z, a.rot, { variant: rng.int(0, 7) })) got++;
  }
  if (got < sp.offs.length && sp.offs.length > 1) { C.S.rollback(m); return 0; }
  return got;
}

// ---- running an entry ----
function resolveTypes(C, sp) {
  const t = sp.type;
  if (t === '*scatter') return FLAVOR[C.style].scatter;
  if (t === '*accent') return FLAVOR[C.style].accent;
  return Array.isArray(t) ? t : [[t, 1]];
}

export function runSpec(C, sp, rng) {
  const types = resolveTypes(C, sp).filter(([t]) => C.allowed.has(t));
  if (!types.length) return;
  const A = C.info.A;
  if (A < (sp.minA || 0)) return;
  if (sp.how === '@tableSet') return tableSet(C, sp, rng);
  if (sp.how === '@pillars') return pillars(C, rng);
  const single = types.length === 1 ? types[0][0] : null;
  let n = resolveN(sp.tot ?? sp.n ?? 1, A, rng);
  if (sp.tot !== undefined && single) n -= have(C, single);
  if (sp.how === '@stools') return void placeStools(C, n, rng);
  if (sp.how === '@around') return void around(C, { ...sp, type: single }, rng);
  if (sp.how === '@sarc') {
    if (n > 0) sarc(C, sp, rng, n);
    return;
  }
  if (sp.how === '@cluster') {
    if (n > 0 && !pCluster(C, types, n, rng, { where: sp.where })) {
      // Small floor patches (lake shores): settle for a single piece wherever one fits.
      const t = types[0][0];
      pNatural(C, t, rng.fork('solo'), { where: 'wall' }) || pNatural(C, t, rng.fork('solo2'), { where: 'open' });
    }
    return;
  }
  const formal = C.formal;
  let fails = 0;
  for (let k = 0; k < n && fails < 2; k++) {
    const r = rng.fork('k' + k);
    const type = single || r.weighted(types.map(t => t[0]), types.map(t => t[1]));
    let p = null;
    switch (sp.how) {
      case 'wall': p = pWall(C, type, r, { side: sp.side }); break;
      case 'corner': p = pWall(C, type, r, { corner: true }); break;
      case 'far': p = pWall(C, type, r, { far: true, mid: sp.type === 'throne' || sp.type === 'altar', corner: sp.type === 'statue' }); break;
      case 'centre': p = pCentre(C, type, r, {}); break;
      case 'natural': p = pNatural(C, type, r, { where: sp.where || 'wall' }); break;
      case 'open': p = pNatural(C, type, r, { where: 'open', anchor: sp.near === 'door' ? C.info.door : undefined }); break;
      case 'decor': p = formal ? pDecorPair(C, type, r, { centred: true, far: sp.far }) : pDecor(C, type, r, { far: sp.far }); if (p && formal) k++; break;
      case 'pair': p = pPair(C, type, r, {}); if (p) k++; break;
      case 'flank': p = pFlank(C, type, r, {}); if (p) k++; break;
    }
    if (!p) fails++; else fails = 0;
  }
}

// ---- required props from region.plan ----
const FEATURE_HOW = {
  throne: 'far', altar: 'far', statue: 'far', brazier: 'corner', pedestal: 'centre', well: 'centre', crystal: 'cornerNat', cage: 'wall',
  bookshelf: 'wall', weapon_rack: 'wall', obelisk: 'centre', campfire: 'open', mushrooms: 'natWall', lava_vent: 'open', sarcophagus: 'sarc',
};

function placeAny(C, type, rng) {
  return pWall(C, type, rng.fork('a'), {}) || pCentre(C, type, rng.fork('b'), {}) || pNatural(C, type, rng.fork('c'), { where: 'open' }) || pWall(C, type, rng.fork('d'), { side: true });
}

export function placeFeature(C, type, rng) {
  const how = FEATURE_HOW[type] || 'wall';
  let p = null;
  switch (how) {
    case 'far': p = pWall(C, type, rng, { far: true, mid: type === 'throne' || type === 'altar', corner: type === 'statue' }); break;
    case 'corner': p = pWall(C, type, rng, { corner: true }); break;
    case 'centre': p = pCentre(C, type, rng, {}); break;
    case 'cornerNat': p = pNatural(C, type, rng, { where: 'corner' }); break;
    case 'natWall': p = pNatural(C, type, rng, { where: 'wall' }); break;
    case 'open': p = pNatural(C, type, rng, { where: 'open' }); break;
    case 'sarc': p = sarc(C, {}, rng, 1) ? firstOf(C, type) : null; break;
    default: p = pWall(C, type, rng, {});
  }
  return p || placeAny(C, type, rng.fork('fb'));
}

export function placeTrap(C, type, rng) {
  const door = C.info.door;
  const ax = door ? door.x + (C.info.cx - door.x) * 0.55 : C.info.cx, az = door ? door.z + (C.info.cz - door.z) * 0.55 : C.info.cz;
  return pCentre(C, type, rng, { ax, az, rots: [0] }) || placeAny(C, type, rng.fork('fb'));
}

export function placeTreasure(C, tier, rng) {
  if (tier >= 2) return pWall(C, 'chest', rng, { far: true, corner: true }) || placeAny(C, 'chest', rng.fork('fb'));
  return pNatural(C, 'treasure', rng, { where: 'corner' }) || placeAny(C, 'treasure', rng.fork('fb'));
}

// ---- miniatures ----
// Figures are reserved first (as invisible obstacles) and put on the table at dressing 1. Placement is a pure
// function of the room, so the same spots come out at every dressing level.
function minisTarget(C, which, rng) {
  const I = C.info, door = I.door;
  const out = [];
  if (which === 'heroes') {
    if (!door) return out;
    const n = rng.int(3, 4), base = WALL_ROT[door.dir], [nx, nz] = INWARD[door.dir];
    const cands = gridCands(C, [0], C.info.A <= 6 ? 0.25 : 0.5);
    for (let k = 0; k < n; k++) {
      const r = rng.fork('h' + k);
      const sc = cands.map(c => {
        const dd = Math.hypot(c.x - door.x, c.z - door.z), lat = Math.abs((c.x - door.x) * nz - (c.z - door.z) * nx);
        return { c, s: -Math.abs(dd - 2.4) - 0.25 * lat + r.next() * 0.6 };
      });
      sc.sort((a, b) => b.s - a.s);
      const variant = r.int(0, 7), rot = round4(base + r.range(-0.4, 0.4));
      let tries = 0;
      for (const { c } of sc) {
        if (C.S.place('mini_hero', c.x, c.z, rot, { variant })) { const p = C.S.props[C.S.props.length - 1]; out.push({ type: 'mini_hero', x: p.x, z: p.z, rot, variant }); break; }
        if (++tries > 80) break;
      }
    }
    return out;
  }
  const tier = C.plan.encounter.tier;
  const count = Math.max(1, Math.min(tier, Math.ceil(I.A / 2)));
  // Stand a little beyond the middle of the room, away from the door, so they face whoever walks in.
  const ax = door ? I.cx + (I.cx - door.x) * 0.18 : I.cx, az = door ? I.cz + (I.cz - door.z) * 0.18 : I.cz;
  const cands = gridCands(C, [0], C.info.A <= 6 ? 0.25 : 0.5);
  for (let k = 0; k < count; k++) {
    const r = rng.fork('m' + k);
    const sc = cands.map(c => ({ c, s: -Math.hypot(c.x - ax, c.z - az) * 0.8 - 0.1 * Math.abs(Math.hypot(c.x - ax, c.z - az) - 1.4) + r.next() * 1.2 }));
    sc.sort((a, b) => b.s - a.s);
    const variant = r.int(0, 7);
    let tries = 0;
    for (const { c } of sc) {
      const rot = round4((door ? faceTo(c.x, c.z, door.x, door.z) : r.range(0, TAU)) + r.range(-0.35, 0.35));
      if (C.S.place('mini_monster', c.x, c.z, rot, { variant })) { const p = C.S.props[C.S.props.length - 1]; out.push({ type: 'mini_monster', x: p.x, z: p.z, rot, variant }); break; }
      if (++tries > 80) break;
    }
  }
  return out;
}

const snap = (p, rot0, variant) => ({ type: p.type, x: p.x, z: p.z, rot: p.rot, variant: p.variant });

/**
 * Tier -1: work out, for the whole room, where the required props (plan feature, visible trap, chest or heap) and the
 * miniatures go, trying a few different orders until all of them fit (tiny rooms need it). Nothing stays placed: the
 * decision is stored in C.core and carried out at tier 0 (required) and tier 1 (figures). Because the decision does not
 * depend on the dressing level, every level shows the same layout, only with more or fewer pieces.
 */
export function solveCore(C, rng) {
  C.S.force = true;
  try { solveCore_(C, rng); } finally { C.S.force = false; }
}

function solveCore_(C, rng) {
  const plan = C.plan, S = C.S;
  const jobs = [];
  if (plan) {
    if (plan.feature && C.allowed.has(plan.feature)) jobs.push({ id: 'feature', run: r => placeFeature(C, plan.feature, r) });
    if (plan.trap && ['pressure_plate', 'spikes', 'trapdoor'].includes(plan.trap.kind) && C.allowed.has(plan.trap.kind)) jobs.push({ id: 'trap', run: r => placeTrap(C, plan.trap.kind, r) });
    if (plan.treasure && !plan.treasure.hidden) jobs.push({ id: 'treasure', run: r => placeTreasure(C, plan.treasure.tier, r) });
  }
  const wantMon = plan && plan.encounter ? Math.max(1, Math.min(plan.encounter.tier, Math.ceil(C.info.A / 2))) : 0;
  const minisJob = C.r.number === 1 ? 'heroes' : plan && plan.encounter ? 'monsters' : null;
  const need = jobs.length + (minisJob === 'heroes' ? 3 : minisJob ? wantMon : 0);
  let best = null;
  for (let a = 0; a < (C.info.A <= 6 ? 24 : 8); a++) {
    const r = rng.fork('a' + a), m = S.mark();
    const got = { req: [], minis: [] };
    const doReq = () => { for (const j of jobs) { const p = j.run(r.fork(j.id)); if (p) got.req.push({ id: j.id, ...snap(p) }); } };
    const doMinis = () => { if (minisJob) got.minis = minisTarget(C, minisJob, r.fork('minis')); };
    if (a % 2 === 0) { doReq(); doMinis(); } else { doMinis(); doReq(); }
    const score = got.req.length * 4 + got.minis.length;
    S.rollback(m);
    if (!best || score > best.score) best = { score, got };
    if (got.req.length + got.minis.length >= need) break;
  }
  C.core = best.got;
  // A prop that cannot physically fit anywhere (a heap of coins in a closet beside two doors) is withdrawn from the plan,
  // so the key written afterwards still describes what is on the table.
  for (const j of jobs) {
    if (C.core.req.some(x => x.id === j.id)) continue;
    const d = C.d;
    (d.dressRepairs || (d.dressRepairs = [])).push({ region: C.r.id, number: C.r.number, field: j.id, was: JSON.stringify(plan[j.id]) });
    if (j.id === 'feature') plan.feature = null;
    else if (j.id === 'trap') plan.trap = { ...plan.trap, kind: 'hidden' };
    else plan.treasure = { ...plan.treasure, hidden: true };
  }
  for (const s of C.core.minis) S.reserve(s.type, s.x, s.z, s.rot);
}

export function placeCore(C) {
  C.S.force = true;
  for (const s of C.core.req) C.S.place(s.type, s.x, s.z, s.rot, { variant: s.variant });
  C.S.force = false;
}

export function releaseMinis(C) {
  C.S.unreserve(C.core.minis);
  for (const s of C.core.minis) C.S.place(s.type, s.x, s.z, s.rot, { variant: s.variant });
}

// ---- lights ----
export function lightTarget(C, tier) {
  const A = C.info.A;
  if (C.S.corridor) {
    const L = C.r.tiles.length;
    if (C.cave) return tier === 1 ? (L >= 6 ? Math.ceil(L / 14) : 0) : tier === 2 ? Math.ceil(L / 10) : Math.ceil(L / 7);
    return tier === 1 ? (L >= 5 ? Math.ceil(L / 12) : 0) : tier === 2 ? (L >= 3 ? Math.ceil(L / 7) : 0) : Math.ceil(L / 5);
  }
  if (C.cave) return tier === 1 ? 1 : tier === 2 ? 1 + Math.floor(A / 9) : 2 + Math.floor(A / 6);
  return tier === 1 ? (A >= 14 ? 2 : 1) : tier === 2 ? Math.min(6, 1 + Math.round(A / 6)) : Math.min(9, 2 + Math.round(A / 4));
}

export function runLights(C, tier, rng) {
  const target = lightTarget(C, tier);
  let k = 0, fails = 0;
  if (tier === 1 && !C.cave && !C.S.corridor && (C.r.number === 1 || C.info.A >= 9) && lightCount(C) < 2) {
    pFlank(C, 'torch', rng.fork('flank'), {});
  }
  while (lightCount(C) < target && fails < 3 && k < 14) {
    const r = rng.fork('l' + k++);
    let p = null;
    if (C.cave) {
      const kinds = FLAVOR[C.style].light.filter(([t]) => C.allowed.has(t) && (!C.S.corridor || !PROPS[t].blocks));
      const type = r.weighted(kinds.map(t => t[0]), kinds.map(t => t[1]));
      if (type === 'torch') p = pTorch(C, r, {});
      else p = pNatural(C, type, r, { where: type === 'lava_vent' || type === 'campfire' ? 'open' : 'wall' }) || pTorch(C, r.fork('t'), {});
    } else {
      p = pTorch(C, r, {});
      if (!p && !C.S.corridor) for (const t of ['candles', 'brazier']) if (C.allowed.has(t)) { p = pWall(C, t, r.fork(t), { corner: true }); if (p) break; }
    }
    if (!p) fails++;
  }
}
