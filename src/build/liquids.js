// Animated liquid surfaces: cheap fragment work on a flat quad per tile, driven by world position
// so neighbouring tiles join without seams. Each liquid reads in all three moods: water and sludge
// carry a faint self-light so they never vanish in the dark, lava is emissive, ice is a glossy sheet.
import * as THREE from 'three';
import { LIQ } from '../shared/dungeon.js';
import { patchLightmap, LIGHTMAP, setCausticMask } from '../scene/lightmap.js';

const NOISE = /* glsl */`
uniform float tcTime;
uniform sampler2D tcShore;
uniform vec4 tcShoreRect;
varying vec3 vLqWorld;
// 1 well inside a body of liquid, 0.5 on the bank line, falling to 0 over the bank
float lqShore( vec2 p ) { return texture2D( tcShore, ( p - tcShoreRect.xy ) * tcShoreRect.zw ).r; }
float lqHash( vec2 p ) { p = fract( p * vec2( 127.1, 311.7 ) ); p += dot( p, p + 19.19 ); return fract( p.x * p.y ); }
float lqNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( lqHash( i ), lqHash( i + vec2( 1, 0 ) ), u.x ), mix( lqHash( i + vec2( 0, 1 ) ), lqHash( i + vec2( 1, 1 ) ), u.x ), u.y );
}
// cellular distance plus a hash of the nearest cell (lava crust plates: which cells are crust)
vec3 lqCellId( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); float d1 = 8.0, d2 = 8.0, id = 0.0;
  for ( int y = -1; y <= 1; y++ ) for ( int x = -1; x <= 1; x++ ) {
    vec2 g = vec2( float( x ), float( y ) );
    vec2 o = vec2( lqHash( i + g ), lqHash( i + g + 31.7 ) );
    float d = length( g + o - f );
    if ( d < d1 ) { d2 = d1; d1 = d; id = lqHash( i + g + 7.3 ); } else if ( d < d2 ) d2 = d;
  }
  return vec3( d1, d2, id );
}
// expanding drip rings at scattered points (one candidate per 3 inch cell); xy = slope, z = ring
vec3 lqRipples( vec2 p, float t, float rate ) {
  vec3 o = vec3( 0.0 );
  for ( int L = 0; L < 2; L++ ) {
    vec2 q = p / 3.0 + float( L ) * vec2( 0.5, 0.37 );
    vec2 c = floor( q ), f = fract( q );
    float hs = lqHash( c + float( L ) * 9.0 );
    if ( hs > rate ) continue;
    vec2 at = vec2( lqHash( c + 1.3 ), lqHash( c + 4.1 ) ) * 0.6 + 0.2;
    float life = fract( t * ( 0.18 + 0.15 * hs ) + lqHash( c + 7.7 ) );
    vec2 dv = ( f - at ) * 3.0;
    float d = length( dv );
    float r = life * 1.1;
    float ring = exp( -pow( ( d - r ) / 0.05, 2.0 ) ) * ( 1.0 - life ) * ( 1.0 - life );
    o.xy += ( d > 1e-3 ? dv / d : vec2( 0.0 ) ) * ring * 0.35;
    o.z += ring;
  }
  return o;
}
float lqFbm( vec2 p ) { return 0.55 * lqNoise( p ) + 0.3 * lqNoise( p * 2.1 + 5.3 ) + 0.15 * lqNoise( p * 4.3 + 1.7 ); }
// cellular distance (for lava crust plates and ice cracks)
vec2 lqCell( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); float d1 = 8.0, d2 = 8.0;
  for ( int y = -1; y <= 1; y++ ) for ( int x = -1; x <= 1; x++ ) {
    vec2 g = vec2( float( x ), float( y ) );
    vec2 o = vec2( lqHash( i + g ), lqHash( i + g + 31.7 ) );
    float d = length( g + o - f );
    if ( d < d1 ) { d2 = d1; d1 = d; } else if ( d < d2 ) d2 = d;
  }
  return vec2( d1, d2 );
}
`;

const VERT = /* glsl */`
#include <worldpos_vertex>
vLqWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
#ifdef USE_INSTANCING
  vLqWorld = ( modelMatrix * instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
#endif
`;

