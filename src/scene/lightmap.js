// Baked torch light: a shared light volume (a few height slices of RGB irradiance plus the light's
// vertical direction) over the dungeon, sampled by world position and normal in every painted material. The builder writes it (it knows walls and doors), the stage scales it
// per mood. Shared uniform objects mean one write reaches every material without recompiling.
import * as THREE from 'three';

const blank = new THREE.Data3DTexture(new Uint8Array([0, 0, 0, 128]), 1, 1, 1);
blank.needsUpdate = true;
const blank2 = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
blank2.needsUpdate = true;

export const LIGHTMAP = {
  flame: { value: blank },                               // torches, braziers, candles, campfires
  glow: { value: blank },                                // lava, crystals, glowing props
  rect: { value: new THREE.Vector4(0, 0, 1, 1) },        // minX, minZ, 1/width, 1/depth (inches)
  scale: { value: new THREE.Vector2(0, 0) },             // per mood: flame, glow
  slices: { value: new THREE.Vector3(0, 1, 1) },         // y of the first slice, 1/slice spacing, slice count
  // Water caustics on liquid beds (render engineer): the build's shore mask (r = liquid tile,
  // g = chasm), its rect, and (strength, time). Strength is set per style by the stage effects.
  caustic: { value: blank2 },
  causticRect: { value: new THREE.Vector4(0, 0, 1, 1) },
  causticAmt: { value: new THREE.Vector2(0, 0) },
  // World-space light pool (render engineer): the lamp, ambient and environment light fall off from
  // the dungeon's footprint into darkness. falloff = (centre x, centre z, half width, half depth) of
  // the lit rectangle; falloffAmt = (strength 0..1, light left far out, inset, falloff width), inches.
  // Strength is 0 in the table setting. Shared by terrain, props, liquids and the surrounding rock.
  falloff: { value: new THREE.Vector4(0, 0, 1e5, 1e5) },
  falloffAmt: { value: new THREE.Vector4(0, 1, 0, 10) },
  // Cool silhouette light for what lies beyond the pool (rim walls, far rock): linear radiance,
  // strongest at grazing view angles, so dark cave walls keep a little form. Zero in the table setting.
  rimGlow: { value: new THREE.Vector3(0, 0, 0) },
};

