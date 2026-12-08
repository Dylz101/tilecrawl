// Style-independent wording: how props are described, what fixtures do, how creatures behave.

/**
 * How each prop reads in a room description. `adj` is general; `styleAdj` adds flavour per style.
 * `mass` props read as a lump ("a scatter of bones"). `wall` props hang on a wall and carry
 * their own verbs. `v1` and `vn` are verbs for one item and for several.
 */
export const PROP_TEXT = {
  altar: { one: 'altar', many: 'altars', adj: ['cracked', 'low', 'blackened', 'broad', 'weathered', 'stained'], v1: ['stands', 'squats', 'waits'], vn: ['stand', 'wait'], styleAdj: { tomb: ['carved sandstone', 'painted'], ice: ['frost-rimed'], lava: ['basalt', 'soot-black'], cavern: ['rough-hewn'], dungeon: ['grey stone'] } },
  statue: { one: 'statue', many: 'statues', adj: ['worn', 'headless', 'weathered', 'cracked', 'robed', 'chipped'], v1: ['stands', 'looms', 'keeps its silent watch'], vn: ['stand', 'loom'], styleAdj: { tomb: ['jackal-headed', 'painted'], sewer: ['slime-streaked'] } },
  sarcophagus: { one: 'sarcophagus', many: 'sarcophagi', adj: ['heavy', 'lidded', 'carved', 'stone', 'cracked'], v1: ['rests', 'lies'], vn: ['rest', 'lie'], styleAdj: { tomb: ['painted', 'gilded'] } },
  brazier: { one: 'brazier', many: 'braziers', adj: ['iron', 'tall', 'blackened', 'dented'], v1: ['burns', 'glows'], vn: ['burn', 'glow'] },
  throne: { one: 'throne', many: 'thrones', adj: ['high-backed', 'stone', 'cracked', 'heavy', 'gaunt'], v1: ['looms', 'rises', 'stands'], vn: ['loom', 'stand'], styleAdj: { ice: ['ice-carved'], lava: ['obsidian'], tomb: ['gilded'] } },
  well: { one: 'well', many: 'wells', adj: ['stone', 'low', 'broken-lipped', 'round'], v1: ['yawns', 'opens', 'sits'], vn: ['yawn', 'open'] },
  cage: { one: 'cage', many: 'cages', adj: ['iron', 'rusted', 'barred', 'small'], v1: ['stands', 'sits'], vn: ['stand', 'sit'] },
  bookshelf: { one: 'bookshelf', many: 'bookshelves', adj: ['tall', 'sagging', 'rotting', 'crooked'], v1: ['leans', 'stands'], vn: ['lean', 'stand'] },
  table: { one: 'table', many: 'tables', adj: ['long', 'heavy', 'scarred', 'broken-legged'], v1: ['stands', 'sits'], vn: ['stand', 'sit'] },
  bed: { one: 'bed', many: 'beds', adj: ['narrow', 'rotted', 'straw-stuffed', 'sagging'], v1: ['sits', 'lies'], vn: ['sit', 'lie'] },
  weapon_rack: { one: 'weapon rack', many: 'weapon racks', adj: ['rusted', 'half-empty', 'splintered', 'tilting'], v1: ['stands', 'leans'], vn: ['stand', 'lean'] },
  barrel: { one: 'barrel', many: 'barrels', adj: ['rotting', 'stave-split', 'tarred', 'sealed'], v1: ['stands'], vn: ['stand'] },
  crate: { one: 'crate', many: 'crates', adj: ['splintered', 'nailed-shut', 'sagging'], v1: ['sits'], vn: ['sit'] },
  chest: { one: 'chest', many: 'chests', adj: ['iron-bound', 'battered', 'heavy', 'scarred'], v1: ['sits', 'squats'], vn: ['sit'] },
  candles: { one: 'candle stubs', many: 'candle stubs', mass: 'cluster of', adj: ['melted', 'guttering'], v1: ['burns low', 'flickers'], vn: ['flicker'] },
  urns: { one: 'urn', many: 'urns', adj: ['sealed', 'cracked', 'painted', 'stoppered'], v1: ['stands'], vn: ['stand'] },
  obelisk: { one: 'obelisk', many: 'obelisks', adj: ['black', 'carved', 'slender', 'glyph-covered'], v1: ['rises', 'stands'], vn: ['rise'] },
  stalagmite: { one: 'stalagmite', many: 'stalagmites', adj: ['thick', 'pale', 'needle-thin'], v1: ['rises', 'juts'], vn: ['rise', 'jut'] },
  boulder: { one: 'boulder', many: 'boulders', adj: ['huge', 'rounded', 'fallen'], v1: ['sits', 'lies'], vn: ['lie', 'sit'] },
  mushrooms: { one: 'mushrooms', many: 'mushrooms', mass: 'cluster of', adj: ['pale', 'fat', 'speckled'], v1: ['glows faintly', 'grows'], vn: ['grow in patches', 'glow faintly'] },
  crystal: { one: 'crystal', many: 'crystals', adj: ['pale', 'jagged', 'faceted', 'tall'], v1: ['juts', 'glows', 'rises'], vn: ['jut', 'glow'] },
  lava_vent: { one: 'vent', many: 'vents', adj: ['crusted', 'blackened', 'cracked'], v1: ['hisses', 'glows', 'smoulders'], vn: ['hiss', 'glow'] },
  campfire: { one: 'campfire', many: 'campfires', adj: ['small', 'smoky', 'old'], v1: ['burns low', 'smoulders'], vn: ['smoulder'] },
  pedestal: { one: 'pedestal', many: 'pedestals', adj: ['stone', 'narrow', 'tall', 'smooth'], v1: ['stands', 'waits'], vn: ['stand'] },
  treasure: { one: 'coins and trinkets', many: 'coins and trinkets', mass: 'heap of', adj: ['glittering', 'tarnished'], v1: ['glitters', 'lies'], vn: ['glitter'] },
  bones: { one: 'bones', many: 'bones', mass: 'scatter of', adj: ['gnawed', 'yellowed', 'splintered'], v1: ['lies'], vn: ['lie scattered'] },
  rubble: { one: 'rubble', many: 'rubble', mass: 'heap of', adj: ['broken', 'fallen'], v1: ['lies'], vn: ['lie'] },
  stool: { one: 'stool', many: 'stools', adj: ['three-legged', 'rickety'], v1: ['sits'], vn: ['sit'] },
  lever: { one: 'lever', many: 'levers', adj: ['rusted', 'stiff-looking', 'iron'], v1: ['juts', 'stands'], vn: ['stand'] },
  grate: { one: 'grate', many: 'grates', adj: ['iron', 'rusted'], v1: ['is set'], vn: ['are set'] },
  pressure_plate: { one: 'stone plate', many: 'stone plates', adj: ['square', 'smooth', 'slightly sunken'], v1: ['is set'], vn: ['are set'] },
  spikes: { one: 'patch of iron spikes', many: 'patches of iron spikes', adj: ['rusted', 'old'], v1: ['bristles'], vn: ['bristle'] },
  trapdoor: { one: 'trapdoor', many: 'trapdoors', adj: ['wooden', 'iron-ringed', 'square'], v1: ['is set'], vn: ['are set'] },
  banner: { one: 'banner', many: 'banners', adj: ['ragged', 'faded', 'moth-eaten'], wall: true, v1: ['hangs on'], vn: ['hang on'] },
  shackles: { one: 'set of shackles', many: 'sets of shackles', adj: ['rusted', 'heavy'], wall: true, v1: ['hangs on'], vn: ['hang on'] },
  wall_carving: { one: 'carving', many: 'carvings', adj: ['worn', 'deep-cut', 'faded'], wall: true, v1: ['covers part of'], vn: ['cover parts of'] },
  pipe: { one: 'pipe', many: 'pipes', adj: ['corroded', 'leaking', 'thick'], wall: true, v1: ['runs down'], vn: ['run down'] },
  torch: { one: 'torch', many: 'torches', adj: ['guttering', 'smoky', 'sooty', 'crooked'], wall: true, v1: ['burns in a bracket on'], vn: ['burn in brackets on'] },
};

