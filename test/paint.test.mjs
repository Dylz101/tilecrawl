// Paint pipeline tests (pure part, runs in Node): determinism, variant difference, sanity of
// every array, tiling of the generic slots, and measured generation time.
//   node test/paint.test.mjs           full run (every recipe, timings)
//   node test/paint.test.mjs --quick   determinism and sanity on a subset
import assert from 'node:assert/strict';
import { generateSurface, generateDetailTexture, RECIPES, STYLE_IDS, STRUCT_SLOTS, GENERIC_SLOTS, getRecipe } from '../src/paint/index.js';
import { makeRng } from '../src/paint/noise.js';
import { makeGrid, makeShared, sculptCell, deriveMaps } from '../src/paint/sculpt.js';
import { paintCell } from '../src/paint/paint.js';
import { generateCells, assembleSurface, surfaceLayout } from '../src/paint/index.js';
import { createPool } from '../src/paint/pool.js';
import { Worker } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';

const quick = process.argv.includes('--quick');
const now = () => Number(process.hrtime.bigint()) / 1e6;
let failures = 0;
function test(name, fn) {
  try { fn(); console.log(`ok   ${name}`); }
  catch (e) { failures++; console.log(`FAIL ${name}\n     ${e.message}`); }
}

const sameBytes = (a, b) => {
  if (!a && !b) return true;
  if (!a || !b || a.length !== b.length) return false;
  const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};

function cellPixels(s, v, arr = s.albedo) {
  const C = s.cell, g = s.gutter, span = C + 2 * g;
  const ox = (v % s.cols) * span + g, oy = Math.floor(v / s.cols) * span + g;
  const out = new Float32Array(C * C * 3);
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const si = ((oy + y) * s.width + ox + x) * 4, di = (y * C + x) * 3;
    out[di] = arr[si]; out[di + 1] = arr[si + 1]; out[di + 2] = arr[si + 2];
  }
  return out;
}
const meanAbs = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };

const ids = quick ? ['dungeon.floor', 'tomb.wall', 'lava.floor', 'wood'] : Object.keys(RECIPES);

test('determinism: same recipe, seed and options give byte-identical arrays', () => {
  for (const id of quick ? ids : ['dungeon.floor', 'sewer.wall', 'lava.floor', 'ice.wall', 'tomb.wall', 'cavern.floor', 'iron', 'cloth']) {
    const a = generateSurface(id, { seed: 'det-1' }), b = generateSurface(id, { seed: 'det-1' });
    for (const k of ['albedo', 'normal', 'orm', 'emissive', 'height']) assert.ok(sameBytes(a[k], b[k]), `${id}.${k} differs between runs`);
    const c = generateSurface(id, { seed: 'det-2' });
    assert.ok(!sameBytes(a.albedo, c.albedo), `${id}: a different seed must change the albedo`);
  }
  const d1 = generateDetailTexture(128), d2 = generateDetailTexture(128);
  assert.ok(sameBytes(d1.data, d2.data), 'detail texture not deterministic');
});

