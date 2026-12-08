// Metal fixtures, lights and loot: brazier, candles, cage, treasure, lever, torch, banner, shackles.
import * as THREE from 'three';
import {
  makeParts, propRng, xf, axes, box, chamferBox, stoneBlock, plank, strap, rivet, ring, hoop, lathe,
  cylinder, rod, lump, extrude, clothPanel, clothFoldZ, merge, displace, smoothNormals, noise3, boxUV, clean,
  flame, chain, floorClamp, lod, tube,
  sdSphere, sdEllipsoid, sdCapsule, sdBox, sdCone, sdTorus, sdUnion, sdSubtract, sdDisplace, sdIntersect, sdPlane, sdXf,
} from '../util.js';
import { mesh, cellBig, cellFine, cellTiny, candleShape, rockShape } from './sculpt.js';
import { goblet } from './furniture.js';
import { addSkull } from './stone.js';

const PI = Math.PI;

function coals(P, r, R, y, n = 9) {
  for (let i = 0; i < n; i++) {
    const a = r.range(0, 2 * PI), d = Math.sqrt(r.next()) * R;
    P.add('iron', xf(lump(r.range(0.05, 0.08), r, { detail: 0, rough: 0.3 }), { x: Math.cos(a) * d, y: y + r.range(0, 0.03), z: Math.sin(a) * d }), { tint: 0.62 });
  }
}

function flames(P, r, y, specs) {
  for (const [x, z, h, rad] of specs) P.add('flame', xf(flame(h, rad, r), { x, y, z }));
}

// ------------------------------------------------------------------------------------------------
export function brazier(v) {
  const r = propRng('brazier', v);
  const P = makeParts();
  let rimY, bowlR;
  if (v === 0) {
    // tripod with a riveted bowl
    const by = 0.56;
    bowlR = 0.33; rimY = by + 0.2;
    P.add('iron', xf(lathe([[0.0, 0], [0.1, 0.0], [0.24, 0.05], [0.32, 0.15], [0.345, 0.2], [0.33, 0.215], [0.3, 0.18], [0.2, 0.09], [0.0, 0.07]], 14), { y: by }));
    P.add('iron', xf(hoop(0.35, 0.045, 0.03, 14), { y: by + 0.19 }));
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; P.add('iron', xf(rivet(0.02), { x: Math.sin(a) * 0.355, y: by + 0.19, z: Math.cos(a) * 0.355, rx: PI / 2, ry: a, order: 'YXZ' })); }
    for (let i = 0; i < 3; i++) {
      const a = i * 2 * PI / 3;
      const c = Math.cos(a), s = Math.sin(a);
      P.add('iron', rod([s * 0.33, 0.03, c * 0.33], [s * 0.22, 0.3, c * 0.22], 0.035, 5, { flat: true }));
      P.add('iron', rod([s * 0.22, 0.3, c * 0.22], [s * 0.3, by + 0.12, c * 0.3], 0.032, 5, { flat: true }));
      P.add('iron', xf(lathe([[0.06, 0], [0.055, 0.03], [0.035, 0.04]], 6, { flat: true }), { x: s * 0.33, z: c * 0.33 }));
    }
    P.add('iron', xf(hoop(0.25, 0.04, 0.025, 12), { y: 0.3 }));
  } else if (v === 1) {
    // pedestal brazier: turned column and a wide shallow pan
    const by = 0.62;
    bowlR = 0.3; rimY = by + 0.14;
    P.add('iron', xf(lathe([[0.28, 0], [0.28, 0.04], [0.2, 0.07], [0.1, 0.12], [0.07, 0.2], [0.06, 0.45], [0.09, 0.5], [0.06, 0.55], [0.08, 0.62]], 10, { flat: true }), {}));
    P.add('iron', xf(lathe([[0.0, 0], [0.08, 0], [0.26, 0.08], [0.33, 0.13], [0.34, 0.16], [0.31, 0.15], [0.24, 0.1], [0.0, 0.09]], 14), { y: by }));
    for (let i = 0; i < 6; i++) { const a = i * PI / 3; P.add('iron', xf(lathe([[0.03, 0], [0.025, 0.04], [0, 0.07]], 5, { flat: true }), { x: Math.sin(a) * 0.32, y: by + 0.15, z: Math.cos(a) * 0.32 })); }
  } else {
    // square fire-basket on four legs
    const by = 0.5;
    bowlR = 0.24; rimY = by + 0.22;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add('iron', rod([sx * 0.32, 0.0, sz * 0.32], [sx * 0.27, by + 0.24, sz * 0.27], 0.035, 4, { flat: true }));
    P.add('iron', xf(chamferBox(0.56, 0.04, 0.56, 0.012), { y: by }));
    for (let k = 0; k < 4; k++) {
      const S = makeParts();
      for (let i = 0; i < 5; i++) S.add('iron', rod([-0.22 + i * 0.11, by, 0.28], [-0.22 + i * 0.11, by + 0.22, 0.3], 0.022, 4, { flat: true }));
      S.add('iron', xf(chamferBox(0.6, 0.04, 0.04, 0.01), { y: by + 0.22, z: 0.29 }));
      S.add('iron', xf(chamferBox(0.6, 0.03, 0.03, 0.008), { y: by + 0.11, z: 0.285 }));
      S.transform({ ry: k * PI / 2 });
      P.addParts(S);
    }
    for (const sx of [-1, 1]) P.add('iron', xf(chamferBox(0.56, 0.035, 0.035, 0.01), { y: 0.15, z: sx * 0.3 }));
  }
  coals(P, r, bowlR * 0.75, rimY - 0.06, 10);
  const fh = 1.0 - rimY - 0.02;
  flames(P, r, rimY - 0.04, [[0, 0, fh, 0.12], [0.1, 0.05, fh * 0.72, 0.08], [-0.08, 0.07, fh * 0.62, 0.075], [0.02, -0.1, fh * 0.68, 0.08]]);
  return P.finish({ height: 1.0 });
}

