// three.js side of the paint pipeline: turns Surfaces into textures and MeshStandardMaterials with
// the painted shader layer (src/paint/shader.js).
//
// Resolution without the wait: every surface is first made at a quick low resolution (in the worker
// pool, src/paint/pool.js) so the first dungeon appears at once, then remade at the full resolution
// for the current quality level in the background and swapped into the same texture objects, one
// surface at a time. The atlas layout does not depend on the resolution (gutter = cell / 16), so
// geometry built from the quick surface stays correct, and the sculpt layout is the same at both
// resolutions (same stones, same picked colours: test/paint.test.mjs checks it).
import * as THREE from 'three';
import { generateSurface, generateDetailTexture, assembleSurface, surfaceLayout, getRecipe, STRUCT_SLOTS, GENERIC_SLOTS } from './index.js';
import { getPool } from './pool.js';
import { patchPaintShader } from './shader.js';
import { patchLightmap } from '../scene/lightmap.js';
import { getQuality, onQualityChange } from '../scene/quality.js';

const SET_CACHE = new Map();
let DETAIL = null;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Per-style shader parameters: world-space tint drift, grime and the style's glow colour.
export const STYLE_FX = {
  dungeon: { warm: '#ffe2c0', cool: '#c8d4e8', tint: 0.09, hue: 0.5, grime: '#2a2620', grimeAmt: 0.3, glow: '#ffae4a', crystal: '#9ad0ff' },
  cavern:  { warm: '#ffd8a8', cool: '#c8d8c0', tint: 0.1, hue: 0.6, grime: '#262016', grimeAmt: 0.35, glow: '#8cf0a8', crystal: '#b0f0c8' },
  sewer:   { warm: '#ffd8b0', cool: '#c8d8b8', tint: 0.1, hue: 0.55, grime: '#1e2010', grimeAmt: 0.4, glow: '#b4f060', crystal: '#c0ff80' },
  lava:    { warm: '#ffc8a0', cool: '#c8c8d0', tint: 0.08, hue: 0.45, grime: '#100806', grimeAmt: 0.25, glow: '#ff5a14', crystal: '#ff8a40' },
  ice:     { warm: '#e8f0ff', cool: '#b8d8f8', tint: 0.08, hue: 0.6, grime: '#18283a', grimeAmt: 0.2, glow: '#86dcff', crystal: '#a8e8ff' },
  tomb:    { warm: '#ffe0b0', cool: '#e8d8c0', tint: 0.08, hue: 0.5, grime: '#3a2814', grimeAmt: 0.3, glow: '#58e8d4', crystal: '#7ff0e0' },
};

// Environment (image-based light) response per material family. The ORM roughness map keeps matte
// paint matte; these scale how much of the generated environment each family takes.
const STYLE_ENV_RESPONSE = { dungeon: 0.32, cavern: 0.45, sewer: 0.55, lava: 0.3, ice: 0.75, tomb: 0.28 };
const GENERIC_ENV = { iron: 1.2, gold: 1.4, stone: 0.3, wood: 0.24, bone: 0.3, cloth: 0.18 };
function structEnv(styleId, slot) {
  const k = STYLE_ENV_RESPONSE[styleId] ?? 0.32;
  return slot === 'liquidBed' ? Math.max(0.5, k) : slot === 'trim' ? k * 1.1 : k;
}

// ---------------------------------------------------------------------------------------------
// Resolution per quality level. `quick` is the first pass (seconds matter, sharpness does not).
// Cells are multiples of 16 so atlas gutters stay exactly 1/16 of a cell at every size.
export const RESOLUTION = {
  high:   { atlas: 512, trim: 384, minor: 256, prop: 256, carved: 384, ground: 384, table: 256 },
  medium: { atlas: 320, trim: 256, minor: 192, prop: 192, carved: 256, ground: 256, table: 256 },
  low:    { atlas: 224, trim: 224, minor: 160, prop: 128, carved: 160, ground: 256, table: 256 },
};
const QUICK = { atlas: 128, trim: 64, minor: 64, prop: 64, carved: 64, ground: 64, table: 64 };
const CLASS_OF_SLOT = { floor: 'atlas', wall: 'atlas', trim: 'trim', riser: 'minor', liquidBed: 'minor', stone: 'minor', table: 'table' };
export function resolutionClass(recipe) {
  if (recipe.atlas) return 'atlas';
  if (CLASS_OF_SLOT[recipe.slot]) return CLASS_OF_SLOT[recipe.slot];
  if (/^(ground|groundA|cliff)$/.test(recipe.slot)) return 'ground';
  if (/carved/i.test(recipe.slot)) return 'carved';
  return 'prop';
}
const PRIO = { floor: 0, wall: 0, trim: 1, ground: 2, groundA: 2, riser: 3, stone: 3, cliff: 4, liquidBed: 4 };

