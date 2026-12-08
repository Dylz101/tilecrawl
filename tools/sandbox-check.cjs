#!/usr/bin/env node
// Loads dist/index.html (the publishing fragment) the way the host frame will: wrapped in the
// publishing skeleton, inside <iframe sandbox="allow-scripts"> (opaque origin, no storage), under the
// host's Content-Security-Policy. Checks the page boots, rolls, changes style, opens the Key sheet and
// never raises a page error, CSP violation, dialog or download. Runs at 1400x900 and 400x800.
// Usage: node tools/sandbox-check.cjs [--screens]   (run `node tools/build.mjs` first)
// Chromium here has no route to the CDNs, so cdnjs and Google Fonts requests are fulfilled from local
// copies with page.route; the CSP still sees the original https URLs.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'];
const CSP = "script-src 'unsafe-inline' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net https://unpkg.com; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: blob:; connect-src 'none'; worker-src blob:";
const screens = process.argv.includes('--screens');

const fragment = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8');
// Probes run first so they see the page's own globals unchanged; they only record, never alter behaviour.
const probe = `<script>window.__csp=[];window.__dialogs=[];
document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI));
for(const k of ['alert','confirm','prompt'])window[k]=function(){window.__dialogs.push(k);return k==='confirm'?false:null};</script>`;
const frameHtml = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' + probe + '</head><body>' + fragment + '</body></html>';
const hostHtml = '<!doctype html><meta charset="utf-8"><body style="margin:0;background:#000"><iframe id="f" sandbox="allow-scripts" src="/frame.html" style="border:0;width:100vw;height:100vh;display:block"></iframe>';

const server = http.createServer((req, res) => {
  if (req.url === '/frame.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP }); res.end(frameHtml); }
  else if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(hostHtml); }
  else { res.writeHead(404); res.end(); }
});

let pass = 0, fail = 0;
async function check(label, name, fn) {
  const t0 = Date.now();
  try { await fn(); pass++; console.log(`  ok    [${label}] ${name} (${Date.now() - t0} ms)`); }
  catch (e) { fail++; console.log(`  FAIL  [${label}] ${name}: ${String(e.message).split('\n')[0]}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

async function run(browser, label, vp, mobile) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: mobile, isMobile: mobile, acceptDownloads: false });
  const three = fs.readFileSync(path.join(root, 'node_modules/three/build/three.min.js'));
  await ctx.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: three }));
  await ctx.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '/* offline */' }));
  await ctx.route('https://fonts.gstatic.com/**', r => r.abort());
  const page = await ctx.newPage();
  const errors = [], downloads = [], logs = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') logs.push(m.text()); });
  page.on('download', d => downloads.push(d.suggestedFilename()));
  await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'load' });
  const frame = page.frames().find(f => f.url().endsWith('/frame.html'));
  assert(frame, 'frame not found');
  
  await check(label, 'frame is sandboxed (opaque origin, storage blocked)', async () => {
    const r = await frame.evaluate(() => { let ls = 'ok'; try { localStorage.getItem('x'); } catch (e) { ls = 'throws'; } return { origin: window.origin, ls }; });
    assert(r.origin === 'null' && r.ls === 'throws', JSON.stringify(r));
  });
  await check(label, 'first dungeon appears (window.__ready, canvas, room markers)', async () => {
    await frame.waitForFunction(() => window.__ready === true, null, { timeout: 300000 });
    const r = await frame.evaluate(() => ({ code: app.code, three: typeof THREE === 'object' && !!THREE.REVISION, labels: document.querySelectorAll('.tc-label').length, w: document.getElementById('scene').width, title: document.getElementById('tc-title')?.textContent }));
    assert(r.code && r.three && r.labels > 0 && r.w > 0, JSON.stringify(r));
  });
  // Software GL needs seconds per frame; the rest is about the interface, so skip GL draws from here.
  await frame.evaluate(() => { app.stage.renderer.render = () => {}; });
  if (screens) await page.screenshot({ path: path.join(root, `shots/qa/sandbox-${label}.png`) });

  await check(label, 'Roll produces a new dungeon', async () => {
    const before = await frame.evaluate(() => app.code);
    await frame.click('.roll');
    await frame.waitForFunction(b => app.code !== b && !app.busy, before, { timeout: 300000 });
    assert(await frame.evaluate(() => app.dungeon && app.dungeon.regions.length > 0), 'no dungeon after roll');
  });
  await check(label, 'style change works', async () => {
    await frame.click('#tc-tab-style');
    const before = await frame.evaluate(() => app.settings.style);
    const to = before === 'cavern' ? 'tomb' : 'cavern';
    await frame.click(`.chip[data-value="${to}"]`);
    await frame.waitForFunction(s => app.settings.style === s && !app.busy, to, { timeout: 300000 });
    assert(await frame.evaluate(() => app.dungeon.style) === to, 'dungeon style did not change');
    await frame.keyboard?.press?.('Escape');
  });
  await check(label, 'Key sheet opens', async () => {
    await frame.evaluate(() => { document.activeElement?.blur(); });
    const open = await frame.evaluate(() => document.getElementById('ui').dataset.open);
    if (open) await frame.click(`#tc-tab-${open}`);
    await frame.click('#tc-tab-key');
    await frame.waitForFunction(() => document.getElementById('ui').dataset.open === 'key');
    assert(await frame.evaluate(() => { const e = document.getElementById('tc-sheet-key'); const r = e.getBoundingClientRect(); return !e.closest('[hidden]') && r.width > 0 && r.height > 0; }), 'key sheet not visible');
  });
  await check(label, 'no page errors, console errors or CSP violations', async () => {
    const csp = await frame.evaluate(() => window.__csp);
    assert(!errors.length && !csp.length && !logs.length, JSON.stringify({ errors: errors.slice(0, 3), csp: csp.slice(0, 3), logs: logs.slice(0, 3) }));
  });
  await check(label, 'no alert/confirm/prompt and no download', async () => {
    const d = await frame.evaluate(() => window.__dialogs);
    assert(!d.length && !downloads.length, JSON.stringify({ dialogs: d, downloads }));
  });
  await check(label, 'no horizontal page scroll', async () => {
    const sw = await frame.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth }));
    assert(sw.sw <= sw.w, JSON.stringify(sw));
  });
  await ctx.close();
}

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ARGS });
  await run(browser, '1400x900', { width: 1400, height: 900 }, false);
  await run(browser, '400x800', { width: 400, height: 800 }, true);
  await browser.close();
  server.close();
  console.log(`\nsandbox-check: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
