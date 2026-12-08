// The painted-material shader layer, patched into MeshStandardMaterial with onBeforeCompile.
// Every feature is a #define chosen per material (and per quality level) so the text stays one
// template and programs are shared between materials with the same feature set:
//   detail + world tint/grime (always) · TC_POM parallax occlusion (atlas-aware, clamped to the cell)
//   with TC_POM_SHADOW soft self-shadowing · TC_TRI triplanar sampling (no UVs needed, no seams)
//   · TC_BLEND a second blended surface (the carved ground) · TC_WET clear-coat film from ORM alpha
//   · TC_ICE fresnel and coloured depth · TC_METAL painted metal catching the environment on edges
//   · TC_SHEEN soft fabric/fungus sheen and wrap light.
// Markers `// <tc:...-end>` follow each inlined chunk so later patches can anchor on them.
import * as THREE from 'three';

const C = THREE.ShaderChunk;

export const VERT_PARS = /* glsl */`
varying vec3 vTcWorld;
#ifdef TC_BLEND
attribute float aMix;
varying float vTcMix;
#endif
#ifdef TC_TRI
varying vec3 vTcTriP;
varying vec3 vTcTriN;
#endif
`;
export const VERT_MAIN = /* glsl */`
{
  vec4 tcWp = vec4( transformed, 1.0 );
  #ifdef USE_INSTANCING
    tcWp = instanceMatrix * tcWp;
  #endif
  tcWp = modelMatrix * tcWp;
  vTcWorld = tcWp.xyz;
  #ifdef TC_BLEND
    vTcMix = aMix;
  #endif
  #ifdef TC_TRI
  {
    // from the rest position (before any cutaway sink), so the texture never slides on the mesh
    vec4 tp = vec4( position, 1.0 );
    vec3 tn = normal;
    #ifdef USE_INSTANCING
      tp = instanceMatrix * tp;
      tn = mat3( instanceMatrix ) * tn;
    #endif
    vTcTriP = ( modelMatrix * tp ).xyz;
    vTcTriN = normalize( mat3( modelMatrix ) * tn );
  }
  #endif
}
`;

