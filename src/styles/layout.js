// Per-style layout parameters. The generator reads these; nothing here is visual.
// Arrays indexed [size] are per grid size S M L XL; arrays indexed [hazards]/[elevation] per setting.
import { LIQ } from '../shared/dungeon.js';

const DUNGEON_ROLES = { quarters: 3, storage: 3, shrine: 1.5, library: 2, crypt: 1, prison: 2, lair: 1.5, workshop: 2, empty: 1.5 };

export const LAYOUT = {
  dungeon: {
    method: 'rooms', plan: 'classic',
    roomCount: [5, 8, 13, 20],                 // density-1 target number of rooms
    sizeMix: [[0.85, 0.15, 0], [0.48, 0.44, 0.08], [0.4, 0.46, 0.14], [0.36, 0.46, 0.18]],
    shapes: { rect: 6, L: 1.6, cross: 1, octagon: 1.2, round: 0.7 },
    pillared: 0.55,
    abut: [0.06, 0.15, 0.3],                  // chance a room is built against another, by density
    doors: { door: 62, arch: 24, gate: 8 },
    entranceTypes: { door: 0.55, arch: 0.45 },
    secretVaults: [1, 1, 2, 2],
    secretPassage: 0.3,
    liquid: LIQ.WATER,
    pools: [0, 0.14, 0.3],                     // share of rooms with a pool, by hazards
    channels: [0, 0.6, 1.5],                   // expected channel rooms (x size factor), by hazards
    raised: [0, 0.1, 0.24],                    // share of rooms raised, by elevation
    daises: [0, 1, 2],
    galleries: [0, 0.5, 1.5],
    roles: DUNGEON_ROLES,
  },
  sewer: {
    method: 'rooms', plan: 'sewer',
    roomCount: [5, 7, 11, 17],
    mains: [1, 1, 2, 3],                       // 3-wide main tunnels, by size (+1 when packed)
    sizeMix: [[1, 0, 0], [0.55, 0.42, 0.03], [0.45, 0.47, 0.08], [0.4, 0.48, 0.12]],
    shapes: { rect: 7, L: 1.2, octagon: 1.2, round: 1, cross: 0.4 },
    pillared: 0.4,
    abut: [0.2, 0.3, 0.4],
    doors: { door: 40, arch: 30, gate: 30 },
    entranceTypes: { door: 0.3, arch: 0.7 },
    secretVaults: [0, 1, 1, 2],
    secretPassage: 0.2,
    liquid: LIQ.SLUDGE,
    cisterns: [0.12, 0.25, 0.5],               // share of rooms that are cisterns, by hazards
    channels: [0, 0.4, 1.2],
    raised: [0, 0.12, 0.26],
    daises: [0, 0.5, 1],
    galleries: [0, 0.5, 1],
    roles: { storage: 3, lair: 3, prison: 1.5, quarters: 1.5, workshop: 1.5, shrine: 1, empty: 2, crypt: 0.5 },
    bossRole: 'lair',
  },
  tomb: {
    method: 'rooms', plan: 'tomb',
    roomCount: [1, 2, 3, 5],                   // mirrored pairs of side chambers
    loops: [0, 0.06, 0.14],                    // tombs are planned: few loops
    sizeMix: [[0.8, 0.2, 0], [0.5, 0.45, 0.05], [0.42, 0.48, 0.1], [0.4, 0.48, 0.12]],
    shapes: { rect: 7, L: 0.8, octagon: 1.2, cross: 1, round: 0.4 },
    pillared: 0.6,
    doors: { door: 30, arch: 55, gate: 15 },
    entranceTypes: { door: 0.3, arch: 0.7 },
    secretVaults: [1, 1, 2, 2],                // mirrored pairs
    secretPassage: 0.15,
    liquid: LIQ.WATER,
    pools: [0, 0.15, 0.4],
    raised: [0, 0.15, 0.35],
    roles: { crypt: 5, shrine: 2, storage: 1.2, library: 1, vault: 0.6, empty: 1, prison: 0.3 },
    secretRole: { vault: 3, crypt: 1, shrine: 0.6 },
    guards: true,
  },
  cavern: {
    method: 'cavern',
    chambers: [5, 9, 14, 21],
    radius: [[0.85, 1.35], [1.0, 2.0], [1.1, 2.5], [1.2, 2.8]],
    liquid: LIQ.WATER,
    pools: [0, 0.25, 0.5],                     // share of chambers with a pool, by hazards
    lakes: [0, 0, 1],
    river: [0, 0, 0],
    chasms: [0, 0, 0],
    arches: 0.25,
    raised: [0, 0.14, 0.32],
    shelves: [0, 0.6, 1.5],
    roles: { lair: 3, storage: 1, shrine: 1.2, quarters: 1, empty: 3, crypt: 0.6, prison: 0.6, workshop: 0.4 },
    bossRole: 'lair',
  },
  lava: {
    method: 'cavern',
    chambers: [5, 9, 13, 20],
    radius: [[0.85, 1.4], [1.0, 2.1], [1.1, 2.6], [1.2, 2.9]],
    liquid: LIQ.LAVA,
    pools: [0.12, 0.2, 0.3],
    lakes: [0, 1, 2],                          // lava lakes in big chambers, by hazards
    river: [0, 1, 2],                          // river width, by hazards
    chasms: [0, 0, 0],
    arches: 0.15,
    raised: [0, 0.16, 0.34],
    shelves: [0, 0.6, 1.5],
    roles: { lair: 3, workshop: 2, shrine: 2, storage: 1, empty: 2, prison: 0.6, quarters: 0.6 },
    bossRole: 'throne',
  },
  ice: {
    method: 'cavern',
    chambers: [5, 9, 13, 20],
    radius: [[0.85, 1.4], [1.0, 2.1], [1.1, 2.6], [1.2, 2.9]],
    liquid: LIQ.ICE,
    pools: [0.1, 0.12, 0.18],
    lakes: [1, 1, 2],                          // frozen lakes, by hazards
    river: [0, 0, 0],
    chasms: [0, 1, 2],                         // chasm cracks, by hazards
    arches: 0.2,
    raised: [0, 0.16, 0.34],
    shelves: [0, 0.6, 1.5],
    roles: { lair: 3, crypt: 1.5, storage: 1, shrine: 1.5, empty: 2.5, quarters: 0.8, prison: 0.5 },
    bossRole: 'throne',
  },
};

/** Minimum keyed areas per size (SPEC invariant 9). Density 0 may be 30% lower. */
export const MIN_KEYED = [4, 7, 11, 16];
export function minKeyed(size, density) {
  return density === 0 ? Math.ceil(MIN_KEYED[size] * 0.7) : MIN_KEYED[size];
}
