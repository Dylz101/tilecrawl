// Prop table from SPEC section 4. Pure data. Light intensity is an abstract strength (1 = one lit
// sconce); the renderer's light pool converts it to physical candela for inch units. color 'style'
// is replaced by the style's glow colour at render time.
// Footprints are w x d in inches before rotation, h in inches. mount: floor | wall | corner.
export const PROPS = {
  chest: { mount: 'floor', w: 1.0, d: 0.7, h: 0.7, blocks: true, slots: ['wood', 'iron', 'gold'], styles: '*' },
  barrel: { mount: 'floor', w: 0.8, d: 0.8, h: 1.0, blocks: true, slots: ['wood', 'iron'], styles: ['dungeon', 'sewer', 'cavern'] },
  crate: { mount: 'floor', w: 0.9, d: 0.9, h: 0.8, blocks: true, slots: ['wood', 'iron'], styles: ['dungeon', 'sewer'] },
  table: { mount: 'floor', w: 2.0, d: 1.0, h: 0.7, blocks: true, slots: ['wood'], styles: ['dungeon', 'tomb'] },
  stool: { mount: 'floor', w: 0.45, d: 0.45, h: 0.45, blocks: false, slots: ['wood'], styles: ['dungeon'] },
  bookshelf: { mount: 'floor', w: 1.6, d: 0.5, h: 1.7, blocks: true, slots: ['wood', 'cloth'], styles: ['dungeon', 'tomb'] },
  bed: { mount: 'floor', w: 1.0, d: 1.9, h: 0.6, blocks: true, slots: ['wood', 'cloth'], styles: ['dungeon'] },
  altar: { mount: 'floor', w: 1.8, d: 0.9, h: 0.9, blocks: true, slots: ['stone', 'gold'], styles: ['dungeon', 'tomb', 'cavern', 'ice', 'lava'] },
  statue: { mount: 'floor', w: 0.9, d: 0.9, h: 2.2, blocks: true, slots: ['stone'], styles: ['dungeon', 'tomb', 'sewer'] },
  sarcophagus: { mount: 'floor', w: 1.0, d: 2.0, h: 0.8, blocks: true, slots: ['stone', 'gold'], styles: ['dungeon', 'tomb'] },
  brazier: { mount: 'floor', w: 0.8, d: 0.8, h: 1.0, blocks: true, light: { color: 0xffa040, intensity: 2.2, distance: 9, flicker: 0.6, y: 0.9 }, slots: ['iron', 'flame'], styles: ['dungeon', 'tomb', 'lava', 'cavern'] },
  candles: { mount: 'floor', w: 0.5, d: 0.5, h: 0.4, blocks: false, light: { color: 0xffb060, intensity: 0.5, distance: 4, flicker: 0.8, y: 0.4 }, slots: ['bone', 'flame'], styles: ['dungeon', 'tomb'] },
  pillar: { mount: 'corner', w: 0.9, d: 0.9, h: 2.4, blocks: true, slots: ['stone'], styles: ['dungeon', 'tomb', 'sewer'] },
  weapon_rack: { mount: 'floor', w: 1.6, d: 0.4, h: 1.3, blocks: true, slots: ['wood', 'iron'], styles: ['dungeon'] },
  cage: { mount: 'floor', w: 1.0, d: 1.0, h: 1.5, blocks: true, slots: ['iron', 'bone'], styles: ['dungeon', 'sewer'] },
  well: { mount: 'floor', w: 1.4, d: 1.4, h: 0.8, blocks: true, slots: ['stone', 'wood'], styles: ['dungeon', 'sewer'] },
  throne: { mount: 'floor', w: 1.0, d: 1.0, h: 1.9, blocks: true, slots: ['stone', 'gold', 'cloth'], styles: ['dungeon', 'tomb', 'ice', 'lava'] },
  pedestal: { mount: 'floor', w: 0.6, d: 0.6, h: 1.0, blocks: true, light: { color: 'style', intensity: 0.6, distance: 4, flicker: 0.2, y: 1.1 }, slots: ['stone', 'glow'], styles: '*' },
  treasure: { mount: 'floor', w: 1.1, d: 1.1, h: 0.4, blocks: false, slots: ['gold'], styles: '*' },
  lever: { mount: 'floor', w: 0.4, d: 0.4, h: 0.7, blocks: false, slots: ['iron', 'stone'], styles: ['dungeon', 'sewer', 'tomb'] },
  torch: { mount: 'wall', w: 0.2, d: 0.3, h: 0.6, blocks: false, light: { color: 0xffa24a, intensity: 1.4, distance: 8, flicker: 0.7, y: 0.5 }, slots: ['iron', 'flame'], styles: '*' },
  banner: { mount: 'wall', w: 0.9, d: 0.1, h: 1.3, blocks: false, slots: ['cloth', 'iron'], styles: ['dungeon', 'tomb'] },
  shackles: { mount: 'wall', w: 0.6, d: 0.15, h: 0.8, blocks: false, slots: ['iron'], styles: ['dungeon', 'sewer'] },
  wall_carving: { mount: 'wall', w: 1.4, d: 0.12, h: 1.2, blocks: false, slots: ['stone'], styles: ['tomb'] },
  pipe: { mount: 'wall', w: 0.6, d: 0.5, h: 0.6, blocks: false, slots: ['iron'], styles: ['sewer'] },
  rubble: { mount: 'floor', w: 1.2, d: 1.2, h: 0.4, blocks: false, slots: ['stone'], styles: '*' },
  bones: { mount: 'floor', w: 0.8, d: 0.8, h: 0.25, blocks: false, slots: ['bone'], styles: '*' },
  pressure_plate: { mount: 'floor', w: 0.9, d: 0.9, h: 0.06, blocks: false, slots: ['stone'], styles: ['dungeon', 'tomb'] },
  spikes: { mount: 'floor', w: 0.95, d: 0.95, h: 0.5, blocks: false, slots: ['iron'], styles: ['dungeon', 'tomb', 'sewer'] },
  trapdoor: { mount: 'floor', w: 1.0, d: 1.0, h: 0.08, blocks: false, slots: ['wood', 'iron'], styles: ['dungeon', 'sewer'] },
  grate: { mount: 'floor', w: 1.0, d: 1.0, h: 0.06, blocks: false, slots: ['iron'], styles: ['sewer'] },
  urns: { mount: 'floor', w: 0.8, d: 0.8, h: 0.6, blocks: true, slots: ['stone'], styles: ['tomb', 'dungeon'] },
  obelisk: { mount: 'floor', w: 0.7, d: 0.7, h: 2.3, blocks: true, slots: ['stone', 'glow'], styles: ['tomb'] },
  stalagmite: { mount: 'floor', w: 0.7, d: 0.7, h: 1.4, blocks: true, slots: ['stone'], styles: ['cavern', 'lava', 'ice'] },
  boulder: { mount: 'floor', w: 1.1, d: 1.1, h: 0.8, blocks: true, slots: ['stone'], styles: ['cavern', 'lava', 'ice'] },
  mushrooms: { mount: 'floor', w: 0.8, d: 0.8, h: 0.6, blocks: false, light: { color: 0x58c8c0, intensity: 0.5, distance: 4, flicker: 0.15, y: 0.5 }, slots: ['cloth', 'glow'], styles: ['cavern'] },
  crystal: { mount: 'floor', w: 0.9, d: 0.9, h: 1.3, blocks: true, light: { color: 'style', intensity: 1.2, distance: 6, flicker: 0.15, y: 1.0 }, slots: ['crystal', 'glow'], styles: ['cavern', 'ice'] },
  lava_vent: { mount: 'floor', w: 0.9, d: 0.9, h: 0.4, blocks: false, light: { color: 0xff5a1a, intensity: 2.0, distance: 8, flicker: 0.5, y: 0.4 }, slots: ['stone', 'glow', 'flame'], styles: ['lava'] },
  campfire: { mount: 'floor', w: 0.9, d: 0.9, h: 0.5, blocks: false, light: { color: 0xff9030, intensity: 2.2, distance: 9, flicker: 0.7, y: 0.5 }, slots: ['stone', 'flame'], styles: ['cavern', 'ice'] },
  mini_hero: { mount: 'floor', w: 1.0, d: 1.0, h: 1.4, blocks: false, slots: ['base', 'primer'], styles: '*' },
  mini_monster: { mount: 'floor', w: 1.0, d: 1.0, h: 1.5, blocks: false, slots: ['base', 'primer'], styles: '*' },
};

export const PROP_TYPES = Object.keys(PROPS);

/** Prop types allowed in a style ('*' entries are allowed everywhere). */
export function propsForStyle(styleId) {
  return PROP_TYPES.filter(t => PROPS[t].styles === '*' || PROPS[t].styles.includes(styleId));
}
