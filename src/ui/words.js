// The interface vocabulary: plain nouns a player would use (SPEC 6.4).
export const STYLE_NAMES = { dungeon: 'Dungeon', cavern: 'Cavern', sewer: 'Sewer', lava: 'Lava', ice: 'Ice', tomb: 'Tomb' };
export const SIZE_NAMES = ['Small', 'Medium', 'Large', 'Huge'];

export const SETTINGS = [
  { key: 'size', label: 'Size', levels: SIZE_NAMES },
  { key: 'density', label: 'Density', levels: ['Sparse', 'Normal', 'Packed'] },
  { key: 'corridors', label: 'Corridors', levels: ['Straight', 'Winding', 'Labyrinth'] },
  { key: 'dressing', label: 'Dressing', levels: ['Bare', 'Light', 'Furnished', 'Cluttered'] },
  { key: 'elevation', label: 'Elevation', levels: ['Flat', 'Some', 'Lots'] },
  { key: 'hazards', label: 'Hazards', levels: ['None', 'Some', 'Lots'] },
];

export const MOODS = [
  { id: 'lamp', name: 'Lamp', glyph: 'lamp', note: 'Warm table lamp, everything readable' },
  { id: 'torch', name: 'Torchlight', glyph: 'flame', note: 'Only torches and braziers' },
  { id: 'dark', name: 'Darkness', glyph: 'moon', note: 'Glows, embers and liquids' },
];

export const SETTING_OPTS = [
  { id: 'carved', name: 'Carved', glyph: 'setting-carved', note: 'Cut into rock' },
  { id: 'table', name: 'Table', glyph: 'setting-table', note: 'On the game table' },
];

export const DETAIL = [
  { id: 'auto', name: 'Auto' }, { id: 'high', name: 'High' }, { id: 'medium', name: 'Medium' }, { id: 'low', name: 'Low' },
];

export const PRESETS = [
  { id: 'top', name: 'Map', glyph: 'view-top', note: 'Straight down' },
  { id: 'iso', name: 'Three-quarter', glyph: 'view-iso', note: 'Across the table' },
  { id: 'mini', name: 'Eye level', glyph: 'view-mini', note: 'From the heroes' },
];

export const WALLS = [
  { v: 0, name: 'Full', glyph: 'wall-full' },
  { v: 0.5, name: 'Half', glyph: 'wall-half' },
  { v: 1, name: 'Low', glyph: 'wall-low' },
];

export const TABS = [
  { id: 'style', name: 'Style', glyph: 'style', key: '1-6' },
  { id: 'layout', name: 'Layout', glyph: 'layout' },
  { id: 'light', name: 'Light', glyph: 'lamp', key: 'M' },
  { id: 'view', name: 'View', glyph: 'view-iso', key: 'V' },
  { id: 'key', name: 'Key', glyph: 'marker', key: 'K', reading: true },
  { id: 'pieces', name: 'Pieces', glyph: 'pieces', key: 'P', reading: true },
];

export const SHORTCUTS = [
  ['R', 'Roll a new dungeon'], ['1–6', 'Style'], ['M', 'Next light'], ['V', 'Next view'],
  ['W', 'Lower walls'], ['N', 'Room numbers'], ['T', 'Turntable'], ['F', 'Frame rate'], ['K', 'Key'], ['P', 'Pieces'],
  ['H', 'Hide controls'], ['?', 'Shortcuts'], ['Esc', 'Close'],
];

// ---- v3 vocabulary (SPEC 8)
export const ACCENT = { dungeon: '#7aa7ff', cavern: '#5fd3a8', sewer: '#a7c957', lava: '#ff7a45', ice: '#6fd6ff', tomb: '#e9b949' };
export const ROLE_NAMES = { entrance: 'Entrance', guard: 'Guard post', hall: 'Hall', quarters: 'Quarters', storage: 'Storage', shrine: 'Shrine',
  library: 'Library', crypt: 'Crypt', prison: 'Prison', lair: 'Lair', vault: 'Vault', throne: 'Throne room', workshop: 'Workshop', pool: 'Pool', empty: 'Room' };
export const EXIT_ICON = { door: 'door', arch: 'arch', gate: 'gate', secret: 'door-secret', open: 'open', out: 'out' };
export const EXIT_NAME = { door: 'Door', arch: 'Arch', gate: 'Gate', secret: 'Secret door', open: 'Opening', out: 'Way out' };
export const DIR_NAME = { N: 'North', E: 'East', S: 'South', W: 'West', '': 'Elsewhere' };
export const TRAP_NAME = { pressure_plate: 'Pressure plate', spikes: 'Spikes', trapdoor: 'Trapdoor', hidden: 'Hidden trap' };
export const TOOLS = [
  { id: 'style', name: 'Style', icon: 'style', key: '1–6' },
  { id: 'layout', name: 'Layout', icon: 'layout', key: '' },
  { id: 'light', name: 'Light', icon: 'light', key: 'M' },
  { id: 'view', name: 'View', icon: 'view', key: 'V' },
];
export const MOODS3 = [
  { id: 'lamp', name: 'Lamp', icon: 'lamp', note: 'Everything readable' },
  { id: 'torch', name: 'Torchlight', icon: 'torch', note: 'Torches and braziers' },
  { id: 'dark', name: 'Darkness', icon: 'dark', note: 'Only glows and embers' },
];
export const SHORTCUTS3 = [
  ['R', 'Roll a new dungeon'], ['1–6', 'Style'], ['M', 'Next light'], ['V', 'Next view'], ['W', 'Lower walls'],
  ['N', 'Room numbers'], ['T', 'Turntable'], ['F', 'Frame rate'], ['K', 'Rooms panel'], ['P', 'Pieces'],
  ['↑ ↓', 'Previous or next room'], ['Enter', 'Open the room'], ['H', 'Hide controls'], ['?', 'Shortcuts'], ['Esc', 'Close'],
];