/** Props worth a sentence, in rough order of how much they say about a room. */
export const MENTION_ORDER = ['throne', 'altar', 'sarcophagus', 'statue', 'obelisk', 'well', 'crystal', 'cage', 'lava_vent', 'campfire', 'brazier', 'pedestal',
  'bookshelf', 'weapon_rack', 'table', 'bed', 'mushrooms', 'treasure', 'chest', 'barrel', 'crate', 'urns', 'stalagmite', 'boulder', 'shackles', 'wall_carving', 'banner', 'pipe',
  'bones', 'candles', 'rubble', 'torch', 'grate', 'stool', 'lever', 'pressure_plate', 'spikes', 'trapdoor'];

/** What a fixture does in play. {gp} is rolled from the seeded rng. */
export const FEATURE_NOTES = {
  altar: [
    'A character who leaves a coin and a prayer must make a DC 12 Wisdom save. On a success they gain advantage on one roll within the hour; on a failure they have disadvantage on their next saving throw.',
    'Pouring a flask of wine or oil on the altar grants the pourer 1d6 temporary hit points for an hour.',
    'Defiling the altar draws the notice of whatever it served: the next wandering encounter arrives at once.',
    'A hidden compartment in the altar (DC 14 Wisdom (Perception)) holds a vial of holy water and {gp} gp in offerings.',
  ],
  well: [
    'The shaft drops 40 ft to water. Anything dropped in is heard to splash; a ring worth 25 gp glints at the bottom (DC 13 Wisdom (Perception) from the rim).',
    'The water in the well is clean and cold. A character who drinks regains 1d4 hit points, once only.',
    'A drowned thief\'s belt pouch lies on a ledge 15 ft down (DC 12 Strength (Athletics) to climb to it). It holds {gp} gp.',
  ],
  statue: [
    'The statue\'s eyes are set with cloudy glass. Prying them out (DC 12 Dexterity) yields two stones worth 15 gp each.',
    'The statue is hollow and rattles when struck. Inside is a small iron key, which opens one locked door of your choice.',
    'The statue\'s head swivels to follow the party. It does nothing else, but a creature that touches it must make a DC 11 Wisdom save or be frightened for one minute.',
    'The statue\'s plinth bears a name scratched out by a chisel. A DC 13 Intelligence (History) check recalls who was erased.',
  ],
  sarcophagus: [
    'The lid weighs 400 lb (DC 15 Strength to shift). Inside lies a desiccated body in {gp} gp worth of jewellery.',
    'Opening the sarcophagus releases a puff of stale air: DC 12 Constitution save or poisoned for ten minutes.',
    'The lid is carved with a warning in an old script (DC 12 Intelligence to read it): what lies within must not be woken. Opening it anyway rouses the nearest undead creature.',
    'The sarcophagus is empty but for dust and a cracked ring worth 10 gp.',
  ],
  crystal: [
    'The crystal hums when touched. A character who rests against it for a minute regains 1d6 hit points, once per day.',
    'A shard can be pried free (DC 13 Strength) and is worth 40 gp, but it flares: everything within 30 ft is lit for a minute.',
    'When struck, the crystal rings with a pure note that carries 120 ft. Anything within earshot is alerted.',
  ],
  throne: [
    'The throne is carved with a sigil of a vanished house. A character who sits on it gains advantage on the next Charisma check and must make a DC 12 Wisdom save or be compelled to give an order aloud.',
    'A compartment under the seat (DC 14 Wisdom (Perception)) holds {gp} gp and a rolled map.',
    'The throne swivels on a pivot. The grinding noise alerts everyone in this room.',
    'The throne\'s arms are set with dull stones. They are glass, and prying them out sets off a hiss of gas: DC 12 Constitution save or poisoned for ten minutes.',
  ],
  pedestal: [
    'A gem the size of a thumbnail (worth 50 gp) rests on the pedestal. Lifting it without a counterweight rings a loud alarm.',
    'The pedestal is hollowed into a shallow bowl. A pinch of coins in it makes it glow for an hour.',
    'The dust around the pedestal shows a clear circle where something stood. Whoever took it left in a hurry.',
  ],
  obelisk: [
    'The obelisk is covered in an old script (DC 13 Intelligence to read it): a warning that the dead below do not forgive intruders.',
    'Touching the obelisk gives a DC 12 Wisdom save or a vision of a procession of mourners (no other effect).',
    'The inscriptions list the names of the builders. Reading them aloud (DC 11 Charisma check) calms the restless dead here for an hour.',
  ],
  brazier: [
    'The brazier holds coals that never go out. Pouring oil on it flares for 1d6 fire damage to anyone adjacent (DC 12 Dexterity save for half).',
    'In the ashes lies a half-melted gold ring worth 10 gp (DC 12 Wisdom (Perception) to find).',
    'The brazier burns with a faint blue flame, sheds light like a torch and cannot be put out with water.',
  ],
  cage: [
    'The cage is empty. Scratched tally marks on the bars number 87.',
    'The cage door is rusted shut (DC 14 Strength to force). Its hinge shrieks when moved, which carries a long way.',
  ],
  campfire: [
    'The ashes are fresh; whoever made the fire left within the day. A DC 12 Wisdom (Survival) check reads their tracks.',
    'The fire still smoulders. A party that rests an hour here regains 1d6 hit points each, but is easy to find (the next wandering encounter finds them).',
    'Charred bones and scraps lie around the fire. Tracks lead away in several directions.',
  ],
  lava_vent: [
    'The vent spits a jet of superheated steam every few rounds. A creature adjacent when it erupts must make a DC 13 Dexterity save or take 2d6 fire damage. A DC 12 Wisdom (Survival) check spots the rhythm.',
    'Ember-glass crusts the vent\'s lip. A DC 13 Dexterity check harvests {gp} gp worth before it erupts.',
    'The vent whistles loudly. Anyone near it has disadvantage on hearing-based checks.',
  ],
  mushrooms: [
    'The mushrooms are edible. Eating them gives 1d4 temporary hit points, but a DC 11 Constitution save is needed to avoid a day of vivid dreams.',
    'The cluster releases a puff of spores when touched: DC 12 Constitution save or poisoned for ten minutes.',
    'The pale mushrooms are harmless and bright enough to read by.',
  ],
  weapon_rack: [
    'Most of the weapons have rotted or rusted away, but a DC 12 Wisdom (Perception) check turns up two sound spears and a shortsword.',
    'A longsword on the rack is of good make and counts as +1. Lifting it drops an iron bar from above: DC 14 Dexterity save or 1d6 bludgeoning damage.',
    'A sergeant\'s whistle and a dented helm hang on the rack. Both are mundane.',
  ],
  bookshelf: [
    'Most of the books are rotten, but a DC 13 Intelligence (Investigation) check finds one intact: a spellbook with 1d4+1 first-level spells.',
    'Ledgers on the shelves name the former garrison\'s commander and note that no guard was ever posted in the deepest hall.',
    'The shelf is warped and leans. Pulling out a book brings the whole thing down: DC 12 Dexterity save or 2d6 bludgeoning damage.',
  ],
};

