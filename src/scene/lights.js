import * as THREE from 'three';

// Pool of real PointLights. A LightSpec only costs anything when it wins one of the slots; the rest
// are drawn by their emissive flame alone. Intensity is in candela (decay 2, distances in inches),
// so SPEC_TO_CANDELA converts the abstract catalogue strength.
const SPEC_TO_CANDELA = 9;
const FADE_TIME = 0.28;      // slot cross-fade when its spec is swapped
const HYSTERESIS = 0.8;      // an incumbent keeps its slot unless a rival is 20% nearer

const tmpC = new THREE.Color();

export function createLightPool(scene, { count = 12, shadows = 2, shadowMap = 512 } = {}) {
  const slots = [];
  for (let i = 0; i < count; i++) {
    const light = new THREE.PointLight(0xffffff, 0, 10, 2);
    light.castShadow = false;
    // Lights and terrain are static (flicker only changes intensity), so a cube shadow map is drawn
    // once when a slot gets a new position, not six scene renders per light per frame.
    light.shadow.autoUpdate = false;
    light.shadow.mapSize.set(shadowMap, shadowMap);
    light.shadow.bias = -0.004;
    light.shadow.normalBias = 0.03;
    light.shadow.camera.near = 0.15;
    scene.add(light);
    slots.push({ light, spec: -1, level: 0, shadowOn: false });
  }
  let specs = [];
  let active = count;          // quality level may use fewer slots; the rest stay hidden

  const hash = i => { let h = (i + 1) * 2654435761 >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; return (h >>> 8) / 16777216 * 100; };
  // Sum of incommensurate sines: smooth, never periodic enough to notice, no RNG needed.
  const flick = (t, p) => 0.5 * Math.sin(t * 7.3 + p) + 0.3 * Math.sin(t * 12.9 + p * 1.7) + 0.2 * Math.sin(t * 3.1 + p * 2.3) * Math.sin(t * 19.7 + p);

  return {
    slots,
    get specCount() { return specs.length; },
    /** Quality hook: how many slots may light (<= count) and the point shadow map size. */
    setLimits({ count: n = count, shadowMap: sm = shadowMap } = {}) {
      active = Math.max(1, Math.min(count, n));
      slots.forEach((s, k) => { if (k >= active) { s.spec = -1; s.level = 0; } });
      for (const s of slots) {
        if (s.light.shadow.mapSize.x !== sm) {
          s.light.shadow.mapSize.set(sm, sm);
          if (s.light.shadow.map) { s.light.shadow.map.dispose(); s.light.shadow.map = null; }
        }
      }
    },
    /** Redraw every point shadow map on the next frame (geometry moved, e.g. walls lowering). */
    invalidateShadows() { for (const s of slots) s.light.shadow.needsUpdate = true; },
    setSpecs(list) {
      specs = Array.isArray(list) ? list : [];
      // Drop assignments that point past the new list; they fade out via level, so no pop.
      for (const s of slots) if (s.spec >= specs.length) s.spec = -1, s.level = 0;
    },
    /** Returns true while anything is still moving (fades or flicker) so the loop keeps rendering. */
    update(dt, time, target, p, motion = true) {
      let animating = false;
      const scale = p.pointScale;
      const held = new Set();
      for (const s of slots) if (s.spec >= 0) held.add(s.spec);

      const scored = [];
      for (let i = 0; i < specs.length; i++) {
        const sp = specs[i];
        if (!(sp.intensity > 0)) continue;
        const dx = sp.x - target.x, dy = (sp.y - target.y) * 0.5, dz = sp.z - target.z;
        scored.push({ i, d: (dx * dx + dy * dy + dz * dz) * (held.has(i) ? HYSTERESIS * HYSTERESIS : 1) });
      }
      scored.sort((a, b) => a.d - b.d);
      const chosen = new Set();
      for (let k = 0; k < scored.length && k < active; k++) chosen.add(scored[k].i);

      for (const s of slots) {
        if (s.spec < 0) continue;
        if (chosen.has(s.spec)) { s.level = Math.min(1, s.level + dt / FADE_TIME); chosen.delete(s.spec); }
        else { s.level -= dt / FADE_TIME; if (s.level <= 0) { s.level = 0; s.spec = -1; } }
        if (s.level < 1) animating = true;
      }
      // chosen now holds the winners without a slot; hand them out nearest first.
      if (chosen.size) {
        const rest = scored.filter(e => chosen.has(e.i));
        let r = 0;
        for (let n = 0; n < active; n++) { const s = slots[n]; if (s.spec < 0 && r < rest.length) { s.spec = rest[r++].i; s.level = 0; animating = true; } }
      }

      // Under the lamp the point lights are a rounding error; hiding them drops them from the shader
      // loop entirely, which is the single biggest saving on weak GPUs. The switch to a different
      // light count costs one program compile at the mood change, never per frame.
      const off = scale < 0.1;
      const wantShadow = p.shadowLights > 0.5;
      for (let n = 0; n < slots.length; n++) {
        const s = slots[n], L = s.light;
        L.visible = !off && n < active;
        if (s.spec < 0) { L.intensity = 0; if (s.shadowOn) { L.castShadow = false; s.shadowOn = false; } continue; }
        const sp = specs[s.spec];
        // without motion (low quality, reduced motion) lights hold steady and the loop can idle
        const f = sp.flicker > 0 && motion ? 1 + sp.flicker * 0.32 * flick(time, hash(s.spec)) : 1;
        if (sp.flicker > 0 && scale > 0.03 && motion) animating = true;
        const sh = n < shadows && wantShadow && s.level > 0.5;
        if (sh !== s.shadowOn) { L.castShadow = sh; s.shadowOn = sh; L.shadow.needsUpdate = true; }
        if (L.position.x !== sp.x || L.position.y !== sp.y || L.position.z !== sp.z || L.distance !== (sp.distance > 0 ? sp.distance : 8)) L.shadow.needsUpdate = true;
        L.position.set(sp.x, sp.y, sp.z);
        L.distance = sp.distance > 0 ? sp.distance : 8;
        if (sp.color === 'style' || sp.color == null) tmpC.setRGB(p.glow[0], p.glow[1], p.glow[2], THREE.SRGBColorSpace);
        else tmpC.set(sp.color);
        L.color.copy(tmpC);
        L.intensity = sp.intensity * SPEC_TO_CANDELA * scale * s.level * f;
      }
      return animating;
    },
    dispose() {
      for (const s of slots) { scene.remove(s.light); s.light.dispose(); }
    },
  };
}