// Timeline of the paint work on this page (ms since navigation), for the report and the evidence.
export const PAINT_TIMES = { firstRequest: null, quickDone: null, sharp: null, pendingFull: 0 };
let sharpWaiters = [];
function noteSharp() {
  if (PAINT_TIMES.pendingFull > 0) return;
  PAINT_TIMES.sharp = now();
  const w = sharpWaiters; sharpWaiters = [];
  for (const r of w) r(PAINT_TIMES);
}
/** Resolves when every surface requested so far is at full resolution (and swapped in). */
export function whenSharp() {
  if (PAINT_TIMES.firstRequest != null && PAINT_TIMES.pendingFull === 0 && !SWAPS.length) return Promise.resolve(PAINT_TIMES);
  return new Promise(r => sharpWaiters.push(r));
}
// Start the pool as soon as the paint module loads (the app imports it at startup): workers load
// and warm their JIT on a throwaway cell while the main thread builds the first layout.
if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
  try { getPool().warmUp(['dungeon.floor', 'dungeon.wall', 'cavern.floor', 'iron'].map(plainRecipeOf)); } catch (e) { /* the pool falls back by itself */ }
}
function plainRecipeOf(id) { try { return JSON.parse(JSON.stringify(getRecipe(id))); } catch (e) { return id; } }

// a read-only handle for checks and the dev pages (no behaviour hangs on it)
if (typeof globalThis !== 'undefined') globalThis.__tcPaint = { times: PAINT_TIMES, pool: () => paintPoolStats(), whenSharp: () => whenSharp(), memory: () => textureMemory() };

/** Pool statistics: workers in use, jobs run in workers and on the main thread, fallback reason. */
export function paintPoolStats() { const p = getPool(); return { ...p.stats, size: p.size, usingWorkers: p.usingWorkers, pending: p.pending }; }

// ---------------------------------------------------------------------------------------------
function u8(a) { return new Uint8Array(a.buffer, a.byteOffset, a.byteLength); }

