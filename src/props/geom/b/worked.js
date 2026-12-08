// Worked pieces: wall_carving, pipe, pressure_plate, spikes, trapdoor, grate, urns, obelisk.
// Crisp bevelled solids (rounded convex hulls with exact normals), crease-shaded lathes and, for
// the relief and the broken urn, sculpted fields. Builders take (variant, { detail }).
import { THREE, makeKit2, detailOf, fbm, vnoise, sculpt, SD, rhull, rbox, clathe, tube, mat, boxOcc, makeGlyph, uni, cap, ell, sph, sub, isect, nearDisp } from './util-b.js';

const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
// kit.build shrinks to fit inside limit minus a small margin; pass the margin back so the
// catalogue size itself is the bound (flat pieces must reach their full catalogue height).
const lim = (w, d, h) => [w + 0.0095, d + 0.0095, h + 0.005];

/** Add a rounded box and register it as an AO occluder. p = base centre, r = [rx, ry, rz]. */
function box(kit, slot, w, h, d, p, o = {}) {
  const m = o.m || mat(p, o.r || [0, 0, 0]);
  const id = kit.newId();
  kit.occ(boxOcc(m, w, h, d, Math.min(o.bevel ?? 0.01, w / 2, h / 2, d / 2)), id);
  kit.add(slot, rbox(w, h, d, o.bevel ?? 0.01, o.seg ?? kit.pick(2, 0.5, 0)), { m, id, tint: o.tint, vfn: o.vfn, rgb: o.rgb });
}
/** Hex bolt head with a washer: base on y = 0 in its own frame. */
function bolt(kit, slot, r, h, m, tint = 1.05) {
  const pts = [];
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + Math.PI / 6; pts.push([Math.cos(a) * r, h * 0.35, Math.sin(a) * r], [Math.cos(a) * r, h, Math.sin(a) * r]); }
  kit.add(slot, rhull(pts, r * 0.12, kit.pick(1, 0, 0)), { m, tint });
  if (kit.detail === 'high') kit.add(slot, clathe([[0.001, 0], [r * 1.35, 0], [r * 1.35, h * 0.3], [0.001, h * 0.36]], 10), { m, tint: tint * 0.95 });
}
/** Domed rivet head, base on y = 0. */
function rivet(kit, slot, r, m, tint = 1.06) {
  if (kit.detail === 'low') return;
  const n = kit.pick(3, 1, 1), prof = [];
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; prof.push([Math.max(0.0005, Math.cos(a) * r), Math.sin(a) * r * 0.7]); }
  kit.add(slot, clathe(prof, kit.pick(8, 6, 6), 60), { m, tint });
}

// ---- pressure_plate -------------------------------------------------------------------------
function pressurePlate(v, opts) {
  const kit = makeKit2('pressure_plate', v, 0.06, detailOf(opts)), rng = kit.rng;
  const S = (w, h, d, p, o) => box(kit, 'stone', w, h, d, p, o);
  if (v === 0) {
    // four bevelled kerb stones round a slightly sunk, slightly tilted plate with a carved boss
    const fw = 0.11;
    S(0.9, 0.05, fw, [0, -0.01, -0.45 + fw / 2], { bevel: 0.012, tint: 0.92 });
    S(0.9, 0.048, fw, [0, -0.01, 0.45 - fw / 2], { bevel: 0.012, tint: 0.95 });
    S(fw, 0.046, 0.9 - fw * 2 - 0.01, [-0.45 + fw / 2, -0.01, 0], { bevel: 0.012, tint: 0.9 });
    S(fw, 0.05, 0.9 - fw * 2 - 0.01, [0.45 - fw / 2, -0.01, 0], { bevel: 0.012, tint: 0.94 });
    S(0.65, 0.056, 0.65, [0, -0.01, 0], { r: [0.008, 0.02, -0.006], bevel: 0.014, tint: 1.04 });
    // carved boss: a low ring and a raised cross, worn smooth
    kit.add('stone', clathe([[0.12, 0.04], [0.15, 0.04], [0.155, 0.054], [0.145, 0.06], [0.125, 0.06], [0.115, 0.054]], kit.n(32, 8), 50), { tint: 1.08 });
    S(0.06, 0.02, 0.42, [0, 0.04, 0], { bevel: 0.006, tint: 1.06 }); S(0.42, 0.02, 0.06, [0, 0.04, 0], { bevel: 0.006, tint: 1.06 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) S(0.07, 0.014, 0.07, [sx * 0.24, 0.04, sz * 0.24], { r: [0, Math.PI / 4, 0], bevel: 0.006, tint: 1.04 });
  } else {
    // round plate in a ring of wedge stones
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a0 = i / n * TAU + 0.004, a1 = (i + 1) / n * TAU - 0.004, pts = [];
      for (const a of [a0, lerp(a0, a1, 0.25), (a0 + a1) / 2, lerp(a0, a1, 0.75), a1]) for (const r of [0.33, 0.44]) for (const y of [-0.01, 0.044 + (i % 3) * 0.002]) pts.push([Math.cos(a) * r, y, Math.sin(a) * r]);
      kit.add('stone', rhull(pts, 0.01, kit.pick(1, 0.5, 0)), { tint: rng.range(0.88, 0.98) });
    }
    kit.add('stone', clathe([[0.001, -0.01], [0.315, -0.01], [0.315, 0.04], [0.3, 0.054], [0.001, 0.054]], kit.n(36, 8), 40), { tint: 1.04 });
    // concentric worn grooves read as raised rings between them
    for (const [r0, r1] of [[0.2, 0.235], [0.08, 0.11]]) kit.add('stone', clathe([[r0, 0.053], [r0 + 0.005, 0.06], [r1 - 0.005, 0.06], [r1, 0.053]], kit.n(32, 6), 50), { tint: 1.08 });
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3; S(0.05, 0.012, 0.075, [Math.cos(a) * 0.16, 0.048, Math.sin(a) * 0.16], { r: [0, -a, 0], bevel: 0.005, tint: 1.06 }); }
  }
  return kit.build({ limit: lim(0.9, 0.9, 0.06), ao: 0.6, aoDist: 0.03 });
}

