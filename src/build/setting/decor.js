// What dresses the carved rock: scattered rubble, per-style pieces (foundation stones, stalagmites
// and fungus, brick, pipes and roots, basalt columns, ice shards, fallen sandstone), and the ring of
// rim walls out at the edge of the light. Everything is merged per material slot into one mesh, so
// the whole setting costs a handful of draw calls; every vertex carries the aSink of its piece so it
// goes down under the flattened rock in the lowered-wall views.
import * as THREE from 'three';
import { lump, boulder, stub, stream, harmonics, fbm3, smooth, gridMesh } from '../profiles/rock-geom.js';
import { chamferBox, cylinder, box } from '../geom.js';
import { makeAccum } from './ground.js';
import { GROUND_UV } from './material.js';
import { TILE } from '../../shared/constants.js';

const hashF2 = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function mat(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
}

/**
 * @param {object} F field
 * @param {object} P style parameters
 * @param {string} style
 * @returns {{ [slot: string]: ReturnType<typeof makeAccum> }} accumulators keyed by material slot ('ground' for the rock itself)
 */
export function buildDecor(F, P, style) {
  const accs = {};
  const A = slot => (accs[slot] ||= makeAccum());
  const r = stream(P.seed, 17, 3, 5);
  // sink so a piece ends under the flattened rock: its top minus the cut surface there
  const sinkFor = (x, z, top) => {
    const h = F.surfaceAt(x, z), base = F.far(x, z);
    return Math.max(0, top - Math.min(F.cutTarget(x, z, h, base), h) + 0.06);
  };

  // ---- prototypes (built once, transformed per placement) ----
  const rubbleProto = [];
  for (let k = 0; k < 6; k++) {
    rubbleProto.push(boulder({ cx: 0, cy: 0, cz: 0, rx: 1, ry: 0.62 + 0.12 * (k % 3), rz: 0.85, seed: P.seed * 7 + k, amp: 0.26, nTheta: 8, nT: 6, flatBelow: -0.35 }));
  }

  // ---- rubble: dense against the dungeon, sparse further out ----
  const xs0 = F.bounds.minX + 2, xs1 = F.bounds.maxX - 2, zs0 = F.bounds.minZ + 2, zs1 = F.bounds.maxZ - 2;
  const step = 1.25;
  let placed = 0;
  for (let z = zs0; z < zs1; z += step) for (let x = xs0; x < xs1; x += step) {
    const px = x + r.range(-0.6, 0.6) * step, pz = z + r.range(-0.6, 0.6) * step;
    const rd = F.roomDist(px, pz), gd = F.gridDist(px, pz);
    if (gd > F.gap - 3) { r(); r(); r(); continue; }
    // density per cell: highest within a few inches of the walls, thinning over the apron
    // scree gathers where the rock has shattered and against the walls; bare sweeps stay clear
    const dens = P.rubble * 0.0156 * step * step * (0.1 + 2.2 * F.shatterAt(px, pz)) * (0.4 + 1.2 * (1 - smooth(1, 9, rd)) + 0.2 * (1 - smooth(8, F.gap, gd)));
    if (r() > dens) { r(); r(); continue; }
    const big = r() < 0.12;
    const rad = big ? r.range(0.45, 0.85) : r.range(0.12, 0.38);
    if (!F.onRock(px, pz, rad * 0.9 + 0.12) || F.inCutting(px, pz, rad)) continue;
    const y = F.surfaceAt(px, pz) - rad * 0.28;
    const g = rubbleProto[(placed++) % rubbleProto.length];
    const sy = rad * r.range(0.7, 1.1);
    A('ground').addGeometry(g, mat(px, y, pz, r.range(0, 6.28), r.range(-0.2, 0.2), r.range(-0.2, 0.2), rad, sy, rad * r.range(0.8, 1.2)), sinkFor(px, pz, y + sy), [rad * 2 * GROUND_UV, sy * 2 * GROUND_UV]);
  }

  // ---- per-style pieces ----
  const extras = new Set(P.extras || []);
  const spot = (minRd, maxRd, pad, tries = 40) => {
    for (let t = 0; t < tries; t++) {
      const px = r.range(F.bounds.minX + 4, F.bounds.maxX - 4), pz = r.range(F.bounds.minZ + 4, F.bounds.maxZ - 4);
      const rd = F.roomDist(px, pz);
      if (rd < minRd || rd > maxRd || F.gridDist(px, pz) > F.gap - 4) continue;
      if (!F.onRock(px, pz, pad) || F.inCutting(px, pz, pad)) continue;
      return { x: px, z: pz };
    }
    return null;
  };
  const area = (F.W + 2 * F.gap) * (F.H + 2 * F.gap);
  const nArea = k => Math.round(k * area / 1000);

  if (extras.has('foundations')) {
    // old foundation courses: short runs of dressed blocks half sunk into the bedrock
    const blk = [chamferBox(-0.45, 0.45, -0.22, 0.22, -0.26, 0.26, 0.05), chamferBox(-0.35, 0.35, -0.2, 0.2, -0.3, 0.3, 0.05), chamferBox(-0.6, 0.6, -0.25, 0.25, -0.28, 0.28, 0.06)];
    for (let n = nArea(1.3), q = 0; q < n; q++) {
      const s = spot(1.5, 18, 1.4); if (!s) continue;
      const yaw = r.range(0, 6.28), len = r.int(2, 5), cs = Math.cos(yaw), sn = Math.sin(yaw);
      let along = 0;
      for (let k = 0; k < len; k++) {
        const g = blk[r.int(0, 2)], w = 1.0 + r.range(-0.1, 0.15);
        const px = s.x + cs * along, pz = s.z - sn * along;
        along += w;
        if (!F.onRock(px, pz, 0.7) || F.inCutting(px, pz, 0.7) || r() < 0.18) continue;
        const tumble = r() < 0.2;
        const y = F.surfaceAt(px, pz) + (tumble ? 0 : -0.12) + r.range(-0.08, 0.04);
        A('trim').addGeometry(g, mat(px, y, pz, yaw + r.range(-0.12, 0.12) + (tumble ? r.range(0.4, 1.2) : 0), r.range(-0.08, 0.08) + (tumble ? 0.35 : 0), r.range(-0.08, 0.08)), sinkFor(px, pz, y + 0.3));
      }
    }
  }
  if (extras.has('stalagmites')) {
    const protos = [0, 1, 2, 3].map(k => stub({ cx: 0, cz: 0, r: 1, h: 1, y0: -0.05, seed: P.seed + 31 * k }));
    for (let n = nArea(2.4), q = 0; q < n; q++) {
      const s = spot(1.2, 30, 0.9); if (!s) continue;
      const cl = r.int(1, 4);
      for (let k = 0; k < cl; k++) {
        const px = s.x + r.range(-1, 1), pz = s.z + r.range(-1, 1);
        if (!F.onRock(px, pz, 0.5)) continue;
        const rad = r.range(0.2, 0.5) * (k ? 0.7 : 1), h = rad * r.range(2.5, 5.5);
        const y = F.surfaceAt(px, pz) - 0.1;
        A('ground').addGeometry(protos[(q + k) & 3], mat(px, y, pz, r.range(0, 6.28), r.range(-0.08, 0.08), r.range(-0.08, 0.08), rad, h, rad), sinkFor(px, pz, y + h), [rad * 2 * GROUND_UV, h * 2 * GROUND_UV]);
      }
    }
  }
  if (extras.has('fungus')) {
    // clumps of pale toadstools with glowing caps, nestled against rubble and wall backs
    const stem = cylinder(0.05, 0, 0.3, 6);
    const cap = new THREE.SphereGeometry(0.17, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    cap.scale(1, 0.55, 1); cap.translate(0, 0.28, 0);
    for (let n = nArea(0.9), q = 0; q < n; q++) {
      const s = spot(0.2, 2.5, 0.35); if (!s) continue;
      for (let k = r.int(2, 6); k > 0; k--) {
        const px = s.x + r.range(-0.6, 0.6), pz = s.z + r.range(-0.6, 0.6);
        if (!F.onRock(px, pz, 0.15)) continue;
        const sc = r.range(0.45, 1.1), y = F.surfaceAt(px, pz) - 0.03;
        const M = mat(px, y, pz, r.range(0, 6.28), r.range(-0.25, 0.25), r.range(-0.25, 0.25), sc);
        const sk = sinkFor(px, pz, y + 0.4 * sc);
        A('bone').addGeometry(stem, M, sk);
        A('glow').addGeometry(cap, M, sk);
      }
    }
  }
  if (extras.has('bricks')) {
    // broken brick strata: tumbled chunks of old courses on the packed earth
    const br = [chamferBox(-0.2, 0.2, -0.07, 0.07, -0.1, 0.1, 0.02), chamferBox(-0.4, 0.4, -0.08, 0.08, -0.1, 0.1, 0.02), chamferBox(-0.4, 0.4, -0.15, 0.15, -0.2, 0.2, 0.025)];
    for (let n = nArea(2.2), q = 0; q < n; q++) {
      const s = spot(0.6, 18, 0.7); if (!s) continue;
      for (let k = r.int(2, 6); k > 0; k--) {
        const px = s.x + r.range(-0.8, 0.8), pz = s.z + r.range(-0.8, 0.8);
        if (!F.onRock(px, pz, 0.3)) continue;
        const y = F.surfaceAt(px, pz) - 0.03;
        A('riser').addGeometry(br[r.int(0, 2)], mat(px, y, pz, r.range(0, 6.28), r.range(-0.4, 0.4), r.range(-0.4, 0.4)), sinkFor(px, pz, y + 0.3));
      }
    }
  }
  if (extras.has('pipes')) {
    // old drain pipes jutting from the earth, collared and broken off
    const pipe = cylinder(0.16, 0, 1.4, 10), collar = cylinder(0.21, 0, 0.12, 10), collar2 = cylinder(0.21, 1.0, 1.12, 10);
    for (let n = nArea(0.55), q = 0; q < n; q++) {
      const s = spot(0.4, 14, 0.8); if (!s) continue;
      const y = F.surfaceAt(s.x, s.z) - 0.35, M = mat(s.x, y, s.z, r.range(0, 6.28), r.range(0.6, 1.35), 0, 1, r.range(0.7, 1.3), 1);
      const sk = sinkFor(s.x, s.z, y + 1.4);
      A('iron').addGeometry(pipe, M, sk); A('iron').addGeometry(collar, M, sk); A('iron').addGeometry(collar2, M, sk);
    }
  }
  if (extras.has('roots')) {
    // pale roots snaking over the earth and down into the cracks
    for (let n = nArea(1.0), q = 0; q < n; q++) {
      const s = spot(0.4, 16, 0.6); if (!s) continue;
      const yaw = r.range(0, 6.28), len = r.range(1.8, 4.2), pts = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6, wob = Math.sin(t * 5 + q) * 0.35;
        const px = s.x + Math.cos(yaw) * len * t - Math.sin(yaw) * wob, pz = s.z - Math.sin(yaw) * len * t - Math.cos(yaw) * wob;
        pts.push(new THREE.Vector3(px, F.surfaceAt(px, pz) + 0.03 - (k === 0 || k === 6 ? 0.12 : 0), pz));
      }
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, r.range(0.04, 0.08), 5, false);
      A('wood').addGeometry(tube, new THREE.Matrix4(), sinkFor(s.x, s.z, pts[3].y + 0.1), 1);
      tube.dispose();
    }
  }
  if (extras.has('basalt')) {
    // clusters of hexagonal basalt columns broken off at different heights
    const col = new THREE.CylinderGeometry(1, 1, 1, 6, 1); col.translate(0, 0.5, 0);
    for (let n = nArea(0.9), q = 0; q < n; q++) {
      const s = spot(2, 26, 1.4); if (!s) continue;
      const tilt = r.range(-0.12, 0.12), yaw0 = r.range(0, 6.28);
      for (let k = r.int(3, 7); k > 0; k--) {
        const px = s.x + r.range(-1.1, 1.1), pz = s.z + r.range(-1.1, 1.1);
        if (!F.onRock(px, pz, 0.45) || F.inCutting(px, pz, 0.5)) continue;
        const rad = r.range(0.25, 0.42), h = r.range(0.5, 2.2) * (F.roomDist(px, pz) > 6 ? 1.6 : 1);
        const y = F.surfaceAt(px, pz) - 0.3;
        A('trim').addGeometry(col, mat(px, y, pz, yaw0 + r.range(-0.1, 0.1), tilt, r.range(-0.1, 0.1), rad, h + 0.3, rad), sinkFor(px, pz, y + h + 0.3));
      }
    }
  }
  const shardGeom = seed => lump({ cx: 0, cz: 0, rx: 1, rz: 0.7, seed, amp: 0.1, nTheta: 5, nT: 4, freq: 1.2, shape: t => [Math.pow(1 - t, 0.9) + (t >= 0.999 ? 0 : 0.02), t] });
  if (extras.has('shards')) {
    const protos = [0, 1, 2].map(k => shardGeom(P.seed + 13 * k));
    for (let n = nArea(1.4), q = 0; q < n; q++) {
      const s = spot(1.2, 24, 0.8); if (!s) continue;
      for (let k = r.int(1, 4); k > 0; k--) {
        const px = s.x + r.range(-0.8, 0.8), pz = s.z + r.range(-0.8, 0.8);
        if (!F.onRock(px, pz, 0.5) || F.inCutting(px, pz, 0.5)) continue;
        const rad = r.range(0.22, 0.5), h = rad * r.range(2.5, 5);
        const y = F.surfaceAt(px, pz) - 0.1;
        A('trim').addGeometry(protos[k % 3], mat(px, y, pz, r.range(0, 6.28), r.range(-0.35, 0.35), r.range(-0.35, 0.35), rad, h, rad), sinkFor(px, pz, y + h));
      }
    }
  }
  if (extras.has('blocks')) {
    // fallen sandstone: squared blocks and column drums, softened by drifted sand
    const blk = [chamferBox(-0.6, 0.6, -0.35, 0.35, -0.45, 0.45, 0.08), chamferBox(-0.9, 0.9, -0.3, 0.3, -0.4, 0.4, 0.08)];
    const drum = cylinder(0.5, -0.35, 0.35, 14);
    for (let n = nArea(1.1), q = 0; q < n; q++) {
      const s = spot(1.5, 22, 1.1); if (!s) continue;
      const y = F.surfaceAt(s.x, s.z) - 0.2;
      const kind = r();
      const M = kind < 0.35 ? mat(s.x, y + 0.15, s.z, r.range(0, 6.28), 0, Math.PI / 2 + r.range(-0.1, 0.1)) : mat(s.x, y + 0.1, s.z, r.range(0, 6.28), r.range(-0.15, 0.15), r.range(-0.15, 0.15));
      A('trim').addGeometry(kind < 0.35 ? drum : blk[r.int(0, 1)], M, sinkFor(s.x, s.z, y + 0.8));
    }
  }

  if (extras.has('fissureGlow')) {
    // molten seams down in the fissure grooves: marching squares on the fissure field's zero set
    const st = 0.5, acc = A('glow');
    const x0 = F.bounds.minX + 1, z0 = F.bounds.minZ + 1;
    const nx = Math.floor((F.bounds.maxX - F.bounds.minX - 2) / st), nz = Math.floor((F.bounds.maxZ - F.bounds.minZ - 2) / st);
    const fv = new Float32Array((nx + 1) * (nz + 1)), dv = new Float32Array((nx + 1) * (nz + 1));
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + i * st, z = z0 + j * st, f = F.fissureAt(x, z);
      fv[j * (nx + 1) + i] = f.f; dv[j * (nx + 1) + i] = f.depth;
    }
    const seg = (ax, az, bx, bz) => {
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (!F.onRock(mx, mz, 0.3) || F.inCutting(mx, mz, 0.2) || F.gridDist(mx, mz) > F.gap - 1) return;
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
      const w = 0.07 + 0.05 * hashF2(mx, mz), px = -dz / l * w, pz = dx / l * w;
      const ya = F.surfaceAt(ax, az) + 0.025, yb = F.surfaceAt(bx, bz) + 0.025;
      const sk = sinkFor(mx, mz, Math.max(ya, yb));
      const v = (x, y, z) => acc.vert(x, y, z, 0, 1, 0, 0, 0, sk);
      v(ax - px, ya, az - pz); v(bx - px, yb, bz - pz); v(bx + px, yb, bz + pz);
      v(ax - px, ya, az - pz); v(bx + px, yb, bz + pz); v(ax + px, ya, az + pz);
      v(ax - px, ya, az - pz); v(bx + px, yb, bz + pz); v(bx - px, yb, bz - pz);
      v(ax - px, ya, az - pz); v(ax + px, ya, az + pz); v(bx + px, yb, bz + pz);
    };
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i;
      const a = fv[k], b = fv[k + 1], c = fv[k + nx + 1], d = fv[k + nx + 2];
      if (Math.min(dv[k], dv[k + 1], dv[k + nx + 1], dv[k + nx + 2]) < 0.2) continue;
      const pts = [];
      const X = x0 + i * st, Z = z0 + j * st;
      if ((a < 0) !== (b < 0)) pts.push([X + st * a / (a - b), Z]);
      if ((b < 0) !== (d < 0)) pts.push([X + st, Z + st * b / (b - d)]);
      if ((c < 0) !== (d < 0)) pts.push([X + st * c / (c - d), Z + st]);
      if ((a < 0) !== (c < 0)) pts.push([X, Z + st * a / (a - c)]);
      if (pts.length >= 2) seg(pts[0][0], pts[0][1], pts[1][0], pts[1][1]);
      if (pts.length === 4) seg(pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
    }
  }

  // ---- rim: a ring of rough cave wall at the edge of the light ----
  buildRim(F, P, style, A, sinkFor, r, shardGeom);
  return accs;
}

