"""Build the Tilecrawl dungeon-style example kit in Blender.

Run with Blender's Python module (pip install bpy==5.3.0) or Blender itself:
    python build_dungeon_kit.py <out_dir> [--no-render]
    blender -b -P build_dungeon_kit.py -- <out_dir>

Conventions (match the web build, so the layout code maps one to one):
    1 Blender metre = 1 inch on the table = 5 ft in the game. Z is up.
    A floor tile spans x,y in [-1, 1]; its walking surface is z = 0; its slab goes down to z = -0.5.
    A wall piece sits on the tile's +Y edge, inset inside the tile: y in [0.5, 1], x in [-1, 1], z in [0, 2].
    Rotate wall pieces in 90 degree steps about Z for the other edges.
    Props stand on z = 0 with their front facing -Y. Wall props have their back in the plane y = 0.
Every asset is built from real solids (individual stones, planks, straps), painted with a layered
procedural shader (base, brush mottling, drybrush on edges, wash in recesses), then baked to
albedo, roughness and normal maps so the exported glTF carries the painted look into Godot.
"""
import bpy, bmesh, math, random, os, sys
from mathutils import Vector, Matrix, Euler, noise

ARGS = [a for a in sys.argv[1:] if not a.endswith('.py')]
if '--' in ARGS: ARGS = ARGS[ARGS.index('--') + 1:]
OUT = os.path.abspath(ARGS[0] if ARGS and not ARGS[0].startswith('--') else 'blender/dungeon')
RENDER = '--no-render' not in ARGS
QUICK = '--quick' in ARGS
for sub in ('glb', 'textures', 'renders'):
    os.makedirs(os.path.join(OUT, sub), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'

def srgb(h, mul=1.0):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (lin[0] * mul, lin[1] * mul, lin[2] * mul, 1.0)

# Paint palette taken from the web build's dungeon recipe.
STONE = ['#5b5e64', '#55585d', '#60636a', '#585a60']
PICKED = ['#6b5a48', '#5d6248', '#4f5966', '#6a6258']
MORTAR = '#1f1e22'
WOOD = ['#6a4a30', '#5e4128', '#71502f', '#644529']
IRON = ['#3c3e43', '#36383c']
CLOTH = '#8a7a5a'
MATS = ['stone', 'wood_v', 'wood_h', 'iron', 'cloth']
M_STONE, M_WOODV, M_WOODH, M_IRON, M_CLOTH = range(5)

# ---------------------------------------------------------------- geometry helpers
class Builder:
    def __init__(self, seed):
        self.bm = bmesh.new()
        self.col = self.bm.verts.layers.float_color.new('Col')
        self.rng = random.Random(seed)

    def append(self, t, mat, tint, jitter=0.04):
        vmap = {}
        for v in t.verts:
            nv = self.bm.verts.new(v.co)
            j = 1 + (self.rng.random() - 0.5) * jitter
            nv[self.col] = (tint[0] * j, tint[1] * j, tint[2] * j, 1.0)
            vmap[v] = nv
        for f in t.faces:
            try:
                nf = self.bm.faces.new([vmap[v] for v in f.verts])
            except ValueError:
                continue
            nf.material_index = mat
            nf.smooth = True
        t.free()

    def block(self, size, loc, rot=(0, 0, 0), mat=M_STONE, tint=None, bevel=0.03, inset=0.04,
              chip=0.008, dome=0.004, segs=2, corner_chips=1, nose=None, detail=None):
        """A bevelled, slightly irregular solid: one stone, plank or strap."""
        rng = self.rng
        sx, sy, sz = size
        t = bmesh.new()
        bmesh.ops.create_cube(t, size=1.0)
        for v in t.verts:
            v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
        b = min(bevel, 0.42 * min(sx, sy, sz))
        if b > 0.002:
            bmesh.ops.bevel(t, geom=t.verts[:] + t.edges[:], offset=b, segments=segs, profile=0.7,
                            affect='EDGES', clamp_overlap=True)
        t.normal_update()
        big = [f for f in t.faces if max(abs(f.normal.x), abs(f.normal.y), abs(f.normal.z)) > 0.999]
        ins = min(inset, 0.3 * min(sx, sy, sz))
        if ins > 0.004 and big:
            bmesh.ops.inset_individual(t, faces=big, thickness=ins, depth=0.0, use_even_offset=True)
            t.normal_update()
            for f in big:
                d = dome * (0.5 + rng.random())
                for v in f.verts:
                    v.co += f.normal * d
            if detail is None:
                detail = mat == M_STONE and min(sx, sy, sz) > 0.1
            if detail:  # chisel the faces: subdivide and displace the flat interior with fractal noise
                es = list({e for f in big if f.is_valid for e in f.edges})
                bmesh.ops.subdivide_edges(t, edges=es, cuts=3, use_grid_fill=True)
                t.normal_update()
                off2 = Vector((rng.random() * 90, rng.random() * 90, rng.random() * 90))
                half = (sx / 2, sy / 2, sz / 2)
                for v in t.verts:
                    nn = v.normal
                    k = max(range(3), key=lambda a: abs(nn[a]))
                    if abs(nn[k]) < 0.9: continue
                    dmin = min(half[a] - abs(v.co[a]) for a in range(3) if a != k)
                    w = max(0.0, min(1.0, (dmin - b) / 0.06))
                    if w > 0:
                        v.co += nn * (noise.fractal(v.co * 6.0 + off2, 0.6, 2.0, 4) * 0.011 * w)
        off = Vector((rng.random() * 50, rng.random() * 50, rng.random() * 50))
        for v in t.verts:
            v.co += noise.noise_vector(v.co * 2.6 + off) * chip
        for _ in range(corner_chips):
            if rng.random() < 0.55:
                c = Vector((rng.choice((-1, 1)) * sx / 2, rng.choice((-1, 1)) * sy / 2, sz / 2))  # top corners only
                r = min(sx, sy, sz) * (0.25 + rng.random() * 0.25)
                for v in t.verts:
                    d = (v.co - c).length
                    if d < r:
                        v.co += (-c.normalized()) * (r - d) * 0.45
        if nose is not None:  # wear the top front edge (stair noses)
            for v in t.verts:
                if v.co.z > sz / 2 - 0.06 and v.co.y < -sy / 2 + 0.08:
                    v.co.z -= nose * (0.6 + 0.4 * rng.random()); v.co.y += nose * 0.5
        m = Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4()
        bmesh.ops.transform(t, matrix=m, verts=t.verts)
        self.append(t, mat, tint or srgb(rng.choice(STONE)))

    def cyl(self, r1, r2, depth, loc, rot=(0, 0, 0), segs=16, mat=M_IRON, tint=None, bevel=0.0):
        t = bmesh.new()
        bmesh.ops.create_cone(t, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
        if bevel > 0:
            ring = [e for e in t.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.5]
            bmesh.ops.bevel(t, geom=ring + list({v for e in ring for v in e.verts}), offset=bevel, segments=2, affect='EDGES', clamp_overlap=True)
        bmesh.ops.transform(t, matrix=Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4(), verts=t.verts)
        self.append(t, mat, tint or srgb(IRON[0]))

    def lathe(self, prof, loc, rot=(0, 0, 0), segs=24, mat=M_WOODV, tint=None, a0=0.0, a1=2 * math.pi, close=True):
        """Revolve (r, z) points about Z between angles a0..a1 (a closed shell if close)."""
        t = bmesh.new()
        n = segs if close else segs + 1
        rows = []
        for i in range(n):
            a = a0 + (a1 - a0) * i / segs
            rows.append([t.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in prof])
        for i in range(segs):
            A, B = rows[i], rows[(i + 1) % n] if close else rows[i + 1]
            for j in range(len(prof) - 1):
                try: t.faces.new((A[j], B[j], B[j + 1], A[j + 1]))
                except ValueError: pass
        bmesh.ops.recalc_face_normals(t, faces=t.faces[:])
        m = Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4()
        bmesh.ops.transform(t, matrix=m, verts=t.verts)
        self.append(t, mat, tint or srgb(self.rng.choice(WOOD)))

    def finish(self, name, coll):
        me = bpy.data.meshes.new(name)
        bmesh.ops.remove_doubles(self.bm, verts=self.bm.verts, dist=0.0002)
        self.bm.to_mesh(me); self.bm.free()
        for m in MATERIALS: me.materials.append(m)
        me.set_sharp_from_angle(angle=math.radians(48))
        ob = bpy.data.objects.new(name, me)
        coll.objects.link(ob)
        return ob

def course_heights(total, n, rng):
    hs = [1 + (rng.random() - 0.5) * 0.18 for _ in range(n)]
    s = sum(hs); return [h * total / s for h in hs]

def run(bld, x0, x1, z0, h, yc, depth, rng, lmin=0.45, lmax=0.85, gap=0.035, start=None, axis='x', tint_fn=None):
    """Lay one course of blocks between x0 and x1 (or along y when axis='y')."""
    x = x0 + gap / 2
    first = True
    while x < x1 - gap / 2 - 0.02:
        L = (start if (first and start) else lmin + rng.random() * (lmax - lmin))
        first = False
        if x1 - gap / 2 - (x + L) < 0.25: L = x1 - gap / 2 - x
        cx = x + L / 2
        d = depth + (rng.random() - 0.5) * 0.02
        yo = yc + (rng.random() - 0.5) * 0.02
        size, loc = ((L, d, h - gap), (cx, yo, z0 + h / 2)) if axis == 'x' else ((d, L, h - gap), (yo, cx, z0 + h / 2))
        tint = tint_fn() if tint_fn else None
        bld.block(size, loc, rot=(0, 0, (rng.random() - 0.5) * 0.012), tint=tint)
        x += L + gap

def stone_tint(rng, mul=1.0):
    m = mul * (0.86 + rng.random() * 0.26)
    return srgb(rng.choice(PICKED), m) if rng.random() < 0.22 else srgb(rng.choice(STONE), m)

def tile_base(bld, rng, top=-0.06, bottom=-0.5):
    """Slab under a tile: a hidden core faced on all four sides with two courses of stone."""
    bld.block((1.88, 1.88, top - bottom), (0, 0, (top + bottom) / 2), tint=srgb(MORTAR), bevel=0, inset=0, chip=0, corner_chips=0, dome=0, detail=False)
    hs = [(top - bottom) * 0.52, (top - bottom) * 0.48]
    for side in range(4):
        along_x = side < 2
        sgn = 1 if side % 2 == 0 else -1
        a0, a1 = (-1.0, 1.0) if along_x else (-0.94, 0.94)
        z = bottom
        for ci, h in enumerate(hs):
            x = a0 + (0.0 if ci == 0 else -0.2 * rng.random())
            x = max(x, a0)
            while x < a1 - 0.01:
                L = 0.38 + rng.random() * 0.42
                if a1 - (x + L) < 0.2: L = a1 - x
                c = x + L / 2
                size, loc = ((L - 0.03, 0.06, h - 0.025), (c, sgn * 0.97, z + h / 2)) if along_x else ((0.06, L - 0.03, h - 0.025), (sgn * 0.97, c, z + h / 2))
                bld.block(size, loc, tint=stone_tint(rng, 0.78), bevel=0.018, inset=0.0, dome=0, chip=0.006, detail=False)
                x += L
            z += h

# ---------------------------------------------------------------- materials
def mix(N, L, a, b, fac, blend='MIX'):
    m = N.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = blend
    if isinstance(fac, float): m.inputs[0].default_value = fac
    else: L.new(fac, m.inputs[0])
    for sock, v in ((m.inputs[6], a), (m.inputs[7], b)):
        if isinstance(v, tuple): sock.default_value = v
        else: L.new(v, sock)
    return m.outputs[2]

def maprange(N, L, src, a, b, c, d):
    m = N.new('ShaderNodeMapRange'); m.clamp = True
    L.new(src, m.inputs[0])
    for i, v in zip((1, 2, 3, 4), (a, b, c, d)): m.inputs[i].default_value = v
    return m.outputs[0]

def paint_material(name, kind):
    """Layered miniature paint: base tint, brush mottling, drybrush on edges, wash in recesses."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial'); bsdf = N.new('ShaderNodeBsdfPrincipled')
    L.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    co = N.new('ShaderNodeTexCoord').outputs['Object']
    base = N.new('ShaderNodeVertexColor'); base.layer_name = 'Col'
    geo = N.new('ShaderNodeNewGeometry')
    nz = N.new('ShaderNodeTexNoise'); L.new(co, nz.inputs['Vector'])
    nz.inputs['Scale'].default_value = 7.0; nz.inputs['Detail'].default_value = 8.0; nz.inputs['Roughness'].default_value = 0.62
    mott = maprange(N, L, nz.outputs['Fac'], 0.32, 0.68, 0.86, 1.1)
    col = mix(N, L, base.outputs['Color'], mott, 1.0, 'MULTIPLY')
    bump_src = nz.outputs['Fac']; bump_amt = 0.12
    if kind.startswith('wood'):
        wv = N.new('ShaderNodeTexWave'); L.new(co, wv.inputs['Vector'])
        wv.wave_type = 'BANDS'; wv.bands_direction = 'X' if kind == 'wood_v' else 'Z'
        wv.inputs['Scale'].default_value = 9.0; wv.inputs['Distortion'].default_value = 7.0
        wv.inputs['Detail'].default_value = 4.0; wv.inputs['Detail Scale'].default_value = 1.5
        col = mix(N, L, col, maprange(N, L, wv.outputs['Fac'], 0.0, 1.0, 0.72, 1.12), 1.0, 'MULTIPLY')
        bump_src = wv.outputs['Fac']; bump_amt = 0.18
    if kind == 'stone':  # tooled pits
        vo = N.new('ShaderNodeTexVoronoi'); L.new(co, vo.inputs['Vector']); vo.inputs['Scale'].default_value = 26.0
        pits = maprange(N, L, vo.outputs['Distance'], 0.02, 0.09, 0.0, 1.0)
        mb = N.new('ShaderNodeMath'); mb.operation = 'MULTIPLY'; L.new(nz.outputs['Fac'], mb.inputs[0]); L.new(pits, mb.inputs[1])
        ch = N.new('ShaderNodeTexWave'); L.new(co, ch.inputs['Vector']); ch.wave_type = 'BANDS'; ch.bands_direction = 'DIAGONAL'
        ch.inputs['Scale'].default_value = 34.0; ch.inputs['Distortion'].default_value = 3.0; ch.inputs['Detail'].default_value = 2.0
        chisel = maprange(N, L, ch.outputs['Fac'], 0.0, 1.0, 0.0, 0.3)
        ad = N.new('ShaderNodeMath'); ad.operation = 'ADD'; L.new(mb.outputs[0], ad.inputs[0]); L.new(chisel, ad.inputs[1])
        bump_src = ad.outputs[0]; bump_amt = 0.32
    # drybrush: light, streaky, only on convex edges
    hi = {'stone': '#c4bba8', 'wood_v': '#b08a5c', 'wood_h': '#b08a5c', 'iron': '#a8adb6', 'cloth': '#c9b88f'}[kind]
    edge = maprange(N, L, geo.outputs['Pointiness'], 0.535, 0.6, 0.0, 1.0)
    st = N.new('ShaderNodeTexNoise'); L.new(co, st.inputs['Vector']); st.inputs['Scale'].default_value = 22.0; st.inputs['Detail'].default_value = 3.0
    streak = maprange(N, L, st.outputs['Fac'], 0.38, 0.62, 0.25, 1.0)
    ef = N.new('ShaderNodeMath'); ef.operation = 'MULTIPLY'; L.new(edge, ef.inputs[0]); L.new(streak, ef.inputs[1])
    ef2 = N.new('ShaderNodeMath'); ef2.operation = 'MULTIPLY'; L.new(ef.outputs[0], ef2.inputs[0]); ef2.inputs[1].default_value = 0.6
    col = mix(N, L, col, srgb(hi), ef2.outputs[0])
    # wash: dark tinted pooling in recesses (ambient occlusion)
    ao = N.new('ShaderNodeAmbientOcclusion'); ao.samples = 16; ao.only_local = True; ao.inputs['Distance'].default_value = 0.14
    wash = maprange(N, L, ao.outputs['AO'], 0.25, 1.0, 0.85, 0.0)
    wc = {'stone': '#2b2a33', 'wood_v': '#2a1a10', 'wood_h': '#2a1a10', 'iron': '#5a2e16', 'cloth': '#3a2e1c'}[kind]
    col = mix(N, L, col, srgb(wc), wash)
    # grime toward the floor
    pos = N.new('ShaderNodeSeparateXYZ'); L.new(co, pos.inputs[0])
    gr = maprange(N, L, pos.outputs['Z'], -0.1, 0.35, 0.28, 0.0)
    col = mix(N, L, col, srgb('#2a241c'), gr)
    L.new(col, bsdf.inputs['Base Color'])
    rough = {'stone': 0.86, 'wood_v': 0.78, 'wood_h': 0.78, 'iron': 0.5, 'cloth': 0.92}[kind]
    rr = maprange(N, L, nz.outputs['Fac'], 0.3, 0.7, rough - 0.06, min(1.0, rough + 0.06))
    L.new(rr, bsdf.inputs['Roughness'])
    if kind == 'iron': bsdf.inputs['Metallic'].default_value = 0.35
    bump = N.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = bump_amt; bump.inputs['Distance'].default_value = 0.02
    L.new(bump_src, bump.inputs['Height']); L.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    m.use_fake_user = True
    return m

MATERIALS = [paint_material('paint_' + k, k) for k in MATS]

def flame_material():
    m = bpy.data.materials.new('flame'); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    bsdf = N.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (1.0, 0.45, 0.08, 1)
    bsdf.inputs['Emission Color'].default_value = (1.0, 0.42, 0.08, 1)
    bsdf.inputs['Emission Strength'].default_value = 14.0
    return m
FLAME = flame_material()

# ---------------------------------------------------------------- assets
KIT = bpy.data.collections.new('Dungeon kit'); scene.collection.children.link(KIT)

def new_coll(name):
    c = bpy.data.collections.new(name); KIT.children.link(c); return c

def floor_tile(name, seed, cracked=False):
    bld = Builder(seed); rng = bld.rng
    tile_base(bld, rng)
    for cx in (-0.5, 0.5):
        for cy in (-0.5, 0.5):
            lay = rng.choice(('whole', 'split2', 'split3', 'split2', 'split3'))
            S, g = 0.9, 0.035
            if lay == 'whole':
                rects = [(cx, cy, S, S)]
            elif lay == 'split2':
                if rng.random() < 0.5: rects = [(cx, cy - S / 4, S, S / 2 - g / 2), (cx, cy + S / 4, S, S / 2 - g / 2)]
                else: rects = [(cx - S / 4, cy, S / 2 - g / 2, S), (cx + S / 4, cy, S / 2 - g / 2, S)]
            else:
                h = S / 2 - g / 2
                rects = [(cx, cy - S / 4, S, h), (cx - S / 4, cy + S / 4, h, h), (cx + S / 4, cy + S / 4, h, h)]
            for (x, y, w, d) in rects:
                th = 0.15; top = (rng.random() - 0.5) * 0.02
                rot = ((rng.random() - 0.5) * 0.02, (rng.random() - 0.5) * 0.02, (rng.random() - 0.5) * 0.03)
                if cracked and w > 0.8 and d > 0.8:
                    cracked = False
                    bld.block((w * 0.55 - 0.012, d, th), (x - w * 0.225, y, top - th / 2), rot, tint=stone_tint(rng), dome=0.005)
                    bld.block((w * 0.45 - 0.012, d, th), (x + w * 0.275, y, top - th / 2 - 0.012), rot, tint=stone_tint(rng), dome=0.005)
                    continue
                bld.block((w, d, th), (x, y, top - th / 2), rot, tint=stone_tint(rng), dome=0.005, chip=0.008)
    return bld.finish(name, new_coll(name))

def wall_courses(bld, x0, x1, rng, top=1.78, n=4, y=0.75, depth=0.47, axis='x', start_offsets=None, heights=None):
    hs = heights or course_heights(top, n, rng)
    z = 0.0
    for i, h in enumerate(hs):
        st = start_offsets[i] if start_offsets else (0.3 + rng.random() * 0.4 if i % 2 else None)
        run(bld, x0, x1, z, h, y, depth, rng, start=st, axis=axis, tint_fn=lambda: stone_tint(rng))
        z += h
    return hs

def caps(bld, x0, x1, rng, z=1.78, y=0.75, axis='x'):
    x = x0 + 0.015
    while x < x1 - 0.03:
        L = 0.45 + rng.random() * 0.45
        if x1 - 0.015 - (x + L) < 0.22: L = x1 - 0.015 - x
        h = 0.19 + rng.random() * 0.06
        r = rng.random()
        if r < 0.07: h = 0.08            # missing cap, a low stub left
        rot = (0, 0, (rng.random() - 0.5) * (0.2 if r > 0.9 else 0.02))
        pieces = [(x, L)]
        if 0.07 <= r < 0.17 and L > 0.5:  # cracked in two
            pieces = [(x, L * 0.5 - 0.01), (x + L * 0.5 + 0.01, L * 0.5 - 0.01)]
        for px, pl in pieces:
            cx = px + pl / 2
            size, loc = ((pl, 0.55, h), (cx, y, z + h / 2)) if axis == 'x' else ((0.55, pl, h), (y, cx, z + h / 2))
            bld.block(size, loc, rot, tint=stone_tint(rng), bevel=0.035, dome=0.006)
        x += L + 0.03

def wall_core(bld, x0, x1, top=1.95, y=0.75, axis='x'):
    x0, x1 = x0 + 0.05, x1 - 0.05   # recessed behind the end stones
    size, loc = ((x1 - x0, 0.42, top), ((x0 + x1) / 2, y, top / 2)) if axis == 'x' else ((0.42, x1 - x0, top), (y, (x0 + x1) / 2, top / 2))
    bld.block(size, loc, tint=srgb(MORTAR), bevel=0.0, inset=0.0, chip=0.0, corner_chips=0, dome=0, detail=False)

def wall_straight(name, seed):
    bld = Builder(seed); rng = bld.rng
    wall_core(bld, -1, 1)
    wall_courses(bld, -1, 1, rng)
    caps(bld, -1, 1, rng)
    return bld.finish(name, new_coll(name))

def wall_corner(name, seed):
    """Walls on the tile's +Y and +X edges meeting in interlocking quoins."""
    bld = Builder(seed); rng = bld.rng
    hs = course_heights(1.78, 4, rng)
    wall_core(bld, -1, 1); wall_core(bld, -1, 0.53, axis='y')
    z = 0
    for i, h in enumerate(hs):
        if i % 2 == 0:
            bld.block((0.75 - 0.035, 0.5, h - 0.035), (0.625, 0.75, z + h / 2), tint=stone_tint(rng), bevel=0.05)
            run(bld, -1, 0.25, z, h, 0.75, 0.47, rng, tint_fn=lambda: stone_tint(rng))
            run(bld, -1, 0.5, z, h, 0.75, 0.47, rng, axis='y', tint_fn=lambda: stone_tint(rng))
        else:
            bld.block((0.5, 0.75 - 0.035, h - 0.035), (0.75, 0.625, z + h / 2), tint=stone_tint(rng), bevel=0.05)
            run(bld, -1, 0.5, z, h, 0.75, 0.47, rng, tint_fn=lambda: stone_tint(rng))
            run(bld, -1, 0.25, z, h, 0.75, 0.47, rng, axis='y', tint_fn=lambda: stone_tint(rng))
        z += h
    caps(bld, -1, 1, rng); caps(bld, -1, 0.5, rng, axis='y')
    return bld.finish(name, new_coll(name))

def wall_doorway(name, seed):
    bld = Builder(seed); rng = bld.rng
    W, H = 0.42, 1.42
    hs = [0.49, 0.47, 0.46, 0.36]
    wall_core(bld, -1, -W + 0.03); wall_core(bld, W - 0.03, 1)
    bld.block((2 * W, 0.42, 1.95 - H - 0.04), (0, 0.75, H + 0.04 + (1.95 - H - 0.04) / 2), tint=srgb(MORTAR), bevel=0, inset=0, chip=0, corner_chips=0, dome=0, detail=False)
    z = 0
    for i, h in enumerate(hs[:3]):
        run(bld, -1, -W, z, h, 0.75, 0.47, rng, start=(0.3 if i % 2 else None), tint_fn=lambda: stone_tint(rng))
        run(bld, W, 1, z, h, 0.75, 0.47, rng, start=(0.22 if i % 2 == 0 else 0.34), tint_fn=lambda: stone_tint(rng))
        z += h
    h = hs[3]
    run(bld, -1, -0.64, z, h, 0.75, 0.47, rng, tint_fn=lambda: stone_tint(rng))
    run(bld, 0.64, 1, z, h, 0.75, 0.47, rng, tint_fn=lambda: stone_tint(rng))
    lt = srgb('#5f6066')
    bld.block((0.5, 0.48, h - 0.03), (-0.37, 0.75, z + h / 2), tint=lt, bevel=0.05)
    bld.block((0.5, 0.48, h - 0.03), (0.37, 0.75, z + h / 2), tint=lt, bevel=0.05)
    bld.block((0.2, 0.53, h + 0.05), (0, 0.75, z + h / 2 + 0.01), tint=srgb('#666870'), bevel=0.04, dome=0.02)
    caps(bld, -1, 1, rng)
    # wooden door, iron straps and ring, set mid-wall
    planks = 5; pw = (2 * W - 0.03) / planks
    for i in range(planks):
        x = -W + 0.015 + pw * (i + 0.5)
        bld.block((pw - 0.012, 0.07, H - 0.03), (x, 0.75, (H - 0.03) / 2 + 0.01), mat=M_WOODV,
                  tint=srgb(rng.choice(WOOD)), bevel=0.012, inset=0.0, chip=0.004, dome=0, corner_chips=0)
    for zz in (0.3, 1.08):
        for yy in (0.705, 0.795):
            bld.block((2 * W - 0.05, 0.022, 0.075), (0, yy, zz), mat=M_IRON, tint=srgb(IRON[0]), bevel=0.008, inset=0, chip=0.003, dome=0, corner_chips=0)
            for k in range(6):
                bld.cyl(0.014, 0.012, 0.018, (-W + 0.07 + k * (2 * W - 0.14) / 5, yy + (0.012 if yy > 0.75 else -0.012), zz), rot=(math.pi / 2, 0, 0), segs=8)
    # ring pull on the room side (-Y)
    R, r = 0.07, 0.013
    bld.cyl(0.03, 0.03, 0.02, (0.26, 0.7, 0.72), rot=(math.pi / 2, 0, 0), segs=12)
    bld.lathe([(R + r * math.cos(a), r * math.sin(a)) for a in [2 * math.pi * k / 8 for k in range(9)]],
              (0.26, 0.69, 0.64), rot=(math.pi / 2, 0, 0), segs=20, mat=M_IRON, tint=srgb(IRON[1]))
    return bld.finish(name, new_coll(name))

def stairs(name, seed):
    """Four steps rising toward +Y: one elevation level (1 inch) over one tile, built as stacked courses."""
    bld = Builder(seed); rng = bld.rng
    tile_base(bld, rng)
    base = -0.06
    for i in range(4):
        y0 = -1 + 0.5 * i
        for k in range(i + 1):
            z0 = base if k == 0 else 0.25 * k
            z1 = 0.25 * (k + 1)
            tread = k == i
            x = -1 + 0.015 - (0.0 if (i + k) % 2 == 0 else 0.25)
            x = max(x, -0.985)
            while x < 0.98:
                L = 0.5 + rng.random() * 0.5
                if 0.985 - (x + L) < 0.3: L = 0.985 - x
                bld.block((L - 0.03, 0.5 - 0.02, z1 - z0 - 0.02), (x + L / 2, y0 + 0.25, (z0 + z1) / 2), tint=stone_tint(rng, 1.0 if tread else 0.9),
                          bevel=0.03, dome=0.004 if tread else 0.0, nose=0.025 if tread else None)
                x += L
    return bld.finish(name, new_coll(name))

def chest(name, seed):
    bld = Builder(seed); rng = bld.rng
    W, D, H = 0.94, 0.62, 0.42
    wood = lambda: srgb(rng.choice(WOOD))
    for i in range(3):  # front, back planks
        z = 0.04 + i * (H - 0.04) / 3 + (H - 0.04) / 6
        for yy in (-D / 2 + 0.025, D / 2 - 0.025):
            bld.block((W, 0.05, (H - 0.04) / 3 - 0.01), (0, yy, z), mat=M_WOODH, tint=wood(), bevel=0.012, inset=0, chip=0.004, dome=0, corner_chips=1)
        for xx in (-W / 2 + 0.025, W / 2 - 0.025):
            bld.block((0.05, D - 0.1, (H - 0.04) / 3 - 0.01), (xx, 0, z), mat=M_WOODH, tint=wood(), bevel=0.012, inset=0, chip=0.004, dome=0, corner_chips=0)
    bld.block((W - 0.06, D - 0.06, 0.04), (0, 0, 0.03), mat=M_WOODH, tint=wood(), bevel=0.01, inset=0, chip=0.003, dome=0, corner_chips=0)
    # domed lid of planks around an arc on the X axis
    R, cz, n = 0.31, H, 6
    for k in range(n):
        a = math.pi * (k + 0.5) / n
        y, z = -R * math.cos(a), cz + R * math.sin(a)
        bld.block((W + 0.02, 2 * R * math.sin(math.pi / (2 * n)) * 1.08, 0.05), (0, y, z), rot=(math.pi / 2 - a, 0, 0),
                  mat=M_WOODH, tint=wood(), bevel=0.01, inset=0, chip=0.004, dome=0, corner_chips=0)
    for xx in (-W / 2 + 0.01, W / 2 - 0.01):  # lid ends
        bld.lathe([(0.0, -0.022), (R * 0.97, -0.022), (R * 0.97, 0.022), (0.0, 0.022)], (xx, 0, cz), rot=(0, math.pi / 2, 0), segs=16,
                  a0=math.pi / 2, a1=3 * math.pi / 2, close=False, mat=M_WOODV, tint=wood())
    # iron bands over the lid and down the front and back
    for xx in (-W / 2 + 0.14, W / 2 - 0.14):
        for k in range(n):
            a = math.pi * (k + 0.5) / n
            y, z = -(R + 0.03) * math.cos(a), cz + (R + 0.03) * math.sin(a)
            bld.block((0.07, 2 * (R + 0.03) * math.sin(math.pi / (2 * n)) * 1.1, 0.016), (xx, y, z), rot=(math.pi / 2 - a, 0, 0),
                      mat=M_IRON, tint=srgb(IRON[0]), bevel=0.005, inset=0, chip=0.002, dome=0, corner_chips=0)
        for yy in (-D / 2 - 0.006, D / 2 + 0.006):
            bld.block((0.07, 0.016, H - 0.02), (xx, yy, H / 2), mat=M_IRON, tint=srgb(IRON[0]), bevel=0.005, inset=0, chip=0.002, dome=0, corner_chips=0)
            for zz in (0.08, 0.22, 0.36):
                bld.cyl(0.012, 0.01, 0.016, (xx, yy + (-0.008 if yy < 0 else 0.008), zz), rot=(math.pi / 2, 0, 0), segs=8)
    # corner brackets and lock plate
    for xx in (-W / 2, W / 2):
        for yy in (-D / 2, D / 2):
            bld.block((0.06, 0.06, 0.1), (xx, yy, 0.06), mat=M_IRON, tint=srgb(IRON[1]), bevel=0.01, inset=0, chip=0.003, dome=0, corner_chips=0)
    bld.block((0.14, 0.02, 0.17), (0, -D / 2 - 0.008, H - 0.05), mat=M_IRON, tint=srgb('#4a4c52'), bevel=0.012, inset=0.0, chip=0.002, dome=0, corner_chips=0)
    bld.block((0.025, 0.012, 0.05), (0, -D / 2 - 0.02, H - 0.07), mat=M_IRON, tint=srgb('#121214'), bevel=0.003, inset=0, chip=0, dome=0, corner_chips=0)
    return bld.finish(name, new_coll(name))

def barrel(name, seed):
    bld = Builder(seed); rng = bld.rng
    H, Rm, Re, T, n = 0.96, 0.4, 0.33, 0.045, 16
    rz = lambda z: Re + (Rm - Re) * math.sin(math.pi * z / H)
    rows = 8
    for k in range(n):
        a0 = 2 * math.pi * k / n + 0.008; a1 = 2 * math.pi * (k + 1) / n - 0.008
        prof = [(rz(H * j / rows), H * j / rows) for j in range(rows + 1)]
        inner = [(r - T, z) for r, z in reversed(prof)]
        shape = prof + inner + [prof[0]]
        bld.lathe(shape, (0, 0, 0), segs=3, a0=a0, a1=a1, close=False, mat=M_WOODV, tint=srgb(rng.choice(WOOD), 0.92 + rng.random() * 0.16))
    for zc in (0.13, 0.3, H - 0.3, H - 0.13):
        z0, z1 = zc - 0.03, zc + 0.03
        band = [(rz(z0) + 0.006, z0), (rz(z1) + 0.006, z1), (rz(z1) + 0.022, z1), (rz(z0) + 0.022, z0), (rz(z0) + 0.006, z0)]
        bld.lathe(band, (0, 0, 0), segs=40, mat=M_IRON, tint=srgb(IRON[0]))
    bld.cyl(Re - T + 0.01, Re - T + 0.01, 0.04, (0, 0, H - 0.06), segs=32, mat=M_WOODH, tint=srgb(WOOD[2]))
    bld.cyl(Re - T + 0.01, Re - T + 0.01, 0.04, (0, 0, 0.06), segs=32, mat=M_WOODH, tint=srgb(WOOD[1]))
    rl = Re - T + 0.01
    for k in range(4):  # seams between the lid boards, clipped to the lid's circle
        xk = -0.21 + k * 0.14
        half = math.sqrt(max(rl * rl - xk * xk, 0.0)) * 0.92
        bld.block((0.008, 2 * half, 0.006), (xk, 0, H - 0.038), mat=M_WOODH, tint=srgb('#2a1c12'), bevel=0, inset=0, chip=0, dome=0, corner_chips=0, detail=False)
    return bld.finish(name, new_coll(name))

def torch_sconce(name, seed):
    """Wall mounted: back plate in the plane y = 0, front toward -Y, origin at the plate's base."""
    bld = Builder(seed); rng = bld.rng
    bld.block((0.18, 0.04, 0.32), (0, -0.02, 0.16), mat=M_IRON, tint=srgb(IRON[0]), bevel=0.012, inset=0.02, chip=0.003, dome=0.004, corner_chips=0)
    for zz in (0.05, 0.27):
        bld.cyl(0.018, 0.014, 0.02, (0, -0.045, zz), rot=(math.pi / 2, 0, 0), segs=10)
    bld.block((0.04, 0.2, 0.035), (0, -0.12, 0.12), rot=(0.55, 0, 0), mat=M_IRON, tint=srgb(IRON[1]), bevel=0.008, inset=0, chip=0.002, dome=0, corner_chips=0)
    cup = [(0.0, 0.0), (0.05, 0.0), (0.075, 0.07), (0.065, 0.07), (0.042, 0.012), (0.0, 0.012)]
    bld.lathe(cup, (0, -0.2, 0.17), segs=16, mat=M_IRON, tint=srgb(IRON[0]))
    tl = 0.32; tilt = (tl, 0, 0)
    B = Vector((0, -0.2, 0.17)); U = Vector((0, -math.sin(tl), math.cos(tl)))
    bld.cyl(0.026, 0.032, 0.36, tuple(B + U * 0.18), rot=tilt, segs=12, mat=M_WOODV, tint=srgb(WOOD[0]))
    bld.cyl(0.044, 0.052, 0.1, tuple(B + U * 0.34), rot=tilt, segs=14, mat=M_CLOTH, tint=srgb(CLOTH))
    ob = bld.finish(name, new_coll(name))
    # the flame stays a separate emissive object (not baked)
    t = bmesh.new(); bmesh.ops.create_uvsphere(t, u_segments=24, v_segments=16, radius=0.06)
    for v in t.verts:
        z = v.co.z / 0.06
        v.co.z *= 2.4
        if z > 0: v.co.x *= (1 - z) ** 1.3 + 0.08; v.co.y *= (1 - z) ** 1.3 + 0.08
        v.co += noise.noise_vector(v.co * 18) * 0.008
    me = bpy.data.meshes.new(name + '_flame'); t.to_mesh(me); t.free()
    me.materials.append(FLAME)
    for p in me.polygons: p.use_smooth = True
    fl = bpy.data.objects.new(name + '_flame', me); fl.location = tuple(B + U * 0.5); fl.rotation_euler = tilt
    ob.users_collection[0].objects.link(fl); fl.parent = ob
    li = bpy.data.lights.new(name + '_light', 'POINT'); li.energy = 18.0; li.color = (1.0, 0.62, 0.3); li.shadow_soft_size = 0.05
    lo = bpy.data.objects.new(name + '_light', li); lo.location = tuple(B + U * 0.62 + Vector((0, -0.05, 0)))
    ob.users_collection[0].objects.link(lo); lo.parent = ob
    return ob

# ---------------------------------------------------------------- bake and export
def bake(ob, res):
    vl = bpy.context.view_layer
    for o in vl.objects: o.select_set(False)
    ob.select_set(True); vl.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.006, area_weight=0.0, correct_aspect=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'
    scene.render.bake.margin = 6; scene.render.bake.use_clear = True; scene.render.bake.target = 'IMAGE_TEXTURES'
    # every asset is built at the origin: hide the others so they cannot darken this bake
    hidden = [o for o in scene.objects if o is not ob and o.type == 'MESH' and not o.hide_render]
    for o in hidden: o.hide_render = True
    imgs = {}
    for kind, cs in (('albedo', 'sRGB'), ('roughness', 'Non-Color'), ('normal', 'Non-Color')):
        img = bpy.data.images.new(f'{ob.name}_{kind}', res, res, alpha=False)
        img.colorspace_settings.name = cs
        imgs[kind] = img
    nodes = []
    used = {p.material_index for p in ob.data.polygons}
    for i, m in enumerate(ob.data.materials):
        n = m.node_tree.nodes.new('ShaderNodeTexImage'); nodes.append((m, n))
        m.node_tree.nodes.active = n
    def run_bake(kind, btype, samples, **kw):
        for m, n in nodes: n.image = imgs[kind]
        scene.cycles.samples = samples
        bpy.ops.object.bake(type=btype, **kw)
        p = os.path.join(OUT, 'textures', f'{ob.name}_{kind}.png')
        imgs[kind].filepath_raw = p; imgs[kind].file_format = 'PNG'; imgs[kind].save(); imgs[kind].pack()
    run_bake('albedo', 'DIFFUSE', 8 if QUICK else 48, pass_filter={'COLOR'})
    run_bake('roughness', 'ROUGHNESS', 2)
    run_bake('normal', 'NORMAL', 4, normal_space='TANGENT')
    for m, n in nodes: m.node_tree.nodes.remove(n)
    for o in hidden: o.hide_render = False
    fm = bpy.data.materials.new(ob.name + '_baked'); fm.use_nodes = True
    N, L = fm.node_tree.nodes, fm.node_tree.links
    bsdf = N.get('Principled BSDF')
    ta = N.new('ShaderNodeTexImage'); ta.image = imgs['albedo']; L.new(ta.outputs['Color'], bsdf.inputs['Base Color'])
    tr = N.new('ShaderNodeTexImage'); tr.image = imgs['roughness']; L.new(tr.outputs['Color'], bsdf.inputs['Roughness'])
    tn = N.new('ShaderNodeTexImage'); tn.image = imgs['normal']
    nm = N.new('ShaderNodeNormalMap'); L.new(tn.outputs['Color'], nm.inputs['Color']); L.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Metallic'].default_value = 0.08 if M_IRON in used else 0.0
    ob.data.materials.clear(); ob.data.materials.append(fm)
    for p in ob.data.polygons: p.material_index = 0
    return fm

def export_glb(ob):
    vl = bpy.context.view_layer
    for o in vl.objects: o.select_set(False)
    ob.select_set(True)
    for c in ob.children: c.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'glb', ob.name + '.glb'), export_format='GLB',
                              use_selection=True, export_yup=True, export_apply=True, export_lights=True)

