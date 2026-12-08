// What goes in a room, by style family and role. Each entry is { t, type, how, ... }:
//   t     tier at which the entry applies: 0 required, 1 light, 2 furnished, 3 cluttered. Dressing level d runs
//         every entry with t <= d, in tier order, so a lower level is always a subset of a higher one.
//   type  a prop type, a weighted list [[type, w]], or '*scatter' / '*accent' / '*camp' (cave flavours)
//   how   wall | corner | far | centre | natural | open | decor | pair | flank | @tableSet | @stools | @pillars | @sarc | @around | @cluster
//   n     count to add: number, [lo, hi] or { per, min, max } (one per `per` tiles of floor)
//   tot   count to reach in total (counts props of that type already there, such as the plan feature)
const E_ = (t, type, how, o = {}) => ({ t, type, how, ...o });
const W = E_;

const BARRELS = [['barrel', 3], ['crate', 2]];
const SCATTER = [['bones', 1], ['rubble', 1]];

export const DUNGEON = {
  entrance: [W(1, 'banner', 'decor', { n: [2, 3] }), W(1, 'statue', 'pair', { n: 1 }), W(2, 'statue', 'pair', { n: 1, minA: 12 }), W(2, 'brazier', 'corner', { tot: 1 }),
    W(3, 'barrel', 'corner', { n: [1, 2] }), W(3, 'crate', 'corner', { n: 1 }), W(3, 'rubble', 'natural', { n: 1, where: 'corner' }), W(3, 'bones', 'natural', { n: 1 }), W(3, 'banner', 'decor', { n: 1 })],
  guard: [W(1, 'table', '@tableSet', { stools: 2 }), W(2, 'weapon_rack', 'wall', { tot: { per: 6, min: 1, max: 3 } }), W(2, 'barrel', 'corner', { n: 1 }), W(2, 'stool', '@stools', { n: 2 }),
    W(3, 'crate', 'corner', { n: 1 }), W(3, 'banner', 'decor', { n: 1 }), W(3, 'bones', 'natural', { n: [1, 2] }), W(3, 'weapon_rack', 'wall', { n: 1 }), W(3, 'stool', '@stools', { n: 2 })],
  hall: [W(1, 'pillar', '@pillars'), W(2, 'banner', 'decor', { n: { per: 6, min: 2, max: 5 } }), W(2, 'statue', 'pair', { n: 1 }), W(2, 'brazier', 'pair', { n: 1 }),
    W(3, 'table', '@tableSet', { stools: 4, minA: 14 }), W(3, 'barrel', 'corner', { n: [1, 3] }), W(3, 'bones', 'natural', { n: 2 }), W(3, 'statue', 'pair', { n: 1 })],
  quarters: [W(1, 'bed', 'wall', { tot: 1 }), W(2, 'bed', 'wall', { tot: { per: 4, min: 2, max: 4 } }), W(2, 'table', '@tableSet', { stools: 1, minA: 6 }), W(2, 'barrel', 'corner', { n: 1 }),
    W(3, 'bed', 'wall', { n: 1 }), W(3, 'stool', '@stools', { n: 1 }), W(3, 'crate', 'corner', { n: 1 }), W(3, 'urns', 'corner', { n: 1 }), W(3, 'bones', 'natural', { n: 1 })],
  storage: [W(1, BARRELS, 'corner', { n: 3 }), W(2, BARRELS, 'wall', { n: { per: 1.2, min: 3, max: 8 } }), W(3, BARRELS, 'wall', { n: { per: 1, min: 3, max: 8 } }), W(3, 'rubble', 'natural', { n: 1 }), W(3, 'bones', 'natural', { n: 1 })],
  shrine: [W(1, 'altar', 'far', { tot: 1 }), W(1, 'candles', '@around', { anchor: 'altar', offs: [[-1.25, 0], [1.25, 0]] }), W(1, 'banner', 'decor', { n: 2, far: true }), W(2, 'brazier', 'pair', { n: 1 }), W(2, 'statue', 'pair', { n: 1 }),
    W(3, 'urns', 'corner', { n: 2 }), W(3, 'candles', 'natural', { n: [1, 2] }), W(3, 'bones', 'natural', { n: 1 })],
  library: [W(1, 'bookshelf', 'wall', { tot: 3 }), W(1, 'table', '@tableSet', { stools: 1, minA: 4 }), W(1, 'candles', 'corner', { n: 1 }), W(2, 'bookshelf', 'wall', { tot: { per: 2, min: 4, max: 7 } }), W(2, 'stool', '@stools', { n: 1 }), W(2, 'candles', 'corner', { n: 1 }),
    W(3, 'bookshelf', 'wall', { n: 2 }), W(3, 'candles', 'corner', { n: 2 }), W(3, 'urns', 'corner', { n: 1 }), W(3, 'stool', '@stools', { n: 2 })],
  crypt: [W(1, 'sarcophagus', '@sarc', { tot: { per: 5, min: 1, max: 3 } }), W(2, 'sarcophagus', '@sarc', { tot: { per: 3, min: 2, max: 5 } }), W(2, 'urns', 'corner', { n: { per: 5, min: 1, max: 3 } }),
    W(2, 'candles', '@around', { anchor: 'sarcophagus', offs: [[-0.8, -0.7], [0.8, -0.7]] }), W(3, 'bones', 'natural', { n: 2 }), W(3, 'statue', 'pair', { n: 1 }), W(3, 'rubble', 'natural', { n: 1 }), W(3, 'candles', 'corner', { n: 2 })],
  prison: [W(1, 'cage', 'wall', { tot: 1 }), W(1, 'shackles', 'decor', { n: 2 }), W(2, 'cage', 'wall', { tot: { per: 3, min: 2, max: 4 } }), W(2, 'shackles', 'decor', { n: 2 }), W(2, 'bones', 'natural', { n: 1 }), W(2, 'barrel', 'corner', { n: 1 }),
    W(3, 'table', '@tableSet', { stools: 1, minA: 6 }), W(3, 'bones', 'natural', { n: 2 }), W(3, 'rubble', 'natural', { n: 1 }), W(3, 'cage', 'wall', { tot: 5 }), W(3, 'shackles', 'decor', { n: 2 })],
  lair: [W(1, 'bones', 'natural', { n: 2 }), W(2, 'bones', 'natural', { n: { per: 3, min: 1, max: 3 } }), W(2, 'rubble', 'natural', { n: 2, where: 'corner' }), W(2, 'barrel', 'corner', { n: 1 }),
    W(3, 'bones', 'natural', { n: 3 }), W(3, 'crate', 'corner', { n: 1 }), W(3, 'rubble', 'natural', { n: 1 }), W(3, 'urns', 'corner', { n: 1 })],
  vault: [W(1, 'pedestal', 'centre', { tot: 1 }), W(1, 'urns', 'pair', { n: 1 }), W(2, 'statue', 'pair', { n: 1 }), W(2, 'candles', 'corner', { n: 2 }),
    W(3, 'urns', 'corner', { n: 2 }), W(3, 'pedestal', 'pair', { n: 1, minA: 8 }), W(3, 'bones', 'natural', { n: 1 }), W(3, 'rubble', 'natural', { n: 1 })],
  throne: [W(1, 'throne', 'far', { tot: 1 }), W(1, 'brazier', '@around', { anchor: 'throne', offs: [[-1.35, -0.1], [1.35, -0.1]] }), W(1, 'pillar', '@pillars'),
    W(2, 'banner', 'decor', { n: { per: 8, min: 2, max: 4 } }), W(2, 'statue', 'pair', { n: 1 }), W(2, 'statue', 'pair', { n: 1 }),
    W(3, 'urns', 'pair', { n: 1 }), W(3, 'brazier', 'pair', { n: 1 }), W(3, 'bones', 'natural', { n: 2 }), W(3, 'banner', 'decor', { n: 2 })],
  workshop: [W(1, 'table', '@tableSet', { stools: 1 }), W(1, 'barrel', 'corner', { n: 1 }), W(2, 'crate', 'corner', { n: { per: 5, min: 1, max: 3 } }), W(2, 'lever', 'wall', { n: 1 }), W(2, 'weapon_rack', 'wall', { n: 1 }), W(2, 'brazier', 'corner', { n: 1 }),
    W(3, 'barrel', 'corner', { n: 2 }), W(3, 'crate', 'wall', { n: 1 }), W(3, 'rubble', 'natural', { n: 1 }), W(3, 'bones', 'natural', { n: 1 })],
  pool: [W(1, 'pillar', '@pillars'), W(1, 'rubble', 'natural', { n: 1 }), W(2, 'statue', 'pair', { n: 1 }), W(2, 'bones', 'natural', { n: 1 }), W(2, 'barrel', 'corner', { n: 1 }),
    W(3, 'rubble', 'natural', { n: 2 }), W(3, 'bones', 'natural', { n: 1 }), W(3, 'urns', 'corner', { n: 1 }), W(3, 'crate', 'corner', { n: 1 })],
  empty: [W(1, 'rubble', 'natural', { n: 1 }), W(2, 'bones', 'natural', { n: 1 }), W(2, 'barrel', 'corner', { n: 1 }), W(2, 'urns', 'corner', { n: 1 }),
    W(3, 'rubble', 'natural', { n: 2 }), W(3, 'crate', 'corner', { n: 1 }), W(3, 'bones', 'natural', { n: 2 }), W(3, 'statue', 'far', { n: 1 })],
};

