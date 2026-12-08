#!/usr/bin/env node
// Print the ASCII review map for one dungeon code: node tools/ascii.mjs tc1-tomb-211210-amber-crypt-4821
import { generateLayout, validate } from '../src/gen/index.js';
import { toAscii } from '../src/shared/dungeon.js';
import { STYLES } from '../src/shared/constants.js';

/** Parse `tc1-<style>-<6 digits>-<seed>`; src/code.js is owned elsewhere, so this is local. */
export function parseCode(str) {
  const m = /^tc1-([a-z]+)-([0-3])([0-2])([0-2])([0-3])([0-2])([0-2])-([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(String(str).trim().toLowerCase());
  if (!m || !STYLES.includes(m[1]) || m[8].length > 32) return null;
  return { seed: m[8], style: m[1], size: +m[2], density: +m[3], corridors: +m[4], dressing: +m[5], elevation: +m[6], hazards: +m[7] };
}

const isMain = import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('ascii.mjs');
if (isMain) {
  const code = process.argv[2] || 'tc1-dungeon-111211-amber-crypt-4821';
  const s = parseCode(code);
  if (!s) { console.error(`bad dungeon code: ${code}\nformat: tc1-<style>-<size><density><corridors><dressing><elevation><hazards>-<seed>`); process.exit(2); }
  const d = generateLayout(s);
  const v = validate(d);
  let nonVoid = 0;
  for (const k of d.kind) if (k) nonVoid++;
  const keyed = d.regions.filter(r => r.number > 0).length;
  console.log(`${code}  ${d.style} ${d.w}x${d.h}  method ${d.method}  keyed ${keyed}  coverage ${(100 * nonVoid / (d.w * d.h)).toFixed(0)}%  doors ${d.doors.length}  ${v.ok ? 'valid' : 'INVALID'}`);
  console.log(toAscii(d));
  if (!v.ok) { console.log('\nErrors:\n  ' + v.errors.join('\n  ')); process.exit(1); }
}
