# Layout generator: notes for the other agents

Owner: layout. Files: `src/shared/{constants,rng,dungeon}.js`, `src/gen/**`, `src/styles/layout.js`,
`test/gen.test.mjs`, `tools/ascii.mjs`.

## Imports
- `generateLayout(settings) -> Dungeon` from `src/gen/index.js` (also exports `validate`, `normalise`, `DEFAULTS`).
- `validate(dungeon) -> { ok, errors }` from `src/gen/validate.js`.
- Shared helpers from `src/shared/dungeon.js`: `idx, inBounds, neighbour, edgeAt, isWalkable,
  isPassableEdge, edgeLevel, canStep, floorY, tileCenter, walkDistances, hashDungeon, toAscii, LIQ, LIQ_NAMES`.

## Additions to the SPEC data model (all optional to read)
- `Dungeon.liquid: Uint8Array(w*h)` liquid flavour per tile, `LIQ = {NONE 0, WATER 1, SLUDGE 2, LAVA 3, ICE 4, CHASM 5}`.
  Set on LIQUID tiles and on BRIDGE tiles (the liquid under the bridge). CHASM is an ice-cave crack: draw it as a dark
  drop, not as a liquid surface. ICE is a frozen lake (still not walkable, per SPEC invariant 6).
- `Region.tags: string[]` hints for dressing and the key: `pillared` (rect hall >= 5x5, put pillars at interior
  grid intersections), `pool`, `cistern`, `lake`, `channel`, `dais`, `gallery`, `raised`, `shelf`, `hidden`
  (vault behind a secret door), `processional`, `transept`, `sepulchre`, `main` (sewer main tunnel).
- `Dungeon.attempts`: how many internal attempts generation took (not hashed; for tests).
- The entrance is also listed in `doors` with `b = -1` (SPEC invariant 3 says every door edge is listed once).
- `floorY` returns the middle of the ramp for STAIRS tiles.
- Dressing is not part of the layout seed: changing `dressing` keeps the same map.

## Things worth knowing when building or dressing
- Region boundaries in the cavern method are OPEN floor (no walls between chamber and tunnel); only void gets walls.
- Door `(tx,ty)` is on the keyed room's side when one side is a room, so `dir` points out of the room.
- Stairs never have a door on their sides; a door may sit at either end of a stair run.
- Tomb maps leave the last grid column empty: the mirror axis is the tile column `w/2 - 1`.
- `toAscii(d, {legend, list})` is the quickest way to see a map; `node tools/ascii.mjs <code>` prints one.
