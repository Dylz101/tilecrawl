# render notes (v2 lighting and image pipeline)

Files: `src/scene/{stage,post,env,quality,perf,shaderchunks,lightmap,lights,moods}.js`, lighting response in
`src/paint/materials.js` and `src/props/materials.js`, `dev/render.html`, `shots/v2/p1-render/`.

## For the setting engineer (rock, fog, falloff)
- `stage.setSetting('carved' | 'table', styleId)`. Carved: table hidden, background = mood bg x 0.4,
  linear fog from (orbit distance + 0.6 x half diagonal) to (+2.6 x half diagonal + 30), and the world
  light pool switched on. Table: v1 behaviour, falloff off.
- Light pool: `LIGHTMAP.falloff` / `LIGHTMAP.falloffAmt` in `src/scene/lightmap.js`, GLSL `tcFalloffAt(worldPos)`
  in `LIGHTMAP_PARS`. Every material that goes through `patchLightmap` (so `applyPaintShader`, your ground
  material included) multiplies lamp, ambient and environment light (not emissive, not the baked torch map)
  by it. Shape: 1 over the dungeon bounds rectangle (inset per mood), smooth fall over `foWidth` inches
  to `foFloor`. Tuned per mood in `moods.js` (`foInset`, `foWidth`, `foFloor`).
- Emissive is not attenuated by the pool, so glowing fissures far out in the lava rock stay full
  brightness and bloom; consider thinning the fissures with distance from the dungeon.
- The 2D torch light map lights rock tops at wall height next to lit rooms (orange crack lines on the
  dungeon rock in torch mood). Height-aware torch light is a later item (GRAPHICS-PLAN 3A).

## For everyone
- Bloom keys on the emissive weight the shaders write into alpha (`src/scene/shaderchunks.js`): opaque
  lit materials write `1 + luminance(emissive)`, unlit opaque materials `1 + luminance(colour)`.
  A new self-lit thing blooms if it uses `emissive` (standard) or is a bright MeshBasicMaterial.
  ShaderMaterials that write `gl_FragColor.a = 1.0` never bloom.
- Shadow maps are cached: drawn again only when content, lights, key direction, quality or the set of
  visible meshes changes (`stage.setLights` also invalidates, the app calls it every frame while walls
  lower). Code that moves shadow-casting geometry some other way must call `stage.invalidateShadows()`.
- Quality: `import { getQuality, getQualityPreset, onQualityChange } from 'src/scene/quality.js'`.
- `stage.renderNow()` now draws through the chain. `dev/app.html`'s `__renderOnce` still calls
  `renderer.render(scene, camera)` directly, which bypasses the chain (ACES only: no occlusion, bloom,
  grade or anti-aliasing beyond the canvas MSAA): shots from `dev/app.html` with `--eval "__renderOnce()"` no longer show the real look. Use
  `dev/render.html` (`__renderOnce()` there goes through the chain) or drop the eval. Request for the
  app owner: make `dev/app.html` call `app.stage.renderNow()` and `app.stage.setPaused(true)` instead of
  replacing `renderer.render`.
- Quality 'auto' starts from device hints (WebGL1 or a software rasteriser such as SwiftShader: low;
  touch plus small screen: low; touch, <= 4 cores or <= 4 GB: medium; else high), then steps down one
  level when the average frame over the first second of continuous frames exceeds 22 ms. Headless tests
  therefore run at low unless a page asks for a level (`dev/render.html?quality=high`).
- Request for the app owner (src/app.js): after `stage.setContent(...)`, call
  `stage.setSettingBounds?.(build.settingBounds)` so the fog reaches full density just past the rim
  walls. Without it the fog ends 24 inches beyond the dungeon's farthest corner (rim still visible,
  just less exact). `dev/render.html` already does this.
- Carved setting extras: fog starts beyond the dungeon's farthest corner from the camera (recomputed
  every frame, so it never fades rooms), fog colour sits slightly above the background (`fogLift`),
  and everything outside the light pool gets a faint cool view-angle rim light (`rimGlow`,
  `LIGHTMAP.rimGlow`) so rim walls read as silhouettes with form.
- Depth of field is now off in overview and three-quarter views: it fades in below about 18 inches
  orbit distance and towards eye level only when the camera is also close (under about 34 inches).

## Phase 4: light volume, flames, air, liquids

- Light volume: `bakeLightmap` (src/build/lightmap.js) now bakes 4 height slices (y = -0.2, 1.0, 2.2, 3.4)
  with height-aware wall/door occlusion (arches pass light below 1.3 in, gates below 1.45 in, walls and
  doors stop it up to wall top) into RGBA: rgb irradiance, a = light's vertical direction. Installed as
  `THREE.Data3DTexture`s in the same uniforms (`tcLmFlame`, `tcLmGlow` are now `sampler3D`, plus
  `tcLmSlices`). GLSL: `tcLightAt(wp)` (all directions, unchanged signature) and `tcLightAtN(wp, n)`
  (normal-aware; `patchLightmap` uses it). WebGL2 only (sampler3D). Bake time measured in Node:
  26 to 40 ms for size L and XL (no worker needed). The old flat spill onto rock is off (the volume
  lets light clear wall tops physically); `opts.forceSpill` restores it.
- Caustics: `LIGHTMAP.caustic*` (shore mask, rect, strength/time), applied in `patchLightmap` to surfaces
  below y -0.06 inside liquid tiles. Strength per style in `src/fx/index.js`.
- For the materials engineer: the build's static flame meshes (mesh name `flame:*`) are hidden by the
  stage effects and replaced by `src/fx/flames.js`; hidden meshes carry `userData.fxHidden = true`.
  Keep the `flame:` mesh name (or tell me the new marker) so the effect can find flame positions.
  Your materials keep working with the volume as long as they go through `patchLightmap` /
  `applyPaintShader`; anything that declared `sampler2D tcLmFlame` itself must switch to `LIGHTMAP_PARS`.
- App glue (src/app.js): `stage.setSettingBounds?.(build.settingBounds)` and
  `stage.setEffectsSource?.(build, style)` after `setContent`; liquids and flicker advance only while
  `stage.motion` (quality allows motion and no prefers-reduced-motion); `build.update`'s constant
  `true` no longer forces continuous frames.
- Stage: `setEffectsSource(build, style)`, `motion`, `setReducedMotion(on)`, `effects`,
  `setFixedTime(t)` (pinned clock for stills; `dev/render.html?time=`), light pool 16/12/8 by quality (24 measured too slow in software; see report).
- `dev/render.html` extras: `time=`, `motion=0`, `torch=N` (wall light close-up), `door=N` (Nth
  arch/gate/door edge), `liquid=N|chasm` (view over a pool).
