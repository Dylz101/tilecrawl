// HDR post-processing chain. One scene render into a multisampled half-float target with a depth
// texture; every later pass works from that colour and depth, so nothing renders the scene twice.
//
//   scene (MSAA, HDR, depth) -> GTAO from depth (high: full res, medium: half, low: off)
//   -> bloom keyed on the emissive weight in alpha (see shaderchunks.js), 5 mips at half res
//   -> [high] combine (scene * AO + bloom) -> depth of field + grade
//      [medium/low] combine + grade in one pass
//   -> SMAA -> screen
//
// The grade does exposure, white balance, saturation, filmic tone mapping (ACES or AgX), a gentle
// display-space contrast, vignette and static fine grain.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

// ---------------------------------------------------------------------------------------------
// Scene pass: renders into our own target (not the composer's ping-pong buffers) so the depth
// texture survives the whole chain and full-screen passes never touch it.
class ScenePass extends Pass {
  constructor(scene, camera) {
    super();
    this.scene = scene; this.camera = camera;
    this.needsSwap = false;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.target.texture.name = 'tc.scene';
    this.target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.info = { calls: 0, triangles: 0 };
  }
  setSamples(n) { if (this.target.samples !== n) { this.target.samples = n; this.target.dispose(); } }
  setSize(w, h) { this.target.setSize(w, h); }
  render(renderer) {
    const before = { c: renderer.info.render.calls, t: renderer.info.render.triangles };
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    this.info.calls = renderer.info.render.calls - before.c;
    this.info.triangles = renderer.info.render.triangles - before.t;
  }
  dispose() { this.target.depthTexture.dispose(); this.target.dispose(); }
}

// ---------------------------------------------------------------------------------------------
// GTAO from the scene depth only (normals reconstructed from depth): no second scene render.
// Computes the denoised AO buffer and stops; the combine pass applies it with our own curve.
class DepthAOPass extends GTAOPass {
  setGBuffer(depthTexture) {
    // the parent constructor calls this before our fields exist; keep its contract minimal
    this.depthTexture = depthTexture || null;
    this.normalTexture = null;
    this._renderGBuffer = false;
    for (const m of [this.gtaoMaterial, this.pdMaterial]) {
      m.defines.NORMAL_VECTOR_TYPE = 0;
      m.defines.DEPTH_SWIZZLING = 'x';
      m.uniforms.tNormal.value = null;
      m.uniforms.tDepth.value = this.depthTexture;
      m.needsUpdate = true;
    }
  }
  get result() { return this.pdRenderTarget.texture; }
  setSize(width, height) {
    this.width = width; this.height = height;
    this.gtaoRenderTarget.setSize(width, height);
    this.pdRenderTarget.setSize(width, height);
    this.gtaoMaterial.uniforms.resolution.value.set(width, height);
    this.pdMaterial.uniforms.resolution.value.set(width, height);
  }
  render(renderer) {
    const m = this.gtaoMaterial.uniforms;
    m.cameraNear.value = this.camera.near; m.cameraFar.value = this.camera.far;
    m.cameraProjectionMatrix.value.copy(this.camera.projectionMatrix);
    m.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse);
    m.cameraWorldMatrix.value.copy(this.camera.matrixWorld);
    this.renderPass(renderer, this.gtaoMaterial, this.gtaoRenderTarget, 0xffffff, 1.0);
    this.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse);
    this.renderPass(renderer, this.pdMaterial, this.pdRenderTarget, 0xffffff, 1.0);
  }
  dispose() {
    this.gtaoNoiseTexture.dispose(); this.pdNoiseTexture.dispose();
    this.gtaoRenderTarget.dispose(); this.pdRenderTarget.dispose();
    this.normalMaterial.dispose(); this.pdMaterial.dispose(); this.gtaoMaterial.dispose();
    this.copyMaterial.dispose(); this.depthRenderMaterial.dispose(); this.blendMaterial.dispose();
    this.fsQuad.dispose();
  }
}

