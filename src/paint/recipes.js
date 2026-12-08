// Paint recipes: one per style x slot plus the generic prop slots. A recipe is plain data:
// `sculpt` drives sculpt.js (lengths in inches, heights as fractions of `relief`), `paint` drives
// paint.js (sRGB hex colours). Kept as data so the lead can tune a style without touching code.

export const STYLE_IDS = ['dungeon', 'cavern', 'sewer', 'lava', 'ice', 'tomb'];
export const STRUCT_SLOTS = ['floor', 'wall', 'trim', 'riser', 'liquidBed', 'stone'];
export const GENERIC_SLOTS = ['wood', 'iron', 'gold', 'bone', 'cloth', 'table'];

const merge = (a, b) => {
  const o = { ...a };
  for (const k in b) o[k] = (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) ? merge(a[k], b[k]) : b[k];
  return o;
};

// --- shared sculpt presets ---------------------------------------------------------------------
const FLOOR = { border: 'all', relief: 0.14, grid: { w: 0.03, depth: 0.75 }, rim: { w: 0.1, drop: 0.5 }, mortarDepth: 0.38,
  stoneBase: 0.74, stoneJitter: 0.13, tilt: 0.35, mortar: 0.012, bevel: 0.026, dome: 0.02, domeW: 0.3, profilePow: 3.2, knocks: 6,
  surfAmp: 0.12, surfFreq: 5, chips: 0.05, chipThr: 0.35, chipFreq: 6, crackStones: 0.3, crackW: 0.014, crackDepth: 0.25, pits: 0.05, pitFreq: 22, pitThr: 0.87, warp: 0.035,
  hairline: 0.25, hairStones: 0.35, normalStrength: 1.3 };
const WALL = { border: 'all', relief: 0.18, stoneBase: 0.72, stoneJitter: 0.14, tilt: 0.35, mortar: 0.016, knocks: 7,
  bevel: 0.03, dome: 0.025, domeW: 0.3, profilePow: 3.2, surfAmp: 0.12, surfFreq: 5, chips: 0.05, chipThr: 0.35, chipFreq: 6,
  crackStones: 0.3, crackW: 0.014, crackDepth: 0.25, pits: 0.05, pitFreq: 22, pitThr: 0.87, warp: 0.03, hairline: 0.2, hairStones: 0.3, grit: 0.012, finePits: 0.03, finePitDensity: 0.03, normalStrength: 1.3 };
const TILE2 = { border: 'none', periodic: [true, true], relief: 0.12, stoneBase: 0.72, stoneJitter: 0.1,
  tilt: 0.25, mortar: 0.014, bevel: 0.03, dome: 0.025, surfAmp: 0.1, surfFreq: 5, chips: 0.05, chipThr: 0.35, chipFreq: 6, knocks: 4,
  crackStones: 0.2, crackW: 0.014, crackDepth: 0.25, pits: 0.05, pitFreq: 22, pitThr: 0.87, warp: 0.03, warpFreq: 2, profilePow: 3.2, hairline: 0.2, hairStones: 0.3, normalStrength: 1.3 };

const DRY = { lo: 0.22, hi: 0.6, opacity: 1, cavBite: 0.5, edge: 1.3, convex: 0.35, texture: 0.3, top: 0.05, face: 0.4, angleJitter: 3.14,
  streakAlong: 4, streakAcross: 26, patchLo: 0.2, patchHi: 0.6, hiOpacity: 0.6, hiLo: 0.4, hiHi: 0.8, edgeWidth: 0.05 };
const OVER = { lo: 0.3, hi: 0.75, opacity: 0.92, cavityBite: 1.6 };

// --- styles ------------------------------------------------------------------------------------
const S = {};

S.dungeon = (() => {
  const paint = { base: '#202226', mid: '#55585d', light: '#bdb5a3', highlight: '#e6dece', washLo: 0.3, washHi: 0.75, washMortar: 0.6,
    wash: '#33323f', washTint: '#a3a1ad', washStrength: 0.85, washGlobal: 0.1,
    picks: [{ color: '#6f5a46' }, { color: '#5f6445' }, { color: '#55606f' }, { color: '#4a4c50', mix: 0.8 }],
    pickShare: 0.24, stoneTone: 0.13, over: OVER, dry: DRY,
    details: [{ type: 'moss', color: '#3f4d22', color2: '#66752f', thr: 0.38, opacity: 0.85 }] };
  return {
    // short, broken strokes and a light face dusting so the floor reads as stippled dry paint,
    // not as long parallel smears when seen from a figure's eye height
    floor: { sculpt: merge(FLOOR, { layout: { type: 'flagstones', split0: 0.75, split1: 0.45, split2: 0.18, min: 0.28, merge: 0.4, mergeSplit: 0.45 } }),
      paint: merge(paint, { polish: 0.2, dry: { streakAlong: 13, streakAcross: 19, face: 0.12, streakFloor: 0.5, patchFreq: 4.5, texture: 0.35, opacity: 0.85, hiOpacity: 0.28 } }) },
    wall: { sculpt: merge(WALL, { layout: { type: 'courses', courses: 4, courseJitter: 0.2, minW: 0.5, maxW: 1.15 }, chisel: 0.018, chiselSpacing: 0.07 }),
      paint: merge(paint, { dry: { streakFloor: 0.55, angle: Math.PI / 2, angleJitter: 0.3 }, details: [...paint.details, { type: 'soot', chance: 0.25, opacity: 0.5 }, { type: 'damp', thr: 0.42, amount: 0.35, color: '#707078', gloss: 0.15 }] }) },
    trim: { sculpt: merge(TILE2, { layout: { type: 'courses', courses: 2, courseJitter: 0, minW: 0.9, maxW: 1.3, periodic: true, periodicY: true }, chips: 0.04, crackStones: 0.15, relief: 0.1 }),
      paint: merge(paint, { pickShare: 0.1 }) },
    riser: { sculpt: merge(TILE2, { layout: { type: 'courses', courses: 4, courseJitter: 0, minW: 0.6, maxW: 1.1, periodic: true, periodicY: true }, relief: 0.07 }),
      paint: merge(paint, { base: '#1a1b1e', mid: '#34363a', light: '#6e6b64', pickShare: 0.08, dry: { opacity: 0.45, hiOpacity: 0 }, details: [] }) },
    liquidBed: { sculpt: merge(TILE2, { layout: { type: 'voronoi', nx: 5, ny: 5, jitter: 0.9 }, relief: 0.08, warp: 0.05 }),
      paint: merge(paint, { base: '#1c1d1e', mid: '#3a3d3c', light: '#6f716a', rough: 0.6, pickShare: 0.1, dry: { opacity: 0.4 }, details: [{ type: 'moss', color: '#2f3d1c', color2: '#4d5a26', thr: 0.1 }] }) },
    stone: { sculpt: merge(TILE2, { layout: { type: 'courses', courses: 4, courseJitter: 0.15, minW: 0.6, maxW: 1.2, periodic: true, periodicY: true } }), paint },
  };
})();

