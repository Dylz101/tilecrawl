// Game-piece miniatures on 1-inch black round bases, grey unpainted plastic: mini_hero, mini_monster.
import { THREE, makeKit, cbox, cyl, ball, limb, lathe, vnoise } from './util-b.js';

const V3 = THREE.Vector3;
const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const mT = (x, y, z, rx = 0, ry = 0, rz = 0, s = [1, 1, 1]) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new V3(...s));

function base(kit) {
  kit.add('base', lathe([[0.001, 0], [0.46, 0], [0.49, 0.025], [0.49, 0.075], [0.445, 0.115], [0.001, 0.115]], 28), { tint: 1.0 });
}
const FY = 0.1;      // figures stand a little inside the base top so there is no seam gap

/** Limb with ball joints at both ends, so bent arms and legs read as one rounded piece. */
function seg(kit, a, b, r0, r1 = r0, o = {}, lo = false) {
  kit.add('primer', limb(a, b, r0, r1, lo ? 6 : 8), o);
  kit.add('primer', ball(r0, lo ? 6 : 8, lo ? 4 : 6), { p: a, ...o });
  kit.add('primer', ball(r1, lo ? 6 : 8, lo ? 4 : 6), { p: b, ...o });
}
const P = (kit, g, o = {}) => kit.add('primer', g, o);

function sockets(lp, y0 = 0.02, sx = 0.052, rad = 0.04) {
  let d = 0;
  for (const s of [-1, 1]) { const dd = Math.hypot(lp.x - s * sx, lp.y - y0); if (lp.z > 0.03 && dd < rad) d = Math.max(d, 1 - dd / rad); }
  return d;
}
function skullHead(kit, p, ry, s) {
  const m = mT(p[0], p[1], p[2], 0, ry, 0, [s, s, s]);
  P(kit, new THREE.SphereGeometry(0.14, 14, 10), { m, tint: 1.04,
    warp: (q) => { q.y *= 0.92; q.z *= 1.05; const d = sockets(q, 0.02, 0.058, 0.046); if (d > 0) q.z -= 0.04 * Math.sqrt(d); },
    vfn: (q, n, lp) => 1 - 0.65 * clamp(sockets(lp, 0.02, 0.058, 0.046) * 1.6, 0, 1) });
  P(kit, cbox(0.12, 0.07, 0.1, 0.015), { m: m.clone().multiply(mT(0, -0.17, 0.02)), tint: 0.95 });
}

