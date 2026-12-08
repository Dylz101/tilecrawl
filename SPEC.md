# Tilecrawl technical spec (v1)

Tilecrawl is a browser-based 3D random dungeon generator for D&D. The dungeon must look like
hand-sculpted, hand-painted modular tabletop terrain sitting on a game table. The product brief is
the fenced prompt in `PLAN.md`; read it. This file is the engineering contract. Where the two
disagree, this file wins. If you must deviate from a contract here, say so in your final report.

## 0. Rules for every agent

- Project root: `/home/user/tilecrawl`. Plain JavaScript ES modules (ES2022) with JSDoc types. No
  TypeScript, no framework, no new npm dependencies. Runtime dependency: `three@0.160.0` only.
- Edit only the files listed as yours in your brief. If you need a change in someone else's file,
  write the request in `notes/<your-agent-name>.md` and work around it. Other agents are editing
  the tree at the same time; never delete, move or reformat files you do not own.
- Determinism: no `Math.random()`, `Date.now()`, `performance.now()` or iteration-order tricks in
  anything that affects generation, dressing, room key or textures. All randomness comes from
  `src/shared/rng.js` streams forked by label. Same settings must give byte-identical results.
- Units: 1 world unit = 1 inch on the table = 5 ft in the game. Y is up.
- Pure modules (no DOM, no three.js) must run in Node 22 directly: `node test/<name>.test.mjs`.
- Comments explain why, not what. No README files; put notes for the reviewer in your report.
- Browser checks: a static server runs at `http://127.0.0.1:8123/` serving the project root
  (restart with `npm run serve` in the background if it is down). Dev pages live in `dev/` and load
  `src/` modules unbundled through this import map:
  `{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}`
- Screenshots: `node tools/shot.cjs <dev/page.html?params> <shots/dir/name.png> [--w --h --dpr --eval "js" --mobile]`.
  The page must set `window.__ready = true` once its first complete frame is drawn. Headless
  rendering is software (SwiftShader) so it is slow; keep screenshot sizes modest (1400x900).
  Look at your own screenshots with the Read tool and iterate until the result is good. You are
  judged on what the screenshots show, not on what the code intends.
- Final report (your last message): files written, public API as implemented with any deviation
  from this spec, how you verified it with measured numbers, known problems. Be exact and candid:
  an unfinished item reported as unfinished is fine, an unfinished item reported as done is not.

## 1. Coordinates and constants (`src/shared/constants.js`)

```js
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
```

- Tile `(tx,ty)` covers world `x in [tx*2, tx*2+2]`, `z in [ty*2, ty*2+2]`. Index `i = ty*w + tx`.
- Floor walking surface of a tile is at `y = level * ELEV`. The slab spans `y - SLAB .. y`. The
  table top is at `y = -SLAB`, so level-0 tiles sit on the table. Raised tiles stand on risers.
- Walls are **edge walls** like real modular terrain: a wall belongs to one tile, sits inside that
  tile along one edge and is `WALL_T` thick. Two rooms that touch therefore have back-to-back
  walls (1 inch total). A corridor one tile wide with walls on both sides has 1 inch of open floor.

## 2. Settings and dungeon code

```js
Settings = {
  seed: string,        // [a-z0-9]+ words joined by '-', 1..32 chars, e.g. "amber-crypt-4821"
  style: one of STYLES,
  size: 0..3,          // index into SIZES
  density: 0..2,       // sparse, normal, packed
  corridors: 0..2,     // straight, winding, labyrinth
  dressing: 0..3,      // bare, light, furnished, cluttered
  elevation: 0..2,     // flat, some, lots
  hazards: 0..2,       // liquid and traps: none, some, lots
}
```
Defaults: `{seed:'amber-crypt-4821', style:'dungeon', size:1, density:1, corridors:1, dressing:2, elevation:1, hazards:1}`.

Dungeon code (letters, digits, hyphens only, because it travels in `location.hash`):
`tc1-<style>-<size><density><corridors><dressing><elevation><hazards>-<seed>`,
for example `tc1-tomb-211210-amber-crypt-4821`. `src/code.js` exports
`encodeCode(settings)`, `decodeCode(str) -> Settings | null` (null on anything malformed),
`randomSeed(rng) -> string` (two evocative words and a number), `normaliseSettings(partial) -> Settings`.

## 3. Dungeon data model

`generateLayout(settings) -> Dungeon` in `src/gen/index.js`. Pure and deterministic.