// ------------------------------------------------------------------------------------------------
// candle specs [x, z, h, r, y0]; all the wax (candles, drips, puddle) is one sculpted field so drips
// and the puddle flow into each other; wicks and flames are added on top
function candleCluster(P, r, specs, { puddle = null } = {}) {
  const shapes = specs.map(([x, z, h, rad, y0 = 0]) => candleShape(x, z, h, rad, r, y0));
  if (puddle) {
    const [px, pz, pr, py = 0] = puddle;
    const o = r.range(0, 30);
    shapes.push(sdDisplace(sdEllipsoid([px, py, pz], [pr, 0.03, pr]), (x, y, z) => 0.03 * noise3(x * 9 + o, 0, z * 9), 0.03));
    for (let i = 0; i < 5; i++) { const a = r.range(0, 2 * PI), d = pr * r.range(0.8, 1.05); shapes.push(sdSphere([px + Math.cos(a) * d, py, pz + Math.sin(a) * d], r.range(0.025, 0.04))); }
  }
  const wax = sdUnion(0.02, shapes);
  P.add('bone', mesh(wax, () => lod(0.018, 0.03, 0.05), puddle ? (puddle[3] ?? 0) : undefined), { tint: 1.04 });
  for (const [x, z, h, rad, y0 = 0] of specs) {
    P.add('iron', rod([x, y0 + h - 0.02, z], [x + 0.003, y0 + h + 0.018, z], 0.0055, 5), { tint: 0.55 });
    P.add('flame', xf(flame(Math.min(0.09, 0.4 - y0 - h - 0.014), Math.max(0.022, rad * 0.55), r), { x, y: y0 + h + 0.012, z }));
  }
}