export const FRAG_PARS = /* glsl */`
varying vec3 vTcWorld;
#ifdef TC_TRI
varying vec3 vTcTriP;
varying vec3 vTcTriN;
#endif
uniform sampler2D tcDetail;
uniform vec2 tcDetailScale;
uniform vec4 tcDetailAmt;     // stroke, stipple, normal, unused
uniform vec3 tcWarm;
uniform vec3 tcCool;
uniform vec4 tcTint;          // value drift, hue drift, grime amount, world frequency
uniform vec3 tcGrime;
uniform vec4 tcPomA;          // atlas cols, rows, gutter fraction of a cell span, depth scale
uniform vec4 tcPomB;          // uv offset per unit depth (x, y), max steps, self-shadow strength
uniform vec4 tcTri;           // uv per world unit, sharpness, dominant-only (1) , unused
uniform vec4 tcFx;            // wet coat strength, ice amount, metal edge, sheen amount
uniform vec4 tcIceA;          // depth (uv), absorption, unused, unused
uniform vec3 tcIceDeep;
uniform vec3 tcSheenCol;
float tcHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float tcNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( tcHash( i ), tcHash( i + vec2( 1.0, 0.0 ) ), u.x ),
              mix( tcHash( i + vec2( 0.0, 1.0 ) ), tcHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
float tcFbm( vec2 p ) { return 0.6 * tcNoise( p ) + 0.3 * tcNoise( p * 2.07 + 17.1 ) + 0.1 * tcNoise( p * 4.3 + 3.7 ); }

// shared state written at the top of main and read by the inlined chunks
vec2 tcUvP;            // texture coordinate after parallax (or the plain one)
vec2 tcGx; vec2 tcGy;  // its screen derivatives, taken before parallax so mips stay stable
vec3 tcVt;             // view direction in tangent space (z toward the viewer)
vec3 tcFT; vec3 tcFB; vec3 tcFN;
float tcPomDepth;
float tcWet;
float tcIceM;
float tcBm;

#ifdef TC_ATLAS
vec2 tcCellLo; vec2 tcCellHi;
vec2 tcClampCell( vec2 uv ) { return clamp( uv, tcCellLo, tcCellHi ); }
#else
vec2 tcClampCell( vec2 uv ) { return uv; }
#endif

#ifdef TC_BLEND
uniform sampler2D tcMapB;
uniform sampler2D tcNormalB;
uniform sampler2D tcOrmB;
uniform vec4 tcBXf;           // cos, sin, scale against A, unused
varying float vTcMix;
#ifdef TC_EMIS_B
uniform sampler2D tcEmisB;
#endif
vec2 tcBuv( vec2 uv ) { return mat2( tcBXf.x, tcBXf.y, -tcBXf.y, tcBXf.x ) * uv * tcBXf.z + vec2( 0.37, 0.71 ); }
// B's tangent frame is rotated against A's: turn its normal back
vec3 tcBnorm( vec3 n ) { return vec3( mat2( tcBXf.x, -tcBXf.y, tcBXf.y, tcBXf.x ) * n.xy, n.z ); }
#endif

#ifdef TC_TRI
vec3 tcTriW; vec2 tcTriUx; vec2 tcTriUy; vec2 tcTriUz;
vec4 tcTriS( sampler2D s ) {
  #ifdef TC_TRI_ONE
    vec2 uv = tcTriW.x > 0.5 ? tcTriUx : ( tcTriW.y > 0.5 ? tcTriUy : tcTriUz );
    return texture2D( s, uv );
  #else
    return texture2D( s, tcTriUx ) * tcTriW.x + texture2D( s, tcTriUy ) * tcTriW.y + texture2D( s, tcTriUz ) * tcTriW.z;
  #endif
}
#ifdef TC_BLEND
vec4 tcTriSB( sampler2D s ) {
  #ifdef TC_TRI_ONE
    vec2 uv = tcTriW.x > 0.5 ? tcTriUx : ( tcTriW.y > 0.5 ? tcTriUy : tcTriUz );
    return texture2D( s, tcBuv( uv ) );
  #else
    return texture2D( s, tcBuv( tcTriUx ) ) * tcTriW.x + texture2D( s, tcBuv( tcTriUy ) ) * tcTriW.y + texture2D( s, tcBuv( tcTriUz ) ) * tcTriW.z;
  #endif
}
#endif
#endif

vec4 tcSampA( sampler2D s ) {
  #ifdef TC_TRI
    return tcTriS( s );
  #else
    return texture2D( s, tcUvP );
  #endif
}
#ifdef TC_BLEND
vec4 tcSampB( sampler2D s ) {
  #ifdef TC_TRI
    return tcTriSB( s );
  #else
    return texture2D( s, tcBuv( tcUvP ) );
  #endif
}
vec4 tcSampAB( sampler2D a, sampler2D b ) { return mix( tcSampA( a ), tcSampB( b ), tcBm ); }
#endif

#ifdef TC_POM_SHADOW
// soft self-shadow: march from the parallax hit toward the light through the height field
float tcPomShadowL( sampler2D nm, vec3 L ) {
  vec3 lt = vec3( dot( L, tcFT ), dot( L, tcFB ), dot( L, tcFN ) );
  if ( lt.z <= 0.02 ) return 1.0;
  vec2 dir = lt.xy / lt.z * tcPomB.xy;
  float d = tcPomDepth, occ = 0.0;
  const int N = 8;
  for ( int i = 1; i <= N; i ++ ) {
    float t = float( i ) / float( N );
    float rd = d * ( 1.0 - t );
    if ( rd <= 0.0 ) break;
    float sd = 1.0 - textureGrad( nm, tcClampCell( tcUvP + dir * d * t ), tcGx, tcGy ).a;
    occ = max( occ, ( rd - sd ) * ( 1.0 - t ) * 6.0 );
  }
  return 1.0 - clamp( occ, 0.0, 1.0 ) * tcPomB.w;
}
#endif
`;

