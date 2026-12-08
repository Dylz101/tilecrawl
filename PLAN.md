# Tilecrawl: 3D random dungeon generator

## Build prompt

```text
Build a 3D random dungeon generator for Dungeons & Dragons that runs in the browser as a single page.

Look and feel
- The dungeon looks like hand-painted modular tabletop terrain sitting on a game table, in the
  spirit of Dwarven Forge sets: chunky stone tiles on a 1-inch grid, separate floor, wall, corner,
  door and stair pieces with visible seams, dry-brushed paint, LED-style torches.
- Take the idea, not the brand. No Dwarven Forge names, logos or product photos.
- All textures and models are generated in code. No downloaded art.

Surface and paint
- Every piece must read as a sculpted, hand-painted miniature, not a flat-coloured 3D model.
- Sculpt: individually shaped stones with uneven heights, rounded worn edges, chips, cracks,
  pitting and deep mortar gaps. The relief must be real enough to catch light and cast small
  shadows when the camera or lamp moves.
- Paint in layers, the way terrain is painted by hand: a dark basecoat, a heavier mid-tone
  overbrush, a light drybrush that catches only raised edges and texture, and a dark wash that
  pools in cracks and recesses.
- Add picked-out details: a few stones in a different tone, moss, damp stains, rust, soot above
  torches, and style-specific touches such as frost, glowing lava cracks or sand in corners.
- Vary it: no two tiles look identical, and repeats are not noticeable across a large dungeon.
- Finish is matte like painted resin. Only water, ice, metal and lava are glossy or glowing.
- Brush strokes and stippling should be visible in a close-up view.

Generation
- Seeded and repeatable: the same seed and settings always give the same dungeon.
- Rooms of varied shapes joined by corridors with loops and dead ends, doors, secret doors,
  stairs and raised areas, pillars, water or lava channels, and props such as chests, barrels,
  altars and braziers.
- Controls for size, room density, corridor style and amount of dressing.
- Every room is reachable from the entrance.

Styles
- At least six terrain styles that change geometry, paint, props and lighting, not only colour:
  classic dungeon, cavern, sewer, lava cavern, ice cavern, desert tomb.
- At least three lighting moods: table lamp, torchlight, darkness with glowing effects.

Camera
- Fully rotatable with mouse and touch: orbit through 360 degrees, tilt from top-down to eye
  level, zoom, pan.
- Preset views (top-down map, three-quarter, miniature's eye) and a turntable auto-rotate.
- A cutaway option that lowers walls so rooms stay visible from any angle.

Dungeon master tools
- Numbered rooms with a generated key: what is in each room, including encounters, traps
  and treasure.
- A build list that counts the physical pieces needed to build this dungeon on a real table.
- A shareable dungeon code that reproduces the exact layout.

Definition of done
- 1,000 seeds per style generate with no errors, no unreachable rooms and no doors that open
  into walls.
- The same seed produces an identical dungeon twice.
- A large dungeon stays smooth to rotate, and the page works at phone width.
- You have viewed every style in a real browser, taken screenshots from several angles, and
  fixed what looked wrong.
- You have taken a close-up screenshot of floor and wall tiles in every style under a low side
  light, and each one shows sculpted relief, layered paint and tile-to-tile variation.

Work without asking me questions. Finish with a report of what works, the measured results for
each check, and anything left unfinished.
```

## Project breakdown

### Parts

| Part | What it does |
|---|---|
| Seed and settings | Repeatable random numbers, settings, the shareable dungeon code |
| Layout generator | Places rooms, corridors, doors, stairs, raised areas, channels. Caverns use a separate organic method |
| Layout checker | Proves every room is reachable and every door joins two open spaces |
| Piece catalogue | Turns each grid square into physical pieces. Feeds both the 3D view and the build list |
| Sculpt and paint | Generates the stone relief and the layered paint for each tile, with variation between tiles |
| Style packs | Six styles, each with its own piece shapes, paint recipe, props and lights |
| 3D view | Draws the pieces on a table with shadows, flickering torches, water and lava |
| Camera | Orbit, tilt, zoom, pan, preset views, turntable, wall cutaway |
| Dungeon master tools | Room numbers, generated room key, build list |
| Controls | Settings panel that also works on a phone |

### Build order

1. Layout generator and checker, tested without graphics on thousands of seeds.
2. Piece catalogue, sculpt and paint, and the classic dungeon style in 3D. Get the painted look right here before adding styles.
3. Camera, lighting moods and cutaway.
4. The other five styles.
5. Room key, build list and dungeon code.
6. Controls panel, phone layout and speed tuning.
7. Full check against the definition of done, then publish.

### What you get

- A private page that opens in the Claude app, with the generator running.
- The source in this folder.
- A report with the measured results.

### Out of scope unless you ask

- Multi-storey dungeons stacked on top of each other. Raised areas and stairs within one level are in.
- Saving dungeons to an account, or multiplayer viewing.
- Image or 3D-print file export. The page host blocks downloads by default, so this needs a separate decision.