function buildRim(F, P, style, A, sinkFor, r, shardGeom) {
  const g = F.gap, W = F.W, H = F.H;
  const Rc = g * 0.75;                                    // corner radius of the ring
  // rounded rectangle at distance g from the grid: straight runs plus quarter arcs
  const segs = [];
  const sx0 = -g + Rc, sx1 = W + g - Rc, sz0 = -g + Rc, sz1 = H + g - Rc;
  segs.push({ len: sx1 - sx0, at: t => [sx0 + t, -g], n: [0, -1] });
  segs.push({ len: Math.PI / 2 * Rc, arc: [sx1, sz0, -Math.PI / 2] });
  segs.push({ len: sz1 - sz0, at: t => [W + g, sz0 + t], n: [1, 0] });
  segs.push({ len: Math.PI / 2 * Rc, arc: [sx1, sz1, 0] });
  segs.push({ len: sx1 - sx0, at: t => [sx1 - t, H + g], n: [0, 1] });
  segs.push({ len: Math.PI / 2 * Rc, arc: [sx0, sz1, Math.PI / 2] });
  segs.push({ len: sz1 - sz0, at: t => [-g, sz1 - t], n: [-1, 0] });
  segs.push({ len: Math.PI / 2 * Rc, arc: [sx0, sz0, Math.PI] });
  const total = segs.reduce((a, s) => a + s.len, 0);
  const pathAt = (s) => {
    s = ((s % total) + total) % total;
    for (const sg of segs) {
      if (s <= sg.len || sg === segs[segs.length - 1]) {
        if (sg.arc) { const [cx, cz, a0] = sg.arc, a = a0 + s / Rc; return { x: cx + Math.cos(a) * Rc, z: cz + Math.sin(a) * Rc, nx: Math.cos(a), nz: Math.sin(a) }; }
        const [x, z] = sg.at(s); return { x, z, nx: sg.n[0], nz: sg.n[1] };
      }
      s -= sg.len;
    }
    return null;
  };
  // the camera-side half of the ring is cut away in the shader, so height never blocks the view
  const Hmax = g * (style === 'tomb' ? 0.6 : 0.8) + 2;
  const hr = stream(P.seed, 99, 1, 2);
  const fH = harmonics(hr, 5, 3), fH2 = harmonics(hr, 4, 9);
  const nu = Math.max(120, Math.round(total / 0.7));
  // cross-section from the inner foot over the crest to the outer foot: [offset along normal, height share]
  const mesa = style === 'tomb';
  // One-sided: the ring is a sheet facing the dungeon, from its inner foot to just past the crest.
  // Seen from outside (a camera zoomed out beyond the ring) every face is a back face and is culled,
  // so the ring never stands between the camera and the dungeon.
  const prof = mesa
    ? [[-4.5, -0.06], [-3.6, 0.08], [-3.0, 0.45], [-2.6, 0.5], [-1.9, 0.56], [-1.4, 0.94], [-0.6, 1.0], [0.8, 1.0], [1.6, 0.96]]
    : [[-4.2, -0.06], [-3.4, 0.1], [-2.7, 0.32], [-2.0, 0.55], [-1.3, 0.76], [-0.6, 0.92], [0.2, 1.0], [1.0, 0.97], [1.7, 0.9]];
  const nv = prof.length - 1;
  const seed = P.seed + 500;
  const cols = [];
  for (let i = 0; i < nu; i++) {
    const s = (i / nu) * total, p = pathAt(s), t = s / total;
    const hh = Hmax * (0.62 + 0.26 * fH(t * 2 - 1) + 0.12 * fH2(t * 2 - 1));
    cols.push({ p, hh, g0: F.surfaceAt(p.x, p.z) });
  }
  const P3 = (i, j) => {
    const c = cols[i], [q, f] = prof[j];
    let x = c.p.x + c.p.nx * q, z = c.p.z + c.p.nz * q;
    const foot = j === 0;
    let y = foot ? F.surfaceAt(x, z) - 0.6 : c.g0 + f * c.hh;
    // rough rock: large lumps, then smaller; stronger up the face, tilted strata for the mesa
    const k = smooth(0, 0.5, f);
    const n1 = fbm3(x * 0.16, y * 0.16, z * 0.16, seed, 3), n2 = fbm3(x * 0.55, y * 0.55, z * 0.55, seed + 9, 2);
    // wall-scale vertical forms: buttresses and deep fissures running up the face
    const sAlong = (i / nu) * total;
    const rib = 1 - Math.abs(fbm3(sAlong * 0.16, y * 0.035, 0.5, seed + 3, 2) * 2);
    const push = (n1 * 2.2 + n2 * 0.6) * (foot ? 0.2 : 0.35 + k) - (foot ? 0 : (rib - 0.5) * 2.4 * k);
    x += c.p.nx * push; z += c.p.nz * push;
    if (mesa) y += (Math.round(f * 6) / 6 - f) * 0.15 * c.hh;   // terraced beds
    else if (!foot) y += n2 * 0.5 * k;
    const sOff = (i / nu) * total;
    return [x, y, z, sOff * GROUND_UV, (y + q * 0.6) * GROUND_UV];
  };
  const wallG = gridMesh(nu, nv, P3, { wrapU: true, flip: false, fixU: total * GROUND_UV });
  const acc = A('rim');
  acc.addGeometry(wallG, new THREE.Matrix4(), (x, y, z) => sinkFor(x, z, Math.max(y, F.surfaceAt(x, z)) + 0.5) + 0.0 * y);
  wallG.dispose();

  // standing pieces along the inner foot of the ring, by style
  const kind = P.rim;
  const nSp = Math.round(total / (kind === 'cliff' || kind === 'mesa' ? 9 : 4));
  // standing pieces are half shells open toward the ring (local -z), turned to face the dungeon,
  // so they too disappear from outside
  const coneProto = [0, 1, 2].map(k => halfShell(P.seed + 71 * k, 0.22, 10, 8, t => (t >= 0.999 ? 0 : Math.pow(1 - t, 0.75) * (1 - 0.12 * Math.sin(t * 8)) + 0.02)));
  const hexProto = halfShell(P.seed + 5, 0.0, 6, 1, () => 1, true);
  const shardProto = [0, 1, 2].map(k => halfShell(P.seed + 13 * k, 0.1, 5, 4, t => Math.pow(1 - t, 0.9) + (t >= 0.999 ? 0 : 0.02)));
  for (let k = 0; k < nSp; k++) {
    const s = (k + r.range(-0.3, 0.3)) / nSp * total, p = pathAt(s);
    const inward = r.range(3.2, kind === 'cliff' || kind === 'mesa' ? 5 : 8);
    const x = p.x - p.nx * inward, z = p.z - p.nz * inward;
    const face = Math.atan2(-p.nx, -p.nz);   // yaw that turns local +z toward the dungeon
    if (F.gridDist(x, z) < g * 0.55) continue;
    const y = F.surfaceAt(x, z) - 0.4;
    // the three-quarter camera looks over anything shorter than about 0.7 x its distance from the grid
    const hMax = Math.max(2, 0.9 * F.gridDist(x, z));
    if (kind === 'columns') {
      for (let c = r.int(3, 6); c > 0; c--) {
        const cx = x + r.range(-1.6, 1.6), cz = z + r.range(-1.6, 1.6), rad = r.range(0.5, 0.95), h = Math.min(hMax, r.range(0.3, 0.9) * Hmax);
        acc.addGeometry(hexProto, mat(cx, y, cz, face + r.range(-0.3, 0.3), r.range(-0.06, 0.06), r.range(-0.06, 0.06), rad, h, rad), sinkFor(cx, cz, y + h), [rad * GROUND_UV, h * GROUND_UV]);
      }
    } else if (kind === 'shards') {
      for (let c = r.int(1, 3); c > 0; c--) {
        const cx = x + r.range(-1.4, 1.4), cz = z + r.range(-1.4, 1.4), rad = r.range(0.8, 1.6), h = Math.min(hMax, rad * r.range(4, 8));
        acc.addGeometry(shardProto[(c + k) % 3], mat(cx, y, cz, face + r.range(-0.3, 0.3), r.range(-0.2, 0.05), r.range(-0.2, 0.2), rad, h, rad), sinkFor(cx, cz, y + h), [rad * GROUND_UV, h * GROUND_UV]);
      }
    } else {
      const rad = r.range(1.0, 2.2) * (kind === 'spires' ? 0.8 : 1.2), h = Math.min(hMax, (kind === 'spires' ? r.range(0.45, 1.0) : r.range(0.25, 0.55)) * Hmax);
      acc.addGeometry(coneProto[k % 3], mat(x, y, z, face + r.range(-0.4, 0.4), r.range(-0.06, 0.03), r.range(-0.06, 0.06), rad, h, rad), sinkFor(x, z, y + h), [rad * GROUND_UV, h * GROUND_UV]);
    }
  }
  hexProto.dispose();
}

