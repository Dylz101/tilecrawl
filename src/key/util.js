// Small text helpers shared by the key tables and generator. Pure.

export const DIRS = ['north', 'east', 'south', 'west'];
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

export const numWord = (n) => (n >= 0 && n < NUM.length ? NUM[n] : String(n));
export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** "a" or "an" by the sound of the first word, not just its first letter. */
export function art(phrase) {
  const p = phrase.trim();
  const an = /^(?:[aeiou](?!ni(?:form|on|que|t\b)|se\b|rn\b)|[LMNRSFX]-|hour|honest|heir)/i.test(p)
    && !/^(?:one|uni|use|usu|eu|ur(?=e|i)|ubiq)/i.test(p);
  return (an ? 'an ' : 'a ') + p;
}

/** "a, b and c" */
export function joinList(items, conj = 'and') {
  if (items.length <= 1) return items.join('');
  if (items.length === 2) return `${items[0]} ${conj} ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} ${conj} ${items[items.length - 1]}`;
}

export const titleCase = (s) => s.replace(/\b([a-z])([a-z']*)/g, (m, a, b, off, str) => {
  const w = a + b;
  if (off > 0 && ['of', 'the', 'and', 'in', 'under', 'to', 'at', 'on'].includes(w)) return w;
  return a.toUpperCase() + b;
});

/** Collapse the double spaces and stray punctuation that fragment joining can leave behind. */
export function tidy(s) {
  return s.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').replace(/,\s*,/g, ',').replace(/\.\s*\./g, '.').replace(/;\s*\./g, '.').trim();
}

/** Fill {name} placeholders. Unknown names are left alone so tests can catch them. */
export const fill = (tpl, vars) => tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

/** Seeded dice roll text helpers (counts come from the rng, not from here). */
export function coinText(rng, lo, hi, step = 5) {
  return Math.round(rng.int(lo, hi) / step) * step;
}
