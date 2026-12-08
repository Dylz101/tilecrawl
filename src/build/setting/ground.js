// Meshes for the rock top: the fine lattice (rock cells only, with skirts down inside the walls)
// and the coarse apron. Non-indexed so steep faces (cutting sides, fissure walls, level changes)
// can take a side projection of the texture instead of a stretched top-down one.
import * as THREE from 'three';
import { SKIRT_Y } from './field.js';
import { GROUND_UV } from './material.js';

/** Growable float arrays for one merged mesh with position, normal, uv and aSink. */
export function makeAccum() {
  // every setting mesh carries a colour (white unless painted): the ground material uses vertex colours
  // and a blend weight aMix (0 = bare surface, 1 = broken surface) for the two-surface ground material
  const P = [], N = [], U = [], K = [], C = [], X = [];
  return {
    P, N, U, K, C, X,
    vert(x, y, z, nx, ny, nz, u, v, k, c, mx = 0) { P.push(x, y, z); N.push(nx, ny, nz); U.push(u, v); K.push(k); if (c) C.push(c[0], c[1], c[2]); else C.push(1, 1, 1); X.push(mx); },
    get count() { return P.length / 3; },
    /** Append a geometry (non-indexed or indexed) transformed by matrix m, every vertex sinking by `sink`. */
    addGeometry(g, m, sink, uvScale = 1, color = null, mix = 0) {
      const su = Array.isArray(uvScale) ? uvScale[0] : uvScale, sv = Array.isArray(uvScale) ? uvScale[1] : uvScale;
      const src = g.index ? g.toNonIndexed() : g;
      const p = src.attributes.position, n = src.attributes.normal, uv = src.attributes.uv;
      const v = new THREE.Vector3(), nn = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m);
        nn.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
        P.push(v.x, v.y, v.z); N.push(nn.x, nn.y, nn.z);
        U.push(uv ? uv.getX(i) * su : 0, uv ? uv.getY(i) * sv : 0); K.push(typeof sink === 'function' ? sink(v.x, v.y, v.z) : sink);
        if (typeof color === 'function') { const c = color(v.x, v.y, v.z); C.push(c[0], c[1], c[2]); } else if (color) C.push(color[0], color[1], color[2]); else C.push(1, 1, 1);
        X.push(mix);
      }
      if (src !== g) src.dispose();
    },
    build() {
      if (!P.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      g.setAttribute('aSink', new THREE.Float32BufferAttribute(K, 1));
      g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      g.setAttribute('aMix', new THREE.Float32BufferAttribute(X, 1));
      g.computeBoundingSphere();
      return g;
    },
  };
}

/** Emit one triangle with lattice normals; steep triangles take a side projection. */
function tri(acc, a, b, c) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
  const l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
  const side = Math.abs(fy) < 0.6;
  for (const p of [a, b, c]) {
    let u, v;
    if (!side) { u = p[0] * GROUND_UV; v = p[2] * GROUND_UV; }
    else if (Math.abs(fx) > Math.abs(fz)) { u = (fx > 0 ? -p[2] : p[2]) * GROUND_UV; v = p[1] * GROUND_UV; }
    else { u = (fz > 0 ? p[0] : -p[0]) * GROUND_UV; v = p[1] * GROUND_UV; }
    acc.vert(p[0], p[1], p[2], p[3], p[4], p[5], u, v, p[6], p[7], p[8]);
  }
}

const DARK = [0.35, 0.35, 0.35];
function latticeTint(F, L) {
  const out = new Array((L.nx + 1) * (L.nz + 1));
  for (let j = 0; j <= L.nz; j++) for (let i = 0; i <= L.nx; i++) {
    const k = j * (L.nx + 1) + i;
    out[k] = F.tintAt(L.x0 + i * L.s, L.z0 + j * L.s, L.H[k], L.B[k]);
  }
  return out;
}

/** Blend weight of the broken surface per lattice vertex (field.mixAt), with the local slope. */
function latticeMix(F, L) {
  const n = L.nx + 1, out = new Float32Array(n * (L.nz + 1));
  for (let j = 0; j <= L.nz; j++) for (let i = 0; i <= L.nx; i++) {
    const k = j * n + i;
    const dx = (L.H[j * n + Math.min(L.nx, i + 1)] - L.H[j * n + Math.max(0, i - 1)]) / (2 * L.s);
    const dz = (L.H[Math.min(L.nz, j + 1) * n + i] - L.H[Math.max(0, j - 1) * n + i]) / (2 * L.s);
    out[k] = F.mixAt(L.x0 + i * L.s, L.z0 + j * L.s, L.H[k], L.B[k], Math.hypot(dx, dz));
  }
  return out;
}

