// Modelling kit for the props-b set. Standalone so it works without props-a's util: it merges
// primitives into one BufferGeometry per material slot, bakes vertex colour shading (dark near
// the floor and in creases, light on upward faces, seeded variation; white = neutral) and
// box-maps UVs at 1 UV unit = 2 inches, which is what the generic paint slots expect.
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeRng, hashString } from '../../../shared/rng.js';

export { THREE };
const V3 = THREE.Vector3;

// ---- deterministic value noise -------------------------------------------------------------
function h3(ix, iy, iz, s) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 2147483647) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth 3D value noise in [0,1]. */
export function vnoise(x, y, z, s = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h3(ix, iy, iz, s), h3(ix + 1, iy, iz, s), u), l(h3(ix, iy + 1, iz, s), h3(ix + 1, iy + 1, iz, s), u), v),
    l(l(h3(ix, iy, iz + 1, s), h3(ix + 1, iy, iz + 1, s), u), l(h3(ix, iy + 1, iz + 1, s), h3(ix + 1, iy + 1, iz + 1, s), u), v), w);
}

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---- kit -----------------------------------------------------------------------------------
/**
 * @param {string} type @param {number} variant @param {number} H prop height (drives the floor darkening)
 */
export function makeKit(type, variant, H) {
  const seed = `propb/${type}/${variant}`;
  const rng = makeRng(seed);
  const ns = hashString(seed) & 0xffff;
  const slots = {};
  const tmpN = new V3(), tmpP = new V3(), tmpL = new V3();

  function add(slot, geom, o = {}) {
    let g = geom;
    if (o.smooth) g = smoothen(g);
    g = g.index ? g.toNonIndexed() : g.clone();
    if (o.warp) {
      const pa = g.attributes.position;
      for (let i = 0; i < pa.count; i++) { tmpP.fromBufferAttribute(pa, i); o.warp(tmpP); pa.setXYZ(i, tmpP.x, tmpP.y, tmpP.z); }
    }
    if (o.warp && !o.keepNormals) {
      if (o.flat) g.computeVertexNormals(); else g = smoothen(g).toNonIndexed();
    } else if (o.flat) g.computeVertexNormals();
    let m = o.m;
    if (!m) {
      const s = o.s == null ? [1, 1, 1] : (typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s);
      const p = o.p || [0, 0, 0], r = o.r || [0, 0, 0];
      m = new THREE.Matrix4().compose(new V3(p[0], p[1], p[2]),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], o.order || 'XYZ')), new V3(s[0], s[1], s[2]));
    }
    const lpos = g.attributes.position.array.slice();
    g.applyMatrix4(m);
    const pos = g.attributes.position, nor = g.attributes.normal;
    const n = pos.count;
    const S = slots[slot] || (slots[slot] = { pos: [], nor: [], uv: [], col: [] });
    const tint = o.tint == null ? 1 : o.tint;
    // props-a's contract: flame keeps a height ramp in vertex colour (the flame shader reads green),
    // glow stays neutral, crystal gets only a gentle floor gradient so it keeps its own glow.
    let fy0 = 0, fy1 = 1;
    if (slot === 'flame') { g.computeBoundingBox(); fy0 = g.boundingBox.min.y; fy1 = Math.max(fy0 + 1e-4, g.boundingBox.max.y); }
    const rgb = o.rgb || [1, 1, 1];
    // optional cylindrical UVs about the part's local Y axis (turned and upright forms): one seam
    // instead of the per-triangle projection switches that make round things look faceted
    let cylR = 0;
    if (o.uv === 'cyl') { let sr = 0; for (let i = 0; i < n; i++) sr += Math.hypot(lpos[i * 3], lpos[i * 3 + 2]); cylR = o.uvR || Math.max(0.02, sr / n); }
    for (let t = 0; t < n; t += 3) {
      // box-map each triangle on the dominant axis of its geometric normal
      const a = new V3().fromBufferAttribute(pos, t), b = new V3().fromBufferAttribute(pos, t + 1), c = new V3().fromBufferAttribute(pos, t + 2);
      const fn = new V3().subVectors(b, a).cross(new V3().subVectors(c, a));
      const ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);
      let cu = null;
      if (cylR && ay < 0.8 * Math.sqrt(ax * ax + ay * ay + az * az)) {
        cu = [0, 1, 2].map(k => Math.atan2(lpos[(t + k) * 3 + 2], lpos[(t + k) * 3]));
        const mx = Math.max(...cu);
        for (let k = 0; k < 3; k++) if (mx - cu[k] > Math.PI) cu[k] += Math.PI * 2;
      }
      for (let k = 0; k < 3; k++) {
        const p = k === 0 ? a : k === 1 ? b : c;
        S.pos.push(p.x, p.y, p.z);
        tmpN.fromBufferAttribute(nor, t + k).normalize();
        S.nor.push(tmpN.x, tmpN.y, tmpN.z);
        if (cu) S.uv.push(cu[k] * cylR / 2, lpos[(t + k) * 3 + 1] / 2);
        else if (ax >= ay && ax >= az) S.uv.push(p.z / 2, p.y / 2); else if (ay >= az) S.uv.push(p.x / 2, p.z / 2); else S.uv.push(p.x / 2, p.y / 2);
        if (slot === 'flame') { const t = clamp((p.y - fy0) / (fy1 - fy0), 0, 1); S.col.push(1, 1 - 0.55 * t, 0.12 + 0.75 * (1 - t) * (1 - t)); continue; }
        if (slot === 'glow') { S.col.push(1, 1, 1); continue; }
        if (slot === 'crystal') { const c = 0.8 + 0.3 * clamp(p.y / (0.5 * H), 0, 1); S.col.push(c, c, c); continue; }
        const hb = clamp(p.y / (0.5 * H + 0.04), 0, 1);
        let v = 0.66 + 0.34 * Math.pow(hb, 0.8);
        v *= 0.9 + 0.13 * tmpN.y;                                   // upward faces catch more light
        v *= 1 + (vnoise(p.x * 5, p.y * 5, p.z * 5, ns) - 0.5) * 0.16 + (vnoise(p.x * 1.7, p.y * 1.7, p.z * 1.7, ns + 9) - 0.5) * 0.1;
        v *= 1.04 * tint;
        if (o.vfn) v *= o.vfn(p, tmpN, tmpL.set(lpos[(t + k) * 3], lpos[(t + k) * 3 + 1], lpos[(t + k) * 3 + 2]));
        v = clamp(v, 0.55, 1.15);
        S.col.push(clamp(v * rgb[0], 0.55, 1.15), clamp(v * rgb[1], 0.55, 1.15), clamp(v * rgb[2], 0.55, 1.15));
      }
    }
  }

  /** opts.limit = [w, d, h]: centre the footprint on the origin (when opts.centre) and shrink uniformly to fit. */
  function build(opts = {}) {
    if (opts.limit || opts.centre) {
      const bb = new THREE.Box3();
      for (const k in slots) { const a = slots[k].pos; for (let i = 0; i < a.length; i += 3) bb.expandByPoint(tmpP.set(a[i], a[i + 1], a[i + 2])); }
      const cx = opts.centre ? (bb.min.x + bb.max.x) / 2 : 0, cz = opts.centre ? (bb.min.z + bb.max.z) / 2 : 0;
      let sc = 1;
      if (opts.limit) sc = Math.min(1, (opts.limit[0] - 0.01) / (bb.max.x - bb.min.x), (opts.limit[1] - 0.01) / (bb.max.z - bb.min.z), (opts.limit[2] - 0.005) / bb.max.y);
      for (const k in slots) { const a = slots[k].pos; for (let i = 0; i < a.length; i += 3) { a[i] = (a[i] - cx) * sc; a[i + 1] *= sc; a[i + 2] = (a[i + 2] - cz) * sc; } }
    }
    const out = [];
    for (const slot of Object.keys(slots)) {
      const S = slots[slot];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(S.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(S.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(S.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(S.col, 3));
      g.computeBoundingBox(); g.computeBoundingSphere();
      out.push({ slot, geometry: g });
    }
    return out;
  }
  /** Uniformly scale everything already added to one slot about (0, y0, 0). */
  function scaleSlot(slot, k, y0 = 0) {
    const S = slots[slot]; if (!S) return;
    for (let i = 0; i < S.pos.length; i += 3) { S.pos[i] *= k; S.pos[i + 1] = y0 + (S.pos[i + 1] - y0) * k; S.pos[i + 2] *= k; }
  }
  const _count = (slot) => (slots[slot] ? slots[slot].pos.length / 3 : 0);
  return { rng, add, build, scaleSlot, H, ns, _slots: slots, _count };
}

/** Merge vertices and recompute normals for a smooth blob. Returns an indexed geometry. */
export function smoothen(geom) {
  let g = geom.clone();
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  g.computeVertexNormals();
  return g;
}

// ---- primitives (all with origin at their base centre unless stated) ------------------------
/** Chamfered box centred on its base: x in +-w/2, y 0..h, z in +-d/2. The chamfer c catches light on edges. */
export function cbox(w, h, d, c = 0.02) {
  c = Math.min(c, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
  const hw = w / 2, hh = h / 2, hd = d / 2, pts = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    pts.push(new V3(sx * hw, sy * (hh - c), sz * (hd - c)), new V3(sx * (hw - c), sy * hh, sz * (hd - c)), new V3(sx * (hw - c), sy * (hh - c), sz * hd));
  }
  const g = new ConvexGeometry(pts);
  g.translate(0, hh, 0);
  return g;
}

/** Irregular convex rock chunk with flat fracture faces. size = [x,y,z] full extents, base on y = 0. */
export function chunk(rng, size, jitter = 0.28, nPts = 9) {
  const pts = [];
  for (let i = 0; i < nPts; i++) {
    const sx = i & 1 ? 1 : -1, sy = i & 2 ? 1 : -1, sz = i & 4 ? 1 : -1;
    if (i >= 8) pts.push(new V3(rng.range(-0.4, 0.4) * size[0], 0.5 * size[1] * (rng.chance(0.5) ? 1 : -1) * rng.range(0.8, 1.05), rng.range(-0.4, 0.4) * size[2]));
    else pts.push(new V3(sx * 0.5 * size[0] * (1 + rng.range(-jitter, jitter)), sy * 0.5 * size[1] * (1 + rng.range(-jitter, jitter)), sz * 0.5 * size[2] * (1 + rng.range(-jitter, jitter))));
  }
  const g = new ConvexGeometry(pts);
  g.computeBoundingBox();
  g.translate(0, -g.boundingBox.min.y, 0);
  return g;
}

/** Generic convex hull from points (flat shaded). */
export function hull(points) { return new ConvexGeometry(points.map(p => new V3(p[0], p[1], p[2]))); }

/**
 * Sculpted rock: an icosphere squashed to `scale`, sliced by random planes (flat fracture faces) and
 * roughened. Flat bottom at y = 0. Returns smooth-normal indexed geometry whose cuts read as planes.
 */
export function rock(rng, { r = 0.5, scale = [1, 0.7, 1], detail = 6, cuts = 6, cutDepth = 0.28, noise = 0.05, bottom = 0.45 } = {}) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  const planes = [];
  for (let i = 0; i < cuts; i++) {
    const a = rng.range(0, Math.PI * 2), e = rng.range(-0.1, 1.0);
    const n = new V3(Math.cos(a) * Math.sqrt(1 - e * e), e, Math.sin(a) * Math.sqrt(1 - e * e)).normalize();
    planes.push({ n, d: 1 - rng.range(cutDepth * 0.5, cutDepth) });
  }
  const ox = rng.range(0, 99), pa = g.attributes.position, v = new V3();
  for (let i = 0; i < pa.count; i++) {
    v.fromBufferAttribute(pa, i).normalize();
    v.multiplyScalar(1 + (vnoise(v.x * 2 + ox, v.y * 2, v.z * 2, 3) - 0.5) * noise * 2);
    for (const pl of planes) { const s = v.dot(pl.n) - pl.d; if (s > 0) v.addScaledVector(pl.n, -s); }
    v.set(v.x * r * scale[0], v.y * r * scale[1], v.z * r * scale[2]);
    pa.setXYZ(i, v.x, v.y, v.z);
  }
  // flatten the underside so it sits on the floor without a visible gap
  g.computeBoundingBox();
  const minY = g.boundingBox.min.y, maxY = g.boundingBox.max.y, cut = minY + (maxY - minY) * bottom * 0.5;
  for (let i = 0; i < pa.count; i++) if (pa.getY(i) < cut) pa.setY(i, cut);
  g.translate(0, -cut, 0);
  return creaseNormals(g, 38);
}

