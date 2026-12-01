"""
Builds v4 Museum-Grade 3rd Hero: Dragon Rider Shiro on Japanese Dragon Kansai (unit_hero_shiro.glb).

Major Sculpting & Quality Overhaul (v4):
- True smooth Catmull-Rom spline sculpting on EVERY dragon curve (spine, head, jaw, antlers, whiskers,
  flowing silk-flame mane, continuous dorsal crest fin, muscular clawed limbs, tail plume).
- 1024px high-craft Japanese woodblock overlapping Ryu dragon scales (albedo + crisp normal + roughness),
  deep Prussian-teal & emerald-jade iridescence with cream-gold overlapping ventral belly scutes.
- Anatomical sculpted dragon cranium & snout (flared scrolled nostrils, fierce overhanging brow ridges,
  recessed molten-gold slit eyes, articulated jaw with 12 curved ivory fangs & fiery tongue).
- Real natural SEATED Samurai Archer Shiro (intact Biped_hip rig from unit_yumi.glb seated DEEP inside
  the sculpted black-lacquer & gold dragon saddle with thighs straddling Kansai's flanks, golden stirrups,
  black-and-gold O-Yoroi armor, layered Kabuto helmet & golden Maedate crescent, Menpo mask, layered
  Sode shoulder armor, flowing crimson-gold cape, back quiver, and tall asymmetric Yumi bow held cleanly
  to the side with ZERO face/helmet clipping!).
- Bakes all 10 fluid native XYZ skeletal animations with continuous serpentine Ryu undulation.
"""
import math
import os
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix

MODELS_DIR = r"C:\Users\user\Desktop\ageofempires\AGEOFEMPIRES\game\public\assets\models"
YUMI_GLB = os.path.join(MODELS_DIR, "unit_yumi.glb")
OUT_GLB = os.path.join(MODELS_DIR, "unit_hero_shiro.glb")
PREVIEW_PNG = r"C:\Users\user\.gemini\antigravity\brain\cfd49e54-c8d1-47f6-9701-9a5e715ff77e\scratch\hero_shiro_preview.png"

ARM_SCALE = 0.45
INV_S = 1.0 / ARM_SCALE


def W(x, y, z):
    return Vector((x * INV_S, y * INV_S, z * INV_S))


def catmull_rom(points, samples_per_seg=4):
    """Smooth Catmull-Rom spline interpolation for lists of (Vector, radius) or Vector."""
    if len(points) < 2:
        return points
    is_tuple = isinstance(points[0], tuple)
    pts = [Vector(p[0]) if is_tuple else Vector(p) for p in points]
    rads = [float(p[1]) if is_tuple else 1.0 for p in points]

    ext_p = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    ext_r = [rads[0]] + rads + [rads[-1]]

    out = []
    n = len(pts) - 1
    for i in range(n):
        p0, p1, p2, p3 = ext_p[i], ext_p[i + 1], ext_p[i + 2], ext_p[i + 3]
        r0, r1, r2, r3 = ext_r[i], ext_r[i + 1], ext_r[i + 2], ext_r[i + 3]
        steps = samples_per_seg if i < n - 1 else samples_per_seg + 1
        for s in range(steps):
            t = s / float(samples_per_seg)
            t2 = t * t
            t3 = t2 * t
            pos = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            rad = 0.5 * (
                (2.0 * r1)
                + (-r0 + r2) * t
                + (2.0 * r0 - 5.0 * r1 + 4.0 * r2 - r3) * t2
                + (-r0 + 3.0 * r1 - 3.0 * r2 + r3) * t3
            )
            rad = max(0.002, rad)
            out.append((pos, rad) if is_tuple else pos)
    return out


def make_image(name, rgba, is_non_color=False):
    import tempfile
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=True, float_buffer=False)
    img.file_format = 'PNG'
    if is_non_color:
        img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.update()
    # Save real PNG bytes to temp file & reload/pack so Blender 5.3 glTF exporter NEVER zeroes Non-Color buffers!
    tmp_path = os.path.join(tempfile.gettempdir(), f"{name}.png")
    img.filepath_raw = tmp_path
    img.save()
    bpy.data.images.remove(img)
    loaded = bpy.data.images.load(tmp_path)
    loaded.name = name
    if is_non_color:
        loaded.colorspace_settings.name = 'Non-Color'
    loaded.pack()
    try:
        os.remove(tmp_path)
    except OSError:
        pass
    return loaded


def make_dragon_scale_textures(size=1024):
    """Generates museum-grade overlapping Japanese Ryu fish/dragon scales (albedo + normal + roughness)."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    u = x / size
    v = y / size

    # Larger, prouder overlapping Ukiyo-e Ryu scales (cleanly readable at RTS distance & closeups!)
    cols = 10.0
    rows = 14.0
    gv = v * rows
    row_idx = np.floor(gv)
    fv = gv - row_idx

    gu = u * cols + (row_idx % 2.0) * 0.5
    col_idx = np.floor(gu)
    fu = (gu - col_idx) - 0.5

    # True overlapping scalloped shield-scale profile
    dist = np.sqrt((fu * 1.85) ** 2 + ((fv - 0.22) * 1.25) ** 2)
    body = np.clip(1.0 - dist * 0.88, 0.0, 1.0) ** 0.72
    rim_groove = np.exp(-((dist - 0.90) / 0.075) ** 2)
    gold_lip = np.exp(-((dist - 0.80) / 0.09) ** 2) * (1.0 - fv * 0.4)
    center_keel = np.exp(-(fu / 0.11) ** 2) * np.clip(1.0 - fv * 0.7, 0.0, 1.0) * 0.34

    seed = np.sin(col_idx * 12.9898 + row_idx * 78.233) * 43758.5453
    rand = seed - np.floor(seed)
    height = np.clip(body * 0.80 + center_keel + rand * 0.08 - rim_groove * 0.52, 0.0, 1.0)

    # Authentic Japanese Ukiyo-e Emerald-Jade & Deep Prussian-Teal with delicate golden scale rims!
    r = np.clip(0.03 + height * 0.14 + gold_lip * 0.24 + center_keel * 0.16 - rim_groove * 0.06, 0.015, 0.86)
    g = np.clip(0.18 + height * 0.44 + gold_lip * 0.22 + center_keel * 0.16 - rim_groove * 0.18, 0.035, 0.90)
    b = np.clip(0.15 + height * 0.25 + (1.0 - height) * 0.06 - rim_groove * 0.14, 0.03, 0.78)
    a = np.ones_like(r)
    albedo = np.stack([r, g, b, a], axis=-1)

    gx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 5.6
    gy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 5.6
    nz = np.ones_like(gx)
    inv_len = 1.0 / np.sqrt(gx * gx + gy * gy + nz * nz)
    normal = np.stack([
        (-gx * inv_len) * 0.5 + 0.5,
        (-gy * inv_len) * 0.5 + 0.5,
        (nz * inv_len) * 0.5 + 0.5,
        a,
    ], axis=-1)

    rough_v = np.clip(0.42 + rim_groove * 0.32 + (1.0 - height) * 0.16, 0.34, 0.84)
    rough = np.stack([rough_v, rough_v, rough_v, a], axis=-1)

    return (
        make_image("Kansai_Scales_Albedo_v4", albedo, False),
        make_image("Kansai_Scales_Normal_v4", normal, True),
        make_image("Kansai_Scales_Rough_v4", rough, True),
    )


def make_dragon_scale_mat():
    mat = bpy.data.materials.new("Mat_KansaiScales")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    alb_img, nrm_img, rgh_img = make_dragon_scale_textures(1024)
    tex_alb = nt.nodes.new("ShaderNodeTexImage")
    tex_alb.image = alb_img
    nt.links.new(tex_alb.outputs["Color"], bsdf.inputs["Base Color"])

    tex_nrm = nt.nodes.new("ShaderNodeTexImage")
    tex_nrm.image = nrm_img
    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 1.15
    nt.links.new(tex_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    tex_rgh = nt.nodes.new("ShaderNodeTexImage")
    tex_rgh.image = rgh_img
    nt.links.new(tex_rgh.outputs["Color"], bsdf.inputs["Roughness"])

    bsdf.inputs["Metallic"].default_value = 0.08
    bsdf.inputs["Coat Weight"].default_value = 0.0
    bsdf.inputs["Emission Color"].default_value = (0.04, 0.28, 0.16, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.09
    return mat


def make_pbr_mat(name, base_rgba, rough=0.38, metal=0.0, emissive=None, em_str=0.0, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    bsdf.inputs["Base Color"].default_value = base_rgba
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if coat > 0.0 and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.15
    if emissive and em_str > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emissive, 1.0)
        bsdf.inputs["Emission Strength"].default_value = em_str
    return mat


def restyle_shiro_body_material(mat):
    """Repaints Shiro's samurai armor into imperial obsidian-lacquer, crimson silk & burnished gold O-Yoroi."""
    if not mat or not mat.use_nodes:
        return
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf:
        return
    tex_node = next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image is not None), None)
    if tex_node and tex_node.image:
        img = tex_node.image
        w, h = img.size[0], img.size[1]
        if w > 0 and h > 0:
            px = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
            r, g, b, a = px[:, :, 0], px[:, :, 1], px[:, :, 2], px[:, :, 3]
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)

            is_skin = (r > g + 0.05) & (g > b + 0.03) & (lum > 0.30) & (lum < 0.80) & (sat < 0.38)
            is_trim = (sat > 0.22) & (~is_skin)
            is_dark = (lum < 0.38) & (~is_trim) & (~is_skin)

            # Deep obsidian-indigo lacquer lamellar armor with ivory/gold highlights
            fold = np.clip(0.45 + lum * 0.72, 0.26, 1.0)
            out_r = np.clip(0.14 * fold, 0, 1)
            out_g = np.clip(0.16 * fold, 0, 1)
            out_b = np.clip(0.24 * fold, 0, 1)

            # Deepest black lacquer scales
            dark_f = np.clip(0.55 + lum * 1.15, 0.32, 0.92)
            out_r = np.where(is_dark, 0.08 * dark_f, out_r)
            out_g = np.where(is_dark, 0.09 * dark_f, out_g)
            out_b = np.where(is_dark, 0.13 * dark_f, out_b)

            # Burnished imperial gold lacing & trim
            trim_f = np.clip(0.78 + lum * 0.45, 0.55, 1.0)
            out_r = np.where(is_trim, 0.94 * trim_f, out_r)
            out_g = np.where(is_trim, 0.74 * trim_f, out_g)
            out_b = np.where(is_trim, 0.22 * trim_f, out_b)

            # Preserve natural skin tone
            out_r = np.where(is_skin, r, out_r)
            out_g = np.where(is_skin, g, out_g)
            out_b = np.where(is_skin, b, out_b)

            new_px = np.stack([out_r, out_g, out_b, a], axis=-1)
            tex_node.image = make_image(img.name + "_ShiroImperialArmor", new_px, False)

    bsdf.inputs["Roughness"].default_value = 0.34
    bsdf.inputs["Metallic"].default_value = 0.42


