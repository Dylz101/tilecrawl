#!/usr/bin/env node
// Print a dressed dungeon: node tools/props-ascii.mjs tc1-dungeon-111211-amber-crypt-4821 [--coarse] [--dressing N]
// Fine view: each tile is 4 x 4 half-inch cells (8 x 4 characters); footprints are filled with the prop's letter.
// --coarse: one letter per prop at its tile (old-style), for large maps.
import { generateLayout } from '../src/gen/index.js';
import { dress } from '../src/dress/index.js';
import { parseCode } from './ascii.mjs';
import { KIND, EDGE } from '../src/shared/constants.js';
import { PROPS } from '../src/props/catalog.js';
import { footprint } from '../src/dress/space.js';

export const LETTER = {
  chest: 'C', barrel: 'b', crate: 'x', table: 'T', stool: 's', bookshelf: 'B', bed: 'E', altar: 'A', statue: 'S', sarcophagus: 'Z',
  brazier: 'F', candles: 'c', pillar: 'O', weapon_rack: 'W', cage: 'G', well: 'U', throne: 'H', pedestal: 'P', treasure: '$', lever: 'l',
  torch: 't', banner: 'n', shackles: 'k', wall_carving: 'w', pipe: 'p', rubble: 'R', bones: 'N', pressure_plate: '=', spikes: 'v',
  trapdoor: 'd', grate: 'g', urns: 'u', obelisk: 'I', stalagmite: 'm', boulder: 'o', mushrooms: 'y', crystal: 'q', lava_vent: 'V',
  campfire: 'f', mini_hero: 'h', mini_monster: 'M',
};

export function render(d, { coarse = false } = {}) {
  const W = d.w * 8, H = d.h * 4;
  const g = Array.from({ length: H }, () => Array(W).fill(' '));
  const set = (cx, cz, ch) => { if (cx >= 0 && cz >= 0 && cx < d.w * 4 && cz < H) { g[cz][cx * 2] = ch; g[cz][cx * 2 + 1] = ch; } };
  for (let ty = 0; ty < d.h; ty++) for (let tx = 0; tx < d.w; tx++) {
    const i = ty * d.w + tx, k = d.kind[i];
    if (k === KIND.VOID) continue;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      let ch = '.';
      if (k === KIND.LIQUID) ch = '~'; else if (k === KIND.STAIRS) ch = '^'; else if (k === KIND.BRIDGE) ch = '=';
      else if (d.level[i] > 0) ch = ':';
      const e = dir => d.edges[i * 4 + dir];
      const wallAt = (dir, cond) => cond && e(dir) !== EDGE.OPEN;
      if (wallAt(0, sy === 0) || wallAt(2, sy === 3) || wallAt(3, sx === 0) || wallAt(1, sx === 3)) {
        const doorish = [0, 1, 2, 3].some(dir => [EDGE.DOOR, EDGE.ARCH, EDGE.GATE].includes(e(dir)) && ((dir === 0 && sy === 0) || (dir === 2 && sy === 3) || (dir === 3 && sx === 0) || (dir === 1 && sx === 3)) && ((dir % 2 === 0 ? sx : sy) === 1 || (dir % 2 === 0 ? sx : sy) === 2));
        ch = doorish ? 'D' : '#';
      }
      set(tx * 4 + sx, ty * 4 + sy, ch);
    }
  }
  for (const p of d.props) {
    const L = LETTER[p.type] || '?';
    if (p.mount === 'wall') {
      // mark the wall cell the prop hangs on
      const cx = Math.floor(p.x / 0.5), cz = Math.floor(p.z / 0.5);
      const o = [[0, -1], [1, 0], [0, 1], [-1, 0]][p.dir];
      const ax = p.dir === 1 ? cx : p.dir === 3 ? cx - 1 : cx, az = p.dir === 2 ? cz : p.dir === 0 ? cz - 1 : cz;
      set(ax, az, L);
      continue;
    }
    const fp = footprint(p.type, p.x, p.z, p.rot);
    if (coarse) { set(Math.floor(p.x / 0.5), Math.floor(p.z / 0.5), L); continue; }
    for (let cz = Math.floor((p.z - fp.ez) / 0.5); cz <= Math.floor((p.z + fp.ez) / 0.5); cz++) for (let cx = Math.floor((p.x - fp.ex) / 0.5); cx <= Math.floor((p.x + fp.ex) / 0.5); cx++) {
      const px = (cx + 0.5) * 0.5 - p.x, pz = (cz + 0.5) * 0.5 - p.z;
      const lx = px * fp.c - pz * fp.s, lz = px * fp.s + pz * fp.c;
      if (Math.abs(lx) <= fp.hw + 1e-9 && Math.abs(lz) <= fp.hd + 1e-9) set(cx, cz, p.blocks || p.type.startsWith('mini') ? L : L.toLowerCase() === L ? L : L);
    }
    // facing mark: a '>'-like pointer is too noisy; the letter case is enough
  }
  // Room numbers
  for (const r of d.regions) if (r.number > 0) {
    const t = String(r.number), cx = Math.floor(r.cx * 4), cz = Math.floor(r.cy * 4);
    for (let k = 0; k < t.length; k++) if (g[cz] && g[cz][cx * 2 + k] === '.') g[cz][cx * 2 + k] = t[k];
  }
  return g.map(r => r.join('').replace(/\s+$/, '')).join('\n');
}

