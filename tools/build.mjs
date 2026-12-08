#!/usr/bin/env node
// Builds the published page from index.src.html and src/main.js:
//   dist/index.html  page fragment for publishing (no doctype/html/head/body), three from cdnjs
//   dist/local.html  complete page for local testing, three from /node_modules
// Usage: node tools/build.mjs [--no-minify]
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const minify = !process.argv.includes('--no-minify');
const CDN_THREE = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.min.js';
const LOCAL_THREE = '/node_modules/three/build/three.min.js';

// `three` resolves to the global THREE defined by the classic three.min.js script that loads before
// the app (the only external-script form the publishing frame allows). The addons are bundled in and
// their `import ... from 'three'` resolves to the same global.
const addons = {
  name: 'three-addons',
  setup(b) {
    b.onResolve({ filter: /^three$/ }, () => ({ path: 'three', namespace: 'three-global' }));
    b.onLoad({ filter: /.*/, namespace: 'three-global' }, () => ({ contents: 'module.exports = window.THREE;', loader: 'js' }));
    b.onResolve({ filter: /^three\/addons\// }, a => ({ path: resolve(root, 'node_modules/three/examples/jsm', a.path.slice('three/addons/'.length)) }));
  },
};

const t0 = Date.now();
// The paint worker (src/paint/worker.js) is bundled on its own as a classic script and inlined into
// the page as a string constant; src/paint/pool.js starts it from a blob URL, which is what the
// publishing frame's CSP allows (worker-src blob:). No three.js in it: the paint core is pure.
const workerRes = await build({
  entryPoints: [resolve(root, 'src/paint/worker.js')], bundle: true, format: 'iife', target: 'es2022', platform: 'browser',
  write: false, minify, legalComments: 'none', logLevel: 'warning',
  logOverride: { 'duplicate-object-key': 'silent' },
});
const workerSrc = workerRes.outputFiles[0].text;
if (/\bimport\s*\(|^import\s/m.test(workerSrc)) throw new Error('worker bundle still has imports');
const res = await build({
  entryPoints: [resolve(root, 'src/main.js')], bundle: true, format: 'esm', target: 'es2022', platform: 'browser',
  define: { __TC_PAINT_WORKER__: JSON.stringify(workerSrc) },
  plugins: [addons], write: false, minify, legalComments: 'none', logLevel: 'warning',
  logOverride: { 'duplicate-object-key': 'silent' },   // src/paint/recipes.js has one; harmless (last key wins) and not ours
});
let js = res.outputFiles[0].text;
js = js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
if (/^import\s|\bfrom\s*"three"|\bimport\s*\(/m.test(js)) throw new Error('bundle still has imports');

const src = readFileSync(resolve(root, 'index.src.html'), 'utf8');
const pick = (re, what) => { const m = src.match(re); if (!m) throw new Error(`index.src.html: no ${what}`); return m[0]; };
const fonts = pick(/<link[^>]+fonts\.googleapis\.com[^>]*>/, 'Google Fonts link');
let css = pick(/<style id="tc-style">[\s\S]*?<\/style>/, 'style').replace(/^<style id="tc-style">/, '').replace(/<\/style>$/, '');
if (minify) css = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '\n').replace(/\n+/g, '\n').trim();
const markup = src.split('<!--tc:markup-->')[1]?.split('<!--/tc:markup-->')[0]?.trim();
if (!markup) throw new Error('index.src.html: no markup between <!--tc:markup--> markers');
const threeTag = src => `<script src="${src}"></script>`;
const script = `<script type="module">\n${js}</script>`;

const fragment = [
  '<title>Tilecrawl</title>',
  '<meta name="claude:viewport-fit-sides" content="cover">',
  fonts,
  `<style>\n${css}\n</style>`,
  markup,
  threeTag(CDN_THREE),
  script,
].join('\n') + '\n';

const local = [
  '<!doctype html>',
  '<html lang="en">',
  '<head>',
  '<meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
  '<title>Tilecrawl</title>',
  fonts,
  `<style>\n${css}\n</style>`,
  '</head>',
  '<body>',
  markup,
  threeTag(LOCAL_THREE),
  script,
  '</body>',
  '</html>',
].join('\n') + '\n';

mkdirSync(resolve(root, 'dist'), { recursive: true });
writeFileSync(resolve(root, 'dist/index.html'), fragment);
writeFileSync(resolve(root, 'dist/local.html'), local);
const kb = s => (Buffer.byteLength(s) / 1024).toFixed(0) + ' KB';
console.log(`built in ${Date.now() - t0} ms: dist/index.html ${kb(fragment)}, dist/local.html ${kb(local)} (script ${kb(js)}, paint worker ${kb(workerSrc)} inlined, css ${kb(css)})`);
