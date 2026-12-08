# Dressing (dress engineer)

Files: `src/dress/{index,space,place,furnish,recipes}.js`, `test/dress.test.mjs`, `tools/props-ascii.mjs`.

`dress(dungeon) -> dungeon` (`src/dress/index.js`, also the default export) replaces `dungeon.props`. Pure, deterministic
(`makeRng(seed).fork('dress')`, then per region, then per step). Calls `planContents` if a numbered region has no `plan`.

## Contract details worth knowing (for build, mesh and key authors)

- **Wall props**: `x,z` is the point on the wall's inner face, `rot` faces into the room, `dir` is the wall edge of `tile`.
  `y` is the ABSOLUTE height of the prop's bottom: floor surface (`level * ELEV`) plus the mounting height (torch 1.0,
  banner 0.5, shackles 0.8, wall_carving 0.4, pipe 1.1). SPEC section 4 says both "floor surface plus mounting height" and
  "mounting height above the floor (the builder adds it)"; I implemented the first. Builders must not add the floor again.
- **Floor props**: `y` is the floor surface of the tile they stand on. Corner props (pillar) sit on a grid intersection.
- **Dressing levels are nested.** Level d is exactly the props of level d-1 plus more (same positions), because steps run
  tier by tier across the whole dungeon (tier = dressing level) and every step has its own rng stream.
  Level 0 holds only the plan props (feature, visible trap, chest or heap).
- **Figures** (`mini_monster`, `mini_hero`) appear from dressing 1. Count of monsters = encounter tier (capped at half the
  room's floor tiles). 3 or 4 heroes in the entrance area, near the entrance door, facing into the room.
- **Plan agreement is two-way**: a `chest` exists iff `plan.treasure` is a non-hidden tier 2 to 4, a `treasure` heap iff tier 1,
  one prop of the visible trap kind iff `plan.trap.kind` is not `hidden`, and at least one prop of `plan.feature`. Rooms never
  get extra chests, heaps or traps.
- **Plan repair.** In about 1 % of keyed rooms (closets of 2 x 2 tiles beside stairs or several doors) a required prop cannot
  physically fit (nothing may stand within 1 inch of a door, stairs end or bridge end). `dress` then edits the plan so the
  key written afterwards still matches the table: `feature -> null`, visible trap `-> kind 'hidden'`, treasure `-> hidden: true`.
  Every repair is listed in `dungeon.dressRepairs` (`{region, number, field, was}`). The pipeline order
  `planContents -> dress -> generateKey` makes this safe; dress must run before generateKey.
- Rooms where `region.plan.encounter` is set but no figure fits (same closets) get fewer or no figures; the key does not depend on them.

## How it works

- `space.js`: a half-inch ownership field (each cell belongs to a region at a level; wall insets are excluded), keep-out
  points (door, arch, gate, secret door, stairs and bridge ends), exact oriented-rectangle tests, and a 1-inch connectivity
  guard: every passable edge of a region keeps a free cell and edges that were connected stay connected after each blocking
  prop. Corridors never get blocking props.
- `place.js`: policies (wall, corner, far, centre, natural, cluster, mirrored pair, flank, wall decor, torch) that propose
  scored candidates and offer them to `Space.place` until one fits.
- `recipes.js`: per style family (dungeon, tomb, sewer, and cave flavours for cavern, lava, ice) and role, a list of
  `{ t: tier, type, how, n | tot }` entries. Edit this file to change what rooms contain.
- `furnish.js`: runs entries, solves the required props and figures together per room (tier -1, several orders tried for
  tiny rooms), places lights.
- Torches: global spacing 4.8 inches (4.2 only for a room's or corridor's first light), never behind a blocking prop taller
  than the mount height, 1.0 inch up the wall. Corridors of 5 or more tiles get light at dressing 1.

## Known weak spots

- Tomb processional halls tagged `pillared` that also hold a `channel` get no pillars: all four tiles around an intersection
  must be floor and the channel tiles are liquid. Halls only 3 tiles wide cannot host pillars without cutting the aisle.
- Cave rooms with lakes have little floor, so stalagmite and boulder clusters are sparse there and lights fall back to vents,
  mushrooms or a torch.
- Library, shrine and vault roles are the plainest in `dungeon` style; sewer rooms rely on barrels, crates, pipes and bones
  because the catalogue has no sewer furniture.

## Tuning round 2
- Repetition caps (`space.js`: `DUNGEON_CAP` at size M scaled by map area, `ROOM_CAP` per room): pipes 10, mushrooms 14, candles 10, lava vents 10, rubble 12, bones 10 per dungeon; required props ignore caps. The test asserts them.
- Tomb: pillared halls whose grid intersections are blocked get mirrored statue/obelisk pairs along the long walls; braziers flank doorways; urn clusters in corners.
- Torches prefer doorway neighbourhoods and tile centres (even spacing); rooms of 9+ tiles get a flanking pair at dressing 1.
- Sewer: barrel/crate clusters, grates on walkways, well or statue centrepiece in cisterns, bones/rubble at corridor dead ends (all styles).
- Caves: crystal groups of 2 to 3, campfires on the entrance side of camp rooms, single-piece fallback on small lake shores.