// ---- heroes ---------------------------------------------------------------------------------
function hero(v) {
  const kit = makeKit('mini_hero', v, 1.4);
  base(kit);
  if (v === 0) {
    // fighter: helmet with crest, round shield, raised sword
    for (const s of [-1, 1]) { seg(kit, [s * 0.1, 0.62, 0], [s * 0.13, FY + 0.12, 0.02], 0.1, 0.08); P(kit, cbox(0.17, 0.09, 0.26, 0.03), { p: [s * 0.13, FY, 0.06], tint: 0.95 }); }
    P(kit, lathe([[0.19, 0.55], [0.27, 0.64], [0.3, 0.82], [0.26, 0.97], [0.14, 1.03], [0.001, 1.03]], 14), { tint: 1.0 });
    P(kit, lathe([[0.285, 0.6], [0.285, 0.67], [0.275, 0.67], [0.275, 0.6]], 14), { tint: 0.88 });         // belt
    P(kit, lathe([[0.001, 0.97], [0.15, 0.97], [0.17, 1.05], [0.17, 1.12], [0.12, 1.23], [0.001, 1.26]], 14), { tint: 1.05 });   // helm
    P(kit, ball(0.12, 10, 7), { p: [0, 1.06, 0.04], tint: 1.08 });
    P(kit, cbox(0.06, 0.12, 0.38, 0.015), { p: [0, 1.19, -0.02], tint: 1.1 });     // crest
    P(kit, cbox(0.05, 0.14, 0.06, 0.01), { p: [0, 0.98, 0.15], tint: 0.9 });      // nasal
    // shield on left arm
    seg(kit, [-0.28, 0.92, 0], [-0.3, 0.76, 0.12], 0.075, 0.07);
    P(kit, cyl(0.27, 0.27, 0.06, 20), { m: mT(-0.33, 0.72, 0.17, Math.PI / 2 + 0.0, -0.25, 0), tint: 1.0 });
    P(kit, new THREE.TorusGeometry(0.27, 0.035, 5, 20), { m: mT(-0.33, 0.72, 0.2, 0, -0.25, 0), tint: 1.08 });
    P(kit, ball(0.09, 9, 6), { m: mT(-0.345, 0.72, 0.23, 0, 0, 0, [1, 1, 0.7]), tint: 1.12 });
    // sword arm and blade
    seg(kit, [0.28, 0.92, 0], [0.38, 0.8, 0.14], 0.075, 0.07);
    P(kit, limb([0.4, 0.88, 0.15], [0.47, 1.36, 0.17], 0.04, 0.03, 4), { tint: 1.12 });
    P(kit, cbox(0.2, 0.05, 0.06, 0.01), { p: [0.4, 0.87, 0.15], r: [0, 0, 0.12], tint: 1.05 });
    P(kit, ball(0.04, 6, 4), { p: [0.39, 0.77, 0.14] });
  } else if (v === 1) {
    // robed caster: flared robe, pointed hat, staff with orb
    P(kit, lathe([[0.001, FY], [0.33, FY], [0.31, 0.22], [0.25, 0.5], [0.2, 0.78], [0.2, 0.95], [0.001, 1.0]], 16), { tint: 1.0 });
    P(kit, lathe([[0.31, 0.2], [0.34, 0.2], [0.34, 0.26], [0.3, 0.26]], 16), { tint: 1.06 });          // hem band
    P(kit, lathe([[0.2, 0.6], [0.22, 0.6], [0.22, 0.66], [0.2, 0.66]], 14), { tint: 0.88 });            // sash
    P(kit, cyl(0.2, 0.15, 0.1, 14), { p: [0, 0.92, 0], tint: 1.1 });                                    // shoulders
    P(kit, ball(0.14, 11, 8), { p: [0, 1.07, 0.02], tint: 1.08 });
    P(kit, lathe([[0.001, 1.0], [0.1, 0.95], [0.12, 0.8], [0.001, 0.78]], 10), { p: [0, 0.07, 0.1], tint: 0.96 });    // beard
    P(kit, cyl(0.27, 0.27, 0.045, 18), { p: [0, 1.13, 0.0], r: [0.08, 0, 0], tint: 1.04 });             // brim
    P(kit, lathe([[0.17, 0], [0.12, 0.1], [0.07, 0.2], [0.001, 0.26]], 12), { p: [0, 1.14, 0], r: [0.12, 0, -0.1], tint: 1.1, flat: true });
    // arms: one holds the staff, the other is raised casting
    seg(kit, [0.2, 0.9, 0], [0.33, 0.72, 0.16], 0.07, 0.065, { tint: 1.0 });
    seg(kit, [-0.2, 0.9, 0], [-0.32, 1.0, 0.2], 0.07, 0.065, { tint: 1.0 });
    P(kit, ball(0.07, 8, 6), { p: [-0.33, 1.02, 0.22], tint: 1.08 });
    P(kit, limb([0.34, FY, 0.16], [0.34, 1.26, 0.16], 0.04, 0.035, 6), { tint: 1.05 });
    P(kit, ball(0.1, 10, 7), { p: [0.34, 1.3, 0.16], tint: 1.12 });
    P(kit, new THREE.TorusGeometry(0.1, 0.03, 5, 12), { p: [0.34, 1.25, 0.16], r: [Math.PI / 2, 0, 0], tint: 1.1 });
  } else if (v === 2) {
    // archer / rogue: hooded cloak, quiver, bow
    for (const s of [-1, 1]) { seg(kit, [s * 0.09, 0.6, 0], [s * 0.15, FY + 0.1, s * 0.07], 0.085, 0.07); P(kit, cbox(0.14, 0.08, 0.22, 0.03), { p: [s * 0.15, FY, s * 0.07 + 0.05], tint: 0.95 }); }
    P(kit, lathe([[0.17, 0.5], [0.22, 0.65], [0.23, 0.82], [0.19, 0.95], [0.001, 1.0]], 14), { tint: 1.0 });
    P(kit, lathe([[0.2, 0.34], [0.25, 0.34], [0.27, 0.6], [0.24, 0.92], [0.001, 0.98]], 14), { p: [0, 0, -0.05], tint: 0.94 });   // cloak
    P(kit, ball(0.14, 11, 8), { p: [0, 1.07, 0.03], tint: 1.08 });
    P(kit, lathe([[0.15, 0.95], [0.2, 1.0], [0.2, 1.14], [0.1, 1.26], [0.001, 1.3]], 12), { p: [0, 0, -0.04], r: [-0.15, 0, 0], tint: 1.04 });  // hood
    P(kit, cyl(0.07, 0.07, 0.34, 8), { p: [-0.1, 0.62, -0.2], r: [0.3, 0, 0.5], tint: 0.92 });         // quiver
    for (let i = 0; i < 3; i++) P(kit, lathe([[0.03, 0], [0.001, 0.1]], 5), { p: [-0.2 + i * 0.04, 0.99 + i * 0.01, -0.31 + i * 0.03], r: [0.3, 0, 0.5], tint: 1.1 });
    // bow in front, arm extended
    seg(kit, [0.21, 0.9, 0.0], [0.28, 0.85, 0.3], 0.07, 0.065, { tint: 1.0 });
    seg(kit, [-0.21, 0.9, 0.0], [-0.1, 0.88, 0.2], 0.07, 0.065, { tint: 1.0 });
    {
      // bow turned so its belly faces forward and outward; the grip sits in the extended hand
      const R = 0.4, arc = Math.PI * 0.64, hand = [0.3, 0.86, 0.3];
      const M = mT(hand[0], hand[1], hand[2], 0, -0.95, 0).multiply(new THREE.Matrix4().makeTranslation(-R, 0, 0));
      const g = new THREE.TorusGeometry(R, 0.032, 5, 16, arc); g.rotateZ(-arc / 2);
      P(kit, g, { m: M, tint: 1.08 });
      const e0 = new V3(R * Math.cos(arc / 2), -R * Math.sin(arc / 2), 0).applyMatrix4(M), e1 = new V3(R * Math.cos(arc / 2), R * Math.sin(arc / 2), 0).applyMatrix4(M);
      P(kit, limb(e0.toArray(), e1.toArray(), 0.026, 0.026, 4), { tint: 1.05 });
    }
  } else {
    // dwarf-like cleric: short, stocky, big beard, warhammer
    for (const s of [-1, 1]) { seg(kit, [s * 0.14, 0.45, 0], [s * 0.17, FY + 0.1, 0.02], 0.13, 0.11); P(kit, cbox(0.2, 0.1, 0.28, 0.035), { p: [s * 0.17, FY, 0.06], tint: 0.95 }); }
    P(kit, lathe([[0.2, 0.4], [0.34, 0.5], [0.38, 0.68], [0.32, 0.86], [0.18, 0.92], [0.001, 0.92]], 16), { tint: 1.0 });
    P(kit, lathe([[0.355, 0.5], [0.355, 0.57], [0.345, 0.57], [0.345, 0.5]], 16), { tint: 0.88 });
    P(kit, ball(0.2, 12, 9), { p: [0, 1.03, 0.02], tint: 1.08 });
    P(kit, lathe([[0.001, 1.14], [0.2, 1.1], [0.23, 1.03], [0.21, 0.98], [0.001, 0.98]], 14), { p: [0, 0.02, 0], tint: 1.05 });   // helmet dome
    P(kit, lathe([[0.001, 0.97], [0.2, 0.97], [0.2, 0.85], [0.12, 0.62], [0.001, 0.6]], 12, Math.PI * 1.15), { p: [0, 0, 0.0], r: [0, Math.PI * 0.43 + 0, 0], tint: 1.12 });   // beard
    P(kit, lathe([[0.001, 1.3], [0.07, 1.2], [0.001, 1.14]], 6), { tint: 1.1 });
    P(kit, ball(0.05, 6, 4), { p: [0, 1.12, 0.2], tint: 0.8 });
    seg(kit, [0.34, 0.8, 0], [0.42, 0.66, 0.17], 0.09, 0.08);
    seg(kit, [-0.34, 0.8, 0], [-0.4, 0.68, 0.16], 0.09, 0.08);
    P(kit, limb([0.44, 0.32, 0.2], [0.44, 1.2, 0.2], 0.04, 0.04, 6), { tint: 1.05 });
    P(kit, cbox(0.3, 0.2, 0.2, 0.03), { p: [0.44, 1.05, 0.2], tint: 1.08 });
    P(kit, cbox(0.07, 0.1, 0.22, 0.02), { p: [0.44, 1.25, 0.2], tint: 1.12 });
  }
  return kit.build({ limit: [1.0, 1.0, 1.4] });
}

