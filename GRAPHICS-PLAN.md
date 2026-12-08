# Tilecrawl graphics upgrade plan (draft for review)

Baseline: the published build of 11 November. Nothing in this plan has been started.

## 1. Why the current build reads as an older generation

Checked against the code, not guessed:

| Cause | What the build does today | What it looks like |
|---|---|---|
| No ambient occlusion or bounce light | One lamp, a fill, up to 12 point lights | Objects do not sit in the scene; corners and creases are as bright as open floor |
| No environment reflections | No environment map at all | Iron, gold, water, ice and crystal look like flat paint |
| No post-processing | Straight render to screen | No glow on flames or lava, no depth of field, plain colour response, stair-stepped thin edges |
| Low texture resolution | 224 pixels per 2-inch tile, 128 on props | Blurry up close; detail lives only in a soft normal map |
| Faceted low-polygon models | Props and miniatures are a few hundred to 2,500 flat-shaded triangles | Visible facets, hard silhouettes |
| Walls are displaced flat panels | One panel per tile edge, textures projected on | Visible joints, smeared textures at overlaps, flat faces in close-up |
| Flat liquids | Animated flat planes, no reflection or refraction | Water and sludge read as tinted glass |
| Torchlight is a 2D map | One top-down light texture that ignores height | Wall tops are lit like floors; no shafts, no falloff up the wall |
| No atmosphere | No depth haze, dust, embers or snow | The air is empty; distance has no depth |
| The table | A wood plane fading to black | Reads as a placeholder under the terrain |

## 2. Target

A current-generation stylised look: the lighting, material response and model fidelity of a modern
isometric role-playing game, in the browser, still generated entirely in code. The first decision in
section 7 settles how much of the painted-miniature character stays.

## 3. Workstreams

### A. Lighting and image pipeline (largest gain, lowest risk)
- High dynamic range rendering through a post-processing chain: ground-truth ambient occlusion, bloom
  on flames, lava, crystals and glows, depth of field with an optional tilt-shift, filmic colour
  grading with a look per style, edge anti-aliasing, light vignette and grain.
- Image-based lighting: a small generated environment per style, so metal, wet stone, ice and water
  pick up reflections and soft sky-like fill.
- Shadows: fitted, stabilised shadow maps with soft penumbrae that widen with distance, plus contact
  darkening from the occlusion pass.
- Torchlight in three dimensions: more real lights chosen by distance (24 to 32), a baked light volume
  with wall occlusion and height falloff in place of the flat map, visible light cones in dusty air.
- Quality levels (High, Medium, Low) picked automatically from the device with a manual switch.

### B. Materials and textures
- Move the sculpt-and-paint generator onto the graphics card or into background workers: four times
  the resolution (512 to 1,024 pixels per tile) without a longer wait, shown low-resolution first and
  sharpened in place.
- Full physically based sets: colour, normal, height, roughness and occlusion, with parallax depth on
  floors and walls so mortar gaps and cracks have real depth.
- Triplanar projection on rock and props, which ends the stretched and smeared textures at joints.
- Material-specific shading: light transmission and refraction for ice and crystal, a wet clear coat
  for sewer and cave damp, glowing lava with heat shimmer, properly reflective metal.
- Clears the known defects on the way: ice seam speckle, joint smears, lava glow coverage.

### C. Geometry and modelling (largest job)
- Masonry as real three-dimensional stonework: each stone a rounded, bevelled solid with true gaps and
  silhouettes, replacing displaced flat panels.
- Cave rock from one continuous field meshed across the whole dungeon, so walls are a single seamless
  surface with overhangs instead of one panel per tile.
- Props rebuilt at three to five times the triangle density with smooth shading, bevels and lower
  detail versions for distance. Hero pieces (thrones, statues, sarcophagi, doors, gates) sculpted.
- Miniatures: see decision 2.
- Level-of-detail switching and culling to hold the frame budget.

### D. Atmosphere, effects and liquids
- Depth haze and drifting dust everywhere; embers and heat shimmer for lava; falling snow and mist for
  ice; drips and ripples for cavern and sewer; sand wisps for the tomb.
- Flames as animated shader effects tied to their light flicker.
- Liquids with reflection, refraction, depth colour, edge foam and caustics on the bed; lava with flow
  and moving crust.

### E. Setting: replace the table with carved rock in darkness
- New default setting, "Carved": the dungeon is cut into solid ground. The space between rooms is rock
  up to wall-top height with rough broken tops; the outer mass falls away into fog and darkness. No
  table.
- A different rock per style:

| Style | Surrounding rock |
|---|---|
| Dungeon | Dark bedrock with rubble and old foundation stones |
| Cavern | Natural cave rock with a fringe of stalagmites |
| Sewer | Earth and brick strata with pipes and roots |
| Lava | Black basalt with glowing fissures lit from below |
| Ice | Glacier ice and packed snow |
| Tomb | Sandstone bedrock with drifted sand |

- At the edge of the light, tall cave walls loom out of the dark and are visible from low camera
  angles. There is no ceiling, because the camera must see in.
- The lowered-wall views still work: the surrounding rock drops with the walls.
- "Table" stays available as a second setting in the View sheet. The build list is unaffected.

## 4. Order of work and checkpoints

| Phase | Content | Checkpoint |
|---|---|---|
| 1 | Workstream A and workstream E | Before-and-after shots of all six styles at the same camera, then publish |
| 2 | Workstream B | Close-up comparison per style, then publish |
| 3 | Workstream C | Masonry first on the classic dungeon, review, then other styles and props |
| 4 | Workstream D | Motion review on the published page |
| 5 | Quality levels, full test pass, final publish | Report with measured numbers |

Phase 1 changes the look the most for the least work, so it is the natural point to judge direction.

## 5. Budgets and risks
- Frame rate cannot be measured in this sandbox, which renders in software. Phase 1 adds an on-page
  frame-time readout so real numbers come from your own devices. Targets: 60 frames per second on a
  mid-range laptop at High, 30 on a recent phone at Low.
- Post-processing is the main cost on phones; the quality levels exist to manage it.
- First-load time is dominated by texture painting today; workstream B is where it improves.
- The page stays a single file within the hosting limits and stays on the current version of the 3D
  library, the last one with the loading method the hosting frame documents. Every effect listed here
  is available in that version.
- Risk to identity: heavy realism can erase the painted character. Decision 1 controls this.

## 6. Size of the job
The baseline took about fourteen agent runs. Estimated runs for this plan, same orchestration
(Opus for look-critical work, Sonnet for tooling and checks):

| Phase | Agent runs |
|---|---|
| 1 | 2 to 3 |
| 2 | 2 to 3 |
| 3 | 4 to 5 |
| 4 | 2 |
| 5 | 1 |

In total about the size of the original build. Phase 1 alone is roughly a fifth of it.

## 7. Decisions needed before starting
1. Art direction. Keep the hand-painted miniature character and give it modern lighting and fidelity
   (a premium painted diorama), or move to a realistic dungeon that reads as a real place, with no
   visible tile seams or scribed grid?
2. Miniatures. Keep the grey game pieces, replace them with detailed painted figures, or remove them?
3. Devices. Desktop first with a reduced phone mode, or phone and desktop treated equally?
4. Scope. Run phase 1 and then decide, or commit to all five phases?
