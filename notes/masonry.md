# Masonry engineer notes (sewer `brick`, tomb `slab`)

Files: `src/build/profiles/brick.js`, `src/build/profiles/slab.js`, `src/build/profiles/masonry.js` (shared helpers,
not a profile, not listed), ids `brick` and `slab` in `src/build/profiles/list.js`; the `sewer` and `tomb` entries of
`src/paint/recipes.js`, `STYLE_TINTS` in `src/scene/moods.js`; the sludge and still-water bodies in `src/build/liquids.js`;
`shots/masonry/`.

## Interface additions (all backward compatible; classic `block` output is unchanged)

1. **Lip parts** (`src/pieces.js`, new part kind `lip`). A FLOOR tile edge that is OPEN towards liquid at the same
   level gets `{ kind: 'lip', type: 'shore' }`; towards a lower walkable tile that is not a stair it gets
   `type: 'ledge'` with `drop` = level difference. A `corner: true` lip fills the floor-tile corner that sits
   diagonally against a liquid corner (between two shore lips that would otherwise leave a notch). Fields:
   `tile, tx, ty, level, y, dir, type, drop, corner, variant, tint`. Not counted in the build list (it is part
   of the floor tile). Tested by `node test/pieces.test.mjs` (unchanged checks still pass).
2. **Optional `lip(ctx, { type, drop, dir, corner, variant })` builder** (`src/build/index.js`). Placed in the
   wall frame of the lip's edge (local x along the edge, z = 0 on the edge line, +z into the floor tile, y = 0 the
   floor). `dir` is the edge's parity (0 N/S, 1 E/W) so profiles can offset the top of crossing kerbs and avoid
   coplanar faces at L corners; a corner lip is drawn at the local x = +1 end (the next edge clockwise). `block`
   has no `lip`, so nothing is drawn for the classic style.
3. **`params.wetWalls`**: when a profile sets it, `wall()` also receives `wet: true` for walls standing on a
   LIQUID or BRIDGE tile (the batch key gains `|wet` only for such profiles). The tomb uses it to leave sand
   drifts off walls that stand in pools.
4. **`profile.liquidMaterial`**: optional map from `LIQ` value to a key of `createLiquidMaterials()`; the tomb maps
   WATER to `still`.
5. **`SURFACE_DEPTH[LIQ.SLUDGE]`** 0.12 -> 0.21 so the channel reads as visibly lower than the walkways (sludge is
   used only by the sewer).