export const TOMB = {
  entrance: [W(1, 'brazier', 'flank', { n: 1 }), W(1, 'wall_carving', 'decor', { n: 1 }), W(2, 'statue', 'pair', { n: 1 }), W(2, 'wall_carving', 'decor', { n: 2 }), W(2, 'urns', 'pair', { n: 1 }),
    W(3, 'obelisk', 'pair', { n: 1 }), W(3, 'banner', 'decor', { n: 2 }), W(3, 'rubble', 'natural', { n: 1 }), W(3, 'bones', 'natural', { n: 1 })],
  hall: [W(1, 'pillar', '@pillars'), W(1, 'statue', 'pair', { n: 1 }), W(1, 'brazier', 'flank', { n: 1 }), W(2, 'brazier', 'pair', { n: 1 }), W(2, 'wall_carving', 'decor', { n: { per: 5, min: 2, max: 4 } }), W(2, 'statue', 'pair', { n: { per: 12, min: 1, max: 3 } }), W(2, 'obelisk', 'pair', { n: 1 }), W(2, 'urns', 'corner', { n: 2 }),
    W(3, 'banner', 'decor', { n: { per: 5, min: 2, max: 4 } }), W(3, 'obelisk', 'pair', { n: 1 }), W(3, 'urns', 'pair', { n: 1 }), W(3, 'rubble', 'natural', { n: 1 }), W(3, 'bones', 'natural', { n: 1 })],
  guard: [W(1, 'statue', 'flank', { n: 1 }), W(1, 'brazier', 'pair', { n: 1 }), W(2, 'banner', 'decor', { n: 1 }), W(3, 'urns', 'pair', { n: 1 }), W(3, 'bones', 'natural', { n: 1 }), W(3, 'wall_carving', 'decor', { n: 1 })],
  crypt: [W(1, 'sarcophagus', '@sarc', { tot: { per: 5, min: 2, max: 4 } }), W(1, 'urns', 'corner', { n: 2 }), W(2, 'sarcophagus', '@sarc', { tot: { per: 3, min: 2, max: 6 } }), W(2, 'urns', 'pair', { n: 1 }),
    W(2, 'candles', '@around', { anchor: 'sarcophagus', offs: [[-0.8, -0.7], [0.8, -0.7]] }), W(2, 'wall_carving', 'decor', { n: 2 }), W(3, 'candles', 'corner', { n: 2 }), W(3, 'bones', 'natural', { n: 2 }), W(3, 'statue', 'pair', { n: 1 }), W(3, 'rubble', 'natural', { n: 1 })],
  shrine: [W(1, 'altar', 'far', { tot: 1 }), W(1, 'candles', '@around', { anchor: 'altar', offs: [[-1.25, 0], [1.25, 0]] }), W(2, 'brazier', 'pair', { n: 1 }), W(2, 'statue', 'pair', { n: 1 }), W(2, 'wall_carving', 'decor', { n: 2 }),
    W(3, 'obelisk', 'pair', { n: 1 }), W(3, 'urns', 'pair', { n: 1 }), W(3, 'banner', 'decor', { n: 2 })],
  throne: [W(1, 'throne', 'far', { tot: 1 }), W(1, 'brazier', '@around', { anchor: 'throne', offs: [[-1.35, -0.1], [1.35, -0.1]] }), W(1, 'pillar', '@pillars'), W(1, 'brazier', 'flank', { n: 1 }), W(2, 'statue', 'pair', { n: 2 }),
    W(2, 'banner', 'decor', { n: { per: 7, min: 2, max: 4 } }), W(2, 'wall_carving', 'decor', { n: 2 }), W(2, 'urns', 'corner', { n: 2 }), W(3, 'obelisk', 'pair', { n: 1 }), W(3, 'urns', 'pair', { n: 1 }), W(3, 'statue', 'pair', { n: 1 })],
  library: [W(1, 'bookshelf', 'wall', { tot: 2 }), W(2, 'bookshelf', 'wall', { tot: { per: 2.5, min: 3, max: 6 } }), W(2, 'table', '@tableSet', { stools: 0, minA: 5 }), W(2, 'candles', 'corner', { n: 1 }),
    W(3, 'candles', 'corner', { n: 2 }), W(3, 'urns', 'corner', { n: 1 }), W(3, 'statue', 'far', { n: 1 })],
  vault: [W(1, 'pedestal', 'centre', { tot: 1 }), W(2, 'urns', 'pair', { n: 1 }), W(2, 'statue', 'pair', { n: 1 }), W(2, 'candles', 'corner', { n: 2 }),
    W(3, 'urns', 'pair', { n: 1 }), W(3, 'wall_carving', 'decor', { n: 2 }), W(3, 'bones', 'natural', { n: 1 })],
  pool: [W(1, 'pillar', '@pillars'), W(1, 'statue', 'pair', { n: 1 }), W(2, 'urns', 'pair', { n: 1 }), W(2, 'candles', 'corner', { n: 1 }), W(2, 'wall_carving', 'decor', { n: 1 }),
    W(3, 'bones', 'natural', { n: 1 }), W(3, 'statue', 'pair', { n: 1 }), W(3, 'rubble', 'natural', { n: 1 })],
  lair: [W(1, 'bones', 'natural', { n: 2 }), W(2, 'bones', 'natural', { n: 2 }), W(2, 'rubble', 'natural', { n: 2, where: 'corner' }), W(3, 'bones', 'natural', { n: 3 }), W(3, 'urns', 'corner', { n: 1 })],
  generic: [W(1, 'urns', 'corner', { n: 1 }), W(2, 'table', '@tableSet', { stools: 0, minA: 6 }), W(2, 'candles', 'corner', { n: 1 }), W(2, 'bones', 'natural', { n: 1 }),
    W(3, 'rubble', 'natural', { n: 1 }), W(3, 'urns', 'corner', { n: 2 }), W(3, 'wall_carving', 'decor', { n: 1 }), W(3, 'statue', 'far', { n: 1 })],
};