// Runs at the top of main, before the colour map is read: texture coordinate, parallax, triplanar.
const FRAG_UV = /* glsl */`
tcUvP = vMapUv;
tcGx = dFdx( vMapUv ); tcGy = dFdy( vMapUv );
tcPomDepth = 0.0; tcWet = 0.0; tcIceM = 0.0; tcBm = 0.0;
tcVt = vec3( 0.0, 0.0, 1.0 );
#ifdef TC_ATLAS
{
  vec2 cid = floor( vMapUv * tcPomA.xy );
  tcCellLo = ( cid + tcPomA.z ) / tcPomA.xy;
  tcCellHi = ( cid + 1.0 - tcPomA.z ) / tcPomA.xy;
}
#endif
#if ( defined( TC_POM ) || defined( TC_ICE ) ) && ! defined( TC_TRI )
{
  vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
  vec3 N = normalize( vNormal ) * ( gl_FrontFacing ? 1.0 : - 1.0 );
  vec3 q1perp = cross( q1, N ), q0perp = cross( N, q0 );
  vec3 T = q1perp * tcGx.x + q0perp * tcGy.x;
  vec3 B = q1perp * tcGx.y + q0perp * tcGy.y;
  float det = max( dot( T, T ), dot( B, B ) );
  float sc = det == 0.0 ? 0.0 : inversesqrt( det );
  tcFT = normalize( T * sc + 1e-6 ); tcFB = normalize( B * sc + 1e-6 ); tcFN = N;
  vec3 V = normalize( vViewPosition );
  tcVt = vec3( dot( V, tcFT ), dot( V, tcFB ), dot( V, tcFN ) );
}
#endif
#if defined( TC_POM ) && ! defined( TC_TRI )
{
  // parallax occlusion: march down the height field (normal map alpha, 1 = top) along the view ray,
  // then refine between the last two layers; offsets never leave the atlas cell
  float vz = max( tcVt.z, 0.3 );
  vec2 P = - tcVt.xy / vz * tcPomB.xy;
  float steps = mix( tcPomB.z, max( 6.0, tcPomB.z * 0.35 ), vz );
  float dl = 1.0 / steps;
  vec2 duv = P * dl;
  vec2 uv = tcUvP;
  float d = 0.0;
  float hd = 1.0 - textureGrad( normalMap, uv, tcGx, tcGy ).a;
  float prevHd = hd, prevD = 0.0;
  for ( int i = 0; i < 48; i ++ ) {
    if ( float( i ) >= steps || d >= hd ) break;
    prevHd = hd; prevD = d;
    uv = tcClampCell( uv + duv );
    d += dl;
    hd = 1.0 - textureGrad( normalMap, uv, tcGx, tcGy ).a;
  }
  // binary refinement between the last two layers: without it the hit snaps to the layers and
  // gentle slopes show contour ripples in a close-up
  vec2 uvA = uv - duv, uvB = uv;
  float dA = prevD, dB = d;
  for ( int r = 0; r < 5; r ++ ) {
    vec2 uvM = tcClampCell( ( uvA + uvB ) * 0.5 );
    float dM = ( dA + dB ) * 0.5;
    float hM = 1.0 - textureGrad( normalMap, uvM, tcGx, tcGy ).a;
    if ( dM >= hM ) { uvB = uvM; dB = dM; } else { uvA = uvM; dA = dM; }
  }
  tcPomDepth = ( dA + dB ) * 0.5;
  tcUvP = tcClampCell( ( uvA + uvB ) * 0.5 );
}
#endif
#ifdef TC_TRI
{
  vec3 n = normalize( vTcTriN );
  vec3 w = pow( abs( n ), vec3( tcTri.y ) );
  w /= ( w.x + w.y + w.z );
  #ifdef TC_TRI_ONE
    w = ( w.x >= w.y && w.x >= w.z ) ? vec3( 1.0, 0.0, 0.0 ) : ( w.y >= w.z ? vec3( 0.0, 1.0, 0.0 ) : vec3( 0.0, 0.0, 1.0 ) );
  #endif
  tcTriW = w;
  vec3 p = vTcTriP * tcTri.x;
  tcTriUx = p.zy + vec2( 0.31, 0.17 );
  tcTriUy = p.xz + vec2( 0.53, 0.71 );
  tcTriUz = p.xy + vec2( 0.13, 0.43 );
  tcUvP = w.x > w.y && w.x > w.z ? tcTriUx : ( w.y > w.z ? tcTriUy : tcTriUz );
}
#endif
#define vMapUv tcUvP
#define vNormalMapUv tcUvP
#define vAoMapUv tcUvP
#define vRoughnessMapUv tcUvP
#define vMetalnessMapUv tcUvP
#define vEmissiveMapUv tcUvP
`;

