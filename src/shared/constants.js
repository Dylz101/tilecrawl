export const TILE = 2;          // one floor tile is 2 x 2 inches (four 1-inch game squares)
export const SLAB = 0.5;        // floor slab thickness; slab top is the walking surface
export const ELEV = 1;          // one elevation step in inches
export const WALL_T = 0.5;      // wall thickness, inset inside the tile along its edge
export const WALL_H = 2.0;      // default wall height above the floor surface
export const N = 0, E = 1, S = 2, W = 3;
export const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];   // DY is along world +Z
export const OPP = [2, 3, 0, 1];
export const KIND = { VOID: 0, FLOOR: 1, LIQUID: 2, STAIRS: 3, BRIDGE: 4 };
export const EDGE = { OPEN: 0, WALL: 1, DOOR: 2, SECRET: 3, ARCH: 4, GATE: 5 };
export const STYLES = ['dungeon', 'cavern', 'sewer', 'lava', 'ice', 'tomb'];
export const SIZES = [ {w:10,h:8}, {w:16,h:12}, {w:22,h:16}, {w:30,h:22} ];  // tiles; S M L XL
export const ROLES = ['entrance','guard','hall','quarters','storage','shrine','library','crypt',
                      'prison','lair','vault','throne','workshop','pool','empty'];
