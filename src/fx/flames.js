// Animated flames (render engineer). The build's static flame meshes (named `flame:*`) are hidden and
// replaced by one instanced billboard per flame: layered scrolling noise, a white-hot core, licking
// tips and a soft warm halo, all additive. Each flame follows the flicker signal of its light in the
// pool (same formula and per-light phase as src/scene/lights.js), so light and fire pulse together.
// Additive blending also adds the flame's luminance to the alpha channel, which the bloom reads.
import * as THREE from 'three';

// same hash and flicker as the light pool
export const flameHash = i => { let h = (i + 1) * 2654435761 >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; return (h >>> 8) / 16777216 * 100; };

const VERT = /* glsl */`
attribute vec3 aPos;      // flame base centre (world)
attribute vec2 aSize;     // flame width, height (inches)
attribute vec4 aLight;    // flicker phase, flicker amount, intensity, light index
attribute vec3 aColor;
uniform float uTime;
uniform float uHalo;      // halo radius as a multiple of the flame height (0 = none)
uniform float uLift;      // vertical offset applied to every flame (cutaway lowering)
varying vec2 vUv;
varying vec2 vScale;      // quad half extents over flame half extents
varying float vFlick;
varying vec3 vColor;
varying float vSeed;
float flick( float t, float p ) {
  return 0.5 * sin( t * 7.3 + p ) + 0.3 * sin( t * 12.9 + p * 1.7 ) + 0.2 * sin( t * 3.1 + p * 2.3 ) * sin( t * 19.7 + p );
}
void main() {
  float f = 1.0 + aLight.y * 0.32 * flick( uTime, aLight.x );
  vFlick = f;
  vColor = aColor;
  vSeed = aLight.x;
  // quad: the flame occupies the middle; the halo extends past it
  float halo = max( uHalo, 0.0 );
  vec2 ext = vec2( aSize.x * 0.5 + aSize.y * halo, aSize.y * ( 0.5 + halo ) );
  vScale = ext / vec2( aSize.x * 0.5, aSize.y * 0.5 );
  vec3 centre = aPos + vec3( 0.0, aSize.y * 0.5 * ( 0.95 + 0.1 * f ) + uLift, 0.0 );
  vec4 mv = viewMatrix * vec4( centre, 1.0 );
  // flame axis = world up seen on screen; from straight above the flame turns into a round glow
  vec2 up = ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xy;
  float ul = length( up );
  vec2 ax = ul > 1e-3 ? up / ul : vec2( 0.0, 1.0 );
  vec2 side = vec2( ax.y, -ax.x );
  float tall = mix( 0.55, 1.0, clamp( ul * 1.3, 0.0, 1.0 ) );
  vUv = position.xy;   // -1..1
  mv.xy += side * position.x * ext.x + ax * position.y * ext.y * tall * f;
  // pull towards the camera so a torch flame is not cut by the wall it hangs on
  mv.xyz += normalize( -mv.xyz ) * min( 0.25, aSize.y );
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
uniform float uTime;
uniform float uGain;      // per mood: brighter in the dark
uniform float uHaloAmt;
varying vec2 vUv;
varying vec2 vScale;
varying float vFlick;
varying vec3 vColor;
varying float vSeed;
float h21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float n2( vec2 p ) { vec2 i = floor( p ), f = fract( p ); vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), u.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + vec2( 1, 1 ) ), u.x ), u.y ); }
float fbm( vec2 p ) { return 0.55 * n2( p ) + 0.3 * n2( p * 2.03 + 3.1 ) + 0.15 * n2( p * 4.1 + 7.7 ); }
void main() {
  // flame space: x -1..1 across the flame, y 0 (base) .. 1 (tip)
  vec2 q = vec2( vUv.x * vScale.x, ( vUv.y * vScale.y + 1.0 ) * 0.5 );
  float t = uTime;
  float s = vSeed;
  float y = q.y;
  float n = fbm( vec2( q.x * 1.6 + s, y * 2.2 - t * 3.2 ) );
  float n2v = fbm( vec2( q.x * 3.1 - s, y * 4.0 - t * 5.1 ) );
  // sway grows towards the tip
  float x = q.x + ( n - 0.5 ) * 0.9 * y + sin( t * 2.3 + s ) * 0.12 * y * y;
  float width = clamp( pow( max( 1.0 - y, 0.0 ), 0.75 ) * smoothstep( -0.08, 0.25, y ), 0.0, 1.0 );
  float d = abs( x ) / max( width, 1e-3 );
  float body = ( 1.0 - smoothstep( 0.45, 1.0, d + ( n2v - 0.5 ) * 0.7 ) ) * step( 0.0, y );
  body *= 1.0 - smoothstep( 0.55, 1.0, y + ( n2v - 0.5 ) * 0.45 );          // licking tips break up
  float core = ( 1.0 - smoothstep( 0.0, 0.55, d ) ) * ( 1.0 - smoothstep( 0.05, 0.6, y ) ) * step( 0.0, y );
  vec3 deep = vColor * vec3( 1.0, 0.45, 0.18 );
  vec3 mid = vColor * vec3( 1.1, 0.8, 0.45 );
  vec3 col = mix( deep, mid, smoothstep( 0.2, 0.8, body ) ) * body * 1.5 + vec3( 1.0, 0.9, 0.7 ) * core * 1.3;
  // halo: soft warm glow around the flame centre, outside the flame body
  vec2 hp = vec2( vUv.x * vScale.x * 0.5, ( q.y - 0.4 ) ) ;
  float r2 = dot( hp, hp ) / max( vScale.y * vScale.y * 0.25, 1e-3 );
  float halo = exp( -r2 * 5.0 ) * uHaloAmt;
  col += vColor * vec3( 1.0, 0.6, 0.3 ) * halo * 0.12;
  col *= vFlick * uGain;
  float a = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
  if ( a < 1e-4 ) discard;
  gl_FragColor = vec4( col, a );
}`;

