// Materials for prop meshes. Paint slots are progressive painted surfaces from the paint module
// (with vertex colours so the baked shading multiplies the paint); self-lit slots are created here.
import * as THREE from 'three';
import { patchLightmap } from '../scene/lightmap.js';
import { getRecipe } from '../paint/index.js';
import { applyPaintShader, getProgressiveSurface, crystalMaterial as paintCrystal, STYLE_FX } from '../paint/materials.js';

/** Glow colour per style (pedestal gems, runes, light tint for 'style' lights). */
export const STYLE_GLOW = {
  dungeon: 0xffae4a,
  cavern: 0x8cf0a8,
  sewer: 0xb4f060,
  lava: 0xff5a14,
  ice: 0x86dcff,
  tomb: 0x46b8a8,   // faded turquoise: reads as old magic in the dark, not neon under the lamp
};

const CRYSTAL_TINT = { dungeon: 0x9ad0ff, cavern: 0xb0f0c8, sewer: 0xc0ff80, lava: 0xff8a40, ice: 0xa8e8ff, tomb: 0x7ff0e0 };

// Flat colours used when the paint module is unavailable; chosen to read like basecoated minis.
const PLACEHOLDER = {
  stone: { color: 0x8c8780, roughness: 0.95 },
  fungus: { color: 0xb09080, roughness: 0.8 },
  charred: { color: 0x1a1816, roughness: 0.95 },
  ash: { color: 0x7a7670, roughness: 0.99 },
  wood: { color: 0x7a5434, roughness: 0.9 },
  iron: { color: 0x5c5e64, roughness: 0.6, metalness: 0.35 },
  gold: { color: 0xd0a040, roughness: 0.4, metalness: 0.45 },
  bone: { color: 0xd6ccb0, roughness: 0.85 },
  cloth: { color: 0x7c2a26, roughness: 0.95 },
};
const STYLE_STONE = { dungeon: 0x8c8780, cavern: 0x7d7062, sewer: 0x76705c, lava: 0x4a4440, ice: 0xa8b8c8, tomb: 0xc4ac84 };

/** Shared time uniform for flame flicker; advance it with tickPropMaterials. */
const TIME = { value: 0 };

/** Advance the flame flicker clock (seconds). Call once per frame; cheap. */
export function tickPropMaterials(t) { TIME.value = t; }

function flameMaterial() {
  // vertex colour g encodes height along the flame (1 at base, 0.45 at tip): used for sway and heat
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 0.9, 0.5), vertexColors: true, toneMapped: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = TIME;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vFlick;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 org = vec3( 0.0 );
  #ifdef USE_INSTANCING
    org = instanceMatrix[ 3 ].xyz;
  #endif
  org += modelMatrix[ 3 ].xyz;
  float seed = dot( org, vec3( 1.37, 0.71, 2.13 ) );
  float t = clamp( ( 1.0 - color.g ) / 0.55, 0.0, 1.0 );
  float s = sin( uTime * 11.0 + seed ) * 0.6 + sin( uTime * 17.3 + seed * 1.7 ) * 0.4;
  transformed.x += s * 0.025 * t * t;
  transformed.z += cos( uTime * 9.1 + seed * 2.3 ) * 0.02 * t * t;
  transformed.y *= 1.0 + 0.08 * sin( uTime * 13.7 + seed * 3.1 ) * t;
  vFlick = 0.88 + 0.12 * sin( uTime * 23.0 + seed * 5.0 ) * sin( uTime * 7.0 + seed );
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFlick;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vFlick;');
  };
  m.customProgramCacheKey = () => 'tilecrawl-prop-flame-v1';
  m.name = 'prop:flame';
  return m;
}

function crystalMaterial(styleId) {
  const m = paintCrystal(CRYSTAL_TINT[styleId] ?? CRYSTAL_TINT.dungeon, true, true);
  m.name = 'prop:crystal';
  return m;
}

// Painted prop surfaces (v2): every paint slot is a progressive surface from the paint module
// (quick first, full resolution swapped in later) with the painted shader layer. Sculpted and
// turned props are box- or cylinder-mapped per triangle, so stone, bone, metal and fungus sample
// triplanar in world space (no projection seams, no stretched texels); wood keeps its UVs because
// the planks align their grain with them, cloth keeps them for the folds.
// slot -> recipe (string, or per style), mapping, extra shader features, environment response
const PROP_PAINT = {
  stone:   { recipe: st => `${st}.carved`, tri: 0.5, env: 0.3 },
  carved:  { recipe: st => `${st}.carved`, tri: 0.5, env: 0.3 },
  wood:    { recipe: () => 'wood', env: 0.24 },
  grainwood: { recipe: () => 'grainwood', tri: 0.5, env: 0.24 },
  iron:    { recipe: () => 'iron', tri: 0.5, env: 1.2, fx: { metal: 0.9 } },
  gold:    { recipe: () => 'gold', tri: 0.5, env: 1.4, fx: { metal: 1.0, grimeAmt: 0.1 } },
  bone:    { recipe: () => 'bone', tri: 0.5, env: 0.3 },
  cloth:   { recipe: () => 'feltcloth', env: 0.18, fx: { sheen: { amount: 0.9, color: '#ffe0d8' }, stroke: 0.05, stipple: 0.04, normal: 0.1 } },
  fungus:  { recipe: () => 'fungus', tri: 0.6, env: 0.35, fx: { sheen: { amount: 0.7, color: '#fff0e6' }, wet: 0.5, stroke: 0.06, stipple: 0.05 } },
  charred: { recipe: () => 'charred', tri: 0.6, env: 0.2, emissive: 1.6 },
  ash:     { recipe: () => 'ash', tri: 0.6, env: 0.15, fx: { stroke: 0.04, stipple: 0.08 } },
};
const PROP_SEED = 'tilecrawl-props';
const GENERIC = new Set(['wood', 'iron', 'gold', 'bone', 'cloth', 'table']);