S.cavern = (() => {
  // Earthy brown-grey living rock: broad wavy strata that run on across neighbouring wall pieces,
  // ochre and grey bands, damp patches and moss low down. Floors are natural rock with shallow
  // fissures (no dark flagstone outlines) and the scribed grid kept findable.
  const paint = { base: '#352e27', mid: '#968872', light: '#e2cda6', highlight: '#f1e3c4',
    wash: '#3d2e21', washTint: '#ab9a84', washStrength: 0.8, washGlobal: 0.1, washMortar: 0.35,
    picks: [{ color: '#94785a' }, { color: '#6f6b64' }, { color: '#7d5c47' }, { color: '#a08a66', mix: 0.5 }], pickShare: 0.3, stoneTone: 0.1, stoneWarm: 0.06,
    over: merge(OVER, { lo: 0.18 }), dry: merge(DRY, { streakAcross: 26, opacity: 0.9, lo: 0.28, face: 0.3 }),
    details: [
      { type: 'damp', thr: 0.25, amount: 0.5, color: '#4a4540', gloss: 0.3, wet: 0.45 },
      { type: 'moss', color: '#4c6224', color2: '#8a9e3c', thr: 0.12, opacity: 0.95 },
      { type: 'lichen', color: '#b8b46c', thr: 0.78, opacity: 0.6 }] };
  const rock = { grit: 0.01, finePits: 0.02, hairline: 0.3, hairStones: 0.5, tilt: 0.5, stoneJitter: 0.2, mortar: 0.012, bevel: 0.05, dome: 0.04, domeW: 0.3, surfAmp: 0.16, surfFreq: 2.5, surfOct: 4,
    chips: 0.1, chipThr: 0.25, chipFreq: 5, crackStones: 0.5, crackDepth: 0.3, crackW: 0.014, pits: 0.06, pitFreq: 30, pitThr: 0.8, profilePow: 2.4 };
  const strataT = { type: 'strata', bands: 4, bandJitter: 0.6, wave: 0.38, minW: 1.2, maxW: 3.0, periodic: true, periodicY: true };
  return {
    // cave ground, not rubble: two or three broad worn sheets with a few fine fractures, little tilt
    floor: { sculpt: merge(merge(FLOOR, rock), { layout: { type: 'voronoi', nx: 2, ny: 2, jitter: 1, mergeP: 0.9 }, warp: 0.2, warpFreq: 1.2, relief: 0.17,
        mortar: 0.004, mortarDepth: 0.1, bevel: 0.1, profilePow: 1.4, surfAmp: 0.45, surfFreq: 1.8, tilt: 0.15, stoneJitter: 0.08, crackStones: 0.3, crackDepth: 0.2, chips: 0.04,
        grid: { w: 0.025, depth: 0.4 }, rim: { w: 0.07, drop: 0.25 } }),
      paint: merge(paint, { washMortar: 0.12, grooveWash: 0.45, dry: { streakAlong: 12, streakAcross: 18, face: 0.2, opacity: 0.85 } }) },
    wall: { sculpt: merge(merge(WALL, rock), { layout: { type: 'strata', bands: 5, bandJitter: 0.7, wave: 0.42, minW: 1.3, maxW: 3.2, periodic: true }, mortarDepth: 0.1,
        border: 'y', periodic: [true, false], warp: 0.14, warpFreq: 1.1, relief: 0.2, mortar: 0.005, bevel: 0.05, profilePow: 2.4,
        dome: 0, tilt: 0.5, stoneJitter: 0.25, surfAmp: 0.5, surfFreq: 1.5, surfOct: 5, knocks: 3, crackStones: 0.3, crackDepth: 0.2,
        cobbles: { n: 2, rmin: 0.07, rmax: 0.14, amp: 0.3, seat: 0.2 } }),
      paint: merge(paint, { washMortar: 0.08, washLo: 0.4, washHi: 0.9, dry: { streakFloor: 0.8, angle: 0.6, angleJitter: 0.5, edge: 0.9, face: 0.5 },
        details: [...paint.details, { type: 'wetLow', height: 0.6, gloss: 0.2 }] }) },
    // posts, fused boulders, stair cheeks and arches: the wall's rock, tileable both ways
    // trim also paints the seamless rock mass (triplanar at 2 in per cell): bedding stays faint and
    // fissures few, with no knocks, so the 2 in repeat does not read as masonry courses
    trim: { sculpt: merge(merge(TILE2, rock), { layout: merge(strataT, { minW: 2.4, maxW: 3.6 }), warp: 0.16, warpFreq: 1, relief: 0.16, mortar: 0.002, mortarDepth: 0.02, bevel: 0.02, profilePow: 2.4,
        dome: 0, surfAmp: 0.55, surfFreq: 1.3, crackStones: 0.15, crackDepth: 0.15, knocks: 0, pits: 0.03, chips: 0.04 }),
      paint: merge(paint, { washMortar: 0.02, washLo: 0.45, washHi: 0.95, stoneTone: 0.06, pickShare: 0.2, dry: { angle: 0, angleJitter: 0, edge: 0.9, face: 0.45 } }) },
    riser: { sculpt: merge(merge(TILE2, rock), { layout: strataT, warp: 0.1, relief: 0.1, mortar: 0.01, bevel: 0.06, surfAmp: 0.4, surfFreq: 2 }),
      paint: merge(paint, { base: '#221d18', mid: '#5e5246', light: '#a08c6c', pickShare: 0.25, dry: { opacity: 0.6, hiOpacity: 0, angle: 0, angleJitter: 0 }, details: [paint.details[0]] }) },
    liquidBed: { sculpt: merge(merge(TILE2, rock), { layout: { type: 'voronoi', nx: 5, ny: 5, jitter: 0.95 }, relief: 0.08 }),
      paint: merge(paint, { base: '#1d1915', mid: '#3d342b', light: '#6b5b45', rough: 0.55, details: [paint.details[1]] }) },
    stone: { sculpt: merge(merge(TILE2, rock), { layout: { type: 'voronoi', nx: 3, ny: 3, jitter: 0.95 }, warp: 0.08, relief: 0.14 }), paint },
  };
})();

S.sewer = (() => {
  // red-brown and dirty-yellow brick with dark sooty mortar, bright enough to read under the lamp;
  // grime, damp, slime and rust do the ageing instead of a dark basecoat
  const paint = { base: '#2a1911', mid: '#8a4630', light: '#d9a582', highlight: '#efcfac',
    wash: '#1f1a12', washTint: '#a89a80', washStrength: 0.9, washMortar: 1, washGlobal: 0.1,
    picks: [{ color: '#b39652', weight: 2.2, mix: 0.8 }, { color: '#6f3520' }, { color: '#a5583a' }, { color: '#857a5c', mix: 0.7 }, { color: '#c2a066', mix: 0.75 }],
    pickShare: 0.48, stoneTone: 0.17, stoneWarm: 0.06, over: merge(OVER, { lo: 0.36, hi: 0.78 }),
    dry: merge(DRY, { lo: 0.2, hi: 0.6, opacity: 0.75 }),
    details: [{ type: 'damp', thr: 0.38, amount: 0.35, color: '#4e4c40', gloss: 0.3 }, { type: 'moss', color: '#3d4a1c', color2: '#5e6a24', thr: 0.5, opacity: 0.65 }] };
  // dressed limestone for the base course, coping, kerbs, treads and keystones
  const stonePaint = { base: '#24221e', mid: '#7b7566', light: '#cdc4ae', highlight: '#e8e0cc',
    wash: '#26221a', washTint: '#aaa290', washStrength: 0.85, washMortar: 0.9, washGlobal: 0.1,
    picks: [{ color: '#8a8270' }, { color: '#6c6658' }, { color: '#9a8c6c', mix: 0.5 }], pickShare: 0.3, stoneTone: 0.1, stoneWarm: 0.03,
    over: merge(OVER, { lo: 0.3, hi: 0.75 }), dry: merge(DRY, { lo: 0.2, hi: 0.6, opacity: 0.85 }),
    details: [{ type: 'damp', thr: 0.3, amount: 0.5, color: '#4a4a40', gloss: 0.35 }, { type: 'moss', color: '#3a4a1a', color2: '#5a6a22', thr: 0.4, opacity: 0.8 }] };
  const brick = { grit: 0.015, finePits: 0.02, hairline: 0.12, mortar: 0.028, bevel: 0.025, dome: 0.03, domeW: 0.1, profilePow: 3, knocks: 9, knockSize: 0.7, chips: 0.05, chipThr: 0.15, chipFreq: 9,
    crackStones: 0.12, pits: 0.18, pitFreq: 22, surfFreq: 7, warp: 0.012 };
  const dressed = { layout: { type: 'courses', courses: 2, courseJitter: 0, minW: 0.7, maxW: 1.3, periodic: true, periodicY: true },
    relief: 0.1, mortar: 0.016, bevel: 0.035, dome: 0.03, tilt: 0.2, stoneJitter: 0.08, chips: 0.08, chipThr: 0.3, knocks: 5, crackStones: 0.2, pits: 0.1, warp: 0.01 };
  return {
    floor: { sculpt: merge(merge(FLOOR, brick), { layout: { type: 'paving' }, relief: 0.12, dome: 0.03, bevel: 0.028, tilt: 0.45, stoneJitter: 0.18, mortar: 0.016, knocks: 5, knockSize: 0.6, pits: 0.1,
        missing: 0.05, crackStones: 0.25, crackDepth: 0.5, grid: { w: 0.024, depth: 0.5 } }),
      paint: merge(paint, { mid: '#7e4c36', pickShare: 0.52 }) },
    wall: { sculpt: merge(merge(WALL, brick), { layout: { type: 'courses', courses: 8, bond: 0.5, periodic: true, wrapJoin: true }, border: 'y', periodic: [true, false], relief: 0.14 }),
      paint: merge(paint, { dry: { streakFloor: 0.55, angle: Math.PI / 2, angleJitter: 0.25 }, details: [...paint.details,
        { type: 'slime', color: '#4f6a1c', y0: 0.3, y1: 0.95, opacity: 0.85, gloss: 0.45 },
        { type: 'wetLow', height: 0.95, gloss: 0.35 },
        { type: 'rust', color: '#7a3a16', chance: 0.3, thr: 0.45, opacity: 0.5 }] }) },
    trim: { sculpt: merge(TILE2, dressed), paint: stonePaint },
    // riser doubles as the tileable brick of arch infill, stair bodies and cheeks, so it matches the wall brick
    riser: { sculpt: merge(merge(TILE2, brick), { layout: { type: 'courses', courses: 8, bond: 0.5, periodic: true, periodicY: true, wrapJoin: true }, relief: 0.1 }),
      paint: merge(paint, { details: [paint.details[0], { type: 'moss', color: '#3d4a1c', color2: '#5e6a24', thr: 0.55, opacity: 0.5 }] }) },
    liquidBed: { sculpt: merge(merge(TILE2, brick), { layout: { type: 'courses', courses: 4, bond: 1.0, periodic: true, periodicY: true, wrapJoin: true }, relief: 0.06 }),
      paint: merge(paint, { base: '#14120c', mid: '#3a3020', light: '#5e5230', rough: 0.45, details: [{ type: 'moss', color: '#2e3a14', color2: '#4a5520', thr: 0.0 }] }) },
    // props (statues, wells) are carved from the same limestone as the dressings
    stone: { sculpt: merge(TILE2, merge(dressed, { layout: { type: 'courses', courses: 3, courseJitter: 0.1, minW: 0.6, maxW: 1.2, periodic: true, periodicY: true } })), paint: stonePaint },
  };
})();

