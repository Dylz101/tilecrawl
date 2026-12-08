// Geometry helpers shared by the structural profiles. All output is non-indexed BufferGeometry with
// position, normal and uv so that any two pieces can be merged.
import * as THREE from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const UV_PER_INCH = 0.5;   // tileable slots: 1 UV unit = 2 inches

/** Ensure non-indexed with position/normal/uv only (plus color when keepColor). */
export function clean(g, keepColor = false) {
  let out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) {
    if (name === 'position' || name === 'normal' || name === 'uv' || (keepColor && name === 'color')) continue;
    out.deleteAttribute(name);
  }
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) boxUV(out);
  return out;
}

/**
 * Box-project UVs per triangle from its face normal, in the geometry's own frame, at 1 UV = 2 in.
 * Keeping pieces in world-aligned local frames means neighbouring pieces continue the texture.
 */
export function boxUV(g, scale = UV_PER_INCH, off = [0, 0, 0]) {
  const p = g.attributes.position, n = p.count;
  const uv = new Float32Array(n * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let t = 0; t < n; t += 3) {
    a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1); c.fromBufferAttribute(p, t + 2);
    nn.subVectors(c, b).cross(b.clone().sub(a)).negate();
    const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z);
    for (let k = 0; k < 3; k++) {
      const x = p.getX(t + k) + off[0], y = p.getY(t + k) + off[1], z = p.getZ(t + k) + off[2];
      let u, v;
      if (ay >= ax && ay >= az) { u = x; v = z; }
      else if (ax >= az) { u = nn.x > 0 ? -z : z; v = y; }
      else { u = nn.z > 0 ? x : -x; v = y; }
      uv[(t + k) * 2] = u * scale; uv[(t + k) * 2 + 1] = v * scale;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Axis-aligned box with chamfered edges (convex hull of the chamfer points), flat-shaded, box UVs. */
export function chamferBox(x0, x1, y0, y1, z0, z1, c = 0.03, uvOff) {
  c = Math.max(0.001, Math.min(c, (x1 - x0) / 2.2, (y1 - y0) / 2.2, (z1 - z0) / 2.2));
  const pts = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
    const sx = x === x0 ? 1 : -1, sy = y === y0 ? 1 : -1, sz = z === z0 ? 1 : -1;
    pts.push(new THREE.Vector3(x + sx * c, y, z + sz * c));
    pts.push(new THREE.Vector3(x, y + sy * c, z + sz * c));
    pts.push(new THREE.Vector3(x + sx * c, y + sy * c, z));
  }
  const g = new ConvexGeometry(pts);
  return boxUV(clean(g), UV_PER_INCH, uvOff);
}

/** Plain box (no chamfer), non-indexed, box UVs. */
export function box(x0, x1, y0, y1, z0, z1, uvOff) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return boxUV(clean(g), UV_PER_INCH, uvOff);
}

/** Cylinder between two heights, non-indexed, box UVs. */
export function cylinder(r, y0, y1, seg = 8, x = 0, z = 0) {
  const g = new THREE.CylinderGeometry(r, r, y1 - y0, seg, 1);
  g.translate(x, (y0 + y1) / 2, z);
  return boxUV(clean(g));
}

/** Apply a transform {x,y,z, rx,ry,rz} in place. */
export function xf(g, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));
  g.applyMatrix4(m);
  return g;
}

export function merge(list) {
  const gs = list.filter(Boolean).map(g => clean(g));
  if (!gs.length) return null;
  if (gs.length === 1) return gs[0];
  const m = mergeGeometries(gs, false);
  for (const g of gs) g.dispose();
  return m;
}

export function triCount(g) {
  if (!g) return 0;
  return (g.index ? g.index.count : g.attributes.position.count) / 3;
}

/**
 * Grid surface builder: verts(i, j) -> [x, y, z, u, v] for i in 0..nu, j in 0..nv. `flip` reverses the
 * winding. Returns an indexed geometry with smooth normals, ready for clean().
 */
export function gridSurface(nu, nv, verts, flip = false) {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3), uv = new Float32Array((nu + 1) * (nv + 1) * 2);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const k = j * (nu + 1) + i, r = verts(i, j);
    pos[k * 3] = r[0]; pos[k * 3 + 1] = r[1]; pos[k * 3 + 2] = r[2];
    uv[k * 2] = r[3]; uv[k * 2 + 1] = r[4];
  }
  const idx = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    if (!flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Extrude a 2D outline (x, y) along z from z0 to z1, with box UVs. */
export function extrudeOutline(points, holes, z0, z1, bevel = 0) {
  const shape = new THREE.Shape(points.map(p => new THREE.Vector2(p[0], p[1])));
  for (const h of holes || []) shape.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: z1 - z0 - 2 * bevel, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 14,
  });
  g.translate(0, 0, z0 + bevel);
  return boxUV(clean(g));
}

/**
 * Box textured from one atlas cell at true scale (2 inches per cell): faces are split into 2 inch
 * bands in y so tall pieces repeat the cell instead of stretching it, and each face samples the
 * middle of the cell so its width never runs into the cell's border mortar. No bottom face.
 */
export function atlasBox(surface, variant, x0, x1, y0, y1, z0, z1, { top = true, yBase = 0 } = {}) {
  const r = surface.uvRect(variant), du = r.u1 - r.u0, dv = r.v1 - r.v0;
  const pos = [], nor = [], uv = [];
  const U = (u, v) => [r.u0 + Math.min(1, Math.max(0, u)) * du, r.v0 + Math.min(1, Math.max(0, v)) * dv];
  const quad = (a, b, c, d, n, ua, ub, uc, ud) => {
    for (const [p, t] of [[a, ua], [b, ub], [c, uc], [a, ua], [c, uc], [d, ud]]) { pos.push(...p); nor.push(...n); uv.push(...t); }
  };
  // sides: [start corner, end corner, outward normal]
  const sides = [
    [[x0, z1], [x1, z1], [0, 0, 1]], [[x1, z1], [x1, z0], [1, 0, 0]],
    [[x1, z0], [x0, z0], [0, 0, -1]], [[x0, z0], [x0, z1], [-1, 0, 0]],
  ];
  const bands = [];
  for (let b = Math.floor((y0 - yBase) / 2) * 2 + yBase; b < y1; b += 2) bands.push([Math.max(y0, b), Math.min(y1, b + 2), b]);
  for (const [[ax, az], [bx, bz], n] of sides) {
    const len = Math.hypot(bx - ax, bz - az), uA = 0.5 - len / 4, uB = 0.5 + len / 4;
    for (const [ya, yb, b] of bands) {
      const va = (ya - b) / 2, vb = (yb - b) / 2;
      quad([ax, ya, az], [bx, ya, bz], [bx, yb, bz], [ax, yb, az], n, U(uA, va), U(uB, va), U(uB, vb), U(uA, vb));
    }
  }
  if (top) {
    const w = x1 - x0, d = z1 - z0;
    const ua = 0.5 - w / 4, ub = 0.5 + w / 4, va = 0.5 - d / 4, vb = 0.5 + d / 4;
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], U(ua, va), U(ub, va), U(ub, vb), U(ua, vb));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
