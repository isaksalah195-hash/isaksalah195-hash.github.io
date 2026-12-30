"""Shared metre-scale geometry tools with world-space metric UVs and PBR material presets.
Blender Z-up, north +Y. Compatible with both campus.py and ip_character.py.
"""
import bpy, bmesh, math, json
from math import pi, sin, cos, radians, sqrt
from mathutils import Vector, Euler, Matrix
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/explore'
MAT = {}

PBR_PRESETS = {
    'hill': dict(roughness=0.95, metallic=0.0, spec=0.15),
    'membrane': dict(roughness=0.84, metallic=0.0, spec=0.24),
    'glass': dict(roughness=0.09, metallic=0.18, spec=0.88),
    'metal': dict(roughness=0.34, metallic=0.72, spec=0.65),
    'gold': dict(roughness=0.26, metallic=0.86, spec=0.85),
    'lacquer': dict(roughness=0.22, metallic=0.08, spec=0.78),
    'car': dict(roughness=0.18, metallic=0.15, spec=0.82),
    'granite': dict(roughness=0.56, metallic=0.0, spec=0.45),
    'plaza': dict(roughness=0.62, metallic=0.0, spec=0.42),
    'stone': dict(roughness=0.72, metallic=0.0, spec=0.34),
    'redwall': dict(roughness=0.74, metallic=0.0, spec=0.30),
    'stucco': dict(roughness=0.78, metallic=0.0, spec=0.28),
    'paver': dict(roughness=0.80, metallic=0.0, spec=0.26),
    'asphalt': dict(roughness=0.84, metallic=0.0, spec=0.24),
    'mark': dict(roughness=0.68, metallic=0.0, spec=0.30),
    'wood': dict(roughness=0.68, metallic=0.0, spec=0.32),
    'grass': dict(roughness=0.92, metallic=0.0, spec=0.16),
    'hill': dict(roughness=0.95, metallic=0.0, spec=0.12),
    'city': dict(roughness=.88, metallic=0, spec=.22),
    'fence': dict(roughness=.50, metallic=.54, spec=.40),
    'lamp': dict(roughness=0.25, metallic=0.0, spec=0.50),
    'emissive': dict(roughness=0.30, metallic=0.0, spec=0.55),
}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'
    bpy.context.scene.render.fps = 30
    bpy.context.preferences.filepaths.save_version = 0
    MAT.clear()
    for sub in ('characters', 'models', 'data'):
        (OUT / sub).mkdir(exist_ok=True, parents=True)


