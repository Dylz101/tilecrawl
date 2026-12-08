# Caves engineer notes (cavern, lava, ice)

Files: `src/build/profiles/rock.js`, `src/build/profiles/rock-geom.js`, the `rock` entry in
`src/build/profiles/list.js`, the LAVA / ICE / CHASM / cave-water parts of `src/build/liquids.js`,
the `cavern` / `lava` / `ice` recipes in `src/paint/recipes.js` (plus three opt-in options in
`sculpt.js` / `paint.js`), the cave rows of `STYLE_TINTS` in `src/scene/moods.js`, `shots/caves/`.

## The `rock` profile

Same joinery as `block` (one base per tile, edge walls, posts at every non-straight vertex), so the
build list and `test/pieces.test.mjs` are unchanged. What changes is the shape of every piece.

- Wall: a closed cross-section (room foot, belly, shoulder, rounded crest, back, back foot, bottom)
  swept along the edge. Height, foot bulge (up to 0.3" into the room), crest position, lean and
  belly are seeded harmonics per (style, variant, height), faded by a window that is 0 with zero
  slope at x = +-1, plus 3D-noise lumps that grow toward the crest and the atlas relief as fine
  displacement. Every piece therefore has the identical section at its ends and a run of wall reads
  as one ridge; normals at the ends are computed with ghost columns of that standard section, so the
  joint does not shade as a seam. Heights run about 1.3 to 2.5 in (3.6 on stair tiles). Fused at
  the foot: 0-2 boulders and 0-2 stalagmite stubs (cavern, lava) or 2-4 icicles hanging from the
  shoulder (ice), one boulder on the back. The back face uses the `outer` atlas cell, unmirrored;
  for lava it is shifted up the cell so the glowing low band never shows round the outside.
- Post: a tapering core with a lumpy crown plus 3-4 satellites (rounded boulders in the cavern,
  six-sided basalt spires in lava, five-sided leaning ice shards in the ice cave), covering the
  footprint plus 0.34" so every wall end that meets the vertex is swallowed.
- Floor top: atlas relief plus a broad natural undulation (faded to 0 at the rim so neighbours meet)
  and a slightly ragged outline; a rough rock skirt (riser paint) wanders in and out down to the
  table and is returned from `floorTop`, so it varies per floor variant. `slab` is a hidden core.
- Riser: the same rough ring, 1 inch tall. Stairs: four steps of 2-3 hewn blocks of uneven height
  between rising rock cheeks. Arch: two jamb masses and a rough lintel (a natural squeeze); a door
  or gate entrance keeps block's leaf and iron, set in a timber frame under a rock lintel.
- Bridge: `stone` (lava) is one squared-off rock slab with an arched belly that spans the whole
  tile so consecutive tiles make one span; `wood` (cavern, ice) is rope and plank: irregular planks
  lashed on two ropes, stakes at each tile end and sagging rope rails.
- Tileable `trim` paint carries posts, boulders, arches, stairs and bridges. Lumps use cylindrical
  UVs with an integer number of repeats round the body, and a planar projection on up- and
  down-facing triangles so the crown does not pinch.

## Interface additions (backward compatible)

- `src/build/index.js`, case `'post'`: a profile may set `postVariants: n`. Then the post variant is
  a hash of the vertex `(gx, gy)` modulo n and is part of the batch key, so posts with the same
  footprint come in n shapes. Profiles without it (block, and the brick and slab profiles unless they
  opt in) get exactly the old key and variant.
- `src/build/liquids.js`: `makeShoreMask` also writes G = 1 on chasm tiles (and bridges over a chasm)
  and returns `size` (grid w, h). `createLiquidMaterials` adds a `cave` material (still cave water);
  `rock` selects it through the existing `liquidMaterial` profile hook. The chasm material is now a
  ShaderMaterial (same `liquidMats.chasm` key, same quad at table level from index.js).
- Paint, all opt-in, so every existing recipe's output is byte-identical (checked by hashing every
  non-cave surface with and without the three edits):
  - `sculpt.js` strata layout: `periodicY` (wraps y, so a strata texture can tile both ways for `trim`).
  - `sculpt.js` fill: `low` / `lowAmt` (drift piled against the foot of a wall cell: ice snow drifts).
  - `paint.js` glow detail: `low` / `lowFloor` (glow fades out up the wall cell: lava heat stays low).

## Liquids

- Lava: about half of the plates are dark crust shrunk away from the cell edges, so bright seams
  stay open round every plate; molten rock between them. The mood's glow scale (`tcLmScale.y`, about
  0.1 under the lamp, 1 for torch and dark) lowers the self-light under the lamp and raises the
  molten albedo instead, so the lake stays saturated orange-red instead of going peach.
- Ice (frozen lake): white surface fractures, older cracks and bubbles parallaxed 0.2-0.35" below
  the surface along the view ray, frosted margin from the shore mask.
- Chasm: the quad on the table marches the view ray through the chasm tiles of the shore mask (DDA,
  8 steps) and shades the side wall it reaches (strata, ice streaks, darker with depth), or the
  blue-black abyss if it falls more than 9". Reads as walls going down from any angle.
- Cave water: dark and still, slow drifting motes, a broken pale rim at the bank.

