// Seamless cave rock (GRAPHICS-PLAN 3C): the walls of cavern, lava and ice dungeons as one field
// meshed in chunks, painted triplanar with the style's `trim` rock, instead of one rock piece per
// tile edge and per post. The tile joinery (pieces.js, the build list) is unchanged: wall and post
// parts still exist, the builder simply draws this mass in their place.
//
// Flag: ROCKMASS.enabled (default on). Dev override: `?rockmass=0` on the page URL. Quality: high
// 0.15 in voxels, medium 0.22, low falls back to the rock pieces.
import * as THREE from 'three';
import { TILE, DX, DY, KIND } from '../../shared/constants.js';
import { CUT_KEEP } from '../../pieces.js';
import { makeRockField } from './field.js';
import { meshChunk } from './mesh.js';
import { ROW_IN } from '../setting/index.js';
import { getGroundMaterial } from '../setting/material.js';

export const ROCKMASS = { enabled: true, styles: new Set(['cavern', 'lava', 'ice']), voxel: { high: 0.15, medium: 0.22 } };

const urlOff = () => { try { return /[?&]rockmass=0\b/.test(globalThis.location?.search || ''); } catch { return false; } };

/** Voxel size for this build, or 0 when the rock pieces should be used. */
export function rockMassVoxel(style, quality) {
  if (!ROCKMASS.enabled || urlOff() || !ROCKMASS.styles.has(style)) return 0;
  return ROCKMASS.voxel[quality] || 0;
}

/** Same result as setting/index.js sectionTops (highest crossing of the plane z = zs at each x), without per-vertex allocation. */
function fastTops(geoms, xs, zs) {
  const top = xs.map(() => -Infinity);
  for (const slot in geoms) {
    const g = geoms[slot];
    if (!g || slot === 'glow') continue;
    const P = g.attributes.position.array, I = g.index ? g.index.array : null;
    const n = I ? I.length : P.length / 3;
    for (let t = 0; t < n; t += 3) {
      let c = 0, ax = 0, ay = 0, bx = 0, by = 0;
      for (let e = 0; e < 3; e++) {
        const u = I ? I[t + e] : t + e, v = I ? I[t + (e + 1) % 3] : t + (e + 1) % 3;
        const du = P[u * 3 + 2] - zs, dv = P[v * 3 + 2] - zs;
        if ((du <= 0 && dv > 0) || (du > 0 && dv <= 0)) {
          const f = du / (du - dv), x = P[u * 3] + (P[v * 3] - P[u * 3]) * f, y = P[u * 3 + 1] + (P[v * 3 + 1] - P[u * 3 + 1]) * f;
          if (c === 0) { ax = x; ay = y; } else { bx = x; by = y; }
          c++;
        }
      }
      if (c < 2) continue;
      const lo = Math.min(ax, bx), hi = Math.max(ax, bx);
      for (let q = 0; q < xs.length; q++) {
        const x = xs[q];
        if (x < lo - 1e-6 || x > hi + 1e-6) continue;
        const y = hi - lo < 1e-6 ? Math.max(ay, by) : ay + (by - ay) * (x - ax) / (bx - ax);
        if (y > top[q]) top[q] = y;
      }
    }
  }
  return top;
}

const edgeTheta = dir => Math.atan2(-DX[dir], -DY[dir]);
const ROW_XS = [-0.875, -0.625, -0.375, -0.125, 0.125, 0.375, 0.625, 0.875];

/**
 * Wall tops on the carved setting's boundary row, measured from the rock piece geometry exactly as
 * the setting measures them: its ground sits 0.14 below these, so the mass must stand at least here.
 */