def rgb(code):
    hex6 = code[:6]
    return tuple(
        (v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4)
        for v in [int(hex6[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    ) + (1.0,)


def mat(color):
    if color not in MAT:
        m = bpy.data.materials.new(color)
        m.diffuse_color = rgb(color)
        m.use_nodes = True
        p = m.node_tree.nodes['Principled BSDF']
        p.inputs['Base Color'].default_value = m.diffuse_color
        tag = color.split('_', 1)[1] if '_' in color else ''
        cfg = PBR_PRESETS.get(tag, dict(roughness=0.76, metallic=0.0, spec=0.25))
        p.inputs['Roughness'].default_value = cfg['roughness']
        p.inputs['Metallic'].default_value = cfg['metallic']
        p.inputs['Specular IOR Level'].default_value = cfg['spec']
        if tag in ('lamp', 'emissive') and 'Emission Color' in p.inputs:
            p.inputs['Emission Color'].default_value = m.diffuse_color
            p.inputs['Emission Strength'].default_value = 0.65
        MAT[color] = m
    return MAT[color]


def add_obj(name, data):
    ob = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def signed(x, p):
    return math.copysign(abs(x) ** p, x)


class Batch:
    def __init__(self):
        self.v = []
        self.f = []
        self.colors = []
        self.smooth = []
        self.groups = {}
        self.bone = None

    def push(self, vs, fs, c, smooth=False):
        i = len(self.v)
        self.v.extend(vs)
        if self.bone:
            self.groups.setdefault(self.bone, []).extend(range(i, len(self.v)))
        for f in fs:
            self.f.append(tuple(i + k for k in f))
            self.colors.append(c)
            self.smooth.append(smooth)

    def finish(self, name, fix=True, uv_scale=0.25):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        indices = {}
        for c in self.colors:
            if c not in indices:
                indices[c] = len(indices)
                me.materials.append(mat(c))
        me.polygons.foreach_set('material_index', [indices[c] for c in self.colors])
        me.polygons.foreach_set('use_smooth', self.smooth)
        if fix:
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
            bm.to_mesh(me)
            bm.free()
        me.update()
        if not self.groups and uv_scale and len(me.loops) > 0:
            uv_layer = me.uv_layers.new(name='UVMap')
            verts = me.vertices
            loops = me.loops
            uvs = [0.0] * (len(loops) * 2)
            s = uv_scale
            for poly in me.polygons:
                nx, ny, nz = abs(poly.normal.x), abs(poly.normal.y), abs(poly.normal.z)
                if nz >= nx and nz >= ny:
                    for li in poly.loop_indices:
                        co = verts[loops[li].vertex_index].co
                        uvs[2 * li] = co.x * s
                        uvs[2 * li + 1] = co.y * s
                elif nx >= ny:
                    for li in poly.loop_indices:
                        co = verts[loops[li].vertex_index].co
                        uvs[2 * li] = co.y * s
                        uvs[2 * li + 1] = co.z * s
                else:
                    for li in poly.loop_indices:
                        co = verts[loops[li].vertex_index].co
                        uvs[2 * li] = co.x * s
                        uvs[2 * li + 1] = co.z * s
            uv_layer.data.foreach_set('uv', uvs)
        ob = add_obj(name, me)
        for b, ids in self.groups.items():
            ob.vertex_groups.new(name=b).add(ids, 1, 'REPLACE')
        return ob

    def loft(self, rings, c, smooth=False, cap=True):
        n = len(rings[0])
        total = n * len(rings)
        fs = [
            (k + i, k + (i + 1) % n, k + n + (i + 1) % n, k + n + i)
            for k in range(0, total - n, n)
            for i in range(n)
        ]
        if cap:
            fs.extend([list(reversed(range(n))), list(range(total - n, total))])
        self.push([v for r in rings for v in r], fs, c, smooth)

    def prism(self, poly, z0, z1, c, smooth=False):
        self.loft([[(x, y, z) for x, y in poly] for z in (z0, z1)], c, smooth)

    def box(self, p, s, c, az=0):
        x, y, z = p
        w, d, h = [a * 0.5 for a in s]
        self.prism(
            [
                (x + a * cos(az) - b * sin(az), y + a * sin(az) + b * cos(az))
                for a, b in [(-w, -d), (w, -d), (w, d), (-w, d)]
            ],
            z - h,
            z + h,
            c,
        )

    def disk(self, p, r, h, c, n=24, r2=None, smooth=False):
        x, y, z = p
        self.loft(
            [
                [(x + rad * cos(i * 2 * pi / n), y + rad * sin(i * 2 * pi / n), a) for i in range(n)]
                for rad, a in ((r, z - h / 2), (r if r2 is None else r2, z + h / 2))
            ],
            c,
            smooth,
        )

    def egg(self, p, r, c, n=16, k=10, e=1, rot=(0, 0, 0), smooth=True):
        m = Euler(rot).to_matrix()

        def point(a, b):
            return Vector(p) + m @ Vector(
                (
                    r[0] * signed(cos(b) * cos(a), e),
                    r[1] * signed(cos(b) * sin(a), e),
                    r[2] * signed(sin(b), e),
                )
            )

        self.loft(
            [[point(2 * pi * i / n, pi * (0.998 * j / k - 0.499)) for i in range(n)] for j in range(k + 1)],
            c,
            smooth,
        )

    def tube(self, path, r, c, n=8, smooth=True):
        path = list(map(Vector, path))
        rings = []
        ref = None
        for i, p in enumerate(path):
            v = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            if ref is None:
                ref = v.orthogonal().normalized()
            u = v.cross(ref).normalized()
            ref = u.cross(v).normalized()
            rr = r[i] if isinstance(r, (list, tuple)) else r
            rings.append([p + (u * cos(t * 2 * pi / n) + ref * sin(t * 2 * pi / n)) * rr for t in range(n)])
        self.loft(rings, c, smooth)

    def panel(self, xy, y, depth, c):
        self.loft([[(x, a, z) for x, z in xy] for a in (y - depth / 2, y + depth / 2)], c)

    def line(self, pts, r, c, n=7):
        self.tube(pts, r, c, n)
        for t in (pts[0], pts[-1]):
            self.egg(t, (r, r, r), c, n, 5)

    def text(self, label, x, y, z, width, c, front=1, depth=0.004, font=None, az=0.0):
        # Use actual glyph outlines, no external fonts required in exported assets.
        cu = bpy.data.curves.new('Sign', 'FONT')
        cu.body = label
        cu.align_x = 'CENTER'
        cu.align_y = 'CENTER'
        cu.resolution_u = 4
        cu.extrude = depth
        if font:
            cu.font = font
        ob = add_obj('sign', cu)
        bpy.context.view_layer.update()
        mesh = ob.to_mesh()
        xs = [v.co.x for v in mesh.vertices]
        ys = [v.co.y for v in mesh.vertices]
        span = max(0.001, max(xs) - min(xs))
        scale = width / span
        cx = (max(xs) + min(xs)) * 0.5
        cy = (max(ys) + min(ys)) * 0.5
        ca, sa = cos(az), sin(az)
        pts = []
        for v in mesh.vertices:
            lx = -front * (v.co.x - cx) * scale
            ly = front * v.co.z * scale
            lz = (v.co.y - cy) * scale
            pts.append((x + lx * ca - ly * sa, y + lx * sa + ly * ca, z + lz))
        self.push(pts, [tuple(f.vertices) for f in mesh.polygons], c)
        ob.to_mesh_clear()
        bpy.data.objects.remove(ob, do_unlink=True)
        bpy.data.curves.remove(cu)


def save(name):
    avatar = name == 'ip_character'
    for screen in bpy.data.screens:
        if not screen.name.startswith('Layout'):
            continue
        for area in screen.areas:
            if area.type != 'VIEW_3D':
                continue
            view = area.spaces.active
            view.overlay.show_overlays = False
            view.shading.type = 'SOLID'
            view.shading.color_type = 'MATERIAL'
            view.shading.show_cavity = True
            view.shading.cavity_type = 'WORLD'
            view.clip_start = 0.01 if avatar else 0.3
            view.clip_end = 4000
            region = view.region_3d
            region.view_location = (0, 0, 0.75) if avatar else (0, 200, 10)
            region.view_distance = 3.3 if avatar else 675
            region.view_rotation = Vector((0, -1, -0.04) if avatar else (-0.24, 1, -1.02)).to_track_quat(
                '-Z', 'Y'
            )
            region.view_perspective = 'ORTHO'
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / 'blender' / (name + '.blend')), compress=True)


def export(name, objects, rig=False):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    path = OUT / name
    kwargs = dict(
        filepath=str(path),
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_extras=True,
        export_texcoords=True,
        export_normals=True,
        export_animations=rig,
        export_draco_mesh_compression_enable=not rig,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        export_draco_color_quantization=8,
    )
    if rig:
        kwargs.update(
            export_animation_mode='NLA_TRACKS',
            export_force_sampling=True,
            export_optimize_animation_size=True,
        )
    bpy.ops.export_scene.gltf(**kwargs)
    import struct

    glb = path.read_bytes()
    doc = json.loads(glb[20 : 20 + struct.unpack('<I', glb[12:16])[0]])
    if not rig:
        assert 'KHR_draco_mesh_compression' in doc.get('extensionsUsed', []), 'Missing Draco support'
    print(
        'GLB',
        name,
        len(glb),
        'bytes',
        len(doc['meshes']),
        'meshes, animations:',
        [a['name'] for a in doc.get('animations', [])],
    )
    return doc