// ---- spikes ---------------------------------------------------------------------------------
function spikes(v, opts) {
  const kit = makeKit2('spikes', v, 0.5, detailOf(opts)), rng = kit.rng;
  const I = 'iron';
  box(kit, I, 0.95, 0.055, 0.95, [0, -0.01, 0], { bevel: 0.018, tint: 0.9 });
  // riveted rim strips
  for (const s of [-1, 1]) {
    box(kit, I, 0.9, 0.012, 0.06, [0, 0.045, s * 0.43], { bevel: 0.005, tint: 0.95 });
    box(kit, I, 0.06, 0.012, 0.78, [s * 0.43, 0.045, 0], { bevel: 0.005, tint: 0.95 });
    for (let k = -2; k <= 2; k++) { rivet(kit, I, 0.014, mat([k * 0.2, 0.057, s * 0.43])); rivet(kit, I, 0.014, mat([s * 0.43, 0.057, k * 0.17])); }
  }
  const n = 4, step = 0.18, seg = kit.n(12, 4);
  const prof = (h, r) => kit.detail === 'low' ? [[r, 0], [r * 0.75, h * 0.5], [0.003, h]] : [[r * 1.0, 0], [r * 0.95, h * 0.18], [r * 0.7, h * 0.55], [r * 0.32, h * 0.86], [0.003, h]];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x = (i - (n - 1) / 2) * step, z = (j - (n - 1) / 2) * step;
    // socket: a raised collar round a dark hole
    if (kit.detail !== 'low') kit.add(I, clathe(kit.detail === 'high' ? [[0.032, 0.045], [0.05, 0.045], [0.052, 0.062], [0.042, 0.068], [0.03, 0.064], [0.03, 0.05]] : [[0.05, 0.045], [0.05, 0.064], [0.03, 0.064]], kit.n(16, 5), 45), { p: [x, 0, z], tint: 1.02 });
    kit.add(I, clathe([[0.001, 0.05], [0.031, 0.05]], kit.n(12, 4)), { p: [x, 0.002, z], tint: 0.55 });
    let h = 0.42 + rng.range(-0.04, 0.03), r = 0.034;
    const retract = v === 1 && (i + j) % 2 === 0;
    if (retract) h = 0.1 + rng.range(0, 0.06);
    if (v === 1 && i === 3 && j === 0) continue;
    const bent = rng.chance(0.18) ? rng.range(0.12, 0.3) : rng.range(-0.04, 0.04);
    kit.add(I, clathe(prof(h, r), seg, 35), { m: mat([x, 0.05, z], [bent, rng.range(0, TAU), rng.range(-0.04, 0.04)]), tint: rng.range(0.98, 1.12), uv: 'cyl', vfn: (p) => 1 + 0.12 * clamp((p.y - 0.25) / 0.2, 0, 1) });
  }
  return kit.build({ limit: lim(0.95, 0.95, 0.5), ao: 0.55, aoDist: 0.05 });
}

// ---- trapdoor -------------------------------------------------------------------------------
function trapdoor(v, opts) {
  const kit = makeKit2('trapdoor', v, 0.08, detailOf(opts)), rng = kit.rng;
  const fw = 0.085;
  // frame of four beams, mitred by overlap
  box(kit, 'wood', 1.0, 0.07, fw, [0, -0.01, -0.5 + fw / 2], { bevel: 0.012, tint: 0.92 });
  box(kit, 'wood', 1.0, 0.07, fw, [0, -0.01, 0.5 - fw / 2], { bevel: 0.012, tint: 0.9 });
  box(kit, 'wood', fw, 0.068, 0.83, [-0.5 + fw / 2, -0.01, 0], { bevel: 0.012, tint: 0.95 });
  box(kit, 'wood', fw, 0.068, 0.83, [0.5 - fw / 2, -0.01, 0], { bevel: 0.012, tint: 0.93 });
  // planks: individual boards with gaps, a little uneven, one with a split end
  const n = v === 0 ? 5 : 6, pw = 0.82 / n;
  for (let i = 0; i < n; i++) {
    const w = pw - 0.012, len = 0.82, hh = 0.058 + rng.range(-0.004, 0.003);
    const pts = [];
    for (const sx of [-1, 1]) for (const sy of [0, 1]) for (const sz of [-1, 1]) {
      let px = sx * w / 2, pz = sz * len / 2;
      if (i === 2 && sz > 0 && sx > 0) pz -= 0.06;                  // a broken corner
      pts.push([px, -0.01 + sy * (hh + 0.01), pz]);
    }
    kit.add('wood', rhull(pts, 0.008, kit.pick(2, 0.5, 0)), { m: mat([-0.41 + pw * (i + 0.5), 0, 0], [0, rng.range(-0.006, 0.006), rng.range(-0.01, 0.01)]), tint: rng.range(0.9, 1.08) });
  }
  const strap = (z, len = 0.84) => {
    box(kit, 'iron', len, 0.012, 0.07, [0, 0.055, z], { bevel: 0.004, tint: 0.95 });
    for (const x of [-0.34, -0.17, 0, 0.17, 0.34]) if (Math.abs(x) < len / 2 - 0.02) rivet(kit, 'iron', 0.013, mat([x, 0.066, z]));
  };
  // hinges on the back edge: strap ends wrap knuckles that sit on the frame
  const hinge = (x) => {
    box(kit, 'iron', 0.08, 0.012, 0.3, [x, 0.055, -0.3], { bevel: 0.004, tint: 0.95 });
    rivet(kit, 'iron', 0.013, mat([x, 0.066, -0.22])); rivet(kit, 'iron', 0.013, mat([x, 0.066, -0.34]));
    kit.add('iron', clathe([[0.001, -0.06], [0.02, -0.06], [0.022, -0.055], [0.022, 0.055], [0.02, 0.06], [0.001, 0.06]], kit.n(12, 4), 50), { m: mat([x, 0.054, -0.465], [0, 0, Math.PI / 2], 1, 'XYZ'), tint: 1.05 });
  };
  hinge(-0.28); hinge(0.28);
  if (v === 0) {
    strap(-0.05); strap(0.27);
    // ring pull lying flat in a staple plate
    box(kit, 'iron', 0.14, 0.01, 0.1, [0, 0.055, 0.12], { bevel: 0.004 });
    rivet(kit, 'iron', 0.012, mat([-0.05, 0.065, 0.12])); rivet(kit, 'iron', 0.012, mat([0.05, 0.065, 0.12]));
    const ring = new THREE.TorusGeometry(0.06, 0.009, kit.n(8, 4), kit.n(28, 6));
    kit.add('iron', ring, { m: mat([0, 0.067, 0.2], [Math.PI / 2 - 0.03, 0, 0], 1, 'XYZ'), tint: 1.1 });
    kit.add('iron', new THREE.TorusGeometry(0.012, 0.006, kit.n(6, 4), kit.n(12, 4), Math.PI), { m: mat([0, 0.06, 0.14], [0, Math.PI / 2, 0], 1, 'XYZ'), tint: 1.05 });
  } else {
    // cross-braced with a bar handle
    strap(0.05); strap(0.3);
    const L = 0.7, a = Math.atan2(0.5, 0.62);
    box(kit, 'iron', 0.06, 0.012, L, [0, 0.055, 0.0], { r: [0, a, 0], bevel: 0.004, tint: 0.95 });
    box(kit, 'iron', 0.05, 0.012, 0.26, [0, 0.055, 0.18], { bevel: 0.004 });
    kit.add('iron', tube([[-0.1, 0.06, 0.18], [-0.09, 0.072, 0.18], [0.09, 0.072, 0.18], [0.1, 0.06, 0.18]], 0.009, kit.n(8, 4)), { tint: 1.1 });
  }
  return kit.build({ limit: lim(1.0, 1.0, 0.08), ao: 0.6, aoDist: 0.03 });
}

