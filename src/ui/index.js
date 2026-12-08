// Tilecrawl interface v3 (SPEC 8): title and chips, icon buttons, a bottom toolbar with popovers,
// a docked Rooms panel of room cards, round markers, and a card strip on phones.
import { h, store } from './dom.js';
import { icon, compassSvg } from './icons.js';
import { STYLE_NAMES, SIZE_NAMES, SETTINGS, SETTING_OPTS, DETAIL, PRESETS, WALLS, ACCENT, TOOLS, MOODS3, SHORTCUTS3, ROLE_NAMES } from './words.js';
import { readSeedInput } from './codeinput.js';
import { chip } from './swatches.js';
import { createFlight, pixelsPerInch } from './camera.js';
import { roomCard, fillBody, stripCard, roomPlain, wanderCard, encounterText, trapText, treasureText, secretText, featureText } from './cards.js';
import { STYLES } from '../shared/constants.js';

const HISTORY = 10;
const PHONE = '(max-width: 640px)';
const WALL_ICON = { 0: 'wall-full', 0.5: 'wall-half', 1: 'wall-low' };
const SET_ICON = { carved: 'carved', table: 'table' };

export function mountUI(app, root, opts = {}) {
  const labelLayer = opts.labelLayer || document.getElementById('labels');
  const canvas = app.stage.renderer.domElement;
  const flight = createFlight(app);
  const rig = app.stage.controls.rig;
  const phone = () => typeof matchMedia === 'function' && matchMedia(PHONE).matches;
  const st = {
    pop: null, panel: !phone(), tab: 'rooms', sheet: false, selected: 0, expanded: 0, hidden: false, legend: false,
    ready: false, history: [], back: false, readout: false, pending: {}, free: false, filters: new Set(), query: '',
  };
  root.querySelector('.tc-boot')?.remove();
  root.classList.add('tc-ui', 'is-empty');
  document.documentElement.classList.add('tc-empty');
  addEventListener('pointermove', function moved(e) { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { document.documentElement.classList.add('tc-pointer'); removeEventListener('pointermove', moved); } });
  const btn = (cls, attrs, ...kids) => h(`button.${cls}`, { type: 'button', ...attrs }, ...kids);
  const ic = (n, s = 20) => h('span.i', { html: icon(n, { size: s }) });

  // ------------------------------------------------------------------ title
  const nameEl = h('h1.title', { id: 'tc-title' }, 'Tilecrawl');
  const styleChip = h('span.tchip.tchip--style', null, h('span.dot'), h('span.tchip-t'));
  const sizeChip = h('span.tchip.tchip--size');
  const codeText = h('span.code-t');
  const copiedEl = h('span.code-ok', { 'aria-live': 'polite' });
  const codeBtn = btn('tchip.tchip--code', { 'aria-label': 'Copy code', 'data-tip': 'Copy code', onclick: copyCode }, codeText, ic('copy', 14), copiedEl);
  const notice = h('p.notice', { role: 'status', hidden: true });
  const titleBox = h('header.titlebox', null, nameEl, h('div.tchips', null, styleChip, sizeChip, codeBtn), notice);

  async function copyText(text, selectEl) {
    try { if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; } } catch (e) { /* refused */ }
    try {
      const r = document.createRange(); r.selectNodeContents(selectEl);
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      return !!(document.execCommand && document.execCommand('copy'));
    } catch (e) { return false; }
  }
  async function copyCode() {
    const ok = await copyText(app.code, codeText);
    copiedEl.textContent = ok ? 'Copied' : 'Selected';
    codeBtn.classList.add('is-done');
    clearTimeout(copyCode.t);
    copyCode.t = setTimeout(() => { copiedEl.textContent = ''; codeBtn.classList.remove('is-done'); }, 1800);
  }
  function showNotice(t) { notice.textContent = t || ''; notice.hidden = !t; }

  // ------------------------------------------------------------------ top right
  const compassBtn = btn('ibtn.compass', { 'aria-label': 'North up', 'data-tip': 'North up', onclick: () => flight.to({ az: 0 }) }, h('span.rose-w', { html: compassSvg() }));
  const roseCard = compassBtn.querySelector('.rose-card'), roseN = compassBtn.querySelector('.rose-n');
  const prevBtn = btn('ibtn', { 'aria-label': 'Previous dungeon', 'data-tip': 'Previous dungeon', disabled: true, onclick: previous }, ic('previous'));
  const hideBtn = btn('ibtn', { 'aria-label': 'Hide controls', 'data-tip': 'Hide controls · H', onclick: () => setHidden(true) }, ic('hide'));
  const keysBtn = btn('ibtn', { 'aria-label': 'Shortcuts', 'data-tip': 'Shortcuts · ?', 'aria-expanded': 'false', onclick: () => setLegend(!st.legend) }, ic('shortcuts'));
  const corner = h('nav.corner', { 'aria-label': 'View tools' }, compassBtn, prevBtn, hideBtn, keysBtn);
  const legend = h('section.legend.pop', { 'aria-label': 'Shortcuts', hidden: true },
    h('div.pop-head', null, h('h2.label', null, 'Shortcuts'), btn('ibtn.ibtn--s', { 'aria-label': 'Close shortcuts', onclick: () => setLegend(false) }, ic('close', 18))),
    h('dl.keys', null, SHORTCUTS3.map(([k, w]) => [h('dt', null, h('kbd', null, k)), h('dd', null, w)])),
    h('p.foot', null, (matchMedia('(pointer: coarse)').matches ? 'Drag to move. Two fingers to turn and zoom.' : 'Drag to move. Right-drag to turn. Scroll to zoom.') + ' Click a room number to open its card.'));
  function setLegend(on) { st.legend = on; legend.hidden = !on; keysBtn.setAttribute('aria-expanded', String(on)); keysBtn.classList.toggle('is-on', on); if (on) closePop(); }

  // ------------------------------------------------------------------ toolbar and popovers
  const progress = h('div.progress', { 'aria-hidden': 'true' }, h('span'));
  const rollBtn = btn('roll', { 'aria-label': 'Roll a new dungeon', 'data-tip': 'Roll · R', onclick: () => app.randomise() }, ic('roll'), h('span.tl', null, 'Roll'));
  const toolBtns = {};
  for (const t of TOOLS) toolBtns[t.id] = btn('tool', { id: `tc-tab-${t.id}`, 'aria-expanded': 'false', 'aria-controls': `tc-pop-${t.id}`, 'aria-label': t.name, 'data-tip': t.key ? `${t.name} · ${t.key}` : t.name, onclick: () => togglePop(t.id) }, ic(t.icon), h('span.tl', null, t.name));
  const roomsBtn = btn('tool.tool--rooms', { id: 'tc-tab-key', 'aria-expanded': 'false', 'aria-label': 'Rooms', 'data-tip': 'Rooms · K', onclick: () => showRooms() }, ic('rooms'), h('span.tl', null, 'Rooms'));
  const toolbar = h('div.toolbar', { role: 'group', 'aria-label': 'Dungeon' }, progress, rollBtn, h('span.tsep'), Object.values(toolBtns), roomsBtn);

  const pops = {};
  const pop = (id, title, ...body) => (pops[id] = h('section.pop.tpop', { id: `tc-pop-${id}`, 'aria-label': title, hidden: true, dataset: { pop: id } },
    h('div.pop-head', null, h('h2.label', null, title), btn('ibtn.ibtn--s', { 'aria-label': `Close ${title.toLowerCase()}`, onclick: () => closePop() }, ic('close', 18))), ...body));

  // segmented control
  function seg(label, items, onPick, cls = '') {
    const g = h(`div.seg${cls}`, { role: 'radiogroup', 'aria-label': label },
      items.map(it => btn('seg-b', { role: 'radio', 'aria-checked': 'false', dataset: { value: String(it.value) }, 'aria-label': it.aria || it.name, onclick: () => onPick(it.value) },
        it.icon ? ic(it.icon, 18) : null, h('span', null, it.name))));
    g.addEventListener('keydown', e => {
      const items2 = [...g.querySelectorAll('.seg-b')], i = items2.indexOf(document.activeElement);
      if (i < 0) return;
      const j = e.key === 'ArrowRight' ? Math.min(items2.length - 1, i + 1) : e.key === 'ArrowLeft' ? Math.max(0, i - 1) : -1;
      if (j < 0) return;
      e.preventDefault(); e.stopPropagation(); items2[j].focus(); items2[j].click();
    });
    return g;
  }
  const setSeg = (g, v) => { for (const b of g.querySelectorAll('.seg-b')) { const on = b.dataset.value === String(v); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; } if (![...g.querySelectorAll('[aria-checked="true"]')].length) g.querySelector('.seg-b').tabIndex = 0; };
  const field = (label, ctl) => h('div.field', null, h('span.label', null, label), ctl);
  function sw(label, onToggle, key) {
    return btn('switch', { role: 'switch', 'aria-checked': 'false', onclick: () => onToggle() }, h('span.sw-l', null, label), key ? h('kbd', { 'aria-hidden': 'true' }, key) : null, h('span.sw-t', { 'aria-hidden': 'true' }, h('span')));
  }

  // Style
  const tiles = {};
  const tileGrid = h('div.tiles', { role: 'radiogroup', 'aria-label': 'Style' }, STYLES.map((s, i) => (tiles[s] = btn('chip.tile', {
    role: 'radio', 'aria-checked': 'false', 'aria-label': `${STYLE_NAMES[s]} · ${i + 1}`, dataset: { value: s }, style: { '--acc': ACCENT[s] }, onclick: () => pickStyle(s),
  }, h('span.tile-face'), h('span.tile-n', null, h('span.dot'), STYLE_NAMES[s], h('kbd', null, String(i + 1)))))));
  pop('style', 'Style', tileGrid, h('p.hint', null, 'Each tile is that style’s painted floor. The seed stays the same.'));
  let tilesAsked = false;
  function askTiles() {
    if (tilesAsked) return; tilesAsked = true;
    const order = [app.settings.style, ...STYLES].filter((s, i, a) => a.indexOf(s) === i);
    order.forEach((s, i) => chip(s, i === 0).then(cv => { const f = tiles[s].querySelector('.tile-face'); if (cv && !f.firstChild) f.append(cv); }));
  }

  // Layout
  const segs = {};
  const layoutRows = SETTINGS.map(S => field(S.label, segs[S.key] = seg(S.label, S.levels.map((n, i) => ({ value: i, name: n, aria: `${S.label}: ${n}` })), v => pickSetting(S.key, v))));
  const seedInput = h('input.input', { id: 'tc-seed', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'go', 'aria-label': 'Seed or dungeon code', 'aria-describedby': 'tc-seed-msg', placeholder: 'Seed or code',
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); useSeed(); } else if (e.key === 'Escape') { e.stopPropagation(); seedInput.blur(); } },
    oninput: () => { if (seedRow.classList.contains('is-error')) setSeedMsg(); } });
  const pasteBtn = btn('ibtn.ibtn--s.paste', { 'aria-label': 'Paste', 'data-tip': 'Paste', onclick: async () => { try { const t = await navigator.clipboard.readText(); if (t) { seedInput.value = t.trim(); useSeed(); } } catch (e) { seedInput.focus(); setSeedMsg('Paste is blocked here. Press Ctrl V in the field instead.'); } } }, ic('paste', 18));
  const seedMsg = h('p.seed-msg', { id: 'tc-seed-msg', 'aria-live': 'polite' });
  const seedRow = h('div.field.seed', null, h('label.label', { for: 'tc-seed' }, 'Seed'), h('div.seed-box', null, seedInput, pasteBtn, btn('btn.btn--s', { onclick: useSeed }, 'Load')), seedMsg);
  function setSeedMsg(err) {
    seedMsg.textContent = err || 'Type a seed or paste a dungeon code.';
    seedMsg.classList.toggle('is-error', !!err); seedRow.classList.toggle('is-error', !!err);
    seedInput.setAttribute('aria-invalid', err ? 'true' : 'false');
  }
  setSeedMsg();
  pop('layout', 'Layout', h('div.fields', null, layoutRows), seedRow);

  // Light
  const moodTiles = h('div.moods', { role: 'radiogroup', 'aria-label': 'Light' }, MOODS3.map(m => btn('mood', { role: 'radio', 'aria-checked': 'false', dataset: { value: m.id }, onclick: () => app.setView({ mood: m.id }) },
    ic(m.icon, 24), h('span.mood-n', null, m.name), h('span.mood-s', null, m.note))));
  const detailAuto = h('span.auto-q');
  const detailSeg = seg('Detail', DETAIL.map(d => ({ value: d.id, name: d.name })), v => setDetail(v));
  const rateSw = sw('Frame rate', () => setReadout(!st.readout), 'F');
  pop('light', 'Light', moodTiles, field('Detail', detailSeg), h('p.hint', null, 'Lower detail if turning the view feels slow. ', detailAuto), rateSw);

  // View
  const setSegEl = seg('Setting', SETTING_OPTS.map(o => ({ value: o.id, name: o.name, icon: SET_ICON[o.id] })), v => app.setView({ setting: v }));
  const camSeg = seg('Camera', PRESETS.map(p => ({ value: p.id, name: p.name === 'Three-quarter' ? '3/4' : p.name, aria: p.name, icon: p.glyph })), v => pickPreset(v));
  const wallSeg = seg('Wall height', WALLS.map(w => ({ value: w.v, name: w.name, icon: WALL_ICON[w.v] })), v => app.setView({ cutaway: v }));
  const swEls = { labels: sw('Room numbers', () => app.setView({ labels: !app.view.labels }), 'N'), revealSecrets: sw('Reveal secret doors', () => app.setView({ revealSecrets: !app.view.revealSecrets })), turntable: sw('Turntable', () => app.setView({ turntable: !app.view.turntable }), 'T') };
  pop('view', 'View', field('Setting', setSegEl), field('Camera', camSeg), field('Wall height', wallSeg), h('div.switches', null, Object.values(swEls)));

  // ------------------------------------------------------------------ rooms panel
  const tabRooms = btn('ptab', { id: 'tc-ptab-rooms', role: 'tab', 'aria-selected': 'true', onclick: () => setTab('rooms') }, ic('rooms', 16), 'Rooms');
  const tabPieces = btn('ptab', { id: 'tc-tab-pieces', role: 'tab', 'aria-selected': 'false', onclick: () => setTab('pieces') }, ic('pieces', 16), 'Pieces');
  const collapseBtn = btn('ibtn.ibtn--s.collapse', { 'aria-label': 'Collapse rooms panel', 'data-tip': 'Collapse · K', onclick: () => setPanel(false) }, ic('chevron-right', 18));
  const sheetClose = btn('ibtn.ibtn--s.sheet-x', { 'aria-label': 'Close rooms', onclick: () => setSheet(false) }, ic('chevron-down', 20));
  const hookEl = h('p.hook');
  const statDefs = [['all', 'rooms', 'Rooms'], ['encounter', 'encounter', 'Fights'], ['trap', 'trap', 'Traps'], ['treasure', 'treasure', 'Treasure']];
  const statBtns = {};
  const stats = h('div.statstrip', { role: 'group', 'aria-label': 'Filter rooms' }, statDefs.map(([k, i, name]) => (statBtns[k] = btn(`stat-b.stat-b--${k}`, {
    'aria-pressed': k === 'all' ? 'true' : 'false', 'aria-label': k === 'all' ? 'Show all rooms' : `Only rooms with ${{ encounter: 'an encounter', trap: 'a trap', treasure: 'treasure' }[k]}`, 'data-tip': k === 'all' ? 'Show all rooms' : `Only rooms with ${{ encounter: 'an encounter', trap: 'a trap', treasure: 'treasure' }[k]}`, onclick: () => toggleFilter(k),
  }, ic(i, 16), h('span.stat-c', null, '0'), h('span.stat-l', null, name)))));
  const searchIn = h('input.input.search-in', { type: 'search', placeholder: 'Search rooms', 'aria-label': 'Search rooms by name or contents', oninput: () => { st.query = searchIn.value.trim().toLowerCase(); applyFilter(); } });
  const search = h('div.search', null, ic('search', 16), searchIn);
  const list = h('div.list', { role: 'list', 'aria-label': 'Rooms' });
  const emptyList = h('p.empty', { hidden: true }, 'No rooms match. ', btn('link', { onclick: () => clearFilters() }, 'Show all'));
  const roomsBody = h('div.pbody', { id: 'tc-sheet-key', role: 'tabpanel', 'aria-labelledby': 'tc-ptab-rooms', tabindex: '-1' }, hookEl, stats, search, emptyList, list);
  const piecesBody = h('div.pbody', { id: 'tc-sheet-pieces', role: 'tabpanel', 'aria-labelledby': 'tc-tab-pieces', hidden: true });
  const rail = h('div.rail', { 'aria-label': 'Rooms' }, btn('ibtn.ibtn--s', { 'aria-label': 'Open rooms panel', 'data-tip': 'Rooms · K', onclick: () => setPanel(true) }, ic('chevron-left', 18)), h('div.rail-n'));
  const panel = h('aside.panel', { 'aria-label': 'Rooms panel' },
    h('div.phead', null, h('div.ptabs', { role: 'tablist' }, tabRooms, tabPieces), collapseBtn, sheetClose), roomsBody, piecesBody, rail);
  const strip = h('div.strip', { role: 'list', 'aria-label': 'Rooms' });

  const scaleBar = h('div.scale', { 'aria-hidden': 'true', hidden: true }, h('div.scale-l', null, '1 in = 5 ft'), h('div.scale-bar'), h('div.scale-t'));
  const readout = h('div.readout', { 'aria-hidden': 'true', hidden: true });
  const tip = h('div.mtip', { hidden: true, 'aria-hidden': 'true' });
  const hint = h('p.hide-hint', { 'aria-live': 'polite' });
  const live = h('p.sr', { 'aria-live': 'polite' });
  const wait = h('div.wait', null, h('span.wait-t', null, 'Painting the tiles'), h('span.wait-s', null, 'Every stone is sculpted and painted here, so the first dungeon takes a few seconds.'), h('span.wait-bar', null, h('span')));
  const dock = h('div.dock', null, ...Object.values(pops), strip, toolbar);
  root.append(wait, titleBox, corner, legend, panel, scaleBar, readout, dock, tip, hint, live);

  // ------------------------------------------------------------------ open / close state
  function syncOpen() {
    const open = st.pop || ((phone() ? st.sheet : st.panel) ? (st.tab === 'rooms' ? 'key' : 'pieces') : null);
    if (open) root.dataset.open = open; else delete root.dataset.open;
    root.classList.toggle('has-panel', !phone() && st.panel);
    root.classList.toggle('panel-rail', !phone() && !st.panel);
    root.classList.toggle('has-sheet', phone() && st.sheet);
    roomsBtn.setAttribute('aria-expanded', String(phone() ? st.sheet : st.panel));
    roomsBtn.classList.toggle('is-open', phone() ? st.sheet : st.panel);
    syncInsets();
  }
  function togglePop(id) { if (st.pop === id) closePop(); else openPop(id); }
  function openPop(id) {
    if (st.pop) pops[st.pop].hidden = true;
    st.pop = id; setLegend(false);
    const p = pops[id]; p.hidden = false;
    p.classList.remove('is-in'); void p.offsetWidth; p.classList.add('is-in');
    for (const [k, b] of Object.entries(toolBtns)) { b.setAttribute('aria-expanded', String(k === id)); b.classList.toggle('is-open', k === id); }
    if (id === 'style') askTiles();
    placePop();
    syncOpen();
  }
  function closePop() {
    if (!st.pop) return;
    const wasIn = pops[st.pop].contains(document.activeElement), b = toolBtns[st.pop];
    pops[st.pop].hidden = true; st.pop = null;
    for (const t of Object.values(toolBtns)) { t.setAttribute('aria-expanded', 'false'); t.classList.remove('is-open'); }
    if (wasIn) b.focus();
    syncOpen();
  }
  function placePop() {
    if (!st.pop) return;
    const p = pops[st.pop];
    if (phone()) { p.style.left = ''; return; }
    const b = toolBtns[st.pop].getBoundingClientRect(), d = dock.getBoundingClientRect();
    const w = p.offsetWidth;
    const x = Math.max(16 - d.left, Math.min(innerWidth - 16 - w - d.left, b.left + b.width / 2 - w / 2 - d.left));
    p.style.left = `${x}px`;
  }
  addEventListener('resize', () => { placePop(); syncOpen(); });
  /** The toolbar's Rooms button: on desktop it always brings the room list forward (K and the
   * panel's chevron collapse it); on phones it opens and closes the room sheet. */
  function showRooms() {
    closePop();
    if (phone()) { setSheet(!st.sheet); return; }
    setPanel(true); setTab('rooms');
    if (st.selected) scrollToCard(st.selected);
  }
  function toggleRooms() { if (phone()) setSheet(!st.sheet); else setPanel(!st.panel); }
  function setPanel(on) {
    const was = st.panel;
    st.panel = on; if (on) setTab(st.tab); syncOpen();
    if (was !== on && st.ready && !phone()) reframe();
  }
  /** Fit the view into the space the panel leaves: back to the room if one is selected, else the preset's fit. */
  function reframe() {
    if (st.selected) { const s = flight.roomState(st.selected, sheetOffset()); if (s) { flight.to(s); return; } }
    if (st.free) return;
    // Read the preset's fit for the new free area, put the camera back, then fly there: the same
    // fit the presets use, on the UI's flight so it shares one easing with room flights.
    const from = app.stage.getViewState();
    app.stage.setView(app.view.preset, { animate: false });
    const goal = app.stage.getViewState();
    app.stage.setViewState(from);
    flight.to(goal);
  }
  function setSheet(on) {
    st.sheet = on; closePop();
    if (on && st.selected) requestAnimationFrame(() => scrollToCard(st.selected));
    syncOpen();
  }
  function setTab(t) {
    st.tab = t;
    tabRooms.setAttribute('aria-selected', String(t === 'rooms')); tabPieces.setAttribute('aria-selected', String(t === 'pieces'));
    roomsBody.hidden = t !== 'rooms'; piecesBody.hidden = t !== 'pieces';
    syncOpen();
  }

  // ------------------------------------------------------------------ actions
  function pickStyle(s) {
    if (s === (st.pending.style ?? app.settings.style)) return;
    st.pending.style = s; syncStyle(); app.generate({ style: s });
  }
  function pickSetting(k, v) { st.pending[k] = v; syncLayout(); app.generate({ [k]: v }); }
  function pickPreset(id) { st.free = false; flight.cancel(); app.setView({ preset: id }); syncView(); }
  const cycle = (list, cur) => list[(list.indexOf(cur) + 1) % list.length];
  function useSeed() {
    const r = readSeedInput(seedInput.value);
    if (r.error) { setSeedMsg(r.error); seedInput.focus(); return false; }
    setSeedMsg();
    if (r.settings) app.generate(r.settings); else app.generate({ seed: r.seed });
    return true;
  }
  function previous() {
    if (st.history.length < 2) return;
    st.history.pop(); st.back = true;
    if (!app.loadCode(st.history[st.history.length - 1])) st.back = false;
    prevBtn.disabled = st.history.length < 2;
  }
  function setHidden(on) {
    st.hidden = on;
    root.classList.toggle('is-hidden', on);
    document.documentElement.classList.toggle('tc-photo', on);
    if (on) { setLegend(false); closePop(); hint.textContent = 'Controls hidden. Press any key or tap to bring them back.'; clearTimeout(setHidden.t); setHidden.t = setTimeout(() => { hint.textContent = ''; }, 2600); }
    else { hint.textContent = ''; hideBtn.focus({ preventScroll: true }); }
  }

  // ------------------------------------------------------------------ cards
  let cards = [], scards = [];
  const entryOf = n => app.key?.entries.find(e => e.number === n);
  function renderRooms() {
    const key = app.key;
    list.textContent = ''; strip.textContent = ''; cards = []; scards = [];
    rail.querySelector('.rail-n').textContent = '';
    if (!key) return;
    hookEl.textContent = key.hook;
    hookEl.title = key.hook;
    for (const e of key.entries) {
      const c = roomCard(e); cards.push(c); list.append(c);
      const s = stripCard(e); scards.push(s); strip.append(s);
      rail.querySelector('.rail-n').append(btn('rail-b', { 'aria-label': `Area ${e.number}, ${e.name}`, 'data-tip': e.name, dataset: { select: String(e.number) } }, String(e.number)));
    }
    if (key.wandering?.length) list.append(wanderCard(key.wandering));
    const count = k => key.entries.filter(e => e[k]).length;
    statBtns.all.querySelector('.stat-c').textContent = String(key.entries.length);
    for (const k of ['encounter', 'trap', 'treasure']) { statBtns[k].querySelector('.stat-c').textContent = String(count(k)); statBtns[k].disabled = !count(k); }
    applyFilter();
  }
  function toggleFilter(k) {
    if (k === 'all') st.filters.clear(); else if (st.filters.has(k)) st.filters.delete(k); else st.filters.add(k);
    for (const [kk, b] of Object.entries(statBtns)) b.setAttribute('aria-pressed', String(kk === 'all' ? !st.filters.size : st.filters.has(kk)));
    applyFilter();
  }
  function clearFilters() { st.filters.clear(); st.query = ''; searchIn.value = ''; toggleFilter('all'); }
  const haystack = e => [e.name, ROLE_NAMES[e.role], e.encounter && encounterText(e.encounter), e.trap && trapText(e.trap), e.treasure && treasureText(e.treasure),
    e.treasure && e.treasure.items.join(' '), e.secret && secretText(e.secret), e.feature && featureText(e.feature), String(e.number)].filter(Boolean).join(' ').toLowerCase();
  function applyFilter() {
    let shown = 0;
    for (const c of cards) {
      const e = c._entry;
      const ok = [...st.filters].every(k => e[k]) && (!st.query || haystack(e).includes(st.query));
      c.hidden = !ok; if (ok) shown++;
    }
    const w = list.querySelector('.card--wander'); if (w) w.hidden = !!(st.filters.size || st.query);
    emptyList.hidden = shown > 0 || !cards.length;
  }

  function markers() { return labelLayer ? [...labelLayer.querySelectorAll('.tc-label')] : []; }
  function decorateMarkers() {
    for (const m of markers()) {
      const e = entryOf(+m.dataset.number); if (!e) continue;
      m.innerHTML = `<span class="mk-i">${icon(e.role || 'empty', { size: 14 })}</span><span class="mk-n">${e.number}</span>`;
      m.setAttribute('aria-label', `Area ${e.number}, ${e.name}`);
      m.dataset.role = e.role;
    }
  }
  function sheetOffset() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (phone()) {
      const top = titleBox.getBoundingClientRect().bottom, bot = (st.sheet ? panel : dock).getBoundingClientRect().top;
      return { x: 0, y: (top + bot) / 2 - H / 2 };
    }
    const css = getComputedStyle(document.documentElement);
    const covered = (st.panel ? parseFloat(css.getPropertyValue('--panel-w')) : parseFloat(css.getPropertyValue('--rail-w'))) + 28;
    return { x: -covered / 2, y: -12 };
  }
  function select(n, { fly = true, expand = true, scroll = true, instant = false } = {}) {
    if (!entryOf(n)) n = 0;
    if (!n) flight.cancel();   // nothing selected: no room left to fly to
    st.selected = n;
    st.expanded = expand ? n : (st.expanded === n ? n : 0);
    for (const c of cards) {
      const on = +c.dataset.n === n, open = on && st.expanded === n;
      c.classList.toggle('is-selected', on); c.classList.toggle('is-expanded', open);
      const body = c.querySelector('.card-body');
      if (open) fillBody(c);
      body.hidden = !open;
      c.querySelector('.card-hit').setAttribute('aria-expanded', String(open));
    }
    for (const s of scards) s.classList.toggle('is-selected', +s.dataset.n === n);
    for (const b of rail.querySelectorAll('.rail-b')) b.classList.toggle('is-selected', +b.dataset.select === n);
    for (const m of markers()) { const on = +m.dataset.number === n; m.classList.toggle('is-selected', on); m.setAttribute('aria-pressed', String(on)); }
    if (scroll && n) { scrollToCard(n); scrollStrip(n); }
    if (fly && n) { const s = flight.roomState(n, sheetOffset()); if (s) flight.to(s, { instant }); }
  }
  function scrollToCard(n) {
    const c = list.querySelector(`#tc-entry-${n}`); if (!c || roomsBody.hidden) return;
    const top = roomsBody.scrollTop + c.getBoundingClientRect().top - roomsBody.getBoundingClientRect().top - 8;
    roomsBody.scrollTop = Math.max(0, top);
  }
  let stripScrolling = false;
  function scrollStrip(n) {
    const s = strip.querySelector(`.scard[data-n="${n}"]`); if (!s || !phone()) return;
    stripScrolling = true;
    strip.scrollLeft = s.offsetLeft - (strip.clientWidth - s.offsetWidth) / 2;
    setTimeout(() => { stripScrolling = false; }, 200);
  }
  function stepRoom(d) {
    const vis = cards.filter(c => !c.hidden).map(c => +c.dataset.n);
    if (!vis.length) return;
    const i = vis.indexOf(st.selected);
    select(vis[i < 0 ? 0 : Math.max(0, Math.min(vis.length - 1, i + d))], { expand: st.expanded === st.selected && !!st.selected });
  }

  list.addEventListener('click', async e => {
    const go = e.target.closest('[data-goto]');
    if (go) { select(+go.dataset.goto); return; }
    const act = e.target.closest('[data-act]');
    if (act) {
      const n = +act.closest('.card').dataset.n;
      if (act.dataset.act === 'more') {
        const ra = act.closest('.ra'), open = !ra.classList.contains('is-open');
        ra.classList.toggle('is-open', open); act.setAttribute('aria-expanded', String(open)); act.textContent = open ? 'Less' : 'More';
        return;
      }
      if (act.dataset.act === 'focus') select(n, { scroll: false });
      else { const ok = await copyText(roomPlain(entryOf(n)), act.closest('.card').querySelector('.card-body')); const l = act.querySelector('.copy-l'); l.textContent = ok ? 'Copied' : 'Selected'; setTimeout(() => { l.textContent = 'Copy'; }, 1600); }
      return;
    }
    const hit = e.target.closest('[data-select]');
    if (hit) { const n = +hit.dataset.select; if (st.expanded === n) { st.expanded = 0; select(n, { fly: false, expand: false, scroll: false }); } else select(n); }
  });
  list.addEventListener('pointerover', e => { const c = e.target.closest('.card[data-n]'); hoverMarker(c ? +c.dataset.n : 0); });
  list.addEventListener('pointerleave', () => hoverMarker(0));
  rail.addEventListener('click', e => { const b = e.target.closest('[data-select]'); if (b) select(+b.dataset.select); });
  strip.addEventListener('click', e => {
    const s = e.target.closest('.scard'); if (!s) return;
    const n = +s.dataset.n;
    if (st.selected === n) { setTab('rooms'); setSheet(true); select(n, { fly: false }); } else select(n);
  });
  let stripT = 0;
  strip.addEventListener('scroll', () => {
    if (stripScrolling) return;
    clearTimeout(stripT);
    stripT = setTimeout(() => {   // the card nearest the middle once the swipe settles becomes the room
      const mid = strip.scrollLeft + strip.clientWidth / 2;
      let best = null, bd = 1e9;
      for (const s of scards) { const d = Math.abs(s.offsetLeft + s.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = s; } }
      if (best && +best.dataset.n !== st.selected) select(+best.dataset.n, { scroll: false, expand: false });
    }, 140);
  });
  function hoverMarker(n) { for (const m of markers()) m.classList.toggle('is-hover', +m.dataset.number === n); }

  if (labelLayer) {
    labelLayer.addEventListener('click', e => {
      const m = e.target.closest('.tc-label'); if (!m) return;
      const n = +m.dataset.number;
      tip.hidden = true;
      if (phone()) { select(n, { fly: false }); return; }
      if (!st.panel) setPanel(true);
      setTab('rooms');
      select(n, { fly: false });
    });
    labelLayer.addEventListener('pointerover', e => {
      const m = e.target.closest('.tc-label');
      for (const c of cards) c.classList.toggle('is-hover', !!m && c.dataset.n === m.dataset.number);
      if (!m || phone()) { tip.hidden = true; return; }
      showTip(m);
    });
    labelLayer.addEventListener('pointerout', e => { if (e.target.closest('.tc-label') && !e.relatedTarget?.closest?.('.tc-label')) tip.hidden = true; });
  }
  function showTip(m) {
    const e = entryOf(+m.dataset.number); if (!e) return;
    const kinds = [e.encounter && ['encounter', encounterText(e.encounter)], e.trap && ['trap', trapText(e.trap)], e.treasure && ['treasure', treasureText(e.treasure)], e.secret && ['secret', secretText(e.secret)], e.feature && ['feature', featureText(e.feature)]].filter(Boolean);
    tip.innerHTML = '';
    tip.append(h('div.mtip-h', null, h('span.mtip-n', null, String(e.number)), h('span.mtip-name', null, e.name)),
      h('div.mtip-s', null, `${ROLE_NAMES[e.role] || 'Room'} · ${e.size}`),
      kinds.length ? h('div.mtip-k', null, kinds.map(([k, t]) => h(`span.mtip-c.chip--${k}`, { title: t }, h('span', { html: icon(k, { size: 14 }) }), t))) : null);
    tip.hidden = false;
    const r = m.getBoundingClientRect(), w = tip.offsetWidth, hh = tip.offsetHeight;
    tip.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
    tip.style.top = `${r.top - hh - 8 < 8 ? r.bottom + 8 : r.top - hh - 8}px`;
  }

  // ------------------------------------------------------------------ pieces
  const GROUP_ICON = { Tiles: 'layout', Doors: 'door', Elevation: 'stairs-up', Props: 'storage', Lights: 'torch', Miniatures: 'guard' };
  function renderPieces() {
    const bl = app.buildList; piecesBody.textContent = '';
    if (!bl) return;
    piecesBody.append(h('p.hook', null, 'Everything you would need to build this dungeon from real modular terrain.'));
    for (const g of bl.groups) {
      const sub = g.items.reduce((a, b) => a + b.count, 0);
      piecesBody.append(h('section.pgroup', null,
        h('div.pgroup-h', null, ic(GROUP_ICON[g.name] || 'pieces', 16), h('span.label', null, g.name), h('span.num', null, String(sub))),
        h('ul.prows', null, g.items.map(it => h('li', null, h('span', null, it.name), h('span.num', null, String(it.count)))))));
    }
    piecesBody.append(h('div.ptotal', null, h('span', null, 'Total pieces'), h('span.num', null, String(bl.total))));
  }

  // ------------------------------------------------------------------ insets, marker fade
  function syncInsets() {
    if (!rig?.setInsets) return;
    const H = canvas.clientHeight || innerHeight, W = canvas.clientWidth || innerWidth;
    const t = titleBox.getBoundingClientRect(), d = (phone() ? dock : toolbar).getBoundingClientRect();
    // From the state, not the panel's rect: during its width transition the rect is half way.
    const css = getComputedStyle(document.documentElement), px = v => parseFloat(css.getPropertyValue(v)) || 0;
    const right = phone() ? 0 : (st.panel ? px('--panel-w') : px('--rail-w')) + 16 + 12;
    rig.setInsets({ top: t.bottom + 8, bottom: d.height ? Math.max(0, H - d.top + 8) : 0, right });
  }
  let covers = [], coversAt = -1e9;
  function markerFade(x, y) {
    if (st.hidden) return 1;
    const now = performance.now();
    if (now - coversAt > 300) {
      coversAt = now;
      covers = [nameEl, titleBox.querySelector('.tchips'), corner, panel, toolbar, strip].map(el => el.getBoundingClientRect()).filter(r => r.width);
    }
    for (const r of covers) if (x > r.left - 6 && x < r.right + 6 && y > r.top - 6 && y < r.bottom + 6) return 0.25;
    return 1;
  }
  if (app.setLabelFade) app.setLabelFade(markerFade);

  // ------------------------------------------------------------------ sync from app state
  function syncStyle() {
    const s = st.pending.style ?? app.settings.style;
    for (const [k, t] of Object.entries(tiles)) { const on = k === s; t.setAttribute('aria-checked', String(on)); t.tabIndex = on ? 0 : -1; }
    document.documentElement.style.setProperty('--acc', ACCENT[app.settings.style] || ACCENT.dungeon);
  }
  function syncLayout() { const s = { ...app.settings, ...st.pending }; for (const S of SETTINGS) setSeg(segs[S.key], s[S.key]); }
  function syncView() {
    const v = app.view;
    for (const b of moodTiles.querySelectorAll('.mood')) { const on = b.dataset.value === v.mood; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
    setSeg(setSegEl, v.setting || 'carved'); setSeg(camSeg, st.free ? '' : v.preset);
    setSeg(wallSeg, v.cutaway === true ? 1 : v.cutaway === false ? 0 : v.cutaway);
    for (const [k, el] of Object.entries(swEls)) el.setAttribute('aria-checked', String(!!v[k]));
  }
  function syncTitle() {
    const k = app.key, s = app.settings;
    nameEl.textContent = k?.title || 'Untitled dungeon';
    styleChip.querySelector('.tchip-t').textContent = STYLE_NAMES[s.style];
    sizeChip.textContent = SIZE_NAMES[s.size];
    codeText.textContent = app.code;
    codeBtn.setAttribute('aria-label', `Copy code ${app.code}`);
    document.title = k?.title ? `${k.title} · Tilecrawl` : 'Tilecrawl';
  }

  // detail and frame readout
  function syncDetail() {
    const q = app.stage.requestedQuality || 'auto';
    setSeg(detailSeg, q);
    const r = q === 'auto' && app.stage.quality ? `Auto is using ${app.stage.quality}.` : '';
    if (detailAuto.textContent !== r) detailAuto.textContent = r;
  }
  function setDetail(level) { app.stage.setQuality(level); store.set('tc.detail', level); syncDetail(); }
  const fmtTris = n => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : `${Math.round(n / 1e3)}k`);
  function updateReadout() { const p = app.stage.getPerf(); readout.textContent = `${p.fps.toFixed(1)} fps · ${p.frameMs.toFixed(1)} ms · ${p.drawCalls} calls · ${fmtTris(p.triangles)} tris · ${p.quality}`; }
  let readoutOff = null, readoutAt = 0;
  function setReadout(on) {
    st.readout = on; readout.hidden = !on; rateSw.setAttribute('aria-checked', String(on)); store.set('tc.readout', on ? '1' : '0');
    if (readoutOff) { readoutOff(); readoutOff = null; }
    if (on) { readoutAt = performance.now(); updateReadout(); readoutOff = app.stage.onFrame(() => { const t = performance.now(); if (t - readoutAt >= 250) { readoutAt = t; updateReadout(); } return true; }); }
  }
  { const saved = store.get('tc.detail'); if (saved && DETAIL.some(d => d.id === saved) && saved !== (app.stage.requestedQuality || 'auto')) app.stage.setQuality(saved); syncDetail(); if (store.get('tc.readout') === '1') setReadout(true); }

  // compass, scale bar
  let lastAz = null, lastScale = '';
  const scaleSeg = scaleBar.querySelector('.scale-bar'), scaleTicks = scaleBar.querySelector('.scale-t');
  app.stage.onFrame(() => {
    syncDetail();
    const v = app.stage.getViewState();
    if (lastAz === null || Math.abs(v.az - lastAz) > 0.05) {
      lastAz = v.az;
      const a = v.az * Math.PI / 180;
      roseCard.setAttribute('transform', `rotate(${v.az.toFixed(2)} 20 20)`);
      roseN.setAttribute('x', (20 + 15 * Math.sin(a)).toFixed(2)); roseN.setAttribute('y', (20 - 15 * Math.cos(a)).toFixed(2));
      compassBtn.dataset.az = v.az.toFixed(2);
      compassBtn.classList.toggle('is-north', Math.abs(((v.az % 360) + 540) % 360 - 180) < 0.6);
    }
    const map = v.el > 72 && st.ready;
    scaleBar.hidden = !map;
    if (map) {
      const ppi = pixelsPerInch(app.stage);
      const seg2 = [1, 2, 5, 10, 20].find(n => n * ppi >= 20) || 20;
      const sig = `${ppi.toFixed(1)}|${seg2}`;
      if (sig !== lastScale) {
        lastScale = sig; const total = seg2 * 4;
        scaleSeg.style.width = scaleTicks.style.width = `${(total * ppi).toFixed(1)}px`;
        scaleSeg.innerHTML = '<span></span><span></span><span></span><span></span>';
        scaleTicks.innerHTML = `<span>0</span><span>${total * 5 / 2}</span><span>${total * 5} ft</span>`;
      }
    }
    return false;
  });
  app.stage.controls.addEventListener('start', () => { if (!st.free) { st.free = true; syncView(); } });

  // ------------------------------------------------------------------ app events
  app.on('busy', b => { root.classList.toggle('is-busy', b); toolbar.setAttribute('aria-busy', String(b)); });
  let lastPreset = app.view.preset;
  app.on('view', v => { if (v.preset !== lastPreset) { flight.cancel(); lastPreset = v.preset; } syncView(); });
  app.on('error', () => { st.pending = {}; syncLayout(); syncStyle(); showNotice('That dungeon could not be built. Roll again or change a setting.'); });
  function onGenerated() {
    flight.cancel();
    st.ready = true; st.pending = {}; st.free = false; st.selected = 0; st.expanded = 0;
    root.classList.remove('is-empty'); document.documentElement.classList.remove('tc-empty');
    rollBtn.disabled = false;
    if (!st.back) { if (st.history[st.history.length - 1] !== app.code) st.history.push(app.code); if (st.history.length > HISTORY) st.history.splice(0, st.history.length - HISTORY); }
    st.back = false; prevBtn.disabled = st.history.length < 2;
    syncTitle(); syncStyle(); syncLayout(); syncView();
    if (document.activeElement !== seedInput) seedInput.value = app.settings.seed;
    renderRooms(); renderPieces(); decorateMarkers();
    roomsBody.scrollTop = 0; strip.scrollLeft = 0;
    live.textContent = `${app.key?.title || 'Dungeon'} is on the table.`;
    showNotice(''); lastScale = '';
    if (tilesAsked) { /* keep */ } else setTimeout(askTiles, 400);
    syncOpen();
  }
  app.on('generated', onGenerated);

  // ------------------------------------------------------------------ keys and taps
  const typing = t => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  addEventListener('keydown', e => {
    if (st.hidden) { if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) { e.preventDefault(); setHidden(false); } return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (typing(e.target)) { if (e.key === 'Escape') e.target.blur(); return; }
    const k = e.key, v = app.view;
    const inSeg = e.target.closest?.('.seg, .tiles, .moods');
    let done = true;
    if (k === 'Escape') {
      if (st.legend) setLegend(false);
      else if (st.pop) closePop();
      else if (st.expanded) { const n = st.expanded; st.expanded = 0; select(n, { fly: false, expand: false, scroll: false }); }
      else if (phone() && st.sheet) setSheet(false);
      else done = false;
    } else if ((k === 'ArrowDown' || k === 'ArrowUp' || (phone() && (k === 'ArrowLeft' || k === 'ArrowRight'))) && !inSeg) stepRoom(k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1);
    else if (k === 'Enter' && st.selected && !e.target.closest?.('button, input, a')) select(st.selected, { fly: false, expand: st.expanded !== st.selected });
    else if (k === 'r' || k === 'R') app.randomise();
    else if (/^[1-6]$/.test(k)) pickStyle(STYLES[+k - 1]);
    else if (k === 'm' || k === 'M') app.setView({ mood: cycle(MOODS3.map(m => m.id), v.mood) });
    else if (k === 'v' || k === 'V') pickPreset(cycle(PRESETS.map(p => p.id), st.free ? '' : v.preset));
    else if (k === 'w' || k === 'W') app.setView({ cutaway: cycle(WALLS.map(w => w.v), +v.cutaway) });
    else if (k === 'n' || k === 'N') app.setView({ labels: !v.labels });
    else if (k === 't' || k === 'T') app.setView({ turntable: !v.turntable });
    else if (k === 'f' || k === 'F') setReadout(!st.readout);
    else if (k === 'k' || k === 'K') toggleRooms();
    else if (k === 'p' || k === 'P') { if (phone()) { setTab('pieces'); setSheet(st.tab !== 'pieces' || !st.sheet ? true : !st.sheet); } else if (st.panel && st.tab === 'pieces') setTab('rooms'); else { setPanel(true); setTab('pieces'); } }
    else if (k === 'h' || k === 'H') setHidden(true);
    else if (k === '?') setLegend(!st.legend);
    else done = false;
    if (done) e.preventDefault();
  });
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; tip.hidden = true; });
  canvas.addEventListener('pointerup', e => {
    if (!down) return;
    const tap = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 450;
    down = null; if (!tap) return;
    if (st.hidden) setHidden(false); else if (st.legend) setLegend(false); else if (st.pop) closePop(); else if (phone() && st.sheet) setSheet(false);
  });
  document.addEventListener('pointerdown', e => {
    if (st.hidden && e.target !== canvas) { e.preventDefault(); setHidden(false); return; }
    if (st.pop && !e.target.closest('.tpop, .tool, .dock') && e.target !== canvas) closePop();
  }, true);

  // ------------------------------------------------------------------ first visit coach marks
  const coach = h('div.coach', { hidden: true, role: 'dialog', 'aria-label': 'Getting started' });
  root.append(coach);
  const COACH = [
    ['Move around', matchMedia('(pointer: coarse)').matches ? 'Drag to move the view. Two fingers turn and zoom.' : 'Drag to move. Right-drag to turn. Scroll to zoom.', () => ({ x: (phone() ? innerWidth : innerWidth - 400) / 2 - 140, y: innerHeight * 0.3 })],
    ['Roll a dungeon', 'Roll makes a new dungeon. Style, Layout, Light and View change this one.', hh => { const r = toolbar.getBoundingClientRect(); return { x: r.left, y: r.top - hh - 12 }; }],
    ['Open a room', 'Each room has a card: what is in it at a glance. Click a card or a number on the map.', hh => { const r = (phone() ? strip : panel).getBoundingClientRect(); return phone() ? { x: 16, y: r.top - hh - 12 } : { x: r.left - 292, y: r.top + 140 }; }],
  ];
  let coachI = 0;
  function showCoach() {
    if (coachI >= COACH.length) { coach.hidden = true; store.set('tc.coach', 'done'); return; }
    const [t, s, at] = COACH[coachI];
    coach.innerHTML = '';
    coach.append(h('div.coach-h', null, h('span.coach-i', null, `${coachI + 1} of ${COACH.length}`), h('strong', null, t)), h('p', null, s),
      h('div.coach-f', null, btn('link', { onclick: () => { coachI = COACH.length; showCoach(); } }, 'Skip'), btn('btn.btn--s.btn--acc', { onclick: () => { coachI++; showCoach(); } }, coachI === COACH.length - 1 ? 'Done' : 'Next')));
    coach.hidden = false;
    const p = at(coach.offsetHeight);
    coach.style.left = `${Math.max(12, Math.min(innerWidth - coach.offsetWidth - 12, p.x))}px`;
    coach.style.top = `${Math.max(12, Math.min(innerHeight - coach.offsetHeight - 12, p.y))}px`;
  }
  const coachWanted = opts.coach !== false && store.get('tc.coach') !== 'done';
  if (coachWanted) app.on('generated', function once() { if (coach.dataset.shown) return; coach.dataset.shown = '1'; setTimeout(showCoach, 600); });

  // ------------------------------------------------------------------ start
  rollBtn.disabled = true;
  styleChip.querySelector('.tchip-t').textContent = 'Painting the tiles';
  syncView(); syncLayout(); syncStyle(); syncOpen();
  if (app.dungeon) onGenerated();

  return {
    openSheet(id) { if (id === 'key' || id === 'rooms') { phone() ? setSheet(true) : setPanel(true); setTab('rooms'); } else if (id === 'pieces') { phone() ? setSheet(true) : setPanel(true); setTab('pieces'); } else if (pops[id]) openPop(id); },
    closeSheet() { closePop(); if (phone()) setSheet(false); },
    openPop, closePop, setPanel, setSheet, setTab, setHidden, setLegend, showNotice, useSeed,
    selectEntry(n, o = {}) { select(n, o); },
    setSeedText(t) { seedInput.value = t; },
    toggleFilter, setQuery(q) { searchIn.value = q; st.query = q.toLowerCase(); applyFilter(); },
    showMarkerTip(n) { const m = markers().find(x => +x.dataset.number === n); if (m) { m.classList.add('is-hover'); showTip(m); } },
    get state() { return { pop: st.pop, panel: st.panel, sheet: st.sheet, tab: st.tab, selected: st.selected, expanded: st.expanded, hidden: st.hidden, legend: st.legend, history: [...st.history] }; },
    previewBusy(on) { root.classList.toggle('is-busy', on); },
  };
}
