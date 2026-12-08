import * as THREE from 'three';
import { createCameraRig } from './camera.js';
import { createLightPool } from './lights.js';
import { resolveMood, lerpParams } from './moods.js';
import { makeWoodTextures, patchTableFade, TABLE_TEX_INCHES } from './table.js';
import { setLightmapScale, patchLightmap, setLightFalloff, setRimGlow } from './lightmap.js';
import { installShaderChunks } from './shaderchunks.js';
import { createEnvironments } from './env.js';
import { createPost } from './post.js';
import { createPerf } from './perf.js';
import { createEffects } from '../fx/index.js';
import { QUALITY_PRESETS, guessQuality, _setQualityState, getRequestedQuality } from './quality.js';

const TABLE_Y = -0.5;
const FADE_SECONDS = 0.5;
const AUTO_PROBE_MS = 1000;      // SPEC 7.2: measure over the first second of motion
const AUTO_STEP_MS = 22;         // step down when the average frame takes longer than this

installShaderChunks();

/**
 * createStage(canvas) -> stage. See SPEC section 5 "Scene" and 7.2 to 7.4.
 * @param {HTMLCanvasElement} canvas
 */
export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Tone mapping applies only on the direct path (post off); the chain grades in its last pass.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Counters cover the whole frame (shadow maps, scene and post passes); reset at the top of a frame.
  renderer.info.autoReset = false;
  canvas.style.display = 'block';
  if (!canvas.style.width) canvas.style.width = '100%';
  if (!canvas.style.height) canvas.style.height = '100%';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050505);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 600);

  // ---- quality ----
  let requested = 'auto';
  let level = guessQuality(renderer);
  let Q = QUALITY_PRESETS[level];
  const dprCap = () => Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, Q.pixelRatio);
  renderer.setPixelRatio(dprCap());

  // ---- lights ----
  const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1);
  const key = new THREE.DirectionalLight(0xffffff, 1);
  key.castShadow = true;
  key.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.04;
  // Static shadows: redrawn only when content, lights or the key direction change (see invalidateShadows).
  key.shadow.autoUpdate = false;
  const rim = new THREE.DirectionalLight(0xffffff, 0);
  const bounce = new THREE.DirectionalLight(0xffffff, 0);
  scene.add(hemi, key, key.target, rim, rim.target, bounce, bounce.target);
  const pool = createLightPool(scene, { count: 24, shadows: 2, shadowMap: Q.pointShadowMap });

  // ---- environment and post ----
  const envs = createEnvironments(renderer);
  const post = createPost(renderer, scene, camera);
  let postOn = true;
  const perf = createPerf();
  const fx = createEffects();
  scene.add(fx.group);

  // ---- table ----
  const fadeU = { c: { value: new THREE.Vector2(0, 0) }, r: { value: new THREE.Vector2(30, 60) }, lift: { value: 1 }, bg: { value: new THREE.Vector3() } };
  const wood = makeWoodTextures();
  const builtinTable = new THREE.MeshStandardMaterial({ map: wood.map, bumpMap: wood.bump, bumpScale: 0.5, roughness: 0.62, metalness: 0, envMapIntensity: 0.25 });
  builtinTable.onBeforeCompile = (sh) => patchLightmap(sh);   // torch pools spill onto the table
  patchTableFade(builtinTable, fadeU);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), builtinTable);
  table.rotation.x = -Math.PI / 2; table.position.y = TABLE_Y; table.receiveShadow = true;
  table.name = 'table';
  scene.add(table);
  let userTable = null;

  // ---- content / bounds ----
  let content = null;
  let bounds = { minX: 0, maxX: 20, minZ: 0, maxZ: 20, maxY: 2 };

  // ---- loop state ----
  let raf = 0, last = 0, time = 0, disposed = false, firstFrame = true, paused = false;
  let chain = false;           // the frame being drawn was requested by the previous frame
  let fixedTime = null;        // screenshots: a fixed effect clock (seconds) instead of real time
  let framesDrawn = 0;
  const frameCbs = new Set();
  const requestRender = () => { if (!raf && !disposed) raf = requestAnimationFrame(frame); };

  const rig = createCameraRig(camera, canvas, { onChange: requestRender });

  // ---- mood ----
  let cur = resolveMood('lamp', 'dungeon'), from = cur, to = cur, fadeT = 1;
  let moodId = 'lamp', styleId = 'dungeon', settingId = 'carved';
  const setCol = (c, a) => c.setRGB(a[0], a[1], a[2], THREE.SRGBColorSpace);
  const dirFrom = (az, el, d, centre, out) => {
    const e = el * Math.PI / 180, a = az * Math.PI / 180;
    out.set(centre.x + d * Math.cos(e) * Math.sin(a), centre.y + d * Math.sin(e), centre.z + d * Math.cos(e) * Math.cos(a));
  };

  function centreOf() { return new THREE.Vector3((bounds.minX + bounds.maxX) / 2, Math.max(0, bounds.maxY) / 2, (bounds.minZ + bounds.maxZ) / 2); }
  const halfDiag = () => Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2;

  // The shadow camera is fitted to the content bounds, not to the view, so it never moves while the
  // camera orbits (no shimmer); it only refits when content or the key direction changes.
  function fitShadow(p) {
    const c = centreOf();
    const R = Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ, bounds.maxY + 1) / 2 + 2;
    dirFrom(p.keyAz, p.keyEl, R * 2 + 20, c, key.position);
    key.target.position.copy(c);
    key.updateMatrixWorld(); key.target.updateMatrixWorld();
    const cam = key.shadow.camera;
    cam.position.copy(key.position); cam.up.set(0, 1, 0); cam.lookAt(c); cam.updateMatrixWorld();
    const inv = cam.matrixWorld.clone().invert();
    let l = Infinity, r = -Infinity, b = Infinity, t = -Infinity, n = Infinity, f = -Infinity;
    for (const x of [bounds.minX, bounds.maxX]) for (const z of [bounds.minZ, bounds.maxZ]) for (const y of [TABLE_Y, bounds.maxY + 0.5]) {
      const v = new THREE.Vector3(x, y, z).applyMatrix4(inv);
      l = Math.min(l, v.x); r = Math.max(r, v.x); b = Math.min(b, v.y); t = Math.max(t, v.y); n = Math.min(n, -v.z); f = Math.max(f, -v.z);
    }
    const pad = 1.0;
    cam.left = l - pad; cam.right = r + pad; cam.bottom = b - pad; cam.top = t + pad;
    cam.near = Math.max(0.1, n - 2); cam.far = f + 2;
    cam.updateProjectionMatrix();
    // penumbra in texels scales with map density so the softness in inches is the same at every level
    const inchesPerTexel = (cam.right - cam.left) / key.shadow.mapSize.x;
    key.shadow.radius = Math.min(14, Math.max(2, 0.16 / inchesPerTexel));
    // depth range feeds the PCSS penumbra estimate: keep the bias in inches constant too
    key.shadow.bias = -0.012 / Math.max(1, cam.far - cam.near);
    key.shadow.needsUpdate = true;
  }
  function invalidateShadows() { key.shadow.needsUpdate = true; pool.invalidateShadows(); }

  function applyMood(p) {
    setCol(hemi.color, p.hemiSky); setCol(hemi.groundColor, p.hemiGround); hemi.intensity = p.hemiI;
    setCol(key.color, p.keyColor); key.intensity = p.keyI; key.visible = p.keyI > 0.001;
    setCol(rim.color, p.rimColor); rim.intensity = p.rimI;
    setCol(bounce.color, p.bounceColor); bounce.intensity = p.bounceI;
    const c = centreOf();
    dirFrom(p.rimAz, p.rimEl, 40, c, rim.position); rim.target.position.copy(c);
    dirFrom(p.keyAz + 160, 10, 40, c, bounce.position); bounce.target.position.copy(c);
    setCol(scene.background, p.bg);
    renderer.toneMappingExposure = p.exposure;
    setLightmapScale(p.lmFlame ?? 0, p.lmGlow ?? 0);
    // the fade mixes after the material's own tone mapping: display values on the direct path,
    // linear radiance into the chain's HDR target
    fadeU.lift.value = p.tableLift;
    if (postOn) fadeU.bg.value.set(scene.background.r, scene.background.g, scene.background.b);
    else fadeU.bg.value.set(p.bg[0], p.bg[1], p.bg[2]);
    const hd = halfDiag();
    if (settingId === 'carved') {
      // carved: the room around the dungeon is dark rock; light pools over the dungeon and fades out
      scene.background.multiplyScalar(0.4);
      if (!scene.fog) scene.fog = new THREE.Fog(0x000000, 1, 2);
      // fog sits a little above the background so far rock and rim walls read as silhouettes
      scene.fog.color.copy(scene.background);
      scene.fog.color.r += p.fogLift[0]; scene.fog.color.g += p.fogLift[1]; scene.fog.color.b += p.fogLift[2];
      updateFog();
      const hx = (bounds.maxX - bounds.minX) / 2, hz = (bounds.maxZ - bounds.minZ) / 2;
      setLightFalloff(c.x, c.z, hx, hz, 1, p.foFloor, p.foInset, p.foWidth);
      setRimGlow(p.rimGlow[0], p.rimGlow[1], p.rimGlow[2]);
    } else {
      scene.fog = null;
      setLightFalloff(c.x, c.z, 1e5, 1e5, 0, 1);
      setRimGlow(0, 0, 0);
    }
    // grade
    const U = post.uniforms;
    U.toneMappingExposure.value = p.exposure;
    U.exposure.value = 1;
    U.whiteBalance.value.set(p.gWB[0], p.gWB[1], p.gWB[2]);
    U.saturation.value = p.gSat; U.contrast.value = p.gContrast;
    U.lift.value.set(p.gLift[0], p.gLift[1], p.gLift[2]);
    U.vignette.value = p.gVignette; U.grain.value = p.gGrain;
    U.aoParams.value.set(p.aoStrength, p.aoFloor, 1.5);
    post.bloom.strength = p.bloomStrength * (Q.bloomScale > 0.6 ? 1 : 0.85);
    post.bloom.radius = p.bloomRadius; post.bloom.threshold = p.bloomThreshold;
    fitShadow(p);
  }

  // Fog never touches the dungeon: it starts beyond the farthest corner of the content from the
  // camera and reaches full density at the setting's rim (or 30 inches further without one).
  let settingBounds = null;
  const fogTmp = new THREE.Vector3();
  function updateFog() {
    if (!scene.fog) return;
    const cp = camera.position;
    let dMax = 0, rMax = 0;
    for (const x of [bounds.minX, bounds.maxX]) for (const z of [bounds.minZ, bounds.maxZ]) dMax = Math.max(dMax, fogTmp.set(x, 0, z).distanceTo(cp));
    const sb = settingBounds;
    if (sb) for (const x of [sb.minX, sb.maxX]) for (const z of [sb.minZ, sb.maxZ]) rMax = Math.max(rMax, fogTmp.set(x, 0, z).distanceTo(cp));
    scene.fog.near = dMax + 4;
    scene.fog.far = Math.max(dMax + 24, rMax + 8);
  }

  function fitTable() {
    const cx = (bounds.minX + bounds.maxX) / 2, cz = (bounds.minZ + bounds.maxZ) / 2;
    const rc = Math.hypot(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) / 2;
    const r1 = rc * 0.8 + 5, r2 = rc * 1.5 + 14;
    fadeU.c.value.set(cx, cz); fadeU.r.value.set(r1, r2);
    const size = r2 * 2.1;
    table.scale.set(size, size, 1); table.position.set(cx, TABLE_Y, cz);
    const rep = size / TABLE_TEX_INCHES;
    for (const t of [wood.map, wood.bump]) t.repeat.set(rep, rep);
  }

  let envKey = '';
  function applyEnv() {
    const k = `${moodId}|${styleId}`;
    if (k === envKey) return;
    envKey = k;
    scene.environment = envs.get(moodId, styleId);
  }

  // ---- quality ----
  function applyQuality(next) {
    level = next; Q = QUALITY_PRESETS[level];
    _setQualityState(requested, level);
    const type = Q.shadowSoft === 'pcss' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    if (renderer.shadowMap.type !== type) renderer.shadowMap.type = type;
    if (key.shadow.mapSize.x !== Q.shadowMap) {
      key.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
      if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
    }
    invalidateShadows();
    pool.setLimits({ count: Q.pointLights, shadowMap: Q.pointShadowMap });
    fx.setQuality(Q);
    renderer.setPixelRatio(dprCap());
    post.configure(Q);
    applyMood(cur);
    api.resize();
  }

  function startAutoProbe() {
    if (requested !== 'auto' || level === 'low') return;
    perf.startProbe(AUTO_PROBE_MS, avg => {
      if (requested !== 'auto') return;
      if (avg > AUTO_STEP_MS && level !== 'low') {
        applyQuality(level === 'high' ? 'medium' : 'low');
        startAutoProbe();   // measure again at the new level on the next motion
      }
    });
  }

  // ---- public API ----
  const api = {
    renderer, scene, camera, controls: rig.controls,

    setContent(group, b) {
      if (content) scene.remove(content);
      content = group || null;
      if (b) bounds = { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, maxY: b.maxY ?? 2 };
      if (content) {
        content.traverse(o => { if ((o.isMesh) && !o.userData.noShadow) { o.castShadow = true; o.receiveShadow = true; } });
        scene.add(content);
      }
      fitTable(); rig.setBounds(bounds); applyMood(cur);
      invalidateShadows();
      requestRender();
    },

    setMood(mood, style) {
      moodId = mood || moodId; styleId = style || styleId;
      const next = resolveMood(moodId, styleId);
      applyEnv();
      if (firstFrame) { cur = from = to = next; fadeT = 1; applyMood(cur); }
      else { from = cur; to = next; fadeT = 0; }
      requestRender();
    },

    // the app calls this every frame while walls are lowering, so it doubles as "geometry moved"
    setLights(specs) { pool.setSpecs(specs); invalidateShadows(); requestRender(); },
    /** Redraw all shadow maps on the next frame (call after moving shadow-casting geometry or lights). */
    invalidateShadows() { invalidateShadows(); requestRender(); },

    setView(preset, opts = {}) { rig.setView(preset, opts.animate !== false); },
    setMiniAnchor(a) { rig.setMiniAnchor(a); },

    setTableMaterial(m) {
      userTable = m || null;
      const mat = userTable || builtinTable;
      if (userTable) patchTableFade(userTable, fadeU);
      table.material = mat; requestRender();
    },

    /**
     * SPEC 7.4. 'table': the v1 wood table. 'carved' (default): no table, near-black background,
     * distance fog, and the lamp/ambient/environment light falls off from the dungeon into darkness.
     */
    setSetting(setting, style) {
      settingId = setting === 'table' ? 'table' : 'carved';
      if (style && style !== styleId) { styleId = style; applyEnv(); cur = to = resolveMood(moodId, styleId); }
      table.visible = settingId === 'table';
      applyMood(cur); requestRender();
    },
    get setting() { return settingId; },
    /** Optional: the setting's outer extent ({minX,maxX,minZ,maxZ}, e.g. build.settingBounds) for the fog. */
    setSettingBounds(b) { settingBounds = b && isFinite(b.minX) ? { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ } : null; updateFog(); requestRender(); },

    /** SPEC 7.2: 'auto' | 'high' | 'medium' | 'low'. */
    setQuality(q) {
      requested = ['high', 'medium', 'low'].includes(q) ? q : 'auto';
      perf.stopProbe();
      applyQuality(requested === 'auto' ? guessQuality(renderer) : requested);
      startAutoProbe();
      requestRender();
    },
    /** Resolved level: 'high' | 'medium' | 'low'. */
    get quality() { return level; },
    get requestedQuality() { return requested; },

    /** SPEC 7.3: smoothed over about half a second of continuous frames. */
    getPerf() { return { ...perf.snapshot(level), passes: postOn ? post.passCount : 1, post: postOn }; },

    /** Post chain on/off (off = direct render with tone mapping only; for comparison). */
    setPost(on) { postOn = on !== false; applyMood(cur); requestRender(); },
    get post() { return postOn; },
    /** Tone curve of the chain: 'aces' | 'agx'. */
    setToneMapping(t) { post.setToneMapping(t); requestRender(); },
    /** Stops drawing (the loop and callbacks keep running); screenshots and tests freeze the image. */
    setPaused(on) { paused = !!on; if (!paused) requestRender(); },
    get framesDrawn() { return framesDrawn; },
    /** True once a frame went through the full chain with every lookup texture decoded. */
    get chainReady() { return framesDrawn > 0 && (!postOn || post.ready); },

    /** Effects source: the build (flames, liquids, bounds) and its style. Call after setContent. */
    setEffectsSource(build, style) { fx.setSource(build, style || styleId); requestRender(); },
    /** True when animated effects run (quality allows motion and the user has not asked for reduced motion). */
    get motion() { return fx.motion; },
    /** Override prefers-reduced-motion (tests, accessibility settings). */
    setReducedMotion(on) { fx.reducedMotion = on; requestRender(); },
    get effects() { return fx; },
    /** Pin the animation clock (seconds) for reproducible stills; null returns to real time. */
    setFixedTime(t) { fixedTime = typeof t === 'number' && isFinite(t) ? t : null; requestRender(); },

    setTurntable(on) { rig.setTurntable(on); requestRender(); },
    requestRender,
    onFrame(cb) { frameCbs.add(cb); requestRender(); return () => frameCbs.delete(cb); },

    resize() {
      const p = canvas.parentElement || canvas;
      const w = Math.max(1, p.clientWidth || canvas.clientWidth), h = Math.max(1, p.clientHeight || canvas.clientHeight);
      renderer.setPixelRatio(dprCap());
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
      post.resize();
      requestRender();
    },

    getViewState: () => rig.getViewState(),
    setViewState: v => rig.setViewState(v),
    /** Draw one frame immediately through the current pipeline (benchmarks and screenshots). */
    renderNow() { draw(0); },
    get mood() { return moodId; },
    get style() { return styleId; },
    get lightPool() { return pool; },
    get postChain() { return post; },

    dispose() {
      disposed = true; if (raf) cancelAnimationFrame(raf); raf = 0;
      ro.disconnect(); rig.dispose(); pool.dispose();
      if (content) scene.remove(content);
      table.geometry.dispose(); builtinTable.dispose(); wood.map.dispose(); wood.bump.dispose();
      key.shadow.map?.dispose(); fx.dispose(); post.dispose(); envs.dispose(); renderer.dispose();
    },
  };

  const ro = new ResizeObserver(() => api.resize());
  ro.observe(canvas.parentElement || canvas);

  const tgtTmp = new THREE.Vector3();
  const hazeTmp = new THREE.Color();
  function updateLens() {
    // near plane follows the orbit distance: depth precision for occlusion and depth of field
    const dist = camera.position.distanceTo(rig.controls.target);
    const near = Math.min(1.5, Math.max(0.05, dist * 0.03));
    if (Math.abs(camera.near - near) > 1e-3) { camera.near = near; camera.updateProjectionMatrix(); }
    // depth of field: focus on the orbit target; stronger as the view drops towards eye level
    const v = camera.getWorldDirection(tgtTmp);
    const elev = Math.asin(Math.min(1, Math.max(-1, -v.y))) * 180 / Math.PI;
    const eye = 1 - Math.min(1, Math.max(0, (elev - 12) / 18));
    const U = post.uniforms;
    U.dof.value.x = dist;
    // overview and three-quarter views stay sharp: depth of field fades in only for close orbits
    // (under about 16 inches) and towards eye level
    const close = 1 - Math.min(1, Math.max(0, (dist - 9) / 9));
    const nearK = 1 - Math.min(1, Math.max(0, (dist - 14) / 20));   // a wide low view is not the eye-level view
    U.dof.value.y = cur.dofAperture * Math.max(close, eye * nearK * 3.2);
    U.dof.value.w = Q.dof > 0 ? 1 : 0;
  }

  // Shadow maps are cached, so any change in what is shown (secret doors, toggled props, a swapped
  // dungeon) must redraw them. A visibility/instance-count signature of the content catches it
  // without the build having to tell us; the walk is a few hundred objects.
  let shadowSig = '';
  function checkShadowSig() {
    if (!content) return;
    let h = 0, n = 0;
    content.traverse(o => {
      n++;
      if (o.isMesh) {
        const vis = o.visible ? 1 : 0;
        h = (Math.imul(h, 31) + vis * 7 + (o.count | 0) + (o.castShadow ? 3 : 0)) | 0;
      }
    });
    const sig = h + ':' + n;
    if (sig !== shadowSig) { shadowSig = sig; invalidateShadows(); }
  }

  function draw(dt) {
    checkShadowSig();
    updateFog();
    const t0 = performance.now();
    renderer.info.reset();
    if (postOn) {
      updateLens();
      post.render(dt);
      perf.end(performance.now() - t0, renderer.info.render, post.scenePass.info);
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      perf.end(performance.now() - t0, renderer.info.render, null);
    }
    framesDrawn++;
  }

  function frame(ts) {
    raf = 0; if (disposed) return;
    const t = ts / 1000;
    const dt = Math.min(0.25, last ? t - last : 0.016); last = t; time = fixedTime ?? t;
    let again = false;

    if (fadeT < 1) {
      fadeT = Math.min(1, fadeT + dt / FADE_SECONDS);
      const e = fadeT * fadeT * (3 - 2 * fadeT);
      cur = lerpParams(from, to, e); applyMood(cur); again = true;
    }
    if (rig.update(dt)) again = true;
    if (pool.update(dt, time, rig.controls.target, cur, fx.motion)) again = true;
    fx.update(dt, time, cur, moodId, camera, renderer.domElement.height || 900);
    if (fx.animating) again = true;
    {
      const pp = fx.postParams(moodId), U = post.uniforms;
      hazeTmp.setRGB(pp.haze[0], pp.haze[1], pp.haze[2], THREE.SRGBColorSpace).multiplyScalar(pp.hazeLevel);
      U.hazeColor.value.set(hazeTmp.r, hazeTmp.g, hazeTmp.b);
      U.hazeAmt.value = pp.hazeAmt; U.shimmer.value = pp.shimmer; U.uTime.value = fx.time;
    }
    for (const cb of [...frameCbs]) { if (cb(fixedTime !== null ? 0 : dt, time) === true) again = true; }

    if (!paused) {
      perf.begin(ts, chain);
      draw(dt);
      perf.checkProbe();
    }
    firstFrame = false;
    chain = again;
    if (!again) perf.idle();
    // requestRender also fires from controls callbacks during this frame; the guard keeps one chain.
    if (again) requestRender();
  }

  applyQuality(level);
  _setQualityState(requested, level);
  api.resize();
  applyEnv();
  applyMood(cur);
  rig.setView('iso', false);
  startAutoProbe();
  requestRender();
  return api;
}