// ---- grate ----------------------------------------------------------------------------------
function grate(v, opts) {
  const kit = makeKit2('grate', v, 0.06, detailOf(opts)), rng = kit.rng;
  const I = 'iron';
  if (v === 0) {
    // dark sump below the bars, then a riveted frame and bevelled bars with a cross bearer
    box(kit, I, 0.84, 0.022, 0.84, [0, -0.01, 0], { bevel: 0.004, tint: 0.55, seg: 1 });
    const fw = 0.085;
    box(kit, I, 1.0, 0.065, fw, [0, -0.01, -0.5 + fw / 2], { bevel: 0.012, tint: 0.95 });
    box(kit, I, 1.0, 0.065, fw, [0, -0.01, 0.5 - fw / 2], { bevel: 0.012, tint: 0.95 });
    box(kit, I, fw, 0.063, 0.84, [-0.5 + fw / 2, -0.01, 0], { bevel: 0.012, tint: 0.97 });
    box(kit, I, fw, 0.063, 0.84, [0.5 - fw / 2, -0.01, 0], { bevel: 0.012, tint: 0.97 });
    for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) { rivet(kit, I, 0.012, mat([k * 0.2, 0.05, s * 0.457])); if (Math.abs(k) < 2) rivet(kit, I, 0.012, mat([s * 0.457, 0.048, k * 0.2])); }
    box(kit, I, 0.84, 0.035, 0.05, [0, -0.01, 0], { bevel: 0.008, tint: 0.85 });
    for (let i = 0; i < 7; i++) {
      const x = -0.33 + i * 0.11, bend = i === 4 ? 0.025 : 0;
      box(kit, I, 0.05, 0.05, 0.84, [x, -0.008 - bend * 0.3, 0], { r: [bend, 0, rng.range(-0.01, 0.01)], bevel: 0.01, tint: rng.range(0.98, 1.1) });
    }
  } else {
    // round drain: ring frame, radial bars into a hub, sump disc beneath
    kit.add(I, clathe([[0.001, -0.01], [0.42, -0.01], [0.42, 0.012], [0.001, 0.012]], kit.n(40, 9)), { tint: 0.55 });
    kit.add(I, clathe([[0.5, -0.01], [0.5, 0.04], [0.49, 0.05], [0.42, 0.052], [0.405, 0.045], [0.4, -0.01]], kit.n(56, 11), 45), { tint: 0.98 });
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; rivet(kit, I, 0.012, mat([Math.cos(a) * 0.455, 0.049, Math.sin(a) * 0.455])); }
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + 0.2; box(kit, I, 0.045, 0.048, 0.33, [Math.cos(a) * 0.245, -0.008, Math.sin(a) * 0.245], { r: [0, -a + Math.PI / 2, 0], bevel: 0.01, tint: rng.range(0.98, 1.08) }); }
    kit.add(I, clathe([[0.23, -0.01], [0.23, 0.04], [0.22, 0.048], [0.19, 0.048], [0.18, 0.04], [0.18, -0.01]], kit.n(40, 9), 45), { tint: 1.0 });
    kit.add(I, clathe([[0.001, -0.01], [0.08, -0.01], [0.08, 0.045], [0.07, 0.056], [0.001, 0.058]], kit.n(24, 6), 45), { tint: 1.06 });
  }
  return kit.build({ limit: lim(1.0, 1.0, 0.06), ao: 0.65, aoDist: 0.03 });
}

