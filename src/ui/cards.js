// Room cards (SPEC 8.4): a face that can be scanned in two seconds, and an expanded body where
// the mechanics are chips and lists rather than paragraphs. Everything reads the structured fields
// generateKey adds; the note texts are used only for the one trimmed line under each block.
import { h, esc } from './dom.js';
import { icon } from './icons.js';
import { ROLE_NAMES, EXIT_ICON, EXIT_NAME, DIR_NAME, TRAP_NAME } from './words.js';

const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
const pretty = s => cap(String(s || '').replace(/_/g, ' '));
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

/** First n sentences, never more than `max` characters (cut at a word, with an ellipsis). */
export function sentences(text, n = 1, max = 140) {
  const parts = String(text || '').match(/[^.!?]+[.!?]+(\s|$)/g) || [String(text || '')];
  let out = parts.slice(0, n).join('').trim();
  if (out.length > max) out = out.slice(0, max).replace(/\s+\S*$/, '') + '…';
  return out;
}
const note = (e, label) => (e.notes.find(n => n.label === label) || {}).text || '';

export const encounterText = enc => (enc.count > 1 ? `${enc.count} ${enc.creature}` : cap(enc.creature));
export const trapText = t => (t.kind === 'hidden' ? 'Hidden trap' : t.visible ? TRAP_NAME[t.kind] || pretty(t.kind) : `${TRAP_NAME[t.kind] || pretty(t.kind)}, hidden`);
/** Coins as one value in gold (1650 sp reads as 165 gp), so a chip never needs more than three words. */
export function coinValue(coins) {
  let gp = 0;
  for (const m of String(coins || '').matchAll(/(\d+)\s*(gp|sp|cp)/g)) gp += +m[1] / (m[2] === 'gp' ? 1 : m[2] === 'sp' ? 10 : 100);
  return gp ? `${Math.round(gp)} gp` : String(coins || '');
}
export const treasureText = t => coinValue(t.coins) + (t.items.length ? `, ${t.items.length} ${t.items.length > 1 ? 'items' : 'item'}` : '');
export const secretText = s => (s.doors > 1 ? `${s.doors} secret doors` : s.doors === 1 ? 'Secret door' : 'Hidden cache');
export function featureText(f) {
  if (f.type) return pretty(f.type);
  const m = /\b(chasm|lava|water|acid|ice|sludge|sewage|brine|tar)\b/i.exec(f.text || '');
  return m ? cap(m[1].toLowerCase()) : 'Hazard';
}

/** "dagger +4, 1d4+2; bite carries ..." -> { name, bonus, dmg, rest[] } */
export function parseAttack(a) {
  const segs = String(a || '').split(/;\s*/);
  const m = /^(.*?)\s*([+-]\d+)\s*,\s*(.+)$/.exec(segs[0] || '');
  if (!m) return { name: cap(segs[0] || ''), bonus: '', dmg: '', rest: segs.slice(1) };
  return { name: cap(m[1]), bonus: m[2], dmg: m[3], rest: segs.slice(1).map(cap) };
}

function chipEl(kind, text, title) {
  return h(`span.cc.chip--${kind}`, { title: title || text }, h('span.chip-i', { html: icon(kind, { size: 14 }) }), h('span.chip-t', null, text));
}
/** Icon-only chip: used for the quieter contents when a room is full, so the face keeps two chip rows. */
function chipIcon(kind, text) {
  return h(`span.cc.cc--i.chip--${kind}`, { title: text, role: 'img', 'aria-label': text }, h('span.chip-i', { html: icon(kind, { size: 14 }) }));
}

/** Content chips for a card face, in the order a DM reads a room. */
export function contentChips(e) {
  const out = [];
  if (e.encounter) out.push(chipEl('encounter', encounterText(e.encounter), `Encounter: ${encounterText(e.encounter)}`));
  if (e.trap) out.push(chipEl('trap', trapText(e.trap), `Trap: ${trapText(e.trap)}`));
  if (e.treasure) out.push(chipEl('treasure', treasureText(e.treasure), `Treasure: ${e.treasure.coins}${e.treasure.items.length ? ` and ${e.treasure.items.length} more` : ''}`));
  const full = out.length + (e.secret ? 1 : 0) + (e.feature ? 1 : 0) > 3;
  if (e.secret) out.push(full ? chipIcon('secret', secretText(e.secret)) : chipEl('secret', secretText(e.secret)));
  if (e.feature) out.push(full ? chipIcon('feature', `Feature: ${featureText(e.feature)}`) : chipEl('feature', featureText(e.feature), `Feature: ${featureText(e.feature)}`));
  return out;
}

