// Surface nets over the rock field, chunk by chunk (pure: typed arrays out). One vertex per cell that
// the surface crosses, placed at the mean of its edge crossings; one quad per crossed grid edge;
// normals from the field gradient, so neighbouring chunks share positions and normals exactly.
import { density } from './field.js';

/**
 * Mesh plan samples [i0, i1) x [k0, k1) (cells), full height.
 * @returns {{ pos: Float32Array, nor: Float32Array, idx: Uint32Array, sink: Float32Array } | null}
 */
export function meshChunk(F, i0, i1, k0, k1, sinkOf) {
  const { h, x0, z0, nx, nz, yMin, yMax } = F;
  const ny = Math.ceil((yMax - yMin) / h) + 1;
  // samples with one extra ring for gradients
  const si0 = Math.max(0, i0 - 1), si1 = Math.min(nx - 1, i1 + 1), sk0 = Math.max(0, k0 - 1), sk1 = Math.min(nz - 1, k1 + 1);
  const SX = si1 - si0 + 1, SZ = sk1 - sk0 + 1;
  const V = new Float32Array(SX * SZ * ny);
  const act = new Uint8Array(SX * SZ);   // column holds any rock sample
  let any = false;
  const sdMax = 0.42 + 4.5;
  for (let k = sk0; k <= sk1; k++) for (let i = si0; i <= si1; i++) {
    const q = k * nx + i, x = x0 + i * h, z = z0 + k * h;
    const col = ((k - sk0) * SX + (i - si0)) * ny;
    const sd = F.sd[q];
    if (sd < -0.75 || sd > sdMax) { for (let j = 0; j < ny; j++) V[col + j] = -1; continue; }
    // the crest falls 2.3 per inch on the void side: past it the column is empty
    const topT = F.crest[q] - 2.3 * Math.max(0, sd - 0.42);
    if (topT + 0.5 < yMin) { for (let j = 0; j < ny; j++) V[col + j] = -1; continue; }
    const yTop = Math.min(F.crest[q], topT) + 0.4;
    // deep inside the rock the noise cannot reach the surface: a bound stands in for the field there
    const pLo = sd + F.wander[q] - F.amp;
    const deep = pLo > 0.25;
    for (let j = 0; j < ny; j++) {
      const y = yMin + j * h;
      if (y > yTop) V[col + j] = -1;
      else if (deep && y > yMin + 0.35 && y < topT - 0.55) V[col + j] = Math.min(pLo, topT - y, y - yMin);
      else V[col + j] = density(F, q, x, y, z);
      if (V[col + j] > 0) act[(k - sk0) * SX + (i - si0)] = 1;
    }
    any = true;
  }
  if (!any) return null;
  const at = (i, j, k) => V[((k - sk0) * SX + (i - si0)) * ny + j];
  const A = (i, k) => (i < si0 || i > si1 || k < sk0 || k > sk1) ? 0 : act[(k - sk0) * SX + (i - si0)];
  // a column group with no rock and no air next to rock has nothing to mesh
  const live = (i, k) => A(i, k) | A(i + 1, k) | A(i, k + 1) | A(i + 1, k + 1);
  const EA = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3], EB = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7];
  // vertices
  // vertex cells include one ring below the chunk so edges on its low border find all four cells
  const ci0 = Math.max(0, i0 - 1), ck0 = Math.max(0, k0 - 1);
  const vid = new Int32Array((i1 - ci0) * (k1 - ck0) * (ny - 1)).fill(-1);
  const pos = [], nor = [], sink = [];
  const cid = (i, j, k) => ((k - ck0) * (i1 - ci0) + (i - ci0)) * (ny - 1) + j;
  const cx = new Float32Array(8);
  for (let k = ck0; k < k1; k++) for (let i = ci0; i < i1; i++) {
    if (i + 1 >= nx || k + 1 >= nz || !live(i, k)) continue;
    for (let j = 0; j < ny - 1; j++) {
      let m = 0;
      for (let c = 0; c < 8; c++) { const v = at(i + (c & 1), j + ((c >> 2) & 1), k + ((c >> 1) & 1)); cx[c] = v; if (v > 0) m |= 1 << c; }
      if (m === 0 || m === 255) continue;
      let px = 0, py = 0, pz = 0, n = 0;
      for (let e = 0; e < 12; e++) {
        const a = EA[e], b = EB[e];
        const va = cx[a], vb = cx[b];
        if ((va > 0) === (vb > 0)) continue;
        const t = va / (va - vb);
        const ax = a & 1, ay = (a >> 2) & 1, az = (a >> 1) & 1, bx = b & 1, by = (b >> 2) & 1, bz = (b >> 1) & 1;
        px += ax + (bx - ax) * t; py += ay + (by - ay) * t; pz += az + (bz - az) * t; n++;
      }
      px /= n; py /= n; pz /= n;
      // gradient by trilinear interpolation of corner differences
      const gx = (cx[1] - cx[0]) * (1 - py) * (1 - pz) + (cx[3] - cx[2]) * (1 - py) * pz + (cx[5] - cx[4]) * py * (1 - pz) + (cx[7] - cx[6]) * py * pz;
      const gy = (cx[4] - cx[0]) * (1 - px) * (1 - pz) + (cx[5] - cx[1]) * px * (1 - pz) + (cx[6] - cx[2]) * (1 - px) * pz + (cx[7] - cx[3]) * px * pz;
      const gz = (cx[2] - cx[0]) * (1 - px) * (1 - py) + (cx[3] - cx[1]) * px * (1 - py) + (cx[6] - cx[4]) * (1 - px) * py + (cx[7] - cx[5]) * px * py;
      const l = Math.hypot(gx, gy, gz) || 1;
      const X = x0 + (i + px) * h, Y = yMin + (j + py) * h, Z = z0 + (k + pz) * h;
      vid[cid(i, j, k)] = pos.length / 3;
      pos.push(X, Y, Z); nor.push(-gx / l, -gy / l, -gz / l);
      sink.push(sinkOf(F, k * nx + i, Y));
    }
  }
  if (!pos.length) return null;
  // quads: for each grid edge with a sign change, the four cells around it (only cells of this chunk)
  const idx = [];
  const C = (i, j, k) => (i < ci0 || i >= i1 || k < ck0 || k >= k1 || j < 0 || j >= ny - 1) ? -1 : vid[cid(i, j, k)];
  // winding taken from the field normals (robust whatever the edge orientation)
  const tri = (a, b, c) => {
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    const s = fx * (nor[a * 3] + nor[b * 3] + nor[c * 3]) + fy * (nor[a * 3 + 1] + nor[b * 3 + 1] + nor[c * 3 + 1]) + fz * (nor[a * 3 + 2] + nor[b * 3 + 2] + nor[c * 3 + 2]);
    if (s >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  const quad = (a, b, c, d) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    tri(a, b, c); tri(a, c, d);
  };
  for (let k = k0; k < k1; k++) for (let i = i0; i < i1; i++) {
    if (!(A(i, k) | A(i + 1, k) | A(i, k + 1))) continue;
    for (let j = 0; j < ny - 1; j++) {
    const v0 = at(i, j, k);
    // x edge from (i,j,k) to (i+1,j,k): cells (i, j-1..j, k-1..k)
    if (i + 1 < nx) { const v1 = at(i + 1, j, k); if ((v0 > 0) !== (v1 > 0)) quad(C(i, j - 1, k - 1), C(i, j, k - 1), C(i, j, k), C(i, j - 1, k), v0 > 0); }
    if (j + 1 < ny) { const v1 = at(i, j + 1, k); if ((v0 > 0) !== (v1 > 0)) quad(C(i - 1, j, k - 1), C(i, j, k - 1), C(i, j, k), C(i - 1, j, k), v1 > 0); }
    if (k + 1 < nz) { const v1 = at(i, j, k + 1); if ((v0 > 0) !== (v1 > 0)) quad(C(i - 1, j - 1, k), C(i, j - 1, k), C(i, j, k), C(i - 1, j, k), v0 > 0); }
    }
  }
  if (!idx.length) return null;
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint32Array(idx), sink: new Float32Array(sink) };
}
