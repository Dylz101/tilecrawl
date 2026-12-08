// Reads what someone typed or pasted into the seed field, and explains in plain words what is wrong.
import { decodeCode, isValidSeed } from '../code.js';
import { STYLES } from '../shared/constants.js';
import { SETTINGS } from './words.js';

const EXAMPLE = 'tc1-tomb-211210-amber-crypt-4821';

/** @returns {{ settings: object } | { seed: string } | { error: string }} */
export function readSeedInput(raw) {
  let s = String(raw ?? '').trim();
  if (s.includes('#')) s = s.slice(s.lastIndexOf('#') + 1).trim();   // a whole link pasted
  if (!s) return { error: 'Type a seed, or paste a dungeon code.' };
  const low = s.toLowerCase();
  if (/^tc\d*-/.test(low) || low === 'tc1') {
    const head = low.split('-')[0];
    if (head !== 'tc1') return { error: `This code starts with "${head}", which this version cannot read. Codes start with tc1.` };
    const bad = low.match(/[^a-z0-9-]/);
    if (bad) return { error: `Codes use only letters, digits and hyphens, but this one contains "${bad[0] === ' ' ? 'a space' : bad[0]}". Copy it again from the title.` };
    const parts = low.split('-');
    if (parts.length < 4) return { error: `This code is cut short. A whole code looks like ${EXAMPLE}.` };
    if (!STYLES.includes(parts[1])) return { error: `"${parts[1]}" is not a style. Use dungeon, cavern, sewer, lava, ice or tomb.` };
    if (!/^[0-9]{6}$/.test(parts[2])) return { error: `After the style a code has six setting digits, such as 211210. This one has "${parts[2]}".` };
    for (let i = 0; i < SETTINGS.length; i++) {
      const n = parts[2].charCodeAt(i) - 48, st = SETTINGS[i];
      if (n > st.levels.length - 1) return { error: `Digit ${i + 1} is ${st.label.toLowerCase()}, which goes from 0 to ${st.levels.length - 1}, but this code has ${n}.` };
    }
    const seed = parts.slice(3).join('-');
    if (!isValidSeed(seed)) return { error: seed.length > 32 ? `The seed at the end is ${seed.length} characters long; 32 is the most.` : 'The seed at the end of the code is empty. Paste the whole code.' };
    const d = decodeCode(low);
    return d ? { settings: d } : { error: `This code could not be read. A whole code looks like ${EXAMPLE}.` };
  }
  const seed = low.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!seed) return { error: 'A seed needs at least one letter or digit.' };
  if (seed.length > 32) return { error: `A seed can be 32 characters at most; this one is ${seed.length}.` };
  return { seed };
}
