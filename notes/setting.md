# Setting engineer notes (carved rock, SPEC 7.4)

Files: `src/build/setting/{index,field,ground,decor,material,styles}.js` (new), the setting hooks in
`src/build/index.js`, light spill in `src/build/lightmap.js`, `src/build/props.js` (miniatures no longer
drawn), `src/pieces.js` (no Miniatures group, `isMini`), `src/app.js` (`view.setting`), `dev/app.html`
(`setting=`, and it pauses the stage instead of stubbing `renderer.render` once `stage.setPaused`
exists), `ground` recipes appended to `src/paint/recipes.js`, `test/pieces.test.mjs`, `shots/v2/p1-setting/`.

## How the rock is built
- Two nested height lattices offset 1/8 in from the tile lattice: 1/4 in over the grid plus 10 in,
  1 in over the apron out to the rim; coarse vertices coincide with every fourth fine one and the fine
  border is interpolated linearly, so there are no cracks between them.
- A fine cell is rock when it touches a void tile, so the rock's edge lies 1/8 in inside every wall that
  borders it, and a vertical skirt runs from there down to y = -0.62, hidden in the wall body. No gap
  can open between rock and the back of a wall, at level changes, stairs or posts.
- The height on that boundary row is measured from the real wall geometry: for each wall batch the
  builder keeps the geometries (`wallGeoms`) and `sectionTops()` intersects them with the plane 1/8 in
  inside the edge, giving the wall's top at 8 points along it. The rock sits `off` (0.10, caves 0.14)
  below that, so every profile's cap stays proud (block caps, tomb cornices, sewer copings, the
  uneven cave crests) and a raised room's walls get a raised rock shoulder.
- Away from walls: blend into a far field diffused over the tile grid from the room levels, then
  relief: broken bedrock plates (jittered cells, each lifted and tilted, cracked apart), fbm, ridged
  fissures, outcrops, broad swells on the apron. Within 0.75 in of a wall relief may only dig down.
- Entrance: a trench of bare ground at the entrance floor level (0.07 below it, under the floor tile)
  that runs 2 in flat and then ramps up to the rock top over about 7 in, widening outward.
- Per-vertex paint tint over the `ground` texture: per-plate value and warmth, slow drift, and per style
  what lies high or low (glacier ice on the raised plates and snow in the hollows, sand in the hollows
  between sandstone, damp and earth in the sewer).
- Decor (merged per material slot): rubble everywhere, plus dungeon foundation-stone courses (trim);
  cavern stalagmite clusters and glowing toadstools against the walls; sewer brick chunks (riser),
  collared pipes (iron) and roots (wood); lava basalt column clusters and molten seams laid along the
  fissure lines (glow); ice shards; tomb fallen blocks and column drums.
- Rim: a one-sided sheet of rough rock (sweep of a cliff section along a rounded rectangle
  `rimGap` = 13 + 0.24 x max(w, h) inches outside the grid) plus standing pieces in front of it by style
  (cones/spires, basalt prisms, ice shards); the tomb's is a terraced mesa. The rim material discards
  the half of the ring on the camera's side when the camera is outside or near the ring (dithered), so
  it never blocks a view and stays as a backdrop on the far side. No ceiling.
- Cutaway: every vertex carries `aSink` = height - target, the target being 0.29 in above the level the
  rock was derived from plus 1/8 of its relief, so at `cutaway=1` the rock is a nearly flat plane just
  under the cut walls; the ground material also darkens 32 % with the cut (`tcCut`), so the rooms read as
  a relief map on a quiet dark ground. Rim and decor sink fully under it.
- Light: the ground material ignores point and spot lights below its surface (`patchSolidRock`): with
  only two shadowed lights, torches behind a wall otherwise lit the rock top. The baked light map is
  baked a second time with `spill: 0.3` for the carved setting: rock texels within 1.75 in of a lit room
  take 30 % of the room's light, so torchlight spills over the wall tops onto the rock beside it and
  nowhere else. Walls still occlude everything further.

