// Room roles drive the room key and the prop dressing, so they follow the map's logic:
// position in the walk from the entrance, size, shape, features and secrecy.
import { EDGE } from '../shared/constants.js';

const SIZE_FIT = {
  small: { storage: 1.6, prison: 1.3, crypt: 1.1, quarters: 0.7, library: 0.5, workshop: 0.5, shrine: 0.8, lair: 0.6, empty: 1 },
  medium: {},
  large: { quarters: 1.1, library: 1.3, workshop: 1.1, storage: 0.6, prison: 0.8, lair: 1.4, crypt: 1.1, shrine: 1.1 },
};

export function assignRoles(C, regions, doors) {
  const rng = C.rng.fork('roles');
  const P = C.P;
  const keyed = regions.filter(r => r.number > 0);
  const free = () => keyed.filter(r => !r.roleSet);
  const set = (r, role) => { r.role = role; r.roleSet = true; };
  const area = (r) => r.walkable;
  const dists = keyed.map(r => r.walkDist).sort((a, b) => a - b);
  const median = dists[Math.floor(dists.length / 2)] || 0;
  const far = dists[Math.floor(dists.length * 0.65)] || 0;

  for (const r of regions) if (r.number === 0) { r.role = 'empty'; r.roleSet = true; }
  set(keyed.find(r => r.number === 1), 'entrance');
  for (const r of free()) if (r._src.roleHint) set(r, r._src.roleHint);
  for (const r of free()) if (r.secret) set(r, P.secretRole ? rng.weighted(Object.keys(P.secretRole), Object.values(P.secretRole)) : 'vault');
  // Water defines a room's purpose when it is the room's main feature: cisterns, lakes, and
  // pools in rooms too small to be anything grander. Big pillared halls keep their identity.
  let pools = 0;
  for (const r of free()) {
    const wet = r.tags.includes('cistern') || r.tags.includes('lake') || (r.tags.includes('pool') && area(r) <= 16 && !r.tags.includes('pillared'));
    if (wet && pools < Math.max(2, Math.ceil(keyed.length / 5))) { set(r, 'pool'); pools++; }
  }

  // The climax room: far from the entrance and roomy.
  const boss = P.bossRole || 'throne';
  if (!keyed.some(r => r.role === boss)) {
    const cands = free().filter(r => area(r) >= 9 && r.walkDist >= far);
    cands.sort((a, b) => (area(b) + b.walkDist * 0.6) - (area(a) + a.walkDist * 0.6));
    if (cands.length) set(cands[0], boss);
  }
  // Great halls: pillared or very large rooms.
  let halls = keyed.filter(r => r.role === 'hall').length;
  for (const r of free().sort((a, b) => area(b) - area(a))) {
    if (halls >= (keyed.length >= 12 ? 2 : 1)) break;
    if (r.tags.includes('pillared') || area(r) >= 20) { set(r, 'hall'); halls++; }
  }
  // Guards watch the way in.
  if (P.guards !== false) {
    const g = free().filter(r => r.depth <= 2 && area(r) <= 16).sort((a, b) => a.walkDist - b.walkDist);
    const ng = keyed.length >= 10 ? 2 : 1;
    for (let k = 0; k < Math.min(ng, g.length); k++) set(g[k], 'guard');
  }
  // Shrines where the architecture says so: daises and centred shapes.
  let shrines = 0;
  for (const r of free()) {
    if (shrines >= 2) break;
    if ((r.tags.includes('dais') || r.shape === 'octagon' || r.shape === 'round') && rng.chance(0.7)) { set(r, 'shrine'); shrines++; }
  }
  // A locked treasure vault at a far dead end.
  for (const r of free().filter(r => r.links.length === 1 && area(r) <= 9 && r.walkDist > median)) {
    if (rng.chance(0.6)) { set(r, 'vault'); r.lockedVault = true; break; }
  }
  // Everything else from the style's weights, fitted to size, with repeats discouraged.
  const weights = { ...P.roles };
  for (const r of free()) {
    const cls = area(r) <= 6 ? 'small' : area(r) <= 16 ? 'medium' : 'large';
    const fit = SIZE_FIT[cls];
    const names = Object.keys(weights);
    const ws = names.map(nm => weights[nm] * (fit[nm] ?? 1));
    const role = rng.weighted(names, ws);
    set(r, role);
    weights[role] *= 0.45;
  }
  for (const r of regions) delete r.roleSet;
}

export function assignDoorTypes(C, regions, doors) {
  const rng = C.rng.fork('doors');
  const P = C.P;
  const mix = P.doors || { door: 60, arch: 25, gate: 10 };
  for (const dr of doors) {
    if (dr.b < 0 || dr.type !== EDGE.DOOR) continue;
    const ra = regions[dr.a], rb = regions[dr.b];
    const roles = [ra.role, rb.role];
    const has = (x) => roles.includes(x);
    if (has('prison')) { dr.type = EDGE.GATE; dr.locked = rng.chance(0.5); continue; }
    if ((ra.lockedVault && ra.role === 'vault') || (rb.lockedVault && rb.role === 'vault')) { dr.type = EDGE.DOOR; dr.locked = true; continue; }
    if ((has('throne') || has('hall') || has('shrine')) && rng.chance(0.45)) { dr.type = EDGE.ARCH; continue; }
    if (has('lair') && rng.chance(0.3)) { dr.type = EDGE.ARCH; continue; }
    const t = rng.weighted([EDGE.DOOR, EDGE.ARCH, EDGE.GATE], [mix.door, mix.arch, mix.gate]);
    dr.type = t;
    if (t === EDGE.DOOR) dr.locked = rng.chance(has('storage') || has('vault') ? 0.35 : has('quarters') ? 0.12 : 0.05);
    else if (t === EDGE.GATE) dr.locked = rng.chance(0.2);
  }
  for (const r of regions) delete r.lockedVault;
}
