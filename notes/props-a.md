# props-a notes

Files: `src/props/geom/util.js`, `src/props/geom/a/{index,furniture,stone,fixtures}.js`, `src/props/lib.js`,
`src/props/materials.js`, `dev/props-a.html`, `shots/props-a/*` (incl. `stats.mjs`).

## v2 summary (second engagement)
- `getPropParts(type, variant, { detail: 'high' | 'medium' | 'low' })` (default high; two-argument call
  unchanged); `PROP_DETAILS`. Builders get `(variant, detail)` and run inside `withDetail`, so util
  helpers pick the level up. props-b builders receive the same second argument.
- Hard-surface helpers now follow the detail level: `chamferBox` is a rounded box with weighted
  normals at high (`roundedBox`), a smooth-shaded 44-tri chamfer at medium, a box/chamfer at low;
  `plank` adds length subdivisions, sag and knocked edges at high; `stoneBlock` adds tooled faces;
  `strap` is a hammered forged band at high; cylinders/lathes/rings scale segments (`segs`) and are
  never faceted around the axis; `smoothNormals` is area-weighted. New: `roundedBox`, `chamferBoxFlat`,
  `tube` (Catmull-Rom tube, optional taper), `getDetail/withDetail/lod/segs`, `DETAIL_LEVELS`.
- Sculpted (SDF) pieces live in `src/props/geom/a/sculpt.js`: heads, fists, flat hands, skulls,
  robed and armoured figures, rocks, candle wax, drapeShape, and the parametric `drapeSheet`.
- Triangle tables: `node shots/props-a/stats.mjs` (all levels, footprint check); last run saved in
  `shots/props-a/v2/tris.txt`.
- Known: statue/sarcophagus/bed low is only ~0.6-0.8x of medium, because thin limbs, capes and sheets
  cap the low grid size to keep the same silhouette.

## v2: signed-distance modelling (in `src/props/geom/util.js`, ready to use)
- Shapes are `{ d(x,y,z), box }`: `sdSphere(c,r)`, `sdEllipsoid(c,[rx,ry,rz])`, `sdCapsule(a,b,ra,rb)`
  (round cone), `sdBox(c,[hx,hy,hz],round)`, `sdCone(base,h,r0,r1,round)`, `sdTorus(c,R,r)`,
  `sdPlane(p,n)`.
- Combine: `sdUnion(k, ...shapes)` (smooth fillet k), `sdSubtract(a,b,k)`, `sdIntersect(a,b,k)`,
  `sdXf(shape,{x,y,z,rx,ry,rz})`, `sdDisplace(shape,f,pad)`, `sdRound(shape,r)`, `smin(a,b,k)`.
- Mesh: `sdfMesh(shape, { cell, clipY, project })` -> non-indexed geometry, smooth gradient normals,
  box UVs at 1 UV = 2 in. `clipY: 0` caps the form flat on the floor. Triangles scale with 1/cell^2:
  use `lod(high, medium, low)` for cell, e.g. `lod(0.012, 0.026, 0.045)`.
- Detail level: `lod(h, m, l)` returns the value for the current level, `getDetail()`, and
  `withDetail(level, fn)` (lib.js wraps each builder call in it).

## Shared helpers: `src/props/geom/util.js` (stable API)
- Every primitive returns a non-indexed BufferGeometry (position, normal, uv), centred on the
  origin (lathe/flame start at y = 0), UVs box-mapped in its local frame at 1 UV = 2 in. Build a
  part in its own frame (long axis = local X for planks/straps), then move it with `xf(g, {x,y,z,rx,ry,rz})`
  or re-map axes with `axes(g, 'x z -y')`. Avoid non-uniform scaling after creation.
- Collect with `const P = makeParts(); P.add(slot, geom, { tint, ao, edge })`, return `P.finish()`.
  `finish` merges per slot and bakes `color` (floor AO, up-face light, bevel highlight, tint, ao,
  clamped 0.55..1.15). Slot `flame` gets a hot-base/orange-tip ramp whose green channel the flame
  shader reads as height; `glow`/`crystal` are flat white unless `{ shade: true }`.
- Randomness: `propRng(type, variant, 'label')` (makeRng). `hash3`/`noise3` for position-keyed jitter.
- Primitives: box, chamferBox, stoneBlock, cylinder, lathe, rod, ring, rivet, plank, strap, hoop,
  arcStrap, chain, lump, extrude, clothPanel (+ clothFoldZ), flame.
- Plumbing: clean, boxUV, xf, axes, squash, merge, displace, floorClamp, smoothNormals, mirrorGeom,
  bakeShading, bakeFlame, fitPlankUV, triCount, partsBounds; `P.ground()`, `P.transform()`, `P.addParts()`.
- props-b chose to write its own `geom/b/util-b.js` instead; both follow the same output contract.

## Deviations worth knowing
- Planks and barrel staves (`plank(..., rng)`) stretch UVs 1.6x along the grain and centre each board
  on one course of the painted wood texture, so a 0.1 in plank does not cross the texture's board
  joints. Across the grain the scale stays 1 UV = 2 in.
- Some props use slots not listed for them in the catalogue (all exist in createPropMaterials):
  bed/bookshelf/table/altar/sarcophagus/candles/cage use `bone` (linen, skulls, wax), table uses
  iron/cloth/gold clutter, torch uses wood/cloth, banner uses gold, treasure uses crystal/cloth,
  altar uses bone/cloth, well uses iron for the water disc, lever uses wood.
- `createPropMaterials` imports `src/paint/index.js` and `src/paint/materials.js` statically (to build
  the carved-stone material). It only calls into them when a materialSet is passed.

## Requests for paint (nothing blocking; worked around in src/props/materials.js)
- `stone` is coursed masonry; on statues and slabs it drew mortar lines. props/materials.js registers
  a props-only jointless recipe `<style>.propCarved` (copy of the style stone paint, layout none,
  basecoat lifted to the mid tone) in RECIPES and builds the prop stone material from it. A proper
  `carved` recipe in paint would be cleaner; I modify no existing entry.
- `cloth` weave is about 6 threads per inch; props sample it 3x finer via cloned textures (repeat 3).
- Generic wood is coursed boards with end joints every 0.8-1.7 in; a grain-only wood (no joints)
  would suit props better.
- Paint metals are metalness 0.9 and the stage has no environment map, so gold/iron go dark except
  at highlights. Placeholder metals here use metalness 0.35-0.45.

## For build / scene
- Call `tickPropMaterials(seconds)` once per frame to animate the flame flicker (shared uniform).
  Without it flames are static but still correct.
- Flame and glow meshes should not cast shadows (dev page sets castShadow false for them).