// The colour map, then the painted detail, world drift, grime, wet darkening and ice depth.
const FRAG_MAP = /* glsl */`
#ifdef USE_MAP
#ifdef TC_BLEND
{
  vec4 sa = tcSampA( map ), sb = tcSampB( tcMapB );
  float lb = dot( sb.rgb, vec3( 0.33 ) ), la = dot( sa.rgb, vec3( 0.33 ) );
  // the broken surface takes over along its own pieces: raised bits first, recesses last
  tcBm = smoothstep( 0.32, 0.68, vTcMix + ( lb - la ) * 0.6 );
  diffuseColor *= mix( sa, sb, tcBm );
}
#else
  diffuseColor *= tcSampA( map );
#endif
#endif
#ifdef TC_POM
  // what the ray had to dig down to reach is in the joint's shadow (also hides the stretched
  // texels on steep joint walls)
  diffuseColor.rgb *= 1.0 - 0.75 * smoothstep( 0.15, 0.7, tcPomDepth ) * tcPomA.w;
#endif
// <tc:map-end>
#ifdef TC_ICE
{
  // looking into clear ice: what lies below the surface shows through, shifted along the view ray
  // and darkened toward the deep colour the longer the path through the ice
  vec4 ormI = tcSampA( roughnessMap );
  tcIceM = smoothstep( 0.42, 0.26, ormI.g ) * tcFx.y;
  if ( tcIceM > 0.001 ) {
    float vz = max( tcVt.z, 0.22 );
    vec2 off = - tcVt.xy / vz * tcIceA.x;
    vec3 below = textureGrad( map, tcClampCell( tcUvP + off ), tcGx * 2.0, tcGy * 2.0 ).rgb;
    float path = 1.0 / vz;
    vec3 absorb = exp( - tcIceA.y * path * ( vec3( 1.0 ) - tcIceDeep ) );
    vec3 deep = mix( tcIceDeep * 0.35, below * absorb, 0.65 );
    diffuseColor.rgb = mix( diffuseColor.rgb, deep, tcIceM * 0.55 );
  }
}
#endif
vec2 tcUv = tcUvP * tcDetailScale;
vec4 tcA = texture2D( tcDetail, tcUv );
vec4 tcB = texture2D( tcDetail, mat2( 0.8, -0.6, 0.6, 0.8 ) * tcUv * 0.43 + vec2( 0.31, 0.67 ) );
{
  float stroke = ( tcA.r - 0.5 ) * 0.65 + ( tcB.r - 0.5 ) * 0.5;
  float stip = ( tcA.g - 0.5 ) + ( tcB.g - 0.5 ) * 0.5;
  diffuseColor.rgb *= 1.0 + tcDetailAmt.x * stroke * 2.0 + tcDetailAmt.y * stip * 2.0;
  // world-space drift: walls (vertical) and floors both sample it, so lean y into the domain
  vec2 wp = vec2( vTcWorld.x + vTcWorld.y * 0.71, vTcWorld.z - vTcWorld.y * 0.53 ) * tcTint.w;
  float n1 = tcFbm( wp );
  float n2 = tcFbm( wp * 0.77 + vec2( 41.0, 7.0 ) );
  float n3 = tcFbm( wp * 1.9 + vec2( 3.0, 91.0 ) );
  diffuseColor.rgb *= 1.0 + tcTint.x * ( n1 - 0.5 ) * 2.4;
  diffuseColor.rgb *= mix( vec3( 1.0 ), mix( tcCool, tcWarm, smoothstep( 0.3, 0.7, n2 ) ), tcTint.y );
  float grime = smoothstep( 0.5, 0.8, n3 ) * tcTint.z;
  #ifdef USE_AOMAP
    grime *= 0.5 + 1.2 * ( 1.0 - tcSampA( aoMap ).r );
  #endif
  diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * tcGrime * 2.0, clamp( grime, 0.0, 1.0 ) );
}
`;