export const SEWER = {
  entrance: [W(1, 'pipe', 'decor', { n: 1 }), W(2, 'barrel', 'corner', { n: 1 }), W(2, 'crate', 'corner', { n: 1 }), W(2, 'grate', 'centre', { n: 1 }), W(3, 'pipe', 'decor', { n: 2 }), W(3, 'bones', 'natural', { n: 1 }), W(3, 'rubble', 'natural', { n: 1 }), W(3, 'barrel', 'corner', { n: 1 })],
  pool: [W(1, 'pillar', '@pillars'), W(1, 'well', 'centre', { tot: 1 }), W(1, 'pipe', 'decor', { n: 2 }), W(2, 'statue', 'centre', { n: 1, minA: 6 }), W(2, 'grate', 'natural', { n: 1, where: 'open' }), W(2, 'barrel', 'corner', { n: 1 }), W(2, 'bones', 'natural', { n: 1 }), W(2, 'rubble', 'natural', { n: 1 }),
    W(3, 'pipe', 'decor', { n: 2 }), W(3, 'crate', 'corner', { n: 1 }), W(3, 'statue', 'far', { n: 1 }), W(3, 'bones', 'natural', { n: 1 })],
  guard: [W(1, BARRELS, '@cluster', { n: 2 }), W(2, BARRELS, '@cluster', { n: 2 }), W(2, 'pipe', 'decor', { n: 1 }), W(2, 'bones', 'natural', { n: 1 }), W(3, BARRELS, 'wall', { n: 2 }), W(3, 'rubble', 'natural', { n: 1 }), W(3, 'lever', 'wall', { n: 1 })],
  storage: [W(1, BARRELS, '@cluster', { n: 3 }), W(2, BARRELS, '@cluster', { n: { per: 2, min: 2, max: 5 } }), W(2, 'pipe', 'decor', { n: 1 }), W(3, BARRELS, '@cluster', { n: { per: 2, min: 2, max: 5 } }), W(3, 'rubble', 'natural', { n: 1 }), W(3, 'bones', 'natural', { n: 1 })],
  prison: [W(1, 'cage', 'wall', { tot: 1 }), W(1, 'shackles', 'decor', { n: 2 }), W(2, 'cage', 'wall', { tot: { per: 3, min: 2, max: 4 } }), W(2, 'bones', 'natural', { n: 1 }), W(2, 'barrel', 'corner', { n: 1 }), W(3, 'shackles', 'decor', { n: 2 }), W(3, 'bones', 'natural', { n: 2 }), W(3, 'rubble', 'natural', { n: 1 })],
  lair: [W(1, 'bones', 'natural', { n: 2 }), W(1, 'pipe', 'decor', { n: 1 }), W(2, 'bones', 'natural', { n: 2 }), W(2, 'rubble', 'natural', { n: 2, where: 'corner' }), W(2, BARRELS, 'corner', { n: 1 }), W(3, 'bones', 'natural', { n: 3 }), W(3, 'crate', 'corner', { n: 1 }), W(3, 'pipe', 'decor', { n: 1 })],
  workshop: [W(1, BARRELS, 'corner', { n: 2 }), W(1, 'pipe', 'decor', { n: 2 }), W(2, 'lever', 'wall', { n: 1 }), W(2, 'grate', 'centre', { n: 1 }), W(2, 'crate', 'corner', { n: 1 }), W(3, BARRELS, 'wall', { n: 2 }), W(3, 'pipe', 'decor', { n: 2 }), W(3, 'rubble', 'natural', { n: 1 })],
  shrine: [W(1, 'statue', 'far', { tot: 1 }), W(1, 'pedestal', 'centre', { tot: 1, minA: 6 }), W(2, 'statue', 'pair', { n: 1 }), W(2, 'rubble', 'natural', { n: 1 }), W(2, 'pipe', 'decor', { n: 1 }), W(3, 'bones', 'natural', { n: 1 }), W(3, 'barrel', 'corner', { n: 1 })],
  vault: [W(1, 'pedestal', 'centre', { tot: 1 }), W(1, 'crate', 'corner', { n: 1 }), W(2, 'barrel', 'corner', { n: 1 }), W(2, 'statue', 'pair', { n: 1 }), W(2, 'pipe', 'decor', { n: 1 }), W(3, 'bones', 'natural', { n: 1 }), W(3, 'crate', 'corner', { n: 1 }), W(3, 'rubble', 'natural', { n: 1 })],
  crypt: [W(1, 'bones', 'natural', { n: 3 }), W(1, 'statue', 'far', { tot: 1 }), W(2, 'bones', 'natural', { n: 3 }), W(2, 'rubble', 'natural', { n: 2 }), W(2, 'pipe', 'decor', { n: 1 }), W(3, 'bones', 'natural', { n: 4 }), W(3, 'statue', 'pair', { n: 1 })],
  quarters: [W(1, BARRELS, 'corner', { n: 2 }), W(1, 'pipe', 'decor', { n: 1 }), W(2, BARRELS, 'wall', { n: 2 }), W(2, 'bones', 'natural', { n: 1 }), W(2, 'shackles', 'decor', { n: 1 }), W(3, 'crate', 'wall', { n: 2 }), W(3, 'rubble', 'natural', { n: 1 }), W(3, 'pipe', 'decor', { n: 1 })],
  hall: [W(1, 'pillar', '@pillars'), W(1, 'pipe', 'decor', { n: 2 }), W(2, 'statue', 'pair', { n: 1 }), W(2, BARRELS, 'corner', { n: 2 }), W(3, 'bones', 'natural', { n: 2 }), W(3, 'pipe', 'decor', { n: 2 }), W(3, 'rubble', 'natural', { n: 1 })],
  empty: [W(1, 'pipe', 'decor', { n: 1 }), W(1, 'rubble', 'natural', { n: 1 }), W(2, 'bones', 'natural', { n: 1 }), W(2, 'barrel', 'corner', { n: 1 }), W(2, 'grate', 'centre', { n: 1 }), W(3, 'rubble', 'natural', { n: 2 }), W(3, 'crate', 'corner', { n: 1 }), W(3, 'pipe', 'decor', { n: 1 })],
};