// Participles that follow the creature stat line; they read the same for one creature or many.
export const BEHAVIOUR = {
  humanoid: ['talking in low voices', 'playing knucklebones', 'on watch, bored and alert', 'arguing over a map', 'eating a cold meal', 'dozing in shifts with one awake', 'cleaning weapons'],
  beast: ['feeding', 'sleeping in a heap', 'waiting in ambush', 'on the hunt', 'restless and hungry', 'guarding a nest'],
  undead: ['standing motionless until a living creature crosses the room', 'swaying in place', 'lying still until disturbed', 'bound to this room and aware of nothing else'],
  ooze: ['clinging to the ceiling', 'lying in a glistening patch on the floor', 'creeping slowly along the floor'],
  elemental: ['circling overhead', 'darting from wall to wall', 'cackling at some private joke'],
  giant: ['gnawing on something', 'asleep in the middle of the room', 'sitting and bored', 'hunched over a meal'],
  construct: ['standing perfectly still', 'locked in a rigid pose'],
};
export const LAIR_NOTE = {
  humanoid: { many: ['This is their camp: bedding, cookpots and a stash of stolen goods.', 'They live here and will fight to keep it; they bargain only after losing half their number.'], one: ['This is its camp: bedding, a cookpot and a stash of stolen goods.', 'It lives here and fights to keep it.'] },
  beast: { many: ['A nest of scraps and bones fills one corner.', 'This is their den, and they fight to defend it.'], one: ['A nest of scraps and bones fills one corner.', 'This is its den, and it fights to defend it.'] },
  undead: { many: ['The floor is littered with grave goods and gnawed scraps.', 'They are bound to this place and never leave it.'], one: ['The floor is littered with grave goods and gnawed scraps.', 'It is bound to this place and never leaves it.'] },
  ooze: { many: ['The floor shows smeared trails where they come and go.', 'Corroded fragments of metal litter the floor.'], one: ['The floor shows a smeared trail where it comes and goes.', 'Corroded fragments of metal litter the floor.'] },
  elemental: { many: ['The walls are scuffed and scarred by their play.', 'They defend this room as their own.'], one: ['The walls are scuffed and scarred where it has been.', 'It defends this room as its own.'] },
  giant: { many: ['A heap of bones and stolen goods fills a corner.', 'This is their lair, and they fight to defend it.'], one: ['A heap of bones and stolen goods fills a corner.', 'This is its lair, and it fights to defend it.'] },
  construct: { many: ['They were built to guard this place and will not leave the room.'], one: ['It was built to guard this place and will not leave the room.'] },
  mimic: { many: ['It has been here a long time.'], one: ['It has been here a long time.'] },
};
export const SURPRISE = [
  'A DC 12 Dexterity (Stealth) check as a group approaches lets the party act first.',
  'Noisy parties lose surprise; a quiet approach gains it.',
  'They are alert: no surprise unless the party is both quiet and dark.',
  'They notice light before sound, so a party carrying lights loses surprise.',
];
export const WANDER_BEHAVIOUR = {
  humanoid: ['a patrol, heading toward the party\'s light', 'scouts looking for easy loot', 'returning from a foraging trip'],
  beast: ['hunting along the passage', 'drawn by the smell of food', 'driven out of their usual haunt'],
  undead: ['shambling through the dark', 'drawn toward the living', 'wandering aimlessly'],
  ooze: ['drifting slowly along the floor', 'dripping from the roof'],
  elemental: ['darting in, delighted by the intrusion', 'drifting past, curious'],
  giant: ['lumbering through, hungry', 'on a slow patrol'],
  construct: ['patrolling a set route'],
  mimic: ['waiting, disguised'],
};