function crestSamples(d, parts, wallGeoms, wallKey) {
  const out = [], tops = new Map(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  for (const p of parts) {
    if (p.kind !== 'wall') continue;
    const nx = p.tx + DX[p.dir], ny = p.ty + DY[p.dir];
    const outside = nx < 0 || ny < 0 || nx >= d.w || ny >= d.h || d.kind[ny * d.w + nx] === KIND.VOID;
    if (!outside) continue;
    const key = wallKey(p);
    if (!tops.has(key)) {
      const g = wallGeoms.get(key);
      const t = g ? fastTops(g, ROW_XS, ROW_IN) : ROW_XS.map(() => p.height);
      tops.set(key, t.map(y => (Number.isFinite(y) ? y : p.height)));
    }
    const t = tops.get(key);
    m.makeRotationY(edgeTheta(p.dir)).setPosition(p.tx * TILE + 1 + DX[p.dir], p.y, p.ty * TILE + 1 + DY[p.dir]);
    for (let q = 0; q < ROW_XS.length; q++) {
      v.set(ROW_XS[q], 0, ROW_IN).applyMatrix4(m);
      out.push({ x: v.x, z: v.z, top: p.y + t[q] });
    }
  }
  return out;
}

// Cutaway: the mass above the cut line is squashed toward it (a clean, nearly flat cut at 1, about
// half height at 0.5), the way the carved setting's ground lowers; nothing slides sideways.
function sinkOf(F, q, y) {
  const target = F.base[q] + CUT_KEEP;
  return y > target ? (y - target) * 0.9 : 0;
}

/**
 * @returns {{ geoms: THREE.BufferGeometry[], tris: number, ms: number, voxel: number, chunks: number }}
 */
export function buildRockMass({ d, parts, wallGeoms, wallKey, voxel }) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const F = makeRockField(d, d.style, { h: voxel, crestSamples: crestSamples(d, parts, wallGeoms, wallKey) });
  const tField = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  const CH = Math.max(16, Math.round(9 / voxel));   // about 9 inch chunks
  const geoms = [];
  let tris = 0;
  for (let k0 = 0; k0 < F.nz - 1; k0 += CH) for (let i0 = 0; i0 < F.nx - 1; i0 += CH) {
    const r = meshChunk(F, i0, Math.min(F.nx - 1, i0 + CH), k0, Math.min(F.nz - 1, k0 + CH), sinkOf);
    if (!r) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(r.nor, 3));
    // triplanar paint ignores uv, but the shared shader chunks expect one
    const uv = new Float32Array(r.pos.length / 3 * 2);
    for (let n = 0; n < uv.length / 2; n++) { uv[n * 2] = r.pos[n * 3] * 0.5; uv[n * 2 + 1] = r.pos[n * 3 + 1] * 0.5; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aSink', new THREE.BufferAttribute(r.sink, 1));
    g.setIndex(new THREE.BufferAttribute(r.idx, 1));
    g.computeBoundingSphere();
    geoms.push(g);
    tris += r.idx.length / 3;
  }
  let snow = null;
  if (d.style === 'ice') {
    snow = snowCaps(geoms);
    const g = icicles(F, geoms);
    if (g) { geoms.push(g); tris += g.index.count / 3; }
    if (snow) tris += snow.index.count / 3;
  }
  const ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  return { geoms, snow, tris, ms, fieldMs: tField, voxel, chunks: geoms.length };
}

