import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const D2R = Math.PI / 180;
const TABLE_Y = -0.5;
const MAX_POLAR = 87.5 * D2R;           // eye level without ever reaching the table plane
const FOV_NORMAL = 38, FOV_MINI = 72;
const TWEEN_TIME = 0.95;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Camera rig on top of OrbitControls. View state uses degrees and inches: az 0 = camera on the +Z
 * side looking north, increasing clockwise seen from above; el 0 = horizon, 90 = straight down.
 */
export function createCameraRig(camera, dom, { onChange, onUserStart } = {}) {
  camera.fov = FOV_NORMAL; camera.near = 0.05; camera.far = 600; camera.updateProjectionMatrix();

  const controls = new OrbitControls(camera, dom);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.screenSpacePanning = false;   // pan slides over the table instead of up the screen
  controls.minPolarAngle = 0;
  controls.maxPolarAngle = MAX_POLAR;
  controls.minAzimuthAngle = -Infinity; controls.maxAzimuthAngle = Infinity;
  controls.rotateSpeed = 0.8; controls.panSpeed = 0.9; controls.zoomSpeed = 0.9;
  controls.minDistance = 1.5; controls.maxDistance = 120;
  // Left drag / one finger moves the camera, right drag / two fingers turn it. The miniature's-eye
  // view is the exception (see the pointerdown hook below): moving the eye there is not useful.
  controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  dom.addEventListener('contextmenu', e => e.preventDefault());
  // OrbitControls reads the mapping at pointerdown; capture phase runs before its own listener.
  dom.addEventListener('pointerdown', () => {
    const eye = preset === 'mini';
    controls.mouseButtons.LEFT = eye ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
    controls.touches.ONE = eye ? THREE.TOUCH.ROTATE : THREE.TOUCH.PAN;
  }, true);

  let bounds = { minX: 0, maxX: 20, minZ: 0, maxZ: 20, maxY: 2 };
  let tween = null;
  let mini = { x: 1, y: 0, z: 1, dirX: 0, dirZ: 1 };
  let preset = 'iso';
  let dragging = false;
  let fovTarget = FOV_NORMAL;
  let turntable = false;
  const TURNTABLE_DEG_PER_S = 9;   // own loop instead of OrbitControls.autoRotate: that one feeds the damping inertia and coasts after a touch

  controls.addEventListener('start', () => { dragging = true; cancelTween(); if (onUserStart) onUserStart(); onChange && onChange(); });
  controls.addEventListener('end', () => { dragging = false; onChange && onChange(); });
  controls.addEventListener('change', () => onChange && onChange());

  function cancelTween() { tween = null; }

  const centre = () => ({ x: (bounds.minX + bounds.maxX) / 2, y: Math.max(0, bounds.maxY * 0.25), z: (bounds.minZ + bounds.maxZ) / 2 });

  function readState() {
    const t = controls.target, p = camera.position;
    const vx = p.x - t.x, vy = p.y - t.y, vz = p.z - t.z;
    const r = Math.hypot(vx, vy, vz);
    return { az: Math.atan2(vx, vz) / D2R, el: Math.asin(vy / (r || 1)) / D2R, dist: r, tx: t.x, ty: t.y, tz: t.z, fov: camera.fov };
  }

  function applyState(s) {
    const el = Math.min(89.99, Math.max(2.5, s.el)) * D2R, az = s.az * D2R;
    const dist = Math.min(controls.maxDistance, Math.max(controls.minDistance, s.dist));
    controls.target.set(s.tx, Math.max(0, s.ty), s.tz);
    camera.position.set(
      s.tx + dist * Math.cos(el) * Math.sin(az),
      Math.max(0, s.ty) + dist * Math.sin(el),
      s.tz + dist * Math.cos(el) * Math.cos(az));
    if (s.fov && Math.abs(s.fov - camera.fov) > 1e-4) { camera.fov = s.fov; camera.updateProjectionMatrix(); }
    controls.update();
  }

  // Fit distance so a w x d x h box centred at the target fills the view with a small margin.
  function fitDistance(elDeg, azDeg) {
    const w = bounds.maxX - bounds.minX, d = bounds.maxZ - bounds.minZ, h = Math.max(1, bounds.maxY + 0.5);
    const vf = camera.fov * D2R / 2, hf = Math.atan(Math.tan(vf) * camera.aspect);
    // Project the box into the camera's right/up frame to find its screen extent.
    const el = elDeg * D2R, az = azDeg * D2R;
    const rx = Math.cos(az), rz = -Math.sin(az);
    const ux = -Math.sin(el) * Math.sin(az), uy = Math.cos(el), uz = -Math.sin(el) * Math.cos(az);
    let hw = 0, hh = 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const sy of [-1, 1]) {
      const x = sx * w / 2, z = sz * d / 2, y = sy * h / 2;
      hw = Math.max(hw, Math.abs(x * rx + z * rz));
      hh = Math.max(hh, Math.abs(x * ux + y * uy + z * uz));
    }
    // Depth of the near corners eats into the field, so add the half depth along the view axis.
    const dv = Math.max(w, d) * 0.12 * Math.cos(el);
    return Math.max(hw / Math.tan(hf), hh / Math.tan(vf)) * 1.08 + dv;
  }

  // Screen space the interface keeps covered (px): presets frame the dungeon in what is left.
  let insets = { top: 0, right: 0, bottom: 0, left: 0 };
  const fitCam = new THREE.PerspectiveCamera();
  const fv = new THREE.Vector3(), ft = new THREE.Vector3();

  /**
   * Exact perspective fit: the distance at which the dungeon's box (table to wall tops) fills the
   * free part of the viewport, and the target shift that centres it there. Unlike fitDistance this
   * uses the real projection, so a portrait phone is filled across its narrow width.
   */
  function fitState(elDeg, azDeg, c) {
    const W = Math.max(1, dom.clientWidth || 1), H = Math.max(1, dom.clientHeight || 1);
    fitCam.fov = FOV_NORMAL; fitCam.aspect = W / H; fitCam.near = 0.05; fitCam.far = 2000; fitCam.updateProjectionMatrix();
    const x0 = -1 + 2 * insets.left / W, x1 = 1 - 2 * insets.right / W;
    const y0 = -1 + 2 * insets.bottom / H, y1 = 1 - 2 * insets.top / H;
    const portrait = H > W * 1.1;
    const m = portrait ? 0.035 : 0.07;   // breathing room, as a share of the free area
    const el = elDeg * D2R, az = azDeg * D2R;
    const xs = [bounds.minX, bounds.maxX], zs = [bounds.minZ, bounds.maxZ], ys = [TABLE_Y, bounds.maxY + 0.3];
    const ext = (d, t) => {
      fitCam.position.set(t.x + d * Math.cos(el) * Math.sin(az), t.y + d * Math.sin(el), t.z + d * Math.cos(el) * Math.cos(az));
      fitCam.up.set(0, 1, 0);
      if (elDeg > 89) fitCam.up.set(-Math.sin(az), 0, -Math.cos(az));   // straight down: keep the azimuth's north up
      fitCam.lookAt(t); fitCam.updateMatrixWorld(); fitCam.matrixWorldInverse.copy(fitCam.matrixWorld).invert();
      let a = Infinity, b = -Infinity, cMin = Infinity, cMax = -Infinity;
      for (const x of xs) for (const z of zs) for (const y of ys) {
        fv.set(x, y, z).project(fitCam);
        a = Math.min(a, fv.x); b = Math.max(b, fv.x); cMin = Math.min(cMin, fv.y); cMax = Math.max(cMax, fv.y);
      }
      return { x0: a, x1: b, y0: cMin, y1: cMax };
    };
    const t = ft.set(c.x, c.y, c.z);
    let d = fitDistance(elDeg, azDeg);
    const sinEl = Math.max(0.3, Math.sin(el));
    for (let it = 0; it < 3; it++) {
      let lo = 1, hi = Math.max(10, d * 4);
      for (let k = 0; k < 28; k++) {
        const mid = (lo + hi) / 2, e = ext(mid, t);
        if (e.x1 - e.x0 <= (x1 - x0) * (1 - m) && e.y1 - e.y0 <= (y1 - y0) * (1 - m)) hi = mid; else lo = mid;
      }
      d = hi;
      const e = ext(d, t);
      const cx = (e.x0 + e.x1) / 2 - (x0 + x1) / 2, cy = (e.y0 + e.y1) / 2 - (y0 + y1) / 2;
      const half = d * Math.tan(FOV_NORMAL * D2R / 2);
      const dx = cx * half * fitCam.aspect, dy = cy * half / sinEl;
      // move the target the way the box sits off centre: along screen right, and along the ground towards screen up
      t.x += Math.cos(az) * dx - Math.sin(az) * dy;
      t.z += -Math.sin(az) * dx - Math.cos(az) * dy;
    }
    return { dist: d, tx: t.x, ty: t.y, tz: t.z };
  }

  // In a portrait viewport the presets turn the dungeon so its long side runs up the screen: the
  // fit is limited by the narrow width, and a wide dungeon across it would be a small island.
  function portraitTurn() {
    const W = dom.clientWidth || 1, H = dom.clientHeight || 1;
    if (H < W * 1.15) return null;
    const w = bounds.maxX - bounds.minX, d = bounds.maxZ - bounds.minZ;
    return { wide: w > d * 1.08 };
  }

  function presetState(name) {
    const c = centre();
    const pt = portraitTurn();
    if (name === 'top') {
      const az = pt?.wide ? 90 : 0;
      return { az, el: 89.99, ...fitState(89.99, az, { x: c.x, y: 0, z: c.z }), fov: FOV_NORMAL };
    }
    if (name === 'mini') {
      const len = Math.hypot(mini.dirX, mini.dirZ) || 1, dx = mini.dirX / len, dz = mini.dirZ / len;
      const eyeY = mini.y + 1.2, dist = 2.0, el = 6;
      // Camera sits at the anchor; the orbit target is dist ahead and slightly lower so that
      // dragging orbits the eye around a point just in front of the figure.
      const hd = dist * Math.cos(el * D2R);
      return { az: Math.atan2(-dx, -dz) / D2R, el, dist, tx: mini.x + dx * hd, ty: eyeY - dist * Math.sin(el * D2R), tz: mini.z + dz * hd, fov: FOV_MINI };
    }
    const az = pt ? (pt.wide ? 68 : 22) : 28, el = pt ? 46 : 38;
    return { az, el, ...fitState(el, az, c), fov: FOV_NORMAL };
  }

  function updateLimits() {
    const iso = fitDistance(38, 28);
    controls.minDistance = 1.5;
    controls.maxDistance = Math.max(30, iso * 1.8);
    camera.far = Math.max(600, controls.maxDistance * 6);
    camera.updateProjectionMatrix();
  }

  function clampPan() {
    const t = controls.target, m = 3;
    const cx = Math.min(bounds.maxX + m, Math.max(bounds.minX - m, t.x));
    const cz = Math.min(bounds.maxZ + m, Math.max(bounds.minZ - m, t.z));
    const cy = Math.min(bounds.maxY + 4, Math.max(0, t.y));
    if (cx !== t.x || cy !== t.y || cz !== t.z) {
      camera.position.x += cx - t.x; camera.position.y += cy - t.y; camera.position.z += cz - t.z;
      t.set(cx, cy, cz);
    }
    // Last-resort backstop: the polar limit already keeps us above the table.
    if (camera.position.y < TABLE_Y + 0.25) camera.position.y = TABLE_Y + 0.25;
  }

  const rig = {
    controls,
    fovNormal: FOV_NORMAL,
    /** Pixels of the canvas the interface covers ({top,right,bottom,left}); used by the next preset. */
    setInsets(i) { insets = { top: 0, right: 0, bottom: 0, left: 0, ...i }; },
    get insets() { return { ...insets }; },
    get preset() { return preset; },
    get dragging() { return dragging; },
    get tweening() { return !!tween; },
    setBounds(b) { bounds = { ...b }; updateLimits(); },
    setMiniAnchor(a) { mini = { x: a.x, y: a.y || 0, z: a.z, dirX: a.dirX ?? 0, dirZ: a.dirZ ?? 1 }; },
    setView(name, animate = true) {
      preset = name;
      const to = presetState(name);
      fovTarget = to.fov;
      if (!animate) { cancelTween(); applyState(to); clampPan(); onChange && onChange(); return; }
      const from = readState();
      let d = ((to.az - from.az + 540) % 360) - 180;
      tween = { from, to: { ...to, az: from.az + d }, t: 0 };
      onChange && onChange();
    },
    getViewState() {
      const s = readState();
      return { az: s.az, el: s.el, dist: s.dist, tx: s.tx, ty: s.ty, tz: s.tz, fov: s.fov };
    },
    /** `fov` (degrees) also becomes the lens the rig settles on, so a flight can leave the eye-level lens. */
    setViewState(v) {
      cancelTween();
      if (v.fov) fovTarget = v.fov;
      const s = { ...readState(), ...v };
      applyState(s); clampPan();
      onChange && onChange();
    },
    setTurntable(on) {
      turntable = !!on;
      if (on) {
        // Rotate around the content centre, not wherever the pan left the target.
        const c = centre(), s = readState();
        cancelTween();
        tween = { from: s, to: { ...s, tx: c.x, ty: c.y, tz: c.z }, t: 0 };
      }
      onChange && onChange();
    },
    get turntable() { return turntable; },
    /** Advance tween and damping. Returns true while another frame is needed. */
    update(dt) {
      let again = false;
      if (tween) {
        tween.t = Math.min(1, tween.t + dt / TWEEN_TIME);
        const e = ease(tween.t), a = tween.from, b = tween.to, L = (x, y) => x + (y - x) * e;
        applyState({ az: L(a.az, b.az), el: L(a.el, b.el), dist: L(a.dist, b.dist), tx: L(a.tx, b.tx), ty: L(a.ty, b.ty), tz: L(a.tz, b.tz), fov: L(a.fov, b.fov) });
        if (tween.t >= 1) tween = null;
        again = true;
      } else if (Math.abs(camera.fov - fovTarget) > 0.01 && !dragging) {
        camera.fov += (fovTarget - camera.fov) * 0.2; camera.updateProjectionMatrix(); again = true;
      }
      if (turntable && !dragging && !tween) {
        const s = readState(); s.az += TURNTABLE_DEG_PER_S * dt; applyState(s); again = true;
      }
      if (controls.update(dt)) again = true;
      clampPan();
      return again || dragging;
    },
    dispose() { controls.dispose(); },
  };
  // The stage exposes `controls` but not the rig; the interface reaches insets and the lens through here.
  controls.rig = rig;
  return rig;
}