/** GLSL: uniforms + a function returning baked irradiance at a world position. */
export const LIGHTMAP_PARS = /* glsl */`
precision highp sampler3D;
uniform sampler3D tcLmFlame;
uniform sampler3D tcLmGlow;
uniform vec4 tcLmRect;
uniform vec2 tcLmScale;
uniform vec3 tcLmSlices;
uniform sampler2D tcCaustic;
uniform vec4 tcCausticRect;
uniform vec2 tcCausticAmt;
uniform vec4 tcFalloff;
uniform vec4 tcFalloffAmt;
uniform vec3 tcRimGlow;
// 1 over the dungeon's (inset) footprint, falling smoothly to tcFalloffAmt.y over tcFalloffAmt.w inches
float tcFalloffAt( vec3 wp ) {
  vec2 q = max( abs( wp.xz - tcFalloff.xy ) - max( tcFalloff.zw - tcFalloffAmt.z, vec2( 0.0 ) ), vec2( 0.0 ) );
  float t = clamp( length( q ) / max( tcFalloffAmt.w, 1e-3 ), 0.0, 1.0 );
  t = t * t * ( 3.0 - 2.0 * t );
  return mix( 1.0, mix( 1.0, tcFalloffAmt.y, t ), tcFalloffAmt.x );
}
vec3 tcLmCoord( vec3 wp ) {
  vec2 uv = ( wp.xz - tcLmRect.xy ) * tcLmRect.zw;
  float w = clamp( ( ( wp.y - tcLmSlices.x ) * tcLmSlices.y + 0.5 ) / tcLmSlices.z, 0.5 / tcLmSlices.z, 1.0 - 0.5 / tcLmSlices.z );
  return vec3( uv, w );
}
// irradiance from the volume, all directions (stored as sqrt( v / 4 ))
vec3 tcLightAt( vec3 wp ) {
  vec3 c = tcLmCoord( wp );
  if ( c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0 ) return vec3( 0.0 );
  vec3 f = texture( tcLmFlame, c ).rgb, g = texture( tcLmGlow, c ).rgb;
  return ( f * f * tcLmScale.x + g * g * tcLmScale.y ) * 4.0;
}
// irradiance onto a surface with world normal n: the stored vertical direction turns tops away from
// lights below them and lets undersides go dark under a high brazier
vec3 tcLightAtN( vec3 wp, vec3 n ) {
  vec3 c = tcLmCoord( wp );
  if ( c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0 ) return vec3( 0.0 );
  vec4 f = texture( tcLmFlame, c ), g = texture( tcLmGlow, c );
  float hz = length( n.xz );
  float vf = f.a * 2.0 - 1.0, vg = g.a * 2.0 - 1.0;
  float kf = clamp( 0.3 + 0.95 * ( n.y * vf + hz * sqrt( max( 0.0, 1.0 - vf * vf ) ) * 0.8 ), 0.0, 1.25 );
  float kg = clamp( 0.45 + 0.8 * ( n.y * vg + hz * sqrt( max( 0.0, 1.0 - vg * vg ) ) * 0.8 ), 0.0, 1.25 );
  return ( f.rgb * f.rgb * tcLmScale.x * kf + g.rgb * g.rgb * tcLmScale.y * kg ) * 4.0;
}
// animated caustic web on liquid beds (0 elsewhere)
float tcCausticAt( vec3 wp ) {
  if ( tcCausticAmt.x <= 0.0 || wp.y > -0.06 ) return 0.0;
  vec4 m = texture2D( tcCaustic, ( wp.xz - tcCausticRect.xy ) * tcCausticRect.zw );
  float inside = smoothstep( 0.55, 0.8, m.r ) * ( 1.0 - m.g );
  if ( inside <= 0.0 ) return 0.0;
  vec2 p = wp.xz * 1.6;
  float t = tcCausticAmt.y;
  float c = 0.0;
  // two domain-warped cell webs at different scales and speeds: bright where they cross
  for ( int i = 0; i < 2; i++ ) {
    float fi = float( i );
    vec2 q = p * ( 1.0 + fi * 0.63 ) + vec2( t * ( 0.13 + 0.07 * fi ), -t * ( 0.11 - 0.03 * fi ) );
    q += 0.45 * vec2( sin( q.y * 1.3 + t * 0.7 + fi ), cos( q.x * 1.1 - t * 0.6 ) );
    q += 0.2 * vec2( sin( q.y * 3.1 - t * 1.1 ), cos( q.x * 2.7 + t * 0.9 ) );
    vec2 f = abs( fract( q ) - 0.5 );
    float web = 1.0 - smoothstep( 0.0, 0.2, min( f.x, f.y ) );
    c += web * web;
  }
  c = c * c * 0.35;
  return c * 0.5 * inside * tcCausticAmt.x;
}
`;

/** Bind the shared uniforms into a shader in onBeforeCompile. */
export function bindLightmap(shader) {
  shader.uniforms.tcLmFlame = LIGHTMAP.flame;
  shader.uniforms.tcLmGlow = LIGHTMAP.glow;
  shader.uniforms.tcLmRect = LIGHTMAP.rect;
  shader.uniforms.tcLmScale = LIGHTMAP.scale;
  shader.uniforms.tcLmSlices = LIGHTMAP.slices;
  shader.uniforms.tcCaustic = LIGHTMAP.caustic;
  shader.uniforms.tcCausticRect = LIGHTMAP.causticRect;
  shader.uniforms.tcCausticAmt = LIGHTMAP.causticAmt;
  shader.uniforms.tcFalloff = LIGHTMAP.falloff;
  shader.uniforms.tcFalloffAmt = LIGHTMAP.falloffAmt;
  shader.uniforms.tcRimGlow = LIGHTMAP.rimGlow;
}

/**
 * Patch a standard-material shader: adds baked light as indirect diffuse. `worldVar` is a varying
 * vec3 holding the world position (declared by the caller), or null to declare our own.
 * opts.caustic scales the bed caustics on this material (liquid surfaces pass less or 0).
 */