const FRAG_ROUGH = /* glsl */`
float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
{
  #ifdef TC_BLEND
    vec4 texelRoughness = tcSampAB( roughnessMap, tcOrmB );
  #else
    vec4 texelRoughness = tcSampA( roughnessMap );
  #endif
  roughnessFactor *= texelRoughness.g;
  #ifdef TC_WET
    // a film of water: darker paint, and the shine comes from the coat added after lighting
    tcWet = texelRoughness.a * tcFx.x;
    diffuseColor.rgb *= 1.0 - 0.22 * clamp( tcWet, 0.0, 1.0 );
    roughnessFactor = mix( roughnessFactor, 0.18, clamp( tcWet, 0.0, 1.0 ) * 0.45 );
  #endif
}
#endif
// <tc:rough-end>
`;
const FRAG_METAL = /* glsl */`
float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
  #ifdef TC_BLEND
    metalnessFactor *= tcSampAB( metalnessMap, tcOrmB ).b;
  #else
    metalnessFactor *= tcSampA( metalnessMap ).b;
  #endif
#endif
// <tc:metal-end>
`;
const FRAG_AO = C.aomap_fragment.replace('texture2D( aoMap, vAoMapUv ).r',
  `
  #ifdef TC_BLEND
    tcSampAB( aoMap, tcOrmB ).r
  #else
    tcSampA( aoMap ).r
  #endif
  `) + '\n// <tc:ao-end>\n';
const FRAG_EMIS = /* glsl */`
#ifdef USE_EMISSIVEMAP
  totalEmissiveRadiance *= tcSampA( emissiveMap ).rgb;
#endif
#if defined( TC_BLEND ) && defined( TC_EMIS_B )
  totalEmissiveRadiance *= tcSampB( tcEmisB ).rgb * tcBm;
#endif
// <tc:emissive-end>
`;

// Normal: tangent-space map (with the blended surface), or a triplanar world-space blend.
const FRAG_NORMAL = /* glsl */`
#if defined( TC_TRI ) && defined( USE_NORMALMAP_TANGENTSPACE )
{
  vec3 n = normalize( vTcTriN );
  #ifdef TC_BLEND
    vec3 tx = mix( texture2D( normalMap, tcTriUx ).xyz, texture2D( tcNormalB, tcBuv( tcTriUx ) ).xyz, tcBm ) * 2.0 - 1.0;
    vec3 ty = mix( texture2D( normalMap, tcTriUy ).xyz, texture2D( tcNormalB, tcBuv( tcTriUy ) ).xyz, tcBm ) * 2.0 - 1.0;
    vec3 tz = mix( texture2D( normalMap, tcTriUz ).xyz, texture2D( tcNormalB, tcBuv( tcTriUz ) ).xyz, tcBm ) * 2.0 - 1.0;
  #else
    vec3 tx = texture2D( normalMap, tcTriUx ).xyz * 2.0 - 1.0;
    vec3 ty = texture2D( normalMap, tcTriUy ).xyz * 2.0 - 1.0;
    vec3 tz = texture2D( normalMap, tcTriUz ).xyz * 2.0 - 1.0;
  #endif
  tx.xy *= normalScale; ty.xy *= normalScale; tz.xy *= normalScale;
  // whiteout blend: each projection's normal is added to the surface normal in its own plane
  tx = vec3( tx.xy + n.zy, abs( tx.z ) * n.x );
  ty = vec3( ty.xy + n.xz, abs( ty.z ) * n.y );
  tz = vec3( tz.xy + n.xy, abs( tz.z ) * n.z );
  vec3 wn = normalize( tx.zyx * tcTriW.x + ty.xzy * tcTriW.y + tz.xyz * tcTriW.z );
  normal = normalize( ( viewMatrix * vec4( wn, 0.0 ) ).xyz );
  #ifdef DOUBLE_SIDED
    normal *= faceDirection;
  #endif
}
#elif defined( USE_NORMALMAP_TANGENTSPACE )
{
  #ifdef TC_BLEND
    vec3 mapN = mix( texture2D( normalMap, tcUvP ).xyz * 2.0 - 1.0, tcBnorm( texture2D( tcNormalB, tcBuv( tcUvP ) ).xyz * 2.0 - 1.0 ), tcBm );
  #else
    vec3 mapN = texture2D( normalMap, tcUvP ).xyz * 2.0 - 1.0;
  #endif
  mapN.xy *= normalScale;
  normal = normalize( tbn * mapN );
  // painted brush ridges: a faint relief that catches a raking light
  vec2 dn = ( tcA.ba - 0.5 ) + ( tcB.ba - 0.5 ) * 0.6;
  normal = normalize( normal - ( tbn[ 0 ] * dn.x + tbn[ 1 ] * dn.y ) * tcDetailAmt.z );
}
#else
  #include <normal_fragment_maps>
#endif
// <tc:normal-end>
`;

