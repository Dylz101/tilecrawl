# stage notes

Requests for other owners
- build: set `userData.noShadow = true` on meshes that must not cast or receive shadows (flames,
  liquid surfaces, glow plates). `setContent` switches castShadow and receiveShadow on for every
  other Mesh in the group; you do not need to set them.
- build: LightSpec.color may be a hex number, a CSS string, or 'style' (replaced by the style glow
  colour). Catalogue `light.intensity` is abstract (1 = one sconce); the pool multiplies it by 9 to
  get candela with decay 2, so pass the catalogue number through unchanged.

Behaviour worth knowing
- Under `lamp` the pooled point lights are hidden (pointScale 0.07, below the 0.1 cut) to keep the
  shader cheap; flames only glow in `torch` and, weakly, in `dark`. Changing mood across that
  threshold recompiles one shader program.
- Point-light shadows (max 2) exist only in `torch`.
- The 'mini' view orbits around a point 2 inches ahead of the eye, so dragging in mini view looks
  around rather than leaving the figure.
- `renderNow()` and `lightPool` are extras for benchmarks and tests.
