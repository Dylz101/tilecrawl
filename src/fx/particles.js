// Air (render engineer): GPU-animated point sprites. Every particle's position is a pure function of
// its seed and the time uniform, so there is no CPU work per frame and a frozen time holds them still
// (reduced motion, low quality). Lit-air particles (dust, motes, snow) take their brightness from the
// light volume and the lamp, so they show only where light actually is.
import * as THREE from 'three';
import { LIGHTMAP_PARS, bindLightmap } from '../scene/lightmap.js';

// per-style recipe: list of layers. count is the high-quality budget.
// mode: 'dust' drifting motes, 'fall' snow/drips, 'rise' embers/vapour, 'wisp' horizontal drift, 'mist' low banks
// blend: 'add' (light: adds bloom weight via alpha) or 'alpha' (veils)
export const AIR = {
  dungeon: [ { mode: 'dust', count: 900, size: 0.045, color: [1.0, 0.92, 0.8], blend: 'add', amt: 0.9 } ],
  cavern:  [ { mode: 'dust', count: 700, size: 0.045, color: [0.9, 1.0, 0.92], blend: 'add', amt: 0.8 },
             { mode: 'fall', count: 70, size: 0.035, color: [0.75, 0.9, 1.0], blend: 'add', amt: 0.7, speed: 9, top: 6 } ],
  sewer:   [ { mode: 'dust', count: 500, size: 0.04, color: [0.95, 1.0, 0.85], blend: 'add', amt: 0.6 },
             { mode: 'rise', count: 60, size: 1.2, color: [0.42, 0.48, 0.3], blend: 'alpha', amt: 0.1, liquid: true, speed: 0.12, height: 1.6 },
             { mode: 'fall', count: 50, size: 0.035, color: [0.8, 0.95, 0.8], blend: 'add', amt: 0.6, speed: 9, top: 5 } ],
  lava:    [ { mode: 'rise', count: 260, size: 0.08, color: [1.0, 0.42, 0.08], blend: 'add', amt: 3.0, liquid: true, speed: 0.5, height: 4.5, ember: true },
             { mode: 'dust', count: 300, size: 0.04, color: [1.0, 0.75, 0.6], blend: 'add', amt: 0.5 } ],
  ice:     [ { mode: 'fall', count: 1600, size: 0.09, color: [0.92, 0.96, 1.0], blend: 'add', amt: 1.0, speed: 0.55, top: 9, lampK: 0.3 },
             { mode: 'mist', count: 90, size: 3.2, color: [0.75, 0.85, 0.95], blend: 'alpha', amt: 0.09 } ],
  tomb:    [ { mode: 'wisp', count: 700, size: 0.04, color: [1.0, 0.88, 0.66], blend: 'add', amt: 0.9 },
             { mode: 'dust', count: 500, size: 0.045, color: [1.0, 0.9, 0.7], blend: 'add', amt: 0.7 } ],
};
const MODE = { dust: 0, fall: 1, rise: 2, wisp: 3, mist: 4 };

