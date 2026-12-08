"""Render a full dungeon room built with the Tilecrawl dungeon kit.

    python build_dungeon_room.py <out_dir> [--quick]

A 16 x 12 inch hall (40 x 30 ft in the game): tall coursed walls, a door and an open archway into a
corridor, four pillars (one broken), a raised dais with an altar, braziers, banners, torches, props
and rubble. Geometry comes from kitlib. Materials here are render-only Cycles shaders: layered
stone, wood, iron and cloth with cavity grime, edge wear, dust, damp, moss and a light painterly
brush streak, so the look is modern without turning clean and generic.
Units: 1 Blender unit = 1 inch = 5 ft. Z is up. The room's open side faces -Y.
"""
import bpy, bmesh, math, random, os, sys
from mathutils import Vector, Euler, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib
from kitlib import (Builder, srgb, run, course_heights, stone_tint, caps, mix, maprange,
                    M_STONE, M_WOODV, M_WOODH, M_IRON, M_CLOTH, WOOD, IRON, MORTAR)

ARGS = [a for a in sys.argv[1:] if not a.endswith('.py')]
if '--' in ARGS: ARGS = ARGS[ARGS.index('--') + 1:]
OUT = os.path.abspath(ARGS[0] if ARGS and not ARGS[0].startswith('--') else 'blender/dungeon_room')
QUICK = '--quick' in ARGS
os.makedirs(os.path.join(OUT, 'renders'), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
ROOM = bpy.data.collections.new('Room'); scene.collection.children.link(ROOM)
RNG = random.Random(2024)

# ================================================================ materials
class G:
    """Tiny node-graph helper so the layered shaders below stay readable."""
    def __init__(self, name):
        self.m = bpy.data.materials.new(name); self.m.use_nodes = True
        self.N, self.L = self.m.node_tree.nodes, self.m.node_tree.links
        self.N.clear()
        self.out = self.N.new('ShaderNodeOutputMaterial')
        self.bsdf = self.N.new('ShaderNodeBsdfPrincipled')
        self.L.new(self.bsdf.outputs['BSDF'], self.out.inputs['Surface'])
        self.geo = self.N.new('ShaderNodeNewGeometry')
        self.P = self.geo.outputs['Position']
        self.sep = self.N.new('ShaderNodeSeparateXYZ'); self.L.new(self.P, self.sep.inputs[0])
        self.nsep = self.N.new('ShaderNodeSeparateXYZ'); self.L.new(self.geo.outputs['Normal'], self.nsep.inputs[0])
        self.z, self.nz = self.sep.outputs['Z'], self.nsep.outputs['Z']

    def put(self, sock, v):
        if isinstance(v, (int, float, tuple)): sock.default_value = v
        else: self.L.new(v, sock)

    def mapv(self, scale=(1, 1, 1), loc=(0, 0, 0), vec=None):
        n = self.N.new('ShaderNodeMapping'); self.L.new(vec or self.P, n.inputs['Vector'])
        n.inputs['Scale'].default_value = scale; n.inputs['Location'].default_value = loc
        return n.outputs['Vector']

    def noise(self, scale, detail=6.0, rough=0.55, vec=None, off=None):
        n = self.N.new('ShaderNodeTexNoise')
        v = vec or self.P
        if off is not None: v = self.mapv(loc=off, vec=v)
        self.L.new(v, n.inputs['Vector'])
        n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
        return n.outputs['Fac']

    def voronoi(self, scale, feature='F1', vec=None):
        n = self.N.new('ShaderNodeTexVoronoi'); n.feature = feature
        self.L.new(vec or self.P, n.inputs['Vector']); n.inputs['Scale'].default_value = scale
        return n.outputs['Distance']

    def wave(self, scale, direction='X', distortion=6.0, detail=4.0):
        n = self.N.new('ShaderNodeTexWave'); n.wave_type = 'BANDS'; n.bands_direction = direction
        self.L.new(self.P, n.inputs['Vector'])
        n.inputs['Scale'].default_value = scale; n.inputs['Distortion'].default_value = distortion
        n.inputs['Detail'].default_value = detail; n.inputs['Detail Scale'].default_value = 1.6
        return n.outputs['Fac']

    def mr(self, src, a, b, c, d):
        return maprange(self.N, self.L, src, a, b, c, d)

    def math(self, op, a, b=0.0, clamp=False):
        n = self.N.new('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
        self.put(n.inputs[0], a); self.put(n.inputs[1], b)
        return n.outputs[0]

    def mix(self, a, b, fac, blend='MIX'):
        return mix(self.N, self.L, a, b, fac, blend)

    def attr(self, name='Col'):
        n = self.N.new('ShaderNodeVertexColor'); n.layer_name = name
        return n.outputs['Color']

    def ao(self, dist, samples=8, local=False):
        n = self.N.new('ShaderNodeAmbientOcclusion'); n.samples = samples; n.only_local = local
        n.inputs['Distance'].default_value = dist
        return n.outputs['AO']

    def bump(self, height, strength, dist=0.02):
        n = self.N.new('ShaderNodeBump'); self.L.new(height, n.inputs['Height'])
        n.inputs['Strength'].default_value = strength; n.inputs['Distance'].default_value = dist
        self.L.new(n.outputs['Normal'], self.bsdf.inputs['Normal'])

    def edge(self, lo=0.53, hi=0.61, breakup=18.0):
        e = self.mr(self.geo.outputs['Pointiness'], lo, hi, 0.0, 1.0)
        return self.math('MULTIPLY', e, self.mr(self.noise(breakup, 3.0), 0.38, 0.62, 0.15, 1.0))


def stone_mat():
    g = G('room_stone')
    col = g.attr()
    # broad stains and cool patches that drift across the room, so no two stones match
    col = g.mix(col, srgb('#7a6a55'), g.mr(g.noise(0.8, 3.0, off=(3, 7, 1)), 0.58, 0.78, 0.0, 0.18))
    col = g.mix(col, srgb('#43526a'), g.mr(g.noise(1.1, 3.0, off=(11, 2, 5)), 0.5, 0.74, 0.0, 0.34))
    # value break-up inside each stone, and fine grain
    col = g.mix(col, g.mr(g.noise(5.0, 6.0), 0.3, 0.7, 0.84, 1.12), 1.0, 'MULTIPLY')
    col = g.mix(col, g.mr(g.noise(46.0, 2.0), 0.35, 0.65, 0.93, 1.05), 1.0, 'MULTIPLY')
    # painterly hint: soft vertical brush streaks, a few percent, never enough to read as a filter
    streak = g.noise(2.6, 2.0, vec=g.mapv(scale=(1.7, 1.7, 9.0)))
    col = g.mix(col, g.mr(streak, 0.3, 0.7, 0.93, 1.07), 1.0, 'MULTIPLY')
    # hairline cracks along cell edges, only in some places
    crack_line = g.mr(g.voronoi(3.4, 'DISTANCE_TO_EDGE'), 0.0, 0.022, 1.0, 0.0)
    crack = g.math('MULTIPLY', crack_line, g.mr(g.noise(1.3, 2.0, off=(5, 5, 5)), 0.56, 0.62, 0.0, 1.0))
    col = g.mix(col, srgb('#141317'), g.math('MULTIPLY', crack, 0.85))
    # contact grime and wash in recesses (scene-wide occlusion, so props and walls ground each other)
    ao = g.ao(0.34, samples=6)
    col = g.mix(col, srgb('#121116'), g.mr(ao, 0.35, 1.0, 0.92, 0.0))
    # moss in low, shaded places
    moss = g.math('MULTIPLY', g.mr(ao, 0.45, 0.95, 1.0, 0.0), g.mr(g.noise(2.1, 4.0, off=(1, 9, 3)), 0.52, 0.68, 0.0, 1.0))
    moss = g.math('MULTIPLY', moss, g.mr(g.z, 0.0, 1.1, 1.0, 0.0))
    col = g.mix(col, srgb('#3d4b2a'), g.math('MULTIPLY', moss, 0.75))
    # worn, lighter edges with broken highlights
    col = g.mix(col, srgb('#a3a39f'), g.math('MULTIPLY', g.edge(), 0.45))
    # dust settles on upward faces in patches
    dust = g.math('MULTIPLY', g.mr(g.nz, 0.72, 0.96, 0.0, 1.0), g.mr(g.noise(1.4, 4.0, off=(8, 1, 2)), 0.46, 0.72, 0.0, 1.0))
    col = g.mix(col, srgb('#7d7b77'), g.math('MULTIPLY', dust, 0.26))
    # damp creeping up the walls: darker and wetter
    walls = g.mr(g.math('ABSOLUTE', g.nz), 0.3, 0.6, 1.0, 0.0)
    damp = g.math('MULTIPLY', walls, g.math('MULTIPLY', g.mr(g.z, 0.0, 1.5, 1.0, 0.0),
                                             g.mr(g.noise(1.2, 3.0, vec=g.mapv(scale=(2.2, 2.2, 0.45))), 0.44, 0.68, 0.0, 1.0)))
    col = g.mix(col, g.mr(damp, 0.0, 1.0, 1.0, 0.62), 1.0, 'MULTIPLY')
    g.put(g.bsdf.inputs['Base Color'], col)
    rough = g.mr(g.noise(7.0, 4.0), 0.3, 0.7, 0.74, 0.94)
    g.put(g.bsdf.inputs['Roughness'], g.math('SUBTRACT', rough, g.math('MULTIPLY', damp, 0.5), clamp=True))
    pits = g.mr(g.voronoi(32.0), 0.02, 0.1, 0.0, 1.0)
    height = g.math('ADD', g.math('MULTIPLY', g.noise(9.0, 10.0, 0.6), 0.6), g.math('MULTIPLY', pits, 0.35))
    height = g.math('SUBTRACT', height, g.math('MULTIPLY', crack, 0.7))
    g.bump(height, 0.42, 0.025)
    return g.m


def wood_mat(name, direction):
    g = G(name)
    col = g.attr()
    grain = g.wave(7.0, direction, 8.0, 4.0)
    col = g.mix(col, g.mr(grain, 0.0, 1.0, 0.72, 1.14), 1.0, 'MULTIPLY')
    col = g.mix(col, g.mr(g.noise(28.0, 3.0), 0.35, 0.65, 0.9, 1.06), 1.0, 'MULTIPLY')
    col = g.mix(col, srgb('#b38f62'), g.math('MULTIPLY', g.edge(0.53, 0.6, 22.0), 0.45))
    col = g.mix(col, srgb('#1d130c'), g.mr(g.ao(0.2, samples=6), 0.35, 1.0, 0.8, 0.0))
    dust = g.math('MULTIPLY', g.mr(g.nz, 0.75, 0.96, 0.0, 1.0), g.mr(g.noise(2.0, 3.0), 0.5, 0.7, 0.0, 0.3))
    col = g.mix(col, srgb('#8a8070'), dust)
    g.put(g.bsdf.inputs['Base Color'], col)
    g.put(g.bsdf.inputs['Roughness'], g.mr(g.noise(9.0, 3.0), 0.3, 0.7, 0.62, 0.84))
    g.bump(g.math('ADD', g.math('MULTIPLY', grain, 0.5), g.math('MULTIPLY', g.noise(30.0, 4.0), 0.2)), 0.28, 0.02)
    return g.m


def iron_mat():
    g = G('room_iron')
    ao = g.ao(0.12, samples=6)
    rust = g.math('ADD', g.mr(g.noise(6.0, 5.0), 0.5, 0.66, 0.0, 1.0), g.mr(ao, 0.4, 0.95, 0.9, 0.0), clamp=True)
    col = g.mix(srgb('#2c2e33'), srgb('#6c3a1d'), g.math('MULTIPLY', rust, 0.85))
    col = g.mix(col, srgb('#8d5426'), g.math('MULTIPLY', g.mr(g.noise(14.0, 3.0), 0.55, 0.7, 0.0, 1.0), rust))
    col = g.mix(col, srgb('#8e9298'), g.math('MULTIPLY', g.edge(0.53, 0.6, 30.0), g.math('SUBTRACT', 1.0, rust, clamp=True)))
    g.put(g.bsdf.inputs['Base Color'], col)
    g.put(g.bsdf.inputs['Metallic'], g.mr(rust, 0.0, 1.0, 0.85, 0.08))
    g.put(g.bsdf.inputs['Roughness'], g.mr(rust, 0.0, 1.0, 0.42, 0.9))
    g.bump(g.math('ADD', g.math('MULTIPLY', g.noise(40.0, 4.0), 0.3), g.math('MULTIPLY', rust, 0.4)), 0.22, 0.01)
    return g.m


def cloth_mat():
    g = G('room_cloth')
    col = g.attr()
    weave = g.math('MULTIPLY', g.wave(160.0, 'X', 0.0, 0.0), g.wave(160.0, 'Z', 0.0, 0.0))
    col = g.mix(col, g.mr(weave, 0.0, 1.0, 0.86, 1.06), 1.0, 'MULTIPLY')
    col = g.mix(col, g.mr(g.noise(3.0, 4.0), 0.35, 0.7, 0.8, 1.08), 1.0, 'MULTIPLY')
    col = g.mix(col, srgb('#16110e'), g.mr(g.ao(0.12, samples=6), 0.4, 1.0, 0.7, 0.0))
    g.put(g.bsdf.inputs['Base Color'], col)
    g.put(g.bsdf.inputs['Roughness'], 0.93)
    g.put(g.bsdf.inputs['Sheen Weight'], 0.6)
    g.bump(weave, 0.12, 0.005)
    return g.m


def wax_mat():
    g = G('room_wax')
    g.put(g.bsdf.inputs['Base Color'], g.mix(srgb('#dccfb2'), srgb('#9a8a6c'), g.mr(g.z, 1.0, 1.4, 0.5, 0.0)))
    g.put(g.bsdf.inputs['Roughness'], 0.45)
    g.put(g.bsdf.inputs['Subsurface Weight'], 0.35)
    g.bsdf.inputs['Subsurface Radius'].default_value = (0.05, 0.03, 0.02)
    return g.m


def coal_mat():
    g = G('room_coal')
    hot = g.mr(g.noise(14.0, 4.0), 0.55, 0.72, 0.0, 1.0)
    g.put(g.bsdf.inputs['Base Color'], g.mix(srgb('#121010'), srgb('#3a1a0c'), hot))
    g.put(g.bsdf.inputs['Roughness'], 0.85)
    g.bsdf.inputs['Emission Color'].default_value = (1.0, 0.32, 0.06, 1.0)
    g.put(g.bsdf.inputs['Emission Strength'], g.math('MULTIPLY', hot, 9.0))
    return g.m


def water_mat():
    m = bpy.data.materials.new('room_puddle'); m.use_nodes = True
    N, L = m.node_tree.nodes, m.node_tree.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    tr = N.new('ShaderNodeBsdfTransparent')
    gl = N.new('ShaderNodeBsdfPrincipled')
    gl.inputs['Base Color'].default_value = (0.0, 0.0, 0.0, 1.0); gl.inputs['Roughness'].default_value = 0.03
    lw = N.new('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.4
    mx = N.new('ShaderNodeMixShader')
    L.new(maprange(N, L, lw.outputs['Fresnel'], 0.0, 1.0, 0.16, 1.0), mx.inputs[0])
    L.new(tr.outputs[0], mx.inputs[1]); L.new(gl.outputs[0], mx.inputs[2])
    L.new(mx.outputs[0], out.inputs['Surface'])
    return m


def ground_mat():
    g = G('room_ground')
    g.put(g.bsdf.inputs['Base Color'], g.mix(srgb('#0d0d0f'), srgb('#1a1916'), g.mr(g.noise(0.6, 4.0), 0.4, 0.7, 0.0, 1.0)))
    g.put(g.bsdf.inputs['Roughness'], 0.92)
    g.bump(g.noise(2.0, 8.0), 0.5, 0.05)
    return g.m


MATS = [stone_mat(), wood_mat('room_wood_v', 'X'), wood_mat('room_wood_h', 'Z'), iron_mat(), cloth_mat()]
FLAME = kitlib.flame_material()
_fb = FLAME.node_tree.nodes['Principled BSDF']
_fb.inputs['Emission Strength'].default_value = 9.0
_fb.inputs['Emission Color'].default_value = (1.0, 0.36, 0.06, 1.0)
WAX, COAL, WATER, GROUND = wax_mat(), coal_mat(), water_mat(), ground_mat()
kitlib.init(MATS, FLAME, lambda name: ROOM)

# ================================================================ geometry helpers
def link(ob):
    ROOM.objects.link(ob); return ob

def prism(bld, poly, y0, y1, mat=M_STONE, tint=None, bevel=0.025):
    """A stone cut to any outline in the XZ plane, extruded from y0 to y1."""
    t = bmesh.new()
    f0 = [t.verts.new((x, y0, z)) for x, z in poly]
    f1 = [t.verts.new((x, y1, z)) for x, z in poly]
    n = len(poly)
    t.faces.new(f0[::-1]); t.faces.new(f1)
    for i in range(n):
        j = (i + 1) % n
        t.faces.new((f0[i], f0[j], f1[j], f1[i]))
    bmesh.ops.recalc_face_normals(t, faces=t.faces[:])
    if bevel:
        bmesh.ops.bevel(t, geom=t.verts[:] + t.edges[:], offset=bevel, segments=2, profile=0.7, affect='EDGES', clamp_overlap=True)
    off = Vector((bld.rng.random() * 40, bld.rng.random() * 40, bld.rng.random() * 40))
    for v in t.verts:
        v.co += noise.noise_vector(v.co * 2.6 + off) * 0.006
    bld.append(t, mat, tint or stone_tint(bld.rng))

def place(ob, loc, rz=0.0):
    ob.location = loc; ob.rotation_euler = (0, 0, rz); return ob

def point_light(name, loc, energy, color=(1.0, 0.6, 0.3), radius=0.08):
    li = bpy.data.lights.new(name, 'POINT'); li.energy = energy; li.color = color; li.shadow_soft_size = radius
    o = bpy.data.objects.new(name, li); o.location = loc; return link(o)

def flame_obj(name, loc, scale=1.0, rot=(0, 0, 0), seed=0):
    t = bmesh.new(); bmesh.ops.create_uvsphere(t, u_segments=20, v_segments=14, radius=0.06 * scale)
    off = Vector((seed * 3.1, seed * 1.7, seed * 2.3))
    for v in t.verts:
        zz = v.co.z / (0.06 * scale)
        v.co.z *= 2.5
        if zz > 0:
            k = max(0.0, 1.0 - zz) ** 1.3 + 0.08
            v.co.x *= k; v.co.y *= k
        v.co += noise.noise_vector(v.co * 16 / scale + off) * 0.008 * scale
    me = bpy.data.meshes.new(name); t.to_mesh(me); t.free()
    me.materials.append(FLAME)
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); o.location = loc; o.rotation_euler = rot
    return link(o)

def cyl_obj(name, r1, r2, depth, loc, mat, segs=16):
    t = bmesh.new()
    bmesh.ops.create_cone(t, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    me = bpy.data.meshes.new(name); t.to_mesh(me); t.free()
    me.materials.append(mat)
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(40))
    o = bpy.data.objects.new(name, me); o.location = loc
    return link(o)

def flagstones(bld, x0, x1, y0, y1, ztop, rng):
    """Cover a rectangle with irregular flagstones on a roughly 1 inch layout."""
    nx, ny = max(1, round((x1 - x0) / 0.95)), max(1, round((y1 - y0) / 0.95))
    cw, chh = (x1 - x0) / nx, (y1 - y0) / ny
    g = 0.035
    for i in range(nx):
        for j in range(ny):
            cx, cy = x0 + cw * (i + 0.5), y0 + chh * (j + 0.5)
            w, d = cw - g, chh - g
            r = rng.random()
            if r < 0.3: rects = [(cx, cy - d / 4 - g / 4, w, d / 2 - g / 2), (cx, cy + d / 4 + g / 4, w, d / 2 - g / 2)]
            elif r < 0.55: rects = [(cx - w / 4 - g / 4, cy, w / 2 - g / 2, d), (cx + w / 4 + g / 4, cy, w / 2 - g / 2, d)]
            else: rects = [(cx, cy, w, d)]
            for (x, y, ww, dd) in rects:
                th = 0.15
                bld.block((ww, dd, th), (x, y, ztop - th / 2 + (rng.random() - 0.5) * 0.015),
                          ((rng.random() - 0.5) * 0.02, (rng.random() - 0.5) * 0.02, (rng.random() - 0.5) * 0.03),
                          tint=stone_tint(rng), dome=0.005)

# ================================================================ room pieces
CAP = 0.22

def wall(name, seed, L, H, T=0.5, door=None, arch=None, door_ring=True):
    """A coursed wall from x = 0..L, centred on y = 0, inner face toward -Y, cap stones on top.
    door = (a, b, top): rectangular doorway with a plank door and a three-piece lintel.
    arch = (a, b, springing): open round archway with voussoirs and cut spandrel stones."""
    bld = Builder(seed); rng = bld.rng
    Hb = H - CAP
    n = max(3, round(Hb / 0.46))
    hs = course_heights(Hb, n, rng)
    bounds = [0.0]
    for h in hs: bounds.append(bounds[-1] + h)
    def snap(z):  # nearest course joint, never the first or the last, so a lintel course always exists
        cands = [bb for bb in bounds if 0.6 < bb < Hb - 0.3] or bounds
        return min(cands, key=lambda bb: abs(bb - z))
    tint = lambda: stone_tint(rng)
    core = lambda x0, x1, z0, z1: bld.block((x1 - x0, T - 0.08, z1 - z0), ((x0 + x1) / 2, 0, (z0 + z1) / 2), tint=srgb(MORTAR),
                                           bevel=0, inset=0, chip=0, corner_chips=0, dome=0, detail=False)
    if door:
        a, b, top = door; top = snap(top)
        core(0.05, a - 0.02, 0, top); core(b + 0.02, L - 0.05, 0, top); core(0.05, L - 0.05, top + 0.04, Hb)
    elif arch:
        a, b, spr = arch; spr = snap(spr); r = (b - a) / 2; cx = (a + b) / 2
        z2 = min([bb for bb in bounds if bb >= spr + r + 0.28] or [Hb])
        rw = z2 - spr - r
        core(0.05, a - 0.02, 0, spr); core(b + 0.02, L - 0.05, 0, spr)
        core(0.05, a - rw + 0.03, spr, z2); core(b + rw - 0.03, L - 0.05, spr, z2)   # overlap into the spandrels: no see-through joints
        core(0.05, L - 0.05, z2 - 0.05, Hb)
    else:
        core(0.05, L - 0.05, 0, Hb)
    for k, h in enumerate(hs):
        z0 = bounds[k]
        st = 0.3 + rng.random() * 0.35 if k % 2 else None
        segs = [(0.0, L)]
        lintel = False
        if door:
            if z0 < top - 1e-6: segs = [(0.0, a), (b, L)]
            elif abs(z0 - top) < 1e-6: segs = [(0.0, a - 0.38), (b + 0.38, L)]; lintel = True
        elif arch:
            if z0 < spr - 1e-6: segs = [(0.0, a), (b, L)]
            elif z0 < z2 - 1e-6: segs = [(0.0, a - rw), (b + rw, L)]
        for s0, s1 in segs:
            if s1 - s0 > 0.1:
                run(bld, s0, s1, z0, h, 0.0, T - 0.03, rng, start=st if s0 == 0.0 else None, tint_fn=tint)
        if lintel:
            c = (a + b) / 2; g = 0.035
            bld.block((c - 0.11 - (a - 0.38) - g, T - 0.02, h - g), (((a - 0.38) + c - 0.11) / 2, 0, z0 + h / 2), tint=tint())
            bld.block((b + 0.38 - (c + 0.11) - g, T - 0.02, h - g), (((c + 0.11) + b + 0.38) / 2, 0, z0 + h / 2), tint=tint())
            bld.block((0.22 - g, T + 0.04, h + 0.04), (c, 0, z0 + h / 2 + 0.01), tint=stone_tint(rng, 1.08), dome=0.012)
    if arch:
        nv, jg, Ro = 11, 0.006, r + rw
        for i in range(nv):
            t0 = math.pi - math.pi * i / nv - jg; t1 = math.pi - math.pi * (i + 1) / nv + jg
            key = i == nv // 2
            ro = Ro if key else Ro - rng.random() * 0.04
            pts = [(cx + r * math.cos(t0), spr + r * math.sin(t0)), (cx + ro * math.cos(t0), spr + ro * math.sin(t0)),
                   (cx + ro * math.cos(t1), spr + ro * math.sin(t1)), (cx + r * math.cos(t1), spr + r * math.sin(t1))]
            dy = 0.035 if key else 0.012
            prism(bld, pts, -T / 2 - dy, T / 2 + dy, tint=stone_tint(rng, 1.06 if key else 1.0))
        # hidden mortar ring behind the voussoir joints
        outer = [(cx + (Ro + 0.03) * math.cos(t), spr + (Ro + 0.03) * math.sin(t)) for t in [math.pi * q / 16 for q in range(17)]]
        inner = [(cx + (r + 0.03) * math.cos(t), spr + (r + 0.03) * math.sin(t)) for t in [math.pi * (16 - q) / 16 for q in range(17)]]
        prism(bld, outer + inner, -(T - 0.08) / 2, (T - 0.08) / 2, tint=srgb(MORTAR), bevel=0)
        for side in (-1, 1):  # spandrels: the stone between the voussoirs, the courses and the course above
            xe, ztop, Rs = cx + side * Ro, z2 - 0.02, Ro + 0.006
            lo_x, hi_x = (xe, cx - 0.01) if side < 0 else (cx + 0.01, xe)
            poly = [(xe, spr), (xe, ztop), (cx + side * 0.01, ztop)]
            for q in range(17):
                t = math.pi / 2 - side * (math.pi / 2) * (q / 16)
                x = min(max(cx + Rs * math.cos(t), lo_x), hi_x)
                z = min(spr + Rs * math.sin(t), ztop)
                if abs(x - poly[-1][0]) + abs(z - poly[-1][1]) > 1e-3:
                    poly.append((x, z))
            if abs(poly[-1][0] - poly[0][0]) + abs(poly[-1][1] - poly[0][1]) < 1e-3:
                poly.pop()
            prism(bld, poly, -T / 2 + 0.01, T / 2 - 0.01)
    caps(bld, 0.0, L, rng, z=Hb, y=0.0)
    if door:  # plank door, iron straps, rivets and a ring pull on the room side
        c = (a + b) / 2; W = (b - a) / 2; dh = top - 0.03
        planks = 6; pw = (2 * W - 0.03) / planks
        for i in range(planks):
            bld.block((pw - 0.014, 0.08, dh), (a + 0.015 + pw * (i + 0.5), 0, dh / 2 + 0.01), mat=M_WOODV,
                      tint=srgb(rng.choice(WOOD), 0.9 + rng.random() * 0.2), bevel=0.014, inset=0, chip=0.004, dome=0, corner_chips=0, detail=False)
        for zz in (0.35, dh * 0.5, dh - 0.3):
            for yy in (-0.05, 0.05):
                bld.block((2 * W - 0.06, 0.024, 0.09), (c, yy, zz), mat=M_IRON, tint=srgb(IRON[0]), bevel=0.009, inset=0, chip=0.003, dome=0, corner_chips=0, detail=False)
                for kk in range(7):
                    bld.cyl(0.016, 0.013, 0.02, (a + 0.08 + kk * (2 * W - 0.16) / 6, yy * 1.3, zz), rot=(math.pi / 2, 0, 0), segs=8)
        if door_ring:
            R0, r0 = 0.08, 0.015
            bld.cyl(0.035, 0.035, 0.02, (c + W * 0.55, -0.06, dh * 0.47), rot=(math.pi / 2, 0, 0), segs=12)
            bld.lathe([(R0 + r0 * math.cos(q), r0 * math.sin(q)) for q in [2 * math.pi * kk / 8 for kk in range(9)]],
                      (c + W * 0.55, -0.075, dh * 0.47 - 0.08), rot=(math.pi / 2, 0, 0), segs=20, mat=M_IRON, tint=srgb(IRON[1]))
    return bld.finish(name, ROOM)

def pillar(name, seed, H=3.35, broken_at=None):
    bld = Builder(seed); rng = bld.rng
    bld.block((1.3, 1.3, 0.2), (0, 0, 0.1), tint=stone_tint(rng), bevel=0.04)
    bld.block((1.12, 1.12, 0.16), (0, 0, 0.28), tint=stone_tint(rng), bevel=0.035)
    z, k = 0.36, 0
    top = (broken_at if broken_at else H - 0.38)
    while z < top - 0.05:
        h = min(0.44 + (rng.random() - 0.5) * 0.06, top - z)
        last = broken_at and z + h >= top - 0.05
        for s in (-1, 1):
            if last and s == 1 and rng.random() < 0.9:  # the broken top keeps one jagged stone
                continue
            size, loc = ((0.9, 0.43, h - 0.03), (0, s * 0.225, z + h / 2)) if k % 2 == 0 else ((0.43, 0.9, h - 0.03), (s * 0.225, 0, z + h / 2))
            rot = ((rng.random() - 0.5) * 0.14, (rng.random() - 0.5) * 0.14, (rng.random() - 0.5) * 0.1) if last else (0, 0, (rng.random() - 0.5) * 0.01)
            bld.block(size, loc, rot, tint=stone_tint(rng), chip=0.02 if last else 0.008)
        z += h; k += 1
    if not broken_at:
        bld.block((1.1, 1.1, 0.15), (0, 0, z + 0.075), tint=stone_tint(rng), bevel=0.035)
        bld.block((1.28, 1.28, 0.2), (0, 0, z + 0.25), tint=stone_tint(rng), bevel=0.04, dome=0.008)
    return bld.finish(name, ROOM)

def dais(name, seed, x0, x1, y0, y1, h, sx0, sx1):
    """Raised platform faced with coursed stone, flagstones on top, stairs up the front."""
    bld = Builder(seed); rng = bld.rng
    bld.block((x1 - x0 - 0.12, y1 - y0 - 0.12, h - 0.16), ((x0 + x1) / 2, (y0 + y1) / 2, (h - 0.16) / 2), tint=srgb(MORTAR),
              bevel=0, inset=0, chip=0, corner_chips=0, dome=0, detail=False)
    hs = [(h - 0.15) * 0.52, (h - 0.15) * 0.48]
    tint = lambda: stone_tint(rng)
    z = 0.0
    for k, hh in enumerate(hs):
        for s0, s1 in ((x0, sx0), (sx1, x1)):
            run(bld, s0, s1, z, hh, y0 + 0.235, 0.47, rng, tint_fn=tint, start=0.3 if k else None)
        for xs in (x0 + 0.235, x1 - 0.235):
            run(bld, y0 + 0.47, y1, z, hh, xs, 0.47, rng, axis='y', tint_fn=tint)
        z += hh
    flagstones(bld, x0 - 0.04, x1 + 0.04, y0 - 0.04, y1, h, rng)
    for i in range(4):  # stairs, each step a stack of courses so the sides read as masonry
        ya = (y0 - 2.0) + 0.5 * i
        for k in range(i + 1):
            z0, z1 = 0.25 * k, 0.25 * (k + 1)
            tread = k == i
            x = sx0 + 0.015 - (0.0 if (i + k) % 2 == 0 else 0.28)
            x = max(x, sx0 + 0.015)
            while x < sx1 - 0.02:
                Lw = 0.5 + rng.random() * 0.55
                if sx1 - 0.015 - (x + Lw) < 0.3: Lw = sx1 - 0.015 - x
                bld.block((Lw - 0.03, 0.48, z1 - z0 - 0.02), (x + Lw / 2, ya + 0.25, (z0 + z1) / 2),
                          tint=stone_tint(rng, 1.0 if tread else 0.9), dome=0.004 if tread else 0.0, nose=0.03 if tread else None)
                x += Lw
    return bld.finish(name, ROOM)

def altar(name, seed):
    bld = Builder(seed); rng = bld.rng
    bld.block((2.3, 1.25, 0.14), (0, 0, 0.07), tint=stone_tint(rng), bevel=0.04)
    for x, w in ((-0.7, 0.68), (0.0, 0.66), (0.7, 0.68)):
        bld.block((w, 0.96 if x else 0.92, 0.68), (x, 0, 0.14 + 0.34), tint=stone_tint(rng))
    bld.block((2.45, 1.32, 0.17), (0, 0, 0.14 + 0.68 + 0.085), tint=stone_tint(rng, 1.05), bevel=0.045, dome=0.006)
    red = srgb('#6a1c19')
    bld.block((0.58, 1.38, 0.014), (0, 0, 1.0), mat=M_CLOTH, tint=red, bevel=0.004, inset=0, chip=0.002, dome=0, corner_chips=0, detail=False)
    bld.block((0.58, 0.014, 0.42), (0, -0.69, 0.79), mat=M_CLOTH, tint=red, bevel=0.004, inset=0, chip=0.003, dome=0, corner_chips=0, detail=False)
    bld.block((0.58, 0.016, 0.05), (0, -0.692, 0.6), mat=M_CLOTH, tint=srgb('#9c7a36'), bevel=0.004, inset=0, chip=0.002, dome=0, corner_chips=0, detail=False)
    return bld.finish(name, ROOM)

def crate(name, seed, s=0.82):
    bld = Builder(seed); rng = bld.rng
    w = lambda: srgb(rng.choice(WOOD), 0.85 + rng.random() * 0.25)
    kw = dict(bevel=0.01, inset=0, chip=0.004, dome=0, corner_chips=1, detail=False)
    ph = (s - 0.04) / 3
    for k in range(3):
        z = 0.02 + ph * (k + 0.5)
        for sgn in (-1, 1):
            bld.block((s - 0.1, 0.05, ph - 0.015), (0, sgn * (s / 2 - 0.025), z), mat=M_WOODH, tint=w(), **kw)
            bld.block((0.05, s - 0.1, ph - 0.015), (sgn * (s / 2 - 0.025), 0, z), mat=M_WOODH, tint=w(), **kw)
        bld.block((s - 0.06, ph - 0.015, 0.05), (0, -s / 2 + 0.03 + ph * (k + 0.5), s - 0.025), mat=M_WOODH, tint=w(), **kw)
    for sx in (-1, 1):
        for sy in (-1, 1):
            bld.block((0.085, 0.085, s), (sx * (s / 2 - 0.035), sy * (s / 2 - 0.035), s / 2), mat=M_WOODV, tint=w(), **kw)
    for sgn in (-1, 1):  # diagonal braces on two faces
        bld.block((s * 1.15, 0.03, 0.08), (0, sgn * (s / 2 + 0.005), s / 2), rot=(0, math.radians(43), 0), mat=M_WOODH, tint=w(), **kw)
    return bld.finish(name, ROOM)

def brazier(name, seed, loc):
    bld = Builder(seed)
    prof = [(0.0, 0.0), (0.14, 0.0), (0.3, 0.07), (0.42, 0.2), (0.45, 0.25), (0.41, 0.26), (0.37, 0.22), (0.27, 0.11), (0.12, 0.08), (0.0, 0.08)]
    bld.lathe(prof, (0, 0, 0.74), segs=32, mat=M_IRON, tint=srgb(IRON[0]))
    bld.lathe([(0.44 + 0.022 * math.cos(q), 0.022 * math.sin(q)) for q in [2 * math.pi * k / 8 for k in range(9)]], (0, 0, 0.99), segs=32, mat=M_IRON, tint=srgb(IRON[1]))
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.3
        top = Vector((0.27 * math.cos(a), 0.27 * math.sin(a), 0.82)); bot = Vector((0.5 * math.cos(a), 0.5 * math.sin(a), 0.0))
        d = top - bot
        bld.cyl(0.035, 0.025, d.length, tuple((top + bot) / 2), rot=d.to_track_quat('Z', 'Y').to_euler(), segs=10)
        bld.cyl(0.06, 0.05, 0.05, tuple(bot + Vector((0, 0, 0.025))), segs=10)
    bld.lathe([(0.37 + 0.016 * math.cos(q), 0.016 * math.sin(q)) for q in [2 * math.pi * k / 8 for k in range(9)]], (0, 0, 0.3), segs=28, mat=M_IRON, tint=srgb(IRON[0]))
    ob = place(bld.finish(name, ROOM), loc)
    t = bmesh.new(); rng = random.Random(seed)
    for k in range(26):  # coals heaped in the bowl
        a, rr = rng.random() * 6.283, math.sqrt(rng.random()) * 0.32
        s = 0.05 + rng.random() * 0.05
        c = bmesh.new(); bmesh.ops.create_icosphere(c, subdivisions=1, radius=s)
        for v in c.verts: v.co += noise.noise_vector(v.co * 30 + Vector((k, k, k))) * s * 0.35
        bmesh.ops.translate(c, vec=(rr * math.cos(a), rr * math.sin(a), 0.94 + (0.32 - rr) * 0.25 + rng.random() * 0.03), verts=c.verts)
        me = bpy.data.meshes.new('tmp'); c.to_mesh(me); c.free(); t.from_mesh(me); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(name + '_coals'); t.to_mesh(me); t.free(); me.materials.append(COAL)
    co = link(bpy.data.objects.new(name + '_coals', me)); co.parent = ob
    for k in range(5):
        a = 2 * math.pi * k / 5 + rng.random()
        rr = 0.0 if k == 0 else 0.16 + rng.random() * 0.08
        f = flame_obj(f'{name}_flame{k}', (rr * math.cos(a), rr * math.sin(a), 1.0), scale=(2.6 if k == 0 else 1.5 + rng.random() * 0.6),
                      rot=((rng.random() - 0.5) * 0.25, (rng.random() - 0.5) * 0.25, 0), seed=seed + k)
        f.parent = ob
    li = point_light(name + '_light', (0, 0, 1.45), 240.0, (1.0, 0.52, 0.22), 0.18); li.parent = ob
    return ob

def banner(name, seed, w=0.95, h=1.75):
    rng = random.Random(seed)
    nx, nz = 16, 34
    t = bmesh.new(); col = t.verts.layers.float_color.new('Col')
    red, dark, gold = srgb('#6e1d1a'), srgb('#4a1412'), srgb('#a6813a')
    ph = rng.random() * 6.28
    grid = []
    for j in range(nz + 1):
        row = []
        for i in range(nx + 1):
            u = -w / 2 + w * i / nx
            notch = 0.32 * (1 - abs(2 * u / w))
            z = -(h - notch) * j / nz
            depth = -j / nz
            y = -(0.03 + 0.03 * (1 + math.sin(u / w * 2 * math.pi * 2.4 + ph)) * (0.25 + 0.75 * -depth)) - 0.008 * math.sin(j * 0.7)
            v = t.verts.new((u, y, z))
            edge = abs(u) > w / 2 - 0.07 or j <= 1 or j >= nz - 1
            emb = (u * u + (z + h * 0.42) ** 2) < 0.06 and (u * u + (z + h * 0.42) ** 2) > 0.035
            v[col] = gold if (edge or emb) else (dark if (i + j) % 7 == 0 else red)
            row.append(v)
        grid.append(row)
    for j in range(nz):
        for i in range(nx):
            f = t.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i])); f.smooth = True
    bmesh.ops.solidify(t, geom=t.faces[:], thickness=0.012)
    me = bpy.data.meshes.new(name); t.to_mesh(me); t.free()
    me.materials.append(MATS[M_CLOTH])
    ob = link(bpy.data.objects.new(name, me))
    rod = cyl_obj(name + '_rod', 0.025, 0.025, w + 0.24, (0, -0.07, 0.03), MATS[M_IRON], 12)
    rod.rotation_euler = (0, math.pi / 2, 0); rod.parent = ob
    for s in (-1, 1):
        k = cyl_obj(f'{name}_finial{s}', 0.045, 0.01, 0.09, (s * (w / 2 + 0.14), -0.07, 0.03), MATS[M_IRON], 10)
        k.rotation_euler = (0, s * math.pi / 2, 0); k.parent = ob
        br = cyl_obj(f'{name}_bracket{s}', 0.018, 0.018, 0.08, (s * (w / 2 - 0.05), -0.035, 0.03), MATS[M_IRON], 8)
        br.rotation_euler = (math.pi / 2, 0, 0); br.parent = ob
    return ob

