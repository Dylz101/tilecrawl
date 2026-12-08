// Per-style character of the carved setting: how the rock top sits against the walls, how rough it
// is, and which decorations dress it. Plain data so it can be tuned without touching the builders.
//
// nominal  rock top above a room's floor where no wall was measured (inches)
// off      how far below a measured wall top the rock stays at the wall (caps stay proud)
// amp      relief amplitude away from the walls; fissure depth; outcrop height; swell over the apron
// rubble   scattered boulders on the rock (count per 100 square inches near the rooms)
// rim      'cliff' (layered wall), 'spires' (stalagmite forest), 'columns' (basalt prisms),
//          'shards' (ice), 'mesa' (sandstone cliffs with strata)
// ledge/ledgeSteps: stepped terraces (riser height, number of steps over the field's range);
// quarry: step height of the worked faces stepping down toward the walls; shard/shatterAmp: piece
// size and lift in shattered clusters; blend: what shows the broken surface (`<style>.ground`) rather
// than the bare one (`<style>.groundA`): mask (shatter clusters), frac (along fractures), low (hollows),
// steep (slopes), near (beside walls), bias; bands: shatter runs as bands through the earth (sewer).
export const SETTING_STYLES = {
  dungeon: { seed: 101, nominal: 1.9, off: 0.1, amp: 0.9, fissure: 0.3, outcrop: 1.2, swell: 1.6, rubble: 5, plate: 3.4, rim: 'cliff',
    ledge: 0.55, ledgeSteps: 3, quarry: 0.3, shard: 1.3, shatterAmp: 0.32,
    blend: { mask: 1.0, frac: 0.5, low: 0.55, steep: 0.2, near: -0.6 },
    extras: ['foundations'], tint: { low: [0.82, 0.8, 0.76], patch: [0.92, 0.95, 0.86] } },
  cavern: { seed: 202, nominal: 1.75, off: 0.14, amp: 1.0, fissure: 0.25, outcrop: 1.5, swell: 2.0, rubble: 5, plate: 4.2, rim: 'spires',
    ledge: 0.18, ledgeSteps: 4, shard: 1.5, shatterAmp: 0.25,
    blend: { mask: 0.8, frac: 0.3, low: 0.9, steep: -0.6 },
    extras: ['stalagmites', 'fungus'], tint: { raised: [1.08, 1.0, 0.9], low: [0.78, 0.8, 0.74], patch: [0.9, 0.95, 1.04] } },
  sewer: { seed: 303, nominal: 1.9, off: 0.1, amp: 0.6, fissure: 0.15, outcrop: 0.8, swell: 1.4, rubble: 5, plate: 2.6, rim: 'cliff',
    ledge: 0.12, ledgeSteps: 3, quarry: 0.12, shard: 1.0, shatterAmp: 0.22,
    blend: { mask: 1.1, frac: 0.2, low: 0.2, steep: 0.2, bands: true },
    extras: ['bricks', 'pipes', 'roots'], tint: { low: [0.7, 0.76, 0.62] } },
  lava: { seed: 404, nominal: 1.75, off: 0.14, amp: 0.85, fissure: 0.45, outcrop: 1.3, swell: 1.8, rubble: 5, plate: 3.0, rim: 'columns',
    ledge: 0.3, ledgeSteps: 3, shard: 1.6, shatterAmp: 0.35,
    blend: { mask: 0.95, frac: 0.4, low: 0.3 },
    extras: ['basalt', 'fissureGlow'], tint: { low: [0.7, 0.66, 0.64], patch: [1.05, 0.95, 0.92] } },
  ice: { seed: 505, nominal: 1.75, off: 0.14, amp: 0.95, fissure: 0.25, outcrop: 1.5, swell: 2.0, rubble: 2, plate: 4.5, rim: 'shards',
    ledge: 0.45, ledgeSteps: 3, shard: 2.0, shatterAmp: 0.2,
    blend: { mask: 0.2, frac: 0.9, low: -0.2, steep: 1.6, bias: -0.1 },
    extras: ['shards'], tint: { raised: [0.96, 0.99, 1.03], low: [1.04, 1.05, 1.07] } },
  tomb: { seed: 606, nominal: 1.9, off: 0.1, amp: 0.55, fissure: 0.15, outcrop: 0.9, swell: 1.6, rubble: 2, plate: 4.5, rim: 'mesa',
    ledge: 0.6, ledgeSteps: 4, quarry: 0.25, shard: 2.2, shatterAmp: 0.12,
    blend: { mask: 0.15, frac: 0, low: 1.1, steep: -2.4, near: 0.1, bias: -0.8 },
    extras: ['blocks'], tint: { raised: [0.94, 0.86, 0.76], low: [1.04, 1.02, 0.97] } },
};

/** Inches from the grid to the ring of rim walls, by grid size: just past the edge of the light pool. */
export function rimGap(d) {
  return Math.round(13 + 0.12 * Math.max(d.w, d.h) * 2);
}
