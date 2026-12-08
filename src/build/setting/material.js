// The painted material of the carved rock: the style's `ground` recipe run through the same sculpt
// and paint pipeline as every other surface, wrapped in a MeshStandardMaterial with the shared
// painted-detail shader layer (brush strokes, stipple, world tint and grime, baked torch light).
import * as THREE from 'three';
const LIGHTS_BEGIN = THREE.ShaderChunk.lights_fragment_begin;
import { getProgressiveSurface, applyPaintShader, addPaintPatch } from '../../paint/materials.js';
import { getRecipe } from '../../paint/index.js';

export const GROUND_UV = 0.25;   // 1 UV unit = 4 inches: bedrock plates read larger than floor stones

// world drift and grime per style, matched to the structural materials of each style
const FX = {
  dungeon: { warm: '#ffe2c0', cool: '#c8d4e8', tint: 0.12, hue: 0.5, grime: '#1e1c18', grimeAmt: 0.35 },
  cavern: { warm: '#ffd8a8', cool: '#c8d8c0', tint: 0.12, hue: 0.6, grime: '#221c12', grimeAmt: 0.4 },
  sewer: { warm: '#ffd8b0', cool: '#c8d8b8', tint: 0.12, hue: 0.55, grime: '#1a1c0c', grimeAmt: 0.45 },
  lava: { warm: '#ffc8a0', cool: '#c8c8d0', tint: 0.1, hue: 0.45, grime: '#0c0604', grimeAmt: 0.3 },
  ice: { warm: '#e8f0ff', cool: '#b8d8f8', tint: 0.08, hue: 0.6, grime: '#5a6a80', grimeAmt: 0.1 },
  tomb: { warm: '#ffe0b0', cool: '#e8d8c0', tint: 0.1, hue: 0.5, grime: '#5a4024', grimeAmt: 0.15 },
};

const CACHE = new Map();
// inches covered by one cell of each surface: the bare sweeps are broad, the broken pieces small
const SPAN_A = { dungeon: 9, cavern: 9, sewer: 7, lava: 8, ice: 10, tomb: 10 };
const SPAN_B = { dungeon: 3.2, cavern: 3.6, sewer: 3, lava: 3.4, ice: 7, tomb: 7 };
const SPAN_CLIFF = 9;
const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

/**
 * Ground material for a style, generated once and cached: two painted surfaces in one material.
 * `<style>.groundA` (bare sweeps) is the primary map set; `<style>.ground` (broken pieces, scree,
 * drift or ice) is blended in per fragment by the vertex attribute `aMix` (computed from a
 * world-space mask, slope and height in field.js), sharpened by the second surface's own value so the
 * transition breaks along its pieces instead of fading. The second surface is sampled at its own
 * scale and rotated 37 degrees, so the two patterns never line up. Both are sampled triplanar in
 * world space (one dominant projection at low quality), so slopes, ledges and rubble have no
 * stretched texels or projection seams. Surfaces are progressive (quick first, full later).
 * @returns {{ surfaces, material: THREE.MeshStandardMaterial, ms: number }}
 */
