// Setting 'carved' (SPEC 7.4): the dungeon cut into solid rock. Built into the dungeon group so the
// rock goes down with the walls in the lowered-wall views. The stage owns background, fog, light
// falloff and the table (stage.setSetting); this module owns the rock: the ground between and
// around the rooms, the entrance cutting, rubble and per-style dressing, and the rim walls.
import * as THREE from 'three';
import { TILE, DX, DY, KIND } from '../../shared/constants.js';
import { makeField } from './field.js';
import { buildGroundGeometry } from './ground.js';
import { buildDecor } from './decor.js';
import { getGroundMaterial, getCliffMaterial, makeRimMaterial, makeCutShadeMaterial } from './material.js';
import { SETTING_STYLES, rimGap } from './styles.js';

export { SETTING_STYLES };
export const ROW_IN = 0.125;   // the rock boundary row: this far inside each wall bordering it

const edgeTheta = dir => Math.atan2(-DX[dir], -DY[dir]);

/**
 * Top of a wall piece's cross-section on the plane z = zs (its local frame: x along the edge, z into
 * its tile), at the given x positions: the highest point where the surface crosses that plane.
 * @param {Record<string, THREE.BufferGeometry>} geoms
 */
export function sectionTops(geoms, xs, zs = ROW_IN) {
  const top = xs.map(() => -Infinity);
  for (const slot in geoms) {
    if (slot === 'glow') continue;
    const g = geoms[slot];
    if (!g) continue;
    const p = g.attributes.position, idx = g.index;
    const n = idx ? idx.count : p.count;
    const V = k => { const i = idx ? idx.getX(k) : k; return [p.getX(i), p.getY(i), p.getZ(i)]; };
    for (let t = 0; t < n; t += 3) {
      const a = V(t), b = V(t + 1), c = V(t + 2);
      const pts = [];
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const du = u[2] - zs, dv = v[2] - zs;
        if ((du <= 0 && dv > 0) || (du > 0 && dv <= 0)) { const f = du / (du - dv); pts.push([u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f]); }
      }
      if (pts.length < 2) continue;
      const [p0, p1] = pts;
      const lo = Math.min(p0[0], p1[0]), hi = Math.max(p0[0], p1[0]);
      for (let q = 0; q < xs.length; q++) {
        const x = xs[q];
        if (x < lo - 1e-6 || x > hi + 1e-6) continue;
        const y = hi - lo < 1e-6 ? Math.max(p0[1], p1[1]) : p0[1] + (p1[1] - p0[1]) * (x - p0[0]) / (p1[0] - p0[0]);
        if (y > top[q]) top[q] = y;
      }
    }
  }
  return top;
}

const ROW_XS = [-0.875, -0.625, -0.375, -0.125, 0.125, 0.375, 0.625, 0.875];

/**
 * @param {{ d, parts, wallGeoms: Map<string, object>, wallKey: (part)=>string, mats, style }} o
 * @returns {{ group: THREE.Group, tris: number, draws: number, ms: number, field, dispose() }}
 */
export function buildSetting({ d, parts, wallGeoms, wallKey, mats, materialSet, style }) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const P = SETTING_STYLES[style] || SETTING_STYLES.dungeon;
  const group = new THREE.Group();
  group.name = 'setting';
  const owned = [];

  // ---- wall-top samples on the rock boundary row of every wall that faces void ----
  const samples = [];
  const tops = new Map();
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  for (const p of parts) {
    if (p.kind !== 'wall') continue;
    const nx = p.tx + DX[p.dir], ny = p.ty + DY[p.dir];
    const outside = nx < 0 || ny < 0 || nx >= d.w || ny >= d.h || d.kind[ny * d.w + nx] === KIND.VOID;
    if (!outside) continue;
    const key = wallKey(p);
    if (!tops.has(key)) {
      const g = wallGeoms.get(key);
      const t = g ? sectionTops(g, ROW_XS) : ROW_XS.map(() => p.height);
      tops.set(key, t.map(y => (Number.isFinite(y) ? y : p.height)));
    }
    const t = tops.get(key);
    const ex = p.tx * TILE + 1 + DX[p.dir], ez = p.ty * TILE + 1 + DY[p.dir];
    m.makeRotationY(edgeTheta(p.dir)).setPosition(ex, p.y, ez);
    for (let q = 0; q < ROW_XS.length; q++) {
      v.set(ROW_XS[q], 0, ROW_IN).applyMatrix4(m);
      samples.push({ x: v.x, z: v.z, c: p.y + t[q] - P.off, tile: p.tile });
    }
  }

  // ---- field, ground, decor ----
  const F = makeField(d, samples, P, rimGap(d));
  const ground = getGroundMaterial(style);
  const gmat = makeCutShadeMaterial(mats.wrap(ground.material, 'sink'));
  owned.push(gmat);
  const depth = mats.depth(false);
  let tris = 0, draws = 0;
  const addMesh = (geom, mat, name, opts = {}) => {
    if (!geom) return;
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = 'setting:' + name;
    mesh.customDepthMaterial = depth.depth; mesh.customDistanceMaterial = depth.distance;
    if (opts.noCast) mesh.userData.noCast = true;
    if (opts.noShadow) mesh.userData.noShadow = true;
    group.add(mesh);
    tris += geom.attributes.position.count / 3; draws++;
  };
  const G = buildGroundGeometry(F);
  addMesh(G.inner, gmat, 'ground-inner');
  addMesh(G.outer, gmat, 'ground-outer', { noCast: true });
  const decor = buildDecor(F, P, style);
  // ring radius on the camera side: the nearer of the two half extents of the ring, from the grid centre
  const rimCentre = { value: new THREE.Vector4(F.W / 2, F.H / 2, Math.min(F.W, F.H) / 2 + F.gap, 0) };
  const cliff = getCliffMaterial(style);
  const rimMat = makeRimMaterial(makeCutShadeMaterial(mats.wrap(cliff.material, 'sink')), rimCentre);
  owned.push(rimMat);
  for (const slot of Object.keys(decor)) {
    const geom = decor[slot].build();
    if (!geom) continue;
    if (slot === 'ground') addMesh(geom, gmat, 'rubble');
    else if (slot === 'rim') addMesh(geom, rimMat, 'rim', { noCast: true, noShadow: true });
    else if (slot === 'glow') {
      const gm = materialSet?.slots?.glow?.material;
      addMesh(geom, gm ? mats.wrap(gm, 'sink') : gmat, 'glow', { noShadow: true });
    } else addMesh(geom, mats.get(slot, 'sink'), slot);
  }
  const ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  return {
    group, tris: Math.round(tris), draws, ms, groundMs: ground.ms, field: F,
    bounds: F.bounds,
    dispose() {
      group.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
      for (const x of owned) x.dispose();
      group.clear();
    },
  };
}