// Each body sets: diffuseColor.rgb, roughnessFactor (via lqRough), lqN (world xz slope), lqEmit.
const BODY = {
  water: /* glsl */`
    vec2 p = vLqWorld.xz;
    float t = tcTime;
    float h1 = lqFbm( p * 1.3 + vec2( t * 0.18, t * 0.11 ) );
    float h2 = lqFbm( p * 2.7 - vec2( t * 0.13, -t * 0.21 ) );
    float e = 0.04;
    float hx = lqFbm( ( p + vec2( e, 0.0 ) ) * 1.3 + vec2( t * 0.18, t * 0.11 ) ) - h1;
    float hz = lqFbm( ( p + vec2( 0.0, e ) ) * 1.3 + vec2( t * 0.18, t * 0.11 ) ) - h1;
    lqN = vec2( hx, hz ) / e * 0.09 + ( vec2( h2 ) - 0.5 ) * 0.02;
    float sh = lqShore( p );
    vec3 rip = lqRipples( p, t, 0.22 );
    lqN += rip.xy;
    float deep = smoothstep( 0.55, 0.95, sh );
    vec3 shallow = vec3( 0.045, 0.085, 0.078 ), mid = vec3( 0.016, 0.04, 0.045 ), abyss = vec3( 0.004, 0.012, 0.016 );
    diffuseColor.rgb = mix( shallow, mix( mid, abyss, deep ), smoothstep( 0.0, 0.6, deep ) );
    diffuseColor.rgb *= 0.85 + 0.3 * h1;
    // dark wet line where the water meets the bank
    float bank = 1.0 - smoothstep( 0.5, 0.6, sh );
    diffuseColor.rgb *= 1.0 - 0.6 * bank;
    // soft broken foam just off the bank, drifting slowly
    float foam = smoothstep( 0.5, 0.56, sh ) * ( 1.0 - smoothstep( 0.56, 0.7, sh ) ) * smoothstep( 0.45, 0.75, lqFbm( p * 5.0 + vec2( t * 0.3, -t * 0.2 ) ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.32, 0.36, 0.34 ), foam * 0.55 + rip.z * 0.15 );
    // moving sparkle: tiny glints that come and go
    float sp = lqNoise( p * 17.0 + vec2( t * 0.7, -t * 0.5 ) ) * lqNoise( p * 23.0 - vec2( t * 0.4, t * 0.9 ) );
    float glint = smoothstep( 0.7, 0.86, sp );
    lqEmit = diffuseColor.rgb * 0.2 + vec3( 0.0, 0.004, 0.006 ) + glint * vec3( 0.16, 0.18, 0.19 );
    lqRough = 0.04 + 0.08 * h2 + foam * 0.4;
    diffuseColor.a = mix( 0.72, 0.96, deep );
  `,
  // Sewer sludge: a thick green-brown skin that drifts along the channel. The drift direction comes
  // from the shore mask (liquid continues along the channel's length; pools and junctions lie
  // still); two phase-shifted layers cross-fade so the texture stays bounded where speeds change. Scum streaks follow the flow and gather
  // at the kerbs; a few bubbles swell and pop at scattered, unaligned spots.
  sludge: /* glsl */`
    vec2 p = vLqWorld.xz;
    // drift velocity per tile from its neighbours (exact texel centres), blended between tile
    // centres: uniform along a straight run, so the skin slides without shearing
    vec2 vel = vec2( 0.0 ); float wsum = 1e-4;
    vec2 tc = floor( ( p - 1.0 ) * 0.5 ) * 2.0 + 1.0;
    vec2 tf = clamp( ( p - tc ) * 0.5, 0.0, 1.0 );
    for ( int k = 0; k < 4; k++ ) {
      vec2 o = vec2( float( k - ( k / 2 ) * 2 ), float( k / 2 ) );
      vec2 c = tc + o * 2.0;
      float lx = lqShore( c + vec2( 2.0, 0.0 ) ) + lqShore( c - vec2( 2.0, 0.0 ) );
      float lz = lqShore( c + vec2( 0.0, 2.0 ) ) + lqShore( c - vec2( 0.0, 2.0 ) );
      // only channel tiles drift (liquid on one axis only); cisterns and junctions lie still
      vec2 v = ( lz < 0.5 && lx > 0.5 ) ? vec2( 0.11, 0.0 ) : ( lx < 0.5 && lz > 0.5 ) ? vec2( 0.0, 0.11 ) : vec2( 0.0 );
      vec2 wk = mix( 1.0 - tf, tf, o );
      float wl = wk.x * wk.y * step( 0.5, lqShore( c ) );
      vel += v * wl; wsum += wl;
    }
    vel /= wsum;
    const float PER = 4.0;
    float ph0 = fract( tcTime / PER ), ph1 = fract( tcTime / PER + 0.5 );
    float wB = abs( ph0 * 2.0 - 1.0 );
    vec2 q0 = p - vel * ph0 * PER, q1 = p - vel * ph1 * PER + vec2( 3.7, 1.3 );
    // lumpy body: isotropic clots, so nothing reads as wood grain
    float b0 = lqFbm( q0 * 2.6 ), b1 = lqFbm( q1 * 2.6 );
    float body = mix( b0, b1, wB );
    // scum: drifting islands of pale froth plus fine specks (isotropic, so junctions do not swirl)
    vec2 s0 = q0 * 0.95, s1 = q1 * 0.95;
    float sc = mix( lqFbm( s0 * 1.4 + 11.0 ), lqFbm( s1 * 1.4 + 11.0 ), wB );
    float spk = mix( lqNoise( q0 * 4.5 + 2.0 ), lqNoise( q1 * 4.5 + 2.0 ), wB );
    float sh = lqShore( p );
    float bank = 1.0 - smoothstep( 0.52, 0.8, sh );
    float scum = smoothstep( 0.56, 0.68, sc + bank * 0.22 ) * ( 0.75 + 0.25 * spk ) + smoothstep( 0.82, 0.95, spk ) * 0.35;
    // bubbles at hashed points on a coarse lattice in each layer
    float bub = 0.0, bubN = 0.0;
    for ( int L = 0; L < 2; L++ ) {
      vec2 q = ( L == 0 ? q0 : q1 ) * 1.35;
      float wL = L == 0 ? 1.0 - wB : wB;
      vec2 c = floor( q ), f = fract( q );
      float hs = lqHash( c + float( L ) * 17.0 );
      if ( hs < 0.16 ) {
        vec2 o = vec2( lqHash( c + 3.1 ), lqHash( c + 7.7 ) ) * 0.6 + 0.2;
        float life = fract( tcTime * ( 0.09 + 0.08 * hs ) + lqHash( c + 5.3 ) );
        float r = 0.14 * smoothstep( 0.0, 0.8, life ) * ( 1.0 - step( 0.86, life ) ) * ( 0.6 + 0.8 * lqHash( c + 9.1 ) );
        float d = length( f - o ) / max( r, 1e-3 );
        float dome = r > 0.0 ? clamp( 1.0 - d * d, 0.0, 1.0 ) : 0.0;
        // a pale rim and a dark ring where the skin is stretched
        bub += wL * dome;
        bubN += wL * smoothstep( 0.75, 1.0, d ) * ( 1.0 - smoothstep( 1.0, 1.3, d ) ) * step( 0.001, r );
      }
    }
    float e = 0.06;
    float bx = mix( lqFbm( ( q0 + vec2( e, 0.0 ) ) * 2.6 ), lqFbm( ( q1 + vec2( e, 0.0 ) ) * 2.6 ), wB ) - body;
    float bz = mix( lqFbm( ( q0 + vec2( 0.0, e ) ) * 2.6 ), lqFbm( ( q1 + vec2( 0.0, e ) ) * 2.6 ), wB ) - body;
    lqN = vec2( bx, bz ) / e * 0.045;
    vec3 deep = vec3( 0.014, 0.017, 0.006 ), lump = vec3( 0.036, 0.034, 0.011 ), foam = vec3( 0.095, 0.075, 0.034 ), algae = vec3( 0.022, 0.04, 0.008 );
    vec3 col = mix( deep, lump, smoothstep( 0.35, 0.7, body ) );
    col = mix( col, algae, smoothstep( 0.55, 0.8, lqFbm( p * 0.6 + 4.0 ) ) * 0.6 );
    col = mix( col, foam, scum * 0.8 );
    col = mix( col, vec3( 0.08, 0.08, 0.035 ), clamp( bub, 0.0, 1.0 ) * 0.7 );
    col *= 1.0 - 0.35 * bubN;
    col *= 1.0 - 0.3 * bank * ( 1.0 - scum );
    diffuseColor.rgb = col;
    // only a faint self-light: in the dark the sludge shows as a dim green sheen with brighter scum
    lqEmit = col * 0.06 + vec3( 0.004, 0.009, 0.001 ) * ( 0.5 + scum ) + bub * vec3( 0.01, 0.018, 0.002 );
    lqRough = mix( 0.62, 0.9, scum ) - 0.25 * clamp( bub, 0.0, 1.0 );
  `,
  // Tomb pools: dark, still water in stone basins. Barely a ripple, a near-mirror surface and a
  // fine film of dust motes that drift very slowly.
  still: /* glsl */`
    vec2 p = vLqWorld.xz;
    float t = tcTime * 0.04;
    float h1 = lqFbm( p * 0.8 + vec2( t, t * 0.7 ) );
    float e = 0.05;
    float hx = lqFbm( ( p + vec2( e, 0.0 ) ) * 0.8 + vec2( t, t * 0.7 ) ) - h1;
    float hz = lqFbm( ( p + vec2( 0.0, e ) ) * 0.8 + vec2( t, t * 0.7 ) ) - h1;
    lqN = vec2( hx, hz ) / e * 0.012;
    float sh = lqShore( p );
    float deep = smoothstep( 0.55, 0.95, sh );
    vec3 col = mix( vec3( 0.018, 0.02, 0.017 ), vec3( 0.003, 0.006, 0.008 ), deep );
    float mote = smoothstep( 1.35, 1.5, lqNoise( p * 38.0 + vec2( t * 2.0, -t ) ) ) * smoothstep( 0.55, 0.8, lqNoise( p * 3.0 - vec2( t, t * 1.5 ) + 4.0 ) );
    float film = smoothstep( 0.55, 0.85, lqFbm( p * 0.45 - t * 0.5 ) ) * 0.5;
    col += vec3( 0.05, 0.042, 0.03 ) * ( mote * 0.8 + film * 0.2 );
    float bank = 1.0 - smoothstep( 0.5, 0.62, sh );
    col *= 1.0 - 0.5 * bank;
    diffuseColor.rgb = col;
    lqEmit = vec3( 0.001, 0.003, 0.004 ) + col * 0.08;
    lqRough = 0.62 + film * 0.1;
    // a single faint glint drifting slowly across the dark surface
    float gl = smoothstep( 0.82, 0.95, lqNoise( p * 2.2 + vec2( tcTime * 0.05, -tcTime * 0.03 ) ) ) * smoothstep( 0.6, 0.9, h1 );
    lqEmit += vec3( 0.012, 0.011, 0.009 ) * gl;
    diffuseColor.a = mix( 0.93, 0.99, deep );
  `,
  // Cave pools: dark, still water with a pale mineral rim and slow drifting motes.
  cavewater: /* glsl */`
    vec2 p = vLqWorld.xz;
    float t = tcTime * 0.05;
    float h1 = lqFbm( p * 1.1 + vec2( t, t * 0.6 ) );
    float e = 0.05;
    float hx = lqFbm( ( p + vec2( e, 0.0 ) ) * 1.1 + vec2( t, t * 0.6 ) ) - h1;
    float hz = lqFbm( ( p + vec2( 0.0, e ) ) * 1.1 + vec2( t, t * 0.6 ) ) - h1;
    lqN = vec2( hx, hz ) / e * 0.03;
    vec3 rip = lqRipples( p, tcTime, 0.35 );
    lqN += rip.xy;
    float sh = lqShore( p );
    float deep = smoothstep( 0.52, 0.95, sh );
    vec3 col = mix( vec3( 0.02, 0.035, 0.035 ), vec3( 0.003, 0.008, 0.011 ), smoothstep( 0.0, 1.0, deep + 0.35 ) );
    // pale calcite rim along the bank, broken up so it is not a ruled line
    float rim = ( 1.0 - smoothstep( 0.47, 0.51, sh ) ) * smoothstep( 0.3, 0.7, lqNoise( p * 6.0 ) );
    col = mix( col, vec3( 0.2, 0.2, 0.17 ), rim * 0.5 );
    float mote = smoothstep( 1.35, 1.5, lqNoise( p * 21.0 + vec2( t * 3.0, -t ) ) * lqNoise( p * 15.0 - vec2( t, t * 2.0 ) + 4.0 ) * 1.8 );
    col += vec3( 0.04, 0.045, 0.04 ) * mote;
    diffuseColor.rgb = col;
    lqEmit = col * 0.12 + vec3( 0.0, 0.004, 0.005 ) + mote * vec3( 0.03, 0.04, 0.04 );
    lqRough = 0.32 + 0.08 * h1 + rim * 0.4;
    diffuseColor.a = mix( 0.8, 0.97, deep );
  `,
  // Lava lake: dark crust plates drifting on vivid molten rock, bright seams around every plate.
  // Under the desk lamp the self-light drops and the molten albedo carries the colour, so the lake
  // stays a saturated orange-red instead of blowing out to peach (tcLmScale.y is the mood's glow
  // scale: about 0.1 under the lamp, 1 for torches and darkness).
  lava: /* glsl */`
    vec2 p = vLqWorld.xz;
    float t = tcTime * 0.1;
    float lampK = 1.0 - smoothstep( 0.15, 0.9, tcLmScale.y );
    vec2 flow = vec2( lqFbm( p * 0.45 + t * 0.6 ), lqFbm( p * 0.45 - t * 0.6 + 3.1 ) ) * 1.2;
    vec3 c = lqCellId( p * 0.95 + flow + vec2( t * 0.35, t * 0.12 ) );
    float edge = c.y - c.x;
    float heat = lqFbm( p * 2.1 + flow * 1.3 + tcTime * 0.07 );
    float pulse = 0.88 + 0.12 * sin( tcTime * 1.6 + heat * 6.0 );
    // about half the cells carry a crust plate, shrunk away from the cell edge so seams stay open
    // plates come and go slowly: a plate thins, splits along glowing cracks and sinks; another forms
    float life = 0.5 + 0.5 * sin( tcTime * 0.12 + c.z * 37.0 );
    float isCrust = step( 0.3 + 0.25 * life, c.z );
    vec2 cc = lqCell( p * 2.6 + c.z * 11.0 + flow * 0.5 );
    float crack = ( 1.0 - smoothstep( 0.0, 0.05 + 0.05 * life, cc.y - cc.x ) ) * smoothstep( 0.35, 0.9, life );
    float plate = isCrust * smoothstep( 0.05, 0.16, edge ) * smoothstep( 0.2, 0.5, lqFbm( p * 3.0 + c.z * 9.0 ) + 0.35 );
    float seam = 1.0 - smoothstep( 0.0, 0.07, edge );
    plate *= 1.0 - crack * 0.85;
    float hot = clamp( seam * 0.9 + smoothstep( 0.62, 0.82, heat ) * ( 1.0 - plate ) + crack * isCrust * 0.7, 0.0, 1.0 );
    vec3 crust = mix( vec3( 0.035, 0.022, 0.02 ), vec3( 0.11, 0.05, 0.03 ), heat * 0.6 );
    vec3 moltenA = mix( vec3( 0.62, 0.09, 0.012 ), vec3( 0.8, 0.26, 0.02 ), hot );
    diffuseColor.rgb = mix( moltenA * ( 0.12 + 0.88 * lampK ), crust, plate );
    vec3 emitM = mix( vec3( 0.62, 0.085, 0.006 ), vec3( 1.5, 0.5, 0.07 ), hot * hot );
    // plate rims smoulder a little; plate middles are cold
    vec3 emitC = vec3( 0.25, 0.035, 0.0 ) * ( 1.0 - smoothstep( 0.05, 0.25, edge ) ) * isCrust;
    lqEmit = mix( emitM, emitC, plate ) * pulse * mix( 1.0, 0.32, lampK );
    lqN = vec2( c.x - 0.5, c.y - 0.5 ) * plate * 0.3 + vec2( heat - 0.5 ) * 0.04;
    lqRough = mix( 0.7, 0.92, plate );
  `,
  // Frozen lake: clear blue ice with white fracture lines on the surface and older cracks and
  // bubbles seen deeper down (parallax by the view ray), frosted toward the shore.
  ice: /* glsl */`
    vec2 p = vLqWorld.xz;
    vec3 V = normalize( vLqWorld - cameraPosition );
    vec2 par = V.xz / max( -V.y, 0.25 );
    vec2 c = lqCell( p * 0.9 );
    vec2 c2 = lqCell( p * 2.6 + 7.0 );
    float crack = 1.0 - smoothstep( 0.0, 0.035, c.y - c.x );
    float fine = ( 1.0 - smoothstep( 0.0, 0.022, c2.y - c2.x ) ) * smoothstep( 0.35, 0.6, lqNoise( p * 1.7 ) );
    // deep layer, 0.35 inch down
    vec2 q = p + par * 0.35;
    vec2 cd = lqCell( q * 1.3 + 3.0 );
    float deepCrack = 1.0 - smoothstep( 0.0, 0.06, cd.y - cd.x );
    float bub = smoothstep( 0.82, 0.95, lqNoise( ( p + par * 0.2 ) * 14.0 ) );
    float cloud = lqFbm( q * 0.8 );
    float sh = lqShore( p );
    float depth = smoothstep( 0.5, 0.95, sh );
    vec3 col = mix( vec3( 0.2, 0.36, 0.46 ), vec3( 0.04, 0.12, 0.22 ), depth * ( 0.6 + 0.4 * cloud ) );
    col = mix( col, vec3( 0.32, 0.5, 0.6 ), deepCrack * 0.45 * depth );
    col += vec3( 0.25, 0.3, 0.32 ) * bub * 0.5;
    // frosted margin and white surface fractures
    float frost = 1.0 - smoothstep( 0.5, 0.72, sh + 0.12 * ( lqNoise( p * 5.0 ) - 0.5 ) );
    col = mix( col, vec3( 0.78, 0.86, 0.9 ), frost * 0.8 );
    col = mix( col, vec3( 0.88, 0.94, 0.97 ), clamp( crack * 0.9 + fine * 0.6, 0.0, 1.0 ) );
    // wind-blown snow dusting in soft drifts, polished bare ice between
    float dust = smoothstep( 0.62, 0.82, lqFbm( p * 0.55 + vec2( 3.0, 7.0 ) ) ) * smoothstep( 0.4, 0.8, lqNoise( p * 7.0 ) + 0.3 );
    col = mix( col, vec3( 0.85, 0.9, 0.95 ), dust * 0.55 );
    diffuseColor.rgb = col;
    lqN = vec2( lqNoise( p * 5.0 ) - 0.5, lqNoise( p * 5.0 + 9.0 ) - 0.5 ) * 0.05;
    lqEmit = col * 0.06 + vec3( 0.006, 0.014, 0.024 );
    lqRough = 0.06 + fine * 0.35 + crack * 0.4 + frost * 0.5 + dust * 0.5;
  `,
};

