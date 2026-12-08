# Interface notes (ui engineer)

Files: `src/ui/{index,glyphs,dom,words,codeinput,swatches,camera}.js`, `index.src.html`, `src/app.js`,
`src/main.js`, `tools/build.mjs`, `dev/ui.html`, `test/ui.test.cjs`, `shots/ui/`.

## Structure
- `index.src.html` is the one source for the page: font link, all CSS (`<style id="tc-style">`), the
  markup between `<!--tc:markup-->` markers, and a dev import map. It runs unbundled at
  `/index.src.html`. `dev/ui.html` fetches it and copies the CSS and markup, so dev and published
  pages share one stylesheet.
- `mountUI(app, root, { labelLayer })` builds everything in JS and returns a small handle
  (`openSheet`, `closeSheet`, `selectEntry`, `setHidden`, `setLegend`, `showNotice`, `useSeed`,
  `setSeedText`, `state`, `previewBusy`). `main.js` exposes it as `window.ui`.
- `node tools/build.mjs` writes `dist/index.html` (fragment for publishing) and `dist/local.html`
  (standalone, three from `/node_modules`). `three` stays external; `three/addons/*` is bundled.

## Changes to `src/app.js` (all old exports and dev/app.html behaviour kept)
- `view.cutaway` is now a number 0 / 0.5 / 1 (Full / Half / Low walls); `true`/`false` still work
  (true = 1). `DEFAULT_VIEW.cutaway` is `0`. `setView` no longer stores the `animate` flag in view.
- Markers are `<button class="tc-label">` with `aria-label="Area n"`, still `data-number` /
  `data-region`. Placement: hidden when behind the camera or off screen, faded (to 0.3) when far
  from the camera relative to the orbit distance (only matters in the eye-level view), and centred
  on the anchor then raised by the CSS variable `--tc-lift` (0 when unset, so dev/app.html is
  unchanged).
- New event `'error'` when `buildDungeon` throws (the old dungeon stays; `generate` resolves null).