def candles(name, seed, loc, n=5):
    rng = random.Random(seed)
    root = link(bpy.data.objects.new(name, None)); root.location = loc
    for k in range(n):
        a, rr = rng.random() * 6.283, 0.04 + rng.random() * 0.13
        hgt = 0.1 + rng.random() * 0.28; rad = 0.035 + rng.random() * 0.025
        x, y = rr * math.cos(a), rr * math.sin(a)
        c = cyl_obj(f'{name}_c{k}', rad, rad * 0.97, hgt, (x, y, hgt / 2), WAX, 14); c.parent = root
        f = flame_obj(f'{name}_f{k}', (x, y, hgt + 0.035), scale=0.45, seed=seed + k); f.parent = root
    li = point_light(name + '_light', (0, 0, 0.5), 9.0, (1.0, 0.65, 0.35), 0.1); li.parent = root
    return root

def rubble(name, seed, spots):
    """spots: (x, y, radius, count, smin, smax). Stone chunks in world coordinates, resting on z = 0."""
    bld = Builder(seed); rng = bld.rng
    for (x, y, rad, count, smin, smax) in spots:
        for _ in range(count):
            a, rr = rng.random() * 6.283, math.sqrt(rng.random()) * rad
            s = smin + (smax - smin) * rng.random() ** 1.6
            sz = (s * (0.7 + rng.random() * 0.6), s * (0.7 + rng.random() * 0.6), s * (0.45 + rng.random() * 0.4))
            bld.block(sz, (x + rr * math.cos(a), y + rr * math.sin(a), sz[2] / 2 - 0.01),
                      ((rng.random() - 0.5) * 0.5, (rng.random() - 0.5) * 0.5, rng.random() * 6.28),
                      tint=stone_tint(rng, 0.95), bevel=min(0.02, s * 0.15), inset=0, chip=s * 0.06, dome=0, detail=s > 0.18)
    return bld.finish(name, ROOM)

