#!/usr/bin/env node
// Screenshot helper for review. Usage:
//   node tools/shot.cjs <url-or-path> <out.png> [--w 1400] [--h 900] [--wait 20000] [--dpr 1] [--eval "js"] [--mobile]
// A path such as dev/paint.html?style=dungeon is resolved against http://127.0.0.1:8123/ (start `npm run serve`).
// The page should set window.__ready = true when its first full frame is drawn; otherwise the tool waits 3s.
// Prints console errors and page errors. Exit code 1 if the page threw.
const { chromium } = require('playwright');
(async () => {
  const a = process.argv.slice(2);
  const opt = (k, d) => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : d; };
  const flag = k => a.includes('--' + k);
  let url = a[0], out = a[1];
  if (!url || !out) { console.error('usage: shot.cjs <url> <out.png> [--w] [--h] [--wait] [--dpr] [--eval] [--mobile]'); process.exit(2); }
  if (!/^https?:/.test(url)) url = 'http://127.0.0.1:8123/' + url.replace(/^\//, '');
  const mobile = flag('mobile');
  const w = +opt('w', mobile ? 400 : 1400), h = +opt('h', mobile ? 800 : 900);
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +opt('dpr', 1), hasTouch: mobile, isMobile: mobile });
  const page = await ctx.newPage();
  let bad = 0;
  page.on('console', m => { if (m.type() === 'error') { console.log('[console.error]', m.text()); } });
  page.on('pageerror', e => { bad++; console.log('[pageerror]', e.message); });
  page.on('requestfailed', r => console.log('[requestfailed]', r.url()));
  await page.goto(url, { waitUntil: 'load' });
  const wait = +opt('wait', 30000);
  try { await page.waitForFunction('window.__ready === true', null, { timeout: wait }); }
  catch { console.log('[shot] window.__ready not set within ' + wait + 'ms; capturing anyway'); await page.waitForTimeout(3000); }
  const ev = opt('eval', null);
  if (ev) { const r = await page.evaluate(ev); if (r !== undefined) console.log('[eval]', JSON.stringify(r)); await page.waitForTimeout(+opt('settle', 600)); }
  await page.screenshot({ path: out });
  console.log('[shot] wrote', out);
  await browser.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