// ---- monsters -------------------------------------------------------------------------------
function monster(v) {
  const kit = makeKit('mini_monster', v, 1.5), rng = kit.rng;
  base(kit);
  if (v === 0) {
    // hunched brute: huge forearms resting on the ground, small head, tusks, studded club
    for (const s of [-1, 1]) { seg(kit, [s * 0.18, 0.5, -0.1], [s * 0.2, FY + 0.12, -0.04], 0.15, 0.12); P(kit, cbox(0.22, 0.1, 0.3, 0.04), { p: [s * 0.2, FY, 0.02], tint: 0.95 }); }
    P(kit, ball(0.4, 14, 10), { p: [0, 0.78, -0.08], s: [1.0, 1.0, 0.9], r: [0.35, 0, 0], tint: 1.0, warp: (p) => { const n = (vnoise(p.x * 4, p.y * 4, p.z * 4, 2) - 0.5) * 0.06; p.x += n; p.z += n; } });
    P(kit, ball(0.2, 10, 7), { p: [0, 1.12, -0.28], s: [1.2, 0.8, 1], tint: 1.04 });                    // hump
    P(kit, lathe([[0.1, 0], [0.12, 0.05], [0.1, 0.12]], 8), { p: [0, 0.95, 0.1], tint: 0.9 });
    P(kit, ball(0.17, 11, 8), { p: [0, 0.94, 0.3], s: [1.1, 0.95, 1.0], tint: 1.06 });                  // head
    P(kit, cbox(0.26, 0.07, 0.12, 0.02), { p: [0, 0.8, 0.38], tint: 0.96 });                            // jaw
    for (const s of [-1, 1]) {
      P(kit, lathe([[0.04, 0], [0.001, 0.14]], 5), { p: [s * 0.09, 0.8, 0.43], r: [-0.2, 0, s * 0.15], tint: 1.14 });   // tusks
      P(kit, ball(0.045, 6, 4), { p: [s * 0.08, 0.99, 0.44], tint: 0.62 });                             // brow shadow eyes
      seg(kit, [s * 0.34, 0.95, -0.12], [s * 0.4, 0.45, 0.12], 0.12, 0.11);
      P(kit, ball(0.14, 9, 7), { p: [s * 0.41, 0.27, 0.18], tint: 1.04 });
    }
    P(kit, limb([0.43, 0.28, 0.24], [0.5, 1.1, 0.1], 0.07, 0.12, 8), { tint: 1.0 });                   // club
    for (let i = 0; i < 5; i++) P(kit, ball(0.04, 5, 4), { p: [0.47 + 0.04 * Math.cos(i * 1.3), 0.78 + i * 0.065, 0.2 + 0.1 * Math.sin(i * 1.3) + 0.05], tint: 1.12 });
    kit.scaleSlot('primer', 1.18, FY);
  } else if (v === 1) {
    // skeleton warrior: skull, ribs, spine, pelvis, bone limbs, sword and buckler
    for (const s of [-1, 1]) { seg(kit, [s * 0.1, 0.55, 0], [s * 0.13, FY + 0.1, 0.02], 0.055, 0.05); P(kit, cbox(0.1, 0.06, 0.2, 0.015), { p: [s * 0.13, FY, 0.06], tint: 0.95 }); }
    P(kit, cbox(0.34, 0.12, 0.18, 0.03), { p: [0, 0.5, 0], tint: 0.96 });
    P(kit, limb([0, 0.55, -0.04], [0, 1.0, -0.04], 0.04, 0.04, 6), { tint: 0.95 });
    for (let i = 0; i < 4; i++) { const y = 0.66 + i * 0.1, r = 0.19 - Math.abs(i - 1.2) * 0.012; P(kit, new THREE.TorusGeometry(r, 0.032, 5, 10), { p: [0, y, 0], r: [Math.PI / 2, 0, 0], s: [1, 0.85, 1], tint: 1.04 }); }
    P(kit, cbox(0.07, 0.34, 0.06, 0.01), { p: [0, 0.65, 0.19], tint: 1.02 });                         // sternum
    for (const s of [-1, 1]) {
      P(kit, ball(0.07, 7, 5), { p: [s * 0.22, 1.0, 0], tint: 1.04 });
    }
    seg(kit, [-0.22, 1.0, 0], [-0.3, 0.78, 0.14], 0.045, 0.045);
    seg(kit, [0.22, 1.0, 0], [0.34, 0.86, 0.16], 0.045, 0.045);
    skullHead(kit, [0, 1.2, 0.02], 0, 1.0);
    // sword: broad notched blade
    P(kit, limb([0.38, 0.86, 0.18], [0.45, 1.36, 0.2], 0.045, 0.035, 4), { tint: 1.1 });
    P(kit, cbox(0.18, 0.05, 0.06, 0.01), { p: [0.37, 0.85, 0.18], tint: 1.05 });
    P(kit, cyl(0.2, 0.2, 0.05, 16), { m: mT(-0.36, 0.76, 0.2, Math.PI / 2, 0.3, 0), tint: 1.0 });       // buckler
    P(kit, ball(0.06, 8, 5), { m: mT(-0.37, 0.76, 0.23, 0, 0, 0, [1, 1, 0.7]), tint: 1.12 });
  } else if (v === 2) {
    // ooze: layered lumps with drips, two bulging eyes and a swallowed skull
    const lump = (r, p, s, tint = 1) => P(kit, ball(r, 12, 8), { p, s, tint, warp: (q) => { const n = vnoise(q.x * 5 + p[0] * 3, q.y * 5, q.z * 5 + p[2] * 3, 7); const k = 1 + (n - 0.5) * 0.18; q.x *= k; q.z *= k; } });
    lump(0.47, [0, 0.28, 0], [1.02, 0.68, 1.0], 0.98);
    lump(0.3, [0.0, 0.62, -0.04], [0.95, 1.15, 0.95], 1.05);
    lump(0.22, [0.22, 0.42, -0.2], [1, 0.9, 1], 1.02);
    lump(0.2, [-0.26, 0.4, -0.12], [1, 0.9, 1], 1.0);
    lump(0.15, [0.36, 0.17, 0.26], [1, 0.62, 1], 1.0);
    lump(0.13, [-0.38, 0.15, 0.24], [1, 0.62, 1], 1.0);
    lump(0.12, [0.16, 0.14, 0.4], [1, 0.6, 1], 1.02);
    for (let i = 0; i < 5; i++) { const a = i * 1.3 + 0.4; P(kit, ball(0.07, 7, 5), { p: [Math.cos(a) * 0.34, 0.5 + (i % 2) * 0.14, Math.sin(a) * 0.34], s: [1, 1.5, 1], tint: 1.08 }); }
    for (const s of [-1, 1]) { P(kit, ball(0.085, 9, 7), { p: [s * 0.11, 0.62, 0.34], tint: 1.14 }); P(kit, ball(0.04, 6, 5), { p: [s * 0.11, 0.62, 0.42], tint: 0.58 }); }
    skullHead(kit, [-0.3, 0.32, 0.3], -0.4, 0.55);
    P(kit, limb([0.2, 0.6, 0.2], [0.34, 0.95, 0.22], 0.05, 0.05, 5), { tint: 1.0 });
    P(kit, cbox(0.18, 0.05, 0.06, 0.01), { p: [0.3, 0.88, 0.22], r: [0, 0, 0.3] });
  } else {
    // giant spider: bulbous abdomen with ridges, fanged head, eight jointed legs
    P(kit, ball(0.3, 10, 8), { p: [0, 0.52, -0.2], s: [1.0, 0.82, 1.25], tint: 1.0, warp: (q) => { const n = vnoise(q.x * 5, q.y * 5, q.z * 5, 11); q.x *= 1 + (n - 0.5) * 0.1; q.z *= 1 + (n - 0.5) * 0.1; } });
    for (let i = 0; i < 4; i++) P(kit, ball(0.05, 6, 4), { p: [0, 0.76 - i * 0.012, -0.36 + i * 0.14], s: [1.4, 0.7, 1], tint: 1.14 });
    P(kit, ball(0.22, 10, 7), { p: [0, 0.5, 0.17], s: [1, 0.85, 1], tint: 1.05 });
    P(kit, cbox(0.14, 0.12, 0.12, 0.03), { p: [0, 0.34, 0.12], tint: 0.9 });
    for (const s of [-1, 1]) {
      P(kit, lathe([[0.05, 0], [0.04, -0.08], [0.001, -0.16]], 6), { p: [s * 0.07, 0.4, 0.36], r: [0.2, 0, 0], tint: 1.14 });      // fangs
      for (const [ex, ey] of [[0.05, 0.62], [0.11, 0.57]]) P(kit, ball(0.04, 6, 4), { p: [s * ex, ey, 0.33], tint: 0.6 });
    }
    // legs: coxa out and up, femur arches over, tibia comes down to the floor
    const angs = [-62, -28, 28, 62];
    for (const s of [-1, 1]) angs.forEach((deg, i) => {
      const a = deg * Math.PI / 180, fwd = Math.cos(a), side = Math.sin(a);
      const root = [s * 0.14, 0.5, 0.05 + 0.0 * i + side * -0.08 + (i - 1.5) * -0.12 + 0.12];
      const dirx = s * (0.5 + 0.1 * Math.abs(side)), dirz = (i - 1.5) * 0.3 + 0.0;
      const knee = [root[0] + dirx * 0.55 * 0.62, 0.84 + (i === 1 || i === 2 ? 0.04 : 0), root[2] + dirz * 0.6 * 0.6];
      const foot = [root[0] + dirx * 0.82, FY + 0.03, root[2] + dirz * 0.9];
      seg(kit, root, knee, 0.06, 0.055, { tint: 1.0 }, true);
      seg(kit, knee, foot, 0.055, 0.04, { tint: 1.04 }, true);
    });
    kit.scaleSlot('primer', 1.25, FY);
  }
  return kit.build({ limit: [1.0, 1.0, 1.5] });
}

export const BUILDERS = { mini_hero: hero, mini_monster: monster };
export const VARIANTS = { mini_hero: 4, mini_monster: 4 };