export function candles(v) {
  const r = propRng('candles', v);
  const P = makeParts();
  if (v === 1) {
    // a skull crowned with a fat candle, two stubs beside it
    addSkull(P, 0.1, { y: 0.008, ry: 0.3 });
    // wax runs off the crown of the skull and down its brow
    candleCluster(P, r, [[0.0, -0.01, 0.11, 0.04, 0.17]]);
    const runs = [];
    for (let i = 0; i < 4; i++) { const a = -0.6 + i * 0.5; runs.push(sdCapsule([Math.sin(a) * 0.05, 0.18, Math.cos(a) * 0.05 - 0.01], [Math.sin(a) * 0.085, 0.1 - i * 0.012, Math.cos(a) * 0.085], 0.012, 0.016)); }
    P.add('bone', mesh(sdUnion(0.02, sdEllipsoid([0, 0.175, -0.01], [0.06, 0.02, 0.06]), runs), () => lod(0.018, 0.03, 0.05)), { tint: 1.1 });
    candleCluster(P, r, [[0.17, 0.12, 0.08, 0.032], [-0.16, 0.1, 0.12, 0.035]], { puddle: [0.0, 0.07, 0.16, 0] });
    return P.finish({ height: 0.4 });
  }
  // a cluster on a puddle of old wax
  const spots = v === 0 ? [[0, 0, 0.27, 0.045], [0.11, 0.06, 0.18, 0.04], [-0.1, 0.08, 0.13, 0.04], [0.05, -0.11, 0.21, 0.04], [-0.09, -0.08, 0.09, 0.035]]
    : [[-0.1, 0, 0.24, 0.04], [0.1, 0.0, 0.2, 0.04], [0.0, 0.1, 0.12, 0.035]];
  candleCluster(P, r, spots.map(([x, z, h, rad]) => [x, z, h, rad, 0.012]), { puddle: [0, 0, v === 2 ? 0.17 : 0.2, 0] });
  if (v === 2) {
    // fallen, snuffed candle
    P.add('bone', mesh(sdUnion(0.01, sdCapsule([-0.08, 0.06, -0.16], [0.12, 0.06, -0.08], 0.035), sdCapsule([0.0, 0.03, -0.12], [0.02, 0.0, -0.13], 0.02)), () => lod(0.018, 0.03, 0.05), 0), { tint: 1.05 });
  }
  return P.finish({ height: 0.4 });
}