export function patchLightmap(shader, worldVar = null, opts = {}) {
  const causticK = (opts.caustic ?? 1).toFixed(3);
  bindLightmap(shader);
  let v = worldVar;
  if (!v) {
    v = 'vTcLmWorld';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTcLmWorld;')
      .replace('#include <project_vertex>', `#include <project_vertex>
{
  vec4 lmw = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    lmw = instanceMatrix * lmw;
  #endif
  vTcLmWorld = ( modelMatrix * lmw ).xyz;
}`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTcLmWorld;');
  }
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + LIGHTMAP_PARS)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
{
  // sample a little way out along the surface normal: a wall's back face then reads the dark side
  vec3 lmN = ( vec4( normal, 0.0 ) * viewMatrix ).xyz;
  float lmFo = tcFalloffAt( ${v} );
  reflectedLight.directDiffuse *= lmFo; reflectedLight.directSpecular *= lmFo;
  reflectedLight.indirectDiffuse *= lmFo; reflectedLight.indirectSpecular *= lmFo;
  {
    float outside = clamp( ( 1.0 - lmFo ) / max( 1.0 - tcFalloffAmt.y, 1e-3 ), 0.0, 1.0 );
    float fres = 1.0 - abs( dot( normalize( vViewPosition ), normal ) );
    reflectedLight.indirectDiffuse += diffuseColor.rgb * tcRimGlow * outside * ( 0.35 + 2.2 * fres * fres * fres );
  }
  float lmCa = tcCausticAt( ${v} ) * ${causticK};
  reflectedLight.directDiffuse *= 1.0 + lmCa * 1.6;
  reflectedLight.indirectDiffuse *= 1.0 + lmCa * 0.8;
  reflectedLight.indirectDiffuse += diffuseColor.rgb * tcLightAtN( ${v} + lmN * 0.25, lmN ) * ( 1.0 + lmCa * 1.4 );
}`);
}

function toTexture(rgba, w, h, ny) {
  const n = w * h * ny;
  const data = new Uint8Array(n * 4);
  // rgb with a soft knee so bright cores keep some range in 8 bits (decoded as linear * 4);
  // a = luminance-weighted vertical direction, normalised and mapped to 0..1
  for (let i = 0; i < n; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    data[i * 4] = Math.min(255, Math.round(Math.sqrt(Math.min(1, r / 4)) * 255));
    data[i * 4 + 1] = Math.min(255, Math.round(Math.sqrt(Math.min(1, g / 4)) * 255));
    data[i * 4 + 2] = Math.min(255, Math.round(Math.sqrt(Math.min(1, b / 4)) * 255));
    const lum = r * 0.3 + g * 0.55 + b * 0.15;
    const v = lum > 1e-5 ? Math.max(-1, Math.min(1, rgba[i * 4 + 3] / lum)) : 0;
    data[i * 4 + 3] = Math.round((v * 0.5 + 0.5) * 255);
  }
  const t = new THREE.Data3DTexture(data, w, h, ny);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/**
 * Install a baked light volume (Float32 RGBA per texel, see build/lightmap.js) covering the given world
 * rectangle; `ny` height slices starting at `y0`, `dy` apart. A 2D bake (no ny) is one slice.
 */
export function setLightmap({ flame, glow, w, h, ny = 1, y0 = 0, dy = 1, minX, minZ, width, depth }) {
  const old = [LIGHTMAP.flame.value, LIGHTMAP.glow.value];
  const four = a => {
    if (a.length === w * h * ny * 4) return a;
    const o = new Float32Array(w * h * ny * 4);   // legacy RGB: direction unknown, treat as from above
    for (let i = 0; i < w * h * ny; i++) { o[i * 4] = a[i * 3]; o[i * 4 + 1] = a[i * 3 + 1]; o[i * 4 + 2] = a[i * 3 + 2]; o[i * 4 + 3] = 0.5 * (a[i * 3] * 0.3 + a[i * 3 + 1] * 0.55 + a[i * 3 + 2] * 0.15); }
    return o;
  };
  LIGHTMAP.flame.value = toTexture(four(flame), w, h, ny);
  LIGHTMAP.glow.value = toTexture(four(glow), w, h, ny);
  LIGHTMAP.rect.value.set(minX, minZ, 1 / width, 1 / depth);
  LIGHTMAP.slices.value.set(y0, 1 / dy, ny);
  for (const t of old) if (t !== blank) t.dispose();
}

/** Caustic source: the build's shore mask ({ tex, rect }); strength is set per style by the stage. */
export function setCausticMask(shore) {
  LIGHTMAP.caustic.value = shore?.tex || blank2;
  if (shore?.rect) LIGHTMAP.causticRect.value.copy(shore.rect);
}

export function setLightmapScale(flame, glow) { LIGHTMAP.scale.value.set(flame, glow); }

/** World light pool: lit rectangle centre (x, z) and half extents, strength 0..1, light left far out,
 *  inset of the full-light rectangle and the falloff width, in inches. */
export function setRimGlow(r, g, b) { LIGHTMAP.rimGlow.value.set(r, g, b); }

export function setLightFalloff(cx, cz, hx, hz, strength, floor, inset = 0, width = 10) {
  LIGHTMAP.falloff.value.set(cx, cz, hx, hz);
  LIGHTMAP.falloffAmt.value.set(strength, floor, inset, width);
}
