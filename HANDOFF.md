# Tilecrawl handoff (from the cloud session, 8 December 2026)

Everything below is committed on `main` at https://github.com/Dylz101/tilecrawl.

## What the project is

A 3D random dungeon generator for tabletop role-playing games. Each dungeon is drawn as
hand-painted modular terrain in the spirit of Dwarven Forge sets, with six styles: dungeon, cavern,
sewer, lava, ice and tomb.

There are two strands:
1. **The web build** (three.js, everything generated in code). Published privately at
   https://claude.ai/artifact/5VX7L1eJQeo1ugk29yJsPu. Republishing to the same link needs that
   URL passed to the Artifact tool.
2. **A Blender kit and room scene** for the dungeon style, as the first step toward a possible
   Godot version.

## Read first

| File | What it holds |
|---|---|
| `SPEC.md` | Engineering contract. Section 0 has the rules for agents, 7 the graphics upgrade, 8 the current interface direction |
| `PLAN.md` | The original build brief |
| `GRAPHICS-PLAN.md` | The approved five-phase graphics upgrade |
| `REPORT.md` | Baseline report (before the upgrade) |
| `notes/*.md` | Per-area engineering notes written by the agents that built each part |
| `blender/README.md` | Blender kit and room: conventions, how to run, known limits |

## Run things

Web build:

    npm install
    npm run serve                  # static server on http://127.0.0.1:8123, keep it running
    node tools/build.mjs           # writes dist/index.html (publishable) and dist/local.html
    node test/run-all.mjs          # every test step, including UI and sandboxed-frame checks

Dev pages with query parameters: `dev/render.html` (full render pipeline), `dev/app.html`,
`dev/ui.html`. Screenshots: `node tools/shot.cjs <page?params> <out.png> --wait 600000`.

Blender (Blender 5.x, or `pip install bpy==5.3.0`):

    blender -b -P blender/scripts/build_dungeon_kit.py -- blender/dungeon
    blender -b -P blender/scripts/build_dungeon_room.py -- blender/dungeon_room
    # add --quick after the output folder for a fast, low-quality test

## Where things stand

**Web build.** Upgrade phases 1 to 4 are done: render pipeline, carved-rock setting, materials,
modelling and effects, plus interface v3 with room cards. **Phase 5 is not done**: the full
quality-level check, fresh before-and-after evidence for all six styles, an updated `REPORT.md`
and a final publish. Last checks run: 9 of 9 test steps passed, 56 of 56 UI checks, 16 of 16
sandboxed-frame checks.

Known gaps in the web build:
- Low detail level is over its triangle budget, because the carved setting and detailed props do
  not reduce enough.
- Cave rock takes about 2 seconds to build on cave dungeons and is not in a worker yet.
- Sludge is flat, the frozen lake's cracks are too regular, and tomb water reads as a dark plane.
- Masonry wall faces are one sheet per piece; dungeon and sewer walls meet the floor at a hard angle.
- Cave walls show a repeating texture in close-up; lava fissures glow over too much rock.
- No light cones around torches; no sewer niches or vaults.
- Frame rate on a real graphics card has never been measured. Press F on the page for the readout.

**Blender.** A nine-piece dungeon kit (`blender/dungeon/`: `.glb` per piece, baked textures,
`.blend`, renders) and a full room scene (`blender/dungeon_room/`: `.blend` plus four
1920 x 1080 renders). Shared code is in `blender/scripts/kitlib.py`.

Known issues in the Blender work:
- Room: the eye-level and dais views show hazy open sky above the walls (no ceiling). The large
  puddle reads as a dark stain. The stone leans slightly warm in hazy shots.
- Kit: the occasional "missing" wall-top stub reads as a pale speckled patch. Stairs are about
  14,000 triangles and the corner about 11,000, so a game build needs lower-detail versions.
- The room materials are render-only Cycles shaders, 8 to 18 minutes per view on the cloud CPU.
  They show the target look; Godot would need its own shaders or baked versions.

## Owner decisions already made

- Keep the hand-painted look. Modernise lighting, materials and modelling without making it
  clean, polished and generic.
- The room should feel spacious, not cramped.
- Grey miniature figures removed. Detailed painted figures are wanted later, but shelved.
- Desktop first; phones get a reduced mode.
- Interface v3 (SPEC section 8): room cards with icons, clean geometric type, minimal and modern.
  Fonts are Jost, DM Sans and DM Mono. The owner said "geometric serifs"; this was read as
  geometric sans-serif and has not been confirmed.
- Camera: left-drag moves, right-drag turns, scroll zooms.
- Tomb layouts are always mirror-symmetric by design. The owner was asked whether to loosen this
  and has not answered.

## Open questions for the owner

1. Godot: desktop app or must it stay in a browser? (Godot's best renderer is desktop only.)
2. Godot: move all six styles, or start with two or three?
3. Blender: drive it through the Blender extension while the owner reviews, or the owner models
   and the agent handles Godot?
4. Keep the web build alive alongside Godot, or retire it?
5. Confirm sans-serif versus an actual geometric serif for the interface.
6. Keep tombs fully symmetric, or a mirrored core with asymmetric wings?

## Suggested next steps

1. Check the Blender extension is reachable from this local session (`/mcp`). If not, try
   `claude mcp add-from-claude-desktop`. Blender must be open with its add-on running.
2. Open `blender/dungeon_room/dungeon_room.blend` in Blender and fix the room's known issues: a
   dark vaulted ceiling or deeper darkness overhead, the puddle, the warm cast. Render with the
   local GPU.
3. Ask the owner the open questions above before starting any Godot work.
4. If the web build continues: run upgrade phase 5 (quality levels, evidence for all six styles,
   `REPORT.md`, publish), then work through the known gaps.

## How the owner likes to work

- On big builds the owner asked for an orchestrator role: plan, write contracts, delegate coding
  to agents (Opus for look-critical work, Sonnet for tooling and checks), and review by tests and
  screenshots.
- Ask high-level questions when they would change the work; don't ask about minor details.
- Give the owner next steps as a numbered list.
- If the owner asks "why does X", check the premise is true before answering.
- Commit and push finished work; never leave work only on one machine.
- The owner keeps a list of words and phrases to avoid in writing (marketing clichés, filler
  transitions, "not just X, it's Y" constructions). It should be in their personal preferences.
