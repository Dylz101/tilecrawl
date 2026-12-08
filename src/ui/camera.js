// Camera flights for the interface: to a room, back to north-up. Runs on the stage's frame loop
// through setViewState, so the stage keeps owning the camera; any drag cancels the flight.
import { TILE } from '../shared/constants.js';
import { reducedMotion } from './dom.js';

const D2R = Math.PI / 180;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function createFlight(app) {
  const stage = app.stage;
  let fl = null;
  stage.controls.addEventListener('start', () => { fl = null; });
  stage.onFrame(dt => {
    if (!fl) return false;
    fl.t = Math.min(1, fl.t + dt / fl.dur);
    const e = ease(fl.t), a = fl.from, b = fl.to, L = k => a[k] + (b[k] - a[k]) * e;
    const v = { az: L('az'), el: L('el'), dist: L('dist'), tx: L('tx'), ty: L('ty'), tz: L('tz') };
    if (a.fov && b.fov) v.fov = L('fov');
    stage.setViewState(v);
    if (fl.t >= 1) { fl = null; return false; }
    return true;
  });

  function to(target, { instant = false, dur = 0.9 } = {}) {
    const from = stage.getViewState();
    const goal = { ...from, ...target };
    goal.az = from.az + ((((goal.az - from.az) % 360) + 540) % 360 - 180);   // the short way round
    if (instant || reducedMotion()) { fl = null; stage.setViewState(goal); return; }
    fl = { from, to: goal, t: 0, dur };
    stage.requestRender();
  }

  /**
   * View of one keyed area. `offset` is where on screen the room should land, in px from the
   * canvas centre (+x right, +y down), so it is not hidden behind an open sheet.
   */
  function roomState(number, offset = { x: 0, y: 0 }) {
    const build = app.build, d = app.dungeon;
    const L = build?.labels.find(l => l.number === number);
    if (!L) return null;
    const r = d.regions[L.regionId];
    const ext = Math.max(r.x1 - r.x0 + 1, r.y1 - r.y0 + 1) * TILE;
    const cur = stage.getViewState();
    const cam = stage.camera;
    // Rooms are always shown through the normal lens, even when flying out of the eye-level view.
    const normal = stage.controls.rig?.fovNormal || cam.fov;
    const fov = normal * D2R;
    const el = cur.el > 75 ? 89 : 54;
    // Frame the room with about its own width of context around it.
    // Fit to the narrower of the two fields of view, so a portrait phone still shows the whole room.
    const aspect = cam.aspect || 1, half = Math.min(Math.tan(fov / 2), Math.tan(fov / 2) * aspect);
    const dist = Math.min(80, Math.max(aspect < 1 ? 22 : 16, (ext * 1.6) / half + 8));
    const h = Math.max(1, cam.aspect ? (stage.renderer.domElement.clientHeight || 600) : 600);
    const wpp = (2 * dist * Math.tan(fov / 2)) / h;
    const az = cur.az * D2R, s = Math.max(0.3, Math.sin(el * D2R));
    const rx = Math.cos(az), rz = -Math.sin(az), fx = -Math.sin(az), fz = -Math.cos(az);
    const ox = offset.x * wpp, oy = offset.y * wpp / s;
    return { az: cur.az, el, dist, fov: normal, tx: L.x - rx * ox + fx * oy, ty: Math.max(0, L.y - 0.25), tz: L.z - rz * ox + fz * oy };
  }

  return { to, roomState, cancel() { fl = null; }, get flying() { return !!fl; } };
}

/** Pixels per inch at the orbit target, for the scale bar. */
export function pixelsPerInch(stage) {
  const v = stage.getViewState(), cam = stage.camera;
  const h = stage.renderer.domElement.clientHeight || 600;
  return h / (2 * v.dist * Math.tan((cam.fov * D2R) / 2));
}