function dataTexture(arr, w, h, { srgb = false, repeat = false } = {}) {
  const t = new THREE.DataTexture(u8(arr), w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

/** Swap new pixels into an existing texture. The GPU copy is freed and reallocated at the new size. */
function replaceTexture(t, arr, w, h) {
  t.image = { data: u8(arr), width: w, height: h };
  t.dispose();
  t.needsUpdate = true;
}

export function getDetailTexture() {
  if (!DETAIL) {
    const d = generateDetailTexture(256);
    DETAIL = dataTexture(d.data, d.size, d.size, { repeat: true });
  }
  return DETAIL;
}

function surfaceTextures(s) {
  const repeat = s.tileable;
  const tx = {
    map: dataTexture(s.albedo, s.width, s.heightPx, { srgb: true, repeat }),
    normalMap: dataTexture(s.normal, s.width, s.heightPx, { repeat }),
    orm: dataTexture(s.orm, s.width, s.heightPx, { repeat }),
  };
  if (s.emissive) tx.emissiveMap = dataTexture(s.emissive, s.width, s.heightPx, { srgb: true, repeat });
  return tx;
}

// ---------------------------------------------------------------------------------------------
// Progressive surfaces, shared by every user of the same recipe + seed (material sets, the ground,
// props). The Surface object and its textures keep their identity across the upgrade.
const PROG = new Map();
const SWAPS = [];
let swapTimer = null;

function progKey(recipe, seed) { return recipe.id + '|' + seed; }

function cellsFor(recipe, cell) {
  const L = surfaceLayout(recipe, { cell });
  return L.nv;
}

function runCells(recipe, opts, prio) {
  const nv = cellsFor(recipe, opts.cell);
  const pool = getPool();
  // atlases split per cell so the pool can work on them side by side
  if (nv > 1) return Promise.all(Array.from({ length: nv }, (_, v) => pool.run(recipe, opts, [v], prio))).then(a => a.flat());
  return pool.run(recipe, opts, null, prio);
}

function plainRecipe(recipe) {
  // workers receive the recipe itself (runtime-registered recipes have no id they could look up)
  return JSON.parse(JSON.stringify(recipe));
}

/**
 * The progressive surface for a recipe: { surface, tx, level, full: Promise, onUpgrade(cb) }.
 * Synchronous: if the quick pass has not arrived from the pool yet it is made here, on the spot.
 */
export function getProgressiveSurface(recipeOrId, { seed = 'tilecrawl', quality = getQuality() } = {}) {
  const e = progressiveEntry(recipeOrId, seed, quality);
  ensureQuickSync(e);
  scheduleFull(e);
  return e.api;
}

/** Ask for the quick pass in the pool without blocking; resolves to the entry's api. */
export function prefetchSurface(recipeOrId, { seed = 'tilecrawl', quality = getQuality() } = {}) {
  const e = progressiveEntry(recipeOrId, seed, quality);
  return requestQuick(e).then(() => e.api);
}

function progressiveEntry(recipeOrId, seed, quality) {
  const recipe = typeof recipeOrId === 'string' ? getRecipe(recipeOrId) : recipeOrId;
  const key = progKey(recipe, seed);
  let e = PROG.get(key);
  if (e) return e;
  if (PAINT_TIMES.firstRequest == null) PAINT_TIMES.firstRequest = now();
  const klass = resolutionClass(recipe);
  const res = RESOLUTION[quality] || RESOLUTION.high;
  e = {
    key, recipe, wire: plainRecipe(recipe), seed, klass,
    fullCell: res[klass], quickCell: Math.min(QUICK[klass], res[klass]),
    surface: null, tx: null, level: 'none', quickP: null, fullP: null, fullDone: false, listeners: new Set(),
    prio: PRIO[recipe.slot] ?? 6, ms: { quick: 0, full: 0 },
  };
  e.api = {
    get surface() { return e.surface; },
    get tx() { return e.tx; },
    get level() { return e.level; },
    onUpgrade(cb) { e.listeners.add(cb); return () => e.listeners.delete(cb); },
    get full() { scheduleFull(e); return e.fullP; },
    ms: e.ms,
  };
  PROG.set(key, e);
  return e;
}

function adoptQuick(e, surface) {
  if (e.surface) return;
  e.surface = surface;
  e.surface.resolution = 'quick';
  e.tx = surfaceTextures(surface);
  e.level = 'quick';
}

function requestQuick(e) {
  if (e.surface) return Promise.resolve(e);
  if (!e.quickP) {
    const t0 = now();
    const opts = { seed: e.seed, cell: e.quickCell };
    e.quickP = runCells(e.wire, opts, -1 + e.prio * 0.01).then(cells => {
      if (!e.surface) { adoptQuick(e, assembleSurface(e.wire, opts, cells)); e.ms.quick = now() - t0; }
      return e;
    });
  }
  return e.quickP;
}

function ensureQuickSync(e) {
  if (e.surface) return;
  const t0 = now();
  adoptQuick(e, generateSurface(e.wire, { seed: e.seed, cell: e.quickCell }));
  e.ms.quick = now() - t0;
}

function scheduleFull(e) {
  if (e.fullP) return e.fullP;
  if (e.fullCell <= e.quickCell) {
    e.fullP = (e.surface ? Promise.resolve() : requestQuick(e)).then(() => { e.level = 'full'; e.fullDone = true; if (e.surface) e.surface.resolution = 'full'; return e.api; });
    return e.fullP;
  }
  PAINT_TIMES.pendingFull++;
  const t0 = now();
  const opts = { seed: e.seed, cell: e.fullCell };
  e.fullP = runCells(e.wire, opts, 10 + e.prio)
    .then(cells => new Promise(resolve => {
      const full = assembleSurface(e.wire, opts, cells);
      e.ms.full = now() - t0;
      SWAPS.push({ e, full, resolve });
      pumpSwaps();
    }))
    .catch(err => { console.error('paint: full-resolution pass failed for ' + e.key, err); PAINT_TIMES.pendingFull--; noteSharp(); return e.api; });
  return e.fullP;
}

// One surface per tick: a large texture upload (and its mipmaps) is the only main-thread cost of
// the upgrade, and spreading them keeps it from showing as a hitch.
function pumpSwaps() {
  if (swapTimer || !SWAPS.length) return;
  swapTimer = setTimeout(() => {
    swapTimer = null;
    const job = SWAPS.shift();
    if (job) applyFull(job);
    pumpSwaps();
  }, 24);
}

function applyFull({ e, full, resolve }) {
  if (!e.surface) adoptQuick(e, full);
  else {
    const keep = e.surface;
    Object.assign(keep, full);
    const s = keep;
    replaceTexture(e.tx.map, s.albedo, s.width, s.heightPx);
    replaceTexture(e.tx.normalMap, s.normal, s.width, s.heightPx);
    replaceTexture(e.tx.orm, s.orm, s.width, s.heightPx);
    if (e.tx.emissiveMap && s.emissive) replaceTexture(e.tx.emissiveMap, s.emissive, s.width, s.heightPx);
  }
  e.surface.resolution = 'full';
  e.level = 'full';
  e.fullDone = true;
  for (const cb of e.listeners) { try { cb(e.surface, e.tx); } catch (err) { console.error(err); } }
  PAINT_TIMES.pendingFull--;
  resolve(e.api);
  noteSharp();
}

// ---------------------------------------------------------------------------------------------
// Materials

function hide(obj, k, v) { Object.defineProperty(obj, k, { value: v, enumerable: false, configurable: true, writable: true }); return v; }

const PATCHED = new Set();   // materials whose features depend on the quality level
/** Development switches (dev/paint.html): { noPom, noTri, noFx }. */
export const PAINT_DEBUG = {};
onQualityChange(() => { for (const m of PATCHED) m.needsUpdate = true; });

/**
 * Patch a MeshStandardMaterial with the painted layer. params (all optional except detailScale):
 * stroke, stipple, normal, warm, cool, tint, hue, grimeAmt, worldFreq, grime;
 * pom: { atlas: [cols, rows, gutterFrac] | null, scale: [u, v] (uv offset per unit depth), shadow }
 * triplanar: { scale (uv per world inch), sharp } · blend: { mapB, normalB, ormB, emisB, xf }
 * wet (coat strength) · ice: { amount, depth, absorb, deep } · metal (edge amount) · sheen: { amount, color }.
 * Features are switched per quality level when the program compiles.
 */
export function applyPaintShader(material, params) {
  const u = {
    tcDetail: { value: getDetailTexture() },
    tcDetailScale: { value: new THREE.Vector2(params.detailScale[0], params.detailScale[1]) },
    tcDetailAmt: { value: new THREE.Vector4(params.stroke ?? 0.12, params.stipple ?? 0.07, params.normal ?? 0.3, 0) },
    tcWarm: { value: new THREE.Color(params.warm ?? '#ffffff') },
    tcCool: { value: new THREE.Color(params.cool ?? '#ffffff') },
    tcTint: { value: new THREE.Vector4(params.tint ?? 0.08, params.hue ?? 0.5, params.grimeAmt ?? 0.3, params.worldFreq ?? 0.22) },
    tcGrime: { value: new THREE.Color(params.grime ?? '#303030') },
    tcPomA: { value: new THREE.Vector4(1, 1, 0, 1) },
    tcPomB: { value: new THREE.Vector4(0, 0, 16, 0.6) },
    tcTri: { value: new THREE.Vector4(params.triplanar?.scale ?? 0.5, params.triplanar?.sharp ?? 4, 0, 0) },
    tcFx: { value: new THREE.Vector4(params.wet ?? 0, params.ice?.amount ?? 0, params.metal ?? 0, params.sheen?.amount ?? 0) },
    tcIceA: { value: new THREE.Vector4(params.ice?.depth ?? 0.02, params.ice?.absorb ?? 1.2, 0, 0) },
    tcIceDeep: { value: new THREE.Color(params.ice?.deep ?? '#1c5a78') },
    tcSheenCol: { value: new THREE.Color(params.sheen?.color ?? '#ffffff') },
  };
  if (params.pom) {
    const a = params.pom.atlas;
    if (a) u.tcPomA.value.set(a[0], a[1], a[2], 1);
    u.tcPomB.value.set(params.pom.scale[0], params.pom.scale[1], 16, params.pom.shadow ?? 0.6);
  }
  if (params.blend) {
    const b = params.blend;
    Object.assign(u, { tcMapB: { value: b.mapB }, tcNormalB: { value: b.normalB }, tcOrmB: { value: b.ormB }, tcBXf: { value: b.xf } });
    if (b.emisB) u.tcEmisB = { value: b.emisB };
  }
  const feats = { pom: !!params.pom, atlas: !!params.pom?.atlas, tri: !!params.triplanar, blend: !!params.blend, emisB: !!params.blend?.emisB,
    wet: (params.wet ?? 0) > 0, ice: (params.ice?.amount ?? 0) > 0, metal: (params.metal ?? 0) > 0, sheen: (params.sheen?.amount ?? 0) > 0 };
  // non-enumerable: Material.clone() deep-copies userData through JSON, which would serialise
  // every texture's pixels; derived materials share these through the onBeforeCompile closure
  hide(material.userData, 'tcUniforms', u);
  hide(material.userData, 'tcFeatures', feats);
  const definesFor = (renderer) => {
    const q = getQuality();
    const gl2 = !renderer || renderer.capabilities?.isWebGL2 !== false;
    const hi = q === 'high', med = q === 'medium';
    const pomSteps = hi ? 28 : 14;
    u.tcPomB.value.z = pomSteps;
    return {
      TC_ATLAS: feats.atlas && gl2 && (hi || med),
      TC_POM: feats.pom && gl2 && (hi || med) && !feats.tri && !PAINT_DEBUG.noPom,
      TC_POM_SHADOW: feats.pom && gl2 && hi && !feats.tri && !PAINT_DEBUG.noPom,
      TC_TRI: feats.tri,
      TC_TRI_ONE: feats.tri && q === 'low',
      TC_BLEND: feats.blend,
      TC_EMIS_B: feats.blend && feats.emisB,
      TC_WET: feats.wet && !(q === 'low'),
      TC_ICE: feats.ice && gl2 && !feats.tri,
      TC_METAL: feats.metal,
      TC_SHEEN: feats.sheen,
    };
  };
  const extra = material.userData.tcExtraPatches || hide(material.userData, 'tcExtraPatches', []);
  material.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, u);
    patchPaintShader(shader, definesFor(renderer));
    patchLightmap(shader, 'vTcWorld');
    for (const f of extra) f(shader, renderer);
  };
  material.customProgramCacheKey = () => {
    const d = definesFor(null);
    return 'tilecrawl-paint-v3|' + Object.keys(d).filter(k => d[k]).join(',') + '|' + extra.map(f => f.tcKey || 'x').join(',');
  };
  PATCHED.add(material);
  return material;
}

