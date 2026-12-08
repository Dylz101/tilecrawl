#!/usr/bin/env node
// Interface checks (SPEC 8) in a real browser with software GL. Needs the static server on :8123
// and `node tools/build.mjs` for the second page.  Usage: node test/ui.test.cjs [--only dev|local]
const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8123/';
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'];
const CODE = 'tc1-dungeon-111211-amber-crypt-4821';
const PAGES = [
  { id: 'dev', url: `dev/ui.html?code=${CODE}&quality=low` },
  { id: 'local', url: `dist/local.html#${CODE}` },
];
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
let pass = 0, fail = 0;
async function check(name, fn) {
  const t0 = Date.now();
  try { await fn(); pass++; console.log(`  ok    ${name} (${Date.now() - t0} ms)`); }
  catch (e) { fail++; console.log(`  FAIL  ${name}: ${String(e.message).split('\n')[0]}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const fastFrames = p => p.evaluate(() => { app.stage.renderer.render = () => {}; });
const idle = (p, t = 240000) => p.waitForFunction(() => window.app && app.dungeon && !app.busy, null, { timeout: t }).then(() => p.waitForTimeout(150));
async function regen(p, action) {
  const before = await p.evaluate(() => app.code);
  await action();
  await p.waitForFunction(b => app.code !== b && !app.busy, before, { timeout: 240000 });
  await p.waitForTimeout(100);
  return p.evaluate(() => app.code);
}
const visible = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return !e.closest('[hidden]') && r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none'; }, sel);
const open = p => p.evaluate(() => document.getElementById('ui').dataset.open || null);
const uiState = p => p.evaluate(() => window.ui.state);

async function tabAudit(p) {
  await p.evaluate(() => document.activeElement?.blur());
  const seen = new Set();
  for (let i = 0; i < 160; i++) {
    await p.keyboard.press('Tab');
    const id = await p.evaluate(() => { const a = document.activeElement; if (!a || a === document.body) return null; if (!a.dataset.tcAudit) a.dataset.tcAudit = String(Math.random()).slice(2); return a.dataset.tcAudit; });
    if (id && seen.has(id)) break;
    if (id) seen.add(id);
  }
  return p.evaluate(ids => {
    const seen = new Set(ids);
    const vis = e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && !e.closest('[hidden]') && cs.visibility !== 'hidden' && !e.disabled; };
    const name = e => (e.getAttribute('aria-label') || (e.id && document.querySelector(`label[for="${e.id}"]`)?.textContent) || e.textContent || '').trim();
    const all = [...document.querySelectorAll('#ui button, #ui input, #labels button')].filter(vis);
    const missed = [], unnamed = [], groups = new Map();
    for (const e of all) {
      if (!name(e)) unnamed.push(e.outerHTML.slice(0, 90));
      const g = e.closest('[role="radiogroup"]');
      if (g && e.getAttribute('role') === 'radio') { groups.set(g, (groups.get(g) || false) || seen.has(e.dataset.tcAudit)); continue; }
      if (e.closest('.list') && !e.classList.contains('card-hit')) continue;   // inside the list only the cards are stops; exits follow the open card
      if (e.closest('#labels')) continue;   // markers are reachable, but the list is the keyboard route
      if (!seen.has(e.dataset.tcAudit)) missed.push(e.outerHTML.slice(0, 90));
    }
    for (const [g, ok] of groups) if (!ok) missed.push('radiogroup ' + g.getAttribute('aria-label'));
    return { missed, unnamed, count: seen.size };
  }, [...seen]);
}

async function run(browser, P) {
  console.log(`\n${P.id}: ${P.url}`);
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);   // the machine is shared with other software-GL renders
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE + P.url, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 400000 });
  await fastFrames(page); await idle(page);

  await check('first load: dungeon, rooms panel open, one card per keyed room, no popover', async () => {
    assert(await open(page) === 'key', `open is ${await open(page)}`);
    const r = await page.evaluate(() => ({ cards: document.querySelectorAll('.list .card[data-n]').length, entries: app.key.entries.length, title: document.getElementById('tc-title').textContent, markers: document.querySelectorAll('.tc-label').length, wander: !!document.querySelector('.card--wander') }));
    assert(r.cards === r.entries && r.cards > 0 && r.wander, JSON.stringify(r));
    assert(r.title && r.title !== 'Tilecrawl' && r.markers === r.entries, JSON.stringify(r));
    if (P.id === 'local') assert(await page.evaluate(() => location.hash === '#' + app.code), 'hash not synced');
  });

  await check('card face: badge, role icon, name, size, danger pips, content chips and exit chips', async () => {
    const r = await page.evaluate(() => [...document.querySelectorAll('.list .card[data-n]')].map(c => {
      const e = app.key.entries.find(x => x.number === +c.dataset.n);
      return { badge: c.querySelector('.badge-n')?.textContent === String(e.number), role: !!c.querySelector('.badge-i svg'), name: c.querySelector('.card-name').textContent === e.name,
        pips: e.encounter ? c.querySelectorAll('.danger .pip').length === 4 && c.querySelectorAll('.danger .pip.on').length === e.encounter.tier : !c.querySelector('.danger'),
        chips: (n => n ? c.querySelectorAll('.chips .cc').length === n : !!c.querySelector('.cc--quiet'))(['encounter', 'trap', 'treasure', 'secret', 'feature'].filter(k => e[k]).length),
        roleName: !!c.querySelector('.badge-i[aria-label]') && c.querySelector('.badge-i svg').getAttribute('width') === '20',
        exitTips: [...c.querySelectorAll('.exit')].every(x => /^(North|East|South|West|Elsewhere): /.test(x.getAttribute('aria-label'))),
        exits: c.querySelectorAll('.exit').length > 0 || !(e.exits || []).some(x => x.to || x.type === 'out'), h: c.getBoundingClientRect().height, longest: Math.max(0, ...[...c.querySelectorAll('.chip-t')].map(t => t.textContent.split(' ').length)) };
    }));
    const bad = r.filter(x => !(x.badge && x.role && x.name && x.pips && x.chips && x.exits && x.roleName && x.exitTips));
    assert(!bad.length, JSON.stringify(bad[0]));
    assert(r.every(x => x.longest <= 4), 'a chip is longer than four words');
    assert(r.every(x => x.h <= 160), `a card face is ${Math.max(...r.map(x => x.h))} px tall`);
    const tags = await page.evaluate(() => ({ entrance: !!document.querySelector('#tc-entry-1 .tag--entrance'), boss: !!document.querySelector('.card.is-boss .tag--boss') }));
    assert(tags.entrance && tags.boss, JSON.stringify(tags));
  });

  await check('selecting a card expands it with structured blocks, flies the camera and lights the marker', async () => {
    const n = await page.evaluate(() => (app.key.entries.find(e => e.encounter && e.treasure) || app.key.entries.find(e => e.encounter)).number);
    const v0 = await page.evaluate(() => app.stage.getViewState());
    await page.click(`#tc-entry-${n} .card-hit`);
    await page.waitForFunction(v0 => { const v = app.stage.getViewState(); return Math.hypot(v.tx - v0.tx, v.tz - v0.tz) + Math.abs(v.dist - v0.dist) > 2; }, v0, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(800);
    const r = await page.evaluate(n => { const c = document.getElementById(`tc-entry-${n}`); return { exp: c.classList.contains('is-expanded'), body: !c.querySelector('.card-body').hidden, enc: !!c.querySelector('.blk--encounter .stat'), ra: !!c.querySelector('.ra'), foot: c.querySelectorAll('.card-foot button').length, marker: document.querySelector(`.tc-label[data-number="${n}"]`).classList.contains('is-selected'), aria: c.querySelector('.card-hit').getAttribute('aria-expanded') }; }, n);
    assert(r.exp && r.body && r.enc && r.ra && r.foot === 2 && r.marker && r.aria === 'true', JSON.stringify(r));
    const v1 = await page.evaluate(() => app.stage.getViewState());
    assert(Math.hypot(v1.tx - v0.tx, v1.tz - v0.tz) + Math.abs(v1.dist - v0.dist) > 2, 'camera did not move');
    const paras = await page.evaluate(n => [...document.querySelectorAll(`#tc-entry-${n} .blk-t`)].map(p => Math.round(p.getBoundingClientRect().height)), n);
    assert(paras.every(hh => hh <= 40), `a note line runs to ${Math.max(...paras)} px`);
    const order = await page.evaluate(n => [...document.querySelector(`#tc-entry-${n} .card-body`).children].map(c => c.className.split(' ')[0]), n);
    assert(order.indexOf('ra') > order.lastIndexOf('blk'), `read-aloud is above the content blocks: ${order}`);
    const raH = await page.evaluate(n => document.querySelector(`#tc-entry-${n} .ra-t`).getBoundingClientRect().height, n);
    assert(raH <= 42, `read-aloud shows ${raH} px before More`);
    if (await page.$(`#tc-entry-${n} .ra-more`)) {
      await page.click(`#tc-entry-${n} .ra-more`);
      const raH2 = await page.evaluate(n => document.querySelector(`#tc-entry-${n} .ra-t`).getBoundingClientRect().height, n);
      assert(raH2 > raH && await page.getAttribute(`#tc-entry-${n} .ra-more`, 'aria-expanded') === 'true', 'More did not open the read-aloud');
      await page.click(`#tc-entry-${n} .ra-more`);
    }
    const opened = await page.evaluate(() => document.querySelectorAll('.card.is-expanded').length);
    assert(opened === 1, `${opened} cards open`);
  });

  await check('exit chips navigate to the room they name', async () => {
    const r = await page.evaluate(() => { const b = document.querySelector('.card.is-expanded .exit[data-goto]'); return b ? +b.dataset.goto : 0; });
    assert(r, 'no exit chip with a destination');
    await page.click(`.card.is-expanded .exit[data-goto="${r}"]`, { timeout: 120000 });
    await page.waitForTimeout(300);
    assert((await uiState(page)).selected === r, `selected ${(await uiState(page)).selected}, wanted ${r}`);
  });

  await check('collapsing and opening the panel re-frames the view into the free area', async () => {
    await page.keyboard.press('Escape');
    await page.evaluate(() => { window.ui.selectEntry(0, { fly: false }); app.setView({ preset: 'iso', animate: false }); app.stage.setView('iso', { animate: false }); });
    await page.waitForTimeout(1200);
    const centreX = () => page.evaluate(() => { const b = app.build.bounds, cam = app.stage.camera; cam.updateMatrixWorld(); const v = new cam.position.constructor((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2).project(cam); return (v.x + 1) / 2 * innerWidth; });
    const x0 = await centreX();
    const settle = async (ok) => { for (let i = 0; i < 40; i++) { const x = await centreX(); if (ok(x)) return x; await page.waitForTimeout(250); } return centreX(); };
    try {
      await page.click('.collapse');
      const x1 = await settle(x => x - x0 > 60);
      assert(x1 - x0 > 60, `dungeon centre moved ${Math.round(x1 - x0)} px when the panel collapsed`);
    } finally {
      if (!(await uiState(page)).panel) await page.click('.rail .ibtn');
    }
    const x2 = await settle(x => Math.abs(x - x0) < 20);
    assert(Math.abs(x2 - x0) < 20, `did not return when the panel opened (${Math.round(x2 - x0)} px)`);
  });

  await check('keyboard: arrows move between cards, Enter expands, Esc collapses', async () => {
    await page.evaluate(() => { window.ui.selectEntry(2, { fly: false }); document.activeElement?.blur(); });
    const s0 = (await uiState(page)).selected;
    await page.keyboard.press('ArrowDown');
    const s1 = (await uiState(page)).selected;
    assert(s1 !== s0, 'ArrowDown did not move');
    await page.keyboard.press('Escape');
    assert((await uiState(page)).expanded === 0, 'Esc did not collapse');
    await page.keyboard.press('Enter');
    assert((await uiState(page)).expanded === s1, 'Enter did not expand');
    await page.keyboard.press('ArrowUp');
    assert((await uiState(page)).selected === s0, 'ArrowUp did not go back');
    await page.keyboard.press('Escape');
  });

  await check('stat strip filters and search narrow the list', async () => {
    await page.click('.stat-b--encounter');
    let r = await page.evaluate(() => [...document.querySelectorAll('.list .card[data-n]')].filter(c => !c.hidden).map(c => !!app.key.entries.find(e => e.number === +c.dataset.n).encounter));
    assert(r.length && r.every(Boolean), 'encounter filter shows rooms without an encounter');
    const nEnc = await page.evaluate(() => app.key.entries.filter(e => e.encounter).length);
    assert(r.length === nEnc, `${r.length} shown, ${nEnc} have encounters`);
    await page.click('.stat-b--all');
    await page.fill('.search-in', 'zzzz');
    assert(await visible(page, '.empty'), 'no empty state for a search with no match');
    const creature = await page.evaluate(() => app.key.entries.find(e => e.encounter).encounter.creature.split(' ').pop());
    await page.fill('.search-in', creature);
    r = await page.evaluate(() => [...document.querySelectorAll('.list .card[data-n]')].filter(c => !c.hidden).length);
    assert(r >= 1 && !(await visible(page, '.empty')), `search "${creature}" found ${r}`);
    await page.fill('.search-in', '');
    await page.evaluate(() => document.querySelector('.search-in').dispatchEvent(new Event('input')));
  });

  await check('popovers open above their button, one at a time, and close on Esc and outside', async () => {
    for (const id of ['style', 'layout', 'light', 'view']) {
      await page.click(`#tc-tab-${id}`);
      assert(await open(page) === id && await visible(page, `#tc-pop-${id}`), `${id} did not open`);
      const r = await page.evaluate(i => { const p = document.getElementById(`tc-pop-${i}`).getBoundingClientRect(), b = document.getElementById(`tc-tab-${i}`).getBoundingClientRect(); return { above: p.bottom <= b.top, others: [...document.querySelectorAll('.tpop')].filter(x => !x.hidden).length }; }, id);
      assert(r.above && r.others === 1, JSON.stringify(r));
    }
    await page.keyboard.press('Escape');
    assert(!(await visible(page, '#tc-pop-view')), 'Esc did not close');
    await page.click('#tc-tab-light');
    await page.mouse.click(400, 400);
    assert(!(await visible(page, '#tc-pop-light')), 'tap outside did not close');
  });

  await check('segmented control regenerates with the same seed', async () => {
    await page.click('#tc-tab-layout');
    const s0 = await page.evaluate(() => app.settings);
    const to = s0.density === 0 ? 2 : 0;
    await regen(page, () => page.click(`.seg[aria-label="Density"] .seg-b[data-value="${to}"]`));
    const s1 = await page.evaluate(() => app.settings);
    assert(s1.density === to && s1.seed === s0.seed, JSON.stringify(s1));
    assert(await page.getAttribute(`.seg[aria-label="Density"] .seg-b[data-value="${to}"]`, 'aria-checked') === 'true', 'segment not checked');
    assert((await page.evaluate(() => document.querySelectorAll('.list .card[data-n]').length)) === await page.evaluate(() => app.key.entries.length), 'cards not rebuilt');
  });

  await check('bad code explains itself; a typed seed loads', async () => {
    await page.fill('#tc-seed', 'tc1-lavva-211210-amber-crypt-4821');
    await page.keyboard.press('Enter');
    assert(/is not a style/.test(await page.textContent('#tc-seed-msg')), 'no explanation');
    await regen(page, async () => { await page.fill('#tc-seed', 'Quiet Cellar 12'); await page.keyboard.press('Enter'); });
    assert(await page.evaluate(() => app.settings.seed) === 'quiet-cellar-12', 'seed not used');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  });

  await check('style tile changes the style and the accent follows it', async () => {
    const a0 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--acc').trim());
    await page.click('#tc-tab-style');
    const to = (await page.evaluate(() => app.settings.style)) === 'lava' ? 'ice' : 'lava';
    await regen(page, () => page.click(`.chip[data-value="${to}"]`));
    const a1 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--acc').trim());
    assert(a1 !== a0 && a1.toLowerCase() === (to === 'lava' ? '#ff7a45' : '#6fd6ff'), `${a0} -> ${a1}`);
    await page.keyboard.press('Escape');
  });

  await check('Roll changes the code; previous goes back', async () => {
    const before = await page.evaluate(() => app.code);
    await regen(page, () => page.click('.roll'));
    const back = await regen(page, () => page.click('[aria-label="Previous dungeon"]'));
    assert(back === before, `${back} vs ${before}`);
  });

  await check('marker click opens its card; marker hover shows a tooltip card', async () => {
    await page.evaluate(() => app.stage.setView('iso', { animate: false }));
    await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('.tc-label[data-number="2"]').click());
    await page.waitForTimeout(200);
    const s = await uiState(page);
    assert(s.selected === 2 && s.expanded === 2 && await open(page) === 'key', JSON.stringify(s));
    await page.evaluate(() => window.ui.showMarkerTip(1));
    assert(await visible(page, '.mtip') && /1/.test(await page.textContent('.mtip-n')), 'no tooltip');
    await page.mouse.click(300, 600);
  });

  await check('shortcuts: M V W N T F K P ? H Esc 1-6 R, ignored while typing', async () => {
    await page.evaluate(() => document.activeElement?.blur());
    const v0 = await page.evaluate(() => app.view);
    await page.keyboard.press('m'); assert((await page.evaluate(() => app.view.mood)) !== v0.mood, 'M');
    await page.keyboard.press('v'); assert((await page.evaluate(() => app.view.preset)) !== v0.preset, 'V');
    await page.keyboard.press('w'); assert((await page.evaluate(() => app.view.cutaway)) === 0.5, 'W');
    await page.keyboard.press('w'); await page.keyboard.press('w');
    await page.keyboard.press('n'); assert((await page.evaluate(() => app.view.labels)) === !v0.labels, 'N'); await page.keyboard.press('n');
    await page.keyboard.press('t'); assert((await page.evaluate(() => app.view.turntable)) === true, 'T'); await page.keyboard.press('t');
    await page.keyboard.press('f'); assert(await visible(page, '.readout'), 'F'); await page.keyboard.press('f');
    await page.keyboard.press('k'); assert(await open(page) === null && (await uiState(page)).panel === false, 'K collapse');
    assert(await visible(page, '.rail') && (await page.evaluate(() => document.querySelectorAll('.rail-b').length)) > 0, 'rail');
    await page.keyboard.press('k'); assert(await open(page) === 'key', 'K open');
    await page.keyboard.press('p'); assert(await open(page) === 'pieces', 'P');
    assert(await page.evaluate(() => document.querySelectorAll('.pgroup').length > 0 && !!document.querySelector('.ptotal')), 'pieces content');
    await page.keyboard.press('p'); assert(await open(page) === 'key', 'P back');
    await page.keyboard.press('?'); assert(await visible(page, '.legend'), '?');
    await page.keyboard.press('Escape'); assert(!(await visible(page, '.legend')), 'Esc legend');
    await page.keyboard.press('h'); assert(!(await visible(page, '.toolbar')), 'H');
    await page.keyboard.press('x'); assert(await visible(page, '.toolbar'), 'restore');
    await page.click('#tc-tab-layout'); await page.focus('#tc-seed');
    const m = await page.evaluate(() => app.view.mood);
    await page.keyboard.press('m'); assert((await page.evaluate(() => app.view.mood)) === m, 'M acted while typing');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await page.keyboard.press('m'); await page.keyboard.press('m');
    const code = await regen(page, () => page.keyboard.press('6')); assert(code.startsWith('tc1-tomb-'), `6 gave ${code}`);
    const rolled = await regen(page, () => page.keyboard.press('r')); assert(rolled !== code, 'R');
    await page.keyboard.press('v'); await page.keyboard.press('v');
  });

  await check('copy code shows "Copied"; Copy on a card copies the room', async () => {
    await page.click('.tchip--code');
    await page.waitForFunction(() => /Copied|Selected/.test(document.querySelector('.code-ok').textContent), null, { timeout: 3000 });
    assert(await page.textContent('.code-ok') === 'Copied', 'not Copied');
    await page.click('#tc-entry-1 .card-hit');
    await page.click('#tc-entry-1 [data-act="copy"]');
    await page.waitForTimeout(300);
    const t = await page.evaluate(() => navigator.clipboard.readText());
    assert(/^1\. /.test(t) && t.includes('Exits.'), t.slice(0, 60));
  });

  await check('hide controls hides everything and a tap restores', async () => {
    await page.click('[aria-label="Hide controls"]');
    for (const s of ['.toolbar', '.titlebox', '.corner', '.panel']) assert(!(await visible(page, s)), `${s} visible`);
    await page.mouse.click(500, 300);
    for (const s of ['.toolbar', '.titlebox', '.corner', '.panel']) assert(await visible(page, s), `${s} not restored`);
  });

  await check('flying from the eye-level view restores the normal lens', async () => {
    await page.evaluate(() => app.setView({ preset: 'mini', animate: false }));
    await page.waitForFunction(() => app.stage.camera.fov > 60, null, { timeout: 8000 });
    await page.click('#tc-entry-2 .card-hit');
    await page.waitForFunction(() => Math.abs(app.stage.camera.fov - 38) < 0.5, null, { timeout: 8000 }).catch(() => {});
    assert(Math.abs((await page.evaluate(() => app.stage.camera.fov)) - 38) < 0.5, 'fov not restored');
    await page.evaluate(() => app.setView({ preset: 'iso', animate: false }));
  });

  for (const id of [null, 'layout', 'view']) {
    await check(`Tab reaches every control and each has a name${id ? ` (${id} open)` : ''}`, async () => {
      if (id) await page.click(`#tc-tab-${id}`);
      const r = await tabAudit(page);
      assert(!r.missed.length, `missed ${r.missed.length}: ${r.missed.slice(0, 2).join(' | ')}`);
      assert(!r.unnamed.length, `unnamed: ${r.unnamed.slice(0, 2).join(' | ')}`);
      if (id) await page.keyboard.press('Escape');
    });
  }
  await check('no page errors', async () => { assert(!errors.length, errors.slice(0, 3).join(' | ')); });
  await ctx.close();

  // ---- phone
  const mctx = await browser.newContext({ viewport: { width: 400, height: 800 }, hasTouch: true, isMobile: true });
  const mp = await mctx.newPage();
  mp.setDefaultTimeout(120000);
  const merr = [];
  mp.on('pageerror', e => merr.push(e.message));
  await mp.goto(BASE + P.url, { waitUntil: 'load' });
  await mp.waitForFunction('window.__ready === true', null, { timeout: 400000 });
  await fastFrames(mp); await idle(mp);
  const overflow = () => mp.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const bad = [...document.querySelectorAll('#ui *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && !e.closest('[hidden]') && !e.closest('.strip') && (r.right > W + 0.5 || r.left < -0.5); });
    return { sw: document.documentElement.scrollWidth, W, bad: bad.slice(0, 3).map(e => e.className.baseVal ?? e.className) };
  });
  await check('400 px: card strip under the scene, no panel until asked', async () => {
    const r = await mp.evaluate(() => ({ strip: document.querySelectorAll('.strip .scard').length, entries: app.key.entries.length }));
    assert(r.strip === r.entries, JSON.stringify(r));
    assert(await visible(mp, '.strip') && !(await visible(mp, '.panel')), 'strip/panel visibility');
  });
  await check('400 px: swiping the strip selects the centred room; tapping it opens the full room', async () => {
    await mp.evaluate(() => { const st = document.querySelector('.strip'), c = st.querySelector('.scard[data-n="2"]'); st.scrollLeft = c.offsetLeft - (st.clientWidth - c.offsetWidth) / 2; });
    await mp.waitForFunction(() => window.ui.state.selected === 2, null, { timeout: 5000 }).catch(() => {});
    assert((await uiState(mp)).selected === 2, `swipe selected ${(await uiState(mp)).selected}`);
    await mp.tap('.scard[data-n="2"]');
    await mp.waitForTimeout(300);
    assert(await open(mp) === 'key' && await visible(mp, '#tc-entry-2 .card-body'), 'sheet not open with the room expanded');
    await mp.tap('.sheet-x');
    assert(await open(mp) === null, 'sheet did not close');
  });
  await check('400 px: the page itself never scrolls', async () => {
    const r = await mp.evaluate(() => ({ x: scrollX, y: scrollY, d: document.documentElement.scrollTop + document.body.scrollTop }));
    assert(!r.x && !r.y && !r.d, JSON.stringify(r));
  });
  await check('400 px: no horizontal overflow, closed, with each popover and with the room sheet', async () => {
    let r = await overflow(); assert(r.sw <= r.W && !r.bad.length, `closed ${JSON.stringify(r)}`);
    for (const id of ['style', 'layout', 'light', 'view']) {
      await mp.tap(`#tc-tab-${id}`);
      r = await overflow(); assert(r.sw <= r.W && !r.bad.length, `${id} ${JSON.stringify(r)}`);
      await mp.tap(`#tc-tab-${id}`);
    }
    await mp.tap('#tc-tab-key'); r = await overflow(); assert(r.sw <= r.W && !r.bad.length, `sheet ${JSON.stringify(r)}`);
    await mp.tap('.sheet-x');
  });
  await check('400 px: touch targets are at least 44 px', async () => {
    const small = [];
    for (const id of [null, 'layout', 'view', 'key']) {
      if (id) await mp.tap(`#tc-tab-${id}`);
      small.push(...await mp.evaluate(() => [...document.querySelectorAll('#ui button, #ui input')].filter(e => {
        const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
        if (!r.width || e.closest('[hidden]') || cs.visibility === 'hidden' || e.classList.contains('link')) return false;
        let hgt = r.height, w = r.width;
        if (e.classList.contains('exit')) hgt += 18;                 // padded hit area (::before)
        if (e.classList.contains('tchip--code')) hgt += 20;
        if (e.classList.contains('card-hit') || e.classList.contains('input')) return false;   // whole card / field box
        return Math.min(hgt, w) < 43.5;
      }).map(e => `${e.className} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`)));
      if (id) await mp.tap(id === 'key' ? '.sheet-x' : `#tc-tab-${id}`);
    }
    assert(!small.length, [...new Set(small)].slice(0, 4).join(', '));
  });
  await check('400 px: toolbar shows icon and label for every tool', async () => {
    const r = await mp.evaluate(() => [...document.querySelectorAll('.toolbar .roll, .toolbar .tool')].map(b => { const l = b.querySelector('.tl').getBoundingClientRect(), i = b.querySelector('.i').getBoundingClientRect(); return l.width > 0 && l.top >= i.bottom - 1 && l.width <= b.getBoundingClientRect().width; }));
    assert(r.length === 6 && r.every(Boolean), JSON.stringify(r));
  });
  await check('400 px: no page errors', async () => { assert(!merr.length, merr.slice(0, 3).join(' | ')); });
  await mctx.close();
}

(async () => {
  const browser = await chromium.launch({ args: ARGS });
  for (const P of PAGES) if (!only || only === P.id) await run(browser, P);
  await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