S.lava = (() => {
  // Black basalt: columnar jointing on walls, a cracked crust on floors with an ash-drybrushed grid.
  // The heat lives low: wall glow fades out above the foot (a wall cell's y runs up from the table)
  // and floor cracks glow only here and there, so a lava cave is not a lattice of glowing lines.
  const glow = { type: 'glow', color: '#ff3c06', hot: '#ff9a30', intensity: 0.9, thr: 0.05, rim: 0.08, scorch: '#2e1006' };
  const paint = { base: '#0c0b0c', mid: '#2c292b', light: '#9a948d', highlight: '#c4bdb3',
    wash: '#1c1010', washTint: '#a09a98', washStrength: 0.7, washGlobal: 0.08,
    picks: [{ color: '#36302e' }, { color: '#1c1c20' }, { color: '#45362e', mix: 0.5 }], pickShare: 0.3, stoneTone: 0.18,
    over: merge(OVER, { lo: 0.35, hi: 0.8, opacity: 0.85 }), dry: merge(DRY, { lo: 0.2, hi: 0.6, opacity: 0.9, streakAcross: 40 }),
    details: [glow] };
  const basalt = { grit: 0.02, hairline: 0.35, hairStones: 0.5, mortar: 0.018, bevel: 0.03, dome: 0.02, profilePow: 3, knocks: 6, domeW: 0.3, tilt: 0.45, stoneJitter: 0.18, surfAmp: 0.1, surfFreq: 6,
    chips: 0.1, chipThr: 0.25, crackStones: 0.6, crackDepth: 0.45, crackW: 0.016, crackFreq: 2, pits: 0.1, pitFreq: 30, pitThr: 0.74 };
  const columns = { type: 'voronoi', nx: 6, ny: 2, jitter: 0.7, ax: 1, ay: 0.3, mergeP: 0.15 };
  // lead review (p2): the glow climbed whole wall faces; it now stays in the bottom half inch
  const wallGlow = merge(glow, { intensity: 1.0, thr: -0.05, low: 0.62, lowFloor: 0, rim: 0.08 });
  return {
    floor: { sculpt: merge(merge(FLOOR, basalt), { layout: { type: 'voronoi', nx: 3, ny: 3, jitter: 0.85, mergeP: 0.5 }, warp: 0.07, warpFreq: 2, mortar: 0.01, tilt: 0.2, stoneJitter: 0.08, rim: { w: 0.07, drop: 0.3 } }),
      paint: merge(paint, { details: [merge(glow, { thr: 0.35, intensity: 0.8 }), { type: 'gridPaint', lip: '#b0aaa2', lipOpacity: 0.95 }] }) },
    wall: { sculpt: merge(merge(WALL, basalt), { layout: columns, border: 'none', periodic: [true, true], warp: 0.03, relief: 0.22, mortar: 0.011,
        bevel: 0.035, crackStones: 0.35, crackDepth: 0.4, surfAmp: 0.16, surfFreq: 4 }),
      paint: merge(paint, { dry: { streakFloor: 0.55, angle: Math.PI / 2, angleJitter: 0.3 }, details: [wallGlow] }) },
    trim: { sculpt: merge(merge(TILE2, basalt), { layout: columns, warp: 0.03, relief: 0.16, mortar: 0.011, crackStones: 0.3, surfAmp: 0.16, surfFreq: 4, knocks: 0, pits: 0.04 }),
      paint: merge(paint, { dry: { angle: Math.PI / 2, angleJitter: 0 }, details: [] }) },
    riser: { sculpt: merge(merge(TILE2, basalt), { layout: columns, relief: 0.08, crackStones: 0.2 }),
      paint: merge(paint, { mid: '#211f20', light: '#625e59', dry: { opacity: 0.5, hiOpacity: 0, angle: Math.PI / 2, angleJitter: 0 }, details: [] }) },
    liquidBed: { sculpt: merge(merge(TILE2, basalt), { layout: { type: 'voronoi', nx: 5, ny: 5, jitter: 0.9 }, mortar: 0.05, bevel: 0.06, relief: 0.08, crackStones: 0.8 }),
      paint: merge(paint, { mid: '#1e1a1a', details: [merge(glow, { intensity: 1.0, thr: -0.4, rim: 0.2 })] }) },
    stone: { sculpt: merge(merge(TILE2, basalt), { layout: { type: 'voronoi', nx: 3, ny: 3, jitter: 0.85 }, crackStones: 0.25 }), paint: merge(paint, { details: [] }) },
  };
})();