```js
Dungeon = {
  version: 1, settings, style, method: 'rooms' | 'cavern',
  w, h,                         // tiles
  kind:   Uint8Array(w*h),      // KIND
  level:  Int8Array(w*h),       // elevation steps 0..3 (for STAIRS: the lower level)
  region: Int16Array(w*h),      // index into regions, -1 for VOID
  aux:    Uint8Array(w*h),      // STAIRS: direction of ascent (N/E/S/W). BRIDGE: 0 = N-S, 1 = E-W
  edges:  Uint8Array(w*h*4),    // EDGE per tile per direction, index i*4+dir
  regions: Region[], doors: Door[], entrance: {tx, ty, dir},
  props: Prop[],                // empty after generateLayout; filled by dress()
}
Region = {
  id, type: 'room' | 'corridor' | 'cavern',
  number,                       // 1..N for keyed areas, 0 for corridors and tunnels
  tiles: number[],              // tile indices
  x0, y0, x1, y1,               // inclusive tile bounds
  cx, cy,                       // label anchor in tile units (float), on a walkable tile of the region
  shape: 'rect'|'L'|'cross'|'octagon'|'round'|'cave'|'passage',
  role,                         // one of ROLES ('empty' for corridors)
  level,                        // dominant level
  depth,                        // number of doors/region boundaries crossed from the entrance
  links: number[],              // ids of regions reachable by one step from this one
  secret: boolean,              // only reachable through a SECRET door
}
Door = { tx, ty, dir, type /* EDGE.DOOR|SECRET|ARCH|GATE */, a /* region id on (tx,ty) side */, b /* other side, -1 = outside */, locked: boolean }
Prop = { type, x, z, y, rot, variant, region, tile, blocks, mount: 'floor'|'wall'|'corner', dir? }
```

Invariants (the checker enforces all of them):
1. Edge symmetry: `edges[i*4+d] === edges[j*4+OPP[d]]` for neighbours i, j. Edges of VOID tiles are OPEN.
2. Every edge between a non-VOID tile and VOID (or the grid border) is WALL, except the single
   entrance edge, which is ARCH or DOOR and faces VOID or the border.
3. DOOR/SECRET/ARCH/GATE edges lie between two walkable tiles of different regions at compatible
   levels, and appear exactly once in `doors`.
4. OPEN edges between tiles of different `level` are ledges and are not walkable, unless a STAIRS
   tile makes the connection.
5. STAIRS tile at level L with ascent dir d: neighbour at `OPP[d]` is walkable at level L, neighbour
   at `d` is walkable at level L+1, both through passable edges. Its two side edges are WALL or a
   non-walkable OPEN ledge.
6. LIQUID is not walkable. BRIDGE is walkable only along its axis.
7. Every region with `number > 0` is reachable from the entrance over walkable steps. Numbers are
   1..N with no gaps; number 1 is the entrance area. Secret regions are reachable when SECRET doors
   count as passable.
8. No walkable tile is isolated. Corridors do not run alongside each other with only a double
   wall between them for more than 3 tiles.
9. Minimum keyed areas by size: S 4, M 7, L 11, XL 16 (at density 1; density 0 may be 30% lower).

`src/shared/dungeon.js` exports the shared helpers: `idx(d,tx,ty)`, `inBounds`, `edgeAt(d,i,dir)`,
`isWalkable(d,i)`, `canStep(d,i,dir) -> boolean` (implements invariants 3 to 6, treating SECRET as
passable when `opts.secrets !== false`), `floorY(d,i)`, `tileCenter(d,i) -> {x,z}`,
`hashDungeon(d) -> string` (stable hash of every array and list, for determinism tests),
`toAscii(d) -> string` (readable map for review: walls, doors, levels, liquid, stairs, room numbers).

### Layout methods
- `rooms` (dungeon, sewer, tomb): rooms of varied shapes (rectangles, L, cross, cut-corner
  octagon, round-ish, large pillared halls), 2x2 up to 6x7 tiles; some rooms abut and share a door;
  corridors one tile wide with bends, loops and dead ends according to `corridors`; door types mixed
  (wooden DOOR most common, ARCH, GATE, a few SECRET doors leading to `vault` rooms).
  - `sewer`: main tunnels are 3 tiles wide with a LIQUID channel down the middle, walkways on both
    sides and BRIDGE crossings; side tunnels 1 tile wide; cisterns (rooms with a central pool).
  - `tomb`: mirrored about a central axis, a long processional hall, small burial chambers off it,
    more SECRET doors, few loops.
- `cavern` (cavern, lava, ice): organic chambers and winding tunnels (cellular automata, noise
  blobs or similar) with guaranteed connectivity; chambers detected and numbered; no doors except
  the occasional ARCH squeeze; irregular outlines, no long straight walls.
  - `lava`: lava LIQUID lakes and rivers with BRIDGE crossings. `ice`: frozen LIQUID lakes, chasms.
- `elevation` raises whole rooms or parts of rooms (daises, galleries) by 1 or 2 steps with STAIRS.
- `hazards` controls LIQUID pools/channels. `density` controls how much of the grid is used.
- Roles: assigned from graph position and size (entrance; guard near entrance; throne = far, large;
  vault = secret or dead-end small; pool = contains liquid; hall = large; and so on).

## 4. Props catalogue (`src/props/catalog.js`, pure data)