/** Lathe from [radius, y] pairs, base at profile y. */
export function lathe(profile, seg = 14, phi = Math.PI * 2) {
  // three only faces lathe normals outward when the profile runs bottom to top
  if (profile[0][1] > profile[profile.length - 1][1] + 1e-6) profile = profile.slice().reverse();
  return new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p[0], p[1])), seg, 0, phi);
}
export function cyl(rTop, rBot, h, seg = 10) { const g = new THREE.CylinderGeometry(rTop, rBot, h, seg, 1); g.translate(0, h / 2, 0); return g; }
export function ball(r, ws = 10, hs = 7) { return new THREE.SphereGeometry(r, ws, hs); }

/** Tapered cylinder between two points. */
export function limb(a, b, r0, r1 = r0, seg = 8, cap = true) {
  const A = new V3(...a), B = new V3(...b), d = new V3().subVectors(B, A), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, !cap ? true : false);
  const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.clone().normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), q, new V3(1, 1, 1)));
  return g;
}

/** Hexagonal crystal: prism with a pointed termination. Base at y = 0, flat shaded. */
export function hexCrystal(r, h, tipH, taper = 0.85, seg = 6) {
  const rt = r * taper;
  const g = lathe([[0, 0], [r, 0], [rt, h], [0.001, h + tipH]], seg);
  return g;
}

