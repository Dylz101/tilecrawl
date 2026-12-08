# Tilecrawl: final report

Published page: https://claude.ai/artifact/5VX7L1eJQeo1ugk29yJsPu (private to its owner).
All numbers were measured in this sandbox: Node 22 and headless Chromium with software rendering.
Run everything again with `node test/run-all.mjs` (needs `npm run serve` in another shell).

## Definition of done

| Check | Result | Evidence |
|---|---|---|
| 1,000 seeds per style generate with no errors, unreachable rooms or doors into walls | Pass. 1,296 dungeons per style, 7,776 in total, 0 failures. The checker also rejects all 162 deliberately broken dungeons. | `test/gen.test.mjs` |
| Same seed gives an identical dungeon | Pass in Node: 1,200 of 1,200 identical. Not re-tested in the browser. | `test/gen.test.mjs` |
| A large dungeon stays smooth to rotate | Not measured. Software rendering gives no meaningful frame rate. Static cost at the largest size is 82 to 120 draw calls and 0.62 to 0.93 million triangles per frame including shadows, inside the budget set for the build. | `shots/qa`, `notes/build.md` |
| Works at phone width | Pass on emulation at 400 px: labelled tabs, 44 px touch targets, no sideways scroll, all sheets usable. No real phone was used. | `test/ui.test.cjs`, `tools/sandbox-check.cjs` |
| Every style viewed in a real browser from several angles | Done in headless Chromium for all six styles: three-quarter, torch mood, lowered walls, map view. | `shots/qa/<style>-iso.png`, `-torch.png`, `-low.png` |
| Side-lit close-up of floor and wall in every style shows sculpted relief, layered paint and variation | Yes in all six. Ice is the weakest on floor relief and variation. | `shots/qa/<style>-rake-close.png` |

Other suites: pieces (200 seeds x 6 styles, 1,186,470 checks, 0 failures), paint, room key (100 seeds per style),
prop placement (60 seeds per style x 4 dressing levels), dungeon code (825 checks), interface (46 of 46),
and the built page inside a sandboxed frame under the publishing content policy (16 of 16). 9 of 9 steps pass.

## Numbers

| Measure | Value |
|---|---|
| Layout generation, largest size, mean | 2.4 to 7.1 ms depending on style |
| Full pipeline in Node (layout, contents, props, key, parts) | 24 ms medium, 36 ms largest |
| 3D mesh build in the browser, largest size | 0.56 to 0.77 s |
| First load to finished dungeon, medium size, software rendering | about 8 s (upper bound; texture painting dominates) |
| Published page size | 587 KB plus three.js from the CDN |

## Known defects

- Ice: a thin speckled grey strip shows along seams between floor tiles in close-up. Not visible at table distance.
- Cavern and ice: wall pieces now interlock, but the overlap at some joints shows a smeared strip of texture in extreme close-up.
- Lava: glow cracks still cover more of the wall faces than intended; a boulder prop can look as if it floats.
- Tomb: sand drifts at wall feet are now so low they barely show; a faint dark line remains under some cornices.
- Classic dungeon: small dark pegs can show under a pillar or statue plinth in close-up.
- Torch mood: areas away from any torch are very dark by design, which can hide parts of large sewers and ice caves.
- Stairs between tall corridor walls are hard to see without lowering the walls.
- Phone, three-quarter view: square or very large dungeons leave bare table above and below.
- three.js r160's classic build logs one deprecation warning in the console on load.

## Not verified

- Frame rate on a real graphics card.
- The real publishing frame. It was emulated (sandboxed frame, same content policy) with the CDN and fonts served locally.
- A real phone or tablet.
- Dungeon code sharing from inside the published frame, where the address bar hash may not update.

## Who built what

The orchestrator wrote `SPEC.md`, `PLAN.md`, this report and the screenshot helper `tools/shot.cjs`, and reviewed every
part by tests and screenshots. All product code was written by delegated agents:

| Part | Model |
|---|---|
| Layout generator, checker, shared helpers | Opus |
| Sculpt and paint pipeline | Opus |
| 3D build, classic style, lighting fix round | Opus |
| Furniture prop models and prop materials | Opus |
| Cave styles (cavern, lava, ice) | Opus |
| Masonry styles (sewer, tomb) | Opus |
| Interface | Opus |
| Stage, camera, lighting moods, prop catalogue | Sonnet |
| Room key and dungeon code | Sonnet |
| Prop placement | Sonnet |
| Natural, hazard and miniature prop models | Sonnet |
| Release build, sandbox check, test runner, evidence shots | Sonnet |