`export const PROPS = { <type>: { mount, w, d, h, blocks, light?, slots: string[], styles: string[] | '*' } }`
`w` and `d` are the footprint in inches (x by z before rotation), `h` the height. `light` is
`{ color, intensity, distance, flicker, y }` (y = height of the light above the prop base).
Material slots: `stone` (the style's wall stone), `wood`, `iron`, `gold`, `bone`, `cloth`, `glow`
(emissive, tinted by style), `flame`, `crystal`, `base` (black miniature base), `primer` (grey
unpainted-miniature plastic).

| type | mount | w x d x h | blocks | light | styles |
|---|---|---|---|---|---|
| chest | floor | 1.0 x 0.7 x 0.7 | yes | | * |
| barrel | floor | 0.8 x 0.8 x 1.0 | yes | | dungeon sewer cavern |
| crate | floor | 0.9 x 0.9 x 0.8 | yes | | dungeon sewer |
| table | floor | 2.0 x 1.0 x 0.7 | yes | | dungeon tomb |
| stool | floor | 0.45 x 0.45 x 0.45 | no | | dungeon |
| bookshelf | floor | 1.6 x 0.5 x 1.7 | yes | | dungeon tomb |
| bed | floor | 1.0 x 1.9 x 0.6 | yes | | dungeon |
| altar | floor | 1.8 x 0.9 x 0.9 | yes | | dungeon tomb cavern ice lava |
| statue | floor | 0.9 x 0.9 x 2.2 | yes | | dungeon tomb sewer |
| sarcophagus | floor | 1.0 x 2.0 x 0.8 | yes | | dungeon tomb |
| brazier | floor | 0.8 x 0.8 x 1.0 | yes | warm, strong | dungeon tomb lava cavern |
| candles | floor | 0.5 x 0.5 x 0.4 | no | warm, weak | dungeon tomb |
| pillar | corner | 0.9 x 0.9 x 2.4 | yes | | dungeon tomb sewer |
| weapon_rack | floor | 1.6 x 0.4 x 1.3 | yes | | dungeon |
| cage | floor | 1.0 x 1.0 x 1.5 | yes | | dungeon sewer |
| well | floor | 1.4 x 1.4 x 0.8 | yes | | dungeon sewer |
| throne | floor | 1.0 x 1.0 x 1.9 | yes | | dungeon tomb ice lava |
| pedestal | floor | 0.6 x 0.6 x 1.0 | yes | style glow, weak | * |
| treasure | floor | 1.1 x 1.1 x 0.4 | no | | * |
| lever | floor | 0.4 x 0.4 x 0.7 | no | | dungeon sewer tomb |
| torch | wall | 0.2 x 0.3 x 0.6 | no | warm (style tint), medium | * |
| banner | wall | 0.9 x 0.1 x 1.3 | no | | dungeon tomb |
| shackles | wall | 0.6 x 0.15 x 0.8 | no | | dungeon sewer |
| wall_carving | wall | 1.4 x 0.12 x 1.2 | no | | tomb |
| pipe | wall | 0.6 x 0.5 x 0.6 | no | | sewer |
| rubble | floor | 1.2 x 1.2 x 0.4 | no | | * |
| bones | floor | 0.8 x 0.8 x 0.25 | no | | * |
| pressure_plate | floor | 0.9 x 0.9 x 0.06 | no | | dungeon tomb |
| spikes | floor | 0.95 x 0.95 x 0.5 | no | | dungeon tomb sewer |
| trapdoor | floor | 1.0 x 1.0 x 0.08 | no | | dungeon sewer |
| grate | floor | 1.0 x 1.0 x 0.06 | no | | sewer |
| urns | floor | 0.8 x 0.8 x 0.6 | yes | | tomb dungeon |
| obelisk | floor | 0.7 x 0.7 x 2.3 | yes | | tomb |
| stalagmite | floor | 0.7 x 0.7 x 1.4 | yes | | cavern lava ice |
| boulder | floor | 1.1 x 1.1 x 0.8 | yes | | cavern lava ice |
| mushrooms | floor | 0.8 x 0.8 x 0.6 | no | cool, weak | cavern |
| crystal | floor | 0.9 x 0.9 x 1.3 | yes | style glow, medium | cavern ice |
| lava_vent | floor | 0.9 x 0.9 x 0.4 | no | orange, strong | lava |
| campfire | floor | 0.9 x 0.9 x 0.5 | no | warm, strong | cavern ice |
| mini_hero | floor | 1.0 x 1.0 x 1.4 | no | | * |
| mini_monster | floor | 1.0 x 1.0 x 1.5 | no | | * |

Prop frame and placement conventions (binding for the dresser, the prop meshes and the builder):
- Local frame: +Y up, +Z is the prop's front. `rot` is a rotation about Y; the front direction in
  the world is `(sin rot, 0, cos rot)`.
- Floor and corner props: mesh origin at the centre of the footprint on the floor (local y = 0 is
  the floor surface). A prop standing against a wall has its back (-Z) to the wall.
- Wall props: mesh origin at the bottom centre of the back face; the back face lies in the plane
  z = 0 and the mesh extends towards +Z and from y = 0 to y = h. `x,z` is the point on the wall's
  inner face (the tile edge moved `WALL_T` into the tile), `y` is the floor surface plus the
  mounting height of the prop's bottom, and the front points into the room.
- Prop meshes: `src/props/lib.js` exports `getPropParts(type, variant) -> [{ slot, geometry }]`
  (cached BufferGeometries with `position`, `normal`, `uv` box-mapped at 1 UV unit = 2 inches, and
  a `color` attribute of baked shading where white is neutral), `PROP_VARIANTS[type]` (1 to 4), and
  `src/props/materials.js` exports `createPropMaterials(materialSet, styleId) -> { [slot]: Material }`
  (paint slots where they exist, plus `glow`, `flame`, `crystal`, `base`, `primer`) and `STYLE_GLOW`.

Floor props: `x,z` world position of the footprint centre, `y` the floor surface height, `rot`
radians about Y. Wall props: `tile` and `dir` name the wall they hang on; `x,z` is the point on the
wall's inner face, `y` is absolute (floor surface plus mounting height of the prop's bottom; the
builder must not add the floor height again), `rot` faces into the room. Corner props (pillar): `x,z` is a grid intersection shared by four floor tiles.
Miniatures are simple stylised game-piece figures on round 1-inch black bases: `mini_hero` figures
stand near the entrance, `mini_monster` figures in lairs. They are a tabletop cue, not characters.

