// props-a builders: furniture, carved stone and fixtures. Each builder returns [{ slot, geometry }].
import { chest, barrel, crate, table, stool, bookshelf, bed, weapon_rack } from './furniture.js';
import { altar, statue, sarcophagus, pillar, well, throne, pedestal } from './stone.js';
import { brazier, candles, cage, treasure, lever, torch, banner, shackles } from './fixtures.js';

export const BUILDERS = {
  chest, barrel, crate, table, stool, bookshelf, bed, altar, statue, sarcophagus, brazier, candles,
  pillar, weapon_rack, cage, well, throne, pedestal, treasure, lever, torch, banner, shackles,
};

export const VARIANTS = {
  chest: 3, barrel: 3, crate: 3, table: 3, stool: 2, bookshelf: 2, bed: 2, altar: 3, statue: 3,
  sarcophagus: 3, brazier: 3, candles: 3, pillar: 3, weapon_rack: 2, cage: 2, well: 2, throne: 2,
  pedestal: 2, treasure: 2, lever: 2, torch: 2, banner: 2, shackles: 2,
};