// ---- glyphs: invented abstract marks, no real-world symbols ----------------------------------
/**
 * One glyph as polyline strokes on a 3 x 3 lattice inside a w x h cell, centred on the origin,
 * plus an optional ring/dot. Returns { segs: [[x0,y0,x1,y1]], dot: [x,y]|null }.
 */
export function makeGlyph(rng, w, h) {
  const nodes = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) nodes.push([i, j]);
  const used = new Set(), segs = [];
  let cur = nodes[rng.int(0, 8)];
  used.add(cur.join());
  const steps = rng.int(2, 4);
  for (let s = 0; s < steps; s++) {
    const opts = nodes.filter(n => !used.has(n.join()) && Math.abs(n[0] - cur[0]) <= 1 && Math.abs(n[1] - cur[1]) <= 1 && (n[0] !== cur[0] || n[1] !== cur[1]));
    // also allow two-cell jumps along an axis so glyphs are not all tiny
    const far = nodes.filter(n => !used.has(n.join()) && ((n[0] === cur[0] && Math.abs(n[1] - cur[1]) === 2) || (n[1] === cur[1] && Math.abs(n[0] - cur[0]) === 2)));
    const pool = rng.chance(0.4) && far.length ? far : (opts.length ? opts : far);
    if (!pool.length) break;
    const nx = rng.pick(pool);
    segs.push([(cur[0] - 1) * w / 2, (cur[1] - 1) * h / 2, (nx[0] - 1) * w / 2, (nx[1] - 1) * h / 2]);
    used.add(nx.join()); cur = nx;
  }
  let dot = null;
  if (rng.chance(0.6)) {
    const free = nodes.filter(n => !used.has(n.join()));
    if (free.length) { const n = rng.pick(free); dot = [(n[0] - 1) * w / 2, (n[1] - 1) * h / 2]; }
  }
  return { segs, dot };
}

/** Box stroke from (x0,y0) to (x1,y1) in the XY plane, thickness t, extruded z 0..depth. */
export function strokeGeom(x0, y0, x1, y1, t, depth) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) + t;
  const g = new THREE.BoxGeometry(len, t, depth);
  g.translate(0, 0, depth / 2);
  g.rotateZ(Math.atan2(dy, dx));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
  return g;
}

/** Add a glyph's strokes (and dot) into the kit. m maps glyph space (x right, y up, z out) to kit space. */
export function addGlyph(kit, slot, glyph, m, t, depth, o = {}) {
  for (const s of glyph.segs) kit.add(slot, strokeGeom(s[0], s[1], s[2], s[3], t, depth), { m, ...o });
  if (glyph.dot) {
    const g = cyl(t * 0.8, t * 0.8, depth, 8); g.rotateX(Math.PI / 2); g.translate(glyph.dot[0], glyph.dot[1], 0);
    kit.add(slot, g, { m, ...o });
  }
}

/** Flatten helper: tri count of a built part list. */
export function triCount(parts) { return parts.reduce((s, p) => s + p.geometry.attributes.position.count / 3, 0); }

/** Scale a geometry to exactly [w,h,d], centred on xz with its base on y = 0. */
export function fit(g, [w, h, d]) {
  g.computeBoundingBox();
  const b = g.boundingBox;
  g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  g.scale(w / (b.max.x - b.min.x), h / (b.max.y - b.min.y), d / (b.max.z - b.min.z));
  return g;
}

/**
 * Indexed surface from rings of points (each ring closes on itself). Optionally caps the first and
 * last ring with an apex. Normals are smooth (computed after welding along the ring seam).
 */