## 5. Module map and ownership

| Module | Purpose | Kind |
|---|---|---|
| `src/shared/constants.js`, `rng.js`, `dungeon.js` | constants, seeded RNG, shared helpers | pure |
| `src/gen/**`, `src/styles/layout.js` | layout generator, per-style layout params, `validate()` | pure |
| `src/code.js` | settings and dungeon code | pure |
| `src/props/catalog.js` | prop data table (section 4) | pure |
| `src/dress/**` | `dress(dungeon)` places props | pure |
| `src/key/**` | `generateKey(dungeon)` room key | pure |
| `src/pieces.js` | `emitParts(dungeon)`, `buildList(dungeon)` | pure |
| `src/paint/**` | sculpted height fields, layered paint, three.js materials | pure core + three |
| `src/props/geom/**`, `src/props/lib.js` | procedural prop meshes | three |
| `src/build/**` | turns parts and props into instanced meshes; liquids; cutaway | three |
| `src/scene/**` | renderer, table, lighting moods, light pool, camera rig | three |
| `src/app.js`, `src/pipeline.js` | app state and glue | three + DOM |
| `src/ui/**`, `index.src.html` | controls, room key panel, build list, labels | DOM |
| `tools/**`, `test/**`, `dev/**` | build script, tests, dev pages | |

### RNG (`src/shared/rng.js`)
`makeRng(seedString) -> rng` with `rng.next()` in [0,1), `rng.int(a,b)` inclusive, `rng.range(a,b)`,
`rng.chance(p)`, `rng.pick(arr)`, `rng.weighted(items, weights)`, `rng.shuffle(arr)` (in place,
returns arr), `rng.fork(label) -> rng` (independent stream derived from seed + label, does not
advance the parent). `hashString(s) -> uint32`. Use a well-mixed 32-bit generator (sfc32 or similar
seeded through a string hash).

### Pipeline (`src/pipeline.js`)
`buildDungeon(settings) -> { dungeon, key, parts, buildList }` runs
`generateLayout -> planContents -> dress -> generateKey -> emitParts/buildList`. Pure.
`planContents(dungeon)` (`src/key/plan.js`) stores `region.plan = { encounter, trap, treasure, feature }`
on each numbered region; the exact shape is documented in `notes/key.md`. `dress` must place props
that agree with it and `generateKey` describes it.

### Paint (`src/paint/`)
The painted look is the heart of the product. Every surface is produced in two stages that mirror
how real terrain is made:
1. **Sculpt** a height field: individually shaped stones with uneven heights and slight tilts,
   rounded worn edges, chips, cracks, pitting, deep mortar gaps, and for floors the scribed 1-inch
   game grid (a 2x2 tile shows four squares). From it derive a normal map, a cavity map and an
   edge/convexity map.
2. **Paint** in layers: dark basecoat; heavier mid-tone overbrush that misses the deep recesses;
   light drybrush that catches only raised edges and texture and is visibly streaky and patchy; a
   dark tinted wash that pools in cracks and recesses; then picked-out details (single stones in a
   different tone, moss, damp stains, rust, soot, frost, glowing lava cracks, sand). Finish is matte
   like painted resin.

Contract:
```js
// pure, typed arrays only (src/paint/sculpt.js, paint.js, recipes.js)
generateSurface(recipeId, { seed, variants, cell }) -> Surface
Surface = { id, cell /* px per variant, square */, cols, rows, variants,
            albedo: Uint8ClampedArray /* RGBA sRGB atlas */, normal: Uint8ClampedArray /* RGBA */,
            orm: Uint8ClampedArray /* R = cavity AO, G = roughness, B = metalness */,
            emissive?: Uint8ClampedArray, height: Float32Array /* 0..1 atlas */, relief /* inches at height 1 */,
            uvRect(variant) -> {u0,v0,u1,v1}, heightAt(variant, u, v) -> inches (bilinear) }
// three.js (src/paint/materials.js)
createMaterialSet(styleId) -> MaterialSet     // cached per style; generation budget about 3 s on a laptop
MaterialSet = { style, slots: { floor, wall, trim, riser, liquidBed, stone, wood, iron, gold, bone, cloth, table, ... },
                dispose() }
slot = { surface: Surface, material: THREE.MeshStandardMaterial }
```
- `src/paint/relief.js` exports `makeReliefGeometry(surface, variant, opts)`: a subdivided 2 x 2
  inch face displaced by the height field with matching UVs, for the builders to reuse.
- Each variant cell is one 2 x 2 inch face. Structural slots (`floor`, `wall`) have at least 8
  variants. Cells are seamless only where the piece needs it (walls tile left to right).