// ------------------------------------------------------------------------------------------------
export function cage(v) {
  const r = propRng('cage', v);
  const P = makeParts();
  if (v === 0) {
    const S = 0.88, H = 1.22;
    P.add('iron', xf(chamferBox(S + 0.04, 0.06, S + 0.04, 0.015), { y: 0.03 }));
    P.add('iron', xf(chamferBox(S + 0.04, 0.06, S + 0.04, 0.015), { y: H }));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add('iron', xf(chamferBox(0.07, H, 0.07, 0.015), { x: sx * S / 2, y: H / 2 + 0.01, z: sz * S / 2 }));
    for (let k = 0; k < 4; k++) {
      const F = makeParts();
      const door = k === 0;
      for (let i = 1; i < 6; i++) {
        const x = -S / 2 + S * i / 6;
        if (door && i >= 2 && i <= 4) continue;
        F.add('iron', rod([x, 0.06, S / 2], [x, H - 0.03, S / 2], 0.025, 5, { flat: true }));
      }
      F.add('iron', xf(chamferBox(S, 0.04, 0.04, 0.01), { y: H * 0.5, z: S / 2 }));
      if (door) {
        // door hanging open on its hinges (left side), swung outward
        const D = makeParts();
        const dw = S * 3 / 6 + 0.06;
        for (let i = 0; i < 4; i++) D.add('iron', rod([i * dw / 3, 0.1, 0], [i * dw / 3, H - 0.08, 0], 0.025, 5, { flat: true }));
        for (const y of [0.1, H * 0.5, H - 0.08]) D.add('iron', xf(chamferBox(dw, 0.04, 0.04, 0.01), { x: dw / 2, y }));
        D.add('iron', xf(ring(0.04, 0.012, 8, 3), { x: dw - 0.02, y: H * 0.5 - 0.06, z: 0.02 }));
        D.transform({ ry: 0.7 });
        D.transform({ x: -S / 2 + S * 2 / 6 - 0.06, z: S / 2 });
        F.addParts(D);
      }
      F.transform({ ry: k * PI / 2 });
      P.addParts(F);
    }
    // pyramid top to a hanging ring
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add('iron', rod([sx * S / 2, H, sz * S / 2], [0, 1.4, 0], 0.025, 4, { flat: true }));
    P.add('iron', xf(lathe([[0.05, 0], [0.06, 0.03], [0.03, 0.05]], 6, { flat: true }), { y: 1.37 }));
    P.add('iron', xf(ring(0.035, 0.014, 9, 4), { y: 1.44 }));
    // remains of the last prisoner
    addSkull(P, 0.075, { x: -0.15, y: 0.06, z: -0.1, ry: 0.7, rz: 0.4 });
    P.add('bone', rod([0.05, 0.08, -0.25], [0.3, 0.08, 0.05], 0.022, 5), { tint: 1.05 });
    P.add('bone', rod([0.1, 0.08, 0.15], [-0.2, 0.08, 0.25], 0.02, 5), { tint: 1.0 });
    for (let i = 0; i < 3; i++) P.add('bone', xf(ring(0.1 - i * 0.012, 0.012, 8, 3, PI), { x: 0.15 + i * 0.05, y: 0.065, z: -0.12, rx: -PI / 2, rz: 0.4 }), { tint: 1.02 });
    return P.finish({ height: 1.5 });
  }
  // round domed cage
  const R = 0.44, H = 1.0;
  P.add('iron', xf(lathe([[0, 0], [R + 0.04, 0], [R + 0.05, 0.03], [R + 0.03, 0.07], [0, 0.07]], 16, { flat: true }), {}));
  P.add('iron', xf(hoop(R + 0.02, 0.05, 0.03, 16), { y: H }));
  P.add('iron', xf(hoop(R + 0.02, 0.04, 0.025, 16), { y: H * 0.45 }));
  const nb = 14;
  for (let i = 0; i < nb; i++) {
    const a = i * 2 * PI / nb, c = Math.cos(a), s = Math.sin(a);
    P.add('iron', rod([s * R, 0.06, c * R], [s * R, H, c * R], 0.025, 4, { flat: true }));
    // dome ribs only on every other bar
    if (i % 2) continue;
    const rib = [];
    for (let k = 0; k <= 6; k++) { const t = k / 6 * PI / 2; rib.push([s * R * Math.cos(t), H + 0.38 * Math.sin(t), c * R * Math.cos(t)]); }
    P.add('iron', tube(rib, 0.025, 10, 5));
  }
  P.add('iron', xf(lathe([[0.06, 0], [0.05, 0.03], [0.03, 0.04]], 6, { flat: true }), { y: H + 0.36 }));
  P.add('iron', xf(ring(0.045, 0.014, 9, 4), { y: H + 0.44 }));
  // slumped skeleton: skull, ribs and a long bone
  addSkull(P, 0.08, { x: 0.05, y: 0.07, z: -0.18, rx: -0.5, rz: 0.3 });
  for (let i = 0; i < 3; i++) P.add('bone', xf(ring(0.1 - i * 0.015, 0.012, 8, 3, PI), { x: -0.05, y: 0.08 + i * 0.05, z: -0.3 + i * 0.01, rx: -0.3 }), { tint: 1.02 });
  P.add('bone', rod([-0.2, 0.09, 0.05], [0.15, 0.09, 0.2], 0.022, 5), { tint: 1.05 });
  return P.finish({ height: 1.5 });
}

// ------------------------------------------------------------------------------------------------
// a struck coin: raised rim and a dished face
function coin(r) { return lathe([[0, 0], [0.04, 0], [0.041, 0.012], [0.032, 0.0135], [0, 0.011]], lod(12, 8, 6), { flat: true, exactSeg: true }); }