export function ringMesh(rings, { capTop = true, capBottom = false } = {}) {
  const S = rings[0].length, pos = [], idx = [];
  for (const r of rings) for (const p of r) pos.push(p.x, p.y, p.z);
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < S; i++) {
    const a = j * S + i, b = j * S + (i + 1) % S, c = (j + 1) * S + i, d = (j + 1) * S + (i + 1) % S;
    idx.push(a, c, b, b, c, d);
  }
  const cap = (ring, base, up) => {
    const c = new V3(); for (const p of ring) c.add(p); c.multiplyScalar(1 / ring.length);
    const ci = pos.length / 3; pos.push(c.x, c.y, c.z);
    for (let i = 0; i < S; i++) { const a = base + i, b = base + (i + 1) % S; if (up) idx.push(a, b, ci); else idx.push(a, ci, b); }
  };
  if (capTop) cap(rings[rings.length - 1], (rings.length - 1) * S, true);
  if (capBottom) cap(rings[0], 0, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Curved flame tongue, base at y = 0. bend = sideways displacement of the tip. */
export function tongue(h, r, bend = [0, 0], seg = 8, rows = 8) {
  const rings = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const w = r * (Math.sin(Math.min(1, t * 1.25 + 0.08) * Math.PI * 0.82) * (1 - t * 0.35) + 0.04) * (j === rows ? 0.05 : 1);
    const ring = [];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2;
      const wob = 1 + 0.18 * Math.sin(a * 2 + t * 5);
      ring.push(new V3(Math.cos(a) * w * wob + bend[0] * t * t, t * h, Math.sin(a) * w * wob + bend[1] * t * t));
    }
    rings.push(ring);
  }
  return ringMesh(rings, { capTop: false });
}

/**
 * Normals that stay smooth across gentle curvature but break at creases sharper than `deg`, so a
 * rock keeps crisp fracture edges between its flat planes. Returns a non-indexed geometry.
 */
export function creaseNormals(geom, deg = 35) {
  const g = geom.index ? geom.toNonIndexed() : geom.clone();
  const pa = g.attributes.position, nf = pa.count / 3, cosT = Math.cos(deg * Math.PI / 180);
  const fn = [], map = new Map(), a = new V3(), b = new V3(), c = new V3();
  const key = (i) => `${Math.round(pa.getX(i) * 2000)},${Math.round(pa.getY(i) * 2000)},${Math.round(pa.getZ(i) * 2000)}`;
  for (let f = 0; f < nf; f++) {
    a.fromBufferAttribute(pa, f * 3); b.fromBufferAttribute(pa, f * 3 + 1); c.fromBufferAttribute(pa, f * 3 + 2);
    const n = new V3().subVectors(b, a).cross(c.sub(a));
    fn.push(n);
    for (let k = 0; k < 3; k++) { const kk = key(f * 3 + k); let l = map.get(kk); if (!l) map.set(kk, l = []); l.push(f); }
  }
  const out = new Float32Array(pa.count * 3), t = new V3(), own = new V3();
  for (let f = 0; f < nf; f++) {
    own.copy(fn[f]).normalize();
    for (let k = 0; k < 3; k++) {
      t.set(0, 0, 0);
      for (const o of map.get(key(f * 3 + k))) { if (own.dot(fn[o]) > cosT * fn[o].length()) t.add(fn[o]); }
      if (t.lengthSq() < 1e-14) t.copy(own);
      t.normalize();
      out[(f * 3 + k) * 3] = t.x; out[(f * 3 + k) * 3 + 1] = t.y; out[(f * 3 + k) * 3 + 2] = t.z;
    }
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return g;
}

// =============================================================================================
// v2 modelling kit (graphics upgrade). Everything below is additive: the miniature builders use
// only the v1 helpers above and their output must stay byte-identical.
// =============================================================================================
import { ConvexHull } from 'three/addons/math/ConvexHull.js';

/** Segment multiplier per detail level: medium is about the v1 density, low about a third of it. */
export const DETAIL_Q = { high: 1, medium: 0.45, low: 0.25 };
/** Normalise a builder's second argument: (variant) or (variant, { detail }). */
export function detailOf(opts) {
  const d = opts && typeof opts === 'object' ? opts.detail : null;
  return d === 'medium' || d === 'low' ? d : 'high';
}

/** Fractal value noise in about [-1, 1]. */
export function fbm(x, y, z, s = 0, oct = 3) {
  let a = 0, amp = 1, f = 1, norm = 0;
  for (let i = 0; i < oct; i++) { a += (vnoise(x * f, y * f, z * f, s + i * 17) - 0.5) * 2 * amp; norm += amp; amp *= 0.5; f *= 2.03; }
  return a / norm;
}

/**
 * v2 kit: the v1 kit plus detail level, a segment helper, occluders for baked ambient occlusion
 * and rigid-matrix helpers. kit.n(base, min) scales a segment count by the detail level.
 * kit.occ(fn, id) registers a signed-distance occluder; build({ ao: k }) darkens every shaded
 * vertex by how much the registered field crowds the space just outside its normal, so crevices,
 * contact lines between stones and the gaps under bars go dark the way a painter's wash would.
 */
export function makeKit2(type, variant, H, detail = 'high') {
  const kit = makeKit(type, variant, H);
  const q = DETAIL_Q[detail] ?? 1;
  const occs = [];
  const ids = {};            // slot -> per-vertex owner ids (parallel to slot positions / 3)
  let curId = 0;
  const baseAdd = kit.add, baseBuild = kit.build;
  kit.detail = detail; kit.q = q;
  kit.n = (base, min = 3) => Math.max(min, Math.round(base * q));
  kit.pick = (hi, med, lo) => detail === 'high' ? hi : detail === 'medium' ? med : lo;
  kit.newId = () => ++curId;
  /** fn(x, y, z) -> signed distance in kit space; id ties it to the parts it approximates. */
  kit.occ = (fn, id = 0, exact = false) => { occs.push({ fn, id, exact }); return id; };
  kit.add = (slot, geom, o = {}) => {
    const before = kit._count(slot);
    baseAdd(slot, geom, o);
    const after = kit._count(slot);
    const arr = ids[slot] || (ids[slot] = []);
    for (let i = before; i < after; i++) arr.push(o.id || 0);
  };
  kit.build = (opts = {}) => {
    if (opts.ao && occs.length) bakeAO(kit, occs, ids, opts.ao, opts.aoDist || 0.07);
    return baseBuild(opts);
  };
  return kit;
}

/** Field AO, baked into the kit's colour arrays before build() merges them. */
function bakeAO(kit, occs, ids, k, dist) {
  const steps = [dist * 0.25, dist * 0.55, dist];
  for (const slot of Object.keys(kit._slots)) {
    if (slot === 'flame' || slot === 'glow') continue;
    const S = kit._slots[slot], own = ids[slot] || [];
    // non-indexed meshes repeat every vertex about six times: cache by position, normal and owner
    const cache = new Map();
    for (let i = 0, v = 0; i < S.pos.length; i += 3, v++) {
      const px = S.pos[i], py = S.pos[i + 1], pz = S.pos[i + 2], nx = S.nor[i], ny = S.nor[i + 1], nz = S.nor[i + 2];
      const id = own[v] || 0;
      const key = `${Math.round(px * 1e4)},${Math.round(py * 1e4)},${Math.round(pz * 1e4)},${Math.round(nx * 50)},${Math.round(ny * 50)},${Math.round(nz * 50)},${id}`;
      const hit = cache.get(key);
      if (hit !== undefined) { for (let c = 0; c < 3; c++) S.col[i + c] = clamp(S.col[i + c] * hit, 0.55, 1.15); continue; }
      let occ = 0, wsum = 0;
      for (let s = 0; s < steps.length; s++) {
        const d = steps[s], x = px + nx * d, y = py + ny * d, z = pz + nz * d;
        let f = y + 0.02;                                  // the floor counts, a little softened
        for (const o of occs) { if (!o.exact && id && o.id === id) continue; const fd = o.fn(x, y, z); if (fd < f) f = fd; }
        const w = 1 / (s + 1);
        occ += w * clamp((d - f) / d, 0, 1); wsum += w;
      }
      const a = 1 - k * occ / wsum;
      cache.set(key, a);
      for (let c = 0; c < 3; c++) S.col[i + c] = clamp(S.col[i + c] * a, 0.55, 1.15);
    }
  }
}

// ---- rounded convex solids -----------------------------------------------------------------
const _dirCache = new Map();
/** Unit directions on a cube lattice (seg per half-axis): even bevel arcs along box edges. */
function cubeDirs(seg) {
  if (_dirCache.has(seg)) return _dirCache.get(seg);
  const out = [];
  if (seg < 1) {
    // seg 0.5: the six axis directions only, i.e. a single chamfer whose exact normals still
    // roll a highlight across each edge (the cheap middle detail level)
    for (const d of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) out.push(new V3(...d));
    _dirCache.set(seg, out);
    return out;
  }
  for (let i = -seg; i <= seg; i++) for (let j = -seg; j <= seg; j++) for (let k = -seg; k <= seg; k++) {
    if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== seg) continue;
    // warp the lattice so the arc steps are even in angle, not in tangent
    const f = (t) => Math.tan(t / seg * Math.PI / 4);
    out.push(new V3(f(i), f(j), f(k)).normalize());
  }
  _dirCache.set(seg, out);
  return out;
}