/** Shared time uniform per build; `shore` = { tex, rect } from makeShoreMask. */
export function createLiquidMaterials(time, shore = null) {
  const shoreU = { value: shore?.tex || null }, rectU = { value: shore?.rect || new THREE.Vector4(0, 0, 1, 1) };
  setCausticMask(shore);
  const make = (kind, opts) => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0, ...opts });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.tcTime = time;
      sh.uniforms.tcShore = shoreU; sh.uniforms.tcShoreRect = rectU;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLqWorld;')
        .replace('#include <worldpos_vertex>', VERT);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + NOISE)
        .replace('#include <color_fragment>', `#include <color_fragment>\nvec2 lqN = vec2( 0.0 ); vec3 lqEmit = vec3( 0.0 ); float lqRough = 0.2;\n{ ${BODY[kind]} }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = lqRough;')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 nw = normalize( vec3( -lqN.x, 1.0, -lqN.y ) );
  normal = normalize( ( viewMatrix * vec4( nw, 0.0 ) ).xyz );
}`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lqEmit;');
      patchLightmap(sh, 'vLqWorld', { caustic: kind === 'water' ? 0.35 : kind === 'cavewater' ? 0.25 : 0 });
    };
    m.customProgramCacheKey = () => 'tc-liquid-' + kind;
    m.name = 'liquid:' + kind;
    return m;
  };
  return {
    [LIQ.WATER]: make('water', { transparent: true, opacity: 0.86, depthWrite: false }),
    [LIQ.SLUDGE]: make('sludge', { envMapIntensity: 0.3 }),
    // the dim environment would mirror as a pale sky on a still surface: keep only a faint sheen
    still: make('still', { transparent: true, opacity: 0.92, depthWrite: false, envMapIntensity: 0.04 }),
    [LIQ.LAVA]: make('lava', { emissive: new THREE.Color(0, 0, 0) }),
    [LIQ.ICE]: make('ice', { transparent: true, opacity: 0.94 }),
    // dim reflections: a cave pool is dark, it should not mirror the bright room
    cave: make('cavewater', { transparent: true, opacity: 0.95, depthWrite: false, envMapIntensity: 0.25 }),
    chasm: makeChasmMaterial(shoreU, rectU, shore?.size || new THREE.Vector2(1, 1), time),
  };
}