const surfaces = {};
const timing = {};
test('every recipe generates; arrays are sized, finite and in range', () => {
  for (const id of ids) {
    const t0 = now();
    const s = generateSurface(id);
    timing[id] = now() - t0;
    surfaces[id] = s;
    const px = s.width * s.heightPx;
    for (const k of ['albedo', 'normal', 'orm']) {
      assert.ok(s[k] instanceof Uint8ClampedArray, `${id}.${k} type`);
      assert.equal(s[k].length, px * 4, `${id}.${k} length`);
    }
    if (s.emissive) assert.equal(s.emissive.length, px * 4, `${id}.emissive length`);
    assert.ok(s.height instanceof Float32Array && s.height.length === px, `${id}.height`);
    for (let i = 0; i < px; i++) { const h = s.height[i]; if (!(h >= 0 && h <= 1)) throw new Error(`${id}.height[${i}] = ${h}`); }
    assert.ok(Number.isFinite(s.relief) && s.relief > 0, `${id}.relief`);
    // normals are unit length and face outward
    for (let i = 0; i < px; i += 97) {
      const nx = s.normal[i * 4] / 127.5 - 1, ny = s.normal[i * 4 + 1] / 127.5 - 1, nz = s.normal[i * 4 + 2] / 127.5 - 1;
      const l = Math.hypot(nx, ny, nz);
      assert.ok(l > 0.9 && l < 1.1 && nz > 0, `${id} normal ${i} len ${l} nz ${nz}`);
    }
    for (let v = 0; v < s.variants; v++) {
      const r = s.uvRect(v);
      assert.ok(r.u0 >= 0 && r.u1 <= 1 && r.v0 >= 0 && r.v1 <= 1 && r.u1 > r.u0 && r.v1 > r.v0, `${id} uvRect ${v}`);
      for (const [u, w] of [[0, 0], [0.5, 0.5], [1, 1], [0.13, 0.87]]) {
        const h = s.heightAt(v, u, w);
        assert.ok(Number.isFinite(h) && h >= -1e-6 && h <= s.relief + 1e-6, `${id} heightAt ${v} ${u} ${w} = ${h}`);
      }
    }
  }
});

test('structural atlases have at least 8 variants and the variants differ', () => {
  for (const id of ids.filter(i => /\.(floor|wall)$/.test(i))) {
    const s = surfaces[id];
    assert.ok(s.variants >= 8, `${id} has ${s.variants} variants`);
    const cells = Array.from({ length: s.variants }, (_, v) => cellPixels(s, v));
    let minD = Infinity;
    for (let a = 0; a < cells.length; a++) for (let b = a + 1; b < cells.length; b++) minD = Math.min(minD, meanAbs(cells[a], cells[b]));
    assert.ok(minD > 6, `${id}: two variants are too alike (mean abs diff ${minD.toFixed(2)} / 255)`);
  }
});

test('generic and tileable slots wrap seamlessly in both directions (exact)', () => {
  // Paint a cell over the extended grid and require the column (row) one period apart to be
  // identical in every map: a seam-free wrap by construction, not by eye.
  for (const id of ids.filter(i => !/\.(floor|wall)$/.test(i))) {
    const r = getRecipe(id);
    const C = r.cell, pad = Math.round(C * 0.11), grid = makeGrid(C, pad), E = grid.E;
    assert.ok(surfaces[id].tileable && surfaces[id].gutter === 0, `${id} should be a single tileable cell`);
    const root = makeRng(`tilecrawl|${r.id}`);
    const S = sculptCell(r.sculpt, grid, root.fork('v0').fork('sculpt'), makeShared(root.fork('shared'), r.sculpt), 0);
    const M = deriveMaps(S.h, grid, r.sculpt);
    const P = paintCell(r.paint, r.sculpt, grid, root.fork('v0').fork('paint'), S, M, 0);
    let worst = 0;
    for (let t = pad; t < pad + C; t++) {
      for (const [a, b] of [[t * E + pad, t * E + pad + C], [pad * E + t, (pad + C) * E + t]]) {
        worst = Math.max(worst, Math.abs(S.h[a] - S.h[b]) / r.sculpt.relief, Math.abs(M.cavity[a] - M.cavity[b]));
        for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(P.rgb[a * 3 + c] - P.rgb[b * 3 + c]), Math.abs(M.nrm[a * 3 + c] - M.nrm[b * 3 + c]));
      }
    }
    assert.ok(worst < 2 / 255, `${id}: maps differ by ${worst.toFixed(4)} one period apart`);
  }
});

test('lava carries an emissive map; stone styles do not', () => {
  if (surfaces['lava.floor']) assert.ok(surfaces['lava.floor'].emissive, 'lava.floor emissive');
  if (surfaces['dungeon.floor']) assert.ok(!surfaces['dungeon.floor'].emissive, 'dungeon.floor should not glow');
});

// --- v2: workers, progressive resolution ---------------------------------------------------------
const hashBytes = (arr) => { const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); let h = 2166136261; for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
const surfaceHash = s => ['albedo', 'normal', 'orm', 'emissive', 'height'].map(k => s[k] ? hashBytes(s[k]) : '-').join('.');