- Materials add, in the shader, a tiling brush-stroke/stipple detail layer so close-ups show brush
  texture, and a low-frequency world-space tint and grime variation so that no two tiles look alike
  even when they share a variant. Instances may also carry `instanceColor`.
- Generic prop slots (`wood`, `iron`, `gold`, `bone`, `cloth`, `stone`) are tileable in both
  directions; props are box-UV mapped at 1 UV unit = 2 inches.

### Scene (`src/scene/`)
```js
createStage(canvas) -> stage
stage = { renderer, scene, camera, controls,
  setContent(group, bounds),        // bounds {minX,maxX,minZ,maxZ,maxY}; fits table and camera limits
  setMood(mood, styleId),           // 'lamp' | 'torch' | 'dark'
  setLights(specs),                 // LightSpec[]: {x,y,z,color,intensity,distance,flicker,kind}
  setView(preset, {animate=true}),  // 'top' | 'iso' | 'mini' ; any user drag switches to free orbit
  setMiniAnchor({x, y, z, dirX, dirZ}),   // where the 'mini' view stands and which way it looks
  setTableMaterial(material),       // optional override for the built-in table surface
  setTurntable(on), requestRender(), onFrame(cb), resize(), dispose() }
```
- Orbit with mouse and touch: full 360 degree rotation, tilt from straight down to near eye level
  (never below the table), zoom limits fitted to the dungeon, pan clamped to the table.
- Moods: `lamp` = warm overhead lamp with soft shadows, readable everywhere; `torch` = dim blue
  ambient, light comes from torches and braziers with flicker; `dark` = nearly black, only glows,
  liquids, crystals and embers show. Per-style tint tables live in `src/scene/moods.js`.
- Real point lights are pooled (about 12) and assigned to the LightSpecs nearest the camera
  target; the rest show only their emissive flame. At most 2 cast shadows.

### Build (`src/build/`)
`buildDungeonGroup({dungeon, parts, materialSet, propLib}) -> { group, bounds, lights: LightSpec[], labels: [{number, x, y, z}], setCutaway(t /* 0..1 */), update(dt, t), dispose() }`
- Floors: one slab per tile with a real displaced top surface taken from the surface height
  field, bevelled edges and a dark base so seams between tiles are visible. Chunky 0.5 inch sides.
- Walls, posts, door frames, arches, gates, stairs, risers, bridges, liquid basins.
- Everything instanced. Variant, 90-degree rotation and tint chosen per tile from a seeded hash.
- Structural shapes are chosen per style through a profile registry in `src/build/profiles/`
  (`block` for dungeon, `rock` for cavern/lava/ice, `brick` for sewer, `slab` for tomb).
- Cutaway lowers walls, posts and door frames to about 0.4 inch above the floor, animated.

### App (`src/app.js`)
```js
createApp({ canvas, labelLayer }) -> app
app = { settings, view: { mood, cutaway, labels, minis, turntable, preset },
  generate(partialSettings), setView(partialView), randomise(),
  dungeon, key, buildList, code,           // current results
  on(event, cb) }                          // 'generated', 'view', 'busy'
```
Dev page `dev/app.html` accepts query parameters for every setting and view option
(`?code=...&mood=torch&view=iso&cutaway=1&labels=1&ui=0&az=45&el=35&dist=40&tx=..&tz=..`) so
screenshots can be scripted.

## 6. Interface design direction

The owner's instruction: the interface must not look like the generic, boring, cheap template
that ships with quickly generated products. It must look fresh and original and match the tabletop
aesthetic without becoming kitsch. This section was written after research into game interface
practice; the principles below are binding and the lead will review against them.

### 6.1 Principles taken from game interface practice
1. **The scene is the product; the interface recedes.** Good game interfaces rarely draw attention
   to themselves. The 3D view is full-bleed at all times. Nothing permanent covers more than a thin
   strip of it. Interface complexity must match how simple the activity is: look, roll, restyle.
2. **Put information in the world where the world supports it** (diegetic and spatial interface).
   Room numbers live in the scene as markers anchored to rooms. A compass tells the viewer which
   way is north because the room key speaks in compass directions. A scale bar ("1 in = 5 ft")
   appears in the top-down map view, as on a printed adventure map.
3. **Hierarchy from size, weight and space, not from boxes.** Prefer white space to dividers and
   borders. Roughly 60/30/10 across ground, secondary and accent colour. Text is near-white on
   dark, never grey on grey. The most important thing on screen is readable at a glance.
4. **Break the genre cliche on purpose.** The fantasy cliche is ornate gold frames, parchment,
   gem buttons, blackletter everywhere and glowing runes. The generated-product cliche is a
   blurred glass sidebar, rounded cards with drop shadows, pill buttons, default sliders, an
   emoji per section, a neon accent on near-black and a purple gradient. Use neither.
5. **Limit choices.** One primary action. Few controls, each with three or four named levels and
   a good default. Every change applies at once; there is no Apply button and no settings page.
6. **Design for the input in hand.** Mouse, touch and keyboard are all first-class: 44 px touch
   targets, visible focus, single-key shortcuts with a legend.
7. **A hide-interface mode**, as in a game photo mode: one key or tap removes everything but the
   scene; any tap or key brings it back.
8. **Motion explains.** Sheets slide from the edge they belong to, the camera flies between
   views instead of cutting, and nothing animates for decoration. Honour reduced-motion.

