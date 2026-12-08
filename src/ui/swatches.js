// Paint swatch chips: a 2 x 2 inch floor face from the real paint generator, lit by a fixed lamp so
// the sculpted relief reads at chip size. They cost tens of milliseconds each, so they are made one
// per idle slot after the first dungeon is on the table, and cached for the session.
import { generateSurface, getRecipe } from '../paint/index.js';

const cache = new Map();          // style -> HTMLCanvasElement (finished chip)
const waiting = new Map();        // style -> [resolve]
let queue = [];
let running = false;

const idle = cb => (typeof requestIdleCallback === 'function' ? requestIdleCallback(cb, { timeout: 1200 }) : setTimeout(cb, 60));

/** The four paint layers in the order they are applied: basecoat, overbrush, drybrush, wash. */
export function paintDabs(style) {
  const p = getRecipe(`${style}.floor`).paint;
  return [
    { name: 'Basecoat', color: p.base }, { name: 'Overbrush', color: p.mid },
    { name: 'Drybrush', color: p.light || p.highlight }, { name: 'Wash', color: p.wash },
  ];
}

function render(style, cell) {
  const S = generateSurface(`${style}.floor`, { variants: 1, cell });
  const W = S.width, C = S.cell, g = S.gutter;
  const out = document.createElement('canvas');
  out.width = C; out.height = C;
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(C, C);
  const L = [-0.5, -0.62, 0.6], ln = Math.hypot(...L);   // lamp up and to the left of the chip
  for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
    const s = ((y + g) * W + x + g) * 4, o = (y * C + x) * 4;
    const nx = S.normal[s] / 127.5 - 1, ny = S.normal[s + 1] / 127.5 - 1, nz = S.normal[s + 2] / 127.5 - 1;
    const lam = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / ln);
    const ao = S.orm[s] / 255;
    const k = (0.62 + 0.7 * lam) * (0.55 + 0.45 * ao) * 1.08;
    for (let c = 0; c < 3; c++) {
      const e = S.emissive ? S.emissive[s + c] * 1.1 : 0;
      img.data[o + c] = Math.min(255, S.albedo[s + c] * k + e);
    }
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function pump() {
  if (running || !queue.length) return;
  running = true;
  idle(() => {
    const style = queue.shift();
    running = false;
    if (style && !cache.has(style)) {
      try { cache.set(style, render(style, 128)); } catch (e) { console.error(e); cache.set(style, null); }
      for (const r of waiting.get(style) || []) r(cache.get(style));
      waiting.delete(style);
    }
    pump();
  });
}

/** Resolves with the chip canvas (or null if painting failed). `first` moves the style to the front. */
export function chip(style, first = false) {
  if (cache.has(style)) return Promise.resolve(cache.get(style));
  return new Promise(res => {
    if (!waiting.has(style)) waiting.set(style, []);
    waiting.get(style).push(res);
    queue = queue.filter(s => s !== style);
    if (first) queue.unshift(style); else queue.push(style);
    pump();
  });
}