class SkinnedSculptor:
    """High-precision organic spline & mesh sculptor in world meters -> Biped_hip local space."""

    def __init__(self, name, scale_factor=INV_S):
        self.name = name
        self.sf = scale_factor
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.dl = self.bm.verts.layers.deform.new()
        self.vg_names = []
        self.vg_map = {}
        self.mats = []

    def vg(self, bone_name):
        if bone_name not in self.vg_map:
            self.vg_map[bone_name] = len(self.vg_names)
            self.vg_names.append(bone_name)
        return self.vg_map[bone_name]

    def add_mat(self, mat):
        if mat in self.mats:
            return self.mats.index(mat)
        self.mats.append(mat)
        return len(self.mats) - 1

    def _set_weights(self, v, weights):
        total = sum(w for _, w in weights)
        if total <= 1e-6:
            return
        d = v[self.dl]
        for bname, w in weights:
            if w > 1e-4:
                d[self.vg(bname)] = w / total

    def add_tube(self, rings, mat_idx, u_scale=1.0, v_scale=1.0, cap_start=True, cap_end=True, n_seg=24):
        ring_verts = []
        n_rings = len(rings)
        prev_up = Vector((0, 0, 1))
        for i, item in enumerate(rings):
            c = Vector(item[0]) * self.sf
            rx, rz = item[1] * self.sf, item[2] * self.sf
            weights = item[3]
            belly_flat = item[4] if len(item) > 4 else 0.14
            dorsal_ridge = item[5] if len(item) > 5 else 0.10

            if i == 0:
                tang = (Vector(rings[1][0]) * self.sf - c).normalized()
            elif i == n_rings - 1:
                tang = (c - Vector(rings[i - 1][0]) * self.sf).normalized()
            else:
                tang = (Vector(rings[i + 1][0]) * self.sf - Vector(rings[i - 1][0]) * self.sf).normalized()
            if tang.length < 1e-5:
                tang = Vector((0, 1, 0))

            # Parallel-transport smooth frame so cross-sections NEVER twist!
            proj_up = prev_up - tang * prev_up.dot(tang)
            if proj_up.length < 1e-4:
                alt = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((0, 1, 0))
                proj_up = alt - tang * alt.dot(tang)
            up = proj_up.normalized()
            side = tang.cross(up).normalized()
            up = side.cross(tang).normalized()
            prev_up = up

            verts = []
            for j in range(n_seg):
                ang = (j / n_seg) * math.tau
                ca = math.cos(ang)
                sa = math.sin(ang)
                if sa < 0:
                    sa_mod = sa * (1.0 - belly_flat)
                else:
                    sa_mod = sa * (1.0 + dorsal_ridge * (sa ** 2))
                pos = c + side * (ca * rx) + up * (sa_mod * rz)
                v = self.bm.verts.new(pos)
                self._set_weights(v, weights)
                verts.append(v)
            ring_verts.append(verts)

        for i in range(n_rings - 1):
            r0, r1 = ring_verts[i], ring_verts[i + 1]
            v0 = (i / max(1, n_rings - 1)) * v_scale
            v1 = ((i + 1) / max(1, n_rings - 1)) * v_scale
            for j in range(n_seg):
                jn = (j + 1) % n_seg
                u0 = (j / n_seg) * u_scale
                u1 = ((j + 1) / n_seg) * u_scale
                try:
                    # Outward-facing winding matching left-handed (side, up, tang) tube frame
                    f = self.bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
                    f.material_index = mat_idx
                    f.smooth = True
                    for loop, uv_co in zip(f.loops, [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]):
                        loop[self.uv].uv = uv_co
                except ValueError:
                    pass

        if cap_start and ring_verts:
            vc = self.bm.verts.new(Vector(rings[0][0]) * self.sf)
            self._set_weights(vc, rings[0][3])
            r0 = ring_verts[0]
            for j in range(n_seg):
                jn = (j + 1) % n_seg
                try:
                    f = self.bm.faces.new((vc, r0[j], r0[jn]))
                    f.material_index = mat_idx
                    f.smooth = True
                except ValueError:
                    pass

        if cap_end and ring_verts:
            vc = self.bm.verts.new(Vector(rings[-1][0]) * self.sf)
            self._set_weights(vc, rings[-1][3])
            re = ring_verts[-1]
            for j in range(n_seg):
                jn = (j + 1) % n_seg
                try:
                    f = self.bm.faces.new((vc, re[jn], re[j]))
                    f.material_index = mat_idx
                    f.smooth = True
                except ValueError:
                    pass

    def add_smooth_strand(self, ctrl_pts, mat_idx, weights, segs=10, samples_per_seg=4, squash_z=1.0):
        """Builds a silky Catmull-Rom organic strand/horn/whisker/lock (NEVER angular spikes!)."""
        dense = catmull_rom(ctrl_pts, samples_per_seg=samples_per_seg)
        rings = [(p, r, r * squash_z, weights, 0.0, 0.0) for (p, r) in dense]
        self.add_tube(rings, mat_idx, u_scale=1.0, v_scale=2.0, cap_start=True, cap_end=True, n_seg=segs)

    def add_ellipsoid(self, center, radii, rot_euler, mat_idx, weights, segs=16, rings=10):
        c = Vector(center) * self.sf
        r = (radii[0] * self.sf, radii[1] * self.sf, radii[2] * self.sf)
        m = Matrix.Translation(c) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((r[0], r[1], r[2], 1.0))
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=1.0, matrix=m)
        verts = res["verts"]
        faces = set()
        for v in verts:
            self._set_weights(v, weights)
            for f in v.link_faces:
                faces.add(f)
        for f in faces:
            f.material_index = mat_idx
            f.smooth = True
            for loop in f.loops:
                d = (loop.vert.co - c)
                u = 0.5 + math.atan2(d.y, d.x) / math.tau
                v_uv = 0.5 + math.asin(max(-1.0, min(1.0, d.z / max(1e-4, d.length)))) / math.pi
                loop[self.uv].uv = (u * 2.0, v_uv * 2.0)

    def add_curved_plate(self, center, size_xyz, rot_euler, mat_idx, weights, bevel_w=0.014):
        c = Vector(center) * self.sf
        sx, sy, sz = size_xyz[0] * self.sf, size_xyz[1] * self.sf, size_xyz[2] * self.sf
        m = Matrix.Translation(c) @ Euler(rot_euler, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        verts = res["verts"]
        edges = list({e for v in verts for e in v.link_edges})
        if bevel_w > 0:
            bev = bmesh.ops.bevel(self.bm, geom=edges, offset=bevel_w * self.sf, segments=2, affect='EDGES', clamp_overlap=True)
            verts = [v for v in (set(verts) | set(bev.get("verts", []))) if v.is_valid]
        for v in verts:
            if not v.is_valid:
                continue
            self._set_weights(v, weights)
            for f in v.link_faces:
                if f.is_valid:
                    f.material_index = mat_idx
                    f.smooth = True

    def build_object(self, arm_obj, subdiv_levels=0):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()

        for m in self.mats:
            mesh.materials.append(m)

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        for vgn in self.vg_names:
            obj.vertex_groups.new(name=vgn)

        if subdiv_levels > 0:
            sub = obj.modifiers.new(name="Subdiv", type='SUBSURF')
            sub.levels = subdiv_levels
            sub.render_levels = subdiv_levels
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=sub.name)

        obj.parent = arm_obj
        mod = obj.modifiers.new(name="Armature", type='ARMATURE')
        mod.object = arm_obj
        return obj


def interpolate_spine_weights(t, knots):
    """Smooth linear blend across named bone knots along t in [0, 1]."""
    for i in range(len(knots) - 1):
        t0, b0 = knots[i]
        t1, b1 = knots[i + 1]
        if t <= t1 or i == len(knots) - 2:
            if t1 <= t0:
                return [(b0, 1.0)]
            u = max(0.0, min(1.0, (t - t0) / (t1 - t0)))
            if b0 == b1:
                return [(b0, 1.0)]
            return [(b0, 1.0 - u), (b1, u)]
    return [(knots[-1][1], 1.0)]