export function getGroundMaterial(style, seed = 'tilecrawl') {
  const key = style + '|' + seed;
  if (CACHE.has(key)) return CACHE.get(key);
  const t0 = now();
  const A = getProgressiveSurface(getRecipe(`${style}.groundA`), { seed }), Bs = getProgressiveSurface(getRecipe(`${style}.ground`), { seed });
  const a = A.surface, b = Bs.surface;
  const m = new THREE.MeshStandardMaterial({
    map: A.tx.map, normalMap: A.tx.normalMap, normalScale: new THREE.Vector2(1, 1),
    roughness: 1, metalness: 1, envMapIntensity: style === 'ice' ? 0.55 : 0.3, vertexColors: true,
  });
  m.aoMap = A.tx.orm; m.aoMapIntensity = style === 'tomb' || style === 'ice' ? 0.35 : 0.75; m.roughnessMap = A.tx.orm; m.metalnessMap = A.tx.orm;
  const spanA = SPAN_A[style] || 8, spanB = SPAN_B[style] || 3.5;
  const blend = { mapB: Bs.tx.map, normalB: Bs.tx.normalMap, ormB: Bs.tx.orm, emisB: Bs.tx.emissiveMap || null,
    xf: new THREE.Vector4(Math.cos(0.65), Math.sin(0.65), spanA / spanB, 0) };
  // the broken surface's glow (lava): not an emissiveMap, so it can follow the second surface's UVs
  if (blend.emisB) { m.emissive = new THREE.Color(1, 1, 1); m.emissiveIntensity = 2.4; }
  const fx = FX[style] || FX.dungeon;
  applyPaintShader(m, { ...fx, tint: fx.tint * 1.7, grimeAmt: fx.grimeAmt * 1.3, detailScale: [spanA, spanA], stroke: 0.14, stipple: 0.08, normal: 0.35, worldFreq: 0.07,
    triplanar: { scale: 1 / spanA, sharp: 6 }, blend,
    wet: style === 'sewer' ? 0.7 : style === 'cavern' ? 0.3 : 0,
    ice: style === 'ice' ? { amount: 0.8, depth: 0.012, absorb: 1.2, deep: '#2a6482' } : null });
  if (style === 'lava') patchLavaFissures(m);
  patchSolidRock(m);
  m.name = `tc:${style}.ground`;
  const out = { surfaces: [a, b], material: m, ms: now() - t0 };
  CACHE.set(key, out);
  return out;
}

/** Rim cliffs: the style's `cliff` surface (strata and fissures at wall scale), triplanar, no blending. */
export function getCliffMaterial(style, seed = 'tilecrawl') {
  const key = 'cliff|' + style + '|' + seed;
  if (CACHE.has(key)) return CACHE.get(key);
  const t0 = now();
  const S = getProgressiveSurface(getRecipe(`${style}.cliff`), { seed });
  const s = S.surface;
  const m = new THREE.MeshStandardMaterial({
    map: S.tx.map, normalMap: S.tx.normalMap, normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 1, metalness: 1, envMapIntensity: 0.3, vertexColors: true,
  });
  m.aoMap = S.tx.orm; m.aoMapIntensity = 0.8; m.roughnessMap = S.tx.orm; m.metalnessMap = S.tx.orm;
  const fx = FX[style] || FX.dungeon;
  applyPaintShader(m, { ...fx, tint: fx.tint * 1.5, detailScale: [SPAN_CLIFF, SPAN_CLIFF], stroke: 0.14, stipple: 0.08, normal: 0.35, worldFreq: 0.06,
    triplanar: { scale: 1 / SPAN_CLIFF, sharp: 5 } });
  m.name = `tc:${style}.cliff`;
  const out = { surface: s, material: m, ms: now() - t0 };
  CACHE.set(key, out);
  return out;
}

/**
 * Rim material: the (sinking) ground material plus a camera-side cutaway. Fragments of the ring that
 * lie toward the camera, while the camera stands outside or near the ring, are dithered away, so a
 * zoomed-out or low camera always sees the dungeon over the near side of the ring; the far side stays
 * as the backdrop. `centre` is a shared { value: Vector4(cx, cz, ringRadiusNear, unused) } uniform.
 */