/**
 * Add a further shader patch that runs after the paint layer (anchors on the `// <tc:...-end>`
 * markers). key: a short stable string for the program cache. Clones made with Material.clone()
 * keep the hook only if the caller copies onBeforeCompile (the paint helpers do).
 */
export function addPaintPatch(material, key, fn) {
  fn.tcKey = key;
  (material.userData.tcExtraPatches || hide(material.userData, 'tcExtraPatches', [])).push(fn);
  return material;
}

/** Atlas-aware parallax parameters for a surface (uv offset per unit depth, cell layout). */
export function pomParams(surface, amount = 0.75) {
  const r = surface.relief * amount;
  if (surface.tileable) return { atlas: null, scale: [r / 2, r / 2] };
  const span = surface.cell + 2 * surface.gutter;
  return { atlas: [surface.cols, surface.rows, surface.gutter / span], scale: [r * surface.cell / (2 * surface.width), r * surface.cell / (2 * surface.heightPx)] };
}

function makeMaterial(surface, tx, fx, opts = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: tx.map, normalMap: tx.normalMap, normalScale: new THREE.Vector2(opts.normalScale ?? 1, opts.normalScale ?? 1),
    aoMap: tx.orm, aoMapIntensity: 1, roughnessMap: tx.orm, metalnessMap: tx.orm, roughness: 1, metalness: 1,
    envMapIntensity: opts.envMapIntensity ?? 0.35,
  });
  if (tx.emissiveMap) { m.emissiveMap = tx.emissiveMap; m.emissive = new THREE.Color(1, 1, 1); m.emissiveIntensity = opts.emissiveIntensity ?? 2.2; }
  // detail repeats: one detail tile per inch of table, whatever the atlas layout
  const ds = surface.tileable ? [2, 2] : [2 * surface.width / surface.cell, 2 * surface.heightPx / surface.cell];
  const params = { ...fx, detailScale: ds, ...opts.shader };
  if (opts.pom) params.pom = pomParams(surface, opts.pom);
  applyPaintShader(m, params);
  m.name = `tc:${surface.id}`;
  return m;
}