ASSETS = [
    ('dungeon_floor_a', lambda n: floor_tile(n, 11), 1024),
    ('dungeon_floor_b', lambda n: floor_tile(n, 23, cracked=True), 1024),
    ('dungeon_wall_straight', lambda n: wall_straight(n, 5), 1024),
    ('dungeon_wall_corner', lambda n: wall_corner(n, 8), 1024),
    ('dungeon_wall_doorway', lambda n: wall_doorway(n, 13), 1024),
    ('dungeon_stairs', lambda n: stairs(n, 17), 1024),
    ('dungeon_chest', lambda n: chest(n, 31), 512),
    ('dungeon_barrel', lambda n: barrel(n, 37), 512),
    ('dungeon_torch_sconce', lambda n: torch_sconce(n, 41), 256),
]
if QUICK: ASSETS = [(a, f, min(r, 256)) for a, f, r in ASSETS]

objs = {}
stats = []
for i, (name, fn, res) in enumerate(ASSETS):
    ob = fn(name)
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    bake(ob, res)
    export_glb(ob)
    objs[name] = ob
    stats.append((name, tris, res))
    print(f'[kit] {name}: {tris} triangles, {res}px maps', flush=True)

# lay the masters out in a row for browsing the .blend
for i, (name, _, _) in enumerate(ASSETS):
    objs[name].location = ((i % 5) * 3.0, -(i // 5) * 3.5, 0)

# ---------------------------------------------------------------- diorama: a 3 x 3 room assembled from the kit
DIO = bpy.data.collections.new('Diorama'); scene.collection.children.link(DIO)
def place(name, x, y, rz=0.0):
    src = objs[name]
    o = bpy.data.objects.new(name + '.dio', src.data); DIO.objects.link(o)
    o.location = (x, y, 0); o.rotation_euler = (0, 0, rz)
    for c in src.children:
        cc = bpy.data.objects.new(c.name + '.dio', c.data); DIO.objects.link(cc)
        cc.parent = o; cc.location = c.location; cc.rotation_euler = c.rotation_euler
    return o
OX, OY = 0.0, -12.0
for i in (-1, 0, 1):
    for j in (-1, 0, 1):
        place('dungeon_floor_b' if (i + j) % 2 else 'dungeon_floor_a', OX + 2 * i, OY + 2 * j, (i * 3 + j) % 4 * math.pi / 2)
place('dungeon_wall_corner', OX - 2, OY + 2, math.pi / 2)
place('dungeon_wall_doorway', OX, OY + 2)
place('dungeon_wall_corner', OX + 2, OY + 2)
place('dungeon_wall_straight', OX - 2, OY, math.pi / 2)
place('dungeon_wall_straight', OX + 2, OY, -math.pi / 2)
place('dungeon_torch_sconce', OX - 0.85, OY + 2.5).rotation_euler = (0, 0, math.pi)
place('dungeon_torch_sconce', OX + 0.85, OY + 2.5).rotation_euler = (0, 0, math.pi)
place('dungeon_chest', OX + 1.6, OY + 1.95, math.pi + 0.08)
place('dungeon_barrel', OX - 2.35, OY + 2.2, 0.4)
place('dungeon_barrel', OX - 2.4, OY + 1.25, 1.9)
place('dungeon_barrel', OX - 1.55, OY + 2.25, 2.7)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'dungeon_kit.blend'), compress=True)
with open(os.path.join(OUT, 'stats.txt'), 'w') as f:
    for n, t, r in stats: f.write(f'{n}\t{t} tris\t{r}px\n')

