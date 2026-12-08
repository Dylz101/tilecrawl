// Image-based lighting generated in code: a tiny room of unlit panels rendered into a cube and
// prefiltered with PMREM. The panels decide what metal, wet stone, ice and water reflect; matte
// paint barely sees them (high roughness plus low envMapIntensity on the paint materials).
import * as THREE from 'three';

const hex = h => new THREE.Color(h);

/**
 * Panel layouts per mood. Colours are linear-ish multipliers before the style tint; `i` is the
 * panel radiance. Positions are on a unit room (walls at +-1), y up.
 */
const LAYOUTS = {
  // soft studio: grey walls, a big warm key softbox overhead in the key direction, a cool strip
  // opposite and a dark warm floor
  lamp: {
    walls: [0.075, 0.08, 0.09], floor: [0.03, 0.026, 0.022], ceil: [0.11, 0.11, 0.12],
    panels: [
      { pos: [0.35, 0.98, 0.5], size: [1.1, 0.8], rot: [-Math.PI / 2, 0, 0], col: [1.0, 0.9, 0.76], i: 5.0 },     // key softbox
      { pos: [-0.98, 0.45, -0.4], size: [0.9, 0.5], rot: [0, Math.PI / 2, 0], col: [0.62, 0.74, 1.0], i: 1.6 },  // cool fill strip
      { pos: [0.2, 0.4, -0.98], size: [1.2, 0.25], rot: [0, 0, 0], col: [0.9, 0.92, 1.0], i: 1.1 },              // rim strip
    ],
  },
  // dim cool cave with a couple of low warm bounces where torches would be
  torch: {
    walls: [0.012, 0.016, 0.026], floor: [0.012, 0.009, 0.007], ceil: [0.006, 0.008, 0.014],
    panels: [
      { pos: [0.98, 0.15, 0.3], size: [0.35, 0.3], rot: [0, -Math.PI / 2, 0], col: [1.0, 0.62, 0.3], i: 1.6 },
      { pos: [-0.4, 0.1, 0.98], size: [0.3, 0.25], rot: [0, Math.PI, 0], col: [1.0, 0.6, 0.28], i: 1.2 },
      { pos: [0.0, 0.98, -0.2], size: [1.4, 1.0], rot: [-Math.PI / 2, 0, 0], col: [0.45, 0.58, 0.85], i: 0.28 },
    ],
  },
  // nearly black: a faint cool rim and the style glow welling up from below
  dark: {
    walls: [0.004, 0.005, 0.009], floor: [0.006, 0.005, 0.005], ceil: [0.002, 0.003, 0.005],
    panels: [
      { pos: [-0.6, 0.35, -0.98], size: [1.0, 0.3], rot: [0, 0, 0], col: [0.5, 0.62, 0.95], i: 0.55 },
      { pos: [0.0, -0.98, 0.0], size: [1.2, 1.2], rot: [Math.PI / 2, 0, 0], col: 'glow', i: 0.35 },
    ],
  },
};

// Style tint on the room (walls/ceiling) and the colour of glow panels.
const STYLE_ENV = {
  dungeon: { tint: [1.0, 0.98, 0.95], glow: 0xffae4a },
  cavern:  { tint: [0.92, 1.0, 0.95], glow: 0x8cf0a8 },
  sewer:   { tint: [0.95, 1.0, 0.86], glow: 0xb4f060 },
  lava:    { tint: [1.0, 0.82, 0.7], glow: 0xff5a14 },
  ice:     { tint: [0.82, 0.92, 1.1], glow: 0x86dcff },
  tomb:    { tint: [1.0, 0.9, 0.76], glow: 0x58e8d4 },
};

/** Builds and caches PMREM environments keyed by mood and style. */
export function createEnvironments(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const cache = new Map();

  function buildScene(mood, styleId) {
    const L = LAYOUTS[mood] || LAYOUTS.lamp;
    const S = STYLE_ENV[styleId] || STYLE_ENV.dungeon;
    const tint = new THREE.Color(S.tint[0], S.tint[1], S.tint[2]);
    const glow = hex(S.glow);
    const scene = new THREE.Scene();
    const geos = [], mats = [];
    const mk = (col) => { const m = new THREE.MeshBasicMaterial({ color: col, side: THREE.BackSide, toneMapped: false }); mats.push(m); return m; };
    // room: six faces so floor, walls and ceiling can differ
    const box = new THREE.BoxGeometry(2, 2, 2); geos.push(box);
    const wall = new THREE.Color(...L.walls).multiply(tint);
    const faceMats = [mk(wall), mk(wall), mk(new THREE.Color(...L.ceil).multiply(tint)), mk(new THREE.Color(...L.floor)), mk(wall), mk(wall.clone().multiplyScalar(0.85))];
    scene.add(new THREE.Mesh(box, faceMats));
    for (const p of L.panels) {
      const g = new THREE.PlaneGeometry(p.size[0], p.size[1]); geos.push(g);
      const c = p.col === 'glow' ? glow.clone() : new THREE.Color(...p.col);
      c.multiplyScalar(p.i);
      const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, toneMapped: false }); mats.push(m);
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(...p.pos); mesh.rotation.set(...p.rot);
      scene.add(mesh);
    }
    return { scene, dispose() { geos.forEach(g => g.dispose()); mats.forEach(m => m.dispose()); } };
  }

  return {
    /** PMREM texture for scene.environment (cached). */
    get(mood, styleId) {
      const key = `${mood}|${styleId}`;
      let t = cache.get(key);
      if (!t) {
        const s = buildScene(mood, styleId);
        t = pmrem.fromScene(s.scene, 0.02, 0.1, 10).texture;
        t.name = `tc-env:${key}`;
        s.dispose();
        cache.set(key, t);
      }
      return t;
    },
    dispose() { for (const t of cache.values()) t.dispose(); cache.clear(); pmrem.dispose(); },
  };
}
