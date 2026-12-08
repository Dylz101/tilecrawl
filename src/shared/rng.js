// Seeded randomness for everything that must be reproducible from a dungeon code.
// sfc32 is small, fast and passes PractRand well beyond what a dungeon needs; it is seeded
// through a string hash so that forks by label are independent streams.

/**
 * 32-bit string hash (cyrb53-style mixing folded to 32 bits). Stable across engines.
 * @param {string} s
 * @returns {number} uint32
 */
export function hashString(s) {
  let h1 = 0xdeadbeef ^ s.length, h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}

function sfc32(a, b, c, d) {
  return function () {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

/**
 * @typedef {Object} Rng
 * @property {() => number} next            uniform in [0,1)
 * @property {(a:number,b:number) => number} int   integer in [a,b] inclusive
 * @property {(a:number,b:number) => number} range float in [a,b)
 * @property {(p:number) => boolean} chance
 * @property {<T>(arr:T[]) => T} pick
 * @property {<T>(items:T[], weights:number[]) => T} weighted
 * @property {<T>(arr:T[]) => T[]} shuffle  in place, returns arr
 * @property {(label:string) => Rng} fork   independent stream; does not advance this one
 * @property {string} seed
 */

/**
 * @param {string} seedString
 * @returns {Rng}
 */
export function makeRng(seedString) {
  const seed = String(seedString);
  const next = sfc32(hashString(seed), hashString(seed + '\u0001b'), hashString(seed + '\u0002c'), hashString(seed + '\u0003d'));
  // Discard the first outputs: sfc32 states seeded from related hashes need a few rounds to decorrelate.
  for (let i = 0; i < 12; i++) next();
  const rng = {
    seed,
    next,
    int(a, b) { return a + Math.floor(next() * (b - a + 1)); },
    range(a, b) { return a + next() * (b - a); },
    chance(p) { return next() < p; },
    pick(arr) { return arr[Math.floor(next() * arr.length)]; },
    weighted(items, weights) {
      let total = 0;
      for (let i = 0; i < weights.length; i++) total += Math.max(0, weights[i]);
      if (total <= 0) return items[0];
      let r = next() * total;
      for (let i = 0; i < items.length; i++) {
        r -= Math.max(0, weights[i]);
        if (r < 0) return items[i];
      }
      return items[items.length - 1];
    },
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    },
    fork(label) { return makeRng(seed + '/' + label); },
  };
  return rng;
}