/** Keep a material's surface-dependent uniforms right after its surface is upgraded. */
function followUpgrades(api, material, pomAmount) {
  if (!pomAmount) return;
  api.onUpgrade(surface => {
    const p = pomParams(surface, pomAmount);
    const u = material.userData.tcUniforms;
    u.tcPomB.value.x = p.scale[0]; u.tcPomB.value.y = p.scale[1];
    if (p.atlas) u.tcPomA.value.set(p.atlas[0], p.atlas[1], p.atlas[2], 1);
  });
}

// Shading features per structural slot and style: parallax on everything sculpted and UV-mapped,
// triplanar on the cave styles' tileable rock (posts, boulders, lumps), wet coats where the paint
// has damp, ice fresnel and depth in the ice cave.
const CAVES = new Set(['cavern', 'lava', 'ice']);
function structFeatures(styleId, slot) {
  const f = { shader: {} };
  if (slot === 'floor' || slot === 'wall') f.pom = slot === 'floor' ? 0.42 : 0.36;
  else if (slot === 'liquidBed') f.pom = 0.35;   // risers are thin strips seen edge-on: no parallax
  if (slot === 'trim' && CAVES.has(styleId)) f.shader.triplanar = { scale: 0.5, sharp: 5 };
  else if (slot === 'trim' || slot === 'stone') f.pom = 0.35;
  if (styleId === 'sewer') f.shader.wet = slot === 'wall' ? 1 : 0.8;
  if (styleId === 'cavern') f.shader.wet = 0.5;
  if (styleId === 'ice') f.shader.ice = { amount: 1, depth: slot === 'floor' ? 0.035 : 0.025, absorb: 1.4, deep: '#1d5874' };
  return f;
}