## Notes for others

- Light map: walls bulge up to 0.3" beyond the edge line on the void side, which also covers the
  table texels just outside a lava cave's outer wall that used to catch the glow.
- The cavern generator never places bridges (only lava and ice maps do), so the cavern's
  rope-and-plank deck only shows if a future layout uses it.

## Phase 3: seamless cave rock (rock mass)

Files: `src/build/rockmass/{field,mesh,index}.js` (new), a hook in `src/build/index.js`, `rock.js`
(floor ground, skirt slot), cave recipes in `src/paint/recipes.js`.

- **What it is.** For cavern, lava and ice the wall and post pieces are no longer drawn. One density
  field for the whole dungeon (`field.js`) is meshed in roughly 9 inch chunks with surface nets
  (`mesh.js`) and painted with the style's `trim` rock, which the materials engineer made triplanar for
  the cave styles. No joints, no per-tile repeats, no UV stretch. Chunk borders share positions and
  gradient normals exactly, so they leave no seam.
- **Field.** Plan: exact distance transform of a 2D mask (void is rock, and so is a 0.5 in strip inside
  every WALL edge) gives a signed distance `sd` to the open floor. Levels spread into the rock from the
  nearest floor (breadth first, softened inside the rock). Density = `sd` + wandering line (two scales)
  + belly that leans over the floor edge (overhangs) + flared foot + style shape terms, smooth-min'd
  with a ridge top (plateau over the strip, falling 2.3 per inch on the void side). Walkable cores
  (more than 0.42 in from rock) and door clear boxes (0.62 in each side of a door's centre, 0.75 in
  deep, both tiles) are forced open, so squeezes stay walkable and door frames stay clear.
  - cavern: drapery (flowstone curtains, vertical noise), shelves, rounded hollows.
  - lava: jittered columns 0.6 in across with their own plan offset and crest height, notches
    between columns, sharp horizontal fractures.
  - ice: scooped faces, horizontal pressure ridges, big bellies. Icicle cones hang under overhangs,
    and snow caps lie on every upward ledge, drawn with the carved setting's ice ground material.
- **Meeting the carved setting.** The setting puts its rock 0.14 below the wall tops it measures on
  its boundary row (1/8 in inside each void-facing wall) from the wall geometry. The builder still
  makes the rock wall pieces (`measureOnly` batches: geometry kept in `wallGeoms`, no meshes), so
  the setting is unchanged. The mass reads the same tops (a fast copy of `sectionTops`) and pins its
  crest 0.07 below to 0.01 above them within 0.4 in of the row, which is always above the setting's
  ground. Over the next 0.7 in it blends back to its own crest. The void flank falls under the ground
  within a few hundredths of an inch, so the ground and the mass meet in one line with no gap, and
  the setting's boundary skirt stays inside the mass.
- **Cutaway.** Per-vertex `aSink` = 0.9 x (height above floor + CUT_KEEP). The mass squashes toward
  the cut line: a low rounded kerb at 1, about half height at 0.5. Nothing slides; triplanar uses the
  rest position. Depth materials sink with it, and it casts shadows. The light bake still occludes
  on tile edges as before (the walls are still there in the data).
- **Quality and flag.** `ROCKMASS.enabled` (default true), dev override `?rockmass=0`. Voxel 0.15 in
  at high, 0.22 at medium. At low the old rock pieces are drawn.
- **Floors.** Undulation 0.085 in (ice 0.04), seams down to 0.012 in, a softer tile rim, the grid
  groove less washed. Cavern floor paint is two or three broad worn sheets instead of voronoi rubble.
  The rocky floor skirt now uses the triplanar `trim` slot instead of `riser` (the one-texel-row
  smear).

### Interface additions (backward compatible)
- `src/build/index.js`:
  - `rmVoxel = rockMassVoxel(style, getQuality())`.
  - Wall batches carry `measureOnly` when it is set, and `flush()` skips their meshes.
  - Posts are skipped.
  - After `flush()`: `buildRockMass` and `addRockMassMeshes`.
  - `stats.rockmass = { tris, chunks, ms, fieldMs, voxel }`.
  - Other styles, and low quality, are byte-for-byte the old path.
- Floor edges: the floor top's rim drop, the slab, the riser blocks and the basin bed sides now all
  use the triplanar `trim` rock. The rim drop's faces had all sampled one row of the floor atlas,
  which drew a static-like band at pool edges and raised floors. `rock.basinBed` wraps block's.

### Measured (sandbox: this machine is ~3.4x slower than a laptop per the paint test calibration, and was loaded)
- Size L (size=2), high, in the browser: rock mass 235k triangles (cavern), 282k (lava), 270k (ice),
  21 to 24 chunks, 1.1 to 3.5 s (median about 1.9 s); frame 1.03 to 1.24 M triangles, 89 to 95 draw calls.
- Medium, L: 106k triangles, 0.41 s; frame 1.11 M, 87 calls.
- Low: old pieces (rockmass null); frame 1.23 M, 97 calls.
- XL in Node (field + mesh, no wall-top measuring): high 0.95 to 1.04 s and 457k to 570k triangles;
  medium 0.47 to 0.57 s and 207k to 251k.