/**
 * Minkowski sum of the convex hull of `inner` points with a sphere of radius r: a convex solid with
 * flat faces and rounded (bevelled) edges. Normals are exact: each hull vertex keeps the sphere
 * direction it came from, so flat faces shade perfectly flat and every edge rolls a highlight.
 * seg = bevel arc steps (0 gives a sharp hull with face normals).
 */
export function rhull(inner, r = 0.01, seg = 2) {
  const pts = [];
  if (seg <= 0 || r <= 0) for (const p of inner) { const v = new V3(p[0] ?? p.x, p[1] ?? p.y, p[2] ?? p.z); v.nrm = null; pts.push(v); }
  else {
    const dirs = cubeDirs(seg);
    for (const p of inner) {
      const x = p[0] ?? p.x, y = p[1] ?? p.y, z = p[2] ?? p.z;
      for (const d of dirs) { const v = new V3(x + d.x * r, y + d.y * r, z + d.z * r); v.nrm = d; pts.push(v); }
    }
  }
  const hullObj = new ConvexHull().setFromPoints(pts);
  const pos = [], nor = [];
  for (const f of hullObj.faces) {
    let e = f.edge;
    do {
      const p = e.head().point;
      pos.push(p.x, p.y, p.z);
      const n = p.nrm || f.normal;
      nor.push(n.x, n.y, n.z);
      e = e.next;
    } while (e !== f.edge);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Rounded box, base centred at y = 0: x in +-w/2, y 0..h, z in +-d/2, edge radius r. */
export function rbox(w, h, d, r = 0.015, seg = 2) {
  if (seg <= 0) r = 0;                 // sharp box at the full size for the lowest detail
  r = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const a = w / 2 - r, b = h / 2 - r, c = d / 2 - r, inner = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) inner.push([sx * a, h / 2 + sy * b, sz * c]);
  return rhull(inner, r, seg);
}

/** Rounded prism from a convex 2D outline in XY ([x, y] points), extruded z0..z1, edge radius r. */
export function rprism(outline, z0, z1, r = 0.01, seg = 2) {
  const inner = [];
  // shrink the outline by r so the rounded result keeps the requested size
  const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length, cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
  for (const p of outline) {
    const dx = p[0] - cx, dy = p[1] - cy, L = Math.hypot(dx, dy) || 1, k = Math.max(0, L - r * 1.2) / L;
    inner.push([cx + dx * k, cy + dy * k, z0 + r], [cx + dx * k, cy + dy * k, z1 - r]);
  }
  return rhull(inner, r, seg);
}

/** Lathe with crisp rims: smooth around the axis and along gentle curves, split at sharp profile corners. */
export function clathe(profile, seg = 24, deg = 40, phi0 = 0, phi = Math.PI * 2) {
  if (profile[0][1] > profile[profile.length - 1][1] + 1e-6) profile = profile.slice().reverse();
  const g = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(Math.max(p[0], 1e-4), p[1])), seg, phi0, phi);
  g.deleteAttribute('uv');
  return creaseNormals(g, deg);
}

