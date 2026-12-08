# paint: notes for builders, props, setting and scene

## v2 (graphics upgrade, phase 2): what changed for callers
- **Progressive resolution.** Every surface is made twice: a quick pass (128 px atlas cells, 64 px
  elsewhere) and the full pass for the quality level read from `getQuality()` at the moment the
  material set is created (high: floor/wall 512, trim 384, minor 256, props 256, carved 384,
  ground 384; medium: 320 / 256 / 192 / 192 / 256 / 256; low: 224 / 224 / 160 / 128 / 160 / 256).
  The quick pass arrives first and the full pass is swapped into the *same* `Surface` object and the
  *same* texture objects in the background (one surface per 24 ms tick). A later quality change
  affects sets created after it, not existing ones.
- **Workers.** `src/paint/pool.js`: up to 4 workers (hardwareConcurrency - 1) from blob URLs. The
  published bundle inlines the worker (tools/build.mjs defines `__TC_PAINT_WORKER__`); dev pages
  load `src/paint/worker.js` as a module worker through a one-line blob. No workers, or any worker
  failure: every job runs on the main thread, same bytes. The pool starts and warms its JIT when
  `src/paint/materials.js` is imported (the app does that at startup).
- **Atlas layout is resolution independent**: gutter = cell / 16, so `uvRect` is identical at every
  size and geometry built on the quick surface stays valid. The sculpt layout (stones, joints,
  picked colours, knocks) is the same at both resolutions; only fine detail (grit, chisel marks,
  hairline cracks, fine pits, bristle marks) fades in with pixel density.
- **Surface additions** (fields added, none changed): `normal` alpha = height (8 bit, parallax),
  `orm` alpha = wet film (clear-coat sheen), `channels`, `resolution: 'quick' | 'full'`.
  `heightAt` keeps working (the surface object is updated in place on upgrade; geometry built
  earlier keeps the quick heights, which share the layout).
- **MaterialSet additions**: `set.sharp` (Promise: all created surface slots at full resolution),
  `set.status()`, `set.quality`. `warm(names)` now resolves after the quick pass of those slots
  (made in parallel in the pool) and also prefetches the style's ground and prop surfaces.
- **New exports** (`src/paint/materials.js`): `getProgressiveSurface(recipe, { seed })`,
  `prefetchSurface`, `whenSharp()`, `paintPoolStats()`, `textureMemory()`, `pomParams(surface)`,
  `addPaintPatch(material, key, fn)`, `crystalMaterial(tint)`, `STYLE_FX`, `RESOLUTION`,
  `PAINT_DEBUG` (dev). `applyPaintShader(material, params)` keeps its old parameters and gains
  feature flags: `pom`, `triplanar`, `blend`, `wet`, `ice`, `metal`, `sheen`.
- `globalThis.__tcPaint = { times, pool(), whenSharp(), memory() }` for checks and evidence.

## Shader layer (src/paint/shader.js)
- Chunks are inlined once and followed by markers: `// <tc:map-end>`, `// <tc:rough-end>`,
  `// <tc:metal-end>`, `// <tc:normal-end>`, `// <tc:emissive-end>`, `// <tc:ao-end>`,
  `// <tc:lights-end>`. Further patches should anchor on those (or use `addPaintPatch`), not on
  `#include <map_fragment>` etc., which no longer appear.
- Parallax occlusion (`TC_POM`, high and medium, WebGL2): height from the normal map's alpha,
  clamped to the atlas cell, 28 / 14 steps, soft self-shadow from directional lights at high
  (`TC_POM_SHADOW`). Correct with instancing (tangent frame from derivatives). Structural floor,
  wall, riser, liquid bed, trim and stone of the masonry styles use it.
- Triplanar (`TC_TRI`): world space from the rest position (before any cutaway sink, so textures
  never slide), whiteout normal blend, one dominant projection at low quality. Used by the cave
  styles' `trim` (rock posts, boulders, lumps), the carved ground, rubble and rim, and the props'
  stone, bone, iron, gold, fungus, charred, ash.
- Wet coat (`TC_WET`, not at low): environment reflection weighted by the wet film in ORM alpha;
  darkens the paint under it. Sewer and cavern structure, sewer and cavern ground, fungus.
- Ice (`TC_ICE`): ice is where ORM roughness < ~0.4; parallaxed look into the ice coloured by path
  length, fresnel-boosted environment. Crystal props: `crystalMaterial` (fresnel, colour that
  deepens with thickness, faint internal glints).
- Metal (`TC_METAL`) boosts environment reflection on edges where metalness > 0.15; painted
  metalness stays 0.2 to 0.5, so iron and gold read as painted metal under any light.
- Sheen (`TC_SHEEN`): fabric and fungus rim brightening.

## Props (src/props/materials.js)
- Paint slots are progressive surfaces with vertex colours: `stone` and `carved` (style's jointless
  carved stone with fine chisel strokes, triplanar), `wood` (UV-mapped, board joints aligned with the
  planks), `grainwood` (grain only, triplanar), `iron`, `gold`, `bone` (triplanar), `cloth` (felt with
  sheen, no knit), and new slots **`fungus`**, **`charred`**, **`ash`**.
- Requests to props-b: emit slot `fungus` for mushroom caps and stems (now `cloth`/`bone`), and
  `charred` / `ash` for campfire logs and the ash bed; props-a: `carved` for statues, sarcophagi,
  altars and obelisks if you want to keep `stone` for masonry (today both resolve to carved stone),
  `grainwood` for turned wood. `build/props.js` looks materials up by slot name, so no builder change
  is needed.

## Ground and rim (src/build/setting/material.js)
- Same API. Both ground surfaces and the cliff are progressive and sampled triplanar in world space
  (1 / span inches); the broken-ground blend is part of the paint shader (`blend` param).
- Lava fissures, solid-rock lighting and the cutaway darkening anchor on the paint markers.

## For the render engineer (src/scene)
- Full-resolution swaps happen in the background; the app's loop keeps drawing (build.update returns
  true), so they appear on the next frame. A paused stage (dev pages) needs a `renderNow()` after
  `__tcPaint.whenSharp()`.

## makeReliefGeometry(surface, variant, { size = 2, segments = 24, rim = true, skirt = 0.1, normals = 'surface' })
- Horizontal face centred on the origin. Base plane at y = 0, displaced up by heightAt (0..relief inches).
  u runs along +x and v along -z. `geometry.rotateX(Math.PI / 2)` stands it up as a +z-facing wall
  face with v pointing up, which is how wall cells are painted (slime and soot sit low/high).
- The displacement is low-passed (about 0.3 segment), so mortar gaps live in the normal map (and now
  the parallax) and the mesh carries stone heights, tilts and the tile rim.
