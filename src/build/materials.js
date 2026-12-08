// Materials for the builder. Structural pieces reuse the paint module's materials directly; pieces
// that sink in cutaway get a clone with a small vertex patch (and matching shadow-depth materials so
// shadows sink with them). Sinking is a per-instance (or per-vertex, for merged meshes) attribute
// `aSink` in inches, scaled by one shared uniform, so the whole cutaway is one uniform write.
import * as THREE from 'three';

const PLACEHOLDER = {
  floor: 0x77736c, wall: 0x6d6a64, trim: 0x8a857c, riser: 0x5a5650, liquidBed: 0x3a3a34, stone: 0x8a857c,
  wood: 0x6e4a2c, iron: 0x55575c, gold: 0xc89a3c, bone: 0xd6ccb0, cloth: 0x7c2a26,
};

const SINK_COMMON = /* glsl */`
attribute float aSink;
uniform float tcCut;
varying float vTcSinkY;
`;
const SINK_VERTEX = /* glsl */`
#include <begin_vertex>
transformed.y -= aSink * tcCut;
vTcSinkY = transformed.y;
`;
const CLIP_FRAG = /* glsl */`
#include <clipping_planes_fragment>
#ifdef TC_CLIP
  if ( vTcSinkY < -0.495 ) discard;
#endif
`;

function patchSink(shader, cutU, clip) {
  shader.uniforms.tcCut = cutU;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + SINK_COMMON)
    .replace('#include <begin_vertex>', SINK_VERTEX);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vTcSinkY;\n' + (clip ? '#define TC_CLIP\n' : ''))
    .replace('#include <clipping_planes_fragment>', CLIP_FRAG);
}

/**
 * Per-build material factory. get(slot, mode) with mode 'plain' | 'sink' | 'clip' (sink + discard
 * below the floor line, for walls and door parts that would otherwise poke out of raised risers).
 */
export function createBuildMaterials(materialSet, styleId) {
  const cut = { value: 0 };
  const cache = new Map();
  const owned = [];
  const base = (slot) => {
    const s = materialSet?.slots?.[slot];
    if (s?.material) return s.material;
    const key = 'ph:' + slot;
    if (!cache.has(key)) {
      const m = new THREE.MeshStandardMaterial({ color: PLACEHOLDER[slot] ?? 0x808080, roughness: 0.9, metalness: slot === 'iron' || slot === 'gold' ? 0.6 : 0 });
      m.name = 'build:ph:' + slot; owned.push(m); cache.set(key, m);
    }
    return cache.get(key);
  };
  const derive = (src, mode, tag) => {
    const m = src.clone();
    const orig = src.onBeforeCompile;
    const origKey = src.customProgramCacheKey ? src.customProgramCacheKey() : '';
    const clip = mode === 'clip';
    m.onBeforeCompile = (shader, r) => {
      if (orig && orig !== THREE.Material.prototype.onBeforeCompile) orig.call(src, shader, r);
      patchSink(shader, cut, clip);
    };
    m.customProgramCacheKey = () => `${origKey}|tc-sink-${clip ? 'clip' : 'move'}|${tag || ''}`;
    m.userData = { ...src.userData };
    m.name = (src.name || 'mat') + '+' + mode;
    owned.push(m);
    return m;
  };
  const api = {
    cut,
    get(slot, mode = 'plain') {
      const src = base(slot);
      if (mode === 'plain') return src;
      const key = slot + '|' + mode;
      if (!cache.has(key)) cache.set(key, derive(src, mode));
      return cache.get(key);
    },
    /** Sinking clone of an arbitrary material (prop materials). */
    wrap(src, mode = 'sink') {
      const key = src.uuid + '|' + mode;
      if (!cache.has(key)) cache.set(key, derive(src, mode, src.name));
      return cache.get(key);
    },
    /** Shadow materials that follow the sink so cutaway shadows shrink with the walls. */
    depth(clip) {
      const key = 'depth|' + clip;
      if (!cache.has(key)) {
        const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
        d.onBeforeCompile = sh => patchSink(sh, cut, clip);
        d.customProgramCacheKey = () => 'tc-depth-sink-' + clip;
        const ds = new THREE.MeshDistanceMaterial();
        ds.onBeforeCompile = sh => patchSink(sh, cut, clip);
        ds.customProgramCacheKey = () => 'tc-dist-sink-' + clip;
        owned.push(d, ds);
        cache.set(key, { depth: d, distance: ds });
      }
      return cache.get(key);
    },
    dispose() { for (const m of owned) m.dispose(); owned.length = 0; cache.clear(); },
  };
  return api;
}