// After all lights: wet coat, ice fresnel, metal edges, sheen. Runs before the light-map patch,
// so its falloff applies to these terms too.
const FRAG_LIGHTS_END = /* glsl */`
{
  vec3 tcV = normalize( vViewPosition );
  float tcFres = 1.0 - clamp( dot( normal, tcV ), 0.0, 1.0 );
  #if defined( TC_WET ) && defined( USE_ENVMAP )
  if ( tcWet > 0.002 ) {
    vec3 cn = normalize( mix( normal, nonPerturbedNormal, 0.7 ) );
    float f = 0.04 + 0.96 * pow( 1.0 - clamp( dot( cn, tcV ), 0.0, 1.0 ), 5.0 );
    reflectedLight.indirectSpecular += getIBLRadiance( tcV, cn, 0.07 ) * f * clamp( tcWet, 0.0, 1.0 ) * 1.6;
  }
  #endif
  #ifdef TC_ICE
    reflectedLight.indirectSpecular *= 1.0 + tcIceM * 2.2 * tcFres * tcFres * tcFres;
    #ifdef USE_ENVMAP
      reflectedLight.indirectSpecular += getIBLRadiance( tcV, normal, 0.12 ) * tcIceM * ( 0.02 + 0.5 * pow( tcFres, 4.0 ) );
    #endif
  #endif
  #ifdef TC_METAL
  {
    float mk = smoothstep( 0.15, 0.5, metalnessFactor );
    reflectedLight.indirectSpecular *= 1.0 + tcFx.z * mk * ( 0.3 + 2.5 * tcFres * tcFres );
  }
  #endif
  #ifdef TC_SHEEN
  {
    float sh = tcFx.w * pow( tcFres, 2.4 );
    reflectedLight.directDiffuse += reflectedLight.directDiffuse * sh * 1.6 * tcSheenCol;
    reflectedLight.indirectDiffuse += reflectedLight.indirectDiffuse * sh * 2.0 * tcSheenCol + diffuseColor.rgb * tcSheenCol * 0.04 * tcFx.w;
  }
  #endif
}
// <tc:lights-end>
`;

/** Insert the paint layer into a MeshStandardMaterial shader object. */
export function patchPaintShader(shader, defines) {
  const head = Object.entries(defines).filter(([, v]) => v !== false && v != null).map(([k, v]) => `#define ${k}${v === true ? '' : ' ' + v}`).join('\n');
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + head + '\n' + VERT_PARS)
    .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);
  let fs = shader.fragmentShader;
  fs = fs
    .replace('#include <common>', '#include <common>\n' + head + '\n' + FRAG_PARS)
    .replace('#include <map_fragment>', FRAG_UV + FRAG_MAP)
    .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
    .replace('#include <metalnessmap_fragment>', FRAG_METAL)
    // keep the tangent frame on the plain coordinate: parallax offsets would make it noisy
    .replace('#include <normal_fragment_begin>', '#undef vNormalMapUv\n#define vNormalMapUv vTcPlainUv\n#include <normal_fragment_begin>\n#undef vNormalMapUv\n#define vNormalMapUv tcUvP')
    .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
    .replace('#include <emissivemap_fragment>', FRAG_EMIS)
    .replace('#include <aomap_fragment>', FRAG_AO)
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_LIGHTS_END);
  if (defines.TC_POM_SHADOW) {
    fs = fs.replace('#include <lights_fragment_begin>', C.lights_fragment_begin.replace(
      'getDirectionalLightInfo( directionalLight, directLight );',
      'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= tcPomShadowL( normalMap, directLight.direction );'));
  }
  // the plain coordinate for the tangent frame: the varying itself, captured before the remap
  fs = fs.replace('tcUvP = vMapUv;\ntcGx', 'vec2 vTcPlainUv = vMapUv;\ntcUvP = vMapUv;\ntcGx');
  shader.fragmentShader = fs;
}