// ---- pipe -----------------------------------------------------------------------------------
/** Round flange (bevelled disc) facing +Z from z0, with a ring of bolts on its face. */
function flange(kit, R, t, z0, cy, nb, br, tint = 1) {
  kit.add('iron', clathe([[0.001, 0], [R, 0], [R, t * 0.75], [R - t * 0.25, t], [0.001, t]], kit.n(32, 8), 45), { m: mat([0, cy, z0], [Math.PI / 2, 0, 0], 1, 'XYZ'), tint });
  for (let i = 0; i < (kit.detail === 'low' ? 0 : nb); i++) { const a = i / nb * TAU + 0.3; bolt(kit, 'iron', br, br * 0.9, mat([Math.cos(a) * (R - br * 1.8), cy + Math.sin(a) * (R - br * 1.8), z0 + t], [Math.PI / 2, 0, 0], 1, 'XYZ')); }
}
function pipe(v, opts) {
  const kit = makeKit2('pipe', v, 0.6, detailOf(opts)), rng = kit.rng;
  const cy = 0.3, R = 0.12, seg = kit.n(24, 6);
  flange(kit, 0.27, 0.04, 0, cy, 6, 0.024, 0.95);
  const run = (z0, z1, r = R, tint = 1) => kit.add('iron', clathe([[r, 0], [r, z1 - z0]], seg), { m: mat([0, cy, z0], [Math.PI / 2, 0, 0], 1, 'XYZ'), tint, uv: 'cyl' });
  // weld bead where the pipe meets the wall flange
  kit.add('iron', new THREE.TorusGeometry(R, 0.012, kit.n(6, 4), seg), { m: mat([0, cy, 0.042]), tint: 0.9 });
  if (v === 0) {
    run(0.04, 0.2);
    flange(kit, 0.18, 0.03, 0.2, cy, 6, 0.018);
    flange(kit, 0.18, 0.03, 0.23, cy, 0, 0.018, 0.98);
    run(0.26, 0.42);
    // flared mouth with a drip lip and a dark bore
    kit.add('iron', clathe([[R, 0], [R + 0.005, 0.02], [0.155, 0.055], [0.16, 0.07], [0.15, 0.075], [R - 0.012, 0.06], [R - 0.016, 0.0]], seg, 40), { m: mat([0, cy, 0.42], [Math.PI / 2, 0, 0], 1, 'XYZ'), tint: 1.05 });
    kit.add('iron', clathe([[0.001, 0], [R - 0.014, 0]], seg), { m: mat([0, cy, 0.45], [Math.PI / 2, 0, 0], 1, 'XYZ'), tint: 0.55 });
    kit.add('iron', tube([[0, cy - 0.15, 0.47], [0, cy - 0.17, 0.485], [0, cy - 0.2, 0.49]], [0.022, 0.016, 0.006], kit.n(10, 4)), { tint: 1.0 });
    // sludge streak down the wall below the mouth
    box(kit, 'iron', 0.07, 0.2, 0.016, [0.01, 0.0, 0.04], { bevel: 0.007, tint: 0.7 });
  } else {
    // elbow: out from the wall, a swept bend, then down to a mouth facing the floor
    run(0.04, 0.12);
    flange(kit, 0.17, 0.028, 0.12, cy, 6, 0.017);
    const pts = [], rad = [], nb = kit.n(12, 4), Rb = 0.16;
    for (let i = 0; i <= nb; i++) { const a = i / nb * Math.PI / 2; pts.push([0, cy - Rb + Math.cos(a) * Rb, 0.148 + Math.sin(a) * Rb]); rad.push(R); }
    kit.add('iron', tube(pts, rad, seg, { caps: false }), { tint: 1.0 });
    const zc = 0.148 + Rb, y1 = cy - Rb;
    kit.add('iron', clathe([[R, 0], [R, 0.06]], seg), { p: [0, y1 - 0.06, zc] });
    kit.add('iron', clathe([[R - 0.016, -0.03], [R - 0.012, 0.0], [0.15, 0.02], [0.155, 0.04], [R, 0.06]], seg, 40), { p: [0, y1 - 0.12, zc], tint: 1.05 });
    kit.add('iron', clathe([[0.001, 0], [R - 0.014, 0]], seg), { p: [0, y1 - 0.118, zc], r: [Math.PI, 0, 0], tint: 0.55 });
    // a collar band with bolts on the drop
    kit.add('iron', clathe([[R + 0.012, 0], [R + 0.016, 0.006], [R + 0.016, 0.03], [R + 0.012, 0.036]], seg, 45), { p: [0, y1 - 0.05, zc], tint: 1.04 });
    // bracket strap back to the wall
    box(kit, 'iron', 0.035, 0.03, 0.32, [0, y1 - 0.035, 0.16], { bevel: 0.006, tint: 0.92 });
  }
  return kit.build({ limit: lim(0.6, 0.5, 0.6), ao: 0.5, aoDist: 0.05 });
}