export const SHADER_BY_SLOT = {
  floor: { stroke: 0.12, stipple: 0.07, normal: 0.3 },
  wall: { stroke: 0.12, stipple: 0.07, normal: 0.3 },
  table: { stroke: 0.03, stipple: 0.05, normal: 0.15, tint: 0.05, hue: 0.0, grimeAmt: 0.0, worldFreq: 0.08 },
  iron: { stroke: 0.05, stipple: 0.04, normal: 0.2, metal: 0.9, triplanar: { scale: 0.5, sharp: 4 } },
  gold: { stroke: 0.04, stipple: 0.03, normal: 0.15, grimeAmt: 0.1, metal: 1.0, triplanar: { scale: 0.5, sharp: 4 } },
  cloth: { stroke: 0.04, stipple: 0.03, normal: 0.1, sheen: { amount: 0.8, color: '#ffe8e0' } },
  bone: { triplanar: { scale: 0.5, sharp: 4 } },
};

/**
 * createMaterialSet(styleId) -> { style, slots: { floor, wall, trim, riser, liquidBed, stone,
 * wood, iron, gold, bone, cloth, table, glow, flame, crystal, base, primer }, timings, warm(),
 * sharp, status(), dispose() }
 * Each slot is { surface, material }; the extra prop slots (glow..primer) have surface null.
 * warm(names) gets the quick pass of those slots from the worker pool (in parallel) and resolves;
 * the full-resolution pass then runs in the background and is swapped in place (set.sharp resolves
 * when every slot of the set is full). Reading a slot before warm() makes its quick pass on the spot.
 * timings[slot] is the ms the main thread spent creating the slot.
 */