S.ice = (() => {
  // Walls: dark snow-capped rock mixed with faceted blue ice carrying vertical icicle ridges, joints
  // kept fine and pale (no black outlines), snow drifted against the foot. Floors: blue-grey rock
  // dusted with snow and patched with clear ice, so the glossy frozen lakes stand apart from them.
  const snow = '#eef3f6';
  const iceD = { type: 'ice', share: 1, mid: '#4a7c92', light: '#b6d6e2', rough: 0.22 };
  const clear = { type: 'translucent', deep: '#2f6680', edge: '#8cb4c4', cloud: '#c6dce4', width: 0.5, cloudAmt: 0.5 };
  const rockPaint = { base: '#1a2430', mid: '#5a6470', light: '#c2ccd6', highlight: '#f0f5f8',
    wash: '#1c2c40', washTint: '#aab8c6', washStrength: 0.6, washGlobal: 0.06, washMortar: 0.12,
    picks: [{ color: '#55606c' }, { color: '#3c4652' }, { color: '#6c7884', mix: 0.5 }], pickShare: 0.3, stoneTone: 0.12, rough: 0.85,
    over: merge(OVER, { lo: 0.15, hi: 0.55, cavityBite: 0.8 }), dry: merge(DRY, { opacity: 0.8, face: 0.3, edgeWidth: 0.015, edge: 1.1 }), details: [] };
  const floorPaint = merge(rockPaint, { mid: '#5e6c7a', light: '#cbd6df',
    details: [merge(iceD, { share: 0.35 }), merge(clear, { width: 0.3 }),
      { type: 'hairline', color: '#dfeaf0', width: 0.014, opacity: 0.55 },
      { type: 'frost', color: '#f0f6f9', lo: 0.35, hi: 0.75, opacity: 0.6 },
      { type: 'fill', color: snow, opacity: 0.97, rough: 0.9 },
      { type: 'gridPaint', inner: '#e4eef3', innerOpacity: 0.85 }] });
  const wallPaint = merge(rockPaint, { dry: { streakFloor: 0.6, angle: Math.PI / 2, angleJitter: 0.3 },
    details: [merge(iceD, { share: 0.5 }), merge(clear, { width: 0.22 }),
      { type: 'hairline', color: '#c8dbe4', width: 0.016, opacity: 0.5 },
      { type: 'frost', color: '#f2f7fa', lo: 0.35, hi: 0.65, opacity: 0.85, height: 0, texture: 0.1, up: 1.2, convex: 0.35 },
      { type: 'snowcap', color: snow, lo: 0.3, hi: 0.6, opacity: 0.95 },
      { type: 'fill', color: snow, opacity: 0.97, rough: 0.9 }] });
  const rock = { mortar: 0.008, mortarDepth: 0.25, bevel: 0.04, dome: 0.03, domeW: 0.3, profilePow: 2.4, tilt: 0.45, stoneJitter: 0.16, surfAmp: 0.12, surfFreq: 4,
    chips: 0.06, chipThr: 0.3, crackStones: 0.3, crackDepth: 0.25, crackW: 0.012, pits: 0.04, knocks: 3 };
  const tilePaint = merge(wallPaint, { details: [wallPaint.details[0], wallPaint.details[1], wallPaint.details[2], wallPaint.details[3], wallPaint.details[4]], dry: { angle: 0 } });
  return {
    floor: { sculpt: merge(merge(FLOOR, rock), { layout: { type: 'voronoi', nx: 3, ny: 3, jitter: 0.95, mergeP: 0.5 }, warp: 0.12, warpFreq: 1.5,
        relief: 0.13, mortarDepth: 0.2, iceShare: 0.35, tilt: 0.18, stoneJitter: 0.07, rim: { w: 0.07, drop: 0.3 }, grid: { w: 0.022, depth: 0.55 },
        fill: { freq: 1.4, thr: 0.45, below: 0.25, amount: 0.55, edge: 0.8, edgeW: 0.28, border: true }, hairline: 0.35, grit: 0.015 }), paint: floorPaint },
    wall: { sculpt: merge(merge(WALL, rock), { layout: { type: 'voronoi', nx: 3, ny: 2, jitter: 0.85, ax: 1, ay: 0.6, mergeP: 0.3 }, border: 'y', periodic: [true, false],
        warp: 0.07, relief: 0.22, iceShare: 0.5, iceFacets: { f: 7, amp: 0.16 }, mortar: 0.005, mortarDepth: 0.15, bevel: 0.025,
        fill: { freq: 1.3, thr: 0.55, below: 0.3, amount: 0.6, low: 0.62, lowAmt: 2.2 } }), paint: wallPaint },
    trim: { sculpt: merge(merge(TILE2, rock), { layout: { type: 'voronoi', nx: 2, ny: 2, jitter: 0.9, ay: 0.6, mergeP: 0.5 }, mortar: 0.003, mortarDepth: 0.06, bevel: 0.02, knocks: 0, pits: 0.01,
        iceShare: 1, iceFacets: { f: 7, amp: 0.14 } }), paint: merge(tilePaint, { washLo: 0.45, washHi: 0.95, washStrength: 0.45 }) },
    // slab and riser sides: packed snow over ice, smooth and pale (the rock version read as grey static
    // in a raking close-up: fine pits and streaky drybrush on a strip seen edge-on)
    riser: { sculpt: merge(merge(TILE2, rock), { layout: { type: 'voronoi', nx: 2, ny: 2, jitter: 0.9 }, relief: 0.05, mortar: 0.003, mortarDepth: 0.1,
        pits: 0, chips: 0, crackStones: 0.1, surfAmp: 0.3, surfFreq: 1.5, knocks: 0 }),
      paint: merge(rockPaint, { base: '#6f8799', mid: '#b4c8d4', light: '#e8f0f5', highlight: '#f6fafc', wash: '#5a7a96', washStrength: 0.35, washMortar: 0.05,
        pickShare: 0, stoneTone: 0.04, rough: 0.8, dry: { opacity: 0.35, hiOpacity: 0, face: 0, texture: 0.05 } }) },
    liquidBed: { sculpt: merge(merge(TILE2, rock), { layout: { type: 'voronoi', nx: 3, ny: 3, jitter: 0.9 }, relief: 0.05, mortar: 0.006, bevel: 0.015, iceShare: 1 }),
      paint: merge(rockPaint, { base: '#0d2033', mid: '#2e5a70', light: '#7fa6b6', details: [merge(iceD, { rough: 0.18 }), merge(clear, { deep: '#123a56' })] }) },
    stone: { sculpt: merge(merge(TILE2, rock), { layout: { type: 'voronoi', nx: 3, ny: 3, jitter: 0.85 } }), paint: tilePaint },
  };
})();

S.tomb = (() => {
  // warm, bright sandstone under the lamp; faded turquoise and red pigment survives in the glyphs
  const paint = { base: '#4d3824', mid: '#b8966c', light: '#eedcb6', highlight: '#faf0da',
    wash: '#43260f', washTint: '#bca080', washStrength: 0.9, washMortar: 0.85, washGlobal: 0.14,
    picks: [{ color: '#c4a478' }, { color: '#8a6a48' }, { color: '#968a78', mix: 0.6 }, { color: '#d0a070', mix: 0.45 }, { color: '#7c6650', mix: 0.55 }], pickShare: 0.4, stoneTone: 0.13, stoneWarm: 0.03,
    over: merge(OVER, { lo: 0.25, hi: 0.68 }), dry: merge(DRY, { lo: 0.15, hi: 0.5, opacity: 0.7, streakAcross: 30 }),
    details: [{ type: 'fill', color: '#d0ac74', opacity: 0.9, rough: 0.95 }, { type: 'dust', color: '#cdb088', opacity: 0.35 }] };
  // large smooth blocks: little surface noise, few pits, crisp shallow joints
  const ashlar = { grit: 0.012, chisel: 0.012, chiselSpacing: 0.07, finePits: 0.02, finePitDensity: 0.03, hairline: 0.12, mortar: 0.012, bevel: 0.022, dome: 0.012, domeW: 0.3, profilePow: 3.4, knocks: 4, tilt: 0.1, stoneJitter: 0.06, surfAmp: 0.05, surfFreq: 5,
    chips: 0.05, chipThr: 0.35, crackStones: 0.15, pits: 0.03, pitFreq: 20, pitThr: 0.9, warp: 0.006,
    fill: { freq: 1.2, thr: 0.05, below: 0.3, amount: 0.3 } };
  const pigment = { type: 'pigment', colors: ['#3a8e84', '#a44a30', '#3a8e84', '#c9a448'], opacity: 0.8, band: 0.3 };
  return {
    floor: { sculpt: merge(merge(FLOOR, ashlar), { layout: { type: 'flagstones', split0: 0.4, split1: 0.2, split2: 0.08, min: 0.45, merge: 0.8, mergeSplit: 0.25 } }), paint },
    wall: { sculpt: merge(merge(WALL, ashlar), { layout: { type: 'courses', courses: 4, courseJitter: 0, minW: 0.95, maxW: 1.9 },
        glyphs: { course: 2, width: 0.2, gap: 0.08, stroke: 0.022, depth: 0.5 }, fill: { freq: 1.2, thr: 0.45, below: 0.35, amount: 0.15 } }),
      paint: merge(paint, { dry: { streakFloor: 0.55, angle: Math.PI / 2, angleJitter: 0.25 }, details: [...paint.details, pigment] }) },
    trim: { sculpt: merge(merge(TILE2, ashlar), { layout: { type: 'courses', courses: 2, minW: 1.0, maxW: 1.7, periodic: true, periodicY: true }, fill: null, relief: 0.08, crackStones: 0.04, knocks: 2 }),
      paint: merge(paint, { washMortar: 0.45, washStrength: 0.6, details: [paint.details[1]] }) },
    riser: { sculpt: merge(merge(TILE2, ashlar), { layout: { type: 'courses', courses: 4, minW: 0.8, maxW: 1.4, periodic: true, periodicY: true }, fill: null, relief: 0.06 }),
      paint: merge(paint, { base: '#3a2a1c', mid: '#8a6c48', light: '#c8b088', dry: { opacity: 0.45, hiOpacity: 0 }, details: [] }) },
    // drifted sand: wind ripples, no stones. Used for the sand banked along the walls and for the silted
    // pool beds (seen only darkly through the still water)
    liquidBed: { sculpt: { border: 'none', periodic: [true, true], layout: { type: 'none' }, relief: 0.05, stoneBase: 0.6, stoneJitter: 0, tilt: 0,
        mortar: 0, bevel: 0.001, dome: 0, chips: 0, crackStones: 0, pits: 0.25, pitFreq: 26, pitThr: 0.8, warp: 0,
        surfAmp: 0.6, surfFreq: 2, surfSx: 3.5, surfSy: 0.6, surfOct: 3, normalStrength: 1.2 },
      paint: { base: '#6e5032', mid: '#bf9a68', light: '#e4c898', highlight: '#efdcb4', wash: '#5a3a1c', washTint: '#c8ae88', washStrength: 0.7, washGlobal: 0.08,
        stoneTone: 0, rough: 0.97, over: merge(OVER, { lo: -0.3, hi: 0.5 }), dry: merge(DRY, { lo: 0.15, hi: 0.55, opacity: 0.6, angle: 0, angleJitter: 0.4, texture: 0.6, hiOpacity: 0.3 }),
        details: [] } },
    stone: { sculpt: merge(merge(TILE2, ashlar), { layout: { type: 'courses', courses: 3, minW: 0.8, maxW: 1.4, periodic: true, periodicY: true }, fill: null }), paint: merge(paint, { details: [paint.details[1]] }) },
  };
})();