function propPaintMaterial(slot, styleId) {
  const def = PROP_PAINT[slot];
  const recipe = getRecipe(def.recipe(styleId));
  // generic slots share the material set's surfaces (same seed), the prop-only ones have their own
  const api = getProgressiveSurface(recipe, { seed: recipe.style ? 'tilecrawl' : (GENERIC.has(recipe.id) ? 'tilecrawl-generic' : PROP_SEED) });
  const tx = api.tx;
  const m = new THREE.MeshStandardMaterial({
    map: tx.map, normalMap: tx.normalMap, normalScale: new THREE.Vector2(1, 1),
    aoMap: tx.orm, aoMapIntensity: 1, roughnessMap: tx.orm, metalnessMap: tx.orm, roughness: 1, metalness: 1,
    envMapIntensity: def.env, vertexColors: true,
  });
  if (tx.emissiveMap) { m.emissiveMap = tx.emissiveMap; m.emissive = new THREE.Color(1, 1, 1); m.emissiveIntensity = def.emissive ?? 1.5; }
  const fx = STYLE_FX[styleId] || STYLE_FX.dungeon;
  applyPaintShader(m, {
    ...fx, detailScale: [2, 2], stroke: 0.12, stipple: 0.07, normal: 0.3,
    ...(def.tri ? { triplanar: { scale: def.tri, sharp: 4 } } : {}),
    ...(def.fx || {}),
  });
  m.name = `prop:${styleId}.${slot}`;
  return m;
}

// Small props are read from three feet away; lift the dark wall-stone and wood paint a little.
const LIFT = { stone: 1.3, carved: 1.3, wood: 1.25, grainwood: 1.25, cloth: 1.1, bone: 1.0, iron: 1.1, gold: 1.0, fungus: 1.0, charred: 1.0, ash: 1.0 };

// Zenithal prime, as a hobbyist does it: dark grey sprayed from below, light grey from above, so the
// unpainted figure reads its own forms under any light. Multiplies the baked vertex shading.
function zenithalPrimer() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.0, vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vZenN;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
{
  vec3 zn = objectNormal;
  #ifdef USE_INSTANCING
    zn = mat3( instanceMatrix ) * zn;
  #endif
  vZenN = normalize( mat3( modelMatrix ) * zn );
}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vZenN;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float up = smoothstep( -0.9, 0.95, normalize( vZenN ).y );
  vec3 prime = mix( vec3( 0.022, 0.024, 0.027 ), vec3( 0.27, 0.275, 0.285 ), up * up * ( 3.0 - 2.0 * up ) );
  diffuseColor.rgb *= prime;
}`);
    patchLightmap(shader);
  };
  m.customProgramCacheKey = () => 'tilecrawl-prop-primer-zenithal-v1';
  m.name = 'prop:primer';
  return m;
}

const CACHE = new Map();

/**
 * Materials for every prop slot. materialSet may be null (placeholders). Cached per set+style.
 * @returns {Record<string, THREE.Material>}
 */
export function createPropMaterials(materialSet, styleId = 'dungeon') {
  const key = materialSet || 'none';
  let perSet = CACHE.get(key);
  if (!perSet) { perSet = new Map(); CACHE.set(key, perSet); }
  if (perSet.has(styleId)) return perSet.get(styleId);

  const glow = new THREE.Color(STYLE_GLOW[styleId] ?? STYLE_GLOW.dungeon);
  const mats = {};
  for (const slot of Object.keys(PROP_PAINT)) {
    if (materialSet) {
      try { mats[slot] = propPaintMaterial(slot, styleId); mats[slot].color.multiplyScalar(LIFT[slot] ?? 1); continue; }
      catch (e) { console.error('prop material ' + slot, e); }
    }
    const p = PLACEHOLDER[slot] || PLACEHOLDER.stone;
    mats[slot] = new THREE.MeshStandardMaterial({ ...p, color: slot === 'stone' || slot === 'carved' ? (STYLE_STONE[styleId] ?? p.color) : p.color, vertexColors: true });
    mats[slot].name = 'prop:' + slot;
  }
  mats.glow = new THREE.MeshStandardMaterial({ color: glow.clone().multiplyScalar(0.35), emissive: glow, emissiveIntensity: 2.2, roughness: 0.5, vertexColors: true });
  mats.glow.name = 'prop:glow';
  mats.flame = flameMaterial();
  mats.crystal = crystalMaterial(styleId);
  mats.base = new THREE.MeshStandardMaterial({ color: 0x0e0f11, roughness: 0.32, metalness: 0.0, vertexColors: true });
  mats.base.name = 'prop:base';
  mats.primer = zenithalPrimer();
  mats.base.onBeforeCompile = (shader) => patchLightmap(shader);
  mats.base.customProgramCacheKey = () => 'tilecrawl-prop-base-v1';
  perSet.set(styleId, mats);
  return mats;
}
