// Room footprints as boolean masks inside their bounding box.

/**
 * @returns {{w:number,h:number,shape:string,mask:Uint8Array}}
 */
export function makeShape(shape, w, h, rng) {
  const mask = new Uint8Array(w * h).fill(1);
  const off = (x, y) => { mask[y * w + x] = 0; };
  if (shape === 'L' && w >= 3 && h >= 3) {
    // Cut one corner; arms stay at least 2 tiles wide so doors can sit off the corners.
    const cw = rng.int(1, Math.max(1, w - 2)), ch = rng.int(1, Math.max(1, h - 2));
    const corner = rng.int(0, 3);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const xx = corner & 1 ? w - 1 - x : x, yy = corner & 2 ? h - 1 - y : y;
      off(xx, yy);
    }
  } else if (shape === 'cross' && w >= 5 && h >= 5) {
    const cx = w % 2 ? (w - 3) / 2 : (w >= 6 && rng.chance(0.5) ? (w - 4) / 2 : (w - 2) / 2);
    const cy = h % 2 ? (h - 3) / 2 : (h >= 6 && rng.chance(0.5) ? (h - 4) / 2 : (h - 2) / 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const inX = x < cx || x >= w - cx, inY = y < cy || y >= h - cy;
      if (inX && inY) off(x, y);
    }
  } else if (shape === 'octagon' && w >= 4 && h >= 4) {
    const c = Math.min(w, h) >= 6 ? 2 : 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = Math.min(x, w - 1 - x), dy = Math.min(y, h - 1 - y);
      if (dx + dy < c) off(x, y);
    }
  } else if (shape === 'round' && w >= 5 && h >= 5) {
    const rx = w / 2, ry = h / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const nx = (x + 0.5 - rx) / rx, ny = (y + 0.5 - ry) / ry;
      if (nx * nx + ny * ny > 0.98) off(x, y);
    }
  } else {
    shape = 'rect';
  }
  return { w, h, shape, mask };
}

export function shapeArea(s) { let a = 0; for (const m of s.mask) a += m; return a; }
