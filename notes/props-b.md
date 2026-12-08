# props-b notes (v2, graphics upgrade)

Files: `src/props/geom/b/{index,util-b,rock,organic,worked,minis}.js`, `dev/props-b.html`, `shots/props-b/v2/*`.
v1 `natural.js` and `fixtures.js` are gone (replaced by `rock.js`, `organic.js`, `worked.js`). `minis.js`
is untouched and its output is byte-identical (the shelved miniatures still use the v1 helpers).

## API
- `BUILDERS[type](variant, opts?)` with `opts.detail = 'high' | 'medium' | 'low'` (default high; calling
  with only the variant gives high, so `lib.js` works unchanged). `VARIANTS` as before, with more natural
  variants: stalagmite 5, boulder 5 (were 4); everything else keeps its count.
- Same detail level = same random draws for silhouette elements; lower levels only change segment
  counts, grid cells and the number of grit / button-mushroom pieces (those use forked streams).

## Modelling kit (util-b.js, additive)
- `makeKit2(type, variant, H, detail)`: v1 kit plus `kit.n / kit.pick` per detail, `kit.occ(sdf)` occluders
  and `build({ ao })`, which bakes field ambient occlusion into the vertex colour (still clamped 0.55..1.15).
- `rhull(points, r, seg)`: Minkowski rounded convex hull with exact normals (flat faces shade flat, every
  edge rolls a highlight). `seg` 2/1 = rounded bevel, 0.5 = single chamfer, 0 = sharp. `rbox`, `rprism`.
- `clathe` (crease-split lathe), `tube`, `revolve` (lathe with angular modulation, used for gills).
- `meshSDF`: narrow-band surface nets on props-a's sd shapes (5-10x faster than a full grid), floor clip
  without a cap. `uni/cap/ell/sph/sub/isect/xfs`: sd primitives in props-a's `{ d, box }` format with
  bounding-sphere culling (props-a's `sdUnion` culls with `Math.hypot` box distances, which dominated).
- `kit.add(..., { uv: 'cyl' })`: cylindrical UVs about the part's local Y (turned and upright forms);
  near-horizontal faces stay box-mapped. Everything else is box-mapped at 1 UV = 2 in as before.

## Slot deviations (all slots exist in createPropMaterials)
- crystal: rough matrix base uses `stone`.
- mushrooms: stems and some button caps use `bone` (pale flesh); caps stay `cloth`, gills and spots `glow`.
- campfire: logs use `wood` (v1 baked them dark into `stone`).

## Requests for others (nothing blocking)
- materials / paint: the `cloth` weave reads as knitting on mushroom caps; a smooth "fungus" or felt
  recipe (or no weave on the props cloth slot) would suit them much better.
- render: organic SDF meshes are box-mapped per triangle; triplanar sampling on prop stone/bone would
  remove the projection seams that still show on stalagmites, boulders and bones in close-up.
- build / quality levels: building all 46 props-b variants costs about 4.5 s at high, 1.0 s at medium and
  0.4 s at low in Node (a cavern dungeon uses a subset). If load time matters on phones, request
  `{ detail: 'medium' }` there; `lib.js` would need a detail argument in its cache key.

## Tools
- `node shots/props-b/v2/stats.mjs [types|all] [details]`: triangles, build time, bounds vs catalogue,
  colour range and slots per type / variant / detail.
- `shots/props-b/v2/closes.sh <prefix> type...`: paint-material close-ups with the raking key.
- Dev page: `dev/props-b.html?detail=high|medium|low&paint=1&close=<type>&kel=&kaz=` (key elevation and
  azimuth, default 20 deg / -50 deg, a low raking light). Miniatures are left out unless `types=` names them.
