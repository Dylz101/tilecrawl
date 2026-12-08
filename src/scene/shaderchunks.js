// Global shader-chunk patches installed once, before any program compiles.
//
// 1. Soft directional shadows (percentage-closer soft shadows) in place of three's fixed 17-tap PCF.
//    A blocker search estimates how far the caster is above the receiver; the filter widens with
//    that gap, so a post's shadow is crisp at its foot and soft at its tip. The disk is fixed (no
//    per-pixel rotation), so nothing crawls while the camera orbits. `shadowRadius` (light.shadow.radius)
//    is the light's size in shadow texels at the widest. Only SHADOWMAP_TYPE_PCF takes this path; the
//    low quality level uses PCF_SOFT and keeps three's own code. Point lights are untouched.
//
// 2. Bloom weight in alpha. Opaque lit materials write 1 + luminance(emissive) into alpha, unlit
//    (basic) materials 1 + luminance(colour). The bloom pass keys on alpha - 1, so painted highlights
//    under a bright lamp never glow, while flames, lava, crystals and glow plates do. Transparent
//    materials keep their real alpha (their blend needs it) and come out below 1: no bloom.
import * as THREE from 'three';

let installed = false;

const PCSS = /* glsl */`
		#if defined( SHADOWMAP_TYPE_PCF )

			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			// blocker search over the widest footprint
			float searchR = shadowRadius * 1.2;
			float blockSum = 0.0, blockN = 0.0;
			for ( int i = 0; i < 12; i ++ ) {
				float fi = float( i );
				float r = sqrt( ( fi + 0.5 ) / 12.0 );
				float a = fi * 2.39996323 + 0.7;
				vec2 o = vec2( cos( a ), sin( a ) ) * r * searchR * texelSize;
				float d = unpackRGBAToDepth( texture2D( shadowMap, shadowCoord.xy + o ) );
				if ( d < shadowCoord.z ) { blockSum += d; blockN += 1.0; }
			}
			if ( blockN < 0.5 ) {
				shadow = 1.0;
			} else {
				float avgB = blockSum / blockN;
				// depth is in the light's orthographic range (0..1 over tens of inches): the gap scales linearly
				float pen = clamp( ( shadowCoord.z - avgB ) * 90.0, 0.0, 1.0 );
				float filterR = mix( 1.0, shadowRadius, pen );
				float sum = 0.0;
				for ( int i = 0; i < 20; i ++ ) {
					float fi = float( i );
					float r = sqrt( ( fi + 0.5 ) / 20.0 );
					float a = fi * 2.39996323;
					vec2 o = vec2( cos( a ), sin( a ) ) * r * filterR * texelSize;
					sum += texture2DCompare( shadowMap, shadowCoord.xy + o, shadowCoord.z );
				}
				shadow = sum / 20.0;
			}

		#elif defined( SHADOWMAP_TYPE_PCF_SOFT )`;

export function installShaderChunks() {
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk;
  const sp = C.shadowmap_pars_fragment;
  const a = sp.indexOf('#if defined( SHADOWMAP_TYPE_PCF )');
  const b = sp.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )');
  // getShadow comes first in the chunk, so the first PCF branch is the directional/spot one
  if (a > 0 && b > a) C.shadowmap_pars_fragment = sp.slice(0, a) + PCSS.trim() + sp.slice(b + '#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'.length);
  else console.warn('tilecrawl: shadow chunk layout changed; soft shadows off');

  C.opaque_fragment = C.opaque_fragment.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', `gl_FragColor = vec4( outgoingLight, diffuseColor.a );
#ifdef OPAQUE
  #if defined( STANDARD ) || defined( PHONG ) || defined( LAMBERT ) || defined( TOON )
    gl_FragColor.a = 1.0 + dot( totalEmissiveRadiance, vec3( 0.2126, 0.7152, 0.0722 ) );
  #elif !defined( USE_ENVMAP ) && !defined( MATCAP )
    gl_FragColor.a = 1.0 + dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) );
  #endif
#endif`);
}