export function createFlames() {
  const quad = new THREE.PlaneGeometry(2, 2);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index; geo.setAttribute('position', quad.getAttribute('position'));
  const U = {
    uTime: { value: 0 }, uHalo: { value: 0.9 }, uHaloAmt: { value: 1 }, uGain: { value: 1 }, uLift: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms: U,
    transparent: true, depthWrite: false, depthTest: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.name = 'fx:flames';
  mesh.userData.noShadow = true;
  mesh.visible = false;
  let hidden = [];
  let entries = [];   // { lightIndex, baseY }

  const api = {
    mesh, uniforms: U,
    get count() { return entries.length; },
    /** Find the build's flame meshes, hide them and place one effect flame on each instance. */
    setSource(build) {
      api.clear();
      if (!build) return;
      const lights = build.lights || [];
      const pos = [], size = [], light = [], color = [];
      const m = new THREE.Matrix4(), c = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), tmp = new THREE.Vector3(), col = new THREE.Color();
      build.group.updateMatrixWorld(true);
      build.group.traverse(o => {
        if (!o.isMesh || !/^flame:/.test(o.name || '')) return;
        o.geometry.computeBoundingBox();
        const bb = o.geometry.boundingBox;
        const n = o.isInstancedMesh ? o.count : 1;
        for (let i = 0; i < n; i++) {
          if (o.isInstancedMesh) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld);
          m.decompose(tmp, q, sc);
          c.set((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2).applyMatrix4(m);
          const hgt = (bb.max.y - bb.min.y) * sc.y, wid = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * Math.max(sc.x, sc.z);
          // nearest light drives this flame's flicker and colour
          let best = -1, bd = Infinity;
          for (let k = 0; k < lights.length; k++) {
            const L = lights[k]; if (L.kind !== 'flame') continue;
            const dd = (L.x - c.x) ** 2 + (L.y - c.y) ** 2 * 0.5 + (L.z - c.z) ** 2;
            if (dd < bd) { bd = dd; best = k; }
          }
          const L = best >= 0 ? lights[best] : null;
          if (L && (typeof L.color === 'number' || typeof L.color === 'string')) col.set(L.color); else col.setRGB(1, 0.7, 0.4);
          col.convertSRGBToLinear();
          pos.push(c.x, c.y, c.z);
          size.push(Math.max(0.1, wid * 1.5, hgt * 0.55), Math.max(0.18, hgt * 2.6));
          light.push(best >= 0 ? flameHash(best) : 0, L ? (L.flicker || 0) : 0.5, L ? L.intensity : 1, best);
          color.push(col.r, col.g, col.b);
          entries.push({ lightIndex: best, baseY: c.y, lightY: L ? L.y : 0 });
        }
        hidden.push(o); o.visible = false; o.userData.fxHidden = true;
      });
      if (!entries.length) return;
      geo.setAttribute('aPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 3));
      geo.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(size), 2));
      geo.setAttribute('aLight', new THREE.InstancedBufferAttribute(new Float32Array(light), 4));
      geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(color), 3));
      geo.instanceCount = entries.length;
      mesh.visible = true;
    },
    /** Follow wall lights lowered by the cutaway (current light list from the build). */
    follow(currentLights) {
      if (!entries.length || !currentLights) return;
      const a = geo.getAttribute('aPos');
      let changed = false;
      entries.forEach((e, k) => {
        if (e.lightIndex < 0) return;
        const L = currentLights[e.lightIndex];
        if (!L) return;
        const y = e.baseY + (L.y - e.lightY);
        if (a.getY(k) !== y) { a.setY(k, y); changed = true; }
      });
      if (changed) a.needsUpdate = true;
    },
    clear() {
      for (const o of hidden) { o.visible = true; delete o.userData.fxHidden; }
      hidden = []; entries = [];
      for (const k of ['aPos', 'aSize', 'aLight', 'aColor']) geo.deleteAttribute(k);
      geo.instanceCount = 0; mesh.visible = false;
    },
    dispose() { api.clear(); geo.dispose(); quad.dispose(); mat.dispose(); },
  };
  return api;
}
