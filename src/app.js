// App state and glue: settings -> pipeline -> materials -> build -> stage (SPEC section 5, App).
import * as THREE from 'three';
import { createStage } from './scene/stage.js';
import { createMaterialSet } from './paint/materials.js';
import { buildDungeon } from './pipeline.js';
import { buildDungeonGroup } from './build/index.js';
import { normaliseSettings, encodeCode, decodeCode, randomSeed, DEFAULT_SETTINGS } from './code.js';
import { makeRng } from './shared/rng.js';
import { TILE, DX, DY } from './shared/constants.js';

// Prop meshes and materials are optional: without them the dungeon renders bare.
let propLib = null, propMatsMod = null;
try { propLib = await import('./props/lib.js'); } catch (e) { propLib = null; }
try { propMatsMod = await import('./props/materials.js'); } catch (e) { propMatsMod = null; }

const STRUCT_SLOTS = ['floor', 'wall', 'trim', 'riser', 'liquidBed', 'wood', 'iron'];
const PROP_SLOTS = ['stone', 'gold', 'bone', 'cloth'];
// setting: 'carved' (dungeon cut into rock in darkness, the default) | 'table' (v1 wood table), SPEC 7.4.
// minis stays accepted as a view key but nothing draws miniatures any more (SPEC 7.1).
export const DEFAULT_VIEW = Object.freeze({ mood: 'lamp', cutaway: 0, labels: true, minis: false, turntable: false, preset: 'iso', revealSecrets: false, setting: 'carved' });
const SETTINGS = ['carved', 'table'];

/**
 * @param {{ canvas: HTMLCanvasElement, labelLayer?: HTMLElement }} opts
 */
