// buildDungeonGroup: parts + props -> instanced three.js meshes (SPEC section 5, Build).
// One InstancedMesh per distinct piece geometry and material slot; variety comes from atlas
// variants, quarter turns and an instanceColor tint chosen per piece in src/pieces.js.
import * as THREE from 'three';
import { TILE, ELEV, WALL_H, DX, DY, EDGE, KIND } from '../shared/constants.js';
import { LIQ } from '../shared/dungeon.js';
import { CUT_KEEP } from '../pieces.js';
import { getProfile } from './profiles/index.js';
import { createBuildMaterials } from './materials.js';
import { createLiquidMaterials, liquidLights, makeShoreMask } from './liquids.js';
import { buildProps } from './props.js';
import { triCount } from './geom.js';
import { bakeLightmap } from './lightmap.js';
import { setLightmap } from '../scene/lightmap.js';
import { buildSetting } from './setting/index.js';
import { getQuality } from '../scene/quality.js';
import { buildRockMass, rockMassVoxel, addRockMassMeshes } from './rockmass/index.js';

const DOOR_TYPE = { [EDGE.DOOR]: 'door', [EDGE.SECRET]: 'secret', [EDGE.ARCH]: 'arch', [EDGE.GATE]: 'gate' };
const DETAIL = [
  { floorSeg: 24, wallU: 14, wallV: 14 },
  { floorSeg: 22, wallU: 12, wallV: 12 },
  { floorSeg: 18, wallU: 10, wallV: 10 },
  { floorSeg: 14, wallU: 8, wallV: 9 },
];
// Stonework detail per quality level (masonry profiles read ctx.stonework; see notes/masonry.md).
// segMul scales wall face density; quoins/split build posts from stones; offsets set stones proud or
// back in the wall face; floors adds worn, lifted, sunken and broken flags.
const STONEWORK = {
  high: { level: 'high', segMul: 1.35, quoins: true, split: true, offsets: true, caps: true, floors: true },
  medium: { level: 'medium', segMul: 1.1, quoins: true, split: false, offsets: true, caps: true, floors: true },
  low: { level: 'low', segMul: 1, quoins: false, split: false, offsets: false, caps: false, floors: false },
};
const STYLE_GLOW_FALLBACK = { dungeon: 0xffae4a, cavern: 0x8cf0a8, sewer: 0xb4f060, lava: 0xff5a14, ice: 0x86dcff, tomb: 0x58e8d4 };

const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0);
function mat4(x, y, z, theta = 0) {
  return new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromAxisAngle(_up, theta), _s);
}
/** Rotation that turns local +z into the inward direction of edge dir (and local -z into dir). */
const edgeTheta = dir => Math.atan2(-DX[dir], -DY[dir]);
function edgeMid(tx, ty, dir) {
  const cx = tx * TILE + 1, cz = ty * TILE + 1;
  return { x: cx + DX[dir] * 1, z: cz + DY[dir] * 1 };
}

/**
 * @param {{ dungeon, parts, materialSet, propLib?, propMaterials?, tick?: (t:number)=>void, glow?: object, setting?: 'carved'|'table' }} opts
 *   setting: 'carved' adds the rock the dungeon is cut into (src/build/setting/); 'table' (the default
 *   here, for callers that predate settings) builds the bare terrain as before.
 * @returns {{ group, bounds, lights, labels, setCutaway, setRevealSecrets, setMinis, setSetting, currentLights, update, stats, dispose }}
 */