// ---- urns -----------------------------------------------------------------------------------
/** Signed distance to a lathe profile ([[r, y], ...] outline closed through the axis). */
function latheSD(profile) {
  const P = profile;
  return {
    d: (x, y, z) => {
      const q = Math.sqrt(x * x + z * z);
      let d = Infinity, inside = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        const ax = P[j][0], ay = P[j][1], bx = P[i][0], by = P[i][1];
        const ex = bx - ax, ey = by - ay, wx = q - ax, wy = y - ay;
        const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-12), 0, 1);
        const dx = wx - ex * t, dy = wy - ey * t; d = Math.min(d, dx * dx + dy * dy);
        if ((ay > y) !== (by > y) && q < ax + (y - ay) / (by - ay) * ex) inside = !inside;
      }
      return (inside ? -1 : 1) * Math.sqrt(d);
    },
    box: (() => { let R = 0, y0 = Infinity, y1 = -Infinity; for (const p of P) { R = Math.max(R, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return [[-R, y0, -R], [R, y1, R]]; })(),
  };
}
const AMPHORA = [[0.001, 0], [0.07, 0], [0.075, 0.02], [0.1, 0.035], [0.19, 0.12], [0.21, 0.2], [0.2, 0.27], [0.15, 0.35], [0.085, 0.4], [0.07, 0.43], [0.072, 0.47], [0.1, 0.5], [0.105, 0.52], [0.095, 0.53], [0.06, 0.52], [0.001, 0.51]];
const POT = [[0.001, 0], [0.11, 0], [0.12, 0.015], [0.2, 0.06], [0.245, 0.15], [0.23, 0.24], [0.17, 0.3], [0.15, 0.32], [0.165, 0.34], [0.165, 0.355], [0.13, 0.36], [0.001, 0.35]];
const JAR = [[0.001, 0], [0.1, 0], [0.11, 0.012], [0.16, 0.06], [0.17, 0.13], [0.13, 0.2], [0.11, 0.215], [0.12, 0.235], [0.115, 0.245], [0.09, 0.245], [0.001, 0.235]];
/** Lid with a knob sitting in a mouth of radius r at height y. */
function lid(kit, r, y, m, knob = 'ball') {
  const prof = [[0.001, y + 0.0], [r * 0.98, y], [r * 1.06, y + 0.012], [r * 1.02, y + 0.024], [r * 0.7, y + 0.045], [r * 0.3, y + 0.06]];
  if (knob === 'ball') prof.push([r * 0.22, y + 0.065], [r * 0.32, y + 0.085], [r * 0.25, y + 0.105], [0.001, y + 0.11]);
  else prof.push([r * 0.4, y + 0.064], [r * 0.38, y + 0.075], [0.001, y + 0.078]);
  kit.add('stone', clathe(prof, kit.pick(32, 14, 8), 40), { m, tint: 1.06, uv: 'cyl' });
}
/** Turned vessel with crisp rims; bands are slight raised beads on the belly. */
function vessel(kit, profile, m, bands = [], tint = 1) {
  if (kit.detail === 'low') profile = profile.filter((_, i) => i % 2 === 0 || i === profile.length - 1);
  kit.add('stone', clathe(profile, kit.pick(40, 16, 10), 38), { m, tint, uv: 'cyl' });
  if (kit.detail !== 'low') for (const [y, r] of bands) kit.add('stone', clathe([[r - 0.004, y - 0.012], [r + 0.006, y - 0.006], [r + 0.006, y + 0.006], [r - 0.004, y + 0.012]], kit.n(40, 9), 40), { m, tint: tint * 1.08, uv: 'cyl' });
}
function handles(kit, m, r0, y0, r1, y1, bulge, tint = 1.02) {
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([s * (lerp(r0, r1, t) + Math.sin(t * Math.PI) * bulge), lerp(y0, y1, t) + Math.sin(t * Math.PI) * 0.02, 0]); }
    kit.add('stone', tube(pts, 0.017, kit.n(10, 4)), { m, tint });
  }
}
/**
 * A turned pot with a ragged hole knocked out of its shoulder: outer and inner walls on an
 * (angle, profile) grid, cells inside a noisy elliptical bite dropped, and the exposed wall
 * thickness closed with edge strips, so the break shows real section like fired clay.
 */
function brokenPot(kit, profile, m, rng, t = 0.024) {
  const seg = kit.pick(48, 20, 12), P = [];
  const out = profile.filter(p => p[0] > 0.01);
  for (let i = 0; i < out.length - 1; i++) {
    const n = Math.max(1, Math.round(Math.hypot(out[i + 1][0] - out[i][0], out[i + 1][1] - out[i][1]) / kit.pick(0.018, 0.04, 0.07)));
    for (let k = 0; k < n; k++) P.push([lerp(out[i][0], out[i + 1][0], k / n), lerp(out[i][1], out[i + 1][1], k / n)]);
  }
  P.push(out[out.length - 1]);
  const rows = P.length, a0 = 0.35, hy = 0.27, ra = 0.85, ryy = 0.1, ph = rng.range(0, 9);
  const hole = (a, y) => {
    let da = Math.atan2(Math.sin(a - a0), Math.cos(a - a0));
    const f = (da / ra) ** 2 + ((y - hy) / ryy) ** 2;
    return f < 1 + 0.35 * Math.sin(a * 9 + ph) * Math.sin(y * 60) + 0.25 * Math.sin(a * 23 + y * 40);
  };
  const keep = [];
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < seg; i++) keep.push(!hole((i + 0.5) / seg * TAU, (P[j][1] + P[j + 1][1]) / 2));
  const K = (i, j) => j < 0 || j >= rows - 1 ? false : keep[j * seg + ((i % seg) + seg) % seg];
  const vtx = (i, j, inner) => {
    const a = i / seg * TAU, r = P[j][0] - (inner ? t : 0), y = P[j][1] + (inner && j === 0 ? t : 0);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  const mk = (inner) => {
    const pos = [], idx = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) pos.push(...vtx(i, j, inner));
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < seg; i++) {
      if (!K(i, j)) continue;
      const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg;
      if (inner) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  kit.add('stone', mk(false), { m, uv: 'cyl' });
  kit.add('stone', mk(true), { m, tint: 0.8, uv: 'cyl' });
  // section strips along every exposed edge, plus the rim at the mouth
  const ep = [];
  const quad = (A, B, C, D) => ep.push(...A, ...B, ...C, ...A, ...C, ...D);
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < seg; i++) {
    if (!K(i, j)) continue;
    if (!K(i - 1, j)) quad(vtx(i, j, false), vtx(i, j + 1, false), vtx(i, j + 1, true), vtx(i, j, true));
    if (!K(i + 1, j)) quad(vtx(i + 1, j + 1, false), vtx(i + 1, j, false), vtx(i + 1, j, true), vtx(i + 1, j + 1, true));
    if (!K(i, j + 1)) quad(vtx(i, j + 1, false), vtx(i + 1, j + 1, false), vtx(i + 1, j + 1, true), vtx(i, j + 1, true));
    if (!K(i, j - 1) && j > 0) quad(vtx(i + 1, j, false), vtx(i, j, false), vtx(i, j, true), vtx(i + 1, j, true));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3)); g.computeVertexNormals();
  kit.add('stone', g, { m, tint: 1.08 });
  // closed base, inside and out
  kit.add('stone', clathe([[0.001, P[0][1] + t], [P[0][0] - t, P[0][1] + t]], seg), { m, tint: 0.8 });
}