// ---------------------------------------------------------------------------------------------
// Bloom from the emissive weight. Reuses UnrealBloomPass's mip blur and composite, but reads the
// scene target, keys on alpha instead of luminance, and leaves the result in a texture for the
// combine pass instead of blending it back.
const BLOOM_HIGHPASS = /* glsl */`
uniform sampler2D tDiffuse;
uniform float luminosityThreshold;
uniform float smoothWidth;
varying vec2 vUv;
void main() {
  vec4 t = texture2D( tDiffuse, vUv );
  float w = t.a - 1.0;                       // luminance of the emissive part, 0 for paint
  float k = smoothstep( luminosityThreshold, luminosityThreshold + smoothWidth, w );
  vec3 c = min( t.rgb, vec3( 24.0 ) );       // no single-pixel fireflies
  gl_FragColor = vec4( c * k, 1.0 );
}`;
class EmissiveBloomPass extends UnrealBloomPass {
  constructor(res, strength, radius, threshold) {
    super(res, strength, radius, threshold);
    this.materialHighPassFilter.fragmentShader = BLOOM_HIGHPASS;
    this.materialHighPassFilter.needsUpdate = true;
    this.highPassUniforms.smoothWidth.value = 0.6;
    this.needsSwap = false;
    this.source = null;
  }
  get result() { return this.renderTargetsHorizontal[0].texture; }
  render(renderer) {
    const oldAuto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.getClearColor(this._oldClearColor); this.oldClearAlpha = renderer.getClearAlpha();
    renderer.setClearColor(this.clearColor, 0);
    this.highPassUniforms.tDiffuse.value = this.source;
    this.highPassUniforms.luminosityThreshold.value = this.threshold;
    this.fsQuad.material = this.materialHighPassFilter;
    renderer.setRenderTarget(this.renderTargetBright); renderer.clear(); this.fsQuad.render(renderer);
    let input = this.renderTargetBright;
    for (let i = 0; i < this.nMips; i++) {
      const m = this.separableBlurMaterials[i];
      this.fsQuad.material = m;
      m.uniforms.colorTexture.value = input.texture; m.uniforms.direction.value = UnrealBloomPass.BlurDirectionX;
      renderer.setRenderTarget(this.renderTargetsHorizontal[i]); renderer.clear(); this.fsQuad.render(renderer);
      m.uniforms.colorTexture.value = this.renderTargetsHorizontal[i].texture; m.uniforms.direction.value = UnrealBloomPass.BlurDirectionY;
      renderer.setRenderTarget(this.renderTargetsVertical[i]); renderer.clear(); this.fsQuad.render(renderer);
      input = this.renderTargetsVertical[i];
    }
    this.fsQuad.material = this.compositeMaterial;
    this.compositeMaterial.uniforms.bloomStrength.value = this.strength;
    this.compositeMaterial.uniforms.bloomRadius.value = this.radius;
    renderer.setRenderTarget(this.renderTargetsHorizontal[0]); renderer.clear(); this.fsQuad.render(renderer);
    renderer.setClearColor(this._oldClearColor, this.oldClearAlpha);
    renderer.autoClear = oldAuto;
  }
}

// ---------------------------------------------------------------------------------------------
const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`;

// AO response: occlusion only darkens what the ambient would have lit. Bright pixels (lit by the
// lamp, a torch or self-lit) keep more of their value, and a floor keeps the curve from turning
// fine creases into black lines.
const COMBINE_FN = /* glsl */`
uniform sampler2D tScene;
uniform sampler2D tAO;
uniform sampler2D tBloom;
uniform vec3 aoParams;       // strength, floor, highlight protection
uniform float bloomOn;
uniform vec2 texel;
uniform float uTime;
uniform float shimmer;      // heat shimmer: screen offset around hot, blooming areas
vec3 combineAt( vec2 uv0 ) {
  vec2 uv = uv0;
  if ( shimmer > 0.0 ) {
    float heat = clamp( dot( texture2D( tBloom, uv0 ).rgb, vec3( 0.3, 0.6, 0.1 ) ) * 1.6, 0.0, 1.0 );
    vec2 w = vec2( sin( uv0.y * 150.0 - uTime * 5.0 + sin( uv0.x * 60.0 + uTime ) ),
                   cos( uv0.x * 130.0 + uTime * 4.0 + sin( uv0.y * 70.0 - uTime * 1.3 ) ) );
    uv += w * texel * 2.2 * shimmer * heat;
  }
  vec4 s = texture2D( tScene, uv );
  vec3 c = s.rgb;
  #ifdef HAS_AO
  {
    float ao = texture2D( tAO, uv ).r;
    float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    float e = max( s.a - 1.0, 0.0 );
    float k = aoParams.x * ( 1.0 - smoothstep( 0.0, aoParams.z, e ) );
    float a = mix( 1.0, max( ao, aoParams.y ), k );
    c *= a;
  }
  #endif
  c += texture2D( tBloom, uv ).rgb * bloomOn;
  return c;
}`;

const COMBINE_FRAG = /* glsl */`
varying vec2 vUv;
${COMBINE_FN}
void main() { gl_FragColor = vec4( combineAt( vUv ), 1.0 ); }`;

const FINAL_FRAG = /* glsl */`
#include <packing>
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 camNF;
uniform vec3 hazeColor;     // linear
uniform float hazeAmt;
uniform vec4 dof;           // focus distance, aperture, max blur px, enabled
uniform float exposure;
uniform vec3 whiteBalance;
uniform float saturation;
uniform float contrast;
uniform vec3 lift;          // added to shadows in display space (colour of the darks)
uniform float vignette;
uniform float grain;
uniform vec2 resolution;
${COMBINE_FN}