def puddle(name, loc, R, seed):
    t = bmesh.new(); n = 48
    vs = []
    for k in range(n):
        a = 2 * math.pi * k / n
        r = R * (1 + 0.38 * noise.noise(Vector((math.cos(a) * 1.4 + seed, math.sin(a) * 1.4, 0.3))))
        vs.append(t.verts.new((r * math.cos(a), r * math.sin(a) * 0.7, 0)))
    t.faces.new(vs)
    me = bpy.data.meshes.new(name); t.to_mesh(me); t.free(); me.materials.append(WATER)
    o = link(bpy.data.objects.new(name, me)); o.location = loc
    return o

def torch(name, seed, loc, rz, energy=75.0):
    ob = kitlib.torch_sconce(name, seed)
    place(ob, loc, rz)
    for c in ob.children:
        if c.type == 'LIGHT': c.data.energy = energy; c.data.shadow_soft_size = 0.06
    return ob

# ================================================================ assemble the hall
XS, YB, YF, T = 7.5, 5.5, -6.0, 0.5
H = 3.15
print('[room] floor', flush=True)
k = 0
for ix in range(8):
    for iy in range(6):
        cx, cy = -7 + 2 * ix, -5 + 2 * iy
        place(kitlib.floor_tile(f'floor_{ix}_{iy}', 100 + k, cracked=(RNG.random() < 0.3)), (cx, cy, 0), RNG.randrange(4) * math.pi / 2)
        k += 1