// Chasm: the quad lies on the table under a chasm tile. The fragment follows the view ray down into
// the rock, tile by tile through the shore mask, until it leaves the chasm: there it shades the side
// wall it hit (strata, ice streaks, darkening with depth); a ray that falls too far reaches the
// blue-black abyss. So a chasm reads as a drop with walls going down, from any camera angle.
function makeChasmMaterial(shoreU, rectU, sizeU, time) {
  const m = new THREE.ShaderMaterial({
    uniforms: { tcShore: shoreU, tcShoreRect: rectU, tcGrid: { value: sizeU }, tcLmScale: LIGHTMAP.scale, tcTime: time || { value: 0 } },
    vertexShader: /* glsl */`
      varying vec3 vW;
      void main() {
        vec4 w = vec4( position, 1.0 );
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        w = modelMatrix * w;
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tcShore;
      uniform vec4 tcShoreRect;
      uniform vec2 tcGrid;
      uniform vec2 tcLmScale;
      uniform float tcTime;
      varying vec3 vW;
      float ch( vec2 t ) {
        if ( t.x < 0.0 || t.y < 0.0 || t.x >= tcGrid.x || t.y >= tcGrid.y ) return 0.0;
        return step( 0.5, texture2D( tcShore, ( t * 2.0 + 1.0 ) * tcShoreRect.zw ).g );
      }
      float h21( vec2 p ) { p = fract( p * vec2( 127.1, 311.7 ) ); p += dot( p, p + 19.19 ); return fract( p.x * p.y ); }
      float n21( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), f.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      void main() {
        vec3 V = normalize( vW - cameraPosition );
        vec2 d = V.xz;
        float dl = max( length( d ), 1e-4 );
        float slope = -V.y / dl;                 // depth gained per inch travelled across
        vec2 cell = floor( vW.xz / 2.0 );
        vec2 stp = sign( d );
        vec2 inv = 1.0 / max( abs( d / dl ), vec2( 1e-4 ) );
        vec2 nxt = ( cell + max( stp, 0.0 ) ) * 2.0;
        vec2 tM = abs( nxt - vW.xz ) * inv;
        vec2 tD = 2.0 * inv;
        float t = 0.0; float hit = 0.0; vec2 nrm = vec2( 0.0 );
        for ( int k = 0; k < 8; k++ ) {
          if ( tM.x < tM.y ) { t = tM.x; tM.x += tD.x; cell.x += stp.x; nrm = vec2( -stp.x, 0.0 ); }
          else { t = tM.y; tM.y += tD.y; cell.y += stp.y; nrm = vec2( 0.0, -stp.y ); }
          if ( ch( cell ) < 0.5 ) { hit = 1.0; break; }
          if ( t * slope > 9.0 ) break;
        }
        float depth = t * slope;
        vec3 abyss = vec3( 0.004, 0.008, 0.018 );
        float lampK = 1.0 - smoothstep( 0.15, 0.9, tcLmScale.y );
        vec3 col = abyss;
        if ( hit > 0.5 ) {
          vec2 hp = vW.xz + d / dl * t;
          float along = dot( hp, vec2( nrm.y, -nrm.x ) );
          float y = -depth;
          float strata = n21( vec2( along * 0.7, y * 3.0 ) ) * 0.6 + n21( vec2( along * 3.0, y * 9.0 ) ) * 0.4;
          float streak = smoothstep( 0.55, 0.8, n21( vec2( along * 4.0, y * 0.6 ) ) );
          vec3 rock = mix( vec3( 0.05, 0.075, 0.11 ), vec3( 0.12, 0.16, 0.21 ), strata );
          rock = mix( rock, vec3( 0.2, 0.36, 0.48 ), streak * 0.6 );
          // faces turned toward the light (the lamp is high in the south-west) read a little brighter
          float lit = 0.65 + 0.35 * dot( nrm, normalize( vec2( 0.55, 0.8 ) ) );
          float fall = exp( -depth * mix( 0.9, 0.55, lampK ) );
          col = mix( abyss, rock * lit * mix( 0.35, 0.75, lampK ), fall );
        }
        // slow mist drifting in the depths: thicker further down, lit faintly by the room above
        {
          vec2 mp = vW.xz + d / dl * min( t, 6.0 ) * 0.5;
          float mist = n21( mp * 0.6 + vec2( tcTime * 0.05, tcTime * 0.03 ) ) * 0.6 + n21( mp * 1.7 - vec2( tcTime * 0.08, 0.0 ) ) * 0.4;
          float mk = smoothstep( 0.8, 4.5, depth ) * smoothstep( 0.35, 0.8, mist ) * 0.5;
          col = mix( col, mix( vec3( 0.03, 0.045, 0.06 ), vec3( 0.16, 0.19, 0.23 ), lampK ), mk );
        }
        // a faint cold glimmer far below
        col += vec3( 0.0, 0.01, 0.025 ) * ( 1.0 - lampK ) * smoothstep( 0.6, 0.95, n21( vW.xz * 0.8 ) );
        gl_FragColor = vec4( col, 1.0 );
        #include <colorspace_fragment>
      }`,
  });
  m.name = 'liquid:chasm';
  return m;
}

