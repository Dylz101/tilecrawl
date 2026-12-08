// Tiny DOM helpers. No framework: the interface is a handful of static panels refreshed per dungeon.

/** h('button.tab', { type: 'button', onclick }, child, 'text') */
export function h(sel, attrs, ...kids) {
  const [tag, ...cls] = sel.split('.');
  const el = document.createElement(tag || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; }
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Storage may throw in a sandboxed frame; every access goes through here. */
export const store = {
  get(k) { try { return globalThis.localStorage?.getItem(k) ?? null; } catch (e) { return null; } },
  set(k, v) { try { globalThis.localStorage?.setItem(k, v); } catch (e) { /* sandboxed */ } },
};

/** Roving tabindex for a radio group: arrows move and select, Home/End jump. */
export function radioKeys(group, onPick) {
  group.addEventListener('keydown', e => {
    const items = [...group.querySelectorAll('[role="radio"]:not([disabled])')];
    const i = items.indexOf(document.activeElement);
    if (i < 0) return;
    let j = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = Math.min(items.length - 1, i + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = Math.max(0, i - 1);
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = items.length - 1;
    if (j < 0) return;
    e.preventDefault(); e.stopPropagation();
    items[j].focus();
    if (j !== i) onPick(items[j]);
  });
}

/** Mark one radio in a group checked and make it the group's single tab stop. */
export function setRadio(group, value, attr = 'value') {
  const items = [...group.querySelectorAll('[role="radio"]')];
  let any = false;
  for (const it of items) {
    const on = it.dataset[attr] === String(value);
    it.setAttribute('aria-checked', on ? 'true' : 'false');
    it.tabIndex = on ? 0 : -1;
    any ||= on;
  }
  if (!any && items[0]) items[0].tabIndex = 0;
}