async function inWorker(recipeIds, cell) {
  // a real worker isolate running the same core (what src/paint/worker.js does in the browser)
  const url = pathToFileURL(new URL('../src/paint/index.js', import.meta.url).pathname).href;
  const code = `const { parentPort, workerData } = require('worker_threads');
import(${JSON.stringify(url)}).then(m => {
  const out = {};
  for (const id of workerData.ids) {
    const r = JSON.parse(JSON.stringify(m.getRecipe(id)));
    const cells = m.generateCells(r, { cell: workerData.cell, seed: 'w' });
    out[id] = cells;
  }
  parentPort.postMessage(out);
});`;
  const w = new Worker(code, { eval: true, workerData: { ids: recipeIds, cell } });
  const res = await new Promise((resolve, reject) => { w.once('message', resolve); w.once('error', reject); });
  await w.terminate();
  return res;
}

await (async () => {
  const ids2 = ['dungeon.floor', 'sewer.ground', 'ice.wall', 'lava.floor', 'feltcloth'];
  try {
    const fromWorker = await inWorker(ids2, 96);
    test('worker and main-thread surfaces are byte-identical (same recipe, seed, cell)', () => {
      for (const id of ids2) {
        const r = getRecipe(id);
        const a = assembleSurface(r, { cell: 96, seed: 'w' }, fromWorker[id]);
        const b = generateSurface(r, { cell: 96, seed: 'w' });
        assert.equal(surfaceHash(a), surfaceHash(b), `${id}: worker output differs`);
      }
    });
  } catch (e) { failures++; console.log('FAIL worker determinism: ' + e.message); }

  // no Worker global in Node: the pool must fall back to the main thread with identical output
  const pool = createPool(2);
  const r = getRecipe('tomb.wall');
  const cells = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map(v => pool.run(r, { cell: 64, seed: 'p' }, [v])));
  test('pool falls back to the main thread when workers are unavailable, same bytes', () => {
    assert.ok(!pool.usingWorkers && pool.stats.jobsMain === 8, JSON.stringify(pool.stats));
    assert.equal(surfaceHash(assembleSurface(r, { cell: 64, seed: 'p' }, cells.flat())), surfaceHash(generateSurface(r, { cell: 64, seed: 'p' })));
  });
})();

test('atlas uvRect is the same at every resolution (geometry built on the quick pass stays valid)', () => {
  for (const id of ['dungeon.floor', 'cavern.wall']) {
    const lo = surfaceLayout(getRecipe(id), { cell: 128 }), hi = surfaceLayout(getRecipe(id), { cell: 512 });
    assert.equal(lo.g / lo.C, hi.g / hi.C);
    assert.equal(lo.W / lo.C, hi.W / hi.C);
  }
});