export function buildDungeonGroup({ dungeon: d, parts, materialSet, propLib = null, propMaterials = null, tick = null, glow = null, setting = 'table' }) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const style = d.style;
  const profile = getProfile(style);
  const mats = createBuildMaterials(materialSet, style);
  const time = { value: 0 };
  const shore = makeShoreMask(d);
  const liquidMats = createLiquidMaterials(time, shore);
  const glowColor = (glow && glow[style]) ?? STYLE_GLOW_FALLBACK[style] ?? 0xffae4a;
  const stonework = STONEWORK[getQuality()] || STONEWORK.high;
  const det0 = DETAIL[Math.max(0, Math.min(3, d.settings?.size ?? 1))];
  const ctx = {
    style, params: profile.params, stonework,
    detail: { ...det0, wallU: Math.round(det0.wallU * stonework.segMul), wallV: Math.round(det0.wallV * stonework.segMul) },
    surface: slot => materialSet?.slots?.[slot]?.surface || null,
  };
  // caves: one seamless rock mass replaces the wall and post pieces (0 = use the pieces)
  const rmVoxel = rockMassVoxel(style, getQuality());
  const group = new THREE.Group();
  group.name = 'dungeon';
  const secretsHidden = new THREE.Group(), secretsShown = new THREE.Group(), minisGroup = new THREE.Group();
  secretsHidden.name = 'secrets-hidden'; secretsShown.name = 'secrets-shown'; minisGroup.name = 'minis';
  secretsShown.visible = false;
  group.add(secretsHidden, secretsShown, minisGroup);
  const owned = [];
  let tris = 0, instances = 0;

  // ---- batching ----
  const batches = new Map();
  const wallGeoms = new Map();   // wall batch key -> its geometries (the carved setting measures wall tops from them)
  /** add(key, make() -> {slot: geom}, opts {mode, parent, noCast, noShadow}, matrix, tint, sink) */
  function add(key, make, opts, m, tint = 0.5, sink = 0) {
    let B = batches.get(key);
    if (!B) { B = { make, opts, items: [] }; batches.set(key, B); }
    B.items.push({ m, tint, sink });
  }
  const color = new THREE.Color();
  function tintColor(t, amount = 1) {
    const b = 1 + (t - 0.5) * 0.24 * amount;
    const w = (((t * 7.31) % 1) - 0.5) * 0.06 * amount;
    return color.setRGB(b * (1 + w), b, b * (1 - w));
  }
  function flush() {
    for (const [key, B] of batches) {
      let geoms;
      try { geoms = B.make(); } catch (e) { console.warn('build: piece failed', key, e); continue; }
      if (key.startsWith('wall|')) wallGeoms.set(key, geoms);
      if (B.opts.measureOnly) continue;   // rock mass caves: wall pieces only measured (setting heights)
      const n = B.items.length;
      const sinkAttr = new THREE.InstancedBufferAttribute(new Float32Array(B.items.map(it => it.sink)), 1);
      for (const slot of Object.keys(geoms)) {
        const g = geoms[slot];
        if (!g) continue;
        const mode = B.opts.mode || 'plain';
        if (mode !== 'plain') g.setAttribute('aSink', sinkAttr);
        let mat;
        if (slot === 'glow') mat = glowMat();
        else mat = mats.get(slot, mode);
        const mesh = new THREE.InstancedMesh(g, mat, n);
        for (let k = 0; k < n; k++) {
          mesh.setMatrixAt(k, B.items[k].m);
          mesh.setColorAt(k, tintColor(B.items[k].tint, slot === 'iron' || slot === 'glow' ? 0.3 : 1));
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.name = `${key}:${slot}`;
        if (mode !== 'plain') { const dm = mats.depth(mode === 'clip'); mesh.customDepthMaterial = dm.depth; mesh.customDistanceMaterial = dm.distance; }
        if (B.opts.noCast) mesh.userData.noCast = true;
        if (B.opts.noShadow || slot === 'glow') mesh.userData.noShadow = true;
        (B.opts.parent || group).add(mesh);
        tris += triCount(g) * n; instances += n;
      }
    }
  }
  let glowM = null;
  function glowMat() {
    if (!glowM) {
      const c = new THREE.Color(glowColor);
      glowM = new THREE.MeshBasicMaterial({ color: c.multiplyScalar(1.6), transparent: true, opacity: 0.9, depthWrite: false });
      owned.push(glowM);
    }
    return glowM;
  }

  // ---- structural parts ----
  const P = profile;
  const wallWet = p => !!P.params.wetWalls && (d.kind[p.tile] === KIND.LIQUID || d.kind[p.tile] === KIND.BRIDGE ||
    (d.props || []).some(q => q.tile === p.tile && q.mount !== 'wall'));
  // profiles that set params.busyWalls hear when a wall prop (torch, carving) hangs on the wall, to keep piers clear of it
  const wallBusy = p => typeof P.params.busyWalls === 'function' && P.params.busyWalls(p.variant, p.height) && (d.props || []).some(q => q.tile === p.tile && q.mount === 'wall' && q.dir === p.dir);
  const wallKey = p => `wall|${p.variant}|${p.height}${wallWet(p) ? '|wet' : ''}${wallBusy(p) ? '|busy' : ''}`;
  const lqSurf = new Map();   // liquid -> matrices
  const chasm = [];
  for (const p of parts) {
    const cx = p.tx * TILE + 1, cz = p.ty * TILE + 1;
    switch (p.kind) {
      case 'floor': {
        const v = p.variant;
        // occasional damaged flags (lifted, sunken, broken corner) for profiles that draw them
        const dmg = stonework.floors && P.floorDamage && P.floorTop.wears ? P.floorDamage(p) : 0;
        add('floor|' + v + (dmg ? '|' + dmg : ''), () => P.floorTop(ctx, { variant: v, damage: dmg }), { noCast: true }, mat4(cx, p.y, cz, p.rot * Math.PI / 2), p.tint);
        add('slab', () => P.slab(ctx), {}, mat4(cx, p.y, cz, p.rot * Math.PI / 2), p.tint);
        break;
      }
      case 'riser':
        for (let k = 0; k < p.count; k++) add('riser', () => P.riser(ctx), {}, mat4(cx, k * ELEV - 0.5, cz, ((p.tile + k) & 3) * Math.PI / 2), (p.tint ?? 0.5));
        break;
      case 'stairs': {
        const v = p.variant & 1;
        add('stairs|' + v, () => P.stairs(ctx, { variant: v }), {}, mat4(cx, p.y, cz, edgeTheta(p.dir)), p.tint);
        break;
      }
      case 'basin': {
        if (p.liquid === LIQ.CHASM) { chasm.push(mat4(cx, -0.495, cz)); break; }
        const v = p.variant & 3;
        add('bed|' + v, () => P.basinBed(ctx, { variant: v }), {}, mat4(cx, p.bedY, cz, p.rot * Math.PI / 2), p.tint);
        if (!lqSurf.has(p.liquid)) lqSurf.set(p.liquid, []);
        lqSurf.get(p.liquid).push(liquidMatrix(p, cx, cz));
        break;
      }
      case 'bridge': {
        const v = p.variant & 1;
        add(`bridge|${p.deck}|${v}`, () => P.bridge(ctx, { deck: p.deck, variant: v }), {}, mat4(cx, p.y, cz, p.axis ? Math.PI / 2 : 0), p.tint);
        break;
      }
      case 'wall': {
        const e = edgeMid(p.tx, p.ty, p.dir);
        const v = p.variant, H = p.height;
        // profiles that set params.wetWalls are told when the wall stands in liquid
        // (a floor prop on the tile counts too: nothing should be banked up under a statue or chest)
        const wet = wallWet(p);
        const busy = wallBusy(p);
        add(wallKey(p), () => P.wall(ctx, { variant: v, outer: (v + 3) % 8, height: H, wet, busy }), { mode: 'clip', measureOnly: !!rmVoxel }, mat4(e.x, p.y, e.z, edgeTheta(p.dir)), p.tint, p.sink);
        break;
      }
      case 'post': {
        if (rmVoxel) break;
        const w = +(p.x1 - p.x0).toFixed(3), dd = +(p.z1 - p.z0).toFixed(3), top = +p.top.toFixed(3);
        // profiles may ask for a few shape variants per footprint (postVariants), chosen per vertex
        const nPV = P.postVariants | 0;
        const pv = nPV > 0 ? (((p.gx * 73856093) ^ (p.gy * 19349663)) >>> 0) % nPV : (Math.round(w * 97 + dd * 31 + top * 7) % 8 + 8) % 8;
        add(`post|${w}|${dd}|${top}${nPV > 0 ? '|' + pv : ''}`, () => P.post(ctx, { w, d: dd, top, variant: pv }), { mode: 'sink' },
          mat4((p.x0 + p.x1) / 2, 0, (p.z0 + p.z1) / 2, p.tint > 0.5 ? Math.PI : 0), p.tint, p.sink);
        break;
      }
      case 'door': addDoor(p); break;
      case 'lip': {
        // optional profile builder (kerbs, dais mouldings); block has none, so classic is unchanged
        if (!P.lip) break;
        const e = edgeMid(p.tx, p.ty, p.dir);
        const o = { type: p.type, drop: p.drop, dir: p.dir & 1, corner: p.corner };
        add(`lip|${o.type}|${o.drop}|${o.dir}|${o.corner ? 1 : 0}`, () => P.lip(ctx, o), {}, mat4(e.x, p.y, e.z, edgeTheta(p.dir)), p.tint);
        break;
      }
    }
  }

  // Water meets the basin walls (the neighbours' slab sides stand INSET inside their tiles), stops at
  // the tile edge under walls, and butts flush against the next liquid tile.
  function liquidMatrix(p, cx, cz) {
    const ext = [0, 0, 0, 0];
    for (let dir = 0; dir < 4; dir++) {
      const tx = p.tx + DX[dir], ty = p.ty + DY[dir];
      if (tx < 0 || ty < 0 || tx >= d.w || ty >= d.h) { ext[dir] = -0.06; continue; }
      const j = ty * d.w + tx, k = d.kind[j];
      if (d.edges[p.tile * 4 + dir] !== EDGE.OPEN || k === KIND.VOID) { ext[dir] = -0.06; continue; }   // tuck under the wall
      if ((k === KIND.LIQUID || k === KIND.BRIDGE) && d.level[j] === d.level[p.tile]) continue;
      ext[dir] = P.params.inset + 0.005;
    }
    const x0 = -1 - ext[3], x1 = 1 + ext[1], z0 = -1 - ext[0], z1 = 1 + ext[2];
    return new THREE.Matrix4().makeScale((x1 - x0) / TILE, 1, (z1 - z0) / TILE).setPosition(cx + (x0 + x1) / 2, p.surfaceY, cz + (z0 + z1) / 2);
  }

  function addDoor(p) {
    const type = DOOR_TYPE[p.type];
    const e = edgeMid(p.tx, p.ty, p.dir);
    const flip = p.sides === 2 && p.hinge && !(type === 'door' && p.locked);
    const theta = edgeTheta(p.dir) + (flip ? Math.PI : 0);
    const M = mat4(e.x, p.y, e.z, theta);
    const locked = type === 'door' && p.locked;
    const sides = p.sides;
    add(`frame|${type}|${sides}|${locked ? 1 : 0}`, () => P.doorFrame(ctx, { type, sides, locked }), { mode: 'clip' }, M, p.tint, p.sink);
    if (type === 'door') {
      const half = P.params.opening / 2;
      const zc = sides === 2 ? 0 : 0.25;
      const open = locked ? 0 : p.open;
      const L = M.clone().multiply(mat4(-half + 0.01, 0, zc, -open));
      const v = p.variant & 1;
      add(`leaf|${v}`, () => P.doorLeaf(ctx, { variant: v }), { mode: 'clip' }, L, p.tint, p.sink);
    } else if (type === 'secret') {
      const v = p.variant;
      add(`secret|${sides}|${v}`, () => P.secretSlab(ctx, { sides, variant: v }), { mode: 'clip', parent: secretsHidden }, M, p.tint, p.sink);
      const R = M.clone().multiply(mat4(0, 0, 0, 0.42));
      add(`secretR|${sides}|${v}`, () => P.secretSlab(ctx, { sides, variant: v }), { mode: 'clip', parent: secretsShown }, R, p.tint, p.sink);
      add(`secretO|${sides}`, () => P.secretOutline(ctx, { sides }), { mode: 'clip', parent: secretsShown, noShadow: true }, M, 0.5, p.sink);
    }
  }
  flush();

  // ---- rock mass (caves) ----
  let rockStats = null;
  if (rmVoxel) {
    try {
      const rm = buildRockMass({ d, parts, wallGeoms, wallKey, voxel: rmVoxel });
      addRockMassMeshes(group, rm, mats);
      tris += rm.tris;
      rockStats = { tris: rm.tris, chunks: rm.chunks, ms: Math.round(rm.ms), fieldMs: Math.round(rm.fieldMs), voxel: rm.voxel };
    } catch (e) { console.error('build: rock mass failed', e); }
  }

  // ---- liquids ----
  const plane = new THREE.PlaneGeometry(TILE, TILE).rotateX(-Math.PI / 2);
  owned.push(plane);
  for (const [lq, list] of lqSurf) {
    // a profile may pick its own surface for a liquid (tomb: still water)
    const m = (P.liquidMaterial && liquidMats[P.liquidMaterial[lq]]) || liquidMats[lq] || liquidMats[LIQ.WATER];
    const mesh = new THREE.InstancedMesh(plane, m, list.length);
    list.forEach((M, k) => mesh.setMatrixAt(k, M));
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
    mesh.userData.noShadow = true; mesh.userData.sharedGeometry = true;
    mesh.name = 'liquid:' + lq; mesh.renderOrder = 2;
    group.add(mesh); tris += 2 * list.length;
  }
  if (chasm.length) {
    const mesh = new THREE.InstancedMesh(plane, liquidMats.chasm, chasm.length);
    chasm.forEach((M, k) => mesh.setMatrixAt(k, M));
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
    mesh.userData.noShadow = true; mesh.userData.sharedGeometry = true; mesh.name = 'chasm';
    group.add(mesh);
  }

  // ---- props ----
  const pr = buildProps({ dungeon: d, propLib, propMaterials, mats, glowColor });
  for (const m of pr.meshes) group.add(m);
  for (const m of pr.minis) minisGroup.add(m);
  tris += pr.tris;
  const lights = [...pr.lights, ...liquidLights(parts, style)];
  const wallLight = [...pr.wallLights, ...lights.slice(pr.lights.length).map(() => false)];
  // two bakes are cheap (tens of ms): the carved setting adds light spilling over wall tops onto the rock
  const lmPlain = bakeLightmap(d, lights);
  let lmSpill = null;
  const installLightmap = carvedOn => {
    if (carvedOn && !lmSpill) lmSpill = bakeLightmap(d, lights, { spill: 0.3 });
    setLightmap(carvedOn ? lmSpill : lmPlain);
  };

  // ---- labels and bounds ----
  const labels = [];
  for (const r of d.regions) {
    if (!(r.number > 0)) continue;
    const ti = Math.floor(r.cy) * d.w + Math.floor(r.cx);
    const lv = ti >= 0 && ti < d.w * d.h ? d.level[ti] : r.level;
    labels.push({ number: r.number, regionId: r.id, x: r.cx * TILE, y: lv * ELEV + 0.25, z: r.cy * TILE });
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, maxL = 0;
  for (let i = 0; i < d.w * d.h; i++) {
    if (d.kind[i] === KIND.VOID) continue;
    const tx = i % d.w, ty = (i / d.w) | 0;
    minX = Math.min(minX, tx * TILE); maxX = Math.max(maxX, tx * TILE + TILE);
    minZ = Math.min(minZ, ty * TILE); maxZ = Math.max(maxZ, ty * TILE + TILE);
    maxL = Math.max(maxL, d.level[i] + (d.kind[i] === KIND.STAIRS ? 1 : 0));
  }
  const bounds = { minX: minX - 0.6, maxX: maxX + 0.6, minZ: minZ - 0.6, maxZ: maxZ + 0.6, maxY: maxL * ELEV + WALL_H + 0.3 };

  // ---- setting: the rock the dungeon is carved into (built on demand, kept while the build lives) ----
  let carved = null, settingId = 'table', settingMs = 0;
  function ensureCarved() {
    if (carved) return carved;
    try {
      carved = buildSetting({ d, parts, wallGeoms, wallKey, mats, materialSet, style });
      settingMs = carved.ms;
      group.add(carved.group);
      carved.group.traverse(o => { if (o.isMesh && !o.userData.noShadow) { o.castShadow = !o.userData.noCast; o.receiveShadow = true; } });
    } catch (e) { console.error('build: carved setting failed', e); carved = null; }
    return carved;
  }
  function applySetting(s) {
    const next = s === 'carved' ? 'carved' : 'table';
    const changed = next !== settingId || !lightmapSet;
    settingId = next;
    if (settingId === 'carved') ensureCarved();
    if (carved) carved.group.visible = settingId === 'carved';
    if (changed) { installLightmap(settingId === 'carved' && !!carved); lightmapSet = true; }
  }
  let lightmapSet = false;
  applySetting(setting);

  // ---- runtime ----
  let cutTarget = 0, cut = 0, cutMoving = false;
  const buildMs = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  let meshCount = 0;
  group.traverse(o => { if (o.isMesh) meshCount++; });
  const api = {
    group, bounds, lights, labels,
    stats: { tris: Math.round(tris), instances, meshes: meshCount, buildMs, profile: profile.id, missingProps: [...pr.missing], rockmass: rockStats,
      get setting() { return carved ? { tris: carved.tris, draws: carved.draws, ms: Math.round(settingMs), visible: settingId === 'carved' } : null; } },
    /** 'carved' | 'table': shows or hides the rock (built the first time it is asked for). */
    setSetting(s) { applySetting(s); },
    get setting() { return settingId; },
    /** Extent of the carved apron and rim (for fog and light falloff), or null without it. */
    get settingBounds() { return carved && settingId === 'carved' ? { ...carved.bounds, rimGap: carved.field.gap } : null; },
    /** Target cutaway amount 0..1; update() eases towards it. */
    setCutaway(t, immediate = false) {
      cutTarget = Math.max(0, Math.min(1, +t || 0));
      if (immediate) { cut = cutTarget; mats.cut.value = cutCurve(cut); }
      cutMoving = cut !== cutTarget;
    },
    get cutaway() { return cut; },
    get cutMoving() { return cutMoving; },
    setRevealSecrets(on) { secretsShown.visible = !!on; secretsHidden.visible = !on; },
    setMinis(on) { minisGroup.visible = !!on; },
    /** Light specs with wall lights lowered along with the cutaway. */
    currentLights() {
      if (cut <= 0) return lights;
      const dy = (WALL_H - CUT_KEEP) * cutCurve(cut);
      return lights.map((L, k) => wallLight[k] ? { ...L, y: L.y - dy } : L);
    },
    /** Advance animation; returns true while something is moving. */
    update(dt, t) {
      time.value = t;
      if (tick) tick(t);
      if (cut !== cutTarget) {
        const step = Math.max(0.0005, dt * 2.2);
        const diff = cutTarget - cut;
        cut = Math.abs(diff) <= step ? cutTarget : cut + Math.sign(diff) * step;
        mats.cut.value = cutCurve(cut);
        cutMoving = true;
      } else cutMoving = false;
      return true;
    },
    dispose() {
      group.traverse(o => {
        if (!o.isMesh) return;
        if (!o.userData.sharedGeometry) o.geometry.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
      for (const m of owned) m.dispose();
      for (const k in liquidMats) liquidMats[k].dispose();
      shore.tex.dispose();
      wallGeoms.clear();
      mats.dispose();
      group.clear();
    },
  };
  return api;
}

// Sink fraction for a wall-height setting: 0 full walls, 0.5 half height (about 1 inch of a 2 inch
// wall), 1 the low cut (CUT_KEEP). Piecewise linear so the three UI heights land exactly.
const HALF = (WALL_H / 2) / (WALL_H - CUT_KEEP);
function cutCurve(t) { return t <= 0.5 ? (t / 0.5) * HALF : HALF + (t - 0.5) / 0.5 * (1 - HALF); }