### 6.2 Concept: "the table edge"
The page is a photograph of a game table. The interface is the few things a dungeon master keeps
at the edge of that table, drawn flat and typographic rather than imitated in fake materials.
The identity comes from four devices that only this subject would have, each of which carries
real information. Do not add other decorative motifs.

1. **Tile pips.** Every generation setting has three or four levels. Each is shown as a row of
   small square tiles that fill in to the chosen level, with the level's name beside it
   ("Size  [][][.][.]  Medium"). Click or tap a tile, or use arrow keys. No sliders and no dropdowns.
2. **Paint swatches.** The six styles are chosen from chips cut from the real generated floor
   texture of each style, with that style's four paint layers (basecoat, overbrush, drybrush,
   wash) shown as a strip of dabs under the name. The chip is the actual texture, not an icon.
3. **The keyed entry.** The room key is typeset like a printed adventure module: number and room
   name in the display face, size in small capitals, read-aloud text in a ruled box, then terse
   notes with bold run-in labels. Selecting an entry flies the camera to that room and lights its
   marker; selecting a marker in the scene opens its entry. List and world stay linked.
4. **The manifest.** The build list is a packing slip: piece names with dotted leaders to
   right-aligned tabular counts in the mono face, grouped by kind, with a total.

### 6.3 Layout
- **Title plate**, top left, directly on the scene with no box: the generated dungeon name in the
  display face, and under it one mono line with style, size and the dungeon code, which copies on
  click. A soft scrim behind the text only where needed for contrast.
- **Tray**, docked bottom centre, one row: the primary action **Roll** (new seed), then tabs
  **Style, Layout, Light, View, Key, Pieces**. A tab opens one sheet at a time above the tray.
  Style, Layout, Light and View are short sheets. Key and Pieces are reading material: on wide
  screens they open as a tall sheet on the right edge; on phones as a bottom sheet about 60% high
  that can be dragged down. The tray is the only permanent chrome besides the title plate.
- **Top right**: compass (rotates with the camera; click returns north-up), previous dungeon,
  hide interface, shortcut legend. Small line glyphs only.
- **In the scene**: room number markers; scale bar in map view.
- Phone width (about 400 px): the tray tabs become glyph-only with labels on the open sheet; the
  title plate shrinks to one line plus code; nothing scrolls sideways.

### 6.4 Visual language
- Single dark theme, set deliberately. Colours are named for the painter's bench, and the ground
  is the warm black of primer, not blue-black tech dark mode:
  `--primer: #100f0d` (page and sheet ground), `--wash: #1b1916` (raised), `--shade: #2b2823`
  (hairlines, empty pips), `--bone: #ece4d2` (text), `--bone-dim: #a59d8c` (secondary text),
  `--map-blue: #7db4d8` (interactive state, focus, selected pips, links; the blue of old module
  maps), `--lamp: #f0a640` (the Roll action and nothing else), `--blood: #c2543f` (errors only).
- Sheets are flat, opaque and square-cornered with a single hairline edge. No blur, no drop
  shadows, no gradients, no radius above 2 px, no cards inside sheets.
- Type: display `Grenze` (600/700) for the dungeon name and room names only; text
  `Alegreya Sans` (400/500/700) with `Alegreya Sans SC` for small-capital labels; data and codes
  `IBM Plex Mono` with tabular numerals. Google Fonts, each with a real fallback stack. A type
  scale of five sizes at most.
- Glyphs: one bespoke inline-SVG family on a 20 px grid, 1.5 px stroke, square caps and joins,
  no fills: die (Roll), lamp, flame and moon (the three moods), three small camera-angle diagrams
  (map, three-quarter, eye level), lowered wall, numbered marker, turntable, compass needle, hide,
  previous. No icon library, no emoji.
- Copy: plain verbs and nouns a player would use: "Roll", "Lower walls", "Room numbers",
  "Turntable", "Hide controls", "Copy code" then "Copied". No exclamation marks, no lore prose in
  controls.
- Content rules: generated text uses generic fantasy and SRD-style names only. No trademarked
  settings or creatures. No brand names anywhere in the page; "Dwarven Forge" must not appear.

### 6.5 Behaviour
- Roll picks a new seed. Changing a Layout setting regenerates with the same seed. Changing
  Style keeps the seed and settings. Light and View never regenerate.
- While generating, a hairline progress bar runs along the top of the tray; the previous dungeon
  stays visible until the new one is ready.
- History: the last ten dungeon codes; "previous" steps back.
- Shortcuts: R roll, 1-6 style, M cycle mood, V cycle view, W lower walls, N room numbers,
  T turntable, K key, P pieces, H hide controls, ? legend, Esc closes the open sheet.
- The dungeon code is mirrored into `location.hash` and read from it on load.

## 7. Graphics upgrade (v2)

The owner reviewed the published baseline: a good base, but the graphics read as an older console
generation and the table setting feels out of place. `GRAPHICS-PLAN.md` is the approved plan; read it.
This section is the engineering contract for it. Sections 0 to 6 still apply.

### 7.1 Owner decisions (binding)
- Keep the hand-painted character. The owner likes how the paint turned out. Modern lighting, material
  response and model fidelity are added on top of it; nothing may wash the paint layers out or turn the
  result photo-real. The reference is a premium hand-painted diorama rendered like a current game.