#include <tonemapping_pars_fragment>

float viewDist( vec2 uv ) {
  float d = texture2D( tDepth, uv ).x;
  return -perspectiveDepthToViewZ( d, camNF.x, camNF.y );
}
float cocPx( float z ) {
  return clamp( dof.y * abs( 1.0 - dof.x / max( z, 1e-3 ) ), 0.0, 1.0 ) * dof.z;
}
vec3 fetch( vec2 uv ) {
  #ifdef HAS_DOF
    return texture2D( tColor, uv ).rgb;
  #else
    return combineAt( uv );
  #endif
}

#ifdef HAS_DOF
// Single-pass scatter-as-gather bokeh (after Dennis Gustafsson): a spiral of taps grows outwards;
// a tap counts where its own blur reaches the centre, and background taps cannot bleed over a
// sharper foreground.
vec3 depthOfField( vec2 uv ) {
  float zc = viewDist( uv );
  float sc = cocPx( zc );
  vec3 col = texture2D( tColor, uv ).rgb;
  float tot = 1.0;
  float r = 0.75;
  float ang = 0.0;
  for ( int i = 0; i < DOF_TAPS; i ++ ) {
    if ( r >= dof.z ) break;
    vec2 tc = uv + vec2( cos( ang ), sin( ang ) ) * texel * r;
    vec3 sCol = texture2D( tColor, tc ).rgb;
    float zs = viewDist( tc );
    float ss = cocPx( zs );
    if ( zs > zc ) ss = clamp( ss, 0.0, sc * 2.0 );
    float m = smoothstep( r - 0.5, r + 0.5, ss );
    col += mix( col / tot, sCol, m );
    tot += 1.0;
    ang += 2.39996323;
    r += 0.75 / r;
  }
  return col / tot;
}
#endif

float hash12( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }

void main() {
  vec3 c;
  #ifdef HAS_DOF
    c = dof.w > 0.5 ? depthOfField( vUv ) : texture2D( tColor, vUv ).rgb;
  #else
    c = combineAt( vUv );
  #endif
  // depth haze: air between the camera's focus and the far rooms, so distance reads
  if ( hazeAmt > 0.0 ) {
    float dz = texture2D( tDepth, vUv ).x;
    if ( dz < 1.0 ) {
      float z = viewDist( vUv );
      float k = hazeAmt * smoothstep( dof.x * 0.7, dof.x * 2.2, z );
      c = mix( c, hazeColor, k );
    }
  }
  c *= exposure * whiteBalance;
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = max( mix( vec3( l ), c, saturation ), 0.0 );
  #if defined( TC_AGX )
    c = AgXToneMapping( c );
  #else
    c = ACESFilmicToneMapping( c );
  #endif
  c = clamp( c, 0.0, 1.0 );
  // display-referred from here (sRGB encoded): contrast around mid-grey and coloured darks
  c = sRGBTransferOETF( vec4( c, 1.0 ) ).rgb;
  c = mix( c, c * c * ( 3.0 - 2.0 * c ), contrast );
  c += lift * ( 1.0 - c ) * ( 1.0 - c );
  vec2 q = vUv - 0.5;
  q.x *= resolution.x / resolution.y;
  float v = 1.0 - smoothstep( 0.35, 1.05, length( q ) );
  c *= mix( 1.0, v, vignette );
  c += ( hash12( floor( vUv * resolution ) ) - 0.5 ) * grain;
  gl_FragColor = vec4( c, 1.0 );
}`;

class QuadPass extends Pass {
  constructor(material) { super(); this.material = material; this.quad = new FullScreenQuad(material); }
  render(renderer, writeBuffer) {
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() { this.material.dispose(); this.quad.dispose(); }
}

function quadMaterial(frag, uniforms, defines = {}) {
  return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false });
}

/**
 * createPost(renderer, scene, camera) -> post
 * post.configure(preset) rebuilds the pass list for a quality preset; post.render() draws a frame.
 */
export function createPost(renderer, scene, camera) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  const scenePass = new ScenePass(scene, camera);
  const ao = new DepthAOPass(scene, camera, 1, 1, { depthTexture: scenePass.target.depthTexture });
  ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.6, thickness: 1.4, distanceFallOff: 1.0, scale: 1.0, samples: 16 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  ao.needsSwap = false;
  const bloom = new EmissiveBloomPass(new THREE.Vector2(256, 256), 0.6, 0.55, 0.35);
  bloom.source = scenePass.target.texture;

  const shared = {
    tScene: { value: scenePass.target.texture }, tAO: { value: ao.result }, tBloom: { value: bloom.result },
    aoParams: { value: new THREE.Vector3(0.85, 0.35, 1.5) }, bloomOn: { value: 1 },
    texel: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, shimmer: { value: 0 },
  };
  const combine = new QuadPass(quadMaterial(COMBINE_FRAG, shared, { HAS_AO: '' }));
  const finalU = {
    ...shared,
    tColor: { value: null }, tDepth: { value: scenePass.target.depthTexture },
    camNF: { value: new THREE.Vector2(0.05, 600) },
    hazeColor: { value: new THREE.Vector3(0, 0, 0) }, hazeAmt: { value: 0 },
    dof: { value: new THREE.Vector4(40, 0.5, 9, 1) },
    exposure: { value: 1 }, whiteBalance: { value: new THREE.Vector3(1, 1, 1) }, saturation: { value: 1 },
    contrast: { value: 0 }, lift: { value: new THREE.Vector3(0, 0, 0) }, vignette: { value: 0.2 }, grain: { value: 0.012 },
    resolution: { value: new THREE.Vector2(1, 1) }, toneMappingExposure: { value: 1 },
  };
  let final = null;
  let smaa = null;
  let preset = null;
  let tone = 'aces';
  const size = new THREE.Vector2(1, 1);

  function makeFinal() {
    const defines = {};
    if (preset.ao) defines.HAS_AO = '';
    if (preset.dof > 0) { defines.HAS_DOF = ''; defines.DOF_TAPS = Math.ceil(Math.pow(preset.dof * 1.5, 2) / 1.5 + 4); }
    if (tone === 'agx') defines.TC_AGX = '';
    if (final) final.dispose();
    final = new QuadPass(quadMaterial(FINAL_FRAG, finalU, defines));
  }

  function rebuild() {
    for (const p of [...composer.passes]) composer.removePass(p);
    scenePass.setSamples(renderer.capabilities.isWebGL2 ? preset.msaa : 0);
    composer.addPass(scenePass);
    if (preset.ao) composer.addPass(ao);
    composer.addPass(bloom);
    makeFinal();
    if (preset.dof > 0) {
      combine.material.defines = preset.ao ? { HAS_AO: '' } : {};
      combine.material.needsUpdate = true;
      composer.addPass(combine);
      finalU.tColor.value = null;   // set per frame to the combine output (composer read buffer)
    }
    composer.addPass(final);
    if (preset.smaa) {
      if (!smaa) smaa = new SMAAPass(1, 1);
      composer.addPass(smaa);
    }
    resize();
  }

  function resize() {
    const pr = renderer.getPixelRatio();
    renderer.getSize(size);
    const w = Math.max(1, Math.floor(size.x * pr)), h = Math.max(1, Math.floor(size.y * pr));
    composer.setPixelRatio(pr);
    composer.setSize(size.x, size.y);
    if (preset && preset.ao) ao.setSize(Math.max(1, Math.round(w * preset.ao)), Math.max(1, Math.round(h * preset.ao)));
    const bs = preset ? preset.bloomScale : 1;
    bloom.setSize(Math.max(2, Math.round(w * bs)), Math.max(2, Math.round(h * bs)));
    shared.texel.value.set(1 / w, 1 / h);
    finalU.resolution.value.set(w, h);
    // DoF radius is specified for a 900 px tall frame; scale with the frame up to 1.5x (tap budget)
    if (preset) finalU.dof.value.z = preset.dof * Math.min(1.5, Math.max(1, h / 900));
  }

  return {
    composer, scenePass, ao, bloom,
    get uniforms() { return finalU; },
    get passCount() { return composer.passes.length; },
    configure(p) { preset = p; rebuild(); },
    setToneMapping(t) { const n = t === 'agx' ? 'agx' : 'aces'; if (n !== tone) { tone = n; if (preset) rebuild(); } },
    get toneMapping() { return tone; },
    resize,
    /** True once the SMAA lookup images have decoded (frames before that skip edge smoothing). */
    get ready() { return !smaa || !!(smaa.areaTexture.image?.complete && smaa.searchTexture.image?.complete); },
    render(dt) {
      finalU.camNF.value.set(camera.near, camera.far);
      // combine (when present) writes the composer's current write buffer and swaps, so the grade
      // reads that same buffer; the swap count per frame is odd, hence the per-frame rebind
      if (preset.dof > 0) finalU.tColor.value = composer.writeBuffer.texture;
      composer.render(dt);
    },
    dispose() {
      composer.dispose(); scenePass.dispose(); ao.dispose(); bloom.dispose(); combine.dispose();
      if (final) final.dispose(); if (smaa) smaa.dispose();
    },
  };
}