export function makeRimMaterial(base, centre) {
  const m = base.clone();
  const key = base.customProgramCacheKey ? base.customProgramCacheKey() : '';
  m.onBeforeCompile = (sh, r) => {
    base.onBeforeCompile(sh, r);
    sh.uniforms.tcRimCentre = centre;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec4 tcRimCentre;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
{
  vec2 rv = vTcWorld.xz - tcRimCentre.xy, rc = cameraPosition.xz - tcRimCentre.xy;
  float lr = max( length( rv ), 1e-3 ), lc = max( length( rc ), 1e-3 );
  float toward = dot( rv / lr, rc / lc );
  // gone when the piece faces the camera's side and the camera is not well inside the ring
  float cut = smoothstep( 0.05, 0.4, toward ) * smoothstep( tcRimCentre.z * 0.55, tcRimCentre.z * 0.8, lc );
  float dither = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  if ( cut > dither ) discard;
}`);
  };
  m.customProgramCacheKey = () => key + '|tc-rim';
  m.name = (base.name || 'rim') + '+rim';
  return m;
}

/**
 * Lava ground: the painted cell glows in every crack, which over a whole apron reads as a lattice of
 * light. A world-space mask keeps the heat to a few fissure systems (wandering ridged lines and
 * patches); elsewhere the cracks go dead and dark. Uses tcFbm and vTcWorld from the paint layer.
 */
function patchLavaFissures(m) {
  addPaintPatch(m, 'lavafis', (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('// <tc:emissive-end>', `// <tc:emissive-end>
{
  vec2 lw = vTcWorld.xz;
  float rid = 1.0 - abs( tcFbm( lw * 0.045 + vec2( 3.1, 7.7 ) ) * 2.0 - 1.0 );
  float rid2 = 1.0 - abs( tcFbm( lw * 0.09 + vec2( 11.3, 1.9 ) ) * 2.0 - 1.0 );
  float hot = max( smoothstep( 0.95, 0.985, rid ), 0.75 * smoothstep( 0.965, 0.99, rid2 ) );
  hot = max( hot, 0.6 * smoothstep( 0.66, 0.74, tcFbm( lw * 0.07 + vec2( 5.0, 2.0 ) ) ) );
  float crack = smoothstep( 0.005, 0.08, max( totalEmissiveRadiance.r, totalEmissiveRadiance.g ) );
  // dead cracks: the painted orange cools to scorched black (the hue shift catches the painted rim too)
  float orange = clamp( ( diffuseColor.r - diffuseColor.b ) * 3.0, 0.0, 1.0 );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.02, 0.016, 0.014 ), max( crack, orange * 0.85 ) * ( 1.0 - hot ) );
  totalEmissiveRadiance *= hot * 1.4;
}`);
  });
}

/**
 * The rock is solid: a point or spot light below the rock's surface stands in a room behind a wall
 * (only two lights cast shadows, so nothing else would stop it), and must not light the rock top.
 * Lights above the surface (braziers over the lowered rock, torchlight at the cutting) still do.
 */
function patchSolidRock(m) {
  addPaintPatch(m, 'solid', (sh) => {
    const chunk = LIGHTS_BEGIN
      .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight );\n\t\tdirectLight.color *= tcSolid( pointLight.position, geometryPosition );')
      .replace('getSpotLightInfo( spotLight, geometryPosition, directLight );', 'getSpotLightInfo( spotLight, geometryPosition, directLight );\n\t\tdirectLight.color *= tcSolid( spotLight.position, geometryPosition );');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
float tcSolid( vec3 lp, vec3 fp ) {
  vec3 up = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  return smoothstep( -0.3, 0.2, dot( lp - fp, up ) );
}`)
      .replace('#include <lights_fragment_begin>', chunk);
  });
}

/**
 * Lowered-wall views: the rock darkens and flattens with the walls so the rooms read as a clean
 * relief map on a dark, quiet ground (a deliberate cut, not rock that merely sank). Reads the
 * builder's shared cut uniform `tcCut` (bound by the sinking patch this material is derived from).
 */
export function makeCutShadeMaterial(base) {
  const m = base.clone();
  const key = base.customProgramCacheKey ? base.customProgramCacheKey() : '';
  m.onBeforeCompile = (sh, r) => {
    base.onBeforeCompile(sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float tcCut;')
      .replace('// <tc:emissive-end>', '// <tc:emissive-end>\n  diffuseColor.rgb *= 1.0 - 0.32 * tcCut;');
  };
  m.customProgramCacheKey = () => key + '|tc-cutshade';
  m.name = (base.name || 'ground') + '+cut';
  return m;
}
