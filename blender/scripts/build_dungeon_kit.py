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

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kitlib
from kitlib import *

# ---------------------------------------------------------------- materials and collections
MATERIALS = [paint_material('paint_' + k, k) for k in MATS]
FLAME = flame_material()
KIT = bpy.data.collections.new('Dungeon kit'); scene.collection.children.link(KIT)

def new_coll(name):
    c = bpy.data.collections.new(name); KIT.children.link(c); return c

kitlib.init(MATERIALS, FLAME, new_coll)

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
