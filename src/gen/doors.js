// Door placement rules shared by the generator and the checker, so both agree on what a
// "sensible" door is: not at a room corner and never side by side with another door.
import { neighbour } from '../shared/dungeon.js';

/**
 * Quality of a door position on tile i, edge dir, judged from the region that owns tile i.
 * 2 = middle of a straight wall run, 1 = acceptable on a 2-tile wall (the smallest rooms),
 * 0 = at a corner (convex end of a run longer than 2, next to an inner corner, or a 1-tile stub).
 * @param {{region: Int16Array, w: number, h: number}} g
 */
export function doorSpot(g, i, dir) {
  const R = g.region[i];
  const inR = (k) => k >= 0 && g.region[k] === R;
  const cls = (u) => (!inR(u) ? 0 /* end */ : inR(neighbour(g, u, dir)) ? 2 /* concave */ : 1 /* run */);
  const p1 = (dir + 1) & 3, p2 = (dir + 3) & 3;
  const u1 = neighbour(g, i, p1), u2 = neighbour(g, i, p2);
  const c1 = cls(u1), c2 = cls(u2);
  if (c1 === 1 && c2 === 1) return 2;
  if (c1 === 2 || c2 === 2) return 0;
  if (c1 === 0 && c2 === 0) return 0;
  const u = c1 === 1 ? u1 : u2, p = c1 === 1 ? p1 : p2;
  return cls(neighbour(g, u, p)) === 0 ? 1 : 0;
}

/** True when a door already sits on a parallel edge directly beside (i, dir). */
export function doorBeside(g, doorArr, i, dir) {
  for (const p of [(dir + 1) & 3, (dir + 3) & 3]) {
    const k = neighbour(g, i, p);
    if (k >= 0 && doorArr[k * 4 + dir]) return true;
  }
  return false;
}
