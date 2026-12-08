# Tilecrawl

A 3D random dungeon generator for tabletop role-playing games. Each dungeon is drawn as
hand-painted terrain cut into rock, with six styles, a room-card key and a build list.
Runs in the browser with three.js; everything (layouts, textures, models) is generated in code.

## Run it

    npm install
    npm run serve            # static server on http://127.0.0.1:8123
    node tools/build.mjs     # writes dist/index.html and dist/local.html

Open `http://127.0.0.1:8123/dist/local.html`.

## Test it

    node test/run-all.mjs    # needs the server running

## Where things are

- `SPEC.md` is the engineering contract; `PLAN.md` the original brief; `GRAPHICS-PLAN.md` the graphics upgrade plan; `REPORT.md` the baseline report.
- `src/gen`, `src/key`, `src/dress`, `src/pieces.js`, `src/code.js`, `src/shared`: pure logic (layout, room key, prop placement, dungeon codes). No graphics; runs in Node.
- `src/paint`, `src/build`, `src/props`, `src/scene`, `src/fx`: textures, geometry, props, rendering and effects.
- `src/ui`, `index.src.html`: the interface.
- `notes/`: per-area engineering notes. `wip/`: sample screenshots.

Review screenshots (`shots/`, about 600 MB) are not in the repository.