const EXIT_KIND = {
  door: ['door', 'door'], arch: ['arch', 'archway'], gate: ['gate', 'gate'], secret: ['door-secret', 'secret door'],
  open: ['open', 'opening'], out: ['out', 'way out'], stairs: ['stairs-up', 'stairs'],
};
export function exitWords(x) {
  let [ic, word] = EXIT_KIND[x.type] || EXIT_KIND.open;
  if (x.type === 'door' && x.locked) { ic = 'door-locked'; word = 'locked door'; }
  if (x.type === 'gate' && x.locked) word = 'locked gate';
  if (x.type === 'stairs') { ic = x.stairs === 'down' ? 'stairs-down' : 'stairs-up'; word = x.stairs === 'down' ? 'stairs down' : 'stairs up'; }
  const where = x.type === 'out' ? ' out of the dungeon' : x.to ? ` to room ${x.to}` : ', dead end';
  return { ic, label: `${DIR_NAME[x.dir]}: ${word}${where}` };
}
function exitChip(x) {
  const { ic, label } = exitWords(x);
  const dest = x.type === 'out' ? 'Out' : x.to ? String(x.to) : '—';
  const attrs = { type: 'button', class: `exit exit--${x.type}${x.locked ? ' exit--locked' : ''}`, 'aria-label': label, 'data-tip': label };
  if (x.to && x.type !== 'out') attrs['data-goto'] = String(x.to); else attrs.disabled = true;
  return h('button', attrs, x.dir ? h('span.exit-d', null, x.dir) : null, h('span.exit-i', { html: icon(ic, { size: 14 }) }), h('span.exit-n', null, dest));
}

const FURN = { treasure: 'Coin heap', urns: 'Urns', crate: 'Crates', barrel: 'Barrels', stalagmite: 'Stalagmites', mushrooms: 'Mushrooms', bookshelf: 'Bookshelves', weapon_rack: 'Weapon rack' };
const furnName = f => {
  const base = FURN[f.type] || pretty(f.type);
  if (f.count > 1 && !/s$/.test(base)) return `${f.count} ${base.toLowerCase()}s`;
  return f.count > 1 && !FURN[f.type] ? `${f.count} ${base.toLowerCase()}` : base;
};
/** A room with nothing to fight, dodge or loot still says what it is: Quiet, plus its furniture. */
function quietChips(e) {
  const out = [h('span.cc.cc--quiet', { title: 'Nothing to fight, dodge or loot here' }, h('span.chip-i', { html: icon('check', { size: 14 }) }), h('span.chip-t', null, 'Quiet'))];
  for (const f of (e.furnishings || []).slice(0, 2)) out.push(h('span.cc.cc--furn', { title: furnName(f) }, h('span.chip-t', null, furnName(f))));
  return out;
}

const TAGS = { entrance: 'Entrance', boss: 'Boss', vault: 'Vault' };

/** The card element for one entry. */
export function roomCard(e, { max = 99 } = {}) {
  const tags = (e.tags || []).filter(t => TAGS[t]);
  const tier = e.encounter ? e.encounter.tier : 0;
  const pips = h('span.danger', { title: tier ? `Danger ${tier} of 4` : 'No encounter', 'aria-label': tier ? `Danger ${tier} of 4` : 'No encounter' },
    [1, 2, 3, 4].map(i => h(`span.pip${i <= tier ? '.on' : ''}`)));
  const chips = contentChips(e);
  // Face exits: one chip per distinct way out; passages that only dead-end stay in the Copy text.
  const exits = (e.exits || []).filter(x => x.to || x.type === 'out').filter((x, i, a) => a.findIndex(y => y.dir === x.dir && y.type === x.type && y.to === x.to) === i);
  const card = h(`article.card${e.climax ? '.is-boss' : ''}${tags.includes('entrance') ? '.is-entrance' : ''}`, {
    id: `tc-entry-${e.number}`, dataset: { n: String(e.number) }, role: 'listitem',
  },
  h('button.card-hit', { type: 'button', 'aria-expanded': 'false', 'aria-controls': `tc-body-${e.number}`, 'aria-label': `Area ${e.number}, ${e.name}, ${ROLE_NAMES[e.role] || 'room'}`, dataset: { select: String(e.number) } }),
  h('div.card-face', null,
    h('div.card-badge', null, h('span.badge-n', null, String(e.number)),
      h('span.badge-i', { 'data-tip': ROLE_NAMES[e.role] || 'Room', role: 'img', 'aria-label': ROLE_NAMES[e.role] || 'Room', html: icon(e.role || 'empty', { size: 20 }) })),
    h('div.card-main', null,
      h('div.card-title', null,
        h('h3.card-name', null, e.name),
        tags.map(t => h(`span.tag.tag--${t}`, null, TAGS[t])),
        h('span.card-size', null, e.size.replace(/\s*x\s*/, '×').replace(' ft', '')), tier ? pips : null),
      h('div.chips', null, chips.length ? chips : quietChips(e)),
      exits.length ? h('div.exits', { 'aria-label': 'Exits' }, exits.map(exitChip)) : null)),
  h('div.card-body', { id: `tc-body-${e.number}`, hidden: true }));
  card._entry = e;
  return card;
}