// --- generic prop slots --------------------------------------------------------------------------
const G = {};
const plain = { border: 'none', periodic: [true, true], layout: { type: 'none' }, stoneBase: 0.6, stoneJitter: 0, tilt: 0,
  mortar: 0, bevel: 0.001, dome: 0, chips: 0, crackStones: 0, pits: 0, warp: 0, normalStrength: 1.4 };

G.wood = { sculpt: merge(TILE2, { layout: { type: 'courses', courses: 10, courseJitter: 0.15, minW: 0.8, maxW: 1.7, periodic: true, periodicY: true },
    relief: 0.06, mortar: 0.012, bevel: 0.03, dome: 0.1, tilt: 0.2, surfAmp: 0.25, surfFreq: 5, surfSx: 0.2, surfSy: 4, surfOct: 3, chips: 0.03, crackStones: 0.25, crackFreq: 1, crackW: 0.02, pits: 0.05, warp: 0.004 }),
  paint: { base: '#1e150f', mid: '#4f3a2a', light: '#a08a6c', highlight: '#c2ad8c', wash: '#3a2818', washTint: '#a88c70', washStrength: 0.85,
    picks: [{ color: '#5e4630' }, { color: '#43342a' }], pickShare: 0.4, stoneTone: 0.14,
    over: OVER, dry: merge(DRY, { angle: 0, angleJitter: 0, streakAlong: 1.5, streakAcross: 30, lo: 0.1, hi: 0.5, texture: 0.5 }),
    details: [{ type: 'grain', fx: 1.5, fy: 26, amount: 0.22 }] } };

G.iron = { sculpt: merge(TILE2, { layout: { type: 'courses', courses: 2, bond: 1.0, periodic: true, periodicY: true, wrapJoin: true },
    relief: 0.05, mortar: 0.015, bevel: 0.025, dome: 0.05, tilt: 0.1, surfAmp: 0.08, surfFreq: 6, chips: 0.02, crackStones: 0, pits: 0.2, pitFreq: 14, pitThr: 0.66, warp: 0.002,
    rivets: { pitch: 0.5, r: 0.035, height: 0.5, offset: 0.125 } }),
  paint: { base: '#1f2125', mid: '#45484e', light: '#8b9098', highlight: '#d4d8dd', wash: '#1e1610', washTint: '#a09a92', washStrength: 0.8,
    stoneTone: 0.08, rough: 0.6, metal: 0.2, over: OVER, dry: merge(DRY, { lo: 0.12, hi: 0.5, angle: 0, angleJitter: 0 }),
    details: [{ type: 'metalRaised', metal: 0.4, rough: 0.45, edge: '#d6dade', edgeOpacity: 0.95 }, { type: 'rustRecess', color: '#56260f', color2: '#9a5428', opacity: 0.7 }] } };

G.gold = { sculpt: merge(plain, { relief: 0.03, surfAmp: 0.5, surfFreq: 3, pits: 0.12, pitFreq: 10, pitThr: 0.78 }),
  paint: { base: '#5a3c0c', mid: '#b98f30', light: '#f7de88', highlight: '#fff4c6', wash: '#4a2a08', washTint: '#d0b080', washStrength: 0.7,
    stoneTone: 0, rough: 0.4, metal: 0.4, over: merge(OVER, { lo: -0.2, hi: 0.4 }), dry: merge(DRY, { lo: 0.05, hi: 0.4, angle: 0, angleJitter: 0 }),
    details: [{ type: 'metalRaised', metal: 0.5, rough: 0.35, edge: '#fff3c0', edgeOpacity: 0.75 }] } };

G.bone = { sculpt: merge(plain, { relief: 0.04, surfAmp: 0.4, surfFreq: 3, surfSx: 0.5, surfSy: 3, pits: 0.3, pitFreq: 20, pitThr: 0.72 }),
  paint: { base: '#55473a', mid: '#b2a283', light: '#ece2c4', highlight: '#fbf5e4', wash: '#5a3e24', washTint: '#c8b598', washStrength: 0.85,
    stoneTone: 0, rough: 0.85, over: merge(OVER, { lo: -0.3, hi: 0.5 }), dry: merge(DRY, { lo: 0.1, hi: 0.45, angle: 0, angleJitter: 0, texture: 0.6 }), details: [] } };

G.cloth = { sculpt: merge(plain, { relief: 0.05, surfAmp: 0.7, surfFreq: 1, surfOct: 2, weave: { f: 12, amp: 0.25 } }),
  paint: { base: '#2a0d0c', mid: '#6c1f1c', light: '#b4625a', highlight: '#c98078', wash: '#320b0a', washTint: '#b09090', washStrength: 0.7,
    stoneTone: 0, rough: 0.97, over: merge(OVER, { lo: -0.2, hi: 0.6 }), dry: merge(DRY, { lo: 0.1, hi: 0.55, angle: 0, angleJitter: 0, texture: 0.15, hiOpacity: 0 }),
    details: [{ type: 'weaveTint', amount: 0.12 }] } };

G.table = { sculpt: merge(plain, { relief: 0.012, surfAmp: 0.5, surfFreq: 2, surfOct: 4, normalStrength: 0.6 }),
  paint: { base: '#14171c', mid: '#1b1f26', light: '#2a3039', wash: '#101216', washTint: '#d0d0d0', washStrength: 0.4, washGlobal: 0,
    stoneTone: 0, rough: 0.98, over: merge(OVER, { lo: -0.4, hi: 0.6, opacity: 0.8 }),
    dry: merge(DRY, { lo: 0.2, hi: 0.9, opacity: 0.25, angle: 0, angleJitter: 0, hiOpacity: 0, texture: 0.6 }),
    details: [{ type: 'fibre', amount: 0.1 }] } };

/** Recipe table keyed 'style.slot' and bare generic ids. */
export const RECIPES = {};
for (const st of STYLE_IDS) for (const slot of STRUCT_SLOTS) {
  const r = S[st][slot];
  const atlas = slot === 'floor' || slot === 'wall';
  // floors and walls fill the screen; trim is seen on every wall top; the rest are small or dark
  const cell = atlas ? 224 : slot === 'trim' ? 224 : 160;
  RECIPES[`${st}.${slot}`] = { id: `${st}.${slot}`, style: st, slot, atlas, variants: atlas ? 8 : 1, cell, ...r };
}
for (const g of GENERIC_SLOTS) RECIPES[g] = { id: g, style: null, slot: g, atlas: false, variants: 1, cell: g === 'table' ? 256 : 128, ...G[g] };

// --- ground (the rock the dungeon is carved into, setting 'carved') ------------------------------
// One tileable cell per style. The builder maps it at 1 UV = 4 inches (twice the scale of the
// structural slots), so a cell reads as bedrock plates and fissures a few inches across rather
// than as more floor stones. Added after everything else so no existing recipe changes.
export const GROUND_SLOT = 'ground';
const GROUND_BASE = { border: 'none', periodic: [true, true], relief: 0.2, stoneBase: 0.7, stoneJitter: 0.22, tilt: 0.55,
  mortar: 0.002, mortarDepth: 0.08, bevel: 0.04, dome: 0.03, domeW: 0.3, profilePow: 2.2, knocks: 4,
  surfAmp: 0.32, surfFreq: 2.2, surfOct: 5, chips: 0.1, chipThr: 0.25, chipFreq: 5,
  crackStones: 0.55, crackW: 0.016, crackDepth: 0.45, crackFreq: 1.5, pits: 0.07, pitFreq: 26, pitThr: 0.78,
  warp: 0.14, warpFreq: 1.3, normalStrength: 1.4 };