for ix in range(3):
    for iy in (-1, 1):
        place(kitlib.floor_tile(f'corridor_floor_{ix}_{iy}', 200 + ix * 2 + iy, cracked=(RNG.random() < 0.4)), (9 + 2 * ix, iy, 0), RNG.randrange(4) * math.pi / 2)

print('[room] walls', flush=True)
place(wall('wall_back', 11, 2 * (XS + T), H), (-(XS + T), YB + T / 2, 0), 0.0)
place(wall('wall_west', 12, YB - YF, H, door=(5.25, 6.75, 2.2)), (-XS - T / 2, YF, 0), math.pi / 2)
place(wall('wall_east', 13, YB - YF, H, arch=(4.6, 6.4, 1.5)), (XS + T / 2, YB, 0), -math.pi / 2)
place(wall('corridor_north', 14, 5.0, H), (XS + T, 1.0 + T / 2, 0), 0.0)
place(wall('corridor_south', 15, 5.0, H), (XS + T + 5.0, -1.0 - T / 2, 0), math.pi)

print('[room] dais, pillars, altar', flush=True)
dais('dais', 21, -3.2, 3.2, 2.4, YB, 1.0, -1.6, 1.6)
place(altar('altar', 22), (0, 4.15, 1.0))
for i, (x, y) in enumerate([(-4.6, 2.0), (4.6, 2.0), (-4.6, -2.0)]):
    place(pillar(f'pillar_{i}', 30 + i), (x, y, 0))