export function treasure(v) {
  const r = propRng('treasure', v);
  const P = makeParts();
  const piles = v === 0 ? [[0, 0, 0.42, 0.24]] : [[-0.2, -0.12, 0.26, 0.15], [0.24, 0.16, 0.2, 0.11]];
  for (const [px, pz, R, H] of piles) {
    // the heap itself: a mound whose surface is a jumble of coin-sized bumps and slumped ridges
    const o = r.range(0, 50);
    let heap = sdEllipsoid([px, 0, pz], [R, H, R * 0.95]);
    heap = sdDisplace(heap, (x, y, z) => 0.012 * noise3(x * 28 + o, y * 28, z * 28) + 0.02 * noise3(x * 7, y * 7 + o, z * 7), 0.035);
    const m = mesh(heap, () => cellFine() * 1.6, 0);
    P.add('gold', m, { tint: 0.85 });
    // coins resting on the heap surface: drop each one onto the mesh and tilt it to the face normal
    const heapMesh = new THREE.Mesh(m, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const ray = new THREE.Raycaster();
    const n = Math.round(R * lod(80, 50, 25));
    for (let i = 0; i < n; i++) {
      const a = r.range(0, 2 * PI), d = Math.sqrt(r.next()) * R * 0.92;
      const x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
      ray.set(new THREE.Vector3(x, 2, z), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(heapMesh)[0];
      if (!hit) continue;
      const nrm = hit.face.normal;
      const c = coin(r);
      xf(c, { ry: r.range(0, PI), rx: r.range(-0.25, 0.25), rz: r.range(-0.25, 0.25) });
      c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm));
      P.add('gold', xf(c, { x, y: hit.point.y + 0.004, z }), { tint: r.range(0.98, 1.15) });
    }
  }
  // stray coins and coin stacks on the floor
  for (let i = 0; i < 10; i++) {
    const a = r.range(0, 2 * PI), d = r.range(0.38, 0.5);
    P.add('gold', xf(coin(r), { x: Math.cos(a) * d, y: 0.01, z: Math.sin(a) * d, rx: r.range(-0.05, 0.05) }), { tint: r.range(0.95, 1.1) });
  }
  const stacks = v === 0 ? [[0.36, 0.2], [-0.36, 0.22], [0.15, -0.38]] : [[0.36, -0.25], [-0.32, 0.3]];
  for (const [x, z] of stacks) {
    const n = r.int(3, 6);
    for (let i = 0; i < n; i++) P.add('gold', xf(coin(r), { x: x + r.range(-0.006, 0.006), y: 0.007 + i * 0.015, z: z + r.range(-0.006, 0.006), ry: r.range(0, 1) }), { tint: r.range(0.95, 1.1) });
  }
  if (v === 0) {
    P.add('gold', xf(goblet(0.06, 0.16), { x: -0.12, y: 0.15, z: 0.05, rz: 0.3 }));
    // crown with points and gem studs
    const cr = makeParts();
    cr.add('gold', hoop(0.1, 0.05, 0.018, 12));
    for (let i = 0; i < 6; i++) { const a = i * PI / 3; cr.add('gold', xf(lathe([[0.02, 0], [0, 0.06]], 4, { flat: true }), { x: Math.sin(a) * 0.095, y: 0.02, z: Math.cos(a) * 0.095 })); }
    for (let i = 0; i < 3; i++) { const a = i * 2 * PI / 3 + 0.5; cr.add('crystal', xf(clean(new THREE.OctahedronGeometry(0.018), { flat: true }), { x: Math.sin(a) * 0.1, z: Math.cos(a) * 0.1 })); }
    cr.transform({ rx: 0.35, x: 0.14, y: 0.2, z: -0.02 });
    P.addParts(cr);
    for (let i = 0; i < 4; i++) P.add('crystal', xf(clean(new THREE.OctahedronGeometry(0.035), { flat: true }), { x: r.range(-0.25, 0.25), y: r.range(0.08, 0.18), z: r.range(-0.2, 0.2) + 0.1, ry: r.range(0, 1) }));
  } else {
    // spilled sack of coins
    // a coin sack slumped on its side: bulging body, gathered neck, cord tie and a flared mouth
    let sack = sdUnion(0.05, sdEllipsoid([0.3, 0.12, -0.2], [0.15, 0.12, 0.14]), sdCapsule([0.3, 0.2, -0.2], [0.24, 0.27, -0.2], 0.035, 0.03), sdCone([0.22, 0.26, -0.2], 0.06, 0.035, 0.07, 0.01));
    sack = sdSubtract(sack, sdSphere([0.21, 0.33, -0.2], 0.05), 0.01);
    sack = sdDisplace(sack, (x, y, z) => 0.008 * Math.sin(Math.atan2(x - 0.3, z + 0.2) * 9 + y * 20), 0.008);
    P.add('cloth', mesh(sack, cellFine, 0), { tint: 0.75 });
    P.add('cloth', xf(ring(0.036, 0.009, 12, 5), { x: 0.275, y: 0.235, z: -0.2, rx: PI / 2, rz: 0.7 }), { tint: 0.6 });
    P.add('gold', xf(goblet(0.05, 0.14), { x: -0.05, y: 0.058, z: 0.28, rz: PI / 2 - 0.1 }));
    P.add('crystal', xf(clean(new THREE.OctahedronGeometry(0.04), { flat: true }), { x: -0.2, y: 0.16, z: -0.12 }));
  }
  return P.finish({ height: 0.4 });
}