const GD = {};
GD.dungeon = { // dark bedrock: broken plates, deep fissures, grey-brown with old-stone picks and a little moss
  sculpt: merge(GROUND_BASE, { layout: { type: 'voronoi', nx: 3, ny: 3, jitter: 1, mergeP: 0.35 }, crackStones: 0.6, fill: { freq: 1.7, thr: 0.35, below: 0.2, amount: 0.7 }, angular: true }),
  paint: { base: '#121315', mid: '#3c3c3e', light: '#958e80', highlight: '#c4bba8', wash: '#1c1a20', washTint: '#9c98a0', washStrength: 0.85,
    washGlobal: 0.14, washMortar: 0.2, picks: [{ color: '#4a4036' }, { color: '#3a3d33' }, { color: '#2c2f36' }, { color: '#5a554c', mix: 0.5 }],
    pickShare: 0.3, stoneTone: 0.16, over: merge(OVER, { lo: 0.25, hi: 0.72 }), dry: merge(DRY, { opacity: 0.7, face: 0.25, edge: 0.8, streakAlong: 12, streakAcross: 18 }),
    details: [{ type: 'moss', color: '#2c3618', color2: '#4a5626', thr: 0.55, opacity: 0.7 }, { type: 'fill', color: '#35322d', opacity: 0.9, rough: 0.95 }, { type: 'dust', color: '#4a463e', opacity: 0.35 }] } };
GD.cavern = { // natural cave rock: wavy plates, ochre and grey, damp hollows, moss and lichen
  sculpt: merge(GROUND_BASE, { layout: { type: 'voronoi', nx: 2, ny: 2, jitter: 1, mergeP: 0.5 }, warp: 0.1, tilt: 0.2, mortar: 0.0015, mortarDepth: 0.05, bevel: 0.035, surfAmp: 0.7, surfFreq: 1.6, profilePow: 1.6, crackStones: 0.9, crackW: 0.012, crackDepth: 0.25 }),
  paint: { base: '#2a241e', mid: '#7a6c5a', light: '#cdb894', highlight: '#e6d6b4', wash: '#33261b', washTint: '#a8977f', washStrength: 0.6,
    washGlobal: 0.14, washMortar: 0.15, picks: [{ color: '#86684c' }, { color: '#5f5b55' }, { color: '#6d4f3c' }], pickShare: 0.3, stoneTone: 0.12, stoneWarm: 0.06,
    over: merge(OVER, { lo: 0.18 }), dry: merge(DRY, { opacity: 0.85, lo: 0.28, face: 0.25, streakAlong: 12, streakAcross: 18 }),
    details: [{ type: 'damp', thr: 0.3, amount: 0.5, color: '#3c3833', gloss: 0.35 }, { type: 'moss', color: '#3f5320', color2: '#7a8e34', thr: 0.3, opacity: 0.9 },
      { type: 'lichen', color: '#aaa766', thr: 0.8, opacity: 0.5 }] } };
GD.sewer = { // packed wet earth with broken brick and stone rubble pressed into it (lead review p2: read as cobbles)
  sculpt: merge(GROUND_BASE, { layout: { type: 'none' }, relief: 0.14, warp: 0.05, mortar: 0.003, mortarDepth: 0.0, bevel: 0.02, dome: 0.15, domeW: 0.06,
    profilePow: 2, tilt: 0.9, stoneJitter: 0.25, surfAmp: 0.35, surfFreq: 3, surfOct: 5, crackStones: 0, pits: 0.2, pitFreq: 20, pitThr: 0.72, knocks: 0,
    grit: 0.08, finePits: 0.1, finePitDensity: 0.08,
    rubble: { n: 14, w: [0.12, 0.38], h: [0.35, 0.6], base: 0.72, earth: 0.42 } }),
  paint: { base: '#17110c', mid: '#3e3024', light: '#7a6650', highlight: '#9a8468', wash: '#120d08', washTint: '#9c8e78', washStrength: 0.85,
    washGlobal: 0.14, washMortar: 0.9, picks: [{ color: '#86412a', weight: 3 }, { color: '#a25a38', weight: 2 }, { color: '#8c7a5c', mix: 0.6 }, { color: '#5a4a3a' }],
    pickShare: 0, stoneTone: 0.16, stoneWarm: 0.05, over: merge(OVER, { lo: 0.15, hi: 0.7 }), dry: merge(DRY, { opacity: 0.55, lo: 0.3, face: 0.2, texture: 0.5 }),
    details: [{ type: 'damp', thr: 0.25, amount: 0.55, color: '#2e2a20', gloss: 0.35, wet: 0.9 }, { type: 'moss', color: '#2e3a16', color2: '#4c5824', thr: 0.5, opacity: 0.6 },
      { type: 'dust', color: '#2e241a', opacity: 0.5 }] } };
GD.lava = { // black basalt plates with glowing fissures between them and scorched rims
  sculpt: merge(GROUND_BASE, { layout: { type: 'voronoi', nx: 3, ny: 3, jitter: 0.85, mergeP: 0.3 }, warp: 0.07, warpFreq: 2, mortar: 0.016, mortarDepth: 0.6,
    bevel: 0.03, dome: 0.02, profilePow: 3, surfAmp: 0.14, surfFreq: 5, crackStones: 0.6, crackDepth: 0.5 }),
  paint: { base: '#0a090a', mid: '#262325', light: '#8a847d', highlight: '#b4ada3', wash: '#1a0e0e', washTint: '#a09a98', washStrength: 0.7, washGlobal: 0.08,
    picks: [{ color: '#322c2a' }, { color: '#18181c' }, { color: '#40322a', mix: 0.5 }], pickShare: 0.3, stoneTone: 0.18,
    over: merge(OVER, { lo: 0.35, hi: 0.8, opacity: 0.85 }), dry: merge(DRY, { lo: 0.2, hi: 0.6, opacity: 0.85, streakAcross: 40 }),
    details: [{ type: 'glow', color: '#ff3c06', hot: '#ff9a30', intensity: 1.0, thr: 0.15, rim: 0.12, scorch: '#2e1006' }] } };
GD.ice = { // glacier ice under wind-packed snow: faceted blue plates, clear ice, snow drifted in the low places
  sculpt: merge(GROUND_BASE, { layout: { type: 'voronoi', nx: 2, ny: 2, jitter: 1, mergeP: 0.4 }, relief: 0.16, warp: 0.12, mortar: 0.006, mortarDepth: 0.2,
    bevel: 0.04, iceShare: 0.55, iceFacets: { f: 6, amp: 0.12 }, crackStones: 0.3, pits: 0.03 }),
  paint: { base: '#1a2430', mid: '#5e6c7a', light: '#cbd6df', highlight: '#f0f5f8', wash: '#1c2c40', washTint: '#aab8c6', washStrength: 0.55, washGlobal: 0.06,
    washMortar: 0.12, picks: [{ color: '#55606c' }, { color: '#3c4652' }], pickShare: 0.25, stoneTone: 0.1, rough: 0.8,
    over: merge(OVER, { lo: 0.15, hi: 0.55, cavityBite: 0.8 }), dry: merge(DRY, { opacity: 0.8, face: 0.3, edgeWidth: 0.015, edge: 1.1 }),
    details: [{ type: 'ice', share: 0.55, mid: '#4a7c92', light: '#b6d6e2', rough: 0.2 },
      { type: 'translucent', deep: '#2f6680', edge: '#8cb4c4', cloud: '#c6dce4', width: 0.35, cloudAmt: 0.5 },
      { type: 'hairline', color: '#dfeaf0', width: 0.014, opacity: 0.5 },
      { type: 'frost', color: '#f0f6f9', lo: 0.35, hi: 0.75, opacity: 0.6 },
      { type: 'frost', color: '#eef3f6', lo: -0.2, hi: 0.12, opacity: 0.97, convex: 0, texture: 1.2, height: 0.25 }] } };
GD.tomb = { // drifted sand: wind ripples, no stones; fills the low ground between the sandstone ledges
  sculpt: { border: 'none', periodic: [true, true], layout: { type: 'none' }, relief: 0.06, stoneBase: 0.6, stoneJitter: 0, tilt: 0,
    mortar: 0, bevel: 0.001, dome: 0, chips: 0, crackStones: 0, pits: 0.1, pitFreq: 26, pitThr: 0.85, warp: 0.05, warpFreq: 1,
    surfAmp: 0.6, surfFreq: 2, surfSx: 3.5, surfSy: 0.6, surfOct: 3, normalStrength: 1.1 },
  paint: { base: '#7a5a38', mid: '#c8a470', light: '#e8d0a0', highlight: '#f2e2c0', wash: '#6a4a26', washTint: '#c8ae88', washStrength: 0.5, washGlobal: 0.06,
    stoneTone: 0, rough: 0.97, over: merge(OVER, { lo: -0.3, hi: 0.5 }), dry: merge(DRY, { lo: 0.15, hi: 0.55, opacity: 0.55, angle: 0, angleJitter: 0.4, texture: 0.6, hiOpacity: 0.3 }),
    details: [] } };