// Caves: natural flavours, no furniture. `shrinePair` is the symmetrical accent for sacred or formal chambers.
export const FLAVOR = {
  cavern: { scatter: [['stalagmite', 4], ['boulder', 2.5], ['rubble', 2], ['bones', 0.5]], accent: [['mushrooms', 3], ['crystal', 1.5]], light: [['mushrooms', 3], ['crystal', 2], ['torch', 1]], camp: 'campfire', extra: 'barrel', pair: 'crystal' },
  lava: { scatter: [['stalagmite', 4], ['boulder', 3], ['rubble', 2], ['bones', 0.5]], accent: [['rubble', 2], ['boulder', 1.5], ['lava_vent', 1.5]], light: [['lava_vent', 3], ['brazier', 1.5], ['torch', 1.2]], camp: 'brazier', extra: null, pair: 'brazier' },
  ice: { scatter: [['stalagmite', 4], ['boulder', 2.5], ['rubble', 1], ['bones', 0.5]], accent: [['crystal', 4]], light: [['crystal', 5], ['campfire', 1], ['torch', 1.2]], camp: 'campfire', extra: null, pair: 'crystal' },
};

const CAMP_ROLES = new Set(['guard', 'quarters', 'lair', 'prison', 'workshop', 'storage', 'crypt']);

