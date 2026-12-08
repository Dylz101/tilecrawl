// Prop placement for the builder. Static props are merged per material slot (one draw call each);
// flames stay instanced so each flame flickers on its own phase (the flame shader seeds from the
// instance position). Wall props get a per-vertex aSink so they go down with the walls in cutaway.
import * as THREE from 'three';
import { PROPS } from '../props/catalog.js';
import { WALL_H } from '../shared/constants.js';
import { CUT_KEEP } from '../pieces.js';

const MINIS = new Set(['mini_hero', 'mini_monster']);
const SELF_LIT = new Set(['flame', 'glow', 'crystal']);

function propMatrix(p) {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot || 0), new THREE.Vector3(1, 1, 1));
  return m;
}

/**
 * @returns {{ meshes: THREE.Object3D[], minis: THREE.Object3D[], lights: object[], wallLights: boolean[], tris: number }}
 */
export function buildProps({ dungeon, propLib, propMaterials, mats, glowColor }) {
  const out = { meshes: [], minis: [], lights: [], wallLights: [], tris: 0, missing: new Set() };
  const props = dungeon.props || [];
  // lights do not depend on meshes, so they exist even without a prop library
  for (const p of props) {
    const c = PROPS[p.type];
    if (!c?.light) continue;
    const L = c.light;
    const wall = c.mount === 'wall';
    const f = wall ? c.d * 0.7 + 0.12 : 0;
    out.lights.push({
      x: p.x + Math.sin(p.rot || 0) * f, y: p.y + L.y, z: p.z + Math.cos(p.rot || 0) * f,
      color: L.color === 'style' ? glowColor : L.color, intensity: L.intensity, distance: L.distance, flicker: L.flicker,
      kind: c.slots.includes('flame') ? 'flame' : 'glow',
    });
    out.wallLights.push(wall);
  }
  if (!propLib || !propMaterials) return out;

  const merged = new Map();     // key `${group}|${slot}` -> { geoms: [], slot, wall, mini }
  const flames = new Map();     // key `${type}#${variant}` -> { geometry, matrices, wall }
  for (const p of props) {
    const c = PROPS[p.type];
    if (!c || MINIS.has(p.type)) continue;   // miniatures are not drawn (owner decision, SPEC 7.1)
    let parts;
    try { parts = propLib.getPropParts(p.type, p.variant || 0); } catch (e) { parts = []; }
    if (!parts || !parts.length) { out.missing.add(p.type); continue; }
    const wall = c.mount === 'wall';
    const mini = false;
    const M = propMatrix(p);
    for (const part of parts) {
      if (!part?.geometry) continue;
      if (part.slot === 'flame') {
        const nv = (propLib.PROP_VARIANTS?.[p.type]) || 1;
        const key = `${p.type}#${((p.variant | 0) % nv + nv) % nv}`;
        if (!flames.has(key)) flames.set(key, { geometry: part.geometry, matrices: [], sinks: [] });
        const F = flames.get(key);
        F.matrices.push(M); F.sinks.push(wall ? WALL_H - CUT_KEEP : 0);
        continue;
      }
      const key = `${mini ? 'mini' : wall ? 'wall' : 'floor'}|${part.slot}`;
      if (!merged.has(key)) merged.set(key, { geoms: [], slot: part.slot, wall, mini });
      const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
      g.applyMatrix4(M);
      merged.get(key).geoms.push(g);
    }
  }
  for (const [key, E] of merged) {
    const geom = mergeAll(E.geoms);
    if (!geom) continue;
    if (E.wall) {
      const n = geom.attributes.position.count;
      geom.setAttribute('aSink', new THREE.BufferAttribute(new Float32Array(n).fill(WALL_H - CUT_KEEP), 1));
    }
    let mat = propMaterials[E.slot] || propMaterials.stone;
    if (!mat) continue;
    if (E.wall) mat = mats.wrap(mat, 'sink');
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = 'props:' + key;
    if (SELF_LIT.has(E.slot)) mesh.userData.noShadow = true;
    if (E.wall) { const d = mats.depth(false); mesh.customDepthMaterial = d.depth; mesh.customDistanceMaterial = d.distance; }
    out.tris += geom.attributes.position.count / 3;
    (E.mini ? out.minis : out.meshes).push(mesh);
  }
  for (const [key, F] of flames) {
    const g = new THREE.BufferGeometry();
    for (const name in F.geometry.attributes) g.setAttribute(name, F.geometry.attributes[name]);
    if (F.geometry.index) g.setIndex(F.geometry.index);
    g.setAttribute('aSink', new THREE.InstancedBufferAttribute(new Float32Array(F.sinks), 1));
    const anyWall = F.sinks.some(s => s > 0);
    const mat = anyWall ? mats.wrap(propMaterials.flame, 'sink') : propMaterials.flame;
    const mesh = new THREE.InstancedMesh(g, mat, F.matrices.length);
    F.matrices.forEach((m, k) => mesh.setMatrixAt(k, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.userData.noShadow = true;
    mesh.userData.sharedGeometry = true;
    mesh.name = 'flame:' + key;
    out.tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * F.matrices.length;
    out.meshes.push(mesh);
  }
  return out;
}

function mergeAll(geoms) {
  if (!geoms.length) return null;
  const names = Object.keys(geoms[0].attributes).filter(n => geoms.every(g => g.attributes[n]));
  let total = 0;
  for (const g of geoms) total += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const n of names) {
    const size = geoms[0].attributes[n].itemSize;
    const arr = new Float32Array(total * size);
    let o = 0;
    for (const g of geoms) {
      const a = g.attributes[n];
      if (a.isInterleavedBufferAttribute || a.normalized || !(a.array instanceof Float32Array)) {
        for (let i = 0; i < a.count; i++) for (let c = 0; c < size; c++) arr[o + i * size + c] = c === 0 ? a.getX(i) : c === 1 ? a.getY(i) : c === 2 ? a.getZ(i) : a.getW(i);
      } else arr.set(a.array.subarray(0, a.count * size), o);
      o += a.count * size;
    }
    out.setAttribute(n, new THREE.BufferAttribute(arr, size));
  }
  for (const g of geoms) g.dispose();
  out.computeBoundingSphere();
  return out;
}
