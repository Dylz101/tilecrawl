import * as THREE from 'three';

// Built-in table: dark stained planks painted on a canvas. All variation comes from a local
// integer hash so the texture is identical on every load.
function hash2(x, y) { let h = (x * 374761393 + y * 668265263) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

export const TABLE_TEX_INCHES = 36;   // one texture tile covers this many inches

export function makeWoodTextures() {
  const W = 1024, H = 1024, planks = 6, ph = H / planks;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const col = mk(), bmp = mk();
  const g = col.getContext('2d'), b = bmp.getContext('2d');
  b.fillStyle = '#808080'; b.fillRect(0, 0, W, H);
  for (let p = 0; p < planks; p++) {
    const y0 = p * ph, v = hash2(p, 7);
    const base = [46 + v * 18, 30 + v * 11, 20 + v * 7];
    g.fillStyle = `rgb(${base[0] | 0},${base[1] | 0},${base[2] | 0})`;
    g.fillRect(0, y0, W, ph);
    // grain: wavy lines whose frequencies are integers so the left and right edges meet
    for (let l = 0; l < 70; l++) {
      const yy = y0 + hash2(p, l + 20) * ph, amp = 1 + hash2(p, l + 90) * 3.5;
      const f1 = 1 + Math.floor(hash2(p, l + 150) * 4), f2 = 3 + Math.floor(hash2(p, l + 210) * 6), ph1 = hash2(p, l) * 6.28;
      const dark = hash2(p, l + 300) < 0.6;
      g.strokeStyle = dark ? `rgba(12,6,3,${0.10 + hash2(p, l + 400) * 0.22})` : `rgba(120,80,50,${0.05 + hash2(p, l + 500) * 0.1})`;
      g.lineWidth = 0.6 + hash2(p, l + 600) * 1.8;
      g.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const y = yy + Math.sin(x / W * 6.283 * f1 + ph1) * amp + Math.sin(x / W * 6.283 * f2 + ph1 * 2) * amp * 0.35;
        x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
      }
      g.stroke();
      b.strokeStyle = dark ? 'rgba(40,40,40,0.5)' : 'rgba(200,200,200,0.25)'; b.lineWidth = g.lineWidth;
      b.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const y = yy + Math.sin(x / W * 6.283 * f1 + ph1) * amp + Math.sin(x / W * 6.283 * f2 + ph1 * 2) * amp * 0.35;
        x === 0 ? b.moveTo(x, y) : b.lineTo(x, y);
      }
      b.stroke();
    }
    // a knot or two, and the butt joint between boards
    const knots = hash2(p, 55) < 0.7 ? 1 : 0;
    for (let k = 0; k < knots; k++) {
      const kx = hash2(p, 61) * W, ky = y0 + ph * (0.3 + hash2(p, 62) * 0.4);
      for (let r = 5; r > 0; r--) { g.strokeStyle = `rgba(10,5,2,${0.08 + r * 0.05})`; g.lineWidth = 1.5; g.beginPath(); g.ellipse(kx, ky, r * 5, r * 2.2, 0, 0, 6.283); g.stroke(); }
    }
    const jx = hash2(p, 71) * W;
    g.fillStyle = 'rgba(4,2,1,0.85)'; g.fillRect(jx, y0, 2.5, ph);
    b.fillStyle = '#202020'; b.fillRect(jx, y0, 2.5, ph);
    g.fillStyle = 'rgba(3,1,0,0.9)'; g.fillRect(0, y0, W, 3);   // gap between boards
    b.fillStyle = '#101010'; b.fillRect(0, y0, W, 3);
  }
  // mottled stain wash
  for (let i = 0; i < 90; i++) {
    const x = hash2(i, 3) * W, y = hash2(i, 4) * H, r = 40 + hash2(i, 5) * 120;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${hash2(i, 6) < 0.5 ? '0,0,0' : '90,55,30'},${0.05 + hash2(i, 7) * 0.08})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(col, true), bump: tex(bmp, false) };
}

/** Radial fade to black, injected into any table material (built-in or supplied). */
export function patchTableFade(material, uniforms) {
  if (material.userData.__tableFade) { material.userData.__tableFade.u = uniforms; return; }
  const prev = material.onBeforeCompile;
  material.userData.__tableFade = { u: uniforms };
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev.call(material, shader, renderer);
    const u = material.userData.__tableFade.u;
    shader.uniforms.uFadeC = u.c; shader.uniforms.uFadeR = u.r; shader.uniforms.uLift = u.lift; shader.uniforms.uBg = u.bg;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTblW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTblW = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTblW; uniform vec2 uFadeC; uniform vec2 uFadeR; uniform float uLift; uniform vec3 uBg;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float tblD = length(vTblW.xz - uFadeC);
        float tblF = 1.0 - smoothstep(uFadeR.x, uFadeR.y, tblD);
        gl_FragColor.rgb = mix(uBg, gl_FragColor.rgb * uLift, tblF * tblF);`);
  };
  material.customProgramCacheKey = () => 'tablefade';
  material.needsUpdate = true;
}
