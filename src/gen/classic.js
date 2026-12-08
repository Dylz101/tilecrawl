// Classic dungeon: rooms of varied shapes spread over the grid, joined by corridors.
import { EDGE } from '../shared/constants.js';
import { roomSpecs, roomSpec, placeRoom, abutRoom } from './rooms.js';
import { placeEntranceRoom, connectAll, deadEndsAndVaults, roomHazards, roomElevation, countOf } from './post.js';
import { resolveCorridors } from './rooms.js';
import { minKeyed } from '../styles/layout.js';

export function planClassic(C) {
  const { G, rng, P, S } = C;
  const target = Math.max(minKeyed(S.size, S.density) + 1, Math.round(P.roomCount[S.size] * [0.62, 0.95, 1.35][S.density]));
  const specs = roomSpecs(C, target);
  let ei = specs.findIndex(s => s.cls === 'medium');
  if (ei < 0) ei = specs.length - 1;
  const entSpec = specs.splice(ei, 1)[0];
  if (!placeEntranceRoom(C, entSpec)) throw new Error('no entrance room');
  const pre = [];
  for (const spec of specs) {
    if (C.rooms.length > 1 && rng.chance(P.abut[S.density])) {
      const partner = rng.pick(C.rooms);
      const res = abutRoom(C, spec, partner, { minQ: 2 });
      if (res) { G.setDoor(res.slot.t, res.slot.d, EDGE.DOOR); pre.push([res.room, partner]); continue; }
    }
    if (!placeRoom(C, spec)) {
      for (let t = 0; t < 2; t++) if (placeRoom(C, roomSpec(C, 'small'))) break;
    }
  }
  connectAll(C, pre);
  deadEndsAndVaults(C, countOf(rng, P.secretVaults[S.size] * [0.6, 0.85, 1][S.density] + 0.2));
  resolveCorridors(C);
  roomHazards(C);
  roomElevation(C);
}