const VERT = /* glsl */`
${LIGHTMAP_PARS}
attribute vec4 aSeed;
uniform float uTime;
uniform vec3 uMin;
uniform vec3 uSize;
uniform float uMode;
uniform float uPx;           // pixels per inch at distance 1 (projection scale)
uniform float uPSize;
uniform float uSpeed;
uniform float uTop;
uniform float uHeight;
uniform float uLiquid;
uniform vec3 uLamp;          // key light reaching the dungeon (linear rgb)
uniform vec3 uAmb;           // ambient level for veils
uniform float uLampK;        // how much of the lamp this layer catches (dust little, snow flakes more)
varying float vA;
varying vec3 vLit;
void main() {
  vec3 s = aSeed.xyz;
  float t = uTime;
  vec3 p = uMin + s * uSize;
  float a = 1.0;
  if ( uMode < 0.5 ) {                     // dust: slow wandering in the air of the rooms
    p.y = uMin.y + 0.15 + s.y * 2.6;
    p += vec3( sin( t * 0.11 + aSeed.w * 6.3 ) * 0.7, sin( t * 0.07 + s.x * 9.0 ) * 0.25, cos( t * 0.09 + s.z * 7.0 ) * 0.7 );
    a = 0.55 + 0.45 * sin( t * 0.5 + aSeed.w * 20.0 );
  } else if ( uMode < 1.5 ) {              // fall: snow drifts down, drips drop fast
    float H = uTop + 0.5;
    p.y = uTop - mod( t * uSpeed + s.y * H, H );
    p.x += sin( t * 0.6 + aSeed.w * 6.0 ) * 0.25 * ( uSpeed < 2.0 ? 1.0 : 0.0 );
    p.z += cos( t * 0.5 + aSeed.w * 5.0 ) * 0.25 * ( uSpeed < 2.0 ? 1.0 : 0.0 );
    a = smoothstep( -0.4, 0.4, p.y ) * smoothstep( uTop, uTop - 1.5, p.y );
  } else if ( uMode < 2.5 ) {              // rise: embers and vapour over liquid
    float life = fract( t * uSpeed / uHeight + aSeed.w );
    p.y = -0.2 + life * uHeight;
    p.x += sin( life * 7.0 + s.y * 20.0 ) * 0.25 * life;
    p.z += cos( life * 5.0 + s.x * 20.0 ) * 0.25 * life;
    a = smoothstep( 0.0, 0.08, life ) * ( 1.0 - smoothstep( 0.5, 1.0, life ) );
  } else if ( uMode < 3.5 ) {              // wisp: sand carried along the floor
    p.y = uMin.y + 0.1 + s.y * s.y * 1.6;
    p.x = uMin.x + mod( s.x * uSize.x + t * ( 0.3 + 0.5 * aSeed.w ), uSize.x );
    p.z += sin( t * 0.3 + p.x * 0.4 ) * 0.4;
    a = 0.6;
  } else {                                 // mist: low banks drifting slowly
    p.y = uMin.y + 0.25 + s.y * 0.4;
    p.x = uMin.x + mod( s.x * uSize.x + t * 0.06, uSize.x );
    a = 1.0;
  }
  if ( uLiquid > 0.5 ) {
    vec4 m = texture2D( tcCaustic, ( vec2( uMin.x, uMin.z ) + s.xz * uSize.xz - tcCausticRect.xy ) * tcCausticRect.zw );
    a *= step( 0.6, m.r ) * ( 1.0 - m.g );
  }
  vec4 mv = viewMatrix * vec4( p, 1.0 );
  float dist = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp( uPSize * uPx / max( dist, 0.1 ), 0.0, 96.0 );
  // tiny sprites fade instead of shrinking below a pixel (no shimmering dots)
  a *= clamp( gl_PointSize / 1.5, 0.0, 1.0 );
  gl_PointSize = max( gl_PointSize, 1.5 );
  vec3 lit = tcLightAt( p ) + uLamp * uLampK * tcFalloffAt( p ) + uAmb * ( 1.0 + uLampK * 4.0 );
  vLit = lit;
  vA = a;
}`;

const FRAG = /* glsl */`
uniform vec3 uColor;
uniform float uAmt;
uniform float uEmber;
uniform float uVeil;
varying float vA;
varying vec3 vLit;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot( c, c );
  if ( r > 1.0 || vA <= 0.0 ) discard;
  float soft = uVeil > 0.5 ? ( 1.0 - r ) * ( 1.0 - r ) : exp( -r * 3.5 );
  vec3 col;
  if ( uEmber > 0.5 ) col = uColor * ( 1.0 + 1.5 * ( 1.0 - r ) );     // self-lit
  else col = uColor * vLit;
  col *= uAmt * soft * vA;
  if ( uVeil > 0.5 ) { gl_FragColor = vec4( uColor * vLit, uAmt * soft * vA ); return; }
  gl_FragColor = vec4( col, uEmber > 0.5 ? dot( col, vec3( 0.3, 0.6, 0.1 ) ) : 0.0 );
}`;