/**
 * Half of a lumpy body of revolution (unit radius, height 1): the side facing local +z, from yaw
 * -105 to +105 degrees, open behind. radius(t) for t 0..1 bottom to top. UVs at 1 unit = 4 inches
 * around and up, to be scaled by the piece's radius.
 */
function halfShell(seed, amp, nTheta, nT, radius, flatTop = false) {
  const span = Math.PI * (210 / 180);
  const P = (i, j) => {
    const th = -span / 2 + (i / nTheta) * span, t = j / nT;
    const dx = Math.sin(th), dz = Math.cos(th);
    const n = amp ? fbm3(dx * 1.4 + seed * 0.37, t * 1.3, dz * 1.4 - seed * 0.21, seed, 3) : 0;
    const k = radius(t) * (1 + amp * n);
    return [dx * k, t, dz * k, th, t];
  };
  const g = gridMesh(nTheta, nT, P, { flip: false });
  if (!flatTop) return g;
  // a flat cap for broken columns: a fan over the top ring
  const pos = [...g.attributes.position.array], nor = [...g.attributes.normal.array], uv = [...g.attributes.uv.array];
  for (let i = 0; i < nTheta; i++) {
    const a = -span / 2 + (i / nTheta) * span, b = -span / 2 + ((i + 1) / nTheta) * span;
    for (const [x, z] of [[0, -0.2], [Math.sin(a), Math.cos(a)], [Math.sin(b), Math.cos(b)]]) { pos.push(x, 1, z); nor.push(0, 1, 0); uv.push(x * 0.5, z * 0.5); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.dispose();
  return out;
}

export { TILE };