place(pillar('pillar_broken', 33, broken_at=1.32), (4.6, -2.0, 0))
# fallen drums and the capital from the broken pillar
fall = Builder(34); fr = fall.rng
for (x, y, rz, rx) in [(5.55, -3.15, 0.5, 1.35), (6.1, -2.35, -0.3, 0.1), (5.0, -3.75, 1.1, 1.5)]:
    fall.block((0.9, 0.43, 0.41), (x, y, 0.2), (rx * 0.1, 0.0, rz), tint=stone_tint(fr), chip=0.02)
fall.block((1.28, 1.28, 0.2), (6.45, -3.55, 0.36), (0.6, 0.15, 0.4), tint=stone_tint(fr), bevel=0.04, chip=0.02)
fall.block((1.1, 1.1, 0.15), (6.35, -3.45, 0.62), (0.6, 0.15, 0.4), tint=stone_tint(fr), bevel=0.035, chip=0.02)
fall.finish('fallen_pillar', ROOM)

print('[room] fire, cloth and props', flush=True)
brazier('brazier_w', 41, (-2.6, 1.3, 0)); brazier('brazier_e', 42, (2.6, 1.3, 0))
for i, x in enumerate((-2.3, 2.3)):
    place(banner(f'banner_{i}', 51 + i), (x, YB - 0.02, 2.88))