function hash(i, k) { let h = Math.imul(i + 1, 2654435761) ^ Math.imul(k + 7, 2246822519); h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13; return (h >>> 0) / 4294967296; }

export function createAir() {
  const group = new THREE.Group(); group.name = 'fx:air';
  let layers = [];
  const shared = { uTime: { value: 0 }, uPx: { value: 500 }, uLamp: { value: new THREE.Vector3() }, uAmb: { value: new THREE.Vector3() } };

  function makeLayer(spec, count, box, mask) {
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) seeds[i * 4 + k] = hash(i, k + spec.mode.length * 13);
    if (spec.liquid && mask) {
      // put liquid-bound particles over liquid tiles only (deterministic rejection sampling)
      let tries = 0;
      for (let i = 0; i < count; i++) {
        for (let r = 0; r < 64; r++) {
          const sx = hash(i, 100 + r * 2 + tries), sz = hash(i, 101 + r * 2 + tries);
          const x = box.min.x + sx * box.size.x, z = box.min.z + sz * box.size.z;
          if (mask(x, z)) { seeds[i * 4] = sx; seeds[i * 4 + 2] = sz; break; }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const veil = spec.blend === 'alpha';
    const U = {
      ...shared,
      uMin: { value: box.min.clone() }, uSize: { value: box.size.clone() }, uMode: { value: MODE[spec.mode] },
      uPSize: { value: spec.size }, uSpeed: { value: spec.speed || 1 }, uTop: { value: spec.top || 6 }, uHeight: { value: spec.height || 3 },
      uLiquid: { value: spec.liquid ? 1 : 0 }, uColor: { value: new THREE.Color(...spec.color) }, uAmt: { value: spec.amt },
      uEmber: { value: spec.ember ? 1 : 0 }, uVeil: { value: veil ? 1 : 0 }, uLampK: { value: spec.lampK ?? 0.05 },
    };
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: U, transparent: true, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: veil ? THREE.SrcAlphaFactor : THREE.OneFactor, blendDst: veil ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor,
      blendSrcAlpha: veil ? THREE.ZeroFactor : THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    });
    m.onBeforeCompile = sh => bindLightmap(sh);   // light volume, falloff and liquid mask uniforms
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false; pts.renderOrder = veil ? 4 : 6; pts.name = 'fx:air:' + spec.mode;
    pts.userData.noShadow = true;
    return { pts, g, m, spec };
  }

  return {
    group, uniforms: shared,
    get count() { return layers.reduce((s, l) => s + l.g.attributes.aSeed.count, 0); },
    /** Rebuild the layers for a style over the dungeon bounds; share = quality budget 0..1. */
    set(style, bounds, share, mask = null) {
      this.clear();
      if (!bounds || !(share > 0)) return;
      const pad = 4;
      const box = {
        min: new THREE.Vector3(bounds.minX - pad * 0.25, 0, bounds.minZ - pad * 0.25),
        size: new THREE.Vector3(bounds.maxX - bounds.minX + pad * 0.5, 3, bounds.maxZ - bounds.minZ + pad * 0.5),
      };
      const area = (box.size.x * box.size.z) / (46 * 34);   // budgets are for a size-2 dungeon
      for (const spec of AIR[style] || AIR.dungeon) {
        const n = Math.max(8, Math.round(spec.count * share * Math.min(2.2, Math.max(0.4, area))));
        if (spec.liquid && !mask) continue;
        const L = makeLayer(spec, n, box, mask);
        layers.push(L); group.add(L.pts);
      }
    },
    clear() { for (const L of layers) { group.remove(L.pts); L.g.dispose(); L.m.dispose(); } layers = []; },
    dispose() { this.clear(); },
  };
}
