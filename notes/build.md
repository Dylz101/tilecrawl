# Build engineer notes

Files: `src/pieces.js`, `src/build/{index,geom,materials,liquids,props}.js`, `src/build/profiles/{index,block}.js`,
`src/pipeline.js`, `src/app.js`, `src/main.js`, `dev/app.html`, `test/pieces.test.mjs`, `tools/shot-app.sh`, `shots/app/`.

## Profile interface (`src/build/profiles/`)

A profile is a plain object. Put it in `src/build/profiles/<id>.js` as the default export (or a named
export `<id>` or `profile`) and add the id to `PROFILE_FILES` in `src/build/profiles/list.js`; the
registry imports only listed files, so nothing is probed and no 404s appear
(`STYLE_PROFILE = { dungeon: block, cavern/lava/ice: rock, sewer: brick, tomb: slab }`). Any builder or
param you leave out is inherited from `block`, so a profile can start with just `wall` and `post`.
You can also call `registerProfile(profile)` from `profiles/index.js`.

```js
export default {
  id: 'rock',
  params: { inset, topInset, floorSink, embed, postEps, opening, doorH, archSpring },   // merged over block's
  floorTop(ctx, { variant }),             // relief top, walking surface y = 0, tile centred on origin (2 x 2)
  slab(ctx),                              // body under the top, y from -0.5 to just under the top
  riser(ctx),                             // one 1 inch elevation block, y 0..1, stacked under raised tiles
  wall(ctx, { variant, outer, height }),  // edge wall, see frame below; height 2 (or 3 on stair tiles)
  post(ctx, { w, d, top, variant }),      // footprint w x d centred on origin, table (y -0.5) to world y `top`; block uses the wall atlas
  doorFrame(ctx, { type, sides, locked }),// type 'door' | 'arch' | 'gate' | 'secret'; sides 2, or 1 for the entrance
  doorLeaf(ctx, { variant }),             // in hinge frame: x 0..opening, z centred, bottom on the threshold
  secretSlab(ctx, { sides, variant }),    // wall-faced slab filling the opening
  secretOutline(ctx, { sides }),          // thin frame drawn (slot 'glow') when secrets are revealed
  stairs(ctx, { variant }),               // ascends towards local -z, 4 steps of 0.25 x 0.5, low floor y = 0, upper floor y = 1, down to y -0.5
  basinBed(ctx, { variant }),             // bed top at y = 0 (placed BED_DEPTH = 0.38 below the floor), down to y -0.12
  bridge(ctx, { deck: 'wood'|'stone', variant }),  // deck along local z, walking surface y = 0
}
```

Every builder returns `{ [slot]: BufferGeometry }`. Slots are paint material slots (`floor`, `wall`,
`trim`, `riser`, `liquidBed`, `stone`, `wood`, `iron`, ...) plus `glow`. Geometries must have
`position`, `normal`, `uv` (use `clean()`/`merge()` from `src/build/geom.js`). Atlas slots (`floor`,
`wall`) take UVs inside `surface.uvRect(variant)`; tileable slots take box UVs at 1 UV = 2 in
(`boxUV`, `chamferBox`, `box`). Keep pieces in world-aligned local frames so box UVs continue across
neighbours.

`ctx = { style, params, detail: { floorSeg, wallU, wallV }, surface(slot) }`. `surface(slot)` is the
paint Surface (or null without a material set; return a plain box then). `detail` drops with dungeon
size (S 24/14/14 ... XL 14/8/9) to keep XL under budget; respect it.

Frames: a wall's local x runs along the edge from -1 to 1, the edge line is z = 0, the wall stands in
its own tile towards +z with its inner (room) face at z = WALL_T, floor at y = 0, and must reach
`params.embed` (0.48) below the floor so it closes over basin beds. Keep the back face within
z in [-0.02, 0.05] and the inner face at or inside z = WALL_T: post faces stand 0.03 beyond the edge line
and only 0.004 beyond the inner plane (so a post on back-to-back walls is no wider than the doubled
wall); anything outside pokes through the posts. Post tops sit 0.04 above the nominal wall top.
Door pieces use the same frame with the edge line at z = 0, side a towards +z; between the posts the
clear opening is `params.opening` (0.92). Wall ends are always hidden in a post or butt against a
collinear wall of the same height, so wall ends need no mitring.

Joinery that profiles can rely on (computed in `src/pieces.js`, tested): one base piece per non-void
tile, risers stack to the table, walls once per WALL side, doors once per door edge, posts at every
vertex that is not a clean straight joint, post footprint = bbox of touching wall quadrants + 0.04.

Cutaway sinking is done in the shader (per-instance `aSink`), so profiles need not do anything for it.

## Lighting (this round, now owned by build)

- `src/scene/moods.js`: lamp is a warm-white desk lamp at elevation 68 with a cool fill (hemi ground
  and an opposite rim); style tints apply at 25% in lamp. Every mood carries `lmFlame` / `lmGlow`,
  the scales of the baked light map (lamp 0 / 0.12, torch 1 / 1, dark 0.1 / 1.25).
- `src/scene/lightmap.js`: shared uniforms for a top-down irradiance map (half-inch texels, two
  layers: flame and glow), patched into the paint shader, prop materials, primer/base, liquids and
  the table. `src/build/lightmap.js` bakes it from all LightSpecs with occlusion by walls, doors and
  secret doors (DDA over tile edges); arches and gates let light through. The map is sampled 0.4"
  out along the surface normal so a wall's back face reads the unlit side.
- Key shadow: 4096 map on desktop (2048 on touch), bias -0.0006, normalBias 0.045.

## Paint requests
- Lava (and to a lesser degree ice) wall atlases have glowing cracks over the whole face; with
  block-profile walls on every edge the dungeon becomes a wall of glowing lines. Fewer cracks on walls,
  more near the floor, would read better.

## App glue requests (src/app.js, UI engineer)

- Wall heights: `applyViewToBuild` and `generate` call `build.setCutaway(view.cutaway ? 1 : 0)`.
  Please pass the number through when the view holds one:
  `build.setCutaway(typeof view.cutaway === 'number' ? view.cutaway : (view.cutaway ? 1 : 0))`
  (0 full walls, 0.5 half height about 1 inch, 1 low cut). `dev/app.html?cutaway=0.5` already does this.
- Nothing else is needed: the build installs the baked light map itself and the stage applies the
  per-mood scale.

## Notes for the UI engineer
- `createApp({ canvas, labelLayer })`; view state also has `revealSecrets`. Labels are `div.tc-label`
  (data-number, data-region) positioned every frame in `labelLayer`; style them in CSS.
- `app.on('generated'|'view'|'busy', cb)` returns an unsubscribe function. `app.syncHash = true`
  mirrors the code into `location.hash` (main.js does this). `app.stats()` gives renderer numbers.