## Interfaces
- `buildDungeonGroup({ ..., setting })`: `'carved'` builds the rock; `'table'` (default for callers that
  pass nothing) builds exactly what was built before. `build.setSetting(s)` shows/hides the rock (built
  on first request) and swaps the light map bake. `build.setting`, `build.settingBounds` =
  `{ minX, maxX, minZ, maxZ, rimGap }` (apron extent and grid-to-rim distance, inches; null for the
  table) and `build.stats.setting` = `{ tris, draws, ms, visible }`.
- `app.view.setting` (`'carved'` default | `'table'`); `app.setView({ setting })` switches without a
  rebuild and calls `stage.setSetting?.(setting, style)`; `generate` calls it before `setContent`.
- `bakeLightmap(d, lights, { spill })` (optional third argument).
- `RECIPES['<style>.ground']`: one tileable 256 px cell per style. Not in `STRUCT_SLOTS`, so
  `createMaterialSet` and every existing recipe are unchanged. `src/build/setting/material.js` builds and
  caches the material with the exported `applyPaintShader` (texture spread 4 in per cell, 5 to 6.5 in for
  cavern, tomb and ice).

## Requests for the render engineer (src/scene)
- The rim walls stand `build.settingBounds.rimGap` inches outside the grid (17 to 20 by size). With the
  lamp falloff (width 11, floor 0.03) and fog at 0.4 x background they render black: from low cameras
  the dungeon / cave styles show no silhouette at all (ice, tomb and lava read because their rim
  material is lighter or glows). A little light on the rim's inner face (falloff floor or width reaching
  `rimGap`), or a fog colour a touch above the background so the crest line separates from the black,
  would make them read. I have not compensated in the rock materials.
- Lamp mood on the carved setting: the falloff rectangle hugs the grid, so the rock just outside the
  rooms is already dimmer than the rooms (good), but under `torch` the rock between rooms is nearly
  black except for the light-map spill. That is intended; mention it if you want more ambient there.
- `stage.setContent` bounds are still the dungeon's own (camera framing unchanged). Use
  `build.settingBounds` if fog or shadow fitting should know the apron.

## Requests for the UI engineer (src/ui, index.src.html)
- The View sheet still has a "Miniatures" toggle; it does nothing now (SPEC 7.1). Please remove it.
  `test/ui.test.cjs` does not toggle miniatures and passes unchanged.
- Add the setting choice to the View sheet: "Setting: Carved / Table" -> `app.setView({ setting })`.

## Ground fix round (lead review: "crazy paving")
- Three painted surfaces per style, all single tileable cells appended to `recipes.js`:
  `<style>.groundA` (bare: broad sweeps, fine texture, a few thin fractures; spread over 7 to 10 in),
  `<style>.ground` (broken: small shattered pieces with fine joints, narrow bevels and no heavy wash;
  3 to 3.6 in; sand ripples for the tomb, ice for ice), `<style>.cliff` (rim: strata and joints at wall scale).
- `material.js getGroundMaterial` blends the two ground surfaces in one material per fragment by the vertex
  attribute `aMix` (field.js `mixAt`: world-space shatter clusters or, for the sewer, rubble bands; long
  fracture lines; hollows; slope; nearness to walls). B is sampled rotated 37 degrees at its own scale, and
  the transition breaks along B's pieces. Normal, AO, roughness and lava glow are blended too.
- Relief is led by large forms: hollows/humps about a foot across, terraced ledges where strata end
  (`ledge`, `ledgeSteps`), worked faces stepping down toward the walls (`quarry`), shattered clusters of
  small tilted pieces, and a few long branching fractures that bite down. Rubble gathers in the
  shattered ground. The vertex tint adds two scales of macro drift (tens of inches).
- The rim uses `getCliffMaterial` and gets vertical buttress and fissure forms in the sweep.
- Before images are kept in `shots/v2/p1-setting/before-ground-fix/`.
