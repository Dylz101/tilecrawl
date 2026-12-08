// Stage effects (render engineer): flames, air particles and the per-style knobs that drive the
// post chain's haze and heat shimmer and the caustics in the shared light uniforms. Owned by the stage;
// the app hands over the build with stage.setEffectsSource(build, style).
import * as THREE from 'three';
import { createFlames } from './flames.js';
import { createAir } from './particles.js';
import { LIGHTMAP } from '../scene/lightmap.js';

// per style: caustic strength on liquid beds, heat shimmer, depth haze colour (sRGB) and amount
export const STYLE_FX = {
  dungeon: { caustic: 1.0, shimmer: 0.25, haze: [0.42, 0.4, 0.38], hazeAmt: 0.16 },
  cavern:  { caustic: 0.9, shimmer: 0.25, haze: [0.34, 0.42, 0.4], hazeAmt: 0.2 },
  sewer:   { caustic: 0.6, shimmer: 0.25, haze: [0.38, 0.42, 0.32], hazeAmt: 0.22 },
  lava:    { caustic: 0.0, shimmer: 1.0, haze: [0.5, 0.26, 0.16], hazeAmt: 0.2 },
  ice:     { caustic: 0.0, shimmer: 0.2, haze: [0.6, 0.7, 0.82], hazeAmt: 0.24 },
  tomb:    { caustic: 0.6, shimmer: 0.35, haze: [0.62, 0.52, 0.38], hazeAmt: 0.2 },
};
// per mood: flame brightness and halo, how much the lamp lights the air
const MOOD_FX = {
  lamp:  { gain: 0.7, halo: 0.6, haloAmt: 0.6, lampAir: 0.05, haze: 1.0, hazeLevel: 0.2 },
  torch: { gain: 0.95, halo: 1.1, haloAmt: 1.0, lampAir: 0.0, haze: 0.7, hazeLevel: 0.02 },
  dark:  { gain: 1.1, halo: 1.2, haloAmt: 1.1, lampAir: 0.0, haze: 0.6, hazeLevel: 0.008 },
};

export function createEffects() {
  const group = new THREE.Group(); group.name = 'fx';
  const flames = createFlames();
  const air = createAir();
  group.add(flames.mesh, air.group);
  let build = null, style = 'dungeon', bounds = null, preset = null, hasLiquid = false;
  let reduced = false;
  try {
    const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    reduced = !!(mq && mq.matches);
    mq?.addEventListener?.('change', e => { reduced = e.matches; });
  } catch (e) { /* optional */ }
  let fxTime = 0;
  const tmpC = new THREE.Color();

  // liquid tiles from the shared shore mask (r = liquid, g = chasm), for embers and vapour
  function liquidMask() {
    const t = LIGHTMAP.caustic.value, img = t && t.image;
    if (!img || !img.data || img.width < 2) return null;
    const { width: w, height: h, data } = img;
    let any = false;
    for (let i = 0; i < w * h; i++) if (data[i * 4] > 128 && data[i * 4 + 1] < 128) { any = true; break; }
    if (!any) return null;
    return (x, z) => { const tx = Math.floor(x / 2), tz = Math.floor(z / 2); if (tx < 0 || tz < 0 || tx >= w || tz >= h) return false; const k = (tz * w + tx) * 4; return data[k] > 128 && data[k + 1] < 128; };
  }
  function rebuildAir() { air.set(style, bounds, preset && !reduced ? preset.fx.particles : 0, build ? liquidMask() : null); }

  const api = {
    group, flames, air,
    /** Animated effects run (continuous frames) only with motion allowed by quality and the user. */
    get motion() { return !!(preset && preset.fx.motion && !reduced); },
    get reducedMotion() { return reduced; },
    set reducedMotion(v) { reduced = !!v; rebuildAir(); },
    /** True while something animated is on screen and motion is on. */
    get animating() { return api.motion && (flames.count > 0 || air.count > 0 || hasLiquid); },
    get time() { return fxTime; },
    get style() { return style; },
    setQuality(p) { preset = p; rebuildAir(); },
    setSource(b, st) {
      build = b || null; style = st || style;
      bounds = b ? b.bounds : null;
      flames.setSource(b);
      hasLiquid = false;
      if (b) b.group.traverse(o => { if (o.isMesh && /^liquid:|^chasm/.test(o.name || '')) hasLiquid = true; });
      rebuildAir();
      LIGHTMAP.causticAmt.value.x = (STYLE_FX[style] || STYLE_FX.dungeon).caustic;
    },
    /** Per frame. t = stage time (s); mood = resolved mood params; moodId; camera; viewport height px. */
    update(dt, t, mood, moodId, camera, heightPx) {
      if (api.motion) fxTime = t;            // frozen otherwise: everything holds still
      const M = MOOD_FX[moodId] || MOOD_FX.lamp;
      const halos = preset ? preset.fx.halos : true;
      flames.uniforms.uTime.value = fxTime;
      flames.uniforms.uGain.value = M.gain;
      flames.uniforms.uHalo.value = halos ? M.halo * (preset && preset.dof > 0 ? 1.0 : 0.6) : 0.0;
      flames.uniforms.uHaloAmt.value = halos ? M.haloAmt : 0.0;
      if (build && build.cutMoving !== undefined) flames.follow(build.currentLights ? build.currentLights() : null);
      air.uniforms.uTime.value = fxTime;
      air.uniforms.uPx.value = heightPx / (2 * Math.tan(camera.fov * Math.PI / 360));
      tmpC.setRGB(mood.keyColor[0], mood.keyColor[1], mood.keyColor[2], THREE.SRGBColorSpace);
      air.uniforms.uLamp.value.set(tmpC.r, tmpC.g, tmpC.b).multiplyScalar(mood.keyI * M.lampAir);
      tmpC.setRGB(mood.hemiSky[0], mood.hemiSky[1], mood.hemiSky[2], THREE.SRGBColorSpace);
      air.uniforms.uAmb.value.set(tmpC.r, tmpC.g, tmpC.b).multiplyScalar(mood.hemiI * 0.25);
      LIGHTMAP.causticAmt.value.y = fxTime;
    },
    /** Haze and shimmer settings for the post chain. */
    postParams(moodId) {
      const S = STYLE_FX[style] || STYLE_FX.dungeon, M = MOOD_FX[moodId] || MOOD_FX.lamp;
      const hz = preset ? preset.fx.haze : 1;
      return { haze: S.haze, hazeLevel: M.hazeLevel, hazeAmt: S.hazeAmt * M.haze * hz, shimmer: preset && preset.fx.shimmer && api.motion ? S.shimmer : 0 };
    },
    dispose() { flames.dispose(); air.dispose(); },
  };
  return api;
}