- Grey miniature figures are removed for now (detailed painted figures are shelved for later). The
  dresser may keep emitting `mini_*` props; nothing draws them and the build list does not count them.
- Desktop first. Phones get a reduced mode that must still work.
- The table is no longer the default setting. Default is "carved": the dungeon is cut into solid rock
  that fades into fog and darkness. "Table" stays as an option.

### 7.2 Quality levels
`stage.setQuality('auto' | 'high' | 'medium' | 'low')`, `stage.quality` (resolved level).
| Level | Intent | Guide budget per frame |
|---|---|---|
| high | Desktop with a real graphics card. Every effect on. | up to 4 million triangles, 350 draw calls |
| medium | Laptop integrated graphics. Half-resolution occlusion, no depth of field, smaller shadow maps. | 2 million triangles, 250 draw calls |
| low | Phones and weak devices. Bloom and grading only, simplest shadows, lowest geometry detail. | 1 million triangles, 200 draw calls |
`auto` starts from device hints, measures frame time over the first second of motion and steps down
when the average exceeds about 22 ms. Geometry and texture detail read the level through
`stage.quality` or an equivalent shared module, never through user-agent sniffing of their own.

### 7.3 Frame-time readout
`stage.getPerf() -> { fps, frameMs, drawCalls, triangles, quality }` (smoothed over about half a
second). Frame rate cannot be measured in this sandbox because rendering is in software, so the page
shows these numbers on request and the owner reports them from real devices.

### 7.4 Setting
View state `setting: 'carved' | 'table'` (default `carved`). `stage.setSetting(setting, styleId)` owns
background, fog, the table's visibility and the light falloff into darkness. The build group owns the
rock itself (ground between and around rooms, rim walls) so it lowers with the walls in cutaway.

### 7.5 Evidence
Before shots are in `shots/before/` (`<style>-iso.png`, `-torch.png`, `-rake-close.png`), all taken
with `dev/app.html?seed=amber-crypt-4821&style=<id>&size=2` (close-up commands: `/tmp/qa-rake.sh` if
present, otherwise choose a floor-and-wall spot). Every phase saves after shots at the same cameras
under `shots/v2/<phase>/` and compares honestly. Software rendering is slow, more so with
post-processing: shoot one at a time with a long timeout (`--wait 600000`), and lower quality only for
iteration, never for the final evidence.

## 8. Interface v2 (supersedes section 6 wherever they conflict)

Owner feedback on the published interface: "It still feels very generated. There's still not a very
user-friendly interface. For the rooms there's just walls of text. There are no icons. There should be
separate cards for each room instead of one long page for the entire dungeon. Try a cleaner direction
with very clean geometric type, minimal design, and a very modern approach."

Section 6's module-booklet concept is retired: the long typeset key, the display blackletter-leaning
face, the square hairline sheets and the text-only tabs. What stays from section 6: the scene is the
product, plain copy, no emoji, no brand names, generic creature names, the shortcuts, hash sync,
phone support, and every behaviour in 6.5.

### 8.1 What the research says (binding principles)
1. One card, one object. A card holds a single thing, here a room, and is a teaser: essentials on
   the face, detail on demand. Do not answer every question on the card face.
2. Icons are visual shortcuts that replace text. Current practice is a custom icon family that
   belongs to the product, not a stock set. Virtual tabletop practice: icons, not text, on the map.
3. Clean sans-serif for interface text; display treatment only for titles. Hierarchy inside a card
   comes from type, colour, contrast and alignment, and identical cards flatten hierarchy, so the
   cards that matter (entrance, climax, vault) must look different at a glance.
4. Space and typography separate content; dividers and stacked shadows are noise. The whole card is
   the click target when it has one main action.
5. Tools built around a 3D view dock their detail panel at the side and keep the view clear; a
   collapsed panel keeps your place. The tools people love for tabletop play are the simple ones.
6. Clarity first: the interface exists to cut reading effort.

### 8.2 Visual language
- Type: `Jost` (a clean geometric face in the Futura tradition) for titles, labels, buttons and
  numerals in badges; `DM Sans` for running text; `DM Mono` for the dungeon code, counts and dice
  values. Google Fonts with fallback stacks. Five sizes: 11, 13, 15, 20, 28. Titles in Jost 500 or
  600 with slight negative tracking; labels in Jost 500 uppercase at 11 with +0.08em tracking.
  (The owner's words were "geometric serifs"; this is read as geometric sans-serif. The families are
  three tokens, so a serif can be swapped in if that reading is wrong.)
- Surfaces: one dark neutral graphite family, no warm tint: `--bg-0 #0b0c0e` (scrims), `--bg-1
  #131518` (panels), `--bg-2 #1b1e22` (cards), `--bg-3 #252930` (hover, raised), `--line #2e333b`,
  `--text #f2f3f5`, `--text-2 #a8adb7`, `--text-3 #6d737e`. Panels are opaque, 12 px radius, one
  soft shadow for elevation; cards 10 px radius, no border at rest, a 1 px accent ring when selected.
  No gradients behind text, no glow, no blur required for legibility.
