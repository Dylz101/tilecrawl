// Frame-time readout (SPEC 7.3) and the measurement behind quality 'auto'. Times are wall-clock
// intervals between consecutive drawn frames while the loop is running continuously; an idle
// render-on-demand loop has no frame rate, so idle gaps are never counted.

const SMOOTH_S = 0.5;

export function createPerf() {
  let lastTs = 0, chained = false;
  let frameMs = 0, cpuMs = 0;
  const state = { drawCalls: 0, triangles: 0, sceneCalls: 0, sceneTriangles: 0, postCalls: 0 };
  // auto quality probe
  let probe = null;

  return {
    /** Call at the top of a drawn frame. `continuous` = the previous frame asked for this one. */
    begin(ts, continuous) {
      if (continuous && chained && lastTs) {
        const dt = Math.min(1000, ts - lastTs);
        const k = Math.min(1, dt / 1000 / SMOOTH_S);
        frameMs = frameMs ? frameMs + (dt - frameMs) * k : dt;
        if (probe) { probe.sum += dt; probe.n++; probe.t += dt; }
      }
      lastTs = ts; chained = true;
    },
    /** CPU time spent issuing the frame (ms), and renderer counts for the whole frame. */
    end(cpu, info, sceneInfo) {
      cpuMs = cpuMs ? cpuMs + (cpu - cpuMs) * 0.2 : cpu;
      state.drawCalls = info.calls; state.triangles = info.triangles;
      state.sceneCalls = sceneInfo ? sceneInfo.calls : info.calls;
      state.sceneTriangles = sceneInfo ? sceneInfo.triangles : info.triangles;
      state.postCalls = info.calls - state.sceneCalls;
    },
    /** The loop went idle: the next frame does not continue this run. */
    idle() { chained = false; },
    snapshot(quality) {
      return {
        fps: frameMs > 0 ? Math.round(10000 / frameMs) / 10 : 0,
        frameMs: Math.round(frameMs * 100) / 100,
        drawCalls: state.drawCalls, triangles: state.triangles, quality,
        cpuMs: Math.round(cpuMs * 100) / 100,
        sceneDrawCalls: state.sceneCalls, sceneTriangles: state.sceneTriangles, postDrawCalls: state.postCalls,
      };
    },
    /** Start measuring for 'auto': resolves via cb(avgMs) after `ms` of continuous frames. */
    startProbe(ms, cb) { probe = { sum: 0, n: 0, t: 0, ms, cb }; },
    stopProbe() { probe = null; },
    /** Returns true when a probe finished (and calls its callback). */
    checkProbe() {
      if (!probe || probe.t < probe.ms || probe.n < 8) return false;
      const p = probe; probe = null;
      p.cb(p.sum / p.n);
      return true;
    },
    get probing() { return !!probe; },
  };
}
