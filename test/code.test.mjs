import assert from 'node:assert/strict';
import { encodeCode, decodeCode, randomSeed, normaliseSettings, isValidSeed } from '../src/code.js';
import { STYLES } from '../src/shared/constants.js';
import { makeRng } from '../src/shared/rng.js';

let n = 0;
const max = [3, 2, 2, 3, 2, 2];
const keys = ['size', 'density', 'corridors', 'dressing', 'elevation', 'hazards'];
const seeds = ['a', 'amber-crypt-4821', 'x'.repeat(32), 'a-b-c-d-e-f-g-h-1-2-3', '0', '9-9'];

for (const style of STYLES) for (const seed of seeds) {
  // every extreme of each setting, one at a time, plus all-min and all-max
  const combos = [keys.map(() => 0), max.slice()];
  for (let i = 0; i < 6; i++) for (let v = 0; v <= max[i]; v++) { const c = keys.map(() => 1); c[i] = v; combos.push(c); }
  for (const c of combos) {
    const s = { seed, style }; keys.forEach((k, i) => (s[k] = c[i]));
    const code = encodeCode(s);
    assert.match(code, /^[a-z0-9-]+$/);
    assert.deepEqual(decodeCode(code), s, code);
    assert.equal(encodeCode(decodeCode(code)), code);
    n++;
  }
}
assert.equal(encodeCode({ seed: 'amber-crypt-4821', style: 'tomb', size: 2, density: 1, corridors: 1, dressing: 2, elevation: 1, hazards: 0 }), 'tc1-tomb-211210-amber-crypt-4821');
assert.equal(encodeCode(normaliseSettings({})), 'tc1-dungeon-111211-amber-crypt-4821');

const bad = ['', 'tc1', 'tc2-tomb-211210-a', 'xx1-tomb-211210-a', 'tc1-swamp-211210-a', 'tc1-tomb-411210-a',
  'tc1-tomb-231210-a', 'tc1-tomb-213210-a', 'tc1-tomb-211410-a', 'tc1-tomb-211230-a', 'tc1-tomb-211213-a',
  'tc1-tomb-21121-a', 'tc1-tomb-2112100-a', 'tc1-tomb-21121x-a', 'tc1-tomb-211210-', 'tc1-tomb-211210',
  'tc1-tomb-211210-A', 'TC1-tomb-211210-a', 'tc1-tomb-211210-a_b', 'tc1-tomb-211210-a b', 'tc1-tomb-211210-a--b',
  'tc1-tomb-211210-a-', 'tc1-tomb-211210-' + 'x'.repeat(33), '#tc1-tomb-211210-a', 'tc1-tomb-211210-é', 'tc1-tomb--211210-a',
  'tc1-tomb-2112-10-a', null, undefined, 42, {}, 'tc1-tomb-211210-a/b', 'tc1-tomb-211210-a.b'];
for (const b of bad) { assert.equal(decodeCode(b), null, `should reject ${JSON.stringify(b)}`); n++; }

// normalise: clamps and sanitises
const nz = normaliseSettings({ seed: '  Hello World!! ', style: 'nope', size: 9, density: -3, corridors: 'x', dressing: 2.6, hazards: null });
assert.deepEqual(nz, { seed: 'hello-world', style: 'dungeon', size: 3, density: 0, corridors: 1, dressing: 3, elevation: 1, hazards: 1 });
assert.ok(isValidSeed(normaliseSettings({ seed: '!!!' }).seed));
assert.ok(normaliseSettings({ seed: 'a'.repeat(50) }).seed.length <= 32);
assert.ok(decodeCode(encodeCode({ seed: 'Ünï cødé' })));

// randomSeed is valid, deterministic and varied
const r = makeRng('t'), set = new Set();
for (let i = 0; i < 500; i++) { const s = randomSeed(r); assert.ok(isValidSeed(s), s); set.add(s); }
assert.ok(set.size > 450);
assert.equal(randomSeed(makeRng('q')), randomSeed(makeRng('q')));
console.log(`code.test: ok (${n} round-trip/reject checks, ${set.size}/500 distinct random seeds)`);