export const MAGIC = ['a potion of healing', 'a +1 shortsword', 'a scroll of fireball', 'a ring of protection', 'a wand of magic missiles', 'a bag of holding', 'a +1 shield', 'a cloak of protection', 'a potion of greater healing', 'a rope of climbing', 'a scroll of cure wounds', 'a +1 dagger', 'boots of elvenkind'];
export const COIN_RANGE = { 1: [10, 60], 2: [40, 180], 3: [120, 500], 4: [400, 1500] };

/** Role-flavoured atmosphere that is true in every style (no damp, heat or cold). */
export const ROLE_CUES = {
  entrance: ['the way out is still at your backs', 'you can still feel the open air behind you'],
  guard: ['the room has the tired feel of a post long abandoned', 'it feels like a place where someone once stood watch'],
  hall: ['the space is large enough that your voices carry', 'every sound you make is thrown back at you'],
  quarters: ['the room has the lived-in feel of a place where people slept', 'someone has made themselves at home here'],
  storage: ['the room has the faded smell of things kept for a long time', 'it feels like a place where things were put away and forgotten'],
  shrine: ['an unmistakable hush of reverence lies here, whether you want it or not', 'it is the kind of quiet that asks you to lower your voices'],
  library: ['the room has the careful hush of a place where things were written down', 'it feels like a place where someone once kept careful records'],
  crypt: ['a hush hangs here, as in a place that holds the dead', 'the silence has the patience of the grave'],
  prison: ['the room has the hopeless feel of a place that held prisoners', 'it feels like a place where people waited for a long time'],
  lair: ['something has lived here, and not long ago', 'the place has the close, used feel of a den'],
  vault: ['the room has the heavy stillness of a place made to keep things safe', 'it feels like a place built to be forgotten'],
  throne: ['the room is built to make visitors feel small', 'everything here was made to be looked up to'],
  workshop: ['the room carries the tang of old tools and hard work', 'it feels like a place where things were made'],
  pool: ['the sounds of the room are different here, hollow and wide', 'your footsteps ring oddly in the open space'],
  empty: [],
};