/** Tube along a polyline/curve of points with per-point radius; smooth normals, optional caps. */
export function tube(points, radii, seg = 10, { caps = true, profile = null } = {}) {
  const curve = points.map(p => new V3(p[0], p[1], p[2]));
  const n = curve.length, rings = [];
  let prevN = null;
  for (let i = 0; i < n; i++) {
    const t = new V3().subVectors(curve[Math.min(n - 1, i + 1)], curve[Math.max(0, i - 1)]).normalize();
    let nn;
    if (!prevN) { nn = Math.abs(t.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0); nn.sub(t.clone().multiplyScalar(nn.dot(t))).normalize(); }
    else { nn = prevN.clone().sub(t.clone().multiplyScalar(prevN.dot(t))).normalize(); }
    prevN = nn;
    const bn = new V3().crossVectors(nn, t);
    const r = Array.isArray(radii) ? radii[i] : radii, ring = [];
    for (let k = 0; k < seg; k++) {
      const a = k / seg * Math.PI * 2;
      const pr = profile ? profile(a, i / (n - 1)) : 1;
      ring.push(curve[i].clone().addScaledVector(nn, Math.cos(a) * r * pr).addScaledVector(bn, Math.sin(a) * r * pr));
    }
    rings.push(ring);
  }
  const g = ringMesh(rings, { capTop: caps, capBottom: caps });
  return g;
}

/** Rigid matrix from position, Euler (YXZ order by default) and uniform or per-axis scale. */
export function mat(p = [0, 0, 0], r = [0, 0, 0], s = 1, order = 'YXZ') {
  const sc = typeof s === 'number' ? [s, s, s] : s;
  return new THREE.Matrix4().compose(new V3(p[0], p[1], p[2]), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], order)), new V3(sc[0], sc[1], sc[2]));
}

/** Signed distance to an oriented, rounded box given its kit matrix (for AO occluders). */
export function boxOcc(m, w, h, d, r = 0.0, yBase = true) {
  const inv = m.clone().invert(), v = new V3();
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r, oy = yBase ? h / 2 : 0;
  return (x, y, z) => {
    v.set(x, y, z).applyMatrix4(inv);
    const qx = Math.abs(v.x) - hx, qy = Math.abs(v.y - oy) - hy, qz = Math.abs(v.z) - hz;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
  };
}

// ---- signed-distance sculpting on top of props-a's sdf kit (src/props/geom/util.js) ----------
import { sdfMesh } from '../util.js';
export * as SD from '../util.js';

/**
 * Surface noise that is only evaluated near the surface: far grid points keep the plain distance,
 * which keeps meshing fast when the noise is a multi-octave fbm.
 */
export function nearDisp(shape, f, pad = 0.03) {
  return {
    d: (x, y, z) => { const d = shape.d(x, y, z); return Math.abs(d) > pad * 2 ? d : d - f(x, y, z); },
    box: [[shape.box[0][0] - pad, shape.box[0][1] - pad, shape.box[0][2] - pad], [shape.box[1][0] + pad, shape.box[1][1] + pad, shape.box[1][2] + pad]],
  };
}

/** Mesh a shape into a kit slot and register it as an exact AO occluder. Returns the geometry's triangle count. */
export function sculpt(kit, slot, shape, cell, o = {}) {
  const g = meshSDF(shape, { cell, clipY: o.clipY, project: o.project ?? 1 });
  const id = o.id || kit.newId();
  if (o.occ !== false) kit.occ(shape.d, id, true);
  kit.add(slot, g, { ...o, id });
  return g.attributes.position.count / 3;
}

/**
 * Surface nets like props-a's sdfMesh, but narrow-band: the field is first sampled on a grid four
 * cells apart and fine samples are only taken in blocks the surface can reach. Five to ten times
 * faster on prop-sized shapes, which matters because props are built in the browser at load.
 * opts: cell, clipY (keep y >= clipY; the cut face lies on the floor), project (gradient passes).
 */
