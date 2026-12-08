# Dungeon kit: Blender examples

Example assets for the dungeon style, built by a script so they can be regenerated, changed and
extended. They are a starting point for a Godot version of Tilecrawl, not final art.

## What is here

| Path | Contents |
|---|---|
| `scripts/build_dungeon_kit.py` | Builds every asset, bakes its textures, exports it and renders previews |
| `scripts/kitlib.py` | Shared geometry helpers, paint material and kit piece generators |
| `scripts/build_dungeon_room.py` | Builds and renders a full room from the kit pieces |
| `dungeon_room/` | The room's .blend file and renders |
| `dungeon/dungeon_kit.blend` | All assets as editable objects, plus a small room assembled from them |
| `dungeon/glb/` | One `.glb` file per asset, ready to import into Godot |
| `dungeon/textures/` | Baked colour, roughness and normal maps for each asset |
| `dungeon/renders/` | Preview renders of each asset and of the assembled room |
| `dungeon/stats.txt` | Triangle count and texture size per asset |

## The assets

| Asset | What it is |
|---|---|
| `dungeon_floor_a`, `dungeon_floor_b` | 2 x 2 inch floor tiles of individual flagstones; `b` has a cracked slab |
| `dungeon_wall_straight` | Wall on one tile edge: coursed blocks with separate cap stones, some cracked or missing |
| `dungeon_wall_corner` | Two walls meeting in interlocking corner stones |
| `dungeon_wall_doorway` | Wall with a plank door, iron straps, ring pull and a keystone lintel |
| `dungeon_stairs` | Four worn steps rising one level across a tile |
| `dungeon_chest` | Plank chest with a rounded lid, iron bands, rivets and a lock plate |
| `dungeon_barrel` | Sixteen staves with four iron hoops |
| `dungeon_torch_sconce` | Iron wall bracket and torch, with an emissive flame and a point light |

## Room render

`scripts/build_dungeon_room.py` builds and renders a full room from the same pieces:

    python blender/scripts/build_dungeon_room.py blender/dungeon_room
    python blender/scripts/build_dungeon_room.py blender/dungeon_room --quick   # small, fast test

It writes `dungeon_room/dungeon_room.blend` and four renders in `dungeon_room/renders/`: a wide
view, an eye-level view toward the dais, the dais, and a storage corner.

- **The room.** A hall 16 x 12 inches (40 x 30 ft) with 3 inch walls, a plank door, an open
  archway into a lit corridor, four pillars (one broken, its drums fallen), a raised dais with
  stairs and an altar, braziers, banners, wall torches, barrels, crates, a chest, rubble, grit and
  two puddles. It is deliberately roomy, with open floor between features.
- **The materials.** Render-only Cycles shaders, not the baked kit paint. Stone layers broad
  stains and cool patches, value break-up, hairline cracks, scene-wide contact grime, moss in low
  shaded places, worn edges, dust on upward faces and damp creeping up the walls, with a faint
  vertical brush streak so it stays hand-made rather than photo-real. Wood, iron (with rust) and
  cloth follow the same approach.
- **The light.** Torches, braziers and candles carry the scene, with a cool overhead fill so
  shadows read blue-grey, and a light haze so the fire has a glow.

The shared pieces live in `scripts/kitlib.py`, used by both the kit and the room script.

## Conventions

These match the web build, so its layout code maps onto the kit one to one.

- 1 Blender metre equals 1 inch on the table and 5 feet in the game. Z is up in Blender; the
  `.glb` files are exported Y-up, which Godot expects.
- A floor tile covers x and y from -1 to 1. Its walking surface is at z = 0 and its slab goes
  down to z = -0.5.
- A wall piece sits on the tile's +Y edge, inset inside the tile: y from 0.5 to 1, z from 0 to 2.
  Rotate it in 90 degree steps about Z for the other three edges. Wall tops are uneven on purpose.
- Props stand on z = 0 with their front facing -Y. Wall-mounted props have their back in the plane
  y = 0.

## How the look is made

Each asset is built from real solids: every flagstone, block, plank, strap and rivet is its own
bevelled piece with slight irregularity, chipped corners and gaps between them.

The paint is a layered shader that mirrors how terrain is painted by hand:

1. A base colour per stone or plank, with a share of stones picked out in brown, olive and
   blue-grey.
2. Brush mottling over each surface.
3. A light, streaky drybrush that catches only raised edges.
4. A dark wash that pools in recesses and joints.
5. Grime toward the floor.

The script bakes that shader to colour, roughness and normal maps, so the painted look travels
into Godot without Blender's shader.

## Regenerate or change the kit

You need Blender 5.x, or its Python module:

    pip install bpy==5.3.0

Then, from the repository root:

    python blender/scripts/build_dungeon_kit.py blender/dungeon

Options:

- `--quick` builds with small textures and fast renders, for trying changes.
- `--no-render` skips the preview renders.

With a Blender install instead of the module:

    blender -b -P blender/scripts/build_dungeon_kit.py -- blender/dungeon

Each asset has its own function in the script, with a fixed random seed, so the same script always
produces the same assets. Change a seed to get a new variation of a piece.

## Bring it into Godot

1. Copy `dungeon/glb/` into the Godot project, for example to `res://assets/dungeon/`.
2. Godot imports each `.glb` as a scene with its material and textures already connected.
3. Place floor tiles on a 2-unit grid. Place wall pieces at the tile's position and rotate them
   by 0, 90, 180 or 270 degrees about the vertical axis.
4. The torch sconce carries a point light from Blender. You may prefer to replace it with a Godot
   `OmniLight3D` and a particle flame, so it can flicker.

## Known limits of these examples

- Texture coordinates come from an automatic unwrap. That is fine for baked maps, but hand
  unwrapping would use the texture space better.
- There is one detail level per asset. A game build would add lower-detail versions for distance;
  the stairs and corner are the heaviest pieces.
- The flame is a static emissive shape, as a placeholder for an animated effect.
- These were made by script, not hand-sculpted. Stone faces carry scripted chisel relief and a
  painted chisel pattern; a sculpting pass in Blender would add detail a script cannot.

## Change log

- Rebuild 2: tile and stair sides are faced with stone courses instead of filler; wall ends are
  finished stone; solid chest lid ends; barrel lid seams stay inside the lid; stone faces are
  chiselled and more varied in tone; stone chips are kept to top edges.
- Rebuild 3: fixed dark, sharp-edged patches in the baked colour maps. All assets are built at the
  origin, and the wash layer was picking up the other overlapping assets during each bake. Each
  bake now sees only its own asset. (The dark arch beside the chest in the sample room is the
  chest's cast shadow, not a gap in the corner piece.)