# ---------------------------------------------------------------- preview renders
if RENDER:
    scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'
    scene.cycles.samples = 16 if QUICK else 96
    scene.cycles.use_denoising = True
    try: scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception: pass
    scene.render.resolution_x, scene.render.resolution_y = (640, 480) if QUICK else (1280, 960)
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
    world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
    bg = world.node_tree.nodes.get('Background'); bg.inputs['Color'].default_value = (0.012, 0.014, 0.02, 1); bg.inputs['Strength'].default_value = 1.0
    ground = bpy.data.objects.new('ground', bpy.data.meshes.new('ground'))
    gb = bmesh.new(); bmesh.ops.create_grid(gb, x_segments=1, y_segments=1, size=60); gb.to_mesh(ground.data); gb.free()
    gm = bpy.data.materials.new('ground'); gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.018, 0.016, 0.015, 1)
    gm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.95
    ground.data.materials.append(gm); scene.collection.objects.link(ground)
    sun = bpy.data.objects.new('key', bpy.data.lights.new('key', 'SUN')); scene.collection.objects.link(sun)
    sun.data.energy = 3.2; sun.data.color = (1.0, 0.9, 0.78); sun.data.angle = math.radians(3)
    rim = bpy.data.objects.new('rim', bpy.data.lights.new('rim', 'SUN')); scene.collection.objects.link(rim)
    rim.data.energy = 0.9; rim.data.color = (0.6, 0.72, 1.0); rim.data.angle = math.radians(8)
    fill = bpy.data.objects.new('fill', bpy.data.lights.new('fill', 'AREA')); scene.collection.objects.link(fill)
    fill.data.energy = 400; fill.data.size = 8; fill.data.color = (0.75, 0.82, 1.0)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.lens = 55

    def aim(obj, target, az, el, dist):
        a, e = math.radians(az), math.radians(el)
        d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        obj.location = Vector(target) + d * dist
        obj.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()

    def frame(objects, az=-32, el=32, pad=1.12):
        pts = []
        for o in objects:
            for oo in [o, *[c for c in o.children if c.type == 'MESH']]:
                for c in oo.bound_box: pts.append(oo.matrix_world @ Vector(c))
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        ctr = (lo + hi) / 2; rad = (hi - lo).length / 2
        fov = 2 * math.atan(18 / cam.data.lens)
        aim(cam, ctr, az, el, rad / math.sin(fov / 2) * pad * 0.82)
        ground.location.z = lo.z
        aim(sun, ctr, az - 58, 38, 10); aim(rim, ctr, az + 150, 22, 10); aim(fill, ctr, az + 70, 30, 9)

    def only(visible):
        for o in scene.objects:
            if o.type in ('MESH', 'LIGHT') and o.name not in ('ground',) and o.type != 'LIGHT' or o.name.endswith('_light') or o.name.endswith('_light.dio'):
                o.hide_render = o not in visible

    bpy.context.view_layer.update()
    for name, _, _ in ASSETS:
        ob = objs[name]
        vis = {ob, *ob.children}
        only(vis)
        frame([ob], az=(-40 if 'torch' in name else -32), el=(24 if name in ('dungeon_chest', 'dungeon_barrel', 'dungeon_torch_sconce') else 32))
        scene.render.filepath = os.path.join(OUT, 'renders', name + '.png')
        bpy.ops.render.render(write_still=True)
        print('[render]', name, flush=True)
    dio = set(DIO.objects)
    only(dio)
    frame([o for o in DIO.objects if 'floor' in o.name or 'wall' in o.name], az=-24, el=40, pad=0.95)
    scene.render.filepath = os.path.join(OUT, 'renders', 'diorama.png'); bpy.ops.render.render(write_still=True)
    frame([o for o in DIO.objects if 'floor' in o.name or 'wall' in o.name], az=-8, el=16, pad=0.62)
    scene.render.filepath = os.path.join(OUT, 'renders', 'diorama_low.png'); bpy.ops.render.render(write_still=True)
    print('[render] diorama', flush=True)
print('[kit] done', flush=True)
