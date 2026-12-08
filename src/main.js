// Boots the published page: scene, room markers, the interface, and the code in location.hash.
import { createApp } from './app.js';
import { mountUI } from './ui/index.js';

const canvas = document.getElementById('scene') || document.querySelector('canvas');
const labelLayer = document.getElementById('labels');
const app = createApp({ canvas, labelLayer });
app.syncHash = true;
window.app = app;
const root = document.getElementById('ui');
const ui = root ? mountUI(app, root, { labelLayer }) : null;
window.ui = ui;

const readHash = () => { try { return decodeURIComponent((location.hash || '').slice(1)); } catch (e) { return ''; } };
const fromHash = readHash();
if (!fromHash || !app.loadCode(fromHash)) {
  app.generate({});
  if (fromHash && ui) ui.showNotice('The code in the link could not be read, so this is the default dungeon. Paste the code in Layout to see what is wrong with it.');
}
// Screenshot and test tools wait for this: the first finished dungeon has been drawn.
const offReady = app.on('generated', () => { offReady(); requestAnimationFrame(() => requestAnimationFrame(() => { window.__ready = true; })); });
window.addEventListener('hashchange', () => {
  const c = readHash();
  if (c && c !== app.code) app.loadCode(c);
});
export default app;