function urns(v, opts) {
  const kit = makeKit2('urns', v, 0.6, detailOf(opts)), rng = kit.rng;
  if (v === 0) {
    const mA = mat([-0.15, 0, -0.08], [0, 0.4, 0]);
    vessel(kit, AMPHORA, mA, [[0.2, 0.212], [0.3, 0.183]]);
    handles(kit, mA, 0.07, 0.46, 0.17, 0.32, 0.05);
    lid(kit, 0.07, 0.505, mA, 'ball');
    const mP = mat([0.19, 0, 0.1], [0, 1.1, 0], 0.95);
    vessel(kit, POT, mP, [[0.15, 0.247]]);
    lid(kit, 0.135, 0.345, mP, 'flat');
    const mJ = mat([-0.2, 0, 0.26], [0, 2, 0], 0.85);
    vessel(kit, JAR, mJ, [[0.13, 0.172]], 0.98);
  } else {
    // a big pot broken open, with its shards on the floor, a lidded jar and a toppled one
    const mP = mat([0.02, 0, -0.12], [0, 0.4, 0], 1.05);
    brokenPot(kit, POT, mP, rng);
    if (kit.detail !== 'low') for (let i = 0; i < 5; i++) {
      // curved shards of the same wall, lying where they fell
      const a = rng.range(-0.4, 1.4), r = rng.range(0.28, 0.37), w = rng.range(0.12, 0.22), hh = rng.range(0.035, 0.06), pts = [];
      for (const b of [-w, w * rng.range(-0.3, 0.5), w * 0.7]) for (const y of [0, 0.022]) for (const rr of [0.2, 0.2 + hh]) pts.push([Math.cos(b) * rr - 0.2 - hh / 2, y + Math.abs(b) * 0.04, Math.sin(b) * rr]);
      kit.add('stone', rhull(pts, 0.004, kit.pick(1, 0.5, 0)), { m: mat([Math.cos(a) * r + 0.02, 0, Math.sin(a) * r - 0.06], [0, rng.range(0, TAU), 0]), tint: 1.0 });
    }
    const mJ = mat([-0.24, 0, 0.2], [0, 0.7, 0], 0.95);
    vessel(kit, JAR, mJ, [[0.13, 0.172]]);
    lid(kit, 0.09, 0.24, mJ, 'ball');
    // a small amphora on its side
    const mT = mat([0.2, 0.135, 0.24], [0, -0.5, Math.PI / 2 - 0.25], 0.62);
    vessel(kit, AMPHORA, mT, [[0.2, 0.212]], 0.97);
    handles(kit, mT, 0.07, 0.46, 0.17, 0.32, 0.05);
  }
  return kit.build({ limit: lim(0.8, 0.8, 0.6), centre: true, ao: 0.5, aoDist: 0.05 });
}
/** Place an sd shape by a kit matrix (rigid plus uniform scale). */
function xfsM(shape, m) {
  const e = m.clone().invert().elements, sc = new V3().setFromMatrixScale(m).x;
  const b = new THREE.Box3(new V3(...shape.box[0]), new V3(...shape.box[1])).applyMatrix4(m);
  return { d: (x, y, z) => shape.d(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]) * sc, box: [b.min.toArray(), b.max.toArray()] };
}

// ---- obelisk --------------------------------------------------------------------------------
function obelisk(v, opts) {
  const kit = makeKit2('obelisk', v, 2.3, detailOf(opts)), rng = kit.rng;
  const seg = kit.pick(2, 0.5, 0), B = 0.006;
  const S = (w, h, d, y, t = 1, bevel = 0.012) => box(kit, 'stone', w, h, d, [0, y, 0], { bevel, tint: t });
  // stepped plinth with a cyma moulding between the steps
  S(0.7, 0.1, 0.7, 0, 0.94, 0.016);
  S(0.62, 0.03, 0.62, 0.1, 1.0, 0.01);
  S(0.58, 0.1, 0.58, 0.13, 1.02, 0.014);
  S(0.52, 0.025, 0.52, 0.23, 1.05, 0.008);
  const y0 = 0.255, y1 = 1.98, w0 = 0.44, w1 = 0.27;
  const wAt = (y) => lerp(w0, w1, (y - y0) / (y1 - y0));
  const frustum = (ya, yb, inset = 0) => {
    const pts = [];
    for (const y of [ya, yb]) { const h = wAt(y) / 2 - inset - B; for (const sx of [-1, 1]) for (const sz of [-1, 1]) pts.push([sx * h, y + (y === ya ? B : -B), sz * h]); }
    const id = kit.newId();
    kit.occ((x, y, z) => Math.max(Math.abs(x), Math.abs(z)) - (wAt(clamp(y, ya, yb)) / 2 - inset), id);
    kit.add('stone', rhull(pts, B, seg), { id, tint: 1.0 });
  };
  // the band: a recessed belt round the shaft holding inlaid glyphs
  const bands = v === 0 ? [[1.38, 1.62]] : [[0.62, 0.78], [1.5, 1.66]];
  let y = y0;
  for (const [a, b] of bands) { frustum(y, a); frustum(a - 0.002, b + 0.002, 0.016); y = b; }
  frustum(y, y1);
  // capstone: a separate pyramidion on a thin ledge, so the joint line reads
  S(wAt(y1) + 0.02, 0.025, wAt(y1) + 0.02, y1 - 0.004, 1.06, 0.006);
  const cy = y1 + 0.021, ch = 2.3 - cy, cw = wAt(y1) / 2 - 0.004;
  kit.add('stone', rhull([[-cw, cy, -cw], [cw, cy, -cw], [-cw, cy, cw], [cw, cy, cw], [0, cy + ch - 0.006, 0]].map(p => p), 0.005, seg), { tint: 1.1 });
  // glyphs inlaid in each face of each band (glow), slightly proud of the recess
  const tilt = Math.atan((w0 - w1) / 2 / (y1 - y0));
  for (const [a, b] of bands) {
    const yc = (a + b) / 2, gh = (b - a) * 0.62;
    for (let f = 0; f < 4; f++) {
      const ry = f * Math.PI / 2, n = kit.detail === 'low' ? 1 : 3;
      for (let i = 0; i < n; i++) {
        const g = makeGlyph(rng, gh * 0.75, gh);
        const gx = (i - (n - 1) / 2) * wAt(yc) * 0.3;
        const base = new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeTranslation(gx, yc, wAt(yc) / 2 - 0.016)).multiply(new THREE.Matrix4().makeRotationX(-tilt));
        const strokes = g.segs.slice();
        for (const s of strokes) {
          const dx = s[2] - s[0], dy = s[3] - s[1], len = Math.hypot(dx, dy) + 0.014;
          const m = base.clone().multiply(mat([(s[0] + s[2]) / 2, (s[1] + s[3]) / 2, 0], [0, 0, Math.atan2(dy, dx)], 1, 'XYZ'));
          kit.add('glow', rbox(len, 0.014, 0.014, 0.003, 0), { m: m.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)) });
        }
        if (g.dot) kit.add('glow', clathe([[0.001, 0], [0.01, 0], [0.01, 0.008], [0.001, 0.008]], 8), { m: base.clone().multiply(mat([g.dot[0], g.dot[1], 0], [Math.PI / 2, 0, 0], 1, 'XYZ')) });
      }
    }
  }
  if (v === 1) {
    // weathering: a chipped arris low on the shaft and a fallen flake at the foot
    kit.add('stone', rhull([[0, 0, 0], [0.07, 0, 0.01], [0.03, 0.012, 0.05], [0.05, -0.002, -0.04]], 0.004, 1), { m: mat([0.24, 0.0, 0.3], [0, 0.6, 0]), tint: 0.95 });
  }
  return kit.build({ limit: lim(0.7, 0.7, 2.3), ao: 0.5, aoDist: 0.06 });
}

