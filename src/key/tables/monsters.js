// Generic fantasy and SRD-style creatures only. Stats are deliberately rules-light:
// AC, hit points and one attack line a referee can run at a glance.
// `tiers[t]` is the [min,max] head count when the creature is used at danger tier t.
// `cue` is something characters can hear or smell before they see the creature; it must be
// safe in every style the creature appears in (no damp, no cold, no heat).

export const MONSTERS = {
  giant_rat:   { one: 'giant rat', many: 'giant rats', ac: 12, hp: 7, atk: 'bite +4, 1d4+2', kind: 'beast', cue: 'claws scrabble somewhere out of sight', tiers: { 1: [3, 6], 2: [6, 9] } },
  kobold:      { one: 'kobold', many: 'kobolds', ac: 12, hp: 5, atk: 'dagger +4, 1d4+2', kind: 'humanoid', cue: 'a thin, yapping chatter carries from somewhere close', tiers: { 1: [3, 6] }, leader: { one: 'kobold chieftain', ac: 13, hp: 27, atk: 'spear +5, 1d6+3' } },
  goblin:      { one: 'goblin', many: 'goblins', ac: 15, hp: 7, atk: 'scimitar +4, 1d6+2', kind: 'humanoid', cue: 'the smell of woodsmoke and unwashed leather hangs in the air', tiers: { 1: [3, 5], 2: [5, 8] }, leader: { one: 'goblin boss', ac: 17, hp: 21, atk: 'morningstar +4, 1d8+2' } },
  skeleton:    { one: 'skeleton', many: 'skeletons', ac: 13, hp: 13, atk: 'shortsword +4, 1d6+2', kind: 'undead', cue: 'a dry click of bone on stone comes and goes', tiers: { 1: [2, 4], 2: [4, 6], 3: [6, 9] } },
  zombie:      { one: 'zombie', many: 'zombies', ac: 8, hp: 22, atk: 'slam +3, 1d6+1', kind: 'undead', cue: 'a sweetish smell of rot catches in your throats', tiers: { 1: [2, 3], 2: [3, 5], 3: [5, 7] } },
  bandit:      { one: 'bandit', many: 'bandits', ac: 12, hp: 11, atk: 'scimitar +3, 1d6+1', kind: 'humanoid', cue: 'low voices and the rattle of dice carry from ahead', tiers: { 1: [2, 4], 2: [4, 6] }, leader: { one: 'bandit captain', ac: 15, hp: 65, atk: 'scimitar +5, 1d6+3' } },
  cultist:     { one: 'cultist', many: 'cultists', ac: 12, hp: 9, atk: 'dagger +3, 1d4+1', kind: 'humanoid', cue: 'a low chant rises and falls just beyond sight', tiers: { 1: [3, 5], 2: [4, 7], 3: [6, 9] }, leader: { one: 'cult fanatic', ac: 13, hp: 33, atk: 'dagger +4, 1d4+2, and spellcasting (DC 11)' } },
  giant_centipede: { one: 'giant centipede', many: 'giant centipedes', ac: 13, hp: 4, atk: 'bite +4, 1d4+2 and DC 11 Constitution save or 3d6 poison damage', kind: 'beast', cue: 'a papery rustle runs along the stone', tiers: { 1: [2, 4] } },
  stirge:      { one: 'stirge', many: 'stirges', ac: 14, hp: 2, atk: 'blood drain +5, 1d4+3', kind: 'beast', cue: 'a thin whine hangs high in the dark', tiers: { 1: [3, 6], 2: [6, 9] } },
  giant_bat:   { one: 'giant bat', many: 'giant bats', ac: 13, hp: 22, atk: 'bite +4, 1d6+2', kind: 'beast', cue: 'leathery wings beat somewhere overhead', tiers: { 1: [1, 2], 2: [2, 4] } },
  giant_frog:  { one: 'giant frog', many: 'giant frogs', ac: 11, hp: 18, atk: 'bite +3, 1d6+1 and swallow', kind: 'beast', cue: 'a deep, croaking call answers from nearby', tiers: { 1: [2, 3], 2: [3, 5] } },
  giant_lizard:{ one: 'giant lizard', many: 'giant lizards', ac: 12, hp: 19, atk: 'bite +4, 1d8+2', kind: 'beast', cue: 'scales rasp slowly over rock', tiers: { 1: [1, 2], 2: [2, 3] } },
  giant_spider:{ one: 'giant spider', many: 'giant spiders', ac: 14, hp: 26, atk: 'bite +5, 1d8+3 and DC 11 Constitution save or 2d8 poison damage', kind: 'beast', cue: 'something dry and many-legged shifts overhead', tiers: { 2: [1, 2], 3: [2, 4] } },
  wolf:        { one: 'wolf', many: 'wolves', ac: 13, hp: 11, atk: 'bite +4, 2d4+2 and DC 11 Strength save or knocked prone', kind: 'beast', cue: 'a low growl rolls through the dark', tiers: { 1: [2, 4], 2: [4, 6] } },
  winter_wolf: { one: 'winter wolf', many: 'winter wolves', ac: 13, hp: 75, atk: 'bite +6, 2d6+4; frost breath DC 12 Dexterity save or 4d8 cold damage', kind: 'beast', cue: 'a heavy panting and the scrape of claws come from ahead', tiers: { 3: [1, 2], 4: [2, 3] } },
  cave_bear:   { one: 'cave bear', many: 'cave bears', ac: 11, hp: 42, atk: 'claws +6, 2d6+4', kind: 'beast', cue: 'a rank animal smell rolls out of the dark', tiers: { 2: [1, 1], 3: [1, 2] } },
  crocodile:   { one: 'crocodile', many: 'crocodiles', ac: 12, hp: 19, atk: 'bite +4, 1d10+2 and grapple', kind: 'beast', cue: 'a heavy body shifts with a slow slosh', tiers: { 2: [1, 2], 3: [2, 3] } },
  giant_crocodile: { one: 'giant crocodile', many: 'giant crocodiles', ac: 14, hp: 85, atk: 'bite +8, 3d10+5 and grapple', kind: 'beast', cue: 'a heavy body shifts with a slow slosh', tiers: { 4: [1, 1] } },
  hell_hound:  { one: 'hell hound', many: 'hell hounds', ac: 15, hp: 45, atk: 'bite +5, 2d6+3; fire breath DC 12 Dexterity save or 6d6 fire damage', kind: 'beast', cue: 'a throaty growl and a smell of scorched hair drift from ahead', tiers: { 3: [1, 2], 4: [2, 3] } },
  wererat:     { one: 'wererat', many: 'wererats', ac: 12, hp: 33, atk: 'shortsword +4, 1d6+2; bite carries lycanthropy (DC 11 Constitution save)', kind: 'humanoid', cue: 'whispers and the patter of small feet echo close by', tiers: { 2: [1, 2], 3: [2, 3] } },
  mephit_dust: { one: 'dust mephit', many: 'dust mephits', ac: 12, hp: 17, atk: 'claws +4, 1d4+2; blinding dust DC 10 Constitution save', kind: 'elemental', cue: 'a fine grit sifts down and a tiny cackle rings out', tiers: { 2: [2, 3] } },
  mephit_magma:{ one: 'magma mephit', many: 'magma mephits', ac: 11, hp: 22, atk: 'claws +3, 1d4+1 plus 1d4 fire; fire breath DC 11 Dexterity save or 2d6 fire damage', kind: 'elemental', cue: 'a spitting, sizzling giggle echoes from ahead', tiers: { 1: [2, 3], 2: [3, 4] } },
  mephit_ice:  { one: 'ice mephit', many: 'ice mephits', ac: 11, hp: 21, atk: 'claws +3, 1d4+1 plus 1d4 cold; frost breath DC 10 Dexterity save or 2d4 cold damage', kind: 'elemental', cue: 'a tinkling, brittle laughter skips across the walls', tiers: { 1: [2, 3], 2: [3, 4] } },
  mephit_mud:  { one: 'mud mephit', many: 'mud mephits', ac: 11, hp: 27, atk: 'fists +3, 1d6+1; mud breath DC 11 Dexterity save or restrained', kind: 'elemental', cue: 'a wet, burbling giggle bubbles up from ahead', tiers: { 1: [2, 3], 2: [3, 4] } },
  ooze_grey:   { one: 'grey ooze', many: 'grey oozes', ac: 8, hp: 22, atk: 'pseudopod +3, 1d6+1 plus 2d6 acid damage to metal armour', kind: 'ooze', cue: 'a faint, slow trickling sound repeats', tiers: { 2: [1, 1], 3: [1, 2] } },
  ooze_ochre:  { one: 'ochre jelly', many: 'ochre jellies', ac: 8, hp: 45, atk: 'pseudopod +4, 2d6+2 plus 1d6 acid; splits when struck', kind: 'ooze', cue: 'a faint, slow trickling sound repeats', tiers: { 2: [1, 1], 3: [1, 2] } },
  black_pudding:{ one: 'black pudding', many: 'black puddings', ac: 7, hp: 85, atk: 'pseudopod +5, 1d6+3 plus 4d8 acid; splits when struck', kind: 'ooze', cue: 'a faint, slow trickling sound repeats', tiers: { 3: [1, 1], 4: [1, 1] } },
  mimic:       { one: 'mimic', many: 'mimics', ac: 12, hp: 58, atk: 'pseudopod +5, 1d8+3 and sticky grapple', kind: 'mimic', cue: null, tiers: { 2: [1, 1], 3: [1, 1] } },
  ghoul:       { one: 'ghoul', many: 'ghouls', ac: 12, hp: 22, atk: 'claws +4, 2d4+2; DC 10 Constitution save or paralysed for a minute', kind: 'undead', cue: 'a wet, snuffling breath and a smell of old meat come from ahead', tiers: { 2: [2, 3], 3: [3, 4] } },
  ghast:       { one: 'ghast', many: 'ghasts', ac: 13, hp: 36, atk: 'claws +5, 2d6+3; DC 10 Constitution save or paralysed; stench DC 10', kind: 'undead', cue: 'a heavy stench of old meat rolls over you', tiers: { 3: [1, 2], 4: [2, 3] } },
  shadow:      { one: 'shadow', many: 'shadows', ac: 12, hp: 16, atk: 'touch +4, 2d6+2 necrotic and Strength drain', kind: 'undead', cue: 'the nearest shadows seem slightly too deep', tiers: { 2: [1, 2], 3: [2, 3] } },
  specter:     { one: 'specter', many: 'specters', ac: 12, hp: 22, atk: 'life drain +4, 3d6 necrotic', kind: 'undead', cue: 'a thin, mournful sigh rises and fades', tiers: { 2: [1, 1], 3: [2, 3] } },
  wight:       { one: 'wight', many: 'wights', ac: 14, hp: 45, atk: 'longsword +4, 1d8+2; life drain +4, 1d6+2 necrotic', kind: 'undead', cue: 'a stillness settles that has weight to it', tiers: { 3: [1, 1], 4: [2, 3] } },
  wraith:      { one: 'wraith', many: 'wraiths', ac: 13, hp: 67, atk: 'life drain +6, 4d8+3 necrotic', kind: 'undead', cue: 'a stillness settles that has weight to it', tiers: { 4: [1, 2] } },
  mummy:       { one: 'mummy', many: 'mummies', ac: 11, hp: 58, atk: 'rotting fist +5, 2d6+3 necrotic; dread glare DC 11 Wisdom save or frightened', kind: 'undead', cue: 'the air tastes of resin and dust', tiers: { 3: [1, 2], 4: [2, 3] } },
  vampire_spawn:{ one: 'vampire spawn', many: 'vampire spawn', ac: 15, hp: 82, atk: 'claws +6, 2d4+3; bite +6, 1d6+3 plus 2d6 necrotic', kind: 'undead', cue: 'a stillness settles that has weight to it', tiers: { 4: [1, 2] } },
  beetles:     { one: 'swarm of scarab beetles', many: 'swarms of scarab beetles', ac: 12, hp: 22, atk: 'bites +3, 2d4 piercing', kind: 'beast', cue: 'a dry, chittering patter runs along the floor', tiers: { 1: [1, 2], 2: [2, 3] } },
  gargoyle:    { one: 'gargoyle', many: 'gargoyles', ac: 15, hp: 52, atk: 'claws +4, 1d6+2; bite +4, 1d6+2', kind: 'construct', cue: 'stone scrapes faintly against stone', tiers: { 3: [2, 3], 4: [3, 4] } },
  flesh_golem: { one: 'flesh golem', many: 'flesh golems', ac: 9, hp: 93, atk: 'slam +7, 2d8+4', kind: 'construct', cue: 'something heavy shifts with a creak of stitched leather', tiers: { 4: [1, 1] } },
  ogre:        { one: 'ogre', many: 'ogres', ac: 11, hp: 59, atk: 'greatclub +6, 2d8+4', kind: 'giant', cue: 'a heavy, snoring grunt rolls from ahead, and the air carries a smell of old grease', tiers: { 2: [1, 1], 3: [1, 2], 4: [2, 3] } },
  troll:       { one: 'troll', many: 'trolls', ac: 15, hp: 84, atk: 'bite +7, 1d6+4; claws +7, 2d6+4 twice; regenerates 10 hp a round unless hit by fire or acid', kind: 'giant', cue: 'a rasping breath and a rank, musky smell drift from ahead', tiers: { 4: [1, 2] } },
  troglodyte:  { one: 'troglodyte', many: 'troglodytes', ac: 11, hp: 13, atk: 'club +4, 1d6+2; stench DC 12 Constitution save or poisoned', kind: 'humanoid', cue: 'a musky, reptilian stench hangs in the air', tiers: { 1: [3, 4], 2: [4, 6] }, leader: { one: 'troglodyte priest', ac: 12, hp: 32, atk: 'spear +5, 1d6+3' } },
  hill_giant:  { one: 'hill giant', many: 'hill giants', ac: 13, hp: 105, atk: 'greatclub +8, 3d8+5', kind: 'giant', cue: 'the floor shivers faintly under a heavy tread', tiers: { 4: [1, 1] } },
  earth_elemental: { one: 'earth elemental', many: 'earth elementals', ac: 17, hp: 126, atk: 'slam +8, 2d8+5 twice', kind: 'elemental', cue: 'the stone grinds softly against itself', tiers: { 4: [1, 1] } },
  fire_elemental:  { one: 'fire elemental', many: 'fire elementals', ac: 13, hp: 102, atk: 'touch +6, 2d6+3 fire, twice', kind: 'elemental', cue: 'a crackle and a hot, resinous breath come from ahead', tiers: { 3: [1, 1], 4: [1, 2] } },
  salamander:  { one: 'salamander', many: 'salamanders', ac: 15, hp: 90, atk: 'spear +7, 2d6+4 plus 1d6 fire; tail +7, 2d6+4 and grapple', kind: 'elemental', cue: 'a crackle and a hot, resinous breath come from ahead', tiers: { 3: [1, 1], 4: [1, 2] } },
  yeti:        { one: 'yeti', many: 'yetis', ac: 12, hp: 51, atk: 'claws +5, 1d6+3 twice; gaze DC 13 Wisdom save or paralysed', kind: 'beast', cue: 'a deep, rumbling breath shivers through the walls', tiers: { 3: [1, 2], 4: [2, 3] } },
  frost_giant: { one: 'frost giant', many: 'frost giants', ac: 15, hp: 138, atk: 'greataxe +9, 3d12+6', kind: 'giant', cue: 'the floor shivers faintly under a heavy tread', tiers: { 4: [1, 1] } },
  fire_giant:  { one: 'fire giant', many: 'fire giants', ac: 18, hp: 162, atk: 'greatsword +11, 6d6+7', kind: 'giant', cue: 'the floor shivers faintly under a heavy tread', tiers: { 4: [1, 1] } },
};

/**
 * Pick-lists per style and tier: [monsterId, weight]. Role preferences multiply weights for
 * creatures of a matching kind, so a crypt favours the dead and a guardroom favours people.
 */
export const ROLE_KINDS = {
  guard: ['humanoid'], quarters: ['humanoid'], prison: ['humanoid'], workshop: ['humanoid', 'construct'],
  crypt: ['undead'], shrine: ['undead', 'humanoid'], library: ['undead', 'construct'], vault: ['construct', 'undead'],
  pool: ['ooze', 'elemental', 'beast'], lair: ['beast', 'giant', 'ooze'], throne: ['giant', 'undead', 'humanoid'],
  storage: ['beast', 'ooze', 'mimic'], hall: [], empty: ['beast', 'ooze'], entrance: [],
};