const stat = (k, v) => h('span.stat', null, h('span.stat-k', null, k), h('span.stat-v', null, v));
function block(kind, label, headline, stats, extra) {
  return h(`section.blk.blk--${kind}`, null,
    h('span.blk-i', { html: icon(kind, { size: 16 }) }),
    h('div.blk-main', null,
      h('div.blk-head', null, h('span.blk-l', null, label), headline ? h('span.blk-h', null, headline) : null),
      stats && stats.length ? h('div.stats', null, stats) : null,
      extra || null));
}

function cacheWhere(text) {
  const m = /treasure is hidden (.+?):/.exec(text || '');
  return m ? `Cache ${m[1]}` : 'A hidden cache';
}

/** Fill the expanded body of a card (built lazily the first time it opens). */
export function fillBody(card) {
  const e = card._entry, body = card.querySelector('.card-body');
  if (body.dataset.filled) return;
  body.dataset.filled = '1';
  const kids = [];
  const en = e.encounter;
  if (en) {
    const a = parseAttack(en.attack);
    const stats = [stat('AC', String(en.ac)), stat('HP', `${en.hp}${en.count > 1 ? ' each' : ''}`)];
    if (a.bonus) stats.push(stat(a.name, `${a.bonus}, ${a.dmg}`));
    const rows = [h('p.blk-t', null, cap(en.behaviour) + '.')];
    for (const r of a.rest) rows.push(h('p.blk-t', null, sentences(r + '.', 1, 110)));
    if (en.leader) rows.push(h('p.blk-t', null, `Led by ${en.leader.creature}: AC ${en.leader.ac}, ${en.leader.hp} hp.`));
    kids.push(block('encounter', 'Encounter', encounterText(en) + (en.lair ? ' · lair' : ''), stats, rows));
  }
  const t = e.trap;
  if (t) {
    const stats = [stat('Find', `DC ${t.findDC}`)];
    if (t.saveDC) stats.push(stat('Save', `DC ${t.saveDC} ${String(t.saveAbility || '').slice(0, 3).toUpperCase()}`));
    if (t.damage) stats.push(stat('Dmg', t.damage));
    const how = note(e, 'Trap').split(/:\s/)[0].replace(/[.;,]?\s*$/, '.');   // the mechanics after the colon are already chips
    kids.push(block('trap', 'Trap', trapText(t), stats, h('p.blk-t', null, sentences(how, 1, 120))));
  }
  const tr = e.treasure;
  if (tr) {
    const locked = /locked/.test(note(e, 'Treasure'));
    const stats = [stat('Coins', tr.coins)];
    if (tr.hidden) stats.push(h('span.stat.stat--flag', null, 'Hidden'));
    if (locked) stats.push(h('span.stat.stat--flag', null, 'Locked'));
    kids.push(block('treasure', 'Treasure', tr.where || (tr.hidden ? 'Hidden cache' : ''), stats,
      tr.items.length ? h('ul.blk-list', null, tr.items.map(it => h('li', null, cap(it)))) : null));
  }
  const s = e.secret;
  if (s) {
    const dcs = [...(s.text || '').matchAll(/DC (\d+)/g)].map(m => m[1]);
    const doors = (e.exits || []).filter(x => x.type === 'secret');
    kids.push(block('secret', 'Secret', secretText(s), dcs.length ? [stat('Find', `DC ${dcs[0]}`)] : null,
      h('ul.blk-list', null, [
        ...doors.map(x => h('li', null, `${DIR_NAME[x.dir]} wall: door to ${x.to ? `area ${x.to}` : 'a passage'}`)),
        ...(s.cache ? [h('li', null, cacheWhere(s.text))] : []),
      ])));
  }
  const f = e.feature;
  if (f) kids.push(block('feature', 'Feature', featureText(f), null, f.text ? h('p.blk-t', null, sentences(f.text, 1, 130)) : null));
  if (e.readAloud) {
    const full = sentences(e.readAloud, 3, 700);
    const more = full.length > 110 ? h('button.ra-more', { type: 'button', 'aria-expanded': 'false', 'aria-label': 'Read the rest aloud text', dataset: { act: 'more' } }, 'More') : null;
    kids.push(h('section.ra', null, h('span.ra-i', { html: icon('speaker', { size: 16 }) }),
      h('div.ra-main', null, h('span.blk-l', null, 'Read aloud'), h('p.ra-t', null, full), more)));
  }
  kids.push(h('div.card-foot', null,
    h('button.ghost', { type: 'button', dataset: { act: 'focus' } }, h('span', { html: icon('focus', { size: 16 }) }), 'Focus'),
    h('button.ghost', { type: 'button', dataset: { act: 'copy' } }, h('span', { html: icon('copy', { size: 16 }) }), h('span.copy-l', null, 'Copy'))));
  body.append(...kids);
}