## How the pieces are built
- Sewer walls: wall-atlas brick (block's `stoneSlab`) recessed 0.035 behind a 0.3 inch dressed-stone base course and
  under a rounded stone coping; posts are brick pilasters on a stone plinth with a stone cap. Arches: brick infill
  with a ring of wedge voussoirs (each mapped to one brick face of the tileable brick texture via `stoneSpots` /
  `solidUV`) on stone springers, stone keystone. Doors and gates: stone lintel, segmental relieving arch above,
  iron-banded plank door with rivets and strap ends; gates are riveted iron grates. Stairs: brick bodies, stone
  treads, brick cheeks with stone copings. Bridges: iron grating (variant 0) or planks (variant 1) on side bearers
  that run onto the kerbs, with brackets and braces bolted to the kerb faces. Lips: dressed-stone kerbs 0.16 inch
  proud, running down past the sludge line.
- Tomb walls: wall-atlas ashlar (`faceSlab`, a generalised `stoneSlab` whose face planes can lean) battered 0.075
  inch inward over the wall height under a torus-and-cavetto cornice; the glyph band sits in the atlas at y 1.0 to
  1.5 and wraps every pilaster (post shafts use the same atlas; their tops are covered by the capital). Sand drifts
  (slot `liquidBed`, which the tomb recipe paints as rippled sand) bank against the foot of every dry 2 inch wall and pile higher toward the ends.
  Portals: trapezoidal jambs under a proud lintel with a gilded winged disc on each face; doors are stone slabs with
  a gilded inlay line (variant 0) or bronze-bound cedar (variant 1); gates are bronze spear bars. Stairs: broad
  treads between stepped plinths. Lips: rounded pool kerbs; dais edges get a torus nosing and a small base plinth.

## Liquids (my paths in `src/build/liquids.js`)
- `sludge`: thick green-brown skin. Drift velocity comes from the shore mask per tile: a tile drifts along x (or z)
  only when liquid continues on that axis and not the other, so channels flow and cisterns, junctions and pool
  edges lie still; velocities are blended between tile centres and two layers phase-shifted by half a 4 s period
  cross-fade so the texture stays bounded where speeds change. Isotropic clots, scum islands that gather at the
  kerbs, scattered bubbles on hashed points that swell and pop. Faint self-light only (dim green sheen in the dark).
- `still` (tomb water): near-black, barely rippled, envMapIntensity 0.12 so it does not mirror the pale environment,
  a sparse film of dust motes, 0.93..0.99 alpha so the sand bed only darkly shows.

## Paint
- Sewer: brighter red-brown and dirty-yellow brick with dark mortar (`mid #8a4630`, picks of yellow `#b39652`,
  `#c2a066`); slime and damp from 0.3 to 0.95 inch, just above the stone base course; `trim` and `stone` are dressed
  limestone; `riser` is wall-matching brick (slab sides, arch infill, voussoirs, stair bodies).
- Tomb: warm bright sandstone, smoother larger ashlar, softer turquoise/red/ochre pigment in the glyph band;
  `trim` without cracks; `liquidBed` is rippled sand (drifts and pool beds).
- Moods: sewer tint `#e4eed6` (keeps brick red in lamp), tomb tint `#ffd49a` with a stronger warm bounce so torch
  mood reads as a lit burial chamber. `STYLE_GLOW.tomb` toned to `#46b8a8`.

## Requests for other owners
- Props (`obelisk` glow glyphs) still read quite neon in lamp mood; the glow colour comes from `STYLE_GLOW` but its
  strength is in the prop material.

## Fix round (QA tomb close-up)
- Sand drifts: a low continuous fillet (same profile at both ends of a wall piece, long tail sliding under the floor
  stones), painted with a toned-down sand close to the floor value; skipped on tiles with a floor prop
  (`wetWalls` now also covers "floor prop on this tile"; `brick` no longer sets `wetWalls`).
- Cornice: profile starts behind the battered face (no sliver of wall cap), UVs run along the moulding profile
  (`railX(..., { alongProfile: true })`) instead of box projection, which streaked across the gorge.
- Tomb recipe: deeper umber wash in joints, more and greyer/darker pick stones. Still water darker, rougher,
  env 0.04, one faint drifting glint.

## Phase 3 (graphics v2): stonework geometry
Owned now: `block.js`, `brick.js`, `slab.js`, `masonry.js`, `geom.js` (unchanged this phase).

- **Stone layout read back from paint** (`masonry.js` `wallStones(surface, variant)`): course boundaries and
  joints of a wall-atlas cell found from the height field (minima of row averages, then minima along each
  course). `stoneAt(u, v)` -> stone id, uv rect, distance to its edge. Cached per surface; the quick and full
  resolution surfaces share the layout, so geometry built early stays aligned.
- **Faces not planes**: `stoneOffset` sets each painted stone proud or back (dungeon +/-0.04 with the bottom
  course out 0.035 as a plinth course, sewer bricks +/-0.02, tomb ashlar +/-0.01), ramped to zero at its joints;
  passed to `stoneSlab` / `faceSlab` as `offIn` / `offOut`.
- **Broken skyline**: `capStones` lays the top course as separate bevelled, chipped stones cut at the painted
  joints of the top course, varied height and overhang, about 7% missing (stub or gap), 12% cracked in two,
  10% knocked askew; faces mapped onto the matching painted stone (`rectUV`). Sewer coping and tomb cornice
  are cut into stones/blocks of varied length (sewer settled and occasionally missing, tomb crisp).
- **Quoins** (`quoinPost`): posts as stacked stones at the painted course heights, each course split long/short
  with the joint swapping side, worn arrises (chamfer), chips, faces proud of the walls. Sewer: limestone quoins
  on the stone base; tomb: crisp ashlar shaft under the capital.
- **Doors/arches**: block lintel as three stones (proud keystone), block arch gets a ring of proud voussoirs.
- **Floors** (`block.floorTop`, used by all three): rims that wander inward (edges not ruler-straight), a worn
  dish, and about one flag in twelve lifted, sunken or with a broken corner holding rubble (`floorDamage(part)`);
  grid and seams untouched. Steps get rounder noses.
- **Style**: sewer vault springers (two corbelled brick courses under the coping) and buttress piers on a quarter
  of walls (kept clear of torches); tomb stepped cornice (replaces the cavetto whose stretched parallax read as
  a glassy band), moulded plinth, engaged pilasters on a third of walls (clear of carvings and torches), higher
  sand banks.
- **Quality** (`src/build/index.js` `STONEWORK`, from `getQuality()` at build time; the per-level switches are
  the flags): high = all, wall face density x1.35, split quoins; medium = everything but split quoins, density
  x1.1; low = all stonework off (exactly the v1 geometry). A later quality change applies at the next build.
- **Hooks added to `src/build/index.js`** (additive): `ctx.stonework`; floor batch key gains `|<damage>` when the
  profile's `floorTop.wears` and `floorDamage` exist; `params.busyWalls(variant, height)` -> walls are told
  `busy` when a wall prop hangs on them (batch key `|busy` only for those variants).