test('quick and full resolution agree in layout: same stones, same picked colours', () => {
  for (const id of ['dungeon.floor', 'dungeon.wall', 'tomb.wall', 'cavern.floor', 'sewer.ground', 'ice.floor', 'lava.wall', 'dungeon.ground']) {
    const r = getRecipe(id);
    const sculptAt = (cell) => {
      const L = surfaceLayout(r, { cell });
      const grid = makeGrid(L.C, L.pad);
      const root = makeRng(`tilecrawl|${r.id}`);
      const S = sculptCell(r.sculpt, grid, root.fork('v1').fork('sculpt'), makeShared(root.fork('shared'), r.sculpt), 1);
      const at = (x, y) => { const i = Math.floor((x - grid.x0) / grid.step), j = Math.floor((y - grid.x0) / grid.step); return S.id[j * grid.E + i]; };
      return { at, S, grid };
    };
    const lo = sculptAt(128), hi = sculptAt(r.atlas ? 512 : 384);
    let same = 0, n = 0;
    const pairs = new Map();
    for (let a = 0; a < 40; a++) for (let b = 0; b < 40; b++) {
      const x = 0.025 + a * 0.05, y = 0.025 + b * 0.05;
      const p = lo.at(x, y), q = hi.at(x, y);
      n++; if (p === q) same++;
      if (p >= 0 && p === q) pairs.set(p, (pairs.get(p) || 0) + 1);
    }
    assert.ok(same / n > 0.95, `${id}: only ${(100 * same / n).toFixed(1)} % of sample points land on the same stone`);
    // picked colours are a function of the stone id and the seed: the same stones get the same picks
    const L = surfaceLayout(r, { cell: 128 });
    const loC = generateCells(r, { cell: 128 }, [1])[0], hiC = generateCells(r, { cell: r.atlas ? 512 : 384 }, [1])[0];
    const Lh = surfaceLayout(r, { cell: r.atlas ? 512 : 384 });
    // compare the mean colour of each matched stone (inner pixels) at both resolutions
    const meanOf = (cell, Lx, grid, S) => {
      const sums = new Map();
      for (let j = 0; j < Lx.span; j++) for (let i = 0; i < Lx.span; i++) {
        const k = (j + Lx.pad - Lx.g) * grid.E + (i + Lx.pad - Lx.g);
        const v = S.id[k];
        if (v < 0 || S.dist[k] * grid.step < 0.06) continue;
        const o = (j * Lx.span + i) * 4;
        const e = sums.get(v) || [0, 0, 0, 0];
        e[0] += cell.albedo[o]; e[1] += cell.albedo[o + 1]; e[2] += cell.albedo[o + 2]; e[3]++;
        sums.set(v, e);
      }
      return sums;
    };
    const mLo = meanOf(loC, L, lo.grid, lo.S), mHi = meanOf(hiC, Lh, hi.grid, hi.S);
    let worst = 0, checked = 0;
    for (const [v, e] of mLo) {
      const f = mHi.get(v);
      if (!f || e[3] < 30 || f[3] < 30) continue;
      checked++;
      for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(e[c] / e[3] - f[c] / f[3]));
    }
    assert.ok(checked >= 1, `${id}: no stone to compare`);
    assert.ok(worst < 28, `${id}: a stone's mean colour differs by ${worst.toFixed(1)} / 255 between resolutions`);
  }
});

if (!quick) {
  console.log('\nGeneration time per surface (ms, this machine):');
  for (const id of ids) console.log(`  ${id.padEnd(18)} ${timing[id].toFixed(0).padStart(6)}  ${surfaces[id].width}x${surfaces[id].heightPx} cell ${surfaces[id].cell} x${surfaces[id].variants}`);
  // A style set is what createMaterialSet generates: six structural slots plus the generic slots,
  // which are shared by every style and cached after the first set.
  console.log('\nGeneration time per style set (ms, warm JIT, distinct seed so nothing is cached):');
  let gen = 0; { const t0 = now(); for (const g of GENERIC_SLOTS) generateSurface(g, { seed: 'time-generic' }); gen = now() - t0; }
  const per = [];
  for (const st of STYLE_IDS) {
    const t0 = now();
    for (const sl of STRUCT_SLOTS) generateSurface(`${st}.${sl}`, { seed: 'time-set' });
    per.push(now() - t0);
    console.log(`  ${st.padEnd(8)} ${per[per.length - 1].toFixed(0).padStart(6)}`);
  }
  console.log(`  generic slots (once, shared by all styles) ${gen.toFixed(0)}`);
  console.log(`  mean style set ${(per.reduce((a, b) => a + b, 0) / per.length).toFixed(0)} ms; first set including generics ${(per[0] + gen).toFixed(0)} ms`);
  let s = 0; const t0 = now(); for (let i = 0; i < 1e8; i++) s += Math.sqrt(i);
  console.log(`  calibration: 1e8 sqrt loop ${(now() - t0).toFixed(0)} ms (a recent laptop does this in roughly 100 ms)${s < 0 ? '' : ''}`);
}

console.log(failures ? `\n${failures} test(s) failed` : '\nall paint tests passed');
process.exit(failures ? 1 : 0);
