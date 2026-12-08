// Displaced 2 x 2 inch face built from a Surface's height field. Builders reuse it for floor
// tops and (rotated) wall faces so the silhouette, the cast shadows and the texture agree.
import * as THREE from 'three';

/**
 * Horizontal face centred on the origin, base plane at y = 0, displaced upward by
 * surface.heightAt(variant, u, v). u runs along +x, v along -z (so rotating the face +90 degrees
 * about X stands it up as a +z-facing wall with v pointing up). UVs lie inside uvRect(variant).
 * opts.rim adds a short skirt hanging below the edge so no gap shows against neighbouring
 * geometry; opts.skirt is its depth in inches. opts.normals: 'surface' (from the height field,
 * default) or 'flat' (straight up, leaving all slope shading to the normal map).
 */
export function makeReliefGeometry(surface, variant, { size = 2, segments = 24, rim = true, skirt = 0.1, normals = 'surface' } = {}) {
  const n = Math.max(1, segments | 0);
  const r = surface.uvRect(variant);
  const du = r.u1 - r.u0, dv = r.v1 - r.v0;
  const sx = Array.isArray(size) ? size[0] : size, sz = Array.isArray(size) ? size[1] : size;
  // Displace by a low-passed height: a mesh this coarse cannot follow a 0.03" mortar gap and
  // would alias it into shards. The mesh carries stone heights, tilts and the rim; the normal
  // map carries the gaps and grain.
  const f = 0.3 / n;
  const Hs = (u, v) => {
    let acc = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const w = (a ? 1 : 2) * (b ? 1 : 2);
      acc += w * surface.heightAt(variant, Math.min(1, Math.max(0, u + a * f)), Math.min(1, Math.max(0, v + b * f)));
    }
    return acc / 16;
  };
  const hv = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) hv[j * (n + 1) + i] = Hs(i / n, j / n);
  const pos = [], nor = [], uv = [], idx = [];
  for (let j = 0; j <= n; j++) {
    const v = j / n;
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      pos.push((u - 0.5) * sx, hv[j * (n + 1) + i], (0.5 - v) * sz);
      if (normals === 'flat') nor.push(0, 1, 0);
      else {
        const i0 = Math.max(0, i - 1), i1 = Math.min(n, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(n, j + 1);
        const gx = (hv[j * (n + 1) + i1] - hv[j * (n + 1) + i0]) / ((i1 - i0) / n * sx);
        const gv = (hv[j1 * (n + 1) + i] - hv[j0 * (n + 1) + i]) / ((j1 - j0) / n * sz);
        // z runs opposite to v, so dh/dz = -dh/dv
        const nx = -gx, ny = 1, nz = gv;
        const l = Math.hypot(nx, ny, nz);
        nor.push(nx / l, ny / l, nz / l);
      }
      uv.push(r.u0 + u * du, r.v0 + v * dv);
    }
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  if (rim) {
    // each edge: walk its top vertices, add a twin below, stitch quads facing outward
    const edges = [
      { list: Array.from({ length: n + 1 }, (_, i) => i), out: [0, 0, 1] },                          // v = 0 (z = +sz/2)
      { list: Array.from({ length: n + 1 }, (_, i) => n * (n + 1) + (n - i)), out: [0, 0, -1] },      // v = 1
      { list: Array.from({ length: n + 1 }, (_, j) => (n - j) * (n + 1)), out: [-1, 0, 0] },          // u = 0
      { list: Array.from({ length: n + 1 }, (_, j) => j * (n + 1) + n), out: [1, 0, 0] },             // u = 1
    ];
    for (const E of edges) {
      const start = pos.length / 3;
      for (const t of E.list) {
        pos.push(pos[t * 3], pos[t * 3 + 1], pos[t * 3 + 2]); nor.push(...E.out); uv.push(uv[t * 2], uv[t * 2 + 1]);
        pos.push(pos[t * 3], -skirt, pos[t * 3 + 2]); nor.push(...E.out); uv.push(uv[t * 2], uv[t * 2 + 1]);
      }
      for (let q = 0; q < n; q++) {
        const a = start + q * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, b, c, c, b, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
