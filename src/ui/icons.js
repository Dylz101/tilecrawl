// Tilecrawl icon family (SPEC 8.2): 24 px grid, 1.75 px stroke, round caps and joins, drawn for
// this product. Shapes stay inside a 2 px margin and are balanced by eye, not by bounding box.
// A primary shape can take a soft tint fill (class "ic-f") for active states.

const P = (d, f) => `<path${f ? ' class="ic-f"' : ''} d="${d}"/>`;
const C = (cx, cy, r, f) => `<circle${f ? ' class="ic-f"' : ''} cx="${cx}" cy="${cy}" r="${r}"/>`;
const R = (x, y, w, h, rx = 2, f, dash) => `<rect${f ? ' class="ic-f"' : ''} x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const E = (cx, cy, rx, ry, f) => `<ellipse${f ? ' class="ic-f"' : ''} cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>`;
const DOT = (x, y) => `<path d="M${x} ${y}h.01" stroke-width="2.4"/>`;

const I = {
  // ---- room roles
  entrance: P('M5 21V10.5a7 7 0 0 1 14 0V21', 1) + P('M3 21h18M12 10v7M9 14l3 3 3-3'),
  guard: P('M12 3l7.5 3v5.5c0 4.4-3.1 7.9-7.5 9.5-4.4-1.6-7.5-5.1-7.5-9.5V6z', 1) + P('M12 8v8M8.5 12h7'),
  hall: P('M3.5 9L12 4l8.5 5z', 1) + P('M4 20.5h16M6.5 9v11.5M12 9v11.5M17.5 9v11.5'),
  quarters: P('M3 19v-8M3 15h18v4M21 15v-2a3 3 0 0 0-3-3h-7v5', 1) + P('M6 12.5h2'),
  storage: P('M7 3.5h10c1.5 3 2 5.5 2 8.5s-.5 5.5-2 8.5H7c-1.5-3-2-5.5-2-8.5s.5-5.5 2-8.5z', 1) + P('M5.4 8.5h13.2M5.4 15.5h13.2'),
  shrine: P('M4.5 20.5h15M7 20.5v-6h10v6', 1) + P('M12 14.5v-3') + P('M12 3.5c1.6 1.9 2.3 3.1 2.3 4.2a2.3 2.3 0 0 1-4.6 0c0-1.1.7-2.3 2.3-4.2z'),
  library: R(4, 4, 4, 16, 1, 1) + R(10, 4, 4, 16, 1) + P('M16 5.3l3.4-1 3 14.6-3.4 1z') + P('M4 8h4M10 16h4'),
  crypt: P('M9 2.5h6l3.5 5-2 14h-9l-2-14z', 1) + P('M12 7v8M9.5 9.5h5'),
  prison: R(4.5, 3.5, 15, 17, 2, 1) + P('M9.5 3.5v17M14.5 3.5v17M4.5 11h15'),
  lair: P('M6 4c.6 5.5 2.4 10.6 6.5 16M11 3.5c.8 4.8 2.3 9 5.7 13M16 4.5c.5 3.6 1.7 6.6 4 9'),
  vault: P('M4 11V9a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2', 1) + R(4, 11, 16, 9, 2) + P('M12 14v3M4 14h4M16 14h4'),
  throne: P('M4 18.5L3 7.5l5 3.5 4-6 4 6 5-3.5-1 11z', 1) + P('M4 21h16'),
  workshop: P('M5 13.5h14l-2.5 3.5h-9z', 1) + P('M9 17v3.5M15 17v3.5M7 20.5h10M13.5 3.5l4 4M15.5 5.5l-6 6'),
  pool: P('M3 9.5c1.5-1.6 3-1.6 4.5 0s3 1.6 4.5 0 3-1.6 4.5 0 3 1.6 4.5 0M3 14.5c1.5-1.6 3-1.6 4.5 0s3 1.6 4.5 0 3-1.6 4.5 0 3 1.6 4.5 0M3 19.5c1.5-1.6 3-1.6 4.5 0s3 1.6 4.5 0 3-1.6 4.5 0 3 1.6 4.5 0'),
  empty: R(4.5, 4.5, 15, 15, 3, 0, '3 3.2'),
  // ---- contents
  encounter: P('M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2', 1) + P('M9.5 17.5L21 6V3h-3L6.5 14.5M11 19l-6-6M8 16l-4 4M5 21l-2-2'),
  trap: P('M3 20.5h18', 0) + P('M4.5 20.5L7 12l2.5 8.5M9.5 20.5L12 9l2.5 11.5M14.5 20.5L17 12l2.5 8.5', 1),
  treasure: E(12, 6.5, 7, 3, 1) + P('M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5'),
  secret: C(12, 12, 9, 1) + C(12, 10, 2.6) + P('M10.8 12.3l-.9 4.7h4.2l-.9-4.7'),
  feature: P('M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z', 1),
  wandering: E(8, 8, 2.6, 4, 1) + P('M6.4 15.5h3.2') + E(16, 11.5, 2.6, 4, 1) + P('M14.4 19h3.2'),
  // ---- exits
  door: R(6, 3.5, 12, 17, 1.5, 1) + P('M3.5 20.5h17') + DOT(14.5, 12.5),
  'door-locked': R(5, 3.5, 10, 17, 1.5, 1) + P('M3 20.5h9') + R(14, 13, 7, 6, 1.5) + P('M15.8 13v-1.8a1.7 1.7 0 0 1 3.4 0V13'),
  arch: P('M5.5 20.5V10a6.5 6.5 0 0 1 13 0v10.5', 1) + P('M3 20.5h18'),
  gate: P('M5 20.5V10a7 7 0 0 1 14 0v10.5', 1) + P('M3 20.5h18M9.5 4.5v16M14.5 4.5v16M5 13.5h14'),
  'door-secret': R(6, 3.5, 12, 17, 1.5, 0, '2.6 2.6') + P('M3.5 20.5h17'),
  'stairs-up': P('M3 20h4.5v-4.5H12V11h4.5V6.5H21', 1) + P('M16 3h4v4'),
  'stairs-down': P('M3 6.5h4.5V11H12v4.5h4.5V20H21', 1) + P('M4 17v4h4'),
  bridge: P('M3 17h18M6 17v-4.5M18 17v-4.5M3 12c3-3.5 6-4.5 9-4.5s6 1 9 4.5', 1),
  out: P('M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4', 1) + P('M14.5 8l4 4-4 4M18.5 12H9'),
  open: P('M3 20.5h4.5V5H3M21 20.5h-4.5V5H21', 1) + P('M10 12.5h4M12.5 10.5l2 2-2 2'),
  // ---- controls
  roll: P('M12 2.5l8.5 5v9l-8.5 5-8.5-5v-9z', 1) + P('M12 7.5l4.5 7.5h-9zM12 7.5V2.5M7.5 15l-4.5 1.5M16.5 15l4.5 1.5'),
  style: P('M18.5 3.5l2 2-9 9-2-2z', 1) + P('M9.5 12.5c-3 0-5 2-5 5v3h3c3 0 5-2 5-5'),
  layout: R(3.5, 3.5, 7, 7, 2, 1) + R(13.5, 3.5, 7, 7, 2) + R(3.5, 13.5, 7, 7, 2) + R(13.5, 13.5, 7, 7, 2),
  light: P('M12 3a6 6 0 0 0-3.9 10.6c.6.6.9 1.4.9 2.4h6c0-1 .3-1.8.9-2.4A6 6 0 0 0 12 3z', 1) + P('M9.5 18.5h5M10.5 21h3'),
  view: P('M12 3.5l8 4.5v8l-8 4.5-8-4.5V8z', 1) + P('M12 12.5l8-4.5M12 12.5v8M12 12.5L4 8'),
  rooms: R(3.5, 3.5, 17, 17, 2.5, 1) + P('M3.5 12H11M11 3.5V8M11 12v8.5M15 12h5.5'),
  pieces: P('M12 3.5l8.5 4.3-8.5 4.3-8.5-4.3z', 1) + P('M3.5 12.2l8.5 4.3 8.5-4.3M3.5 16.4l8.5 4.3 8.5-4.3'),
  previous: P('M9 14.5L4 9.5l5-5') + P('M4 9.5h10.5a5.5 5.5 0 0 1 0 11H11'),
  hide: P('M4 8.5V5.5a1.5 1.5 0 0 1 1.5-1.5h3M15.5 4h3A1.5 1.5 0 0 1 20 5.5v3M20 15.5v3a1.5 1.5 0 0 1-1.5 1.5h-3M8.5 20h-3A1.5 1.5 0 0 1 4 18.5v-3'),
  shortcuts: R(2.5, 6, 19, 12, 2.5, 1) + DOT(6.5, 10) + DOT(10, 10) + DOT(13.5, 10) + DOT(17, 10) + P('M8 14h8'),
  copy: R(8.5, 8.5, 12, 12, 2.5, 1) + P('M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5'),
  paste: R(5, 4.5, 14, 16.5, 2.5, 1) + P('M9 4.5V3.8c0-.7.6-1.3 1.3-1.3h3.4c.7 0 1.3.6 1.3 1.3v.7M9 11h6M9 15h4'),
  search: C(10.5, 10.5, 6.5, 1) + P('M15.5 15.5l5 5'),
  filter: P('M3.5 5h17l-6.5 8v6l-4 2v-8z', 1),
  close: P('M6 6l12 12M18 6L6 18'),
  'chevron-down': P('M6 9.5l6 6 6-6'),
  'chevron-up': P('M6 14.5l6-6 6 6'),
  'chevron-left': P('M14.5 6l-6 6 6 6'),
  'chevron-right': P('M9.5 6l6 6-6 6'),
  more: DOT(5.5, 12) + DOT(12, 12) + DOT(18.5, 12),
  lamp: P('M7.5 3.5h9l3 7.5h-15z', 1) + P('M12 11v7M8 20.5h8M12 18v2.5'),
  torch: P('M12 3c3 3.5 5 6.4 5 9.4a5 5 0 0 1-10 0c0-1.9.9-3.5 2-4.9.5 1.6 1.4 2.5 2.4 2.6C11.3 7.6 11.4 5.4 12 3z', 1),
  dark: P('M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z', 1),
  'view-top': P('M3.5 6.5l5.5-3 6 3 5.5-3v14l-5.5 3-6-3-5.5 3z', 1) + P('M9 3.5v14M15 6.5v14'),
  'view-iso': P('M12 5l8.5 4.5L12 14 3.5 9.5z', 1) + P('M3.5 9.5v4.5L12 18.5l8.5-4.5V9.5'),
  'view-mini': P('M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z') + C(12, 12, 3, 1),
  'wall-full': P('M3 20.5h18') + R(6, 4, 12, 16.5, 1, 1) + P('M6 9.5h12M6 15h12M12 4v5.5M12 15v5.5'),
  'wall-half': P('M3 20.5h18') + R(6, 12, 12, 8.5, 1, 1) + P('M12 12v8.5') + P('M6 4h12', 0).replace('<path', '<path stroke-dasharray="2 2.6"'),
  'wall-low': P('M3 20.5h18') + R(6, 16.5, 12, 4, 1, 1) + P('M6 4h12', 0).replace('<path', '<path stroke-dasharray="2 2.6"'),
  carved: P('M3 20.5l6-10.5 3.8 6 2.7-3.5 5.5 8z', 1) + P('M8 6.5l1-3 1 3'),
  table: R(3, 7.5, 18, 3.5, 1.5, 1) + P('M6 11v9.5M18 11v9.5'),
  detail: P('M12 3l9 9-9 9-9-9z', 1) + P('M12 3v18M3 12h18'),
  fps: P('M4 18a8 8 0 1 1 16 0', 1) + P('M12 18l4-5M7 13.5l1 .8M12 9.5v1.3M17 13.5l-1 .8'),
  speaker: P('M4 9h3.5L13 4.5v15L7.5 15H4z', 1) + P('M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11'),
  focus: C(12, 12, 6.5, 1) + P('M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4') + DOT(12, 12),
  dice: R(4, 4, 16, 16, 3.5, 1) + DOT(8.5, 8.5) + DOT(15.5, 8.5) + DOT(12, 12) + DOT(8.5, 15.5) + DOT(15.5, 15.5),
  coin: C(12, 12, 8, 1) + C(12, 12, 4.5),
  check: P('M5 12.5l4.5 4.5L19 7.5'),
  hazard: P('M12 3.5l9.5 16.5h-19z', 1) + P('M12 10v4.5') + DOT(12, 17.5),
  light2: '',
};
delete I.light2;

/** @param {string} name @param {{size?: number, cls?: string, title?: string}} [o] */
export function icon(name, o = {}) {
  const s = o.size || 20;
  return `<svg class="ic ${o.cls || ''}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${I[name] || I.empty}</svg>`;
}
export const ICONS = Object.keys(I);

/** The compass: a ring with a north tick, E/S/W ticks and a needle; the card turns, the N stays upright. */
export function compassSvg() {
  return `<svg class="ic rose" width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">` +
    `<g class="rose-card"><circle cx="20" cy="20" r="15" stroke-opacity=".55"/><path d="M35 20h-2.5M20 35v-2.5M5 20h2.5"/><path class="rose-north" d="M20 9.5l3.2 10.5H16.8z"/><path d="M16.8 20h6.4L20 30.5z" stroke-opacity=".6"/></g>` +
    `<text class="rose-n" x="20" y="12.5" text-anchor="middle" dominant-baseline="central">N</text></svg>`;
}
