// A small pool of Web Workers for surface generation, created from blob URLs so it also runs in
// the sandboxed publishing frame (CSP `worker-src blob:`). The published bundle inlines the worker
// source (tools/build.mjs defines __TC_PAINT_WORKER__); development pages load src/paint/worker.js
// as a module worker through a one-line blob. If workers cannot be created, or one fails, every job
// (queued or later) runs on the main thread instead, one per macrotask, with identical output.
import { generateCells } from './index.js';

/* global __TC_PAINT_WORKER__ */
const INLINE = typeof __TC_PAINT_WORKER__ === 'string' ? __TC_PAINT_WORKER__ : null;

const DEPTH = 2;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function makeWorker() {
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return null;
  let url, w;
  if (INLINE) {
    url = URL.createObjectURL(new Blob([INLINE], { type: 'text/javascript' }));
    w = new Worker(url);
  } else {
    const src = new URL('./worker.js', import.meta.url).href;
    url = URL.createObjectURL(new Blob([`import ${JSON.stringify(src)};`], { type: 'text/javascript' }));
    w = new Worker(url, { type: 'module' });
  }
  return { w, url };
}

/** Number of workers worth starting: leave one core for the page. */
export function poolSize() {
  const hc = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
  return Math.max(1, Math.min(4, hc - 1));
}

let POOL = null;
/** The shared pool (created on first use). */
export function getPool() { return POOL || (POOL = createPool()); }

export function createPool(size = poolSize()) {
  const queue = [];           // { id, recipe, opts, variants, prio, resolve, reject, t0 }
  const workers = [];         // { w, url, busy: jobs posted and not yet answered, ready }
  let broken = (typeof Worker === 'undefined');
  let started = false, nextId = 1, mainBusy = false;
  const stats = { workers: 0, jobsWorker: 0, jobsMain: 0, fallback: null, cpuMs: 0 };

  function start() {
    if (started || broken) return;
    started = true;
    for (let i = 0; i < size; i++) {
      let made = null;
      try { made = makeWorker(); } catch (e) { stats.fallback = 'create: ' + (e && e.message); }
      if (!made) { if (!workers.length) broken = true; break; }
      const slot = { ...made, busy: [], ready: false };
      made.w.onmessage = (e) => onMessage(slot, e.data);
      made.w.onerror = (e) => { e.preventDefault?.(); fail(slot, 'error: ' + (e.message || 'worker error')); };
      made.w.onmessageerror = () => fail(slot, 'messageerror');
      workers.push(slot);
    }
    stats.workers = workers.length;
    if (!workers.length) broken = true;
  }

  function fail(slot, why) {
    // one failure is enough to stop trusting workers on this page: everything goes to the main thread
    stats.fallback = stats.fallback || why;
    broken = true;
    for (const s of workers) {
      while (s.busy.length) queue.unshift(s.busy.pop());
      try { s.w.terminate(); } catch (e) { /* gone */ }
      try { URL.revokeObjectURL(s.url); } catch (e) { /* ignore */ }
    }
    workers.length = 0;
    stats.workers = 0;
    pump();
  }

  function onMessage(slot, msg) {
    if (msg && msg.hello) { slot.ready = true; pump(); return; }
    const at = slot.busy.findIndex(j => msg && j.id === msg.id);
    if (at < 0) { pump(); return; }
    const job = slot.busy.splice(at, 1)[0];
    if (msg.error) { job.reject(new Error(msg.error)); }
    else { stats.jobsWorker++; stats.cpuMs += msg.ms || 0; job.resolve(msg.cells); }
    pump();
  }

  function take() {
    if (!queue.length) return null;
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].prio < queue[bi].prio) bi = i;
    return queue.splice(bi, 1)[0];
  }

  function runMain() {
    if (mainBusy || !queue.length) return;
    mainBusy = true;
    setTimeout(() => {
      const job = take();
      mainBusy = false;
      if (job) {
        try {
          const t0 = now();
          const cells = generateCells(job.recipe, job.opts, job.variants);
          stats.jobsMain++; stats.cpuMs += now() - t0;
          job.resolve(cells);
        } catch (e) { job.reject(e); }
      }
      runMain();
    }, 0);
  }

  function pump() {
    if (broken) { runMain(); return; }
    start();
    if (broken) { runMain(); return; }
    // keep a few jobs queued inside each worker: when the main thread is busy for a long frame
    // (software rendering, a big upload) the workers keep computing instead of waiting for it
    for (let round = 0; round < DEPTH; round++) {
      for (const s of workers) {
        if (!s.ready || s.busy.length > round) continue;
        const job = take();
        if (!job) return;
        s.busy.push(job);
        try { s.w.postMessage({ id: job.id, recipe: job.recipe, opts: job.opts, variants: job.variants }); }
        catch (e) { fail(s, 'post: ' + (e && e.message)); return; }
      }
    }
  }

  return {
    stats,
    /**
     * Start the workers now and give each a tiny job, so module loading and the JIT's first pass
     * over the generator happen while the page is still laying out the dungeon.
     */
    warmUp(recipes) {
      start();
      if (broken || !workers.length) return;
      // big enough cells that the hot loops get optimised, not just interpreted once
      for (let i = 0; i < workers.length; i++) for (const r of recipes) queue.push({ id: nextId++, recipe: r, opts: { cell: 80, seed: 'warmup' + i }, variants: [0], prio: -10, resolve() {}, reject() {} });
      pump();
    },
    get size() { return workers.length; },
    get usingWorkers() { return !broken && workers.length > 0; },
    get pending() { return queue.length + workers.reduce((a, s) => a + s.busy.length, 0); },
    /** Generate cells in the pool. prio: lower runs first. Resolves to the packed cells. */
    run(recipe, opts, variants, prio = 5) {
      return new Promise((resolve, reject) => {
        queue.push({ id: nextId++, recipe, opts, variants, prio, resolve, reject });
        pump();
      });
    },
    /** Remove queued (not started) jobs matching a predicate on their opts; they reject. */
    cancel(pred) {
      for (let i = queue.length - 1; i >= 0; i--) if (pred(queue[i])) { const j = queue.splice(i, 1)[0]; j.reject(new Error('cancelled')); }
    },
    dispose() { for (const s of workers) { try { s.w.terminate(); URL.revokeObjectURL(s.url); } catch (e) { /* ignore */ } } workers.length = 0; broken = true; },
  };
}