// ---- wall_carving ---------------------------------------------------------------------------
// Bas-relief as a height field over the panel: 2D distance shapes raised with a rounded
// "pillow" edge in two depth layers (background figures low, the main figure high), with incised
// detail lines cut back in. The frame is crisp bevelled stone.
const sdSeg2 = (px, py, ax, ay, bx, by) => { const ex = bx - ax, ey = by - ay, t = clamp(((px - ax) * ex + (py - ay) * ey) / (ex * ex + ey * ey || 1e-9), 0, 1); return Math.hypot(px - ax - ex * t, py - ay - ey * t); };
const smin2 = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
function relief(v, rng) {
  // returns { h(x, y): height above the field, 0..~0.05 }; panel x in +-0.58, y in 0..1.0 (field local)
  const L = [];      // figure shapes: { d(x,y), depth, w }
  const cap2 = (a, b, r) => (x, y) => sdSeg2(x, y, a[0], a[1], b[0], b[1]) - r;
  const circ = (c, r) => (x, y) => Math.hypot(x - c[0], y - c[1]) - r;
  const U = (k, ...fs) => (x, y) => { let d = Infinity; for (const f of fs) d = d === Infinity ? f(x, y) : smin2(d, f(x, y), k); return d; };
  const glyphs = [];
  for (let c = 0; c < 2; c++) for (let i = 0; i < 4; i++) glyphs.push({ g: makeGlyph(rng, 0.1, 0.13), x: (c ? 1 : -1) * 0.47, y: 0.17 + i * 0.21 });
  let fig;
  if (v === 0) {
    // a standing figure, arms raised to a sun disc, in profile-frontal tomb style
    fig = U(0.03,
      circ([0, 0.7], 0.075),                                   // head
      cap2([0, 0.6], [0, 0.38], 0.095),                         // torso
      cap2([-0.03, 0.36], [-0.07, 0.05], 0.05), cap2([0.03, 0.36], [0.07, 0.05], 0.05),   // legs
      cap2([-0.08, 0.58], [-0.2, 0.68], 0.036), cap2([-0.2, 0.68], [-0.17, 0.84], 0.03),
      cap2([0.08, 0.58], [0.2, 0.68], 0.036), cap2([0.2, 0.68], [0.17, 0.84], 0.03),
      (x, y) => Math.max(Math.abs(x) - lerp(0.1, 0.15, clamp((0.38 - y) / 0.16, 0, 1)), Math.abs(y - 0.3) - 0.08));   // kilt
    const disc = circ([0, 0.9], 0.075);
    const rays = U(0.01, ...[...Array(9)].map((_, i) => { const a = Math.PI * (0.05 + 0.9 * i / 8); return cap2([Math.cos(a) * 0.1, 0.9 + Math.sin(a) * 0.1], [Math.cos(a) * 0.17, 0.9 + Math.sin(a) * 0.17], 0.008); }));
    L.push({ d: fig, depth: 0.055, w: 0.026 }, { d: disc, depth: 0.045, w: 0.02 }, { d: rays, depth: 0.02, w: 0.01 });
    // two kneeling attendants in low relief behind
    for (const s of [-1, 1]) L.push({ d: U(0.03, circ([s * 0.29, 0.4], 0.045), cap2([s * 0.29, 0.35], [s * 0.27, 0.18], 0.05), cap2([s * 0.27, 0.18], [s * 0.19, 0.12], 0.04), cap2([s * 0.29, 0.32], [s * 0.2, 0.36], 0.022)), depth: 0.022, w: 0.012 });
  } else {
    // a robed figure with a staff and halo, a winged disc overhead
    fig = U(0.03,
      circ([-0.04, 0.68], 0.075),
      (x, y) => { const t = clamp((0.6 - y) / 0.55, 0, 1); return Math.max(Math.abs(x + 0.04) - lerp(0.09, 0.17, t), Math.abs(y - 0.33) - 0.28); },   // robe
      cap2([0.02, 0.56], [0.16, 0.47], 0.034), cap2([-0.12, 0.56], [-0.15, 0.38], 0.032));
    const staff = U(0.01, cap2([0.17, 0.05], [0.17, 0.82], 0.016), circ([0.17, 0.85], 0.035));
    const halo = (x, y) => Math.abs(Math.hypot(x + 0.04, y - 0.68) - 0.12) - 0.016;
    const wings = U(0.02, circ([0, 0.92], 0.045), ...[-1, 1].flatMap(s => [cap2([s * 0.05, 0.93], [s * 0.36, 0.95], 0.03), cap2([s * 0.05, 0.9], [s * 0.3, 0.88], 0.022), cap2([s * 0.05, 0.875], [s * 0.22, 0.85], 0.016)]));
    L.push({ d: fig, depth: 0.055, w: 0.026 }, { d: staff, depth: 0.045, w: 0.014 }, { d: halo, depth: 0.028, w: 0.01 }, { d: wings, depth: 0.035, w: 0.016 });
    L.push({ d: U(0.03, circ([-0.3, 0.33], 0.04), cap2([-0.3, 0.29], [-0.31, 0.06], 0.05), cap2([-0.29, 0.25], [-0.2, 0.3], 0.02)), depth: 0.02, w: 0.012 });
  }
  // incised lines: belt, collar, robe folds; glyph columns are cut into the side panels
  const lines = [];
  if (v === 0) lines.push([-0.07, 0.42, 0.07, 0.42], [-0.05, 0.56, 0.05, 0.53], [-0.02, 0.7, -0.035, 0.705], [0.02, 0.7, 0.035, 0.705]);
  else lines.push([-0.06, 0.5, -0.1, 0.1], [-0.02, 0.5, 0.0, 0.1], [0.02, 0.48, 0.07, 0.12], [-0.12, 0.58, 0.04, 0.58]);
  const glyphSegs = [];
  for (const G of glyphs) { for (const s of G.g.segs) glyphSegs.push([G.x + s[0], G.y + s[1], G.x + s[2], G.y + s[3]]); if (G.g.dot) glyphSegs.push([G.x + G.g.dot[0], G.y + G.g.dot[1], G.x + G.g.dot[0] + 1e-4, G.y + G.g.dot[1]]); }
  const pillow = (d, w) => d >= 0 ? 0 : (-d >= w ? 1 : Math.sqrt(1 - (1 + d / w) ** 2));
  return (x, y) => {
    let h = 0;
    for (const l of L) h = Math.max(h, l.depth * pillow(l.d(x, y), l.w));
    let g = Infinity;
    for (const s of lines) g = Math.min(g, sdSeg2(x, y, s[0], s[1], s[2], s[3]));
    if (h > 0.01) h -= 0.008 * Math.max(0, 1 - g / 0.007);
    let gg = Infinity;
    for (const s of glyphSegs) gg = Math.min(gg, sdSeg2(x, y, s[0], s[1], s[2], s[3]));
    h -= 0.014 * Math.max(0, 1 - (gg / 0.012) ** 2);
    // fine chisel texture so the field is not dead flat
    return h;
  };
}
function wallCarving(v, opts) {
  const kit = makeKit2('wall_carving', v, 1.2, detailOf(opts)), rng = kit.rng;
  const W = 1.38, Hh = 1.18;
  // backing slab and stepped frame
  box(kit, 'stone', W, Hh, 0.044, [0, 0, 0.022], { bevel: 0.012, tint: 0.92, r: [0, 0, 0] });
  const fr = (w, h, d, x, y, t, b = 0.012) => box(kit, 'stone', w, h, d, [x, y, d / 2], { bevel: b, tint: t });
  fr(W, 0.1, 0.115, 0, 0, 1.04); fr(W, 0.1, 0.115, 0, Hh - 0.1, 1.08);
  fr(0.1, Hh - 0.2, 0.11, -W / 2 + 0.05, 0.1, 1.05); fr(0.1, Hh - 0.2, 0.11, W / 2 - 0.05, 0.1, 1.05);
  // inner fillet moulding
  fr(W - 0.2, 0.025, 0.085, 0, 0.1, 0.98, 0.008); fr(W - 0.2, 0.025, 0.085, 0, Hh - 0.125, 0.98, 0.008);
  fr(0.025, Hh - 0.25, 0.085, -W / 2 + 0.1125, 0.125, 0.98, 0.008); fr(0.025, Hh - 0.25, 0.085, W / 2 - 0.1125, 0.125, 0.98, 0.008);
  // relief field as a height-field grid
  const fx0 = -W / 2 + 0.122, fx1 = W / 2 - 0.122, fy0 = 0.122, fy1 = Hh - 0.122, z0 = 0.05;
  const step = kit.pick(0.0185, 0.036, 0.052);
  const nx = Math.ceil((fx1 - fx0) / step), ny = Math.ceil((fy1 - fy0) / step);
  const H = relief(v, rng);
  const pos = [], idx = [];
  const yc = (fy0 + fy1) / 2;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = lerp(fx0, fx1, i / nx), y = lerp(fy0, fy1, j / ny);
    const e = i === 0 || j === 0 || i === nx || j === ny;
    pos.push(x, y, z0 + (e ? 0 : Math.max(-0.02, H(x, y - fy0 + 0.0))));
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  kit.add('stone', g, { tint: 1.02, vfn: (p) => 0.9 + 3.2 * clamp(p.z - z0, 0, 0.05) });
  return kit.build({ limit: lim(1.4, 0.12, 1.2), ao: 0.6, aoDist: 0.04 });
}

export const BUILDERS = { wall_carving: wallCarving, pipe, pressure_plate: pressurePlate, spikes, trapdoor, grate, urns, obelisk };
export const VARIANTS = { wall_carving: 2, pipe: 2, pressure_plate: 2, spikes: 2, trapdoor: 2, grate: 2, urns: 2, obelisk: 2 };
