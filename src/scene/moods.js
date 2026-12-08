// Pure data: lighting moods and per-style tints. Colours are sRGB [r,g,b] in 0..1 so the stage can
// cross-fade any field by plain component lerp. Angles are degrees: az 0 = light comes from +Z (the
// south edge of the map), el 90 = straight overhead.

const hex = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const mul = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

export const MOODS = {
  // Product-photo desk lamp: warm white, high overhead (el 68) so floors inside 2 inch walls are lit,
  // with a strong cool fill from the opposite side so shadowed faces keep their paint.
  lamp: {
    bg: hex(0x15120f), exposure: 1.18,
    hemiSky: hex(0xd8e0ee), hemiGround: hex(0x545a68), hemiI: 1.3,
    keyColor: hex(0xffeAd2), keyI: 4.1, keyAz: 34, keyEl: 68,
    rimColor: hex(0xb4c4e2), rimI: 0.85, rimAz: 214, rimEl: 42,
    pointScale: 0.07, shadowLights: false, tableLift: 1.0, lmFlame: 0.0, lmGlow: 0.12, tintAmount: 0.25,
    // v2 pipeline: post grade, bloom, occlusion, depth of field, carved-setting light pool
    gWB: [1.02, 1.0, 0.975], gSat: 1.08, gContrast: 0.14, gLift: [0.006, 0.007, 0.011], gVignette: 0.2, gGrain: 0.012,
    bloomStrength: 0.35, bloomRadius: 0.45, bloomThreshold: 0.45, aoStrength: 1.0, aoFloor: 0.22, dofAperture: 0.24,
    foInset: -1.5, foWidth: 12, foFloor: 0.03, rimGlow: [0.16, 0.2, 0.28], fogLift: [0.016, 0.02, 0.028],
  },
  // Dim blue-grey room, the torches carry the scene (real pooled lights near the camera plus the
  // baked light map everywhere else).
  torch: {
    bg: hex(0x07090e), exposure: 1.45,
    hemiSky: hex(0x5574a8), hemiGround: hex(0x1a1f2c), hemiI: 1.45,
    keyColor: hex(0x7088b0), keyI: 0.0, keyAz: 38, keyEl: 48,
    rimColor: hex(0x6f8cc0), rimI: 0.32, rimAz: 215, rimEl: 28,
    pointScale: 1.0, shadowLights: true, tableLift: 0.8, lmFlame: 0.65, lmGlow: 1.0, tintAmount: 1,
    gWB: [1.0, 1.0, 1.0], gSat: 1.06, gContrast: 0.08, gLift: [0.004, 0.007, 0.016], gVignette: 0.3, gGrain: 0.014,
    bloomStrength: 0.8, bloomRadius: 0.55, bloomThreshold: 0.3, aoStrength: 0.85, aoFloor: 0.3, dofAperture: 0.38,
    foInset: -1, foWidth: 14, foFloor: 0.4, rimGlow: [0.07, 0.1, 0.17], fogLift: [0.008, 0.011, 0.02],
  },
  // Nearly black: emissives, glowing liquids and crystals, embers, and a faint cool rim.
  dark: {
    bg: hex(0x030305), exposure: 1.0,
    hemiSky: hex(0x2a3550), hemiGround: hex(0x0a0b10), hemiI: 0.3,
    keyColor: hex(0x404c70), keyI: 0.0, keyAz: 38, keyEl: 48,
    rimColor: hex(0x6a82b8), rimI: 1.0, rimAz: 215, rimEl: 22,
    pointScale: 0.14, shadowLights: false, tableLift: 0.6, lmFlame: 0.1, lmGlow: 1.25, tintAmount: 1,
    gWB: [1.0, 1.0, 1.0], gSat: 1.1, gContrast: 0.06, gLift: [0.003, 0.004, 0.009], gVignette: 0.45, gGrain: 0.014,
    bloomStrength: 0.9, bloomRadius: 0.65, bloomThreshold: 0.2, aoStrength: 0.7, aoFloor: 0.35, dofAperture: 0.38,
    foInset: 0, foWidth: 14, foFloor: 0.35, rimGlow: [0.035, 0.05, 0.09], fogLift: [0.004, 0.005, 0.01],
  },
};