// ------------------------------------------------------------------------------------------------
export function lever(v) {
  const r = propRng('lever', v);
  const P = makeParts();
  P.add('stone', xf(stoneBlock(0.34, 0.2, 0.3, r, { c: 0.03, chip: 0.6 }), { y: 0.1 }), { tint: 0.95 });
  P.add('iron', xf(chamferBox(0.2, 0.03, 0.16, 0.01), { y: 0.21 }));
  P.add('iron', xf(box(0.05, 0.02, 0.12), { y: 0.225 }), { ao: 0.4 });
  for (const sx of [-1, 1]) {
    P.add('iron', xf(chamferBox(0.035, 0.12, 0.08, 0.01), { x: sx * 0.06, y: 0.27 }));
    P.add('iron', xf(rivet(0.02), { x: sx * 0.078, y: 0.29, rz: -sx * PI / 2 }));
  }
  P.add('iron', xf(cylinder(0.025, 0.025, 0.16, 8), { y: 0.29, rz: PI / 2 }));
  const ang = v === 0 ? -0.36 : 0.42;     // up = pulled back, down = thrown forward
  const L = 0.28, tip = [0, 0.29 + L * Math.cos(ang), L * Math.sin(ang)];
  P.add('iron', rod([0, 0.29, 0], tip, 0.025, 6, { rB: 0.03 }));
  P.add('wood', rod(tip, [tip[0], tip[1] + 0.08 * Math.cos(ang), tip[2] + 0.08 * Math.sin(ang)], 0.035, 7), { tint: 0.95 });
  P.add('iron', xf(lathe([[0.0, 0], [0.04, 0.0], [0.045, 0.02], [0.03, 0.04], [0, 0.045]], 7), { x: 0, y: tip[1] + 0.08 * Math.cos(ang), z: tip[2] + 0.08 * Math.sin(ang), rx: ang }));
  return P.finish({ height: 0.7 });
}

// ------------------------------------------------------------------------------------------------
// wall props: back face on z = 0, extending to +z; origin at the bottom centre of the back face
export function torch(v) {
  const r = propRng('torch', v);
  const P = makeParts();
  P.add('iron', xf(chamferBox(0.12, 0.22, 0.03, 0.01), { y: 0.2, z: 0.015 }));
  for (const y of [0.12, 0.28]) P.add('iron', xf(rivet(0.016), { y, z: 0.03, rx: PI / 2 }));
  if (v === 0) {
    // classic bracket: a strut and a ring cup holding a wrapped torch
    P.add('iron', rod([0, 0.14, 0.03], [0, 0.26, 0.16], 0.022, 5, { flat: true }));
    P.add('iron', rod([0, 0.3, 0.03], [0, 0.29, 0.16], 0.02, 5, { flat: true }));
    P.add('iron', xf(hoop(0.045, 0.035, 0.018, 9), { y: 0.28, z: 0.17 }));
    P.add('wood', rod([0, 0.1, 0.16], [0, 0.38, 0.18], 0.028, 6, { rB: 0.022 }), { tint: 0.95 });
    // pitch-soaked rag wound round the head in overlapping turns
    const turns = [];
    for (let i = 0; i < 4; i++) turns.push(sdXf(sdTorus([0, 0, 0], 0.033, 0.015), { y: 0.345 + i * 0.016, z: 0.18, rx: 0.25 * (i % 2 ? 1 : -1), rz: 0.15 * (i - 1.5) }));
    P.add('cloth', mesh(sdUnion(0.012, turns, sdCone([0, 0.335, 0.18], 0.07, 0.034, 0.03, 0.004)), cellTiny), { tint: 0.55 });
    P.add('flame', xf(flame(0.19, 0.055, r), { y: 0.4, z: 0.18 }));
  } else {
    // sconce cup on a curled arm (an LED-candle style lamp)
    P.add('iron', rod([0, 0.2, 0.03], [0, 0.2, 0.12], 0.022, 5, { flat: true }));
    P.add('iron', rod([0, 0.2, 0.12], [0, 0.28, 0.17], 0.022, 5, { flat: true }));
    P.add('iron', xf(lathe([[0.0, 0], [0.03, 0], [0.07, 0.05], [0.08, 0.08], [0.07, 0.085], [0.05, 0.06], [0.0, 0.05]], 10), { y: 0.28, z: 0.17 }));
    P.add('iron', xf(lathe([[0.03, 0], [0.02, 0.03], [0, 0.04]], 6, { flat: true }), { y: 0.25, z: 0.17, rx: PI }));
    coalsSmall(P, r, 0.17);
    P.add('flame', xf(flame(0.22, 0.06, r), { y: 0.35, z: 0.17 }));
  }
  return P.finish({ height: 0.6, floorAO: 1 });
}

