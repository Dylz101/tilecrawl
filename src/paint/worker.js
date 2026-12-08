// Worker entry for the paint pool. Receives { id, recipe, opts, variants }, answers with the
// packed cells (buffers transferred). Built two ways: imported as a module worker in development,
// and bundled to a classic script that tools/build.mjs inlines into the page (blob URL).
import { generateCells, cellTransfers } from './index.js';

self.onmessage = (e) => {
  const { id, recipe, opts, variants } = e.data || {};
  try {
    const t0 = performance.now();
    const cells = generateCells(recipe, opts, variants);
    self.postMessage({ id, cells, ms: performance.now() - t0 }, cellTransfers(cells));
  } catch (err) {
    self.postMessage({ id, error: String(err && err.stack || err) });
  }
};
self.postMessage({ hello: true });