candles('candles_w', 61, (-0.95, 4.0, 1.98)); candles('candles_e', 62, (0.95, 4.25, 1.98), n=4)
for i, (x, y, rz) in enumerate([(-5.6, YB, 0.0), (5.6, YB, 0.0)]):
    torch(f'torch_back_{i}', 70 + i, (x, y, 1.55), rz)
for i, y in enumerate((-3.2, 3.2)):
    torch(f'torch_west_{i}', 72 + i, (-XS, y, 1.55), math.pi / 2)
    torch(f'torch_east_{i}', 74 + i, (XS, y, 1.55), -math.pi / 2)
torch('torch_corridor', 76, (11.6, 1.0, 1.55), 0.0, energy=30.0)
for i, (x, y, rz) in enumerate([(-6.75, -5.1, 0.3), (-6.0, -5.35, 1.3), (-6.85, -4.2, 2.2)]):
    place(kitlib.barrel(f'barrel_{i}', 80 + i), (x, y, 0), rz)
place(crate('crate_0', 90), (-6.8, -2.75, 0), 0.12)
place(crate('crate_1', 91, 0.72), (-6.78, -2.72, 0.82), -0.25)
place(crate('crate_2', 92), (-5.95, -3.05, 0), 0.5)
place(kitlib.chest('chest', 95), (6.55, 4.35, 0), -math.pi / 2)
rubble('rubble', 99, [
    (5.5, -2.8, 1.0, 26, 0.06, 0.32),     # around the broken pillar
    (-7.15, 1.6, 0.35, 8, 0.05, 0.18), (7.15, -4.6, 0.4, 9, 0.05, 0.2), (-3.9, 5.2, 0.35, 7, 0.05, 0.16),
    (2.0, -4.5, 3.0, 40, 0.025, 0.07),    # loose grit across the floor
    (-3.5, -1.0, 3.2, 40, 0.025, 0.07), (4.5, 0.5, 2.5, 25, 0.025, 0.06), (10.5, 0.0, 1.0, 14, 0.03, 0.12)])