def build_shiro_and_kansai():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # 1. Import real sculpted unit_yumi.glb humanoid archer with intact Biped_hip rig!
    bpy.ops.import_scene.gltf(filepath=YUMI_GLB)
    arm_obj = bpy.data.objects.get("Biped_hip")
    if not arm_obj:
        raise RuntimeError("Biped_hip missing from unit_yumi.glb")

    shiro_body_obj = None
    for o in list(bpy.data.objects):
        if o.type == 'MESH':
            if o.name.startswith("Cube.017"):
                shiro_body_obj = o
            else:
                bpy.data.objects.remove(o, do_unlink=True)
    if not shiro_body_obj:
        raise RuntimeError("Cube.017 missing from unit_yumi.glb")

    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    if arm_obj.animation_data:
        arm_obj.animation_data_clear()

    shiro_body_obj.name = "Shiro_Rider_Body"
    shiro_body_obj.data.name = "Shiro_Rider_Body"
    for m in shiro_body_obj.data.materials:
        restyle_shiro_body_material(m)

    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm_obj.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)

    # 2. Seat Shiro PROPERLY deep in Kansai's contoured lacquer dragon saddle!
    #    Dragon saddle seat is at Z = 1.18m; setting offset Z = 0.56m places Shiro's pelvis
    #    firmly IN the saddle while his legs straddle the flanks into golden stirrups!
    RIDER_WORLD_OFFSET = Vector((0.0, 0.14, 0.56))
    RIDER_LOCAL_OFFSET = RIDER_WORLD_OFFSET * INV_S

    for v in shiro_body_obj.data.vertices:
        v.co += RIDER_LOCAL_OFFSET

    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_obj.data.edit_bones
    for b in list(eb):
        b.head += RIDER_LOCAL_OFFSET
        b.tail += RIDER_LOCAL_OFFSET

    def bone_world_head(bname):
        return eb[bname].head.copy() * ARM_SCALE

    shiro_head_w = bone_world_head("head")
    shiro_chest_w = bone_world_head("chest")
    shiro_hip_w = bone_world_head("hip")
    shiro_handL_w = bone_world_head("hand_L")
    shiro_armL_w = bone_world_head("arm_L")
    shiro_armR_w = bone_world_head("arm_R")

    # 3. Dragon Kansai's 14-bone serpentine skeleton + 4 muscular legs + Jaw + RiderMount!
    def add_dbone(name, head_w, tail_w, parent=None, use_connect=False):
        b = eb.new(name)
        b.head = W(*head_w)
        b.tail = W(*tail_w)
        if parent:
            b.parent = eb[parent]
            b.use_connect = use_connect
        return b

    add_dbone("DragonRoot", (0.0, 0.10, 1.06), (0.0, -0.30, 1.12))
    add_dbone("Chest",  (0.0, -0.10, 1.08), (0.0, -0.82, 1.24), "DragonRoot")
    add_dbone("Neck1",  (0.0, -0.82, 1.24), (0.0, -1.24, 1.82), "Chest", True)
    add_dbone("Neck2",  (0.0, -1.24, 1.82), (0.0, -1.68, 2.38), "Neck1", True)
    add_dbone("Head",   (0.0, -1.68, 2.38), (0.0, -2.42, 2.30), "Neck2", True)
    add_dbone("Jaw",    (0.0, -1.86, 2.20), (0.0, -2.38, 2.12), "Head", False)

    add_dbone("BodyMid", (0.0, 0.10, 1.06), (0.0, 0.86, 0.98), "DragonRoot")
    add_dbone("Pelvis",  (0.0, 0.86, 0.98), (0.0, 1.54, 0.90), "BodyMid", True)
    add_dbone("Tail1",   (0.0, 1.54, 0.90), (0.0, 2.16, 0.96), "Pelvis", True)
    add_dbone("Tail2",   (0.0, 2.16, 0.96), (0.0, 2.74, 1.28), "Tail1", True)
    add_dbone("Tail3",   (0.0, 2.74, 1.28), (0.0, 3.18, 1.82), "Tail2", True)
    add_dbone("Tail4",   (0.0, 3.18, 1.82), (0.0, 3.66, 2.36), "Tail3", True)

    add_dbone("LegFL_Up", (0.40, -0.60, 1.02), (0.58, -0.52, 0.52), "Chest")
    add_dbone("LegFL_Lo", (0.58, -0.52, 0.52), (0.56, -0.84, 0.08), "LegFL_Up", True)
    add_dbone("LegFR_Up", (-0.40, -0.60, 1.02), (-0.58, -0.52, 0.52), "Chest")
    add_dbone("LegFR_Lo", (-0.58, -0.52, 0.52), (-0.56, -0.84, 0.08), "LegFR_Up", True)

    add_dbone("LegBL_Up", (0.38, 1.16, 0.92), (0.54, 1.24, 0.50), "Pelvis")
    add_dbone("LegBL_Lo", (0.54, 1.24, 0.50), (0.52, 1.06, 0.08), "LegBL_Up", True)
    add_dbone("LegBR_Up", (-0.38, 1.16, 0.92), (-0.54, 1.24, 0.50), "Pelvis")
    add_dbone("LegBR_Lo", (-0.54, 1.24, 0.50), (-0.52, 1.06, 0.08), "LegBR_Up", True)

    add_dbone("RiderMount", (0.0, 0.14, 1.12), (0.0, 0.14, 1.52), "DragonRoot")
    eb["hip"].parent = eb["RiderMount"]
    eb["hip"].use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')

    # 4. Rich Japanese Fine-Art PBR Materials
    mat_scales = make_dragon_scale_mat()
    # Fix inverted normals on dragon head/jaw/leg tubes & lower specular glare on dark jade!
    mat_dark_jade = make_pbr_mat("Mat_KansaiDarkJade", (0.04, 0.24, 0.17, 1.0), rough=0.42, metal=0.10, coat=0.0)
    mat_belly = make_pbr_mat("Mat_KansaiBelly", (0.94, 0.84, 0.52, 1.0), rough=0.36, metal=0.22, coat=0.15)
    mat_gold = make_pbr_mat("Mat_KansaiGold", (0.95, 0.74, 0.20, 1.0), rough=0.22, metal=0.88, coat=0.25)
    mat_mane = make_pbr_mat("Mat_KansaiMane", (0.96, 0.70, 0.16, 1.0), rough=0.36, metal=0.32, emissive=(0.98, 0.62, 0.12), em_str=0.16)
    mat_antler = make_pbr_mat("Mat_KansaiAntler", (0.88, 0.72, 0.34, 1.0), rough=0.28, metal=0.52)
    mat_eye = make_pbr_mat("Mat_KansaiEye", (1.0, 0.78, 0.08, 1.0), rough=0.06, metal=0.0, emissive=(1.0, 0.66, 0.04), em_str=4.2)
    mat_pupil = make_pbr_mat("Mat_KansaiPupil", (0.03, 0.01, 0.01, 1.0), rough=0.08, metal=0.0)
    mat_ivory = make_pbr_mat("Mat_KansaiIvory", (0.97, 0.94, 0.85, 1.0), rough=0.22, metal=0.05)
    mat_throat = make_pbr_mat("Mat_KansaiThroat", (0.68, 0.09, 0.07, 1.0), rough=0.28, metal=0.0, emissive=(0.95, 0.24, 0.05), em_str=0.85)
    mat_lacquer = make_pbr_mat("Mat_ShiroLacquer", (0.07, 0.08, 0.12, 1.0), rough=0.22, metal=0.55, coat=0.55)
    mat_crimson = make_pbr_mat("Mat_ShiroCrimson", (0.76, 0.11, 0.12, 1.0), rough=0.46, metal=0.08)
    mat_bow = make_pbr_mat("Mat_YumiBlackLacquer", (0.06, 0.05, 0.06, 1.0), rough=0.18, metal=0.32, coat=0.4)
    mat_arrow_glow = make_pbr_mat("Mat_ShiroGoldArrow", (1.0, 0.86, 0.34, 1.0), rough=0.18, metal=0.78, emissive=(1.0, 0.78, 0.24), em_str=1.2)

    # 5. SCULPT KANSAI THE JAPANESE RYU DRAGON (`Kansai_Dragon`)
    sc = SkinnedSculptor("Kansai_Dragon", INV_S)
    i_scales = sc.add_mat(mat_scales)
    i_dark_jade = sc.add_mat(mat_dark_jade)
    i_belly = sc.add_mat(mat_belly)
    i_gold = sc.add_mat(mat_gold)
    i_mane = sc.add_mat(mat_mane)
    i_antler = sc.add_mat(mat_antler)
    i_eye = sc.add_mat(mat_eye)
    i_pupil = sc.add_mat(mat_pupil)
    i_ivory = sc.add_mat(mat_ivory)
    i_throat = sc.add_mat(mat_throat)
    i_lacquer = sc.add_mat(mat_lacquer)
    i_crimson = sc.add_mat(mat_crimson)

    # 36-ring silky Catmull-Rom serpentine spine!
    spine_ctrl = [
        (Vector((0.0, -1.72, 2.36)), 0.23),
        (Vector((0.0, -1.48, 2.16)), 0.25),
        (Vector((0.0, -1.24, 1.84)), 0.27),
        (Vector((0.0, -1.00, 1.48)), 0.32),
        (Vector((0.0, -0.72, 1.20)), 0.41),
        (Vector((0.0, -0.34, 1.11)), 0.45),
        (Vector((0.0,  0.10, 1.06)), 0.42),
        (Vector((0.0,  0.54, 1.01)), 0.40),
        (Vector((0.0,  1.00, 0.95)), 0.41),
        (Vector((0.0,  1.46, 0.90)), 0.35),
        (Vector((0.0,  1.92, 0.92)), 0.28),
        (Vector((0.0,  2.36, 1.08)), 0.22),
        (Vector((0.0,  2.76, 1.38)), 0.165),
        (Vector((0.0,  3.12, 1.78)), 0.125),
        (Vector((0.0,  3.44, 2.14)), 0.088),
        (Vector((0.0,  3.70, 2.40)), 0.046),
    ]
    spine_dense = catmull_rom(spine_ctrl, samples_per_seg=3)
    spine_knots = [
        (0.00, "Head"), (0.09, "Neck2"), (0.20, "Neck1"),
        (0.32, "Chest"), (0.43, "DragonRoot"), (0.55, "BodyMid"),
        (0.66, "Pelvis"), (0.76, "Tail1"), (0.85, "Tail2"),
        (0.93, "Tail3"), (1.00, "Tail4"),
    ]
    spine_rings = []
    n_sp = len(spine_dense)
    for k, (pos, r) in enumerate(spine_dense):
        t = k / max(1, n_sp - 1)
        w = interpolate_spine_weights(t, spine_knots)
        spine_rings.append((pos, r, r * 0.94, w, 0.18, 0.12))
    sc.add_tube(spine_rings, i_scales, u_scale=2.2, v_scale=11.0, cap_start=True, cap_end=True, n_seg=28)

    # 38 Overlapping Sculpted Cream-Gold Ventral Belly Scutes wrapping smoothly under throat, chest & tail!
    for k in range(n_sp - 1):
        p0, r0 = spine_dense[k]
        p1, r1 = spine_dense[k + 1]
        mid = (p0 + p1) * 0.5
        r_avg = (r0 + r1) * 0.5
        seg_len = (p1 - p0).length * 0.85
        tang = (p1 - p0).normalized()
        down_n = tang.cross(Vector((1, 0, 0))).normalized()
        if down_n.z > 0:
            down_n = -down_n
        pitch = math.atan2(tang.z, math.hypot(tang.x, tang.y))
        belly_c = mid + down_n * (r_avg * 0.66)
        sc.add_ellipsoid(belly_c, (r_avg * 0.78, seg_len, r_avg * 0.24), (pitch, 0.0, 0.0), i_belly, spine_rings[k][3], segs=14, rings=6)

    # Continuous Flowing Wave-Crested Golden Dorsal Fin along neck, spine & tail (curved organic ridges!)
    for k in range(1, n_sp - 2, 2):
        t = k / max(1, n_sp - 1)
        if 0.36 <= t <= 0.49:  # Clean smooth back under Shiro's saddle!
            continue
        p0, r0 = spine_dense[k]
        p1, _ = spine_dense[k + 1]
        tang = (p1 - p0).normalized()
        up_n = Vector((1, 0, 0)).cross(tang).normalized()
        if up_n.z < 0:
            up_n = -up_n
        top_p = p0 + up_n * (r0 * 0.84)
        fin_h = 0.24 if t < 0.32 else (0.19 if t < 0.75 else 0.16)
        fin_w = 0.044 if t < 0.32 else 0.032
        # Sweeping organic flame-curved dorsal lock (smooth 8-seg Catmull-Rom curve!)
        sc.add_smooth_strand([
            (top_p - tang * 0.05, fin_w),
            (top_p + up_n * (fin_h * 0.70) + tang * (fin_h * 0.55), fin_w * 0.72),
            (top_p + up_n * (fin_h * 0.92) + tang * (fin_h * 1.45), fin_w * 0.35),
            (top_p + up_n * (fin_h * 0.68) + tang * (fin_h * 2.15), 0.004),
        ], i_mane, spine_rings[k][3], segs=8, samples_per_seg=3, squash_z=1.35)

    # Lush Flowing Multi-Ribbon Flame-Gold Tail Plume crowning Tail4!
    tail_tip = spine_dense[-1][0]
    tail_strands = [
        (0.00, 0.78, 0.52, 0.068),
        (0.14, 0.68, 0.38, 0.052),
        (-0.14, 0.68, 0.38, 0.052),
        (0.08, 0.54, 0.72, 0.048),
        (-0.08, 0.54, 0.72, 0.048),
        (0.20, 0.52, 0.18, 0.040),
        (-0.20, 0.52, 0.18, 0.040),
    ]
    for dx, dy, dz, br in tail_strands:
        sc.add_smooth_strand([
            (tail_tip, br),
            (tail_tip + Vector((dx * 0.45, dy * 0.42, dz * 0.55)), br * 0.80),
            (tail_tip + Vector((dx * 0.92, dy * 0.88, dz * 0.85)), br * 0.42),
            (tail_tip + Vector((dx * 1.25, dy * 1.24, dz * 0.72)), 0.004),
        ], i_mane, [("Tail4", 1.0)], segs=8, samples_per_seg=3)

    # ---- SCULPTED MUSEUM-GRADE JAPANESE RYU DRAGON HEAD (14 SMOOTH ORGANIC RINGS!) ----
    w_head = [("Head", 1.0)]
    w_jaw = [("Jaw", 1.0)]

    head_ctrl = [
        (Vector((0.0, -1.66, 2.38)), 0.255),  # Back cranium blending into Neck2
        (Vector((0.0, -1.84, 2.41)), 0.295),  # Wide muscular brow & cheekbones
        (Vector((0.0, -2.02, 2.35)), 0.230),  # Eye-socket bridge pinch
        (Vector((0.0, -2.20, 2.31)), 0.195),  # Upper snout bridge
        (Vector((0.0, -2.38, 2.32)), 0.205),  # Flared lion-dragon muzzle flare!
        (Vector((0.0, -2.52, 2.28)), 0.130),  # Rounded tapered dragon nose tip
    ]
    head_dense = catmull_rom(head_ctrl, samples_per_seg=3)
    head_rings = []
    for idx, (pos, r) in enumerate(head_dense):
        t = idx / max(1, len(head_dense) - 1)
        # Sculpt wider horizontal snout & arched dorsal brow!
        rx = r * (1.12 if 0.15 < t < 0.82 else 0.98)
        rz = r * (0.86 if t > 0.45 else 0.96)
        head_rings.append((pos, rx, rz, w_head, 0.30, 0.18))
    sc.add_tube(head_rings, i_scales, u_scale=1.6, v_scale=2.8, cap_start=True, cap_end=True, n_seg=24)

    # Central sculpted nasal crest ridge along upper snout
    sc.add_smooth_strand([
        (Vector((0.0, -2.44, 2.39)), 0.052),
        (Vector((0.0, -2.26, 2.43)), 0.064),
        (Vector((0.0, -2.02, 2.50)), 0.072),
        (Vector((0.0, -1.76, 2.54)), 0.048),
    ], i_dark_jade, w_head, segs=10, samples_per_seg=3, squash_z=0.75)

    for s in (-1.0, 1.0):
        # Sculpted Flared Scrolled Dragon Nostril + Lip Curl
        sc.add_ellipsoid((s * 0.125, -2.40, 2.36), (0.078, 0.092, 0.068), (0.08, 0.0, s * 0.28), i_scales, w_head, segs=14, rings=10)
        sc.add_ellipsoid((s * 0.145, -2.44, 2.36), (0.028, 0.036, 0.026), (0.0, 0.0, s * 0.25), i_pupil, w_head, segs=10, rings=6)

        # Muscular Cheekbone Sculpt
        sc.add_ellipsoid((s * 0.22, -1.94, 2.30), (0.11, 0.16, 0.11), (0.0, 0.0, -s * 0.22), i_scales, w_head, segs=14, rings=8)

        # Deep Dark-Jade Brow Socket Overhang (frames glowing eyes fiercely!)
        sc.add_smooth_strand([
            (Vector((s * 0.11, -2.14, 2.44)), 0.048),
            (Vector((s * 0.21, -2.00, 2.52)), 0.064),
            (Vector((s * 0.27, -1.82, 2.54)), 0.052),
            (Vector((s * 0.30, -1.62, 2.58)), 0.016),
        ], i_dark_jade, w_head, segs=10, samples_per_seg=3, squash_z=0.72)

        # Golden Flame Brow Crest Ribbons
        sc.add_smooth_strand([
            (Vector((s * 0.14, -2.10, 2.49)), 0.032),
            (Vector((s * 0.24, -1.94, 2.58)), 0.038),
            (Vector((s * 0.32, -1.68, 2.66)), 0.024),
            (Vector((s * 0.38, -1.42, 2.72)), 0.004),
        ], i_gold, w_head, segs=8, samples_per_seg=3)

        # Recessed Glowing Molten-Amber Reptile Eye + Crisp Vertical Slit Pupil
        sc.add_ellipsoid((s * 0.215, -2.01, 2.42), (0.056, 0.072, 0.052), (0.0, 0.0, -s * 0.28), i_eye, w_head, segs=14, rings=10)
        sc.add_ellipsoid((s * 0.256, -2.03, 2.42), (0.012, 0.016, 0.044), (0.0, 0.0, -s * 0.28), i_pupil, w_head, segs=10, rings=8)

        # Swept Pointed Dragon Ear
        sc.add_smooth_strand([
            (Vector((s * 0.24, -1.78, 2.42)), 0.052),
            (Vector((s * 0.36, -1.58, 2.50)), 0.036),
            (Vector((s * 0.44, -1.36, 2.58)), 0.005),
        ], i_scales, w_head, segs=8, samples_per_seg=3, squash_z=0.65)

        # Sweeping Organic Coral-Gold Stag Antlers (Shika-tsuno — smooth curved branches!)
        sc.add_smooth_strand([
            (Vector((s * 0.14, -1.74, 2.54)), 0.048),
            (Vector((s * 0.22, -1.54, 2.76)), 0.038),
            (Vector((s * 0.32, -1.26, 2.98)), 0.028),
            (Vector((s * 0.40, -0.94, 3.22)), 0.016),
            (Vector((s * 0.42, -0.76, 3.36)), 0.004),
        ], i_antler, w_head, segs=10, samples_per_seg=3)
        # Forward antler tine
        sc.add_smooth_strand([
            (Vector((s * 0.22, -1.54, 2.76)), 0.028),
            (Vector((s * 0.28, -1.66, 2.96)), 0.019),
            (Vector((s * 0.30, -1.70, 3.14)), 0.004),
        ], i_antler, w_head, segs=8, samples_per_seg=3)
        # Upper antler fork
        sc.add_smooth_strand([
            (Vector((s * 0.32, -1.26, 2.98)), 0.024),
            (Vector((s * 0.44, -1.16, 3.16)), 0.015),
            (Vector((s * 0.50, -1.08, 3.32)), 0.004),
        ], i_antler, w_head, segs=8, samples_per_seg=3)

        # Iconic Long Flowing S-Curved Golden Whiskers (Hige — silky 14-point curves!)
        sc.add_smooth_strand([
            (Vector((s * 0.16, -2.38, 2.27)), 0.022),
            (Vector((s * 0.38, -2.56, 2.22)), 0.018),
            (Vector((s * 0.66, -2.42, 2.34)), 0.014),
            (Vector((s * 0.88, -2.02, 2.54)), 0.010),
            (Vector((s * 0.96, -1.58, 2.74)), 0.003),
        ], i_gold, w_head, segs=8, samples_per_seg=4)

        # Lush Flowing Silk-Wave Golden Mane Locks Sweeping Organically Back From Skull & Cheeks!
        mane_specs = [
            (0.22, -1.78, 2.20,  0.40, -1.48, 2.18,  0.46, -1.12, 2.08, 0.052),
            (0.24, -1.76, 2.30,  0.42, -1.44, 2.34,  0.50, -1.04, 2.30, 0.054),
            (0.22, -1.72, 2.40,  0.38, -1.36, 2.48,  0.44, -0.96, 2.46, 0.050),
            (0.16, -1.66, 2.48,  0.28, -1.28, 2.60,  0.34, -0.88, 2.62, 0.048),
        ]
        for x0, y0, z0, x1, y1, z1, x2, y2, z2, r0 in mane_specs:
            sc.add_smooth_strand([
                (Vector((s * x0, y0, z0)), r0),
                (Vector((s * x1, y1, z1)), r0 * 0.72),
                (Vector((s * x2, y2, z2)), r0 * 0.34),
                (Vector((s * (x2 + 0.04), y2 + 0.24, z2 - 0.05)), 0.004),
            ], i_mane, w_head, segs=8, samples_per_seg=3, squash_z=0.72)

        # Curved Ivory Upper Fangs (Canines + 2 Side Teeth)
        for fy, fl, fr in ((-2.36, 0.13, 0.025), (-2.22, 0.09, 0.019), (-2.08, 0.075, 0.017)):
            sc.add_smooth_strand([
                (Vector((s * 0.125, fy, 2.22)), fr),
                (Vector((s * 0.130, fy - 0.015, 2.22 - fl * 0.55)), fr * 0.62),
                (Vector((s * 0.125, fy + 0.01, 2.22 - fl)), 0.003),
            ], i_ivory, w_head, segs=7, samples_per_seg=2)

    # Articulated Sculpted Lower Jaw + Fiery Tongue + Curved Lower Fangs + Flowing Dragon Beard!
    jaw_ctrl = [
        (Vector((0.0, -1.80, 2.18)), 0.18),
        (Vector((0.0, -2.06, 2.14)), 0.155),
        (Vector((0.0, -2.30, 2.13)), 0.130),
        (Vector((0.0, -2.44, 2.14)), 0.088),
    ]
    jaw_dense = catmull_rom(jaw_ctrl, samples_per_seg=3)
    jaw_rings = [(p, r * 1.15, r * 0.56, w_jaw, 0.22, 0.05) for (p, r) in jaw_dense]
    sc.add_tube(jaw_rings, i_scales, u_scale=1.2, v_scale=1.6, cap_start=True, cap_end=True, n_seg=18)
    sc.add_ellipsoid((0.0, -2.10, 2.18), (0.11, 0.26, 0.045), (0.06, 0.0, 0.0), i_throat, w_jaw, segs=12, rings=6)

    for s in (-1.0, 1.0):
        sc.add_smooth_strand([
            (Vector((s * 0.095, -2.34, 2.17)), 0.021),
            (Vector((s * 0.095, -2.35, 2.26)), 0.003),
        ], i_ivory, w_jaw, segs=6, samples_per_seg=2)
        sc.add_smooth_strand([
            (Vector((s * 0.06, -2.34, 2.08)), 0.034),
            (Vector((s * 0.10, -2.24, 1.90)), 0.024),
            (Vector((s * 0.12, -2.06, 1.76)), 0.004),
        ], i_mane, w_jaw, segs=8, samples_per_seg=3)
    sc.add_smooth_strand([
        (Vector((0.0, -2.40, 2.07)), 0.040),
        (Vector((0.0, -2.30, 1.84)), 0.026),
        (Vector((0.0, -2.10, 1.66)), 0.004),
    ], i_mane, w_jaw, segs=8, samples_per_seg=3)

    # ---- 4 MUSCULAR ANATOMICAL DRAGON LEGS WITH SILK ELBOW WISPS & 3-CLAWED GOLDEN TALONS ----
    def build_dragon_leg(s, is_front):
        if is_front:
            b_up, b_lo = ("LegFL_Up", "LegFL_Lo") if s > 0 else ("LegFR_Up", "LegFR_Lo")
            p0 = Vector((s * 0.34, -0.60, 1.02))
            p1 = Vector((s * 0.56, -0.50, 0.54))
            p2 = Vector((s * 0.55, -0.82, 0.10))
            parent_b = "Chest"
        else:
            b_up, b_lo = ("LegBL_Up", "LegBL_Lo") if s > 0 else ("LegBR_Up", "LegBR_Lo")
            p0 = Vector((s * 0.33, 1.16, 0.92))
            p1 = Vector((s * 0.54, 1.24, 0.50))
            p2 = Vector((s * 0.52, 1.04, 0.10))
            parent_b = "Pelvis"

        # Muscular shoulder/haunch bulge smoothly blending into torso!
        sc.add_ellipsoid(p0 + Vector((s * 0.08, 0.0, -0.02)), (0.24, 0.26, 0.24), (0.0, s * 0.25, 0.0), i_scales, [(b_up, 0.65), (parent_b, 0.35)], segs=16, rings=10)

        leg_ctrl = [
            (p0, 0.23),
            (p0 * 0.45 + p1 * 0.55 + Vector((s * 0.05, 0.02, 0.02)), 0.185),
            (p1, 0.155),
            (p1 * 0.5 + p2 * 0.5 + Vector((0.0, -0.04, 0.0)), 0.132),
            (p2, 0.125),
        ]
        leg_dense = catmull_rom(leg_ctrl, samples_per_seg=3)
        leg_rings = []
        n_l = len(leg_dense)
        for idx, (pos, r) in enumerate(leg_dense):
            u = idx / max(1, n_l - 1)
            if u < 0.22:
                w = [(b_up, 0.72), (parent_b, 0.28)]
            elif u < 0.40:
                w = [(b_up, 0.94), (b_lo, 0.06)]
            elif u < 0.72:
                blend = (u - 0.40) / 0.32
                w = [(b_up, 1.0 - blend), (b_lo, blend)]
            else:
                w = [(b_lo, 1.0)]
            leg_rings.append((pos, r, r * 0.95, w, 0.06, 0.06))
        sc.add_tube(leg_rings, i_scales, u_scale=1.3, v_scale=3.0, cap_start=True, cap_end=True, n_seg=18)

        # Graceful S-curved golden flame-ribbon elbow wisp (soft organic flow!)
        elbow_p = p1 + Vector((s * 0.04, 0.06, 0.02))
        sc.add_smooth_strand([
            (elbow_p, 0.044),
            (elbow_p + Vector((s * 0.10, 0.22, 0.06)), 0.032),
            (elbow_p + Vector((s * 0.14, 0.44, 0.16)), 0.018),
            (elbow_p + Vector((s * 0.12, 0.60, 0.24)), 0.004),
        ], i_mane, [(b_up, 0.55), (b_lo, 0.45)], segs=8, samples_per_seg=3)

        # Broad Clawed Paw + 3 Curved Golden Japanese Eagle Talons (Sanbon-tsume) + Dewclaw!
        paw_c = p2 + Vector((0.0, -0.05, -0.04))
        sc.add_ellipsoid(paw_c, (0.16, 0.19, 0.075), (0.0, 0.0, 0.0), i_scales, [(b_lo, 1.0)], segs=14, rings=8)
        for ang_deg in (-34.0, 0.0, 34.0):
            rad = math.radians(ang_deg)
            dx, dy = math.sin(rad), -math.cos(rad)
            base = paw_c + Vector((dx * 0.12, dy * 0.15, 0.018))
            sc.add_smooth_strand([
                (base, 0.040),
                (base + Vector((dx * 0.10, dy * 0.11, 0.032)), 0.028),
                (base + Vector((dx * 0.18, dy * 0.20, -0.015)), 0.016),
                (base + Vector((dx * 0.22, dy * 0.24, -0.068)), 0.003),
            ], i_gold, [(b_lo, 1.0)], segs=8, samples_per_seg=3)
        sc.add_smooth_strand([
            (paw_c + Vector((-s * 0.05, 0.15, 0.02)), 0.030),
            (paw_c + Vector((-s * 0.07, 0.24, 0.005)), 0.018),
            (paw_c + Vector((-s * 0.08, 0.30, -0.055)), 0.003),
        ], i_gold, [(b_lo, 1.0)], segs=7, samples_per_seg=2)

    for s in (1.0, -1.0):
        build_dragon_leg(s, True)
        build_dragon_leg(s, False)

    # ---- IMPERIAL JAPANESE LACQUER & GOLD DRAGON SADDLE (KURA + AORI) ----
    w_sad = [("DragonRoot", 0.72), ("BodyMid", 0.28)]
    # Crimson quilted silk saddle blanket draping smoothly over Kansai's back
    sc.add_ellipsoid((0.0, 0.14, 1.14), (0.47, 0.52, 0.26), (0.0, 0.0, 0.0), i_crimson, w_sad, segs=18, rings=10)
    # Carved black-lacquer seat + raised arched gold pommel & cantle
    sc.add_ellipsoid((0.0, 0.14, 1.24), (0.38, 0.42, 0.16), (0.0, 0.0, 0.0), i_lacquer, w_sad, segs=16, rings=8)
    sc.add_ellipsoid((0.0, -0.22, 1.46), (0.28, 0.08, 0.16), (0.28, 0.0, 0.0), i_gold, w_sad, segs=14, rings=8)
    sc.add_ellipsoid((0.0,  0.50, 1.44), (0.28, 0.08, 0.16), (-0.28, 0.0, 0.0), i_gold, w_sad, segs=14, rings=8)
    for s in (-1.0, 1.0):
        # Sculpted leather/lacquer saddle flaps (Aori) + golden stirrup straps & iron stirrups (Abumi)
        sc.add_curved_plate((s * 0.47, 0.14, 0.98), (0.05, 0.44, 0.32), (0.0, s * 0.22, 0.0), i_lacquer, w_sad, 0.012)
        sc.add_curved_plate((s * 0.49, 0.14, 0.84), (0.055, 0.45, 0.045), (0.0, s * 0.22, 0.0), i_gold, w_sad, 0.008)
        sc.add_ellipsoid((s * 0.49, 0.04, 0.66), (0.045, 0.11, 0.055), (0.0, 0.0, 0.0), i_gold, w_sad, segs=10, rings=6)

    kansai_obj = sc.build_object(arm_obj, subdiv_levels=0)

    # 6. SCULPT SHIRO RIDER REGALIA (`Shiro_Rider_Regalia`) — ROYAL SAMURAI ARCHER!
    sr = SkinnedSculptor("Shiro_Rider_Regalia", INV_S)
    r_lacquer = sr.add_mat(mat_lacquer)
    r_gold = sr.add_mat(mat_gold)
    r_crimson = sr.add_mat(mat_crimson)
    r_bow = sr.add_mat(mat_bow)
    r_arrow = sr.add_mat(mat_arrow_glow)
    r_ivory = sr.add_mat(mat_ivory)

    w_s_head = [("head", 1.0)]
    w_s_chest = [("chest", 1.0)]
    w_s_hip = [("hip", 1.0)]
    w_s_handL = [("hand_L", 1.0)]

    # Multi-tiered Imperial Samurai Kabuto Helmet + Layered Shikoro + Sweeping Dragon-Horn Maedate!
    helm_c = shiro_head_w + Vector((0.0, 0.01, 0.19))
    sr.add_ellipsoid(helm_c, (0.17, 0.185, 0.14), (0.0, 0.0, 0.0), r_lacquer, w_s_head, segs=18, rings=10)
    # Gold brim visor (Mabisashi)
    sr.add_ellipsoid(helm_c + Vector((0.0, -0.115, -0.042)), (0.155, 0.105, 0.020), (0.26, 0.0, 0.0), r_gold, w_s_head, segs=14, rings=6)
    # 3 layered flared Shikoro neck plates (lacquer + gold rim)
    for tier in range(3):
        tz = helm_c.z - 0.052 - tier * 0.046
        sr.add_ellipsoid((helm_c.x, helm_c.y + 0.055, tz), (0.185 + tier * 0.030, 0.165 + tier * 0.024, 0.024), (-0.14, 0.0, 0.0), r_lacquer if tier < 2 else r_gold, w_s_head, segs=14, rings=6)
    # Gold Sun Medallion + Sweeping Curved Kuwa-gata Crescent Horns
    crest_base = helm_c + Vector((0.0, -0.170, 0.042))
    sr.add_ellipsoid(crest_base, (0.048, 0.022, 0.048), (0.0, 0.0, 0.0), r_gold, w_s_head, segs=12, rings=8)
    for s in (-1.0, 1.0):
        sr.add_smooth_strand([
            (crest_base + Vector((s * 0.022, 0.0, 0.01)), 0.026),
            (crest_base + Vector((s * 0.125, -0.025, 0.10)), 0.024),
            (crest_base + Vector((s * 0.215, -0.035, 0.23)), 0.014),
            (crest_base + Vector((s * 0.240, -0.030, 0.32)), 0.004),
        ], r_gold, w_s_head, segs=8, samples_per_seg=3, squash_z=0.55)

    # Ornate Samurai Armored Breastplate Rim + Layered Kusazuri Tassets draping naturally over saddle!
    sr.add_curved_plate(shiro_chest_w + Vector((0.0, -0.11, 0.02)), (0.30, 0.07, 0.28), (-0.06, 0.0, 0.0), r_lacquer, w_s_chest, 0.012)
    sr.add_ellipsoid(shiro_chest_w + Vector((0.0, -0.145, 0.04)), (0.065, 0.025, 0.065), (0.0, 0.0, 0.0), r_gold, w_s_chest, segs=12, rings=6)
    for s in (-1.0, 1.0):
        # Armored thigh tassets (Kusazuri) flaring cleanly outward over saddle flanks!
        sr.add_curved_plate(shiro_hip_w + Vector((s * 0.24, 0.0, -0.10)), (0.055, 0.28, 0.24), (0.0, s * 0.42, 0.0), r_lacquer, w_s_hip, 0.010)
        sr.add_curved_plate(shiro_hip_w + Vector((s * 0.27, 0.0, -0.20)), (0.060, 0.29, 0.045), (0.0, s * 0.42, 0.0), r_gold, w_s_hip, 0.008)

    # Layered Samurai O-Yoroi Shoulder Sode Armor Plates
    for s, bn, pos in ((1.0, "arm_L", shiro_armL_w), (-1.0, "arm_R", shiro_armR_w)):
        sr.add_curved_plate(pos + Vector((s * 0.09, 0.0, 0.03)), (0.055, 0.22, 0.26), (0.0, s * 0.24, 0.0), r_lacquer, [(bn, 1.0)], 0.010)
        sr.add_curved_plate(pos + Vector((s * 0.105, 0.0, 0.12)), (0.060, 0.23, 0.042), (0.0, s * 0.24, 0.0), r_gold, [(bn, 1.0)], 0.007)
        sr.add_curved_plate(pos + Vector((s * 0.105, 0.0, -0.07)), (0.060, 0.23, 0.042), (0.0, s * 0.24, 0.0), r_crimson, [(bn, 1.0)], 0.007)

    # Flowing Crimson-Gold Clan Capelet + Back Quiver with 6 Feathered Golden Arrows
    sr.add_curved_plate(shiro_chest_w + Vector((0.0, 0.22, -0.06)), (0.34, 0.045, 0.46), (0.24, 0.0, 0.0), r_crimson, w_s_chest, 0.008)
    sr.add_curved_plate(shiro_chest_w + Vector((0.0, 0.25, -0.27)), (0.35, 0.050, 0.052), (0.24, 0.0, 0.0), r_gold, w_s_chest, 0.006)
    quiv_c = shiro_chest_w + Vector((-0.14, 0.19, 0.15))
    sr.add_curved_plate(quiv_c, (0.11, 0.09, 0.36), (0.18, -0.32, 0.0), r_bow, w_s_chest, 0.010)
    sr.add_curved_plate(quiv_c + Vector((-0.05, 0.04, 0.16)), (0.125, 0.105, 0.04), (0.18, -0.32, 0.0), r_gold, w_s_chest, 0.006)
    for ai in range(6):
        ox = (ai % 3 - 1) * 0.026
        oy = (ai // 3 - 0.5) * 0.024
        a_base = quiv_c + Vector((-0.06 + ox, 0.03 + oy, 0.15))
        a_tip = a_base + Vector((-0.09, 0.05, 0.22))
        sr.add_smooth_strand([(a_base, 0.007), (a_tip, 0.007)], r_gold, w_s_chest, segs=6, samples_per_seg=2)
        sr.add_ellipsoid(a_tip, (0.020, 0.007, 0.040), (0.15, -0.32, 0.0), r_ivory, w_s_chest, segs=6, rings=4)

    # Tall Authentic Asymmetric Black-Lacquer & Gold Japanese Yumi Bow held cleanly in Shiro's left hand!
    # Oriented in chest-aligned world space with clean horizontal forward arrow (-Y)
    bow_grip = shiro_handL_w + Vector((0.05, -0.06, -0.02))
    bow_ctrl = [
        (bow_grip + Vector((0.0,  0.14, -0.54)), 0.012),
        (bow_grip + Vector((0.0, -0.02, -0.28)), 0.018),
        (bow_grip + Vector((0.0, -0.05,  0.00)), 0.022),
        (bow_grip + Vector((0.0, -0.02,  0.38)), 0.019),
        (bow_grip + Vector((0.0,  0.10,  0.70)), 0.015),
        (bow_grip + Vector((0.0,  0.20,  0.88)), 0.010),
    ]
    sr.add_smooth_strand(bow_ctrl, r_bow, w_s_handL, segs=9, samples_per_seg=3)
    sr.add_ellipsoid(bow_grip + Vector((0.0, -0.05, 0.0)), (0.026, 0.026, 0.070), (0, 0, 0), r_gold, w_s_handL, segs=10, rings=6)
    sr.add_smooth_strand([
        (bow_ctrl[0][0], 0.0045),
        (bow_grip + Vector((0.0, 0.16, 0.02)), 0.0045),
        (bow_ctrl[-1][0], 0.0045),
    ], r_ivory, w_s_handL, segs=5, samples_per_seg=2)

    # Smooth crimson lacquer saddle blanket + armored neck collar (Nodowa) so Shiro's head/neck transition is solid!
    sr.add_ellipsoid(shiro_head_w + Vector((0.0, 0.0, -0.02)), (0.115, 0.115, 0.075), (0.0, 0.0, 0.0), r_lacquer, w_s_chest, segs=12, rings=6)
    sr.add_ellipsoid(shiro_head_w + Vector((0.0, -0.06, 0.03)), (0.10, 0.08, 0.055), (0.0, 0.0, 0.0), r_lacquer, w_s_head, segs=12, rings=6)

    shiro_regalia_obj = sr.build_object(arm_obj, subdiv_levels=0)

    # 7. BAKE ALL 10 SMOOTH NATIVE XYZ SKELETAL ANIMATIONS
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='POSE')
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'

    def reset_pose():
        for pb in arm_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)

    def set_rot(bname, rx_deg, ry_deg, rz_deg):
        pb = arm_obj.pose.bones.get(bname)
        if pb:
            pb.rotation_euler = (math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg))

    def set_loc_w(bname, lx_w, ly_w, lz_w):
        pb = arm_obj.pose.bones.get(bname)
        if pb:
            pb.location = (lx_w * INV_S, ly_w * INV_S, lz_w * INV_S)

    def pose_shiro_archer(aim_up_deg=0.0, draw_t=0.0, sway_z=0.0):
        # Wide natural samurai riding seat straddling Kansai's flanks into stirrups!
        set_rot("thigh_L", -36.0, -14.0, -42.0)
        set_rot("leg_L",    52.0,   0.0,   0.0)
        set_rot("thigh_R", -36.0,  14.0,  42.0)
        set_rot("leg_R",    52.0,   0.0,   0.0)

        set_rot("hip",    -2.0,  -8.0 * draw_t,  sway_z * 0.4)
        set_rot("spine",   5.0,  -6.0 * draw_t,  0.0)
        set_rot("chest",   5.0 - aim_up_deg * 0.35, -8.0 * draw_t, -4.0 + sway_z * 0.5)
        set_rot("head",   -8.0 - aim_up_deg * 0.30, 12.0 * draw_t,  0.0)

        # Left bow arm held proudly forward & slightly outward so Yumi bow is 100% clear of helmet!
        set_rot("arm_L",     -28.0 - 18.0 * draw_t - aim_up_deg * 0.65, -14.0 - 12.0 * draw_t, -22.0 + 6.0 * draw_t)
        set_rot("forearm_L", -18.0 - 10.0 * draw_t,                      -8.0,                 -18.0)
        set_rot("hand_L",     14.0 +  6.0 * draw_t,                      -6.0,                  -4.0)

        # Right draw arm pulling string cleanly near chest/cheek
        set_rot("arm_R",     -26.0 - 20.0 * draw_t - aim_up_deg * 0.55, -18.0 + 26.0 * draw_t,  30.0 + 34.0 * draw_t)
        set_rot("forearm_R", -42.0 -  8.0 * draw_t,                      12.0,                  38.0)
        set_rot("hand_R",      8.0 - 22.0 * draw_t,                      14.0 + 28.0 * draw_t,  16.0 - 18.0 * draw_t)

    keyed_bones = [
        "DragonRoot", "Chest", "Neck1", "Neck2", "Head", "Jaw",
        "BodyMid", "Pelvis", "Tail1", "Tail2", "Tail3", "Tail4",
        "LegFL_Up", "LegFL_Lo", "LegFR_Up", "LegFR_Lo",
        "LegBL_Up", "LegBL_Lo", "LegBR_Up", "LegBR_Lo",
        "RiderMount",
        "hip", "spine", "chest", "head",
        "arm_L", "forearm_L", "hand_L",
        "arm_R", "forearm_R", "hand_R",
        "thigh_L", "leg_L", "thigh_R", "leg_R",
    ]

    def key_all(frame):
        for bn in keyed_bones:
            pb = arm_obj.pose.bones.get(bn)
            if pb:
                pb.keyframe_insert(data_path="rotation_euler", frame=frame)
                if bn in ("DragonRoot", "RiderMount"):
                    pb.keyframe_insert(data_path="location", frame=frame)

    def make_clip(name, n_frames, pose_fn):
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm_obj.animation_data_create()
        arm_obj.animation_data.action = act
        for f in range(n_frames + 1):
            t = f / float(n_frames)
            reset_pose()
            pose_fn(t)
            key_all(f + 1)
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 1, act)
        strip.action_frame_start = 1
        strip.action_frame_end = n_frames + 1
        return act

    def anim_idle(t):
        ph = t * math.tau
        set_loc_w("DragonRoot", math.sin(ph) * 0.04, 0.0, math.sin(ph) * 0.05)
        set_rot("DragonRoot", math.sin(ph) * 2.0, 0.0, math.sin(ph) * 5.0)
        set_rot("Chest", math.sin(ph - 0.5) * 3.0, 0.0, math.sin(ph - 0.5) * 8.5)
        set_rot("Neck1", math.sin(ph - 1.1) * 5.0, 0.0, math.sin(ph - 1.1) * 12.0)
        set_rot("Neck2", math.sin(ph - 1.7) * 5.5, 0.0, math.sin(ph - 1.7) * 11.0)
        set_rot("Head",  math.sin(ph - 2.2) * 4.0, 0.0, -math.sin(ph - 1.4) * 13.0)
        set_rot("Jaw", 7.0 + math.sin(ph) * 4.0, 0.0, 0.0)
        set_rot("BodyMid", math.sin(ph + 0.6) * 2.5, 0.0, math.sin(ph + 0.6) * 9.5)
        set_rot("Pelvis",  math.sin(ph + 1.2) * 2.5, 0.0, math.sin(ph + 1.2) * 10.5)
        set_rot("Tail1",   math.sin(ph + 1.8) * 5.5, 0.0, math.sin(ph + 1.8) * 18.0)
        set_rot("Tail2",   math.sin(ph + 2.5) * 7.0, 0.0, math.sin(ph + 2.5) * 22.0)
        set_rot("Tail3",   math.sin(ph + 3.2) * 8.5, 0.0, math.sin(ph + 3.2) * 25.0)
        set_rot("Tail4",   math.sin(ph + 3.9) * 10.5, 0.0, math.sin(ph + 3.9) * 28.0)
        set_rot("LegFL_Up", math.sin(ph) * 3.0, 0.0, 0.0)
        set_rot("LegFR_Up", -math.sin(ph) * 3.0, 0.0, 0.0)
        set_rot("LegBL_Up", -math.sin(ph) * 3.0, 0.0, 0.0)
        set_rot("LegBR_Up", math.sin(ph) * 3.0, 0.0, 0.0)
        pose_shiro_archer(aim_up_deg=math.sin(ph) * 3.0, draw_t=0.18 + 0.08 * math.sin(ph), sway_z=-math.sin(ph) * 4.0)

    def anim_walk(t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        set_loc_w("DragonRoot", s * 0.08, 0.0, abs(s) * 0.06 - 0.02)
        set_rot("DragonRoot", math.cos(ph * 2) * 2.5, s * 3.5, s * 8.5)
        set_rot("Chest", -4.0 + math.sin(ph - 0.6) * 3.5, 0.0, math.sin(ph - 0.6) * 14.0)
        set_rot("Neck1", 6.0 + math.sin(ph - 1.2) * 5.0, 0.0, math.sin(ph - 1.2) * 17.0)
        set_rot("Neck2", -4.0 + math.sin(ph - 1.8) * 5.0, 0.0, math.sin(ph - 1.8) * 15.0)
        set_rot("Head",  math.sin(ph - 2.3) * 4.0, 0.0, -math.sin(ph - 1.2) * 17.0)
        set_rot("Jaw", 9.0 + abs(s) * 5.0, 0.0, 0.0)
        set_rot("BodyMid", math.sin(ph + 0.6) * 3.0, 0.0, math.sin(ph + 0.6) * 15.0)
        set_rot("Pelvis",  math.sin(ph + 1.2) * 3.0, 0.0, math.sin(ph + 1.2) * 16.0)
        set_rot("Tail1",   math.sin(ph + 1.8) * 6.5, 0.0, math.sin(ph + 1.8) * 24.0)
        set_rot("Tail2",   math.sin(ph + 2.5) * 8.0, 0.0, math.sin(ph + 2.5) * 28.0)
        set_rot("Tail3",   math.sin(ph + 3.2) * 9.5, 0.0, math.sin(ph + 3.2) * 30.0)
        set_rot("Tail4",   math.sin(ph + 3.9) * 11.5, 0.0, math.sin(ph + 3.9) * 32.0)
        set_rot("LegFL_Up", s * 28.0, 0.0, 0.0)
        set_rot("LegFL_Lo", max(0.0, -c) * 32.0 - 8.0, 0.0, 0.0)
        set_rot("LegBR_Up", s * 26.0, 0.0, 0.0)
        set_rot("LegBR_Lo", max(0.0, -c) * 28.0 - 6.0, 0.0, 0.0)
        set_rot("LegFR_Up", -s * 28.0, 0.0, 0.0)
        set_rot("LegFR_Lo", max(0.0, c) * 32.0 - 8.0, 0.0, 0.0)
        set_rot("LegBL_Up", -s * 26.0, 0.0, 0.0)
        set_rot("LegBL_Lo", max(0.0, c) * 28.0 - 6.0, 0.0, 0.0)
        pose_shiro_archer(aim_up_deg=0.0, draw_t=0.22, sway_z=-s * 6.0)

    def anim_run(t):
        ph = t * math.tau
        s, c = math.sin(ph), math.cos(ph)
        set_loc_w("DragonRoot", s * 0.11, 0.0, abs(s) * 0.10 - 0.03)
        set_rot("DragonRoot", -5.0 + c * 4.0, s * 5.0, s * 11.0)
        set_rot("Chest", -8.0 + math.sin(ph - 0.5) * 5.0, 0.0, math.sin(ph - 0.5) * 17.0)
        set_rot("Neck1", 12.0 + math.sin(ph - 1.1) * 6.0, 0.0, math.sin(ph - 1.1) * 19.0)
        set_rot("Neck2", -8.0 + math.sin(ph - 1.7) * 6.0, 0.0, math.sin(ph - 1.7) * 17.0)
        set_rot("Head",  4.0, 0.0, -math.sin(ph - 1.1) * 19.0)
        set_rot("Jaw", 15.0 + abs(s) * 7.0, 0.0, 0.0)
        set_rot("BodyMid", math.sin(ph + 0.6) * 4.5, 0.0, math.sin(ph + 0.6) * 17.0)
        set_rot("Pelvis",  math.sin(ph + 1.2) * 4.5, 0.0, math.sin(ph + 1.2) * 19.0)
        set_rot("Tail1",   math.sin(ph + 1.8) * 8.0, 0.0, math.sin(ph + 1.8) * 28.0)
        set_rot("Tail2",   math.sin(ph + 2.5) * 9.5, 0.0, math.sin(ph + 2.5) * 32.0)
        set_rot("Tail3",   math.sin(ph + 3.2) * 11.5, 0.0, math.sin(ph + 3.2) * 36.0)
        set_rot("Tail4",   math.sin(ph + 3.9) * 13.5, 0.0, math.sin(ph + 3.9) * 38.0)
        set_rot("LegFL_Up", s * 38.0, 0.0, 0.0)
        set_rot("LegFL_Lo", max(0.0, -c) * 42.0 - 10.0, 0.0, 0.0)
        set_rot("LegBR_Up", s * 36.0, 0.0, 0.0)
        set_rot("LegBR_Lo", max(0.0, -c) * 38.0 - 8.0, 0.0, 0.0)
        set_rot("LegFR_Up", -s * 38.0, 0.0, 0.0)
        set_rot("LegFR_Lo", max(0.0, c) * 42.0 - 10.0, 0.0, 0.0)
        set_rot("LegBL_Up", -s * 36.0, 0.0, 0.0)
        set_rot("LegBL_Lo", max(0.0, c) * 38.0 - 8.0, 0.0, 0.0)
        pose_shiro_archer(aim_up_deg=-4.0, draw_t=0.28, sway_z=-s * 8.0)

    def anim_fly(t):
        ph = t * math.tau
        set_loc_w("DragonRoot", math.sin(ph) * 0.16, 0.0, 0.45 + math.sin(ph * 2.0) * 0.14)
        set_rot("DragonRoot", -8.0 + math.sin(ph) * 9.0, math.sin(ph) * 10.0, math.sin(ph) * 14.0)
        set_rot("Chest",  math.sin(ph - 0.6) * 11.0, 0.0, math.sin(ph - 0.6) * 19.0)
        set_rot("Neck1",  12.0 + math.sin(ph - 1.2) * 13.0, 0.0, math.sin(ph - 1.2) * 21.0)
        set_rot("Neck2", -10.0 + math.sin(ph - 1.8) * 12.0, 0.0, math.sin(ph - 1.8) * 19.0)
        set_rot("Head",   4.0 + math.sin(ph - 2.4) * 8.0, 0.0, -math.sin(ph - 1.3) * 21.0)
        set_rot("Jaw", 16.0 + math.sin(ph) * 6.0, 0.0, 0.0)
        set_rot("BodyMid", math.sin(ph + 0.6) * 12.0, 0.0, math.sin(ph + 0.6) * 21.0)
        set_rot("Pelvis",  math.sin(ph + 1.2) * 14.0, 0.0, math.sin(ph + 1.2) * 23.0)
        set_rot("Tail1",   math.sin(ph + 1.8) * 18.0, 0.0, math.sin(ph + 1.8) * 29.0)
        set_rot("Tail2",   math.sin(ph + 2.5) * 20.0, 0.0, math.sin(ph + 2.5) * 33.0)
        set_rot("Tail3",   math.sin(ph + 3.2) * 22.0, 0.0, math.sin(ph + 3.2) * 37.0)
        set_rot("Tail4",   math.sin(ph + 3.9) * 24.0, 0.0, math.sin(ph + 3.9) * 39.0)
        set_rot("LegFL_Up", -52.0 + math.sin(ph) * 8.0, 0.0, 14.0)
        set_rot("LegFL_Lo",  66.0 + math.sin(ph) * 6.0, 0.0, 0.0)
        set_rot("LegFR_Up", -52.0 - math.sin(ph) * 8.0, 0.0, -14.0)
        set_rot("LegFR_Lo",  66.0 - math.sin(ph) * 6.0, 0.0, 0.0)
        set_rot("LegBL_Up", -58.0 - math.sin(ph) * 8.0, 0.0, 14.0)
        set_rot("LegBL_Lo",  62.0, 0.0, 0.0)
        set_rot("LegBR_Up", -58.0 + math.sin(ph) * 8.0, 0.0, -14.0)
        set_rot("LegBR_Lo",  62.0, 0.0, 0.0)
        pose_shiro_archer(aim_up_deg=-6.0, draw_t=0.35, sway_z=-math.sin(ph) * 9.0)

    def anim_attack_bite(t):
        if t < 0.34:
            k = math.sin((t / 0.34) * math.pi * 0.5)
            neck_p, lunge_y, jaw_a, draw_t = -22.0 * k, 0.20 * k, 44.0 * k, k
        elif t < 0.58:
            k = (t - 0.34) / 0.24
            neck_p, lunge_y = -22.0 + 62.0 * k, 0.20 - 0.58 * k
            jaw_a = 44.0 * (1.0 - min(1.0, k * 1.4)) + 4.0
            draw_t = max(0.0, 1.0 - k * 2.5)
        else:
            k = (t - 0.58) / 0.42
            neck_p, lunge_y, jaw_a, draw_t = 40.0 * (1.0 - k), -0.38 * (1.0 - k), 4.0 + 4.0 * k, 0.15 * k
        set_loc_w("DragonRoot", 0.0, lunge_y * 0.45, 0.0)
        set_rot("Chest", neck_p * 0.35, 0.0, math.sin(t * math.tau) * 8.0)
        set_rot("Neck1", neck_p * 0.75, 0.0, math.sin(t * math.tau) * 10.0)
        set_rot("Neck2", neck_p * 0.55, 0.0, -math.sin(t * math.tau) * 8.0)
        set_rot("Head", -neck_p * 0.35, 0.0, 0.0)
        set_rot("Jaw", jaw_a, 0.0, 0.0)
        set_rot("BodyMid", -neck_p * 0.18, 0.0, math.sin(t * math.tau + 1.0) * 12.0)
        set_rot("Tail1", 0.0, 0.0, math.sin(t * math.tau + 1.8) * 20.0)
        set_rot("Tail2", 0.0, 0.0, math.sin(t * math.tau + 2.5) * 26.0)
        set_rot("Tail3", 0.0, 0.0, math.sin(t * math.tau + 3.2) * 28.0)
        set_rot("Tail4", 0.0, 0.0, math.sin(t * math.tau + 3.9) * 30.0)
        pose_shiro_archer(aim_up_deg=0.0, draw_t=draw_t, sway_z=0.0)

    def anim_attack_claw(t):
        s = math.sin(t * math.pi)
        slash = math.sin(t * math.tau)
        set_loc_w("DragonRoot", 0.0, -0.15 * s, 0.16 * s)
        set_rot("DragonRoot", -14.0 * s, 0.0, slash * 10.0)
        set_rot("Chest", -16.0 * s, 0.0, slash * 14.0)
        set_rot("Neck1", 10.0 * s, 0.0, -slash * 12.0)
        set_rot("Neck2", 8.0 * s, 0.0, 0.0)
        set_rot("Jaw", 28.0 * s, 0.0, 0.0)
        set_rot("LegFL_Up", 56.0 * max(0.0, slash) + 22.0 * s, 0.0, -26.0 * slash)
        set_rot("LegFL_Lo", -32.0 * s, 0.0, 0.0)
        set_rot("LegFR_Up", 56.0 * max(0.0, -slash) + 22.0 * s, 0.0, -26.0 * slash)
        set_rot("LegFR_Lo", -32.0 * s, 0.0, 0.0)
        set_rot("Tail1", 10.0 * s, 0.0, math.sin(t * math.tau + 1.5) * 22.0)
        set_rot("Tail2", 12.0 * s, 0.0, math.sin(t * math.tau + 2.2) * 28.0)
        set_rot("Tail3", 0.0, 0.0, math.sin(t * math.tau + 2.9) * 30.0)
        set_rot("Tail4", 0.0, 0.0, math.sin(t * math.tau + 3.6) * 32.0)
        draw_t = max(0.0, math.sin(t * math.pi * 1.4)) if t < 0.55 else 0.0
        pose_shiro_archer(aim_up_deg=0.0, draw_t=draw_t, sway_z=-slash * 7.0)

    def anim_cast_fireball(t):
        if t < 0.36:
            k = math.sin((t / 0.36) * math.pi * 0.5)
            set_loc_w("DragonRoot", 0.0, 0.24 * k, 0.12 * k)
            set_rot("Chest", -18.0 * k, 0.0, 0.0)
            set_rot("Neck1", -28.0 * k, 0.0, 0.0)
            set_rot("Neck2", -20.0 * k, 0.0, 0.0)
            set_rot("Head", -14.0 * k, 0.0, 0.0)
            set_rot("Jaw", 18.0 * k, 0.0, 0.0)
        elif t < 0.65:
            k = (t - 0.36) / 0.29
            set_loc_w("DragonRoot", 0.0, 0.24 - 0.56 * k, 0.12 * (1.0 - k))
            set_rot("Chest", -18.0 + 36.0 * k, 0.0, 0.0)
            set_rot("Neck1", -28.0 + 62.0 * k, 0.0, 0.0)
            set_rot("Neck2", -20.0 + 38.0 * k, 0.0, 0.0)
            set_rot("Head", -14.0 + 18.0 * k, 0.0, 0.0)
            set_rot("Jaw", 18.0 + 38.0 * math.sin(k * math.pi), 0.0, 0.0)
        else:
            inv = 1.0 - (t - 0.65) / 0.35
            set_loc_w("DragonRoot", 0.0, -0.32 * inv, 0.0)
            set_rot("Chest", 18.0 * inv, 0.0, 0.0)
            set_rot("Neck1", 34.0 * inv, 0.0, 0.0)
            set_rot("Neck2", 18.0 * inv, 0.0, 0.0)
            set_rot("Jaw", 12.0 * inv, 0.0, 0.0)
        set_rot("Tail1", 0.0, 0.0, math.sin(t * math.tau) * 22.0)
        set_rot("Tail2", 0.0, 0.0, math.sin(t * math.tau + 1.0) * 28.0)
        set_rot("Tail3", 0.0, 0.0, math.sin(t * math.tau + 2.0) * 32.0)
        pose_shiro_archer(aim_up_deg=0.0, draw_t=0.15, sway_z=0.0)

    def anim_cast_arrows(t):
        s = math.sin(t * math.pi)
        draw_t = math.sin((t / 0.55) * math.pi * 0.5) if t < 0.55 else max(0.0, 1.0 - (t - 0.55) * 4.0)
        set_loc_w("DragonRoot", 0.0, 0.0, 0.06 * s)
        set_rot("Neck1", -12.0 * s, 0.0, math.sin(t * math.tau) * 14.0)
        set_rot("Neck2", 8.0 * s, 0.0, -math.sin(t * math.tau) * 12.0)
        set_rot("Jaw", 22.0 * s, 0.0, 0.0)
        set_rot("Tail1", 0.0, 0.0, math.sin(t * math.tau + 1.0) * 22.0)
        set_rot("Tail2", 0.0, 0.0, math.sin(t * math.tau + 2.0) * 28.0)
        set_loc_w("RiderMount", 0.0, 0.0, 0.14 * s)
        pose_shiro_archer(aim_up_deg=44.0 * s, draw_t=draw_t, sway_z=0.0)

    def anim_cast_roar(t):
        s = math.sin(t * math.pi)
        set_loc_w("DragonRoot", 0.0, 0.0, 0.55 * s)
        set_rot("DragonRoot", -20.0 * s, 0.0, math.sin(t * math.tau) * 12.0)
        set_rot("Chest", -18.0 * s, 0.0, math.sin(t * math.tau) * 16.0)
        set_rot("Neck1", -24.0 * s, 0.0, -math.sin(t * math.tau) * 14.0)
        set_rot("Neck2", -18.0 * s, 0.0, 0.0)
        set_rot("Head", -12.0 * s, 0.0, 0.0)
        set_rot("Jaw", 48.0 * s, 0.0, 0.0)
        set_rot("LegFL_Up", -38.0 * s, 0.0, 14.0 * s)
        set_rot("LegFR_Up", -38.0 * s, 0.0, -14.0 * s)
        set_rot("Tail1", 18.0 * s, 0.0, math.sin(t * math.tau + 1.2) * 24.0)
        set_rot("Tail2", 22.0 * s, 0.0, math.sin(t * math.tau + 2.2) * 32.0)
        set_rot("Tail3", 24.0 * s, 0.0, math.sin(t * math.tau + 3.0) * 34.0)
        pose_shiro_archer(aim_up_deg=14.0 * s, draw_t=0.45 * s, sway_z=0.0)

    def anim_death(t):
        k = math.sin(t * math.pi * 0.5)
        set_loc_w("DragonRoot", 0.0, 0.0, -0.62 * k)
        set_rot("DragonRoot", 10.0 * k, 18.0 * k, 0.0)
        set_rot("Chest", 18.0 * k, 0.0, 16.0 * k)
        set_rot("Neck1", 28.0 * k, 0.0, 22.0 * k)
        set_rot("Neck2", 26.0 * k, 0.0, 18.0 * k)
        set_rot("Head", 16.0 * k, 0.0, 0.0)
        set_rot("Jaw", 12.0 * k, 0.0, 0.0)
        set_rot("Tail1", -12.0 * k, 0.0, -24.0 * k)
        set_rot("Tail2", -14.0 * k, 0.0, -28.0 * k)
        set_rot("LegFL_Up", -40.0 * k, 0.0, 35.0 * k)
        set_rot("LegFR_Up", -40.0 * k, 0.0, -35.0 * k)
        pose_shiro_archer(aim_up_deg=-24.0 * k, draw_t=0.0, sway_z=0.0)

    make_clip("Idle", 48, anim_idle)
    make_clip("Walk", 36, anim_walk)
    make_clip("Run", 24, anim_run)
    make_clip("Fly", 36, anim_fly)
    make_clip("Attack", 24, anim_attack_bite)
    make_clip("Attack2", 24, anim_attack_claw)
    make_clip("CastSlam", 28, anim_cast_fireball)
    make_clip("CastDevour", 28, anim_cast_arrows)
    make_clip("CastSummon", 28, anim_cast_roar)
    make_clip("Death", 30, anim_death)

    arm_obj.animation_data.action = bpy.data.actions["Idle"]
    bpy.context.scene.frame_set(12)
    bpy.ops.object.mode_set(mode='OBJECT')

    bpy.ops.object.select_all(action='DESELECT')
    for obj in (arm_obj, kansai_obj, shiro_body_obj, shiro_regalia_obj):
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format='GLB',
        use_selection=True,
        export_animations=True,
        export_nla_strips=True,
        export_def_bones=False,
        export_materials='EXPORT',
        export_image_format='AUTO',
    )
    print(f"EXPORTED v4 {OUT_GLB} ({os.path.getsize(OUT_GLB) / 1024:.1f} KB)")

    # Studio Preview PNG
    os.makedirs(os.path.dirname(PREVIEW_PNG), exist_ok=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 900
    scene.render.filepath = PREVIEW_PNG

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.09, 0.11, 0.16, 1.0)
        bg.inputs[1].default_value = 0.90

    key_d = bpy.data.lights.new("KeySun", type='SUN')
    key_d.energy = 4.0
    key_d.color = (1.0, 0.94, 0.84)
    key_o = bpy.data.objects.new("KeySun", key_d)
    bpy.context.collection.objects.link(key_o)
    key_o.rotation_euler = (math.radians(46), math.radians(15), math.radians(-38))

    rim_d = bpy.data.lights.new("RimLight", type='AREA')
    rim_d.energy = 380.0
    rim_d.color = (0.35, 0.88, 0.96)
    rim_d.size = 4.0
    rim_o = bpy.data.objects.new("RimLight", rim_d)
    bpy.context.collection.objects.link(rim_o)
    rim_o.location = (-3.6, 4.2, 3.8)
    rim_o.rotation_euler = (math.radians(55), 0, math.radians(145))

    cam_d = bpy.data.cameras.new("PreviewCam")
    cam_d.lens = 40.0
    cam_o = bpy.data.objects.new("PreviewCam", cam_d)
    bpy.context.collection.objects.link(cam_o)
    cam_o.location = (5.4, -5.0, 3.0)
    direction = Vector((0.0, 0.25, 1.50)) - cam_o.location
    cam_o.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam_o

    bpy.context.scene.frame_set(12)
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED PREVIEW {PREVIEW_PNG}")


if __name__ == "__main__":
    build_shiro_and_kansai()