function latticeNormals(H, nx, nz, s) {
  const out = new Float32Array((nx + 1) * (nz + 1) * 3);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const k = j * (nx + 1) + i;
    const hl = H[j * (nx + 1) + Math.max(0, i - 1)], hr = H[j * (nx + 1) + Math.min(nx, i + 1)];
    const hd = H[Math.max(0, j - 1) * (nx + 1) + i], hu = H[Math.min(nz, j + 1) * (nx + 1) + i];
    const dx = (hr - hl) / (s * ((i > 0 && i < nx) ? 2 : 1)), dz = (hu - hd) / (s * ((j > 0 && j < nz) ? 2 : 1));
    const l = Math.hypot(dx, 1, dz);
    out[k * 3] = -dx / l; out[k * 3 + 1] = 1 / l; out[k * 3 + 2] = -dz / l;
  }
  return out;
}

/**
 * @param {object} F field from makeField
 * @returns {{ inner: THREE.BufferGeometry, outer: THREE.BufferGeometry }}
 */
export function buildGroundGeometry(F) {
  const res = {};
  // ---- inner: rock cells and the skirts where rock meets a wall ----
  {
    const L = F.inner, n = L.nx + 1, nrm = latticeNormals(L.H, L.nx, L.nz, L.s), tint = latticeTint(F, L), mixw = latticeMix(F, L);
    const acc = makeAccum();
    const V = (i, j) => {
      const k = j * n + i, x = L.x0 + i * L.s, z = L.z0 + j * L.s, h = L.H[k];
      return [x, h, z, nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2], Math.max(0, h - F.cutTarget(x, z, h, L.B[k])), tint[k], mixw[k]];
    };
    const rockAt = (i, j) => i >= 0 && j >= 0 && i < L.nx && j < L.nz ? L.rock[j * L.nx + i] : 1;
    for (let j = 0; j < L.nz; j++) for (let i = 0; i < L.nx; i++) {
      if (!L.rock[j * L.nx + i]) continue;
      const a = V(i, j), b = V(i + 1, j), c = V(i, j + 1), d = V(i + 1, j + 1);
      // split along the shorter diagonal in height so ridges and fissures stay crisp
      if (Math.abs(a[1] - d[1]) < Math.abs(b[1] - c[1])) { tri(acc, a, c, d); tri(acc, a, d, b); }
      else { tri(acc, a, c, b); tri(acc, b, c, d); }
      // skirts: vertical faces down from the edge shared with a non-rock cell, facing that cell
      const skirt = (p, q, nx, nz) => {
        const pb = [p[0], SKIRT_Y, p[2], nx, 0, nz, p[6], DARK, 1], qb = [q[0], SKIRT_Y, q[2], nx, 0, nz, q[6], DARK, 1];
        const pt = [p[0], p[1], p[2], nx, 0, nz, p[6], p[7], p[8]], qt = [q[0], q[1], q[2], nx, 0, nz, q[6], q[7], q[8]];
        tri(acc, pt, pb, qb); tri(acc, pt, qb, qt);
      };
      if (!rockAt(i, j - 1)) skirt(b, a, 0, -1);
      if (!rockAt(i, j + 1)) skirt(c, d, 0, 1);
      if (!rockAt(i - 1, j)) skirt(a, c, -1, 0);
      if (!rockAt(i + 1, j)) skirt(d, b, 1, 0);
    }
    res.inner = acc.build();
  }
  // ---- outer apron ----
  {
    const L = F.outer, n = L.nx + 1, nrm = latticeNormals(L.H, L.nx, L.nz, L.s), tint = latticeTint(F, L), mixw = latticeMix(F, L);
    const acc = makeAccum();
    const V = (i, j) => {
      const k = j * n + i, x = L.x0 + i * L.s, z = L.z0 + j * L.s, h = L.H[k];
      return [x, h, z, nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2], Math.max(0, h - F.cutTarget(x, z, h, L.B[k])), tint[k], mixw[k]];
    };
    for (let j = 0; j < L.nz; j++) for (let i = 0; i < L.nx; i++) {
      if (!L.cell(i, j)) continue;
      const a = V(i, j), b = V(i + 1, j), c = V(i, j + 1), d = V(i + 1, j + 1);
      if (Math.abs(a[1] - d[1]) < Math.abs(b[1] - c[1])) { tri(acc, a, c, d); tri(acc, a, d, b); }
      else { tri(acc, a, c, b); tri(acc, b, c, d); }
    }
    res.outer = acc.build();
  }
  return res;
}