export function createMaterialSet(styleId, { seed = 'tilecrawl' } = {}) {
  const key = `${styleId}|${seed}`;
  const hit = SET_CACHE.get(key);
  if (hit) return hit;
  const fx = STYLE_FX[styleId] || STYLE_FX.dungeon;
  const slots = {};
  const owned = [];
  const timings = {};
  const apis = {};
  const quality = getQuality();
  const progFor = (slot) => {
    if (apis[slot]) return apis[slot];
    const recipe = GENERIC_SLOTS.includes(slot) ? getRecipe(slot) : getRecipe(`${styleId}.${slot}`);
    const s = GENERIC_SLOTS.includes(slot) ? 'tilecrawl-generic' : seed;
    apis[slot] = { recipe, seed: s };
    return apis[slot];
  };
  const makers = {};
  for (const slot of STRUCT_SLOTS) makers[slot] = () => {
    const p = progFor(slot);
    const api = getProgressiveSurface(p.recipe, { seed: p.seed, quality });
    const f = structFeatures(styleId, slot);
    const material = makeMaterial(api.surface, api.tx, fx, { shader: { ...SHADER_BY_SLOT[slot], ...f.shader }, pom: f.pom,
      emissiveIntensity: slot === 'liquidBed' ? 3 : 2.2, envMapIntensity: structEnv(styleId, slot) });
    followUpgrades(api, material, f.pom);
    owned.push(material);
    return { surface: api.surface, material };
  };
  for (const slot of GENERIC_SLOTS) makers[slot] = () => {
    const p = progFor(slot);
    const api = getProgressiveSurface(p.recipe, { seed: p.seed, quality });
    const material = makeMaterial(api.surface, api.tx, fx, { shader: SHADER_BY_SLOT[slot], envMapIntensity: GENERIC_ENV[slot] ?? 0.3 });
    owned.push(material);
    return { surface: api.surface, material };
  };
  const glowC = new THREE.Color(fx.glow), crystalC = new THREE.Color(fx.crystal);
  const extra = {
    glow: () => new THREE.MeshStandardMaterial({ color: glowC.clone().multiplyScalar(0.4), emissive: glowC, emissiveIntensity: 2.5, roughness: 0.6 }),
    flame: () => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb24a').multiplyScalar(2.2), toneMapped: true }),
    crystal: () => crystalMaterial(crystalC, false),
    base: () => new THREE.MeshStandardMaterial({ color: '#111214', roughness: 0.55 }),
    primer: () => new THREE.MeshStandardMaterial({ color: '#7d8084', roughness: 0.75 }),
  };
  for (const k in extra) makers[k] = () => { const m = extra[k](); m.name = `tc:${styleId}.${k}`; owned.push(m); return { surface: null, material: m }; };
  for (const name of Object.keys(makers)) {
    Object.defineProperty(slots, name, {
      enumerable: true, configurable: true,
      get() {
        const t0 = now();
        const v = makers[name]();
        timings[name] = now() - t0;
        Object.defineProperty(slots, name, { value: v, enumerable: true, configurable: true, writable: false });
        return v;
      },
    });
  }
  const pending = () => Object.keys(makers).filter(n => !(n in timings));
  const surfaceSlots = () => [...STRUCT_SLOTS, ...GENERIC_SLOTS];

  const set = {
    style: styleId, slots, timings, quality,
    /**
     * Quick pass of the named slots (default: all) from the pool, in parallel; then create their
     * materials. Also prefetches the carved-ground surfaces of the style.
     */
    warm(names = pending()) {
      const want = names.filter(n => !(n in timings));
      const jobs = want.filter(n => surfaceSlots().includes(n)).map(n => { const p = progFor(n); return prefetchSurface(p.recipe, { seed: p.seed, quality }); });
      // the carved ground and the prop surfaces will be asked for right after: start them now
      for (const g of ['groundA', 'ground', 'cliff', 'carved', 'feltcloth', 'fungus', 'charred', 'ash', 'iron', 'gold', 'bone', 'wood']) {
        const id = ['feltcloth', 'fungus', 'charred', 'ash', 'iron', 'gold', 'bone', 'wood'].includes(g) ? g : `${styleId}.${g}`;
        const sd = id.includes('.') ? seed : (GENERIC_SLOTS.includes(id) ? 'tilecrawl-generic' : 'tilecrawl-props');
        try { jobs.push(prefetchSurface(getRecipe(id), { seed: sd, quality }).catch(() => null)); } catch (e) { /* no such recipe */ }
      }
      return Promise.all(jobs).then(() => {
        for (const n of want) void slots[n];
        if (PAINT_TIMES.quickDone == null) PAINT_TIMES.quickDone = now();
        return set;
      });
    },
    /** Promise: every created surface slot of this set is at full resolution. */
    get sharp() {
      return Promise.all(surfaceSlots().filter(n => n in timings).map(n => {
        const p = progFor(n); return PROG.get(progKey(p.recipe, p.seed))?.api.full;
      }));
    },
    status() {
      const out = {};
      for (const n of surfaceSlots()) {
        const p = progFor(n); const e = PROG.get(progKey(p.recipe, p.seed));
        out[n] = e ? { level: e.level, quickCell: e.quickCell, fullCell: e.fullCell, quickMs: e.ms.quick | 0, fullMs: e.ms.full | 0 } : null;
      }
      return out;
    },
    dispose() {
      for (const o of owned) { o.dispose(); PATCHED.delete(o); }
      SET_CACHE.delete(key);
    },
  };
  SET_CACHE.set(key, set);
  return set;
}

