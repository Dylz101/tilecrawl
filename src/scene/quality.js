// Shared render quality level (SPEC 7.2). The stage owns it; geometry, texture and effect code read
// it from here (or through stage.quality) instead of sniffing the device themselves.

export const QUALITY_LEVELS = ['high', 'medium', 'low'];

/**
 * What each level switches on. Pure data so other modules can read budgets without the stage.
 * ao: null = off, otherwise the occlusion buffer scale against the frame. dof: max blur radius in
 * pixels at 1x (0 = off). msaa: scene target samples. pixelRatio: cap on devicePixelRatio.
 * fx: motion = animated effects and liquids run (continuous frames); particles = share of the
 * per-style particle budget; halos = flame halos and light glows; shimmer = heat distortion; haze.
 */
export const QUALITY_PRESETS = {
  high:   { pixelRatio: 2,   msaa: 4, smaa: true,  ao: 1.0, aoSamples: 16, dof: 9, bloomScale: 1.0, shadowMap: 4096, shadowSoft: 'pcss', pointShadowMap: 512, pointLights: 16, maxTriangles: 4e6, maxDrawCalls: 350,
            fx: { motion: true, particles: 1, halos: true, shimmer: true, haze: 1 } },
  medium: { pixelRatio: 1.5, msaa: 2, smaa: true,  ao: 0.5, aoSamples: 12, dof: 0, bloomScale: 0.75, shadowMap: 2048, shadowSoft: 'pcss', pointShadowMap: 256, pointLights: 12, maxTriangles: 2e6, maxDrawCalls: 250,
            fx: { motion: true, particles: 0.45, halos: true, shimmer: false, haze: 1 } },
  low:    { pixelRatio: 1,   msaa: 0, smaa: true,  ao: null, aoSamples: 0, dof: 0, bloomScale: 0.5, shadowMap: 1024, shadowSoft: 'pcf', pointShadowMap: 256, pointLights: 8, maxTriangles: 1e6, maxDrawCalls: 200,
            fx: { motion: false, particles: 0, halos: false, shimmer: false, haze: 0.7 } },
};

const state = { requested: 'auto', level: 'high' };
const listeners = new Set();

/** Resolved level: 'high' | 'medium' | 'low'. */
export function getQuality() { return state.level; }
/** What the user asked for: 'auto' | 'high' | 'medium' | 'low'. */
export function getRequestedQuality() { return state.requested; }
export function getQualityPreset(level = state.level) { return QUALITY_PRESETS[level] || QUALITY_PRESETS.high; }

/** cb(level, requested) after every change; returns an unsubscribe function. */
export function onQualityChange(cb) { listeners.add(cb); return () => listeners.delete(cb); }

/** Used by the stage only. */
export function _setQualityState(requested, level) {
  const changed = state.level !== level || state.requested !== requested;
  state.requested = requested; state.level = level;
  if (changed) for (const cb of [...listeners]) { try { cb(level, requested); } catch (e) { console.error(e); } }
}

/**
 * Starting level for 'auto' from device hints only (no user-agent strings): touch-first small
 * screens start low, few cores or little memory start medium, everything else high. The measured
 * step-down in the stage corrects a wrong guess within the first second of motion.
 */
export function guessQuality(renderer) {
  try {
    if (renderer && renderer.capabilities && !renderer.capabilities.isWebGL2) return 'low';
    // a software rasteriser (no usable GPU) cannot carry the chain: start at the cheapest path
    const gl = renderer && renderer.getContext && renderer.getContext();
    const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const name = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    if (/swiftshader|llvmpipe|softpipe|software/i.test(name)) return 'low';
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const small = typeof screen !== 'undefined' && Math.min(screen.width || 9999, screen.height || 9999) < 700;
    if (coarse && small) return 'low';
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    const mem = nav.deviceMemory || 8, cores = nav.hardwareConcurrency || 8;
    if (coarse || mem <= 4 || cores <= 4) return 'medium';
  } catch (e) { /* hints are optional */ }
  return 'high';
}