// The broken surface is only shown where the rock has shattered (blended by the builder), so its
// pieces are small and their joints fine: no dark outline round every plate.
for (const st of STYLE_IDS) {
  const g = GD[st];
  if (g.sculpt.layout.type === 'voronoi' && st !== 'ice') g.sculpt = merge(g.sculpt, { layout: { nx: Math.max(5, g.sculpt.layout.nx), ny: Math.max(5, g.sculpt.layout.ny), mergeP: 0.15 }, mortar: Math.min(g.sculpt.mortar, 0.004), mortarDepth: Math.min(g.sculpt.mortarDepth ?? 0.3, 0.2), bevel: 0.012, profilePow: 4, knocks: 0 });
  // angular shards (lead review p2: rounded plates read as crazy paving): straight cell edges with
  // almost no warp, strong per-piece tilt, a hard break at each edge
  if (g.sculpt.angular) g.sculpt = merge(g.sculpt, { warp: 0.012, warpFreq: 3, tilt: 0.9, stoneJitter: 0.3, dome: 0, chips: 0.04, chipThr: 0.4, layout: { jitter: 1, nx: 6, ny: 6, mergeP: 0.25 }, hairline: 0.4, hairStones: 0.5, grit: 0.05 });
  g.paint = merge(g.paint, { washMortar: Math.min(g.paint.washMortar ?? 0.5, 0.1), washStrength: Math.min(g.paint.washStrength ?? 0.8, 0.6), over: { cavityBite: 0.4 }, dry: { edge: 0.45, edgeWidth: 0.02, hiOpacity: 0.15 } });
}
// Second and third ground surfaces (lead review: break the cell look, kill the repeat). The builder
// blends `<style>.groundA` (the bare surface: large unbroken sweeps of stone, earth, sand or snow
// with fine texture and a few long fractures) with `<style>.ground` (the broken surface: shattered
// pieces, rubble, scree) by a world-space mask, slope and height; `<style>.cliff` is the rim wall:
// horizontal strata and vertical fissures at wall scale. All single tileable cells.
const BARE = { border: 'none', periodic: [true, true], layout: { type: 'none' }, relief: 0.2, stoneBase: 0.6, stoneJitter: 0, tilt: 0,
  mortar: 0, bevel: 0.001, dome: 0, chips: 0.05, chipThr: 0.3, chipFreq: 4, knocks: 0,
  crackStones: 1, crackW: 0.004, crackDepth: 0.07, crackFreq: 0.5, pits: 0.04, pitFreq: 30, pitThr: 0.8,
  surfAmp: 0.7, surfFreq: 1.3, surfOct: 6, warp: 0.1, warpFreq: 1, normalStrength: 1.3 };
const CLIFF = { border: 'none', periodic: [true, true], relief: 0.3, stoneBase: 0.7, stoneJitter: 0.25, tilt: 0.6,
  mortar: 0.002, mortarDepth: 0.18, bevel: 0.014, dome: 0, profilePow: 4, knocks: 0,
  surfAmp: 0.5, surfFreq: 1.4, surfOct: 5, chips: 0.1, chipThr: 0.25, chipFreq: 4,
  crackStones: 0.4, crackW: 0.012, crackDepth: 0.3, pits: 0.05, pitFreq: 26, pitThr: 0.8, warp: 0.1, warpFreq: 1,
  layout: { type: 'strata', bands: 5, bandJitter: 0.7, wave: 0.3, minW: 0.5, maxW: 1.6, periodic: true, periodicY: true }, normalStrength: 1.4 };
const GA = {}, GC = {};
const gp = (st, o) => merge(GD[st].paint, o);
GA.dungeon = { sculpt: merge(BARE, {}),   // quarried bedrock: smooth worked faces, tool marks, a few long fractures
  paint: gp('dungeon', { washMortar: 0, washStrength: 0.7, pickShare: 0, stoneTone: 0, dry: { opacity: 0.6, face: 0.3, angle: 0.4, angleJitter: 0 },
    details: [{ type: 'grain', fx: 0.6, fy: 14, amount: 0.07 }, { type: 'moss', color: '#2c3618', color2: '#4a5626', thr: 0.6, opacity: 0.6 }, { type: 'dust', color: '#4a463e', opacity: 0.3 }] }) };
GA.cavern = { sculpt: merge(BARE, { surfAmp: 0.9, surfFreq: 1.0, surfSx: 1, surfSy: 2.2, crackDepth: 0.15 }),   // flowstone: smooth wavy sheets
  paint: gp('cavern', { washMortar: 0, pickShare: 0, stoneTone: 0, dry: { opacity: 0.7, face: 0.35 } }) };
GA.sewer = { sculpt: merge(BARE, { relief: 0.12, surfAmp: 0.5, surfFreq: 2.2, crackDepth: 0.05, crackW: 0.004, pits: 0.2, pitFreq: 22, pitThr: 0.7 }),   // packed earth
  paint: { base: '#140f0a', mid: '#3a2c20', light: '#6e5a44', highlight: '#8a755c', wash: '#120d08', washTint: '#8c7c66', washStrength: 0.8, washGlobal: 0.12,
    stoneTone: 0, rough: 0.97, over: merge(OVER, { lo: 0.1, hi: 0.7 }), dry: merge(DRY, { opacity: 0.45, lo: 0.3, hi: 0.7, texture: 0.6, face: 0.15, hiOpacity: 0.1 }),
    details: [{ type: 'damp', thr: 0.35, amount: 0.5, color: '#2e2a20', gloss: 0.3 }, { type: 'moss', color: '#2c3616', color2: '#4a5424', thr: 0.6, opacity: 0.5 }] } };
GA.lava = { sculpt: merge(BARE, { surfAmp: 0.8, surfFreq: 1.6, surfSx: 1.8, surfSy: 1, warp: 0.25, crackDepth: 0.25 }),   // ropey pahoehoe basalt
  paint: gp('lava', { pickShare: 0, stoneTone: 0, details: [] }) };
GA.ice = { sculpt: merge(BARE, { relief: 0.1, surfAmp: 0.6, surfFreq: 1.4, surfSx: 2.5, surfSy: 0.6, crackDepth: 0, crackStones: 0, pits: 0.02, chips: 0 }),   // wind-packed snow
  paint: { base: '#9fb2c2', mid: '#d4e0e8', light: '#f2f6f9', highlight: '#ffffff', wash: '#7890a8', washTint: '#c8d4e0', washStrength: 0.35, washGlobal: 0.04,
    stoneTone: 0, rough: 0.9, over: merge(OVER, { lo: -0.3, hi: 0.5 }), dry: merge(DRY, { opacity: 0.5, lo: 0.2, hi: 0.6, angle: 0, angleJitter: 0, texture: 0.5, hiOpacity: 0.4 }), details: [] } };
GA.tomb = { sculpt: merge(BARE, { relief: 0.12, surfAmp: 0.4, surfFreq: 1.2, crackDepth: 0.05, crackW: 0.004 }),   // wind-smoothed sandstone
  paint: gp('tomb', { washMortar: 0, pickShare: 0, stoneTone: 0, dry: { opacity: 0.6, streakAcross: 14, angle: 0, angleJitter: 0 }, details: [{ type: 'dust', color: '#cdb088', opacity: 0.3 }] }) };
GC.dungeon = { sculpt: CLIFF, paint: gp('dungeon', { washMortar: 0.15, details: [{ type: 'damp', thr: 0.4, amount: 0.4, color: '#3a3a40', gloss: 0.2 }] }) };
GC.cavern = { sculpt: merge(CLIFF, { layout: merge(CLIFF.layout, { wave: 0.45 }) }), paint: gp('cavern', { washMortar: 0.1 }) };
GC.sewer = { sculpt: merge(CLIFF, { layout: merge(CLIFF.layout, { bands: 7, wave: 0.15 }) }),
  paint: gp('sewer', { washMortar: 0.2, details: [{ type: 'damp', thr: 0.3, amount: 0.5, color: '#2e2a20', gloss: 0.35 }] }) };
GC.lava = { sculpt: merge(CLIFF, { layout: { type: 'voronoi', nx: 6, ny: 2, jitter: 0.7, ax: 1, ay: 0.3, mergeP: 0.15 } }), paint: gp('lava', { details: [] }) };
GC.ice = { sculpt: merge(CLIFF, { iceShare: 0.7, iceFacets: { f: 7, amp: 0.16 } }),
  paint: gp('ice', { details: [{ type: 'ice', share: 0.7, mid: '#4a7c92', light: '#b6d6e2', rough: 0.2 }, { type: 'hairline', color: '#dfeaf0', width: 0.014, opacity: 0.5 },
    { type: 'snowcap', color: '#eef3f6', lo: 0.3, hi: 0.6, opacity: 0.9 }] }) };