## Round 2 additions
- `src/scene/camera.js` (edited this round with the lead's permission):
  - Presets use an exact perspective fit (`fitState`) of the dungeon's box into the canvas area
    the interface leaves free. The interface reports that area through
    `stage.controls.rig.setInsets({ top, bottom })` (the stage exposes `controls`, not the rig, so
    the rig hangs itself on `controls.rig`).
  - In a portrait viewport the presets turn so the dungeon's long side runs up the screen
    (three-quarter: az 68 or 22, el 46; map: az 90 for a wide dungeon). The compass shows the
    bearing and returns north-up on click.
  - `setViewState({ fov })` now also sets the lens the rig settles on, and `getViewState()` returns
    `fov`; room flights pass the normal lens (`rig.fovNormal`), so leaving the eye-level view
    restores it.
- `src/app.js`: `app.setLabelFade((x, y) => opacity)`; the UI uses it to dim markers under the
  title plate and the top-right cluster to 25%.

## dev/ui.html parameters
Everything dev/app.html takes (code, seed, style, size..., mood, view, cutaway 0/0.5/1, labels
(default on here), minis, secrets, turntable, az, el, dist, tx, ty, tz, anim), plus
`sheet=<tab>`, `entry=<n>`, `hidden=1`, `legend=1`, `busy=1`, `seedtext=<text>`, `empty=1`,
`delay=<ms>`, `hash=1`, `ui=0`.

## Screenshots
`node tools/shot.cjs "dev/ui.html?code=tc1-dungeon-111211-amber-crypt-4821&sheet=key&entry=6" shots/ui/x.png [--mobile]`.
Run them one at a time: with three software-GL browsers in parallel a medium dungeon's screenshot
call can exceed Playwright's 30 s capture timeout.

## Requests for other owners
- paint (`src/paint/recipes.js`): duplicate keys `dome` and `bevel` in one sculpt object (line ~67);
  esbuild warns. The build silences that one warning.
- stage: forward `setViewInsets(i)` to `rig.setInsets` so the UI need not reach through
  `controls.rig`; a public `flyTo(viewState, seconds)` would let the UI reuse the rig's tween.

## Round 3 (graphics v2 interface)
- View sheet: "Setting" group (Carved, Table) above Camera, bound to `app.setView({ setting })`; Miniatures toggle and its shortcut text removed. Glyphs `setting-carved`, `setting-table`.
- Light sheet: "Detail" group (Auto, High, Medium, Low) bound to `stage.setQuality`; Auto shows `stage.quality` in dim mono beside it. Phones wrap the four options two by two.
- Frame readout (`.readout`, mono, bottom-left above the scale bar, top-left under the title while a sheet is open on phones): F or the "Frame rate" toggle. Reads `stage.getPerf()` four times a second and keeps frames coming through its own `stage.onFrame` callback (removed again when hidden).
- localStorage (try/catch via `store`): `tc.detail` (requested level, restored on mount), `tc.readout` ('1' or '0').

## Round 4: interface v3 (SPEC 8)
The module-booklet interface is replaced. Files: `src/ui/index.js` (mount, toolbar, popovers,
Rooms panel, markers, phone strip, keys, coach marks), `src/ui/cards.js` (room card face and
expanded body, strip card, wandering card, plain-text copy), `src/ui/icons.js` (the 24 px icon
family and the compass), `src/ui/words.js` (vocabulary; old exports kept for `codeinput.js`),
`index.src.html` (all CSS, fonts Jost / DM Sans / DM Mono, boot markup). `glyphs.js` is gone.

- Structured key fields (`src/key/keygen.js`, additive, no RNG change, `node test/key.test.mjs 40`
  passes): `role, tags ['entrance'|'boss'|'vault'|'secret'], climax, exits [{dir:'N'|'E'|'S'|'W'|'',
  type:'door'|'arch'|'gate'|'secret'|'open'|'out', to, toAll[], locked}], encounter {tier, count,
  creature, ac, hp, attack, behaviour, lair, mimic, leader}, trap {kind, visible, findDC, saveDC,
  saveAbility, damage}, treasure {tier, hidden, coins, items[], where}, secret {doors, cache, text},
  feature {type, text}`. `to` follows corridors to the first numbered room (`toAll` lists all).
- Hooks kept for tools/sandbox-check.cjs: `.roll`, `#tc-tab-style` (popover), `.chip[data-value]`
  (style tiles), `#tc-tab-key` (toolbar Rooms button: shows the list on desktop, toggles the sheet
  on phones), `#ui[data-open]` = open popover id, else `key` / `pieces` while the panel (desktop) or
  sheet (phone) shows that tab, `#tc-sheet-key` (Rooms tab body), `#tc-title`, `.tc-label`.
- Markers: the UI fills each `.tc-label` with the number and the role icon (icon shown only when
  selected) and dims markers under its own chrome through `app.setLabelFade`.
- The camera fit uses `rig.setInsets({ top, bottom, right })`, so the dungeon is framed beside the
  open panel.
- Storage (try/catch): `tc.detail`, `tc.readout`, `tc.coach` ('done' after the coach marks).
- dev/ui.html: new parameters `filter`, `q`, `panel=0`, `tip=<n>`, `coach=1`, `quality`.

## Round 5 (refinement)
- Expanded card: content blocks sit directly under the face; read-aloud comes last, labelled
  "Read aloud", clamped to two lines with a More / Less disclosure (`data-act="more"`).
- Role icon: 20 px in an accent-tinted 32 px tile under the number badge, with the role name as
  tooltip and `aria-label`. Crypt (now a coffin) and storage (now a barrel) were redrawn.
- Exit chips: icon per kind (door, locked door, arch, gate, secret door, opening, stairs up or down,
  way out) and the label in words, for example "North: locked door to room 6".
- Quiet rooms: a neutral "Quiet" chip plus up to two furnishings.
- Key fields added (additive): `entry.furnishings [{type, count}]`; exits gain `stairs: 'up'|'down'|null`
  and the type `'stairs'`. Read-aloud left alone: its tests tie the last sentence to the exits.
- Opening or collapsing the panel on desktop re-frames the view: back to the selected room, or else
  the preset's fit flown on the UI's flight. The stage's own animated preset tween barely advances
  in headless runs, so the UI computes the preset state and flies there itself.
- Stat label stays "Fights": "Encounters" truncates at 380 px. The accessible name says "encounter".