function coalsSmall(P, r, z) {
  for (let i = 0; i < 3; i++) P.add('iron', xf(lump(0.03, r, { detail: 0, rough: 0.3 }), { x: r.range(-0.03, 0.03), y: 0.34, z: z + r.range(-0.03, 0.03) }), { tint: 0.6 });
}

// ------------------------------------------------------------------------------------------------
export function banner(v) {
  const r = propRng('banner', v);
  const P = makeParts();
  const ry = 1.22, rz = 0.045;
  P.add('iron', rod([-0.4, ry, rz], [0.4, ry, rz], 0.022, 6));
  for (const sx of [-1, 1]) {
    P.add('iron', xf(lathe([[0, 0], [0.02, 0.005], [0.03, 0.025], [0.02, 0.045], [0, 0.05]], 7), { x: sx * 0.4, y: ry, z: rz, rz: -sx * PI / 2 }));
    P.add('iron', xf(chamferBox(0.06, 0.1, 0.02, 0.008), { x: sx * 0.28, y: ry + 0.02, z: 0.01 }));
    P.add('iron', rod([sx * 0.28, ry + 0.03, 0.02], [sx * 0.28, ry, rz], 0.018, 5, { flat: true }));
  }
  const W = 0.68, H = 1.0, folds = 3, amp = 0.022, phase = r.range(0, 6.28);
  let cloth = clothPanel(W, H, r, { folds, amp, t: 0.035, segX: 12, segY: 8, sag: 0, phase });
  const tipD = v === 0 ? 0.16 : -0.16;
  // shape the bottom: a point (v0) or a swallowtail notch (v1); rows near the bottom pulled down
  cloth = displace(cloth, (x, y, z) => {
    const u = x / W + 0.5, vv = -y / H;
    const tri = 1 - Math.abs(2 * u - 1);
    const k = Math.max(0, (vv - 0.6) / 0.4);
    return [0, -tipD * tri * k + (tipD < 0 ? tipD * k : 0), 0];
  }, { flat: false });
  smoothNormals(cloth, 60);
  // a looped top hem around the rod
  P.add('cloth', xf(cloth, { y: ry - 0.03, z: rz }), { tint: 0.92 });
  P.add('cloth', xf(cylinder(0.035, 0.035, W, 8), { y: ry, z: rz, rz: PI / 2 }), { tint: 0.85 });
  // gold emblem following the folds: a stylised tower on v0, a chevron and three studs on v1
  const zAt = clothFoldZ(folds, amp, phase);
  const shape = v === 0
    ? [[-0.12, -0.2], [0.12, -0.2], [0.1, 0.06], [0.14, 0.06], [0.14, 0.16], [0.08, 0.16], [0.08, 0.11], [0.03, 0.11], [0.03, 0.16], [-0.03, 0.16], [-0.03, 0.11], [-0.08, 0.11], [-0.08, 0.16], [-0.14, 0.16], [-0.14, 0.06], [-0.1, 0.06]]
    : [[-0.22, -0.02], [0, 0.16], [0.22, -0.02], [0.22, -0.12], [0, 0.06], [-0.22, -0.12]];
  const ey = ry - 0.03 - H * 0.42;
  let em = extrude(shape, 0.02, { bevel: 0.006, curveSegments: 1 });
  // subdivide-free bend: shift each vertex by the cloth's fold depth at its position
  em = displace(em, (x, y, z) => [0, 0, zAt(x / W + 0.5, (ry - 0.03 - (y + ey)) / H) + 0.035 / 2 + 0.008], { flat: true });
  P.add('gold', xf(em, { y: ey, z: rz }));
  if (v === 1) for (const x of [-0.14, 0, 0.14]) {
    const y = ey - 0.2;
    P.add('gold', xf(lathe([[0.03, 0], [0.02, 0.012], [0, 0.016]], 7, { flat: true }), { x, y, z: rz + zAt(x / W + 0.5, (ry - 0.03 - y) / H) + 0.02, rx: PI / 2 }));
  }
  // border stripes near the edges (lighter thread), following folds
  for (const sx of [-1, 1]) {
    const x = sx * (W / 2 - 0.05);
    const st = box(0.025, H * 0.78, 0.01);
    displace(st, (xx, y, z) => [0, 0, zAt((xx + x) / W + 0.5, 0.41 - y / H) + 0.0175 + 0.004], { flat: true });
    P.add('gold', xf(st, { x, y: ry - 0.03 - H * 0.41, z: rz }));
  }
  return P.finish({ height: 1.3, floorAO: 1 });
}