// tint multiplies the sky/key/rim colour, cast is mixed into the room background, glow replaces
// LightSpec colour 'style', bounce is a low-angle coloured fill (the colour the terrain throws back).
export const STYLE_TINTS = {
  dungeon: { tint: hex(0xffffff), cast: hex(0x0a0908), glow: hex(0x9ad7ff), bounce: null, keyScale: 1.0, grade: { wb: [1, 1, 1], lift: [0, 0, 0], sat: 1, bloom: 1 } },
  cavern:  { tint: hex(0xf2f0e4), cast: hex(0x070a09), glow: hex(0x7ee8b0), bounce: { color: hex(0x3a8f78), i: 0.3 }, keyScale: 1.08, grade: { wb: [0.99, 1.0, 0.99], lift: [0, 0.004, 0.003], sat: 1, bloom: 1 } },
  // sewer: a faint damp green cast that leaves the brick red; the bounce off the sludge is olive
  sewer:   { tint: hex(0xe4eed6), cast: hex(0x080a06), glow: hex(0x9ae04a), bounce: { color: hex(0x5e7a2c), i: 0.3 }, keyScale: 1.0, grade: { wb: [0.99, 1.01, 0.97], lift: [0.002, 0.004, 0], sat: 1, bloom: 1 } },
  lava:    { tint: hex(0xffd8b8), cast: hex(0x0c0605), glow: hex(0xff6a20), bounce: { color: hex(0xff4410), i: 0.6 }, keyScale: 1.12, grade: { wb: [1.03, 0.995, 0.95], lift: [0.006, 0.002, 0], sat: 1.02, bloom: 1.1 } },
  ice:     { tint: hex(0xc4e0ff), cast: hex(0x05080e), glow: hex(0x80d8ff), bounce: { color: hex(0x5fb0ff), i: 0.5 }, keyScale: 1.05, grade: { wb: [0.97, 1.0, 1.04], lift: [0, 0.003, 0.008], sat: 0.98, bloom: 0.9 } },
  // tomb: warm sandstone throws warm light back, so even the torch-mood ambient is amber, not blue
  tomb:    { tint: hex(0xffd49a), cast: hex(0x0d0905), glow: hex(0xffc860), bounce: { color: hex(0xe09a48), i: 0.55 }, keyScale: 1.05, grade: { wb: [1.03, 1.0, 0.95], lift: [0.006, 0.003, 0], sat: 1, bloom: 1 } },
};

export const MOOD_IDS = Object.keys(MOODS);

/** Flat numeric/colour dictionary for a mood + style; the stage lerps every field. */
export function resolveMood(mood, styleId) {
  const m = MOODS[mood] || MOODS.lamp;
  const s = STYLE_TINTS[styleId] || STYLE_TINTS.dungeon;
  const bounce = s.bounce || { color: [0, 0, 0], i: 0 };
  const g = s.grade || { wb: [1, 1, 1], lift: [0, 0, 0], sat: 1, bloom: 1 };
  // Bounce matters most under the lamp and in the dark (glowing floor), less under torches.
  const bk = mood === 'lamp' ? 0.35 : mood === 'torch' ? 0.8 : 0.5;
  // lamp is a white desk lamp: style tints only nudge it
  const ta = m.tintAmount ?? 1;
  const tint = mix([1, 1, 1], s.tint, ta);
  return {
    bg: mix(m.bg, s.cast, 0.5 * ta),
    exposure: m.exposure,
    hemiSky: mul(m.hemiSky, tint),
    hemiGround: add(mul(m.hemiGround, tint), bounce.color, 0.2 * bounce.i * bk),
    hemiI: m.hemiI,
    keyColor: mul(m.keyColor, tint), keyI: m.keyI * (1 + (s.keyScale - 1) * ta), keyAz: m.keyAz, keyEl: m.keyEl,
    rimColor: mul(m.rimColor, tint), rimI: m.rimI, rimAz: m.rimAz, rimEl: m.rimEl,
    bounceColor: bounce.color, bounceI: bounce.i * bk * (mood === 'dark' ? 0.8 : 0.9),
    glow: s.glow,
    pointScale: m.pointScale,
    tableLift: m.tableLift,
    shadowLights: m.shadowLights ? 1 : 0,
    lmFlame: m.lmFlame ?? 0, lmGlow: m.lmGlow ?? 0,
    gWB: mul(m.gWB, g.wb), gSat: m.gSat * g.sat, gContrast: m.gContrast, gLift: add(m.gLift, g.lift, 1),
    gVignette: m.gVignette, gGrain: m.gGrain,
    bloomStrength: m.bloomStrength * g.bloom, bloomRadius: m.bloomRadius, bloomThreshold: m.bloomThreshold,
    aoStrength: m.aoStrength, aoFloor: m.aoFloor, dofAperture: m.dofAperture,
    foInset: m.foInset, foWidth: m.foWidth, foFloor: m.foFloor, rimGlow: m.rimGlow, fogLift: m.fogLift,
  };
}

export function lerpParams(a, b, t, out = {}) {
  for (const k in b) {
    const x = a[k], y = b[k];
    if (Array.isArray(y)) out[k] = [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
    else out[k] = x + (y - x) * t;
  }
  return out;
}