/**
 * Crystal and ice-like solids without an extra scene pass: fresnel-weighted environment, colour that
 * deepens with the path through the body (dark and saturated face-on, bright at the rim) and faint
 * internal glints from a view-dependent hash.
 */
export function crystalMaterial(tint, vertexColors = true, flatShading = true) {
  const c = new THREE.Color(tint);
  const m = new THREE.MeshStandardMaterial({
    color: c.clone().multiplyScalar(0.45), emissive: c, emissiveIntensity: 0.35,
    roughness: 0.08, metalness: 0.05, flatShading, vertexColors, envMapIntensity: 1.6,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tcTintC = { value: c };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 tcTintC;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  vec3 vd = normalize( vViewPosition );
  float ndv = abs( dot( vd, normal ) );
  float fr = 1.0 - ndv;
  // path length through the body grows face-on: deeper, more saturated colour there
  vec3 thick = pow( tcTintC, vec3( 1.0 + 1.5 * ndv ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, thick * 0.5, 0.5 );
  float gl = fract( sin( dot( floor( ( vd.xy + normal.xy * 3.0 ) * 18.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
  totalEmissiveRadiance *= 0.45 + 1.8 * fr * fr + 1.2 * step( 0.985, gl );
}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  float fr = 1.0 - abs( dot( normalize( vViewPosition ), normal ) );
  reflectedLight.indirectSpecular *= 0.6 + 2.6 * fr * fr * fr;
}`);
    patchLightmap(shader);
  };
  m.customProgramCacheKey = () => 'tilecrawl-crystal-v2';
  return m;
}

/** Textures in use, by quality level, in bytes (GPU, with mipmaps): for the report and the dev page. */
export function textureMemory() {
  let bytes = 0;
  for (const e of PROG.values()) {
    if (!e.surface) continue;
    const n = e.surface.width * e.surface.heightPx * 4 * (e.surface.emissive ? 4 : 3);
    bytes += n * 4 / 3;
  }
  return bytes;
}