/** One texel per tile: 1 for liquid (and bridges over it), 0 elsewhere; linear filtering makes the bank gradient. */
export function makeShoreMask(d) {
  const { w, h } = d;
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const k = d.kind[i];
    const v = k === 2 || k === 4 ? 255 : 0;
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255;
    // green marks chasm tiles for the chasm's interior-mapped drop
    data[i * 4 + 1] = v && d.liquid && d.liquid[i] === LIQ.CHASM ? 255 : 0;
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.flipY = false;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true;
  return { tex, rect: new THREE.Vector4(0, 0, 1 / (w * 2), 1 / (h * 2)), size: new THREE.Vector2(w, h) };
}

/** Light specs for glowing liquids: one per small cluster of lava tiles. */
export function liquidLights(parts, style) {
  const out = [];
  const lava = parts.filter(p => p.kind === 'basin' && p.liquid === LIQ.LAVA);
  const taken = new Set();
  for (const p of lava) {
    const key = `${p.tx >> 1},${p.ty >> 1}`;
    if (taken.has(key)) continue;
    taken.add(key);
    out.push({ x: p.tx * 2 + 1, y: p.y + 0.5, z: p.ty * 2 + 1, color: 0xff5a1a, intensity: 1.3, distance: 7, flicker: 0.3, kind: 'glow' });
  }
  return out;
}