GC.tomb = { sculpt: merge(CLIFF, { layout: merge(CLIFF.layout, { bands: 6, wave: 0.12, minW: 1.2, maxW: 2.4 }), tilt: 0.2, surfAmp: 0.25 }), paint: gp('tomb', { washMortar: 0.2, details: [{ type: 'dust', color: '#cdb088', opacity: 0.4 }] }) };
for (const st of STYLE_IDS) {
  RECIPES[`${st}.groundA`] = { id: `${st}.groundA`, style: st, slot: 'groundA', atlas: false, variants: 1, cell: 256, ...GA[st] };
  RECIPES[`${st}.cliff`] = { id: `${st}.cliff`, style: st, slot: 'cliff', atlas: false, variants: 1, cell: 256, ...GC[st] };
}
for (const st of STYLE_IDS) RECIPES[`${st}.${GROUND_SLOT}`] = { id: `${st}.${GROUND_SLOT}`, style: st, slot: GROUND_SLOT, atlas: false, variants: 1, cell: 256, ...GD[st] };

// --- prop surfaces (v2) -------------------------------------------------------------------------
// Single tileable cells for the rebuilt sculpted props, used through src/props/materials.js with
// triplanar mapping (no UVs needed). Appended after everything else: no existing recipe changes.
export const PROP_SURFACES = ['carved', 'fungus', 'feltcloth', 'charred', 'ash', 'grainwood'];
// carved: the style's stone without joints, dressed with fine chisel strokes (statues, altars,
// sarcophagi, obelisks, column drums); basecoat lifted toward the mid tone, wash kept for the cuts
const CARVED = { border: 'none', periodic: [true, true], layout: { type: 'none' }, stoneBase: 0.6, stoneJitter: 0, tilt: 0,
  mortar: 0, bevel: 0.001, dome: 0, chips: 0.05, chipThr: 0.35, crackStones: 0, knocks: 0, warp: 0, relief: 0.07,
  surfAmp: 0.45, surfFreq: 2.5, surfOct: 4, pits: 0.06, pitFreq: 18, pitThr: 0.8, chisel: 0.035, chiselSpacing: 0.07,
  grit: 0.03, finePits: 0.05, hairline: 0.1, hairStones: 1, normalStrength: 1.3 };
for (const st of STYLE_IDS) {
  const base = S[st].stone.paint;
  RECIPES[`${st}.carved`] = { id: `${st}.carved`, style: st, slot: 'carved', atlas: false, variants: 1, cell: 256,
    sculpt: { ...CARVED },
    paint: merge(base, { base: base.mid ?? base.base, washStrength: (base.washStrength ?? 0.8) * 0.65, pickShare: 0, washMortar: 0,
      dry: { face: 0.35, edge: 0.6, opacity: 0.85 }, details: (base.details || []).filter(d => d.type === 'dust' || d.type === 'moss') }) };
}
// fungus: soft, slightly translucent cap flesh with speckles and fine radial streaks (caps and stems
// of the cavern toadstools; the shader adds a velvet sheen and wrap light)
RECIPES.fungus = { id: 'fungus', style: null, slot: 'fungus', atlas: false, variants: 1, cell: 256,
  sculpt: merge(plain, { relief: 0.03, surfAmp: 0.6, surfFreq: 1.5, surfSx: 0.5, surfSy: 3, surfOct: 4, pits: 0.25, pitFreq: 9, pitThr: 0.74, finePits: 0, grit: 0.01 }),
  paint: { base: '#3c2a30', mid: '#8a6a6a', light: '#d8c2b0', highlight: '#efe2d2', wash: '#4a2a34', washTint: '#c8b0b0', washStrength: 0.75,
    stoneTone: 0, rough: 0.82, over: merge(OVER, { lo: -0.4, hi: 0.5 }), dry: merge(DRY, { lo: 0.05, hi: 0.5, opacity: 0.55, angle: Math.PI / 2, angleJitter: 0, streakAlong: 3, streakAcross: 22, texture: 0.6, face: 0.3, hiOpacity: 0.2 }),
    details: [{ type: 'lichen', color: '#e8dcc0', thr: 0.82, opacity: 0.7 }, { type: 'damp', thr: 0.3, amount: 0.25, color: '#6a5058', gloss: 0.2, wet: 0.4 }] } };
// felt cloth: dense, fine nap, folds catch the drybrush; replaces the knit look on props
RECIPES.feltcloth = { id: 'feltcloth', style: null, slot: 'feltcloth', atlas: false, variants: 1, cell: 256,
  sculpt: merge(plain, { relief: 0.04, surfAmp: 0.8, surfFreq: 1, surfOct: 3, finePits: 0, grit: 0.06 }),
  paint: { base: '#2a0d0c', mid: '#6c1f1c', light: '#b06058', highlight: '#c98078', wash: '#320b0a', washTint: '#b09090', washStrength: 0.65,
    stoneTone: 0, rough: 0.98, over: merge(OVER, { lo: -0.3, hi: 0.6 }), dry: merge(DRY, { lo: 0.15, hi: 0.6, opacity: 0.6, angle: 0, angleJitter: 0.3, texture: 0.25, face: 0.2, hiOpacity: 0 }),
    details: [{ type: 'fibre', amount: 0.08 }] } };
// charred wood: split, crazed char in blocks with a dull ember glow deep in the cracks
RECIPES.charred = { id: 'charred', style: null, slot: 'charred', atlas: false, variants: 1, cell: 256,
  sculpt: merge(TILE2, { layout: { type: 'voronoi', nx: 6, ny: 3, jitter: 0.8, ax: 0.6, ay: 1.4 }, relief: 0.06, mortar: 0.014, bevel: 0.02, dome: 0.15, domeW: 0.12,
    surfAmp: 0.3, surfFreq: 5, surfSx: 0.3, surfSy: 3, crackStones: 0.4, pits: 0, knocks: 0, finePits: 0 }),
  paint: { base: '#0b0a0a', mid: '#1e1b1a', light: '#5a5550', highlight: '#7a746c', wash: '#0a0606', washTint: '#a09890', washStrength: 0.7,
    stoneTone: 0.2, rough: 0.92, over: OVER, dry: merge(DRY, { lo: 0.2, hi: 0.6, opacity: 0.6, angle: 0, angleJitter: 0 }),
    details: [{ type: 'glow', color: '#c02a04', hot: '#ff7a20', intensity: 0.55, thr: 0.35, rim: 0.05, scorch: '#1a0804' }] } };
// ash: soft grey powder with a few charcoal flecks
RECIPES.ash = { id: 'ash', style: null, slot: 'ash', atlas: false, variants: 1, cell: 256,
  sculpt: merge(plain, { relief: 0.03, surfAmp: 0.7, surfFreq: 2.5, surfOct: 4, pits: 0.2, pitFreq: 14, pitThr: 0.8, grit: 0.08 }),
  paint: { base: '#2a2826', mid: '#5c5854', light: '#a8a39c', highlight: '#cac4bc', wash: '#2a2624', washTint: '#c0b8b0', washStrength: 0.5,
    stoneTone: 0, rough: 0.99, over: merge(OVER, { lo: -0.3, hi: 0.6 }), dry: merge(DRY, { lo: 0.1, hi: 0.5, opacity: 0.6, angle: 0, angleJitter: 3, texture: 0.7 }),
    details: [{ type: 'lichen', color: '#141210', thr: 0.86, opacity: 0.8 }] } };
// grain-only wood (no board joints) for turned and carved prop wood
RECIPES.grainwood = { id: 'grainwood', style: null, slot: 'grainwood', atlas: false, variants: 1, cell: 256,
  sculpt: merge(plain, { relief: 0.04, surfAmp: 0.5, surfFreq: 5, surfSx: 0.2, surfSy: 4, surfOct: 3, finePits: 0, grit: 0.02 }),
  paint: merge(G.wood.paint, { pickShare: 0, stoneTone: 0, washMortar: 0 }) };

export function getRecipe(id) {
  if (RECIPES[id]) return RECIPES[id];
  // 'dungeon.wood' -> generic wood: props share one set of generic materials across styles
  const tail = String(id).split('.').pop();
  if (GENERIC_SLOTS.includes(tail)) return RECIPES[tail];
  throw new Error(`unknown paint recipe: ${id}`);
}