// ------------------------------------------------------------------------------------------------
function manacle(P, at, rot) {
  const M = makeParts();
  // cuff hangs from a small eye at its top
  M.add('iron', ring(0.05, 0.016, 10, 4));
  M.add('iron', xf(chamferBox(0.035, 0.04, 0.035, 0.008), { y: -0.06 }));
  M.add('iron', xf(ring(0.02, 0.01, 6, 3), { y: 0.07, ry: PI / 2 }));
  M.transform(rot);
  M.transform({ x: at[0], y: at[1], z: at[2] });
  P.addParts(M);
}

export function shackles(v) {
  const r = propRng('shackles', v);
  const P = makeParts();
  const plates = v === 0 ? [-0.18, 0.18] : [0];
  for (const x of plates) {
    P.add('iron', xf(chamferBox(0.12, 0.14, 0.03, 0.01), { x, y: 0.7, z: 0.015 }));
    for (const dx of [-0.04, 0.04]) P.add('iron', xf(rivet(0.015), { x: x + dx, y: 0.75, z: 0.03, rx: PI / 2 }));
    P.add('iron', xf(lathe([[0.025, 0], [0.02, 0.03], [0.015, 0.04]], 6, { flat: true }), { x, y: 0.68, z: 0.03, rx: PI / 2 }));
    P.add('iron', xf(ring(0.035, 0.013, 9, 4), { x, y: 0.645, z: 0.07, ry: PI / 2 }));
  }
  if (v === 0) {
    for (const sx of [-1, 1]) {
      const x = sx * 0.18;
      P.add('iron', chain([x, 0.61, 0.07], [x + sx * 0.03, 0.2, 0.075], { link: 0.085, wire: 0.017 }));
      manacle(P, [x + sx * 0.035, 0.12, 0.075], { ry: sx * 0.5, rz: sx * 0.1 });
    }
  } else {
    // one chain to a pair of cuffs joined by a short chain, hanging low
    P.add('iron', chain([0, 0.61, 0.07], [0, 0.3, 0.075], { link: 0.085, wire: 0.017 }));
    P.add('iron', xf(ring(0.03, 0.012, 8, 3), { y: 0.27, z: 0.075 }));
    P.add('iron', chain([-0.03, 0.25, 0.075], [-0.16, 0.12, 0.075], { link: 0.08, wire: 0.016 }));
    P.add('iron', chain([0.03, 0.25, 0.075], [0.16, 0.12, 0.075], { link: 0.08, wire: 0.016 }));
    manacle(P, [-0.19, 0.09, 0.075], { ry: 0.5, rz: 0.3 });
    manacle(P, [0.19, 0.09, 0.075], { ry: -0.5, rz: -0.3 });
  }
  return P.finish({ height: 0.8, floorAO: 1 });
}