// Hanging icicle fringes under the ice overhangs: a thin cone at a hashed subset of the downward
// facing vertices high on the walls, merged into one geometry (same triplanar rock paint).
function icicles(F, geoms) {
  const pos = [], nor = [], sink = [], idx = [];
  const seen = new Set();
  const SEG = 5;
  for (const g of geoms) {
    const P = g.attributes.position.array, Nn = g.attributes.normal.array;
    for (let v = 0; v < P.length / 3; v++) {
      const ny = Nn[v * 3 + 1];
      if (ny > -0.45) continue;
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      const qi = Math.round((x - F.x0) / F.h), qk = Math.round((z - F.z0) / F.h);
      const q = Math.min(F.nz - 1, Math.max(0, qk)) * F.nx + Math.min(F.nx - 1, Math.max(0, qi));
      if (y < F.base[q] + 0.7) continue;
      const key = `${Math.round(x / 0.3)},${Math.round(z / 0.3)}`;
      if (seen.has(key)) continue;
      const hsh = ((Math.imul(Math.round(x * 97), 73856093) ^ Math.imul(Math.round(z * 97), 19349663) ^ Math.imul(Math.round(y * 97), 83492791)) >>> 0) / 4294967296;
      if (hsh > 0.55) continue;
      seen.add(key);
      const len = 0.18 + 0.4 * ((hsh * 7.31) % 1), r = 0.03 + 0.03 * ((hsh * 3.7) % 1);
      const s0 = (y > F.base[q] + 0.4) ? Math.max(0, y - (F.base[q] + 0.4)) * 0.9 : 0;
      const b = pos.length / 3;
      for (let k = 0; k < SEG; k++) {
        const a = k / SEG * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
        pos.push(x + c * r, y + 0.04, z + sn * r); nor.push(c, 0.25, sn); sink.push(s0);
      }
      pos.push(x, y - len, z); nor.push(0, -1, 0); sink.push(Math.max(0, s0 - len * 0.9));
      for (let k = 0; k < SEG; k++) idx.push(b + k, b + (k + 1) % SEG, b + SEG);
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const uv = new Float32Array(pos.length / 3 * 2);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aSink', new THREE.Float32BufferAttribute(sink, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** Meshes for a built rock mass: triplanar `trim` rock (sinking with the cutaway), snow caps on ice. */
export function addRockMassMeshes(group, rm, mats) {
  const mat = mats.get('trim', 'sink'), dm = mats.depth(false);
  for (const g of rm.geoms) {
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'rockmass';
    mesh.customDepthMaterial = dm.depth; mesh.customDistanceMaterial = dm.distance;
    group.add(mesh);
  }
  if (rm.snow) {
    let sm = null;
    try { sm = mats.wrap(getGroundMaterial('ice').material, 'sink'); } catch (e) { sm = mat; }
    const mesh = new THREE.Mesh(rm.snow, sm);
    mesh.name = 'rockmass:snow';
    mesh.customDepthMaterial = dm.depth; mesh.customDistanceMaterial = dm.distance;
    mesh.userData.noCast = true;
    group.add(mesh);
  }
}

// Snow caught on every ledge of the ice: the upward-facing triangles of the mass, lifted a little
// along their normals and drawn with the carved setting's snow ground, so crests and shelves carry
// the same snow as the ground they meet.
function snowCaps(geoms) {
  const pos = [], nor = [], sink = [];
  for (const g of geoms) {
    const P = g.attributes.position.array, N = g.attributes.normal.array, K = g.attributes.aSink.array, I = g.index.array;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      const ny = Math.min(N[a * 3 + 1], N[b * 3 + 1], N[c * 3 + 1]);
      if (ny < 0.62) continue;
      for (const v of [a, b, c]) {
        // thicker on flat ledges, feathering to nothing toward the steeper edge of a patch
        const lift = 0.012 + 0.03 * Math.max(0, N[v * 3 + 1] - 0.62) / 0.38;
        pos.push(P[v * 3] + N[v * 3] * lift, P[v * 3 + 1] + N[v * 3 + 1] * lift, P[v * 3 + 2] + N[v * 3 + 2] * lift);
        nor.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
        sink.push(K[v] + lift * 0.9);
      }
    }
  }
  if (!pos.length) return null;
  const n = pos.length / 3;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const uv = new Float32Array(n * 2);
  for (let k = 0; k < n; k++) { uv[k * 2] = pos[k * 3] * 0.25; uv[k * 2 + 1] = pos[k * 3 + 2] * 0.25; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aSink', new THREE.Float32BufferAttribute(sink, 1));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  g.setAttribute('aMix', new THREE.Float32BufferAttribute(new Float32Array(n).fill(0.15), 1));
  const idx = new Uint32Array(n); for (let k = 0; k < n; k++) idx[k] = k;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}