export function createApp({ canvas, labelLayer = null }) {
  const stage = createStage(canvas);
  const listeners = { generated: new Set(), view: new Set(), busy: new Set(), error: new Set() };
  const emit = (ev, data) => { for (const cb of listeners[ev] || []) { try { cb(data); } catch (e) { console.error(e); } } };
  let settings = normaliseSettings(DEFAULT_SETTINGS);
  const view = { ...DEFAULT_VIEW };
  let result = null, build = null, token = 0, busy = false, first = true;
  let labelEls = [];
  const tmp = new THREE.Vector3();

  /** Wall height as the builder's cutaway amount: 0 full, 0.5 half, 1 low. Booleans still work. */
  const cutAmount = v => (v === true ? 1 : !v ? 0 : Math.min(1, Math.max(0, Number(v) || 0)));

  function setBusy(b) { if (b !== busy) { busy = b; emit('busy', b); } }

  function applyViewToBuild() {
    if (!build) return;
    build.setCutaway(cutAmount(view.cutaway));
    build.setRevealSecrets(view.revealSecrets);
    build.setMinis(view.minis);
    build.setSetting?.(view.setting);
    if (labelLayer) labelLayer.style.display = view.labels ? '' : 'none';
  }

  function makeLabels() {
    if (!labelLayer) return;
    for (const el of labelEls) el.remove();
    labelEls = [];
    if (!build) return;
    for (const L of build.labels) {
      // Buttons, so markers can be clicked and reached from the keyboard; the UI styles .tc-label.
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'tc-label';
      el.textContent = String(L.number);
      el.setAttribute('aria-label', `Area ${L.number}`);
      el.dataset.number = String(L.number);
      el.dataset.region = String(L.regionId);
      if (!el.style.position) Object.assign(el.style, { position: 'absolute', left: '0', top: '0', willChange: 'transform' });
      labelLayer.appendChild(el);
      labelEls.push(el);
    }
  }

  const camPos = new THREE.Vector3(), camDir = new THREE.Vector3();
  let labelFade = null;   // (x, y) -> 0..1 from the UI: dims markers under its own chrome
  function placeLabels() {
    if (!labelLayer || !build || !view.labels || !labelEls.length) return;
    const cam = stage.camera;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    cam.getWorldPosition(camPos); cam.getWorldDirection(camDir);
    const tgt = stage.controls?.target;
    // Markers of distant rooms fade when the camera is close to the floor (miniature's eye), so the
    // near rooms read first; from the usual overview distances nothing fades.
    const ref = Math.max(6, tgt ? camPos.distanceTo(tgt) : 40);
    build.labels.forEach((L, k) => {
      const el = labelEls[k];
      tmp.set(L.x, L.y, L.z);
      const ahead = tmp.clone().sub(camPos).dot(camDir);
      const d = tmp.distanceTo(camPos);
      tmp.project(cam);
      const sx = (tmp.x + 1) / 2 * w, sy = (1 - tmp.y) / 2 * h;
      // Hide markers behind the camera (a projected point behind it lands mirrored on screen) or off screen.
      if (ahead < 0.3 || tmp.z > 1 || sx < -40 || sx > w + 40 || sy < -60 || sy > h + 40) {
        if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
        return;
      }
      el.style.visibility = '';
      let fade = Math.min(1, Math.max(0.3, 1 - (d - ref * 3) / (ref * 3)));
      if (labelFade) fade = Math.min(fade, labelFade(sx, sy - 22));
      el.style.opacity = fade < 1 ? fade.toFixed(2) : '';
      // Centred on the anchor, raised by --tc-lift (set by the UI's CSS so a stem can reach down to the anchor).
      el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%) translateY(calc(-1 * var(--tc-lift, 0px)))`;
    });
  }

  // Liquids and flame flicker advance only while the stage allows motion (quality, reduced motion);
  // the stage keeps frames coming for its own effects, so here only wall movement asks for more.
  let animT = 0;
  stage.onFrame((dt, t) => {
    let again = false;
    if (build) {
      if (stage.motion !== false) animT = t;
      build.update(dt, animT);
      if (build.cutMoving) { again = true; stage.setLights(build.currentLights()); }
    }
    placeLabels();
    return again;
  });

  /** Regenerate with the given settings changes. Resolves when the new dungeon is on the table. */
  async function generate(partial = {}) {
    const my = ++token;
    settings = normaliseSettings({ ...settings, ...partial });
    setBusy(true);
    try {
      await new Promise(r => setTimeout(r, 0));   // let the busy state paint
      let res;
      try { res = buildDungeon(settings); }
      catch (err) { console.error(err); emit('error', { settings: { ...settings }, error: err }); return null; }
      if (my !== token) return null;
      const style = res.dungeon.style;
      const set = createMaterialSet(style);
      await set.warm([...STRUCT_SLOTS, ...(propLib ? PROP_SLOTS : [])]);
      if (my !== token) return null;
      const propMaterials = propMatsMod && propLib ? propMatsMod.createPropMaterials(set, style) : null;
      const next = buildDungeonGroup({
        dungeon: res.dungeon, parts: res.parts, materialSet: set,
        propLib, propMaterials, tick: propMatsMod?.tickPropMaterials || null, glow: propMatsMod?.STYLE_GLOW || null,
        setting: view.setting,
      });
      if (my !== token) { next.dispose(); return null; }
      // swap: the old dungeon stays until the new one is complete, then goes in one frame
      const old = build;
      build = next; result = res;
      applyViewToBuild();
      build.setCutaway(cutAmount(view.cutaway), true);
      stage.setSetting?.(view.setting, style);
      stage.setContent(build.group, build.bounds);
      stage.setSettingBounds?.(build.settingBounds);
      stage.setEffectsSource?.(build, style);
      build.group.traverse(o => { if (o.isMesh && o.userData.noCast) o.castShadow = false; });
      stage.setLights(build.currentLights());
      stage.setMood(view.mood, style);
      const e = res.dungeon.entrance;
      const ei = e.ty * res.dungeon.w + e.tx;
      stage.setMiniAnchor({
        x: (e.tx + 0.5) * TILE + DX[e.dir] * 0.45, y: res.dungeon.level[ei], z: (e.ty + 0.5) * TILE + DY[e.dir] * 0.45,
        dirX: -DX[e.dir], dirZ: -DY[e.dir],
      });
      stage.setView(view.preset, { animate: !first });
      first = false;
      if (old) old.dispose();
      makeLabels();
      if (typeof location !== 'undefined' && app.syncHash) { try { history.replaceState(null, '', '#' + res.code); } catch (er) { /* sandboxed */ } }
      emit('generated', app);
      return app;
    } finally {
      if (my === token) setBusy(false);
    }
  }

  function setView(partial = {}) {
    const prev = { ...view };
    const p = { ...partial };
    if ('cutaway' in p) p.cutaway = cutAmount(p.cutaway);
    if ('setting' in p && !SETTINGS.includes(p.setting)) delete p.setting;
    delete p.animate;
    Object.assign(view, p);
    if (view.mood !== prev.mood && build) stage.setMood(view.mood, result.dungeon.style);
    if (view.turntable !== prev.turntable) stage.setTurntable(view.turntable);
    if (view.setting !== prev.setting) {
      if (build) build.setSetting?.(view.setting);
      stage.setSetting?.(view.setting, result?.dungeon?.style);
      if (build) stage.setSettingBounds?.(build.settingBounds);
    }
    if (partial.preset) stage.setView(view.preset, { animate: partial.animate !== false });
    applyViewToBuild();
    stage.requestRender();
    emit('view', view);
    return view;
  }

  function randomise() {
    const buf = new Uint32Array(2);
    (globalThis.crypto || { getRandomValues: a => { a[0] = 1234567; a[1] = 89; return a; } }).getRandomValues(buf);
    return generate({ seed: randomSeed(makeRng(`roll|${buf[0]}|${buf[1]}`)) });
  }

  const app = {
    stage,
    syncHash: false,
    get settings() { return { ...settings }; },
    get view() { return { ...view }; },
    get dungeon() { return result?.dungeon || null; },
    get key() { return result?.key || null; },
    get buildList() { return result?.buildList || null; },
    get parts() { return result?.parts || null; },
    get code() { return result ? result.code : encodeCode(settings); },
    get busy() { return busy; },
    get build() { return build; },
    generate, setView, randomise,
    /** Load a dungeon code; returns false when it does not parse. */
    /** Optional (x, y) -> opacity for markers at that screen point (the UI dims those under its title). */
    setLabelFade(fn) { labelFade = typeof fn === 'function' ? fn : null; },
    loadCode(code) { const s = decodeCode(code); if (!s) return false; generate(s); return true; },
    on(ev, cb) { (listeners[ev] ||= new Set()).add(cb); return () => listeners[ev].delete(cb); },
    /** Renderer numbers for the last frame plus build stats. */
    stats() {
      const info = stage.renderer.info;
      return { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures, programs: info.programs?.length, build: build?.stats, timings: result?.timings };
    },
    dispose() { if (build) build.dispose(); stage.dispose(); },
  };
  return app;
}