- Accent follows the dungeon style and is the only brand colour on screen: dungeon `#7aa7ff`,
  cavern `#5fd3a8`, sewer `#a7c957`, lava `#ff7a45`, ice `#6fd6ff`, tomb `#e9b949`. It marks the
  primary action, selection, focus and progress. Content colours, used only on icons and chips:
  encounter `#ff6b6b`, trap `#ffb347`, treasure `#ffd166`, secret `#b794f6`, feature `#5fd3c4`.
  Check contrast: text on chips and on the accent must pass 4.5:1.
- Icons: one bespoke inline-SVG family on a 24 px grid, 1.75 px stroke, round caps and joins,
  optically balanced, with filled variants where a state needs it. Needed: room roles (entrance,
  guard, hall, quarters, storage, shrine, library, crypt, prison, lair, vault, throne, workshop,
  pool, empty), contents (encounter, trap, treasure, secret, feature, wandering), exits (door,
  locked door, arch, gate, secret door, stairs up, stairs down, bridge, way out), controls (roll,
  style, layout, light, view, rooms, pieces, compass, previous, hide, shortcuts, copy, search,
  filter, close, chevrons, more, lamp, torch, dark, map view, three-quarter, eye level, wall
  heights, setting carved, setting table, detail, frame rate). Every icon recognisable at 16 px.
- Motion: 120 to 200 ms ease-out for hovers and disclosure, 240 ms for panel slides; reduced
  motion honoured.

### 8.3 Layout
- Top left: dungeon name (Jost 600, 28) with a style chip, size chip and the code as a quiet
  copyable chip. Top right: compass, previous, hide, shortcuts as icon buttons with tooltips.
- Bottom centre: a compact toolbar of icon-plus-label buttons: **Roll** (accent, primary), Style,
  Layout, Light, View. Each opens a popover anchored above its button. One popover at a time.
  - Style: six large image tiles (the real texture swatch) with name; selected ring in the accent.
  - Layout: labelled segmented controls, one row per setting, each segment a named level; seed
    field with a paste affordance. No pips, no sliders.
  - Light: three mood tiles with icons; Detail as a segmented control; frame rate toggle.
  - View: Setting, Camera and Wall height as segmented controls with icons; toggles as switches.
- Right: the **Rooms panel**, docked, about 380 px wide, collapsible to a slim rail that still shows
  room numbers as a strip; open by default on desktop. Tabs at its top: Rooms, Pieces.
  - Header: the hook as two lines of quiet text, then a stat strip of four icon counters (rooms,
    encounters, traps, treasure) that double as filter toggles, plus a search field that filters
    by room name or contents.
  - Body: a scrolling list of **room cards**. Wandering monsters is its own card at the end with
    a d6 table. Pieces tab: grouped rows with counts, a small icon per group, and totals.
- In the scene: room markers become round badges with the number; the selected one grows and shows
  the role icon. Hovering a marker shows a small tooltip card (name, size, content icons).
- Phone: toolbar stays at the bottom with icons and short labels; the Rooms panel becomes a
  horizontal snap-scrolling strip of compact cards above the toolbar (swipe to move between rooms,
  the camera follows), expandable to a full-height sheet for the selected room.

### 8.4 The room card
Face (always visible, about 96 to 120 px tall):
- Left: number badge, with the role icon beneath or beside it.
- Title row: room name (Jost 600, 15), size in feet as quiet text, and a danger meter of four small
  pips filled to the encounter tier in the encounter colour.
- Chip row: one icon chip per content present: Encounter (creature count and short name, for
  example "6 kobolds"), Trap ("Spikes" or "Hidden"), Treasure (tier as one to four coins or a
  short value), Secret, Feature (the fixture's name). Chips are icon plus two or three words, never
  sentences.
- Exit row: tiny direction chips, each a compass letter, an exit-type icon and the destination
  room number; clicking one selects that room.
- Entrance, climax and vault cards carry a small tag ("Entrance", "Boss", "Vault") and the climax
  card a subtle accent treatment, so the list has hierarchy.
Expanded (the selected card; one at a time; selecting also flies the camera and lights the marker):
- Read aloud: a quote block with a speaker icon, in DM Sans italic, three sentences at most.
- One block per note type, each with its icon and a one-word label, the mechanics pulled out as
  small stat chips (AC, HP, attack bonus and damage, save DC and damage, find DC, coin totals) and
  the remaining prose trimmed to one or two short lines. Lists as lists, never as a paragraph.
- A footer row: "Focus" (fly the camera), "Copy" (the room as plain text).
The card needs structured data. Extend `generateKey` output additively (keep `notes` text for
compatibility): `entry.role`, `entry.tags`, `entry.exits = [{ dir, type, to, locked }]`,
`entry.encounter = { tier, count, creature, ac, hp, attack, behaviour } | null`,
`entry.trap = { kind, visible, findDC, saveDC, saveAbility, damage } | null`,
`entry.treasure = { tier, hidden, coins, items: [] } | null`, `entry.secret`, `entry.feature = { type, text } | null`.

### 8.5 Friendliness
- First visit: three dismissible coach marks (move and turn the view; Roll; open a room), stored
  with try/catch.
- Every icon button has a tooltip with its name and shortcut. Empty, loading ("Painting the tiles"
  with progress), busy and error states are designed. Keyboard: arrow keys move between room
  cards, Enter expands, Esc collapses.