puddle('puddle', (-1.7, -3.3, 0.012), 0.95, 3.0)
puddle('puddle_small', (0.6, -4.6, 0.012), 0.38, 7.0)

# dark rock ground around the hall, at the level of the tile bases
gb = bmesh.new(); bmesh.ops.create_grid(gb, x_segments=1, y_segments=1, size=80)
gme = bpy.data.meshes.new('ground'); gb.to_mesh(gme); gb.free(); gme.materials.append(GROUND)
gro = link(bpy.data.objects.new('ground', gme)); gro.location = (0, 0, -0.5)

# ================================================================ light, air and cameras
world = bpy.data.worlds.new('world'); scene.world = world; world.use_nodes = True
bg = world.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.005, 0.007, 0.013, 1); bg.inputs['Strength'].default_value = 1.0

fill = bpy.data.lights.new('fill', 'AREA'); fill.shape = 'RECTANGLE'; fill.size = 22; fill.size_y = 16
fill.energy = 1700.0; fill.color = (0.42, 0.56, 1.0)
fo = link(bpy.data.objects.new('fill', fill)); fo.location = (1.0, -1.0, 24.0)
rimL = bpy.data.lights.new('rim', 'SUN'); rimL.energy = 0.25; rimL.color = (0.55, 0.65, 1.0); rimL.angle = math.radians(6)
ro = link(bpy.data.objects.new('rim', rimL)); ro.rotation_euler = (math.radians(58), 0, math.radians(200))