/** A compact card for the phone strip: number, name, size, content icons and the main thing in words. */
export function stripCard(e) {
  const icons = [e.encounter && 'encounter', e.trap && 'trap', e.treasure && 'treasure', e.secret && 'secret', e.feature && 'feature'].filter(Boolean);
  const lead = e.encounter ? encounterText(e.encounter) : e.trap ? trapText(e.trap) : e.treasure ? treasureText(e.treasure) : e.feature ? featureText(e.feature) : e.secret ? secretText(e.secret) : 'Empty room';
  const tags = (e.tags || []).filter(t => TAGS[t]);
  return h(`button.scard${e.climax ? '.is-boss' : ''}`, { type: 'button', dataset: { n: String(e.number) }, 'aria-label': `Area ${e.number}, ${e.name}: ${lead}` },
    h('span.scard-b', null, String(e.number)),
    h('span.scard-m', null,
      h('span.scard-top', null, h('span.scard-name', null, e.name), tags.length ? h(`span.tag.tag--${tags[0]}`, null, TAGS[tags[0]]) : null, h('span.scard-size', null, e.size.replace(/\s*x\s*/, '×').replace(' ft', ''))),
      h('span.scard-row', null, icons.map(k => h(`span.scard-i.chip--${k}`, { html: icon(k, { size: 14 }) })), h('span.scard-lead', null, lead))));
}

/** The room as plain text, for Copy. */
export function roomPlain(e) {
  const lines = [`${e.number}. ${e.name} (${e.size})`];
  if (e.readAloud) lines.push('', e.readAloud);
  for (const n of e.notes) lines.push('', `${n.label}. ${n.text}`);
  return lines.join('\n');
}

/** Wandering monsters as a card: creatures get a name and stat chips, events stay a short line. */
export function wanderCard(list) {
  const rows = list.map((w, i) => {
    const m = /^(.*?)\s*\((AC \d+),\s*([^;)]*?)(?:;\s*([^)]*))?\),?\s*(.*)$/.exec(w);
    if (m) {
      const a = parseAttack(m[4] || '');
      return h('li.wrow', null, h('span.wrow-n', null, String(i + 1)), h('div.wrow-m', null,
        h('span.wrow-h', null, m[1]),
        h('div.stats', null, stat('AC', m[2].slice(3)), stat('HP', m[3].replace(' hp', '')), a.bonus ? stat(a.name, a.bonus) : null),
        m[5] ? h('p.blk-t', null, sentences(cap(m[5]), 1, 90)) : null));
    }
    return h('li.wrow', null, h('span.wrow-n', null, String(i + 1)), h('div.wrow-m', null, h('p.blk-t.wrow-e', null, sentences(w, 1, 110))));
  });
  return h('article.card.card--wander', { role: 'listitem', id: 'tc-wander' },
    h('div.wander-head', null, h('span.wander-i', { html: icon('wandering', { size: 18 }) }), h('h3.card-name', null, 'Wandering monsters'), h('span.die', null, 'd6')),
    h('ol.wlist', null, rows));
}
export { esc, WORDS };