export function meshSDF(shape, opts = {}) {
  const cell = opts.cell ?? 0.02, B = 4;
  const clipY = opts.clipY;
  const base = shape.d;
  const fd = clipY === undefined ? base : (x, y, z) => Math.max(base(x, y, z), clipY - y);
  const pad = cell * 1.5;
  const bx = [[shape.box[0][0] - pad, shape.box[0][1] - pad, shape.box[0][2] - pad], [shape.box[1][0] + pad, shape.box[1][1] + pad, shape.box[1][2] + pad]];
  if (clipY !== undefined) bx[0][1] = Math.max(bx[0][1], clipY - pad);
  const nbx = Math.max(1, Math.ceil((bx[1][0] - bx[0][0]) / (cell * B))), nby = Math.max(1, Math.ceil((bx[1][1] - bx[0][1]) / (cell * B))), nbz = Math.max(1, Math.ceil((bx[1][2] - bx[0][2]) / (cell * B)));
  const nx = nbx * B + 1, ny = nby * B + 1, nz = nbz * B + 1;
  const ox = bx[0][0], oy = bx[0][1], oz = bx[0][2];
  const idx = (i, j, k) => (k * ny + j) * nx + i;
  const F = new Float32Array(nx * ny * nz).fill(NaN);
  const reach = B * cell * 1.9;
  for (let bk = 0; bk < nbz; bk++) for (let bj = 0; bj < nby; bj++) for (let bi = 0; bi < nbx; bi++) {
    let near = false, sgn = 1;
    for (let c = 0; c < 8; c++) {
      const i = (bi + (c & 1)) * B, j = (bj + ((c >> 1) & 1)) * B, k = (bk + ((c >> 2) & 1)) * B, id = idx(i, j, k);
      if (Number.isNaN(F[id])) F[id] = fd(ox + i * cell, oy + j * cell, oz + k * cell);
      if (Math.abs(F[id]) < reach) near = true;
      if (c === 0) sgn = F[id] < 0 ? -1 : 1;
    }
    const i0 = bi * B, j0 = bj * B, k0 = bk * B;
    for (let k = k0; k <= k0 + B; k++) for (let j = j0; j <= j0 + B; j++) for (let i = i0; i <= i0 + B; i++) {
      const id = idx(i, j, k);
      if (!Number.isNaN(F[id]) && Math.abs(F[id]) !== 1e3) continue;
      if (near) F[id] = fd(ox + i * cell, oy + j * cell, oz + k * cell);
      else if (Number.isNaN(F[id])) F[id] = sgn * 1e3;
    }
  }
  const vid = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cid = (i, j, k) => (k * (ny - 1) + j) * (nx - 1) + i;
  const verts = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { const v = F[idx(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]; cv[c] = v; if (v < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      if ((cv[a] < 0) === (cv[b] < 0)) continue;
      const t = cv[a] / (cv[a] - cv[b]);
      sx += (a & 1) + (((b & 1) - (a & 1)) * t); sy += ((a >> 1) & 1) + ((((b >> 1) & 1) - ((a >> 1) & 1)) * t); sz += ((a >> 2) & 1) + ((((b >> 2) & 1) - ((a >> 2) & 1)) * t); n++;
    }
    vid[cid(i, j, k)] = verts.length / 3;
    verts.push(ox + (i + sx / n) * cell, oy + (j + sy / n) * cell, oz + (k + sz / n) * cell);
  }
  const quads = [];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = F[idx(i, j, k)], b = F[idx(i + 1, j, k)];
    if ((a < 0) === (b < 0)) continue;
    const q = [cid(i, j - 1, k - 1), cid(i, j, k - 1), cid(i, j, k), cid(i, j - 1, k)].map(c => vid[c]);
    if (a < 0) q.reverse();
    quads.push(q);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[idx(i, j, k)], b = F[idx(i, j + 1, k)];
    if ((a < 0) === (b < 0)) continue;
    const q = [cid(i - 1, j, k - 1), cid(i - 1, j, k), cid(i, j, k), cid(i, j, k - 1)].map(c => vid[c]);
    if (a < 0) q.reverse();
    quads.push(q);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[idx(i, j, k)], b = F[idx(i, j, k + 1)];
    if ((a < 0) === (b < 0)) continue;
    const q = [cid(i - 1, j - 1, k), cid(i, j - 1, k), cid(i, j, k), cid(i - 1, j, k)].map(c => vid[c]);
    if (a < 0) q.reverse();
    quads.push(q);
  }
  const e = cell * 0.3;
  const grad = (x, y, z, out) => {
    const gx = fd(x + e, y, z) - fd(x - e, y, z), gy = fd(x, y + e, z) - fd(x, y - e, z), gz = fd(x, y, z + e) - fd(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    out[0] = gx / l; out[1] = gy / l; out[2] = gz / l;
  };
  const gv = [0, 0, 0];
  const passes = opts.project ?? 1;
  for (let p = 0; p < passes; p++) for (let v = 0; v < verts.length; v += 3) {
    const d = fd(verts[v], verts[v + 1], verts[v + 2]);
    if (Math.abs(d) > cell) continue;
    grad(verts[v], verts[v + 1], verts[v + 2], gv);
    verts[v] -= gv[0] * d; verts[v + 1] -= gv[1] * d; verts[v + 2] -= gv[2] * d;
  }
  // normals from the unclipped field, so the floor cut does not bend the shading at the base
  const nrm = new Float32Array(verts.length);
  const gb = (x, y, z) => {
    const gx = base(x + e, y, z) - base(x - e, y, z), gy = base(x, y + e, z) - base(x, y - e, z), gz = base(x, y, z + e) - base(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1; return [gx / l, gy / l, gz / l];
  };
  for (let v = 0; v < verts.length; v += 3) {
    const onFloor = clipY !== undefined && verts[v + 1] < clipY + cell * 0.05 && base(verts[v], verts[v + 1], verts[v + 2]) < -cell * 0.3;
    const g = onFloor ? [0, -1, 0] : gb(verts[v], verts[v + 1], verts[v + 2]);
    nrm[v] = g[0]; nrm[v + 1] = g[1]; nrm[v + 2] = g[2];
  }
  const pos = [], nor = [];
  const d2 = (a, b) => (verts[a * 3] - verts[b * 3]) ** 2 + (verts[a * 3 + 1] - verts[b * 3 + 1]) ** 2 + (verts[a * 3 + 2] - verts[b * 3 + 2]) ** 2;
  const push = (...ids) => { for (const id of ids) { pos.push(verts[id * 3], verts[id * 3 + 1], verts[id * 3 + 2]); nor.push(nrm[id * 3], nrm[id * 3 + 1], nrm[id * 3 + 2]); } };
  for (const q of quads) {
    if (q.some(v => v < 0)) continue;
    // drop the floor cap: it is never seen and only costs triangles
    if (clipY !== undefined && q.every(v => verts[v * 3 + 1] < clipY + 1e-4)) continue;
    if (d2(q[0], q[2]) <= d2(q[1], q[3])) push(q[0], q[2], q[1], q[0], q[3], q[2]);
    else push(q[0], q[3], q[1], q[1], q[3], q[2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

// ---- fast sd primitives (same { d, box } shape format as util.js) ------------------------------
// util.js culls with Math.hypot box distances, which dominated meshing time for unions of 50+
// parts; these use bounding spheres and plain sqrt. Results are the same fields.
const _sph = (box) => {
  const c = [(box[0][0] + box[1][0]) / 2, (box[0][1] + box[1][1]) / 2, (box[0][2] + box[1][2]) / 2];
  return { c, r: Math.sqrt((box[1][0] - c[0]) ** 2 + (box[1][1] - c[1]) ** 2 + (box[1][2] - c[2]) ** 2) };
};
/** Smooth union with bounding-sphere culling. */
export function uni(k, ...shapes) {
  shapes = shapes.flat().filter(Boolean);
  const n = shapes.length, cs = new Float64Array(n * 4), fns = shapes.map(s => s.d);
  let box = [shapes[0].box[0].slice(), shapes[0].box[1].slice()];
  shapes.forEach((s, i) => {
    const b = _sph(s.box); cs[i * 4] = b.c[0]; cs[i * 4 + 1] = b.c[1]; cs[i * 4 + 2] = b.c[2]; cs[i * 4 + 3] = b.r;
    for (let a = 0; a < 3; a++) { box[0][a] = Math.min(box[0][a], s.box[0][a]); box[1][a] = Math.max(box[1][a], s.box[1][a]); }
  });
  return {
    d: (x, y, z) => {
      let d = Infinity;
      for (let i = 0; i < n; i++) {
        if (d !== Infinity) {
          const lim = d + k + cs[i * 4 + 3];
          if (lim <= 0) continue;
          const dx = x - cs[i * 4], dy = y - cs[i * 4 + 1], dz = z - cs[i * 4 + 2];
          if (dx * dx + dy * dy + dz * dz > lim * lim) continue;
          const e = fns[i](x, y, z);
          if (k <= 0) { if (e < d) d = e; } else { const h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; }
        } else d = fns[i](x, y, z);
      }
      return d;
    },
    box,
  };
}
/** Round cone / capsule from a to b. */
export function cap(a, b, ra, rb = ra) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz || 1e-12;
  const m = Math.max(ra, rb);
  return {
    d: (x, y, z) => {
      const px = x - a[0], py = y - a[1], pz = z - a[2];
      let h = (px * bx + py * by + pz * bz) / l2; h = h < 0 ? 0 : h > 1 ? 1 : h;
      const qx = px - bx * h, qy = py - by * h, qz = pz - bz * h;
      return Math.sqrt(qx * qx + qy * qy + qz * qz) - (ra + (rb - ra) * h);
    },
    box: [[Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.min(a[2], b[2]) - m], [Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, Math.max(a[2], b[2]) + m]],
  };
}
/** Ellipsoid (approximate distance). */
export function ell(c, rad) {
  const [a, b, e] = rad, mn = Math.min(a, b, e);
  return {
    d: (x, y, z) => {
      const px = (x - c[0]) / a, py = (y - c[1]) / b, pz = (z - c[2]) / e;
      const k0 = Math.sqrt(px * px + py * py + pz * pz), qx = px / a, qy = py / b, qz = pz / e;
      const k1 = Math.sqrt(qx * qx + qy * qy + qz * qz);
      return k1 < 1e-9 ? -mn : k0 * (k0 - 1) / k1;
    },
    box: [[c[0] - a, c[1] - b, c[2] - e], [c[0] + a, c[1] + b, c[2] + e]],
  };
}
/** Sphere. */
export function sph(c, r) {
  return { d: (x, y, z) => { const dx = x - c[0], dy = y - c[1], dz = z - c[2]; return Math.sqrt(dx * dx + dy * dy + dz * dz) - r; }, box: [[c[0] - r, c[1] - r, c[2] - r], [c[0] + r, c[1] + r, c[2] + r]] };
}
/** Subtract b from a with smooth edge k; b is only evaluated near its bounds. */
export function sub(a, b, k = 0) {
  const s = _sph(b.box);
  return {
    d: (x, y, z) => {
      const da = a.d(x, y, z);
      const dx = x - s.c[0], dy = y - s.c[1], dz = z - s.c[2], lim = Math.max(0, -da) + k + s.r;
      if (dx * dx + dy * dy + dz * dz > lim * lim) return da;
      const db = -b.d(x, y, z);
      if (k <= 0) return Math.max(da, db);
      const h = Math.max(k - Math.abs(da - db), 0) / k; return Math.max(da, db) + h * h * k * 0.25;
    },
    box: a.box,
  };
}
/** Intersection with smooth edge k. */
export function isect(a, b, k = 0) {
  return {
    d: (x, y, z) => {
      const da = a.d(x, y, z), db = b.d(x, y, z);
      if (k <= 0) return Math.max(da, db);
      const h = Math.max(k - Math.abs(da - db), 0) / k; return Math.max(da, db) + h * h * k * 0.25;
    },
    box: a.box,
  };
}

/** Rigid transform plus uniform scale of an sd shape (scale keeps it a true distance field). */
export function xfs(shape, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1, order = 'YXZ' } = {}) {
  const m = new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, order)), new V3(s, s, s));
  const e = m.clone().invert().elements;
  const b = new THREE.Box3(new V3(...shape.box[0]), new V3(...shape.box[1])).applyMatrix4(m);
  const f = shape.d;
  return {
    d: (px, py, pz) => f(e[0] * px + e[4] * py + e[8] * pz + e[12], e[1] * px + e[5] * py + e[9] * pz + e[13], e[2] * px + e[6] * py + e[10] * pz + e[14]) * s,
    box: [b.min.toArray(), b.max.toArray()],
  };
}

/**
 * Surface of revolution with an angle-dependent offset: profile = [[r, y], ...] from the axis
 * outwards, mod(a, t, r, y) -> [dr, dy] where t runs 0..1 along the profile. Smooth normals.
 */
export function revolve(profile, seg, mod = null) {
  const rings = [];
  for (let j = 0; j < profile.length; j++) {
    const [r, y] = profile[j], t = j / (profile.length - 1), ring = [];
    for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2;
      const d = mod ? mod(a, t, r, y) : [0, 0];
      ring.push(new V3(Math.cos(a) * (r + d[0]), y + d[1], Math.sin(a) * (r + d[0])));
    }
    rings.push(ring);
  }
  return ringMesh(rings, { capTop: false, capBottom: false });
}