export function roomList(d) {
  const lines = [];
  for (const r of d.regions.filter(r => r.number > 0).sort((a, b) => a.number - b.number)) {
    const c = {};
    for (const p of d.props) if (p.region === r.id) c[p.type] = (c[p.type] || 0) + 1;
    const pl = r.plan;
    const plan = pl ? `enc:${pl.encounter ? 't' + pl.encounter.tier + (pl.encounter.lair ? 'L' : '') : '-'} trap:${pl.trap ? pl.trap.kind : '-'} tr:${pl.treasure ? 't' + pl.treasure.tier + (pl.treasure.hidden ? 'H' : '') : '-'} feat:${pl.feature || '-'}` : '';
    lines.push(`${String(r.number).padStart(3)}. ${r.role.padEnd(9)} ${String(r.tiles.length).padStart(3)}t [${(r.tags || []).join(',')}] ${plan}\n       ${Object.entries(c).map(([t, n]) => `${t}${n > 1 ? '*' + n : ''}`).join(' ') || '(bare)'}`);
  }
  const corr = {};
  for (const p of d.props) { const r = d.regions[p.region]; if (r && !(r.number > 0)) corr[p.type] = (corr[p.type] || 0) + 1; }
  lines.push(`corridors: ${Object.entries(corr).map(([t, n]) => `${t}*${n}`).join(' ') || '(none)'}`);
  return lines.join('\n');
}

const isMain = process.argv[1]?.endsWith('props-ascii.mjs');
if (isMain) {
  const args = process.argv.slice(2);
  const code = args.find(a => a.startsWith('tc1-')) || 'tc1-dungeon-111211-amber-crypt-4821';
  const s = parseCode(code);
  if (!s) { console.error(`bad dungeon code: ${code}`); process.exit(2); }
  const di = args.indexOf('--dressing');
  if (di >= 0) s.dressing = +args[di + 1];
  const d = generateLayout(s);
  dress(d);
  console.log(`${code}  ${d.style} ${d.w}x${d.h}  dressing ${s.dressing}  props ${d.props.length}`);
  console.log(render(d, { coarse: args.includes('--coarse') }));
  const used = [...new Set(d.props.map(p => p.type))].sort();
  console.log('\nLegend: # wall  D door/arch  ~ liquid  ^ stairs  : raised floor  . floor   ' + used.map(t => `${LETTER[t]}=${t}`).join('  '));
  console.log('Walls props (t n k w p) are drawn on the wall cell they hang on.\n');
  console.log(roomList(d));
}