haze_me = bpy.data.meshes.new('haze'); hb = bmesh.new(); bmesh.ops.create_cube(hb, size=1.0); hb.to_mesh(haze_me); hb.free()
hm = bpy.data.materials.new('haze'); hm.use_nodes = True
hn = hm.node_tree.nodes; hn.remove(hn['Principled BSDF'])
vol = hn.new('ShaderNodeVolumePrincipled'); vol.inputs['Density'].default_value = 0.018; vol.inputs['Anisotropy'].default_value = 0.4
vol.inputs['Color'].default_value = (0.8, 0.85, 0.95, 1)
hm.node_tree.links.new(vol.outputs[0], hn['Material Output'].inputs['Volume'])
haze_me.materials.append(hm)
haze = link(bpy.data.objects.new('haze', haze_me)); haze.location = (2.5, -0.2, 2.2); haze.scale = (24, 15, 5.6)
haze.visible_shadow = False

cam = bpy.data.objects.new('camera', bpy.data.cameras.new('camera')); link(cam); scene.camera = cam
cam.data.sensor_width = 36

def shot(file, loc, target, lens, focus=None, fstop=4.0):
    cam.location = loc
    d = (Vector(target) - Vector(loc)).normalized()
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    cam.data.dof.use_dof = focus is not None
    if focus is not None:
        cam.data.dof.focus_distance = focus; cam.data.dof.aperture_fstop = fstop
    scene.render.filepath = os.path.join(OUT, 'renders', file)
    bpy.ops.render.render(write_still=True)
    print('[render]', file, flush=True)

r = scene.render
r.engine = 'CYCLES'; scene.cycles.device = 'CPU'
r.resolution_x, r.resolution_y = (800, 450) if QUICK else (1920, 1080)
scene.cycles.samples = 24 if QUICK else 128
scene.cycles.use_adaptive_sampling = True; scene.cycles.adaptive_threshold = 0.03 if QUICK else 0.015
scene.cycles.use_denoising = True
try: scene.cycles.denoiser = 'OPENIMAGEDENOISE'
except Exception: pass
scene.cycles.max_bounces = 6; scene.cycles.diffuse_bounces = 3; scene.cycles.glossy_bounces = 3
scene.cycles.transmission_bounces = 4; scene.cycles.volume_bounces = 0; scene.cycles.transparent_max_bounces = 8
scene.cycles.sample_clamp_indirect = 6.0
scene.cycles.volume_step_rate = 4.0 if QUICK else 2.0
scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = 0.25

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'dungeon_room.blend'), compress=True)
tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in scene.objects if o.type == 'MESH' and o.name != 'haze')
print(f'[room] {tris} triangles, {len([o for o in scene.objects if o.type == "LIGHT"])} lights', flush=True)

shot('room_wide.png', (-4.4, -15.2, 12.2), (1.0, 0.5, 0.4), 28)
shot('room_eye.png', (-1.5, -5.3, 1.0), (0.1, 4.2, 1.45), 18, focus=7.6, fstop=5.6)
shot('room_dais.png', (4.3, -1.7, 2.6), (-0.3, 4.0, 1.3), 30, focus=7.2, fstop=4.0)
shot('room_corner.png', (-3.5, -3.6, 1.9), (-6.9, -3.9, 0.85), 30, focus=3.5, fstop=3.2)
print('[room] done', flush=True)