export function caveSpecs(style, role) {
  const F = FLAVOR[style];
  const out = [
    W(1, '*scatter', '@cluster', { n: { per: 5, min: 2, max: 4 } }),
    W(1, '*accent', '@cluster', { n: [1, 2] }),
    W(2, '*scatter', '@cluster', { n: { per: 4, min: 2, max: 5 }, where: 'corner' }),
    W(2, '*accent', '@cluster', { n: { per: 9, min: 1, max: 2 } }),
    ...(style === 'lava' ? [] : [W(2, 'crystal', '@cluster', { n: [2, 3] })]),
    W(3, '*scatter', '@cluster', { n: { per: 3, min: 3, max: 6 } }),
    W(3, '*accent', '@cluster', { n: { per: 8, min: 1, max: 2 }, where: 'corner' }),
    W(3, 'bones', 'natural', { n: [0, 1] }),
  ];
  if (CAMP_ROLES.has(role)) {
    out.push(W(1, F.camp, 'open', { tot: 1, near: 'door' }), W(2, 'bones', 'natural', { n: 1 }));
    if (F.extra) out.push(W(2, F.extra, 'corner', { n: 1 }));
    out.push(W(3, 'rubble', 'natural', { n: 2 }), W(3, F.extra || 'bones', F.extra ? 'corner' : 'natural', { n: 1 }));
  } else if (role === 'shrine' || role === 'throne' || role === 'vault') {
    out.push(W(1, role === 'throne' ? 'throne' : role === 'shrine' ? 'altar' : F.pair, 'far', { tot: 1 }), W(1, F.pair, 'pair', { n: 1 }), W(3, F.pair, 'pair', { n: 1 }));
  } else if (role === 'pool' || role === 'hall') {
    out.push(W(1, '*accent', '@cluster', { n: [2, 3] }), W(3, '*accent', '@cluster', { n: [2, 3] }));
  }
  return out;
}

export function recipeFor(style, role) {
  if (style === 'dungeon') return DUNGEON[role] || DUNGEON.empty;
  if (style === 'tomb') return TOMB[role] || TOMB.generic;
  if (style === 'sewer') return SEWER[role] || SEWER.empty;
  return caveSpecs(style, role);
}
