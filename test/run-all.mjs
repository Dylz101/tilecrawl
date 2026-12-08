#!/usr/bin/env node
// One command for every check: node test/run-all.mjs
// Order: pure tests, then the build, then the browser tests (need the server on :8123 for ui.test.cjs).
// Exit code is non-zero if any step fails. Each step's output is streamed and kept in the summary.
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const steps = [
  ['code', 'test/code.test.mjs'],
  ['gen', 'test/gen.test.mjs'],
  ['paint', 'test/paint.test.mjs'],
  ['pieces', 'test/pieces.test.mjs'],
  ['key (100)', 'test/key.test.mjs', '100'],
  ['dress (60)', 'test/dress.test.mjs', '60'],
  ['build', 'tools/build.mjs'],
  ['ui', 'test/ui.test.cjs'],
  ['sandbox', 'tools/sandbox-check.cjs'],
];
const rows = [];
for (const [name, file, ...args] of steps) {
  console.log(`\n=== ${name}: node ${file} ${args.join(' ')}`.trimEnd());
  const t0 = Date.now();
  let tail = '';
  const code = await new Promise(res => {
    const p = spawn(process.execPath, [file, ...args], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    const on = d => { process.stdout.write(d); tail = (tail + d).slice(-600); };
    p.stdout.on('data', on); p.stderr.on('data', on);
    p.on('error', () => res(-1)); p.on('close', c => res(c ?? -1));
  });
  const last = tail.trim().split('\n').filter(Boolean).pop() || '';
  rows.push({ name, ok: code === 0, secs: ((Date.now() - t0) / 1000).toFixed(1), last: last.slice(0, 70) });
}
console.log('\n=== summary');
console.log('step'.padEnd(12) + 'result'.padEnd(8) + 'secs'.padEnd(9) + 'last line');
for (const r of rows) console.log(r.name.padEnd(12) + (r.ok ? 'pass' : 'FAIL').padEnd(8) + r.secs.padEnd(9) + r.last);
const failed = rows.filter(r => !r.ok).length;
console.log(`\n${rows.length - failed}/${rows.length} steps passed`);
process.exit(failed ? 1 : 0);
